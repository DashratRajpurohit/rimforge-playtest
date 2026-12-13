// World coordinates are measured from the wheel centre, in wheel radii, with +y down.
const TAU=Math.PI*2, gravity=13.5, fixedStep=1/120;
const looseBodies=[], motes=[];
function arenaGeometry(w=surface.clientWidth,h=surface.clientHeight){
  const sideHud=h<=670 && w>=h*1.2;
  const radius=Math.max(1,Math.min(h*(!sideHud&&h<690?.114:.125),w*.223));
  // Keep the uppermost embedded handle below the centre HUD on shorter screens.
  const y=sideHud?h*.375:Math.min(h*.422,Math.max(h*.385,Math.min(141,h*.21)+radius*1.86));
  const launcher=h*(sideHud?.795:h<690?.765:.786);
  return {x:w*.5,y,r:radius,height:h,ready:(launcher-y)/radius,floor:(h*.945-y)/radius,wall:w*.5/radius};
}
function pointDistance2(x,y,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay;
  const u=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
  return (x-ax-u*dx)**2+(y-ay-u*dy)**2;
}
function segmentDistance2(ax,ay,bx,by,cx,cy,dx,dy){
  const ux=bx-ax,uy=by-ay,vx=dx-cx,vy=dy-cy,d=ux*vy-uy*vx;
  if(Math.abs(d)>1e-8){
    const t=((cx-ax)*vy-(cy-ay)*vx)/d, u=((cx-ax)*uy-(cy-ay)*ux)/d;
    if(t>=0&&t<=1&&u>=0&&u<=1)return 0;
  }
  return Math.min(pointDistance2(ax,ay,cx,cy,dx,dy),pointDistance2(bx,by,cx,cy,dx,dy),
    pointDistance2(cx,cy,ax,ay,bx,by),pointDistance2(dx,dy,ax,ay,bx,by));
}
function body(kind,x,y,rot,vx,vy,spin,shape,mass,life){
  const radius=Math.max(...shape.map(([px,py])=>Math.hypot(px,py)));
  const b={kind,x,y,rot,vx,vy,spin,shape,radius,im:1/mass,ii:2/(mass*radius*radius),age:0,life,
    points:shape.map(()=>[0,0])};
  if(looseBodies.length>=64)looseBodies.shift();
  looseBodies.push(b);return b;
}
function looseWeapon(p,x,y,rot,vx,vy,spin){
  const width=p.f==='blade'?.12:.065;
  const b=body('weapon',x,y,rot,vx,vy,spin,[[0,-.49],[width,-.12],[width*.68,.48],[-width*.68,.48],[-width,-.12]],p.f==='blade'?.44:.29,2.35);
  b.p=p;return b;
}
function detachWeapon(item,omega,kick){
  const pose=embeddedPose(item);
  looseWeapon(item.p,pose.x,pose.y,pose.rot,-omega*pose.y+pose.x*kick,omega*pose.x+pose.y*kick-.93*kick,omega+2.9*Math.sin(pose.rot+.8));
}
function worldPoints(b){
  const c=Math.cos(b.rot),sine=Math.sin(b.rot);
  for(let i=0;i<b.shape.length;i++){
    const [x,y]=b.shape[i], p=b.points[i];
    p[0]=b.x+c*x-sine*y;p[1]=b.y+sine*x+c*y;
  }
}
function impulse(a,b,x,y,nx,ny,bounce){
  const ax=x-a.x,ay=y-a.y,bx=b?x-b.x:0,by=b?y-b.y:0;
  const vx=a.vx-a.spin*ay-(b?b.vx-b.spin*by:0),vy=a.vy+a.spin*ax-(b?b.vy+b.spin*bx:0);
  const speed=vx*nx+vy*ny;
  if(speed>=0)return;
  const ma=a.im+(b?b.im:0),ra=ax*ny-ay*nx,rb=bx*ny-by*nx;
  const normal=-(1+(speed<-.75?bounce:0))*speed/(ma+ra*ra*a.ii+(b?rb*rb*b.ii:0));
  const ta=ax*nx+ay*ny,tb=bx*nx+by*ny;
  const tangent=Math.max(-normal*.48,Math.min(normal*.48,(vx*ny-vy*nx)/(ma+ta*ta*a.ii+(b?tb*tb*b.ii:0))));
  const ix=normal*nx-tangent*ny,iy=normal*ny+tangent*nx;
  a.vx+=ix*a.im;a.vy+=iy*a.im;a.spin+=(ax*iy-ay*ix)*a.ii;
  if(b){b.vx-=ix*b.im;b.vy-=iy*b.im;b.spin-=(bx*iy-by*ix)*b.ii}
}
function boundary(b,arena){
  let bottom=b.points[0],left=bottom,right=bottom;
  for(const p of b.points){if(p[1]>bottom[1])bottom=p;if(p[0]<left[0])left=p;if(p[0]>right[0])right=p}
  if(bottom[1]>arena.floor){
    if(b.landingCue && b.vy>2){effects('land',b.landingCue);b.landingCue=null}
    impulse(b,null,bottom[0],bottom[1],0,-1,b.bounce??.33);
    b.y-=bottom[1]-arena.floor;b.vx*=.991;b.spin*=.985;
  }
  if(left[0]<-arena.wall){impulse(b,null,...left,1,0,.36);b.x+=-arena.wall-left[0]}
  else if(right[0]>arena.wall){impulse(b,null,...right,-1,0,.36);b.x-=right[0]-arena.wall}
}
// Separating axes use convex collision hulls. The rendered crack edges can be jagged.
function collideBodies(a,b){
  const dx=a.x-b.x,dy=a.y-b.y;
  if(dx*dx+dy*dy>=(a.radius+b.radius)**2)return;
  let overlap=Infinity,nx=0,ny=0;
  for(const points of [a.points,b.points]){
    for(let i=0;i<points.length;i++){
      const p=points[i],q=points[(i+1)%points.length],ex=q[1]-p[1],ey=p[0]-q[0],len=Math.hypot(ex,ey);
      if(!len)continue;
      const ux=ex/len,uy=ey/len;
      let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
      for(const [x,y] of a.points){const v=x*ux+y*uy;amin=Math.min(amin,v);amax=Math.max(amax,v)}
      for(const [x,y] of b.points){const v=x*ux+y*uy;bmin=Math.min(bmin,v);bmax=Math.max(bmax,v)}
      const depth=Math.min(amax,bmax)-Math.max(amin,bmin);
      if(depth<=0)return;
      if(depth<overlap){overlap=depth;const sign=dx*ux+dy*uy<0?-1:1;nx=sign*ux;ny=sign*uy}
    }
  }
  let pa=a.points[0],pb=b.points[0];
  for(const p of a.points)if(p[0]*nx+p[1]*ny<pa[0]*nx+pa[1]*ny)pa=p;
  for(const p of b.points)if(p[0]*nx+p[1]*ny>pb[0]*nx+pb[1]*ny)pb=p;
  impulse(a,b,(pa[0]+pb[0])/2,(pa[1]+pb[1])/2,nx,ny,.19);
  const correction=Math.max(0,overlap-.008)*.65/(a.im+b.im);
  a.x+=nx*correction*a.im;a.y+=ny*correction*a.im;b.x-=nx*correction*b.im;b.y-=ny*correction*b.im;
  worldPoints(a);worldPoints(b);
}
function stepLoose(dt,arena){
  for(let i=looseBodies.length-1;i>=0;i--){
    const b=looseBodies[i];b.age+=dt;
    if(b.age>b.life){looseBodies.splice(i,1);continue}
    b.vy+=gravity*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.rot+=b.spin*dt;worldPoints(b);
  }
  for(let i=0;i<looseBodies.length;i++){
    const a=looseBodies[i];
    for(let j=0;j<i;j++){const b=looseBodies[j];if(Math.min(a.age,b.age)>.055)collideBodies(a,b)}
  }
  for(const b of looseBodies)boundary(b,arena);
  for(let i=motes.length-1;i>=0;i--){
    const m=motes[i];m.age+=dt;
    if(m.age>m.life){motes.splice(i,1);continue}
    m.vy+=dt*(m.spark?6.5:gravity);m.x+=m.vx*dt;m.y+=m.vy*dt;m.rot+=m.spin*dt;
    if(m.y>=arena.floor){m.y=arena.floor;m.vy=-Math.abs(m.vy)*.25;m.vx*=.74;m.spin*=.6}
  }
}
const debrisColors={timber:['#855134','#edbf78'],iron:['#c2d9de','#ffcf6c'],slate:['#808d90','#d7dbbf'],prism:['#b28bdd','#fff0ba'],straw:['#cb9649','#f5de88'],yarn:['#5b98b4','#a9e1ec']};
const fractureMaterial={
  timber:{count:4,ejection:2.1,mass:1.2,bounce:.26},iron:{count:4,ejection:1.35,mass:2.6,bounce:.21},
  slate:{count:5,ejection:1.85,mass:1.8,bounce:.18},prism:{count:6,ejection:2.6,mass:.95,bounce:.39},
  straw:{count:6,ejection:2.18,mass:.52,bounce:.08},yarn:{count:3,ejection:1.48,mass:.6,bounce:.42}
};
function emitChips(x,y,dir,material,count,energy){
  if(reducedMotion.matches)return;
  const colors=debrisColors[material]||debrisColors.timber;
  for(let i=0;i<count;i++){
    const a=dir+(Math.random()-.5)*2.25, speed=energy*(.55+Math.random()*1.3),spark=(material==='iron'||material==='prism')&&i%2===0;
    if(motes.length>=72)motes.shift();
    motes.push({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed-1,age:0,life:spark?.24+Math.random()*.17:.48+Math.random()*.27,
      rot:a,spin:(Math.random()-.5)*12,size:.019+Math.random()*.028,spark,color:colors[i%2]});
  }
}
function splitWheel(local,omega){
  const material=faceId(),props=fractureMaterial[material],count=props.count;
  const tex=document.createElement('canvas');tex.width=tex.height=320;
  const g=tex.getContext('2d'),im=damagedFace(material);
  if(im instanceof HTMLCanvasElement || im?.naturalWidth)g.drawImage(im,0,0,320,320);
  g.save();g.translate(160,160);drawWheelTrim(g,160);
  if(bossAt(s.stage))guardianFace(g,160,wheel(),angle);
  g.restore();
  // Prefer an accumulated fault near each split. Neighbouring pieces share the
  // same interior seam, so the textured pieces tile the original face at release.
  const edges=Array.from({length:count},(_,i)=>{
    const ideal=local+i*TAU/count;
    let offset=.16*Math.sin(i*2.7+s.stage),nearest=.30;
    for(const mark of fractureSites){
      const delta=Math.atan2(Math.sin(mark.a-ideal),Math.cos(mark.a-ideal));
      if(Math.abs(delta)<nearest){offset=delta;nearest=Math.abs(delta)}
    }
    return ideal+offset;
  });
  const hub=[.23*Math.cos(local+.8),.23*Math.sin(local+.8)];
  const seams=edges.map((a,i)=>{
    const kink=.17*Math.sin(i*3.67+s.stage*.7);
    return [[.40*Math.cos(a+kink),.40*Math.sin(a+kink)],[.70*Math.cos(a-kink*.54),.70*Math.sin(a-kink*.54)]];
  });
  for(let i=0;i<count;i++){
    const a=edges[i],end=i+1<count?edges[i+1]:edges[0]+TAU,mid=(a+end)/2;
    const cx=.59*Math.cos(mid),cy=.59*Math.sin(mid);
    const left=seams[i],right=seams[(i+1)%count];
    const path=new Path2D();path.moveTo(...hub);path.lineTo(...left[0]);path.lineTo(...left[1]);
    path.arc(0,0,1.015,a,end);path.lineTo(...right[1]);path.lineTo(...right[0]);path.closePath();
    const seam=new Path2D();seam.moveTo(.975*Math.cos(a),.975*Math.sin(a));seam.lineTo(...left[1]);seam.lineTo(...left[0]);
    seam.lineTo(...hub);seam.lineTo(...right[0]);seam.lineTo(...right[1]);seam.lineTo(.975*Math.cos(end),.975*Math.sin(end));
    const pts=[hub,...[a,mid,end].map(v=>[.96*Math.cos(v),.96*Math.sin(v)])].map(([x,y])=>[(x-cx)*.94,(y-cy)*.94]);
    const dir=angle+mid, wx=.59*Math.cos(dir),wy=.59*Math.sin(dir),push=props.ejection*(1+.3*Math.cos(mid-local));
    const b=body('shard',wx,wy,angle,-omega*wy+Math.cos(dir)*push,omega*wx+Math.sin(dir)*push-1.55,omega+2.6*Math.sin(mid-local+.7),pts,props.mass*(end-a),2.45);
    Object.assign(b,{tex,path,seam,cx,cy,grain:debrisColors[material][0],bounce:props.bounce,landingCue:i===0?material:null});
  }
  for(const guard of guards)releaseGuard(guard,omega);
  for(const item of stuck)detachWeapon(item,omega,1.44);
  stuck=[];emitChips(0,0,local+angle,material,12,3.1);
}
function releaseGuard(guard,omega){
    const a=angle+guardAngle(guard,wheelTime),x=Math.cos(a),y=Math.sin(a),h=guard.half;
    const part=body('guard',x,y,a,x*1.8-omega*y,y*1.8+omega*x-1,omega+2,[[-.06,-h],[.06,-h],[.06,h],[-.06,h]],.48,1.95);
    part.half=h;part.seal=guard.seal;
}
function drawLoose(x,y,r){
  ctx.save();ctx.translate(x,y);ctx.scale(r,r);
  for(const b of looseBodies){
    const clearance=arena.floor-b.y-b.radius;
    if(clearance<1){
      ctx.save();ctx.globalAlpha=.16*Math.max(0,1-Math.max(0,clearance))*Math.min(1,(b.life-b.age)/.33);
      ctx.fillStyle='#372a27';ctx.beginPath();ctx.ellipse(b.x,arena.floor+.008,b.radius*.8,.045,0,0,TAU);ctx.fill();ctx.restore();
    }
    ctx.save();ctx.translate(b.x,b.y);ctx.rotate(b.rot);ctx.globalAlpha=Math.max(0,Math.min(1,(b.life-b.age)/.33));
    if(b.kind==='weapon')drawItem(b.p,0,0,1,0);
    else if(b.kind==='plate'){ctx.translate(-.88,0);drawBand(1,0)}
    else if(b.kind==='guard'){ctx.translate(-1,0);drawGuard(1,0,b.half,b.seal)}
    else{
      ctx.translate(-b.cx,-b.cy);ctx.clip(b.path);ctx.drawImage(b.tex,-1,-1,2,2);
      ctx.strokeStyle=b.grain;ctx.lineWidth=.044;ctx.stroke(b.seam);
    }
    ctx.restore();
  }
  for(const m of motes){
    ctx.save();ctx.translate(m.x,m.y);ctx.rotate(m.spark?Math.atan2(m.vy,m.vx):m.rot);
    ctx.globalAlpha=Math.max(0,Math.min(1,(m.life-m.age)/.16));ctx.fillStyle=m.color;
    ctx.fillRect(-m.size,-m.size*.4,m.size*(m.spark?4:2),m.size*.8);ctx.restore();
  }
  ctx.restore();
}
