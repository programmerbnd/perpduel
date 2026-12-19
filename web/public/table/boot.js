const $ = id => document.getElementById(id)
function progress(value, text) {
  $('progress').value = value
  $('task').textContent = text
}
async function boot() {
  const canvas = $('game')
  if (!canvas.getContext('webgl2', { antialias:true, alpha:false, powerPreference:'high-performance' }))
    throw Error('Enable WebGL 2 and reload to play High Noon.')
  progress(12, 'Loading the saloon')
  const [T, { buildScene }, { makeExchange }, { makeKeys }, { createOpponent },
    { makePlates }, { createRound, LEVERS }, { createSound }, { applyPrint }] = await Promise.all([
    import('three'), import('./scene.js'), import('./exchange.js'), import('./orderkeys.js'),
    import('./opponent.js'), import('./plates.js'), import('./round.js'), import('./sound.js'), import('./display.js')
  ])
  progress(38, 'Lighting the lamps')
  await Promise.all(['Pixel','IBM','Rye'].map(f => document.fonts.load('16px '+f)))
  const renderer = new T.WebGLRenderer({canvas, context:canvas.getContext('webgl2'), antialias:true})
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(68,1,0.035,70)
  const sound=createSound(), q=createRound()
  const world=buildScene(scene,renderer), chart=makeExchange(scene,0,0)
  const keys=makeKeys(scene,0,0), bot=createOpponent(scene), plates=makePlates(scene)
  progress(72, 'Polishing the rail')
  await world.ready
  progress(92, 'Dealing in Doc')
  const prefs = (() => { try { return JSON.parse(localStorage.highNoon || '{}') || {} } catch { return {} } })()
  const save = () => { try { localStorage.highNoon = JSON.stringify(prefs) } catch {} }
  let seated=false, zoom=false, lean=0, pan=0, tilt=0, pointer, stamp=0, lastRevision=-1, snapshot
  let high=prefs.high ?? !matchMedia('(pointer:coarse)').matches
  const orders = [...document.querySelectorAll('[data-side]')]
  const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
  const pct = n => (n>0?'+':'') + n.toFixed(2)+'%'
  let lastPhase='idle', lastSecond=-1, lastTrade=-Infinity, running=false
  for(const n of LEVERS) $('leverage').add(new Option(n+'×',n))
  function resize() {
    const w=innerWidth,h=innerHeight
    camera.aspect=w/h
    const cap=high?2500000:1080000
    renderer.setPixelRatio(Math.min(devicePixelRatio,high?1.65:1.1,Math.sqrt(cap/(w*h))))
    renderer.setSize(w,h,false)
    $('quality').textContent=high?'HD':'Eco'
    $('quality').setAttribute('aria-pressed',String(high))
  }
  addEventListener('resize',resize)
  resize()
  const pressed = (id,on) => $(id).setAttribute('aria-pressed',String(on))
  function center(){ pan=tilt=0 }
  function toggleChart() {
    zoom=!zoom
    $('hud').classList.toggle('lean',zoom)
    pressed('chart',zoom)
    center()
  }
  function setPrint(mono) {
    applyPrint(mono)
    prefs.mono=mono
    pressed('mono',mono)
    $('mode').textContent=mono?'Color':'B&W'
    save()
  }
  function setMute(m) {
    prefs.mute=m
    sound.mute(m)
    pressed('mute',m)
    $('soundLabel').textContent=m?'Unmute':'Mute'
    if(!m && seated) void sound.unlock()
    save()
  }
  $('hud').classList.add('choosing')
  setMute(!!prefs.mute)
  for(const b of document.querySelectorAll('[data-mode]')) b.onclick=()=>{
    setPrint(b.dataset.mode==='mono')
    seated=true
    if(!prefs.mute) void sound.unlock().then(ok=>{if(ok)sound.play('chip')})
    $('choice').hidden=true
    $('play').hidden=false
    $('hud').classList.remove('choosing')
  }
  $('quality').onclick=()=>{high=!high;prefs.high=high;save();resize()}
  $('leverage').onchange=e=>{q.setLeverage(Number(e.target.value));e.target.blur()}
  $('center').onclick=center
  $('chart').onclick=toggleChart
  $('mono').onclick=()=>setPrint(!prefs.mono)
  $('mute').onclick=()=>setMute(!prefs.mute)
  $('ready').onclick=()=>{if(q.ready()) {center();sound.play('chip')}}
  function trade(n) {
    q.update(performance.now())
    if(q.trade(n)){keys.press(n);sound.play('chip')}
  }
  for(const b of orders) b.onclick=()=>trade(Number(b.dataset.side))
  addEventListener('keydown',e=>{
    if(!seated||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.tagName==='SELECT')return
    const key=e.key.toLowerCase()
    if(key==='enter' && e.target.matches('button:focus-visible') && e.target.id!=='ready' && q.phase!=='result')return
    const id={q:'chart',b:'mono',m:'mute',enter:'ready'}[key]
    if(id)$(id).click()
    else if(['1','2','3'].includes(key)) trade(2-Number(key))
    else return
    e.preventDefault()
  })
  canvas.onpointerdown=e=>{
    if(!seated||!e.isPrimary)return
    canvas.setPointerCapture(e.pointerId)
    pointer={x:e.clientX,y:e.clientY,pan,tilt}
  }
  canvas.onpointermove=e=>{
    if(!seated)return
    if(pointer && e.isPrimary){
      const gain=(zoom ? .44 : 1.9)/innerHeight
      pan=T.MathUtils.clamp(pointer.pan+(e.clientX-pointer.x)*gain,zoom?-.15:-1.38,zoom ? .15 : 1.38)
      tilt=T.MathUtils.clamp(pointer.tilt+(e.clientY-pointer.y)*gain,zoom?-.13:-.46,zoom ? .13 : .67)
      return
    }
    const hot=keys.hit(camera,canvas,e)
    keys.hover(hot)
    canvas.style.cursor=hot===null?'grab':'pointer'
  }
  canvas.onpointerup=e=>{
    if(!pointer||!e.isPrimary)return
    if(Math.hypot(pointer.x-e.clientX,pointer.y-e.clientY)<6){
      const hit=keys.hit(camera,canvas,e)
      if(hit!==null)trade(hit)
    }
    pointer=null
  }
  canvas.onpointercancel=()=>{pointer=null}
  canvas.ondblclick=center
  function sync(){
    const {phase,timeLeft,player,bot,source}=q
    const live=phase==='live', result=phase==='result', counting=phase==='countdown'
    $('hud').dataset.phase=phase
    $('source').dataset.feed=source
    $('source').textContent=source==='live'?(result?'Hyperliquid close':'Live Hyperliquid'):source==='connecting'?'Connecting':'Simulated'
    $('quote').textContent=q.price?money.format(q.price):'...'
    $('equity').textContent=money.format(player.equity)
    $('phase').textContent=live?'High Noon':result?'Final':counting?'Starts in':'High Noon'
    $('seconds').textContent=result?'':timeLeft+'s'
    $('clock').classList.toggle('urgent',live&&timeLeft<=5)
    $('leverage').disabled=live
    $('leverage').value=player.leverage
    $('ready').hidden=live||counting
    $('readyText').textContent=result?'Rematch':'Start duel'
    $('orders').hidden=!live
    $('actions').hidden=counting
    for(const b of orders){
      b.setAttribute('aria-pressed',String(+b.dataset.side===player.side))
      b.disabled=player.liquidated
    }
    const who=q.outcome==='draw'?'Draw':q.outcome==='win'?'You win':'Doc wins'
    const notice=result ? who+'  /  You '+pct(player.pnl)+'  ·  Doc '+pct(bot.pnl)+(!player.traded?'  ·  No trade':'')
      : counting?'Both seats start with $1,000':live?(player.liquidated?'Liquidated':zoom?'Doc · '+['Short','Flat','Long'][bot.side+1]+' '+pct(bot.pnl)+'  /  You '+pct(player.pnl):'')
      :'30s  /  Best net return wins. Trade to qualify.'
    if($('status').textContent!==notice)$('status').textContent=notice
    if(lastPhase!==phase&&(live||result))sound.play('bell')
    if(live&&timeLeft<=5&&timeLeft!==lastSecond)sound.play('tick')
    if(live&&bot.lastTradeAt>lastTrade) sound.play('chip')
    lastTrade=bot.lastTradeAt
    lastPhase=phase;lastSecond=timeLeft
  }
  let yaw=0,pitch=0
  function frame(ms){
    const dt=Math.min(.08,(ms-stamp)/1000),t=ms/1000,ease=1-Math.exp(-11*dt)
    stamp=ms
    q.update(ms)
    if(q.revision!==lastRevision || zoom !== snapshot?.lean){
      snapshot={...q,lean:zoom}
      lastRevision=q.revision
      sync()
    }
    lean+=(Number(zoom)-lean)*ease
    yaw+=(pan-yaw)*ease;pitch+=(tilt-pitch)*ease
    camera.position.set(0,1.87+.64*lean,2.58-2.03*lean)
    camera.rotation.set(-.39-.84*lean+pitch,yaw,0,'YXZ')
    camera.fov=Math.max(68+(innerHeight<550?14:6)*lean,Math.min(112,2*Math.atan((.93+.27*lean)/camera.aspect)*180/Math.PI))
    camera.updateProjectionMatrix()
    chart.update(t,snapshot,'you',0,zoom)
    keys.update(q,'you',0,!zoom)
    plates.update(q,zoom,seated)
    bot.update(dt,t,q.bot,q.phase,({win:'loss',loss:'win'})[q.outcome]||'draw')
    world.update(t,lean,q.player,high)
    world.render(camera,high)
    if(!running){
      running=true
      progress(100,'Ready')
      $('hud').hidden=false
      $('loading').hidden=true
    }
    requestAnimationFrame(frame)
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();$('loading').hidden=false;progress(0,'Graphics interrupted. Reload to sit down again.')})
  addEventListener('pagehide',e=>{if(!e.persisted)q.destroy()})
  document.addEventListener('visibilitychange',()=>sound.mute(document.hidden||!!prefs.mute))
  frame(performance.now())
}
boot().catch(e=>{console.error(e);progress(0,'Unable to open High Noon. '+e.message)})
