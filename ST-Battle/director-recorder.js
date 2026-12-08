(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BattleDirectorRecorder=api;})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const feeds=['Camera A','Camera B','Camera C','Yorktown POV','Enterprise chase','Enterprise rear quarter','Camera D'];
  const copy=value=>JSON.parse(JSON.stringify(value,(_key,v)=>typeof v==='number'&&!Number.isFinite(v)?null:v));
  const vector=v=>v?{x:v.x,y:v.y,z:v.z}:null;
  const median=values=>quantile(values,.5);
  function quantile(values,p){const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);return sorted.length?sorted[Math.round((sorted.length-1)*p)]:null;}
  function snapshot(scene){
    const sim=scene.sim,active=scene.cinemaDirector?.active;
    const cameraIndices=scene.cinemaLiveFeeds?[0,1,2,6]:[0,1,2];
    const states=scene.cinemaLiveFeeds??[scene.cinemaTracking,scene.cinemaSecondTracking,scene.cinemaThirdTracking];
    const ships=[['Enterprise',sim.player],['Yorktown',sim.enemy]].map(([name,ship])=>{
      const model=scene.ships?.[name],center=model?.getWorldPosition&&scene.T?model.getWorldPosition(new scene.T.Vector3()).project(scene.camera):null;
      const corners=scene.cinemaSubjectBounds?.get(model)?.map(p=>model.localToWorld(p.clone()).project(scene.camera));
      const bounds=corners?.length?{left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),bottom:Math.min(...corners.map(p=>p.y)),top:Math.max(...corners.map(p=>p.y)),allInFront:corners.every(p=>p.z>=-1&&p.z<=1)}:null;
      return {name,position:vector(ship),speedWorldUnitsPerSecond:ship?.speed,hull:ship?.hull,heading:ship?.heading,pitch:ship?.pitch,bank:ship?.bank,maneuver:name==='Enterprise'?sim.turn?.maneuver:sim.enemyManeuver,screenCenter:vector(center),screenHullBounds:bounds};
    });
    return copy({simulationTime:sim.time,turn:sim.turn?.number,running:sim.running,freeFlight:!!sim.freeFlight,context:{turnPhase:sim.turn?.phase,enterpriseManeuver:sim.turn?.maneuver,yorktownPhilosophy:sim.enemyPersonality,stationHull:sim.station?.hull},
      viewport:{width:scene.host?.clientWidth,height:scene.host?.clientHeight,aspect:scene.camera?.aspect},ships,
      cameras:cameraIndices.map((i,slot)=>{const state=states[i];return {id:feeds[i],position:vector(state?.position),gaze:vector(scene.cinemaShuttlePoses?.[slot]?.gaze||state?.gaze),
        velocity:vector(state?.velocity),speedWorldUnitsPerSecond:sim.running?(state?.velocity?.length?.()||0):0,reversing:!!state?.reversing,
        capacityPercent:scene.cinemaSpeedPercents?.[slot]??(slot?75:200),speedLimitWorldUnitsPerSecond:state?.maxSpeed,
        personality:scene.cinemaPersonalities?.[slot]?.value??(slot?1:0),
        personalityMode:slot===0?'fixed cautious':scene.cinemaPersonalities?.[slot]?.automatic?'automatic':'manual',zoom:state?.lensZoom,focus:state?.focus};}),
      director:{feed:feeds[active]??null,feedIndex:active,shotType:scene.cinemaDirector?.shotType,selectionMode:scene.cinemaDirector?.manual==null?'automatic':'manual',forced:!!scene.cinemaDirector?.manualOverride,
        zoom:scene.camera?.zoom,fieldOfViewDegrees:scene.camera?.fov,manualZoom:scene.cinemaManualLenses?.[active]??null,pan:scene.cinemaDirectorPans?.[active]??null,explicitCrop:!!scene.cinemaMarqueeFrames?.[active],
        position:vector(scene.camera?.position),quaternion:scene.camera?.quaternion?{x:scene.camera.quaternion.x,y:scene.camera.quaternion.y,z:scene.camera.quaternion.z,w:scene.camera.quaternion.w}:null,
        projection:scene.camera?.projectionMatrix?.elements?Array.from(scene.camera.projectionMatrix.elements):null}});
  }
  function infer(session){
    const events=session.events||[],samples=session.samples||[],rules=[];
    const confidence=n=>n>=120?'high':n>=30?'medium':'low';
    const cuts=events.filter(e=>e.action==='select-camera'&&e.state.director.selectionMode==='manual');
    const counts={};for(const e of cuts){const name=e.state.director.feed;counts[name]=(counts[name]||0)+1;}
    if(cuts.length>=3)rules.push({kind:'camera-preference',condition:'manual cinema selection',proposal:'Use these relative camera weights as a starting point.',weights:Object.fromEntries(Object.entries(counts).map(([k,n])=>[k,n/cuts.length])),evidence:{manualSelections:cuts.length},confidence:confidence(cuts.length)});
    // Ignore transition frames and automatic lenses. A held manual composition is evidence;
    // an automatic director decision is telemetry only.
    for(const feed of feeds){
      const edits=events.filter(e=>e.state.director.feed===feed&&['zoom','marquee','pan'].includes(e.action));
      const held=samples.filter(s=>s.state.director.feed===feed&&s.state.director.selectionMode==='manual'&&s.state.director.manualZoom!==null&&s.secondsSinceManualAction>=1);
      if(edits.length>=3&&held.length>=5){
        const zooms=held.map(s=>s.state.director.zoom),fills=held.map(s=>{
          const boxes=s.state.ships.map(v=>v.screenHullBounds).filter(b=>b?.allInFront);if(!boxes.length)return null;
          return Math.max((Math.max(...boxes.map(b=>b.right))-Math.min(...boxes.map(b=>b.left)))/2,(Math.max(...boxes.map(b=>b.top))-Math.min(...boxes.map(b=>b.bottom)))/2);
        }).filter(Number.isFinite);
        rules.push({kind:'framing',camera:feed,proposal:'Favor the observed subject coverage; use zoom only with comparable distance and aspect ratio.',zoom:{median:median(zooms),p10:quantile(zooms,.1),p90:quantile(zooms,.9)},combinedHullFrameFraction:{median:median(fills),p10:quantile(fills,.1),p90:quantile(fills,.9)},evidence:{manualEdits:edits.length,settledSamples:held.length},confidence:confidence(held.length)});
      }
    }
    for(const camera of [0,1,2,6])for(const action of ['speed-setting','personality-setting']){
      const choices=events.filter(e=>e.action===action&&e.detail.camera===camera);
      if(choices.length){const last=choices.at(-1);rules.push({kind:action,camera:feeds[camera],proposal:'Retain the last explicitly chosen setting.',value:last.detail.value,mode:last.detail.mode??'manual',evidence:{explicitSettings:choices.length},confidence:'explicit setting'});}
    }
    const selections=events.filter(e=>e.action==='select-camera'),holds=[];
    for(let i=1;i<selections.length;i++){const prev=selections[i-1],next=selections[i],duration=next.at-prev.at;
      if(prev.state.director.selectionMode==='manual'&&next.state.director.selectionMode==='manual'&&prev.state.director.feed!==next.state.director.feed&&duration>0&&duration<180&&!(session.gaps||[]).some(g=>g.at>prev.at&&g.at<next.at))holds.push(duration);}
    if(holds.length>=3)rules.push({kind:'shot-duration',proposal:'Use the observed interval between deliberate camera selections as a tentative pacing guide.',seconds:{median:median(holds),p10:quantile(holds,.1),p90:quantile(holds,.9)},evidence:{intervals:holds.length},confidence:confidence(holds.length)});
    return {status:rules.length?'proposed rules':'insufficient manual evidence',appliedToAutomaticDirector:false,
      method:'Only explicit settings, deliberate camera choices, and settled manual compositions inform rules. Automatic camera movement and defaults are not personal preferences.',
      limitations:['Proposals require review across varied battles.','Zoom depends on distance, field of view, viewport and crop.','Long holds indicate duration, not approval; damage reactions require reviewing the recorded context.'],
      evidence:{samples:samples.length,manualEvents:events.length,manualSelections:cuts.length},rules};
  }
  class Recorder{
    constructor(scene,{now=()=>performance.now()/1000,date=()=>new Date().toISOString(),maxSamples=7200,maxEvents=5000}={}){
      this.scene=scene;this.now=now;this.date=date;this.maxSamples=maxSamples;this.maxEvents=maxEvents;this.enabled=true;this.depth=0;this.reset();
      for(const [name,action] of Object.entries({takeCinemaCamera:'select-camera',zoomCinemaAt:'zoom',zoomCinemaMarquee:'marquee',panCinemaCamera:'pan',resetCinemaZoom:'automatic-zoom'})){
        const original=scene[name];if(typeof original!=='function')continue;
        scene[name]=(...args)=>{this.depth++;let result;try{result=original.apply(scene,args);}finally{this.depth--;}
          if(result&&this.depth===0){if(!['zoomCinemaAt','zoomCinemaMarquee'].includes(name))scene.update?.(0,true);this.record(action,{arguments:args});}return result;};
      }
      const event=scene.event;
      if(typeof event==='function')scene.event=(data)=>{const result=event.call(scene,data);if(this.enabled&&this.live()&&['impact','beam','launch','station-destroyed'].includes(data.type))this.append('battleEvents',{at:this.now()-this.started,simulationTime:scene.sim.time,event:copy(data)},5000);return result;};
    }
    reset(){this.started=this.now();this.lastSample=-Infinity;this.lastManual=-Infinity;this.wasLive=false;this.session={schema:'st-battle.director-session',version:1,startedAt:this.date(),
      units:{time:'real elapsed seconds; simulationTime recorded separately',position:'game world units',velocity:'world units per second; HUD M/S = value × 10',personality:'0 cautious to 1 reckless',screenBounds:'NDC: -1 left/bottom, +1 right/top',zoom:'Three.js optical zoom multiplier'},
      retention:{maxSamples:this.maxSamples,maxManualEvents:this.maxEvents,maxBattleEvents:5000,sampleIntervalSeconds:1},feeds:feeds.slice(),samples:[],events:[],battleEvents:[],gaps:[],dropped:{samples:0,events:0,battleEvents:0}};}
    live(){return this.scene.mode==='cinematic'&&!this.scene.sim.replayShot&&!this.scene.sim.result;}
    append(key,value,max){if(this.session[key].length>=max){this.session[key].shift();this.session.dropped[key]++;}this.session[key].push(value);}
    record(action,detail={}){if(!this.enabled||!this.live())return;const at=this.now()-this.started;this.lastManual=at;this.append('events',{at,action,detail:copy(detail),state:snapshot(this.scene)},this.maxEvents);}
    suspend(reason='cinema capture suspended'){if(this.wasLive)this.session.gaps.push({at:this.now()-this.started,reason});this.wasLive=false;}
    tick(){if(!this.enabled||!this.live()){this.suspend();return;}const at=this.now()-this.started;
      if(!this.wasLive)this.session.gaps.push({at,reason:'cinema capture started or resumed'});this.wasLive=true;
      if(at-this.lastSample<1)return;this.lastSample=at;this.append('samples',{at,secondsSinceManualAction:Number.isFinite(this.lastManual)?at-this.lastManual:null,state:snapshot(this.scene)},this.maxSamples);}
    setEnabled(value){this.enabled=!!value;this.session.gaps.push({at:this.now()-this.started,reason:value?'recording resumed':'recording paused'});this.wasLive=false;}
    export(){return copy({...this.session,exportedAt:this.date(),durationSeconds:this.now()-this.started,recording:this.enabled,styleProfile:infer(this.session)});}
  }
  return {Recorder,snapshot,infer,feeds};
});
