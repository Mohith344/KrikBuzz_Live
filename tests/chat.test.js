import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {openStore} from '../src/store.js'
import {start} from '../src/index.js'

test('chat authenticates, filters before broadcast and limits concurrent posts',async t=>{
  const store = await openStore({url:'',dir:null,now:Date.now()+60000})
  const app = await start({store,port:0,tick:false,ai:{enabled:false}})
  t.after(app.close)
  const base = 'http://127.0.0.1:'+app.server.address().port
  const path = '/api/matches/demo/chat'
  let token
  const post = (body,url=path)=>fetch(base+url,{method:'POST',body:JSON.stringify(body),
    headers:{'content-type':'application/json',authorization:'Bearer '+token}})
  assert.equal((await post({text:'Six!'})).status,401)
  token = (await (await post({name:'Fan',email:'fan@example.org',password:'example-password'},'/api/auth/signup')).json()).token
  const ws = new WebSocket(base.replace('http','ws')+'/ws?matchId=demo&since=0')
  await once(ws,'open')
  const first = once(ws,'message')
  assert.equal((await post({text:' '})).status,400)
  assert.equal((await post({text:'you i.d.i.o.t'})).status,422)
  assert.equal((await post({text:' Nice shot! '})).status,201)
  const event = JSON.parse((await first)[0].toString())
  assert.equal(event.type,'chat')
  assert.equal(event.message.text,'Nice shot!')
  const responses = await Promise.all(Array.from({length:6},()=>post({text:'Go Mumbai'})))
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,201,201,429,429,429])
  const {messages} = await (await fetch(base+path)).json()
  assert.equal(messages.length,4)
  assert.equal(messages.at(-1).id,event.message.id)
  ws.terminate()
})
