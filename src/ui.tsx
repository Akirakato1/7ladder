import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Guide } from './Guide'
import { BookOpen, Check, Copy, Maximize, Minimize, Volume2, VolumeX, X } from 'lucide-react'
import { cue, toggleSound, useSound } from './sound'
import { COUNTDOWN_MS } from '../shared/protocol'
import { Suits } from './Art'
import { t } from './i18n'
import { LanguageMenu } from './LanguageMenu'

export function Countdown({ end, offset, ending = false, shuffle = false }: {
  end: number; offset: number; ending?: boolean; shuffle?: boolean
}) {
  const [seconds, setSeconds] = useState(() => Math.ceil(Math.max(0, end - Date.now() - offset) / 1000))
  useEffect(() => {
    let timer: number
    const update = () => {
      const left = Math.max(0, end - Date.now() - offset)
      const n = Math.ceil(left / 1000)
      setSeconds(n)
      if (n) timer = window.setTimeout(update, left - (n - 1) * 1000 + 1)
    }
    update()
    return () => window.clearTimeout(timer)
  }, [end, offset])
  useEffect(() => {
    if (seconds > 0) cue('turn', 0, .82, .9 + (COUNTDOWN_MS / 1000 - seconds) * .1)
  }, [seconds])
  const title = ending ? t('Game ends in', 'ゲーム終了まで', '游戏结束倒计时')
    : shuffle ? t('Shuffling in', '席替えまで', '换座倒计时') : t('Dealing in', '配るまであと', '发牌倒计时')
  return <span role="timer" aria-live="polite" aria-atomic="true" className="deal-clock" data-ending={ending}>
    {seconds > 0 ? <>{title} <b key={seconds} data-seconds={seconds}>{seconds}</b></> :
      ending ? t('Final scores…', '最終結果…', '最终成绩…') :
      shuffle ? t('Shuffling…', '席替え中…', '正在换座…') : t('Dealing…', '配っています…', '正在发牌…')}
  </span>
}

export function Dialog({ title, children, close, wide, guide }: { title: string; children: ReactNode; close: () => void; wide?: boolean; guide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (typeof dialog.showModal !== 'function') {
      dialog.setAttribute('open', '')
      dialog.classList.add('legacy')
      return
    }
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={guide ? 'guide-dialog' : wide ? 'wide' : undefined}
    onCancel={event => { event.stopPropagation(); close() }} aria-label={title} onClick={event => {
    if (event.target === ref.current) close()
  }}>
    <div className="dialog-body">
      <button type="button" className="icon close" aria-label={t('Close', '閉じる', '关闭')} onClick={close}><X size={20}/></button>
      {wide && <LanguageMenu/>}
      <Suits/>
      <h2>{title}</h2>
      {children}
    </div>
  </dialog>
}

export function SoundSwitch() {
  const state = useSound()
  if (!window.AudioContext) return null
  const title = state === 'on'
    ? t('Mute sounds', '効果音をオフにする', '关闭音效')
    : t('Enable sounds', '効果音をオンにする', '开启音效')
  return <button className="icon sound-switch" data-sound={state} aria-label={title} title={title} onClick={toggleSound}>
    {state === 'muted' ? <VolumeX size={19}/> : <Volume2 size={19}/>}
    {state === 'locked' && <span>{title}</span>}
  </button>
}

export function HelpButton({ modes = false }: { modes?: boolean }) {
  const [target, setTarget] = useState<Element | null>(null)
  const title = t('How to play', '遊び方', '玩法说明')
  const label = modes ? t('Explain game modes', 'モードの違いを見る', '查看模式说明') : title
  // Keep the guide outside the create form, but inside the room for sideways hands.
  return <>
    <button type="button" className={modes ? 'mode-help' : 'utility'} aria-label={label}
      title={label} aria-haspopup="dialog" onClick={event => setTarget(event.currentTarget.closest('.room') ?? document.body)}>
      {modes ? <span aria-hidden="true">?</span> : <><BookOpen size={19}/><span>{title}</span></>}
    </button>
    {target && createPortal(<Dialog guide title={title} close={() => setTarget(null)}>
      <Guide modesFirst={modes}/>
    </Dialog>, target)}
  </>
}

export function Utilities() {
  const [full, setFull] = useState(() => !!document.fullscreenElement)
  const fullscreen = full
    ? t('Exit fullscreen', '全画面表示を終了', '退出全屏')
    : t('Fullscreen', '全画面表示', '全屏')
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  return <>
    <HelpButton/>
    <LanguageMenu/>
    <SoundSwitch/>
    {document.fullscreenEnabled && <button className="icon fullscreen" aria-label={fullscreen}
      onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>
      {full ? <Minimize size={19}/> : <Maximize size={19}/>}
    </button>}
  </>
}

export function CopyLink({ href, children }: { href: string; children: ReactNode }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const url = new URL(href, location.origin).href
  useEffect(() => {
    if (state !== 'copied') return
    const id = setTimeout(() => setState('idle'), 2200)
    return () => clearTimeout(id)
  }, [state])
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setState('copied')
    } catch {
      setState('manual')
    }
  }
  return <>
    <button className="copy" onClick={copy}>{state === 'copied' ? <><Check/>{t('Copied', 'コピーしました', '已复制')}</> : <><Copy/>{children}</>}</button>
    {state === 'manual' && <input aria-label={t('Select link to copy', 'リンクを選択してコピー', '选中链接以复制')}
      value={url} readOnly onFocus={event => event.target.select()}/>}
  </>
}

export function Notice({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <main className="notice">
    <Suits/><h2>{title}</h2>{text && <p>{text}</p>}{children}
    <a className="text-action" href="/">{t('Back home', 'ホームに戻る', '返回首页')}</a>
  </main>
}
