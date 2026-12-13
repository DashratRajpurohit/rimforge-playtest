'use strict';
const el=id=>document.getElementById(id), surface=document.querySelector('canvas'), ctx=surface.getContext('2d');
const main=document.querySelector('main'), panel=document.querySelector('.panel');
const names={blade:['Short Sword','Crescent','Flint Fang','Fork Blade','Ruby Sabre','Shark Hook','Sunspire','Moonfang','Starfall'],arrow:['Field Arrow','Blue Flight','Sun Arrow','Red Dart','Rose Fletch','Emerald Arrow','Comet Arrow','Aurora Arrow','Nova Arrow']};
const sprites={blade:['blade1','blade2','blade3','blade4','ruby','hook','sunspire','moonfang','starfall'],arrow:['arrow1','arrow2','arrow4','arrow3','rose','emerald','comet','aurora','nova']};
const palette=['#7dc4ec','#d68afa','#fa77bc','#ffcb54','#89d56d','#41dbd7','#ffbc64','#70decb','#cf9df6'];
const progressStore=openProgress(()=>window.localStorage,message=>{
  const notice=el('saveNotice');
  if(notice.textContent!==message)notice.textContent=message;
  notice.hidden=!message;
});
const s=progressStore.load();
let gameReady=false, frameId=null;
// The last three designs recur at higher ranks; only actual family and tier decide a merge.
const rankedStart=6;
function designTier(p){
  return p.t<rankedStart?p.t:rankedStart+(p.t-rankedStart)%(names[p.f].length-rankedStart);
}
function title(p){
  const design=designTier(p);
  const rank=1+(p.t-design)/(names[p.f].length-rankedStart);
  return names[p.f][design]+(rank>1?' · Rank '+rank:'');
}
const upgraded=p=>({f:p.f,t:p.t+1});
function save(){progressStore.write(s)}
const asset = name => window.gameArt?.[name] || 'art/' + name;
const images={};
const power=p=>2**p.t, sprite=p=>sprites[p.f][designTier(p)], capacity=()=>s.stage>=25?9:8;
function mergeResult(piece){
  const value=power(piece);
  return (value/2)+' + '+(value/2)+' → '+value+' · '+title(piece);
}
const modes={
  Easy:{speed:.7,block:.08,coin:.34,description:'Slower wheels, wider coin windows, and more room between blades.'},
  Normal:{speed:1,block:.13,coin:.25,description:'Standard wheel speed and timing windows.'},
  Hard:{speed:1.45,block:.20,coin:.18,description:'Faster wheels, tighter coin windows, and less room between blades.'}
};
if(!Object.hasOwn(modes,s.difficulty)) s.difficulty='Normal';
const mode=()=>modes[s.difficulty];
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
let contactFx=null;
let readySince=-1,wheelTime=0,lossDelay=0,dragVelocity=0,guards=[],returns=[];
let angle=0,hp,maxHP,queue=[],stuck=[],tokens=[],shot=null,caption='',temp=0,won=0,bonus=0,settings=false,last=null,accumulator=0;
let arena=arenaGeometry();
function loadQuiver(){
  const gear=s.bag.filter(Boolean);
  // Each equipped piece supplies a volley. Small arsenals still support a multi-wheel run.
  return Array.from({length:Math.max(18,gear.length*4)+(s.blessing==='supply'?4:0)},(_,i)=>({...gear[i%gear.length]}));
}
function wheelHealth(){
  const gear=s.bag.filter(Boolean);
  const average=gear.reduce((total,p)=>total+power(p),0)/Math.max(1,gear.length);
  const hits={Easy:7.4,Normal:9.4,Hard:10.8}[s.difficulty]+4.1*progression(s.stage);
  const scale=1+.82*(average**.90-1);
  const base=hits*scale+Math.min(6,Math.sqrt(s.stage)*.5);
  return bossAt(s.stage)?Math.ceil(Math.max(base*1.85,average*14)):Math.ceil(Math.max(base,average*5));
}
function prepare(remaining=loadQuiver(),transition=false){
  maxHP=wheelHealth();hp=maxHP;queue=remaining;resetEncounter(transition);guards=wheelGuards(s.stage);
  stuck=[];tokens=[1.2,3.6];wheelTime=0;lossDelay=0;
  if(!transition){looseBodies.length=0;motes.length=0;returns=[];lastBreak=null}
  angle=0;dragVelocity=0;readySince=-1;contactFx=null;shot=null;won=0;bonus=0;caption='';temp=0;
  resetHunt(transition);
  main.style.backgroundImage='url('+asset('clearing.jpg')+')';hud();
}
function checkpoint(){
  s.run={stage:s.stage,hp,maxHP,queue:queue.map(p=>({...p})),stuck:stuck.map(k=>({...k})),
    fractures:fractureSites.map(mark=>({...mark})),angle,wheelTime,tokens:[...tokens],rimKey,orb:{...orb},earnedKeys,beetleHit,bonus,
    shot,returns,traces,clearing:won>0,lossDelay,dragVelocity,chain,marks,bountyDone,phaseStart,stunnedAt};
  save();
}
function restoreWheel(snapshot){
  const run=structuredClone(snapshot);
  hp=run.hp;maxHP=run.maxHP;queue=run.queue;stuck=run.stuck;angle=run.angle;wheelTime=run.wheelTime;
  fractureSites=run.fractures||[];damageRevision++;
  if(!run.fractures)for(const k of stuck)recordFracture(k.a);
  tokens=run.tokens;rimKey=run.rimKey;orb=run.orb;earnedKeys=run.earnedKeys;beetleHit=run.beetleHit;bonus=run.bonus;
  shot=run.shot||null;returns=run.returns||[];traces=run.traces||[];
  lossDelay=run.lossDelay||0;dragVelocity=run.dragVelocity||0;
  chain=whole(run.chain)?run.chain:0;marks=whole(run.marks)?run.marks:0;
  bountyDone=!!run.bountyDone;phaseStart=Number.isFinite(run.phaseStart)?run.phaseStart:0;
  if(bossAt(s.stage)){
    guards=wheelGuards(s.stage);tokens=[];rimKey=null;orb.used=true;orb.refills=0;
    if(Number.isFinite(run.stunnedAt)){
      stunnedAt=run.stunnedAt;guards=guards.filter(g=>!g.seal);
    }
  }
  if(run.clearing || hp<=0)won=fixedStep;
  if(!won && !shot && !queue.length && !returns.length && s.phase==='fight')lossDelay=.3;
}
function endRunPhase(){return s.volleyCoins>0||s.runDrops?.length?'tally':'board'}
function openEmptyArsenal(){
  s.phase=endRunPhase();checkpoint();sync();
}
function advanceWheel(){
  const nextQueue=[...queue,...returns.map(item=>item.p)];returns=[];
  s.firstClearedStage??=s.stage;
  const keys=(s.keys||0)+earnedKeys,chest=keys>=3;
  const boss=bossAt(s.stage);
  const coins=3+bonus+(chest?6:0)+(boss?20:0);
  s.keys=keys%3;s.coins+=coins;s.volleyCoins=(s.volleyCoins||0)+coins;
  const loot=[{f:'blade',t:0},{f:'arrow',t:0}];
  if(boss){
    for(const f of ['blade','arrow'])loot.push({f,t:Math.max(0,s.bestTiers[f]-1)});
    delete s.blessing;
  }
  if(chest){
    if(s.bestTiers.blade>=1)loot.push({f:'blade',t:1});
    else loot.push({f:'blade',t:0},{f:'blade',t:0});
  }
  s.runDrops??=[];
  for(const item of loot){
    s.reserve.push(item);
    const stack=s.runDrops.find(d=>d.f===item.f&&d.t===item.t);
    if(stack)stack.count++;else s.runDrops.push({...item,count:1});
  }
  s.stage++;prepare(nextQueue,true);caption=(chest?'Chest opened':'Wheel cleared')+' · +'+coins+' coins · '+loot.length+' gear';temp=1.6;
  if(bossAt(s.stage)){caption='Guardian  ·  Break all three plates';temp=2}
  s.phase=boss?'gift':queue.length?'fight':endRunPhase();if(boss)effects('win');checkpoint();sync();
}
function hud(){
  const target=wheel();
  el('health').classList.toggle('yarn-health',target.id==='yarn');
  el('ammo').textContent=queue.length+(queue.length===1?' throw left':' throws left');
  el('keys').textContent='Keys '+((s.keys||0)+earnedKeys)+'/3';
  const boss=bossAt(s.stage);
  el('wheelName').textContent=boss?target.name+'  ·  Phase '+bossPhase()+'/3':target.name+'  ·  '+s.difficulty;
  el('coins').textContent=s.coins+' 🪙';el('hp').textContent=Math.max(0,hp);
  el('fill').style.width=100*Math.max(0,hp)/maxHP+'%';
  el('launch').textContent=won&&queue.length?(buffered?'Queued':'Queue throw'):'Throw';
  huntHud();
  const rail=el('rail'),start=Math.floor((s.stage-1)/10)*10+1;
  if(rail.dataset.stage!==String(s.stage)){
    rail.dataset.stage=s.stage;
    rail.setAttribute('aria-label','Level '+s.stage+' · '+bossAt(start+9).name+' at '+(start+9));
    rail.innerHTML='<strong>Level '+s.stage+'</strong>'+Array.from({length:10},(_,i)=>{
      const n=i+start;
      return '<b class="'+(n===s.stage?'current':n<s.stage?'past':'')+'"></b>';
    }).join('')+'<strong>♛ '+(start+9)+'</strong>';
  }
  el('hint').textContent=s.phase==='fight'?(temp>0&&caption?caption:charged()?'Double damage · pierces gear':s.stage===1 && readySince<0 && !stuck.length?'Tap or press Space to throw':s.stage%10===9?'Next up · '+bossAt(s.stage+1).name:''):'';
}
const img=p=>'<img alt="" src="'+asset(sprite(p)+'.png')+'">';
const button=(id,label,cls='')=>'<button id="'+id+'" class="'+cls+'">'+label+'</button>';
function act(id,fn){el(id).onclick=fn}
function difficultyControl(){
  return '<fieldset class="difficulty"><legend>Difficulty</legend>'+Object.keys(modes).map(name=>
    '<label><input type="radio" name="difficulty" value="'+name+'" '+(s.difficulty===name?'checked':'')+'> '+name+'</label>'
  ).join('')+'<p id="difficultyHelp">'+mode().description+'</p></fieldset>';
}
panel.addEventListener('change',event=>{
  if(event.target.name!=='difficulty'||!Object.hasOwn(modes,event.target.value))return;
  s.difficulty=event.target.value;save();hud();el('difficultyHelp').textContent=mode().description;
});
function sync(){
  stashPlayback?.stop();hud();
  const menuOpen=settings||s.phase!=='fight';
  el('hud').inert=surface.inert=menuOpen;
  el('hud').hidden=['board','tally','gift'].includes(s.phase);
  el('combatInfo').hidden=menuOpen;
  surface.style.visibility=el('hud').hidden?'hidden':'';
  el('launch').hidden=menuOpen;el('overlay').hidden=!menuOpen;el('gear').hidden=s.phase!=='fight';
  scheduleFrame();
  if(settings){
    const androidPolicy=location.hostname==='appassets.androidplatform.net';
    panel.innerHTML='<h1>Settings</h1>'+difficultyControl()+'<div class="actions">'+button('sound',s.mute?'Sound off':'Sound on')+button('stashMotion','Stash animation · '+(fullStashMotion()?'Full':'Gentle'))+(androidPolicy?button('privacy','Privacy policy'):'')+button('resume','Resume')+'</div>';
    el('resume').insertAdjacentHTML('beforebegin',button('motion',s.gentle?'Impact motion · Gentle':'Impact motion · Full'));
    act('motion',()=>{s.gentle=!s.gentle;save();sync();el('motion').focus()});
    act('sound',()=>{s.mute=!s.mute;el('sound').textContent=s.mute?'Sound off':'Sound on';save();effects('on')});
    act('stashMotion',()=>{s.fullStashMotion=!fullStashMotion();save();sync();el('stashMotion').focus()});
    if(androidPolicy)act('privacy',()=>{
      panel.innerHTML='<h1>Privacy policy</h1><iframe class="privacy-frame" title="Rimforge Privacy Policy" src="privacy-policy.html"></iframe><div class="actions">'+button('backSettings','Back to settings')+'</div>';
      act('backSettings',()=>{sync();el('privacy').focus({preventScroll:true})});
      el('backSettings').focus({preventScroll:true});
    });
    act('resume',()=>{settings=false;last=null;accumulator=0;sync();surface.focus({preventScroll:true})});
    return;
  }
if(s.phase==='gift'){offerBlessing();return}
if(s.phase==='tally'){renderRunTally();return}
if(s.phase==='victory'){const r=s.reward;panel.innerHTML='<h1>♛ Victory</h1><p>Stage '+s.stage+' cleared</p>'+(r.chest?'<p>Chest opened · bonus gear and 6 coins</p>':r.keys?'<p>Key collected · '+((s.keys||0)+r.keys)+'/3</p>':'')+'<div class="tray">'+r.items.map(img).join('')+' <b>+'+r.coins+' 🪙</b></div><div class="actions">'+button('collect','Collect')+(s.tickets?button('double','Double coins · 1 ticket','go'):'')+'</div>';act('collect',()=>claim(false));if(s.tickets)act('double',()=>claim(true));return}
if(s.phase==='loss'){panel.innerHTML='<h1>Out of throws</h1><p>'+hp+' target health left. Merge or upgrade your gear.</p><div class="actions">'+button('work','Open inventory')+button('retry','Retry','go')+'</div>';act('work',()=>{s.phase='board';save();sync()});act('retry',fight);return}
if(s.phase!=='board')return;
renderArsenal();
}
function claim(double){if(s.phase!=='victory'||!s.reward)return;const r=s.reward;if(double&&!s.tickets)return;if(double)s.tickets--;s.coins+=r.coins*(double?2:1);s.keys=((s.keys||0)+(r.keys||0))%3;s.stage++;s.reserve.push(...r.items);s.reward=null;s.phase='fight';prepare();checkpoint();effects('collect');sync()}
function fight(){
  chain=0;s.runChain=0;
  if(!bountyDone&&[0,3].includes((s.stage-1)%5))marks=0;
  delete s.stashReplay;delete s.firstClearedStage;s.runDrops=[];s.volleyCoins=0;
  if(s.run?.stage===s.stage){queue=loadQuiver();lossDelay=0}
  else prepare();
  s.phase='fight';loosenCrowdedRim();checkpoint();sync();surface.focus({preventScroll:true});
}
function fire(){
  if(!gameReady||settings||document.hidden||window.gamePortal?.paused||s.phase!=='fight'||lossDelay>0)return;
  if(won || !queue.length){
    if(queue.length || returns.length){buffered=true;el('launch').textContent='Queued'}
    return;
  }
  if(shot){buffered=true;return}
  slowFor=0;
  const p=queue.shift();shot=makeShot(p,arena);shot.hot=charged();
  readySince=wheelTime;hud();effects('throw',faceId(),p.f);checkpoint();
}
function primaryThrow(event){
  if(event.isPrimary && event.button===0)fire();
}
surface.onpointerdown=primaryThrow;
el('launch').onpointerdown=primaryThrow;
act('launch',event=>{if(event.detail===0)fire()});
window.addEventListener('keydown', event => {
  if (!gameReady || window.gamePortal?.paused || event.altKey || event.ctrlKey || event.metaKey) return;
  if(event.key==='Escape' && s.phase==='fight'){
    event.preventDefault();if(!event.repeat){if(settings)el('resume').click();else pauseFight()}return;
  }
  if(settings || event.target.closest?.('button,input'))return;
  if(s.phase!=='fight')return;
  const space = event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar';
  const enter = event.key === 'Enter' && !event.target.closest?.('button');
  if (!space && !enter) return;
  event.preventDefault();
  if (!event.repeat) fire();
}, true);
act('gear',pauseFight);
function pauseFight(){
  if(!gameReady||s.phase!=='fight'||settings)return;
  buffered=false;settings=true;last=null;accumulator=0;checkpoint();sync();el('resume').focus({preventScroll:true});
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseFight();else scheduleFrame()});
document.addEventListener('portalpausechange',()=>{
  const paused=window.gamePortal.paused;
  main.inert=!gameReady||paused;
  effects.setHostMuted(paused);
  if(paused && gameReady && s.phase==='fight' && !settings){buffered=false;checkpoint()}
  scheduleFrame();
});
window.addEventListener('pagehide',pauseFight);
function impact(pose,tip,obstacle){
  const active=shot,p=active.p,skill=trait(p);
  const incoming=Math.atan2(tip.y,tip.x)-angle;
  const local=incoming,blocked=!!obstacle;
  const omega=driveSpeed(wheelTime)+dragVelocity;
  // Friction from a contact briefly loads the drive, then the motor regains its cadence.
  dragVelocity-=omega*(faceId()==='iron'?.12:.23);
  shot=null;
  const contactAngle=angle+local;
  if(blocked){
    scoreThrow(true);
    const arm=angle+obstacle.a;
    const side=Math.sign(tip.x-Math.cos(arm)*Math.hypot(tip.x,tip.y))||Math.sign(-omega)||1;
    const sample=flightPose(active,Math.max(0,active.age-fixedStep));
    const surfaceVX=-omega*tip.y,surfaceVY=omega*tip.x;
    const vx=(pose.x-sample.x)/fixedStep-surfaceVX,vy=(pose.y-sample.y)/fixedStep-surfaceVY;
    const nx=side*.34,ny=Math.sqrt(1-nx*nx),normal=Math.min(0,vx*nx+vy*ny);
    const rx=surfaceVX+.61*(vx-normal*nx)-.30*normal*nx,ry=surfaceVY+.61*(vy-normal*ny)-.30*normal*ny;
    const rebound=Math.min(1,6/Math.max(.01,Math.hypot(rx,ry)));
    looseWeapon(p,pose.x,pose.y,pose.rot,rx*rebound,ry*rebound,omega-side*normal*.64*rebound);
    emitChips(tip.x,tip.y,contactAngle,'iron',5,1.7);
    contactFx={age:0,local,radius:Math.hypot(tip.x,tip.y),strength:.65,blocked:true};
    caption=obstacle.kind==='guard'?'Rim guard':'Deflected';effects('deflect');
  }else{
    const coin=tokens.findIndex(a=>angleGap(a,local)<mode().coin);
    const weak=bossAt(s.stage)&&angleGap(local,bossWeakAngle())<=.34;
    const boosted=coin>=0||doubleZone(local)||weak;
    const extra=rimLoot(local)+(active.bugBonus||0);
    scoreThrow(false,coin>=0);
    const damage=power(p)*(weak?3:boosted?2:1)*(active.hot?2:1)+extra;
    if(coin>=0){tokens.splice(coin,1);bonus++;effects('coin')}
    else if(boosted)effects('precision');
    if(hp>damage && skill==='Split'){secondaryStrike(p,local-.68,'Split',0,local);secondaryStrike(p,local+.68,'Split',.06,local)}
    if(hp>damage && skill==='Clone')secondaryStrike(p,local+Math.PI,'Clone',.06,local);
    const item={p,a:local,time:wheelTime};
    if(skill==='Return'&&!p.returned)returnWeapon({...p,returned:true},embeddedPose(item),local);
    else stuck.push(item);
    // Attach first so even the final projectile is released from its actual hit pose.
    contactFx={age:0,local,radius:.94,strength:Math.min(1.3,.72+.09*p.t+(boosted?.18:0)),blocked:false};
    emitChips(Math.cos(contactAngle)*.95,Math.sin(contactAngle)*.95,contactAngle,faceId(),boosted?8:5,boosted?2.5:1.7);
    if(active.hot||boosted)slowFor=.036;
    const phase=bossAt(s.stage)&&bossPhase();
    resolveDamage(damage,p,local,boosted||extra||active.hot?'bonus':'hit');
    caption=phase&&phase!==bossPhase()?'Plate broken · Reversing':active.stunned?'Slowed · Pierce gear!':weak?'Weak spot ×3':active.hot?'Overdrive ×2':coin>=0?'Coin strike ×2':boosted?'Precision strike':'';
  }
  loosenCrowdedRim();temp=.68;
  if(!won && !queue.length && !returns.length)lossDelay=.48;
  hud();checkpoint();
  if(buffered && !won){buffered=false;fire()}
}
function drawItem(p,x,y,len,rotation){const im=images[sprite(p)];if(!im?.naturalWidth)return;ctx.save();ctx.translate(x,y);ctx.rotate(rotation);const d=len/im.height;ctx.drawImage(im,-im.width*d/2,-im.height*d/2,im.width*d,im.height*d);ctx.restore()}
function stepFight(dt){
  const previousAngle=angle;wheelTime+=dt;
  dragVelocity*=Math.exp(-9*dt);
  if(!won)angle+=(driveSpeed(wheelTime-dt*.5)+dragVelocity)*dt;
  stepLoose(dt,arena);stepReturns(dt);stepEncounter(dt);
  if(contactFx && (contactFx.age+=dt)>.23)contactFx=null;
  if(lastBreak && (lastBreak.age+=dt)>1.07)lastBreak=null;
  if(temp>0 && (temp-=dt)<=0)hud();
  if(won){
    won-=dt;
    if(won<=0){const launch=buffered;won=0;advanceWheel();if(launch)fire()}
  }else{
    stepShot(dt,previousAngle);
    if(!won && lossDelay>0 && (lossDelay-=dt)<=0 && !queue.length && !returns.length && !shot)openEmptyArsenal();
  }
}
function drawFight(w,h){
  const {x,y,r}=arena;
  ctx.clearRect(0,0,w,h);
  if(!won){
    const kick=impactMotion();
    ctx.save();ctx.translate(x,y-r*kick);ctx.scale(1+kick*.52,1-kick*.52);ctx.translate(-x,-y);
    for(const item of stuck){const pose=embeddedPose(item);drawItem(item.p,x+r*pose.x,y+r*pose.y,r,pose.rot)}
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    if(!reducedMotion.matches)ctx.globalAlpha=.45+.55*Math.min(1,wheelTime/.13);
    drawFace(r);drawWheelTrim(ctx,r);
    if(bossAt(s.stage))guardianFace(ctx,r,wheel(),angle);
    drawGuards(r);drawAttachments(r);
    for(const a of tokens){
      ctx.save();ctx.translate(Math.cos(a)*r,Math.sin(a)*r);ctx.fillStyle='#ef976a';ctx.strokeStyle='#834a32';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(0,0,r*.16,0,2*Math.PI);ctx.fill();ctx.stroke();ctx.fillStyle='#ffe6ac';ctx.textAlign='center';ctx.font='bold '+r*.21+'px system-ui';ctx.fillText('✦',0,r*.07);ctx.restore();
    }
    ctx.restore();
    if(bossAt(s.stage)){ctx.save();ctx.translate(x,y);drawStun(r);ctx.restore()}
    ctx.restore();drawBeetle(x,y,r);
  }
  drawLoose(x,y,r);
  for(const item of returns){const pose=returningPose(item);drawItem(item.p,x+r*pose.x,y+r*pose.y,r,pose.rot)}
  if(shot)drawFlight(shot,x,y,r);
  const item=queue[0];
  if(item){
    const pose=readyPose(arena),ready=y+r*arena.ready;
    drawCharge(x+r*pose.x,y+r*pose.y,r);
    drawItem(item,x+r*pose.x,y+r*pose.y,r,pose.rot);ctx.font='bold 23px system-ui';ctx.lineWidth=4;ctx.strokeStyle='#402d23';ctx.fillStyle='white';ctx.textAlign='center';
    ctx.strokeText(power(item),x+r*.34,ready+r*.45);ctx.fillText(power(item),x+r*.34,ready+r*.45);
    if(trait(item)){ctx.font='bold '+Math.max(12,r*.17)+'px system-ui';ctx.strokeText(trait(item),x,ready-r*.62);ctx.fillText(trait(item),x,ready-r*.62)}
  }
  const visible=Math.min(10,queue.length-1);
  for(let i=0;i<visible;i++){
    const pose=rackPose(i,visible);drawItem(queue[i+1],x+pose.x*r,y+pose.y*r,r*.9,pose.rot);
  }
  drawAftermath(x,y,r);drawEncounterFx(x,y,r);
}
function scheduleFrame(){
  const active=gameReady && !settings && !document.hidden && !window.gamePortal?.paused && s.phase==='fight';
  window.gamePortal?.setPlaying(active);
  if(!active){
    if(frameId!==null)cancelAnimationFrame(frameId);
    frameId=null;last=null;accumulator=0;return;
  }
  if(frameId===null)frameId=requestAnimationFrame(frame);
}
function frame(now){
  frameId=null;
  const elapsed=last===null?0:Math.min(.12,(now-last)/1000);last=now;
  scheduleFrame();
  if(frameId===null)return;
  const w=surface.clientWidth,h=surface.clientHeight,ratio=Math.min(devicePixelRatio,2);
  if(!w||!h)return;
  if(surface.width!==Math.round(w*ratio)||surface.height!==Math.round(h*ratio)){
    surface.width=Math.round(w*ratio);surface.height=Math.round(h*ratio);
  }
  arena=arenaGeometry(w,h);
  const slow=Math.min(slowFor,elapsed);slowFor-=slow;
  accumulator+=elapsed-(reducedMotion.matches||s.gentle?0:slow*.64);
  while(accumulator+1e-10>=fixedStep && s.phase==='fight'){stepFight(fixedStep);accumulator=Math.max(0,accumulator-fixedStep)}
  ctx.setTransform(ratio,0,0,ratio,0,0);
  if(s.phase==='fight')drawFight(w,h);
}
async function startGame(){
  const ids=['timber','straw','iron','slate','prism','yarn',...Object.values(sprites).flat()];
  const files=['clearing.jpg',...ids.map(id=>id+'.png')];
  const meter=el('bootMeter'),percent=el('bootPercent');
  el('bootStatus').textContent='Preparing the arena…';
  let loaded=0;
  await Promise.all(files.map(async file=>{
    const im=new Image();im.src=asset(file);
    await im.decode();
    images[file.split('.')[0]]=im;
    trackLoading();
    const value=Math.floor(++loaded*100/files.length);
    meter.value=value;percent.textContent=value+'%';
  }));
  if(!el('bootRetry').hidden)return;
  clearTimeout(bootTimer);
  prepare();
  if(s.run?.stage===s.stage)restoreWheel(s.run);
  else if(s.phase==='fight')checkpoint();
  gameReady=true;main.inert=!!window.gamePortal?.paused;el('boot').hidden=true;
  sync();
  window.gamePortal?.ready();
  if(s.phase==='fight')surface.focus({preventScroll:true});
}
startGame().catch(bootFailure);
