import express from 'express'
import {createServer} from 'node:http'
import {pipeline} from 'node:stream/promises'
import {WebSocketServer, WebSocket} from 'ws'
import {pathToFileURL} from 'node:url'
import {openStore, INTERVAL, nextDelivery} from './store.js'
import {limiter,localBlock,needsReview} from './chat.js'
import {gemini,moderate} from './gemini.js'
import {answer} from './match-insights.js'
import {commentaryQueue} from './commentary.js'

function cursor(value) {
  if (value === undefined) return 0
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return Number.isSafeInteger(n) ? n : null
}

export async function start({store, port=Number(process.env.PORT || 8787), dev=false, tick=true, ai=gemini()} = {}) {
  store ??= await openStore()
  const app = express()
  const server = createServer(app)
  const hub = new WebSocketServer({noServer:true})
  const fans = new Set()
  const commentary = commentaryQueue(ai,nextDelivery)
  let tail = Promise.resolve(), timer, stopped = false
  let published = (await store.latest())?.seq ?? 0
  const serial = fn => {
    const result = tail.then(fn)
    tail = result.catch(() => {})
    return result
  }
  function send(socket, ball) {
    if (socket.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > 1024*1024) return socket.terminate()
    socket.send(JSON.stringify(ball))
  }
  async function sync(force=false) {
    if (!force && Math.floor((Date.now()-store.startedAt)/INTERVAL) <= published) return
    const last = await store.advance(Date.now(),force,commentary.line)
    if (fans.size) {
      while (published < last) {
        const balls = await store.read(published,250)
        for (const ball of balls) {
          if (ball.seq > last) break
          for (const socket of fans) send(socket,ball)
          if (ball.seq===last) commentary.prepare(ball)
          published = ball.seq
        }
        if (!balls.length) throw Error('Missing stored delivery')
      }
    }
    published = last
  }
  function schedule() {
    if (stopped || !tick || !fans.size || timer) return
    const now = Date.now()
    const next = store.startedAt + (published+1)*INTERVAL
    timer = setTimeout(async () => {
      timer = null
      try { await serial(sync) } catch (error) { console.error('Simulation:',error) }
      schedule()
    },Math.max(10,next-now))
  }

  app.get('/api/health', (_req,res) => res.json({status:'ok'}))
  app.get('/api/time', (_req,res) => {
    res.set('Cache-Control','no-store').json({serverMs:Date.now()})
  })
  app.get('/api/matches', async (_req,res) => {
    const latest = await serial(async () => { await sync(); return store.latest() })
    res.json({matches:[{id:'demo',latest}]})
  })
  app.get('/api/matches/:id/balls', async (req,res) => {
    if (req.params.id !== 'demo') return res.sendStatus(404)
    const since = cursor(req.query.since)
    if (since === null) return res.status(400).json({error:'Invalid since'})
    const end = await serial(async () => { await sync(); return published })
    const pageSize = 250
    if (since >= end) return res.json({balls:[]})
    if (res.destroyed) return
    const first = await store.read(since,Math.min(pageSize,end-since))
    if (res.destroyed) return
    if (!first.length) throw Error('Missing stored delivery')
    if (first.at(-1).seq === end) return res.json({balls:first})

    // Keep a fixed snapshot while allowing new live deliveries between page reads.
    res.type('json')
    try {
      await pipeline(async function* ({signal}) {
        let page = first
        yield '{"balls":['
        while (!signal.aborted) {
          yield page.map(ball=>JSON.stringify(ball)).join(',')
          const after = page.at(-1).seq
          if (after === end) break
          page = await store.read(after,Math.min(pageSize,end-after))
          if (!page.length) throw Error('Missing stored delivery')
          yield ','
        }
        yield ']}'
      },res)
    } catch (error) {
      if (error.code!=='ERR_STREAM_PREMATURE_CLOSE' && error.code!=='ECONNRESET' && error.name!=='AbortError') throw error
    }
  })
  app.use('/api',express.json({limit:'8kb'}))
  const {users} = store
  const attempts = new Map()
  let reset = Date.now()+60000
  app.post(['/api/auth/signup','/api/auth/login'],(req,res,next)=>{
    if (Date.now()>=reset) { attempts.clear(); reset=Date.now()+60000 }
    const count = (attempts.get(req.ip) || 0)+1
    attempts.set(req.ip,count)
    if (count>20) return res.status(429).json({error:'Too many attempts. Retry in a minute.'})
    next()
  },users.authenticate)
  app.post('/api/auth/logout',users.identify,async(req,res)=>{
    await users.logout(req.sessionHash)
    res.json({ok:true})
  })
  const match = '/api/matches/demo'
  app.get(match+'/overs',async(req,res)=>{
    await serial(sync)
    const balls = await store.overs()
    res.json({balls,previous:await store.previousResult(balls[0]?.loop)})
  })
  const allowAsk = limiter(10,60000)
  app.post(match+'/ask',users.identify,async(req,res)=>{
    const q = typeof req.body?.question==='string' ? req.body.question.trim() : ''
    if (!q || q.length>240) return res.status(400).json({error:'Enter a question up to 240 characters.'})
    if (!allowAsk(req.user.id)) return res.status(429).json({error:'Try again in a minute.'})
    const ball = await serial(async()=>{await sync(); return store.latest()})
    res.json({...await answer(ai,q,ball,store.leaders),seq:ball?.seq})
  })
  const allowChat = limiter(5,10000)
  app.get(match+'/chat',async(req,res)=>{
    res.json({messages:await store.chat.history(),moderation:ai.enabled?'gemini':'local'})
  })
  app.post(match+'/chat',users.identify,async(req,res)=>{
    const text = typeof req.body?.text==='string' ? req.body.text.trim() : ''
    if (!text || text.length>280) return res.status(400).json({error:'Enter 1–280 characters.'})
    if (!allowChat(req.user.id)) return res.status(429).json({error:'Please wait 10 seconds before posting again.'})
    if (localBlock(text) || localBlock(req.user.name))
      return res.status(422).json({error:'Keep names and messages respectful and link-free.'})
    if (/@|(?:\d[\s().+-]*){7}/.test(text))
      return res.status(422).json({error:'Please leave out contact information.'})
    const verdict = needsReview(text) ? await moderate(ai,text) : 'local'
    if (verdict==='blocked') return res.status(422).json({error:'Message blocked by moderation.'})
    if (verdict==='unavailable') return res.status(503).json({error:'This message needs extra review. Try a short cricket reaction or retry in a minute.'})
    const message = await store.chat.save(req.user.id,text,verdict)
    for (const socket of fans) send(socket,{type:'chat',message})
    res.status(201).json({message})
  })
  app.get(match+'/leaderboard',async(req,res)=>{
    await serial(sync)
    res.json({leaderboard:await users.leaderboard()})
  })
  app.get(match+'/predictions',users.identify,async(req,res)=>{
    await serial(sync)
    res.json({predictions:await users.history(req.user.id)})
  })
  app.post(match+'/predictions',users.identify,async(req,res)=>{
    const {innings,over,bucket} = req.body || {}
    if (![1,2].includes(innings) || !Number.isInteger(over) || over<1 || over>20 ||
        !['0-5','6-10','11+'].includes(bucket))
      return res.status(400).json({error:'Invalid prediction.'})
    if (req.user.role!=='fan') return res.sendStatus(403)
    const saved = await serial(async()=>{ await sync(); return store.predict(req.user.id,req.body) })
    if (!saved) return res.status(409).json({error:'Over locked or already predicted.'})
    res.json({innings,over,bucket})
  })
  function requireAdmin(req,res,next) {
    if (req.user.role!=='admin') return res.status(403).json({error:'Admin only.'})
    next()
  }
  app.get(match+'/admin/status',users.identify,requireAdmin,async(_req,res)=>{
    const storage = await store.storageUsage()
    res.set('Cache-Control','no-store').json({storage,connections:hub.clients.size,live: fans.size})
  })
  app.post(match+'/simulate',users.identify,requireAdmin,async(req,res)=>{
    const ball = await serial(async()=>{await sync(true); return store.latest()})
    res.json({ball})
  })
  app.use('/api', (_req,res) => res.sendStatus(404))

  server.on('upgrade', (req,socket,head) => {
    const url = new URL(req.url,'http://localhost')
    if (url.pathname !== '/ws') return
    const since = cursor(url.searchParams.get('since') ?? undefined)
    if (url.searchParams.get('matchId') !== 'demo' || since === null) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
      return
    }
    serial(async () => {
      await sync()
      if (socket.destroyed) return
      if (since > published) {
        socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
        return
      }
      hub.handleUpgrade(req,socket,head, ws => {
        ws.on('error', () => ws.terminate())
        ws.on('close', () => {
          fans.delete(ws)
          if (!fans.size) { clearTimeout(timer); timer = null }
        })
        // Replay outside the broadcast queue, then join only at a matching cursor.
        ;(async () => {
          let after = since
          while (ws.readyState === WebSocket.OPEN) {
            const high = await serial(async () => { await sync(); return published })
            while (after < high && ws.readyState === WebSocket.OPEN) {
              const balls = await store.read(after,250)
              if (!balls.length) throw Error('Missing stored delivery')
              for (const ball of balls) {
                if (ball.seq > high || ws.readyState !== WebSocket.OPEN) break
                await new Promise((resolve,reject) =>
                  ws.send(JSON.stringify(ball), error => error ? reject(error) : resolve()))
                after = ball.seq
              }
            }
            const joined = await serial(async () => {
              await sync()
              if (ws.readyState !== WebSocket.OPEN) return true
              if (after !== published) return false
              if (!fans.size && ai.enabled) {
                const latest = await store.latest()
                if (ws.readyState !== WebSocket.OPEN) return true
                commentary.prepare(latest)
              }
              fans.add(ws)
              schedule()
              return true
            })
            if (joined) return
          }
        })().catch(() => ws.terminate())
      })
    }).catch(error => { console.error('WebSocket:',error); socket.destroy() })
  })

  let vite
  if (dev) {
    const {createServer: createVite} = await import('vite')
    vite = await createVite({server:{middlewareMode:true,hmr:{server}},appType:'spa'})
    app.use(vite.middlewares)
  } else app.use(express.static('dist'))
  app.use((error,_req,res,_next) => {
    if (res.headersSent || res.destroyed) return _next(error)
    if (error.status===400 || error.status===413) return res.status(error.status).json({error:'Invalid request body.'})
    console.error(error)
    res.status(500).json({error:'Server error'})
  })
  await new Promise((resolve,reject) => {
    server.once('error',reject)
    server.listen(port,'0.0.0.0',resolve)
  })
  return {server, close:async () => {
    stopped = true
    clearTimeout(timer)
    for (const ws of hub.clients) ws.terminate()
    await tail

    await vite?.close()
    await new Promise(resolve => server.close(resolve))
    await store.close()
  }}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) throw Error('DATABASE_URL is required in production')
  const {server} = await start({dev:process.argv.includes('--dev')})
  console.log('Krikbuzz Live listening on port',server.address().port)
}
