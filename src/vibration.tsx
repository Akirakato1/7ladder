import { useState } from 'react'
import { t } from './i18n'

const key = '7ladder:request-vibration'
let enabled = true
try { enabled = localStorage.getItem(key) !== '0' } catch { /* Session only. */ }

export function vibrateOnRequest() {
  if (!enabled || document.hidden || typeof navigator.vibrate !== 'function') return
  try { navigator.vibrate([90, 70, 120]) } catch { /* The device may block vibration. */ }
}

export function VibrationSwitch() {
  const [checked, setChecked] = useState(enabled)
  if (typeof navigator.vibrate !== 'function') return null

  function toggle() {
    enabled = !checked
    setChecked(enabled)
    try { localStorage.setItem(key, enabled ? '1' : '0') } catch { /* Session only. */ }
  }

  return <button type="button" className="vibration-switch" role="switch" aria-checked={checked} onClick={toggle}>
    {t('Vibrate on card requests', 'カードを頼まれたら振動', '有人向我要牌时振动')}
    <span aria-hidden="true"/>
  </button>
}
