import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Check, ChevronDown, Crown, DoorOpen, Eye, Link2, Lock, LockOpen, LogOut, Monitor, Pause, Play, Settings2, UserMinus, UserPlus, WifiOff, X } from 'lucide-react'
import { MIN_SEATS, MAX_SEATS, type PlayerView, type RoomView } from '../shared/protocol'
import { Avatar } from './Avatar'
import { credentials, useRoom, type Send } from './network'
import { Countdown, CopyLink, Dialog, Notice, Utilities, SoundSwitch } from './ui'
import { RoomRules } from './RoomRules'
import { exchangeRole, Game } from './Game'
import Celebration from './Celebration'
import { celebrationSounds } from './sound'
import { VibrationSwitch } from './vibration'
import { warmSevens } from './table/tile'
import { t, translateError } from './i18n'

export interface RoomProps {
  room: RoomView
  send: Send
}

const roomTitle = (code: string) => t(`Room ${code}`, `ルーム ${code}`, `房间 ${code}`)
const copyInvite = () => t('Copy invite link', '招待リンクをコピー', '复制邀请链接')
const returnToHand = () => t('Return to my hand', '手札に戻る', '返回我的手牌')

function Code({ code }: { code: string }) {
  const local = ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0', '[::]'].includes(location.hostname)
  return <div className="code-card">
    <div>
      <div className="eyebrow">{t('Room code', 'ルームコード', '房间码')}</div>
      <h2 className="room-code">{code}</h2>
    </div>
    {!local && <div className="qr">
      <QRCodeSVG value={location.origin + '/join/' + code} bgColor="#fffaed" fgColor="#03271f"
        size={188} marginSize={4} title={t('Scan to join the room', 'QRコードを読み取って参加', '扫码加入房间')} />
    </div>}
    <p>{local
      ? t('Local preview · Join from another browser profile on this computer. For phones, create a room at the Wi-Fi address.',
        'ローカルプレビューです。このパソコンの別のブラウザープロファイルから参加できます。スマホで遊ぶ場合は、Wi-Fi用のアドレスでルームを作成してください。',
        '本地预览。请用本机的另一个浏览器配置文件加入。如需用手机参与，请在 Wi-Fi 地址下创建房间。')
      : t(`Scan to join or enter the code at ${location.host}`,
        `QRコードを読み取るか、${location.host} でコードを入力してください。`,
        `扫码加入，或在 ${location.host} 输入房间码。`)}</p>
    <CopyLink href={'/join/' + code}>{copyInvite()}</CopyLink>
  </div>
}

function Lobby({ room, send, offset }: RoomProps & { offset: number }) {
  const me = room.players.find(p => p.id === room.me?.id)
  const ready = room.players.filter(p => p.ready).length
  const reserved = room.seats ?? (room.locked ? room.players.length : null)
  const progress = `${ready} / ${reserved ?? room.players.length}`
  const blanks = reserved === null ? Math.min(1, MAX_SEATS - room.players.length) : reserved - room.players.length
  const seatSaved = !!credentials(room.code).playerToken
  const canJoin = !room.locked && room.players.length < (room.seats ?? MAX_SEATS)
  return <main className={'lobby' + (me ? ' seated' : '')}>
    {!me && <Code code={room.code}/>}
    <section className="roster">
      <div className="roster-title">
        <h2>{me ? roomTitle(room.code) : t('Players', 'プレイヤー', '玩家')}</h2>
        <span>{t(`${progress} ready`, `準備完了 ${progress}`, `已准备 ${progress}`)}</span>
      </div>
      <div className="players">
        {room.players.map(p =>
          <div className="player-row" key={p.id} data-self={p.id === me?.id}>
            <span className="avatar"><Avatar avatar={p.avatar}/></span>
            <strong dir="auto">{p.name}</strong>
            {p.id === me?.id && <span>{t('you', '自分', '我')}</span>}
            {p.id === room.hostPlayerId && <Crown className="gold" size={18} aria-label={t('Host', 'ホスト', '房主')}/>}
            <span className={'player-status' + (p.ready ? ' ready' : '')}>
              {!p.connected ? <><WifiOff/>{t('Offline', 'オフライン', '离线')}</>
                : p.ready ? <><Check/>{t('Ready', '準備完了', '准备好了')}</> : t('Waiting', '準備中', '未准备')}
            </span>
          </div>)}
        {Array.from({ length: blanks }, (_, i) =>
          <div className="player-row vacant" key={i}><span className="avatar"><UserPlus size={18}/></span>{t('Waiting for player', '参加待ち', '等待玩家加入')}</div>)}
      </div>
      <div className="lobby-controls">
        <p className="lobby-note">{room.countdownEndsAt
          ? <Countdown key={room.countdownEndsAt} end={room.countdownEndsAt} offset={offset}/>
          : !reserved ? t('The host locks the lobby when everyone has joined.', '全員がそろったら、ホストが参加を締め切ります。', '等大家都加入后，由房主锁定房间。')
            : t(`The deal starts when all ${reserved} players are ready.`, `${reserved}人全員の準備ができるとカードを配ります。`, `${reserved} 人全部准备好后自动发牌。`)}</p>
        {me && <p className="orientation-note">{t('When the cards are dealt, turn your phone sideways.', 'カードが配られたらスマホを横向きにしてください。', '发牌后，请横握手机。')}</p>}
        <RoomRules room={room} send={send}/>
        <div className="lobby-actions">
          {me ? <button className={me.ready ? 'secondary' : 'primary'} onClick={() => send({ type: 'ready', ready: !me.ready })}>
            {me.ready ? <><X/>{t('Cancel ready', '準備を取り消す', '取消准备')}</> : <><Check/>{t('Ready', '準備完了', '准备好了')}</>}
          </button> : (canJoin || seatSaved) && <a className="primary" href={(seatSaved ? '/play/' : '/join/') + room.code}>
            <UserPlus/>{seatSaved ? returnToHand() : t('Join on this device', 'この端末で参加', '用这台设备加入')}
          </a>}
          {room.isHost && !room.seats && <button className="secondary" disabled={room.players.length < MIN_SEATS || room.players.length > MAX_SEATS}
            onClick={() => send({ type: 'lock', locked: !room.locked })}>
            {room.locked ? <><LockOpen/>{t('Unlock lobby', '参加を再開', '解锁房间')}</> : <><Lock/>{t('Lock lobby', '参加を締め切る', '锁定房间')}</>}
          </button>}
        </div>
      </div>
    </section>
  </main>
}

type ManageAction = { type: 'reset' | 'leave' } | { type: 'remove' | 'transfer'; player: PlayerView }

function Manage({ room, send, close }: RoomProps & { close: () => void }) {
  const [action, setAction] = useState<ManageAction>()
  const inLobby = room.phase === 'lobby' || room.phase === 'countdown'
  const [title, description] = !action ? [roomTitle(room.code), ''] :
    action.type === 'transfer' ? [t('Transfer host?', 'ホストを交代しますか？', '移交房主权限？'),
      t(`${action.player.name} will manage the room. Your host controls will be removed.`,
        `${action.player.name}さんが新しいホストになります。あなたはルームを管理できなくなります。`,
        `${action.player.name} 将成为新房主，你将失去房间的管理权限。`)] :
    action.type === 'remove' ? [t('Remove player?', 'プレイヤーを退出させますか？', '移除玩家？'),
      t(`${action.player.name} will lose their seat.`, `${action.player.name}さんの席が空きます。`, `${action.player.name} 将失去座位。`)] :
    action.type === 'leave' ? [t('Leave room?', 'ルームを退出しますか？', '退出房间？'),
      t('This frees your seat for someone else.', '空いた席に他の人が参加できるようになります。', '退出后，其他玩家可以占用你的座位。')] :
    [t('End this round?', 'このラウンドを終了しますか？', '结束本局？'),
      t('Everyone will return to the lobby and this hand will be discarded.',
        '全員がロビーに戻り、今回の手札は破棄されます。', '所有人都将返回大厅，本局手牌将作废。')]
  return <Dialog title={title} close={close}>
    {action ? <div className="confirm">
      <p>{description}</p>
      <button className="primary" onClick={() => {
        if ('player' in action) send({ type: action.type, playerId: action.player.id })
        else send(action)
        close()
      }}>{t('Confirm', '決定', '确认')}</button>
      <button className="text-action" onClick={() => setAction(undefined)}>{t('Cancel', 'キャンセル', '取消')}</button>
    </div> : <div className="manage">
      <div className="mobile-audio">{t('Sound effects', '効果音', '音效')} <SoundSwitch/></div>
      {room.me && <VibrationSwitch/>}
      <CopyLink href={'/board/' + room.code}>{t('Copy board link', '場のリンクをコピー', '复制牌桌链接')}</CopyLink>
      {inLobby && <CopyLink href={'/join/' + room.code}>{copyInvite()}</CopyLink>}
      {room.me && <a className="text-action" href={'/board/' + room.code} target="_blank" rel="noreferrer"><Monitor/>{t('Open board in new tab', '新しいタブで場を開く', '在新标签页打开牌桌')}</a>}
      {!inLobby && room.phase !== 'finished' && <RoomRules room={room} send={send}/>}
      {!room.me && credentials(room.code).playerToken && <a className="text-action" href={'/play/' + room.code}><UserPlus/>{returnToHand()}</a>}
      {room.isHost && <>
        <h3>{t('Host controls', 'ホストの操作', '房主管理')}</h3>
        {(room.phase === 'playing' || room.phase === 'sevens') && <button className="secondary" onClick={() => {
          send({ type: 'pause', paused: !room.paused })
          close()
        }}>{room.paused ? <><Play/>{t('Resume play', 'ゲームを再開', '继续游戏')}</> : <><Pause/>{t('Pause play', '一時停止', '暂停游戏')}</>}</button>}
        <p>{room.players.length
          ? t('Switching devices? Give a player the crown to transfer host controls first.',
            '端末を替える前に、他のプレイヤーの王冠を押してホストを交代してください。',
            '要换设备？请先点击其他玩家旁边的皇冠，移交房主权限。')
          : t('Manage players once they’ve joined.', 'プレイヤーが参加すると、ここで管理できます。', '玩家加入后，可在这里进行管理。')}</p>
        {room.players.map(p => <div className="control-row" key={p.id}>
          <strong dir="auto">{p.name}</strong>
          {p.id === room.me?.id ? <span>{t('You', '自分', '我')}</span> : <>
            <button className="icon" title={t(`Make ${p.name} host`, `${p.name}さんをホストにする`, `将 ${p.name} 设为房主`)} disabled={!p.connected}
              onClick={() => setAction({ type: 'transfer', player: p })}><Crown size={19}/></button>
            {inLobby && <button className="icon" title={t(`Remove ${p.name}`, `${p.name}さんを退出させる`, `移除 ${p.name}`)}
              onClick={() => setAction({ type: 'remove', player: p })}><UserMinus size={19}/></button>}
          </>}
        </div>)}
        {!inLobby && <button className="text-action" onClick={() => setAction({ type: 'reset' })}><DoorOpen/>{t('Return everyone to lobby', '全員をロビーに戻す', '让所有人返回大厅')}</button>}
      </>}
      {room.me && inLobby && (room.hostPlayerId === room.me.id
        ? <p>{t('Transfer host controls before leaving this seat.', '退出する前に、ホストを交代してください。', '请先移交房主权限再退出。')}</p>
        : <button className="text-action" onClick={() => setAction({ type: 'leave' })}><LogOut/>{t('Leave room', 'ルームを退出', '退出房间')}</button>)}
      <a className="text-action" href="/">{t('Back home', 'ホームに戻る', '返回首页')}</a>
    </div>}
  </Dialog>
}

function Finale({ room }: Pick<RoomProps, 'room'>) {
  useEffect(celebrationSounds, [])
  return <div className="room in-game celebrating">
    <Celebration winners={room.champions}/>
    <SoundSwitch/>
  </div>
}

export function Room({ code, playing }: { code: string; playing: boolean }) {
  const { room, status, clockOffset, send, error, setError } = useRoom(code, playing)
  const [menu, setMenu] = useState(false)
  const [invite, setInvite] = useState(false)
  const betweenDeals = !playing && (room?.phase === 'lobby' || room?.phase === 'countdown' || room?.phase === 'finished')
  useEffect(() => {
    if (betweenDeals) return warmSevens()
  }, [betweenDeals])
  const inviteTitle = t('Invite players', 'プレイヤーを招待', '邀请玩家')
  const reconnecting = t('Reconnecting…', '再接続中…', '正在重新连接…')
  if (status === 'expired') return <Notice title={t('Room unavailable', 'ルームが見つかりません', '房间不可用')}
    text={t('Check the code or create a new room. Rooms close after one hour of inactivity.',
      'コードを確認するか、新しいルームを作成してください。1時間操作がないルームは閉じられます。',
      '请检查房间码或创建新房间。房间连续 1 小时无人操作就会关闭。')}/>
  if (status === 'removed') return <Notice title={t('Seat released', '席が解除されました', '座位已释放')}
    text={t('Your previous seat is no longer available.', '以前の席はもう利用できません。', '原来的座位已不可用。')}>
    <a className="secondary" href={'/join/' + code}>{t('Rejoin room', 'もう一度参加', '重新加入房间')}</a>
    <a className="text-action" href={'/board/' + code}><Eye/>{t('Watch board', '観戦する', '观战')}</a>
  </Notice>
  if (!room) return <Notice title={status === 'offline' ? reconnecting : t('Opening room…', 'ルームを開いています…', '正在进入房间…')} text={code}/>
  if (room.phase === 'ended') return <Finale room={room}/>
  const inLobby = room.phase === 'lobby' || room.phase === 'countdown'
  return <div data-exchange={exchangeRole(room)} className={'room' + (inLobby ? '' : room.me ? ' in-game player-game' : ' in-game')}>
    <header className="navigation">
      <a className="brand" href="/" aria-label={t('七並べ home', '七並べ ホーム', '七並べ 首页')}><span lang="ja">七並べ</span></a>
      <div className="toolbar">
        <Utilities/>
        {inLobby && room.me && <button className="icon" aria-label={inviteTitle} onClick={() => setInvite(true)}><Link2 size={19}/></button>}
        <button className="utility room-menu" aria-label={t('Room options', 'ルーム設定', '房间设置')} onClick={() => setMenu(true)}>
          {room.isHost ? <Crown size={17}/> : <Settings2 size={17}/>} {room.code} <ChevronDown size={16}/>
        </button>
      </div>
    </header>
    {status !== 'online' && <div className="toast" role="status"><WifiOff size={18}/> {reconnecting}</div>}
    {error && <div className="toast" role="alert">{translateError(error)}<button aria-label={t('Dismiss', '閉じる', '关闭')} onClick={() => setError('')}><X size={17}/></button></div>}
    {inLobby ? <Lobby room={room} send={send} offset={clockOffset}/> : <Game room={room} send={send} offset={clockOffset}/>}
    {menu && <Manage room={room} send={send} close={() => setMenu(false)}/>}
    {invite && <Dialog title={inviteTitle} close={() => setInvite(false)}><Code code={code}/></Dialog>}
  </div>
}
