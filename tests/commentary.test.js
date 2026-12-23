import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver} from '../src/domain.js'
import {commentaryQueue,localLine} from '../src/commentary.js'
import {INTERVAL} from '../src/store.js'

test('commentary never waits for the model and verifies outcome and names',async()=>{
  assert.ok(INTERVAL<=3000)
  let resolve
  const ai = {enabled:true,complete:()=>new Promise(done=>{resolve=done})}
  const next = last=>deliver(last,4)
  const queue = commentaryQueue(ai,next)
  const pending = queue.prepare(null)
  const first = next(null)
  assert.equal(queue.line(first).source,'local')
  const lines = Array(24).fill('Four! BAT finds the rope!')
  lines[1]='Six for BAT!'
  lines[2]='Four for BAT and Smith 99!'
  resolve(JSON.stringify(lines))
  await pending
  assert.deepEqual(queue.line(first),{source:'gemini',text:'Four! Aarav Kulkarni finds the rope!'})
  for (const seq of [2,3,30]) assert.equal(queue.line({...first,seq}).source,'gemini-cache')
  assert.equal(queue.line(deliver(null,'W')).source,'local')
  for (const outcome of [0,1,2,3,4,6,'W','Wd','Nb']) {
    assert.doesNotMatch(localLine(deliver(null,outcome)).text,/BAT|#|undefined/)
  }
})
