import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {openStore,INTERVAL} from '../src/store.js'
import {start} from '../src/index.js'

test('HTTP history reads bounded pages and stops at its original snapshot',async t=>{
  const store = await openStore({url:'',dir:null,now:Date.now()+60000})
  await store.advance(store.startedAt+INTERVAL*610)
  const original = await store.read(0)
  const end = original.at(-1).seq
  const read = store.read
  const limits = []
  store.read = async (since,limit)=>{
    limits.push(limit)
    if (limits.length===2) await store.advance(Date.now(),true)
    return read(since,limit)
  }
  const app = await start({store,port:0,tick:false})
  t.after(app.close)
  const base = 'http://127.0.0.1:'+app.server.address().port+'/api/matches/demo/balls?since='
  const response = await fetch(base+'0')
  assert.match(response.headers.get('content-type'),/application\/json/)
  assert.deepEqual((await response.json()).balls,original)
  assert.deepEqual(limits,[250,250,end-500])
  assert.ok((await store.latest()).seq>end)
  assert.deepEqual(await (await fetch(base+(end+1))).json(),{balls:[]})
})

test('HTTP history and WebSocket replay continue in order',async () => {
  const store = await openStore({url:'',dir:null,now:Date.now()-INTERVAL*3-100})
  const app = await start({store,port:0,tick:false})
  const base = 'http://127.0.0.1:'+app.server.address().port
  let ws
  try {
    assert.deepEqual(await (await fetch(base+'/api/health')).json(),{status:'ok'})
    const {balls} = await (await fetch(base+'/api/matches/demo/balls?since=0')).json()
    assert.ok(balls.length >= 3)
    assert.deepEqual(balls.slice(0,3).map(b => b.seq),[1,2,3])
    assert.equal((await fetch(base+'/api/matches/demo/balls?since=-1')).status,400)
    assert.equal((await fetch(base+'/api/matches/unknown/balls')).status,404)
    ws = new WebSocket(base.replace('http','ws')+'/ws?matchId=demo&since=1')
    const received = []
    const replay = new Promise((resolve,reject) => {
      ws.on('message',data => {
        received.push(JSON.parse(data.toString()))
        if (received.length === 2) { ws.removeAllListeners('message'); resolve() }
      })
      ws.on('error',reject)
    })
    await replay
    assert.deepEqual(received,balls.slice(1,3))
  } finally {
    ws?.terminate()
    await app.close()
  }
})

