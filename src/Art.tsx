import { useEffect, useRef } from 'react'

const suits = {
  heart: 'M0 39 C-6 28-38 9-38-12 C-38-35-12-43 0-24 C12-43 38-35 38-12 C38 9 6 28 0 39Z',
  diamond: 'M0-41 Q14-19 34 0 Q14 19 0 41 Q-14 19-34 0 Q-14-19 0-41Z',
  spade: 'M0-41 C-7-30-38-11-38 8 C-38 27-15 33-3 16 Q-5 32-17 39 H17 Q5 32 3 16 C15 33 38 27 38 8 C38-11 7-30 0-41Z',
  club: 'M0-40 C-20-40-27-20-14-6 C-39-12-49 18-27 27 Q-12 32-3 15 Q-6 32-16 39 H16 Q6 32 3 15 Q12 32 27 27 C49 18 39-12 14-6 C27-20 20-40 0-40Z',
}
type Suit = keyof typeof suits

export function Suits() {
  return <div className="suits" aria-hidden="true">
    {(['spade', 'heart', 'club', 'diamond'] as const).map(suit =>
      <svg key={suit} viewBox="-45 -45 90 90"><path d={suits[suit]} /></svg>)}
  </div>
}

function Card({ suit, angle, x, y }: { suit: Suit; angle: number; x: number; y: number }) {
  const ink = suit === 'heart' || suit === 'diamond' ? 'url(#vermilion)' : 'url(#charcoal)'
  const mirrored = suit === 'spade'
  return <g transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')' + (mirrored ? 'scale(-1 1)' : '')}>
    <rect x="-78" y="-105" width="156" height="221" rx="12" fill="#887353" />
    <rect x="-78" y="-108" width="156" height="220" rx="12" fill="#ddc9a7" />
    <rect x="-78" y="-110" width="156" height="220" rx="12" stroke="#fffdf4" strokeWidth="1.4" fill="url(#paper)"/>
    <rect x="-72" y="-104" width="144" height="208" rx="8" stroke="#b5955a" strokeWidth=".85" fill="none"/>
    {[0, 180].map(turn => <g key={turn} transform={'rotate(' + turn + ')'} fill={ink}>
      <path transform={mirrored ? 'translate(-107 0) scale(-1 1)' : undefined} d="M-65-96H-42V-93C-48-84-50-76-50-68H-57C-56-77-51-85-46-91H-61L-63-87H-65Z" />
      <path d={suits[suit]} transform="translate(-54 -54) scale(.23)" />
      <path d="M-63 36V85Q-53 85-53 95H34M-59 42V81Q-49 81-49 91H28" fill="none" stroke="#be984f" strokeWidth=".9" />
      <path d="M-63 88l4 5-4 5-4-5Z" fill="#c8a566"/>
    </g>)}
    <g fill="none" stroke="#caab70">
      <path d="M0-72 57 0 0 72-57 0Z" strokeWidth="1"/>
      <path d="M0-65 52 0 0 65-52 0Z" strokeWidth=".8"/>
      {[0, 180].map(turn => <g key={turn} transform={'rotate(' + turn + ')'}>
        <path d="M0-89 5-82 0-75-5-82Z" fill="#c7a261"/>
        <path d="M-5-77-26-51M5-77 26-51" />
      </g>)}
    </g>
    <path d={suits[suit]} transform="scale(.94)" fill={ink} stroke="url(#paper)" strokeWidth="4" paintOrder="stroke"/>
  </g>
}

function Spark({ x, y, size }: { x: number; y: number; size: number }) {
  return <path transform={'translate(' + x + ' ' + y + ') scale(' + size + ')'} fill="#f9d688" d="M0-13 Q1-1 10 0 Q1 1 0 13 Q-1 1-10 0 Q-1-1 0-13Z"/>
}

export function Fan() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) return
    const tilt = (e: MouseEvent) => {
      ref.current?.style.setProperty('--tilt', (e.clientX / innerWidth - .5) * 12 + 'deg')
      ref.current?.style.setProperty('--pitch', (.5 - e.clientY / innerHeight) * 8 + 'deg')
    }
    window.addEventListener('mousemove', tilt)
    return () => window.removeEventListener('mousemove', tilt)
  }, [])

  return <div className="fan" aria-hidden="true" ref={ref}>
    <svg viewBox="0 0 600 336" width="100%" height="100%">
      <defs>
        <linearGradient id="paper" x2=".7" y2="1">
          <stop stopColor="#fffef6"/><stop offset=".66" stopColor="#fff5df"/><stop offset="1" stopColor="#ecdec1"/>
        </linearGradient>
        <linearGradient id="vermilion" x2=".4" y2="1"><stop stopColor="#e44640"/><stop offset="1" stopColor="#bc1727"/></linearGradient>
        <linearGradient id="charcoal" x2=".3" y2="1"><stop stopColor="#263339"/><stop offset="1" stopColor="#0d181c"/></linearGradient>
      </defs>
      <g stroke="#ebc26f" fill="none">
        {Array.from({length: 75}, (_, i) => {
          const a = (i - 37) * 3.1
          const length = i % 2 === 0 ? (i % 4 === 0 ? 36 : 27) : 14
          return <path key={i} transform={'rotate(' + a + ' 300 222)'} opacity={i % 2 ? .28 : .55}
            strokeWidth={i % 2 ? 1 : 1.6} d={'M300 48v-' + length}/>
        })}
        <circle cx="300" cy="211" r="178" opacity=".22" strokeDasharray="1.3 5"/>
      </g>
      <Spark x={100} y={76} size={1.2}/><Spark x={56} y={202} size={.75}/>
      <Spark x={490} y={74} size={.8}/><Spark x={545} y={157} size={1.35}/>
      <Spark x={505} y={213} size={.5}/><Spark x={86} y={145} size={.45}/>
      <g className="fan-cards">
        <g className="side-card left-card"><Card suit="club" angle={-26} x={200} y={183}/></g>
        <g className="side-card right-card"><Card suit="spade" angle={26} x={400} y={183}/></g>
        <g className="top-card"><Card suit="heart" angle={0} x={300} y={156}/></g>
      </g>
    </svg>
  </div>
}

export function Frame() {
  return <div className="frame" aria-hidden="true">
    {[0, 1, 2, 3].map(n => <svg key={n} viewBox="0 0 94 94">
      <path d="M1 92V24Q24 24 24 1H92M6 68V29Q29 29 29 6H68" fill="none" stroke="currentColor" />
      <path fill="currentColor" d="M6 3l4 5-4 5-4-5Zm12 30 10-5 5-10 1 12-4 4-12-1Zm16 1 5 1 4 8-8-4Z" />
    </svg>)}
  </div>
}
