import {mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import { deliver, points, predictionWindow, resolveBatter, recentOvers, matchResult } from './domain.js'
import {accounts} from './accounts.js'
import {chatStore} from './chat.js'
import {localLine} from './commentary.js'

export const INTERVAL = 2400
const MATCH_BREAK = 3000
const outcomes = [0,0,0,1,1,1,1,2,2,3,4,4,6,'Wd','Nb','W']

function outcome(seq) {
  let x = Math.imul(seq ^ (seq >>> 16), 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return outcomes[((x ^ (x >>> 16)) >>> 0) % outcomes.length]
}

export function nextDelivery(previous) {
  return deliver(previous,outcome((previous?.seq ?? 0)+1))
}

export async function openStore({url = process.env.DATABASE_URL, dir = '.data/pg', now = Date.now()} = {}) {
  let query, transaction, close
  if (url) {
    const {default: pg} = await import('pg')
    const pool = new pg.Pool({connectionString:url, max:5})
    query = async (sql, args=[]) => (await pool.query(sql,args)).rows
    transaction = async fn => {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query('SELECT pg_advisory_xact_lock(18472901)')
        const result = await fn(async (sql,args=[]) => (await client.query(sql,args)).rows)
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally { client.release() }
    }
    close = () => pool.end()
  } else {
    const {PGlite} = await import('@electric-sql/pglite')
    if (dir) await mkdir(dirname(dir),{recursive:true})
    const db = dir ? new PGlite(dir) : new PGlite()
    query = async (sql,args=[]) => (await db.query(sql,args)).rows
    transaction = fn => db.transaction(tx => fn(async (sql,args=[]) => (await tx.query(sql,args)).rows))
    close = () => db.close()
  }
  try {
    await query('CREATE TABLE IF NOT EXISTS match_clock (id text PRIMARY KEY, started_at bigint NOT NULL)')
    await query('CREATE TABLE IF NOT EXISTS balls (seq bigint PRIMARY KEY, body jsonb NOT NULL)')
    await query("CREATE INDEX IF NOT EXISTS balls_innings ON balls ((body->>'loop'),(body->>'innings'),seq)")
    await query("INSERT INTO match_clock VALUES ('demo', $1) ON CONFLICT DO NOTHING",[now])
    const [{started_at}] = await query("SELECT started_at FROM match_clock WHERE id='demo'")
    const users = await accounts(query)
    const chat = await chatStore(query)
    let startedAt = Number(started_at)
    function present(ball) {
      if (!ball) return null
      const batter = resolveBatter(ball.batter)
      if (batter===ball.batter) return ball
      const updated = {...ball,batter}
      return {...updated,commentary:localLine(updated)}
    }
    const latest = async () => present((await query('SELECT body FROM balls ORDER BY seq DESC LIMIT 1'))[0]?.body)
    const read = async (since, limit) => {
      const rows = limit === undefined
        ? await query('SELECT body FROM balls WHERE seq > $1 ORDER BY seq',[since])
        : await query('SELECT body FROM balls WHERE seq > $1 ORDER BY seq LIMIT $2',[since,limit])
      return rows.map(row => present(row.body))
    }
    async function overs() {
      const balls = []
      let page
      do {
        page = await query('SELECT body FROM balls WHERE seq < $1 ORDER BY seq DESC LIMIT 32',
          [balls.at(-1)?.seq ?? Number.MAX_SAFE_INTEGER])
        balls.push(...page.map(row=>present(row.body)))
        const grouped = recentOvers(balls).flatMap(group=>group.balls)
        if (grouped.length<balls.length) return grouped
      } while (page.length===32)
      return balls
    }
    async function previousResult(loop) {
      if (!loop || loop<2) return null
      const [row] = await query(`SELECT body FROM balls WHERE body->>'loop'=$1 AND body->>'innings'='2'
        ORDER BY seq DESC LIMIT 1`,[String(loop-1)])
      return matchResult(row?.body)
    }
    const advance = async (time=Date.now(),force=false,line=localLine) => {
      let last, forcePending = force
      do {
        const batch = await transaction(async tx => {
          let origin = startedAt
          let ball = (await tx('SELECT body FROM balls ORDER BY seq DESC LIMIT 1'))[0]?.body ?? null
          const values = [], params = []
          const pending = await tx('SELECT * FROM predictions WHERE points IS NULL')
          while (values.length < 250) {
            const next = origin+((ball?.seq ?? 0)+1)*INTERVAL
            const forced = next>time
            if (forced && !forcePending) break
            const previous = ball
            ball = nextDelivery(ball)
            ball.commentary = line(ball)
            ball.overRuns = ball.total + (previous && !previous.finished && previous.over===ball.over ? previous.overRuns ?? 0 : 0)
            if (ball.finished || (ball.legal && ball.legalBalls%6===0)) {
              for (const p of pending) {
                if (p.loop===ball.loop && p.innings===ball.innings && p.over_no===ball.over)
                  await tx('UPDATE predictions SET points=$1 WHERE fan=$2 AND loop=$3 AND innings=$4 AND over_no=$5 AND points IS NULL',
                    [points(p.bucket,ball.overRuns),p.fan,p.loop,p.innings,p.over_no])
              }
            }
            ball.timestamp = forced ? time : next
            if (forced) origin = time-ball.seq*INTERVAL
            // Extend only the gap after the final delivery, including during catch-up.
            if (ball.finished && ball.innings===2) origin += MATCH_BREAK-INTERVAL
            const i = params.length
            params.push(ball.seq,JSON.stringify(ball))
            values.push('($'+(i+1)+',$'+(i+2)+'::jsonb)')
            if (forced) {
              forcePending = false
              break
            }
          }
          if (values.length) await tx('INSERT INTO balls (seq,body) VALUES '+values.join(','),params)
          if (origin!==startedAt) await tx("UPDATE match_clock SET started_at=$1 WHERE id='demo'",[origin])
          return {last:ball?.seq ?? 0,origin}
        })
        last = batch.last
        startedAt = batch.origin
      } while (startedAt+(last+1)*INTERVAL<=time || forcePending)
      return last
    }
    async function predict(id,pick) {
      return transaction(async tx => {
        const ball = (await tx('SELECT body FROM balls ORDER BY seq DESC LIMIT 1'))[0]?.body
        const window = predictionWindow(ball)
        if (Date.now() >= startedAt+((ball?.seq ?? 0)+1)*INTERVAL ||
            !window || window.innings!==pick.innings || window.over!==pick.over ||
            (pick.loop!==undefined && pick.loop!==window.loop)) return false
        const rows = await tx(`INSERT INTO predictions(fan,loop,innings,over_no,bucket)
          VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING fan`,
          [id,window.loop,window.innings,window.over,pick.bucket])
        return rows.length===1
      })
    }
    async function leaders(ball) {
      const rows = await query(`SELECT body->>'batter' AS batter, sum((body->>'batRuns')::int)::int AS runs
        FROM balls WHERE seq <= $1 AND body->>'loop'=$2 AND body->>'innings'=$3
        GROUP BY 1 ORDER BY runs DESC,batter`,[ball.seq,String(ball.loop),String(ball.innings)])
      // A deployment can rename the striker halfway through an innings.
      const totals = new Map()
      for (const row of rows) {
        const name = resolveBatter(row.batter)
        totals.set(name,(totals.get(name) ?? 0)+row.runs)
      }
      const best = Math.max(0,...totals.values())
      return [...totals].filter(([,runs])=>runs>0 && runs===best).map(([batter,runs])=>({batter,runs}))
    }
    async function storageUsage() {
      const [usage] = await query(`SELECT
        pg_size_pretty(pg_database_size(current_database())) AS database,
        pg_size_pretty(pg_total_relation_size('public.balls')) AS history`)
      return usage
    }
    return {get startedAt(){return startedAt},latest,read,overs,previousResult,advance,close,users,predict,chat,leaders,storageUsage}
  } catch (error) {
    await close()
    throw error
  }
}

