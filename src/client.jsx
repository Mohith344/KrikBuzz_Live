import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import {CircleUserRound, Trophy, Target, ChevronRight, X, Activity, LockKeyhole, Check, LogOut} from 'lucide-react'
import {predictionWindow} from './domain.js'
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

function Score({ball:b,balls,status}) {
  return <section className="panel score">
    <div className="line meta"><span className={'status '+status} role="status">{status}</span>
      T20 · Simulated match <span>Innings {b?.innings ?? 1}</span></div>
    {[1,2].map(team=>{
      const active = team===(b?.innings ?? 1)
      return <div className={'team '+(active?'active':'')} key={team}>
        <Badge team={team}/><h2>{team===1?'Mumbai Kites':'Delhi Stars'}</h2>
        {active && <span aria-label="Batting" role="img" className="bat"/>}
        <div className="total">{active && b ? <><small>({b.overs})</small> {b.runs}/{b.wickets}</>:
          team===1 && b?.target ? b.target-1 : <small>{active?'Waiting':'Yet to bat'}</small>}</div>
      </div>
    })}
    <div className="line summary"><strong>{!b?'Awaiting first ball':b.finished?'Innings complete':b.target?
      'Delhi need '+(b.target-b.runs)+' from '+(120-b.legalBalls)+' balls': 'Mumbai Kites batting'}</strong>
      <span>CRR <b>{b?.runRate.toFixed(2) ?? '–'}</b></span></div>
    <div className="over"><b>Over {b?.over ?? 1}</b>
      {balls.filter(x=>x.loop===b.loop && x.innings===b.innings && x.over===b.over).reverse().map(x=><Result key={x.seq} value={x.outcome}/>)}
      {Array.from({length:b&&!b.finished?b.over*6-b.legalBalls:0},(_,i)=><span className="empty result" key={'e'+i}/>)}
    </div>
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

function MatchCentre() {
  const [status,setStatus] = useState('Connecting')
  const [latest,setLatest] = useState(null)
  const [balls,setBalls] = useState([])
  const cursor = useRef(null)

  useEffect(() => {
    let socket, retry, stopped = false
    async function connect() {
      try {
        if (cursor.current === null) {
          const response = await fetch('/api/matches')
          if (!response.ok) throw Error('Match unavailable')
          const {matches} = await response.json()
          if (stopped) return
          cursor.current = Math.max(0,(matches[0].latest?.seq ?? 0)-12)
        }
        socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://')+
          location.host+'/ws?matchId=demo&since='+cursor.current)
        socket.onopen = () => setStatus('Live')
        socket.onmessage = event => {
          const ball = JSON.parse(event.data)
          if (ball.type !== 'ball' || ball.seq <= cursor.current) return
          if (ball.seq !== cursor.current+1) return socket.close()
          cursor.current = ball.seq
          setLatest(ball)
          setBalls(previous => [ball,...previous].slice(0,12))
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
  },[key,session,latest?.legalBalls%6===0,tab])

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
      board.slice(0,tab==='Match'?5:50).map((fan,i)=><div className="row" key={fan.id}>
        <b>#{i+1}</b><strong>{fan.name}{fan.id===session?.user.id?' (you)':''}</strong><b>{fan.points}</b></div>)}
    {tab==='Match' && <button className="link" onClick={()=>change('Rankings')}>View rankings <ChevronRight/></button>}
  </section>
  function change(name) {select(name);window.scrollTo(0,0)}
  const locked = !next || status!=='Live' || !!saved
  return <>
    <header><div className="wrap line">
      <h1><span className="ball"/>Krikbuzz <em>Live</em></h1>
      <button onClick={()=>open(true)}><CircleUserRound/><span>{session?.user.name ?? 'Sign in'}</span></button>
    </div></header>
    <main className="wrap">
      <nav>{['Match','Predictions','Rankings'].map(name=>
        <button key={name} aria-pressed={tab===name} onClick={()=>change(name)}>{name}</button>)}</nav>
      <div className="layout">
        <Score ball={latest} balls={balls} status={status}/>
        {tab==='Match' && <section className="panel list feed">
          <div className="line"><h3><Activity/>Recent deliveries</h3><small>Latest first</small></div>
          {!balls.length && <p>{status==='Reconnecting'?'Connection lost. Retrying…':'Loading deliveries…'}</p>}
          {balls.map(b=><div key={b.seq} className="row">
            <b>{b.legal?b.overs:(b.over-1)+'.'+(b.legalBalls%6+1)}</b>
            <Result value={b.outcome}/><strong>{b.batter}</strong>
            <small>{{W:'Wicket',Nb:'No ball',Wd:'Wide',0:'Dot ball',1:'1 run',4:'Four!',6:'Six!'}[b.outcome] ?? b.total+' runs'}</small>
          </div>)}
        </section>}
        {tab!=='Rankings' && <section className="panel predict">
          <div className="banner"><h3><Target/>Predict the next over</h3>
            <span>{next?'Innings '+next.innings+' · Over '+next.over:'Final over'}</span><i className="ball"/></div>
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
            <strong>{p.points==null?'Pending':'+'+p.points+' pts'}</strong></div>)}
        </section>:rankings}
      </div>
    </main>
    {modal && <Account session={session} save={save} close={()=>open(false)}/>}
  </>
}

createRoot(document.getElementById('root')).render(<MatchCentre />)
