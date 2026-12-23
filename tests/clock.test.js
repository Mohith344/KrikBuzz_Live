import assert from 'node:assert/strict'
import test from 'node:test'
import {clockBounds,latencyBounds} from './clock.js'

test('an assumed midpoint can pass where the true upper bound exceeds one second',()=>{
  const clock=clockBounds([{sent:0,received:200,server:550},{sent:300,received:450,server:800}])
  const delay=latencyBounds(1600,1100,clock)
  assert.ok(delay.low<1000 && delay.high>1000)
  assert.throws(()=>clockBounds([{sent:0,received:2,server:300},{sent:5,received:8,server:500}]))
})
