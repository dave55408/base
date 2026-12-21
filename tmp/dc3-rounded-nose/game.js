import {C150,engineRPMTarget,trimForSpeed} from './aerodynamics.js';
import {southdellLakeShore,southdellStreams,southdellLakeLevel} from './southdell-water.js';
import {FLOAT_HALF_SPAN,FLOAT_STEP_SPEED,DC3_FLOAT_STEP_SPEED,GOONEY_FLOAT_STEP_SPEED,floatWaterAt,lakeDock,lakeScout,lakeTarget,lakeWind,lakeWindHud} from './water-landing.js';
import {setFloatGear,updateFloatWheels} from './floatplane.js';
import {JET,JET_CESSNA_SPEED_FACTOR,KNOTS} from './jet-flight.js';
import {DC3,dc3EngineRPM} from './dc3-flight.js';
import {MAX8,max8EngineRPM} from './max8-flight.js';
import {C130,c130EngineRPM} from './c130-flight.js';
import {GOONEY,gooneyEngineRPM} from './gooney-flight.js';
import {SIDE_WINDOW_SHADER,WINDSHIELD_SHADER,WINDSHIELD_SILL_GLSL} from './rear-window-shape.js';
import {createAircraftPicker} from './aircraft-picker.js';
import {layoutMapPanel,createMapViewport} from './draggable-map.js';
import {createSceneryController,createSceneryPicker} from './scenery.js';
import * as THREE from './vendor/three.module.js';
import {FlightModel,supportsFloatplane,AIRPORT,MAX8_CLOUDREST_RUNWAY,CLOUDREST_FIELD_Z,FIR_HOLLOW_AVENUE,LANDING_SITES,RUNWAYS,runwayPoint,SOUTH_SETTLEMENT,VALLEY_BOUNDS,VALLEY_EDGE_MESSAGE,RIVER_LEVEL,GRASS_TAXI_MAX_KNOTS,riverWaterAt,airportSurfaceAt,onTakeoffSurface,collidesWithObstacle,terrainHeight,riverX,riverWidth,clamp,wrap} from './flight.js';
import {buildWorld,makeAircraft} from './world.js';
import {createDeliveryMenu,createDeliveryRun} from './delivery-missions.js';
import {createChallengeRun} from './flight-challenges.js';
import {createHangarReflections} from './hangar-reflections.js';
import {makeCockpitPanel} from './cockpit-panel.js';
import {createFlightInstruments,jetInstrumentReadings} from './flight-instruments.js';
import {createFlightResolution} from './flight-resolution.js';

const $=id=>document.getElementById(id),model=new FlightModel(),keys=new Set(),resumeKeys=new Set();
const compactViewport=window.matchMedia('(width < 480px), (width <= 1024px) and (pointer: coarse)');
const portraitViewport=window.matchMedia('(orientation: portrait)');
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
function clearFlightKeys(){
  for(const key of keys)setFlightKey(key,false);
  resetMobileControls();
  if(compactViewport.matches)clearCameraGesture();
}
const instruments=createFlightInstruments($('six-pack'));
const instrumentStrip=document.querySelector('.instrument-strip');
const instrumentStack=document.querySelector('.instrument-stack');
const flightControls=document.createElement('div');flightControls.className='flight-controls';
document.body.append(flightControls);flightControls.append(document.querySelector('.hud'),instrumentStack,$('keyboard-guide'),$('mobile-flight-controls'));
const powerControl=document.querySelector('.power-metric'),powerHUD=document.querySelector('.hud'),instrumentPanel=document.querySelector('.flight-instruments');
const mapPanel=$('flight-map'),mapToggle=$('mobile-map-toggle');
const mobileFlapsIndicator=$('mobile-flaps-indicator'),mobileGearToggle=$('mobile-gear-toggle');
const layoutMap=layoutMapPanel(mapPanel,compactViewport);
mapToggle.onclick=()=>{
  const open=mapPanel.classList.toggle('mobile-map-open');
  mapToggle.setAttribute('aria-expanded',String(open));
  mapToggle.textContent=open?'Hide map':'Show map';
  if(open)drawMap();
};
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
const trimDownKey='0',trimUpKey='p',trimKeyHint=trimDownKey+' / '+trimUpKey.toUpperCase();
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
const DELIVERY_RECEIPT_DELAY=2500;
let deliveryRun=null,deliveryReceiptTimer,desktopScenery='original',mobileScenery='sunrise',freeFloatplane=false;
const performanceSelect=$('performance');
const performancePresets={
  low:{scenery:'original',resolution:'extraLow'},
  medium:{scenery:'valley',resolution:'low'},
  high:{scenery:'valley-plus',resolution:'high'},
};
const performancePreferenceKey='alpine-flight-performance-preference';
try{
  const savedPreference=localStorage.getItem(performancePreferenceKey);
  if(Object.prototype.hasOwnProperty.call(performancePresets,savedPreference))performanceSelect.value=savedPreference;
}catch{}
performanceSelect.addEventListener('change',()=>{
  try{localStorage.setItem(performancePreferenceKey,performanceSelect.value);}catch{}
});
const deliveryMenu=createDeliveryMenu({onStart:startDelivery,onHome:openStartScreen});
const deliverySuccess=$('delivery-success');
const valleyBoundaryMessage=$('valley-boundary-message'),valleyWrapTransition=$('valley-wrap-transition');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const flightHelp=$('flight-help'),flightTipText=$('flight-tip-text'),flightTipEnding=$('flight-tip-ending');
const aircraftAbout=$('aircraft-about');
const aircraftInfo={
  cessna:{
    title:'Cessna 150',
    history:'Introduced by Cessna in 1958 as a two-seat tricycle-gear successor to the tailwheel Cessna 140. Over 23,000 units were built before production ended in 1977 in favor of the Cessna 152.',
    facts:'It is one of the most popular flight-training aircraft ever built, and its slow cruise speed (around 90–100 knots) makes cross-country flights a test of patience and wind planning.',
    sim:'A lightweight, single-engine, high-wing trainer known for forgiving flight dynamics, low stall speeds, and simple instrumentation, making it ideal for VFR sightseeing and learning basic flight mechanics.',
  },
  dc3:{
    title:'Douglas DC-3',
    history:'First flown in December 1935, the DC-3 revolutionized commercial air travel by allowing airlines to profitably carry passengers without relying on government mail subsidies. During WWII, the military variant (the C-47 Skytrain) served as the backbone of Allied air transport.',
    facts:'Often credited as the plane that made modern commercial aviation possible, hundreds of DC-3s and turbine-converted variants remain in active commercial and cargo service nearly a century after its debut.',
    sim:'A classic twin-engine radial taildragger that demands careful rudder coordination during takeoff and landing, manual engine management, and traditional analog navigation.',
  },
  c130:{
    title:'Lockheed C-130 Hercules',
    history:'Developed in the early 1950s to meet a U.S. Air Force requirement for a versatile tactical airlifter, the C-130 entered service in 1956. It remains in production today as the C-130J Super Hercules.',
    facts:'It holds the record for the longest continuous military aircraft production run in history (over 70 years) and is the largest and heaviest aircraft ever to land and take off from an aircraft carrier (accomplished in 1963 without arresting gear).',
    sim:'A rugged, four-engine turboprop military transport capable of short-field takeoffs and landings (STOL) on unimproved runways, featuring high visibility from a large greenhouse cockpit and heavy cargo-hauling handling.',
  },
  max8:{
    title:'Boeing 737 MAX 8',
    history:'Launched in 2011 as the fourth generation of the Boeing 737 family to compete with the Airbus A320neo, it first flew in 2016 and entered commercial service in 2017. Following two fatal crashes linked to its MCAS flight-control software, the fleet was grounded worldwide from 2019 to late 2020 for extensive redesigns and recertification.',
    facts:'Its distinctive split-tip "Advanced Technology" winglets and chevron-edged engine nacelles reduce fuel burn and noise by roughly 14–20% compared to the previous-generation 737 Next Generation.',
    sim:'A modern, narrow-body twinjet airliner featuring large winglets, high-bypass LEAP-1B engines, and an advanced glass cockpit with four large displays for automated, high-altitude IFR airline operations. The MAX 8 carries speed in descent, so reduce thrust early and use the speed brakes (J or the Speedbrake button) as needed to slow before setting up for approach.',
  },
  jet:{
    title:'Northrop F-5E Tiger II',
    history:'In the game’s fictional history, the Jet started as a Cessna 150 test airframe. The Cloudrest crew kept the trainer’s familiar control layout while rebuilding the prototype around a low wing and twin jet engines, eventually giving it an F-5E-inspired shape.',
    facts:'The test pilots nicknamed it “the fast Cessna.” They flew the same valley circuit in both aircraft to learn how much sooner they needed to reduce power and start slowing down in the Jet.',
    sim:'A fast, responsive twinjet with a handling slider that ranges from Cessna-style behavior to a more demanding jet model. Start slowing well before the runway and watch your gear and flap speeds. In full Jet mode, the upper end of the throttle engages afterburner, and the green angle-of-attack cue helps you judge the approach.',
  },
  gooney:{
    title:'Gooney Bird',
    history:'In the game’s fictional history, the Gooney Bird began as a Cloudrest hangar project to build one airplane using ideas and parts from every other aircraft in the fleet. The crew built it around two stacked wings, with room for observation domes and optional floats.',
    facts:'The mashup combines Cessna wing sections, the Jet’s tail exhaust, DC-3-style radial nacelles, modern eight-blade scimitar propellers, and 737 MAX split-tip winglets. Unlike traditional straight-bladed propellers, this swept geometry delays compressibility drag and shockwave formation at high tip speeds, improving aerodynamic efficiency while lowering noise and vibration. Its shape was so distinctive that ground crews could recognize it on approach before they could read the registration.',
    sim:'A heavy experimental aircraft with twin propellers, tail-jet thrust, and the option to operate from water on floats. The wide wings and external tanks add roll inertia and drag, so bank smoothly and plan your descent early. Use Flaps 15 for takeoff, then set up final with the gear down and Flaps 30 for a runway landing.',
  },
};
const flightSettings=$('mobile-settings');
const customAirplanes=$('show-custom-airplanes');
const customAirplanesKey='alpine-flight-show-custom-airplanes';
try{customAirplanes.checked=localStorage.getItem(customAirplanesKey)==='true';}catch{}
const cloudrestMapDialog=$('cloudrest-map-dialog');
let settingsSnapshot,flightResolution,showCustomAircraft;
customAirplanes.addEventListener('change',()=>showCustomAircraft(customAirplanes.checked));
const flightModalIsOpen=()=>deliveryMenu.dialog.open||flightHelp.open||aircraftAbout.open||flightSettings.open||cloudrestMapDialog.open;
let displayedTip;
function bindFlightModal(button,dialog,onClose,onOpen){
  let resume=false,opener;
  for(const trigger of [button].flat())trigger.addEventListener('click',()=>{
    if(flightModalIsOpen())return;
    opener=trigger;
    resume=model.state.mode==='playing'&&!model.state.paused;
    if(resume){model.state.paused=true;clearFlightKeys();}
    onOpen?.();
    dialog.showModal();
  });
  dialog.addEventListener('close',()=>{
    if(resume&&model.state.mode==='playing')model.state.paused=false;
    resume=false;
    onClose?.(opener);
  });
}
bindFlightModal($('flight-help-link'),flightHelp,()=>$('world').focus({preventScroll:true}));
bindFlightModal($('aircraft-about-link'),aircraftAbout,()=>$('world').focus({preventScroll:true}),()=>{
  const {title,history,facts,sim}=aircraftInfo[model.state.airframe];
  $('aircraft-about-title').textContent=title;
  $('aircraft-about-details').hidden=!history;
  $('aircraft-about-placeholder').hidden=Boolean(history);
  $('aircraft-about-history').textContent=history??'';
  $('aircraft-about-facts').textContent=facts??'';
  $('aircraft-about-sim').textContent=sim??'';
  $('world').focus({preventScroll:true});
  // Reset after the browser focuses the modal content, which can scroll shorter layouts.
  queueMicrotask(()=>{aircraftAbout.scrollTop=0;});
});
const cloudrestMapOpeners=Array.from(document.querySelectorAll('[aria-controls="cloudrest-map-dialog"]'));
bindFlightModal(cloudrestMapOpeners,cloudrestMapDialog,opener=>opener?.focus({preventScroll:true}));
bindFlightModal($('mobile-settings-button'),flightSettings,()=>{
  const previous=settingsSnapshot;
  settingsSnapshot=undefined;
  if(!previous)return;
  const commit=flightSettings.returnValue==='done';
  flightResolution.finishPreview(commit);
  if(commit){
    try{localStorage.setItem(customAirplanesKey,String(customAirplanes.checked));}catch{}
    if(!deliveryRun)toggleFloatplane(previous.floats);
    return;
  }
  customAirplanes.checked=previous.customAirplanes;
  showCustomAircraft(customAirplanes.checked);
  if(previous.compact)mobileScenery=previous.scenery;
  else desktopScenery=previous.scenery;
  syncScenery();
  if(model.jetHandling!==previous.handling)setHandling(previous.handling*100);
  if(aircraft.group.userData.livery!==previous.aircraft){
    selectAircraft(previous.aircraft);
    for(const button of $('aircraft-picker').querySelectorAll('[data-aircraft]'))button.setAttribute('aria-pressed',String(button.dataset.aircraft===previous.aircraft));
  }
  $('aircraft-floats').setAttribute('aria-pressed',String(model.floatplane));
},()=>{
  flightSettings.returnValue='';
  const compact=compactViewport.matches;
  settingsSnapshot={compact,scenery:compact?mobileScenery:desktopScenery,aircraft:aircraft.group.userData.livery,
    handling:model.jetHandling,floats:freeFloatplane,customAirplanes:customAirplanes.checked};
  flightResolution.beginPreview();
});
const freeFlightLightSettings={runway:false,landing:false,strobes:false,navigation:true};
const allLightsOn={runway:true,landing:true,strobes:true,navigation:true};
let lightSettings=freeFlightLightSettings;
const lightSwitchIds={runway:'runway-lights-switch',landing:'landing-lights-switch',strobes:'strobe-lights-switch',navigation:'navigation-lights-switch'};
function lightSwitchAvailable(key){return key==='strobes'||key==='navigation'||!!aircraft.landingLightRig;}
function applyLightSettings(){
  const settings=compactViewport.matches&&nightInterface?allLightsOn:lightSettings;
  aircraft.setLandingLightTint?.(world.sun.color);
  aircraft.setLandingLights?.(settings.landing,settings.runway);aircraft.setStrobes(model.state.mode==='ready'||settings.strobes);
  aircraft.setNavigationLights(settings.navigation);
  for(const [key,id]of Object.entries(lightSwitchIds)){
    const button=$(id),available=lightSwitchAvailable(key);
    button.disabled=!available;button.setAttribute('aria-pressed',String(available&&settings[key]));button.querySelector('span').textContent=available?(settings[key]?'ON':'OFF'):'N/A';
  }
  dashboard.setLighting(settings,!!aircraft.landingLightRig);dashboard.update(model.state,cameraMode==='interior');
}
function toggleLightSwitch(key){lightSettings[key]=!lightSettings[key];applyLightSettings();}
for(const [key,id]of Object.entries(lightSwitchIds)){
  $(id).addEventListener('click',event=>{toggleLightSwitch(key);event.currentTarget.blur();});
  $(id).addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key))event.stopPropagation();});
}

const CHASE_CAMERA_GROUND_CLEARANCE=.65;
const CHASE_CAMERA_WHEEL_MIN_ZOOM=.35;
const CHASE_CAMERA_PINCH_MIN_ZOOM=.70;
const CAMERA_TAP_TRAVEL=10,CAMERA_TAP_DURATION=250,CAMERA_DOUBLE_TAP_DELAY=350;
const cameraPointers=new Map();
let cameraYaw=0,cameraPitch=0,cameraZoom=1,cameraDrag=null,lastCameraTap=null;
let masterVolume=+$('sound-volume').defaultValue/100,masterAudioGain=null;
let stallHorn=null,audioContext=null,engine=null,wind=null,soundOn=false,soundChosen=false,crashSound=null,enginePlayPending=false;
const PERIMETER_WARNING_DISTANCE=900,PERIMETER_CLEAR_DISTANCE=1300;
let perimeterWarning=null,perimeterWarned=false,perimeterNearby=false,lastValleyBoundaryAt=null;
let splashSound=null,lastWaterImpact=null;
let flapSound=null,flapSoundActive=false;
const FLAP_SOUND_GAIN=.55;
const cameraTarget=new THREE.Vector3(),desiredCamera=new THREE.Vector3(),lookAt=new THREE.Vector3(),cameraAnchor=new THREE.Vector3(),cameraFollowDelta=new THREE.Vector3();
const pilotEyePosition=new THREE.Vector3();
const cameraWaterRay=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,1,0));
const cameraWaterHits=[];
const trail=[],visited=new Set();let trailTime=0;

function jetApproachSpeedRange(){
  const mix=model.jetHandling,low=55*JET_CESSNA_SPEED_FACTOR,high=60*JET_CESSNA_SPEED_FACTOR;
  return Math.round(low+(155-low)*mix)+'\u2013'+Math.round(high+(175-high)*mix)+' KIAS';
}
const jetLevelFlightSpeeds=[158,172,250];
function jetLevelFlightTip(){
  const kias=jetLevelFlightSpeeds[Math.round(model.jetHandling*2)];
  return 'For level flight with flaps and gear up, try about '+kias+' KIAS for minimal trim.';
}
function landingCrashTips(state){
  const speedTip=state.airframe==='dc3'
    ?'Fly final near '+DC3.approachKias+' KIAS and settle onto the main wheels around 80–85 KIAS.'
    :state.airframe==='max8'?'Fly final near '+MAX8.approachKias+' KIAS with gear down and flaps 30. Flare gently.'
    :state.airframe==='gooney'?'Fly final near '+GOONEY.approachKias+' KIAS with gear down and flaps 30. Flare gently.'
    :state.airframe==='jet'
    ?'Aim for '+jetApproachSpeedRange()+' on final.'+(model.jetHandling===1?' Look for the green angle-of-attack circle.':'')
    :'Aim for 55–60 knots indicated on final with 30° of flaps.';
  const goAround='Go around and try again if the approach is still unstable near the runway.';
  return {
    runway:['Line up with a marked runway well before final approach.','Keep the runway centerline ahead of you through touchdown.',goAround],
    gear:model.floatplane?['Lower the float wheels with L or the WHEELS button before a runway landing.',goAround]:['Slow to '+(state.airframe==='max8'?MAX8.gearLimitKias:state.airframe==='c130'?C130.gearLimitKias:state.airframe==='gooney'?GOONEY.gearLimitKias:240)+' KIAS or below and lower the gear before final approach.','Use the GEAR switch beside NAV LIGHTS in the cockpit and allow time for the wheels to extend.',goAround],
    speed:['Reduce throttle with S before final so the aircraft has time to slow.',speedTip,goAround],
    alignment:['Turn onto final earlier so you have time to line up.','Track the runway centerline and use small rudder corrections with E or R.',goAround],
    attitude:['Finish your turn before reaching the runway.','Level the wings and use a small nose-up flare just before touchdown.',goAround],
    sink:['Set up a shallower descent earlier on final.','Add a little power with W if the aircraft starts sinking too quickly.','Ease the nose up just before touchdown to reduce the descent rate.']
  }[state.landingFailure]??[];
}

function setDialog(kind){
  dialogKind=kind;const s=model.state;$('dialog').dataset.kind=kind;$('dialog').hidden=false;
  const content={paused:['FLIGHT PAUSED','Take a breath.',compactViewport.matches?'Tap to continue flying.':'Press any key or click to continue flying.','KEEP FLYING'],crashed:['A LITTLE MORE PRACTICE','Every pilot starts here.',s.reason,'TRY AGAIN']}[kind];
  $('dialog-label').textContent=content[0];$('dialog-title').textContent=content[1];$('dialog-text').textContent=content[2];$('dialog-primary').textContent=content[3];
  const tips=kind==='crashed'&&s.landingFailure?landingCrashTips(s):[];
  $('landing-coaching').hidden=tips.length===0;
  $('landing-tips').replaceChildren(...tips.map(tip=>{
    const item=document.createElement('li');
    item.textContent=tip;
    return item;
  }));
  $('flight-stats').innerHTML='';
  $('restart').textContent=deliveryRun?'RESTART MISSION':'BACK TO THE RUNWAY';
  if(kind==='paused')positionPauseMessage();
}
function positionPauseMessage(){
  const rect=instrumentPanel.getBoundingClientRect(),width=rect.width||Math.min(600,innerWidth-32),height=rect.height||190;
  const x=rect.width?rect.left+width/2:innerWidth/2,y=rect.height?rect.top+height/2:innerHeight-height/2-32;
  for(const [name,value] of Object.entries({x,y,width,height}))$('dialog').style.setProperty('--pause-'+name,value+'px');
}
function formatTime(seconds){return Math.floor(seconds/60)+':'+Math.floor(seconds%60).toString().padStart(2,'0');}
function startFlight(){
  if(model.state.mode==='ready'){setCameraMode('chase');resetCameraView();}
  centerControls();model.start();applyLightSettings();if(!soundChosen&&(navigator.userActivation?.isActive??true))setSoundEnabled(true);$('welcome').hidden=true;document.body.classList.remove('ready');clearFlightKeys();snapCamera();$('start').blur();
}
function startFreeFlight(){
  if(model.state.mode==='ready'){
    const preset=performancePresets[performanceSelect.value];
    if(compactViewport.matches)mobileScenery=preset.scenery;
    else desktopScenery=preset.scenery;
    syncScenery();
    flightResolution.setPreset(preset.resolution);
  }
  startFlight();
}
function syncFloatplaneGear(){
  const addFloats=model.floatplane&&!aircraft.floatGear;
  if(supportsFloatplane(model.airframe))setFloatGear(aircraft,model.floatplane,world.water.material.color);
  if(addFloats&&aircraft.group.parent===scene)scenery.refreshMaterials();
  world.floatWaterEffects.setProfile(model.floatProfile);
  if(aircraft.updateGear)model.setGearPosition(model.floatplane?1:aircraft.gearPosition);
}
function toggleFloatplane(enabled){
  if(deliveryRun||!supportsFloatplane(model.airframe))return;
  if(settingsSnapshot){
    settingsSnapshot.floats=enabled;
    $('aircraft-floats').setAttribute('aria-pressed',String(enabled));
    return;
  }
  if(enabled===freeFloatplane&&enabled===model.floatplane)return;
  freeFloatplane=enabled;
  model.fitFloatplane(enabled);
  $('aircraft-floats').setAttribute('aria-pressed',String(enabled));
  world.floatWaterEffects.reset(model.state.waterImpact);
  syncFloatplaneGear();
  updateAircraft();
  updateHUD();
}
function resetFlight(mission, playing=true){
  clearTimeout(deliveryReceiptTimer);
  deliveryReceiptTimer=undefined;
  deliverySuccess.textContent='';
  if(crashSound){crashSound.pause();crashSound.currentTime=0;}
  if(splashSound){splashSound.pause();splashSound.currentTime=0;}
  deliveryRun=mission?(mission.challenge?createChallengeRun(mission):createDeliveryRun(mission)):null;
  world.setObstacleCourse(mission?.id==='obstacle-course');
  const lastFlightHome=mission?.id==='home';
  world.homePickup.visible=lastFlightHome;
  world.hangarLighting.homeFill.visible=lastFlightHome;
  destinationIndex=mission?LANDING_SITES.indexOf(mission.airport):1;
  syncScenery();
  $('flight-mode').textContent=mission?mission.title.toUpperCase():'CLOUDREST VALLEY · FREE FLIGHT';
  $('destination').disabled=Boolean(mission);
  for(const button of $('aircraft-other').querySelectorAll('[data-aircraft]'))button.disabled=Boolean(mission);
  $('aircraft-floats').disabled=Boolean(mission)||!supportsFloatplane(model.airframe);
  if(mission){
    if(!guide)toggleGuide();
    if(model.airframe!=='cessna'){
      selectAircraft('silver-red');
      for(const button of $('aircraft-picker').querySelectorAll('[data-aircraft]'))button.setAttribute('aria-pressed',String(button.dataset.aircraft==='silver-red'));
    }
  }
  model.lakeChallenge=Boolean(mission?.floatplane);
  model.floatplane=mission?model.lakeChallenge:supportsFloatplane(model.airframe)&&freeFloatplane;
  $('aircraft-floats').setAttribute('aria-pressed',String(model.floatplane));
  model.setWind(model.lakeChallenge?lakeWind:0);
  world.waterLanding.hazards.visible=model.lakeChallenge;
  lightSettings=lastFlightHome?{...allLightsOn}:freeFlightLightSettings;
  observedLandings=0;
  resetCameraView();centerControls();model.reset();
  if(model.lakeChallenge)model.state.floatGearPosition=model.state.floatGearTarget=1;
  syncFloatplaneGear();
  for(const id of ['baro-down','baro-up','baro-knob'])$(id).disabled=model.lakeChallenge;
  if(model.lakeChallenge)$('baro-value').textContent='LAKE ZERO';
  else setBarometer(instruments.baro);
  world.floatWaterEffects.reset();
  if(playing)model.start();
  applyLightSettings();
  if(mission?.approach){
    const {airport,approach}=mission;
    const altitude=(model.floatplane?southdellLakeLevel:airport.elevation)+approach.altitude;
    const x=approach.x??airport.x+approach.eastOffset,z=approach.z??airport.z+approach.zOffset;
    const trim=trimForSpeed(approach.speed,{altitude,height:altitude-terrainHeight(x,z),flaps:approach.flaps??0});
    const throttle=approach.throttle??trim.throttle;
    const descent=approach.verticalSpeed===undefined?{}:{
      verticalSpeed:approach.verticalSpeed,
      pitch:trim.pitch+Math.asin(approach.verticalSpeed/approach.speed),
      throttle,
      engineRPM:engineRPMTarget(throttle,approach.speed),
    };
    const groundSpeed=model.floatplane?{velocity:[Math.sin(approach.heading)*approach.speed+lakeWind.x,
      approach.verticalSpeed,-Math.cos(approach.heading)*approach.speed+lakeWind.z]}:{};
    model.setState({...trim,...descent,...groundSpeed,x,y:altitude,z,heading:approach.heading,phase:'airborne',wasAirborne:true,explored:true});
  }
  if(mission?.challenge)setCameraMode('chase');
  visited.clear();trail.length=0;trailTime=0;clearFlightKeys();
  $('welcome').hidden=playing;$('dialog').hidden=true;dialogKind='';
  document.body.classList.toggle('ready',!playing);
  updateDeliveryParking();updateAircraft();snapCamera();updateHUD();
}
function restart(){resetFlight(deliveryRun?.mission);}
function jumpToRunway(index){
  if(deliveryRun)resetFlight(null);
  if(crashSound){crashSound.pause();crashSound.currentTime=0;}
  if(splashSound){splashSound.pause();splashSound.currentTime=0;}
  model.placeAtRunway(LANDING_SITES[index]);
  destinationIndex=index;
  $('dialog').hidden=true;dialogKind='';
  trail.length=0;trailTime=0;
  resetCameraView();startFlight();updateAircraft();updateHUD();
}
function jumpToLakeDock(){
  resetFlight(null,false);
  if(model.airframe==='jet'||!supportsFloatplane(model.airframe)){
    selectAircraft('silver-red');
    for(const button of $('aircraft-picker').querySelectorAll('[data-aircraft]')){
      button.setAttribute('aria-pressed',String(button.dataset.aircraft==='silver-red'));
    }
  }
  toggleFloatplane(true);
  const {clearance,restOffset,restPitch,halfSpan}=model.floatProfile;
  model.setState({
    x:lakeDock.x-lakeDock.radius+.5+Math.max(0,halfSpan-FLOAT_HALF_SPAN),
    y:southdellLakeLevel+clearance+restOffset,z:lakeDock.z,
    pitch:restPitch,phase:'water-taxi',landingAirport:'southdell-lake',
    waterLevel:southdellLakeLevel, floatGearPosition:1, floatGearTarget:1,
  });
  startFlight();
  updateAircraft();
  updateHUD();
}
function startDelivery(mission){
  flightResolution.setPreset(performancePresets[performanceSelect.value].resolution);
  resetFlight(mission);
  if(!soundChosen&&(navigator.userActivation?.isActive??true))setSoundEnabled(true);
}
function openStartScreen(showGames){
  if(cleanViewFraming){
    restoreCleanView();
    if(document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});
  }
  resetFlight(null,false);
  $('games').focus();
  if(showGames)deliveryMenu.showMenu();
}
function updateDeliveryParking(){
  world.waterLanding.berth.visible=world.waterLanding.marker.visible=deliveryRun?.mission.floatplane===true&&deliveryRun.landed&&cleanViewFraming===null;
  for(const [id,bay] of world.deliveryParking)bay.visible=deliveryRun?.mission.id===id&&deliveryRun.landed&&cleanViewFraming===null;
}
function pause(){if(model.state.mode!=='playing'||deliveryReceiptTimer!==undefined)return;model.state.paused=!model.state.paused;clearFlightKeys();if(model.state.paused)setDialog('paused');else{$('dialog').hidden=true;dialogKind='';}}
const cameraModes=['chase','cockpit','interior'];
let cleanViewFraming=null;
function setCameraMode(mode){if(mode===cameraMode)return;resetCameraView();cameraMode=mode;updateAircraft();snapCamera();}
function toggleCamera(){
  if(!aircraft)return;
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
  const framing={height:innerHeight,width:innerWidth,gaugeWidth:instrumentStrip.clientWidth};
  cleanViewFraming=framing;
  document.body.classList.add('clean-view');
  if(!document.fullscreenElement)document.documentElement.requestFullscreen?.().then(()=>{
    if(!cleanViewFraming&&document.fullscreenElement===document.documentElement)return document.exitFullscreen();
  }).catch(()=>{});
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)restoreCleanView();});
function toggleDestination(){if(deliveryRun)return;destinationIndex=(destinationIndex+1)%LANDING_SITES.length;updateHUD();}
function toggleGuide(){guide=!guide;$('guide').setAttribute('aria-pressed',guide);}
$('start').onclick=startFreeFlight;$('games').onclick=deliveryMenu.showMenu;$('games-from-flight').onclick=()=>{if(deliveryReceiptTimer===undefined)deliveryMenu.showMenu();};$('restart').onclick=restart;$('pause').onclick=pause;$('guide').onclick=toggleGuide;$('destination').onclick=toggleDestination;
$('flaps').onclick=()=>{
  const s=model.state;
  if(s.airframe==='jet'&&s.indicatedAirspeed*KNOTS>JET.flapLimit)model.adjustFlaps(-1);
  else if(s.flapSetting<=-40){while(s.flapSetting<0&&s.mode==='playing'&&!s.paused)model.adjustFlaps(-1);}
  else model.adjustFlaps(1);
  $('flaps').blur();
};
const speedbrakeButton=document.createElement('button');
speedbrakeButton.id='speedbrake';speedbrakeButton.type='button';speedbrakeButton.hidden=true;
speedbrakeButton.setAttribute('aria-keyshortcuts','J');
speedbrakeButton.title='J: toggle MAX 8 speedbrakes';
speedbrakeButton.textContent='SPEEDBRAKE';
$('float-wheels').after(speedbrakeButton);
function toggleSpeedbrake(){
  const s=model.state;
  if(s.airframe==='max8'&&s.mode==='playing'&&!s.paused&&s.throttle<=.72){
    s.speedbrakeTarget=s.speedbrakeTarget?0:1;
    updateHUD();
  }
}
speedbrakeButton.onclick=()=>{toggleSpeedbrake();speedbrakeButton.blur();};
const rearDoorButton=document.createElement('button');
rearDoorButton.type='button';rearDoorButton.hidden=true;
rearDoorButton.textContent='REAR DOORS';
rearDoorButton.setAttribute('aria-pressed','false');
speedbrakeButton.after(rearDoorButton);
rearDoorButton.onclick=()=>{
  if(model.state.onGround&&aircraft.setRearDoors){
    aircraft.setRearDoors(!aircraft.rearDoorsOpen);
    updateHUD();
  }
};
function heightAboveGround(s){
  const ground=terrainHeight(s.x,s.z);
  if(model.floatplane){
    if(floatWaterAt(s.x,s.z,ground))return s.y-southdellLakeLevel-model.waterClearance;
    if(!model.lakeChallenge&&riverWaterAt(s.x,s.z,ground))return s.y-RIVER_LEVEL-model.waterClearance;
  }
  return s.y-(model.floatplane||s.airframe==='gooney'||!supportsFloatplane(s.airframe)?model.groundContactY():ground+model.groundClearance);
}
function gearConditions(s){
  const height=heightAboveGround(s);
  const autoApproach=compactViewport.matches&&height<110&&s.verticalSpeed<=.5&&Math.abs(Math.sin(s.heading))<.4
    &&LANDING_SITES.some(a=>Math.abs(s.x-a.x)<170&&Math.abs(s.z-a.z)<a.length/2+1400);
  return [s.onGround,height,s.verticalSpeed,s.airborneTime,s.indicatedAirspeed*KNOTS,autoApproach];
}
function updateGearControl(s){
  const gear=model.floatplane?{direction:s.floatGearTarget===1?'down':'up',enabled:!s.onGround}:aircraft.gearControl?.(...gearConditions(s));
  if(gear)gear.enabled=gear.enabled&&s.mode==='playing'&&!s.paused;
  const button=$('float-wheels');
  const standaloneGear=s.airframe==='dc3'||s.airframe==='gooney'||!supportsFloatplane(s.airframe);
  button.hidden=!model.floatplane&&(!standaloneGear||s.airframe==='max8'&&compactViewport.matches);
  if(model.floatplane){
    button.disabled=!gear.enabled;
    const status=s.floatGearPosition===0?'DOWN':s.floatGearPosition===1?'UP':s.floatGearTarget===1?'RAISING':'LOWERING';
    button.textContent='WHEELS '+status;
    button.setAttribute('aria-label','Float wheels '+status.toLowerCase()+'. Press L to '+(gear.direction==='up'?'raise':'lower')+'.');
  }else if(standaloneGear){
    const status=aircraft.gearPosition===0?'DOWN':aircraft.gearPosition===1?'UP':gear.direction==='up'?'LOWERING':'RAISING';
    button.disabled=!gear.enabled;
    button.textContent='GEAR '+status;
    button.setAttribute('aria-label','Landing gear '+status.toLowerCase()+'. Press L to '+(gear.direction==='up'?'raise':'lower')+'.');
  }
  mobileGearToggle.disabled=!gear?.enabled;
  mobileGearToggle.setAttribute('aria-label',gear?(gear.direction==='up'?'Gear: retract wheels':'Gear: extend wheels'):'Gear: fixed landing gear');
  dashboard.setGearControl(gear);
}
function toggleGear(){
  const s=model.state;
  if(model.floatplane)model.toggleFloatWheels();
  else if(s.mode==='playing'&&!s.paused)aircraft.toggleGear?.(...gearConditions(s));
  updateGearControl(s);
  dashboard.update(s,cameraMode==='interior');
}
$('float-wheels').addEventListener('click',event=>{toggleGear();event.currentTarget.blur();});
mobileGearToggle.addEventListener('click',toggleGear);
const handlingControls=$('handling-controls'),handlingSlider=$('jet-handling');
const desktopHandlingParent=handlingControls.parentElement;
const handlingPresets=handlingControls.querySelectorAll('[data-handling]');
model.setJetHandling(Number(handlingSlider.defaultValue)/100);
function setHandling(value){
  model.setJetHandling(value/100);
  handlingSlider.value=value;
  handlingSlider.setAttribute('aria-valuetext',value===0?'Cessna':value===100?'Jet':'50% Cessna, 50% Jet');
  for(const button of handlingPresets)button.setAttribute('aria-pressed',String(+button.dataset.handling===value));
  updateHUD();
}
handlingSlider.addEventListener('input',()=>setHandling(+handlingSlider.value));
handlingSlider.addEventListener('pointerup',()=>handlingSlider.blur());
handlingControls.addEventListener('keydown',event=>{
  if(event.target===handlingSlider&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(event.key)
    ||event.target.matches('button')&&[' ','Enter'].includes(event.key))event.stopPropagation();
});
for(const button of handlingPresets)button.addEventListener('click',event=>{
  setHandling(+button.dataset.handling);
  if(event.detail>0)button.blur();
});

$('dialog-primary').onclick=()=>dialogKind==='paused'?pause():restart();
$('power').addEventListener('input',event=>{if(model.state.mode==='ready')startFreeFlight();model.state.throttle=+event.target.value/100;});$('power').addEventListener('pointerup',event=>event.target.blur());
function stepPower(direction){model.state.throttle=clamp(model.state.throttle+direction*.05,0,1);}
function stepTrim(direction){model.state.elevatorTrim=clamp(model.state.elevatorTrim+direction*trimIncrement,-trimLimit,trimLimit);}
const controlKeys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','w','s',' ','e','r','t','g','b','c','h','n','l','j','x',trimDownKey,trimUpKey];
const flightKey=event=>({KeyW:'w',KeyS:'s',KeyE:'e',KeyR:'r',Digit0:trimDownKey,KeyP:trimUpKey}[event.code]||(event.key.length===1?event.key.toLowerCase():event.key));
const locationShortcuts={
  Numpad1:()=>jumpToRunway(0), Numpad2:()=>jumpToRunway(1), Numpad3:()=>jumpToRunway(2),
  Numpad4:jumpToLakeDock,
};
// Consume shortcuts and the resume key before focused controls see them.
window.addEventListener('keydown',event=>{
  const modalOpen=flightModalIsOpen();
  if(modalOpen&&!flightSettings.open)return;
  if(/^Digit[1-9]$/.test(event.code)&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey
    &&!event.target.isContentEditable&&!event.target.matches('textarea,select,input:not([type="range"])')){
    const number=Number(event.code.slice(5));
    const button=$('aircraft-picker').querySelectorAll('[data-aircraft]:not([hidden])')[number-1];
    if(button){
      event.preventDefault();event.stopImmediatePropagation();
      if(!event.repeat){
        if(flightSettings.open)flightSettings.close('done');
        if(deliveryRun||model.state.mode==='crashed')resetFlight(null,false);
        button.click();
        if(model.state.mode==='ready')startFreeFlight();
        else if(model.state.paused)pause();
      }
      return;
    }
  }
  if(modalOpen)return;
  if(event.target.closest('#games-from-flight,#flight-resolution,#flight-map,#mobile-map-toggle,#aircraft-about-link')&&['Enter',' '].includes(event.key))return;
  const code=event.code||event.key;
  const jumpToLocation=locationShortcuts[event.code];
  if(jumpToLocation&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey
    &&!event.target.isContentEditable&&!event.target.matches('textarea,select,input:not([type="range"])')){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&aircraft)jumpToLocation();
    return;
  }
  if((code==='Backslash'||event.key==='\\')&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat&&aircraft)toggleCleanView();
    return;
  }
  if(event.key==='Escape'&&cleanViewFraming!==null&&!document.fullscreenElement){
    event.preventDefault();event.stopImmediatePropagation();restoreCleanView();return;
  }
  if(model.state.mode==='playing'&&model.state.paused){
    if(deliveryReceiptTimer!==undefined&&event.shiftKey&&flightKey(event)==='r')return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat){resumeKeys.add(code);pause();}
  }else if(resumeKeys.has(code)){event.preventDefault();event.stopImmediatePropagation();}
},true);
window.addEventListener('keyup',event=>resumeKeys.delete(event.code||event.key),true);
let resumePointerId=null,suppressResumeClick=false;
window.addEventListener('pointerdown',event=>{
  suppressResumeClick=false;
  if(flightModalIsOpen()||model.state.mode!=='playing'||!model.state.paused||event.target.closest('#restart,#games-from-flight,#flight-resolution,#flight-map,#mobile-map-toggle,#aircraft-about-link'))return;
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
  if(flightModalIsOpen())return;
  if(event.target.matches('button')&&['Enter',' '].includes(event.key))return;
  if(event.ctrlKey||event.metaKey||event.altKey||event.target.isContentEditable||event.target.matches('textarea,select,input:not([type="range"])'))return;
  const k=flightKey(event);
  if(controlKeys.includes(k))event.preventDefault();
  if(k==='r'){
    if(event.repeat)return;
    if(event.shiftKey){restart();return;}
  }
  if(!event.repeat){
    if(k==='x')centerControls();
    if(k==='l')toggleGear();
    if(k==='j')toggleSpeedbrake();
    if((k===trimDownKey||k===trimUpKey)&&model.state.mode==='playing'&&!model.state.paused){
      const opposite=k===trimDownKey?trimUpKey:trimDownKey;
      const clearingTrim=controlMode.value==='sticky'&&keys.has('ArrowUp')&&keys.has('ArrowDown');
      if(!keys.has(opposite)&&!clearingTrim){
        stepTrim(k===trimUpKey?1:-1);
      }
      trimDelay=trimHoldDelay;
    }
    if(k==='w'&&model.state.mode==='ready')startFreeFlight();
    if((k==='w'||k==='s')&&model.state.mode==='playing'&&!model.state.paused)stepPower(k==='w'?1:-1);
    if(k==='Escape'&&cleanViewFraming===null)pause();if(k==='t')model.adjustFlaps(-1);if(k==='g')model.adjustFlaps(1);if(k==='c')toggleCamera();if(k==='h')toggleGuide();if(k==='n')toggleDestination();if(k==='Enter'&&model.state.mode==='ready')startFreeFlight();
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

const joystick=$('flight-joystick'),joystickThumb=joystick.firstElementChild;
const stick={pointer:null,x:0,y:0};
const mobileButtons=document.querySelectorAll('[data-mobile-control]');
const heldMobileButtons=new Set();
const canUseMobileControls=()=>compactViewport.matches&&model.state.mode==='playing'&&!model.state.paused;
function resetJoystick(){
  const pointer=stick.pointer;
  stick.pointer=null;stick.x=stick.y=0;
  joystickThumb.style.transform='';
  if(pointer!==null&&joystick.hasPointerCapture(pointer))joystick.releasePointerCapture(pointer);
}
function resetMobileControls(){
  resetJoystick();heldMobileButtons.clear();
  for(const button of mobileButtons)button.classList.remove('is-held');
}
function moveJoystick(event){
  if(event.pointerId!==stick.pointer)return;
  const rect=joystick.getBoundingClientRect();
  const x=event.clientX-rect.left-rect.width/2,y=event.clientY-rect.top-rect.height/2;
  const travel=(rect.width-joystickThumb.offsetWidth)/2;
  const scale=1/Math.max(travel,Math.hypot(x,y));
  stick.x=x*scale;stick.y=y*scale;
  joystickThumb.style.transform=`translate(${stick.x*travel}px,${stick.y*travel}px)`;
}
joystick.addEventListener('pointerdown',event=>{
  if(event.button!==0||stick.pointer!==null||!canUseMobileControls())return;
  event.preventDefault();
  stick.pointer=event.pointerId;
  heldControls.steer=heldControls.pitch=0;
  joystick.setPointerCapture(event.pointerId);
  moveJoystick(event);
});
joystick.addEventListener('pointermove',moveJoystick);
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  joystick.addEventListener(type,event=>{if(event.pointerId===stick.pointer)resetJoystick();});
}

const mobileSteps={
  powerUp:()=>stepPower(1),powerDown:()=>stepPower(-1),
  flapsUp:()=>model.adjustFlaps(-1),flapsDown:()=>model.adjustFlaps(1),
  trimUp:()=>{stepTrim(-1);trimDelay=trimHoldDelay;},
  trimDown:()=>{stepTrim(1);trimDelay=trimHoldDelay;},
};
for(const button of mobileButtons){
  const control=button.dataset.mobileControl;
  let pointer=null;
  function press(){
    if(!canUseMobileControls()||heldMobileButtons.has(control))return;
    heldMobileButtons.add(control);button.classList.add('is-held');
    mobileSteps[control]?.();
  }
  function release(){heldMobileButtons.delete(control);button.classList.remove('is-held');}
  button.addEventListener('pointerdown',event=>{
    if(event.button!==0||pointer!==null||!canUseMobileControls())return;
    event.preventDefault();pointer=event.pointerId;
    button.setPointerCapture(pointer);press();
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    button.addEventListener(type,event=>{if(event.pointerId===pointer){pointer=null;release();}});
  }
  button.addEventListener('keydown',event=>{
    if([' ','Enter'].includes(event.key)){event.preventDefault();if(!event.repeat)press();}
  });
  button.addEventListener('keyup',event=>{if([' ','Enter'].includes(event.key))release();});
  button.addEventListener('blur',()=>{if(pointer===null)release();});
  button.addEventListener('click',event=>{if(event.detail===0&&canUseMobileControls())mobileSteps[control]?.();});
}
const mobileDirection=(negative,positive)=>Number(heldMobileButtons.has(positive))-Number(heldMobileButtons.has(negative));

function isJetSelected(){
  return aircraft?.group.userData.livery==='jet';
}
function engineSoundSource(){
  if(model.airframe==='max8')return 'assets/sounds/commercial-jet-engine.mp3';
  return isJetSelected()?'assets/sounds/jet_engine.mp3':'assets/sounds/cessna_flight.mp3';
}
const usesTurbineAudio=()=>isJetSelected()||model.airframe==='max8';
const ENGINE_IDLE_PLAYBACK_RATE=.65;
const engineIdlePlaybackRate=()=>isJetSelected()?1:ENGINE_IDLE_PLAYBACK_RATE;
function resetEnginePlaybackRate(){
  const rate=engineIdlePlaybackRate();
  engine.defaultPlaybackRate=rate;engine.playbackRate=rate;
}
function syncEngineSource(){
  if(!engine)return;
  const source=engineSoundSource(),previous=engine.getAttribute('src');
  if(previous===source){
    engine.defaultPlaybackRate=engineIdlePlaybackRate();
    return;
  }
  engine.pause();
  engine.volume=0;
  engine.src=source;
  resetEnginePlaybackRate();
}
function initSound(){
  if(audioContext)return;
  audioContext=new (window.AudioContext||window.webkitAudioContext)();
  masterAudioGain=audioContext.createGain();masterAudioGain.gain.value=masterVolume;masterAudioGain.connect(audioContext.destination);
  // HTML audio also supports direct-file launches without routing local MP3s through CORS-sensitive media nodes.
  engine=new Audio(engineSoundSource());engine.preload='auto';engine.loop=true;engine.volume=0;resetEnginePlaybackRate();
  engine.preservesPitch=false;engine.webkitPreservesPitch=false;
  crashSound=new Audio('assets/sounds/explosion.mp3');crashSound.preload='auto';crashSound.volume=.65*masterVolume;
  splashSound=new Audio('assets/sounds/splash.mp3');splashSound.preload='auto';splashSound.volume=masterVolume;
  perimeterWarning=new Audio('assets/sounds/perimeter-warning.wav');perimeterWarning.preload='auto';perimeterWarning.volume=masterVolume;
  flapSound=new Audio('assets/sounds/elevator.mp3');flapSound.preload='auto';flapSound.loop=true;flapSound.volume=FLAP_SOUND_GAIN*masterVolume;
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
function syncFlapSound(active){
  if(active===flapSoundActive)return;
  flapSoundActive=active;
  if(active)flapSound.play().catch(()=>{});
  else{flapSound.pause();flapSound.currentTime=0;}
}
async function setSoundEnabled(enabled){
  try{
    initSound();soundOn=enabled;$('sound').textContent=soundOn?'SOUND ON':'SOUND OFF';$('sound').setAttribute('aria-pressed',soundOn);
    if(soundOn){await audioContext.resume();if(model.state.mode==='playing'&&!model.state.paused)startEngineSound();}
    else{stallHorn.gain.cancelScheduledValues(audioContext.currentTime);stallHorn.gain.setValueAtTime(0,audioContext.currentTime);engine.pause();engine.volume=0;crashSound.pause();splashSound.pause();perimeterWarning.pause();syncFlapSound(false);wind.gain.setTargetAtTime(0,audioContext.currentTime,.05);}
  }catch{soundOn=false;$('sound').textContent='AUDIO UNAVAILABLE';$('sound').setAttribute('aria-pressed','false');}
}
$('sound').onclick=()=>{soundChosen=true;setSoundEnabled(!soundOn);$('sound').blur();};
function setSoundVolume(value){
  masterVolume=clamp(value,0,1);$('sound-volume-value').value=Math.round(masterVolume*100)+'%';
  if(masterAudioGain){masterAudioGain.gain.cancelScheduledValues(audioContext.currentTime);masterAudioGain.gain.value=masterVolume;}
  if(engine)engine.volume=soundOn&&model.state.mode==='playing'&&!model.state.paused?(.18+model.state.throttle*.42)*masterVolume:0;
  if(crashSound)crashSound.volume=.65*masterVolume;
  if(splashSound)splashSound.volume=masterVolume;
  if(perimeterWarning)perimeterWarning.volume=masterVolume;
  if(flapSound)flapSound.volume=FLAP_SOUND_GAIN*masterVolume;
}
$('sound-volume').addEventListener('input',event=>setSoundVolume(+event.target.value/100));
$('sound-volume').addEventListener('pointerup',event=>event.currentTarget.blur());
$('sound-volume').addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(event.key))event.stopPropagation();});

function updateSound(dt){
  const impact=model.state.waterImpact;
  if(impact!==lastWaterImpact){
    lastWaterImpact=impact;
    if(impact&&soundOn&&splashSound){
      splashSound.currentTime=0;
      splashSound.play().catch(()=>{});
    }
  }
  if(!audioContext)return;
  const s=model.state,active=soundOn&&s.mode==='playing'&&!s.paused;
  syncFlapSound(active&&s.airframe==='max8'&&model.flapSystem.inTransit);
  stallHorn.gain.setTargetAtTime(active&&s.stallWarning?.055:0,audioContext.currentTime,.025);
  let targetRate=1;
  if(s.airframe!=='jet'){
    const speed=s.speed/(s.onGround?1:model.speedMultiplier);
    const max8=s.airframe==='max8',dc3=s.airframe==='dc3';
    const idleRPM=max8?max8EngineRPM(0):s.airframe==='c130'?c130EngineRPM(0):s.airframe==='gooney'?gooneyEngineRPM(0,0):800;
    const referenceRPM=max8?max8EngineRPM(.9):dc3?dc3EngineRPM(.9):s.airframe==='c130'?c130EngineRPM(.9):s.airframe==='gooney'?gooneyEngineRPM(.9,speed):engineRPMTarget(.9,speed);
    const rpmProgress=Math.max(0,s.engineRPM-idleRPM)/(referenceRPM-idleRPM);
    targetRate=(ENGINE_IDLE_PLAYBACK_RATE+(1-ENGINE_IDLE_PLAYBACK_RATE)*rpmProgress)*(dc3?.78:1);
    if(max8)targetRate+=.06*THREE.MathUtils.smoothstep(s.engineRPM,referenceRPM,max8EngineRPM(1));
  }
  engine.playbackRate=THREE.MathUtils.damp(engine.playbackRate,targetRate,3.5,dt);
  if(active){engine.volume=THREE.MathUtils.damp(engine.volume,(.18+s.throttle*.42)*masterVolume,6,dt);startEngineSound();}
  else{engine.volume=0;engine.pause();}
  wind.gain.setTargetAtTime(active?s.speed/65*.12:0,audioContext.currentTime,.2);
}
function updateValleyBoundary(s){
  const {minX,maxX,minZ,maxZ}=VALLEY_BOUNDS;
  const edgeDistance=Math.min(s.x-minX,maxX-s.x,s.z-minZ,maxZ-s.z);
  const playing=s.mode==='playing';
  // Clear the warning farther out so it stays stable near the threshold.
  if(!playing||edgeDistance>=PERIMETER_CLEAR_DISTANCE){
    perimeterNearby=false;
    perimeterWarned=false;
  }else if(edgeDistance<=PERIMETER_WARNING_DISTANCE)perimeterNearby=true;

  if(perimeterWarning){
    if(!playing||s.paused||!soundOn||!masterVolume||!perimeterNearby){
      if(!perimeterWarning.paused)perimeterWarning.pause();
    }else if(!perimeterWarned&&edgeDistance<=PERIMETER_WARNING_DISTANCE){
      perimeterWarned=true;
      perimeterWarning.currentTime=0;
      perimeterWarning.play().catch(()=>{});
    }
  }

  const {valleyBoundaryAt}=s;
  if(valleyBoundaryAt!==lastValleyBoundaryAt){
    lastValleyBoundaryAt=valleyBoundaryAt;
    for(const animation of valleyWrapTransition.getAnimations())animation.cancel();
    if(playing&&valleyBoundaryAt!==null&&!reducedMotion.matches){
      valleyWrapTransition.animate([
        {opacity:.9,transform:'translate(3%, 10%)'},
        {opacity:.72,transform:'translate(0, -7%)',offset:.3},
        {opacity:0,transform:'translate(-7%, -48%)'},
      ],{duration:850,easing:'ease-out'});
    }
  }
  const justCrossed=playing&&valleyBoundaryAt!==null&&s.time-valleyBoundaryAt<5;
  const message=justCrossed?VALLEY_EDGE_MESSAGE:perimeterNearby?'Perimeter warning. Valley boundary nearby.':'';
  if(valleyBoundaryMessage.textContent!==message)valleyBoundaryMessage.textContent=message;
}
function playCrashSound(){
  if(!soundOn||!crashSound)return;
  crashSound.currentTime=0;Promise.resolve(crashSound.play()).catch(()=>{});
}

function updateAircraft(){
  const state=model.state;
  state.altitudeDatum=model.lakeChallenge?southdellLakeLevel+model.waterClearance:undefined;
  const gearHeight=state.onGround&&state.waterLevel===null?model.groundContactY():state.y;
  const interior=cameraMode==='interior';
  const insideAircraft=interior||(cameraMode==='cockpit'&&!!aircraft.cockpitBackdrop);
  aircraft.group.position.set(state.x,gearHeight,state.z);aircraft.group.quaternion.fromArray(state.quaternion);
  aircraft.group.visible=cameraMode!=='cockpit'||insideAircraft;
  if(aircraft.pilot)aircraft.pilot.visible=!insideAircraft;
  if(!state.onGround&&aircraft.rearDoorsOpen)aircraft.setRearDoors(false);
  aircraft.syncLandingLights?.();
  const powerParent=interior||state.mode==='ready'?powerHUD:instrumentPanel;
  if(powerControl.parentElement!==powerParent){
    powerParent.append(powerControl);
    $('power').setAttribute('aria-orientation',powerParent===instrumentPanel?'vertical':'horizontal');
  }
  if(state.onGround&&!model.floatplane)aircraft.updateGear?.(0,true);
  dashboard.update(state,interior);
  for(const {assembly} of dashboard.yokes)assembly.visible=!aircraft.sideControls;
  document.body.classList.toggle('cockpit-view',interior);
  const shell=aircraft.group.userData.cockpitShell;
  shell.userData.cabinView.value=insideAircraft?1:0;
  const side=insideAircraft||aircraft.cockpitBackdrop||shell.userData.exteriorDoubleSided?THREE.DoubleSide:THREE.FrontSide;
  if(shell.side!==side){shell.side=side;shell.needsUpdate=true;}
  for(const material of aircraft.group.userData.cockpitGlass){
    const opacity=insideAircraft?.14:(material.userData.exteriorOpacity??1);
    const transparent=opacity<1;
    if(material.transparent!==transparent){material.transparent=transparent;material.depthWrite=!transparent;material.needsUpdate=true;}
    material.opacity=opacity;
  }
  const near=insideAircraft?.04:.3,fov=interior?(aircraft.cockpitFov||74):61;if(camera.near!==near||camera.fov!==fov){camera.near=near;camera.fov=fov;camera.updateProjectionMatrix();}
  const flapAngle=-state.flaps*Math.PI/180;
  const max8Flaps=state.airframe==='max8'?model.flapSystem.GetSurfaceAngles():undefined;
  if(!max8Flaps){
    for(const flap of aircraft.flaps){
      const hingeAxis=flap.userData.hingeAxis;
      if(hingeAxis)flap.setRotationFromAxisAngle(hingeAxis,flapAngle);
      else flap.rotation.x=flapAngle;
    }
  }
  aircraft.updateFlapTracks?.(flapAngle,max8Flaps);
  for(const aileron of aircraft.ailerons){
    const angle=aileron.userData.side<0?state.leftAileron:state.rightAileron;
    const hingeAxis=aileron.userData.hingeAxis;
    if(hingeAxis)aileron.setRotationFromAxisAngle(hingeAxis,angle);
    else aileron.rotation.x=angle;
  }
  aircraft.updateStabilizer?.(state.stabilizerTrim);
  for(const elevator of aircraft.elevators){
    const hingeAxis=elevator.userData.hingeAxis;
    if(hingeAxis)elevator.setRotationFromAxisAngle(hingeAxis,-state.elevator);
    else elevator.rotation.x=-state.elevator;
  }
  aircraft.rudder.quaternion.setFromAxisAngle(aircraft.rudderAxis,state.rudder);
  aircraft.updateSpoilers?.(state);
  if(model.floatplane){
    const {rudders,waterLevel}=aircraft.floatGear;
    waterLevel.value=state.waterLevel??state.waterImpact?.level??-1000;
    updateFloatWheels(aircraft,state.floatGearPosition);
    for(const rudder of rudders){
      rudder.rotation.y=(state.waterLevel!==null?state.waterSteer:0)*.55;
      rudder.userData.blade.rotation.x=state.waterLevel!==null?0:-1.1;
    }
  }
}
function prepareCockpitShell(){
  // Render the inside of the existing skin, opening only the fitted window areas.
  const fuselage=aircraft.group.getObjectByName('Tapered fuselage'),material=fuselage.material.clone();
  const compile=fuselage.material.onBeforeCompile,cacheKey=fuselage.material.customProgramCacheKey();
  const cabinView={value:0};material.userData.cabinView=cabinView;
  material.customProgramCacheKey=()=>cacheKey+'|cessna-cabin';
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.cabinView=cabinView;
    shader.uniforms.cabinFloorColor=cabinFloorColor;
    shader.vertexShader='attribute vec3 originalCabinPosition;\nvarying vec3 cabinPosition;\nuniform float cabinView;\n'+shader.vertexShader;
    // Give the inside of the existing nose cap clearance from the spinner/intakes.
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nif(cabinView>.5 && position.z< -3.39)transformed.z+=.12;\ncabinPosition=originalCabinPosition;');
    shader.fragmentShader=`varying vec3 cabinPosition;
uniform float cabinView;
uniform vec3 cabinFloorColor;
${WINDSHIELD_SILL_GLSL}
bool cabinWindow(vec3 p){
  float z=p.z;
${WINDSHIELD_SHADER.trimEnd()}
  if(abs(p.x)<.45)return false;
${SIDE_WINDOW_SHADER}  return false;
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
  if(aircraft.propeller&&previous.propeller)aircraft.propeller.rotation.z=previous.propeller.rotation.z;
  const airframe=['jet','dc3','max8','c130','gooney'].includes(livery)?livery:'cessna';
  const previousAirframe=model.airframe;
  model.setAirframe(airframe);
  if(airframe==='max8'&&model.state.onGround){
    model.state.speedbrake=model.state.speedbrakeTarget=0;
  }
  if(previousAirframe==='max8'&&airframe!=='max8'){
    if(model.state.onGround&&onTakeoffSurface(model.state.x,model.state.z,'max8')&&!onTakeoffSurface(model.state.x,model.state.z,airframe))model.placeAtRunway(AIRPORT);
  }
  if(!deliveryRun&&freeFloatplane&&!supportsFloatplane(previousAirframe)&&supportsFloatplane(airframe))model.fitFloatplane(true);
  world.setMax8Runway(airframe==='max8');
  if(airframe==='max8'||previousAirframe==='max8')buildMap();
  $('aircraft-floats').disabled=Boolean(deliveryRun)||!supportsFloatplane(airframe);
  $('aircraft-floats').setAttribute('aria-pressed',String(model.floatplane));
  syncFloatplaneGear();
  syncEngineSource();
  const panelPose=aircraft.dashboardPose||dashboard.group.userData.cessnaPose;dashboard.group.position.fromArray(panelPose.position);dashboard.group.scale.fromArray(panelPose.scale);
  scene.remove(previous.group);if(previous.landingLightRig)scene.remove(previous.landingLightRig);aircraft.group.add(dashboard.group);scene.add(aircraft.group);if(aircraft.landingLightRig)scene.add(aircraft.landingLightRig);world.setParkedLivery(livery==='classic'?'silver-red':'classic');scenery?.refreshMaterials();applyLightSettings();updateAircraft();updateHUD();
}
function clearCameraGesture(){
  const surface=renderer?.domElement,pointerIds=[...cameraPointers.keys()];
  cameraPointers.clear();
  cameraDrag=null;
  lastCameraTap=null;
  surface?.classList.remove('camera-dragging');
  for(const id of pointerIds)if(surface?.hasPointerCapture(id))surface.releasePointerCapture(id);
}
function resetCameraView(){cameraYaw=0;cameraPitch=0;cameraZoom=1;clearCameraGesture();}
function resetCameraAndFlightControls(){
  clearFlightKeys();
  centerControls();
  model.state.elevatorTrim=0;
  trimDelay=0;
  resetCameraView();
  snapCamera();
}
function cameraPinchDistance(first,second){return Math.max(1,Math.hypot(first.x-second.x,first.y-second.y));}
function rebaseCameraGesture(){
  const [first,second]=cameraPointers.values();
  cameraDrag=first?{
    x:first.x,y:first.y,yaw:cameraYaw,pitch:cameraPitch,
    distance:second?cameraPinchDistance(first,second):0,
  }:null;
}
function bindCameraInput(){
  const surface=renderer.domElement;
  surface.title='Drag to look around; scroll to zoom; double-click to reset camera and center flight controls';
  surface.addEventListener('contextmenu',event=>event.preventDefault());
  surface.addEventListener('pointerdown',event=>{
    const mouse=event.pointerType==='mouse',touch=event.pointerType==='touch';
    if(mouse){
      if(cameraPointers.size||![0,2].includes(event.button))return;
    }else if(!touch||!compactViewport.matches||cameraMode!=='chase'||cameraPointers.size===2||[...cameraPointers.values()].some(point=>point.mouse))return;
    event.preventDefault();
    if(mouse&&cameraMode==='interior'&&event.button===0){
      const rect=surface.getBoundingClientRect(),ray=new THREE.Raycaster();scene.updateMatrixWorld(true);
      ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),camera);
      const hit=ray.intersectObject(dashboard.face,false)[0],key=hit&&dashboard.lightSwitchAt(hit.uv);
      if(key==='gear'){toggleGear();return;}
      if(key&&lightSwitchAvailable(key)){toggleLightSwitch(key);return;}
    }
    const first=cameraPointers.values().next().value;
    if(first){first.tap=null;lastCameraTap=null;}
    const tap=touch&&!first?{x:event.clientX,y:event.clientY,time:event.timeStamp}:null;
    cameraPointers.set(event.pointerId,{x:event.clientX,y:event.clientY,mouse,tap});
    rebaseCameraGesture();
    surface.setPointerCapture(event.pointerId);surface.classList.add('camera-dragging');
  });
  surface.addEventListener('pointermove',event=>{
    const point=cameraPointers.get(event.pointerId);
    if(!point)return;
    point.x=event.clientX;point.y=event.clientY;
    if(point.tap&&Math.hypot(point.x-point.tap.x,point.y-point.tap.y)>CAMERA_TAP_TRAVEL){
      point.tap=null;lastCameraTap=null;
    }
    if(cameraDrag.distance){
      const distance=cameraPinchDistance(...cameraPointers.values());
      const minZoom=Math.min(cameraZoom,CHASE_CAMERA_PINCH_MIN_ZOOM);
      cameraZoom=clamp(cameraZoom*cameraDrag.distance/distance,minZoom,4);
      cameraDrag.distance=distance;
    }else{
      const dx=point.x-cameraDrag.x,dy=point.y-cameraDrag.y;
      if(Math.abs(dx)+Math.abs(dy)<3)return;
      cameraYaw=wrap(cameraDrag.yaw-dx*.006);
      cameraPitch=clamp(cameraDrag.pitch+dy*.006,cameraMode==='chase'?-1.85:-1.35,1.2);
    }
    snapCamera();
  });
  const finish=event=>{
    const point=cameraPointers.get(event.pointerId);
    if(!point)return;
    cameraPointers.delete(event.pointerId);
    // Rebase on the remaining finger so it can continue orbiting without a jump.
    rebaseCameraGesture();
    if(!cameraPointers.size)surface.classList.remove('camera-dragging');
    if(surface.hasPointerCapture(event.pointerId))surface.releasePointerCapture(event.pointerId);
    if(point.mouse)return;
    const tap=point.tap;
    if(event.type!=='pointerup'||!tap||event.timeStamp-tap.time>CAMERA_TAP_DURATION
      ||Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>CAMERA_TAP_TRAVEL){
      lastCameraTap=null;
      return;
    }
    if(lastCameraTap&&event.timeStamp-lastCameraTap.time<=CAMERA_DOUBLE_TAP_DELAY
      &&Math.hypot(event.clientX-lastCameraTap.x,event.clientY-lastCameraTap.y)<=32){
      resetCameraAndFlightControls();
    }else lastCameraTap={x:event.clientX,y:event.clientY,time:event.timeStamp};
  };
  for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,finish);
  surface.addEventListener('wheel',event=>{
    if(event.ctrlKey||event.metaKey||cameraMode!=='chase')return;
    event.preventDefault();
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1);
    cameraZoom=clamp(cameraZoom*Math.exp(clamp(delta,-1000,1000)*.001),CHASE_CAMERA_WHEEL_MIN_ZOOM,4);
    snapCamera();
  },{passive:false});
  surface.addEventListener('dblclick',event=>{
    if(event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents)return;
    resetCameraAndFlightControls();
  });
  window.addEventListener('blur',clearCameraGesture);
}
function keepCameraAboveSurface(position,followTerrain){
  const {x,z}=position;
  let floor=followTerrain?terrainHeight(x,z)+CHASE_CAMERA_GROUND_CLEARANCE:-Infinity;
  if(model.floatplane){
    const waterLevel=model.state.waterLevel??model.state.waterImpact?.level??-Infinity;
    floor=Math.max(floor,waterLevel+CHASE_CAMERA_GROUND_CLEARANCE);
    // Use the rendered surface for a camera orbit that crosses a shore or stream.
    const water=world.water,geometry=water.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const rayStart=Math.max(position.y,floor)-CHASE_CAMERA_GROUND_CLEARANCE;
    if(rayStart<=geometry.boundingBox.max.y){
      cameraWaterRay.ray.origin.set(x,rayStart,z);
      cameraWaterHits.length=0;
      cameraWaterRay.intersectObject(water,false,cameraWaterHits);
      const surface=cameraWaterHits.at(-1);
      if(surface)floor=Math.max(floor,surface.point.y+CHASE_CAMERA_GROUND_CLEARANCE);
    }
  }
  position.y=Math.max(position.y,floor);
  return floor;
}
function cameraPositions(){
  const s=model.state,forward=new THREE.Vector3(Math.sin(s.heading),0,-Math.cos(s.heading));
  const orientation=aircraft.group.quaternion;
  const pilotEye=aircraft.pilotEye||aircraft.bodyPoint([0,1.35,-1.9]);
  pilotEyePosition.set(...pilotEye).applyQuaternion(orientation).add(aircraft.group.position);
  camera.up.set(0,1,0);
  if(cameraMode!=='chase'){
    if(cameraMode==='interior'){
      const eye=aircraft.cockpitEye||aircraft.bodyPoint([-.23,1.105,-.45]);
      desiredCamera.set(...eye).applyQuaternion(orientation).add(aircraft.group.position);
    }else desiredCamera.copy(pilotEyePosition);
    keepCameraAboveSurface(desiredCamera,false);
    const pitch=cameraPitch-(cameraMode==='interior'?(aircraft.cockpitPitch??.36):0);
    const direction=new THREE.Vector3(Math.sin(cameraYaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(cameraYaw)*Math.cos(pitch)).applyQuaternion(orientation);
    camera.up.applyQuaternion(orientation);lookAt.copy(desiredCamera).addScaledVector(direction,120);
  }else{
    const ready=s.mode==='ready',targetHeight=ready?.95:(aircraft.chaseTargetHeight??-3.97);
    // Match the mobile runway view independently of the instrument panel width.
    const compactFlight=compactViewport.matches&&!ready;
    const elevation=compactFlight?.32:Math.atan2(6.15,10.65);
    const framingHeight=cleanViewFraming?.height??innerHeight;
    const wingWidth=compactFlight?(cleanViewFraming?.width??innerWidth)*.73
      :Math.max(160,cleanViewFraming?.gaugeWidth||instrumentStrip.clientWidth)*.92;
    const focalLength=framingHeight/(2*Math.tan(camera.fov*Math.PI/360));
    let radius=(aircraft.cameraSpan||12.48)*focalLength/wingWidth+(.29-targetHeight)*Math.sin(elevation)-.58*Math.cos(elevation);
    let frameCenter=null;
    if(!ready&&!cleanViewFraming&&aircraft.chaseFrameRadius){
      const dialsTop=instrumentStrip.getBoundingClientRect().top;
      if(dialsTop>0&&dialsTop<framingHeight){
        const top=Math.min(90,framingHeight*.15),bottom=dialsTop-Math.min(24,framingHeight*.04);
        const halfHeight=Math.max(32,(bottom-top)/2);
        frameCenter=(top+bottom)/2;
        // Back away when necessary to fit the aircraft into the space above the dials.
        radius=Math.max(radius,aircraft.chaseFrameRadius*Math.hypot(1,focalLength/halfHeight));
      }
    }
    const viewSpeed=s.speed/(s.onGround?1:model.speedMultiplier);
    const distance=ready?60.9:radius*Math.cos(elevation)+viewSpeed*.10,height=ready?25.1:targetHeight+radius*Math.sin(elevation)+viewSpeed*.03;
    const lateral=ready?14.5:0;
    // Orbit from the actual default pose, so the first drag preserves framing.
    const baseElevation=Math.atan2(height-targetHeight,Math.hypot(distance,lateral));
    const orbitElevation=clamp(baseElevation+cameraPitch,-1.5,1.35),yaw=s.heading+Math.atan2(-lateral,distance)+cameraYaw;
    const orbitRadius=Math.hypot(distance,lateral,height-targetHeight)*cameraZoom;
    lookAt.set(s.x-(ready?4.3:0),s.y+targetHeight,s.z+(ready?5:0));
    if(!ready&&aircraft.chaseTargetZ)lookAt.add(new THREE.Vector3(0,0,aircraft.chaseTargetZ).applyQuaternion(aircraft.group.quaternion));
    desiredCamera.set(lookAt.x-Math.sin(yaw)*Math.cos(orbitElevation)*orbitRadius,lookAt.y+Math.sin(orbitElevation)*orbitRadius,lookAt.z+Math.cos(yaw)*Math.cos(orbitElevation)*orbitRadius);
    const floor=keepCameraAboveSurface(desiredCamera,true);
    // Raise the aim smoothly near the ground so the belly stays in view.
    const lowOrbit=1-clamp((desiredCamera.y-floor-.35)/1.2,0,1);
    if(lowOrbit>0){
      const inspectionHeight=Math.max(terrainHeight(lookAt.x,lookAt.z),s.waterLevel??s.waterImpact?.level??-Infinity)+1.25;
      lookAt.y=THREE.MathUtils.lerp(lookAt.y,Math.max(lookAt.y,inspectionHeight),lowOrbit);
    }
    if(!ready){
      const distanceToTarget=desiredCamera.distanceTo(lookAt);
      if(frameCenter===null){
        lookAt.y+=(compactFlight?1-distanceToTarget*.06:1.6)-distanceToTarget*(aircraft.chaseAimDrop??0);
      }else{
        const drop=(framingHeight/2-frameCenter)/focalLength;
        lookAt.y-=distanceToTarget*drop/Math.cos(elevation);
      }
    }
    else if(compactViewport.matches)lookAt.y+=1.4;
  }
}
function snapCamera(){if(!camera||!aircraft)return;cameraPositions();camera.position.copy(desiredCamera);cameraTarget.copy(lookAt);cameraAnchor.set(model.state.x,model.state.y,model.state.z);camera.lookAt(cameraTarget);}
function updateScene(dt){
  const s=model.state;updateAircraft();aircraft.updateLights(dt);
  aircraft.updatePilotControls?.(dt,s);
  aircraft.updateWingFlex?.(dt,s);
  if(model.floatplane&&s.onGround&&s.waterLevel===null)updateFloatWheels(aircraft,s.floatGearPosition,s.groundSpeed,dt);
  const visualThrottle=s.airframe==='jet'&&model.jetHandling===0?Math.min(s.throttle,JET.afterburnerDetent):s.throttle;
  aircraft.updateEngine?.(visualThrottle,s.speed,dt,s.onGround&&onTakeoffSurface(s.x,s.z,s.airframe));
  if(aircraft.updateGear&&!model.floatplane){
    aircraft.updateGear(dt,...gearConditions(s));
    model.setGearPosition(aircraft.gearPosition);
  }
  for(const propeller of aircraft.propellers??(aircraft.propeller?[aircraft.propeller]:[])){
    propeller.rotation.z=(propeller.rotation.z+dt*s.engineRPM*Math.PI/30)%(Math.PI*2);
  }
  aircraft.updatePropellerBlur?.(s.engineRPM);
  cameraPositions();
  // Follow translation immediately; smooth only changes in the relative camera pose.
  // Otherwise dragging snaps away the accumulated follow lag and the plane appears to leap.
  cameraFollowDelta.set(s.x,s.y,s.z).sub(cameraAnchor);
  camera.position.add(cameraFollowDelta);cameraTarget.add(cameraFollowDelta);cameraAnchor.set(s.x,s.y,s.z);
  if(cameraMode==='interior'){camera.position.copy(desiredCamera);cameraTarget.copy(lookAt);}
  else{
    camera.position.lerp(desiredCamera,1-Math.exp(-dt*3.2));cameraTarget.lerp(lookAt,1-Math.exp(-dt*3.5));
    keepCameraAboveSurface(camera.position,cameraMode==='chase');
  }
  camera.lookAt(cameraTarget);
  world.airportLighting.update(dt,camera.position,pilotEyePosition);
  world.updateValleyConifers(s);
  world.updateCloudrestPickup(dt);
  scenery.updateAtmosphere(dt);
  world.lakeSurface.update(dt);
  world.sky.position.copy(camera.position);
  // Anchor the shadow camera near the ground while keeping the afternoon light aligned with the sky.
  const fixedSunElevation=scenery.current.fixedSunElevation;
  const sunTargetY=fixedSunElevation?terrainHeight(s.x,s.z):0;
  const sunOriginY=fixedSunElevation?sunTargetY:s.y;
  world.sun.position.set(s.x+scenery.sunOffset.x,sunOriginY+scenery.sunOffset.y,s.z+scenery.sunOffset.z);
  world.sun.target.position.set(s.x,sunTargetY,s.z);world.sun.target.updateMatrixWorld();
  updateDeliveryParking();
  if(world.waterLanding.marker.visible)world.waterLanding.marker.rotation.y+=dt;
  if(deliveryRun?.landed&&!model.floatplane)world.deliveryParking.get(deliveryRun.mission.id).getObjectByName('Handoff marker').rotation.y+=dt;
  world.airportMarkers.forEach((marker,i)=>{
    marker.visible=cleanViewFraming===null&&guide&&i===destinationIndex&&s.mode!=='ready'&&!model.lakeChallenge&&!deliveryRun?.landed&&!deliveryRun?.gate;
    const airport=LANDING_SITES[i];marker.material.opacity=clamp(Math.hypot(s.x-airport.x,s.z-airport.z)/700,.25,.9);
  });
  world.courseHoops.forEach((hoop,index)=>{hoop.visible=deliveryRun?.cleared===index;});
  world.gates.forEach((gate,i)=>{
    gate.visible=cleanViewFraming===null&&guide&&s.mode!=='ready';gate.material.opacity=visited.has(i)?.13:.42;
    if(s.mode==='playing'&&!s.paused&&!visited.has(i)&&gate.position.distanceTo(aircraft.group.position)<64){visited.add(i);s.checkpoints=visited.size;gate.material.color.set(0xa4e3b4);}
  });
}

const mapSize=240,mapCanvas=$('map'),mapContext=mapCanvas.getContext('2d'),mapBase=document.createElement('canvas');
const mapScale=mapCanvas.width/mapSize;
mapBase.width=mapCanvas.width;mapBase.height=mapCanvas.height;
mapContext.scale(mapScale,mapScale);
const mapView=createMapViewport(mapCanvas,drawMap);
let nightInterface=false;
const cabinFloorColor={value:new THREE.Color()};
const chart=VALLEY_BOUNDS,chartWidth=chart.maxX-chart.minX,chartLength=chart.maxZ-chart.minZ;
const airportLabel=airport=>airport.name.replace(/ (?:Airfield|Strip)$/,'').toUpperCase();
const mapPoint=(x,z)=>({x:(x-chart.minX)/chartWidth*mapSize,y:(z-chart.minZ)/chartLength*mapSize});
function mapScreenPoint(x,z){
  const point=mapPoint(x,z);
  return {x:(point.x-mapView.x/mapScale)*mapView.zoom,y:(point.y-mapView.y/mapScale)*mapView.zoom};
}
function buildMap(){
  const ctx=mapBase.getContext('2d');
  ctx.setTransform(mapScale,0,0,mapScale,0,0);
  const colors=nightInterface?['#173948','#33414c','#26343c','#1a2c31','#192830','#111f25']
    :['#67bfc1','#c6d7c0','#698a75','#4f8069','#638367','#73936e'];
  for(let y=0;y<mapSize;y++){
    const wz=chart.minZ+y/mapSize*chartLength,riverCenter=riverX(wz),width=riverWidth(wz);
    for(let x=0;x<mapSize;x++){
      const wx=chart.minX+x/mapSize*chartWidth,h=terrainHeight(wx,wz);
      const band=Math.abs(wx-riverCenter)<width?0:h>1450?1:h>800?2:h>250?3:h>95?4:5;
      ctx.fillStyle=colors[band];
      ctx.fillRect(x,y,1,1);
    }
  }
  ctx.save();
  ctx.fillStyle=ctx.strokeStyle=colors[0];
  ctx.lineCap=ctx.lineJoin='round';
  for(const stream of southdellStreams){
    const averageWidth=stream.reduce((total,point)=>total+point[3],0)/stream.length;
    ctx.lineWidth=Math.max(1.2,2*averageWidth*mapSize/Math.sqrt(chartWidth*chartLength));
    ctx.beginPath();
    for(const [x,z] of stream){
      const point=mapPoint(x,z);
      ctx.lineTo(point.x,point.y);
    }
    ctx.stroke();
  }
  ctx.beginPath();
  for(const [x,z] of southdellLakeShore){
    const point=mapPoint(x,z);
    ctx.lineTo(point.x,point.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle=nightInterface?'#7f8b9829':'#dbe0b72b';ctx.lineWidth=.7;for(let n=0;n<=mapSize;n+=40){ctx.beginPath();ctx.moveTo(n,0);ctx.lineTo(n,mapSize);ctx.moveTo(0,n);ctx.lineTo(mapSize,n);ctx.stroke();}
  ctx.strokeStyle=nightInterface?'#a88255':'#f9e7c1';ctx.lineWidth=2;
  for(const runwaySite of RUNWAYS){
    const airport=runwaySite===AIRPORT&&model.airframe==='max8'?MAX8_CLOUDREST_RUNWAY:runwaySite;
    ctx.strokeStyle=airport.surface==='dirt'?(nightInterface?'#bd9263':'#e1ba8a'):(nightInterface?'#a88255':'#f9e7c1');
    const runway=mapPoint(...runwayPoint(airport,0,airport.length/2)),end=mapPoint(...runwayPoint(airport,0,-airport.length/2));ctx.beginPath();ctx.moveTo(runway.x,runway.y);ctx.lineTo(end.x,end.y);ctx.stroke();}
  const town=mapPoint(-850,CLOUDREST_FIELD_Z+50),settlement=mapPoint(SOUTH_SETTLEMENT.x,SOUTH_SETTLEMENT.z);
  ctx.fillStyle=nightInterface?'#655037':'#d5bc91';
  ctx.fillRect(town.x-5,town.y-5,10,10);
  ctx.fillRect(settlement.x-5,settlement.y-2,4,5);

  ctx.strokeStyle=nightInterface?'#a98260':'#dbcfb7';ctx.lineWidth=1.5;
  for(const bridge of [world.bridge,world.southBridge]){
    const west=mapPoint(bridge.x-bridge.length/2,bridge.z),east=mapPoint(bridge.x+bridge.length/2,bridge.z);
    ctx.beginPath();ctx.moveTo(west.x,west.y);ctx.lineTo(east.x,east.y);ctx.stroke();
  }
}
function drawMapNorthArrow(ctx){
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
  if(!deliveryRun?.mission.scenery){
    if(compactViewport.matches)mobileScenery=preset.id;
    else desktopScenery=preset.id;
  }
  const night=preset.id==='night',mapPaletteChanged=nightInterface!==night;
  nightInterface=night;document.body.classList.toggle('night-ui',nightInterface);
  cabinFloorColor.value.setHex(preset.cabinFloor);
  instruments.setNightMode(nightInterface);dashboard.setNightMode(nightInterface);applyLightSettings();
  if(mapPaletteChanged)buildMap();
  drawMap();
  instruments.update(model.state);
}
function syncScenery(){
  const missionScenery=deliveryRun?.mission.scenery;
  const id=missionScenery??(compactViewport.matches?mobileScenery:desktopScenery);
  if(scenery.current.id!==id)scenery.set(id);
  else applyLightSettings();
  $('mobile-scene-lock').hidden=!missionScenery;
  for(const button of $('scenery-picker').children){
    button.disabled=Boolean(missionScenery);
    button.setAttribute('aria-pressed',String(button.dataset.scenery===id));
  }
}
function syncViewportLayout(){
  const compact=compactViewport.matches;
  if(flightSettings.open)flightSettings.close();
  clearCameraGesture();
  resetMobileControls();
  instruments.setCompactLayout(compact);
  instruments.update(model.state);
  if(compact){
    $('mobile-aircraft-settings').append(handlingControls);
    instrumentPanel.append(mapPanel);
    instrumentStrip.scrollLeft=0;
    setCameraMode('chase');
  }else{
    desktopHandlingParent.append(handlingControls);
    document.body.insertBefore(mapPanel,flightControls);
  }
  layoutMap();
  syncScenery();
  syncPortraitDock();
  if(model.state.paused)positionPauseMessage();
}
function syncPortraitDock(){
  const viewport=window.visualViewport;
  if(!compactViewport.matches||!portraitViewport.matches||!viewport?.height)return;
  flightControls.style.setProperty('--portrait-dock-bottom',`${viewport.pageTop+viewport.height}px`);
  if(dialogKind==='paused')positionPauseMessage();
}
function drawMap(){
  const ctx=mapContext,s=model.state;ctx.clearRect(0,0,mapSize,mapSize);
  ctx.drawImage(mapBase,mapView.x,mapView.y,mapBase.width/mapView.zoom,mapBase.height/mapView.zoom,0,0,mapSize,mapSize);
  if(trail.length>1){ctx.strokeStyle=nightInterface?'#b8865077':'#ffe2a0a6';ctx.lineWidth=1;ctx.beginPath();trail.forEach((p,i)=>{const q=mapScreenPoint(p.x,p.z);if(i===0||Math.abs(p.z-trail[i-1].z)>chartLength/2)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y);});ctx.stroke();}
  if(guide)world.gates.forEach((g,i)=>{const p=mapScreenPoint(g.position.x,g.position.z);ctx.strokeStyle=visited.has(i)?(nightInterface?'#63886b':'#bfeec1'):(nightInterface?'#a58a63':'#fae0a2');ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.stroke();});
  const destination=LANDING_SITES[destinationIndex],goal=model.lakeChallenge
    ? (deliveryRun.landed?lakeDock:deliveryRun.scouted?lakeTarget:lakeScout)
    : deliveryRun?.gate??(deliveryRun?.landed?deliveryRun.mission.bay:destination);
  const target=mapScreenPoint(goal.x,goal.z),plane=mapScreenPoint(s.x,s.z);
  if(deliveryRun?.gate){
    ctx.strokeStyle='#ffc969';ctx.lineWidth=2;ctx.beginPath();ctx.arc(target.x,target.y,5,0,Math.PI*2);ctx.stroke();
  }
  if(guide){ctx.strokeStyle=nightInterface?'#b8865055':'#ffe2a088';ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(plane.x,plane.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);}
  LANDING_SITES.forEach((a,i)=>{const p=mapScreenPoint(a.x,a.z);ctx.fillStyle=i===destinationIndex?(nightInterface?'#dfad73':'#fff3bd'):(nightInterface?'#a58c6b':'#e0dcc5');ctx.font='bold 8px Arial';ctx.textAlign='center';ctx.fillText(airportLabel(a),p.x,p.y-21);ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.strokeStyle=ctx.fillStyle;ctx.stroke();});
  if(deliveryRun?.landed||model.lakeChallenge){ctx.fillStyle='#ffd87a';ctx.save();ctx.translate(target.x,target.y);ctx.rotate(Math.PI/4);ctx.fillRect(-2.5,-2.5,5,5);ctx.restore();}
  if(mapView.zoom===1||plane.x>=0&&plane.x<=mapSize&&plane.y>=0&&plane.y<=mapSize){
    ctx.save();ctx.translate(clamp(plane.x,7,mapSize-7),clamp(plane.y,7,mapSize-7));ctx.rotate(Math.atan2(Math.sin(s.heading)/chartWidth,Math.cos(s.heading)/chartLength));ctx.fillStyle=nightInterface?'#e8b16c':'#fff7df';ctx.shadowColor='#193a3c';ctx.shadowBlur=3*mapScale;ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(-5,5);ctx.lineTo(0,2);ctx.lineTo(5,5);ctx.closePath();ctx.fill();ctx.restore();
  }
  drawMapNorthArrow(ctx);
}
function updateJetReadout(s){
  const jet=s.airframe==='jet';
  $('jet-instrument-readouts').hidden=!jet||s.mode==='ready';
  handlingControls.hidden=!jet;
  if(!jet)return;
  const readings=jetInstrumentReadings(s);
  $('jet-speed').textContent=readings.speed;
  $('jet-mach').textContent=readings.mach;
  $('jet-g').textContent=readings.load;
  $('jet-afterburner').hidden=!readings.afterburner;
  $('jet-aoa').hidden=s.onGround;
  $('jet-indexer').textContent=readings.indexer;
  $('jet-indexer').dataset.onSpeed=String(readings.onSpeed);
  $('jet-aoa-value').textContent=readings.aoa;
}
function checkAirborneObstacles(s){
  if(s.mode!=='playing'||s.paused||s.onGround)return;
  const obstacle=world.obstacles.find(part=>collidesWithObstacle(s,part));
  if(obstacle)model.crash(obstacle.kind?'You clipped the '+obstacle.kind+'. Fly below the deck and between the support pillars.'
    :deliveryRun?.mission.id==='obstacle-course'?'You clipped an obstacle. Line up with the hoop and leave room around the aircraft.'
    :'Give buildings a little more clearance. Climb above the town before turning.');
}
function updateHUD(){
  if(cameraMode!=='interior')instruments.update(model.state);
  const compact=compactViewport.matches,addPower=compact?'Add throttle':'Add power with W',brakePrompt=compact?'Hold Brake to slow down':'Hold B or Space to brake';
  const s=model.state,knots=s.indicatedAirspeed*1.94384,agl=Math.max(0,model.lakeChallenge?s.y-s.altitudeDatum:heightAboveGround(s)),destination=LANDING_SITES[destinationIndex],range=Math.hypot(s.x-destination.x,s.z-destination.z);
  $('speed').innerHTML=Math.round(knots)+'<small>KTS</small>';$('altitude').innerHTML=Math.round(agl*3.28084)+'<small>FT</small>';$('heading').innerHTML=(((s.heading*180/Math.PI)+360)%360).toFixed(0).padStart(3,'0')+'<small>°</small>';
  const max8=s.airframe==='max8',gooney=s.airframe==='gooney';
  const lever=Math.abs(s.flapSetting),actual=Math.round(Math.abs(s.flaps));
  const flapStatus=max8?(model.flapSystem.asymmetryLocked?' ASYM':model.flapSystem.loadRelief?' RELIEF':''):'';
  const flapAngle=max8?(lever===actual?lever+'°':lever+' / '+actual+'°')+flapStatus:s.flapSetting+'°';
  const flapLimit=s.airframe==='jet'?JET.flapLimit:Infinity;
  const flapOverspeed=knots>flapLimit&&s.flapSetting>-40;
  const flapLimitHint='Slow below '+flapLimit+' KIAS for the next flap setting.';
  const flapButton=$('flaps');
  flapButton.textContent=flapOverspeed&&s.flapSetting===0?'FLAPS LOCKED':'FLAPS '+flapAngle;
  const flapHint=max8?'Lever '+lever+', actual '+actual+' degrees.'+
    (flapStatus===' ASYM'?' Flap asymmetry. Movement stopped.':flapStatus===' RELIEF'?' Flap load relief active.':''):'';
  flapButton.title=flapOverspeed?flapLimitHint:(flapHint?flapHint+' ':'')+'T: flaps up / G: flaps down';
  flapButton.setAttribute('aria-label',(flapHint||'Flaps '+s.flapSetting+' degrees.')+' '+(flapOverspeed?flapLimitHint:'Click to cycle settings. T raises and G lowers flaps.'));
  flapButton.disabled=s.mode!=='playing'||s.paused||(flapOverspeed&&s.flapSetting===0);
  const flapDown=document.querySelector('[data-mobile-control="flapsDown"]');
  flapDown.disabled=flapOverspeed;
  flapDown.title=flapOverspeed?flapLimitHint:'Lower flaps';
  flapDown.setAttribute('aria-label',flapDown.title);
  const flapReadout=flapOverspeed&&s.flapSetting===0?'LOCK':flapAngle;
  if(mobileFlapsIndicator.value!==flapReadout)mobileFlapsIndicator.value=flapReadout;
  updateGearControl(s);
  rearDoorButton.hidden=!aircraft.setRearDoors;
  rearDoorButton.disabled=!s.onGround||s.mode==='crashed';
  rearDoorButton.setAttribute('aria-pressed',String(!!aircraft.rearDoorsOpen));
  updateJetReadout(s);
  $('power').value=Math.round(s.throttle*100);$('power-label').textContent=Math.round(s.throttle*100)+'%';$('speed-bar').style.width=clamp(knots/(s.airframe==='jet'?800:max8?400:s.airframe==='c130'?320:gooney?360:s.airframe==='dc3'?225:140)*100,0,100)+'%';$('altitude-bar').style.width=clamp(agl/1000*100,0,100)+'%';
  const readout=$('aeroReadout');if(readout)readout.textContent='AOA '+(s.alpha*180/Math.PI).toFixed(1)+' / SLIP '+(s.beta*180/Math.PI).toFixed(1);
  const engineReadout=usesTurbineAudio()?Math.round(s.engineRPM/27.5)+'% SPOOL':Math.round(s.engineRPM)+' RPM';
  const propMode=s.propReverse>.08?' / REVERSE':'';
  document.querySelector('.power-note').textContent=engineReadout+propMode+' / TRIM '+(s.elevatorTrim*180/Math.PI).toFixed(1);
  $('distance-flown').textContent=(s.distance/1000).toFixed(1)+' KM FLOWN';$('map-coordinates').textContent=visited.size?'SCENIC GATES '+visited.size+' / 3':'CLOUDREST';
  $('destination').textContent='TO: '+airportLabel(destination)+(deliveryRun||compact?'':' / N');
  $('home-distance').textContent=s.mode==='ready'?'CLOUDREST AIRFIELD':(range/1000).toFixed(1)+' KM TO '+airportLabel(destination);
  const groundSurface=airportSurfaceAt(s.x,s.z,s.airframe);
  const groundAirport=groundSurface||LANDING_SITES.find(a=>a.id===s.landingAirport)||AIRPORT;
  const groundName=airportLabel(groundAirport);
  const groundTakeoff=groundSurface===FIR_HOLLOW_AVENUE?'FIR HOLLOW AVE. / TAKEOFF':'RUNWAY 36 / CLEARED';
  $('phase').textContent=s.mode==='ready'?'CLEAR FOR TAKEOFF':s.onGround?s.phase==='rollout'?(compact?'TOUCHDOWN / BRAKE':'TOUCHDOWN / B TO BRAKE'):s.phase==='taxi'?(!groundSurface?'GRASS TAXI / '+GRASS_TAXI_MAX_KNOTS+' KT MAX':(s.speed<.1?'PARKED AT ':'TAXI / ')+groundName):groundTakeoff:s.explored?'EXPLORE / LAND / FLY AGAIN':'THE VALLEY IS YOURS';
  const jet=isJetSelected();
  const dc3=s.airframe==='dc3',c130=s.airframe==='c130';
  speedbrakeButton.hidden=!max8;
  speedbrakeButton.textContent=compact?'SPD BRK':'SPEEDBRAKE';
  speedbrakeButton.disabled=s.mode!=='playing'||s.paused||s.throttle>.72;
  speedbrakeButton.setAttribute('aria-pressed',String(Boolean(s.speedbrakeTarget)));
  const jetApproach=jet&&!s.onGround&&agl<150&&(s.verticalSpeed<0||(s.explored&&s.airborneTime>=12))
    ?LANDING_SITES.find(airport=>Math.hypot(s.x-airport.x,s.z-airport.z)<1800):undefined;
  const jetTakeoff=(compact?'Jet takeoff: add throttle.':'Jet takeoff: add power with W.')+' Rotate near '+Math.round(s.rotationKias)+' KIAS.';
  const max8Takeoff='MAX 8 takeoff: select Flaps 15 and let them extend. Use full power and rotate near '+MAX8.rotationKias+' KIAS.';
  const gooneyTakeoff='Gooney Bird takeoff: set Flaps 15 and rotate near '+s.rotationKias+' KIAS.';
  let tip=max8?max8Takeoff:gooney?gooneyTakeoff:c130?'Hercules takeoff: set Flaps 15 and rotate near '+C130.rotationKias+' KIAS.':jet?jetTakeoff:'A little power. A little courage. A whole valley to discover.';
  if(s.mode==='playing'){
    if(s.onGround){
      if(s.phase==='rollout'&&c130)tip=compact?'Hold throttle down at idle for reverse. Use Brake as needed.':'Hercules rollout: hold S at idle for reverse prop thrust. Use B or Space to brake.';
      else if(s.phase==='rollout')tip='Touchdown at '+groundAirport.name+'. '+brakePrompt+', then use low power to taxi.';
      else if(s.phase==='taxi'&&groundSurface===FIR_HOLLOW_AVENUE&&!jet&&!dc3&&!max8&&!c130&&!gooney)tip='Line up along Fir Hollow Ave. before adding takeoff power.';
      else if(s.phase==='taxi'&&compact)tip='Use low throttle, steer with the joystick, and hold Brake to slow down.';
      else if(s.phase==='taxi'&&!groundSurface)tip='Grass taxi: walking pace, '+GRASS_TAXI_MAX_KNOTS+' knots maximum. W/S: power. Left/Right: steer. B or Space: brakes. Return to the runway for takeoff.';
      else if(s.phase==='taxi'&&groundAirport.surface==='dirt')tip='Southdell dirt strip: use low power with W/S, steer with Left/Right, and brake with B or Space.';
      else if(s.phase==='taxi')tip='W/S: low taxi power. Left/Right: steer. B or Space: brakes. Follow the yellow lines to parking or back to the runway for takeoff.';
      else if(jet)tip=knots<s.rotationKias?jetTakeoff:(compact?'Pull the joystick down smoothly to rotate.':'Jet rotation: pull back smoothly with Down.');
      else if(c130)tip=knots<C130.rotationKias?'Hercules takeoff: set Flaps 15 and rotate near '+C130.rotationKias+' KIAS.':'Rotate gently and climb before retracting the gear.';
      else if(gooney)tip=knots<s.rotationKias?gooneyTakeoff:'Rotate gently and climb before retracting the gear.';
      else if(max8)tip=knots<MAX8.rotationKias?max8Takeoff:
        (compact?'Pull the joystick down':'Hold Down')+' to rotate. Ease back pressure once climbing.';
      else if(dc3)tip=knots<s.rotationKias?'Add power smoothly, keep straight with rudder, and rotate near '+s.rotationKias+' KIAS.'
        :(compact?'Pull the joystick down smoothly to lift off.':'Pull back gently with Down to lift off.');
      else if(compact)tip=knots<50?'Add throttle. Near 50 knots, pull the joystick down gently.':'Pull the joystick down gently to take off.';
      else tip=knots<50?'Add power with W. Rotate gently near 50 knots, then trim the climb with '+trimKeyHint+'.':'Pull back with Down to take off.';
    }
    else if(jet&&s.stalled)tip='JET STALL \u00b7 Ease the nose down to unload the wing.';
    else if(!jet&&s.speed<s.stallSpeed*(c130?1.095:1.2))tip='LOW AIRSPEED · '+addPower+' and keep the nose level.';
    else if(jet&&knots>JET.flapLimit&&s.flapSetting<0)tip='FLAPS EXTENDED \u00b7 Raise flaps above 220 KIAS.';
    else if(jetApproach){
      tip=agl<12&&s.verticalSpeed<0
        ?'Jet landing: keep the wings level, flare gently, then hold the nose up briefly on rollout.'
        :'Jet approach to '+jetApproach.name+': '+(compact?'gear lowers automatically on a slow approach. Aim for ':'lower the gear from the cockpit and aim for ')+jetApproachSpeedRange()+'.'+(model.jetHandling===1?' Look for a green AOA circle.':'');
    }
    else if(jet&&model.jetHandling<1)tip=jetLevelFlightTip()+(compact?' Use the trim buttons.':' Use '+trimKeyHint+' for trim.');
    else if(jet&&s.airborneTime<12)tip='Jet climb: raise flaps and trim for 300\u2013350 KIAS. Gear retracts after '+JET.gearRetractDelay+' seconds.';
    else if(jet)tip=jetLevelFlightTip()+' Jet cruise: Mach 0.80. The final 12% of throttle engages afterburner.';
    else if(max8&&agl<305&&s.verticalSpeed<0)tip='MAX 8 final: gear down, flaps 30, about '+MAX8.approachKias+' KIAS. Flare gently just above the runway.';
    else if(max8&&s.airborneTime<12)tip='MAX 8 climb: retract the gear with L, then raise the flaps as you accelerate and retrim.';
    else if(max8)tip='MAX 8: start descent early. Use trim after speed changes and J for speedbrakes with reduced thrust.';
    else if(c130&&agl<150&&s.verticalSpeed<0)tip='Hercules final: gear down, flaps 30, about '+C130.approachKias+' KIAS.';
    else if(gooney&&agl<150&&s.verticalSpeed<0)tip='Gooney Bird final: gear down, flaps 30, about '+GOONEY.approachKias+' KIAS. Flare gently.';
    else if(gooney)tip='Gooney Bird: raise the gear after takeoff and retrim after speed or flap changes.';
    else if(c130)tip='Hercules cruise: trim near '+C130.cruiseKtas+' knots true airspeed. Plan power reductions and retrim after flap or gear changes.';
    else if(dc3&&agl<120&&s.verticalSpeed<0)tip='DC-3 final: lower the gear, aim for '+DC3.approachKias+' KIAS, and settle onto the mains near 80–85 KIAS.';
    else if(dc3&&s.airborneTime<12)tip='DC-3 climb: raise the gear with '+(compact?'the Gear button.':'L once you have a steady climb.');
    else if(dc3)tip='DC-3 cruise: trim near '+DC3.cruiseKias+' knots. Plan your descent early to bleed off speed.';
    else if(agl<25&&s.airTime<12)tip=compact?'Climb gently. Use the trim and rudder buttons to steady the climb.':'Climb gently. Use '+trimKeyHint+' to trim, and E / R to coordinate the rudder.';
    else if(!jet&&s.explored&&range<1800)tip='Approaching '+destination.name+': line up, reduce power, and descend gently. Aim for 45–65 knots.';
    else tip=s.explored?'Follow the selected airport marker whenever you’re ready. Your runway is waiting.':compact?'Follow the river north to Ridgeview. Use the map to select a destination.':'Follow the river north to Ridgeview, or press N to switch airport guidance.';
  }
  if(!deliveryRun&&model.floatplane){
    if(s.waterLevel!==null){
      const river=s.landingAirport==='valley-river';
      $('phase').textContent=river?'VALLEY RIVER / WATER TAXI':'SOUTHDELL LAKE / WATER TAXI';
      if(!isJetSelected()&&s.throttle>.80){
        if(s.phase==='water-hump'){
          $('phase').textContent='WATER TAKEOFF / HUMP';
          tip=s.waterSpeed<(gooney?GOONEY_FLOAT_STEP_SPEED:dc3?DC3_FLOAT_STEP_SPEED:FLOAT_STEP_SPEED)?'Hold back pressure as the nose rises.':'Ease off back pressure to get on the step.';
        }else if(s.phase==='water-step'){
          $('phase').textContent='WATER TAKEOFF / ON THE STEP';
          tip='Keep the nose nearly level to accelerate, then pull back gently to lift off.';
        }else{
          tip='With the wheels up and clear water ahead, pull back to raise the nose.';
        }
      }else tip=s.throttle>.65?'Keep the wheels up and pull back gently once you reach takeoff speed.':river?'The current carries you downstream. Use low power and rudder to steer.':'Use low power and rudder to steer. Add takeoff power when you have clear water ahead.';
    }else if(!s.onGround&&agl<150&&!s.stallWarning){
      tip='Lower the float wheels for a runway. Retract them for a river or lake landing.';
    }
  }else if(deliveryRun?.mission.challenge){
    tip=deliveryRun.tip;
    $('phase').textContent=deliveryRun.progress;
    $('map-coordinates').textContent=deliveryRun.progress;
    if(deliveryRun.gate){
      const {x,z,label}=deliveryRun.gate;
      $('home-distance').textContent=Math.round(Math.hypot(s.x-x,s.z-z))+' M TO '+label.toUpperCase();
      $('destination').textContent='HOOP '+(deliveryRun.cleared+1)+' / 6';
    }else if(model.floatplane){
      const target=deliveryRun.landed?lakeDock:deliveryRun.scouted?lakeTarget:lakeScout;
      const label=deliveryRun.landed?'WEST DOCK':deliveryRun.scouted?'SOUTHDELL LAKE':'SHORE WINDSOCK';
      $('destination').textContent='TO: '+label;
      $('home-distance').textContent=Math.round(Math.hypot(s.x-target.x,s.z-target.z))+' M TO '+label;
      if(deliveryRun.scouted)$('map-coordinates').textContent=lakeWindHud;
    }else if(deliveryRun.mission.id==='obstacle-course'){
      $('destination').textContent='LAND AT CLOUDREST';
    }
  }else if(deliveryRun){
    if(deliveryRun.landed){
      if(deliveryRun.mission.hangar)tip=s.phase==='rollout'?brakePrompt+', then take the taxiway to Hangar 02.':'Follow the yellow marker through the open doors of Hangar 02 and stop inside.';
      else tip=s.phase==='rollout'?brakePrompt+', then taxi to the yellow handoff marker.':'Stop in the yellow handoff bay beside the truck.';
    }
    else if(s.onGround&&s.landingAirport&&s.landingAirport!==deliveryRun.mission.airport.id)tip='Continue to '+destination.name+' to finish the mission.';
    else if(!s.onGround&&range>=1800)tip=(deliveryRun.mission.hangar?'Passenger flight to ':'Delivery to ')+destination.name+'. Follow the destination marker on the valley chart.';
    if(deliveryRun.landed)$('home-distance').textContent=Math.round(Math.hypot(s.x-deliveryRun.mission.bay.x,s.z-deliveryRun.mission.bay.z))+(deliveryRun.mission.hangar?' M TO HANGAR 02':' M TO HANDOFF');
  }
  const instruction=s.paused&&deliveryReceiptTimer===undefined?(compact?'Flight paused. Tap to continue.':'Flight paused. Press any key or click to continue.'):tip;
  if(instruction!==displayedTip){
    displayedTip=instruction;
    const end=instruction.lastIndexOf(' ')+1;
    flightTipText.textContent=instruction.slice(0,end);
    flightTipEnding.textContent=instruction.slice(end);
  }
  if(!compact||mapPanel.classList.contains('mobile-map-open'))drawMap();
}

try{
  window.AlpineBoot?.progress('Starting the flight engine…');
  renderer=new THREE.WebGLRenderer({antialias:true,logarithmicDepthBuffer:true,powerPreference:'high-performance'});renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.outputColorSpace=THREE.SRGBColorSpace;$('world').append(renderer.domElement);bindCameraInput();
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(61,innerWidth/innerHeight,.3,48000);world=buildWorld(scene);aircraft=makeAircraft({livery:'silver-red'});
  const renderAircraftReflection=createHangarReflections(renderer,world.hangars);
  flightResolution=createFlightResolution(renderer,$('flight-resolution'),compactViewport);
  const cockpitGlass=new Set();aircraft.group.traverse(part=>{if(part.isMesh&&part.userData.glazing)cockpitGlass.add(part.material);});aircraft.group.userData.cockpitGlass=[...cockpitGlass];prepareCockpitShell();
  dashboard=makeCockpitPanel();const panelOrigin=aircraft.bodyPoint([0,-.05,-1.3]),panelYScale=aircraft.bodyPoint([0,1,-1.3])[1]-aircraft.bodyPoint([0,0,-1.3])[1];dashboard.group.position.set(0,panelOrigin[1]+.10,-.73);dashboard.group.scale.set(.9,panelYScale,1);dashboard.group.userData.cessnaPose={position:dashboard.group.position.toArray(),scale:dashboard.group.scale.toArray()};aircraft.group.add(dashboard.group);
  scene.add(aircraft.group);if(aircraft.landingLightRig)scene.add(aircraft.landingLightRig);applyLightSettings();updateAircraft();snapCamera();buildMap();scenery=createSceneryController(scene,world,renderer,applyInterfaceScenery,compactViewport.matches?mobileScenery:desktopScenery);createSceneryPicker(scenery);
  showCustomAircraft=createAircraftPicker(selectAircraft,toggleFloatplane);
  showCustomAircraft(customAirplanes.checked);
  document.body.classList.add('ready');
  syncViewportLayout();
  compactViewport.addEventListener('change',syncViewportLayout);
  portraitViewport.addEventListener('change',syncPortraitDock);
  window.visualViewport?.addEventListener('resize',syncPortraitDock);
  window.visualViewport?.addEventListener('scroll',syncPortraitDock);
  window.addEventListener('resize',()=>{updateViewportProjection();renderer.setSize(innerWidth,innerHeight);layoutMap();if(model.state.paused)positionPauseMessage();});
  let previous=performance.now(),frames=0;
  function animate(now){
    const dt=Math.min((now-previous)/1000,.1);previous=now;
    const input={
      power:clamp(Number(keys.has('w'))-Number(keys.has('s'))+mobileDirection('powerDown','powerUp'),-1,1),
      brake:keys.has(' ')||keys.has('b')||heldMobileButtons.has('brake'),
      trim:clamp(Number(keys.has(trimUpKey))-Number(keys.has(trimDownKey))+mobileDirection('trimUp','trimDown'),-1,1),
    };
    const substeps=Math.max(1,Math.ceil(dt/.016)),step=dt/substeps;
    let deliveryResult=null;
    for(let n=0;n<substeps;n++){
      const controls={...input};
      if(model.state.mode==='playing'&&!model.state.paused)updateFlightInput(step,controls);
      Object.assign(controls,heldControls);
      if(stick.pointer!==null){controls.steer=stick.x;controls.pitch=stick.y;}
      if(heldMobileButtons.has('rudderLeft')||heldMobileButtons.has('rudderRight'))controls.rudder=mobileDirection('rudderLeft','rudderRight');
      model.update(step,controls);
      if(deliveryRun?.mission.challenge)checkAirborneObstacles(model.state);
      deliveryResult=model.state.mode==='crashed'&&dialogKind!=='crashed'&&deliveryRun?.fail
        ?deliveryRun.fail(model.state):deliveryRun?.update(model.state);
      if(deliveryResult)break;
    }
    const s=model.state;
    if(s.landings>observedLandings){observedLandings=s.landings;if(!deliveryRun)destinationIndex=s.landingAirport===AIRPORT.id?1:0;}
    if(deliveryResult){
      s.paused=true;clearFlightKeys();
      const mission=deliveryRun.mission;
      deliveryMenu.recordScore(mission.id,deliveryResult);
      if(s.mode==='crashed'){playCrashSound();dialogKind='crashed';}
      deliverySuccess.textContent=deliveryResult.completed===false?'Attempt scored':'Success!';
      deliveryReceiptTimer=setTimeout(()=>{
        deliveryReceiptTimer=undefined;
        deliverySuccess.textContent='';
        deliveryMenu.showReceipt(mission,deliveryResult);
      },DELIVERY_RECEIPT_DELAY);
    }
    if(s.mode==='playing'&&!s.paused){
      if(!deliveryRun?.mission.challenge)checkAirborneObstacles(s);
      trailTime+=dt;if(trailTime>.7){trailTime=0;trail.push({x:s.x,z:s.z});if(trail.length>500)trail.shift();}
    }
    if(s.mode==='crashed'&&dialogKind!==s.mode){playCrashSound();setDialog(s.mode);}
    updateValleyBoundary(s);
    world.floatWaterEffects.update(s,s.paused&&s.mode!=='crashed'?0:dt,model.floatplane);
    updateScene(s.paused?0:dt);updateSound(s.paused?0:dt);if(now-lastHUD>90){updateHUD();lastHUD=now;}
    world.updateRunwayFocus(camera,s.mode==='ready'&&cameraMode==='chase');
    renderAircraftReflection(camera,aircraft.group,dashboard.group);flightResolution.renderFlight(scene,camera,cameraMode==='interior'?dashboard.face:null);frames++;
    if(frames===2){if(window.AlpineBoot)window.AlpineBoot.complete();else $('loading').hidden=true;}
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
  window.AlpineFlight={model,scenery,parameters:C150,trim:trimForSpeed,get state(){return model.state;},world,renderer,scene,camera,get aircraft(){return aircraft;},dashboard,instruments,restart,start:startFreeFlight,pause,toggleCamera,snapCamera,get ready(){return frames>2;}};
}catch(error){
  console.error(error);
  const message=renderer?'The flight engine could not start. Reload the game to try again.':'The browser could not start WebGL 2 graphics. Reload the game or try another browser.';
  if(window.AlpineBoot)window.AlpineBoot.fail(message);
  else $('loading').textContent=message;
}

