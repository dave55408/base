import {C150,trimForSpeed} from './aerodynamics.js';
import {JET,KNOTS} from './jet-flight.js';
import {REAR_WINDOW_SHADER} from './rear-window-shape.js';
import {createAircraftPicker} from './aircraft-picker.js';
import {makeMapDraggable} from './draggable-map.js';
import {createSceneryController,createSceneryPicker} from './scenery.js';
import * as THREE from './vendor/three.module.js';
import {FlightModel,AIRPORT,LANDING_SITES,SOUTH_SETTLEMENT,VALLEY_BOUNDS,GROUND_CLEARANCE,airportSurfaceAt,onRunway,collidesWithObstacle,terrainHeight,riverX,riverWidth,clamp,wrap} from './flight.js';
import {buildWorld,makeAircraft} from './world.js';
import {makeCockpitPanel} from './cockpit-panel.js';
import {createFlightInstruments,jetInstrumentReadings} from './flight-instruments.js';

const $=id=>document.getElementById(id),model=new FlightModel(),keys=new Set(),resumeKeys=new Set();
const flightKeycaps=new Map();
for(const keycap of document.querySelectorAll('#keyboard-guide [data-flight-key]')){
  const key=keycap.dataset.flightKey;
  if(!flightKeycaps.has(key))flightKeycaps.set(key,[]);
  flightKeycaps.get(key).push(keycap);
}
function setFlightKey(key,pressed){
  if(pressed){
    if(!keys.has(key)&&controlMode.value==='spring'&&model.state.mode==='playing'&&!model.state.paused){
      for(const [axis,negative,positive] of controlAxes){
        if(Math.abs(heldControls[axis])>=.12)continue;
        if(key===negative&&!keys.has(positive))heldControls[axis]=Math.min(heldControls[axis],-.12);
        if(key===positive&&!keys.has(negative))heldControls[axis]=Math.max(heldControls[axis],.12);
      }
    }
    keys.add(key);
  }else keys.delete(key);
  flightKeycaps.get(key)?.forEach(keycap=>keycap.classList.toggle('is-pressed',pressed));
}
function clearFlightKeys(){for(const key of keys)setFlightKey(key,false);}
const instruments=createFlightInstruments($('six-pack'));
const instrumentStrip=document.querySelector('.instrument-strip');
const flightControls=document.createElement('div');flightControls.className='flight-controls';
document.body.append(flightControls);flightControls.append(document.querySelector('.hud'),document.querySelector('.instrument-stack'),$('keyboard-guide'));
const powerControl=document.querySelector('.power-metric'),powerHUD=document.querySelector('.hud'),instrumentPanel=document.querySelector('.flight-instruments');
makeMapDraggable(document.querySelector('.map-panel'));
function setBarometer(value){
  const baro=instruments.setBaro(value);$('baro-value').textContent=baro.toFixed(2)+' inHg';
  $('baro-knob').style.transform=`rotate(${(baro-29.92)*120}deg)`;
  $('baro-knob').setAttribute('aria-label',`Altimeter pressure ${baro.toFixed(2)} inches mercury. Scroll or use arrow keys to adjust; click for standard pressure.`);
  instruments.update(model.state);
}
$('baro-down').onclick=event=>{setBarometer(instruments.baro-.01);event.currentTarget.blur();};
$('baro-up').onclick=event=>{setBarometer(instruments.baro+.01);event.currentTarget.blur();};
$('baro-knob').onclick=()=>setBarometer(29.92);
$('baro-knob').addEventListener('wheel',event=>{event.preventDefault();event.stopPropagation();setBarometer(instruments.baro+(event.deltaY<0?.01:-.01));},{passive:false});
$('baro-knob').addEventListener('keydown',event=>{if(['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home'].includes(event.key)){event.preventDefault();event.stopPropagation();setBarometer(event.key==='Home'?29.92:instruments.baro+(['ArrowUp','ArrowRight'].includes(event.key)?.01:-.01));}});
setBarometer(29.92);
const controlAxes=[['steer','ArrowLeft','ArrowRight'],['pitch','ArrowUp','ArrowDown'],['rudder','e','r']];
const heldControls={steer:0,pitch:0,rudder:0};
const controlMode=$('control-mode'),controlModeKey='alpine-flight-control-mode';
const trimLimit=12*Math.PI/180,trimIncrement=.25*Math.PI/180,trimHoldDelay=.25;
let trimDelay=0;
try{if(localStorage.getItem(controlModeKey)==='sticky')controlMode.value='sticky';}catch{}
function centerControls(){heldControls.steer=heldControls.pitch=heldControls.rudder=0;}
controlMode.addEventListener('change',()=>{
  centerControls();clearFlightKeys();
  try{localStorage.setItem(controlModeKey,controlMode.value);}catch{}
  controlMode.blur();
});
function updateFlightInput(dt,input){
  const sticky=controlMode.value==='sticky';
  for(const [axis,negative,positive] of controlAxes){
    const negativePressed=keys.has(negative),positivePressed=keys.has(positive),direction=Number(positivePressed)-Number(negativePressed);
    if(sticky){
      if(negativePressed&&positivePressed){
        heldControls[axis]=0;
        if(axis==='pitch'){model.state.elevatorTrim=0;input.trim=0;}
      }else heldControls[axis]=clamp(heldControls[axis]+direction*dt*1.5,-1,1);
    }else if(direction){
      heldControls[axis]=clamp(heldControls[axis]+direction*dt*1.6,-1,1);
    }else{
      heldControls[axis]*=Math.exp(-12*dt);
      if(Math.abs(heldControls[axis])<.001)heldControls[axis]=0;
    }
  }
  if(trimDelay>0){
    trimDelay=Math.max(0,trimDelay-dt);
    input.trim=0;
  }
}
let renderer,scene,camera,world,aircraft,dashboard,scenery,cameraMode='chase',guide=true,dialogKind='',lastHUD=0;
let destinationIndex=1,observedLandings=0;
const lightSettings={runway:false,landing:false,strobes:false,navigation:true};
const lightSwitchIds={runway:'runway-lights-switch',landing:'landing-lights-switch',strobes:'strobe-lights-switch',navigation:'navigation-lights-switch'};
function lightSwitchAvailable(key){return key==='strobes'||key==='navigation'||!!aircraft.landingLightRig;}
function applyLightSettings(){
  aircraft.setLandingLights?.(lightSettings.landing,lightSettings.runway);aircraft.setStrobes(lightSettings.strobes);
  aircraft.setNavigationLights(lightSettings.navigation);
  for(const [key,id]of Object.entries(lightSwitchIds)){
    const button=$(id),available=lightSwitchAvailable(key);
    button.disabled=!available;button.setAttribute('aria-pressed',String(available&&lightSettings[key]));button.querySelector('span').textContent=available?(lightSettings[key]?'ON':'OFF'):'N/A';
  }
  dashboard.setLighting(lightSettings,!!aircraft.landingLightRig);dashboard.update(model.state,cameraMode==='interior');
}
function toggleLightSwitch(key){lightSettings[key]=!lightSettings[key];applyLightSettings();}
for(const [key,id]of Object.entries(lightSwitchIds)){
  $(id).addEventListener('click',event=>{toggleLightSwitch(key);event.currentTarget.blur();});
  $(id).addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key))event.stopPropagation();});
}

let cameraYaw=0,cameraPitch=0,cameraZoom=1,cameraDrag=null;
let masterVolume=+$('sound-volume').defaultValue/100,masterAudioGain=null;
let stallHorn=null,audioContext=null,engine=null,wind=null,soundOn=false,soundChosen=false,crashSound=null,enginePlayPending=false;
let perimeterWarning=null,perimeterWarned=false;
const cameraTarget=new THREE.Vector3(),desiredCamera=new THREE.Vector3(),lookAt=new THREE.Vector3(),cameraAnchor=new THREE.Vector3(),cameraFollowDelta=new THREE.Vector3();
const trail=[],visited=new Set();let trailTime=0;

function setDialog(kind){
  dialogKind=kind;const s=model.state;$('dialog').dataset.kind=kind;$('dialog').hidden=false;
  const content={paused:['FLIGHT PAUSED','Take a breath.','Press any key or click to continue flying.','KEEP FLYING ↗'],crashed:['A LITTLE MORE PRACTICE','Every pilot starts here.',s.reason,'TRY AGAIN ↗']}[kind];
  $('dialog-label').textContent=content[0];$('dialog-title').textContent=content[1];$('dialog-text').textContent=content[2];$('dialog-primary').textContent=content[3];
  $('flight-stats').innerHTML='';if(kind==='paused')positionPauseMessage();
}
function positionPauseMessage(){
  const rect=instrumentPanel.getBoundingClientRect(),width=rect.width||Math.min(600,innerWidth-32),height=rect.height||190;
  const left=rect.width?rect.left:(innerWidth-width)/2,top=rect.height?rect.top:innerHeight-height-32;
  for(const [name,value] of Object.entries({left,top,width,height}))$('dialog').style.setProperty('--pause-'+name,value+'px');
}
function formatTime(seconds){return Math.floor(seconds/60)+':'+Math.floor(seconds%60).toString().padStart(2,'0');}
function startFlight(){centerControls();model.start();if(!soundChosen&&(navigator.userActivation?.isActive??true))setSoundEnabled(true);$('welcome').hidden=true;document.body.classList.remove('ready');clearFlightKeys();snapCamera();$('start').blur();}
function restart(){if(crashSound){crashSound.pause();crashSound.currentTime=0;}destinationIndex=1;observedLandings=0;resetCameraView();centerControls();model.reset();model.start();visited.clear();trail.length=0;trailTime=0;clearFlightKeys();$('welcome').hidden=true;$('dialog').hidden=true;dialogKind='';document.body.classList.remove('ready');$('power').value=0;updateAircraft();snapCamera();}
function pause(){if(model.state.mode!=='playing')return;model.state.paused=!model.state.paused;clearFlightKeys();if(model.state.paused)setDialog('paused');else{$('dialog').hidden=true;dialogKind='';}}
const cameraModes=['chase','cockpit','interior'];
let cleanViewFraming=null;
function setCameraMode(mode){if(mode===cameraMode)return;resetCameraView();cameraMode=mode;$('camera').textContent={chase:'CHASE CAM',cockpit:'PILOT CAM',interior:'COCKPIT CAM'}[cameraMode];updateAircraft();snapCamera();}
function toggleCamera(){
  if(cleanViewFraming!==null)return;
  setCameraMode(cameraModes[(cameraModes.indexOf(cameraMode)+1)%cameraModes.length]);
}
function updateViewportProjection(){
  camera.aspect=innerWidth/innerHeight;
  // Use the original focal length in pixels and show more scenery around it.
  camera.zoom=(cleanViewFraming?.height??innerHeight)/innerHeight;
  camera.updateProjectionMatrix();
}
function restoreCleanView(){
  if(!cleanViewFraming)return;
  cleanViewFraming=null;
  document.body.classList.remove('clean-view');
  updateViewportProjection();
  if(model.state.paused)positionPauseMessage();
}
function toggleCleanView(){
  if(cleanViewFraming){
    if(document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});
    else restoreCleanView();
    return;
  }
  const framing={height:innerHeight,gaugeWidth:instrumentStrip.clientWidth};
  cleanViewFraming=framing;
  document.body.classList.add('clean-view');
  if(!document.fullscreenElement)document.documentElement.requestFullscreen?.().then(()=>{
    if(!cleanViewFraming&&document.fullscreenElement===document.documentElement)return document.exitFullscreen();
  }).catch(()=>{});
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)restoreCleanView();});
function toggleDestination(){destinationIndex=(destinationIndex+1)%LANDING_SITES.length;updateHUD();}
function toggleGuide(){guide=!guide;$('guide').setAttribute('aria-pressed',guide);}
$('start').onclick=startFlight;$('restart').onclick=restart;$('pause').onclick=pause;$('camera').onclick=toggleCamera;$('guide').onclick=toggleGuide;$('destination').onclick=toggleDestination;
$('flaps').onclick=()=>{const s=model.state;if(s.airframe==='jet'&&s.indicatedAirspeed*KNOTS>JET.flapLimit)model.adjustFlaps(-1);else if(s.flapSetting<=-40){for(let step=0;step<3;step++)model.adjustFlaps(-1);}else model.adjustFlaps(1);$('flaps').blur();};
function heightAboveGround(s){return s.y-terrainHeight(s.x,s.z)-GROUND_CLEARANCE;}
const gearButton=$('gear-toggle');
function gearConditions(s){return [s.onGround,heightAboveGround(s),s.verticalSpeed,s.airborneTime,s.indicatedAirspeed*KNOTS];}
function updateGearControl(s){
  const gear=aircraft.gearControl?.(...gearConditions(s));
  gearButton.hidden=!gear;
  if(gear){
    gear.enabled=gear.enabled&&s.mode==='playing'&&!s.paused;
    gearButton.textContent=gear.direction==='up'?'GEAR UP':'GEAR DOWN';
    gearButton.title=gear.direction==='up'?'Retract the landing gear':'Lower the landing gear at or below '+JET.gearLimit+' KIAS';
    gearButton.disabled=!gear.enabled;
  }
  dashboard.setGearControl(gear);
}
function toggleGear(){
  const s=model.state;
  if(s.mode==='playing'&&!s.paused)aircraft.toggleGear?.(...gearConditions(s));
  updateGearControl(s);
  dashboard.update(s,cameraMode==='interior');
}
gearButton.addEventListener('click',()=>{toggleGear();gearButton.blur();});
gearButton.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key))event.stopPropagation();});
for(const id of ['jet-fuel','jet-payload'])$(id).addEventListener('change',()=>model.setJetLoad(+$('jet-fuel').value,+$('jet-payload').value));
$('dialog-primary').onclick=()=>dialogKind==='paused'?pause():restart();
$('power').addEventListener('input',event=>{if(model.state.mode==='ready')startFlight();model.state.throttle=+event.target.value/100;});$('power').addEventListener('pointerup',event=>event.target.blur());
const controlKeys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','w','s',' ','p','e','r','t','g','b','c','h','n','x','[',']'];
const flightKey=event=>({KeyW:'w',KeyS:'s',KeyE:'e',KeyR:'r',BracketLeft:'[',BracketRight:']'}[event.code]||(event.key.length===1?event.key.toLowerCase():event.key));
// Consume the resume key, including repeats until release, before focused controls see it.
window.addEventListener('keydown',event=>{
  const code=event.code||event.key;
  if((code==='Backslash'||event.key==='\\')&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&aircraft)toggleCleanView();
    return;
  }
  if(event.key==='Escape'&&cleanViewFraming!==null&&!document.fullscreenElement){
    event.preventDefault();event.stopImmediatePropagation();restoreCleanView();return;
  }
  if(model.state.mode==='playing'&&model.state.paused){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat){resumeKeys.add(code);pause();}
  }else if(resumeKeys.has(code)){event.preventDefault();event.stopImmediatePropagation();}
},true);
window.addEventListener('keyup',event=>resumeKeys.delete(event.code||event.key),true);
let resumePointerId=null,suppressResumeClick=false;
window.addEventListener('pointerdown',event=>{
  suppressResumeClick=false;
  if(model.state.mode!=='playing'||!model.state.paused||event.target.closest('#restart'))return;
  event.preventDefault();event.stopImmediatePropagation();
  resumePointerId=event.pointerId;suppressResumeClick=true;pause();
},true);
window.addEventListener('pointerup',event=>{
  if(event.pointerId!==resumePointerId)return;
  event.preventDefault();event.stopImmediatePropagation();resumePointerId=null;
},true);
window.addEventListener('click',event=>{
  if(!suppressResumeClick)return;
  suppressResumeClick=false;event.preventDefault();event.stopImmediatePropagation();
},true);

window.addEventListener('keydown',event=>{
  if(event.ctrlKey||event.metaKey||event.altKey||event.target.isContentEditable||event.target.matches('textarea,select,input:not([type="range"])'))return;
  const k=flightKey(event);
  if(controlKeys.includes(k))event.preventDefault();
  if(k==='r'){
    if(event.repeat)return;
    if(event.shiftKey){restart();return;}
  }
  if(!event.repeat){
    if(k==='x')centerControls();
    if((k==='['||k===']')&&model.state.mode==='playing'&&!model.state.paused){
      const opposite=k==='['?']':'[';
      const clearingTrim=controlMode.value==='sticky'&&keys.has('ArrowUp')&&keys.has('ArrowDown');
      if(!keys.has(opposite)&&!clearingTrim){
        model.state.elevatorTrim=clamp(model.state.elevatorTrim+(k===']'?trimIncrement:-trimIncrement),-trimLimit,trimLimit);
      }
      trimDelay=trimHoldDelay;
    }
    if(k==='w'&&model.state.mode==='ready')startFlight();
    if((k==='w'||k==='s')&&model.state.mode==='playing'&&!model.state.paused)model.state.throttle=clamp(model.state.throttle+(k==='w'?.05:-.05),0,1);
    if(k==='p')pause();if(k==='t')model.adjustFlaps(-1);if(k==='g')model.adjustFlaps(1);if(k==='c')toggleCamera();if(k==='h')toggleGuide();if(k==='n')toggleDestination();if(k==='Enter'&&model.state.mode==='ready')startFlight();
  }
  setFlightKey(k,true);
});
window.addEventListener('keyup',event=>setFlightKey(flightKey(event),false));
window.addEventListener('blur',()=>{clearFlightKeys();resumeKeys.clear();if(model.state.mode==='playing'&&!model.state.paused)pause();});
const touchMap={left:'ArrowLeft',right:'ArrowRight',up:'ArrowUp',down:'ArrowDown',brake:' ',rudderLeft:'e',rudderRight:'r'};
document.querySelectorAll('[data-control]').forEach(button=>{
  const key=touchMap[button.dataset.control];button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);setFlightKey(key,true);});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>setFlightKey(key,false));
});

function isJetSelected(){
  return aircraft?.group.userData.livery==='jet';
}
function engineSoundSource(){
  return isJetSelected()?'assets/sounds/jet_engine.mp3':'assets/sounds/car-engine-muffled.wav';
}
function resetEnginePlaybackRate(){
  const rate=isJetSelected()?1:.65;
  engine.defaultPlaybackRate=rate;engine.playbackRate=rate;
}
function initSound(){
  if(audioContext)return;
  audioContext=new (window.AudioContext||window.webkitAudioContext)();
  masterAudioGain=audioContext.createGain();masterAudioGain.gain.value=masterVolume;masterAudioGain.connect(audioContext.destination);
  // HTML audio also supports direct-file launches without routing local MP3s through CORS-sensitive media nodes.
  engine=new Audio(engineSoundSource());engine.preload='auto';engine.loop=true;engine.volume=0;resetEnginePlaybackRate();
  engine.preservesPitch=false;engine.webkitPreservesPitch=false;
  crashSound=new Audio('assets/sounds/explosion.mp3');crashSound.preload='auto';crashSound.volume=.65*masterVolume;
  perimeterWarning=new Audio('assets/sounds/perimeter-warning.wav');perimeterWarning.preload='auto';perimeterWarning.volume=masterVolume;
  const horn=audioContext.createOscillator();horn.type='sawtooth';horn.frequency.value=800;
  stallHorn=audioContext.createGain();stallHorn.gain.value=0;horn.connect(stallHorn).connect(masterAudioGain);horn.start();
  const mix=audioContext.createGain();mix.gain.value=.4;mix.connect(masterAudioGain);
  const buffer=audioContext.createBuffer(1,audioContext.sampleRate*2,audioContext.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=(Math.random()-.5)*.4;
  const noise=audioContext.createBufferSource();noise.buffer=buffer;noise.loop=true;const filter=audioContext.createBiquadFilter();filter.type='lowpass';filter.frequency.value=600;wind=audioContext.createGain();wind.gain.value=0;noise.connect(filter).connect(wind).connect(mix);noise.start();
}
function startEngineSound(){
  if(!engine||!engine.paused||enginePlayPending)return;
  const source=engine.src;
  enginePlayPending=true;
  Promise.resolve(engine.play()).catch(error=>{
    if(error.name!=='AbortError'&&engine.src===source&&soundOn&&model.state.mode==='playing'&&!model.state.paused){soundOn=false;$('sound').textContent='AUDIO UNAVAILABLE';$('sound').setAttribute('aria-pressed','false');}
  }).finally(()=>{enginePlayPending=false;});
}
async function setSoundEnabled(enabled){
  try{
    initSound();soundOn=enabled;$('sound').textContent=soundOn?'SOUND ON':'SOUND OFF';$('sound').setAttribute('aria-pressed',soundOn);
    if(soundOn){await audioContext.resume();if(model.state.mode==='playing'&&!model.state.paused)startEngineSound();}
    else{stallHorn.gain.cancelScheduledValues(audioContext.currentTime);stallHorn.gain.setValueAtTime(0,audioContext.currentTime);engine.pause();engine.volume=0;crashSound.pause();perimeterWarning.pause();wind.gain.setTargetAtTime(0,audioContext.currentTime,.05);}
  }catch{soundOn=false;$('sound').textContent='AUDIO UNAVAILABLE';$('sound').setAttribute('aria-pressed','false');}
}
$('sound').onclick=()=>{soundChosen=true;setSoundEnabled(!soundOn);$('sound').blur();};
function setSoundVolume(value){
  masterVolume=clamp(value,0,1);$('sound-volume-value').value=Math.round(masterVolume*100)+'%';
  if(masterAudioGain){masterAudioGain.gain.cancelScheduledValues(audioContext.currentTime);masterAudioGain.gain.value=masterVolume;}
  if(engine)engine.volume=soundOn&&model.state.mode==='playing'&&!model.state.paused?(.18+model.state.throttle*.42)*masterVolume:0;
  if(crashSound)crashSound.volume=.65*masterVolume;
  if(perimeterWarning)perimeterWarning.volume=masterVolume;
}
$('sound-volume').addEventListener('input',event=>setSoundVolume(+event.target.value/100));
$('sound-volume').addEventListener('pointerup',event=>event.currentTarget.blur());
$('sound-volume').addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(event.key))event.stopPropagation();});

function updateSound(dt){
  if(!audioContext)return;
  const s=model.state,active=soundOn&&s.mode==='playing'&&!s.paused;
  stallHorn.gain.setTargetAtTime(active&&s.stallWarning?.055:0,audioContext.currentTime,.025);
  if(!isJetSelected())engine.playbackRate=THREE.MathUtils.damp(engine.playbackRate,.65+THREE.MathUtils.clamp((s.engineRPM-800)/1950,0,1)*1.45,3.5,dt);
  if(active){engine.volume=THREE.MathUtils.damp(engine.volume,(.18+s.throttle*.42)*masterVolume,6,dt);startEngineSound();}
  else{engine.volume=0;engine.pause();}
  wind.gain.setTargetAtTime(active?s.speed/65*.12:0,audioContext.currentTime,.2);
  const {minX,maxX,minZ,maxZ}=VALLEY_BOUNDS;
  const edgeDistance=Math.min(s.x-minX,maxX-s.x,s.z-minZ,maxZ-s.z);
  // Rearm farther from the boundary so flying along the threshold cannot retrigger the clip.
  if(s.mode!=='playing'||edgeDistance>=1300)perimeterWarned=false;
  if(!active||!masterVolume||edgeDistance>=1300){
    if(!perimeterWarning.paused)perimeterWarning.pause();
  }else if(!perimeterWarned&&edgeDistance<=900){
    perimeterWarned=true;
    perimeterWarning.currentTime=0;
    perimeterWarning.play().catch(()=>{});
  }
}
function playCrashSound(){
  if(!soundOn||!crashSound)return;
  crashSound.currentTime=0;Promise.resolve(crashSound.play()).catch(()=>{});
}

function updateAircraft(){
  const state=model.state;aircraft.group.position.set(state.x,state.y,state.z);aircraft.group.quaternion.fromArray(state.quaternion);aircraft.group.visible=cameraMode!=='cockpit';aircraft.syncLandingLights?.();
  // Use the existing exterior glazing as tinted, see-through glass from the seat.
  const interior=cameraMode==='interior';
  const powerParent=interior||state.mode==='ready'?powerHUD:instrumentPanel;
  if(powerControl.parentElement!==powerParent){
    powerParent.append(powerControl);
    $('power').setAttribute('aria-orientation',powerParent===instrumentPanel?'vertical':'horizontal');
  }
  if(state.onGround)aircraft.updateGear?.(0,true);
  dashboard.update(state,interior);
  document.body.classList.toggle('cockpit-view',interior);
  const shell=aircraft.group.userData.cockpitShell;
  shell.userData.cabinView.value=interior?1:0;
  const side=interior?THREE.DoubleSide:THREE.FrontSide;
  if(shell.side!==side){shell.side=side;shell.needsUpdate=true;}
  for(const material of aircraft.group.userData.cockpitGlass){
    if(material.transparent!==interior){material.transparent=interior;material.opacity=interior?.14:1;material.depthWrite=!interior;material.needsUpdate=true;}
  }
  const near=interior?.04:.3,fov=interior?(aircraft.cockpitFov||74):61;if(camera.near!==near||camera.fov!==fov){camera.near=near;camera.fov=fov;camera.updateProjectionMatrix();}
  for(const flap of aircraft.flaps)flap.rotation.x=-state.flaps*Math.PI/180;
  for(const aileron of aircraft.ailerons)aileron.rotation.x=aileron.userData.side<0?state.leftAileron:state.rightAileron;
  for(const elevator of aircraft.elevators)elevator.rotation.x=-state.elevator;
  aircraft.rudder.quaternion.setFromAxisAngle(aircraft.rudderAxis,state.rudder);
}
function prepareCockpitShell(){
  // Render the inside of the existing skin, opening only the fitted window areas.
  const fuselage=aircraft.group.getObjectByName('Tapered fuselage'),material=fuselage.material.clone();
  const cabinView={value:0};material.userData.cabinView=cabinView;
  material.onBeforeCompile=shader=>{
    shader.uniforms.cabinView=cabinView;
    shader.uniforms.cabinFloorColor=cabinFloorColor;
    shader.vertexShader='attribute vec3 originalCabinPosition;\nvarying vec3 cabinPosition;\nuniform float cabinView;\n'+shader.vertexShader;
    // Give the inside of the existing nose cap clearance from the spinner/intakes.
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nif(cabinView>.5 && position.z< -3.39)transformed.z+=.12;\ncabinPosition=originalCabinPosition;');
    shader.fragmentShader=`varying vec3 cabinPosition;
uniform float cabinView;
uniform vec3 cabinFloorColor;
bool cabinWindow(vec3 p){
  float z=p.z;
  if(z> -1.78 && z< -.99 && p.y>.25 && abs(p.x)<mix(.66,.56,(z+1.78)/.79))return true;
  if(abs(p.x)<.45)return false;
  if(z> -.88 && z<.04){
    float top=z< -.70?mix(.99,1.06,(z+.88)/.18):1.06;
    if(p.y>.48 && p.y<top)return true;
  }
${REAR_WINDOW_SHADER}  return false;
}
`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(cabinWindow(cabinPosition))discard;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nif(cabinView>.5 && !gl_FrontFacing && cabinPosition.y<.1)diffuseColor.rgb=cabinFloorColor;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nif(cabinView>.5 && !gl_FrontFacing && cabinPosition.y<.1){metalnessFactor=0.;roughnessFactor=.96;}');
    // The matte floor takes its color from the selected scenery palette.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','if(cabinView>.5 && !gl_FrontFacing && cabinPosition.y<.1)outgoingLight=cabinFloorColor*(.80+.12*abs(normal.y));\n#include <opaque_fragment>');
  };
  fuselage.material=material;aircraft.group.userData.cockpitShell=material;
}
const aircraftVariants=new Map();
function selectAircraft(livery){
  if(aircraft.group.userData.livery===livery)return;
  const previous=aircraft;aircraftVariants.set(previous.group.userData.livery,previous);
  aircraft=aircraftVariants.get(livery)||makeAircraft({livery});
  if(!aircraft.group.userData.cockpitShell){
    const glazing=new Set();aircraft.group.traverse(part=>{if(part.isMesh&&part.userData.glazing)glazing.add(part.material);});
    aircraft.group.userData.cockpitGlass=[...glazing];prepareCockpitShell();
  }
  aircraft.propeller.rotation.z=previous.propeller.rotation.z;
  model.setAirframe(livery==='jet'?'jet':'cessna');
  if(livery==='jet')model.setJetGearPosition(aircraft.gearPosition);
  const engineSource=engineSoundSource();
  if(engine&&engine.getAttribute('src')!==engineSource){
    engine.pause();engine.volume=0;engine.src=engineSource;resetEnginePlaybackRate();
  }
  const panelPose=aircraft.dashboardPose||dashboard.group.userData.cessnaPose;dashboard.group.position.fromArray(panelPose.position);dashboard.group.scale.fromArray(panelPose.scale);
  scene.remove(previous.group);if(previous.landingLightRig)scene.remove(previous.landingLightRig);aircraft.group.add(dashboard.group);scene.add(aircraft.group);if(aircraft.landingLightRig)scene.add(aircraft.landingLightRig);world.setParkedLivery(livery==='classic'?'silver-red':'classic');scenery?.refreshMaterials();applyLightSettings();updateAircraft();updateHUD();
}
function resetCameraView(){cameraYaw=0;cameraPitch=0;cameraZoom=1;cameraDrag=null;}
function bindMouseCamera(){
  const surface=renderer.domElement;
  surface.title='Drag to look around; scroll to zoom; double-click to reset camera';
  surface.addEventListener('contextmenu',event=>event.preventDefault());
  surface.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='mouse'||![0,2].includes(event.button))return;
    event.preventDefault();
    if(cameraMode==='interior'&&event.button===0){
      const rect=surface.getBoundingClientRect(),ray=new THREE.Raycaster();scene.updateMatrixWorld(true);
      ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
      const hit=ray.intersectObject(dashboard.face,false)[0],key=hit&&dashboard.lightSwitchAt(hit.uv);
      if(key==='gear'){toggleGear();return;}
      if(key&&lightSwitchAvailable(key)){toggleLightSwitch(key);return;}
    }
    cameraDrag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:cameraYaw,pitch:cameraPitch};
    surface.setPointerCapture(event.pointerId);surface.classList.add('camera-dragging');
  });
  surface.addEventListener('pointermove',event=>{
    if(!cameraDrag||event.pointerId!==cameraDrag.id)return;
    const dx=event.clientX-cameraDrag.x,dy=event.clientY-cameraDrag.y;
    if(Math.abs(dx)+Math.abs(dy)<3)return;
    cameraYaw=wrap(cameraDrag.yaw-dx*.006);
    cameraPitch=clamp(cameraDrag.pitch+dy*.006,cameraMode==='chase'?-1.85:-1.35,1.2);
    snapCamera();
  });
  const finish=event=>{
    if(!cameraDrag||event.pointerId!==cameraDrag.id)return;
    cameraDrag=null;surface.classList.remove('camera-dragging');
    if(surface.hasPointerCapture(event.pointerId))surface.releasePointerCapture(event.pointerId);
  };
  for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,finish);
  surface.addEventListener('wheel',event=>{
    if(event.ctrlKey||event.metaKey||cameraMode!=='chase')return;
    event.preventDefault();
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1);
    cameraZoom=clamp(cameraZoom*Math.exp(clamp(delta,-1000,1000)*.001),.45,4);
    snapCamera();
  },{passive:false});
  surface.addEventListener('dblclick',()=>{resetCameraView();surface.classList.remove('camera-dragging');snapCamera();});
  window.addEventListener('blur',()=>{cameraDrag=null;surface.classList.remove('camera-dragging');});
}
function cameraPositions(){
  const s=model.state,forward=new THREE.Vector3(Math.sin(s.heading),0,-Math.cos(s.heading));
  camera.up.set(0,1,0);
  if(cameraMode!=='chase'){
    const orientation=aircraft.group.quaternion;
    const eye=cameraMode==='interior'?(aircraft.cockpitEye||aircraft.bodyPoint([-.23,1.105,-.45])):(aircraft.pilotEye||aircraft.bodyPoint([0,1.35,-1.9]));
    desiredCamera.set(...eye).applyQuaternion(orientation).add(new THREE.Vector3(s.x,s.y,s.z));
    const pitch=cameraPitch-(cameraMode==='interior'?(aircraft.cockpitPitch??.36):0);
    const direction=new THREE.Vector3(Math.sin(cameraYaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(cameraYaw)*Math.cos(pitch)).applyQuaternion(orientation);
    camera.up.applyQuaternion(orientation);lookAt.copy(desiredCamera).addScaledVector(direction,120);
  }else{
    const ready=s.mode==='ready',targetHeight=ready?1.5:(aircraft.chaseTargetHeight??-3.97);
    // Frame the wings just inside the visible gauge row, including after a resize.
    const elevation=Math.atan2(6.15,10.65),gaugeWidth=Math.max(160,cleanViewFraming?.gaugeWidth||instrumentStrip.clientWidth);
    const framingHeight=cleanViewFraming?.height??innerHeight;
    const focalLength=framingHeight/(2*Math.tan(camera.fov*Math.PI/360));
    const radius=(aircraft.cameraSpan||12.48)*focalLength/(gaugeWidth*.92)+(.29-targetHeight)*Math.sin(elevation)-.58*Math.cos(elevation);
    const viewSpeed=s.speed/(s.onGround?1:model.speedMultiplier);
    const distance=ready?35:radius*Math.cos(elevation)+viewSpeed*.10,height=ready?12:targetHeight+radius*Math.sin(elevation)+viewSpeed*.03;
    // Orbit from the actual default pose, so the first drag preserves framing.
    const baseElevation=ready?Math.atan2(10.5,Math.hypot(35,20)):Math.atan2(height-targetHeight,distance);
    const orbitElevation=clamp(baseElevation+cameraPitch,-1.5,1.35),yaw=s.heading+(ready?Math.atan2(-20,35):0)+cameraYaw;
    const orbitRadius=(ready?Math.hypot(35,20,10.5):Math.hypot(distance,height-targetHeight))*cameraZoom;
    lookAt.set(s.x-(ready?6:0),s.y+targetHeight,s.z);
    if(!ready&&aircraft.chaseTargetZ)lookAt.add(new THREE.Vector3(0,0,aircraft.chaseTargetZ).applyQuaternion(aircraft.group.quaternion));
    desiredCamera.set(lookAt.x-Math.sin(yaw)*Math.cos(orbitElevation)*orbitRadius,lookAt.y+Math.sin(orbitElevation)*orbitRadius,lookAt.z+Math.cos(yaw)*Math.cos(orbitElevation)*orbitRadius);
    desiredCamera.y=Math.max(desiredCamera.y,terrainHeight(desiredCamera.x,desiredCamera.z)+3);
  }
}
function snapCamera(){if(!camera||!aircraft)return;cameraPositions();camera.position.copy(desiredCamera);cameraTarget.copy(lookAt);cameraAnchor.set(model.state.x,model.state.y,model.state.z);camera.lookAt(cameraTarget);}
function updateScene(dt){
  const s=model.state;updateAircraft();aircraft.updateLights(dt);
  aircraft.updateEngine?.(s.throttle,s.speed,dt,s.onGround&&onRunway(s.x,s.z));
  if(aircraft.updateGear){
    aircraft.updateGear(dt,s.onGround,heightAboveGround(s),s.verticalSpeed,s.airborneTime,s.indicatedAirspeed*KNOTS);
    model.setJetGearPosition(aircraft.gearPosition);
  }
  aircraft.propeller.rotation.z+=dt*s.engineRPM*Math.PI/30;cameraPositions();
  // Follow translation immediately; smooth only changes in the relative camera pose.
  // Otherwise dragging snaps away the accumulated follow lag and the plane appears to leap.
  cameraFollowDelta.set(s.x,s.y,s.z).sub(cameraAnchor);
  camera.position.add(cameraFollowDelta);cameraTarget.add(cameraFollowDelta);cameraAnchor.set(s.x,s.y,s.z);
  if(cameraMode==='interior'){camera.position.copy(desiredCamera);cameraTarget.copy(lookAt);}else{camera.position.lerp(desiredCamera,1-Math.exp(-dt*3.2));cameraTarget.lerp(lookAt,1-Math.exp(-dt*3.5));}camera.lookAt(cameraTarget);
  world.airportLighting.update(dt,camera.position);
  world.sky.position.copy(camera.position);
  world.sun.position.set(s.x+scenery.sunOffset.x,s.y+scenery.sunOffset.y,s.z+scenery.sunOffset.z);world.sun.target.position.set(s.x,0,s.z);world.sun.target.updateMatrixWorld();
  world.airportMarkers.forEach((marker,i)=>{
    marker.visible=cleanViewFraming===null&&guide&&i===destinationIndex&&s.mode!=='ready';
    const airport=LANDING_SITES[i];marker.material.opacity=clamp(Math.hypot(s.x-airport.x,s.z-airport.z)/700,.25,.9);
  });
  world.gates.forEach((gate,i)=>{
    gate.visible=cleanViewFraming===null&&guide&&s.mode!=='ready';gate.material.opacity=visited.has(i)?.13:.42;
    if(s.mode==='playing'&&!s.paused&&!visited.has(i)&&gate.position.distanceTo(aircraft.group.position)<64){visited.add(i);s.checkpoints=visited.size;gate.material.color.set(0xa4e3b4);}
  });
}

const mapCanvas=$('map'),mapContext=mapCanvas.getContext('2d'),mapBase=document.createElement('canvas');mapBase.width=240;mapBase.height=240;
let nightInterface=false;
const cabinFloorColor={value:new THREE.Color()};
const chart=VALLEY_BOUNDS,chartWidth=chart.maxX-chart.minX,chartLength=chart.maxZ-chart.minZ;
const airportLabel=airport=>airport.name.replace(/ (?:Airfield|Strip)$/,'').toUpperCase();
const mapPoint=(x,z)=>({x:(x-chart.minX)/chartWidth*240,y:(z-chart.minZ)/chartLength*240});
function buildMap(){
  const ctx=mapBase.getContext('2d');for(let y=0;y<240;y+=2)for(let x=0;x<240;x+=2){const wx=chart.minX+x/240*chartWidth,wz=chart.minZ+y/240*chartLength,h=terrainHeight(wx,wz);ctx.fillStyle=nightInterface?(Math.abs(wx-riverX(wz))<riverWidth(wz)?'#173948':h>1450?'#33414c':h>800?'#26343c':h>250?'#1a2c31':h>95?'#192830':'#111f25'):(Math.abs(wx-riverX(wz))<riverWidth(wz)?'#67bfc1':h>1450?'#c6d7c0':h>800?'#698a75':h>250?'#4f8069':h>95?'#638367':'#73936e');ctx.fillRect(x,y,2,2);}
  ctx.strokeStyle=nightInterface?'#7f8b9829':'#dbe0b72b';ctx.lineWidth=.7;for(let n=0;n<=240;n+=40){ctx.beginPath();ctx.moveTo(n,0);ctx.lineTo(n,240);ctx.moveTo(0,n);ctx.lineTo(240,n);ctx.stroke();}
  ctx.strokeStyle=nightInterface?'#a88255':'#f9e7c1';ctx.lineWidth=2;
  for(const airport of LANDING_SITES){
    ctx.strokeStyle=airport.surface==='dirt'?(nightInterface?'#bd9263':'#e1ba8a'):(nightInterface?'#a88255':'#f9e7c1');
    const runway=mapPoint(airport.x,airport.z+airport.length/2),end=mapPoint(airport.x,airport.z-airport.length/2);ctx.beginPath();ctx.moveTo(runway.x,runway.y);ctx.lineTo(end.x,end.y);ctx.stroke();}
  const town=mapPoint(-850,600),settlement=mapPoint(SOUTH_SETTLEMENT.x,SOUTH_SETTLEMENT.z);
  ctx.fillStyle=nightInterface?'#655037':'#d5bc91';
  ctx.fillRect(town.x-5,town.y-5,10,10);
  ctx.fillRect(settlement.x-5,settlement.y-2,4,5);

  ctx.strokeStyle=nightInterface?'#a98260':'#dbcfb7';ctx.lineWidth=1.5;
  for(const bridge of [world.bridge,world.southBridge]){
    const west=mapPoint(bridge.x-bridge.length/2,bridge.z),east=mapPoint(bridge.x+bridge.length/2,bridge.z);
    ctx.beginPath();ctx.moveTo(west.x,west.y);ctx.lineTo(east.x,east.y);ctx.stroke();
  }

  // A fixed north arrow keeps the north-up chart oriented at a glance.
  ctx.save();ctx.translate(217,25);
  ctx.fillStyle=nightInterface?'#121b27e8':'#1c3b3bdb';
  ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=nightInterface?'#c1996b99':'#f6e3b993';ctx.lineWidth=.7;ctx.stroke();
  ctx.fillStyle=nightInterface?'#e2b684':'#fff0cb';ctx.font='bold 8px Arial';ctx.textAlign='center';
  ctx.fillText('N',0,-4);
  ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(4,8);ctx.lineTo(0,6);ctx.lineTo(-4,8);ctx.closePath();ctx.fill();
  ctx.restore();
}
function applyInterfaceScenery(preset){
  nightInterface=preset.id==='night';document.body.classList.toggle('night-ui',nightInterface);
  cabinFloorColor.value.setHex(preset.cabinFloor);
  instruments.setNightMode(nightInterface);dashboard.setNightMode(nightInterface);buildMap();drawMap();
  instruments.update(model.state);dashboard.update(model.state,cameraMode==='interior');
}
function drawMap(){
  const ctx=mapContext,s=model.state;ctx.clearRect(0,0,240,240);ctx.drawImage(mapBase,0,0);
  if(trail.length>1){ctx.strokeStyle=nightInterface?'#b8865077':'#ffe2a0a6';ctx.lineWidth=1;ctx.beginPath();trail.forEach((p,i)=>{const q=mapPoint(p.x,p.z);if(i===0)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y);});ctx.stroke();}
  if(guide)world.gates.forEach((g,i)=>{const p=mapPoint(g.position.x,g.position.z);ctx.strokeStyle=visited.has(i)?(nightInterface?'#63886b':'#bfeec1'):(nightInterface?'#a58a63':'#fae0a2');ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.stroke();});
  const destination=LANDING_SITES[destinationIndex],target=mapPoint(destination.x,destination.z),plane=mapPoint(s.x,s.z);
  if(guide){ctx.strokeStyle=nightInterface?'#b8865055':'#ffe2a088';ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(plane.x,plane.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);}
  LANDING_SITES.forEach((a,i)=>{const p=mapPoint(a.x,a.z);ctx.fillStyle=i===destinationIndex?(nightInterface?'#dfad73':'#fff3bd'):(nightInterface?'#a58c6b':'#e0dcc5');ctx.font='bold 8px Arial';ctx.textAlign='center';ctx.fillText(airportLabel(a),p.x,p.y-21);ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.strokeStyle=ctx.fillStyle;ctx.stroke();});
  const p=mapPoint(s.x,s.z);ctx.save();ctx.translate(clamp(p.x,7,233),clamp(p.y,7,233));ctx.rotate(Math.atan2(Math.sin(s.heading)/chartWidth,Math.cos(s.heading)/chartLength));ctx.fillStyle=nightInterface?'#e8b16c':'#fff7df';ctx.shadowColor='#193a3c';ctx.shadowBlur=3;ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(-5,5);ctx.lineTo(0,2);ctx.lineTo(5,5);ctx.closePath();ctx.fill();ctx.restore();
}
function updateJetReadout(s){
  const jet=s.airframe==='jet';
  $('jet-instrument-readouts').hidden=!jet||s.mode==='ready';
  $('jet-load').hidden=!jet||!s.onGround||s.groundSpeed>.5||s.wasAirborne;
  if(!jet)return;
  const readings=jetInstrumentReadings(s);
  $('jet-speed').textContent=readings.speed;
  $('jet-mach').textContent=readings.mach;
  $('jet-g').textContent=readings.load;
  $('jet-fuel-value').textContent=readings.fuel;
  $('jet-afterburner').hidden=!readings.afterburner;
  $('jet-aoa').hidden=s.onGround;
  $('jet-indexer').textContent=readings.indexer;
  $('jet-indexer').dataset.onSpeed=String(readings.onSpeed);
  $('jet-aoa-value').textContent=readings.aoa;
}
function updateHUD(){
  if(cameraMode!=='interior')instruments.update(model.state);
  const s=model.state,knots=s.indicatedAirspeed*1.94384,agl=Math.max(0,heightAboveGround(s)),destination=LANDING_SITES[destinationIndex],range=Math.hypot(s.x-destination.x,s.z-destination.z);
  $('speed').innerHTML=Math.round(knots)+'<small>KTS</small>';$('altitude').innerHTML=Math.round(agl*3.28084)+'<small>FT</small>';$('heading').innerHTML=(((s.heading*180/Math.PI)+360)%360).toFixed(0).padStart(3,'0')+'<small>°</small>';
  $('flaps').textContent='FLAPS '+s.flapSetting+'°';$('flaps').setAttribute('aria-label','Flaps '+s.flapSetting+' degrees. Click to cycle settings; T raises and G lowers flaps.');$('flaps').disabled=s.mode!=='playing'||s.paused||(s.airframe==='jet'&&knots>JET.flapLimit&&s.flapSetting===0);
  updateGearControl(s);
  $('jet-gear').hidden=s.airframe!=='jet';
  if(s.airframe==='jet')$('jet-gear-position').textContent=s.gearPosition===0?'GEAR DOWN':s.gearPosition===1?'GEAR UP':'GEAR IN TRANSIT';
  updateJetReadout(s);
  $('power').value=Math.round(s.throttle*100);$('power-label').textContent=Math.round(s.throttle*100)+'%';$('speed-bar').style.width=clamp(knots/(s.airframe==='jet'?800:140)*100,0,100)+'%';$('altitude-bar').style.width=clamp(agl/1000*100,0,100)+'%';
  const readout=$('aeroReadout');if(readout)readout.textContent='AOA '+(s.alpha*180/Math.PI).toFixed(1)+' / SLIP '+(s.beta*180/Math.PI).toFixed(1);
  const engineReadout=s.airframe==='jet'?Math.round(s.engineRPM/27.5)+'% SPOOL':Math.round(s.engineRPM)+' RPM';
  document.querySelector('.power-note').textContent=engineReadout+' / TRIM '+(s.elevatorTrim*180/Math.PI).toFixed(1);
  $('distance-flown').textContent=(s.distance/1000).toFixed(1)+' KM FLOWN';$('map-coordinates').textContent=visited.size?'SCENIC GATES '+visited.size+' / 3':'CLOUDREST';
  $('destination').textContent='TO: '+airportLabel(destination)+' / N';
  $('home-distance').textContent=s.mode==='ready'?'CLOUDREST AIRFIELD':(range/1000).toFixed(1)+' KM TO '+airportLabel(destination);
  const groundAirport=airportSurfaceAt(s.x,s.z)||LANDING_SITES.find(a=>a.id===s.landingAirport)||AIRPORT;
  const groundName=airportLabel(groundAirport);
  $('phase').textContent=s.mode==='ready'?'CLEAR FOR TAKEOFF':s.onGround?s.phase==='rollout'?'TOUCHDOWN / B TO BRAKE':s.phase==='taxi'?(!airportSurfaceAt(s.x,s.z)?'GRASS TAXI / 5 KT MAX':(s.speed<.1?'PARKED AT ':'TAXI / ')+groundName):'RUNWAY 36 / CLEARED':s.explored?'EXPLORE / LAND / FLY AGAIN':'THE VALLEY IS YOURS';
  const jet=isJetSelected();
  const jetApproach=jet&&!s.onGround&&agl<150&&(s.verticalSpeed<0||(s.explored&&s.airborneTime>=12))
    ?LANDING_SITES.find(airport=>Math.hypot(s.x-airport.x,s.z-airport.z)<1800):undefined;
  const jetTakeoff='Jet takeoff: add power with W. Rotate near '+Math.round(s.rotationKias)+' KIAS.';
  let tip=jet?jetTakeoff:'A little power. A little courage. A whole valley to discover.';
  if(s.mode==='playing'){
    if(s.onGround){
      if(s.phase==='rollout')tip='Touchdown at '+groundAirport.name+'. Hold B or Space to brake, then use low power to taxi.';
      else if(s.phase==='taxi'&&!airportSurfaceAt(s.x,s.z))tip='Grass taxi: walking pace, 5 knots maximum. W/S: power. Left/Right: steer. B or Space: brakes. Return to the runway for takeoff.';
      else if(s.phase==='taxi'&&groundAirport.surface==='dirt')tip='Southdell dirt strip: use low power with W/S, steer with Left/Right, and brake with B or Space.';
      else if(s.phase==='taxi')tip='W/S: low taxi power. Left/Right: steer. B or Space: brakes. Follow the yellow lines to parking or back to the runway for takeoff.';
      else if(jet)tip=knots<s.rotationKias?jetTakeoff:'Jet rotation: pull back smoothly with Down.';
      else tip=knots<50?'Add power with W. Rotate gently near 50 knots, then trim the climb with [ / ].':'Pull back with Down to take off.';
    }
    else if(jet&&s.stalled)tip='JET STALL \u00b7 Ease the nose down to unload the wing.';
    else if(!jet&&s.speed<s.stallSpeed*1.2)tip='LOW AIRSPEED · Add power with W and keep the nose level.';
    else if(jet&&knots>JET.flapLimit&&s.flapSetting<0)tip='FLAPS EXTENDED \u00b7 Raise flaps above 220 KIAS.';
    else if(jetApproach){
      tip=agl<12&&s.verticalSpeed<0
        ?'Jet landing: keep the wings level, flare gently, then hold the nose up briefly on rollout.'
        :'Jet approach to '+jetApproach.name+': extend flaps below 220 KIAS. Lower the gear with the button or let it extend automatically on final. Aim for 155–175 KIAS and a green AOA circle.';
    }
    else if(jet&&s.airborneTime<12)tip='Jet climb: raise flaps and trim for 300\u2013350 KIAS. Gear retracts after '+JET.gearRetractDelay+' seconds.';
    else if(jet)tip='Jet cruise: Mach 0.80. The final 12% of throttle engages afterburner.';
    else if(agl<25&&s.airTime<12)tip='Climb gently. Use [ and ] to trim, and E / R to coordinate the rudder.';
    else if(!jet&&s.explored&&range<1800)tip='Approaching '+destination.name+': line up, reduce power, and descend gently. Aim for 45–65 knots.';
    else tip=s.explored?'Follow the selected airport marker whenever you’re ready. Your runway is waiting.':'Follow the river north to Ridgeview, or press N to switch airport guidance.';
  }
  $('flight-tip').textContent=s.paused?'Flight paused. Press any key or click to continue.':tip;drawMap();
}

try{
  window.AlpineBoot?.progress('Starting the flight engine…');
  renderer=new THREE.WebGLRenderer({antialias:true,logarithmicDepthBuffer:true,powerPreference:'high-performance'});renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.outputColorSpace=THREE.SRGBColorSpace;$('world').append(renderer.domElement);bindMouseCamera();
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(61,innerWidth/innerHeight,.3,48000);world=buildWorld(scene);aircraft=makeAircraft({livery:'silver-red'});
  const cockpitGlass=new Set();aircraft.group.traverse(part=>{if(part.isMesh&&part.userData.glazing)cockpitGlass.add(part.material);});aircraft.group.userData.cockpitGlass=[...cockpitGlass];prepareCockpitShell();
  dashboard=makeCockpitPanel();const panelOrigin=aircraft.bodyPoint([0,-.05,-1.3]),panelYScale=aircraft.bodyPoint([0,1,-1.3])[1]-aircraft.bodyPoint([0,0,-1.3])[1];dashboard.group.position.set(0,panelOrigin[1]+.10,-.73);dashboard.group.scale.set(.9,panelYScale,1);dashboard.group.userData.cessnaPose={position:dashboard.group.position.toArray(),scale:dashboard.group.scale.toArray()};aircraft.group.add(dashboard.group);
  scene.add(aircraft.group);if(aircraft.landingLightRig)scene.add(aircraft.landingLightRig);applyLightSettings();updateAircraft();snapCamera();buildMap();scenery=createSceneryController(scene,world,renderer,applyInterfaceScenery);createSceneryPicker(scenery);createAircraftPicker(selectAircraft);document.body.classList.add('ready');
  window.addEventListener('resize',()=>{updateViewportProjection();renderer.setSize(innerWidth,innerHeight);if(model.state.paused)positionPauseMessage();});
  let previous=performance.now(),frames=0;
  function animate(now){
    const dt=Math.min((now-previous)/1000,.1);previous=now;
    const input={power:(keys.has('w')?1:0)-(keys.has('s')?1:0),brake:keys.has(' ')||keys.has('b'),trim:(keys.has(']')?1:0)-(keys.has('[')?1:0)};
    const substeps=Math.max(1,Math.ceil(dt/.016)),step=dt/substeps;
    for(let n=0;n<substeps;n++){
      const controls={...input};
      if(model.state.mode==='playing'&&!model.state.paused)updateFlightInput(step,controls);
      model.update(step,Object.assign(controls,heldControls));
    }
    const s=model.state;
    if(s.landings>observedLandings){observedLandings=s.landings;destinationIndex=s.landingAirport===AIRPORT.id?1:0;}
    if(s.mode==='playing'&&!s.paused){
      if(!s.onGround)for(const b of world.obstacles){if(collidesWithObstacle(s,b)){model.crash(b.kind?'You clipped the '+b.kind+'. Fly below the deck and between the support pillars.':'Give buildings a little more clearance. Climb above the town before turning.');break;}}
      trailTime+=dt;if(trailTime>.7){trailTime=0;trail.push({x:s.x,z:s.z});if(trail.length>500)trail.shift();}
    }
    if(s.mode==='crashed'&&dialogKind!==s.mode){playCrashSound();setDialog(s.mode);}
    updateScene(s.paused?0:dt);updateSound(s.paused?0:dt);if(now-lastHUD>90){updateHUD();lastHUD=now;}renderer.render(scene,camera);frames++;
    if(frames===2){if(window.AlpineBoot)window.AlpineBoot.complete();else $('loading').hidden=true;}
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
  window.AlpineFlight={model,scenery,parameters:C150,trim:trimForSpeed,get state(){return model.state;},world,renderer,scene,camera,get aircraft(){return aircraft;},dashboard,instruments,restart,start:startFlight,pause,toggleCamera,snapCamera,get ready(){return frames>2;}};
}catch(error){console.error(error);if(window.AlpineBoot)window.AlpineBoot.fail('3D graphics could not start. Try Chrome or Edge with graphics acceleration enabled.');else $('loading').innerHTML='<strong>We couldn’t open the valley.</strong><small>Try Chrome or Edge with graphics acceleration enabled.</small>';}

