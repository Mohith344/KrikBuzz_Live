import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'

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

  return <main>
    <header><div className="brand"><span className="logo" aria-hidden="true">K</span>
      <h1>Krikbuzz Live</h1></div><span className="status" role="status">{status}</span></header>
    <section className="scorecard" aria-label="Live scorecard">
      <p className="eyebrow">SIMULATED MATCH · T20</p>
      <h2>{latest ? latest.team+' batting' : 'Mumbai Kites vs Delhi Stars'}</h2>
      <div className="scoreline"><strong>{latest ? latest.runs+'/'+latest.wickets : '–'}</strong>
        <span>{latest ? latest.overs+' overs' : 'Loading score…'}</span></div>
      <p>{latest ? 'Innings '+latest.innings+' · Run rate '+latest.runRate.toFixed(2)+
        (latest.target ? ' · Target '+latest.target : '')+(latest.finished ? ' · Innings complete' : '')
        : 'Waiting for the first delivery'}</p>
    </section>
    <section aria-labelledby="feed-title">
      <h2 id="feed-title">Recent deliveries</h2>
      {balls.length ? <ol className="feed">{balls.map(ball =>
        <li key={ball.seq}><span><b>Over {ball.over}</b><small>{ball.batter} · Ball #{ball.seq}</small></span>
          <span className="outcome">{ball.outcome}</span></li>)}</ol> :
        <p>{status === 'Reconnecting' ? 'Unable to connect. Retrying…' : 'Loading deliveries…'}</p>}
    </section>
  </main>
}

createRoot(document.getElementById('root')).render(<MatchCentre />)

