const $=id=>document.getElementById(id)
const screen=document.querySelector('canvas'), ctx=screen.getContext('2d')
const text=()=>[$('title').value.trim(),$('person').value.trim()]
const status=s=>$('status').textContent=s
let urls=[], engine
function url(data,type){
  const u=URL.createObjectURL(new Blob([data],{type}))
  urls.push(u)
  return u
}
function reset(){
  $('result').hidden=$('player').hidden=true
  $('player').pause()
  urls.forEach(u=>URL.revokeObjectURL(u))
  urls=[]
  ctx.fillStyle='black'
  ctx.fillRect(0,0,320,240)
  ctx.fillStyle=ctx.strokeStyle='#ff42df'
  ctx.strokeRect(2,2,316,236)
  ctx.textAlign='center'
  text().forEach((s,i)=>{
    ctx.font='bold '+Math.min(i?48:30,490/s.length)+'px monospace'
    ctx.fillText(s,160,i?165:99,305)
  })
  if($('preset')){
    const custom=$('clip').files.length>0
    $('preset').hidden=custom
    status(custom?'Using your uploaded video.':'Included RickRoll selected. Preview the greeting or generate install files.')
  }else status('Preview your greeting or generate an install.')
}
if($('restore')) $('restore').onclick=()=>{
  $('clip').value=''
  reset()
}
document.querySelectorAll('input').forEach(el=>el.oninput=reset)
reset()
async function fetchOK(path){
  const r=await fetch(path)
  if(!r.ok) throw Error('Could not fetch '+path)
  return r
}
async function speech(){
  const recording=$('voice').files[0]
  if(recording)return recording.arrayBuffer()
  if(!engine){
    const base='https://cdn.jsdelivr.net/npm/mespeak@2.0.2/'
    const m=(await import(base+'+esm')).default
    m.loadConfig(await (await fetchOK(base+'src/mespeak_config.json')).json())
    m.loadVoice(await (await fetchOK(base+'voices/en/en.json')).json())
    engine=m
  }
  const [title,name]=text()
  const wav=engine.speak(title+', '+(/^[A-Z]{2,3}$/.test(name)?[...name].join(' '):name),{rawdata:'arraybuffer',speed:145})
  if(!wav)throw Error('Speech unavailable. Try a recording.')
  return wav
}
async function pcm(bytes,n){
  const audio=await new OfflineAudioContext(1,1,8000).decodeAudioData(bytes)
  if(!n && audio.length>64000) throw Error('Shorten your greeting to 8 seconds.')
  const out=new Uint8Array(n||audio.length).fill(128)
  const channels=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i))
  for(let i=0;i<Math.min(audio.length,out.length);i++){
    const v=channels.reduce((sum,ch)=>sum+ch[i],0)/channels.length
    out[i]=128+Math.round(115*Math.max(-1,Math.min(1,v)))
  }
  return out
}
function u32(n){
  const a=new Uint8Array(4)
  new DataView(a.buffer).setUint32(0,n,true)
  return a
}
function preview(p){
  const enc=s=>new TextEncoder().encode(s)
  $('player').src=url(new Blob([enc('RIFF'),u32(36+p.length),enc('WAVEfmt '),u32(16),u32(65537),u32(8000),u32(8000),u32(524289),enc('data'),u32(p.length),p]),'audio/wav')
  $('player').hidden=false
}
function wait(v,event){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Video timeout. Try a short H.264 MP4.')),15000)
    v['on'+event]=()=>{clearTimeout(timer);resolve()}
    v.onerror=()=>{clearTimeout(timer);reject(Error('Cannot decode video. Try H.264 MP4.'))}
  })
}
function cardHeader(voice,count){
  const header=new Uint8Array(48), enc=new TextEncoder()
  header.set(enc.encode('VCD1'))
  header.set(u32(voice.length),4)
  header.set(u32(count*800),8)
  header.set(u32(count),12)
  header.set(enc.encode(text()[0]),16)
  header.set(enc.encode(text()[1]),34)
  return header
}
async function pack(voice){
  const file=$('clip').files[0]
  if(!file && $('preset')){
    status('Preparing the included RickRoll…')
    const clip=await (await fetchOK('./clip.bin')).blob()
    if(clip.size!==501247)throw Error('Clip incomplete. Reload and try again.')
    return new Blob([cardHeader(voice,76),voice,clip])
  }
  if(!file||file.size>64000000)throw Error('Select a video under 64 MB.')
  const v=document.createElement('video')
  v.muted=true
  const ready=wait(v,'loadeddata')
  v.src=url(file,file.type)
  await ready
  const count=Math.min(80,Math.floor(v.duration*10))
  if(!Number.isFinite(count)||count<1)throw Error('Video must be at least 0.1 seconds.')
  let track
  try{track=await pcm(await file.arrayBuffer(),count*800)}
  catch{if(!confirm('No decodable soundtrack. Continue with silent video?'))throw Error('Choose another video.')
    track=new Uint8Array(count*800).fill(128)}
  const header=cardHeader(voice,count)
  const parts=[header,voice,track]
  const scale=Math.max(320/v.videoWidth,240/v.videoHeight)
  const w=v.videoWidth*scale,h=v.videoHeight*scale
  for(let i=0;i<count;i++){
    status('Encoding frame '+(i+1)+' of '+count)
    const ready=wait(v,'seeked')
    v.currentTime=(i+.5)/10
    await ready
    ctx.drawImage(v,(320-w)/2,(240-h)/2,w,h)
    let jpg
    for(const q of [.8,.65,.45,.3]){
      jpg=await new Promise(resolve=>screen.toBlob(resolve,'image/jpeg',q))
      if(jpg && jpg.size<=30000)break
    }
    if(!jpg||jpg.size>30000)throw Error('Frame too large. Try a simpler clip.')
    parts.push(u32(jpg.size),jpg)
  }
  return new Blob(parts)
}
async function install(media){
  const image=new Uint8Array(0x400000).fill(255)
  const parts=[]
  for(const [offset,name] of [[4096,'bootloader'],[32768,'partitions'],[65536,'firmware'],[0x190000,'card']]){
    const bin=name==='card'?media:await (await fetchOK(new URL('./firmware/'+name+'.bin',import.meta.url))).blob()
    image.set(new Uint8Array(await bin.arrayBuffer()),offset)
    parts.push({offset,path:url(bin,'application/octet-stream')})
  }
  $('save').href=url(image,'application/octet-stream')
  $('result').hidden=false
  $('usb').replaceChildren()
  status('Ready. Your greeting and '+(media.size/1024).toFixed(0)+' KB of card data are included.')
  if(!navigator.serial)return status('Download ready. USB installation needs desktop Chrome or Edge over HTTPS.')
  await import('https://unpkg.com/esp-web-tools@10.1.1/dist/web/install-button.js?module')
  const el=document.createElement('esp-web-install-button')
  el.manifest=url(JSON.stringify({name:document.title,version:'1.0',builds:[{chipFamily:'ESP32',parts}]}),'application/json')
  const btn=document.createElement('button')
  btn.slot='activate'
  btn.textContent='Connect & install via USB'
  el.append(btn)
  $('usb').append(el)
}
async function run(build){
  const controls=document.querySelectorAll('input,button')
  controls.forEach(c=>c.disabled=true)
  reset()
  try{
    if(text().some(s=>!/^([ -~])+$/.test(s)))throw Error('Fill both lines with printable English text.')
    status('Preparing voice…')
    const voice=await pcm(await speech())
    preview(voice)
    if(build)await install(await pack(voice))
    else {status('Greeting ready.');await $('player').play()}
  }catch(e){status(e.message)}
  finally{controls.forEach(c=>c.disabled=false)}
}
$('hear').onclick=()=>run(false)
$('build').onclick=()=>run(true)
