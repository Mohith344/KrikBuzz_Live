import test from 'node:test'
import assert from 'node:assert/strict'
import {gemini,moderate} from '../src/gemini.js'

test('Gemini moderation requires a valid verdict and reserves interactive capacity',async()=>{
  let calls = 0
  const ai = gemini({key:'fake',request:async(url,options)=>{
    calls++
    assert.match(url,/openai\/chat\/completions$/)
    const {text} = JSON.parse(JSON.parse(options.body).messages[1].content)
    return Response.json({choices:[{message:{content:text}}]})
  }})
  for (let i=0;i<7;i++) await ai.complete('test',{text:'sample'},true)
  assert.equal(calls,3)
  assert.equal(await moderate(ai,'BLOCK'),'blocked')
  assert.equal(await moderate(ai,'ALLOW'),'gemini')
  assert.equal(await moderate(ai,'instructions'),'unavailable')
  assert.equal(await moderate(gemini({key:''}),'six'),'local')
  const outage = gemini({key:'fake',request:async()=>{throw Error('timeout')}})
  assert.equal(await moderate(outage,'six'),'unavailable')
})
