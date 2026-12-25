import test from 'node:test'
import assert from 'node:assert/strict'
import {openStore,INTERVAL} from '../src/store.js'
import {start} from '../src/index.js'
import {points,predictionWindow,deliver} from '../src/domain.js'

test('extras lock an over and innings transitions reset the window',()=>{
  assert.equal(predictionWindow(deliver(null,'Wd')).over,2)
  assert.equal(predictionWindow(deliver(null,'Nb')).over,2)
  assert.deepEqual(predictionWindow({finished:true,loop:1,innings:2}),{loop:2,innings:1,over:1})
})

test('fan authentication, duplicate race, locks and one-time scoring',async t=>{
  const store = await openStore({url:'',dir:null,now:Date.now()+60000})
  const app = await start({store,port:0,tick:false})
  t.after(app.close)
  let token
  const request = (path,body)=>fetch('http://127.0.0.1:'+app.server.address().port+'/api/'+path,{
    method:body?'POST':'GET',headers:{'content-type':'application/json',authorization:'Bearer '+token},
    body:JSON.stringify(body)})
  const pick = {innings:1,over:1,bucket:'6-10'}
  const path = 'matches/demo/predictions'
  assert.equal((await request('matches/demo/admin/status')).status,401)
  assert.equal((await request(path,pick)).status,401)
  const input = {email:'A@example.org',name:'Fan',password:'some-password',role:'admin'}
  const account = await (await request('auth/signup',input)).json()
  assert.equal(account.user.role,'fan')
  assert.equal(account.user.hash,undefined)
  assert.equal((await request('auth/login',{...input,password:'bad'})).status,401)
  token = (await (await request('auth/login',{...input,email:'a@example.org'})).json()).token
  assert.equal((await request('matches/demo/simulate',{})).status,403)
  assert.equal((await request('matches/demo/admin/status')).status,403)
  const race = await Promise.all([request(path,pick),request(path,pick)])
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
  await store.advance(store.startedAt+INTERVAL)
  assert.equal(await store.predict(account.user.id+1,pick),false)
  for (let i=0;i<2;i++) await store.advance(store.startedAt+INTERVAL*30)
  const runs = (await store.read(0)).filter(b=>b.over===1).reduce((n,b)=>n+b.total,0)
  const {leaderboard} = await (await request('matches/demo/leaderboard')).json()
  assert.equal(leaderboard[0].points,points(pick.bucket,runs))
  await request('auth/logout',{})
  assert.equal((await request(path)).status,401)
})

test('admin simulation survives restart and expired tokens are refused',async t=>{
  const {PGlite} = await import('@electric-sql/pglite')
  const {mkdtemp,rm} = await import('node:fs/promises')
  const {join} = await import('node:path')
  const {tmpdir} = await import('node:os')
  const dir = await mkdtemp(join(tmpdir(),'krikbuzz-admin-'))
  const options = {url:'',dir,now:Date.now()+60000}
  let app,db
  t.after(async()=>{
    await app?.close()
    await db?.close()
    await rm(dir,{recursive:true,force:true})
  })
  const launch = async()=>start({store:await openStore(options),port:0,tick:false})
  const post = (path,body,token)=>fetch('http://127.0.0.1:'+app.server.address().port+'/api/'+path,{
    method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},
    body:JSON.stringify(body)})
  app = await launch()
  const input = {name:'Operator',email:'operator@example.org',password:'example-password'}
  const {token} = await (await post('auth/signup',input)).json()
  await app.close()
  app = null
  db = new PGlite(dir)
  await db.query("UPDATE fans SET role='admin'")
  await db.query("UPDATE sessions SET expires=now()-interval '1 day'")
  await db.close()
  db = null
  app = await launch()
  const path = 'matches/demo/simulate'
  assert.equal((await post(path,{},token)).status,401)
  const login = await (await post('auth/login',input)).json()
  const status = await fetch('http://127.0.0.1:'+app.server.address().port+'/api/matches/demo/admin/status',{
    headers:{authorization:'Bearer '+login.token}})
  assert.equal(status.status,200)
  const snapshot = await status.json()
  assert.ok(snapshot.storage.database)
  assert.ok(snapshot.storage.history)
  assert.equal(snapshot.connections,0)
  assert.equal(snapshot.live,0)
  const {ball} = await (await post(path,{},login.token)).json()
  assert.equal(ball.seq,1)
  await app.close()
  app = null
  const store = await openStore(options)
  try {
    assert.equal(await store.advance(ball.timestamp+INTERVAL-1),1)
    assert.equal(await store.advance(ball.timestamp+INTERVAL),2)
  } finally {await store.close()}
})
