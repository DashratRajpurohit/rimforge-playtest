function readyPose(arena){
  const feed=readySince<0?0:Math.max(0,1-(wheelTime-readySince)/.122);
  const lift=feed*feed*(3-2*feed);
  return {x:lift*.5,y:arena.ready+lift*(arena.floor-arena.ready)-.09*Math.sin(feed*Math.PI),rot:lift*1.42};
}
function makeShot(p,arena){
  const start=readyPose(arena),blade=p.f==='blade';
  const distance=start.y-1.39;
  const duration=(blade?.207:.155)*Math.min(1.23,Math.max(1,Math.sqrt(distance/1.65)));
  return {p,start,duration,age:0,bend:blade?.21:.025,spin:blade?-1.14:.075,arc:true};
}
function flightPose(active,age=active.age){
  if(active.redirect){
    const d=active.redirect,t=Math.min(1,Math.max(0,(age-d.at)/d.duration)),u=1-t,a=angle+d.to;
    const endRot=a-Math.PI/2,turn=Math.atan2(Math.sin(endRot-d.rot),Math.cos(endRot-d.rot));
    return {x:u*u*d.x+2*u*t*d.cx+t*t*1.44*Math.cos(a),y:u*u*d.y+2*u*t*d.cy+t*t*1.44*Math.sin(a),rot:d.rot+turn*t};
  }
  const t=Math.min(1,age/active.duration), rest=1-t;
  // Constant downward acceleration in screen space. The launch velocity meets the rim on time.
  const fall=.5*gravity*active.duration**2;
  if(active.arc){
    const sweep=Math.min(1,t/.8), curve=Math.sin(Math.PI*sweep);
    const gentle=typeof s!=='undefined'&&(s.gentle||reducedMotion.matches);
    const tilt=active.spin*curve*curve*(gentle?.19:1);
    return {x:active.start.x*rest**3+active.bend*curve*curve*(gentle?.25:1),
      y:active.start.y+(1.39-active.start.y-fall)*t+fall*t*t,
      rot:active.start.rot*rest**3+tilt};
  }
  return {x:active.start.x*rest+4*active.bend*t*rest,
    y:active.start.y+(1.39-active.start.y-fall)*t+fall*t*t,
    rot:active.start.rot*rest*rest+active.spin*Math.sin(Math.PI*2*t)*rest};
}
function embeddedPose(item){
  const a=item.a+angle, age=Math.max(0,wheelTime-item.time);
  const wobble=reducedMotion.matches||s.gentle?0:.175*Math.exp(-age*14)*Math.sin(age*58);
  const reach=1.355+.085*Math.exp(-age*18)*Math.cos(age*37);
  return {x:Math.cos(a)*reach,y:Math.sin(a)*reach,rot:a-Math.PI/2+wobble};
}
function inWheelSpace(x,y,rot){
  const c=Math.cos(rot),sn=Math.sin(rot);return {x:c*x+sn*y,y:-sn*x+c*y};
}
function tipAt(p){
  return {x:p.x+.49*Math.sin(p.rot),y:p.y-.49*Math.cos(p.rot)};
}
function sweptObstacle(start,end,prevTime){
  // A shattered seal briefly opens the lane. The remaining metal guards still block it.
  if(!shot.hot&&trait(shot.p)!=='Pierce'&&stunFactor(wheelTime)===1)for(const item of stuck){
    const c=Math.cos(item.a),sn=Math.sin(item.a),width=mode().block*(item.p.f==='arrow'?.59:.83);
    if(segmentDistance2(start.x,start.y,end.x,end.y,c, sn,1.83*c,1.83*sn)<width*width)return {a:item.a,kind:'handle'};
  }
  for(const guard of guards){
    const a=guardAngle(guard,(wheelTime+prevTime)/2);
    const ax=Math.cos(a-guard.half),ay=Math.sin(a-guard.half),bx=Math.cos(a+guard.half),by=Math.sin(a+guard.half);
    if(segmentDistance2(start.x,start.y,end.x,end.y,ax,ay,bx,by)<.106**2)return {a,kind:'guard',guard};
  }
  return null;
}
function openRicochet(local){
  for(let i=1;i<=30;i++){
    const a=local+i*.205;
    if(!stuck.some(k=>angleGap(k.a,a)<mode().block*1.1) &&
       !guards.some(g=>angleGap(guardAngle(g,wheelTime),a)<g.half+.14))return a;
  }
  return null;
}
function stepShot(dt,previousAngle){
  if(!shot)return;
  const old=flightPose(shot),oldTip=tipAt(old);
  shot.age+=dt;
  const pose=flightPose(shot),tip=tipAt(pose);
  if(shot.redirect){
    if(shot.age>=shot.redirect.at+shot.redirect.duration)impact(pose,tip,null);
    return;
  }
  if(!shot.crossed && oldTip.y>=1.63 && tip.y<=1.63){
    shot.crossed=true;
    if(beetleActive()&&Math.abs(tip.x-beetleX())<.34){beetleHit=true;shot.bugBonus=2;showNumber('+2','#ffd785',tip.x,1.62);effects('bug')}
  }
  if(Math.min(oldTip.y,tip.y)>1.93)return;
  const start=inWheelSpace(oldTip.x,oldTip.y,previousAngle),end=inWheelSpace(tip.x,tip.y,angle);
  const obstacle=sweptObstacle(start,end,wheelTime-dt);
  const skill=trait(shot.p);
  if(obstacle?.guard?.seal){
    shatterSeal(obstacle.guard);shot.stunned=true;impact(pose,tip,null);return;
  }
  if(obstacle && skill==='Ricochet'){
    const from=Math.atan2(tip.y,tip.x)-angle,to=openRicochet(from);
    if(to!==null){
      const mid=angle+(from+to)/2;
      shot.redirect={at:shot.age,duration:.10+Math.min(.11,(to-from)*.075),to,x:pose.x,y:pose.y,rot:pose.rot,cx:2.13*Math.cos(mid),cy:2.13*Math.sin(mid)};
      emitChips(tip.x,tip.y,from+angle,'iron',4,1.3);effects('deflect');return;
    }
  }
  if(obstacle){
    impact(pose,tip,obstacle);return;
  }
  if(Math.hypot(tip.x,tip.y)<=.956 || shot.age>=shot.duration)impact(pose,tip,null);
}
function returnWeapon(p,pose,local=null){
  returns.push({p,age:local===null?0:-.055,duration:.44,x:pose.x,y:pose.y,rot:pose.rot,local,
    side:pose.x<-.05?-1:1});
}
function returningPose(item){
  const t=Math.min(1,Math.max(0,item.age/item.duration)),u=1-t,count=Math.min(10,queue.length);
  const rack=count?rackPose(count-1,count):{x:0,y:arena.ready,rot:0};
  return {x:u*u*item.x+2*t*u*(item.x+(item.side||1)*1.48)+t*t*rack.x,
    y:u*u*item.y+2*t*u*(item.y-.81)+t*t*rack.y,rot:item.rot*u+rack.rot*t+(reducedMotion.matches?0:Math.sin(Math.PI*t)*1.4)};
}
function rackPose(i,count){
  return {x:(i-(count-1)/2)*.53,y:arena.floor+(.012+.011*Math.sin((i+1)*1.9))*arena.height/arena.r,
    rot:Math.PI*(.46+.10*Math.sin((i+1)*2.3))};
}
function stepReturns(dt){
  for(let i=returns.length-1;i>=0;i--){
    const item=returns[i];
    if(item.age<0 && !won){
      const a=angle+item.local;item.x=1.39*Math.cos(a);item.y=1.39*Math.sin(a);item.rot=a-Math.PI/2;
    }
    item.age+=dt;
    if(item.age>=item.duration){
      returns.splice(i,1);queue.push(item.p);lossDelay=0;hud();checkpoint();
      if(buffered && !won && !shot){buffered=false;fire()}
    }
  }
}
function drawFlight(active,x,y,r){
  const pose=flightPose(active);
  if(!reducedMotion.matches&&!s.gentle){
    ctx.save();ctx.translate(x,y);ctx.scale(r,r);ctx.lineCap='round';
    const blade=active.p.f==='blade';
    const edge=blade?.39:-.34, color=active.hot?'#ff982a':blade?'#ffefb3':'#89f5ff';
    for(let i=0;i<9;i++){
      const trailAt=k=>flightPose(active,Math.max(active.redirect?.at||0,active.age-k*.008));
      const a=trailAt(i+1),b=trailAt(i);
      const u=(9-i)/9;
      for(const [width,stroke,opacity] of [[active.hot?.23:.115,color,.56],[.035,'#fffef2',.94]]){
        ctx.globalAlpha=u*opacity;ctx.strokeStyle=stroke;ctx.lineWidth=u*width;
        ctx.beginPath();ctx.moveTo(a.x+edge*Math.sin(a.rot),a.y-edge*Math.cos(a.rot));ctx.lineTo(b.x+edge*Math.sin(b.rot),b.y-edge*Math.cos(b.rot));ctx.stroke();
      }
    }ctx.restore();
  }
  drawItem(active.p,x+r*pose.x,y+r*pose.y,r,pose.rot);
}
