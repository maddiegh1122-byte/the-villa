import { useState } from 'react'
import { supabase } from '../lib/supabaseClient'

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}

export default function LandingPage({ onRoomReady }) {
  const [joinCode, setJoinCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleCreate = async () => {
    setLoading(true)
    setError('')
    try {
      const roomCode = generateRoomCode()
      const { data, error: err } = await supabase
        .from('rooms')
        .insert({ room_code: roomCode })
        .select()
        .single()

      if (err) throw err
      onRoomReady({ roomId: data.id, roomCode: data.room_code, mode: 'created' })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleJoin = async () => {
    const code = joinCode.trim().toUpperCase()
    if (!code) return
    setLoading(true)
    setError('')
    try {
      const { data, error: err } = await supabase
        .from('rooms')
        .select()
        .eq('room_code', code)
        .single()

      if (err || !data) throw new Error('Room not found. Check your code and try again.')
      onRoomReady({ roomId: data.id, roomCode: data.room_code, mode: 'joined' })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="landing-root">
      <div className="landing-content">
        <p className="landing-eyebrow">Live Action</p>
        <h1 className="landing-headline">The Villa</h1>
        <p className="landing-sub">
          Move your avatar, vote on the chaos, and see exactly where your friends
          stand during reality TV night.
        </p>

        <div className="landing-cards">
          <div className="landing-card">
            <h2>Host a Room</h2>
            <p>Start a new watch party. Share your code with friends to get them in.</p>
            <button
              className="btn btn-primary btn-full"
              onClick={handleCreate}
              disabled={loading}
            >
              {loading ? 'Creating…' : 'Create a Room'}
            </button>
          </div>

          <div className="landing-or-divider"><span>or</span></div>

          <div className="landing-card">
            <h2>Join a Room</h2>
            <p>Got a code from your host? Jump right in.</p>
            <div className="join-input-row">
              <input
                className="code-input"
                type="text"
                placeholder="Enter code"
                value={joinCode}
                onChange={e => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === 'Enter' && handleJoin()}
                maxLength={6}
                spellCheck={false}
              />
              <button
                className="btn btn-secondary"
                onClick={handleJoin}
                disabled={loading || !joinCode.trim()}
              >
                Join
              </button>
            </div>
          </div>
        </div>

        {error && <div className="error-banner">⚠️ {error}</div>}

        <div className="landing-steps">
          <div className="landing-step">
            <div className="landing-step-num">1</div>
            <div className="landing-step-label">Create a room</div>
          </div>
          <div className="landing-step-divider" />
          <div className="landing-step">
            <div className="landing-step-num">2</div>
            <div className="landing-step-label">Share the code</div>
          </div>
          <div className="landing-step-divider" />
          <div className="landing-step">
            <div className="landing-step-num">3</div>
            <div className="landing-step-label">React live with your friends</div>
          </div>
        </div>

        <p className="landing-disclaimer">
          An independent reality-TV watch-party game. Not affiliated with any show, network, or streaming platform.
        </p>
      </div>
    </div>
  )
}
