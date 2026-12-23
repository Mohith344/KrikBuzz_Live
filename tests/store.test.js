import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,dirname,basename} from 'node:path'
import {openStore,INTERVAL} from '../src/store.js'

test('catch-up survives a database restart and preserves ordered deliveries',async () => {
  const dir = await mkdtemp(join(tmpdir(),'krikbuzz-test-'))
  let store
  try {
    store = await openStore({url:'',dir:join(dir,'nested','pg'),now:100000})
    const finish = 100000+INTERVAL*251
    assert.equal(await store.advance(finish),251)
    assert.equal((await store.latest()).finished,true)
    assert.equal(await store.advance(finish+2999),251)
    const first = await store.read(0,3)
    assert.deepEqual(first.map(b => b.seq),[1,2,3])
    assert.equal(first[0].timestamp,100000+INTERVAL)
    await store.close()
    store = null
    store = await openStore({url:'',dir:join(dir,'nested','pg'),now:999999})
    assert.equal(store.startedAt,100600)
    assert.equal(await store.advance(finish+3000),252)
    assert.deepEqual((await store.overs()).map(b=>b.seq),[252])
    assert.deepEqual(await store.previousResult(2),{loop:1,result:'Mumbai Kites won by 33 runs',mumbai:'236/3',delhi:'203/10'})
    assert.equal(await store.advance(101200+INTERVAL*510),510)
    const all = await store.read(0)
    for (const [i,ball] of all.entries()) {
      if (!i) continue
      const prev = all[i-1]
      assert.equal(ball.timestamp-prev.timestamp,ball.loop!==prev.loop?3000:INTERVAL)
    }
    assert.deepEqual((await store.read(253,2)).map(b => b.seq),[254,255])
    assert.deepEqual(await store.read(0,3),first)
    assert.equal(await store.advance(101200+INTERVAL*510),510)
  } finally {
    await store?.close()
    if (dirname(dir) === tmpdir() && basename(dir).startsWith('krikbuzz-test-'))
      await rm(dir,{recursive:true,force:true})
  }
})

