import { useState, useEffect, useRef } from 'react'
import AvatarBubble from './AvatarBubble'

export default function RoomTopBar({ roomCode, players, currentPlayerId, onLeaveRoom, episode = 1 }) {
  const [friendsOpen, setFriendsOpen] = useState(false)
  const friendsRef = useRef(null)

  useEffect(() => {
    if (!friendsOpen) return
    const handler = (e) => {
      if (friendsRef.current && !friendsRef.current.contains(e.target)) {
        setFriendsOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [friendsOpen])

  const friendCount = players.length
  const friendLabel = friendCount === 1 ? 'friend' : 'friends'

  // Current user first in dropdown
  const sortedPlayers = [
    players.find(p => p.id === currentPlayerId),
    ...players.filter(p => p.id !== currentPlayerId),
  ].filter(Boolean)

  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="topbar-logo">🌴 The Villa</span>
        <span className="topbar-code">{roomCode}</span>
        <span className="topbar-episode">Ep. {episode}</span>
        <span className="topbar-hint">Share this code with friends.</span>
      </div>

      {/* Desktop: avatar bubbles */}
      <div className="topbar-players">
        {players.map(p => (
          <AvatarBubble
            key={p.id}
            player={p}
            isCurrent={p.id === currentPlayerId}
            size={46}
          />
        ))}
      </div>

      {/* Mobile: compact friends button + dropdown */}
      <div className="topbar-friends" ref={friendsRef}>
        <button
          className="topbar-friends-btn"
          onClick={() => setFriendsOpen(o => !o)}
        >
          {friendCount} {friendLabel}
        </button>
        {friendsOpen && (
          <div className="topbar-friends-dropdown">
            {sortedPlayers.map(p => (
              <div key={p.id} className="topbar-friends-item">
                <AvatarBubble player={p} isCurrent={p.id === currentPlayerId} size={28} />
                <span className="topbar-friends-name">{p.name}</span>
                {p.id === currentPlayerId && (
                  <span className="topbar-friends-you">You</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <button className="topbar-leave" onClick={onLeaveRoom}>
        Leave Room
      </button>
    </header>
  )
}
