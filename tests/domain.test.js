import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver,points,bucket} from '../src/domain.js'

test('extras add runs without advancing the over',()=>{
  const b = ['Wd','Nb',1,0,0,0,0,1].reduce(deliver,null)
  assert.deepEqual([b.overs,b.runs,b.runRate,b.striker,b.seq],['1.0',4,4,2,8])
})
test('all out, chase and loop preserve sequence',()=>{
  const b = Array(10).fill('W').reduce(deliver,null)
  assert.equal(b.wickets,10)
  const chase = deliver(b,1)
  assert.equal(chase.target,1)
  const next = deliver(chase,'Wd')
  assert.deepEqual([next.loop,next.innings,next.seq,next.overs],[2,1,12,'0.0'])
})
test('prediction boundaries and distances',()=>{
  assert.deepEqual([5,6,10,11].map(bucket),['0-5','6-10','6-10','11+'])
  assert.deepEqual([5,6,11].map(n=>points('0-5',n)),[10,3,0])
})
