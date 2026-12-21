import {mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import { deliver } from './domain.js'

export const INTERVAL = 2400
const outcomes = [0,0,0,1,1,1,1,2,2,3,4,4,6,'Wd','Nb','W']

function outcome(seq) {
  let x = Math.imul(seq ^ (seq >>> 16), 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return outcomes[((x ^ (x >>> 16)) >>> 0) % outcomes.length]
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
    await query("INSERT INTO match_clock VALUES ('demo', $1) ON CONFLICT DO NOTHING",[now])
    const [{started_at}] = await query("SELECT started_at FROM match_clock WHERE id='demo'")
    const startedAt = Number(started_at)
    const latest = async () => (await query('SELECT body FROM balls ORDER BY seq DESC LIMIT 1'))[0]?.body ?? null
    const read = async (since, limit) => {
      const rows = limit === undefined
        ? await query('SELECT body FROM balls WHERE seq > $1 ORDER BY seq',[since])
        : await query('SELECT body FROM balls WHERE seq > $1 ORDER BY seq LIMIT $2',[since,limit])
      return rows.map(row => row.body)
    }
    const advance = async (time=Date.now()) => {
      const due = Math.max(0,Math.floor((time-startedAt)/INTERVAL))
      let last
      do {
        last = await transaction(async tx => {
          let ball = (await tx('SELECT body FROM balls ORDER BY seq DESC LIMIT 1'))[0]?.body ?? null
          const values = [], params = []
          while ((ball?.seq ?? 0) < due && values.length < 250) {
            ball = deliver(ball,outcome((ball?.seq ?? 0)+1))
            ball.timestamp = startedAt + ball.seq*INTERVAL
            const i = params.length
            params.push(ball.seq,JSON.stringify(ball))
            values.push('($'+(i+1)+',$'+(i+2)+'::jsonb)')
          }
          if (values.length) await tx('INSERT INTO balls (seq,body) VALUES '+values.join(','),params)
          return ball?.seq ?? 0
        })
      } while (last < due)
      return last
    }
    return {startedAt,latest,read,advance,close}
  } catch (error) {
    await close()
    throw error
  }
}

