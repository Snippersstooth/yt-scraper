import { useState, useRef } from 'react'

// ── SVG Icons ─────────────────────────────────────────────────────
const Icons = {
  search: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  loader: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="spin"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"/><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"/></svg>,
  film: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>,
  hash: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/></svg>,
  fileText: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>,
  table: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>,
  code: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>,
  upload: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>,
  zap: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>,
}

// ── Helpers ────────────────────────────────────────────────────────
function fmtNum(n) {
  if (!n && n !== 0) return '—'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K'
  return n.toLocaleString()
}

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' })
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

function toCSV(videos) {
  const h = ['ID','Title','Views','Likes','Duration','Published','Transcript']
  const rows = videos.map(v => [
    v.id,
    `"${(v.title||'').replace(/"/g,'""')}"`,
    v.views, v.likes, v.duration, v.publishedAt,
    `"${(v.transcript||'').replace(/"/g,'""').replace(/\n/g,' ')}"`
  ])
  return [h,...rows].map(r=>r.join(',')).join('\n')
}

function toTranscripts(videos) {
  return videos.map(v =>
    `=== ${v.title} (${v.id}) ===\n${v.transcript || 'No transcript available.'}\n`
  ).join('\n')
}

// ── App ───────────────────────────────────────────────────────────
export default function App() {
  const [url, setUrl] = useState('')
  const [videoType, setVideoType] = useState('shorts')
  const [maxVideos, setMaxVideos] = useState(10)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('')
  const [results, setResults] = useState(null)
  const [error, setError] = useState(null)
  const [logs, setLogs] = useState([])
  const progressRef = useRef(null)
  const termRef = useRef(null)
  const logsRef = useRef([])

  function log(msg, tag = 'SYS') {
    const t = new Date().toLocaleTimeString('en-US', { hour12: false, hour:'2-digit', minute:'2-digit', second:'2-digit' })
    const entry = { t, tag, msg }
    logsRef.current = [...logsRef.current, entry]
    setLogs([...logsRef.current])
    setTimeout(() => termRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
  }

  function startProgress() {
    setProgress(0)
    const steps = [
      { p: 15, s: 'Resolving channel...', d: 600 },
      { p: 35, s: 'Fetching video list...', d: 1500 },
      { p: 50, s: 'Getting audio URLs...', d: 3000 },
    ]
    let i = 0
    progressRef.current = setInterval(() => {
      if (i < steps.length) {
        setProgress(steps[i].p)
        setStatus(steps[i].s)
        log(steps[i].s, ['RESOLVE','FETCH','AUDIO'][i])
        i++
      }
    }, 1200)
  }

  function stopProgress() {
    clearInterval(progressRef.current)
  }

  async function handleSubmit() {
    if (!url.trim()) return
    setError(null); setResults(null); setLoading(true)
    logsRef.current = []
    setLogs([])
    log(`Starting scrape: ${url.slice(0, 45)}...`, 'START')
    startProgress()

    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelUrl: url, videoType, maxVideos: Number(maxVideos) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Scrape failed')

      stopProgress()
      setProgress(100)
      setStatus('Done!')
      
      const transcribed = data.videos.filter(v => v.transcript).length
      log(`Successfully scraped ${data.videos.length} videos. ${transcribed} transcribed with fal.ai`, 'DONE')
      
      setLoading(false)
      setResults(data.videos)

    } catch (e) {
      stopProgress()
      setLoading(false)
      setError(e.message)
    }
  }

  return (
    <div className="app">
      {/* HEADER */}
      <header className="header">
        <div className="header-brand">{Icons.zap}<h1>YouTube Scraper</h1></div>
        <p>Extract videos, transcripts & analytics from any channel</p>
      </header>

      {/* FORM */}
      <div className="form-card">
        <div className="url-row">
          <input
            className="url-input"
            type="text"
            placeholder="https://www.youtube.com/@channel"
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !loading && handleSubmit()}
          />
          <button className="submit-btn" onClick={handleSubmit} disabled={loading || !url.trim()}>
            {loading ? Icons.loader : Icons.upload}
          </button>
        </div>
        <div className="options-row">
          <div className="option-group">
            <label className="option-label">{Icons.film} Video Type</label>
            <select className="select" value={videoType} onChange={e => setVideoType(e.target.value)}>
              <option value="videos">Videos</option>
              <option value="shorts">Shorts</option>
              <option value="all">All</option>
            </select>
          </div>
          <div className="option-group">
            <label className="option-label">{Icons.hash} Max Videos</label>
            <select className="select" value={maxVideos} onChange={e => setMaxVideos(e.target.value)}>
              {[5,10,20,30,50].map(n => <option key={n} value={n}>{n} videos</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* ERROR */}
      {error && (
        <div className="error-card">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>{error}</span>
        </div>
      )}

      {/* LOADING */}
      {loading && (
        <div className="loading-section">
          <div className="loading-header">
            <div className="loading-dot" />
            <span className="loading-title">Scraping Channel...</span>
          </div>
          <p className="loading-status">{status}</p>
          <div className="progress-bar-wrap">
            <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <span className="progress-pct">{progress}%</span>

          <div className="terminal">
            {logs.map((l, i) => (
              <div key={i} className="term-line">
                <span className="term-time">{l.t}</span>
                <span className="term-tag">[{l.tag}]</span>
                <span className="term-msg">{l.msg}</span>
              </div>
            ))}
            <div className="term-line"><span className="term-cursor" /></div>
            <div ref={termRef} />
          </div>
        </div>
      )}

      {/* RESULTS */}
      {results && !loading && (
        <div className="results-section">
          <div className="results-header">
            <span className="results-count">{results.length} video{results.length !== 1 ? 's' : ''} scraped</span>
            <div className="export-buttons">
              <button className="export-btn" onClick={() => downloadFile(toTranscripts(results), 'transcripts.txt', 'text/plain')}>
                {Icons.fileText} Transcripts
              </button>
              <button className="export-btn" onClick={() => downloadFile(toCSV(results), 'scrape.csv', 'text/csv')}>
                {Icons.table} CSV
              </button>
              <button className="export-btn" onClick={() => downloadFile(JSON.stringify(results,null,2), 'scrape.json', 'application/json')}>
                {Icons.code} JSON
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th>Thumbnail</th><th>Title</th><th>Views</th><th>Likes</th>
                  <th>Duration</th><th>Published</th><th>Transcript</th>
                </tr>
              </thead>
              <tbody>
                {results.map(v => (
                  <tr key={v.id}>
                    <td className="thumb-cell">
                      {v.thumbnail
                        ? <img className="thumb-img" src={v.thumbnail} alt="" loading="lazy" />
                        : <div className="thumb-placeholder">▶</div>
                      }
                    </td>
                    <td className="title-cell">
                      <a className="video-title" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener noreferrer">
                        {v.title}
                      </a>
                    </td>
                    <td><span className="stat-badge">{fmtNum(v.views)}</span></td>
                    <td><span className="stat-badge likes">{fmtNum(v.likes)}</span></td>
                    <td><span className="duration-text">{v.duration}</span></td>
                    <td><span className="date-text">{fmtDate(v.publishedAt)}</span></td>
                    <td>
                      {v.transcript
                        ? <span className="transcript-preview">{v.transcript.slice(0, 120)}...</span>
                        : <span className="transcript-na">Transcribing...</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
