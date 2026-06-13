import { useState, useRef } from 'react'
import { supabase } from '../lib/supabaseClient'

export default function ProfileSetup({ roomData, onProfileSaved }) {
  const [name, setName] = useState('')
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // 'setup' | 'confirm' — confirm shown when an existing player with the same name is found
  const [step, setStep] = useState('setup')
  const [matchedPlayer, setMatchedPlayer] = useState(null)

  const fileInputRef = useRef()

  const handleFileChange = (e) => {
    const file = e.target.files[0]
    if (!file) return
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
  }

  const handleSave = async () => {
    if (!name.trim()) { setError('Please enter your name.'); return }
    setLoading(true)
    setError('')

    try {
      // Check if a player with this name already exists in the room (case-insensitive)
      const { data: existing } = await supabase
        .from('players')
        .select()
        .eq('room_id', roomData.roomId)
        .ilike('name', name.trim())

      if (existing && existing.length > 0) {
        setMatchedPlayer(existing[0])
        setStep('confirm')
        return
      }

      await insertNewPlayer()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const insertNewPlayer = async () => {
    let avatarUrl = null

    if (avatarFile) {
      const ext = avatarFile.name.split('.').pop()
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(fileName, avatarFile, { upsert: false })

      if (uploadErr) throw uploadErr

      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(fileName)
      avatarUrl = urlData.publicUrl
    }

    const { data: player, error: playerErr } = await supabase
      .from('players')
      .insert({ room_id: roomData.roomId, name: name.trim(), avatar_url: avatarUrl })
      .select()
      .single()

    if (playerErr) throw playerErr

    localStorage.setItem('villa_room_id', roomData.roomId)
    localStorage.setItem('villa_player_id', player.id)

    onProfileSaved({ playerId: player.id, name: player.name, avatarUrl: player.avatar_url })
  }

  // User confirms they are the matched existing player
  const handleConfirmExisting = () => {
    localStorage.setItem('villa_room_id', roomData.roomId)
    localStorage.setItem('villa_player_id', matchedPlayer.id)
    onProfileSaved({
      playerId: matchedPlayer.id,
      name: matchedPlayer.name,
      avatarUrl: matchedPlayer.avatar_url,
    })
  }

  // User wants to create a fresh profile instead
  const handleCreateNew = () => {
    setStep('setup')
    setMatchedPlayer(null)
    setError('')
  }

  // ── Confirm step ─────────────────────────────────────────────
  if (step === 'confirm' && matchedPlayer) {
    return (
      <div className="page profile-page">
        <div className="profile-card card">
          <div className="profile-header">
            <div className="card-emoji">👋</div>
            <h1>Welcome back!</h1>
            <div className="room-badge">
              <strong className="badge-code">{roomData.roomCode}</strong>
            </div>
          </div>

          {matchedPlayer.avatar_url ? (
            <img
              src={matchedPlayer.avatar_url}
              alt={matchedPlayer.name}
              className="confirm-avatar"
            />
          ) : (
            <div className="confirm-avatar-fallback">
              {matchedPlayer.name.charAt(0).toUpperCase()}
            </div>
          )}

          <p className="confirm-name">
            Continue as <strong>{matchedPlayer.name}</strong>?
          </p>

          <button className="btn btn-primary btn-full" onClick={handleConfirmExisting}>
            ✅ Yes, that's me
          </button>
          <button className="btn btn-ghost btn-full" onClick={handleCreateNew}>
            Not you? Create a new profile
          </button>
        </div>
      </div>
    )
  }

  // ── Setup step ───────────────────────────────────────────────
  return (
    <div className="page profile-page">
      <div className="profile-card card">
        <div className="profile-header">
          <div className="card-emoji">🌺</div>
          <h1>Set Up Your Profile</h1>
          <div className="room-badge">
            {roomData.mode === 'created' ? '🏠 Room created' : '🎉 Joining room'}
            &nbsp;·&nbsp;
            <strong className="badge-code">{roomData.roomCode}</strong>
          </div>
        </div>

        <button
          type="button"
          className="avatar-upload"
          onClick={() => fileInputRef.current.click()}
          aria-label="Upload avatar photo"
        >
          {avatarPreview ? (
            <img src={avatarPreview} alt="Your avatar" className="avatar-preview" />
          ) : (
            <div className="avatar-placeholder">
              <span className="avatar-placeholder-icon">📸</span>
              <span className="avatar-placeholder-text">Add photo</span>
            </div>
          )}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />

        <div className="form-group">
          <label className="form-label" htmlFor="player-name">Your name</label>
          <input
            id="player-name"
            className="text-input"
            type="text"
            placeholder="e.g. Sasha"
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSave()}
            maxLength={30}
          />
        </div>

        {error && <div className="error-banner">⚠️ {error}</div>}

        <button
          className="btn btn-primary btn-full"
          onClick={handleSave}
          disabled={loading || !name.trim()}
        >
          {loading ? 'Checking…' : '🌴 Enter the Villa'}
        </button>
      </div>
    </div>
  )
}
