import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { House, Trophy } from 'lucide-react'
import { Avatar } from './Avatar'
import { t } from './i18n'
import './celebration.css'

type Champion = { name: string; avatar: string; total: number }

// Each piece follows its own arc, turning edge-on as it falls. Use a fixed
// pattern so a room update never changes the trajectory mid-flight.
const paper = ['#ffe598', '#70e4c3', '#ff8b83', '#ffa530', '#fffae3', '#9abafa']
const confetti = Array.from({ length: 34 }, (_, i) => ({
  '--paper': paper[i % paper.length],
  '--rise': -(24 + i * 37 % 66) + 'vh',
  '--drift': (i * 13 % 49 - 8) + 'vw',
  '--spin': (i % 2 ? 1 : -1) * (310 + i * 23 % 340) + 'deg',
  '--delay': i * 11 % 24 / 100 + 's',
} as CSSProperties))

function Popper({ right = false }: { right?: boolean }) {
  return <div className={'party-popper' + (right ? ' right' : '')} aria-hidden="true">
    {confetti.map((style, i) => <span key={i} style={style}><i/></span>)}
    <svg viewBox="0 0 110 120" fill="#ffe4a0">
      <path d="M4 114 45 10 103 67 10 118Z" fill="#ef7368"/>
      <path d="m13 92 12-31q8 21 36 28l-27 15Q20 101 13 92ZM34 39l9-25q21 33 56 48L80 78Q47 67 34 39Z"/>
      <path d="M4 114Q40 91 82 51l21 16-93 51Z" fill="#911c2d" opacity=".27"/>
      <ellipse cx="74" cy="39" rx="42" ry="13" transform="rotate(44 74 39)" fill="#561f28" stroke="#ffda86" strokeWidth="5"/>
    </svg>
  </div>
}

function Medal({ avatar }: { avatar: string }) {
  return <div className="champion-medal" aria-hidden="true">
    <Avatar avatar={avatar} mood="play"/>
    <svg viewBox="0 0 100 100" className="champion-ornament" fill="currentColor">
      {['', 'translate(100) scale(-1 1)'].map(transform => <g key={transform} transform={transform}>
        <path d="M31 101Q-20 83 -6 32" fill="none" stroke="currentColor" strokeWidth="1.2"/>
        {Array.from({length: 7}, (_, i) =>
          <g key={i} transform={'rotate(' + (-i * 10) + ' 50 50)'}>
            <path d="M-7 44Q-18 41-18 31Q-8 35-7 44Z"/>
            <path d="M-7 45Q1 42-2 33Q-7 37-7 45Z" fill="#fff0b5"/>
          </g>)}
        <path d="M-5 34q-3-9 6-18 2 11-6 18Z"/>
        <path className="champion-star" d="M4 1q1 7 7 7-6 1-7 8Q3 9-3 8 3 8 4 1Z" fill="#fff8c8"/>
      </g>)}
      <g className="champion-crown" stroke="#885422" strokeLinejoin="round" strokeWidth=".9">
        <path d="M33 4 27-14 41-7 50-21 59-7 73-14 67 4Z" fill="#f9be46"/>
        <path d="M33 4 27-14 41-7 42 1ZM67 4 73-14 59-7 58 1Z" fill="#ffe18a" stroke="none"/>
        <path d="M33 2Q50-2 67 2L66 7Q50 3 34 7Z" fill="#fff0a8"/>
        <path d="M50-14l4 6-4 6-4-6Z" fill="#cb4540"/>
        <circle cx="27" cy="-14" r="2.4"/><circle cx="50" cy="-21" r="2.6"/><circle cx="73" cy="-14" r="2.4"/>
      </g>
    </svg>
  </div>
}

function Portrait({ winner }: { winner: Champion }) {
  const name = useRef<HTMLHeadingElement>(null)
  // Preserve whole names, including wide Japanese and Chinese characters.
  useLayoutEffect(() => {
    const element = name.current!
    function fit() {
      element.classList.remove('two-lines')
      element.style.removeProperty('font-size')
      if (element.clientWidth && element.scrollWidth > element.clientWidth) {
        const size = parseFloat(getComputedStyle(element).fontSize)
        const fitted = size * element.clientWidth / (element.scrollWidth + 2)
        // A long CJK name in a tied result can be wider than a phone column
        // even at normal caption size. Share the same line box over two rows.
        if (fitted < 12 && fitted < size * .5) {
          element.classList.add('two-lines')
          element.style.fontSize = Math.min(size * .53, fitted * 1.8) + 'px'
        } else element.style.fontSize = fitted + 'px'
      }
    }
    fit()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    observer?.observe(element.parentElement!)
    document.fonts?.ready.then(fit)
    window.addEventListener('resize', fit)
    return () => { observer?.disconnect(); window.removeEventListener('resize', fit) }
  }, [winner.name])
  return <div className="champion">
    <Medal avatar={winner.avatar}/>
    <h2 className="champion-name" ref={name}><bdi>{winner.name}</bdi></h2>
  </div>
}

export default function Celebration({ winners }: { winners: Champion[] }) {
  const tied = winners.length > 1
  const score = winners[0]?.total ?? 0
  return <main className="celebration" data-winners={winners.length}>
    <Popper/><Popper right/>
    <h1>{tied ? t('Joint winners', '同点優勝', '并列冠军') : t('Overall winner', '総合優勝', '总冠军')}</h1>
    <div className="champions">
      {winners.map((winner, i) => <Portrait key={i} winner={winner}/>)}
    </div>
    <div className="champion-score">
      <Trophy aria-hidden="true"/>
      <strong>{score}</strong>
      {tied ? t(score === 1 ? 'point each' : 'points each', '点ずつ', '分（每人）')
        : t(score === 1 ? 'total point' : 'total points', '点', '分')}
    </div>
    <a href="/" className="primary celebration-home"><House aria-hidden="true"/>{t('Return home', 'トップに戻る', '返回首页')}</a>
  </main>
}
