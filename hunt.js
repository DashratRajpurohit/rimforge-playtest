// Fight-only state. Streaks carry across targets, bounties belong to one wheel.
let chain=0, marks=0, bountyDone=false, phaseStart=0, slowFor=0, stunnedAt=null;
function stunFactor(time){
  if(stunnedAt===null)return 1;
  const t=time-stunnedAt;
  return 1-.83*Math.min(1,Math.max(0,t/.09),Math.max(0,(1.65-t)/.5));
}
function shatterSeal(guard){
  releaseGuard(guard,driveSpeed(wheelTime)+dragVelocity);
  guards.splice(guards.indexOf(guard),1);
  stunnedAt=wheelTime;
  emitChips(0,1,Math.PI/2,'iron',10,3);
  effects('shed');
}
function drawStun(r){
  const u=stunFactor(wheelTime);
  if(u===1)return;
  ctx.save();ctx.lineWidth=.047*r;ctx.strokeStyle='#baffff';ctx.lineCap='round';
  ctx.beginPath();ctx.arc(0,0,r*1.17,-Math.PI/2,TAU*(1-(wheelTime-stunnedAt)/1.65)-Math.PI/2);ctx.stroke();
  ctx.restore();
}
// Place bounty targets clear of the entire arc swept by each guard.
function arrangeLoot(){
  const taken=[];
  function place(preferred){
    for(let i=0;i<72;i++){
      const a=preferred+(i%2?1:-1)*Math.ceil(i/2)*TAU/72;
      if(guards.some(g=>angleGap(g.a,a)<g.half+g.sweep+.29)||taken.some(b=>angleGap(a,b)<.48))continue;
      taken.push(a);return a;
    }
    return preferred;
  }
  rimKey=place(rimKey);orb.angle=place(orb.angle);tokens=tokens.map(place);
}
const chargePeriod=()=>s.blessing==='flame'?3:4;
const charged=()=>chain%chargePeriod()===chargePeriod()-1;
const bounties=[
  ['Land 3 in a row',3],['Hit both coins',2],['Catch the key',1],
  ['Land 4 in a row',4],['Hit the red orb',1]
];
const bounty=()=>bounties[(s.stage-1)%bounties.length];
function resetHunt(transition){
  if(!transition)chain=0;
  marks=0;bountyDone=false;phaseStart=0;slowFor=0;stunnedAt=null;
  const boss=bossAt(s.stage);
  main.dataset.guardian=boss?String(boss.mask):'';
  if(boss){
    tokens=[];rimKey=null;orb.used=true;orb.refills=0;
    if(transition)effects('guardian');
  }else arrangeLoot();
}
function scoreThrow(blocked,coin){
  chain=blocked?0:chain+1;
  s.bestChain=Math.max(s.bestChain||0,chain);
  s.runChain=Math.max(s.runChain||0,chain);
  if(!blocked&&charged())effects('charge');
  scoreObjective(blocked,coin,false,false,true);
}
function scoreObjective(blocked,coin,gotKey,gotOrb,primary=false){
  if(bountyDone||bossAt(s.stage))return;
  switch((s.stage-1)%5){
    case 0: case 3: if(primary)marks=blocked?0:marks+1;break;
    case 1: if(coin)marks++;break;
    case 2: if(gotKey)marks++;break;
    case 4: if(gotOrb)marks++;break;
  }
  if(marks<bounty()[1])return;
  bountyDone=true;bonus+=3;
  const gear=s.bag.filter(Boolean);
  for(let i=0;i<2;i++)queue.push({...gear[(s.stage+i)%gear.length]});
  effects('bounty');
}
function breakPlate(previous,omega){
  for(const item of stuck)detachWeapon(item,omega,1.15);
  stuck=[];phaseStart=wheelTime;dragVelocity=0;stunnedAt=null;
  for(const guard of guards)releaseGuard(guard,omega);
  guards=wheelGuards(s.stage);
  showNumber('Phase '+(previous+1),'#fff4ad',0,-.29,'bonus');
  slowFor=.08;effects('shed');
}
function huntHud(){
  const boss=bossAt(s.stage), period=chargePeriod(), ready=charged();
  const line=el('mission'), meter=el('forge');
  const goal=bounty();
  line.textContent=boss?(stunnedAt===null?'Break blue to slow  ·  Gold ×3':'Strike the gold arc for ×3'):bountyDone?'Bounty won  ·  +2 throws  +3 coins':goal[0]+'  ·  '+marks+'/'+goal[1];
  line.classList.toggle('complete',bountyDone);
  const label=ready?'Overdrive ×2':chain?chain+' hit streak':'Build a streak';
  const key=label+':'+period;
  if(meter.dataset.key!==key){
    meter.dataset.key=key;
    meter.innerHTML='<span>'+label+'</span>'+Array.from({length:period-1},(_,i)=>'<i class="'+(chain%period>i?'lit':'')+'"></i>').join('');
    meter.classList.toggle('hot',ready);
  }
  el('health').classList.toggle('guardian',!!boss);
  el('launch').classList.toggle('charged',ready&&!won);
}
function offerBlessing(){
  const boss=bossAt(s.stage-1);
  panel.innerHTML='<section class="boons"><small>LEVEL '+(s.stage-1)+'  ·  GUARDIAN DEFEATED</small><h1>'+boss.name+'</h1>'+
    '<p>+20 bonus coins · +2 bonus weapons</p><h2>Choose a gift</h2><p>Active through level '+(s.stage+9)+'</p>'+
    '<button id="flame"><b>Ember heart</b><span>Every third clean throw deals double damage and pierces gear.</span></button>'+
    '<button id="supply"><b>Deep quiver</b><span>Gain 4 throws now and every time you rearm.</span></button></section>';
  for(const id of ['flame','supply'])act(id,()=>{
    if(s.phase!=='gift')return;
    s.blessing=id;chain=0;
    if(id==='supply')queue.push(...loadQuiver().slice(0,4));
    s.phase=queue.length?'fight':endRunPhase();effects('collect');checkpoint();sync();
    if(s.phase==='fight')surface.focus({preventScroll:true});
  });
  el('flame').focus({preventScroll:true});
}

// The mask faces the player. The rotating outer ring and the gold hit zone share wheel space.
function guardianFace(g,r,boss,rotation){
  const {light,mid,dark,mask}=boss, phase=bossPhase();
  g.save();g.scale(r,r);
  function shape(points,fill,edge='#241a2d',width=.023){
    g.beginPath();g.moveTo(...points[0]);
    for(const v of points.slice(1))g.lineTo(...v);
    g.closePath();g.fillStyle=fill;g.fill();
    if(edge){g.strokeStyle=edge;g.lineWidth=width;g.stroke()}
  }
  function band(radius,start,end,width,c){
    g.beginPath();g.arc(0,0,radius,start,end);g.lineWidth=width;g.strokeStyle=c;g.stroke();
  }
  g.lineJoin='round';
  band(.84,0,TAU,.19,dark);band(.933,0,TAU,.024,light);
  for(let i=0;i<12;i++){
    g.rotate(TAU/12);
    shape([[.765,0],[.85,-.068],[.92,0],[.85,.068]],i%3===0?light:mid,dark);
  }
  const a=bossWeakAngle();
  g.lineCap='round';
  band(.97,a-.34,a+.34,.195,'#693414');band(.97,a-.34,a+.34,.14,'#ffb725');
  band(.98,a-.32,a+.32,.043,'#fff9ab');
  g.save();g.rotate(a);g.translate(.97,0);g.rotate(-rotation-a);
  shape([[0,-.17],[.17,0],[0,.17],[-.17,0]],'#fff6a0','#8a4412',.033);
  g.fillStyle='#64321d';g.textAlign='center';g.textBaseline='middle';g.font='900 .14px system-ui';
  g.fillText('×3',0,0);g.restore();
  g.rotate(-rotation);
  const shade=g.createRadialGradient(0,-.28,.01,0,0,.75);
  shade.addColorStop(0,mid);shade.addColorStop(1,dark);
  g.beginPath();g.arc(0,0,.72,0,TAU);g.fillStyle=shade;g.fill();
  band(.725,0,TAU,.03,light);
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    if(mask===0){
      shape([[.12,-.19],[.32,-.41],[.27,-.66],[.39,-.52],[.51,-.63],[.49,-.42],[.66,-.46],[.48,-.24],[.24,-.09]],light);
      shape([[.29,-.25],[.62,-.32],[.49,-.1],[.28,-.02]],mid);
    }else if(mask===1){
      shape([[.02,-.28],[.62,-.52],[.51,-.16],[.65,.03],[.4,.36],[.12,.46]],light);
      shape([[.01,-.12],[.49,-.23],[.55,.07],[.34,.29],[.13,.27]],dark);
    }else{
      shape([[.11,-.26],[.51,-.64],[.47,-.13],[.64,.11],[.37,.1],[.45,.35],[.12,.49]],light);
      shape([[.23,-.21],[.44,-.46],[.38,-.14]],dark);
    }
    shape([[0,-.39],[.33,-.23],[.52,.02],[.35,.31],[.12,.51],[0,.57]],side===1?dark:'#242339');
    shape([[0,-.36],[.32,-.19],[.46,.03],[.18,-.035],[0,.18]],side===1?mid:light,null);
    const stunned=stunFactor(wheelTime)<.9;
    const eye=stunned?.047:.125;
    shape([[.08,.045],[.40,-.035],[.28,eye],[.15,eye+.01]],stunned?'#7ffaff':phase===3?'#ff7544':'#fff9b1',null);
    if(phase>1){
      g.beginPath();g.moveTo(.42,.39);g.lineTo(.49,.27);g.lineTo(.45,.19);g.lineTo(.63,.11);
      g.strokeStyle=light;g.lineWidth=.02;g.stroke();
    }
    shape([[.07,.2],[.38,.15],[.18,.32],[.11,.47]],mid,null);
    g.restore();
  }
  shape([[0,-.41],[.105,-.22],[0,-.08],[-.105,-.22]],'#ffec9a',dark);
  shape([[-.118,.29],[0,.23],[.118,.29],[0,mask===1?.54:.41]],mask===1?'#ffbd41':light);
  g.restore();
}
function impactMotion(){
  if(reducedMotion.matches||s.gentle||!contactFx)return 0;
  const {strength,age,blocked}=contactFx;
  return (blocked?.025:.095)*strength*Math.sin(age*46)*Math.exp(-16*age);
}
function drawCharge(x,y,r){
  if(!charged())return;
  ctx.save();ctx.translate(x,y);ctx.scale(r,r);
  const aura=ctx.createRadialGradient(0,0,0,0,0,.68);
  aura.addColorStop(0,'#ffffbf');aura.addColorStop(.4,'#ffb62bb0');aura.addColorStop(1,'#ff721000');
  ctx.fillStyle=aura;ctx.fillRect(-.7,-.7,1.4,1.4);
  if(!reducedMotion.matches&&!s.gentle)ctx.rotate(wheelTime*3);
  for(let i=0;i<8;i++){
    ctx.rotate(TAU/8);ctx.beginPath();ctx.moveTo(0,.43);ctx.lineTo(.026,.5);ctx.lineTo(0,.58);ctx.lineTo(-.026,.5);ctx.fillStyle='#fff6b5';ctx.fill();
  }
  ctx.restore();
}
