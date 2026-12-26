// Capture only the app tabs. A separate browser context per seat keeps real
// private hands, credentials and preferences independent. Never persist tokens.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync, openSync, closeSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

const dir = process.argv[2]
if (!dir) throw Error('Pass an empty recording directory')
mkdirSync(dir, { recursive: true })
const origin = process.env.ROOMS_ORIGIN || 'http://127.0.0.1:8787'
const players = [
  {name: 'Aki', pet: 'Mocha'},
  {name: 'Ren', pet: 'Tiger'},
  {name: 'Hana', pet: 'Rabbit'},
  {name: 'Kai', pet: 'White Pomeranian'},
]
const frames = []
const events = [], sounds = []
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--autoplay-policy=no-user-gesture-required']})
let start = Date.now()
const clock = () => (Date.now()-start)/1000
const save = (file, data) => writeFileSync(join(dir,file),JSON.stringify(data))
const cue = (id, volume=1, delay=0) => sounds.push({t:clock()+delay,id,volume})
const log = (...items) => console.log(clock().toFixed(2), ...items)
const snapshot = () => save('timeline.json',{duration:Math.round(clock()*30)/30,events,sounds,players})
let phase = 'Room', code = ''
function event(who, title, detail='', card='', tag='') {
  const t = clock()
  events.push({t, phase, who, title, detail, card, tag, code})
  log(phase,players[who].name,title)
  snapshot()
}
async function until(test, description, timeout=9000) {
  const end = Date.now()+timeout
  while (!test()) {
    if(Date.now()>end) throw Error('Waiting for ' + description)
    await wait(14)
  }
}
function pointers() {
  // A brief ring locates real taps on the recording, including inside modals.
  let dot
  document.addEventListener('pointerdown', e=>{
    dot?.remove()
    const mark = document.createElement('div')
    dot = mark
    mark.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;border-radius:50%;width:35px;height:35px;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #122d2244,0 2px 10px #0d210c66;border:2px solid #fff5c8;background:#ffcf6852;'
    mark.style.left = e.clientX+'px'
    mark.style.top = e.clientY+'px'
    ;(document.querySelector('dialog[open]')||document.body).append(mark)
  },true)
  document.addEventListener('pointermove',e=>{
    if(!dot) return
    dot.style.left=e.clientX+'px'
    dot.style.top=e.clientY+'px'
  },true)
  function end(){
    const mark=dot
    if(!mark)return
    dot=null
    const anim=mark.animate([{opacity:1,transform:'translate(-50%,-50%) scale(.74)'},{opacity:0,transform:'translate(-50%,-50%) scale(1.36)'}], {duration:390,easing:'ease-out',fill:'forwards'})
    anim.onfinish=()=>mark.remove()
  }
  document.addEventListener('pointerup',end,true)
  document.addEventListener('pointercancel',end,true)
}
async function make(i) {
  const tv = i<0, key = tv ? 'tv' : 'p'+i
  const viewport = tv ? {width:1040,height:940} : {width:390,height:844}
  const page = await browser.newPage({baseURL:origin,viewport,deviceScaleFactor:1,isMobile:!tv,hasTouch:!tv})
  const client = {i,page,key,view:null}
  page.setDefaultTimeout(7500)
  await page.addInitScript(pointers)
  page.on('pageerror',e=>log(key,'browser error',e.message))
  page.on('websocket',ws=>ws.on('framereceived', ({payload})=>{
    const message=JSON.parse(String(payload))
    if(message.type==='state')client.view=message.room
    else if(message.type==='error')log(key,message.error)
  }))
  await page.goto('/')
  await page.getByRole('heading',{name:'七並べ'}).waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const cdp = await page.context().newCDPSession(page)
  const fd = openSync(join(dir,key+'.mjpg'),'wx')
  const list = []
  let offset = 0, last = 0
  cdp.on('Page.screencastFrame',({metadata,data,sessionId})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    const ts = metadata.timestamp*1000
    const now = Date.now()
    const tick = Math.abs(ts-now)<2000 ? ts : now
    // Keep every phone update. A new screen may only repaint once, even
    // when the previous animation produced a frame a few milliseconds ago.
    if (tv && tick-last<24) return
    last=tick
    const buffer=Buffer.from(data,'base64')
    if (!list.length) {
      writeFileSync(join(dir,key+'.jpg'),buffer)
      log(key,'clock offset ms',Math.round(ts-now),'viewport',metadata.deviceWidth,metadata.deviceHeight)
    }
    list.push({ms:tick,offset,size:buffer.byteLength})
    offset+=writeSync(fd,buffer)
  })
  const saveTrack = ()=>save(key+'.json',list.map(({ms,offset,size})=>({t:(ms-start)/1000,offset,size})))
  frames.push({key,list,saveTrack,stop:async()=>{
    await cdp.send('Page.stopScreencast').catch(()=>{})
    await wait(60)
    closeSync(fd)
    saveTrack()
    log(key,'captured',list.length,'frames',Math.round(offset/1e6),'MB')
  }})
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:95,everyNthFrame:1,maxWidth:viewport.width,maxHeight:viewport.height})
  return client
}
const button=(c,name)=>c.page.getByRole('button',{name,exact:true}).last()
async function press(c,name,sound='tap'){
  const btn=button(c,name)
  if(c.i<0) await btn.click()
  else await btn.tap()
  if(sound)cue(sound)
}
const card=(c,id)=>c.page.locator('.hand-card[data-card="'+id+'"]')
async function select(c,id) {
  await card(c,id).tap()
  cue('select')
}
async function drag(c,from,to,duration) {
  // The actual phone is in portrait lock. +X on-screen is up in the hand.
  const mouse=c.page.mouse
  await mouse.move(from.x,from.y)
  await mouse.down()
  if(Math.abs(to.y-from.y)>Math.abs(to.x-from.x))cue('slide',.45)
  const steps=Math.ceil(duration/19)
  for(let i=1;i<=steps;i++){
    const p=i/steps, s=p*p*(3-2*p)
    await mouse.move(from.x+s*(to.x-from.x),from.y+s*(to.y-from.y))
    await wait(duration/steps)
  }
  await mouse.up()
}
const focusPoint=async loc=>{
  const b=await loc.boundingBox()
  return {x:b.x+b.width*.63,y:b.y+Math.min(22,b.height*.5)}
}
function fullName(id) {
  if(id==='JOKER')return 'Joker'
  const rank=id.slice(0,-1)
  const suit=({S:'spades',H:'hearts',D:'diamonds',C:'clubs'})[id.at(-1)]
  return (({A:'Ace',J:'Jack',Q:'Queen',K:'King'})[rank]??rank)+' of '+suit
}
function missing(id) {
  const values=['A','2','3','4','5','6','7','8','9','10','J','Q','K']
  const index=values.indexOf(id.slice(0,-1))
  return values[index+(index<6?1:-1)] + id.at(-1)
}
let host, bots
const current=()=>host.view
const clientFor=id=>bots.find(b=>b.view?.me?.id===id)
async function ready() {
  const clients=await Promise.all([-1,0,1,2,3].map(make))
  host=clients[0]; bots=clients.slice(1)
  await until(()=>frames.every(f=>f.list.length),'first video frames')
  await wait(1050)
  start=Date.now()
  event(0,'Create a room','One shared screen and four phones. Each player gets a private hand.','','Host setup')
  await wait(1650)
  await press(host,'Language')
  await wait(1750)
  await press(host,'Language')
  await wait(400)
  await press(host,'How to play')
  await wait(2400)
  await press(host,'Close')
  await wait(500)
  await press(host,'Create room')
  event(0,'Four fixed seats','The game starts automatically when all four players are ready.','','Host setup')
  await wait(2550)
  if (process.env.DEMO_TRIAL) return
  await press(host,'Create room')
  await until(()=>!!current()?.code,'room creation')
  code=current().code
  await host.page.locator('.code-card .room-code').waitFor()
  event(0,'Room '+code,'Enter the four letters on a phone or scan the QR code on the shared screen.','','Join the room')
  await Promise.all(bots.slice(1).map(b=>b.page.goto('/join/'+code)))
  await wait(1300)
  for(const b of bots){
    const i=b.i, {name,pet}=players[i]
    if (i===0) {
      await press(b,'Join room')
      await wait(500)
      await b.page.locator('input.code-input').pressSequentially(code,{delay:180})
      await wait(350)
    }
    event(i,name+' joins',i===0?'Choose a name and an avatar.':(i===1?'The invite link fills in the room code.':i===2?'Each player can choose a different language.':'The last ready tap starts a five-second countdown.'),'','Seat '+(i+1)+' of 4')
    await b.page.getByLabel('Your name').pressSequentially(name,{delay:i===0?170:100})
    await wait(200)
    await press(b,pet)
    players[i].avatar=await button(b,pet).locator('svg').evaluate(svg=>svg.outerHTML)
    await wait(i===0?1040:430)
    await press(b,'Join room')
    await until(()=>!!b.view?.me,'seat '+name)
    assert.deepEqual(b.view.settings,{mode:'honest',autoSevens:true})
    await button(b,'Ready').waitFor()
    if(i===0) {
      event(0,'Ready up','The host left auto-play on, so everyone’s sevens will go straight onto the table.','','Player lobby')
      await wait(1900)
    }else await wait(450)
    await press(b,'Ready')
    await wait(720)
  }
  event(3,'All four ready','The four sevens will line up by suit. Aki joined first and will lead.','','The deal')
  cue('turn',.8)
  await until(()=>current().phase==='playing','first deal')
}

function deal() {
  cue('shuffle')
  for(let i=0;i<4;i++)cue('land',.5,.39+i*.095)
  cue('turn',.5,.86)
}
async function controls(){
  const b=bots[0]
  phase='Round 1'
  event(0,'All four sevens are down','Aki joined first, so she leads. Each suit can grow in both directions.','','Opening deal')
  deal()
  const rack=b.page.locator('.hand-card')
  await rack.first().waitFor()
  await wait(2250)
  event(0,'Arrange the hand','Drag a card across the row or tap Sort to group the hand by suit.','','Hand controls')
  await wait(380)
  await drag(b,await focusPoint(rack.last()),await focusPoint(rack.first()),475)
  cue('reorder')
  await wait(650)
  await press(b,'Sort','shuffle')
  await wait(1150)
  event(0,'Show the board','The phone can show both the shared table and the private hand.','','Hand controls')
  await press(b,'Show board')
  await wait(2600)
  await press(b,'Hide board')
  await wait(650)
}
let singles=0, requests=0, gifts=0
async function action(){
  const s=current()
  const b=clientFor(s.request?.giverId??s.turnId)
  await until(()=>b.view.step===s.step && b.view.round===s.round && b.view.phase==='playing','current hand')
  const {hand,moves,canAsk}=b.view.me
  const giving=!!s.request
  const ask=!giving&&!moves.length
  assert.ok(!ask||canAsk,'No move or card request available')
  const cards=giving ? moves.find(([id])=>id===s.bomb)??moves[0]
    : ask ? [] : moves.find(m=>m.length===2)??moves[0]
  if(giving)assert.equal(cards?.length,1,'Expected a legal gift')
  const pair=cards.length===2
  const single=!giving&&!ask&&!pair
  const flick=single && ++singles%9===2
  const id=cards.find(c=>c!=='JOKER')??cards[0]
  let title,detail='',tag=''
  if(ask) {
    const idx=s.players.findIndex(p=>p.id===s.turnId)
    const target=[...s.players.slice(idx+1),...s.players.slice(0,idx)].find(p=>!p.place)
    title='Asks '+target.name+' for a card'
    tag='No legal play'
    if(++requests===1)detail='With no connecting card, the player must ask the next person still in the round.'
  } else if(giving) {
    title='Gives '+s.players.find(p=>p.id===s.request.askerId).name+(id===s.bomb?' the bomb':' a card')
    tag='Private handoff'
    ++gifts
    if(id===s.bomb)detail='The original card has lost its slot to the Joker. It can only be given away.'
    else if(gifts===1)detail='Only the two players see the card. The giver takes the next turn.'
  } else if(pair) {
    title='Joker + '+fullName(id)
    detail='The Joker fills the gap at the '+fullName(missing(id))+'. The real card becomes the bomb.'
    tag='Two cards together'
  } else {
    title='Plays the '+fullName(id)
    if(singles===1)detail='Tap once to lift the card. Tap again to play it.'
    if(singles===2)detail='A quick upward flick also plays the card.'
    if(hand.length===1)detail='The last card leaves the hand.'
  }
  event(b.i,title,detail,id,tag)
  await wait(detail?700:300)
  if(ask) await press(b,'Ask for card','request')
  else {
    for(const c of cards) {
      await select(b,c)
      await wait(pair?700:detail?770:325)
    }
    if(flick) {
      const from=await focusPoint(card(b,cards[0]))
      await drag(b,from,{x:375,y:from.y},155)
    } else await card(b,cards[0]).tap()
    cue('flick')
  }
  await until(()=>current().step!==s.step||current().phase==='finished','action acknowledgement')
  if(giving)cue('receive')
  else if(!ask){
    cue('slide',.48,.065)
    cue('land',.95,.39)
    if(pair)cue('land',.8,.49)
  }
  const next=current()
  if(!next.request && next.phase==='playing')cue('turn', .4, giving ? .235 : pair ? .67 : .575)
  const cleared=next.players.find(p=>p.id===b.view.me.id)?.place
  await wait(next.phase==='finished'?1030:pair?1930:detail?1440:giving||ask?1050:815)
  if(cleared&&next.phase==='playing'){
    event(b.i,players[b.i].name+' finishes '+['','first','second','third'][cleared],
      'The remaining players keep playing for points.','','上がり')
    cue('turn',.8)
    await wait(1950)
  }
}
async function play(){
  await controls()
  while(current().phase==='playing'){
    assert.ok(current().step<180,'unexpectedly long round')
    await action()
  }
  assert.equal(current().phase,'finished')
  const winner=current().winnerId
  const w=clientFor(winner).i
  phase='Voting'
  event(w,players[w].name+' wins round one','Each player earns one point per opponent beaten. The trophy marks the overall lead.','','Standings')
  await wait(4250)
  for(const b of bots){
    const yes=b.i!==3
    event(b.i,players[b.i].name+' votes '+(yes?'yes':'no'),yes?'The countdown waits for everyone to vote.':'Three players voted yes, so the next deal can start.','','Play again?')
    await wait(510)
    await press(b,yes?'Yes':'No')
    await until(()=>current().players[b.i].vote===yes,'vote')
    await wait(yes?890:1550)
  }
  const original=current().countdownEndsAt
  assert.ok(original)
  event(3,'Kai changes to yes','Changing a vote resets the countdown. All four players are back for round two.','','Play again?')
  await wait(410)
  await press(bots[3],'Yes')
  await until(()=>current().countdownEndsAt>original,'reset countdown')
  const prior=current().players.map(p=>p.id)
  await until(()=>current().round===2 && current().phase==='shuffling','seat shuffle')
  const order=current().players.map(p=>p.id)
  assert.deepEqual(current().shuffleFrom,prior)
  assert.ok(order.every((id,i)=>id!==prior[i]))
  assert.equal(current().starterId,winner)
  phase='Round 2'
  event(w,'New seats','Everyone moves to a new seat. The winner still leads the next round.','','Seat shuffle')
  cue('slide',.64,.79)
  cue('slide',.7,1.22)
  cue('shuffle',.65,1.88)
  cue('land',.72,2.35)
  cue('turn',.85,2.65)
  await until(()=>current().round===2 && current().phase==='playing','second deal')
  assert.deepEqual(current().players.map(p=>p.id),order)
  assert.equal(current().starterId,winner)
  event(w,players[w].name+' leads this time','The previous winner gets the first card and takes the first turn.','','New deal')
  deal()
  await wait(2750)
  while(current().plays.length<12 && current().step<22) await action()
  const next=clientFor(current().request?.giverId??current().turnId)
  event(next.i,'Round two continues','The scores carry over as long as the group keeps playing in this room.','','Next turn')
  await press(next,'Show board')
  await wait(3450)
}
try {
  await ready()
  if(!process.env.DEMO_TRIAL) await play()
} finally {
  snapshot()
  await Promise.all(frames.map(f=>f.stop()))
  await browser.close()
}
