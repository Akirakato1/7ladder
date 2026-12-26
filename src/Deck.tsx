import { ArrowLeft } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { JOKER, RANKS, SUITS } from '../shared/protocol'
import { drawCardFace } from './table/cardFace'
import { cardLabel, t } from './i18n'
import { LanguageMenu } from './LanguageMenu'
import { Dialog } from './ui'
import './deck.css'

function Face({ card, large = false }: { card: string; large?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const art = drawCardFace(card, large ? 800 : 300)
    const holder = ref.current!
    holder.appendChild(art)
    return () => art.remove()
  }, [card, large])
  return <span className="deck-face" ref={ref}/>
}

export function Deck() {
  const [choice, choose] = useState('')
  const preview = (card: string) => <button key={card} aria-label={cardLabel(card)} data-card={card} onClick={() => choose(card)}>
    <Face card={card}/>
  </button>
  return <main className="deck">
    <header>
      <a href="/" className="text-action"><ArrowLeft/>{t('Home', 'ホーム', '首页')}</a>
      <h1 lang="ja">七並べ</h1>
      <div className="deck-tools">
        <span className="eyebrow">{t('53 cards', '全53枚', '共53张牌')}</span>
        <LanguageMenu/>
      </div>
    </header>
    {SUITS.map(suit => <div className="deck-row" key={suit}>
      {RANKS.map(rank => preview(rank + suit))}
    </div>)}
    <div className="deck-row joker">{preview(JOKER)}</div>
    {choice && <Dialog title={cardLabel(choice)} close={() => choose('')}><Face card={choice} large/></Dialog>}
  </main>
}
