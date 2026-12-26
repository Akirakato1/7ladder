import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import type { CardRequest, RoomView } from '../shared/protocol'
import { Avatar } from './Avatar'
import { t } from './i18n'
import './handoff.css'

// Only public seat IDs are needed for the animation. A later snapshot of a
// completed exchange (including opening the board mid-game) isn't an event.
export function BoardHandoff({ room, children }: { room: RoomView; children: ReactNode }) {
  const { request, lastGift, step, paused, round } = room
  const pending = useRef<CardRequest | null>(null)
  const [sent, setSent] = useState<CardRequest | null>(null)
  useLayoutEffect(() => {
    const from = pending.current
    pending.current = paused ? null : request
    if (paused || request) setSent(null)
    else if (from && lastGift && from.giverId === lastGift.giverId && from.askerId === lastGift.askerId) {
      setSent(lastGift)
    }
  }, [request, lastGift, paused])
  useEffect(() => {
    if (!sent) return
    const timer = window.setTimeout(() => setSent(null), 1100)
    return () => window.clearTimeout(timer)
  }, [sent])

  const pair = request ?? sent
  if (!pair || paused) return children
  const giver = room.players.find(p => p.id === pair.giverId)
  const receiver = room.players.find(p => p.id === pair.askerId)
  if (!giver || !receiver) return children
  const waiting = !!request
  return <div className="board-handoff" data-stage={waiting ? 'waiting' : 'sent'} aria-atomic="true">
    <div className="eyebrow">{waiting ? t('Card requested', 'カード待ち', '有人要牌') : t('Card sent', 'カードを渡しました', '已给牌')}</div>
    <div className="handoff-route" role="img" aria-label={t(
      `From ${giver.name} to ${receiver.name}`, `${giver.name}さんから${receiver.name}さんへ`, `从 ${giver.name} 到 ${receiver.name}`
    )}>
      <bdi>{giver.name}</bdi><ArrowRight aria-hidden="true"/><bdi>{receiver.name}</bdi>
    </div>
    <HandoffPop key={waiting ? round + '-' + step : 'sent'} waiting={waiting}>
      <div className="handoff-giver">
        <div className="handoff-face"><Avatar avatar={giver.avatar} mood="give"/></div>
        <small>{waiting ? t('Giving', '渡す人', '给牌方') : t('Gave', '渡した人', '已给牌')}</small>
        <bdi data-long={Array.from(giver.name).length > 10}>{giver.name}</bdi>
      </div>
      <div className="handoff-path">
        <svg viewBox="0 0 160 42" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 21H148 M130 4L149 21 130 38"/>
        </svg>
        <div className="handoff-card">
          <svg viewBox="0 0 60 84" fill="currentColor">
            <rect x="5" y="5" width="50" height="74" rx="4" fill="none" stroke="currentColor" strokeWidth="2"/>
            <path d="M30 13Q32 38 49 42Q32 46 30 71Q28 46 11 42Q28 38 30 13M15 12l3 5-3 5-3-5zm30 50 3 5-3 5-3-5z"/>
          </svg>
        </div>
      </div>
      <div className="handoff-receiver">
        <div className="handoff-face">
          <Avatar avatar={receiver.avatar} mood={waiting ? 'ask' : 'play'}/>
          {!waiting && <Check className="handoff-check"/>}
        </div>
        <small>{waiting ? t('Receiving', 'もらう人', '收牌方') : t('Received', 'もらった人', '已收牌')}</small>
        <bdi data-long={Array.from(receiver.name).length > 10}>{receiver.name}</bdi>
      </div>
    </HandoffPop>
  </div>
}

// Free the middle of the table while the giver chooses. The sidebar stays
// visible for the entire request, even with motion disabled.
function HandoffPop({ waiting, children }: { waiting: boolean; children: ReactNode }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setVisible(false), 2000)
    return () => window.clearTimeout(timer)
  }, [waiting])
  return visible ? <div className="handoff-pop" aria-hidden="true">
    <div className="handoff-panel">{children}</div>
  </div> : null
}
