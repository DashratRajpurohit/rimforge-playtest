// Rewards stay in the saved reserve during a run. Resolve them together on Arsenal entry.
function resolveStash(pieces) {
  const singles = new Map();
  const steps = [];
  const grouped = [...pieces].sort((a,b) => a.f.localeCompare(b.f) || a.t-b.t);
  for (let piece of grouped) {
    let key = piece.f + ':' + piece.t;
    while (singles.delete(key)) {
      piece = upgraded(piece);
      steps.push(piece);
      key = piece.f + ':' + piece.t;
    }
    singles.set(key, piece);
  }
  const queue = [...singles.values()].sort((a,b) => b.t-a.t || a.f.localeCompare(b.f));
  return {queue,steps};
}

function settleStash() {
  const {queue,steps} = resolveStash(s.reserve);
  // The queue is strongest first. Only the final record for each family gets a reveal.
  const records=queue.filter(registerNewBest);
  if (!steps.length && !records.length && queue.every((piece,i) => piece === s.reserve[i])) return;
  s.reserve = queue;
  if (steps.length || records.length) queueStashPresentation(steps,records);
  save();
}

function registerNewBest(piece) {
  if (piece.t<=s.bestTiers[piece.f])return false;
  s.bestTiers[piece.f]=piece.t;
  return true;
}

function batchPreviews(steps,records) {
  const strongest=steps.reduce((best,piece)=>!best || piece.t>best.t ? piece : best,null);
  if(!strongest || records.some(piece=>matches(piece,strongest)))return records;
  return [{...strongest,batchBest:true},...records];
}

function queueStashPresentation(steps,records,manual=false) {
  const replay=s.stashReplay??={steps:[],index:0,records:[],revealed:0};
  replay.records??=batchPreviews(replay.steps,[]);
  replay.steps.push(...steps);
  if(manual){
    // A player's drop takes precedence over the rest of an automatic stash batch.
    replay.records.splice(replay.revealed||0,0,{...records[0],manual:true});
  } else replay.records.push(...batchPreviews(steps,records));
}

function matches(a,b) {
  return !!a && !!b && a.f === b.f && a.t === b.t;
}

function weaponCard(piece) {
  return '<span class="weapon-card" style="--c:'+palette[designTier(piece)]+'">'+img(piece)+'<b>'+power(piece)+'</b></span>';
}

const arsenalHint='Select a weapon and tap Upgrade, or drag it there.';
function renderArsenal() {
  const tiles=s.bag.map((_,i)=>'<button data-slot="'+i+'" class="tile" aria-pressed="false"></button>');
  const stashIcon='<span class="dock-icon pouch" aria-hidden="true"><span class="stash-item"></span></span>';
  const crossed = '<span class="dock-icon crossed" aria-hidden="true">'+img({f:'blade',t:0})+img({f:'blade',t:0})+'</span>';
  panel.innerHTML = '<div class="arsenal-shell"><div class="armory"><header class="armory-bar"><h1>Arsenal</h1><span id="equippedPower"></span><span id="arsenalCoins"></span></header>'+
    '<div class="grid">'+tiles.join('')+'</div><div class="arsenal-bottom"><div class="arsenal-feedback"><p id="tip" role="status">'+arsenalHint+'</p></div>'+
    '<nav class="dock" aria-label="Arsenal actions">'+button('stash',stashIcon+'<span id="stashCount"></span>')+
    button('battle',crossed+'<span>Rearm · '+s.stage+'</span>','go')+
    button('upgrade','<span id="upgradePrice" class="dock-icon upgrade-icon">Select gear</span><span>Upgrade</span>')+'</nav></div></div></div>';
  const board = panel.querySelector('.armory');
  el('upgrade').setAttribute('aria-label','Upgrade');
  el('upgrade').setAttribute('aria-describedby','tip');
  act('battle',fight);
  wireArsenal(board);
  refreshArsenal(board);
}

// Keep the dock, focus and in-progress stash animation in place during inventory changes.
function refreshArsenal(board) {
  settleStash();
  for (const tile of board.querySelectorAll('[data-slot]')) {
    const i=Number(tile.dataset.slot), p=s.bag[i], locked=i>=capacity();
    const label=locked?'Locked until level 25':p?title(p)+' power '+power(p):'Empty slot';
    if(tile.getAttribute('aria-label')===label)continue;
    tile.disabled=locked;
    tile.setAttribute('aria-label',label);
    tile.style.setProperty('--c',p?palette[designTier(p)]:'#868893');
    tile.innerHTML=locked?'<small>🔒 Lvl 25</small>':p?img(p)+'<b>'+power(p)+'</b>':'';
  }
  el('equippedPower').textContent='⚔ '+s.bag.reduce((sum,p)=>sum+(p?power(p):0),0);
  el('arsenalCoins').textContent='🪙 '+s.coins;
  const top=s.reserve[0], stash=el('stash');
  stash.setAttribute('aria-label',top?'Top stash weapon: '+title(top)+', power '+power(top):'Empty stash');
  stash.querySelector('.stash-item').innerHTML=top?img(top)+'<b>'+power(top)+'</b>':'—';
  el('stashCount').textContent='Stash · '+s.reserve.length;
  landGear();
  if (stashPlayback) stashPlayback.showManualUnlock();
  else if (s.stashReplay) playStashAnimation(board);
}

const STASH = 'stash';
const UPGRADE = 'upgrade';
// A one-tier upgrade costs one coin per point of the weapon's current power.
const upgradeCost = piece => power(piece);
function requiresMerge(piece) {
  return piece.t>=s.bestTiers[piece.f];
}
function mergeOnlyHint(piece) {
  const family=piece.f==='blade'?'knife':'arrow';
  return title(piece)+' is your highest-tier '+family+'. Merge two at power '+power(piece)+' to unlock '+title(upgraded(piece))+'.';
}
function weaponAt(source) {
  return source === STASH ? s.reserve[0] : s.bag[source];
}

function dropWeapon(source,destination) {
  if (source === destination || source == null || destination == null) return false;
  const item = weaponAt(source);
  if (!item || (source !== STASH && source >= capacity())) return false;
  if (destination === UPGRADE) {
    if(requiresMerge(item)){
      el('tip').textContent=mergeOnlyHint(item);
      return false;
    }
    const cost=upgradeCost(item);
    if (s.coins < cost) {
      el('tip').textContent='Upgrade costs '+cost+' coins. You have '+s.coins+' and need '+(cost-s.coins)+' more.';
      return false;
    }
    const result=upgraded(item);
    s.coins-=cost;
    if(source===STASH)s.reserve[0]=result;
    else s.bag[source]=result;
    landing={slot:source,paid:cost};
    recordUpgrade(result);
  } else if (destination === STASH) {
    if (s.bag.filter(Boolean).length <= 1) {
      el('tip').textContent = 'Keep one weapon equipped to rearm.';
      return false;
    }
    s.bag[source] = null;
    s.reserve.push(item);
  } else {
    if (destination >= capacity()) return false;
    const target = s.bag[destination];
    if (target && !matches(item,target)) {
      el('tip').textContent = 'That slot holds '+title(target)+'. Drop onto an identical weapon or an empty slot.';
      return false;
    }
    if (source === STASH) s.reserve.shift();
    else s.bag[source] = null;
    const result = target ? upgraded(item) : item;
    s.bag[destination] = result;
    landing = {slot:destination, merged:target ? result : null};
    if (target) recordUpgrade(result);
  }
  save();
  return true;
}

function recordUpgrade(result) {
  effects('merge');
  const name=title(result);
  if (!s.seen.includes(name)) s.seen.push(name);
  if(registerNewBest(result))queueStashPresentation([],[result],true);
}

function wireArsenal(board) {
  const tiles = [...board.querySelectorAll('[data-slot]')];
  const stash = el('stash'), tip = el('tip'), upgrade = el('upgrade'), price = el('upgradePrice');
  let selected=null, keyboardCarry=false, drag=null, ignoreClick=false;
  function address(element) {
    const node = element?.closest('[data-slot],#stash,#upgrade');
    if (!node || !board.contains(node)) return null;
    if(node===upgrade)return UPGRADE;
    return node === stash ? STASH : Number(node.dataset.slot);
  }
  function select(source) {
    const piece=source==null?null:weaponAt(source);
    selected=piece?source:null;
    const mergeOnly=piece && requiresMerge(piece);
    stash.setAttribute('aria-pressed',String(selected===STASH));
    price.textContent=mergeOnly?'Merge only':piece?'🪙 '+upgradeCost(piece):'Select gear';
    upgrade.classList.toggle('priced',!!piece);
    upgrade.classList.toggle('too-expensive',!!piece && (mergeOnly || s.coins<upgradeCost(piece)));
    tiles.forEach((tile,i) => {
      tile.classList.toggle('sel',i===selected);
      tile.setAttribute('aria-pressed',String(i===selected));
      tile.classList.toggle('match',i < capacity() && i !== source && matches(piece,s.bag[i]));
    });
    if (mergeOnly) tip.textContent=mergeOnlyHint(piece);
    else if (piece) tip.textContent=title(piece)+' · '+power(piece)+' → '+power(upgraded(piece))+' power for '+upgradeCost(piece)+' coins.'+
      (s.coins<upgradeCost(piece)?' You need '+(upgradeCost(piece)-s.coins)+' more.':' Tap Upgrade or drag it there.');
    else tip.textContent=arsenalHint;
  }
  function place(source,destination) {
    if(!dropWeapon(source,destination))return false;
    select(null);
    refreshArsenal(board);
    return true;
  }
  function activateUpgrade() {
    keyboardCarry=false;
    if(selected==null){tip.textContent=arsenalHint;return}
    place(selected,UPGRADE);
  }
  act('upgrade',activateUpgrade);
  upgrade.addEventListener('pointerup',event=>{
    if(event.isPrimary && event.pointerType==='touch' &&
       upgrade.contains(document.elementFromPoint(event.clientX,event.clientY))){
      ignoreClick=true;activateUpgrade();
    }
  });
  function drawTop() {
    if (!s.reserve.length) {select(null);tip.textContent='Stash is empty. Drag a spare here to store it.';return}
    // A tap draws only the first item. An occupied board always needs a deliberate drop.
    const empty = s.bag.findIndex((p,i) => i < capacity() && !p);
    if (empty>=0 && place(STASH,empty))select(empty);
    else select(STASH);
  }
  act('stash',drawTop);
  for (const tile of tiles) tile.onclick=()=>select(address(tile));

  // Keyboard pickup also allows a move to another slot with Tab and Space.
  board.addEventListener('keydown',event => {
    const dest = address(event.target);
    if (event.key === 'Escape') {keyboardCarry=false;select(null);return}
    if (dest == null || ![' ','Enter'].includes(event.key)) return;
    event.preventDefault();
    if (event.repeat) return;
    if(dest===UPGRADE){activateUpgrade();return}
    if (!keyboardCarry) {
      if (!weaponAt(dest)) return;
      select(dest);keyboardCarry=true;tip.textContent+=' Tab to a destination and press Space to drop.';
    } else {
      keyboardCarry=false;
      if(selected===dest)select(null);
      else place(selected,dest);
    }
  });
  board.addEventListener('pointerdown',event => {
    if(!event.isPrimary || event.button!==0)return;
    ignoreClick=false;keyboardCarry=false;
    const source=address(event.target);
    if (source == null || source===UPGRADE || !weaponAt(source)) return;
    const node=source === STASH ? stash : tiles[source];
    drag={id:event.pointerId,source,node,x:event.clientX,y:event.clientY,ghost:null};
    if(event.pointerType==='mouse')node.setPointerCapture(event.pointerId);
  });
  board.addEventListener('pointermove',event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6) return;
      drag.node.setPointerCapture(event.pointerId);
      select(drag.source);
      drag.ghost=drag.node.querySelector('img').cloneNode();
      drag.ghost.className='carried-weapon';
      board.append(drag.ghost);
      drag.node.classList.add('lifting');
    }
    drag.ghost.style.left=event.clientX+'px';drag.ghost.style.top=event.clientY+'px';
    upgrade.classList.toggle('over',address(document.elementFromPoint(event.clientX,event.clientY))===UPGRADE);
  });
  function release(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const {source,node,ghost}=drag;drag=null;
    if (!ghost) {
      if (event.type==='pointerup') {
        ignoreClick=true;
        if(address(document.elementFromPoint(event.clientX,event.clientY))===source){
          if(source===STASH)drawTop();else select(source);
        }
      }
      return;
    }
    ignoreClick=true;ghost.remove();node.classList.remove('lifting');
    upgrade.classList.remove('over');
    const dest=event.type==='pointerup'?address(document.elementFromPoint(event.clientX,event.clientY)):null;
    if(dest==null)select(null);else place(source,dest);
  }
  board.addEventListener('pointerup',release);
  board.addEventListener('pointercancel',release);
  board.addEventListener('lostpointercapture',release);
  board.addEventListener('click',event=>{
    if (ignoreClick && event.detail) {event.preventDefault();event.stopImmediatePropagation();ignoreClick=false}
  },true);
}
