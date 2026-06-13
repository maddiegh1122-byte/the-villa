import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabaseClient'
import RoomTopBar from './RoomTopBar'
import AvatarBubble from './AvatarBubble'
import AwardsPanel from './AwardsPanel'

const SENTIMENTS = [
  { key: 'green',    emoji: '🟢', label: 'Green Flag' },
  { key: 'side_eye', emoji: '🟡', label: 'Side Eye'   },
  { key: 'red',      emoji: '🔴', label: 'Red Flag'   },
  { key: 'doghouse', emoji: '🐶', label: 'Doghouse'   },
]

const COLS = 4

export default function RoomPage({ roomData, playerData, onLeaveRoom }) {
  const [contestants, setContestants] = useState([])
  const [players, setPlayers] = useState([])
  const [sentiments, setSentiments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [contestantPage, setContestantPage] = useState(0)
  const [mobileContestantId, setMobileContestantId] = useState(null)
  const [awardsOpen, setAwardsOpen] = useState(false)
  const [feedItem, setFeedItem] = useState(null)
  const [currentEpisode, setCurrentEpisode] = useState(1)

  const playersRef = useRef([])
  const contestantsRef = useRef([])
  const feedTimerRef = useRef(null)

  useEffect(() => { playersRef.current = players }, [players])
  useEffect(() => { contestantsRef.current = contestants }, [contestants])

  const { roomId, roomCode } = roomData
  const currentPlayerId = playerData.playerId

  const addFeedItem = useCallback((text) => {
    if (!text) return
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current)
    const id = `${Date.now()}-${Math.random()}`
    setFeedItem({ id, text })
    feedTimerRef.current = setTimeout(() => setFeedItem(null), 5000)
  }, [])

  const fetchAll = useCallback(async () => {
    const [cRes, pRes, sRes, ssRes] = await Promise.all([
      supabase.from('contestants').select('*').order('display_order'),
      supabase.from('players').select('*').eq('room_id', roomId),
      supabase.from('sentiments').select('*').eq('room_id', roomId),
      supabase.from('show_settings').select('current_episode').eq('id', 'the_villa').single(),
    ])

    if (cRes.error) { setError(cRes.error.message); return }
    setContestants(cRes.data ?? [])
    setPlayers(pRes.data ?? [])
    setSentiments(sRes.data ?? [])
    if (!ssRes.error && ssRes.data?.current_episode != null) {
      setCurrentEpisode(ssRes.data.current_episode)
    }
    setLoading(false)
  }, [roomId])

  useEffect(() => {
    fetchAll()

    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sentiments', filter: `room_id=eq.${roomId}` },
        payload => {
          setSentiments(prev => {
            if (payload.eventType === 'DELETE') return prev.filter(s => s.id !== payload.old.id)
            const filtered = prev.filter(
              s => !(s.player_id === payload.new.player_id && s.contestant_id === payload.new.contestant_id)
            )
            return [...filtered, payload.new]
          })
          if (payload.eventType !== 'DELETE' && payload.new.player_id !== currentPlayerId) {
            const fp = playersRef.current.find(p => p.id === payload.new.player_id)
            const fc = contestantsRef.current.find(c => c.id === payload.new.contestant_id)
            const sd = SENTIMENTS.find(s => s.key === payload.new.sentiment)
            if (fp && fc && sd) addFeedItem(`${fp.name} moved ${fc.name} → ${sd.label}`)
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` },
        payload => {
          setPlayers(prev => {
            if (payload.eventType === 'DELETE') return prev.filter(p => p.id !== payload.old.id)
            const exists = prev.find(p => p.id === payload.new.id)
            if (exists) return prev.map(p => p.id === payload.new.id ? payload.new : p)
            return [...prev, payload.new]
          })
        }
      )
      .subscribe()

    const settingsChannel = supabase
      .channel('show_settings_global')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'show_settings', filter: `id=eq.the_villa` },
        payload => {
          if (payload.new?.current_episode != null) {
            setCurrentEpisode(payload.new.current_episode)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
      supabase.removeChannel(settingsChannel)
    }
  }, [fetchAll, roomId])

  const handleSentimentClick = async (contestantId, sentiment) => {
    setSentiments(prev => {
      const filtered = prev.filter(
        s => !(s.player_id === currentPlayerId && s.contestant_id === contestantId)
      )
      return [...filtered, {
        id: `optimistic-${currentPlayerId}-${contestantId}`,
        room_id: roomId,
        player_id: currentPlayerId,
        contestant_id: contestantId,
        sentiment,
      }]
    })

    const { error: err } = await supabase
      .from('sentiments')
      .upsert(
        { room_id: roomId, player_id: currentPlayerId, contestant_id: contestantId, sentiment },
        { onConflict: 'room_id,player_id,contestant_id' }
      )

    if (err) {
      console.error('Sentiment upsert failed:', err.message)
      fetchAll()
    }
  }

  const getPlayersInCell = (contestantId, sentimentKey) =>
    players.filter(p => {
      const s = sentiments.find(x => x.player_id === p.id && x.contestant_id === contestantId)
      return (s?.sentiment ?? 'side_eye') === sentimentKey
    })

  const isMine = (contestantId, sentimentKey) => {
    const s = sentiments.find(x => x.player_id === currentPlayerId && x.contestant_id === contestantId)
    return (s?.sentiment ?? 'side_eye') === sentimentKey
  }

  // ── Desktop carousel ──────────────────────────────────────────
  const totalPages = Math.max(1, Math.ceil(contestants.length / COLS))
  const safePage = Math.min(contestantPage, totalPages - 1)
  const startIdx = safePage * COLS
  const endIdx = Math.min(startIdx + COLS, contestants.length)
  const visibleContestants = contestants.slice(startIdx, endIdx)
  const emptyCount = COLS - visibleContestants.length

  const prevPage = () => setContestantPage(p => Math.max(0, p - 1))
  const nextPage = () => setContestantPage(p => Math.min(totalPages - 1, p + 1))

  // ── Mobile ────────────────────────────────────────────────────
  const mobileContestant = contestants.find(c => c.id === mobileContestantId) ?? contestants[0] ?? null

  if (loading) {
    return (
      <div className="board-loading">
        <div className="board-loading-inner">🌴 Loading the Villa…</div>
      </div>
    )
  }

  return (
    <div className="board-root">
      <RoomTopBar
        roomCode={roomCode}
        players={players}
        currentPlayerId={currentPlayerId}
        onLeaveRoom={onLeaveRoom}
        episode={currentEpisode}
      />

      {error && <div className="board-error">{error}</div>}

      <main className="board-main">
        {contestants.length === 0 ? (
          <div className="board-empty">
            <div className="board-empty-icon">🏝️</div>
            <p>No contestants yet — add some in Supabase to get started!</p>
          </div>
        ) : (
          <>
            {/* ── Desktop matrix ─────────────────────────────────── */}
            <div className="matrix-wrap">
              {totalPages > 1 && (
                <div className="matrix-nav">
                  <button className="matrix-nav-btn" onClick={prevPage} disabled={safePage === 0} aria-label="Previous">◀</button>
                  <span className="matrix-nav-info">{startIdx + 1}–{endIdx} of {contestants.length}</span>
                  <button className="matrix-nav-btn" onClick={nextPage} disabled={safePage >= totalPages - 1} aria-label="Next">▶</button>
                </div>
              )}

              <div className="matrix">
                <div className="mx-corner" />
                {visibleContestants.map(c => (
                  <div key={c.id} className="mx-head">
                    <div className="mx-head-name">{c.name}</div>
                    <div className="mx-head-couple">
                      {c.couple ? `❤️ ${c.couple}` : 'single'}
                    </div>
                  </div>
                ))}
                {Array.from({ length: emptyCount }, (_, i) => (
                  <div key={`empty-head-${i}`} className="mx-head mx-head--empty" />
                ))}

                {SENTIMENTS.flatMap(s => [
                  <div key={`label-${s.key}`} className="mx-label">
                    <div className="mx-label-inner">
                      <span className="mx-label-emoji">{s.emoji}</span>
                      <span className="mx-label-text">{s.label}</span>
                    </div>
                  </div>,
                  ...visibleContestants.map(c => {
                    const inCell = getPlayersInCell(c.id, s.key)
                    const mine = isMine(c.id, s.key)
                    return (
                      <div
                        key={`${c.id}-${s.key}`}
                        role="button"
                        tabIndex={0}
                        className={`mx-cell mx-cell--${s.key}${mine ? ' mx-cell--mine' : ''}`}
                        onClick={() => handleSentimentClick(c.id, s.key)}
                        onKeyDown={e => e.key === 'Enter' && handleSentimentClick(c.id, s.key)}
                      >
                        {inCell.map(p => (
                          <AvatarBubble key={p.id} player={p} isCurrent={p.id === currentPlayerId} size={56} dimOthers />
                        ))}
                      </div>
                    )
                  }),
                  ...Array.from({ length: emptyCount }, (_, i) => (
                    <div key={`empty-${s.key}-${i}`} className="mx-cell mx-cell--empty" />
                  )),
                ])}
              </div>
            </div>

            {/* ── Desktop awards sidebar ──────────────────────────── */}
            <aside className={`awards-panel${awardsOpen ? ' awards-panel--mobile-open' : ''}`}>
              <div className="awards-sheet-handle" onClick={() => setAwardsOpen(false)} />
              <AwardsPanel
                roomId={roomId}
                episode={currentEpisode}
                currentPlayerId={currentPlayerId}
                contestants={contestants}
                players={players}
                addFeedItem={addFeedItem}
              />
            </aside>

            {/* ── Mobile board ────────────────────────────────────── */}
            <div className="mobile-board">
              <div className="mobile-selector-wrap">
                <div className="mobile-selector">
                  {contestants.map(c => (
                    <button
                      key={c.id}
                      className={`mobile-chip${mobileContestant?.id === c.id ? ' mobile-chip--active' : ''}`}
                      onClick={() => setMobileContestantId(c.id)}
                    >
                      <span className="mobile-chip-name">{c.name}</span>
                      <span className="mobile-chip-couple">
                        {c.couple ? `❤️ ${c.couple}` : 'single'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {mobileContestant && (
                <div className="mobile-rows">
                  <div className="mobile-couple-badge">
                    {mobileContestant.couple
                      ? `❤️ Coupled with ${mobileContestant.couple}`
                      : 'Single'}
                  </div>
                  {SENTIMENTS.map(s => {
                    const inRow = getPlayersInCell(mobileContestant.id, s.key)
                    const mine = isMine(mobileContestant.id, s.key)
                    return (
                      <div
                        key={s.key}
                        role="button"
                        tabIndex={0}
                        className={`mobile-row mobile-row--${s.key}${mine ? ' mobile-row--mine' : ''}`}
                        onClick={() => handleSentimentClick(mobileContestant.id, s.key)}
                        onKeyDown={e => e.key === 'Enter' && handleSentimentClick(mobileContestant.id, s.key)}
                      >
                        <div className="mobile-row-label">
                          <span className="mobile-row-emoji">{s.emoji}</span>
                          <span className="mobile-row-text">{s.label}</span>
                        </div>
                        <div className="mobile-row-avatars">
                          {inRow.map(p => (
                            <AvatarBubble key={p.id} player={p} isCurrent={p.id === currentPlayerId} size={30} dimOthers />
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Mobile awards FAB + backdrop */}
      {contestants.length > 0 && (
        <>
          {awardsOpen && (
            <div className="awards-backdrop" onClick={() => setAwardsOpen(false)} />
          )}
          <button
            className={`awards-fab${awardsOpen ? ' awards-fab--open' : ''}`}
            onClick={() => setAwardsOpen(o => !o)}
          >
            {awardsOpen ? '✕ Close' : '🏆 Episode Awards'}
          </button>
        </>
      )}

      <MovementFeed item={feedItem} />
    </div>
  )
}

function MovementFeed({ item }) {
  if (!item) return null
  return (
    <div className="feed" aria-live="polite" aria-atomic="true">
      <div key={item.id} className="feed-item">{item.text}</div>
    </div>
  )
}
