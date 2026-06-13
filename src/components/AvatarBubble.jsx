export default function AvatarBubble({ player, isCurrent, size = 32, dimOthers = false }) {
  const cls = [
    'avatar-bubble',
    isCurrent ? 'avatar-bubble--current' : (dimOthers ? 'avatar-bubble--dim' : ''),
  ].filter(Boolean).join(' ')

  return (
    <div
      className={cls}
      style={{ width: size, height: size, fontSize: Math.floor(size * 0.38) + 'px' }}
      data-tooltip={player.name}
    >
      {player.avatar_url
        ? <img src={player.avatar_url} alt={player.name} />
        : player.name.charAt(0).toUpperCase()
      }
    </div>
  )
}
