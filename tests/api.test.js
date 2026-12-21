import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {openStore,INTERVAL} from '../src/store.js'
import {start} from '../src/index.js'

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

