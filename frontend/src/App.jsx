import { useState, useEffect, useCallback } from 'react'
import { createEntry, getEntries, analyzeEntry, getInsights, analyzeTextStream } from './api'
import './App.css'

const AMBIENCIES = [
  { value: 'forest', label: 'Forest', icon: '🌲', color: 'var(--forest)' },
  { value: 'ocean', label: 'Ocean', icon: '🌊', color: 'var(--ocean)' },
  { value: 'mountain', label: 'Mountain', icon: '⛰️', color: 'var(--mountain)' },
]

const EMOTION_COLORS = {
  calm: '#3fb950', peaceful: '#3fb950', content: '#3fb950', joyful: '#ffa657',
  happy: '#ffa657', excited: '#ffa657', anxious: '#f85149', stressed: '#f85149',
  sad: '#58a6ff', melancholic: '#bc8cff', reflective: '#bc8cff', default: '#8b949e'
}

function emotionColor(e) {
  if (!e) return EMOTION_COLORS.default
  return EMOTION_COLORS[e.toLowerCase()] || EMOTION_COLORS.default
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export default function App() {
  const [userId] = useState(() => localStorage.getItem('userId') || (() => {
    const id = 'user_' + Math.random().toString(36).slice(2, 9)
    localStorage.setItem('userId', id)
    return id
  })())

  const [tab, setTab] = useState('write')
  const [entries, setEntries] = useState([])
  const [insights, setInsights] = useState(null)
  const [loading, setLoading] = useState(false)
  const [analyzingId, setAnalyzingId] = useState(null)

  // Write form
  const [text, setText] = useState('')
  const [ambience, setAmbience] = useState('forest')
  const [submitMsg, setSubmitMsg] = useState('')

  // Stream analyze
  const [streamText, setStreamText] = useState('')
  const [streamResult, setStreamResult] = useState(null)
  const [streaming, setStreaming] = useState(false)

  const loadEntries = useCallback(async () => {
    try {
      const data = await getEntries(userId)
      setEntries(data.entries)
    } catch (e) { console.error(e) }
  }, [userId])

  const loadInsights = useCallback(async () => {
    try {
      const data = await getInsights(userId)
      setInsights(data)
    } catch (e) { console.error(e) }
  }, [userId])

  useEffect(() => {
    if (tab === 'entries') loadEntries()
    if (tab === 'insights') loadInsights()
  }, [tab, loadEntries, loadInsights])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!text.trim()) return
    setLoading(true)
    setSubmitMsg('')
    try {
      await createEntry(userId, ambience, text)
      setText('')
      setSubmitMsg('Entry saved ✓')
      setTimeout(() => setSubmitMsg(''), 3000)
    } catch (err) {
      setSubmitMsg('Error: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleAnalyzeEntry(id) {
    setAnalyzingId(id)
    try {
      const updated = await analyzeEntry(id)
      setEntries(prev => prev.map(e => e.id === id ? updated : e))
    } catch (err) {
      alert('Analysis failed: ' + err.message)
    } finally {
      setAnalyzingId(null)
    }
  }

  async function handleStreamAnalyze(e) {
    e.preventDefault()
    if (!streamText.trim()) return
    setStreaming(true)
    setStreamResult(null)
    let tokens = ''
    try {
      for await (const chunk of analyzeTextStream(streamText)) {
        if (chunk.token) {
          tokens += chunk.token
        }
        if (chunk.done) {
          if (chunk.result) setStreamResult(chunk.result)
          else if (chunk.error) setStreamResult({ error: chunk.error })
        }
      }
    } catch (err) {
      setStreamResult({ error: err.message })
    } finally {
      setStreaming(false)
    }
  }

  const ambienceInfo = AMBIENCIES.find(a => a.value === ambience)

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="logo">
            <span className="logo-leaf">✦</span>
            <span className="logo-text">ArvyaX</span>
            <span className="logo-sub">Nature Journal</span>
          </div>
          <div className="user-badge">
            <span className="user-dot"></span>
            <span>{userId}</span>
          </div>
        </div>
      </header>

      <nav className="tabs">
        {['write', 'entries', 'insights', 'analyze'].map(t => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t === 'write' && '✍️ '}
            {t === 'entries' && '📖 '}
            {t === 'insights' && '✨ '}
            {t === 'analyze' && '🔬 '}
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>

      <main className="main">

        {/* ── WRITE TAB ── */}
        {tab === 'write' && (
          <section className="card fade-in">
            <h2 className="section-title">New Journal Entry</h2>
            <form onSubmit={handleSubmit} className="write-form">
              <div className="ambience-picker">
                {AMBIENCIES.map(a => (
                  <button
                    key={a.value}
                    type="button"
                    className={`ambience-btn ${ambience === a.value ? 'active' : ''}`}
                    style={{ '--color': a.color }}
                    onClick={() => setAmbience(a.value)}
                  >
                    <span className="ambience-icon">{a.icon}</span>
                    <span>{a.label}</span>
                  </button>
                ))}
              </div>

              <div className="textarea-wrap">
                <div className="ambience-tag" style={{ color: ambienceInfo.color }}>
                  {ambienceInfo.icon} {ambienceInfo.label} session
                </div>
                <textarea
                  value={text}
                  onChange={e => setText(e.target.value)}
                  placeholder="Describe what you felt, saw, and experienced..."
                  rows={7}
                  className="journal-textarea"
                  required
                />
                <div className="char-count">{text.length} chars</div>
              </div>

              <button type="submit" className="btn-primary" disabled={loading || !text.trim()}>
                {loading ? <span className="spinner" /> : 'Save Entry'}
              </button>
              {submitMsg && <div className="submit-msg">{submitMsg}</div>}
            </form>
          </section>
        )}

        {/* ── ENTRIES TAB ── */}
        {tab === 'entries' && (
          <section className="fade-in">
            <div className="section-header">
              <h2 className="section-title">Your Entries</h2>
              <button className="btn-ghost" onClick={loadEntries}>↻ Refresh</button>
            </div>
            {entries.length === 0
              ? <div className="empty-state">No entries yet. Write your first one!</div>
              : (
                <div className="entries-list">
                  {entries.map(entry => (
                    <div key={entry.id} className="entry-card fade-in">
                      <div className="entry-header">
                        <div className="entry-meta">
                          <span className="ambience-chip" style={{
                            '--color': AMBIENCIES.find(a => a.value === entry.ambience)?.color
                          }}>
                            {AMBIENCIES.find(a => a.value === entry.ambience)?.icon} {entry.ambience}
                          </span>
                          <span className="entry-time">{timeAgo(entry.createdAt)}</span>
                        </div>
                        {entry.emotion && (
                          <span className="emotion-badge" style={{ '--ec': emotionColor(entry.emotion) }}>
                            {entry.emotion}
                          </span>
                        )}
                      </div>

                      <p className="entry-text">{entry.text}</p>

                      {entry.summary && (
                        <p className="entry-summary">💭 {entry.summary}</p>
                      )}

                      {entry.keywords && (
                        <div className="keywords">
                          {entry.keywords.map(k => (
                            <span key={k} className="keyword">#{k}</span>
                          ))}
                        </div>
                      )}

                      {!entry.emotion && (
                        <button
                          className="btn-analyze"
                          onClick={() => handleAnalyzeEntry(entry.id)}
                          disabled={analyzingId === entry.id}
                        >
                          {analyzingId === entry.id ? <><span className="spinner-sm" /> Analyzing…</> : '⚡ Analyze'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )
            }
          </section>
        )}

        {/* ── INSIGHTS TAB ── */}
        {tab === 'insights' && (
          <section className="fade-in">
            <div className="section-header">
              <h2 className="section-title">Your Insights</h2>
              <button className="btn-ghost" onClick={loadInsights}>↻ Refresh</button>
            </div>
            {!insights
              ? <div className="empty-state">Loading insights...</div>
              : insights.totalEntries === 0
              ? <div className="empty-state">Write and analyze some entries to see insights!</div>
              : (
                <div className="insights-grid">
                  <div className="insight-card">
                    <div className="insight-value">{insights.totalEntries}</div>
                    <div className="insight-label">Total Entries</div>
                  </div>
                  <div className="insight-card">
                    <div className="insight-value" style={{ color: emotionColor(insights.topEmotion) }}>
                      {insights.topEmotion || '—'}
                    </div>
                    <div className="insight-label">Top Emotion</div>
                  </div>
                  <div className="insight-card">
                    <div className="insight-value" style={{
                      color: AMBIENCIES.find(a => a.value === insights.mostUsedAmbience)?.color
                    }}>
                      {insights.mostUsedAmbience
                        ? `${AMBIENCIES.find(a => a.value === insights.mostUsedAmbience)?.icon} ${insights.mostUsedAmbience}`
                        : '—'}
                    </div>
                    <div className="insight-label">Favourite Ambience</div>
                  </div>

                  {insights.recentKeywords?.length > 0 && (
                    <div className="insight-card wide">
                      <div className="insight-label" style={{ marginBottom: '12px' }}>Recent Keywords</div>
                      <div className="keywords">
                        {insights.recentKeywords.map(k => (
                          <span key={k} className="keyword large">#{k}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {insights.emotionTrend?.length > 0 && (
                    <div className="insight-card wide">
                      <div className="insight-label" style={{ marginBottom: '12px' }}>Emotion Trend (recent)</div>
                      <div className="trend">
                        {insights.emotionTrend.map((e, i) => (
                          <div key={i} className="trend-dot" style={{ '--ec': emotionColor(e.emotion) }}>
                            <div className="trend-circle" />
                            <span className="trend-label">{e.emotion}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            }
          </section>
        )}

        {/* ── ANALYZE TAB (streaming demo) ── */}
        {tab === 'analyze' && (
          <section className="card fade-in">
            <h2 className="section-title">Analyze Any Text</h2>
            <p className="section-desc">Streaming LLM analysis powered by Claude</p>
            <form onSubmit={handleStreamAnalyze} className="write-form">
              <textarea
                value={streamText}
                onChange={e => setStreamText(e.target.value)}
                placeholder="Paste any journal text to analyze its emotional content..."
                rows={5}
                className="journal-textarea"
                required
              />
              <button type="submit" className="btn-primary" disabled={streaming || !streamText.trim()}>
                {streaming ? <><span className="spinner" /> Analyzing…</> : '⚡ Analyze with AI'}
              </button>
            </form>

            {(streaming || streamResult) && (
              <div className="stream-result fade-in">
                {streamResult?.error && <div className="error">{streamResult.error}</div>}
                {streamResult && !streamResult.error && (
                  <>
                    <div className="result-row">
                      <span className="result-label">Emotion</span>
                      <span className="emotion-badge large" style={{ '--ec': emotionColor(streamResult.emotion) }}>
                        {streamResult.emotion}
                      </span>
                    </div>
                    <div className="result-row">
                      <span className="result-label">Summary</span>
                      <span className="result-val">{streamResult.summary}</span>
                    </div>
                    <div className="result-row">
                      <span className="result-label">Keywords</span>
                      <div className="keywords">
                        {streamResult.keywords?.map(k => <span key={k} className="keyword">#{k}</span>)}
                      </div>
                    </div>
                    {streamResult.cached && (
                      <div className="cache-badge">⚡ Served from cache</div>
                    )}
                  </>
                )}
                {streaming && !streamResult && (
                  <div className="analyzing-msg">
                    <span className="shimmer">Processing with AI…</span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

      </main>
    </div>
  )
}
