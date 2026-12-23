const outcomes = {W:'Wicket!',Wd:'Wide, one extra.',Nb:'No ball, one extra.',0:'Dot ball.',1:'One run.',2:'Two runs.',3:'Three runs.',4:'Four!',6:'Six!'}

export function localLine(ball) {
  return {text:outcomes[ball.outcome]+' '+ball.team+' '+ball.runs+'/'+ball.wickets+'.',source:'local'}
}

// Only accept a rearrangement of the verified phrases. No new names, numbers or claims.
async function phrase(ai,parts,background=false) {
  const fallback = {text:parts.join(' · '),source:'local'}
  if (!ai.enabled) return fallback
  const output = await ai.complete('Compose a concise cricket update from these phrases. Lead with the most relevant detail. Return every phrase exactly once, unmodified, separated by " · ". No other text.',parts,background)
  if (!output || JSON.stringify(output.split(' · ').sort())!==JSON.stringify([...parts].sort())) return fallback
  return {text:output,source:'gemini'}
}

export async function commentary(ai,b) {
  const result = await phrase(ai,[outcomes[b.outcome],b.batter,b.team+' '+b.runs+'/'+b.wickets],true)
  return result.source==='gemini'?result:localLine(b)
}

export async function answer(ai,question,b,leaders) {
  if (!b) return {answer:'No deliveries yet.',source:'local'}
  const q = question.toLowerCase().replace(/[?’']/g,'').trim()
  const score = b.team+' '+b.runs+'/'+b.wickets
  let parts
  if (/\b(top scorers?|most runs|leading batter|highest scorer)\b/.test(q)) {
    const rows = await leaders(b)
    if (!rows.length) return {answer:'No batter has scored yet.',source:'local'}
    parts = [rows.map(row=>row.batter).join(' & '),rows[0].runs+' runs','Innings '+b.innings]
  } else if (/\b(target|need|required|to win)\b/.test(q)) {
    if (!b.target) return {answer:'The target is set after the first innings.',source:'local'}
    parts = ['Target '+b.target,score,b.finished?(b.runs>=b.target?'Delhi won':b.runs===b.target-1?'Tie':'Mumbai won'):
      (b.target-b.runs)+' needed from '+(120-b.legalBalls)+' balls']
  } else if (/\b(run rate|crr)\b/.test(q)) parts = [score,'Current run rate '+b.runRate.toFixed(2)]
  else if (/\b(overs?|balls left)\b/.test(q)) parts = [b.overs+' overs',b.finished?'Innings complete':(120-b.legalBalls)+' balls remaining']
  else if (/\b(last ball|last delivery)\b/.test(q)) parts = [b.batter,outcomes[b.outcome],score]
  else if (/\b(score|wickets|batting)\b/.test(q)) parts = [score,b.overs+' overs','Innings '+b.innings]
  else return {answer:'I can answer questions about the current score, overs, target, run rate, last ball or top scorer.',source:'local'}
  const {text,source} = await phrase(ai,parts)
  return {answer:text,source}
}
