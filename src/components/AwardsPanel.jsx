import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabaseClient'

const AWARDS = [
  { key: 'red_flag',     emoji: '🚩', label: 'Biggest Red Flag',               couples: false },
  { key: 'delusional',   emoji: '🤡', label: 'Most Delusional',                couples: false },
  { key: 'fan_favorite', emoji: '👑', label: 'Fan Favorite',                   couples: false },
  { key: 'break_up',     emoji: '💔', label: 'Couple Most Likely To Break Up',  couples: true  },
  { key: 'going_home',   emoji: '🏠', label: 'Going Home Next',                couples: false },
]

// Deduplicate couples — returns [{ value: 'Anna|Ben', label: 'Anna + Ben' }]
const buildCoupleOptions = (contestants) => {
  const seen = new Set()
  return contestants.reduce((acc, c) => {
    if (!c.couple) return acc
    const partner = contestants.find(p => p.name === c.couple)
    if (!partner) return acc
    const key = [c.name, partner.name].sort().join('|')
    if (!seen.has(key)) {
      seen.add(key)
      const [n1, n2] = [c.name, partner.name].sort()
      acc.push({ value: key, label: `${n1} + ${n2}` })
    }
    return acc
  }, [])
}

const buildOptions = (award, contestants) => {
  const active = contestants.filter(c => c.active)
  return award.couples
    ? buildCoupleOptions(active)
    : active.map(c => ({ value: c.name, label: c.name }))
}

// Display a vote_value as a human string
const displayValue = (value) =>
  value.includes('|') ? value.split('|').join(' + ') : value

export default function AwardsPanel({ roomId, episode, currentPlayerId, contestants, players = [], addFeedItem = null }) {
  const [awardVotes, setAwardVotes] = useState([])
  const [expandedAward, setExpandedAward] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyVotes, setHistoryVotes] = useState([])

  const playersRef = useRef([])
  useEffect(() => { playersRef.current = players }, [players])

  const fetchVotes = useCallback(async () => {
    const { data } = await supabase
      .from('award_votes')
      .select('*')
      .eq('room_id', roomId)
      .eq('episode', episode)
    setAwardVotes(data ?? [])
  }, [roomId, episode])

  useEffect(() => {
    fetchVotes()

    const channel = supabase
      .channel(`awards:${roomId}:${episode}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'award_votes', filter: `room_id=eq.${roomId}` },
        payload => {
          if (payload.eventType === 'DELETE') {
            setAwardVotes(prev => prev.filter(v => v.id !== payload.old.id))
            return
          }
          if (payload.new.episode !== episode) return
          setAwardVotes(prev => {
            const filtered = prev.filter(
              v => !(v.player_id === payload.new.player_id && v.award_key === payload.new.award_key)
            )
            return [...filtered, payload.new]
          })
          if (addFeedItem && payload.new.player_id !== currentPlayerId) {
            const voter = playersRef.current.find(p => p.id === payload.new.player_id)
            const award = AWARDS.find(a => a.key === payload.new.award_key)
            if (voter && award) {
              addFeedItem(`${voter.name} voted ${displayValue(payload.new.vote_value)} — ${award.label} ${award.emoji}`)
            }
          }
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [fetchVotes, roomId, episode])

  const handleVote = async (awardKey, voteValue) => {
    setAwardVotes(prev => {
      const filtered = prev.filter(
        v => !(v.player_id === currentPlayerId && v.award_key === awardKey)
      )
      return [...filtered, {
        id: `opt-${currentPlayerId}-${awardKey}`,
        room_id: roomId,
        player_id: currentPlayerId,
        episode,
        award_key: awardKey,
        vote_value: voteValue,
      }]
    })

    const { error } = await supabase
      .from('award_votes')
      .upsert(
        { room_id: roomId, player_id: currentPlayerId, episode, award_key: awardKey, vote_value: voteValue },
        { onConflict: 'room_id,player_id,episode,award_key' }
      )

    if (error) {
      console.error('Award vote failed:', error.message)
      fetchVotes()
    }
  }

  const getVoteCounts = (awardKey) => {
    const counts = {}
    awardVotes.filter(v => v.award_key === awardKey).forEach(v => {
      counts[v.vote_value] = (counts[v.vote_value] ?? 0) + 1
    })
    return counts
  }

  const getLeader = (awardKey) => {
    const entries = Object.entries(getVoteCounts(awardKey))
    if (!entries.length) return null
    return entries.sort((a, b) => b[1] - a[1])[0] // [value, count]
  }

  const getMyVote = (awardKey) =>
    awardVotes.find(v => v.player_id === currentPlayerId && v.award_key === awardKey)?.vote_value ?? null

  const openHistory = async () => {
    const { data } = await supabase
      .from('award_votes')
      .select('*')
      .eq('room_id', roomId)
      .lt('episode', episode)
      .order('episode', { ascending: false })
    setHistoryVotes(data ?? [])
    setHistoryOpen(true)
  }

  // Group history by episode → award_key → vote_value counts
  const pastEpisodes = (() => {
    const eps = {}
    historyVotes.forEach(v => {
      eps[v.episode] ??= {}
      eps[v.episode][v.award_key] ??= {}
      eps[v.episode][v.award_key][v.vote_value] =
        (eps[v.episode][v.award_key][v.vote_value] ?? 0) + 1
    })
    return Object.keys(eps)
      .map(Number)
      .sort((a, b) => b - a)
      .map(ep => ({
        episode: ep,
        results: AWARDS.map(a => {
          const counts = eps[ep]?.[a.key] ?? {}
          const entries = Object.entries(counts).sort((x, y) => y[1] - x[1])
          const winner = entries[0]
          return { ...a, winner: winner ? { value: winner[0], count: winner[1] } : null }
        }),
      }))
  })()

  return (
    <div className="awards-inner">
      <div className="awards-top">
        <h2 className="awards-title">Ep. {episode} Awards</h2>
        <button className="awards-history-btn" onClick={openHistory}>
          Past Episodes
        </button>
      </div>

      <div className="awards-list">
        {AWARDS.map(award => {
          const options = buildOptions(award, contestants)
          const leader = getLeader(award.key)
          const myVote = getMyVote(award.key)
          const counts = getVoteCounts(award.key)
          const isExpanded = expandedAward === award.key

          return (
            <div key={award.key} className={`award-item${isExpanded ? ' award-item--expanded' : ''}`}>
              <button className="award-header" onClick={() => setExpandedAward(k => k === award.key ? null : award.key)}>
                <span className="award-emoji">{award.emoji}</span>
                <div className="award-info">
                  <span className="award-label">{award.label}</span>
                  {leader ? (
                    <span className="award-leader">
                      {displayValue(leader[0])} · {leader[1]} vote{leader[1] !== 1 ? 's' : ''}
                    </span>
                  ) : (
                    <span className="award-leader award-leader--empty">No votes yet</span>
                  )}
                </div>
                {myVote && <span className="award-voted-badge">✓</span>}
                <span className="award-chevron">{isExpanded ? '▲' : '▼'}</span>
              </button>

              {isExpanded && (
                <div className="award-options">
                  {options.length === 0 ? (
                    <p className="award-no-options">No eligible options</p>
                  ) : options.map(opt => {
                    const count = counts[opt.value] ?? 0
                    const selected = myVote === opt.value
                    return (
                      <button
                        key={opt.value}
                        className={`award-opt${selected ? ' award-opt--selected' : ''}`}
                        onClick={() => handleVote(award.key, opt.value)}
                      >
                        <span className="award-opt-name">{opt.label}</span>
                        <span className="award-opt-count">{count}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {historyOpen && (
        <div className="awards-history-overlay" onClick={() => setHistoryOpen(false)}>
          <div className="awards-history-modal" onClick={e => e.stopPropagation()}>
            <div className="awards-history-header">
              <h2 className="awards-history-title">Past Episodes</h2>
              <button className="awards-history-close" onClick={() => setHistoryOpen(false)}>✕</button>
            </div>
            <div className="awards-history-body">
              {pastEpisodes.length === 0 ? (
                <p className="awards-history-empty">No past episodes yet.</p>
              ) : pastEpisodes.map(ep => (
                <div key={ep.episode} className="awards-history-ep">
                  <h3 className="awards-history-ep-label">Episode {ep.episode}</h3>
                  {ep.results.map(a => (
                    <div key={a.key} className="awards-history-row">
                      <span className="awards-history-row-emoji">{a.emoji}</span>
                      <span className="awards-history-row-label">{a.label}</span>
                      <span className="awards-history-row-winner">
                        {a.winner ? `${displayValue(a.winner.value)} (${a.winner.count})` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
