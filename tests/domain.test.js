import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver,points,bucket,recentOvers,matchResult} from '../src/domain.js'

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

test('replay keeps extras across innings but resets at a new match',()=>{
  const balls = []
  for (const outcome of [...Array(12).fill('Wd'),...Array(10).fill('W'),6,6,1,0])
    balls.unshift(deliver(balls[0],outcome))
  const groups = recentOvers(balls)
  assert.deepEqual(groups.map(g=>g.key),['2/1/1'])
  assert.deepEqual(recentOvers(balls.slice(1)).map(g=>g.balls.length),[3,4,18])
  assert.equal(matchResult(balls[1]).result,'Delhi Stars won by 10 wickets')
  assert.equal(matchResult({...balls[1],runs:12}).result,'Match tied')
  assert.equal(matchResult({...balls[1],runs:11}).result,'Mumbai Kites won by 1 run')
  assert.equal(recentOvers(balls.slice(4))[1].balls.length,18)
})

test('fictional squads cover both batting orders and preserve legacy identities',async()=>{
  const {playerName,resolveBatter} = await import('../src/domain.js')
  const roster = new Set()
  for (const innings of [1,2]) {
    for (let i=1;i<=11;i++) {
      const name = playerName(innings,i)
      assert.equal(name,resolveBatter((innings===1?'Mumbai':'Delhi')+' #'+i))
      roster.add(name)
    }
  }
  assert.equal(roster.size,22)
  const first = deliver(null,1)
  assert.equal(first.batter,playerName(1,1))
  assert.equal(deliver(first,4).batter,playerName(1,2))
})
