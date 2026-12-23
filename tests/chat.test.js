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

test('only approved chat is persisted and Ask returns a verified snapshot',async t=>{
  const store = await openStore({url:'',dir:null,now:Date.now()-20000})
  const calls = []
  const ai = {enabled:true,complete:async(_,data)=>{
    if (Array.isArray(data)) return data.join(' · ')
    calls.push(data.text)
    return data.text.split(' ')[0]
  }}
  const app = await start({store,port:0,tick:false,ai})
  t.after(app.close)
  const base = 'http://127.0.0.1:'+app.server.address().port+'/api/'
  let token
  const post = (path,body)=>fetch(base+path,{method:'POST',body:JSON.stringify(body),
    headers:{'content-type':'application/json',authorization:'Bearer '+token}})
  const ask = 'matches/demo/ask'
  const chat = 'matches/demo/chat'
  assert.equal((await post(ask,{question:'Score?'})).status,401)
  token = (await (await post('auth/signup',{name:'Fan',email:'fan@example.org',password:'example-password'})).json()).token
  const long = 'Great batting today! '.repeat(6)
  assert.equal((await post(chat,{text:'BLOCK hate'})).status,422)
  assert.equal((await post(chat,{text:'timeout '+long})).status,503)
  assert.equal((await post(chat,{text:'What a six! 🔥'})).status,201)
  assert.equal((await post(chat,{text:'You idiot!'})).status,422)
  assert.equal((await post(chat,{text:'ALLOW '+long})).status,201)
  assert.equal(calls.length,3)
  assert.deepEqual((await store.chat.history()).map(m=>m.moderation),['gemini','local'])
  const result = await (await post(ask,{question:'Score?'})).json()
  const [ball] = await store.read(result.seq-1,1)
  assert.ok(result.answer.includes(ball.runs+'/'+ball.wickets))
  assert.equal(result.source,'gemini')
})
