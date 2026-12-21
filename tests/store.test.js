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
    assert.equal(await store.advance(100000+INTERVAL*253),253)
    const first = await store.read(0,3)
    assert.deepEqual(first.map(b => b.seq),[1,2,3])
    assert.equal(first[0].timestamp,100000+INTERVAL)
    await store.close()
    store = null
    store = await openStore({url:'',dir:join(dir,'nested','pg'),now:999999})
    assert.equal(store.startedAt,100000)
    assert.equal(await store.advance(100000+INTERVAL*510),510)
    assert.deepEqual((await store.read(253,2)).map(b => b.seq),[254,255])
    assert.deepEqual(await store.read(0,3),first)
    assert.equal(await store.advance(100000+INTERVAL*510),510)
  } finally {
    await store?.close()
    if (dirname(dir) === tmpdir() && basename(dir).startsWith('krikbuzz-test-'))
      await rm(dir,{recursive:true,force:true})
  }
})

