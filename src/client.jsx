import React, {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import {CircleUserRound, ShieldCheck, Trophy, Target, ChevronRight, X, Activity, LockKeyhole, Check, LogOut} from 'lucide-react'
import {predictionWindow,recentOvers,matchResult} from './domain.js'
import {MessageCircle,Send,MessagesSquare} from 'lucide-react'
import './style.css'

const match = '/api/matches/demo/'
async function api(path,body,token) {
  const response = await fetch(path,{method:body?'POST':'GET',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:body == null ? undefined : JSON.stringify(body)})
  const data = await response.json()
  if (!response.ok) throw Object.assign(Error(data.error),{status:response.status})
  return data
}

function Badge({team}) {
  return <svg aria-hidden="true" className="badge" viewBox="0 0 60 64">
    <path fill={team===1?'#154ad8':'#ed491d'} d="M2 9L30 1 58 9 54 40Q49 54 30 63Q11 54 6 40Z"/>
    <path fill="#091b42" d="M7 13L30 6 53 13 49 39Q45 50 30 58Q15 50 11 39Z"/>
    {team===1?<g fill="#54caff"><path d="M4 18L43 24 57 13 44 35 23 48 30 34 15 30 35 29Z"/>
      <path fill="white" d="M1 11L44 21 39 26 12 20ZM18 26L36 27 31 30Z"/></g>:
      <path fill="#ffab35" stroke="white" strokeWidth="2" d="M30 11L35 25 51 25 38 34 43 49 30 40 17 49 22 34 9 25 25 25Z"/>}
  </svg>
}

function Result({value}) {
  return <span className={'result r'+value}>{value}</span>
}

function AdminSimulation({token,live,onExpired}) {
  const [snapshot,setSnapshot] = useState(null)
  const [checking,setChecking] = useState(false)
  const [statusError,setStatusError] = useState('')
  async function checkStatus() {
    setChecking(true)
    setStatusError('')
    try {
      setSnapshot(await api(match+'admin/status',null,token))
    } catch (err) {
      setSnapshot(null)
      if (err.status===401) onExpired()
      else setStatusError(err.message)
    } finally {setChecking(false)}
  }
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  async function simulate() {
    if (busy || !live) return
    setBusy(true)
    setNotice('')
    try {
      const {ball} = await api(match+'simulate',{},token)
      setNotice('Simulated delivery #'+ball.seq+' · '+ball.team+' '+ball.runs+'/'+ball.wickets)
    } catch (err) {
      if (err.status===401) onExpired()
      else setNotice(err.message)
    } finally {setBusy(false)}
  }
  return <div className="admin-simulation">
    <button type="button" className="primary" onClick={simulate} disabled={busy||!live}>
      {busy?'Simulating…':'Simulate next ball'}</button>
    <small role="status">{notice}</small>
    <button type="button" className="link" disabled={checking} onClick={checkStatus}>
      {checking?'Checking…':snapshot?'Refresh storage and connections':'Check storage and connections'}
    </button>
    <div role="status">
      {statusError && <small>{statusError}</small>}
      {snapshot && <>
        <small>Database storage: {snapshot.storage.database} · Ball history: {snapshot.storage.history}</small>
        <small>WebSocket connections: {snapshot.connections} · Caught up: {snapshot.live}</small>
      </>}
    </div>
  </div>
}

function Score({ball:b,balls,status,previous,children}) {
  const final = matchResult(b)
  const strip = useRef(null)
  useLayoutEffect(()=>{
    strip.current.scrollLeft = strip.current.scrollWidth
  },[b?.seq])
  return <section className="panel score">
    <div className="line meta"><span className={'status '+status} role="status">{status}</span>
      T20 · Simulated match <span>Innings {b?.innings ?? 1}</span></div>
    {[1,2].map(team=>{
      const active = team===(b?.innings ?? 1)
      return <div className={'team '+(active?'active':'')} key={team}>
        <Badge team={team}/><h2>{team===1?'Mumbai Kites':'Delhi Stars'}</h2>
        {active && !b?.finished && <span aria-label="Batting" role="img" className="bat"/>}
        <div className="total">{active && b ? <><small>({b.overs})</small> {b.runs}/{b.wickets}</>:
          team===1 && b?.target ? (b.target-1)+(b.firstWickets==null?'':'/'+b.firstWickets) : <small>{active?'Waiting':'Yet to bat'}</small>}</div>
      </div>
    })}
    <div className="line summary"><strong>{!b?'Awaiting first ball':final?'Next match starting soon':b.finished?'Innings complete':b.target?
      'Delhi need '+(b.target-b.runs)+' from '+(120-b.legalBalls)+' balls': 'Mumbai Kites batting'}</strong>
      <span>CRR <b>{b?.runRate.toFixed(2) ?? '–'}</b></span></div>
    <div className="over"><b>Over {b?.over ?? 1}</b>
      <div className="ball-strip" ref={strip} tabIndex={0} role="region" aria-label="Current over deliveries">
      {balls.filter(x=>x.loop===b.loop && x.innings===b.innings && x.over===b.over).reverse().map(x=><Result key={x.seq} value={x.outcome}/>)}
      {Array.from({length:b&&!b.finished?b.over*6-b.legalBalls:0},(_,i)=><span className="empty result" key={'e'+i}/>)}
      </div>
    </div>
    {(final||previous) && <div className={'match-result'+(final?' final':'')} role="status">
      <Trophy aria-hidden="true"/><div><small>{final?'Full time':'Previous match'} · Mumbai {(final??previous).mumbai} · Delhi {(final??previous).delhi}</small>
      <strong>{(final??previous).result}</strong></div>
    </div>}
    {children}
  </section>
}

function Account({session,save,close}) {
  const ref = useRef()
  const [signup,toggle] = useState(false)
  const [error,show] = useState('')
  const [busy,setBusy] = useState(false)
  useEffect(()=>{ref.current.showModal()},[])
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      if (session) {await api('/api/auth/logout',{},session.token);save(null)}
      else save(await api('/api/auth/'+(signup?'signup':'login'),Object.fromEntries(new FormData(event.target))))
      close()
    } catch(err) {show(err.message);setBusy(false)}
  }
  return <dialog ref={ref} onCancel={close} aria-labelledby="account">
    <form onSubmit={submit}>
      <div className="line"><h2 id="account">{session?session.user.name:signup?'Create account':'Sign in'}</h2>
        <button type="button" aria-label="Close" onClick={close}><X/></button></div>
      {session?.user.role==='admin' && <p className="admin-identity"><ShieldCheck aria-hidden="true"/> Signed in as admin</p>}
      {!session && <>
        {signup && <label>Display name<input required name="name" maxLength="40" autoComplete="name"/></label>}
        <label>Email<input required type="email" name="email" autoComplete="email"/></label>
        <label>Password<input required type="password" name="password" minLength="8" maxLength="256"
          placeholder="At least 8 characters" autoComplete={signup?'new-password':'current-password'}/></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{session?<><LogOut/> Sign out</>:signup?'Create account':'Sign in'}</button>
      {!session && <button type="button" className="link" onClick={()=>{toggle(!signup);show('')}}>
        {signup?'Already registered? Sign in':'New fan? Create account'}</button>}
    </form>
  </dialog>
}

function mergeMessages(previous,incoming) {
  const messages = new Map([...previous,...incoming].map(m=>[m.id,m]))
  return [...messages.values()].sort((a,b)=>b.id-a.id).slice(0,50)
}

function Conversation({chat,session,signIn,messages,mode,receive,status}) {
  const [draft,write] = useState('')
  const [result,setResult] = useState(null)
  const [error,report] = useState('')
  const [busy,setBusy] = useState(false)
  const limit = chat?280:240
  async function submit(event) {
    event.preventDefault()
    if (!session) return signIn()
    if (busy || !draft.trim()) return
    setBusy(true)
    report('')
    try {
      const data = await api(match+(chat?'chat':'ask'),chat?{text:draft}:{question:draft},session.token)
      if (chat) receive(prev=>mergeMessages(prev,[data.message]))
      else setResult({...data,question:draft})
      write('')
    } catch(err) {
      report(err.message)
      if (err.status===401) signIn()
    } finally {setBusy(false)}
  }
  return <section className="panel conversation">
    <div className="banner"><h3>{chat?<><MessageCircle/>Match chat</>:<><MessagesSquare/>Ask the match</>}</h3>
      <span>{chat?'Public room · Latest first':'Answers from the current innings'}</span></div>
    <form onSubmit={submit}>
      {!chat && <div className="prompts">{['Top scorer?','Run rate?','Target?','Last ball?'].map(q=>
        <button type="button" key={q} onClick={()=>write(q)} disabled={busy}>{q}</button>)}</div>}
      {chat && <p>{mode==='gemini'?'Gemini reviews longer or flagged messages. ':mode==='local'?'Local filter active. ':''}Keep it friendly. Leave out personal details.</p>}
      <label>{chat?'Message':'Your question'}
        <input maxLength={limit} value={draft} disabled={busy} onChange={e=>write(e.target.value)}
          placeholder={chat?'Cheer for your team…':'Who has the most runs?'}/></label>
      <button className="primary" disabled={busy || (session && !draft.trim()) || status!=='Live' || (chat&&!mode)}>
        {busy?'Sending…':!session?'Sign in to '+(chat?'chat':'ask'):<><Send/>{chat?'Send message':'Ask question'}</>}</button>
      {error && <p role="alert">{error}</p>}
      {result && <article role="status"><strong>{result.question}</strong><p>{result.answer}</p>
        <small>Ball #{result.seq ?? '–'} · {result.source==='gemini'?'Gemini':'Local'}</small></article>}
    </form>
    {chat && <div className="messages">
      {!mode && <p>{mode===false?'Chat unavailable. Reopen Chat to retry.':'Loading chat…'}</p>}
      {mode && !messages.length && <p>Start the conversation.</p>}
      {messages.map(m=><article key={m.id}><div className="line"><strong>{m.name}</strong>
        <small>{new Date(m.created).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></div>{m.text}</article>)}
    </div>}
  </section>
}

function DeliveryFeed({balls,status}) {
  const [replay,setReplay] = useState(null)
  const selected = replay?.group
  const [paused,freeze] = useState(null)
  const list = useRef(null)
  function show(group) {
    freeze(null)
    setReplay(group ? {group,options} : null)
    if (list.current) list.current.scrollTop = 0
  }
  const groups = recentOvers(balls)
  const current = groups[0]
  const shown = selected ?? (paused ? recentOvers(paused)[0] : current)
  const rows = selected ? [...selected.balls].reverse() : paused ?? balls
  const last = shown?.balls[0]
  const runs = shown?.balls.reduce((sum,b)=>sum+b.total,0)
  const wickets = shown?.balls.filter(b=>b.wicket).length
  const options = replay?.options ?? groups.slice(1)
  return <section className="panel list feed">
    <div className="line"><h3><Activity/>Ball by ball</h3>
      {paused ? <button className="jump" onClick={()=>show(null)}>↑ Latest {balls[0].seq>paused[0].seq?'(+'+(balls[0].seq-paused[0].seq)+')':''}</button> :
        <small>{selected?'Replay · Oldest first':'Latest first'}</small>}</div>
    {!last ? <p>{status==='Reconnecting'?'Connection lost. Retrying…':'Loading deliveries…'}</p> : <>
      <div className="over-switch" role="group" aria-label="Choose over">
        <button aria-pressed={!selected} onClick={()=>show(null)}>{selected?'Back to live':'Live · '+current.balls[0].over}</button>
        {options.map(group=>{
          const b = group.balls[0]
          return <button key={group.key} aria-pressed={selected?.key===group.key}
            aria-label={'Replay match '+b.loop+', innings '+b.innings+', over '+b.over}
            onClick={()=>show(group)}>Over {b.over}
            {options.some(other=>other!==group && other.balls[0].over===b.over) && <small>Inn {b.innings}</small>}</button>
        })}
      </div>
      <div className="over-caption"><strong>{last.team} · Over {last.over}</strong>
        <small>{runs} {runs===1?'run':'runs'} · {wickets} {wickets===1?'wicket':'wickets'}</small></div>
      <div className="deliveries" role="region" aria-label="Delivery commentary" tabIndex={0} ref={list}
        onScroll={e=>{
          if (selected) return
          if (e.currentTarget.scrollTop<2) freeze(null)
          else if (!paused) freeze(balls)
        }}>
      {rows.map((b,i)=><React.Fragment key={b.seq}>
        {!selected && i>0 && (rows[i-1].over!==b.over || rows[i-1].innings!==b.innings) &&
          <div className="over-divider">{b.team} · Over {b.over}</div>}
        <div className="row">
        <b>{b.over-1}.{b.legal?(b.legalBalls-1)%6+1:b.legalBalls%6+1}</b>
        <Result value={b.outcome}/>
        <div className="delivery">
          <div className="line"><strong>{b.batter}</strong><small>{b.runs}/{b.wickets}</small></div>
          <p>{b.commentary?.text ?? String(b.outcome)}</p>
          <small className="source">{{gemini:'Gemini','gemini-cache':'Gemini · reused'}[b.commentary?.source] ?? 'Local'}</small>
        </div>
        </div>
      </React.Fragment>)}
      </div>
    </>}
  </section>
}

function PredictionAward({fanId,history,showRankings}) {
  const storageKey = 'predictionAward:'+fanId
  const [seen,setSeen] = useState(()=>localStorage.getItem(storageKey) || '')
  // History is newest first. Acknowledge awards oldest first so none are skipped.
  const keyOf = p => [p.loop,p.innings,p.over].map(n=>String(n).padStart(12,'0')).join('/')
  const award = history.findLast(p=>p.points>0 && keyOf(p)>seen)
  function acknowledge() {
    const key = keyOf(award)
    localStorage.setItem(storageKey,key)
    setSeen(key)
  }
  return <aside className="award-region" aria-label="Prediction results">
    <div role="status" aria-atomic="true">{award && <div className="award-copy">
      <Trophy aria-hidden="true"/><div><strong>{award.points===10?'Exact prediction!':'Adjacent range!'} +{award.points} points</strong>
        <small>Match {award.loop} · Innings {award.innings} · Over {award.over} · Your pick: {award.bucket} runs</small></div>
    </div>}</div>
    {award && <div className="award-actions"><button onClick={()=>{acknowledge();showRankings()}}>View rankings</button>
      <button onClick={acknowledge} aria-label="Dismiss prediction result"><X aria-hidden="true"/></button></div>}
  </aside>
}

function MatchCentre() {
  const [messages,receive] = useState([])
  const [mode,setMode] = useState(null)
  const [status,setStatus] = useState('Connecting')
  const [latest,setLatest] = useState(null)
  const [previous,setPrevious] = useState(null)
  const [balls,setBalls] = useState([])
  const cursor = useRef(null)

  useEffect(() => {
    let socket, retry, stopped = false
    async function connect() {
      try {
        if (cursor.current === null) {
          const {balls,previous} = await api(match+'overs')
          if (stopped) return
          cursor.current = balls[0]?.seq ?? 0
          setBalls(balls)
          setLatest(balls[0] ?? null)
          setPrevious(matchResult(balls[0]) ?? previous)
        }
        socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://')+
          location.host+'/ws?matchId=demo&since='+cursor.current)
        socket.onopen = () => setStatus('Live')
        socket.onmessage = event => {
          const ball = JSON.parse(event.data)
          if (ball.type==='chat') return receive(prev=>mergeMessages(prev,[ball.message]))
          if (ball.type !== 'ball' || ball.seq <= cursor.current) return
          if (ball.seq !== cursor.current+1) return socket.close()
          cursor.current = ball.seq
          if (ball.finished && ball.innings===2) setPrevious(matchResult(ball))
          setLatest(ball)
          setBalls(previous => recentOvers([ball,...previous]).flatMap(group=>group.balls))
        }
        socket.onclose = reconnect
        socket.onerror = () => socket.close()
      } catch { reconnect() }
    }
    function reconnect() {
      if (stopped) return
      setStatus('Reconnecting')
      retry = setTimeout(connect,1500)
    }
    connect()
    return () => { stopped = true; clearTimeout(retry); socket?.close() }
  },[])


  const [tab,select] = useState('Match')
  const conversation = tab==='Chat' || tab==='Ask'
  useEffect(()=>{
    if (tab!=='Chat' || status!=='Live') return
    let current = true
    setMode(null)
    api(match+'chat').then(data=>{
      if (!current) return
      setMode(data.moderation)
      receive(prev=>mergeMessages(prev,data.messages))
    }).catch(()=>{if(current) setMode(false)})
    return ()=>{current=false}
  },[tab,status])
  const [session,setSession] = useState(()=>JSON.parse(sessionStorage.getItem('fan')))
  const [modal,open] = useState(false)
  const [board,rank] = useState(null)
  const [history,update] = useState([])
  const [error,report] = useState('')
  const [choice,pick] = useState(null)
  const [busy,setBusy] = useState(false)
  const next = predictionWindow(latest)
  const key = JSON.stringify(next)
  const saved = history.find(p=>p.loop===next?.loop && p.innings===next.innings && p.over===next.over)
  function save(value) {
    sessionStorage.setItem('fan',JSON.stringify(value))
    setSession(value)
    update([])
    report('')
  }
  useEffect(()=>{pick(null);report('')},[key])
  useEffect(()=>{
    let current = true
    api(match+'leaderboard').then(data=>{if(current) rank(data.leaderboard)})
      .catch(()=>{if(current) rank(false)})
    if(session) api(match+'predictions',null,session.token)
      .then(data=>{if(current) update(data.predictions)})
      .catch(err=>{if(current){if(err.status===401) save(null);report(err.message)}})
    return ()=>{current=false}
  },[key,session,latest?.legalBalls%6===0,latest?.finished,tab,status])

  async function submit() {
    if (!session) return open(true)
    setBusy(true)
    try {
      const prediction = {...next,bucket:choice}
      await api(match+'predictions',prediction,session.token)
      update(prev=>[prediction,...prev.filter(p=>p.loop!==next.loop || p.innings!==next.innings || p.over!==next.over)])
      report('')
    } catch(err) {if(err.status===401) save(null);report(err.message)}
    finally {setBusy(false)}
  }

  const rankings = <section className="panel list">
    <div className="line"><h3><Trophy/>Leaderboard</h3><small>Points</small></div>
    {!board?.length ? <p>{board===null?'Loading rankings…':board===false?'Rankings unavailable':
      'Rankings appear after the first prediction is scored.'}</p>:
      board.slice(0,tab==='Match'?5:50).map((fan,i)=><div className={'row rank-row'+(fan.id===session?.user.id?' my-rank':'')} key={fan.id}>
        <b className={'rank-number place-'+(i+1)} aria-label={'Rank '+(i+1)}>{i+1}</b>
        <strong>{fan.name}{fan.id===session?.user.id?' (you)':''}</strong><b>{fan.points}</b></div>)}
    {tab==='Match' && <button className="link" onClick={()=>change('Rankings')}>View rankings <ChevronRight/></button>}
  </section>
  function change(name) {select(name);window.scrollTo(0,0)}
  const locked = !next || status!=='Live' || !!saved
  return <>
    <header><div className="wrap line">
      <h1><span className="ball"/>Krikbuzz <em>Live</em></h1>
      <button onClick={()=>open(true)}>{session?.user.role==='admin'
        ? <><ShieldCheck aria-hidden="true"/><span>Admin</span></>
        : <><CircleUserRound/><span>{session?.user.name ?? 'Sign in'}</span></>}</button>
    </div></header>
    <main className="wrap">
      <nav>{['Match','Predictions','Rankings','Chat','Ask'].map(name=>
        <button key={name} aria-pressed={tab===name} onClick={()=>change(name)}>{name}</button>)}</nav>
      <div className="layout">
        <Score ball={latest} balls={balls} status={status} previous={previous}>
          {session?.user.role==='admin' && <AdminSimulation key={session.token} token={session.token}
            live={status==='Live'} onExpired={()=>{save(null);open(true)}}/>}
        </Score>
        {conversation && <Conversation key={tab} chat={tab==='Chat'} session={session} status={status}
          signIn={()=>{save(null);open(true)}} messages={messages} mode={mode} receive={receive}/>}
        {(tab==='Match'||conversation) && <DeliveryFeed key={latest?.loop} balls={balls} status={status}/>}
        {!conversation && tab!=='Rankings' && <section className="panel predict">
          <div className="banner"><h3><Target/>Predict the next over</h3>
            <span>{next?(next.loop>latest?.loop?'Next match · ':'')+'Innings '+next.innings+' · Over '+next.over:'Final over'}</span><i className="ball"/></div>
          <div className="body">
            <strong>How many runs will be scored?</strong>
            <div className="choices">{['0-5','6-10','11+'].map(value=>
              <button disabled={locked||busy} aria-pressed={(saved?.bucket??choice)===value} key={value}
                onClick={()=>pick(value)}>{value.replace('-','–')}</button>)}</div>
            <button className="primary" disabled={locked||busy||!!session&&!choice} onClick={submit}>
              {saved?<><Check/>Prediction saved</>:locked?<><LockKeyhole/>Predictions locked</>:session?'Submit prediction':'Sign in to predict'}</button>
            <small>Exact range +10 pts · Adjacent range +3 pts</small>
            {error && <p role="alert">{error}</p>}
          </div>
        </section>}
        {tab==='Predictions'?<section className="panel list">
          <h3>My predictions</h3>
          {!history.length && <p>{session?'Your recent picks will appear here.':'Sign in to see your picks.'}</p>}
          {history.map(p=><div className="row" key={[p.loop,p.innings,p.over].join('-')}>
            <span>Match {p.loop} · Inn {p.innings} · Over {p.over}</span><b>{p.bucket}</b>
            <strong>{p.points==null?'Pending':p.points===10?'Exact · +10 pts':p.points===3?'Adjacent · +3 pts':'0 pts'}</strong></div>)}
        </section>:!conversation && rankings}
      </div>
    </main>
    {session && <PredictionAward key={session.user.id} fanId={session.user.id} history={history} showRankings={()=>change('Rankings')}/>}
    {modal && <Account session={session} save={save} close={()=>open(false)}/>}
  </>
}

createRoot(document.getElementById('root')).render(<MatchCentre />)
