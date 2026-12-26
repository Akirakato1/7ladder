import { createRoot } from 'react-dom/client'
import { useLayoutEffect } from 'react'
import { t, useLanguage } from './i18n'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/dm-serif-display/latin-400.css'
import { Frame } from './Art'
import { Home } from './Home'
import { Deck } from './Deck'
import { Room } from './Room'
import { Notice } from './ui'
import { credentials } from './network'
import { useRoute } from './navigation'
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
  const { path, page, code } = useRoute()
  const inRoom = code && (page === 'board' || (page === 'play' && !!credentials(code).playerToken))
  useLayoutEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-Hans' : language
  }, [language])
  useLayoutEffect(() => {
    document.title = inRoom ? code + ' · 七並べ' : '七並べ'
    document.body.classList.toggle('light-board', page === 'board' && !!code && preferLayers())
  }, [code, inRoom, page])
  if (path === '/') return <Home/>
  if (path === '/deck') return <Deck/>
  if (!code) return <Notice title={t('Invalid room link', 'ルームのリンクが無効です', '房间链接无效')}
    text={t('Check the code and try again.', 'コードを確認して、もう一度お試しください。', '请检查房间码后重试。')}/>
  if (!inRoom) return <Home key={path} invite={code}/>
  // A change of seat or board must discard the old socket, hand and dialogs.
  return <Room key={path} code={code} playing={page === 'play'}/>
}

listenForSound()
createRoot(document.getElementById('root')!).render(<><Frame/><App/></>)
