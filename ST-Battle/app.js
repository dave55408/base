(()=>{
  'use strict';
  const $=id=>document.getElementById(id),B=Battle,sim=window.battle=new B.Simulation((Math.random()*0x100000000)>>>0,{randomStart:true});
  const volumeSlider=$('audio-volume');
  let masterVolume=1;
  try{
    const saved=window.localStorage?.getItem('st-battle-audio-volume');
    if(saved!=null&&saved!==''&&Number.isFinite(Number(saved)))masterVolume=B.clamp(Number(saved),0,1);
  }catch{}
  const mediaLevels=new WeakMap(),mediaRefs=new Set(),audioBuses=new Map();
  const releaseMedia=new FinalizationRegistry(ref=>mediaRefs.delete(ref));
  const audioMix=window.BattleAudioMix={
    get level(){return masterVolume;},
    getMediaVolume:audio=>mediaLevels.get(audio)??audio.volume,
    setMediaVolume(audio,level){
      if(!mediaLevels.has(audio)){
        const ref=new WeakRef(audio);mediaRefs.add(ref);releaseMedia.register(audio,ref);
      }
      mediaLevels.set(audio,level);
      const volume=level*masterVolume;
      if(audio.volume!==volume)audio.volume=volume;
    },
    destination(context){
      if(!audioBuses.has(context)){
        const bus=context.createGain();
        bus.gain.setValueAtTime(masterVolume,context.currentTime);
        bus.connect(context.destination);
        audioBuses.set(context,bus);
      }
      return audioBuses.get(context);
    }
  };
  function syncVolume(){
    const percent=Math.round(masterVolume*100);
    volumeSlider.value=String(percent);
    volumeSlider.setAttribute('aria-valuetext',percent+'%');
  }
  syncVolume();
  volumeSlider.addEventListener('input',()=>{
    const percent=Number(volumeSlider.value);
    if(!Number.isFinite(percent))return;
    masterVolume=B.clamp(percent/100,0,1);
    syncVolume();
    for(const ref of mediaRefs){
      const audio=ref.deref();
      if(audio)audioMix.setMediaVolume(audio,mediaLevels.get(audio));
      else mediaRefs.delete(ref);
    }
    for(const [context,bus] of audioBuses)bus.gain.setValueAtTime(masterVolume,context.currentTime);
    cinemaQAVoice?.setVolume(masterVolume);
    try{window.localStorage?.setItem('st-battle-audio-volume',String(masterVolume));}catch{}
  });
  // Temporary visual test: Yorktown targets both pylons until both nacelles break off.
  const NACELLE_BREAKOFF_PREVIEW=false;sim.previewNacelleBreakoff=NACELLE_BREAKOFF_PREVIEW;
  const colors={engines:'#d9aa73',shields:'#7bd3da',weapons:'#dd8278',sensors:'#ad9ac9'};
  const career=loadCareer(),automaticSettings=loadAutomaticSettings();let welcomeDismissed=false,resultSaved=false,newBest=false,calloutUntil=0,bestGuessEnabled=automaticSettings.bestGuess,randomSelectionEnabled=false,yorktownStrategyVisible=false,introPlayed=false,voiceStartsAt=0, yorktownStrategyRenderKey='';
  let takeItFromHereEnabled=automaticSettings.takeOver,takeItFromHereStrategy=automaticSettings.strategy;
  let demoMode=false,demoReturn=null;
  let lastSpokenPhrase='',replayLastSpokenPhrase='',replayVoiceQueue=[],replayVoiceSpeaking=false,replayVoiceGeneration=0,replayReplyAt=0,replayFarewellAt=0,replayVoiceAudio;
  function claimBridgePhrase(words,speaker='helm',clip){
    const phrase=String(words).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    if(!phrase||phrase===lastSpokenPhrase&&!['scanning','torpedo incoming','we missed','yorktown missed','they re attacking k 7','weapons are back online','collision','let s grab this opportunity fire','this will work'].includes(phrase))return false;lastSpokenPhrase=phrase;
    const record=sim.replayRecording?.record||(sim.lastReplay?.pass===sim.turn.number?sim.lastReplay:null);
    if(record&&!sim.freeFlight&&!replayView?.active){
      const at=Math.max(0,Math.min(record.duration,sim.time-record.startTime));
      record.events.push({at,event:{type:'bridge-dialogue',order:speaker==='captain'?words:'',reply:speaker!=='captain'?words:'',speaker,...(clip?{clip}:{})}});
    }
    return true;
  }
  let bridgeVoiceAudio,engineLossAudio,engineLossCurrent=null,engineLossQueue=[],firingVoice,manualShots=[],helmSpeechGeneration=0,helmSpeaking=false,captainFarewellAt=0;
  const captainNarration=window.BattleCaptainNarration?new window.BattleCaptainNarration():null;
  function setCrewVoiceDucking(speaking){
    const gain=window.BattleCrewVoiceGain=speaking ? .2 : 1;
    for(const audio of [bridgeVoiceAudio?.current,engineLossAudio?.current,replayVoiceAudio?.current,firingVoice?.active,firingVoice?.pending?.audio])if(audio)audioMix.setMediaVolume(audio,.85*gain);
  }
  const cinemaQAVoice=window.BattleCinemaQAVoice?new window.BattleCinemaQAVoice({onSpeakingChange:setCrewVoiceDucking,getAudioContext:()=>ctx}):null;
  let welcomeIntroSuppressed=false;
  function updateWelcomeNarration(retry=false){
    if(welcomeIntroSuppressed||$('briefing').open){captainNarration?.stopWelcome();return;}
    captainNarration?.updateWelcome({visible:!welcomeDismissed&&!sim.running&&!sim.result&&!sim.freeFlight&&!$('launch-card').hidden,enabled:audioOn&&helmSpeechEnabled&&!document.hidden,musicEnabled:audioOn&&!document.hidden,retry,continueWhenHidden:true});
  }
  function loadCareer(){
    const fresh={best:0,wins:0,played:0};
    try{const saved=JSON.parse(window.localStorage?.getItem('st-battle-career')||'null');for(const key of Object.keys(fresh))if(Number.isFinite(saved?.[key])&&saved[key]>=0)fresh[key]=Math.floor(saved[key]);}catch{}
    return fresh;
  }
  function loadAutomaticSettings(){
    try{
      const saved=JSON.parse(window.localStorage?.getItem('st-battle-automatic-settings')||'null');
      return {bestGuess:saved?.bestGuess===true,takeOver:false,strategy:null};
    }catch{return {bestGuess:false,takeOver:false,strategy:null};}
  }
  function saveAutomaticSettings(){
    try{window.localStorage?.setItem('st-battle-automatic-settings',JSON.stringify({bestGuess:bestGuessEnabled}));}catch{}
  }
  function renderDebrief(){
    if(!resultSaved&&!demoMode){
      newBest=sim.battleStats.score>career.best;career.best=Math.max(career.best,sim.battleStats.score);career.played++;if(sim.result==='victory')career.wins++;
      try{window.localStorage?.setItem('st-battle-career',JSON.stringify(career));}catch{}
      resultSaved=true;
    }
    text('result-grade',sim.battleGrade);text('result-score',sim.battleStats.score.toLocaleString());
    text('result-performance',`${sim.accuracy}% accuracy / best chain ${sim.battleStats.bestChain} / ${sim.difficultyProfile.name}`);
    text('result-challenge',sim.challengeComplete?'BONUS OBJECTIVE COMPLETE +'+Math.round(750*sim.difficultyProfile.scoreMultiplier):sim.challengeDescription);
    text('result-record',newBest?'NEW PERSONAL BEST':'PERSONAL BEST '+career.best.toLocaleString());
  }
  function quickBattle(){
    if(!scene||sim.result||sim.freeFlight||!sim.applyPlanPreset('strong'))return false;
    return commitPlan();
  }
  function showCombatCallout(title,detail,tone='hit'){
    if($('hide-hud-messages').checked)return;
    text('callout-title',title);text('callout-detail',detail);$('combat-callout').setAttribute('data-tone',tone);$('combat-callout').hidden=false;calloutUntil=lastFrame+1800;
  }
  const keys={},held=new Set();let planner,replayView,scene,audioOn=true,ctx,weaponAudio,engineAudio,yorktownEngineAudio,redAlertAudio,introAudio,viewscreenAudio,audioStarting,toastTimer,toastDismiss,lastUI=0,lastFrame=performance.now(),wasRunning=false,endingElapsed=0,endingStarted=false;
  const fmt=n=>Math.round(n),deg=n=>String(Math.round(n)%360).padStart(3,'0')+'°',signed=n=>(n<0?'−':'+')+String(Math.abs(Math.round(n))).padStart(2,'0')+'°';
  const time=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
  const text=(id,value)=>{const e=$(id);if(e.textContent!==String(value))e.textContent=value;};
  function toast(message,belowDialogue=false,duration=2800,onDismiss=null){clearTimeout(toastTimer);const previousDismiss=toastDismiss;toastDismiss=null;previousDismiss?.();$('toast').classList.toggle('below-dialogue',belowDialogue);text('toast',message);$('toast').classList.add('visible');toastDismiss=onDismiss;toastTimer=setTimeout(()=>{$('toast').classList.remove('visible');const dismiss=toastDismiss;toastDismiss=null;dismiss?.();},duration);}
  function tone(freq,duration=.15,wave='sine',volume=.025,endFreq=freq){if(!audioOn||!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.type=wave;o.frequency.setValueAtTime(freq,ctx.currentTime);o.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),ctx.currentTime+duration);g.gain.setValueAtTime(volume,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+duration);o.connect(g).connect(audioMix.destination(ctx));window.BattleReplayCapture?.trackNode(g,ctx);o.start();o.stop(ctx.currentTime+duration);}
  function syncAudioButton(){
    $('audio').setAttribute('aria-pressed',String(audioOn));
    text('audio-label',audioOn?'Audio on':'Audio off');text('replay-audio',audioOn?'AUDIO ON':'AUDIO OFF');
    $('audio').title=audioOn?'Mute engines, weapons, dialogue, ambience and red alert':'Enable engines, weapons, dialogue, ambience and red alert';
  }
  function audioFailed(){
    stopHelmSpeech();
    if(!audioOn)return false;
    audioOn=false;weaponAudio?.setEnabled(false);engineAudio?.setEnabled(false);yorktownEngineAudio?.setEnabled(false);redAlertAudio?.setEnabled(false);introAudio?.setEnabled(false);viewscreenAudio?.setEnabled(false);syncAudioButton();
    toast('Audio could not start. Click Audio again and check that the browser tab is not muted.');
    return false;
  }
  function unlockAudio(){
    if(!audioOn)return Promise.resolve(false);
    if(weaponAudio&&ctx.state==='running')return Promise.resolve(true);
    if(audioStarting)return audioStarting;
    try{
      if(!ctx)ctx=window.BattleReplayCapture?.getContext()||new (window.AudioContext||window.webkitAudioContext)();
      if(!weaponAudio)weaponAudio=new window.BattleWeaponAudio(ctx);
      // Prime local MP3 players synchronously inside the user's interaction.
      weaponAudio.setEnabled(true);
      if(!engineAudio&&window.BattleEngineAudio&&window.Audio){engineAudio=new window.BattleEngineAudio();yorktownEngineAudio=new window.BattleEngineAudio('assets/drone_hum_yorktown.mp3');}
      if(!redAlertAudio&&window.BattleAlertAudio&&window.Audio)redAlertAudio=new window.BattleAlertAudio();
      if(!viewscreenAudio&&window.BattleViewscreenAudio&&window.Audio)viewscreenAudio=new window.BattleViewscreenAudio();
      engineAudio?.setEnabled(true);yorktownEngineAudio?.setEnabled(true);redAlertAudio?.setEnabled(true);introAudio?.setEnabled(true);viewscreenAudio?.setEnabled(true);updateViewscreenAudio();
      audioStarting=Promise.resolve(ctx.resume()).then(()=>{
        if(!audioOn)return false;
        if(ctx.state&&ctx.state!=='running')throw new Error('Audio context is not running');
        return true;
      }).catch(audioFailed).finally(()=>{audioStarting=null;});
      return audioStarting;
    }catch{return Promise.resolve(audioFailed());}
  }
  async function audio(){
    audioOn=!audioOn;syncAudioButton();
    if(!audioOn){stopHelmSpeech();weaponAudio?.setEnabled(false);engineAudio?.setEnabled(false);yorktownEngineAudio?.setEnabled(false);redAlertAudio?.setEnabled(false);introAudio?.setEnabled(false);viewscreenAudio?.setEnabled(false);return;}
    weaponAudio?.setEnabled(true);engineAudio?.setEnabled(true);yorktownEngineAudio?.setEnabled(true);redAlertAudio?.setEnabled(true);introAudio?.setEnabled(true);viewscreenAudio?.setEnabled(true);updateViewscreenAudio();
    if(await unlockAudio())tone(550,.18,'sine',.06,750);updateWelcomeNarration(true);
  }
  document.addEventListener('pointerdown',e=>{if(['help','welcome-briefing'].includes(e?.target?.id)||e?.target?.closest?.('#help,#welcome-briefing,#briefing')){welcomeIntroSuppressed=true;captainNarration?.stopWelcome();return;}if(audioOn)unlockAudio();updateWelcomeNarration(true);},{capture:true});
  function integrityChart(ship,key){return `<span class="integrity-bullet" id="${ship}-intact-${key}" role="meter" aria-label="${ship} ${key} integrity" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><i id="${ship}-intact-fill-${key}"></i></span>`;}
  function updateIntegrity(ship,key,value,known=true){
    const bar=$(ship+'-intact-'+key),fill=$(ship+'-intact-fill-'+key);
    fill.style.width=known?B.clamp(value)+'%':'0%';
    fill.style.background=!known?'transparent':value<30?'var(--red)':value<60?'var(--amber)':'var(--cyan)';
    bar.setAttribute('aria-valuetext',known?fmt(value)+' percent intact':'Integrity unknown');
    if(known)bar.setAttribute('aria-valuenow',String(B.clamp(value)));else bar.removeAttribute('aria-valuenow');
    bar.title=known?fmt(value)+'% intact / 100% original integrity':'Integrity unknown';
  }
  function buildControls(){
    for(const arc of B.arcs){const row=document.createElement('div');row.className='shield-control';row.innerHTML=`<div class="shield-label"><label for="bias-${arc}">${arc==='starboard'?'STBD':arc}</label><b id="shield-${arc}">100%</b></div><input id="bias-${arc}" type="range" min="0" max="100" value="${sim.player.bias[arc]}" aria-label="${arc} shield recharge allocation" title="Share of shield recharge power">`;row.querySelector('input').addEventListener('input',e=>B.redistribute(sim.player.bias,arc,+e.target.value));$('shield-controls').append(row);}
    for(const key of B.systems){const row=document.createElement('div');row.className='power-row';row.style.setProperty('--system-color',colors[key]);row.innerHTML=`<label for="power-${key}"><span>${key}<small id="integrity-${key}">100% intact</small></span></label><input id="power-${key}" type="range" min="0" max="100" value="${sim.player.power[key]}" aria-label="${key} reactor allocation"><output id="output-${key}"></output>${integrityChart("enterprise",key)}`;row.querySelector('input').addEventListener('input',e=>B.redistribute(sim.player.power,key,+e.target.value));$('power-controls').append(row);const segment=document.createElement('i');segment.id='stack-'+key;segment.style.background=colors[key];$('power-stack').append(segment);}
    for(const key of ['engines','mainEngines','bridge','sensors']){const row=document.createElement('div');row.innerHTML=`<span>${B.targets[key]}</span><b id="yorktown-system-${key}">UNKNOWN</b>`;$('yt-system-integrity').append(row);}
    for(let i=0;i<12;i++)$('magazine').append(document.createElement('i'));
    for(const key of B.systems){const row=document.createElement('div');row.style.setProperty('--system-color',colors[key]);row.innerHTML=`<span>${key.toUpperCase()}<small id="yt-intact-${key}">UNKNOWN</small></span><b id="yt-power-${key}">UNKNOWN</b>${integrityChart("yorktown",key)}`;$('yt-power').append(row);const segment=document.createElement('i');segment.id='yt-stack-'+key;segment.style.background=colors[key];$('yt-power-stack').append(segment);}
    for(const arc of B.arcs){const row=document.createElement('div');row.innerHTML=`<span>${arc.toUpperCase()}</span><b id="yt-shield-${arc}">UNKNOWN</b>`;$('yt-shield-readouts').append(row);}
  }
  function begin({planOnly=false}={}){
    if(sim.freeFlight)reset();if(sim.result)return;
    if(!scene){toast('The 3D viewscreen must be available before starting.');return;}
    sim.running=true;$('start').hidden=true;tone(450,.25,'triangle',.025,880);sim.message('CONN','Engagement underway. Yorktown closing. Helm is yours.');ui();
    if(sim.turnBased&&!sim.maneuvering){
      if(planOnly){planner.open();return;}
      if(sim.turn.phase==='planning'&&takeItFromHereEnabled&&takeItFromHereStrategy&&strategyTurn())return;
      if(sim.turn.phase==='planning'&&bestGuessEnabled&&!takeItFromHereEnabled&&bestGuessTurn())return;
      if(!sim.planReady())planner.open();
    }
  }
  function pause(){if(sim.result)return;if(!sim.freeFlight&&!sim.running&&sim.time===0){begin();return;}sim.running=!sim.running;keysClear();ui();}
  function reset({preserveWelcome=false}={}){welcomeDismissed=false;clearHelm({welcome:!preserveWelcome});if(!preserveWelcome){welcomeIntroSuppressed=false;captainNarration?.reset();}introPlayed=false;voiceStartsAt=0;introAudio?.reset();resultSaved=false;newBest=false;calloutUntil=0;$('combat-callout').hidden=true;endingElapsed=0;endingStarted=false;engineAudio?.stop();yorktownEngineAudio?.stop();redAlertAudio?.stop();introAudio?.update({active:false});replayView?.close(false);weaponAudio?.stopAll(.03);sim.reset();sim.previewNacelleBreakoff=NACELLE_BREAKOFF_PREVIEW;sim.previewAttackArc=null;sim.environment=$('environment').value;$('repair-system').value='sensors';scene?.reset();camera('chase');held.clear();keysClear();$('result').hidden=true;$('start').hidden=false;document.querySelectorAll('[data-camera]').forEach(b=>b.classList.toggle('active',b.dataset.camera==='chase'));ui();}
  function keysClear(){for(const k of Object.keys(keys))keys[k]=false;held.clear();}
  function cancelFiringVoice(){firingVoice?.stop();manualShots=[];}
  sim.beforePlayerFire=(type,scheduled)=>{
    if(sim.freeFlight||!helmSpeechEnabled||!audioOn||!ctx||!window.Audio||!window.BattleFiringVoices||document.hidden||replayView?.active)return true;
    if(lastFrame<voiceStartsAt||helmCurrent?.key==='battle-opening')return true;
    if(firingVoice?.releasing?.type===type)return true;
    if(scheduled&&manualShots.length)return false;
    firingVoice??=new window.BattleFiringVoices();
    const order=scheduled?sim.nextOrder():null;
    const urgent=sim.player.hull<25||sim.projectiles.some(shot=>shot.target===sim.player.name&&!shot.practice&&Math.hypot(shot.pos.x-sim.player.x,shot.pos.y-sim.player.y,shot.pos.z-sim.player.z)<500);
    const player=sim.player,pass=sim.turn,passNumber=pass.number;
    const ready=()=>sim.running&&!sim.result&&sim.player===player&&sim.turn===pass&&sim.turn.number===passNumber&&(!scheduled||sim.nextOrder()===order)&&(!positionOpportunity||sim.idealAttackOrder(order,player,sim.enemy))&&sim.status(type,sim.player,sim.enemy,scheduled)==='READY';
    const opportunity=scheduled&&order&&order!==sim.nextPlannedOrder();
    const positionOpportunity=scheduled&&sim.optimalPositionAttack(order);
    return firingVoice.prepare({type,order,context:player,urgent,opportunity,positionOpportunity,torpedoes:1,beforeStart:(title,clip)=>claimBridgePhrase(title==='Fire_urgent'?'Fire!':title,'captain',clip),execute:()=>{
      if(!ready())return false;
      const fired=sim.fire(type,sim.player,sim.enemy,scheduled);
      if(fired&&!scheduled&&manualShots[0]===type)manualShots.shift();
      return fired;
    },enqueue:(play,title,valid,discard)=>{
      helmQueue.push({key:'fire',order:title==='Fire_urgent'?'Fire!':title,reply:'',priority:1,valid:()=>valid()&&ready(),play,discard});
    }});
  };
  function fire(type){
    const status=sim.status(type,sim.player,sim.enemy,false);
    if(status==='READY'){manualShots.push(type);if(manualShots.length===1)tryManualFire();return;}
    toast(status);tone(160,.1);
  }
  function tryManualFire(){
    const type=manualShots[0];if(!type)return;
    const status=sim.status(type,sim.player,sim.enemy,false);
    if(status==='RECHARGING')return;
    if(status!=='READY'){manualShots.shift();firingVoice?.abandon();return;}
    if(sim.fire(type,sim.player,sim.enemy,false))manualShots.shift();
  }
  function scan(){if(!sim.scan())toast(sim.player.cooldown.scan>0?'Sensor sweep recharging.':!sim.running?'Engage the simulation first.':'Scan needs operating sensors and 12% capacitor.');}
  function openHelp(){welcomeIntroSuppressed=true;captainNarration?.stopWelcome();wasRunning=sim.running;sim.running=false;keysClear();$('briefing').showModal();ui();}
  function closeHelp(){sim.environment=$('environment').value;$('briefing').close();sim.running=wasRunning;ui();}
  function syncGridButton(){const cinema=scene?.mode==='cinematic',enabled=cinema?scene.cinemaTacticalGridEnabled!==false:!!scene?.spatialEnabled;const button=$('spatial-guides');button.disabled=!scene;button.setAttribute('aria-pressed',String(enabled));button.title=cinema?'Toggle the Cinema tactical inset grid [6]':'Toggle spatial reference grid and height guides [6]';text('spatial-guides',enabled?'Grid on':'Grid off');}
  function camera(mode){scene?.setCamera(mode);if(scene&&mode==='tactical'&&!sim.freeFlight)scene.spatialEnabled=true;syncGridButton();$('game-shell').classList.toggle('cinema-view',mode==='cinematic'&&!replayView?.active);document.querySelectorAll('[data-camera]').forEach(b=>b.classList.toggle('active',b.dataset.camera===mode));}
  function cycleCamera(){const modes=['chase','forward','tactical','cinematic'];camera(modes[(modes.indexOf(scene?.mode)+1)%4]);}
  const personalityKeys=['a','b','c','d'];
  const cinemaOperatorFeeds=[0,1,2,6];
  const ensurePersonality=index=>{
    const create=slot=>({value:slot?1:0,automatic:slot!==0,phase:slot?Math.PI:0,period:[280,340,310,330][slot]});
    scene.cinemaPersonalities??=personalityKeys.map((_,slot)=>create(slot));
    return scene.cinemaPersonalities[index]??=create(index);
  };
  for(const [index,key] of personalityKeys.entries()){
    $('camera-personality-'+key).addEventListener('input',event=>{
      if(!scene||index===0)return;const value=Number(event.target.value);if(!Number.isFinite(value))return;
      const operator=ensurePersonality(index);operator.value=B.clamp(value/100,0,1);operator.automatic=false;directorRecorder?.record('personality-setting',{camera:cinemaOperatorFeeds[index],value:operator.value,mode:'manual'});updateCinemaCameraControls();
    });
    $('camera-personality-'+key+'-auto').onclick=()=>{
      if(!scene||index===0)return;const operator=ensurePersonality(index),phase=Math.acos(1-2*operator.value);
      operator.phase=Math.sin(operator.phase)>=0?phase:Math.PI*2-phase;
      operator.automatic=true;directorRecorder?.record('personality-setting',{camera:cinemaOperatorFeeds[index],value:operator.value,mode:'automatic'});updateCinemaCameraControls();
    };
  }
  const shuttleControlIds=['camera-shuttle-speed','camera-shuttle-speed-b','camera-shuttle-speed-c','camera-shuttle-speed-d'];
  for(const [index,id] of shuttleControlIds.entries())if(id)$(id).addEventListener('input',event=>{
    if(!scene)return;const value=Number(event.target.value);if(!Number.isFinite(value))return;
    scene.cinemaSpeedPercents??=[scene.cinemaSpeedPercent??200,75,75,75];
    scene.cinemaSpeedPercents[index]=B.clamp(value,0,200);
    if(index===0)scene.cinemaSpeedPercent=scene.cinemaSpeedPercents[0];
    directorRecorder?.record('speed-setting',{camera:cinemaOperatorFeeds[index],value:scene.cinemaSpeedPercents[index]});
    updateCinemaCameraControls();
  });
  function updateCinemaCameraControls(){
    const panel=$('cinema-camera-controls'),hidden=scene?.mode!=='cinematic'||!!replayView?.active||!!sim.result||!$('launch-card').hidden;
    if(panel.hidden!==hidden)panel.hidden=hidden;
    $('show-camera-shuttles').checked=!!scene?.showCinemaCameraShuttles;
    const attribute=(element,name,value)=>{if(element.getAttribute(name)!==value)element.setAttribute(name,value);};
    for(const [index,key] of personalityKeys.entries()){
      const operator=index===0?{value:0,automatic:false}:scene?.cinemaPersonalities?.[index]||{value:1,automatic:true},percent=Math.round(operator.value*100),slider=$('camera-personality-'+key);
      if(operator.automatic||document.activeElement!==slider)slider.value=String(percent);
      slider.disabled=index===0;$('camera-personality-'+key+'-auto').disabled=index===0;
      text('camera-personality-'+key+'-value',percent+'%');text('camera-personality-'+key+'-mode',index===0?'ALWAYS CAUTIOUS':operator.automatic?'AUTO':'MANUAL');
      attribute(slider,'aria-valuetext',index===0?'Always cautious':percent+' percent toward reckless; '+(operator.automatic?'automatic drift':'manual override'));
      attribute($('camera-personality-'+key+'-auto'),'aria-pressed',String(operator.automatic));
    }
    const maximum=B.MAX_STARSHIP_SPEED,tracking=[scene?.cinemaTracking,scene?.cinemaSecondTracking,scene?.cinemaThirdTracking];
    for(const [index,id] of shuttleControlIds.entries()){
      if(!id)continue;
      const percent=scene?.cinemaSpeedPercents?.[index]??(index===0?scene?.cinemaSpeedPercent??200:75);
      const state=scene?.cinemaLiveFeeds?.[cinemaOperatorFeeds[index]]??tracking[index],automaticSpeed=!!scene?.cinemaAutoSpeed&&index===0;
      const limit=scene?.liveCinemaRig&&index===0?maximum*(scene.cinemaSpeedPercents?.[2]??75)/100*.5*percent/200:
        maximum*(index===0?2:1)*percent/100;
      const current=sim.running?(state?.velocity?.length()||0):0;
      text(id+'-current',Math.round(current*10)+' M/S'+(current>0&&state?.reversing?' ASTERN':''));
      text(id+'-limit',automaticSpeed?(percent===0?'STOPPED':percent+'% BASE / AUTO SPEED'):percent+'% / LIMIT '+Math.round(limit*10)+' M/S');
      const slider=$(id);attribute(slider,'aria-valuetext',scene?.liveCinemaRig&&index===0?Math.round(limit*10)+' meters per second of master shot travel':
        percent+' percent of undamaged starship maximum'+(automaticSpeed?'; automatic catch-up may exceed this base speed':''));
      if(document.activeElement!==slider&&slider.value!==String(percent))slider.value=String(percent);
    }
    for(const [ship,key] of [[sim.player,'enterprise'],[sim.enemy,'yorktown']])text('camera-'+key+'-speed',Math.round(Math.abs(ship.speed)*10)+' M/S'+(ship.speed<0?' ASTERN':''));
  }
  buildControls();syncAudioButton();
  $('show-camera-shuttles').onchange=()=>{if(scene)scene.showCinemaCameraShuttles=$('show-camera-shuttles').checked;};
  try{scene=window.battleScene=new BattleScene($('viewport'),sim);}catch(error){console.error(error);$('viewport').innerHTML='<div class="fallback"><h2>Viewscreen unavailable</h2><p>ST Battle needs WebGL. Enable graphics acceleration in Chrome or Edge, then reload this page.</p></div>';toast('3D renderer could not start.');$('start').disabled=true;}
  const directorRecorder=window.battleDirectorRecorder=scene&&window.BattleDirectorRecorder?new window.BattleDirectorRecorder.Recorder(scene):null;
  $('director-record-toggle').onclick=()=>{
    if(!directorRecorder)return;directorRecorder.setEnabled(!directorRecorder.enabled);
    text('director-record-toggle',directorRecorder.enabled?'Pause recording':'Resume recording');
    $('director-record-toggle').setAttribute('aria-pressed',String(directorRecorder.enabled));
  };
  $('director-record-export').onclick=()=>{
    if(!directorRecorder)return;directorRecorder.tick();const data=directorRecorder.export();
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download='st-battle-director-'+data.startedAt.replace(/[:.]/g,'-')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    text('director-record-status',data.samples.length+' samples / '+data.events.length+' manual actions / '+data.styleProfile.rules.length+' proposed rules exported');
  };
  $('director-record-new').onclick=()=>{if(directorRecorder){directorRecorder.reset();text('director-record-status','New recording ready.');}};
  window.addEventListener('battle-audio-error',e=>toast(e.detail));
  if(scene?.resolveWeaponHit)sim.resolveWeaponHit=(...args)=>scene.resolveWeaponHit(...args);
  window.addEventListener('battle-render-error',e=>{sim.running=false;toast(e.detail);});
  $('start').onclick=begin;$('pause').onclick=pause;$('rematch').onclick=()=>{reset();begin();};$('audio').onclick=audio;$('scan').onclick=scan;$('phaser').onclick=()=>fire('phaser');$('torpedo').onclick=()=>fire('torpedo');$('help').onclick=openHelp;$('close-help').onclick=closeHelp;
  $('quick-battle').onclick=quickBattle;$('quick-rematch').onclick=()=>{reset();quickBattle();};
  $('hide-hud-messages').onchange=()=>{if($('hide-hud-messages').checked){$('combat-callout').hidden=true;calloutUntil=0;}};
  $('plan-attack').onclick=()=>begin({planOnly:true});
  $('play-welcome-intro').onclick=e=>{e?.preventDefault();if(!audioOn||!helmSpeechEnabled)return;welcomeIntroSuppressed=false;captainNarration?.reset();updateWelcomeNarration(true);};
  $('welcome-briefing').onclick=e=>{e?.preventDefault();openHelp();};
  $('close-welcome').onclick=()=>{welcomeDismissed=true;ui();$('start').focus();};
  $('yorktown-personality').onchange=e=>{if(!replayView?.active)sim.setEnemyPersonality(e.target.value);ui();};
  $('toggle-yorktown-strategy').onclick=()=>{yorktownStrategyVisible=!yorktownStrategyVisible;ui();};
  $('launch-practice').onclick=startFreeFlight;
  $('launch-demo').onclick=startDemo;
  $('exit-demo-mode').onclick=event=>{event?.preventDefault();return exitDemo();};
  function collapseCinemaPanel(panelId,titleId,bodyId,collapsed){
    $(bodyId).hidden=collapsed;$(titleId).setAttribute('aria-expanded',String(!collapsed));
    $(titleId).title='Drag to move. Double-click to '+(collapsed?'expand':'collapse');
    $(panelId).classList.toggle('is-collapsed',collapsed);
  }
  function startDemo(){
    if(!scene||demoMode)return;
    demoReturn={bestGuess:bestGuessEnabled,takeOver:takeItFromHereEnabled,strategy:takeItFromHereStrategy,random:randomSelectionEnabled,
      panels:window.BattlePanelDocks?.visible??true,tactical:$('cinema-tactical-body').hidden,operator:$('cinema-camera-body').hidden};
    if(planner.dialog.open)planner.cancel();
    reset({preserveWelcome:true});demoMode=true;
    cinemaQAVoice?.stop();
    bestGuessEnabled=true;takeItFromHereEnabled=true;takeItFromHereStrategy='aggressive';randomSelectionEnabled=false;
    collapseCinemaPanel('cinema-tactical','cinema-tactical-title','cinema-tactical-body',true);
    collapseCinemaPanel('cinema-camera-controls','cinema-camera-title','cinema-camera-body',true);
    camera('cinematic');
    if(!sim.bestGuessPlan('aggressive')||!commitPlan(true)){exitDemo();return;}
    window.BattlePanelDocks?.setVisible(false);
    // Start the complete recorded introduction in this button's user gesture.
    // Normal battle opening speech yields to it while the action continues.
    welcomeIntroSuppressed=false;captainNarration?.reset();
    captainNarration?.updateWelcome({visible:true,enabled:audioOn&&helmSpeechEnabled&&!document.hidden,musicEnabled:audioOn&&!document.hidden,retry:true,continueWhenHidden:true});
    ui();$('exit-demo-mode').focus();
  }
  async function exitDemo(){
    if(!demoMode||!demoReturn)return;
    const previous=demoReturn;demoReturn=null;
    sim.running=false;keysClear();stopHelmSpeech();
    if(document.fullscreenElement)try{await document.exitFullscreen();}catch{}
    demoMode=false;
    bestGuessEnabled=previous.bestGuess;takeItFromHereEnabled=previous.takeOver;takeItFromHereStrategy=previous.strategy;randomSelectionEnabled=previous.random;
    collapseCinemaPanel('cinema-tactical','cinema-tactical-title','cinema-tactical-body',previous.tactical);
    collapseCinemaPanel('cinema-camera-controls','cinema-camera-title','cinema-camera-body',previous.operator);
    window.BattlePanelDocks?.setVisible(previous.panels);
    reset();saveAutomaticSettings();$('launch-demo').focus();
  }
  for(const level of ['cadet','captain','admiral'])$('difficulty-'+level).onclick=()=>{if(sim.setDifficulty(level))ui();};
  async function toggleFullscreen(){
    const playfield=replayView?.active?$('replay-dialog'):$('battle-screen');
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else if(playfield.requestFullscreen)await playfield.requestFullscreen();
      else toast('Fullscreen is not supported by this browser.');
    }catch{toast('Fullscreen could not start. Press F or double-click to try again.');}
  }
  $('battle-screen').addEventListener('dblclick',async e=>{
    if(e.target.closest?.('button,input,select,label,a,[role="slider"]'))return;
    e.preventDefault();await toggleFullscreen();
  });
  $('briefing').addEventListener('cancel',e=>{e.preventDefault();closeHelp();});$('brief-engage').onclick=()=>{closeHelp();if(!sim.result)begin();};
  $('warp').onclick=()=>{if(sim.warp()){toast('Warp complete. 30 km jump. '+sim.warpCharges+' charge'+(sim.warpCharges===1?'':'s')+' remaining.');tone(180,.7,'sine',.04,1000);}else if(sim.running&&!sim.warpUsed)toast('Warp destination obstructed. Change heading.');ui();};
  $('stop').onclick=()=>{sim.slowAhead();toast('Slow ahead. Minimum impulse maintained.');ui();};$('level').onclick=()=>{sim.player.pitch=0;sim.player.bank=0;sim.player.turnRate=0;};
  for(const field of ['heading','pitch','throttle'])$(field).addEventListener('input',e=>{if(!sim.turnBased)sim.player[field]=+e.target.value;});
  $('enterprise-speed').addEventListener('input',e=>{
    if(sim.turnBased)return;
    const maximum=125*sim.flightMobility(sim.player)*1.5;
    sim.player.throttle=B.clamp(Number(e.target.value)/10/maximum*100,-100,100);
  });
  function playIntroCue(){
    if(sim.freeFlight||introPlayed)return;introPlayed=true;
    if(demoMode){voiceStartsAt=lastFrame;return;}
    captainNarration?.stopWelcome();
    if(captainNarration){
      const cue=captainNarration.chooseOpening();
      const opening=queueHelm('battle-opening',cue.text,'',4,()=>!sim.result&&!sim.freeFlight);
      opening.clip=cue.clip;helmQueue.pop();helmQueue.unshift(opening);
    }
    voiceStartsAt=lastFrame+3000;
    if(audioOn&&window.BattleIntroAudio&&window.Audio){introAudio??=new window.BattleIntroAudio();introAudio.setEnabled(true);introAudio.playOnce();}
  }
  function commitPlan(captain=false){
    if(!scene){toast('The viewscreen must be available before committing.');return false;}
    if(planner?.hasAppliedRevision){
      if(!planner.commitApplied()){toast('These edits are no longer valid. Reopen the planner to review them.');return false;}
      sim.running=true;sim.captainEnabled=bestGuessEnabled;if(sim.captainEnabled)sim.playerMind.nextThink=0;keysClear();ui();return true;
    }
    const previous=sim.running,previousCaptain=sim.captainEnabled,fromFreeFlight=sim.freeFlight,previousTurnBased=sim.turnBased;
    const freeFlightDamage=fromFreeFlight&&(sim.enemy.lastHit>=0||sim.station.damage.length>0);
    if(fromFreeFlight){sim.freeFlight=false;sim.turnBased=true;}
    sim.running=true;sim.captainEnabled=captain===true||bestGuessEnabled;
    if(!sim.commitOrders({fromFreeFlight})){sim.running=previous;sim.captainEnabled=previousCaptain;sim.freeFlight=fromFreeFlight;sim.turnBased=previousTurnBased;toast('Configure three weapon orders before committing.');return false;}
    if(fromFreeFlight){
      cancelFiringVoice();
      if(freeFlightDamage){const mode=scene.mode;scene.reset();camera(mode);}
      else scene.clearTransientEffects?.();
    }
    playIntroCue();
    if(sim.captainEnabled)sim.playerMind.nextThink=0;
    $('start').hidden=true;keysClear();ui();return true;
  }
  function canBestGuessTurn(){
    return !!scene&&sim.turnBased&&!sim.freeFlight&&!sim.result&&['planning','review'].includes(sim.turn.phase)&&!planner?.dialog.open&&!$('briefing').open&&!replayView?.active;
  }
  function bestGuessTurn(){
    if(!canBestGuessTurn()||!sim.bestGuessPlan())return false;
    return commitPlan(true);
  }
  function randomSelectionTurn(){
    if(!canBestGuessTurn()||!sim.randomMotionPlan())return false;
    return commitPlan(false);
  }
  function strategyTurn(){
    if(!takeItFromHereStrategy||!canBestGuessTurn()||!sim.bestGuessPlan(takeItFromHereStrategy))return false;
    return commitPlan(true);
  }
  planner=new window.BattlePlanner(sim,commitPlan,()=>ui());
  planner.onQuickSetting=style=>{
    if(!takeItFromHereEnabled)return;
    takeItFromHereStrategy=style;
    saveAutomaticSettings();
    if(sim.freeFlight){planner.error('Automatic play selected. Commit plan to start combat from Free Flight.');ui();return;}
    planner.close();strategyTurn();ui();
  };
  replayView=window.battleReplay=new window.BattleReplayView(sim,{
    createScene:(host,state)=>new BattleScene(host,state),stopSound:({music=true}={})=>{stopHelmSpeech();weaponAudio?.stopAll(.03);engineAudio?.stop();yorktownEngineAudio?.stop();redAlertAudio?.stop();if(music)introAudio?.update({active:false});},changed:()=>{keysClear();ui();},error:toast,
    resetDialogue:()=>{stopReplaySpeech();replayLastSpokenPhrase='';},
    dialogue:line=>{if(line.reply==='Helm lost!')stopHelmSpeech();if(isEngineLossLine(line))engineLossQueue.push({...line,replay:true,valid:()=>true});else replayVoiceQueue.push({...line,replay:true});},voicesBusy:()=>replayVoiceSpeaking||replayVoiceQueue.length>0||!!engineLossCurrent||engineLossQueue.length>0,
    sound:eventSound
  });
  $('replay-audio').onclick=audio;

  $('open-planner').onclick=()=>{if(!bestGuessEnabled)sim.captainEnabled=false;keysClear();planner.open();};
  $('commit-next-turn').onclick=()=>{if(!$('commit-next-turn').disabled)commitPlan();};
  $('commit-next-turn').addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.code==='Space')event.stopPropagation();
  });
  function startFreeFlight(){
    if(!scene)return;
    captainNarration?.fadeWelcome();if(planner.dialog.open)planner.cancel();reset({preserveWelcome:true});sim.startFreeFlight();scene.spatialEnabled=false;scene.cinemaTacticalGridEnabled=false;syncGridButton();keysClear();ui();
    const flight=sim.player;
    toast('Free Flight: arrows steer, W/S adjust speed. Space stops Enterprise.\nDrag the mouse to adjust the camera; scroll to zoom.\nHit the escape key to hide/show the engineering panels.\nAim at K-7 or Yorktown. R fires phasers, T launches torpedoes.',false,7000,()=>{if(sim.freeFlight&&sim.player===flight)window.BattlePanelDocks?.setVisible(false);});
  }
  $('random-turn').onclick=()=>{
    if($('random-turn').disabled)return;
    bestGuessEnabled=!bestGuessEnabled;
    takeItFromHereEnabled=false;takeItFromHereStrategy=null;
    if(bestGuessEnabled)randomSelectionEnabled=false;
    if(bestGuessEnabled&&sim.maneuvering){sim.captainEnabled=true;sim.playerMind.nextThink=0;}
    saveAutomaticSettings();
    if(bestGuessEnabled&&canBestGuessTurn())bestGuessTurn();
    ui();
  };
  $('take-it-from-here').onchange=()=>{
    if($('take-it-from-here').disabled)return;
    takeItFromHereEnabled=$('take-it-from-here').checked;
    takeItFromHereStrategy=takeItFromHereEnabled?(planner.selectedPreset||sim.turn.bestGuessStyle||takeItFromHereStrategy||null):null;
    bestGuessEnabled=takeItFromHereEnabled;
    if(takeItFromHereEnabled){
      randomSelectionEnabled=false;
      if(sim.maneuvering&&!sim.freeFlight){sim.captainEnabled=true;sim.playerMind.nextThink=0;}
      planner.error(takeItFromHereStrategy?'Automatic play enabled. Commit this plan or select a Quick Pick to start.':'Select a Quick Pick strategy to start automatic play.');
      if(sim.freeFlight)planner.error(takeItFromHereStrategy?'Automatic play enabled. Commit this plan to start combat.':'Select a Quick Pick, then Commit plan to start automatic play.');
    }
    else planner.error('');
    saveAutomaticSettings();
    ui();
  };
  $('random-selection').onclick=()=>{
    if($('random-selection').disabled)return;
    randomSelectionEnabled=!randomSelectionEnabled;
    if(randomSelectionEnabled){bestGuessEnabled=false;takeItFromHereEnabled=false;takeItFromHereStrategy=null;if(canBestGuessTurn())randomSelectionTurn();}
    saveAutomaticSettings();
    ui();
  };
  $('end-pass').onclick=()=>{
    if(replayView?.active)return;
    if(planner.dialog.open)planner.cancel();
    if(!sim.endPass())return;
    keysClear();weaponAudio?.stopAll(.03);scene?.clearTransientEffects?.();
    sim.events=sim.events.filter(event=>['message','phase','action-aborted'].includes(event.type));
    ui();
  };
  $('repair-system').onchange=e=>{sim.repair(e.target.value);toast('Repair team assigned to '+e.target.value+'.');};
  document.querySelectorAll('[data-camera]').forEach(b=>b.onclick=()=>camera(b.dataset.camera));
  document.querySelectorAll('[data-power]').forEach(button=>button.onclick=()=>{Object.assign(sim.player.power,({balanced:{engines:24,shields:30,weapons:30,sensors:16},attack:{engines:18,shields:20,weapons:48,sensors:14},defend:{engines:15,shields:53,weapons:20,sensors:12},evasive:{engines:53,shields:25,weapons:10,sensors:12}})[button.dataset.power]);toast(button.textContent+' power configuration.');tone(600,.06);});
  document.querySelectorAll('[data-bias]').forEach(button=>button.onclick=()=>{const type=button.dataset.bias;if(type==='balanced')for(const a of B.arcs)sim.player.bias[a]=100/6;else{const arc=type==='threat'?B.facing(sim.player,sim.enemy):type;B.redistribute(sim.player.bias,arc,55);toast('Shield recharge diverted '+arc+'.');}tone(700,.08);});
  document.querySelectorAll('[data-hold]').forEach(button=>{button.addEventListener('pointerdown',e=>{if(sim.turnBased)return;e.preventDefault();keys[button.dataset.hold]=true;button.setPointerCapture(e.pointerId);});for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>keys[button.dataset.hold]=false);});
  const mapping={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',KeyA:'left',KeyW:'more',KeyS:'less',Space:'stop'};
  const keyCode=e=>{const key=e.key||'';return key===' '?'Space':key.length===1?'Key'+key.toUpperCase():(e.code||key);};
  addEventListener('keydown',e=>{
    const code=keyCode(e);
    // Let Enter activate the focused action through the browser's button behavior.
    // Do not also start an engagement or run the keypad camera shortcut.
    if(['Enter','NumpadEnter'].includes(code)&&(e.target.tagName==='BUTTON'||e.target.closest?.('button')))return;
    if(['voices-mute','play-welcome-intro','welcome-briefing','help'].includes(e.target.id)&&['Space','Enter'].includes(code))return;
    if(audioOn&&!e.ctrlKey&&!e.metaKey&&!e.altKey){unlockAudio();updateWelcomeNarration(true);}
    if(e.target===volumeSlider)return;
    if(code==='KeyF'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)&&!$('plan-wizard').open&&!$('briefing').open){e.preventDefault();if(!e.repeat)toggleFullscreen();return;}
    if(replayView?.active&&!e.ctrlKey&&!e.metaKey&&!e.altKey){if(e.repeat)return;if(code==='Escape'){e.preventDefault();replayView.close();}if(code==='KeyP'||code==='Space'){e.preventDefault();$('replay-play').onclick();}if(code==='KeyR')replayView.restart();if(code==='KeyB')audio();return;}
    if(scene?.mode==='cinematic'&&!$('plan-wizard').open&&!$('briefing').open&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.target.id==='show-camera-shuttles')&&!e.target.isContentEditable){
      const numpadZoom=e.code==='Numpad7'?-1:e.code==='Numpad8'?1:0;
      const take=!e.code?.startsWith('Numpad')&&cinemaTakeButtons.find(([, , ,key,physicalKey])=>key!==undefined&&(physicalKey===e.code||key===e.key));
      if((numpadZoom||take)&&!scene.cinemaDirector)scene.update?.(0,true);
      if(numpadZoom){e.preventDefault();if(scene.zoomCinemaAt)scene.zoomCinemaAt(numpadZoom);else{scene.adjustCinemaZoom?.(numpadZoom);scene.update?.(0,true);}ui();return;}
      if(take){e.preventDefault();if(!e.repeat){const [,index,bridge=false]=take;scene.takeCinemaCamera?.(index,{override:true,bridge});scene.update?.(0,true);ui();}return;}
    }
    if($('plan-wizard').open||$('briefing').open||e.ctrlKey||e.metaKey||e.altKey||(['SELECT','TEXTAREA'].includes(e.target.tagName)||(e.target.tagName==='INPUT'&&e.target.type==='checkbox')))return;
    if(code==='Escape'&&document.fullscreenElement)return;
    const toolbarNumber=/^[1-6]$/.test(e.key||'')?Number(e.key):/^Digit[1-6]$/.test(e.code||'')?Number(e.code.slice(-1)):0;
    if(toolbarNumber&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)&&!e.target.isContentEditable){
      e.preventDefault();if(e.repeat)return;
      if(toolbarNumber<=4)camera(['chase','forward','tactical','cinematic'][toolbarNumber-1]);
      else{const button=$(['toggle-ship-panels','spatial-guides'][toolbarNumber-5]);if(!button.disabled)button.click();}
      return;
    }
    const flightControl=mapping[code]||['KeyR','KeyT','KeyC','NumpadEnter'].includes(code)||code==='Enter'&&e.location===3||code==='Home'&&['attitude','power-dial'].includes(e.target.id)||['PageUp','PageDown'].includes(code)&&e.target.id==='power-dial';
    if(sim.freeFlight&&!sim.running&&!sim.result&&flightControl&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)&&!e.target.isContentEditable)pause();
    if(code==='Space'){e.preventDefault();if(!e.repeat){keys.more=false;keys.less=false;if(sim.stopEnterprise()){toast('All stop. W/S resumes impulse.');ui();}}return;}
    if(mapping[code]&&(!sim.turnBased||code==='KeyW'||code==='KeyS')){e.preventDefault();keys[mapping[code]]=true;}
    if(code==='KeyR'&&sim.freeFlight){e.preventDefault();if(!e.repeat)fire('phaser');held.add('phaser');}
    if(e.repeat)return;
    if(code==='NumpadEnter'||code==='Enter'&&e.location===3){
      e.preventDefault();keysClear();
      Object.assign(sim.player,{heading:0,pitch:0,bank:0,turnRate:0,pitchRate:0});
      camera('chase');ui();return;
    }
    if(code==='KeyN'){
      if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.target.isContentEditable)return;
      e.preventDefault();if(sim.skipManeuver()){keysClear();cancelFiringVoice();ui();}return;
    }
    if(code==='KeyD'){e.preventDefault();if(sim.selfDestruct()){keysClear();ui();}return;}
    if(code==='KeyT'){e.preventDefault();fire('torpedo');}if(code==='KeyC')scan();if(code==='KeyP')pause();if(code==='KeyV')cycleCamera();if(code==='KeyB')audio();if(code==='Enter'&&!sim.running&&!sim.result)begin();if(code==='Escape'&&sim.running)pause();
  });
  addEventListener('keyup',e=>{const code=keyCode(e);if(mapping[code])keys[mapping[code]]=false;if(code==='KeyR')held.delete('phaser');});
  addEventListener('blur',()=>{stopHelmSpeech();replayView?.pause();keysClear();engineAudio?.stop();yorktownEngineAudio?.stop();redAlertAudio?.stop();introAudio?.update({active:false});if(sim.running){sim.running=false;toast('Simulation paused while you were away.');ui();}});
  document.addEventListener('visibilitychange',()=>{updateViewscreenAudio();if(document.hidden){stopHelmSpeech();replayView?.pause();redAlertAudio?.stop();introAudio?.update({active:false});}if(document.hidden&&sim.running){sim.running=false;keysClear();}});
  function dragDial(id,onMove){let drag;const el=$(id);el.addEventListener('pointerdown',e=>{if(sim.turnBased)return;e.preventDefault();drag={x:e.clientX,y:e.clientY,heading:sim.player.heading,pitch:sim.player.pitch,throttle:sim.player.throttle};el.setPointerCapture(e.pointerId);});el.addEventListener('pointermove',e=>{if(drag)onMove(e,drag);});for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,()=>drag=null);}
  dragDial('attitude',(e,d)=>{sim.player.heading=B.wrap(d.heading+(e.clientX-d.x)*1.2);sim.player.pitch=B.clamp(d.pitch+(e.clientY-d.y)*.8,-85,85);});
  dragDial('power-dial',(e,d)=>sim.player.throttle=B.clamp(d.throttle+(d.y-e.clientY)*1.2,-100,100));
  $('attitude').addEventListener('keydown',e=>{if(e.key==='Home'&&!sim.turnBased){e.preventDefault();sim.player.heading=0;sim.player.pitch=0;sim.player.bank=0;sim.player.turnRate=0;}});
  $('power-dial').addEventListener('keydown',e=>{if(sim.turnBased)return;if(e.key==='Home'){e.preventDefault();sim.player.throttle=0;}if(e.key==='PageUp'){e.preventDefault();sim.player.throttle=B.clamp(sim.player.throttle+10,-100,100);}if(e.key==='PageDown'){e.preventDefault();sim.player.throttle=B.clamp(sim.player.throttle-10,-100,100);}});
  function attackGuidance(){
    const p=sim.player,e=sim.enemy,box=$('attack-hud');box.hidden=!!sim.result;
    $('attack-directions').setAttribute('data-turn','none');
    $('attack-turn-arrow').hidden=true;$('attack-pitch-arrow').hidden=true;
    if(sim.freeFlight){
      $('distance-hud').hidden=true;text('attack-title','FREE FLIGHT / MANUAL HELM');
      const planet=sim.planet,entrance={x:planet.x,y:planet.y,z:planet.z-planet.radius};
      const approachingHangar=p.z<planet.z-planet.radius*.7;
      const insideHangar=p.planetHangarAttitude&&p.z>=entrance.z;
      const destination=insideHangar||approachingHangar?entrance:planet;
      text('attack-turn','');
      text('attack-pitch',(insideHangar?'EXIT':approachingHangar?'HANGAR':'PLANET')+' HDG '+deg(B.bearing(p,destination))+' / PITCH '+signed(B.elevation(p,destination)));
      text('attack-solution',p.planetInterior?'MARS / INTERIOR':insideHangar?'MARS HANGAR':approachingHangar?
        'HANGAR '+(B.distance(p,entrance)/100).toFixed(1)+' KM':'ATMOSPHERE '+(Math.max(0,sim.planetClearance())/100).toFixed(1)+' KM');
      box.style.color='#79cbd7';return;
    }
    const rangeKnown=sim.contact||sim.range>=2000,rangeKm=Math.min(20,sim.range/100);
    $('distance-hud').hidden=!rangeKnown;
    $('distance-fill').style.width=(rangeKnown?Math.min(100,sim.range/20):0)+'%';
    $('distance-hud').style.color=B.targetingColor(sim,scene?.project(e).visible||false);
    text('distance-value',sim.range>=2000?'OUT OF RANGE':sim.contact?rangeKm.toFixed(1)+' KM':'NO CONTACT');
    $('distance-meter').setAttribute('aria-valuenow',rangeKnown?String(rangeKm):'0');
    $('distance-meter').setAttribute('aria-valuetext',sim.range>=2000?'Out of range: 20 kilometers or more':sim.contact?rangeKm.toFixed(1)+' kilometers':'No contact');
    text('attack-title',sim.contact&&sim.enemyRetreating?'YORKTOWN RETREATING / PURSUIT GUIDANCE':'YORKTOWN / STEERING GUIDANCE');
    if(sim.turnBased){
      const t=sim.turn,n=t.navigation,key=sim.maneuvering?t.maneuver:t.draftManeuver;
      text('attack-title','AUTO HELM / '+(B.maneuvers[key]?.name||'AWAITING FLIGHT PLAN').toUpperCase());
      text('attack-turn',!sim.maneuvering?'PLANNING / MOTION PAUSED':n?.avoiding?'AVOIDING K7':t.phase==='withdraw'?'WITHDRAWING FOR REPAIRS':t.phase==='disengage'||n?.retiring?'AUTOMATIC BREAKAWAY':n?.stage==='hiding'?'HOLDING COVER':n?.stage==='position'?'POSITIONING FOR ATTACK':'EXECUTING ATTACK RUN');
      text('attack-pitch',sim.maneuvering?'HELM UNDER PLAN CONTROL':'SELECT MANEUVER AND SHOTS');
      text('attack-solution',sim.maneuvering?sim.status(sim.nextOrder()?.weapon||'phaser'):'COMMIT YOUR FLIGHT PLAN');
      box.style.color='#79cbd7';return;
    }
    if(sim.range>=2000){
      text('attack-turn','YORKTOWN OUT OF RANGE');text('attack-pitch','');text('attack-solution','20 KM LIMIT / CLOSE DISTANCE TO REACQUIRE');box.style.color='#a8b7c5';return;
    }
    if(!sim.contact){
      text('attack-turn','CONTACT LOST');text('attack-pitch','');text('attack-solution','RESTORE SENSORS / ACTIVE SCAN [C]');box.style.color='#a8b7c5';return;
    }
    const breaking=sim.turnBased&&sim.turn.phase==='disengage',aim=breaking?{x:p.x-(e.x-p.x),y:p.y-(e.y-p.y),z:p.z-(e.z-p.z)}:e;
    if(breaking)text('attack-title','BREAKAWAY / STEER AWAY FROM YORKTOWN');
    const yaw=B.delta(p.heading,B.bearing(p,aim)),pitch=B.elevation(p,aim)-p.pitch;
    const horizontal=Math.hypot(e.x-p.x,e.z-p.z);
    const turnNeeded=horizontal>=1&&Math.abs(yaw)>3,pitchNeeded=Math.abs(pitch)>3;
    $('attack-directions').setAttribute('data-turn',turnNeeded?(yaw>0?'right':'left'):'none');
    $('attack-turn-arrow').hidden=!turnNeeded;text('attack-turn-arrow',yaw>0?'\u2192':'\u2190');
    $('attack-pitch-arrow').hidden=!pitchNeeded;text('attack-pitch-arrow',pitch>0?'\u2191':'\u2193');
    text('attack-turn',!turnNeeded?'HEADING ALIGNED':(yaw>0?'RIGHT ':'LEFT ')+Math.round(Math.abs(yaw))+'\u00b0');
    // Pitch arrows show nose direction; flight controls remain inverted.
    text('attack-pitch',!pitchNeeded?'PITCH ALIGNED':(pitch>0?'NOSE UP ':'NOSE DOWN ')+Math.round(Math.abs(pitch))+'\u00b0');
    const solution=sim.lock&&sim.range<=1500;
    box.style.color=solution?'#79f0a3':'#ffad45';
    text('attack-solution',sim.stationTrace(p,e)?'K7 BLOCKING SHOT / MANEUVER AROUND STATION':solution?'PHASER ARC + RANGE / FIRE [F]':sim.range>1500?'CLOSE DISTANCE / '+(sim.range/100).toFixed(1)+' KM':'');
    if(sim.turnBased)text('attack-solution',breaking?'WEAPONS HOLD / FOLLOW BREAKAWAY GUIDANCE':sim.maneuvering?sim.status(sim.nextOrder()?.weapon||'phaser')+' / AUTO SHOT':sim.turn.phase.toUpperCase()+' / SET YOUR ATTACK PLAN');
  }
  function meter(id,value){$(id).style.width=B.clamp(value)+'%';}
  let nextTurnFocusTurn,nextTurnFocusNumber;
  function updateLiveCamera(){
    const activeScene=replayView?.active?replayView.scene:scene;
    const name=activeScene?.mode==='tactical'&&activeScene.cinemaRigLabel?.()?activeScene.cinemaRigLabel():
      activeScene?.mode==='cinematic'?
      activeScene.sim?.replayShot?.cinemaCloseup?'DETAIL CAMERA':activeScene.cinemaRigLabel?.()??['A / WIDE','B / ENTERPRISE','C / YORKTOWN','ENTERPRISE POV','ENTERPRISE CHASE','CHASE / REAR QUARTER'][activeScene.cinemaDirector?.active??0]:
      ({chase:'CHASE',forward:'FORWARD',tactical:'TACTICAL'})[activeScene?.mode]||'CHASE';
    text('live-camera-name',name);
  }
  function ui(){
    updateLiveCamera();
    $('game-shell').classList.toggle('demo-mode',demoMode);$('exit-demo-mode').hidden=!demoMode;
    if(!sim.running&&!sim.result)stopHelmSpeech({welcome:false});
    $('game-shell').classList.toggle('cinema-view',scene?.mode==='cinematic'&&!replayView?.active);
    const standby=!sim.freeFlight&&!sim.result&&!sim.turn.orders&&!$('start').hidden&&!planner?.dialog.open;
    $('launch-card').hidden=!standby||welcomeDismissed;$('battle-screen').classList.toggle('standby',standby&&!welcomeDismissed);updateWelcomeNarration();
    $('play-welcome-intro').setAttribute('aria-disabled',String(!audioOn||!helmSpeechEnabled));
    $('quick-battle').disabled=!scene;
    $('plan-attack').disabled=!scene;
    $('launch-demo').disabled=!scene;
    for(const level of ['cadet','captain','admiral'])$('difficulty-'+level).setAttribute('aria-pressed',String(sim.difficulty===level));
    text('difficulty-note',({cadet:'Forgiving enemy fire. Learn the ship, find your opening.',captain:'A balanced duel. Outsmart Yorktown and bring your crew home.',admiral:'Punishing enemy fire. Bigger risk, bigger scores.'})[sim.difficulty]);
    text('career-summary',`PERSONAL BEST ${career.best.toLocaleString()} / ${career.wins} WINS`);
    text('launch-objective',sim.challengeDescription);
    $('score-strip').hidden=!!sim.freeFlight;text('score-value',sim.battleStats.score.toLocaleString());text('chain-value',sim.activeChain>1?'CHAIN '+sim.activeChain:'BUILD A CHAIN');text('best-value',career.best.toLocaleString());
    text('battle-objective',sim.player.hull<25?'SURVIVE: repair or withdraw.':sim.enemy.hull<25?'FINISH YORKTOWN — keep your shields facing the threat.':Object.values(sim.enemy.shields).some(value=>value<25)?'BREACH OPEN — strike hull or critical systems.':'');
    $('battle-objective').hidden=!$('battle-objective').textContent;
    if(scene)scene.engineTrailsEnabled=!planner?.dialog.open;
    text('phaser-key',sim.freeFlight?'R':'');
    attackGuidance();replayView?.refresh();
    const p=sim.player,e=sim.enemy,contact=sim.contact,sensorDetail=sim.yorktownTelemetry,detail=sensorDetail||yorktownStrategyVisible;
    const t=sim.turn,planning=['planning','review'].includes(t.phase),live=['approach','attack'].includes(t.phase);
    $('cinema-turn').hidden=scene?.mode!=='cinematic'||!sim.turnBased||!!sim.freeFlight||!!sim.result||!!replayView?.active||standby;
    text('cinema-turn-title',`ENTERPRISE / TURN ${t.number} / ${t.phase.toUpperCase()}`);
    const cinemaRoutes=t.maneuvers||t.draftManeuvers,cinemaOrders=t.orders||t.draft;
    const cinemaLines=[
      ...(cinemaRoutes||[]).flatMap((key,i)=>key?[{label:`M${i+1}: ${B.maneuvers[key].name}${!planning&&i===t.stageIndex?' (active)':''}`,active:!planning&&i===t.stageIndex}]:[]),
      ...(cinemaOrders||[]).flatMap((order,i)=>order?.weapon?[{label:`${i+1}. ${order.weapon==='phaser'?'Phasers':'Torpedo'} / ${B.targets[order.target]||order.target}${order.status?' / '+order.status:''}`,active:!planning&&order===sim.nextOrder()}]:[])
    ],cinemaDetails=$('cinema-turn-details'),cinemaSignature=JSON.stringify(cinemaLines);
    if(cinemaDetails.cinemaSignature!==cinemaSignature){
      cinemaDetails.cinemaSignature=cinemaSignature;
      cinemaDetails.replaceChildren(...cinemaLines.map(line=>{const row=document.createElement('span');row.textContent=line.label;if(line.active)row.classList.add('current-action');return row;}));
    }
    $('game-shell').classList.toggle('auto-helm',sim.turnBased);
    text('auto-flight-plan',t.phase==='closing'?'Initial approach / weapons hold':planning?'Up to two maneuvers / one turn':`M${t.stageIndex+1} / ${B.maneuvers[t.maneuver]?.name||'Breakaway'}`);
    text('auto-flight-speed',fmt(Math.abs(p.speed)*10)+' M/S'+(p.speed<0?' ASTERN':''));
    const speedSlider=$('enterprise-speed'),speedLabel=fmt(Math.abs(p.speed)*10)+' M/S'+(p.speed<0?' ASTERN':'');
    if(document.activeElement!==speedSlider)speedSlider.value=String(Math.round(p.speed*10));
    speedSlider.disabled=sim.turnBased;speedSlider.setAttribute('aria-valuetext',speedLabel);
    speedSlider.title=sim.turnBased?'Current speed / hold W or S to override; release to resume the plan':'Set speed / astern to ahead';
    text('enterprise-speed-value',speedLabel);
    text('auto-flight-stage',planning?'Select a maneuver in the attack wizard.':'Automatic helm / '+t.phase.toUpperCase()+(p.speedIntent?' / '+p.speedIntent:''));
    text('live-maneuver',t.phase==='closing'?`Approaching Yorktown / ${Math.ceil(t.remaining)}s`:planning?'Plan one or two maneuvers':`M${t.stageIndex+1} / ${B.maneuvers[t.maneuver]?.name||'Breakaway'}`);
    for(const field of ['heading','pitch','throttle','level','stop'])$(field).disabled=sim.turnBased;
    for(const id of ['attitude','power-dial']){$(id).setAttribute('aria-disabled',String(sim.turnBased));$(id).tabIndex=sim.turnBased?-1:0;}
    document.querySelectorAll('[data-hold]').forEach(button=>button.disabled=sim.turnBased);
    text('pass-phase',`TURN ${t.number} / ${t.phase.toUpperCase()}`);text('pass-clock',t.phase==='review'?'-':Math.ceil(t.remaining)+'s');
    $('pass-clock').setAttribute('role',t.phase==='review'?'status':'timer');
    text('pass-instruction',({planning:'Choose up to two maneuvers and assign attacks, then Commit.',approach:'Automatic helm is positioning for your attack plan.',attack:'Automatic helm is executing the shot sequence.',withdraw:'Withdrawing. Repair crews prioritize damage when clear of fire.',disengage:'Automatic breakaway. Weapons hold.',review:'Review the complete turn and plan up to two maneuvers.'})[t.phase]);
    if(t.maneuver==='direct'&&t.assaultTiming&&!t.assaultTiming.started&&['approach','attack'].includes(t.phase)){
      const order=sim.nextPlannedOrder();
      if(order)text('pass-instruction',`Closing to ${(order.range/100).toFixed(1)} km. The ${Math.round(t.stageDuration)}-second Direct Assault attack window begins at that range.`);
    }
    text('orders-summary',t.orders?'COMMITTED PLAN / LIVE EXECUTION':'DRAFT / CHOOSE A FLIGHT PLAN');
    if(t.phase==='closing'){
      text('pass-phase','INITIAL APPROACH');
      text('pass-instruction',`Closing on Yorktown for ${B.TURN.closing} seconds. Weapons hold; committed plans take over afterward.`);
      text('orders-summary','COMMITTED PLAN / WAITING FOR APPROACH');
    }
    const combo=e.phaserCombo,opening=!planning&&!sim.result&&e.hull>0&&combo?.source===p.name&&combo.turn===t.number&&combo.hits>=2&&!combo.used&&combo.until>sim.time;
    text('salvo-state',`PHASERS ${t.spent.player.phaser} / TORPEDOES ${t.spent.player.torpedo} FIRED / ${p.torpedoes} TORPEDOES LEFT`+(opening?` / ${combo.arc.toUpperCase()} DISRUPTED ${Math.ceil(combo.until-sim.time)}s`:''));
    if(planner?.hasAppliedRevision)text('pass-instruction','Changes saved. Select Commit in the planner to execute and resume.');
    $('spatial-guides').hidden=false;
    $('random-turn').disabled=!scene||!sim.turnBased||!!sim.freeFlight||!!sim.result;
    $('random-turn').setAttribute('aria-checked',String(bestGuessEnabled));
    $('take-it-from-here').checked=takeItFromHereEnabled;
    const editingFreeFlightPlan=!!(scene&&sim.freeFlight&&planner?.dialog.open&&planner.openWasFreeFlight&&!sim.result);
    $('take-it-from-here').disabled=$('random-turn').disabled&&!editingFreeFlightPlan;
    text('best-guess-state',bestGuessEnabled?'ON':'OFF');
    $('random-selection').disabled=$('random-turn').disabled;
    $('random-selection').setAttribute('aria-checked',String(randomSelectionEnabled));
    text('random-selection-state',randomSelectionEnabled?'ON':'OFF');
    $('open-planner').disabled=!scene||!!sim.result;
    const nextTurn=$('commit-next-turn');
    nextTurn.disabled=!scene||!sim.turnBased||!!sim.freeFlight||!!sim.result||t.phase!=='review'||!sim.planReady()||!!planner?.dialog.open||!!$('briefing').open||!!replayView?.active;
    const nextAction=String(!nextTurn.disabled);
    if(nextTurn.getAttribute('data-next-action')!==nextAction)nextTurn.setAttribute('data-next-action',nextAction);
    if(!nextTurn.disabled&&(nextTurnFocusTurn!==t||nextTurnFocusNumber!==t.number)){
      nextTurnFocusTurn=t;nextTurnFocusNumber=t.number;nextTurn.focus({preventScroll:true});
    }
    planner?.refresh();
    $('captain-advice').hidden=!sim.captainEnabled;text('captain-advice',sim.captainEnabled?'ENTERPRISE CAPTAIN / '+sim.captainStatus:'');
    $('damage-review').hidden=t.phase!=='review';
    if(t.report){
      const describe=(r,label,known)=>!known?label+': telemetry unavailable.':label+': hull -'+r.hull.toFixed(1)+'%; '+Object.entries(r.shields).filter(([,v])=>v>.05).map(([k,v])=>k+' shield -'+v.toFixed(0)+'%').concat(Object.entries(r.integrity).filter(([,v])=>v>.05).map(([k,v])=>B.targets[k]+' -'+v.toFixed(1)+'%'),r.reactor>.05?['reactor -'+r.reactor.toFixed(1)+'%']:[]).join(', ');
      text('review-player',describe(t.report[0],'Enterprise',true));text('review-enemy',describe(t.report[1],'Yorktown',detail));
    }
    text('component-state',`BRIDGE ${fmt(p.integrity.bridge)}% / MAIN ENGINES ${fmt(p.integrity.mainEngines)}%`);
    $('pass-panel').hidden=!!sim.result||!!sim.freeFlight;
    $('end-pass').disabled=!sim.turnBased||!!sim.result||planning||t.phase==='closing'||!!replayView?.active;
    $('warp').disabled=!sim.running||!sim.maneuvering||!!sim.result||sim.warpUsed||t.phase==='closing';
    text('warp',sim.warpUsed?'WARP CHARGES SPENT':'WARP 30 KM / '+sim.warpCharges+' CHARGE'+(sim.warpCharges===1?'':'S'));
    const critical=!sim.freeFlight&&p.hull>0&&p.hull<25&&!sim.result;
    $('hull-warning').hidden=!critical;$('battle-screen').classList.toggle('hull-critical',critical);
    text('alert-label',sim.freeFlight?'FREE FLIGHT':critical?'RED ALERT':sim.result?'BATTLE COMPLETE':sim.running?'ENGAGED':'STAND BY');updateRedAlert();updateIntroAudio();
    text('hull-warning-detail',Math.round(p.hull)+'% HULL / REINFORCE SHIELDS OR DISENGAGE');
    text('helm-turn-state',sim.turnBased?'AUTO HELM':Math.abs(p.turnRate)<.05?'MANUAL CONN':'TURN '+(p.turnRate>0?'RIGHT ':'LEFT ')+Math.abs(p.turnRate).toFixed(0)+' DEG/S');
    text('hud-heading',deg(p.heading));text('hud-pitch',signed(p.pitch));text('hud-speed',fmt(Math.abs(p.speed)*10)+(p.speed<0?' ASTERN':' M/S'));
    text('dial-heading',deg(p.heading));text('dial-power',fmt(p.throttle)+'%');text('drive-state',p.fullStop?'ALL STOP':p.throttle===0?'SLOW AHEAD':p.throttle<0?'REVERSE':'IMPULSE');$('power-dial').style.setProperty('--power',Math.abs(p.throttle)*2.8+'deg');
    $('attitude-grid').style.transform=`translateY(${p.pitch*.55}px) rotate(${-p.bank*70}deg)`;$('attitude').setAttribute('aria-valuenow',String(fmt(p.heading)));$('attitude').setAttribute('aria-valuetext',deg(p.heading)+' heading, '+signed(p.pitch)+' pitch');$('power-dial').setAttribute('aria-valuenow',String(fmt(p.throttle)));
    for(const field of ['heading','pitch','throttle']){if(document.activeElement!==$(field))$(field).value=fmt(p[field]);text(field+'-value',field==='heading'?deg(p.heading):field==='pitch'?signed(p.pitch):fmt(p.throttle)+'%');}
    text('target-range',detail?(sim.range/100).toFixed(2)+' KM':'—.— KM');text('target-bearing',detail?deg(B.bearing(p,e))+' / '+signed(B.elevation(p,e)):'— / —');
    text('sensor-state',!sensorDetail?'SENSORS DAMAGED':sim.enemyRetreating?'RETREATING':e.hull<25?'CRITICAL':'TRACKING');$('sensor-state').classList.toggle('danger',!sensorDetail);
    const enemyPending=t.enemyOrders?.some(order=>order.status==='pending');
    const enemyFiring=t.enemyOrders?.some(order=>order.weapon==='phaser'&&order.firedAt!==undefined&&sim.time<order.firedAt+B.PHASER_DURATION)||sim.projectiles.some(projectile=>projectile.from===e.name);
    const enemyEnded=!!sim.result||sim.turnBased&&(t.phase==='review'||t.phase==='disengage'||!planning&&(!enemyPending&&!enemyFiring||sim.enemyRetreating));
    const enemyPlanState=!detail?'UNKNOWN':sim.freeFlight?(e.hull>0?'ORBITING K7':'DESTROYED'):enemyEnded?'END TURN':planning&&sim.turnBased?'PLANNING':'EXECUTING PLAN';
    text('yorktown-plan-state',enemyPlanState);$('yorktown-plan-state').setAttribute('data-status',!detail?'unknown':enemyEnded?'ended':enemyPlanState==='EXECUTING PLAN'?'executing':'standby');

    const enemyPlan=t.enemyOrders||[],enemyNext=enemyPlan.findIndex(order=>order.status==='pending');
    $('yorktown-plan-progress').hidden=!detail||sim.freeFlight||!sim.turnBased||!enemyPlan.length;
    text('yorktown-plan-progress','ATTACK '+(enemyNext<0?enemyPlan.length:enemyNext+1)+' OF '+enemyPlan.length);

    $('yorktown-personality').value=sim.enemyPersonality;
    $('k7-hull').value=sim.station.hull??100;text('k7-condition',sim.station.destroyed?'DESTROYED':Math.round(sim.station.hull??100)+'%');
    $('yorktown-personality').disabled=!!sim.result||!!replayView?.active;
    $('yorktown-strategy-details').hidden=!yorktownStrategyVisible;
    $('toggle-yorktown-strategy').setAttribute('aria-expanded',String(yorktownStrategyVisible));
    text('toggle-yorktown-strategy',yorktownStrategyVisible?'Hide Yorktown Strategy':'Show Yorktown Strategy');
    if(yorktownStrategyVisible){
      const mind=sim.enemyMind,returning=mind.reengageUntil>sim.time;
      const tactic=sim.result?'Engagement complete':sim.freeFlight?(e.hull>0?'Orbiting K7':'Destroyed'):planning&&sim.turnBased?'Planning next attack':returning?'Re-engaging / '+(B.maneuvers[mind.returnManeuver]?.name||'Turning back'):sim.enemyRetreating?'Retreating and repairing':sim.turnBased&&!enemyPending?'Holding engagement range':mind.evadeUntil>sim.time?'Evasive maneuver':e.tactic||'Pursuing Enterprise';
      text('yorktown-strategy-tactic',tactic);
      const orders=$('yorktown-strategy-orders');
      const strategyKey=JSON.stringify([sim.freeFlight,sim.turnBased,sim.enemyPersonality,enemyNext,enemyEnded,enemyPlan.map(order=>[order.weapon,order.target,order.range,order.status,order.attackArc])]);
      if(strategyKey!==yorktownStrategyRenderKey){
      yorktownStrategyRenderKey=strategyKey;orders.replaceChildren();
      if(sim.freeFlight||!t.enemyOrders?.length){
        const item=document.createElement('li');item.textContent=sim.freeFlight?'Weapons hold.':sim.turnBased?'Attack plan available after Commit.':'Adaptive fire at Enterprise.';orders.append(item);
      }else{
        const index=enemyNext<0?enemyPlan.length-1:enemyNext,order=enemyPlan[index];
        const item=document.createElement('li'),title=document.createElement('strong'),note=document.createElement('span');
        const status=order.status==='pending'?(!enemyEnded?'NEXT':'PENDING'):(order.status||'pending').toUpperCase();
        const warpSide=order.attackArc;
        const targetName=order.station?'K-7 station':sim.enemyPersonality==='hunter'&&order.target==='mainEngines'&&['port','starboard'].includes(warpSide)?warpSide[0].toUpperCase()+warpSide.slice(1)+' warp engine':B.targets[order.target]||order.target;
        title.textContent='Attack '+(index+1)+': '+B.weaponSpecs[order.weapon].name+' -> '+targetName;
        note.textContent='Attack '+(index+1)+' / '+(order.range/100).toFixed(1)+' km / '+status;
        item.setAttribute('data-status',status==='NEXT'?'next':order.status);
        item.append(title,note);orders.append(item);
      }
      }
    }

    text('yorktown-damage-hull',detail?fmt(e.hull)+'%':'UNKNOWN');meter('yorktown-damage-hull-bar',detail?e.hull:0);
    for(const key of ['engines','mainEngines','bridge','sensors']){text('yorktown-system-'+key,detail?fmt(e.integrity[key])+'%':'--');$('yorktown-system-'+key).style.color=detail&&e.integrity[key]<30?'var(--red)':'var(--text)';}
    text('yt-reactor',detail?fmt(e.reactor)+' / 100 GW':'UNKNOWN');meter('yt-reactor-bar',detail?e.reactor:0);
    for(const key of B.systems){updateIntegrity('yorktown',key,e.integrity[key],detail);text('yt-intact-'+key,detail?fmt(e.integrity[key])+'% intact':'UNKNOWN');text('yt-power-'+key,detail?fmt(e.power[key])+'% / '+sim.output(e,key).toFixed(1)+' GW':'UNKNOWN');$('yt-stack-'+key).style.width=detail?e.power[key]+'%':'0%';}
    text('yt-repair',detail?'REPAIR: '+B.targets[e.repair]+' / '+e.repairBudget.toFixed(0)+' parts':'Repair telemetry unavailable');
    text('yt-propulsion',detail?'SPEED '+fmt(Math.abs(e.speed)*10)+' M/S':'Propulsion telemetry unavailable');
    for(const arc of B.arcs){
      text('yt-shield-'+arc,detail?fmt(e.bias[arc])+'%':'UNKNOWN');
      text('yorktown-svg-'+arc,detail?fmt(e.shields[arc])+'%':'--');
      $('yorktown-arc-'+arc).style.stroke=!detail?'#626970':e.shields[arc]<25?'var(--red)':e.shields[arc]<55?'var(--amber)':'var(--cyan)';
    }
    text('yt-generator-integrity',detail?'GENERATOR INTEGRITY '+fmt(e.integrity.shields)+'%':'Generator integrity unknown');
    const enemyMinimum=Math.min(...Object.values(e.shields));
    text('yt-shield-status',!detail?'UNKNOWN':enemyMinimum<25?'BREACH RISK':enemyMinimum<55?'WEAKENED':'NOMINAL');
    text('yt-phasers',detail?sim.status('phaser',e,p):'UNKNOWN');meter('yt-phaser-charge',detail?(1-e.cooldown.phaser/1.65)*100:0);
    text('yt-torpedoes',detail?e.torpedoes+' / 24':'UNKNOWN');text('yt-torpedo-status',detail?sim.status('torpedo',e,p):'Weapons telemetry unavailable');
    text('yt-capacitor',detail?fmt(e.capacitor)+'%':'UNKNOWN');meter('yt-capacitor-bar',detail?e.capacitor:0);
    text('yt-heat',detail?fmt(e.heat)+'%':'UNKNOWN');meter('yt-heat-bar',detail?e.heat:0);
    text('yt-weapons-integrity',detail?'WEAPONS INTEGRITY '+fmt(e.integrity.weapons)+'%':'Weapons integrity unknown');
    text('sensor-note',yorktownStrategyVisible?'Strategy view / full Yorktown stats':detail?'Live telemetry / all ranges':'Enterprise sensors damaged / repair to restore stats');
    $('scan').disabled=!sim.running||!sim.maneuvering||sim.result||p.cooldown.scan>0||sim.output(p,'sensors')<3.5||p.capacitor<12;$('scan').firstChild.textContent=p.cooldown.scan>0?'◎ SWEEP '+Math.ceil(p.cooldown.scan)+'s ':'◎ ACTIVE SCAN ';
    for(const a of B.arcs){text('shield-'+a,fmt(p.shields[a])+'%');if(document.activeElement!==$('bias-'+a))$('bias-'+a).value=p.bias[a];$('bias-'+a).setAttribute('aria-valuetext',fmt(p.bias[a])+'% recharge allocation, '+fmt(p.shields[a])+'% shield strength');if($('svg-'+a)){text('svg-'+a,fmt(p.shields[a])+'%');$('arc-'+a).style.stroke=p.shields[a]<25?'var(--red)':p.shields[a]<55?'var(--amber)':'var(--cyan)';}}
    const minimum=Math.min(...Object.values(p.shields));text('shield-status',minimum<25?'BREACH RISK':minimum<55?'WEAKENED':'NOMINAL');$('shield-status').classList.toggle('danger',minimum<25);
    for(const key of B.systems){updateIntegrity('enterprise',key,p.integrity[key]);text('integrity-'+key,fmt(p.integrity[key])+'% intact');$('integrity-'+key).style.color=p.integrity[key]<30?'var(--red)':'var(--muted)';if(document.activeElement!==$('power-'+key))$('power-'+key).value=p.power[key];text('output-'+key,fmt(p.power[key])+'%');$('stack-'+key).style.width=p.power[key]+'%';$('power-'+key).setAttribute('aria-valuetext',fmt(p.power[key])+'% allocated, '+sim.output(p,key).toFixed(1)+' GW effective, '+fmt(p.integrity[key])+'% integrity');$('power-'+key).title=fmt(p.integrity[key])+'% system integrity · '+sim.output(p,key).toFixed(1)+' GW effective';}
    const reserve=p.energyReserve,energyActive=sim.running&&!sim.result&&(!sim.turnBased||sim.maneuvering),energyRate=energyActive?p.energyRate:0;
    text('energy-reserve-value',reserve.toFixed(1)+'%');meter('energy-reserve-bar',reserve);
    $('energy-reserve-meter').setAttribute('aria-valuenow',reserve.toFixed(1));
    $('energy-reserve-meter').setAttribute('aria-valuetext',reserve.toFixed(1)+' percent energy reserve');
    $('energy-reserve-bar').style.background=reserve<20?'var(--red)':reserve<40?'var(--amber)':'var(--cyan)';
    text('energy-reserve-status',reserve<20?'CRITICAL / CONSERVE ENERGY':reserve<40?'LOW RESERVE':!energyActive?'STAND BY':reserve>=99.95&&energyRate>=0?'FULL':energyRate<-.01?'DRAINING':energyRate>.01?'RECHARGING':'STEADY');
    text('energy-reserve-rate',energyActive&&!(reserve>=99.95&&energyRate>0)?(energyRate>=0?'+':'')+energyRate.toFixed(1)+'% / s':'0.0% / s');
    text('reactor-value',fmt(p.reactor)+' / 100 GW');text('reactor-note',p.reactor<50?'CRITICAL':p.reactor<85?'DEGRADED':'STABLE');$('reactor-note').classList.toggle('danger',p.reactor<50);text('hull-value',fmt(p.hull)+'%');meter('hull-bar',p.hull);$('hull-bar').style.background=p.hull<30?'var(--red)':'var(--cyan)';text('repair-stock',p.repairBudget.toFixed(0)+' parts');$('repair-system').disabled=sim.turnBased&&t.phase==='withdraw';if(document.activeElement!==$('repair-system'))$('repair-system').value=p.repair;
    text('capacitor-value',fmt(p.capacitor)+'%');meter('capacitor-bar',p.capacitor);text('heat-value',fmt(p.heat)+'%');meter('heat-bar',p.heat);meter('phaser-charge',(1-p.cooldown.phaser/1.65)*100);
    for(const type of ['phaser','torpedo']){const status=sim.status(type,sim.player,sim.enemy,false);$(type).disabled=status!=='READY';$(type).title=status;if(type==='phaser')text('phaser-status',status);else text('torpedo-count',p.cooldown.torpedo>0?Math.ceil(p.cooldown.torpedo)+'s RELOAD':p.torpedoes+' / 24');}
    [...$('magazine').children].forEach((i,index)=>i.classList.toggle('empty',index>=Math.ceil(p.torpedoes/2)));
    text('lock-state',sim.lock?'TARGET ACQUIRED':!contact?'NO SENSOR LOCK':'NO FIRING SOLUTION');$('lock-state').style.color=sim.lock?'var(--cyan)':'var(--red)';
    const pauseLabel=sim.running?'Ⅱ <span>Pause</span>':'▷ <span>Resume</span>';
    if($('pause').innerHTML!==pauseLabel)$('pause').innerHTML=pauseLabel;
    if(sim.result&&endingElapsed<B.DESTRUCTION_DURATION)$('result').hidden=true;
    if(sim.result&&endingElapsed>=B.DESTRUCTION_DURATION&&$('result').hidden){$('result').hidden=false;text('result-kicker',sim.result==='victory'?'TACTICAL OBJECTIVE COMPLETE':'COMMAND SIGNAL LOST');text('result-title',sim.result==='victory'?'Yorktown neutralized.':'Enterprise lost.');text('result-description',`Engagement ${time(sim.time)} · ${sim.shots} weapons fired · Enterprise hull ${fmt(p.hull)}%`);renderDebrief();}
  }
  const cinemaTacticalDefaultZoom=Math.exp(-6*120*.0015);
  let cinemaTacticalSize,cinemaTacticalProjection,cinemaTacticalZoom=cinemaTacticalDefaultZoom;
  const cinemaTacticalOrbit={yaw:.55,elevation:.65};
  const cinemaTacticalPan={x:0,z:0};
  const cinemaTakeButtons=[
    ['cinema-take-a',0,false,'8','Digit8'],
    ['cinema-take-b',1,false,'9','Digit9'],
    ['cinema-take-c',2,false,'0','Digit0'],
    ['cinema-take-d',6,false,'-','Minus'],
    ['camera-operator-take-d',6,false],
    ['cinema-bridge-pass',1,true,'=','Equal'],
    ['cinema-take-auto',null]
  ];
  for(const [id,index,bridge] of cinemaTakeButtons){
    const button=$(id);
    button.addEventListener('click',event=>{event.stopPropagation();scene?.takeCinemaCamera(index,{bridge});});
    for(const type of ['pointerdown','dblclick'])button.addEventListener(type,event=>event.stopPropagation());
  }
  for(const [panelId,titleId,bodyId] of [['cinema-tactical','cinema-tactical-title','cinema-tactical-body'],['cinema-camera-controls','cinema-camera-title','cinema-camera-body']]){
    const title=$(titleId),body=$(bodyId),moveWithKey=makeCinemaPanelDraggable($(panelId),title);
    const toggle=event=>{
      event.preventDefault();event.stopPropagation();body.hidden=!body.hidden;
      title.setAttribute('aria-expanded',String(!body.hidden));title.title='Drag to move. Double-click to '+(body.hidden?'expand':'collapse');
      $(panelId).classList.toggle('is-collapsed',body.hidden);
    };
    title.addEventListener('dblclick',toggle);
    title.addEventListener('keydown',event=>{if(moveWithKey(event))return;if(event.key==='Enter'||event.key===' '){toggle(event);}});
    title.addEventListener('click',event=>{if(event.detail===0)toggle(event);});
  }
  function makeCinemaPanelDraggable(panel,header){
    let drag=null,moved=false;
    const position={x:0,y:0};
    header.title='Drag to move. Double-click to collapse. Arrow keys move the panel.';
    function move(dx,dy){
      const screen=$('battle-screen'),bounds=screen.getBoundingClientRect(),rect=panel.getBoundingClientRect();
      if(!bounds.width||!bounds.height||!rect.width||!rect.height)return;
      const scale=bounds.width/screen.clientWidth||1;
      position.x+=B.clamp(dx,(bounds.left-rect.left)/scale,(bounds.left+bounds.width-rect.left-rect.width)/scale);
      position.y+=B.clamp(dy,(bounds.top-rect.top)/scale,(bounds.top+bounds.height-rect.top-rect.height)/scale);
      panel.style.transform=`translate(${position.x}px, ${position.y}px)`;
    }
    header.addEventListener('pointerdown',event=>{
      if(event.button>0)return;
      event.preventDefault();event.stopPropagation();
      drag={x:event.clientX,y:event.clientY};
      header.setPointerCapture(event.pointerId);header.classList.add('is-dragging');
    });
    header.addEventListener('pointermove',event=>{
      if(!drag)return;
      event.preventDefault();event.stopPropagation();
      const screen=$('battle-screen'),scale=screen.getBoundingClientRect().width/screen.clientWidth||1;
      const dx=(event.clientX-drag.x)/scale,dy=(event.clientY-drag.y)/scale;
      if(dx||dy){moved=true;move(dx,dy);}
      drag={x:event.clientX,y:event.clientY};
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])header.addEventListener(type,()=>{drag=null;header.classList.remove('is-dragging');});
    new ResizeObserver(()=>{if(moved)move(0,0);}).observe($('battle-screen'));
    new ResizeObserver(()=>{if(moved)move(0,0);}).observe(panel);
    // Enter/Space still collapse the panel; arrows move only the focused panel.
    return event=>{
      const direction={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[event.key];
      if(!direction)return false;
      event.preventDefault();event.stopPropagation();moved=true;move(...direction);return true;
    };
  }
  $('cinema-tactical').title='Drag the header to move. Drag the map to orbit. Scroll to zoom. Double-click the map to reset.';
  let cinemaTacticalDrag=null;
  const cinemaMap=$('cinema-tactical-map');
  cinemaMap.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();cinemaTacticalDrag={x:event.clientX,y:event.clientY,...cinemaTacticalOrbit};cinemaMap.setPointerCapture(event.pointerId);});
  cinemaMap.addEventListener('pointermove',event=>{if(!cinemaTacticalDrag)return;event.stopPropagation();cinemaTacticalOrbit.yaw=cinemaTacticalDrag.yaw-(event.clientX-cinemaTacticalDrag.x)*.01;cinemaTacticalOrbit.elevation=B.clamp(cinemaTacticalDrag.elevation+(event.clientY-cinemaTacticalDrag.y)*.008,-1.45,1.45);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])cinemaMap.addEventListener(type,()=>{cinemaTacticalDrag=null;});
  $('cinema-tactical').addEventListener('wheel',event=>{
    if($('cinema-tactical-body').hidden||!cinemaTacticalProjection||!event.deltaY)return;
    event.preventDefault();event.stopPropagation();
    const view=cinemaTacticalProjection,rect=$('cinema-tactical-map').getBoundingClientRect();
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?view.h:1);
    const next=B.clamp(cinemaTacticalZoom*Math.exp(-delta*.0015),.25,8),ratio=next/cinemaTacticalZoom;
    // Keep the world point under the mouse in place while changing map scale.
    const x=B.clamp((event.clientX-rect.left)/rect.width,0,1)*view.w-view.w/2;
    const z=B.clamp((event.clientY-rect.top)/rect.height,0,1)*view.h-view.h/2;
    const u=x/view.scale*(1-1/ratio),v=-z/view.scale*(1-1/ratio),{right,up}=view,det=right.x*up.z-right.z*up.x;
    if(Math.abs(det)>.15){cinemaTacticalPan.x+=(u*up.z-right.z*v)/det;cinemaTacticalPan.z+=(right.x*v-u*up.x)/det;}
    cinemaTacticalZoom=next;view.scale*=ratio;
  },{passive:false});
  $('cinema-tactical').addEventListener('dblclick',event=>{
    event.preventDefault();event.stopPropagation();cinemaTacticalZoom=cinemaTacticalDefaultZoom;cinemaTacticalPan.x=cinemaTacticalPan.z=0;cinemaTacticalOrbit.yaw=.55;cinemaTacticalOrbit.elevation=.65;
  });
  function cinemaTactical(){
    drawCinemaTactical();
    updateCinemaCameraControls();
  }
  function drawCinemaTactical(){
    const panel=$('cinema-tactical'),visible=scene?.mode==='cinematic'&&!replayView?.active&&!sim.result&&$('launch-card').hidden;
    if(panel.hidden===visible)panel.hidden=!visible;if(!visible)return;
    const director=scene.cinemaDirector;
    for(const [id,index,bridge] of cinemaTakeButtons){
      const button=$(id),pressed=String(index===null?director?.manual==null:director?.active===index&&(!!director?.bridge===!!bridge||index!==1));
      if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
    }
    if($('cinema-tactical-body').hidden)return;
    const canvas=$('cinema-tactical-map');
    // Reading clientWidth after the HUD's DOM writes forces a full style/layout
    // flush every frame. ResizeObserver supplies the map size after layout.
    if(!cinemaTacticalSize){
      cinemaTacticalSize={width:0,height:0};
      new ResizeObserver(([entry])=>{cinemaTacticalSize=entry.contentRect;}).observe(canvas);
      // Preserve the original map height as the rail resizes. Widen the outer
      // panel to its rendered height without feeding that width back into height.
      canvas.style.aspectRatio='auto';
      new ResizeObserver(([entry])=>{
        canvas.style.height=Math.max(0,entry.contentRect.width-2)+'px';
      }).observe($('cinema-overlays'));
      new ResizeObserver(([entry])=>{
        panel.style.width=$('cinema-tactical-body').hidden?'100%':(entry.borderBoxSize?.[0]?.blockSize??entry.contentRect.height+2)+'px';
      }).observe(panel);
    }
    const {width:w,height:h}=cinemaTacticalSize;
    if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio,2),width=Math.floor(w*dpr),height=Math.floor(h*dpr);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    cinemaTacticalProjection=scene.renderCinemaTactical(canvas,w,h,{zoom:cinemaTacticalZoom,pan:cinemaTacticalPan,...cinemaTacticalOrbit});
  }
  function radar(){
    const canvas=$('radar'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){canvas.width=w*dpr;canvas.height=h*dpr;}const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);const x=w/2,y=h/2,r=h*.39;
    c.strokeStyle='#98a3ad';c.lineWidth=.7;for(const k of [.35,.7,1]){c.beginPath();c.ellipse(x,y,r*k*1.65,r*k*.72,0,0,Math.PI*2);c.stroke();}c.setLineDash([2,4]);c.beginPath();c.moveTo(x-r*1.9,y);c.lineTo(x+r*1.9,y);c.moveTo(x,y-r);c.lineTo(x,y+r);c.stroke();c.setLineDash([]);
    c.save();c.translate(x,y);const sweep=sim.time*.7;c.strokeStyle='#7bd3da20';c.beginPath();c.moveTo(0,0);c.lineTo(Math.sin(sweep)*r*1.65,-Math.cos(sweep)*r*.72);c.stroke();c.fillStyle='#7bd3da';c.beginPath();c.moveTo(0,-7);c.lineTo(-4,5);c.lineTo(0,2);c.lineTo(4,5);c.closePath();c.fill();
    if(sim.contact){const p=sim.player,e=sim.enemy,a=(B.bearing(p,e)-p.heading)*Math.PI/180,range=Math.max(1200,sim.range*1.15),q=Math.min(1,sim.range/range),tx=Math.sin(a)*r*1.65*q,ty=-Math.cos(a)*r*.72*q,alt=B.clamp((e.y-p.y)/20,-18,18);c.strokeStyle='#c6776c88';c.beginPath();c.moveTo(tx,ty);c.lineTo(tx,ty-alt);c.stroke();c.strokeStyle='#e9897d';c.strokeRect(tx-4,ty-alt-4,8,8);c.fillStyle='#dc857b';c.font='7px Consolas';c.fillText('YT',tx+8,ty-alt+2);}
    const wreckOpacity=B.stationWreckOpacity(sim.station,sim.time);
    if(wreckOpacity>0){const p=sim.player,k=sim.station,distance=B.distance(p,k),a=(B.bearing(p,k)-p.heading)*Math.PI/180,scale=Math.max(1200,sim.contact?sim.range*1.15:1200),q=Math.min(1,distance/scale),sx=Math.sin(a)*r*1.65*q,sy=-Math.cos(a)*r*.72*q;
      c.globalAlpha=wreckOpacity;c.strokeStyle='#e2c88a';c.beginPath();c.moveTo(sx,sy-5);c.lineTo(sx+5,sy);c.lineTo(sx,sy+5);c.lineTo(sx-5,sy);c.closePath();c.stroke();c.fillStyle='#e2c88a';c.font='8px Consolas';c.fillText('K7',sx+8,sy+3);}
    c.restore();c.fillStyle='#dce2e7';c.font='7px Consolas';c.fillText('RELATIVE / 3D',14,h-8);c.textAlign='right';c.fillText(sim.contact?'CONTACT 01':'NO CONTACT',w-14,h-8);c.textAlign='left';
  }
  $('spatial-guides').addEventListener('click',()=>{
    if(!scene)return;
    if(scene.mode==='cinematic')scene.cinemaTacticalGridEnabled=scene.cinemaTacticalGridEnabled===false;
    else scene.spatialEnabled=!scene.spatialEnabled;
    syncGridButton();
  });
  function hud(){
    const canvas=$('hud'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){canvas.width=w*dpr;canvas.height=h*dpr;}const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
    if(!scene)return;const annotationsVisible=scene.mode!=='forward'||!!scene.spatialEnabled;
    const projection=scene.project(sim.enemy),tag=$('target-tag'),targetHidden=!annotationsVisible||!!sim.freeFlight||!sim.contact||!projection.visible||!!sim.result;
    if(tag.hidden!==targetHidden)tag.hidden=targetHidden;
    if(annotationsVisible&&!sim.freeFlight&&sim.contact&&projection.visible&&!sim.result){const x=projection.x*w,y=projection.y*h,s=17;c.strokeStyle=sim.lock?'#e59b80aa':'#d66c65aa';c.lineWidth=1;if(scene.mode!=='tactical')for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){c.beginPath();c.moveTo(x+sx*s,y+sy*(s-6));c.lineTo(x+sx*s,y+sy*s);c.lineTo(x+sx*(s-6),y+sy*s);c.stroke();}tag.style.left=B.clamp(x+26,12,w-160)+'px';tag.style.top=B.clamp(y-25,55,h-150)+'px';text('tag-range',(sim.range/100).toFixed(2)+' KM · '+(sim.lock?'LOCKED':'TRACKING'));}
    if($('tag-range').hidden!==(scene.mode==='tactical'))$('tag-range').hidden=scene.mode==='tactical';
    const enterprise=$('enterprise-tag'),friendly=scene.project(sim.player);
    const friendlyHidden=scene.mode!=='tactical'||!friendly.visible||!!sim.result||sim.player.hull<=0;
    if(enterprise.hidden!==friendlyHidden)enterprise.hidden=friendlyHidden;
    if(!enterprise.hidden){enterprise.style.left=B.clamp(friendly.x*w-180,12,w-180)+'px';enterprise.style.top=B.clamp(friendly.y*h-25,12,h-100)+'px';}
    if(annotationsVisible&&!sim.freeFlight&&sim.contact&&!projection.visible&&!sim.result){const delta=B.delta(sim.player.heading,B.bearing(sim.player,sim.enemy)),side=delta>=0?1:-1,x=side>0?w-22:22;c.strokeStyle='#e59b80';c.beginPath();c.moveTo(x-side*6,h*.46-7);c.lineTo(x,h*.46);c.lineTo(x-side*6,h*.46+7);c.stroke();c.fillStyle='#e59b80';c.font='8px Consolas';c.textAlign=side>0?'right':'left';c.fillText('YORKTOWN '+Math.abs(Math.round(delta))+'°',x-side*13,h*.46+3);c.textAlign='left';}
    if(scene.spatialEnabled&&!sim.freeFlight&&scene.mode!=='cinematic'&&!sim.result){
      c.font='10px Consolas, monospace';c.fillStyle='#a8dce2';
      c.fillStyle='#92bfd6';
      for(const level of scene.levelLabels||[]){const at=scene.project(level);if(at.visible)c.fillText(level.text,at.x*w+6,at.y*h-5);}

    }

  }
  function eventSound(event,rate=1){
    if(!audioOn)return;
    if(event.type==='beam')weaponAudio?.playPhaser((event.duration||B.PHASER_DURATION)/Math.max(.4,rate));
    if(event.type==='launch')weaponAudio?.playTorpedo();
    if(event.type==='impact'||event.type==='station-impact')weaponAudio?.playHit();
    if(event.type==='ship-collision'||event.type==='station-collision')weaponAudio?.playBreak();
    if(event.type==='destroyed')weaponAudio?.playEnd?.();
  }

  let helmSpeechEnabled=true;
  $('voices-mute').onclick=()=>{
    helmSpeechEnabled=!helmSpeechEnabled;
    if(!helmSpeechEnabled){
      // Voice mute releases a pending manual shot to fire silently next frame.
      const pending=[...manualShots];stopHelmSpeech({welcomeMusic:false});manualShots=pending;
    }
    $('voices-mute').setAttribute('aria-pressed',String(!helmSpeechEnabled));
    $('voices-mute').setAttribute('aria-label',helmSpeechEnabled?'Mute voices':'Unmute voices');
    $('voices-mute').title=(helmSpeechEnabled?'Mute':'Unmute')+' captain and helm voices only';updateWelcomeNarration(true);
  };
  const helmRoutes=window.BattleVoiceCatalog.routes;
  const bridgeWarnings=window.BattleBridgeWarnings?new window.BattleBridgeWarnings():null;
  let helmQueue=[],helmCurrent=null,helmRemaining=0,enterpriseVoiceLost=false;
  const announcedTorpedoes=new Set();
  let difficultCommandReply=0,directHitReply=0,collisionVoiceAt=-Infinity,k7AttackVoiceAt=-Infinity;
  let ericaDamageReply=0,ericaDamageVoiceAt=-Infinity;
  function clearHelm({welcome=true}={}){cinemaQAVoice?.reset();lastSpokenPhrase='';stopHelmSpeech({welcome});bridgeWarnings?.reset();announcedTorpedoes.clear();difficultCommandReply=0;directHitReply=0;collisionVoiceAt=-Infinity;k7AttackVoiceAt=-Infinity;ericaDamageReply=0;ericaDamageVoiceAt=-Infinity;helmQueue=[];helmCurrent=null;helmRemaining=0;helmSpeaking=false;enterpriseVoiceLost=false;$('helm-dialogue').hidden=true;}
  function helmCommandIsDifficult(){
    const p=sim.player,t=sim.turn;
    if(sim.freeFlight||sim.result)return false;
    if(sim.output(p,'engines')<6)return true;
    if(t.maneuver==='flee')return p.repairBudget<=0;
    if(t.maneuver==='ram')return false;
    const shots=(t.orders||[]).filter((order,index)=>order.status==='pending'&&order.weapon&&sim.attackAssignments(order,index).includes(t.stageIndex));
    return shots.length>0&&(p.integrity.weapons<10||sim.output(p,'weapons')<3||sim.output(p,'sensors')<3.5||shots.every(shot=>shot.weapon==='torpedo')&&p.torpedoes<=0);
  }
  function incomingTorpedoThreat(shot){
    const p=sim.player;
    if(!sim.running||sim.result||sim.freeFlight||shot.practice||shot.from!==sim.enemy.name||shot.target!==p.name||!shot.pos||sim.output(p,'sensors')<3.5)return false;
    if(![shot.pos.x,shot.pos.y,shot.pos.z,shot.heading,shot.pitch,p.speed].every(Number.isFinite))return false;
    const d=B.direction(shot),pd=B.direction(p),r={x:shot.pos.x-p.x,y:shot.pos.y-p.y,z:shot.pos.z-p.z};
    const v={x:d.x*400-pd.x*p.speed,y:d.y*400-pd.y*p.speed,z:d.z*400-pd.z*p.speed};
    const speed2=v.x*v.x+v.y*v.y+v.z*v.z,dot=r.x*v.x+r.y*v.y+r.z*v.z;
    if(dot>=0||speed2<=0||Math.hypot(r.x,r.y,r.z)>2000)return false;
    const closest=-dot/speed2;
    if(closest>(shot.maxLife??8)-(shot.life??0)||Math.hypot(r.x+v.x*closest,r.y+v.y*closest,r.z+v.z*closest)>160)return false;
    const intercept={x:shot.pos.x+d.x*400*closest,y:shot.pos.y+d.y*400*closest,z:shot.pos.z+d.z*400*closest};
    return !sim.stationTrace(shot.pos,intercept,2);
  }
  function updateIncomingTorpedoes(){
    const active=new Set(sim.projectiles.map(shot=>shot.id));
    for(const id of announcedTorpedoes)if(!active.has(id))announcedTorpedoes.delete(id);
    for(const shot of sim.projectiles){
      if(announcedTorpedoes.has(shot.id)||!incomingTorpedoThreat(shot))continue;
      announcedTorpedoes.add(shot.id);
      queueHelm('incoming-torpedo','','Torpedo incoming!',2,()=>sim.projectiles.includes(shot)&&incomingTorpedoThreat(shot),'allison');
    }
  }
  function queueHelm(key,order,reply,priority=1,valid=()=>true,speaker='helm'){
    if(enterpriseVoiceLost&&!['enterprise-lost','captain-farewell'].includes(key))return;
    if(sim.freeFlight)order='';
    const line={key,order,reply:Array.isArray(reply)?reply.join(' '):reply,priority,valid,speaker,...(Array.isArray(reply)?{replies:reply}:{})};
    helmQueue.push(line);
    return line;
  }
  const helmBrief=window.BattleVoiceCatalog.brief;
  function helmEvent(event){
    if(enterpriseVoiceLost)return;
    if(event.type==='destroyed'&&event.ship===sim.player.name){
      stopHelmSpeech();helmQueue=[];helmCurrent=null;helmRemaining=0;voiceStartsAt=0;enterpriseVoiceLost=true;
      queueHelm('enterprise-lost','','Helm lost!',4);
      if(captainNarration){
        const cue=captainNarration.chooseFarewell();
        const farewell=queueHelm('captain-farewell',cue.text,'',4,()=>sim.result==='defeat');farewell.clip=cue.clip;
      }
      return;
    }
    const pass=sim.turn.number;
    if(event.type==='station-destroyed'&&event.ship==='K7'){
      const line=queueHelm('k7-destroyed','',"They've destroyed K7!",3,()=>!enterpriseVoiceLost,'allison');
      if(line){helmQueue.splice(helmQueue.indexOf(line),1);helmQueue.unshift(line);}
    }
    if(['beam','launch'].includes(event.type)&&event.from===sim.enemy.name&&event.to==='K7'&&!event.practice&&!sim.freeFlight&&!sim.station.destroyed&&sim.time-k7AttackVoiceAt>=12){
      k7AttackVoiceAt=sim.time;const at=sim.time;
      const line=queueHelm('k7-under-attack','',"They're attacking K-7!",3,()=>!enterpriseVoiceLost&&!sim.result&&!sim.freeFlight&&!sim.station.destroyed&&sim.time-at<=8,'allison');
      if(line){helmQueue.splice(helmQueue.indexOf(line),1);helmQueue.unshift(line);}
    }
    if(event.type==='scan'){
      const at=sim.time;
      queueHelm('sensor-scan','','Scanning',2,()=>!enterpriseVoiceLost&&!sim.result&&sim.turn.number===pass&&sim.time-at<=8,'allison');
    }
    const accidentalCollision=!event.intentional&&(event.type==='ship-collision'&&(event.ship===sim.player.name||event.other===sim.player.name)||event.type==='station-collision'&&event.ship===sim.player.name);
    if(accidentalCollision&&sim.time-collisionVoiceAt>=3&&!helmQueue.some(line=>line.key==='collision')){
      collisionVoiceAt=sim.time;
      const at=sim.time;queueHelm('collision','','Collision!',3,()=>!sim.result&&sim.turn.number===pass&&sim.time-at<=8,'allison');
    }
    const breakingAway=()=>sim.turn.number===pass&&['disengage','review'].includes(sim.turn.phase);
    if(event.type==='come-about'&&event.ship===sim.player.name)queueHelm('come-about','Come about.','',2,()=>sim.turn.number===pass&&sim.turn.stageIndex===event.stage&&!!sim.turn.navigation?.flyPastComplete&&!sim.result);
    if(event.type==='action-aborted'){
      if(event.maneuver==='ram'&&!event.rammed)queueHelm('ram-aborted','','Breaking away.',2,()=>sim.turn.number===pass&&!sim.result,'helm');
      else if(event.reason==='captain-ended-pass')queueHelm('action-aborted','','Breaking away.',2,breakingAway);
      else if(event.nextStage>=0)queueHelm('maneuver-skipped','',event.reason==='no-relative-progress'?'No relative movement. Next maneuver.':'Course updated.',2,()=>sim.turn.number===pass&&sim.turn.stageIndex===event.nextStage);
    }
    if(event.type==='phase'&&event.phase==='disengage'&&sim.turn.navigation?.aborted)queueHelm('aborted-breakaway','','Breaking away.',2,breakingAway);
    if(event.type==='phase'&&['approach','withdraw'].includes(event.phase)){
      const exchange=helmRoutes[sim.turn.maneuver==='flank'?sim.turn.navigation.flankTurn:sim.turn.maneuver];
      if(exchange){
        const route=sim.turn.maneuver,stage=sim.turn.stageIndex;
        const routeValid=()=>sim.turn.number===pass&&sim.turn.stageIndex===stage&&!sim.result&&(!['flank','port','starboard'].includes(route)||sim.turn.navigation?.stage==='position'&&!sim.turn.navigation.avoiding&&!sim.player.collisionAvoidance);
        if(helmCommandIsDifficult()){
          const reply=["I'll do what I can...","I'll try...",['That might be hard...',"I'll try..."]][difficultCommandReply++%3];
          queueHelm('route-'+sim.turn.maneuver,exchange[0],reply,1,routeValid,'allison');
        }else queueHelm('route-'+sim.turn.maneuver,...exchange,1,routeValid);
      }
    }
    if(event.type==='phase'&&event.phase==='review'){
      queueHelm('review','Report.','Maneuvers complete. Awaiting orders.',2,()=>sim.turn.number===pass&&sim.turn.phase==='review');
    }
    // Warp has its own completion cue; its detailed log entry stays silent.
    if(event.type==='message'&&event.station==='HELM'&&!event.text.startsWith('Emergency warp complete:')&&!/^M[1-3]:/.test(event.text)&&!['Relative position held for over three seconds. Advancing the flight plan.','Maneuver aborted. Breaking away.','K7 collision avoidance: deflecting at slow impulse. Steer clear of the station.'].includes(event.text))queueHelm(event.text,'',helmBrief[event.text]||event.text,2,event.text==='Selected maneuvers complete. Automatic breakaway before damage review.'?breakingAway:()=>true);
    if(event.type==='message'&&event.station==='CONN'&&sim.freeFlight)queueHelm('free-flight','Manual helm.','Manual control. Standing by.');
    if(event.type==='nacelle-detached'&&event.ship===sim.player.name&&['port','starboard'].includes(event.side)&&!sim.freeFlight){
      engineLossQueue.push({key:'engine-lost-'+event.side,order:'',reply:event.side==='port'?"We've lost the port engine!":"We've lost the starboard engine!",speaker:'allison',notBefore:lastFrame+900,valid:()=>!enterpriseVoiceLost});
    }
    if(event.type==='torpedo-missed'&&event.from===sim.player.name&&event.target===sim.enemy.name&&!event.practice&&!sim.freeFlight)queueHelm('torpedo-missed','','We missed!',2,()=>!enterpriseVoiceLost,'allison');
    if(event.type==='torpedo-missed'&&event.from===sim.enemy.name&&event.target===sim.player.name&&!event.practice&&!sim.freeFlight)queueHelm('enemy-torpedo-missed','','Yorktown missed!',2,()=>!enterpriseVoiceLost,'allison');
    if(event.type==='impact'&&event.ship===sim.enemy.name&&['phaser','torpedo'].includes(event.weapon)&&event.amount>0&&!event.practice&&!sim.freeFlight)queueHelm('weapon-direct-hit','',['Direct Hit!','Direct hit to Yorktown!'][directHitReply++%2],2,()=>!enterpriseVoiceLost,'allison');
    if(event.type==='impact'&&event.ship===sim.player.name&&event.hullDamage>0&&!event.practice&&!sim.freeFlight){
      const hitAt=sim.time,frameAt=lastFrame;
      let reply='Hull hit!';
      if(!sim.result&&(event.hullDamage>=8||event.failure)&&hitAt-ericaDamageVoiceAt>=20){
        reply=['Ouch.','That hurt.'][ericaDamageReply++%2];
        ericaDamageVoiceAt=hitAt;
      }
      queueHelm('hull-hit','',reply,3,()=>!sim.result&&sim.time-hitAt<=2&&lastFrame-frameAt<=2000);
    }
    if(event.type==='warp')queueHelm('warp','','Warp complete.',2);
    if(event.type==='destroyed'){
      queueHelm('result','','Yorktown disabled.',4);
    }
  }
  function stopHelmSpeech({welcome=true,welcomeMusic=true}={}){
    cinemaQAVoice?.stop();
    if(welcome)captainNarration?.stopWelcome({music:welcomeMusic});
    stopReplaySpeech();
    helmSpeaking=false;
    captainFarewellAt=0;
    helmSpeechGeneration++;
    cancelFiringVoice();
    bridgeVoiceAudio?.stop();
    engineLossAudio?.stop();engineLossCurrent=null;engineLossQueue=[];
  }
  function isEngineLossLine(line){return ["We've lost the port engine!","We've lost the starboard engine!"].includes(line.reply);}
  function updateEngineLossSpeech(){
    const replay=!!replayView?.active;
    if(!audioOn||!helmSpeechEnabled||document.hidden||replay&&(replayView.player.paused||replayView.player.ended)||!replay&&!sim.running&&!sim.result){
      engineLossAudio?.stop();engineLossCurrent=null;engineLossQueue=[];return false;
    }
    if(!engineLossCurrent){
      while(engineLossQueue.length&&!engineLossQueue[0].valid())engineLossQueue.shift();
      if(lastFrame<(engineLossQueue[0]?.notBefore??0))return false;
      const line=engineLossQueue.shift();if(!line)return false;
      if(!line.valid())return updateEngineLossSpeech();
      engineLossCurrent=line;
      // A separate player lets this urgent report speak over an existing command.
      if(window.BattleBridgeVoices&&window.Audio){
        engineLossAudio??=new window.BattleBridgeVoices({allowPhrase:(...args)=>replayView?.active?claimReplayPhrase(...args):claimBridgePhrase(...args)});
        const done=()=>{if(engineLossCurrent===line){engineLossCurrent=null;if(!replay&&helmCurrent)renderHelmLine(helmCurrent);}};
        if(!engineLossAudio.play(line,null,done))done();
      }else engineLossCurrent=null;
    }
    if(engineLossCurrent&&!replay)renderHelmLine(engineLossCurrent);
    return !!engineLossCurrent;
  }
  function speakHelm(line,onComplete){
    if(!helmSpeechEnabled||!audioOn||document.hidden||replayView?.active||(!sim.running&&!sim.result)){onComplete();return;}
    if(window.BattleBridgeVoices&&window.Audio){
      bridgeVoiceAudio??=new window.BattleBridgeVoices({allowPhrase:claimBridgePhrase});
      if(bridgeVoiceAudio.play(line,null,onComplete))return;
    }
    onComplete();
  }
  function claimReplayPhrase(words){
    const phrase=String(words).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    if(!phrase||phrase===replayLastSpokenPhrase&&!['scanning','torpedo incoming','we missed','yorktown missed','they re attacking k 7','weapons are back online','collision','let s grab this opportunity fire','this will work'].includes(phrase))return false;replayLastSpokenPhrase=phrase;return true;
  }
  function stopReplaySpeech(){
    replayVoiceGeneration++;replayReplyAt=0;replayFarewellAt=0;replayVoiceQueue=[];replayVoiceSpeaking=false;replayVoiceAudio?.stop();
  }
  function isCaptainFarewell(line){return !!window.BattleCaptainNarration?.cues.farewells.some(cue=>cue.text===line.order);}
  function updateReplaySpeech(){
    const engineLossSpeaking=updateEngineLossSpeech();
    if(!replayView?.active||replayView.player.paused||replayView.player.ended||!audioOn||!helmSpeechEnabled||document.hidden){replayVoiceQueue=[];return;}
    if(engineLossSpeaking)return;
    if(replayVoiceSpeaking||!replayVoiceQueue.length||replayVoiceQueue[0].reply&&lastFrame<replayReplyAt)return;
    if(isCaptainFarewell(replayVoiceQueue[0])&&lastFrame<replayFarewellAt)return;
    const line=replayVoiceQueue.shift(),generation=replayVoiceGeneration;replayVoiceSpeaking=true;
    const done=()=>{if(generation===replayVoiceGeneration){replayVoiceSpeaking=false;replayReplyAt=line.order?lastFrame+500:0;if(line.reply==='Helm lost!')replayFarewellAt=lastFrame+2000;}};
    if(window.BattleBridgeVoices&&window.Audio){
      replayVoiceAudio??=new window.BattleBridgeVoices({allowPhrase:claimReplayPhrase});
      if(replayVoiceAudio.play(line,null,done))return;
    }
    done();
  }
  function updateHelm(dt){
    if(sim.running||sim.result)helmRemaining-=dt;
    if(demoMode&&captainNarration?.welcomeAudio)return;
    if(updateEngineLossSpeech())return;
    if(helmCurrent&&(['incoming-torpedo','hull-hit'].includes(helmCurrent.key)||/^erica-.+-(?:offline|online)$/.test(helmCurrent.key))&&!helmCurrent.valid()){
      bridgeVoiceAudio?.stop();helmSpeechGeneration++;helmSpeaking=false;helmCurrent=null;helmRemaining=0;
    }
    if(helmSpeaking||!sim.running&&!sim.result)return;
    if(helmCurrent&&!helmCurrent.valid()){helmCurrent.discard?.();helmCurrent=null;helmRemaining=0;}
    helmQueue=helmQueue.filter(line=>{if(line.valid())return true;line.discard?.();return false;});
    if(helmQueue[0]?.key==='captain-farewell'&&lastFrame<captainFarewellAt)return;
    if(helmCurrent?.waitingToSpeak){
      if(lastFrame<voiceStartsAt)return;
      helmCurrent.waitingToSpeak=false;
      if(helmCurrent.valid())startHelmLine(helmCurrent);
    }else if(helmQueue.length||!helmCurrent||helmRemaining<=0){
      helmCurrent=helmQueue.shift()||null;helmRemaining=6;
      if(helmCurrent){
        const line=helmCurrent;
        renderHelmLine(line);
        helmRemaining=Math.max(6,(line.order+' '+line.reply).split(/\s+/).length/2.5+1);
        if(lastFrame<voiceStartsAt&&window.Audio&&line.key!=='battle-opening')line.waitingToSpeak=true;
        else startHelmLine(line);
      }
    }
    $('helm-dialogue').hidden=sim.freeFlight||!helmCurrent;
  }
  function renderHelmLine(line){
    const role=line.speaker==='allison'?'allison':'helm';
    const clip=(!line.order&&line.clip)||window.BattleVoiceClips?.[role+'\n'+line.reply]||'';
    const voice=role==='allison'||/_Alli(?:son|sion)\.mp3(?:[?#]|$)/i.test(clip)?'Allison':'Erica';
    text('helm-speaker',line.reply?'HELM ('+voice+')':'HELM');
    $('helm-speaker').setAttribute('data-voice',line.reply?voice.toLowerCase():'');
    $('captain-dialogue').hidden=!line.order;
    $('helm-response').hidden=!String(line.reply||'').trim();
    text('helm-order',line.order||'');text('helm-reply',line.reply);$('helm-dialogue').hidden=!!sim.freeFlight;
  }
  function startHelmLine(line){
    const generation=helmSpeechGeneration;helmSpeaking=true;
    const done=()=>{if(generation===helmSpeechGeneration){helmSpeaking=false;if(line.key==='enterprise-lost')captainFarewellAt=lastFrame+2000;}};
    if(line.play){if(audioOn&&helmSpeechEnabled)line.play(done);else done();}
    else speakHelm(line,done);
  }

  function events(){
    const batch=sim.events.splice(0);
    for(const event of batch){
      scene?.event(event);eventSound(event);helmEvent(event);
      if(event.scorePoints){
        const title=event.combo?'TORPEDO COMBO':event.shieldBroken?'SHIELD BREACHED':event.hullDamage>0?'HULL HIT':'DIRECT HIT';
        showCombatCallout(title,event.ship.toUpperCase()+' / +'+event.scorePoints+' POINTS'+(event.chain>1?' / CHAIN '+event.chain:'')+(event.combo?' / SYSTEM DAMAGE +50%':''),event.shieldBroken||event.combo?'breach':'hit');
      }
      if(event.type==='shield-disrupted')showCombatCallout(event.from==='Enterprise'?'SHIELD DISRUPTED':'YOUR SHIELD DISRUPTED',event.ship+' / '+event.arc.toUpperCase()+' / TORPEDO WINDOW '+event.duration+'s','breach');
      if(event.type==='impact'&&event.ship==='Enterprise'){$('hit-flash').style.opacity=.45;setTimeout(()=>$('hit-flash').style.opacity=0,220);}
    }
    updateIncomingTorpedoes();
    for(const warning of bridgeWarnings?.update(sim,batch,Math.max(...Object.values(B.weaponSpecs).map(weapon=>weapon.maxRange)))||[])queueHelm(warning.key,'',warning.text,warning.priority,warning.valid,warning.speaker);
  }
  function updateViewscreenAudio(){
    viewscreenAudio?.update({active:audioOn&&!document.hidden});
  }
  function updateIntroAudio(dt=0){
    const audible=audioOn&&!document.hidden,replayPlaying=!!(replayView?.active&&!replayView.player.paused&&!replayView.player.ended);
    if(replayPlaying&&audible&&!introAudio&&window.BattleIntroAudio&&window.Audio){introAudio=new window.BattleIntroAudio();introAudio.setEnabled(true);}
    const finalScene=replayView?.player?.sequences?.at(-1);
    const replayFinishing=!!(replayView?.active&&!replayView.player.paused&&(replayView.player.ended||finalScene&&replayView.player.sequenceIndex===replayView.player.sequences.length-1&&replayView.player.position>=finalScene.end));
    const live=sim.running&&!sim.freeFlight&&!sim.result&&!replayView?.active;
    const enterpriseLost=(replayView?.active?replayView.player.state.player:sim.player).hull<=0;
    introAudio?.update({active:audible&&live,musicActive:audible&&replayPlaying&&!enterpriseLost&&!replayFinishing,replay:replayPlaying,
      fadeMusic:audible&&(replayPlaying||replayFinishing),fadeOut:audible&&(replayFinishing||enterpriseLost&&(!replayView?.active||replayPlaying)),dt});
  }
  function updateRedAlert(){
    const label=$('alert-label'),warning=$('hull-warning');
    const visible=element=>!element.hidden&&(!document.fullscreenElement||document.fullscreenElement.contains?.(element))&&(!element.getClientRects||element.getClientRects().length>0);
    const showingRedAlert=label.textContent.trim()==='RED ALERT'&&visible(label)||!warning.hidden&&visible(warning);
    redAlertAudio?.update({active:audioOn&&sim.running&&sim.maneuvering&&!sim.result&&!sim.freeFlight&&!replayView?.active&&!document.hidden&&showingRedAlert});
  }
  function updateEngineHum(state=sim,playing=state.running){
    for(const [ship,audio] of [[state.player,engineAudio],[state.enemy,yorktownEngineAudio]]){
      if(!audio)continue;
      const maximum=125*B.clamp(state.output(ship,'engines')/24,.12,1.6)*1.5;
      audio.update({speed:ship.speed,maximum,active:audioOn&&!!playing&&!state.result&&ship.hull>0&&(state.freeFlight||state.maneuvering)});
    }
  }
  function frame(now){
    cinemaQAVoice?.update({visible:scene?.mode==='cinematic'&&!replayView?.active,enabled:audioOn&&helmSpeechEnabled&&!document.hidden&&!demoMode,playing:sim.running,sim});
    updateViewscreenAudio();updateWelcomeNarration();
    if(sim.result){firingVoice?.abandon();manualShots=[];}
    else if(!sim.running||document.hidden||replayView?.active)cancelFiringVoice();
    else if(firingVoice?.pending&&!manualShots.length&&
      (firingVoice.pending.order&&sim.nextOrder()!==firingVoice.pending.order||sim.status(firingVoice.pending.type,sim.player,sim.enemy,true)!=='READY'))firingVoice.abandon();
    else if(manualShots.length)tryManualFire();
    const elapsed=Math.max(0,now-lastFrame);
    const dt=Math.min(elapsed/1000,.06);lastFrame=now;if(now>calloutUntil&&!$('combat-callout').hidden)$('combat-callout').hidden=true;
    if(replayView?.active){directorRecorder?.suspend('replay');replayView.tick(dt);updateLiveCamera();updateReplaySpeech();updateEngineHum(replayView.player.state,!replayView.player.paused&&!replayView.player.ended);updateRedAlert();updateIntroAudio(dt);requestAnimationFrame(frame);return;}
    if(sim.running){sim.tick(dt,keys);if(held.has('phaser')&&!manualShots.length&&sim.status('phaser',sim.player,sim.enemy,false)==='READY')fire('phaser');}
    if(sim.running&&bestGuessEnabled&&canBestGuessTurn()){
      if(takeItFromHereEnabled&&takeItFromHereStrategy)strategyTurn();
      else bestGuessTurn();
    }
    else if(sim.running&&randomSelectionEnabled&&sim.turn.phase==='review'&&canBestGuessTurn())randomSelectionTurn();
    updateEngineHum();updateRedAlert();updateIntroAudio(dt);events();updateHelm(dt);if(!sim.running&&!sim.result)weaponAudio?.stopAll();
    let sceneDt=sim.running?dt:0;
    if(sim.result){if(!endingStarted){endingStarted=true;endingElapsed=0;}sceneDt=sim.result==='victory'?dt:Math.min(dt,Math.max(0,B.DESTRUCTION_DURATION-endingElapsed));endingElapsed+=dt;}
    scene?.update(sceneDt,!sim.running&&!sim.result);directorRecorder?.tick();updateLiveCamera();hud();radar();cinemaTactical();
    if(now-lastUI>100||sim.result&&endingElapsed>=B.DESTRUCTION_DURATION&&$('result').hidden){ui();lastUI=now;}requestAnimationFrame(frame);
  }
  ui();requestAnimationFrame(frame);
})();
