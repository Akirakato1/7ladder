import { memo, useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Eye, EyeOff, HandHelping, Hourglass, Layers3, Trophy, WifiOff, X } from 'lucide-react'
import { JOKER, MIN_SEATS, type RoomView } from '../shared/protocol'
import type { RoomProps } from './Room'
import { Countdown } from './ui'
import { modeName, RoomRules } from './RoomRules'
import { cardLabel, t } from './i18n'
import LadderBoard from './table/LadderBoard'
import { suitPaths } from './table/tile'
import Hand from './Hand'
import { SeatShuffle } from './SeatShuffle'
import { Avatar } from './Avatar'
import { BoardHandoff } from './BoardHandoff'

export function exchangeRole(room: RoomView) {
  if (!room.me || room.paused || !room.request || room.phase !== 'playing') return
  if (room.me.id === room.request.giverId) return 'giving'
  if (room.me.id === room.request.askerId) return 'waiting'
}

type Props = RoomProps & { offset: number }

function name(room: RoomView, id: string | null) {
  return room.players.find(p => p.id === id)?.name ?? ''
}

function ordinal(place: number) {
  return t(place + (['th', 'st', 'nd', 'rd'][place] ?? 'th'), `${place}位`, `第${place}名`)
}

function roundTitle(round: number) {
  return t(`Round ${round}`, `第${round}局`, `第${round}局`)
}

function sevensCount(count: number) {
  return t(`${count} of 4 down`, `場の7は${count}/4枚`, `已出 ${count}/4 张 7`)
}

function Agari() {
  return <span lang={t('ja', 'ja', 'zh-Hans')}>{t('上がり', '上がり', '已出完')}</span>
}

function CardMark({ card }: { card: string }) {
  const suit = card.slice(-1)
  const color = card === JOKER ? 'joker' : suit === 'H' || suit === 'D' ? 'red' : 'black'
  return <b dir="ltr" className="card-mark" data-ink={color} role="img" aria-label={cardLabel(card)}>
    {card === JOKER ? '★' : <>{card.slice(0, -1)}
      <svg viewBox="-43 -43 86 86" aria-hidden="true"><path fill="currentColor" d={suitPaths[suit]}/></svg>
    </>}
  </b>
}

function PlayMarks({ card, pair }: { card: string; pair: boolean }) {
  return <span className="play-marks">{pair && <><CardMark card={JOKER}/> + </>}<CardMark card={card}/></span>
}

function Receipt({ room }: { room: RoomView }) {
  const gift = room.me?.gift
  if (!gift || room.paused || room.step - gift.step > 1) return null
  const gave = gift.giverId === room.me?.id
  const other = name(room, gave ? gift.askerId : gift.giverId)
  return <div className="receipt" role="status" key={gift.step}>
    {gave ? t('You gave ', `${other}さんに`, `你给了 ${other} 一张`) : t('You received ', `${other}さんから`, `你收到了 ${other} 给的`)}
    <CardMark card={gift.card}/>
    {gave ? t(` to ${other}`, 'を渡しました', '') : t(` from ${other}`, 'をもらいました', '')}
  </div>
}

function Results({ room, send, offset }: Props) {
  // Overall ties share a rank. The latest finish only orders tied rows.
  const ranking = [...room.players].sort((a, b) => b.total - a.total || a.place! - b.place!)
  const winner = ranking.find(p => p.place === 1)!
  const me = ranking.find(p => p.id === room.me?.id)
  const waiting = ranking.filter(p => p.vote === null).length
  const ending = !waiting && ranking.filter(p => p.vote).length < MIN_SEATS
  const yesLabel = t('Yes', 'はい', '是')
  const noLabel = t('No', 'いいえ', '否')
  return <main className={'results' + (me ? ' voting' : '')}>
    <div className="score-title">
      <div className="eyebrow">{t('Overall standings', '総合順位', '总排名')}</div>
      <h2><bdi>{winner.name}</bdi>{t(` wins round ${room.round}!`, `さんが第${room.round}局で1位！`, ` 赢得了第${room.round}局！`)}</h2>
      {room.lastGift && <Receipt room={room}/>}
    </div>
    <div className="score-sheet">
      <table aria-label={t('Round results', '今回の結果', '本局结果')}>
        <thead><tr>
          <th>{t('Rank', '順位', '排名')}</th>
          <th>{t('Player', 'プレイヤー', '玩家')}</th>
          <th>{t('Total', '合計', '总分')}</th>
          <th>{roundTitle(room.round)}</th>
          <th>{t('Vote', '投票', '投票')}</th>
        </tr></thead>
        <tbody>{ranking.map(p => {
          const rank = 1 + ranking.findIndex(other => other.total === p.total)
          return <tr key={p.id} className={p.id === me?.id ? 'self' : ''} data-rank={rank}>
            <td>{rank === 1 && <Trophy className="leader-trophy" aria-label={t('Overall leader', '総合1位', '总分第一')}/>}{ordinal(rank)}</td>
            <td>
              <div className="score-player">
                <span className="score-portrait"><Avatar avatar={p.avatar}/></span>
                <span><strong dir="auto">{p.name}</strong>{p.place !== ranking.length && <small><Agari/></small>}</span>
              </div>
            </td>
            <td className="score-total">{p.total}</td>
            <td>{ordinal(p.place!)} <span className="points">+{p.points}</span></td>
            <td>{p.vote === null
              ? <span>{p.connected ? t('Waiting', '未投票', '待投票') : t('Offline', '切断中', '离线')}</span>
              : p.vote ? <b>{yesLabel}</b> : noLabel}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <div className="rematch">
      {me && <>
        <h3>{t('Play another round?', 'もう一局遊びますか？', '再来一局吗？')}</h3>
        <div className="vote-bar">
          {[true, false].map(yes => <button key={String(yes)} className={me.vote === yes ? 'primary' : 'secondary'}
            aria-pressed={me.vote === yes} onClick={() => send({ type: 'vote', yes, round: room.round })}>
            {yes ? <><Check/>{yesLabel}</> : <><X/>{noLabel}</>}
          </button>)}
        </div>
      </>}
      <p className="vote-status" aria-live="polite">{room.countdownEndsAt
        ? <Countdown key={room.countdownEndsAt} end={room.countdownEndsAt} offset={offset} ending={ending} shuffle={!ending}/>
        : waiting
          ? t('Waiting for ' + waiting + (waiting === 1 ? ' vote' : ' votes'), `あと${waiting}人の投票待ち`, `还有${waiting}人未投票`)
          : t('Checking votes…', '投票を集計中…', '正在计票…')}</p>
      {me && <p>{ending
        ? t('Fewer than three voted yes.', '「はい」が3人未満です。', '同意的玩家不足3人。')
        : me.vote === false
          ? t('You’ll sit out if play continues.', '続く場合は観戦します。', '若继续，你将观战。')
          : t('Three yes votes are needed.', '続けるには「はい」が3人必要です。', '至少需要3人同意。')}
        {t(' You can still change your vote.', 'まだ投票を変更できます。', '仍可改票。')}</p>}
      <RoomRules room={room} send={send}/>
    </div>
  </main>
}

function useExpressions(room: RoomView, offset: number): (id: string) => 'idle' | 'ask' | 'give' | 'play' | 'thinking' {
  const [elapsed, setElapsed] = useState(0)
  const { paused, turnStartedAt, step, round } = room
  useEffect(() => {
    if (paused) return
    const started = turnStartedAt || Date.now() + offset
    const update = () => setElapsed(Math.max(0, Date.now() + offset - started))
    update()
    const timers = [1100, 12000].map(ms => {
      const delay = started + ms - Date.now() - offset
      if (delay > 0) return window.setTimeout(update, delay + 5)
    })
    return () => timers.forEach(timer => clearTimeout(timer))
  }, [round, step, turnStartedAt, paused, offset])
  return (id: string) => {
    if (paused) return 'idle'
    if (elapsed >= 12000 && id === (room.request?.giverId ?? room.turnId)) return 'thinking'
    if (elapsed < 1100) {
      if (room.request) return room.request.askerId === id ? 'ask' : 'idle'
      if (room.lastGift) return room.lastGift.giverId === id ? 'give' : 'idle'
      if (room.plays[room.plays.length - 1]?.playerId === id) return 'play'
    }
    return 'idle'
  }
}

// Keep idle portraits mounted across moves. Only the characters reacting
// to a play need their SVG updated.
const SeatAvatar = memo(Avatar)

function Seats({ room, offset }: { room: RoomView; offset: number }) {
  const active = room.paused ? null : room.request?.giverId ?? room.turnId
  const exchange = !room.me && !room.paused ? room.request : null
  const mood = useExpressions(room, offset)
  return <div className="seat-list" aria-label={t('Clockwise seats', '時計回りの席順', '顺时针座次')}>
    {room.players.map(p => <div className={'seat' + (active === p.id ? ' current' : '')} key={p.id}
      data-handoff={p.id === exchange?.giverId ? 'giver' : p.id === exchange?.askerId ? 'receiver' : undefined}
      aria-current={active === p.id ? 'step' : undefined}>
      <span className="seat-avatar"><SeatAvatar avatar={p.avatar} mood={mood(p.id)}/></span>
      <div className="seat-label">
        <strong dir="auto">{p.name}{p.id === room.me?.id && <small>{t(' · you', ' · 自分', ' · 我')}</small>}</strong>
        {active === p.id && <span className="turn-tag"><ChevronRight/>{room.request
          ? t('Give a card', '1枚渡す', '给牌') : t('Turn', '手番', '出牌')}</span>}
        {exchange?.askerId === p.id && <span className="turn-tag"><ArrowRight/>{t('Receiving', 'カード待ち', '收牌中')}</span>}
      </div>
      {!p.connected && <WifiOff size={15} aria-label={t('Offline', 'オフライン', '离线')}/>}
      {p.place ? <span className="out"><Agari/> {ordinal(p.place)}</span>
        : <span className="seat-count" aria-label={t(`${p.count} cards`, `手札${p.count}枚`, `手牌${p.count}张`)}><Layers3 size={16}/>{p.count}</span>}
    </div>)}
  </div>
}

function Resume({ room, send }: RoomProps) {
  if (!room.paused || !room.isHost) return null
  return <button className="text-action" onClick={() => send({ type: 'pause', paused: false })}>
    {t('Resume play', 'ゲームを再開', '继续游戏')}
  </button>
}

function Sidebar({ room, send, offset }: Props) {
  const last = room.plays[room.plays.length - 1]
  const pair = room.plays[room.plays.length - 2]?.card === JOKER
  return <aside className="table-sidebar">
    <div className="eyebrow"><span>{roundTitle(room.round)}</span> · {modeName(room.settings.mode)}</div>
    <Seats room={room} offset={offset}/>
    <section className="last-play" aria-live="polite">
      {room.paused ? <>
        <h3>{headline(room)}</h3>
        <Resume room={room} send={send}/>
      </> : room.phase === 'sevens' ? <>
        <h3>{headline(room)}</h3><p>{updateText(room)}</p>
      </> : <BoardHandoff key={room.round} room={room}>
        {last && <>
          <div className="eyebrow">{t('Last play', '直前のプレイ', '上一手')}</div>
          <p><strong dir="auto">{name(room, last.playerId)}</strong></p>
          <PlayMarks card={last.card} pair={pair}/>
        </>}
      </BoardHandoff>}
    </section>
  </aside>
}

function headline(room: RoomView) {
  if (room.paused) return t('Game paused', '一時停止中', '游戏已暂停')
  if (room.phase === 'sevens') return t('Place the sevens', '7を出しましょう', '请打出7')
  if (room.request) {
    if (room.me?.id === room.request.giverId) return t('Give a card', '1枚渡す', '请给一张牌')
    if (room.me?.id === room.request.askerId) return t('Waiting for a card', 'カード待ち', '等待对方给牌')
    return t('Card requested', 'カード待ち', '有人要牌')
  }
  if (room.turnId === room.me?.id) return t('Your turn', 'あなたの番', '轮到你了')
  const player = name(room, room.turnId)
  return t(`${player}’s turn`, `${player}さんの番`, `轮到 ${player} 了`)
}

function updateText(room: RoomView) {
  if (room.phase === 'sevens') {
    const starter = name(room, room.starterId)
    return sevensCount(room.plays.length) + ' · ' + t(`${starter} starts`, `${starter}さんから開始`, `${starter} 先出牌`)
  }
  if (room.request) {
    const { askerId, giverId } = room.request
    const asker = name(room, askerId)
    const giver = name(room, giverId)
    if (room.me?.id === giverId) return t(`${asker} asked you for a card.`, `${asker}さんがカードを1枚求めています。`, `${asker} 向你要一张牌。`)
    return t(`${asker} asked ${giver} for a card.`, `${asker}さんが${giver}さんに1枚頼みました。`, `${asker} 向 ${giver} 要一张牌。`)
  }
  if (room.lastGift) {
    const giver = name(room, room.lastGift.giverId)
    const asker = name(room, room.lastGift.askerId)
    return t(`${giver} gave ${asker} a card.`, `${giver}さんが${asker}さんに1枚渡しました。`, `${giver} 给了 ${asker} 一张牌。`)
  }
  if (room.plays.length === 4) return t('All four sevens are down.', '7が4枚そろいました。', '四张7都已打出。')
  const last = room.plays[room.plays.length - 1]
  const pair = room.plays[room.plays.length - 2].card === JOKER
  const player = name(room, last.playerId)
  return <><bdi>{player}</bdi>{t(' played ', 'さんが', ' 打出了 ')}
    <PlayMarks card={last.card} pair={pair}/>{t('', 'を出しました。', '。')}</>
}

function Status({ room, send, handOnly }: RoomProps & { handOnly: boolean }) {
  const mine = room.players.find(p => p.id === room.me?.id)
  const role = exchangeRole(room)
  const recipient = role === 'giving' ? room.players.find(p => p.id === room.request?.askerId) : undefined
  if (recipient) {
    return <section className="round-status exchange-status" role="alert" aria-atomic="true">
      <div className="give-banner">
        <h2><HandHelping aria-hidden="true"/>{headline(room)}</h2>
        <ArrowRight className="give-arrow" aria-hidden="true"/>
        <span className="exchange-avatar"><Avatar avatar={recipient.avatar} mood="ask"/></span>
        <bdi className="exchange-name">{recipient.name}</bdi>
      </div>
    </section>
  }
  if (role === 'waiting') {
    return <section className="round-status exchange-status" role="status" aria-atomic="true">
      <h2><Hourglass aria-hidden="true"/>{headline(room)}</h2>
    </section>
  }
  if (handOnly) return <section className="round-status" aria-live="polite">
    <h2>{mine?.place ? <><Agari/> · {ordinal(mine.place)}</> : headline(room)}</h2>
    {room.request && !room.paused && !mine?.place && <p>{updateText(room)}</p>}
    {room.phase === 'sevens' && !room.paused && <p>{sevensCount(room.plays.length)}</p>}
    <Resume room={room} send={send}/>
    <Receipt room={room}/>
  </section>
  return <section className="round-status">
    <h2 aria-live="polite">{headline(room)}</h2>
    <Resume room={room} send={send}/>
    <p>{updateText(room)}</p>
    {room.bomb && <p className="joker-status"><CardMark card={JOKER}/> {t('as', '→', '代替')} <CardMark card={room.bomb}/></p>}
    {mine?.place && <p className="gold"><Agari/> · {t('You finished ', 'あなたは', '你是')}{ordinal(mine.place)}</p>}
    <Receipt room={room}/>
  </section>
}

export function Game({ room, send, offset }: Props) {
  const [showBoard, setShowBoard] = useState(false)
  // Let the shared screen finish the last slide and avatar gesture. Players
  // can vote immediately and reconnects show the current results directly.
  const [resultsRound, setResultsRound] = useState(room.phase === 'finished' ? room.round : 0)
  const finishOnBoard = !room.me && room.phase === 'finished' && resultsRound !== room.round
  useEffect(() => {
    if (!finishOnBoard) return
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 950
    const timer = window.setTimeout(() => setResultsRound(room.round), ms)
    return () => window.clearTimeout(timer)
  }, [finishOnBoard, room.round])
  if (room.phase === 'shuffling') return <SeatShuffle room={room} offset={offset}/>
  if (room.phase === 'finished' && !finishOnBoard) return <Results room={room} send={send} offset={offset}/>
  const holding = !!room.me?.hand.length
  const collapsed = !!room.me && !showBoard
  return <main className={'game ' + (room.me ? 'personal' : 'shared') + (collapsed ? ' collapsed' : '') + (room.me && !holding ? ' complete' : '')}>
    {room.me && <div className="game-controls">
      <span className="eyebrow">{roundTitle(room.round)}</span>
      <button className="text-action" aria-pressed={showBoard} onClick={() => setShowBoard(!showBoard)}>
        {collapsed ? <><Eye/>{t('Show board', '場を見る', '查看牌桌')}</> : <><EyeOff/>{t('Hide board', '場を隠す', '隐藏牌桌')}</>}
      </button>
    </div>}
    {room.me ? <Status room={room} send={send} handOnly={collapsed}/> : <Sidebar room={room} send={send} offset={offset}/>}
    {!collapsed && <>
      {room.me && <Seats room={room} offset={offset}/>}
      <div className="board-space">
        <LadderBoard plays={room.plays} round={room.round} compact={holding}/>
      </div>
    </>}
    {holding && <Hand key={room.round} room={room} send={send} fullWidth={collapsed}/>}
    {collapsed && !holding && <p className="empty-hand">{t(
      'You’re out. Show the board to follow the remaining players.',
      '上がりました。「場を見る」で残りのプレイヤーの対戦を観戦できます。',
      '你已出完手牌。点击“查看牌桌”观看其他玩家继续对局。'
    )}</p>}
  </main>
}
