import { useState, useEffect } from 'react'
import { supabase } from './lib/supabaseClient'
import LandingPage from './components/LandingPage'
import ProfileSetup from './components/ProfileSetup'
import RoomPage from './components/RoomPage'

function App() {
  const [view, setView] = useState(() => {
    const hasUrlRoom = new URLSearchParams(window.location.search).get('room')
    const hasSavedSession =
      localStorage.getItem('villa_room_id') && localStorage.getItem('villa_player_id')
    return hasUrlRoom || hasSavedSession ? 'loading' : 'landing'
  })
  const [roomData, setRoomData] = useState(null)
  const [playerData, setPlayerData] = useState(null)

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('room')
    const savedRoomId = localStorage.getItem('villa_room_id')
    const savedPlayerId = localStorage.getItem('villa_player_id')

    if (!code && !savedRoomId && !savedPlayerId) {
      setView('landing')
      return
    }

    ;(async () => {
      if (code) {
        // Invited via ?room= link
        const { data: room, error } = await supabase
          .from('rooms')
          .select()
          .eq('room_code', code.toUpperCase())
          .single()

        if (error || !room) {
          setView('landing')
          return
        }

        // If saved session matches this room, skip profile setup
        if (savedRoomId === room.id && savedPlayerId) {
          const { data: player } = await supabase
            .from('players')
            .select()
            .eq('id', savedPlayerId)
            .single()

          if (player) {
            setRoomData({ roomId: room.id, roomCode: room.room_code, currentEpisode: room.current_episode ?? 1, mode: 'joined' })
            setPlayerData({ playerId: player.id, name: player.name, avatarUrl: player.avatar_url })
            setView('room')
            return
          }
        }

        setRoomData({ roomId: room.id, roomCode: room.room_code, currentEpisode: room.current_episode ?? 1, mode: 'joined' })
        setView('profile')
      } else {
        // Reload / return visit — restore from saved session
        const { data: room } = await supabase
          .from('rooms')
          .select()
          .eq('id', savedRoomId)
          .single()

        if (!room) {
          localStorage.removeItem('villa_room_id')
          localStorage.removeItem('villa_player_id')
          setView('landing')
          return
        }

        const { data: player } = await supabase
          .from('players')
          .select()
          .eq('id', savedPlayerId)
          .single()

        if (!player) {
          localStorage.removeItem('villa_room_id')
          localStorage.removeItem('villa_player_id')
          setView('landing')
          return
        }

        setRoomData({ roomId: room.id, roomCode: room.room_code, currentEpisode: room.current_episode ?? 1, mode: 'joined' })
        setPlayerData({ playerId: player.id, name: player.name, avatarUrl: player.avatar_url })
        setView('room')
      }
    })()
  }, [])

  const handleRoomReady = (data) => {
    setRoomData(data)
    setView('profile')
  }

  const handleProfileSaved = (player) => {
    setPlayerData(player)
    setView('room')
  }

  const handleLeaveRoom = () => {
    localStorage.removeItem('villa_room_id')
    localStorage.removeItem('villa_player_id')
    setRoomData(null)
    setPlayerData(null)
    setView('landing')
  }

  if (view === 'loading') {
    return (
      <div className="board-loading">
        <div className="board-loading-inner">🌴 Loading your villa…</div>
      </div>
    )
  }

  if (view === 'profile' && roomData) {
    return <ProfileSetup roomData={roomData} onProfileSaved={handleProfileSaved} />
  }

  if (view === 'room' && roomData && playerData) {
    return <RoomPage roomData={roomData} playerData={playerData} onLeaveRoom={handleLeaveRoom} />
  }

  return <LandingPage onRoomReady={handleRoomReady} />
}

export default App
