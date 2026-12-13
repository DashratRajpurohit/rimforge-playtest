/* Wheel attachments use wheel-local angles. A shot meets the rim at screen angle π/2. */
const skillsByFamily = {
  blade: ['', 'Ricochet', 'Return', 'Split', 'Clone', 'Return', 'Pierce', 'Ricochet', 'Clone'],
  arrow: ['', 'Pierce', 'Split', 'Ricochet', 'Clone', 'Pierce', 'Split', 'Return', 'Clone']
};
const trait = p => skillsByFamily[p.f][designTier(p)];
const traitHelp = {
  Ricochet:'Glances off an occupied spot and lands in the next open gap.',
  Pierce:'Punches through a weapon already in the rim.',
  Return:'Flies back into your queue once after a clean hit.',
  Split:'Sends two smaller projectiles into the wheel.',
  Clone:'A spectral copy strikes the opposite side.'
};
const angleGap = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
let rimKey, orb, earnedKeys, traces, popups, buffered, beetleHit;
function resetEncounter(transition){
  fractureSites=[];damageRevision++;
  rimKey = 2.6;
  earnedKeys = 0;
  orb = {angle:-.35,value:Math.max(1,Math.round(maxHP*.085)),used:false,refills:s.stage>=6?1:0};
  traces=[];if(!transition || !popups)popups=[];buffered=false;beetleHit=false;
}
function beetleX(){return .98*Math.sin(wheelTime*1.55+.8)}
function beetleActive(){return !bossAt(s.stage)&&s.stage%3===1 && !beetleHit}
let popupSequence=0;
function showNumber(text,color,dx=0,dy=.7,kind='note'){
  if(popups.length>=16)popups.shift();
  const lane=(popupSequence++%3)-1;
  popups.push({text,color,dx,dy,lane,kind,age:0,life:kind==='finish'?.98:kind==='note'?.58:.78});
}
function rimLoot(local){
  let extra=0;
  const hadKey=rimKey!==null;
  if(rimKey!==null && angleGap(local,rimKey)<mode().coin){
    rimKey=null;earnedKeys++;effects('key');showNumber('+1 KEY','#ffe389',.65,.12);
  }
  if(!orb.used && angleGap(local,orb.angle)<mode().coin){
    orb.used=true;orb.nextAt=wheelTime+2.8;extra=orb.value;effects('orb');showNumber('+'+extra,'#ffa5ca',-.55,.25);
  }
  if(extra||hadKey&&rimKey===null)scoreObjective(false,false,hadKey&&rimKey===null,extra>0);
  return extra;
}
function secondaryStrike(p,a,kind,delay,from){
  traces.push({p,a,from,kind,age:-delay,done:false});
}
function stepEncounter(dt){
  if(s.stage>=6 && (orb.refills??1)>0 && orb.used && wheelTime>=(orb.nextAt??Infinity) && !won){
    orb={angle:(orb.angle+2.19)%(2*Math.PI),value:Math.max(1,Math.round(maxHP*.10)),used:false,refills:0};
  }
  for(let i=popups.length-1;i>=0;i--){const p=popups[i];p.age+=dt;if(p.age>=p.life)popups.splice(i,1)}
  for(const t of traces){
    t.age+=dt;
    if(t.done || t.age<.15)continue;
    t.done=true;t.justLanded=true;
    if(t.kind==='Return'||hp<=0)continue;
    const damage=Math.max(1,Math.floor(power(t.p)/2))+rimLoot(t.a);
    resolveDamage(damage,t.p,t.a,'secondary');
    const dir=angle+t.a;
    emitChips(Math.cos(dir)*.95,Math.sin(dir)*.95,dir,faceId(),3,1.3);
    hud();

  }
  if(traces.some(t=>t.justLanded))checkpoint();
  for(const t of traces)t.justLanded=false;
  traces=traces.filter(t=>t.age<.36);
}
function finishWheel(local){
  if(won)return;
  if(shot){returnWeapon(shot.p,flightPose(shot));shot=null}
  won=breakDuration+(!queue.length && !returns.length ? .18 : 0);lossDelay=0;buffered=false;
  const boss=!!bossAt(s.stage);
  if(boss)won+=.42;
  slowFor=boss?.135:.078;
  splitWheel(local,driveSpeed(wheelTime)+dragVelocity);
  lastBreak={age:0,boss};effects('break',soundMaterial());hud();
}
function drawAttachments(r){
  function marker(a){ctx.save();ctx.rotate(a);ctx.translate(r*.97,0);ctx.rotate(-a-angle)}
  if(!orb.used){
    marker(orb.angle);
    const radius=r*.21;
    const fill=ctx.createRadialGradient(-radius*.38,-radius*.4,1,0,0,radius);
    fill.addColorStop(0,'#ffadb2');fill.addColorStop(.44,'#ee385b');fill.addColorStop(1,'#971338');
    ctx.fillStyle=fill;ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();
    ctx.font='900 '+r*.26+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='white';ctx.fillText(orb.value,0,-1);ctx.restore();
  }
  if(rimKey!==null){
    marker(rimKey);ctx.rotate(-.6);ctx.lineWidth=r*.07;ctx.strokeStyle='#663c1b';
    for(const [color,width] of [['#693913',.088],['#ffd154',.052]]){
      ctx.strokeStyle=color;ctx.lineWidth=r*width;ctx.beginPath();ctx.arc(0,-r*.095,r*.069,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,-r*.022);ctx.lineTo(0,r*.14);ctx.lineTo(r*.072,r*.14);ctx.moveTo(0,r*.079);ctx.lineTo(r*.064,r*.079);ctx.stroke();
    }ctx.restore();
  }
}
const shell=['        xxx   ','  xxxxxxx x  x',' xrrrrrrr xx x','xrrrrrrrrroxxx','xrrrrrrrbbooox',' xbbbbbbbboox ','  x x  x xx   '];
function drawBeetle(x,y,r){
  if(!beetleActive())return;
  ctx.save();ctx.translate(x+r*beetleX(),y+r*1.63);
  const size=r*.043,step=Math.sin(wheelTime*14);
  ctx.scale(Math.cos(wheelTime*1.55+.8)<0?-1:1,1);
  const colors={x:'#332832',r:'#ba4855',b:'#843044',o:'#e6a458'};
  shell.forEach((row,j)=>Array.from(row).forEach((c,i)=>{
    if(c===' ')return;
    ctx.fillStyle=colors[c];ctx.fillRect((i-7)*size,(j-3)*size+(j===6?step*(i%2?1:-1):0),size+.4,size+.4);
  }));ctx.restore();
}
function drawEncounterFx(x,y,r){
  for(const t of traces){
    if(t.age<0 || t.done || won)continue;
    const u=Math.min(t.age/.15,1),from=t.from??t.a,a=angle+from+(t.a-from)*u;
    const length=1.34+.42*Math.sin(Math.PI*u);
    ctx.save();ctx.globalAlpha=.74;
    drawItem(t.p,x+Math.cos(a)*length*r,y+Math.sin(a)*length*r,r*.70,a-Math.PI/2);ctx.restore();
  }
  for(const p of popups){
    const u=p.age/p.life, finish=p.kind==='finish', critical=finish||p.kind==='bonus';
    const rise=reducedMotion.matches?0:1-(1-u)**2;
    const size=Math.max(14,r*(finish?.57:critical?.39:p.kind==='note'?.24:.32));
    const px=x+r*(p.dx+p.lane*(.16+.2*rise)),py=Math.max(y-r*.62,y+r*(p.dy-rise*.88));
    ctx.save();ctx.translate(px,py);
    const punch=reducedMotion.matches?1:1+(critical?.22:.12)*Math.sin(Math.min(1,p.age/.17)*Math.PI);
    ctx.scale(punch,punch);ctx.globalAlpha=Math.min(1,(1-u)*4);ctx.lineJoin='round';ctx.textAlign='center';
    ctx.font='900 '+Math.round(size)+'px system-ui';ctx.lineWidth=Math.max(3,size*.14);ctx.strokeStyle='#392032';ctx.fillStyle=p.color;
    ctx.strokeText(p.text,0,0);ctx.fillText(p.text,0,0);ctx.restore();
  }
}
const breakDuration=.91;
let lastBreak=null;
function armoured(health=hp){return wheel().id==='banded' && health>maxHP*.5}
function faceId(){return wheel().id==='banded'?'timber':wheel().face||wheel().id}
function soundMaterial(health=hp){
  if(wheel().id==='banded')return armoured(health)?'iron':'timber';
  return faceId();
}
function doubleZone(local){
  if(wheel().id==='yarn')return angleGap(local,-Math.PI/2)<mode().coin;
  return wheel().id==='timber' && [0,Math.PI].some(a=>angleGap(local,a)<.28);
}
function resolveDamage(amount,p,local,kind){
  const before=hp,phase=bossAt(s.stage)?bossPhase():3;
  const gate=Math.ceil(maxHP*(3-phase)/3);
  const applied=Math.min(before-gate,amount),dir=local+angle;
  if(applied<=0)return;
  const previousDrive=phase<3?driveSpeed(wheelTime)+dragVelocity:0;
  hp-=applied;recordFracture(local);
  const finish=hp===0;
  const color=finish?'#ff8765':kind==='bonus'?'#ffe27b':kind==='secondary'?'#a8efff':'#fff6e5';
  showNumber('−'+applied,color,Math.cos(dir)*.81,Math.sin(dir)*.82,finish?'finish':kind);
  if(finish){finishWheel(local);return}
  if(phase<3&&bossPhase()!==phase){breakPlate(phase,previousDrive);return}
  if(Math.ceil(4*before/maxHP)>Math.ceil(4*hp/maxHP))emitChips(Math.cos(dir)*.94,Math.sin(dir)*.94,dir,faceId(),5,2.65);
  if(armoured(before)&&!armoured()){
    for(let i=0;i<6;i++){
      const a=angle+i*Math.PI/3,c=Math.cos(a),sn=Math.sin(a),omega=wheelVelocity(wheelTime);
      body('plate',.88*c,.88*sn,a,1.55*c-omega*.88*sn,1.55*sn+omega*.88*c-.7,omega+(i%2?1.8:-1.8),
        [[-.10,-.38],[.07,-.31],[.07,.31],[-.10,.38]],.55,1.8);
    }
    showNumber('Armour broken','#d2ecff',0,-.59);effects('shed');
  }else effects('hit',soundMaterial(),p.f);
}
function drawBand(r,a){
  ctx.save();ctx.rotate(a);
  ctx.lineCap='butt';ctx.beginPath();ctx.arc(0,0,r*.88,-.47,.47);
  ctx.strokeStyle='#303740';ctx.lineWidth=r*.18;ctx.stroke();
  ctx.strokeStyle='#8a949b';ctx.lineWidth=r*.12;ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,r*.935,-.44,.42);ctx.strokeStyle='#c8d1d2';ctx.lineWidth=r*.017;ctx.stroke();
  for(const t of [-.33,.33]){ctx.fillStyle='#404953';ctx.beginPath();ctx.arc(Math.cos(t)*r*.88,Math.sin(t)*r*.88,r*.032,0,Math.PI*2);ctx.fill()}
  ctx.restore();
}
function drawFace(r){
  const id=faceId(),im=damagedFace(id);
  if(!(im instanceof HTMLCanvasElement)&&!im?.naturalWidth)return;
  ctx.save();ctx.shadowColor='#30231888';ctx.shadowBlur=r*.075;ctx.shadowOffsetY=r*.04;
  ctx.drawImage(im,-r,-r,2*r,2*r);
  ctx.shadowColor='transparent';
  if(armoured())for(let i=0;i<6;i++)drawBand(r,i*Math.PI/3);
  if(wheel().id==='timber'){
    ctx.fillStyle='rgba(255,240,197,.49)';
    for(const a of [0,Math.PI]){ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r*.89,a-.28,a+.28);ctx.closePath();ctx.fill()}
    ctx.fillStyle='#795025';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+r*.15+'px system-ui';
    for(const side of [-1,1]){ctx.save();ctx.translate(side*r*.68,0);ctx.rotate(-angle);ctx.fillText('×2',0,0);ctx.restore()}
  }else if(id==='yarn'){
    ctx.save();ctx.translate(0,-r*.93);ctx.rotate(-angle);ctx.fillStyle='#e7fbfc';ctx.beginPath();ctx.arc(0,0,r*.16,0,Math.PI*2);ctx.fill();
    ctx.font='900 '+r*.19+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#21435e';ctx.fillText('×2',0,0);ctx.restore();
  }
  ctx.restore();
}
function drawAftermath(x,y,r){
  if(contactFx && !reducedMotion.matches){
    const {age,local,radius,strength,blocked}=contactFx;
    const t=Math.min(1,age/.18),a=angle+local;
    if(t<1){
      ctx.save();ctx.translate(x+r*radius*Math.cos(a),y+r*radius*Math.sin(a));
      ctx.rotate(a-Math.PI/2);ctx.globalAlpha=(1-t)*.82;
      ctx.strokeStyle=blocked?'#a9e8ff':'#fff1bd';ctx.lineCap='round';ctx.lineWidth=Math.max(1.5,r*.031*(1-t));
      for(let i=0;i<5;i++){
        const direction=.18+i*.69,inner=r*(.045+t*.17),outer=inner+r*.19*strength*(1-t);
        ctx.beginPath();ctx.moveTo(inner*Math.cos(direction),inner*Math.sin(direction));ctx.lineTo(outer*Math.cos(direction),outer*Math.sin(direction));ctx.stroke();
      }
      ctx.restore();
    }
  }
  if(!lastBreak)return;
  const f=lastBreak.age;
  ctx.save();ctx.translate(x,y);
  if(f<.38&&!reducedMotion.matches){
    ctx.strokeStyle='rgba(255,242,183,'+(.55*(1-f/.38))+')';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,r*(.4+f*2.6),0,Math.PI*2);ctx.stroke();
  }
  if(lastBreak.boss){
    ctx.globalAlpha=Math.max(0,Math.min(1,(1.07-f)*3));ctx.textAlign='center';ctx.font='900 '+Math.max(15,r*.25)+'px system-ui';
    ctx.lineWidth=3;ctx.strokeStyle='#582926';ctx.fillStyle='#ffe084';ctx.strokeText('Boss cleared',0,-r*.97);ctx.fillText('Boss cleared',0,-r*.97);
  }
  ctx.restore();
}
const scarCanvas=document.createElement('canvas');
scarCanvas.width=scarCanvas.height=360;
const scarCtx=scarCanvas.getContext('2d');
let fractureSites=[],damageRevision=0,paintedRevision=-1,paintedFace='';
function recordFracture(a){
  // Repeated blows at one spot widen the same fault; spread-out hits start new ones.
  const old=fractureSites.find(mark=>angleGap(mark.a,a)<.38);
  if(old)old.hits++;
  else if(fractureSites.length<12)fractureSites.push({a,hits:1});
  damageRevision++;
}
function damagedFace(id){
  const original=images[id];
  if(!original?.naturalWidth||!fractureSites.length)return original;
  if(paintedRevision===damageRevision&&paintedFace===id)return scarCanvas;
  paintedRevision=damageRevision;paintedFace=id;
  const g=scarCtx,size=scarCanvas.width,half=size/2;
  g.clearRect(0,0,size,size);g.drawImage(original,0,0,size,size);
  const wear=Math.min(1,Math.max(0,1-hp/maxHP));
  const soft=id==='yarn'||id==='straw';
  const seam={timber:'#34190e',iron:'#18212e',prism:'#392357',slate:'#203137',straw:'#704a20',yarn:'#102f4e'}[id];
  const lip={timber:'#ffd185',iron:'#c5dfef',prism:'#dec0ff',slate:'#cbd6ba',straw:'#ffde87',yarn:'#98d8ec'}[id];
  for(const [i,mark] of fractureSites.entries()){
    const depth=.14+.49*wear+.038*Math.min(4,mark.hits);
    const sign=i%2?1:-1;
    g.save();g.translate(half,half);g.scale(half,half);g.rotate(mark.a);
    // Work from the rim inward, with a fork and a fine highlight on the torn edge.
    const path=new Path2D();path.moveTo(.95,0);path.lineTo(.94-depth*.32,sign*.039);
    path.lineTo(.94-depth*.47,-sign*.02);path.lineTo(.94-depth*.72,sign*.056);
    path.lineTo(.94-depth,sign*.017);
    if(wear>.27){path.moveTo(.94-depth*.47,-sign*.02);path.lineTo(.91-depth*.53,-sign*.086);path.lineTo(.91-depth*.76,-sign*.13)}
    g.globalCompositeOperation='source-atop';g.lineJoin='round';g.strokeStyle=seam;g.lineWidth=.032+.032*wear;g.stroke(path);
    g.translate(0,-.012);g.strokeStyle=lip;g.lineWidth=.009+.006*wear;g.stroke(path);g.translate(0,.012);
    if(soft){
      for(let k=0;k<3;k++){g.beginPath();g.moveTo(.88-depth*.42,.02*k);g.quadraticCurveTo(.90-depth*.28,-.10,.96,-.05+.025*k);g.stroke()}
    }
    if(wear>.24){
      const bite=.035+.115*wear+.012*Math.min(mark.hits,4);
      g.globalCompositeOperation='destination-out';g.beginPath();g.moveTo(1.08,-bite*.78);
      g.lineTo(.91-bite*.34,-bite*.52);g.lineTo(.91-bite,.007);
      g.lineTo(.94-bite*.3,bite*.43);g.lineTo(1.07,bite*.85);g.closePath();g.fill();
    }
    g.restore();
  }
  return scarCanvas;
}
