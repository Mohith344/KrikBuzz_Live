const calls = {
  0:['No way through for BAT. Dot ball!', 'Nothing doing! BAT gets no run.', 'The bowler keeps BAT quiet. No run.'],
  1:['BAT picks up a quick single!', 'One for BAT. Keep that scoreboard ticking!', 'BAT takes the single. Smart cricket!'],
  2:['Back for two! Great running from BAT.', 'BAT collects a couple!', 'Two runs for BAT. Busy between the wickets!'],
  3:['Three for BAT! What a sprint!', 'Hard running pays off. BAT gets three!', 'BAT races back for a third!'],
  4:['Four! BAT finds the boundary in style!', 'A cracking four from BAT!', 'To the rope! Four more for BAT.'],
  6:['That’s huge! Six for BAT!', 'Over the rope! BAT nails a maximum!', 'Six! BAT goes big!'],
  W:['Gone! BAT has to walk!', 'Breakthrough! That’s the end of BAT.', 'Out! The bowlers celebrate as BAT departs.'],
  Wd:['Wide! A bonus run with BAT on strike.', 'Too wide! One extra for the batting side.', 'Wide called! A gift for the batting side.'],
  Nb:['No ball! A bonus run with BAT on strike.', 'No ball! That’s a gift for the batting side.', 'An extra run! No ball called.']
}

export function localLine(ball) {
  const options = calls[ball.outcome]
  const index = (ball.seq+ball.over+ball.wickets)%options.length
  return {text:options[index].replace('BAT',ball.batter),source:'local'}
}

// The model writes short calls using a restricted vocabulary for each outcome.
// Substitute the actual striker only after checking the result.
const vocabulary = {
  0:'dot no nothing quiet tight pressure scoreless scores stopped doing beats denied run',
  1:'single one quick smart ticking tick busy run',
  2:'two pair couple double second runs running back',
  3:'three third triple runs running back sprint',
  4:'four boundary rope ropes races flies races rockets cracks smashes crunches',
  6:'six maximum huge massive big clears sails over rope ropes stands crowd soaring towering launches smashes',
  W:'out gone wicket departs breakthrough dismissed walks walk end back strikes falls farewell',
  Wd:'wide extra bonus run one gift called',
  Nb:'no extra bonus run one gift called'
}
const markers = {0:/\b(dot|no run|scoreless)\b/,1:/\b(single|one)\b/,2:/\b(two|couple)\b/,
  3:/\bthree\b/,4:/\bfour\b/,6:/\b(six|maximum)\b/,W:/\b(out|gone|wicket|departs|dismissed)\b/,
  Wd:/\bwide\b/,Nb:/\bno[- ]ball\b/}
const common = 'BAT a an the and for of from to by at on in it is that what with this there s ball bowler batting side gets takes picks up adds grabs goes gets brings home collects makes finds away down here well played brilliantly brilliant superb great lovely beautiful fantastic excellent style more how now off through into another yes oh wow bang that’s thats absolutely clean pure power'
function valid(line,outcome) {
  if (typeof line!=='string' || !/^[a-zA-Z !,.'’?-]{5,96}$/.test(line) ||
      (line.match(/\bBAT\b/g) || []).length!==1 || !markers[outcome].test(line.toLowerCase())) return false
  if ((outcome==='Nb'||outcome==='Wd') && !/with BAT (batting|on strike)/.test(line)) return false
  const allowed = new Set((common+' strike '+vocabulary[outcome]).split(' '))
  return line.match(/[a-z]+/gi).every(w=>w==='BAT'||allowed.has(w.toLowerCase()))
}

export function commentaryQueue(ai,nextBall) {
  const ready = new Map(), library = new Map()
  let until = 0, pending
  async function generate(last) {
    const batch = []
    for (let i=0;i<24;i++) {
      last = nextBall(last)
      batch.push(last)
    }
    const raw = await ai.complete(
      'Write varied, energetic English cricket radio calls in order. Return only a JSON array of strings, one per delivery. Use BAT exactly once for the facing batter. No digits, names, fielding or shot details. Use 4 to 9 words. Use only common words plus the words for this outcome. Say dot ball, single, two, three, four, six, out (W), wide (Wd), or no ball (Nb) explicitly. Never award extras to BAT. Examples: "Four! BAT finds the rope!", "Gone! BAT walks back.", "No ball! A bonus run with BAT batting."',
      {common,vocabulary,deliveries:batch.map(b=>b.outcome)},true)
    if (!raw) return
    const lines = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g,''))
    if (!Array.isArray(lines) || lines.length!==batch.length) return
    batch.forEach(({seq,outcome},i)=>{
      const line = lines[i]
      if (!valid(line,outcome)) return
      ready.set(seq,{outcome,line})
      const choices = library.get(outcome) ?? []
      library.set(outcome,[line,...choices.filter(x=>x!==line)].slice(0,16))
    })
  }
  return {
    prepare(last) {
      if (!ai.enabled || pending || (last?.seq ?? 0)<until-5) return
      for (const seq of ready.keys()) if (seq<=(last?.seq ?? 0)) ready.delete(seq)
      const start = Math.max(last?.seq ?? 0,until)
      while ((last?.seq ?? 0)<start) last = nextBall(last)
      until = start+24
      pending = generate(last).catch(()=>console.warn('Commentary batch unavailable')).finally(()=>{pending=null})
      return pending
    },
    line(ball) {
      const fresh = ready.get(ball.seq)
      const choices = library.get(ball.outcome)
      const exact = fresh?.outcome===ball.outcome
      const template = exact?fresh.line:choices?.[ball.seq%choices.length]
      if (!template) return localLine(ball)
      return {text:template.replace(/\bBAT\b/,ball.batter),source:exact?'gemini':'gemini-cache'}
    }
  }
}
