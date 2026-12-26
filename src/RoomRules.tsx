import { Check, ShieldCheck, VenetianMask } from 'lucide-react'
import { type GameMode, type RoomSettings } from '../shared/protocol'
import { t } from './i18n'
import { HelpButton } from './ui'
import type { RoomProps } from './Room'

export function modeName(mode: GameMode) {
  return mode === 'bluff' ? t('Bluff', 'ブラフ', '唬牌') : t('Honest', '正直', '诚实')
}

export function modeHint(mode: GameMode) {
  return mode === 'bluff'
    ? t('You can ask even with a playable hand, but you can’t bluff on two turns in a row.',
      '出せるカードがあっても1枚もらえます。ただし、自分の番に2回続けてブラフはできません。',
      '有牌可出时也能要牌，但不能连续两个自己的回合都唬牌。')
    : t('You can ask for a card only when you have no legal play.',
      '出せるカードがないときだけ、1枚もらえます。', '只有无牌可出时才能要牌。')
}

type RulesProps = {
  settings: RoomSettings
  onChange?: (patch: Partial<RoomSettings>) => void
  next?: boolean
}

// A spectator or non-host gets a compact summary, never a personal override.
export function Rules({ settings, onChange, next = false }: RulesProps) {
  const { mode, autoSevens } = settings
  const label = next ? t('Next round', '次の局', '下一局') : t('Room settings', 'ルーム設定', '房间设置')
  const auto = t('Auto 7s', '7を自動', '自动出 7')
  const Icon = mode === 'bluff' ? VenetianMask : ShieldCheck
  if (!onChange) return <div className="room-rules summary" aria-live="polite" aria-label={label} role="group">
    <span title={modeHint(mode)}><Icon/>{modeName(mode)}<HelpButton modes/></span>
    <span>{autoSevens ? <><Check/>{auto}</> : t('Manual 7s', '7を手動', '手动出 7')}</span>
  </div>
  return <div className="room-rules editable" role="group" aria-label={label}>
    {next && <span className="rules-label">{label}</span>}
    <div className="mode-picker">
      <div className="mode-options" role="group" aria-label={t('Game mode', 'ゲームモード', '游戏模式')}>
        {(['honest','bluff'] as const).map(option =>
          <button type="button" key={option} aria-pressed={mode === option} title={modeHint(option)}
            onClick={() => { if (mode !== option) onChange({mode:option}) }}>
            {option === 'bluff' ? <VenetianMask/> : <ShieldCheck/>}{modeName(option)}
          </button>)}
      </div>
      <HelpButton modes/>
    </div>
    <button className="auto-seven" type="button" role="switch" aria-checked={autoSevens}
      aria-label={t('Auto-play sevens', '7を自動で出す', '自动打出 7')}
      onClick={() => onChange({autoSevens:!autoSevens})}>{auto}<span/></button>
  </div>
}

export function RoomRules({ room, send }: RoomProps) {
  const edit = room.isHost && ['lobby','countdown','finished'].includes(room.phase)
  return <Rules settings={room.settings} next={room.phase === 'finished'}
    onChange={edit ? settings => send({type:'settings', settings}) : undefined}/>
}
