// Motion is expressed in wheel radii and radians per second, independent of canvas size.
const wheels=[
  {id:'timber',name:'Heartwood',pattern:'Steady',speed:1},
  {id:'banded',name:'Ironbound oak',pattern:'Heavy drum',speed:.98},
  {id:'iron',name:'Iron flywheel',pattern:'Flywheel',speed:1.08},
  {id:'slate',name:'Runestone',pattern:'Reverse tide',speed:-1},
  {id:'yarn',name:'Midnight yarn',pattern:'Unwind',speed:1.08},
  {id:'dial',face:'timber',name:'Clockwork dial',pattern:'Escapement',speed:1.12},
  {id:'straw',name:'Harvest bale',pattern:'Gusts',speed:1.04},
  {id:'turbine',face:'iron',name:'Copper turbine',pattern:'Governed rotor',speed:-1.12},
  {id:'slate',name:'Moonstone',pattern:'Reverse tide',speed:1.08}
];
const guardians=[
  {id:'prism',name:'Ember Stag',pattern:'Pendulum',speed:1,light:'#ffce65',mid:'#dc5c31',dark:'#5e1f2d',mask:0},
  {id:'iron',name:'Frost Owl',pattern:'Escapement',speed:-1.08,light:'#8dfaff',mid:'#358dd5',dark:'#162c60',mask:1},
  {id:'slate',name:'Thorn Wolf',pattern:'Reverse tide',speed:1.12,light:'#abff9e',mid:'#2ab889',dark:'#123843',mask:2}
];
const bossAt=stage=>stage%10===0?guardians[(stage/10-1)%guardians.length]:null;
const wheelAt=stage=>bossAt(stage)||wheels[(stage-1)%10];
const wheel=()=>wheelAt(s.stage);
function bossPhase(health=hp){
  return health>Math.ceil(maxHP*2/3)?1:health>Math.ceil(maxHP/3)?2:3;
}
function bossWeakAngle(time=wheelTime){
  return -.56+2.09*(bossPhase()-1)+.19*Math.sin(time*1.6);
}
function driveSpeed(time){
  const base=wheelVelocity(time);
  if(!bossAt(s.stage))return base;
  const phase=bossPhase();
  // Brake, reverse, then build up speed again after each plate cracks.
  const u=Math.min(1,Math.max(0,(time-phaseStart)/.7));
  const turn=1-Math.cos(Math.PI*u);
  return base*(phase===1?1:(phase===2?1:-1)*(1-turn))*(1+.10*(phase-1))*stunFactor(time);
}
const progression=stage=>1-Math.exp(-(stage-1)/32);
function wheelVelocity(time,stage=s.stage,difficulty=mode()){
  const target=wheelAt(stage), level=progression(stage);
  const t=time*(1+.32*level), variation=.65+.35*level;
  let drive=1;
  switch(target.pattern){
    case 'Heavy drum': drive=1+.21*Math.sin(1.5*t);break;
    case 'Flywheel': drive=1+.11*Math.sin(.93*t);break;
    case 'Reverse tide': drive=.49+1.22*Math.cos(.63*t);break;
    case 'Unwind': drive=.83+.42*Math.cos(1.7*t);break;
    case 'Escapement': drive=.28+1.05*(.5+.5*Math.cos(2.6*t))**2;break;
    case 'Gusts': drive=1+.34*Math.sin(1.53*t)+.12*Math.sin(3.06*t);break;
    case 'Governed rotor': drive=1+.27*Math.cos(1.45*t);break;
    case 'Pendulum': drive=.40+1.24*Math.cos(.92*t)+.18*Math.sin(1.84*t);break;
  }
  return (1.08+1.48*level)*target.speed*difficulty.speed*(1+(drive-1)*variation);
}
function wheelGuards(stage){
  if(stage<3)return [];
  const boss=bossAt(stage);
  if(boss){
    const phase=bossPhase(), count=phase===3?3:2;
    return Array.from({length:count},(_,i)=>({
      a:-.56+2.09*(phase-1)+(i+.5)*TAU/count,
      half:.18+.03*boss.mask,sweep:.12+.045*phase,seal:i===0
    }));
  }
  const count=1+(stage>=14?1:0)+(stage>=38?1:0);
  return Array.from({length:count},(_,i)=>({
    a:2*Math.PI*i/count+.67+.35*Math.sin(stage*1.7),half:.105+.055*progression(stage),
    sweep:wheel().id==='turbine'?.38:wheel().id==='prism'?.20:0
  }));
}
const guardAngle=(guard,t)=>guard.a+guard.sweep*Math.sin(t*1.4+guard.a);
function widestOpening(omit){
  const intervals=[];
  function occupy(a,width){
    const start=((a-width)%TAU+TAU)%TAU,end=start+2*width;
    intervals.push([start,Math.min(end,TAU)]);
    if(end>TAU)intervals.push([0,end-TAU]);
  }
  for(const item of stuck)if(item!==omit)occupy(item.a,mode().block+.07);
  for(const guard of guards)occupy(guardAngle(guard,wheelTime),guard.half+.13);
  intervals.sort((a,b)=>a[0]-b[0]);
  if(!intervals.length)return TAU;
  let end=intervals[0][1],widest=0;
  for(let i=1;i<intervals.length;i++){
    widest=Math.max(widest,intervals[i][0]-end);end=Math.max(end,intervals[i][1]);
  }
  return Math.max(widest,TAU-end+intervals[0][0]);
}
function loosenCrowdedRim(){
  if(stuck.length<6 || won)return;
  const omega=driveSpeed(wheelTime)+dragVelocity;
  const opening=.57+.12*Math.abs(omega);
  while(stuck.length>=6 && widestOpening(null)<opening){
    let release=0,best=-1;
    // Choose the attachment whose removal opens the widest lane. Ties retire the oldest.
    for(let i=0;i<stuck.length-1;i++){
      const gap=widestOpening(stuck[i]);
      if(gap>best){best=gap;release=i}
    }
    const [item]=stuck.splice(release,1);detachWeapon(item,omega,.8);
  }
}
function drawWheelTrim(g,r){
  const id=wheel().id;
  if(id!=='dial' && id!=='turbine')return;
  const dial=id==='dial', count=dial?12:7;
  g.save();g.scale(r,r);
  g.strokeStyle=dial?'#f4cf81':'#dc9b66';g.lineWidth=.045;
  g.beginPath();g.arc(0,0,.74,0,2*Math.PI);g.stroke();
  for(let i=0;i<count;i++){
    g.save();g.rotate(i*2*Math.PI/count);g.beginPath();
    if(dial){g.moveTo(.69,0);g.lineTo(i%3===0?.49:.59,0);g.stroke()}
    else{
      g.moveTo(.19,-.04);g.quadraticCurveTo(.54,-.46,.75,-.22);g.quadraticCurveTo(.57,-.12,.27,.09);
      g.closePath();g.fillStyle='#a75d37';g.fill();g.lineWidth=.025;g.stroke();
    }
    g.restore();
  }
  g.beginPath();g.arc(0,0,.18,0,2*Math.PI);g.fillStyle='#674635';g.fill();g.stroke();
  if(dial){g.beginPath();g.moveTo(-.1,0);g.lineTo(.46,-.045);g.lineTo(.42,.035);g.closePath();g.fillStyle='#fee6ae';g.fill()}
  g.restore();
}
function drawGuard(r,a,half,seal=false){
    ctx.save();ctx.rotate(a);ctx.lineCap='round';
    for(const [radius,width,color] of [[1,.19,'#182339'],[1,.13,seal?'#0faade':'#b35a3c'],[1.055,.027,seal?'#97fdff':'#ffc580']]){
      ctx.lineWidth=r*width;ctx.strokeStyle=color;ctx.beginPath();ctx.arc(0,0,r*radius,-half,half);ctx.stroke();
    }
    for(const t of [-half,half]){ctx.fillStyle='#ffe4a5';ctx.beginPath();ctx.arc(r*Math.cos(t),r*Math.sin(t),r*.033,0,2*Math.PI);ctx.fill()}
    if(seal){
      ctx.translate(r,0);ctx.rotate(Math.PI/4);
      ctx.fillStyle='#d8ffff';ctx.strokeStyle='#1264a3';ctx.lineWidth=.033*r;
      ctx.fillRect(-.102*r,-.102*r,.204*r,.204*r);ctx.strokeRect(-.102*r,-.102*r,.204*r,.204*r);
    }
    ctx.restore();
}
function drawGuards(r){
  for(const guard of guards)drawGuard(r,guardAngle(guard,wheelTime),guard.half,guard.seal);
}
