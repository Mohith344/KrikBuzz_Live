import { DurableObject } from 'cloudflare:workers'
import { deliver } from './domain.js'

export default {
  fetch(request, env) {
    const {pathname,searchParams} = new URL(request.url)
    if (request.method !== 'GET') return new Response(null,{status:405})
    if (pathname === '/api/health') return Response.json({status:'ok'})
    if (!['/api/matches','/api/matches/demo/balls','/ws'].includes(pathname)
      || (pathname==='/ws' && searchParams.get('matchId')!=='demo'))
      return new Response('Not found',{status:404})
    return env.MATCH.getByName('demo').fetch(request)
  }
}

export class Match extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env)
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY, body TEXT NOT NULL)')
    this.latest = JSON.parse(this.sql.exec('SELECT body FROM balls ORDER BY seq DESC LIMIT 1').toArray()[0]?.body ?? 'null')
    ctx.blockConcurrencyWhile(async ()=>{
      if (await ctx.storage.getAlarm() === null) await this.schedule()
    })
  }
  schedule() { return this.ctx.storage.setAlarm(Date.now()+2400) }
  async alarm() {
    await this.schedule()
    const outcomes = [0,0,0,1,1,1,1,2,2,3,4,4,6,'Wd','Nb','W']
    const ball = deliver(this.latest,outcomes[Math.floor(Math.random()*outcomes.length)])
    const body = JSON.stringify(ball)
    this.sql.exec('INSERT INTO balls VALUES(?,?)',ball.seq,body)
    this.latest = ball
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(body) } catch { socket.close(1011,'Reconnect') }
    }
  }
  fetch(request) {
    const {pathname,searchParams} = new URL(request.url)
    if (pathname==='/api/matches') return Response.json({matches:[{id:'demo',latest:this.latest}]})
    const since = Number(searchParams.get('since') ?? 0)
    if (!Number.isSafeInteger(since)||since<0) return new Response('Invalid since',{status:400})
    const rows = this.sql.exec('SELECT body FROM balls WHERE seq > ? ORDER BY seq',since)
    if (pathname!=='/ws') return Response.json({balls:Array.from(rows,row=>JSON.parse(row.body))})
    if (request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response(null,{status:426})
    const [client,server] = Object.values(new WebSocketPair())
    // No await between replay and live membership. Alarm cannot interleave.
    this.ctx.acceptWebSocket(server)
    for (const row of rows) server.send(row.body)
    return new Response(null,{status:101,webSocket:client})
  }
  webSocketMessage() {}
  webSocketClose(socket,code,reason) { socket.close(code,reason) }
}
