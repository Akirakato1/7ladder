import type { CSSProperties } from 'react'
import { AVATARS, type Preset } from '../shared/avatar'
import './avatar.css'

type Mood = 'idle' | 'ask' | 'give' | 'play' | 'thinking'

// Ink, paper and a single spot color, including the backdrop and emotes.
const colors: Record<Preset, [string, string, string]> = {
  grey: ['#202b3f', '#fff7e1', '#99b3cf'],
  mocha: ['#302423', '#fff0cb', '#948076'],
  pomeranian: ['#402823', '#fffaf0', '#ffad7d'],
  poodle: ['#292332', '#fff8e7', '#c1b2ed'],
  snake: ['#163c33', '#fffad6', '#9ddd77'],
  tiger: ['#38252c', '#fff4cf', '#ffa842'],
  rabbit: ['#442438', '#fff7ea', '#ffa7b3'],
  panda: ['#202532', '#fffaf0', '#81dfca'],
}
const ink = 'var(--pet-ink)'
const paper = 'var(--pet-paper)'
const spot = 'var(--pet-spot)'
const sides = ['', 'translate(100 0) scale(-1 1)']

function Head({ pet }: { pet: Preset }) {
  switch (pet) {
    case 'grey':
      return <>
        <path fill={spot} stroke={ink} d="M14 42Q10 8 23 15L38 25Q50 22 62 25L77 15Q90 8 86 42C104 80 64 85 50 85S-4 80 14 42Z"/>
        <path fill={paper} d="M21 36L20 21L32 28ZM79 36L80 21L68 28ZM50 47C44 47 45 55 33 59C18 65 32 81 50 81S82 65 67 59C55 55 56 47 50 47Z"/>
        <path fill="none" stroke={ink} d="M19 60L7 57M20 66L10 69M81 60L93 57M80 66L90 69"/>
      </>
    case 'mocha':
      // The cream blaze, dark cheek bars, wide ringed eyes and short frown
      // follow Mocha's tabby markings in the original Zeitklus portrait.
      return <>
        <path fill={spot} stroke={ink} d="M18 41Q12 26 18 14Q21 7 39 24L60 24Q84 6 84 19Q84 32 79 40L89 65C83 88 19 90 12 65Z"/>
        <path fill={paper} d="M21 34L22 18L33 28ZM77 34L78 20L67 28ZM27 49Q30 33 50 34Q69 33 73 49L57 51L55 59Q77 61 71 70Q52 85 29 71Q23 61 45 59L43 51Z"/>
        {sides.map(t => <g key={t} transform={t}>
          <path d="M37 27Q37 37 44 40Q45 34 37 27M44 26Q50 39 49 25ZM16 53L28 56L15 59ZM17 62L26 63L21 67Z"/>
          <path stroke={paper} strokeWidth="1.8" d="M37 61L9 63M36 65L12 72"/>
        </g>)}
      </>
    case 'pomeranian':
      return <>
        <path fill={paper} stroke={ink} d="M15 40Q12 6 25 17L36 25L48 17L48 23L60 17V25L75 17Q88 7 85 40L93 47L88 50L95 64L87 63L87 73L77 72L72 82L66 78L51 87L36 79L30 82L24 73L13 74L15 65L5 65L12 52L7 49Z"/>
        <path fill={spot} d="M22 37L22 24L31 30ZM78 37L78 24L69 30Z"/>
        <ellipse fill={spot} cx="23" cy="62" rx="7" ry="4"/>
        <ellipse fill={spot} cx="77" cy="62" rx="7" ry="4"/>
      </>
    case 'poodle':
      return <>
        <path d="M20 36C13 29 21 19 31 20C33 10 46 8 52 14C62 4 76 15 73 23Q89 21 83 38C100 43 99 69 84 67Q77 87 50 85Q23 87 16 67C-3 69 1 40 20 36Z"/>
        <path fill="none" stroke={spot} d="M17 40Q24 39 24 32M83 40Q76 39 76 32M35 25Q37 20 44 21"/>
        <ellipse cx="50" cy="66" rx="18" ry="14" fill={paper}/>
      </>
    case 'snake':
      return <>
        <path fill={spot} stroke={ink} d="M15 45C15 8 85 8 85 45C108 72 72 82 50 82S-8 72 15 45Z"/>
        <path fill={paper} d="M12 61Q50 51 88 61C86 84 14 84 12 61Z"/>
        <path fill={paper} d="M50 23L57 31L50 38L43 31Z"/>
        <circle cx="46" cy="55" r="2"/><circle cx="54" cy="55" r="2"/>
      </>
    case 'tiger':
      return <>
        {sides.map(t => <g key={t} transform={t}>
          <circle fill={spot} stroke={ink} cx="25" cy="29" r="14"/>
          <circle cx="25" cy="29" r="8"/>
        </g>)}
        <path fill={spot} stroke={ink} d="M50 19C22 19 10 38 10 58C10 91 90 91 90 58C90 38 78 19 50 19Z"/>
        <path fill={paper} d="M50 50C44 50 44 55 32 57C7 66 33 80 50 80S93 66 68 57C56 55 56 50 50 50Z"/>
        <path d="M44 20L50 38L56 20Z"/>
        {sides.map(t => <path key={t} transform={t} d="M29 24L41 34L36 21ZM10 51L24 55L10 59ZM12 64L26 62L16 71Z"/>)}
      </>
    case 'rabbit':
      return <>
        <path fill={paper} stroke={ink} d="M26 36C5 1 39-6 43 28H57C61-6 95 1 74 36C111 93-11 93 26 36Z"/>
        <path fill={spot} d="M29 30C13 8 33 3 37 27ZM71 30C87 8 67 3 63 27Z"/>
        <ellipse cx="26" cy="62" rx="6" ry="4" fill={spot}/>
        <ellipse cx="74" cy="62" rx="6" ry="4" fill={spot}/>
      </>
    case 'panda':
      return <>
        <circle cx="23" cy="26" r="14"/>
        <circle cx="77" cy="26" r="14"/>
        <path fill={paper} stroke={ink} d="M50 18C26 18 12 34 10 53C6 76 28 84 50 84S94 76 90 53C88 34 74 18 50 18Z"/>
        {sides.map(t => <g key={t} transform={t}>
          <path d="M43 42C50 55 26 72 18 58C11 44 35 26 43 42Z"/>
          <ellipse fill={spot} cx="24" cy="66" rx="5.5" ry="3"/>
        </g>)}
      </>
  }
}

function Expression({ pet, mood }: { pet: Preset; mood: Mood }) {
  const dark = pet === 'poodle' || pet === 'panda'
  const line = dark ? paper : ink
  const brow = pet === 'panda' ? ink : line
  const asking = mood === 'ask'
  return <>
    <g className="pet-eyes">
      {sides.map((t, i) => <g key={t} transform={t}>
        {mood === 'give' || (mood === 'play' && i === 1)
          ? <path stroke={line} fill="none" strokeWidth="4.5" d="M26 51Q33 42 40 51"/>
          : <>
            {(pet === 'mocha' || dark || asking) && <circle cx="33" cy="49" r={asking ? 10 : 9} fill={paper} stroke={ink} strokeWidth="2"/>}
            <g className={mood === 'thinking' ? 'pet-glance' : ''}>
              <ellipse cx="33" cy="49" rx={asking ? 8 : pet === 'panda' ? 5 : 6} ry={asking ? 8 : pet === 'panda' ? 6 : 7}/>
              <circle fill={paper} cx={i ? 35 : 31} cy="46" r={asking ? 3.3 : 2.2}/>
              {asking && <circle fill={paper} cx={i ? 30 : 36} cy="53" r="1.7"/>}
            </g>
          </>}
        {asking && <path fill="none" stroke={brow} d="M27 36Q35 36 39 32"/>}
      </g>)}
    </g>
    {mood === 'thinking' && <path fill="none" stroke={brow} d="M28 36L38 39M62 35Q69 31 74 34"/>}
    {pet !== 'snake' && <path d="M44 59C44 55 56 55 56 59Q50 68 44 59Z"/>}
    {asking ? <ellipse cx="50" cy="69" rx="4" ry="4.5"/>
      : mood === 'thinking' ? <path stroke={ink} fill="none" d="M42 68Q46 63 50 68T58 68"/>
      : mood === 'give' || mood === 'play' || pet === 'pomeranian' ? <path d="M40 65Q50 68 60 65Q50 85 40 65Z"/>
      : pet === 'mocha' ? <path fill="none" stroke={ink} d="M44 70L50 66L56 70"/>
      : pet === 'snake' ? <path fill="none" stroke={ink} d="M36 63Q50 69 64 63M50 66V76M45 80L50 76L55 80"/>
      : <path stroke={ink} fill="none" d="M40 66Q45 72 50 64Q55 72 60 66"/>}
  </>
}

function Emote({ mood }: { mood: Mood }) {
  if (mood === 'thinking') return <g className="pet-thought">
    <circle cx="77" cy="24" r="13.5" fill={paper} stroke={ink}/>
    <path d="M72 20C72 12 86 15 81 21L77 25V26" fill="none" stroke={ink} strokeWidth="4"/>
    <circle cx="77" cy="31" r="2.3"/>
  </g>
  if (mood === 'give' || mood === 'play') return <g className="pet-card">
    <g transform={mood === 'give' ? 'translate(77 69) rotate(20) scale(.9)' : 'translate(26 29) rotate(-20) scale(.84)'}>
      <rect x="-12" y="-16" width="24" height="33" rx="4" fill={paper} stroke={ink}/>
      <path d="M0-8C-5-2-13 4-1 4L-4 8H4L1 4C13 4 5-2 0-8Z"/>
    </g>
  </g>
  return null
}

export function Avatar({ avatar, mood = 'idle' }: { avatar: string; mood?: Mood }) {
  const pet = AVATARS.find(item => item === avatar)
  if (!pet) return <img className="pet-photo" alt="" src={avatar} draggable={false}/>
  const [dark, light, accent] = colors[pet]
  const white = pet === 'rabbit' || pet === 'pomeranian'
  const coat = white ? paper : pet === 'poodle' || pet === 'panda' ? ink : spot
  const rim = coat === ink ? paper : ink
  const style = { '--pet-ink': dark, '--pet-paper': light, '--pet-spot': accent, '--blink': -AVATARS.indexOf(pet) * .49 + 's' }
  return <svg className="pet-face" data-mood={mood} aria-hidden="true" viewBox="0 0 100 100"
    style={style as CSSProperties} fill={ink} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="50" cy="50" r="50" fill={coat === spot ? paper : spot}/>
    <path d="M13 100Q16 70 50 70Q84 70 87 100Z" fill={coat} stroke={ink}/>
    <ellipse cx="50" cy="96" rx="15" ry="22" fill={paper}/>
    <g className="pet-head">
      <Head pet={pet}/>
      <Expression pet={pet} mood={mood}/>
    </g>
    <Emote mood={mood}/>
    {sides.map((t, i) => <g key={t} transform={t}>
      <g className={i ? 'pet-right' : 'pet-left'}>
        {pet === 'snake' ? <path fill={spot} stroke={ink} d="M35 89Q14 92 16 68Q22 78 34 79Q43 84 35 89Z"/>
          : <>
            <ellipse cx="29" cy="84" rx="11" ry="10" fill={coat} stroke={rim}/>
            {mood === 'ask' ? <path d="M24 85Q29 77 34 85Q36 90 29 88Q22 90 24 85Z" fill={rim}/>
              : <path d="M26 90V93M32 90V93" stroke={rim} strokeWidth="2.5"/>}
          </>}
      </g>
    </g>)}
  </svg>
}
