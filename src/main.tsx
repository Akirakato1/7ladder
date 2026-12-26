import { createRoot } from 'react-dom/client'
import { useLayoutEffect } from 'react'
import { t, useLanguage } from './i18n'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/dm-serif-display/latin-400.css'
import { CODE_PATTERN } from '../shared/protocol'
import { Frame } from './Art'
import { Home } from './Home'
import { Deck } from './Deck'
import { Room } from './Room'
import { Notice } from './ui'
import { credentials } from './network'
import { preferLayers } from './table/tile'
import { listenForSound } from './sound'
import './style.css'
import './join.css'
import './game.css'
import './exchange.css'
import './round.css'
import './roomRules.css'
import './guide.css'

function App() {
  const language = useLanguage()
  useLayoutEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-Hans' : language
  }, [language])
  const [, page, id] = location.pathname.match(/^\/(join|play|board)\/([a-z]+)\/?$/i) ?? []
  const code = id?.toUpperCase()
  if (location.pathname === '/') return <Home/>
  if (location.pathname === '/deck') return <Deck/>
  if (!code || !CODE_PATTERN.test(code)) return <Notice title={t('Invalid room link', 'ルームのリンクが無効です', '房间链接无效')}
    text={t('Check the code and try again.', 'コードを確認して、もう一度お試しください。', '请检查房间码后重试。')}/>
  if (page === 'join' || (page === 'play' && !credentials(code).playerToken)) return <Home invite={code}/>
  document.title = code + ' · 七並べ'
  return <Room code={code} playing={page === 'play'}/>
}

if (location.pathname.startsWith('/board/') && preferLayers()) document.body.classList.add('light-board')
listenForSound()
createRoot(document.getElementById('root')!).render(<><Frame/><App/></>)
