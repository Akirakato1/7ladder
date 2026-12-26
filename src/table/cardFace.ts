import { JOKER } from '../../shared/protocol'

// All measurements are on a 5:7 poker card. Vector pips keep the suit shapes
// consistent across iOS, desktop, and TV fonts (some of which use emoji).
const paper = '#fffaf0'
const ink = '#182335'
const red = '#c6253d'
const gold = '#dda747'

// Unit paths centered around the origin. Construct lazily so importing this
// module doesn't require a canvas environment.
const suits: Record<string, string> = {
  H: 'M0 .49 C-.09 .34 -.5 .09 -.5 -.18 C-.5 -.51 -.17 -.59 0 -.32 C.17 -.59 .5 -.51 .5 -.18 C.5 .09 .09 .34 0 .49Z',
  D: 'M0 -.56 Q.2 -.24 .43 0 Q.2 .24 0 .56 Q-.2 .24 -.43 0 Q-.2 -.24 0 -.56Z',
  S: 'M0 -.55 C-.1 -.39 -.5 -.13 -.5 .115 C-.5 .38 -.19 .44 -.045 .21 Q-.06 .42 -.205 .52 H.205 Q.06 .42 .045 .21 C.19 .44 .5 .38 .5 .115 C.5 -.13 .1 -.39 0 -.55Z',
  C: 'M0 -.53 C-.26 -.53 -.36 -.24 -.18 -.075 C-.49 -.15 -.65 .24 -.36 .356 Q-.165 .435 -.045 .2 Q-.07 .44 -.20 .52 H.20 Q.07 .44 .045 .2 Q.165 .435 .36 .356 C.65 .24 .49 -.15 .18 -.075 C.36 -.24 .26 -.53 0 -.53Z',
}

type Context = CanvasRenderingContext2D
type Pip = (x: number, y: number, size: number, invert?: boolean) => void

const ranks: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack' }
const names: Record<string, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' }

export function cardName(card: string) {
  if (card === JOKER) return 'Joker'
  const rank = card.slice(0, -1)
  return (ranks[rank] ?? rank) + ' of ' + names[card.slice(-1)]
}

// A three-point cap with brass bells. Both corners are readable even when
// adjacent cards cover nearly the entire illustration in a long hand.
function joker(ctx: Context, stacked: boolean) {
  const paint = (path: string, fill: string) => {
    ctx.fillStyle = fill
    ctx.fill(new Path2D(path))
  }
  ctx.textAlign = 'center'
  ctx.font = 'bold 98px Georgia, "Times New Roman", serif'
  for (let side = 0; side < 2; side++) {
    for (const [i, letter] of [...JOKER].entries()) {
      ctx.fillStyle = i % 2 === 0 ? red : ink
      ctx.fillText(letter, 103, 100 + 85 * i)
    }
    ctx.translate(640, 896)
    ctx.rotate(Math.PI)
  }
  if (stacked) ctx.globalAlpha = .21
  ctx.translate(320, 448)
  paint('M-115 60Q-150-166-12-234Q-25-130 86 48Z', gold)
  paint('M-109 66Q-132-137-12-178Q-27-69 0 61Z', ink)
  paint('M-112 78Q-169-190 9 55L8 72Q-105-33-112 78Z', red)
  paint('M0 76Q76-187 122-120Q125-50 93 78Z', red)
  paint('M0 76Q82-98 122-120Q54-39 95 78Z', ink)
  paint('M-102 45Q0 5 102 45L98 123Q0 96-98 123Z', gold)
  paint('M-92 56Q0 26 92 56L89 108Q0 81-89 108Z', ink)
  for (const x of [-58, 0, 58]) {
    ctx.save()
    ctx.translate(x, x === 0 ? 69 : 77)
    paint('M0-23L16 0 0 23-16 0Z', paper)
    ctx.restore()
  }
  for (const [x, y] of [[-112, 76], [-12, -234], [122, -120]]) {
    ctx.fillStyle = gold
    ctx.beginPath()
    ctx.arc(x, y, 22, 0, Math.PI*2)
    ctx.fill()
  }
}

// Filigree around the central ace, clear of both corner indices.
function aceOfSpades(ctx: Context, pip: Pip) {
  pip(320, 448, 388)
  ctx.save()
  ctx.translate(320, 448)
  ctx.strokeStyle = gold
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const side of [1, -1]) {
    ctx.save()
    ctx.scale(side, 1)
    ctx.stroke(new Path2D('M0-187 C39-129 171-44 171 41 C171 120 65 149 20 79 Q21 145 54 185 H0'))
    ctx.stroke(new Path2D('M0-138 C16-99 82-64 92-17 Q110 59 68 63 C38 65 44 23 66 30 Q76 35 68 44 M96-19 C169 25 153 99 109 94 S100 47 118 69 M9 109 Q8 143 23 168 H0'))
    ctx.fillStyle = paper
    ctx.fill(new Path2D('M119-15 Q125-3 140 4 Q126 5 128 18 Q125 0 119-15 M40 73 Q62 80 76 100 Q50 95 40 73'))
    ctx.restore()
  }
  ctx.fillStyle = gold
  ctx.fill(new Path2D('M0-127L13-103 0-84-13-103Z M0 47L12 65 0 85-12 65Z'))
  ctx.font = 'bold 113px Georgia, serif'
  ctx.fillStyle = paper
  ctx.fillText('A', 0, 28)
  ctx.restore()
}

function numberPips(n: number, pip: Pip) {
  if (n === 1) {
    pip(320, 448, 310)
    return
  }
  const columns = n <= 3 ? [320] : [184, 456]
  const rows = n >= 9 ? [155, 350, 546, 741]
    : n >= 6 ? [155, 448, 741] : [155, 741]
  for (const x of columns) {
    for (const y of rows) pip(x, y, 117, y > 448)
  }
  if (n === 3 || n === 5 || n === 9) pip(320, 448, 117)
  if (n === 7 || n === 8) pip(320, 301, 117)
  if (n === 8) pip(320, 595, 117, true)
  if (n === 10) {
    pip(320, 253, 117)
    pip(320, 643, 117, true)
  }
}

// A double-ended court portrait, with a different headdress for each rank.
// Draw one half and rotate to keep the figure legible from both ends.
function court(ctx: Context, rank: string, color: string, pip: Pip) {
  const path = (d: string, fill: string) => {
    ctx.fillStyle = fill
    ctx.fill(new Path2D(d))
  }
  const trim = color === red ? ink : red
  const line = (d: string, stroke: string, width = 4) => {
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.stroke(new Path2D(d))
  }
  ctx.save()
  ctx.translate(320, 448)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  line('M-195-355H195V355H-195Z', ink, 5)
  line('M-185-345H185V345H-185Z', gold, 3)
  for (let half = 0; half < 2; half++) {
    ctx.rotate(Math.PI)
    pip(146, -280, 66)
    // A sword, a rosette and a lance distinguish the three court ranks.
    line('M-151-55V-241', ink, 12)
    line('M-151-55V-241', gold, 5)
    if (rank === 'Q') {
      for (let i = 0; i < 6; i++) {
        ctx.save()
        ctx.translate(-151,-244)
        ctx.rotate(Math.PI*i/3)
        path('M0 0 C-27-37 27-37 0 0Z', trim)
        ctx.restore()
      }
      path('M-151-255L-139-244-151-233-163-244Z', gold)
      path('M-151-176Q-180-189-175-209Q-152-202-151-176Z', ink)
    } else {
      const blade = rank === 'K' ? 'M-151-321L-136-284V-154H-166V-284Z' : 'M-151-313L-128-253-151-207-174-253Z'
      path(blade, gold)
      line(blade, ink, 4)
      line(rank === 'K' ? 'M-151-288V-164 M-176-153H-126' : 'M-151-288V-231', ink, 5)
    }
    path('M-186 0V-74L-46 -142H42L186 -74V0Z', color)
    path('M-186 -73L-101 -113L94 0H-14Z', gold)
    path('M-81 -124L-55 -136L174 0H132Z', paper)
    path('M43 -135L183 -70L149 -53L28 -109Z', trim)
    line('M-183-69L-63-3 M58-110L181-51 M98-112L181-72', paper, 4)
    for (let i = 0; i < 5; i++) {
      ctx.save()
      ctx.translate(-117 + i * 35,-88 + i * 19)
      path('M-10-6L3-8 11 6-3 8Z', trim)
      ctx.restore()
    }
    path('M109-46L127-40 128-21 109-27Z M139-31L157-25 158-6 139-12Z', gold)
    path('M-164-40L-150-22-164-5-178-22Z M-122-31L-112-18-122-5-132-18Z', gold)
    path('M-78 -245Q0 -322 80 -245L87 -204L110 -166L87 -161V-131Q73 -111 25 -117L13 -84L-80 -136Z', ink)
    path('M-23 -253L69 -238L76 -199L94 -172L76 -169L74 -140Q60 -126 17 -130L5 -100L-47 -135Z', paper)
    path('M28 -212Q50 -229 67 -210L58 -210Q49 -187 40 -210Z', ink)
    line('M24-218Q41-233 64-219 M64-198L78-176 67-172 M57-154L74-155', ink, 4)
    path('M-91 -251Q-113 -135 -138 -119Q-31 -92 -13 -154L-1 -243Z', ink)
    path('M-70 -226Q-73 -159 -99 -131Q-63 -141 -57 -213Z', gold)
    line('M-43-222Q-54-127-100-124 M-22-213Q-28-153-58-133', paper, 4)
    if (rank === 'K') {
      path('M-4 -175Q21 -129 89 -149L66 -72L15 -94Z', ink)
      path('M-95 -230L-119 -334L-56 -293L-14 -344L28 -293L96 -334L75 -230Z', gold)
      line('M-85-280L-57-265-14-314 28-265 67-280 M23-133L57-101 M46-134L66-119', trim, 6)
      path('M-14-298L1-280-14-263-29-280Z', red)
    } else if (rank === 'Q') {
      path('M-95 -230L-113 -318L-58 -287L-25 -339L13 -288L80 -315L72 -230Z', trim)
      path('M-95 -230L-110 -284L-56 -262L-25 -309L15 -262L78 -284L72 -230Z', gold)
      path('M-23 -195A15 15 0 1 1 -24 -195Z', gold)
    } else {
      path('M-91 -228Q-198 -288 -73 -322Q47 -350 99 -272L74 -228Z', trim)
      path('M-90 -229Q-78 -296 54 -302Q-26 -285 -42 -229Z', gold)
      line('M-98-265Q-102-309-23-317 M-7-259Q18-290 66-286', paper, 4)
    }
    path('M-94 -254H78V-235H-94Z', ink)
    path('M-11 -263L9 -245L-11 -226L-31 -245Z', paper)
    for (const x of [-71,-47,27,51]) {
      ctx.fillStyle = gold
      ctx.fillRect(x, -248, 8, 8)
    }
  }
  ctx.restore()
}

// Georgia's old-style digits (notably 3, 5, 7 and 9) dip below the baseline.
// Align the visible ink, including the Q's tail, to a common box. Both
// ends of the card and both board renderers share these measurements.
export function drawRank(ctx: Context, rank: string, cx: number, cy: number, maxWidth: number, height: number) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(rank)
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  ctx.translate(cx, cy)
  if (h > 0 && w > 0) {
    const scale = height / h
    ctx.scale(Math.min(scale, maxWidth / w), scale)
    ctx.fillText(rank, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
      (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
  } else {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(rank, 0, 0, maxWidth)
  }
  ctx.restore()
}

/** Draw at display resolution for hands, or at texture resolution for 3D. */
export function drawCardFace(card: string, width = 640, compact = false, stacked = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.round(width * 1.4)
  const ctx = canvas.getContext('2d')!
  ctx.scale(width / 640, canvas.height / 896)
  const rank = card.slice(0, -1)
  const suit = card.slice(-1)
  const color = suit === 'H' || suit === 'D' ? red : ink
  const shape = new Path2D(suits[suit] ?? '')
  const pip: Pip = (x, y, size, invert = false) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, invert ? -size : size)
    ctx.fillStyle = color
    ctx.fill(shape)
    ctx.restore()
  }
  const stock = ctx.createLinearGradient(0, 0, 640, 896)
  stock.addColorStop(0, '#fffdf6')
  stock.addColorStop(0.5, paper)
  stock.addColorStop(1, '#fff4df')
  ctx.fillStyle = stock
  ctx.fillRect(0, 0, 640, 896)
  const foil = '#c2a269'
  ctx.lineWidth = 2.7
  ctx.strokeStyle = foil
  ctx.stroke(new Path2D('M40 14H600Q626 14 626 40V856Q626 882 600 882H40Q14 882 14 856V40Q14 14 40 14Z'))
  if (card === JOKER) {
    joker(ctx, stacked)
    return canvas
  }
  const corner = new Path2D('M60 634V789Q100 789 100 834H408M77 666V773Q116 773 116 818H375')
  ctx.font = compact ? 'bold 204px Georgia, "Times New Roman", serif' : 'bold 118px Georgia, "Times New Roman", serif'
  ctx.textAlign = 'center'
  for (let index = 0; index < 2; index++) {
    ctx.stroke(corner)
    ctx.fillStyle = foil
    ctx.fill(new Path2D('M72 799L87 816L72 833L57 816Z'))
    ctx.fillStyle = color
    if (compact) {
      drawRank(ctx, rank, 137, 114, 183, 136)
      pip(137, 281, 126)
    } else {
      drawRank(ctx, rank, 74, 76, 95, 78)
      pip(74, 175, 66)
    }
    ctx.translate(640, 896)
    ctx.rotate(Math.PI)
  }
  // Tone down the art under an adjacent card, keeping the corner indexes clear.
  if (stacked) ctx.globalAlpha = .18
  if (['J', 'Q', 'K'].includes(rank)) {
    if (compact) {
      ctx.translate(320, 448)
      ctx.scale(.66, .66)
      ctx.translate(-320, -448)
    }
    court(ctx, rank, color, pip)
  } else if (card === 'AS' && !compact) aceOfSpades(ctx, pip)
  else if (compact) pip(320, 448, 250)
  else numberPips(rank === 'A' ? 1 : Number(rank), pip)
  return canvas
}
