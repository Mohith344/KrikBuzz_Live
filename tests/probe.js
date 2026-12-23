import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:8787'
const get=async path=>(await fetch(base+path)).json()
assert.deepEqual(await get('/api/health'),{status:'ok'})
const start=(await get('/api/matches')).matches[0].latest?.seq||0
function read(since,count){
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(base.replace(/^http/,'ws')+'/ws?matchId=demo&since='+since)
    const rows=[]
    const timer=setTimeout(()=>reject(Error('Timeout at '+rows.length)),20000)
    ws.onerror=()=>reject(Error('WebSocket failed'))
    ws.onmessage=e=>{
      const b=JSON.parse(e.data)
      if(b.type!=='ball')return
      assert.equal(b.seq,since+rows.length+1)
      rows.push({b,ms:Date.now()-b.timestamp})
      if(rows.length===count){
        clearTimeout(timer)
        ws.close()
        resolve(rows)
      }
    }
  })
}
// Commentary can arrive after the immutable scoring event.
const scoring = ({commentary,...ball})=>ball
const offline=read(start,1)
const clients=await Promise.all(Array.from({length:50},()=>read(start,4)))
for(const c of clients)assert.deepEqual(c.map(x=>scoring(x.b)),clients[0].map(x=>scoring(x.b)))
const max=Math.max(...clients.flat().map(x=>x.ms))
console.log('50 clients x 4 balls, max latency (ms)',max)
const cursor=(await offline)[0].b.seq
const replay=await read(cursor,4)
const {balls}=await get('/api/matches/demo/balls?since='+cursor)
assert.deepEqual(replay.map(x=>scoring(x.b)),balls.slice(0,4).map(scoring))
console.log('Replay and live continuation match REST')
assert.ok(max<1000)
process.exit(0)
