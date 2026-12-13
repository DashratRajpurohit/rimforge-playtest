'use strict';

const progressKey = 'knife-merge-study-v1';
const backupKey = progressKey + '.backup';
const fresh = () => ({
  version: 1, stage: 1, coins: 0, tickets: 1, phase: 'fight', difficulty: 'Normal',
  bag: [{f:'blade',t:0},{f:'blade',t:0},{f:'arrow',t:0},null,null,null,null,null,null],
  reserve: [], seen: [], bestTiers: {blade:0,arrow:0}, mute: false, reward: null
});
const whole = n => Number.isSafeInteger(n) && n >= 0;
const pieceOK = p => p && (p.f === 'blade' || p.f === 'arrow') && whole(p.t) && p.t <= 1022;
const listOf = (items, check) => Array.isArray(items) && items.every(check);
const finiteFields = (item, fields) => item && fields.every(key => Number.isFinite(item[key]));

function validCheckpoint(run, stage) {
  if (!run || run.stage !== stage || !finiteFields(run,['hp','maxHP','angle','wheelTime','bonus','earnedKeys']) ||
      run.maxHP <= 0 || run.hp < 0 || run.hp > run.maxHP || !listOf(run.queue,pieceOK) ||
      !listOf(run.stuck,k => pieceOK(k?.p) && Number.isFinite(k.a)) ||
      !listOf(run.tokens,Number.isFinite) || !finiteFields(run.orb,['angle','value'])) return false;
  const shot = run.shot;
  if (shot && !(pieceOK(shot.p) && finiteFields(shot.start,['x','y','rot']) &&
      finiteFields(shot,['age','bend','spin','duration']) && shot.duration > 0 &&
      (!shot.redirect || (finiteFields(shot.redirect,['at','duration','to','x','y','rot','cx','cy']) && shot.redirect.duration > 0)))) return false;
  return (run.returns == null || listOf(run.returns,i => pieceOK(i?.p) && finiteFields(i,['age','duration','x','y','rot']) && i.duration > 0)) &&
    (run.traces == null || listOf(run.traces,t => pieceOK(t?.p) && finiteFields(t,['a','age']))) &&
    (run.fractures == null || listOf(run.fractures,m => finiteFields(m,['a','hits'])));
}

function readProgress(d) {
  if (!d || !whole(d.stage) || d.stage < 1 || !Array.isArray(d.bag) || d.bag.length !== 9 ||
      !d.bag.every(p => p === null || pieceOK(p)) || !d.bag.some(pieceOK)) throw Error('Invalid inventory');
  const state = {...fresh(), ...d, version:1};
  for (const key of ['coins','tickets','keys','volleyCoins']) if (!whole(state[key])) state[key] = 0;
  if (!listOf(state.reserve,pieceOK)) throw Error('Invalid stash');
  if (!listOf(state.seen,n => typeof n === 'string')) state.seen = [];
  state.bestTiers = {blade:0,arrow:0};
  for (const f of ['blade','arrow']) if (whole(d.bestTiers?.[f])) state.bestTiers[f] = d.bestTiers[f];
  for (const p of [...state.bag,...state.reserve]) if (p) state.bestTiers[p.f] = Math.max(state.bestTiers[p.f],p.t);
  if (!listOf(state.runDrops,p => pieceOK(p) && whole(p.count))) state.runDrops = [];
  if (!whole(state.firstClearedStage)) delete state.firstClearedStage;
  if (!['board','fight','tally','victory','loss','gift'].includes(state.phase)) state.phase = 'fight';
  if(state.phase==='gift'&&(!(state.stage>1&&(state.stage-1)%10===0)||!validCheckpoint(state.run,state.stage)))state.phase='fight';
  for(const key of ['bestChain','runChain'])if(!whole(state[key]))state[key]=0;
  if (state.phase === 'victory' && !(listOf(state.reward?.items,pieceOK) && whole(state.reward.coins))) state.phase = 'board';
  if (!validCheckpoint(state.run,state.stage)) delete state.run;
  else for (const item of state.run.stuck) if (!Number.isFinite(item.time)) item.time = 0;
  const replay = state.stashReplay;
  if (replay && !(listOf(replay.steps,p => pieceOK(p) && p.t > 0) && whole(replay.index) &&
      (replay.records == null || listOf(replay.records,p => pieceOK(p) && p.t > 0)) &&
      (replay.revealed == null || whole(replay.revealed)))) delete state.stashReplay;
  return state;
}

function openProgress(getStorage, notify) {
  let storage, current = null, previousGood = null, locked = false, writeFailed = false;
  const unavailable = 'Browser saving is unavailable. Progress lasts for this session.';
  function load() {
    try {
      storage = getStorage();
      current = storage.getItem(progressKey);
      let damaged = false;
      for (const key of [progressKey, backupKey]) {
        const raw = key === progressKey ? current : storage.getItem(key);
        if (raw === null) continue;
        try {
          const data = JSON.parse(raw);
          if (data?.version > 1) {
            locked = true;
            notify('This save needs a newer game version. Your existing progress is protected.');
            return fresh();
          }
          const state = readProgress(data);
          previousGood = raw;
          if (key === backupKey) notify('Recovered your previous checkpoint.');
          return state;
        } catch { damaged = true; }
      }
      if (damaged) notify('Your saved checkpoints could not be read. A new run has started.');
    } catch { notify(unavailable); }
    return fresh();
  }
  function write(state) {
    if (!storage || locked) return;
    try {
      if (storage.getItem(progressKey) !== current) {
        locked = true;
        notify('Another tab changed this save. Reload to use its latest progress.');
        return;
      }
      const next = JSON.stringify(state);
      if (next === current) return;
      storage.setItem(progressKey,next);
      current = next;
      if (writeFailed) { writeFailed = false; notify(''); }
      if (previousGood) {
        try { storage.setItem(backupKey,previousGood); } catch { /* The new checkpoint already committed. */ }
      }
      previousGood = next;
    } catch { writeFailed = true; notify(unavailable); }
  }
  return {load,write};
}
