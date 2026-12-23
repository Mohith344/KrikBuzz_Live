import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from '../src/domain.js'
import {answer} from '../src/match-insights.js'

test('verified phrases reject invented facts, handle ties and missing data',async()=>{
  const b = deliver(null,4)
  const bad = {enabled:true,complete:async()=>'Delhi 899/2'}

  assert.match((await answer(bad,'Score?',b)).answer,/Mumbai Kites 4\/0/)
  assert.match((await answer(bad,'Score?',null)).answer,/No deliveries/)
  assert.match((await answer(bad,'Weather?',b)).answer,/I can answer/)
  assert.match((await answer(bad,'top scorer',b,async()=>[])).answer,/No batter/)
  const leaders = async()=>[1,2].map(i=>({batter:'Mumbai #'+i,runs:4}))
  const valid = {enabled:true,complete:async(_,parts)=>parts.reverse().join(' · ')}
  const result = await answer(valid,'Who has the most runs?',b,leaders)
  assert.match(result.answer,/Mumbai #1 & Mumbai #2/)
  assert.equal(result.source,'gemini')
})

test('Ask uses persisted batting runs and stored commentary survives replay',async t=>{
  const {openStore,INTERVAL} = await import('../src/store.js')
  const store = await openStore({url:'',dir:null,now:0})
  t.after(store.close)
  await store.advance(INTERVAL*80)
  const ball = await store.latest()
  const recent = await store.overs()
  assert.equal(recent[0].seq,ball.seq)
  assert.equal(recent.at(-1).over,ball.over-2)
  assert.equal((await store.read(recent.at(-1).seq-2,1))[0].over,ball.over-3)
  const rows = await store.leaders(ball)
  assert.ok(rows[0].runs>0)
  assert.equal(ball.commentary.source,'local')
  assert.deepEqual((await store.read(79))[0].commentary,ball.commentary)
})
