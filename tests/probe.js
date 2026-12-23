import assert from 'node:assert/strict'
import {clockBounds,latencyBounds} from './clock.js'

const base = process.argv[2] || 'http://127.0.0.1:8787'
const count = Number(process.argv[3] || 20)
assert.ok(Number.isSafeInteger(count) && count>=1 && count<=250)
const now = ()=>performance.timeOrigin+performance.now()
const get = async path=>{
  const response = await fetch(base+path,{signal:AbortSignal.timeout(65000),cache:'no-store'})
  assert.ok(response.ok,path+' HTTP '+response.status)
  return response.json()
}
async function calibrate(){
  const samples=[]
  for(let i=0;i<6;i++){
    const sent=now()
    const {serverMs}=await get('/api/time?sample='+sent)
    samples.push({sent,server:serverMs,received:now()})
  }
  return clockBounds(samples)
}

const sockets=[]
let failed
const failure=new Promise((_,reject)=>{failed=reject})
function subscribe(since){
  const rows=new Map()
  let seq=since, wake
  const ws=new WebSocket(base.replace(/^http/,'ws')+'/ws?matchId=demo&since='+since)
  sockets.push(ws)
  let closing=false
  ws.onerror=()=>failed(Error('WebSocket error'))
  ws.onclose=()=>{if(!closing)failed(Error('Unexpected disconnect at '+seq))}
  ws.onmessage=e=>{
    const arrival=now()
    try {
      const ball=JSON.parse(e.data)
      if(ball.type!=='ball')return
      assert.equal(ball.seq,seq+1,'Missing, duplicated or reordered ball')
      assert.ok(Number.isSafeInteger(ball.timestamp))
      seq=ball.seq
      rows.set(seq,{ball,arrival})
      wake?.()
    } catch(error){failed(error)}
  }
  return {rows,until:target=>new Promise(resolve=>{
    wake=()=>{if(seq>=target)resolve()}
    wake()
  }),close(){closing=true;ws.close()}}
}

async function run(){
  assert.deepEqual(await get('/api/health'),{status:'ok'})
  const latest=async()=>(await get('/api/matches')).matches[0].latest?.seq ?? 0
  const cursor=await latest()
  const clients=Array.from({length:50},()=>subscribe(cursor))
  await Promise.all(clients.map(client=>client.until(cursor+1)))
  const calibrationStart=now()
  const before=await calibrate()
  // After all 50 have received a ball, start with a future scheduled sequence.
  const start=await latest()+1, end=start+count-1
  await Promise.all(clients.map(client=>client.until(end)))
  clients.forEach(client=>client.close())
  const after=await calibrate()
  // Include both surveys and allow 200 ppm relative clock drift during the run.
  const drift=(now()-calibrationStart)*0.0002
  const clock={low:Math.min(before.low,after.low)-drift,high:Math.max(before.high,after.high)+drift}
  assert.ok(before.low<=after.high+drift && after.low<=before.high+drift,'Clock shifted during measurement')
  const {balls}=await get('/api/matches/demo/balls?since='+(start-1))
  const replay=subscribe(start-1)
  await replay.until(end)
  replay.close()
  let worst=-Infinity, worstSeq, worstClient
  for(let seq=start;seq<=end;seq++){
    const stored=balls[seq-start]
    assert.equal(stored?.seq,seq)
    assert.deepEqual(replay.rows.get(seq).ball,stored)
    clients.forEach((client,index)=>{
      const {ball,arrival}=client.rows.get(seq)
      assert.deepEqual(ball,stored)
      const bound=latencyBounds(arrival,ball.timestamp,clock).high
      assert.ok(bound>=0,'Negative upper bound: invalid clock calibration')
      if(bound>worst){worst=bound;worstSeq=seq;worstClient=index+1}
    })
  }
  console.log(JSON.stringify({clients:50,start,end,deliveries:50*count,worstUpperMs:Math.ceil(worst),
    worstSeq,worstClient,offsetLowMs:Math.floor(clock.low),offsetHighMs:Math.ceil(clock.high),replay:'matched'}))
  assert.ok(worst<=1000,'Could not establish that every delivery arrived within one second')
}

const timeout=setTimeout(()=>failed(Error('Probe timed out')),150000+count*3000)
try {await Promise.race([failure,run()])}
finally {clearTimeout(timeout);for(const ws of sockets)ws.close()}
