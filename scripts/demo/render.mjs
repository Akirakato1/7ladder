// Build two chaptered edits from the same set of synchronized browser tracks.
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const dir=resolve(process.argv[2]), out=resolve(process.argv[3]||'videos')
const {duration,events,players}=JSON.parse(readFileSync(join(dir,'timeline.json'),'utf8'))
const fps=30
const frames=Math.round(fps*duration)
const tick=t=>Math.ceil(t*fps)/fps
const playing=Math.ceil(events.find(e=>e.phase==='Round 1').t*fps)
const phases=['Room','Round 1','Voting','Round 2']
const pad=i=>String(i).padStart(3,'0')
const assets='dist/assets'
function font(prefix) {
  const name=readdirSync(assets).find(f=>f.startsWith(prefix)&&f.endsWith('.woff2'))
  return 'data:font/woff2;base64,'+readFileSync(join(assets,name)).toString('base64')
}
const css=`
@font-face{font-family:DM;src:url(${font('dm-sans-latin-wght-')});font-weight:100 900}
@font-face{font-family:Display;src:url(${font('dm-serif-display-latin-400-')})}
*{box-sizing:border-box}
body{margin:0;background:#071e1d;color:#fff4dc;font:500 26px/1.4 DM}
#stage{position:relative;width:1920px;height:1080px;overflow:hidden;background:radial-gradient(ellipse at 22% 100%,#0c3430,transparent 68%),linear-gradient(130deg,#092724,#071c1c)}
header, .brand,.steps, .step, .label, .identity, .row{display:flex;align-items:center}
header{position:absolute;top:0;height:96px;left:36px;right:35px;justify-content:space-between}
.brand{gap:30px;font-size:24px;font-weight:600;color:#ecf0e7}
.mark{font:700 40px/1 'Yu Mincho','Meiryo',serif;letter-spacing:4px;color:#ffdb97}
.divider{height:34px;width:1px;background:#54746c}
.steps{gap:26px}
.step{color:#98b0a9;gap:12px;font-size:23px;font-weight:600}
.step b{width:12px;height:12px;border-radius:50%;border:2px solid #64857b}
.step.on{color:#fed48d}
.step.on b{background:#fed48d;border-color:#fed48d;box-shadow:0 0 0 5px #fdcd811b}
.step.done b{background:#78968c;border-color:#78968c}
.line{background:#39564d;width:48px;height:1px}
.frame{position:absolute;outline:1px solid #577369;box-shadow:0 0 0 4px #0c2421,0 0 0 5px #2c5048,0 15px 35px #01111070}
.tv{left:32px;top:108px;width:1040px;height:940px}
.phone{left:1104px;top:156px;width:390px;height:844px}
.side{left:1104px;top:356px;width:784px;height:362px}
.notes{position:absolute;top:102px;left:1540px;width:339px;height:936px;display:flex;justify-content:center;flex-direction:column;align-items:flex-start}
.label{color:#f3cd88;letter-spacing:3.6px;font-size:19px;line-height:1.4;font-weight:750;text-transform:uppercase}
h1,h2,p{margin:0}
h1,h2{font:normal 50px/1.12 Display,'Meiryo',serif;letter-spacing:-.8px;text-wrap:balance}
h1{margin:18px 0 24px}
p{font:500 26px/1.46 DM;color:#c5d9d1;text-wrap:pretty}
.notes .pet-face{width:100px;height:100px;margin-bottom:38px}
.pet-face{overflow:hidden;border-radius:50%;display:block;box-shadow:0 0 0 3px #0a2825,0 0 0 5px #c79f64}
.notes .suits{font:46px 'Segoe UI Symbol';letter-spacing:10px;color:#fed799;margin-bottom:36px}
.identity{position:absolute;left:1112px;top:116px;width:766px;height:218px;gap:34px}
.identity .pet-face{width:104px;height:104px}
.identity h2{font-size:70px;margin-top:3px}
.identity .right{margin-left:auto;align-self:center;border:1px solid #406256;border-radius:30px;font-size:20px;color:#b3d0c4;padding:10px 22px}
.copy{position:absolute;left:1110px;top:730px;width:770px;height:302px;display:flex;align-items:center;gap:33px}
.action{flex:1}
.action h2{margin:12px 0 15px}
.action p{font-size:25px}
.card{display:flex;align-items:center;justify-content:center;flex-direction:column;flex:none;width:94px;height:132px;border-radius:9px;background:#fff6df;color:#192e32;font:bold 49px/1 Georgia;box-shadow:0 8px 20px #03100e62;transform:rotate(-4deg)}
.card i{font:normal 47px/1 'Segoe UI Symbol'}
.card.red{color:#c7333c}
.card.joker{font-size:20px}
.row{position:absolute;left:1104px;width:784px;height:222px;gap:22px;padding-left:13px}
.row .frame{right:0;top:0;width:480px;height:222px;box-shadow:0 0 0 2px #0a1b19}
.row .pet-face{width:69px;height:69px;box-shadow:0 0 0 3px #0a2925,0 0 0 4px #44675d}
.row h2{font-size:44px;color:#cfddd6;margin-bottom:7px}
.row .label{color:#93aba3;font-size:16px;letter-spacing:2px}
.row.active .frame{outline:3px solid #ffce7c;box-shadow:0 0 22px #ffd28a24}
.row.active .pet-face{box-shadow:0 0 0 3px #0a2925,0 0 0 5px #ffce7c}
.row.active h2,.row.active .label{color:#ffda92}
`
const header=(phase,all)=>`<header>
 <div class="brand"><span class="mark" lang="ja">七並べ</span><span class="divider"></span>${all?'All four hands':'Four-player replay'}</div>
 <div class="steps">${phases.map((p,i)=>`<div class="step ${phase===p?'on':i<phases.indexOf(phase)?'done':''}"><b></b>${i===0?'Lobby':p}</div>`).join('<span class="line"></span>')}</div>
 </header><div class="frame tv"></div>`
function pips(id) {
  if(!id)return ''
  if(id==='JOKER')return '<div class="card joker">JOKER</div>'
  const suit=id.at(-1)
  return '<div class="card '+('HD'.includes(suit)?'red':'')+'">'+id.slice(0,-1)+'<i>'+({S:'♠',H:'♥',C:'♣',D:'♦'})[suit]+'</i></div>'
}
function right(e,all) {
  const p=players[e.who]
  if(e.phase==='Room') return `<div class="frame phone"></div><div class="notes">
    ${e.tag.startsWith('Seat')||e.tag==='Player lobby'?p.avatar:'<div class="suits">♠♥♣♦</div>'}
    <div class="label">${e.tag}</div><h1>${e.title}</h1><p>${e.detail}</p></div>`
  if(all) return players.map((u,i)=>`<div class="row ${i===e.who?'active':''}" style="top:${116+234*i}px">
    ${u.avatar}<div><h2>${u.name}</h2><div class="label">Player 0${i+1}</div></div><div class="frame"></div></div>`).join('')
  return `<div class="identity">${p.avatar}<div><div class="label">Player 0${e.who+1}</div><h2>${p.name}</h2></div>
    <span class="right">${e.phase==='Voting'?'Player vote':'Private hand'}</span></div>
    <div class="frame side"></div><div class="copy">${pips(e.card)}<div class="action"><div class="label">${e.tag||'Card played'}</div>
    <h2>${e.title}</h2>${e.detail?'<p>'+e.detail+'</p>':''}</div></div>`
}

const edits=['gameplay','all-hands']
async function artwork() {
  const browser=await chromium.launch({channel: process.env.BROWSER_CHANNEL||'msedge'})
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}})
    await page.setContent('<!doctype html><meta charset="utf-8"><style>'+css+'</style><div id="stage"></div>')
    const cache=new Map()
    for(const edit of edits){
      const concat=['ffconcat version 1.0']
      let last
      for(let i=0;i<events.length;i++){
        const e=events[i], html=header(e.phase,edit===edits[1])+right(e,edit===edits[1])
        if(!cache.has(html)){
          const file=edit+'-'+pad(i)+'.png'
          const issues=await page.evaluate(async markup=>{
            const stage=document.querySelector('#stage')
            stage.innerHTML=markup
            await document.fonts.ready
            return Array.from(document.querySelectorAll('.action,.notes,h1,h2,p')).filter(el=>
              el.getBoundingClientRect().bottom>1050 || el.scrollWidth>el.offsetWidth+2).map(el=>el.textContent)
          },html)
          if(issues.length)throw Error(file+' caption outside frame: '+issues.join(','))
          await page.screenshot({path:join(dir,file)})
          cache.set(html,file)
        }
        const begin=i===0?0:tick(e.t), end=i===events.length-1?duration:tick(events[i+1].t)
        last=cache.get(html)
        concat.push("file '"+last+"'","option framerate 30","duration "+(end-begin).toFixed(6))
      }
      concat.push("file '"+last+"'","option framerate 30")
      writeFileSync(join(dir,edit+'.ffconcat'),concat.join('\n')+'\n')
    }
    console.log(cache.size+' chapter and action panels')
  } finally {
    await browser.close()
  }
}
function chapters() {
  const chapters=[]
  function add(e,title){
    if(e)chapters.push({ms:Math.floor(e.t*1000),title})
  }
  add(events[0],'Create a room')
  add(events.find(e=>e.tag==='Join the room'),'Join by code and choose avatars')
  add(events.find(e=>e.phase==='Round 1'),'Round 1 • Deal and hand controls')
  add(events.find(e=>e.card),'Opening turns')
  add(events.find(e=>e.title.startsWith('Joker +')),'Joker and bomb')
  add(events.find(e=>e.tag==='No legal play'),'Ask for a card and give privately')
  add(events.find(e=>e.title.endsWith('the bomb')),'Passing the bomb')
  add(events.find(e=>e.tag==='上がり'),'First player out')
  add(events.find(e=>e.phase==='Voting'),'Standings and rematch vote')
  add(events.find(e=>e.phase==='Round 2'),'Round 2 • Winner leads')
  chapters.sort((a,b)=>a.ms-b.ms)
  chapters[0].ms=0
  const meta=[';FFMETADATA1','title=七並べ | Four-player replay','artist=7ladder']
  for(let i=0;i<chapters.length;i++){
    const {ms,title}=chapters[i],end=chapters[i+1]?.ms??Math.round(duration*1000)
    if(end===ms)continue
    console.log(ms/1000,title)
    meta.push('[CHAPTER]','TIMEBASE=1/1000','START='+ms,'END='+end,'title='+title)
  }
  writeFileSync(join(dir,'chapters.txt'),meta.join('\n')+'\n')
}
const gpu=['-c:v','h264_nvenc','-preset','p5','-tune','hq','-rc','vbr','-cq','18','-b:v','0']
const cpu=['-c:v','libx264','-crf','17','-preset','veryfast']
const canNvenc=()=>spawnSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=s=320x240','-frames:v','1',...gpu,'-f','null','-'],{windowsHide:true}).status===0
async function encode(edit,codec){
  const all=edit===edits[1]
  const args=['-loglevel','error','-hide_banner','-y','-filter_complex_threads','5','-f','concat','-safe','0','-i',edit+'.ffconcat',
    '-i','tv.mp4','-i','director.mp4','-i','effects.wav','-f','ffmetadata','-i','chapters.txt']
  const graph=[
    '[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,fps=30,tpad=stop_mode=clone:stop_duration=1[bg]',
    '[bg][1:v]overlay=32:108:shortest=1[base]',
    all?'[2:v]null[port]':'[2:v]split[port][side]',
    "[base][port]overlay=1104:156:enable='lt(n,"+playing+")'[a0]"
  ]
  const landscape=(input,idx,w,h,x,y)=>{
    graph.push(input+'transpose=cclock,scale='+w+':'+h+':flags=lanczos[phone'+idx+']',
      '[a'+idx+'][phone'+idx+']overlay='+x+':'+y+":enable='gte(n,"+playing+")'[a"+(idx+1)+']')
  }
  if(all){
    for(let i=0;i<4;i++){
      args.push('-i','p'+i+'.mp4')
      landscape('['+(5+i)+':v]',i,480,222,1408,116+234*i)
    }
  }else landscape('[side]',0,784,362,1104,356)
  graph.push('[a'+(all?4:1)+']fade=t=in:st=0:d=0.26,fade=t=out:st='+(duration-.6).toFixed(4)+':d=0.56[out]')
  args.push('-filter_complex',graph.join(';'),'-map','[out]','-map','3:a','-map_metadata','4','-map_chapters','4',
    ...codec,'-g','60','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
    '-c:a','aac','-b:a','160k','-movflags','+faststart','-frames:v',String(frames),'-t',String(duration),
    join(out,'7ladder-'+edit+'.mp4'))
  await new Promise((res,rej)=>{
    const child=spawn('ffmpeg',args,{cwd:dir,windowsHide:true,stdio:'inherit'})
    child.once('error',rej)
    child.once('exit',code=>code===0?res():rej(new Error('FFmpeg returned '+code)))
  })
  console.log(edit+' exported using '+codec[1])
}
mkdirSync(out,{recursive:true})
chapters()
if(!process.env.REUSE_ART)await artwork()
if(!process.env.ART_ONLY) {
  const hw=canNvenc()
  await Promise.all(edits.map(async edit=>{
    if(hw)try {await encode(edit,gpu);return} catch(e){console.warn(e.message+' • retrying on CPU')}
    await encode(edit,cpu)
  }))
}
