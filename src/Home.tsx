import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Eye, LogIn, Minus, Plus, RotateCcw, Users } from 'lucide-react'
import { CODE_PATTERN, DEFAULT_SETTINGS, MAX_NAME, MAX_SEATS, MIN_SEATS } from '../shared/protocol'
import { modeHint, Rules } from './RoomRules'
import { Fan, Suits } from './Art'
import { createRoom, credentials, joinRoom, preview, recentRoom } from './network'
import { navigate } from './navigation'
import { Dialog, Utilities } from './ui'
import { AvatarPicker } from './AvatarPicker'
import { AVATARS } from '../shared/avatar'
import { t, translateError } from './i18n'

type Action = 'create' | 'join' | 'watch'
function actionTitle(action: Action) {
  switch (action) {
    case 'create': return t('Create room', 'ルームを作成', '创建房间')
    case 'join': return t('Join room', 'ルームに参加', '加入房间')
    case 'watch': return t('Watch a room', '観戦する', '观战')
  }
}

function RoomForm({ action, invite }: { action: Action; invite?: string }) {
  const [code, setCode] = useState(invite ?? '')
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<string>(() => AVATARS[Math.floor(Math.random() * AVATARS.length)])
  const [preparing, setPreparing] = useState(false)
  const [fixed, setFixed] = useState(true)
  const [count, setCount] = useState(4)
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const occupied = CODE_PATTERN.test(code) && !!credentials(code).playerToken
  const joining = action === 'join'
  const creating = action === 'create'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (busy || preparing) return
    if (!creating && !CODE_PATTERN.test(code)) {
      return setError('Enter a four-letter room code. Codes never use I or O.')
    }
    if (joining && !occupied && !name.trim()) {
      return setError('Choose a name for your seat.')
    }
    setBusy(true)
    setError('')
    try {
      if (creating) {
        const created = await createRoom(fixed ? count : null, settings)
        if (form.isConnected) navigate('/board/' + created)
      } else if (!joining || occupied) {
        await preview(code)
        if (form.isConnected) navigate((joining ? '/play/' : '/board/') + code)
      } else {
        await joinRoom(code, name.trim(), avatar)
        if (form.isConnected) navigate('/play/' + code, 'replace')
      }
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return <form className={creating ? 'create-form' : joining && !occupied ? 'join-form' : ''} onSubmit={submit}>
    {creating ? <>
      <div className="segmented">
        <button type="button" aria-pressed={fixed} onClick={() => setFixed(true)}>{t('Fixed seats', '人数固定', '固定人数')}</button>
        <button type="button" aria-pressed={!fixed} onClick={() => setFixed(false)}>{t('Open lobby', '人数自由', '灵活人数')}</button>
      </div>
      {fixed && <div className="stepper">
        <button className="icon" type="button" aria-label={t('Fewer players', '人数を減らす', '减少人数')} disabled={count === MIN_SEATS} onClick={() => setCount(count - 1)}><Minus/></button>
        <strong><Users size={20}/>{t(`${count} players`, `${count}人`, `${count} 人`)}</strong>
        <button className="icon" type="button" aria-label={t('More players', '人数を増やす', '增加人数')} disabled={count === MAX_SEATS} onClick={() => setCount(count + 1)}><Plus/></button>
      </div>}
      <div className="create-rules">
        <Rules settings={settings} onChange={patch => setSettings(prev => ({ ...prev, ...patch }))}/>
        <p aria-live="polite">{modeHint(settings.mode)}</p>
      </div>
      <p>{fixed
        ? t(`Starts when all ${count} players are ready.`, `${count}人全員の準備ができると始まります。`, `${count} 人全部准备好后自动开始。`)
        : t('Invite 3–6 players. Lock the lobby when everyone has joined, then ready up.',
          '3〜6人で遊べます。全員がそろったら参加を締め切り、準備完了を押してください。',
          '支持 3–6 人。等大家都加入后，锁定房间，再点击“准备好了”。')
      } {t('You can join from this device or use it as the board.',
        'この端末で参加するか、場の表示専用にできます。',
        '你可以用这台设备参与游戏，也可以只用它来显示牌桌。')}</p>
    </> : <>
      <label>{t('Room code', 'ルームコード', '房间码')}
        <input className="code-input" name="code" value={code} placeholder="ABCD" required autoComplete="off"
          autoCapitalize="characters" spellCheck={false} maxLength={4} readOnly={!!invite}
          onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
      </label>
      {joining && !occupied && <label>{t('Your name', 'プレイヤー名', '你的昵称')}
        <input name="name" placeholder={t('Enter your name', '名前を入力', '请输入昵称')} value={name} autoComplete="nickname"
          maxLength={MAX_NAME} required onChange={event => setName(event.target.value)} />
      </label>}
      {joining && !occupied && <AvatarPicker value={avatar} change={setAvatar} busy={preparing} setBusy={setPreparing} setError={setError}/>}
      {joining && occupied && <p>{t('You already have a seat on this device.', 'この端末ですでに参加しています。', '你已用这台设备加入了房间。')}</p>}
      {!joining && <p>{t('Follow the live board without taking a seat.', '席を使わずに対戦を観戦できます。', '实时观看牌局，不占用玩家席位。')}</p>}
    </>}
    {error && <p role="alert">{translateError(error)}</p>}
    <button className="primary" disabled={busy || preparing} type="submit">
      {busy ? t('Connecting…', '接続中…', '正在连接…') : joining && occupied ? t('Return to seat', '席に戻る', '返回座位') : actionTitle(action)} <ArrowRight/>
    </button>
    {invite && <a className="text-action" href={'/board/' + invite}><Eye/>{t('Watch instead', '観戦する', '只观战')}</a>}
  </form>
}

export function Home({ invite }: { invite?: string }) {
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof recentRoom>>>()
  useEffect(() => { recentRoom().then(setRecent).catch(() => {}) }, [])
  const [action, setAction] = useState<Action | null>(invite ? 'join' : null)
  function close() {
    if (invite) navigate('/', 'replace')
    else setAction(null)
  }
  return <div className="home">
    <header className="navigation"><Utilities/></header>
    <main className="home-main">
      <Fan/>
      <h1 lang="ja">七並べ</h1>
      <Suits/>
      <div className="home-actions">
        <button className="primary" onClick={() => setAction('create')}><Plus/>{actionTitle('create')}</button>
        <button className="secondary" onClick={() => setAction('join')}><LogIn/>{actionTitle('join')}</button>
      </div>
      <button className="text-action" onClick={() => setAction('watch')}><Eye/>{actionTitle('watch')}</button>
      {recent && <a className="copy" href={recent.href}><RotateCcw/>{t(`Return to ${recent.code}`, `${recent.code} に戻る`, `返回房间 ${recent.code}`)}</a>}
    </main>
    {action && <Dialog title={actionTitle(action)} close={close} wide={action === 'join'}>
      <RoomForm action={action} invite={invite}/>
    </Dialog>}
  </div>
}
