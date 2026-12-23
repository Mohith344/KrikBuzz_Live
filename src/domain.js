export function bucket(runs) {
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+'
}
export function points(pick, runs) {
  const choices = ['0-5','6-10','11+']
  if (!choices.includes(pick)) throw Error('Invalid bucket')
  return [10,3,0][Math.abs(choices.indexOf(pick)-choices.indexOf(bucket(runs)))]
}

const squads = [
  ['Aarav Kulkarni','Theo Hartley','Rohan Batra','Zain Mehra','Kian de Villiers','Ishaan Nair',
    'Devansh Rao','Lachlan Hayes','Kabir Sethi','Nikhil Sen','Tariq Brooks'],
  ['Vihaan Malhotra','Finn McKenzie','Aditya Suri','Shaun Baptiste','Reyansh Iyer','Dhruv Anand',
    'Oliver Keane','Armaan Joshi','Pranav Reddy','Malik Fraser','Yash Narang']
]

export function playerName(innings,slot) {
  return squads[innings-1][slot-1]
}

export function overKey(ball) {
  return [ball.loop,ball.innings,ball.over].join('/')
}

// Newest first. Include every extra and innings-ending partial over.
export function recentOvers(balls) {
  const groups = []
  for (const ball of balls) {
    if (ball.loop!==balls[0].loop) break
    const key = overKey(ball)
    if (groups.at(-1)?.key!==key) {
      if (groups.length===3) break
      groups.push({key,balls:[]})
    }
    groups.at(-1).balls.push(ball)
  }
  return groups
}

export function matchResult(ball) {
  if (!ball?.finished || ball.innings!==2) return null
  const margin = ball.target-1-ball.runs
  const wickets = 10-ball.wickets
  const result = margin===0 ? 'Match tied' : margin>0 ?
    'Mumbai Kites won by '+margin+(margin===1?' run':' runs') :
    'Delhi Stars won by '+wickets+(wickets===1?' wicket':' wickets')
  return {loop:ball.loop,result,mumbai:String(ball.target-1)+(ball.firstWickets==null?'':'/'+ball.firstWickets),
    delhi:ball.runs+'/'+ball.wickets}
}

export function resolveBatter(name) {
  const legacy = /^(Mumbai|Delhi) #(\d+)$/.exec(name)
  return legacy ? playerName(legacy[1]==='Mumbai'?1:2,Number(legacy[2])) : name
}

export function deliver(last, outcome) {
  let {loop=1, innings=1, runs=0, wickets=0, legalBalls=0, target=null,
       striker=1, partner=2, seq=0} = last || {}
  if (last?.finished) {
    if (innings === 2) loop++
    target = innings === 1 ? runs+1 : null
    innings = 3-innings
    runs = wickets = legalBalls = 0
    striker = 1
    partner = 2
  }
  const over = Math.floor(legalBalls/6)+1
  const team = innings === 1 ? 'Mumbai Kites' : 'Delhi Stars'
  const batter = playerName(innings,striker)
  const legal = outcome !== 'Wd' && outcome !== 'Nb'
  const wicket = outcome === 'W'
  const batRuns = typeof outcome === 'number' ? outcome : 0
  const total = legal ? batRuns : 1
  runs += total
  if (wicket) striker = ++wickets + 2
  if (batRuns%2) [striker,partner] = [partner,striker]
  if (legal && ++legalBalls%6 === 0) [striker,partner] = [partner,striker]
  return {type:'ball', matchId:'demo', seq:seq+1, loop, innings, team, target,
    firstWickets:innings===2 ? (last.innings===1 ? last.wickets : last.firstWickets ?? null) : null,
    over, batter, striker, partner, outcome, total, batRuns, wicket, legal,
    runs, wickets, legalBalls, overs:Math.floor(legalBalls/6)+'.'+legalBalls%6,
    runRate:legalBalls ? +(runs*6/legalBalls).toFixed(2) : 0,
    finished:wickets===10 || legalBalls===120 || (target!==null && runs>=target),
    timestamp:Date.now()}
}
export function predictionWindow(ball) {
  if (!ball) return {loop:1,innings:1,over:1}
  if (ball.finished) return {loop:ball.loop + Number(ball.innings===2),innings:3-ball.innings,over:1}
  if (ball.over===20) return null
  return {loop:ball.loop,innings:ball.innings,over:ball.over+1}
}
