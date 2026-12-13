/* Short, layered Foley cues. One shared noise buffer keeps repeated hits inexpensive. */
const effects = (() => {
  let audio, output, air;
  const clips = new Map();
  const previous = new Map();
  function loadClip(encoded) {
    if (!clips.has(encoded)) {
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      clips.set(encoded,audio.decodeAudioData(bytes.buffer).catch(()=>null));
    }
    return clips.get(encoded);
  }
  function strike(material, arrow) {
    const choices=impactBank[material];
    const index=((previous.get(material) ?? -1)+1+Math.floor(Math.random()*2))%choices.length;
    previous.set(material,index);
    loadClip(choices[index]).then(buffer=>{
      if (s.mute || document.hidden || settings || window.gamePortal?.paused) return;
      if (!buffer) { layer(true,1700,380,.13,.6); return; }
      const source=audio.createBufferSource(), gain=audio.createGain();
      source.buffer=buffer;
      source.playbackRate.value=(arrow?1.09:.96)*(.97+Math.random()*.06);
      gain.gain.value=material==='prism'?.66:.92;
      source.connect(gain);
      gain.connect(output);
      source.start();
    });
  }
  function start() {
    if (!audio) {
      audio = new AudioContext();
      output = audio.createGain();
      output.gain.value = 0.72;
      const limiter = audio.createDynamicsCompressor();
      output.connect(limiter).connect(audio.destination);
      air = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = air.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audio.state === 'suspended') audio.resume().catch(()=>{});
  }
  function layer(noisy, frequency, end, length, level, delay=0, attack=.004) {
    const t = audio.currentTime + delay;
    const source = noisy ? audio.createBufferSource() : audio.createOscillator();
    const gain = audio.createGain();
    let pitch;
    if (noisy) {
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = .75;
      source.buffer = air;
      source.connect(filter).connect(gain);
      pitch = filter.frequency;
    } else {
      source.connect(gain);
      pitch = source.frequency;
    }
    pitch.setValueAtTime(frequency,t);
    pitch.exponentialRampToValueAtTime(end,t+length);
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(level,t+attack);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    gain.connect(output);
    if (noisy) source.start(t,Math.random()*.35); else source.start(t);
    source.stop(t+length+.01);
  }
  const ring=(frequency,length,level,delay=0)=>layer(false,frequency,frequency*.996,length,level,delay);
  function play(event, material='timber', family='blade') {
    if (s.mute || document.hidden || window.gamePortal?.paused || navigator.userActivation?.hasBeenActive===false) return;
    try {
      start();
      const arrow=family==='arrow';
      if(event==='guardian'){
        for(const delay of [0,.18,.43]){
          layer(false,154,48,.42,.27,delay);layer(true,800,170,.23,.18,delay);
        }
        ring(146.83,.85,.12,.42);ring(220,.74,.08,.44);
      } else if(event==='charge'||event==='bounty'){
        const notes=event==='charge'?[440,660,880]:[659,830,988,1318];
        notes.forEach((hz,i)=>ring(hz,.22,.072,i*.048));
      } else if(event==='discovery'){
        const root=arrow?392:294;
        layer(false,126,62,.22,.22);
        layer(true,2400,720,.14,.13);
        for(const [i,ratio] of [1,1.5,2,2.5].entries()){
          const hz=root*ratio;
          ring(hz,.48,.13,i*.074);ring(hz*2.01,.28,.035,i*.074);
        }
      } else if(event==='land'){
        layer(false,material==='iron'?151:108,55,.12,.105);
        layer(true,material==='straw'?620:1240,430,.095,.085);
      } else if(event==='shed'){
        strike('iron',false);layer(true,3100,810,.14,.15,.10);ring(1480,.12,.052,.16);
      } else if(event==='precision'){
        ring(830,.11,.10,.026);ring(1245,.17,.065,.079);
      } else if(event==='tally'){
        ring(620+Math.random()*170,.082,.085);layer(true,1500,640,.045,.095);
      } else if (event==='throw') {
        const pitch=arrow?1.4:.83;
        if(arrow)layer(false,370,109,.095,.092);
        else layer(true,480,1220,.14,.16,.025,.037);
        if(shot?.hot){layer(false,238,66,.21,.17);layer(true,820,3820,.18,.19)}
        layer(true,640*pitch,2300*pitch,.085,.33,0,.015);
        layer(true,1700*pitch,440*pitch,.088,.21,.036,.009);
        // Warm only this surface, after the launch cue has been scheduled.
        const clipsForWheel=impactBank[material==='yarn'?'straw':material];
        if(clipsForWheel)clipsForWheel.forEach(loadClip);
      } else if(event==='break'){
        strike(material==='yarn'?'straw':material,false);
        if(material==='yarn'){
          layer(true,1800,440,.33,.29,.06,.045);layer(true,1250,290,.22,.16,.19,.035);
        }else{
          layer(false,113,52,.19,.24,.022);
          layer(true,1600,480,.085,.24,.09);layer(true,1190,310,.12,.13,.19);
        }
      } else if(event==='bug'){
        layer(true,1600,680,.08,.34);ring(660,.11,.095,.025);
      } else if(event==='key'||event==='orb'){
        const hz=event==='key'?1460:560;
        ring(hz,.19,.17);ring(hz*1.48,.16,.09,.047);
      } else if(event==='hit'||event==='deflect') {
        strike(event==='deflect'?'deflect':material==='yarn'?'straw':material,arrow);
      } else {
        const notes={coin:[988,1480],merge:[330,495,660],win:[330,392,495,660],collect:[554,830],on:[440]}[event];
        for(const [i,hz] of notes.entries()){
          ring(hz,.31,.13,i*.078);ring(hz*2.71,.085,.025,i*.078);
        }
      }
    } catch { /* Gameplay also works without an audio device. */ }
  }
  play.setHostMuted=muted=>{if(output)output.gain.setValueAtTime(muted?0:.72,audio.currentTime)};
  return play;
})();
