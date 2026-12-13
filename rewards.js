function renderRunTally(){
  const portal=window.gamePortal, amount=s.volleyCoins||0, stage=s.stage;
  const drops=s.runDrops||[];
  const gearCount=drops.reduce((n,d)=>n+d.count,0);
  const mergeCount=resolveStash(s.reserve).steps.length;
  const stashStatus=mergeCount?mergeCount+' stash '+(mergeCount===1?'merge':'merges')+' ready':'Waiting for a matching weapon';
  const icons=[];
  for(const piece of drops){
    for(let i=0;i<piece.count && icons.length<12;i++)icons.push(
      '<span class="loot-piece" title="'+title(piece)+'">'+img(piece)+'<b>'+power(piece)+'</b></span>');
  }
  function tray(label,icons,total,offset){
    return '<section class="loot-tray"><h2>'+label+'</h2><div class="loot-bed">'+icons.slice(0,12).map((icon,i)=>
      '<i aria-hidden="true" style="--delay:'+Math.min(1.28,.09*i+offset)+'s;--tilt:'+((i*23)%35-17)+'deg">'+icon+'</i>'
    ).join('')+'</div><b>'+total+'</b></section>';
  }
  const first=s.firstClearedStage;
  const progress=first?(first===s.stage-1?'Stage '+first+' cleared':'Stages '+first+'–'+(s.stage-1)+' cleared'):'Run rewards banked';
  panel.innerHTML='<div class="run-result"><h1>Quiver empty</h1><p>'+progress+'</p><p>Best streak this run · '+(s.runChain||0)+'  /  Record · '+(s.bestChain||0)+'</p><div class="loot-pair">'+
    tray('Run loot',icons,gearCount+' earned · '+stashStatus,0)+tray('Purse',Array(Math.min(s.volleyCoins||0,12)).fill('🪙'),(s.volleyCoins||0)+' coins',.06)+
    '</div><div class="actions">'+button('toBoard','Open arsenal','go')+
    (s.tickets&&amount?button('bonusRun','Double coins · 1 ticket'):
      portal&&amount?button('watchAd','Watch ad · +'+amount+' coins'):'')+'</div>'+
    (portal&&!s.tickets&&amount?'<p id="adStatus" role="status"></p>':'')+'</div>';
  function close(double){
    if(s.phase!=='tally')return;
    if(double && s.volleyCoins && s.tickets){s.coins+=s.volleyCoins;s.volleyCoins=0;s.tickets--;effects('collect')}
    s.phase='board';save();sync();
  }
  act('toBoard',()=>close(false));
  if(el('bonusRun'))act('bonusRun',()=>close(true));
  if(el('watchAd')){
    const watch=el('watchAd'), status=el('adStatus');
    updateAdOffer();
    watch.onclick=()=>{
      if(s.phase!=='tally'||portal.pending||!portal.hasRewarded)return;
      status.textContent='Requesting ad… You can still open the arsenal.';
      portal.showRewarded(()=>{
        // Bank immediately. Closing or reloading between reward and close cannot pay twice.
        s.coins+=amount;
        if(s.phase==='tally' && s.stage===stage){s.volleyCoins=0;s.phase='board'}
        save();
      },result=>{
        if(!watch.isConnected)return;
        if(result==='earned'){sync();effects('collect');return}
        status.textContent=result==='unavailable'?'No ad available. Your earned coins are safe.':'Ad closed. You kept your earned coins.';
      });
    };
  }
  el('toBoard').focus({preventScroll:true});
}
function updateAdOffer(){
  const watch=document.getElementById('watchAd');
  if(!watch)return;
  watch.hidden=!window.gamePortal.hasRewarded;
  watch.disabled=window.gamePortal.pending;
}
document.addEventListener('portalofferchange',updateAdOffer);
// Inventory has already been settled. This animation only presents new results.
function fullStashMotion(){
  return s.fullStashMotion ?? !reducedMotion.matches;
}
let stashPlayback=null;
function playStashAnimation(board){
  const replay=s.stashReplay, records=replay.records??=batchPreviews(replay.steps,[]);
  const dock=board.querySelector('#stash'), pouch=dock.querySelector('.pouch');
  const feed=document.createElement('aside');
  feed.className='stash-feed';
  feed.dataset.motion=fullStashMotion()?'full':'gentle';
  feed.setAttribute('aria-label','Stash activity');
  board.querySelector('.arsenal-feedback').prepend(feed);
  let timers=[], arrival=null, closeDiscovery=null, waitingForDiscovery=false;
  function clearStep(){
    timers.forEach(clearTimeout);timers=[];
    arrival?.remove();arrival=null;
    dock.classList.remove('receiving');
  }
  function later(fn,ms){timers.push(setTimeout(fn,ms))}
  function receive(result){
    arrival=document.createElement('span');
    arrival.className='stash-arrival';arrival.setAttribute('aria-hidden','true');
    arrival.innerHTML=img(result)+'<b>'+power(result)+'</b>';pouch.append(arrival);dock.classList.add('receiving');
  }
  function showPair(result){
    const input={f:result.f,t:result.t-1};
    feed.innerHTML='<div class="stash-strip"><header><b>Stash merge</b><span>'+replay.index+' / '+replay.steps.length+'</span></header>'+
      '<div class="stash-track" aria-hidden="true"><span class="pair-left">'+weaponCard(input)+'</span><span class="pair-right">'+weaponCard(input)+'</span>'+
      '<span class="pair-result">'+weaponCard(result)+'</span></div><p role="status">'+mergeResult(result)+'</p></div>';
    const track=feed.querySelector('.stash-track');
    const a=track.getBoundingClientRect(), b=pouch.getBoundingClientRect();
    track.style.setProperty('--bank-x',(b.left+b.width/2-a.left-a.width/2)+'px');
    track.style.setProperty('--bank-y',(b.top+b.height/2-a.top-a.height/2)+'px');
    later(()=>{track.classList.add('combined');effects('merge')},420);
    later(()=>{track.classList.add('banked');receive(result)},1110);
    later(step,1370);
  }
  function showBatchBest(piece){
    const next=upgraded(piece);
    function design(label,item){
      return '<div class="record-design"><small>'+label+'</small>'+weaponCard(item)+'<strong>'+title(item)+'</strong></div>';
    }
    feed.innerHTML='<div class="stash-strip stash-record"><header><b>Top merge</b></header>'+
      '<div class="record-pair" role="group" aria-label="'+title(piece)+', power '+power(piece)+'. Next: '+title(next)+', power '+power(next)+'">'+
      design('Forged',piece)+'<i aria-hidden="true">→</i>'+design('Next tier',next)+'</div></div>';
    effects('collect');
    later(()=>feed.querySelector('.record-pair')?.classList.add('peek'),550);
    later(step,3300);
  }
  function presentRecord(){
    const index=replay.revealed||0, piece=records[index];
    replay.revealed=index+1;save();
    if(piece.batchBest){showBatchBest(piece);return}
    closeDiscovery=showWeaponDiscovery(board,piece,()=>{
      closeDiscovery=null;
      if(waitingForDiscovery)step();
    });
  }
  function showManualUnlock(){
    if(!closeDiscovery && !document.hidden && records[replay.revealed||0]?.manual)presentRecord();
  }
  function step(){
    clearStep();
    if(document.hidden)return;
    showManualUnlock();
    waitingForDiscovery=!!closeDiscovery;
    if(waitingForDiscovery)return;
    // Claim each animation when it starts so a reload cannot play it twice.
    if(replay.index<replay.steps.length){
      const result=replay.steps[replay.index++];save();showPair(result);return;
    }
    if((replay.revealed||0)<records.length){
      feed.replaceChildren();
      presentRecord();waitingForDiscovery=!!closeDiscovery;return;
    }
    stashPlayback.stop();
    delete s.stashReplay;save();
  }
  stashPlayback={showManualUnlock,stop(){
    clearStep();closeDiscovery?.();feed.remove();document.removeEventListener('visibilitychange',step);stashPlayback=null;
  }};
  document.addEventListener('visibilitychange',step);step();
}

function showWeaponDiscovery(board,piece,onDismiss){
  const previous={f:piece.f,t:piece.t-1}, next=upgraded(piece);
  const family=piece.f==='blade'?'knife':'arrow';
  const dialog=document.createElement('dialog');
  dialog.className='weapon-discovery';
  dialog.dataset.family=family;
  dialog.dataset.motion=fullStashMotion() && !reducedMotion.matches?'full':'gentle';
  dialog.setAttribute('aria-labelledby','discovery-name');
  dialog.setAttribute('aria-describedby','discovery-family discovery-power');
  const sparks=Array.from({length:24},(_,i)=>'<i style="--angle:'+(15*i)+'deg;--reach:'+(39+(i*7)%29)+'%;--delay:'+(i%4)*28+'ms"></i>').join('');
  dialog.innerHTML='<div class="discovery-scene">'+
    '<div class="discovery-family" id="discovery-family">New '+family+' unlocked</div>'+
    '<div class="discovery-stage" aria-hidden="true"><div class="discovery-rays"></div><div class="discovery-medal"></div>'+
    '<div class="discovery-ring"></div><div class="discovery-sparks">'+sparks+'</div>'+
    '<div class="discovery-input from-left">'+img(previous)+'</div><div class="discovery-input from-right">'+img(previous)+'</div>'+
    '<div class="discovery-weapon">'+img(piece)+'</div><div class="discovery-glints"><i></i><i></i><i></i></div></div>'+
    '<div class="discovery-caption"><h2 id="discovery-name">'+title(piece)+'</h2>'+
    '<div class="discovery-power" id="discovery-power"><span>'+power(previous)+' + '+power(previous)+'</span><i aria-hidden="true">→</i><strong>'+power(piece)+' power</strong></div>'+
    '<div class="discovery-next">'+img(next)+'<span>Next · '+title(next)+' · '+power(next)+'</span></div></div>'+
    '<button class="discovery-continue" type="button">Continue</button></div>';
  board.after(dialog);
  const button=dialog.querySelector('button');
  let lifetime, cue;
  function dispose(){
    clearTimeout(lifetime);clearTimeout(cue);
    document.removeEventListener('visibilitychange',schedule);
    dialog.close();dialog.remove();
  }
  function finish(){dispose();onDismiss()}
  function schedule(){
    clearTimeout(lifetime);
    if(document.hidden){clearTimeout(cue);return}
    lifetime=setTimeout(finish,3600);
  }
  button.onclick=finish;
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish()});
  dialog.showModal();
  cue=setTimeout(()=>effects('discovery',undefined,piece.f),dialog.dataset.motion==='full'?390:0);
  document.addEventListener('visibilitychange',schedule);schedule();
  return dispose;
}
let landing=null;
function coinUpgradeText(piece,cost){
  return (power(piece)/2)+' → '+power(piece)+' power · '+cost+(cost===1?' coin spent':' coins spent');
}
function landGear(){
  if(!landing)return;
  const {slot,merged,paid}=landing, tile=slot===STASH?el('stash'):panel.querySelector('[data-slot="'+slot+'"]');
  if(!tile)return;
  landing=null;
  if(merged)el('tip').textContent='Upgraded · '+mergeResult(merged);
  if(paid!=null){
    const piece=weaponAt(slot);
    el('tip').textContent=title(piece)+' · '+coinUpgradeText(piece,paid);
  }
  if(reducedMotion.matches)return;
  const icon=tile.querySelector('img');
  if(icon)icon.animate([{transform:'translateY(-15px) rotate(18deg) scale(1.24)'},{transform:'rotate(37deg) scale(.94)',offset:.65},{transform:'rotate(32deg)'}],{duration:390,easing:'ease-out'});

}
document.addEventListener('animationend',event=>{
  if(event.animationName==='loot-arrive' && s.phase==='tally' && event.target.matches('i:nth-child(3n+1)'))effects('tally');
});
