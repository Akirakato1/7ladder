import { Check, Globe } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { setLanguage, t, useLanguage } from './i18n'

const choices = [
  ['en', 'English'],
  ['ja', '日本語'],
  ['zh', '简体中文'],
] as const

export function LanguageMenu() {
  const current = useLanguage()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  const label = t('Language', '言語', '语言')
  const close = () => {
    setOpen(false)
    toggle.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  return <div className="language-menu" ref={root} onKeyDown={e => {
    if (open && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const dir = e.key === 'ArrowDown' ? 1 : -1
      requestAnimationFrame(() => {
        const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.language-list button') ?? [])
        const index = buttons.findIndex(btn => btn === document.activeElement)
        const next = index < 0 ? choices.findIndex(([code]) => code === current) : (index + dir + choices.length) % choices.length
        buttons[next]?.focus()
      })
    }
  }}>
    <button className="icon" ref={toggle} type="button" aria-label={label} title={label}
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
      <Globe size={19}/>
    </button>
    {open && <div id={id} role="group" aria-label={label} className="language-list">
      {choices.map(([code, name]) => <button key={code} type="button" lang={code === 'zh' ? 'zh-Hans' : code}
        aria-pressed={current === code} onClick={() => { setLanguage(code); close() }}>
        {name}{current === code && <Check size={17}/>}
      </button>)}
    </div>}
  </div>
}
