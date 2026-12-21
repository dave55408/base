import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {makeAircraft} from './world.js';
import {AIRPORT,FlightModel} from './flight.js';
import {atmosphere,trimForSpeed} from './aerodynamics.js';
import {JET,KNOTS,evaluateJet} from './jet-flight.js';

test('jet is a separate blueprint-style airframe with three wheels and all mapped surfaces',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  assert.equal(jet.group.userData.livery,'jet');
  assert.equal(jet.flaps.length,2);assert.equal(jet.ailerons.length,2);assert.equal(jet.elevators.length,2);assert.equal(jet.wheels.length,3);
  assert.equal(jet.propeller.children.length,0);assert.equal(jet.propeller.visible,false);
  for(const name of ['Pointed jet nose','Jet fuselage','Jet flush canopy','Left swept jet wing','Right swept jet wing','Left recessed jet intake','Right recessed jet intake','Jet exhaust nozzle','Swept jet fin'])assert(jet.group.getObjectByName(name),name);
  jet.group.traverse(part=>{if(part.geometry)assert(part.geometry.attributes.position.array.every(Number.isFinite));});
  const bounds=new THREE.Box3().setFromObject(jet.group);assert(bounds.max.z-bounds.min.z>12);const wings=new THREE.Box3().setFromObject(jet.group.getObjectByName('Left swept jet wing')).union(new THREE.Box3().setFromObject(jet.group.getObjectByName('Right swept jet wing')));assert(Math.abs(wings.max.x-wings.min.x-9.4)<1e-5);
  for(const wheel of jet.wheels)assert(Math.abs(new THREE.Box3().setFromObject(wheel).min.y+2.06)<1e-6);
  for(const surface of [...jet.flaps,...jet.ailerons,...jet.elevators]){
    const positions=surface.children[0].geometry.attributes.position;let chosen=0;for(let i=1;i<positions.count;i++)if(Math.abs(positions.getZ(i))>Math.abs(positions.getZ(chosen)))chosen=i;const point=new THREE.Vector3().fromBufferAttribute(positions,chosen),before=surface.localToWorld(point.clone()),axis=new THREE.Vector3(1,0,0).transformDirection(surface.matrixWorld);surface.rotation.x=.2;surface.updateMatrixWorld(true);assert(surface.localToWorld(point.clone()).distanceTo(before)>.001);assert(axis.dot(new THREE.Vector3(1,0,0).transformDirection(surface.matrixWorld))>1-1e-8,'swept hinge stays fixed while its control rotates');
  }
  assert(Math.abs(jet.rudderAxis.length()-1)<1e-10);assert(jet.cockpitEye&&jet.dashboardPose);const hull=new THREE.Box3().setFromObject(jet.group.getObjectByName('Jet fuselage')),canopy=new THREE.Box3().setFromObject(jet.group.getObjectByName('Jet flush canopy'));assert(hull.max.x-hull.min.x>1.8);assert(canopy.max.y-hull.max.y<.12,'cockpit blends into the raised fuselage');assert(hull.min.y< -1.25,'airframe sits lower over its shortened landing gear');assert(!jet.group.getObjectByName('Chin intake housing'));for(const name of ['Left recessed jet intake','Right recessed jet intake'])assert(jet.group.getObjectByName(name).geometry.attributes.position.count>40,'intake has a curved oval profile');
});

test('selecting jet physics preserves motion and survives reset',()=>{
  const model=new FlightModel();model.start();model.setState({...trimForSpeed(35),y:500,onGround:false});
  const fields=['x','y','z','vx','vy','vz','quaternion'],motion=()=>fields.map(field=>model.state[field]);
  const original=motion();model.setAirframe('jet');assert.deepEqual(motion(),original);
  assert.equal(model.mass,5600);model.reset();assert.equal(model.state.airframe,'jet');
  model.setAirframe('cessna');assert(Math.abs(model.mass-725.75)<.01);
});

test('jet handling blends acceleration without teleporting or changing the selected aircraft',()=>{
  const model=new FlightModel({airframe:'jet'});model.start();model.setJetGearPosition(1);
  const fixture={x:12,y:900,z:-300,onGround:false,pitch:.06,alpha:.06,speed:110,
    throttle:.61,engineRPM:2050,elevator:.04,aileron:.045,rudder:-.05};
  model.setState(fixture);
  const snapshot=()=>({motion:['x','y','z','quaternion','vx','vy','vz'].map(key=>model.state[key]),
    accelerations:['fx','fy','fz'].map(key=>model.state.aero[key]/model.mass)});
  const jet=snapshot();
  model.setJetHandling(0);
  const cessna=snapshot();
  model.setJetHandling(.5);
  const middle=snapshot();
  assert.deepEqual(middle.motion,jet.motion);
  assert.equal(model.state.airframe,'jet');
  assert.equal(model.state.gearPosition,1);
  assert.notDeepEqual(cessna.accelerations,jet.accelerations);
  for(const [i,value] of middle.accelerations.entries()){
    assert(Math.abs(value-(cessna.accelerations[i]+jet.accelerations[i])/2)<1e-10);
  }
  model.setAirframe('cessna');model.setState({...fixture,speed:fixture.speed/2});
  for(const [i,value] of snapshot().accelerations.entries())assert(Math.abs(value-cessna.accelerations[i])<1e-10);
  model.setAirframe('jet');model.reset();
  assert.equal(model.jetHandling,.5);
});

test('the Cessna and 50/50 settings take off at their own rotation speeds',()=>{
  for(const mix of [0,.5]){
    const model=new FlightModel({airframe:'jet'});model.setJetHandling(mix);model.start();
    model.setState({throttle:1});
    while(model.state.time<35&&model.state.onGround&&model.state.mode==='playing'){
      const {indicatedAirspeed,rotationKias}=model.state;
      model.update(.01,{pitch:indicatedAirspeed*KNOTS>=rotationKias?1:0});
    }
    assert.equal(model.state.mode,'playing');
    assert.equal(model.state.onGround,false);
    const kias=model.state.indicatedAirspeed*KNOTS;
    assert(kias>=model.state.rotationKias&&kias<model.state.rotationKias+8);
  }
});

test('each jet setting supports its advertised clean level-flight speed near zero trim',()=>{
  const altitude=1000,{sigma}=atmosphere(altitude);
  for(const [mix,kias,pitchDegrees,throttle,rpm] of [
    [0,158.44,2.866,.5885,2247],
    [.5,171.53,3.884,.1996,1451],
    [1,250.23,2.698,.1098,1043]
  ]){
    const model=new FlightModel({airframe:'jet'});model.start();model.setJetHandling(mix);model.setJetGearPosition(1);
    const pitch=pitchDegrees*Math.PI/180,speed=kias/KNOTS/Math.sqrt(sigma);
    model.setState({x:0,y:altitude,z:0,speed,pitch,alpha:pitch,onGround:false,throttle,engineRPM:rpm});
    const {fx,fz,m}=model.state.aero;
    const forward=(fx*Math.cos(pitch)+fz*Math.sin(pitch))/model.mass;
    const vertical=(fx*Math.sin(pitch)-fz*Math.cos(pitch))/model.mass;
    assert(Math.abs(forward)<.05&&Math.abs(vertical-9.80665)<.05,mix+' holds speed and altitude');
    assert(Math.abs(m)<50,mix+' needs minimal elevator trim');
  }
});

test('jet rotates at its fixed takeoff speed without propeller yaw',()=>{
  const model=new FlightModel({airframe:'jet'});model.start();
  model.setState({throttle:1});assert.equal(model.state.aero.n,0);
  const initialMass=model.mass;
  while(model.state.time<25&&model.state.onGround&&model.state.mode==='playing'){
    const {indicatedAirspeed,rotationKias}=model.state;
    model.update(.01,{pitch:indicatedAirspeed*KNOTS>=rotationKias?1:0});
  }
  assert.equal(model.state.mode,'playing');assert.equal(model.state.onGround,false);
  assert.equal(model.mass,initialMass);
  assert.equal(model.state.rotationKias,161);
  assert(model.state.indicatedAirspeed*KNOTS>=161&&model.state.indicatedAirspeed*KNOTS<173);
  assert.equal(model.state.afterburner,true);
});

test('jet needs less trim as airspeed changes and keeps manual pitch authority',()=>{
  const altitude=1000,{rho,sigma}=atmosphere(altitude),mass=5600;
  for(const kias of [200,250,300,450]){
    const speed=kias/KNOTS/Math.sqrt(sigma);
    const alpha=JET.alphaZero+mass*9.80665/(.5*rho*speed**2*JET.area*JET.clAlpha);
    const model=new FlightModel({airframe:'jet'});model.start();model.setJetGearPosition(1);
    model.setState({x:0,y:altitude,z:0,speed,pitch:alpha,alpha,onGround:false,throttle:.23});
    const unassistedCm=.038-.82*Math.sin(alpha);
    assert(Math.abs(model.state.aero.Cm)<.4*Math.abs(unassistedCm),kias+' KIAS needs less trim');
    assert.equal(Math.sign(model.state.aero.Cm),Math.sign(unassistedCm));
    model.update(.1,{pitch:.25});
    assert(model.state.pitchRate>0,'pulling back still raises the nose');
  }
});

test('clean afterburner performance supports level flight above Mach 1.60',()=>{
  const altitude=11000,mach=1.65,mass=5600,{rho}=atmosphere(altitude);
  const speed=mach*Math.sqrt(1.4*287.05*(288.15-.0065*altitude));
  const alpha=JET.alphaZero+mass*9.80665/(.5*rho*JET.area*speed**2*JET.clAlpha);
  const input={u:speed*Math.cos(alpha),v:0,w:speed*Math.sin(alpha),p:0,q:0,r:0,
    elevator:0,aileron:0,rudder:0,flaps:0,altitude,height:1000,mass,gear:1};
  const dry=evaluateJet({...input,throttle:JET.afterburnerDetent});
  const wet=evaluateJet({...input,throttle:1});
  assert(Math.abs(wet.mach-mach)<1e-6);
  assert(dry.prop.thrust<dry.drag);assert(wet.prop.thrust>wet.drag);
});

test('jet supports a 124 KIAS stall reference, unloading, and runway touchdown',()=>{
  const model=new FlightModel({airframe:'jet'});model.start();
  model.setState({flaps:-40});assert(Math.abs(model.state.stallSpeed*KNOTS-124)<1);
  model.setJetGearPosition(1);
  model.setState({x:0,z:0,y:1700,onGround:false,wasAirborne:true,flaps:0,speed:180/KNOTS,pitch:.31,alpha:.31});
  assert.equal(model.state.stalled,true);
  for(let i=0;i<90&&(model.state.stalled||Math.abs(model.state.aero.loadFactor)>.15);i++)model.update(.01,{pitch:-.45});
  assert.equal(model.state.stalled,false);assert(Math.abs(model.state.aero.loadFactor)<=.15);
  for(const gear of [0,1]){
    model.reset();model.start();model.setJetGearPosition(gear);
    const alpha=7.1*Math.PI/180;
    model.setState({x:AIRPORT.x,z:AIRPORT.z+100,y:AIRPORT.elevation+2.4,onGround:false,wasAirborne:true,
      pitch:alpha-3*Math.PI/180,alpha,flaps:-40,flapSetting:-40,speed:165/KNOTS,throttle:.28});
    assert(Math.abs(model.state.aoaUnits-15.8)<.01);model.update(.10,{});
    if(gear===0){assert.equal(model.state.phase,'rollout');assert(model.state.pitch>0);}
    else{assert.equal(model.state.mode,'crashed');assert.match(model.state.reason,/landing gear/);assert.equal(model.state.landingFailure,'gear');}
  }
});

test('jet inhibits flap and gear extension above their respective limits',()=>{
  const model=new FlightModel({airframe:'jet'});model.start();
  model.setState({speed:235/KNOTS,y:100,onGround:false});model.adjustFlaps(1);
  assert.equal(model.state.flapSetting,0);
  model.setState({speed:215/KNOTS,y:100,onGround:false});model.adjustFlaps(1);
  assert.equal(model.state.flapSetting,-15);
  const jet=makeAircraft({livery:'jet'});
  jet.updateGear(3,false,30,0,18,241);assert.equal(jet.gearPosition,1);
  jet.updateGear(3,false,8,-2,21,241);assert.equal(jet.gearPosition,1);
  jet.updateGear(3,false,8,-2,24,239);assert.equal(jet.gearPosition,0);
});

test('jet exhaust grows with speed and fades at idle',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  assert(jet.group.getObjectByName('Purple jet exhaust glow'));assert(jet.group.getObjectByName('Purple jet exhaust illumination'));
  jet.updateEngine(1);assert(jet.group.getObjectByName('Jet engine core').material.emissiveIntensity>3);
  const plume=jet.group.getObjectByName('Purple jet exhaust cone');
  assert.equal(plume.visible,false);
  jet.updateEngine(1,80,1);
  assert.equal(plume.visible,true);
  const moderateLength=plume.scale.z;
  jet.updateEngine(1,180,1);
  assert(plume.scale.z>moderateLength*2);
  assert(plume.scale.z>3.625&&plume.scale.z<=3.75);
  const geometry=plume.children[0].geometry,positions=geometry.attributes.position;
  geometry.computeBoundingBox();
  assert(Math.abs(geometry.boundingBox.min.z)<1e-6);
  assert(Math.abs(geometry.boundingBox.max.z-1)<1e-6);
  for(let i=0;i<positions.count;i++){
    if(positions.getZ(i)>.99)assert(Math.hypot(positions.getX(i),positions.getY(i))<1e-6);
  }
  const fullLength=plume.scale.z,fullOpacity=plume.children[0].material.uniforms.opacity.value;
  jet.updateEngine(0,180,0);
  assert(plume.visible,'the idle cone remains inside the nozzle at high airspeed');
  const nozzle=jet.group.getObjectByName('Jet exhaust nozzle');nozzle.geometry.computeBoundingBox();
  const nozzleExit=nozzle.position.z+nozzle.geometry.boundingBox.max.z;
  assert(plume.position.z+plume.scale.z<nozzleExit,'closing the throttle immediately recesses the entire cone');
  assert(plume.scale.z>0&&plume.scale.z<fullLength*.1);
  const idleMaterial=plume.children[0].material;
  assert(plume.children[0].visible);
  assert(idleMaterial.uniforms.opacity.value>0&&idleMaterial.uniforms.opacity.value<fullOpacity*.1);
  const rightPlume=jet.group.getObjectByName('Right Purple jet exhaust cone');
  assert.equal(rightPlume.visible,plume.visible);
  assert.equal(rightPlume.position.z,plume.position.z);
  jet.updateEngine(1,180,1);
  assert(plume.scale.z>fullLength*.95);
  jet.updateEngine(1,0,1);
  assert.equal(plume.visible,false);
});

test('jet exhaust is visible at a standstill on the runway and grows with power',()=>{
  const jet=makeAircraft({livery:'jet'});
  const plume=jet.group.getObjectByName('Purple jet exhaust cone');
  jet.updateEngine(0,0,1,true);
  assert(plume.visible);
  const idleTip=plume.position.z+plume.scale.z;
  jet.updateEngine(0,0,1,false);
  assert(plume.visible);assert.equal(plume.position.z+plume.scale.z,idleTip);
  const idleLength=plume.scale.z,idleOpacity=plume.children[0].material.uniforms.opacity.value;
  assert(idleOpacity>0);
  jet.updateEngine(1,0,1,true);
  assert(plume.scale.z>idleLength);
  assert(plume.children[0].material.uniforms.opacity.value>idleOpacity);
  jet.updateEngine(1,0,1,false);
  assert.equal(plume.visible,false);
});

test('jet gear retracts under wings and nose folds aft, then extends for landing and restart',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);const deployed=jet.wheels.map(w=>w.getWorldPosition(new THREE.Vector3()));
  const canopy=jet.group.getObjectByName('Jet flush canopy');
  assert(canopy.material.transparent&&canopy.material.userData.exteriorOpacity>.4&&canopy.material.userData.exteriorOpacity<.7);
  assert(jet.group.getObjectByName('Windscreen frame')&&jet.group.getObjectByName('Pilot headrest'));
  for(const wheel of jet.wheels)assert(Math.abs(22.3+new THREE.Box3().setFromObject(wheel).min.y-20.24)<1e-6,'tires sit on top of runway pavement');
  jet.updateGear(9.9,false,30,5,9.9);assert.equal(jet.gearPosition,0,'gear stays down for the first 10 seconds');
  jet.updateGear(.1,false,30,5,10);assert.equal(jet.gearPosition,0,'retraction starts at the 10 second boundary');
  jet.updateGear(.25,false,30,5,10.15);assert(jet.gearPosition>0&&jet.gearPosition<.35,'only the time after the delay counts toward slower retraction');
  for(let i=0;i<30;i++)jet.updateGear(.1,false,30,5,10.25+i*.1);jet.group.updateMatrixWorld(true);assert(jet.gearPosition>.99);
  const nose=jet.wheels[0].getWorldPosition(new THREE.Vector3());assert(nose.y>deployed[0].y+.5&&nose.z>deployed[0].z+.4,'nose gear folds upward and backward');
  for(let i=1;i<3;i++){const point=jet.wheels[i].getWorldPosition(new THREE.Vector3());assert(point.y>deployed[i].y+.7,'main wheels fold up under wings');}
  jet.updateGear(1,false,12,-2,14,240);
  jet.updateGear(1,false,8,-2,15,241);
  jet.updateGear(1,false,8,2,16,240);
  assert.equal(jet.gearPosition,1,'auto extension requires a low descent within the gear speed limit');
  jet.updateGear(3,false,8,-2,17,240);assert(jet.gearPosition<.01,'gear extends on low descent');
  jet.updateGear(2,false,30,5,35);jet.updateGear(0,true);assert.equal(jet.gearPosition,0);jet.group.updateMatrixWorld(true);
  jet.updateGear(9.9,false,30,5,9.9);assert.equal(jet.gearPosition,0,'gear delay applies again after ground contact');
  jet.wheels.forEach((w,i)=>assert(w.getWorldPosition(new THREE.Vector3()).distanceTo(deployed[i])<1e-6));
  assert(jet.group.getObjectByName('Jet engine core').position.z<5.40);assert(jet.group.getObjectByName('Purple jet exhaust glow').position.z<5.5);
});

test('manual jet gear toggle can reverse the automatic cycle',()=>{
  const jet=makeAircraft({livery:'jet'});
  assert.equal(jet.gearControl(true,0,0,0,0).enabled,false);
  jet.toggleGear(false,50,5,2,170);
  jet.updateGear(.2,false,50,5,2.2,170);assert(jet.gearPosition>.3);
  assert.equal(jet.gearControl(false,50,5,2.2,241).enabled,false);
  jet.toggleGear(false,50,5,2.2,170);
  jet.updateGear(2,false,50,5,12,170);assert.equal(jet.gearPosition,0);
  jet.toggleGear(false,50,5,12,170);
  jet.updateGear(3,false,50,5,15,170);assert.equal(jet.gearPosition,1);
  jet.updateGear(2,false,8,-2,17,170);assert.equal(jet.gearPosition,0);
  jet.updateGear(0,true);
  jet.updateGear(9.9,false,50,5,9.9,170);assert.equal(jet.gearPosition,0);
});

test('jet has a short nose probe and open, recessed side intakes',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  const nose=new THREE.Box3().setFromObject(jet.group.getObjectByName('Pointed jet nose'));
  const probe=new THREE.Box3().setFromObject(jet.group.getObjectByName('Jet nose probe'));
  const projection=nose.min.z-probe.min.z;
  assert(projection>.2&&projection<.45);
  const hull=jet.group.getObjectByName('Jet fuselage');
  for(const side of [-1,1]){
    const label=side<0?'Left':'Right';
    const back=jet.group.getObjectByName(label+' recessed jet intake');
    const lip=new THREE.Box3().setFromObject(jet.group.getObjectByName(label+' jet intake lip'));
    assert(back.position.z-lip.max.z>.42);
    assert(jet.group.getObjectByName(label+' jet intake duct'));
    const innerRay=new THREE.Raycaster(new THREE.Vector3(side*.66,-.635,-10),new THREE.Vector3(0,0,1)),outerRay=new THREE.Raycaster(new THREE.Vector3(side*.96,-.635,-10),new THREE.Vector3(0,0,1));
    const inner=innerRay.intersectObjects([hull,back],false),outer=outerRay.intersectObjects([hull,back],false);
    assert(inner.length&&inner[0].object===hull,'fuselage hides the inner part of each intake');assert(outer.length&&outer[0].object===back,'outer half of each intake stays open');
  }
});

test('jet tail fins match the swept trapezoid outline on both sides',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  for(const [index,side]of [[0,-1],[1,1]]){
    const skin=jet.elevators[index].children[0],p=skin.geometry.attributes.position,root=[],tip=[];
    for(let i=0;i<p.count;i++){const v=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(skin.matrixWorld);if(Math.abs(v.x-side*.62)<1e-5)root.push(v.z);if(Math.abs(v.x-side*2.30)<1e-5)tip.push(v.z);}
    assert(root.length&&tip.length);assert(Math.abs(Math.min(...root)-3.35)<1e-5);assert(Math.abs(Math.max(...root)-4.80)<1e-5);
    assert(Math.abs(Math.min(...tip)-4.45)<1e-5);assert(Math.abs(Math.max(...tip)-5.35)<1e-5,'straight outer tip and swept leading/trailing edges');
  }
});

test('jet elevator and dorsal fin leading edges round into their original thickness',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  function section(skin,axis,station,thicknessAxis,center,leading,half){
    const positions=skin.geometry.attributes.position;
    const points=[];
    for(let i=0;i<positions.count;i++){
      const point=new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(skin.matrixWorld);
      if(Math.abs(point[axis]-station)<1e-5)points.push(point);
    }
    const nose=points.filter(point=>Math.abs(point.z-leading)<1e-5);
    assert(nose.length>0);
    assert(nose.every(point=>Math.abs(point[thicknessAxis]-center)<1e-5));
    for(const sign of [-1,1]){
      assert(points.some(point=>point.z>leading+.008&&point.z<leading+.10&&
        sign*(point[thicknessAxis]-center)>half*.25&&sign*(point[thicknessAxis]-center)<half*.96));
      assert(points.some(point=>Math.abs(point[thicknessAxis]-center-sign*half)<1e-5));
    }
  }
  for(const [index,side] of [[0,-1],[1,1]]){
    section(jet.elevators[index].children[0],'x',side*2.30,'y',jet.elevators[index].position.y,4.45,.05);
  }
  const fin=jet.group.getObjectByName('Swept jet fin');
  section(fin,'y',fin.position.y+2.9,'x',0,3.85,.04);
});


test('all jet tires, hubs and struts stow completely inside the fuselage and disappear with closed bays',()=>{
  const jet=makeAircraft({livery:'jet'}),hull=jet.group.getObjectByName('Jet fuselage');
  const doors=jet.group.getObjectsByProperty('name','Nose gear door hinge').concat(
    ['Left main gear door hinge','Right main gear door hinge'].map(name=>jet.group.getObjectByName(name)));
  assert.equal(doors.length,4);
  assert(doors.every(door=>Math.abs(door.rotation.z)>1));
  jet.updateGear(.15,false,100,5,10.15);assert(jet.gearLegs.every(leg=>leg.pivot.visible),'show gear during the folding animation');
  for(let i=0;i<30;i++)jet.updateGear(.1,false,100,5,10.25+i*.1);jet.group.updateMatrixWorld(true);
  assert.equal(jet.gearPosition,1);assert(jet.gearLegs.every(leg=>!leg.pivot.visible),'all three complete assemblies are hidden when bay doors close');
  assert(doors.every(door=>Math.abs(door.rotation.z)<1e-6));
  for(const leg of jet.gearLegs)leg.pivot.traverse(part=>{
    if(!part.isMesh)return;const positions=part.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      const p=new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld);
      const lower=new THREE.Raycaster(new THREE.Vector3(p.x,-5,p.z),new THREE.Vector3(0,1,0)).intersectObject(hull,false)[0];
      const upper=new THREE.Raycaster(new THREE.Vector3(p.x,5,p.z),new THREE.Vector3(0,-1,0)).intersectObject(hull,false)[0];
      assert(lower&&upper&&p.y>lower.point.y-.005&&p.y<upper.point.y+.005,part.name+' fits within the fuselage');
    }
  });
  jet.updateGear(.1,false,8,-2);assert(jet.gearLegs.every(leg=>leg.pivot.visible),'gear becomes visible again as bays open');
  jet.updateGear(0,true);assert.equal(jet.gearPosition,0);assert(jet.gearLegs.every(leg=>leg.pivot.visible));
});

test('both jet nozzles have recessed, centered engine internals and independent petal rims',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  const bounds=['','Right '].map(prefix=>{
    const nozzle=jet.group.getObjectByName(prefix+'Jet exhaust nozzle');
    const petalRing=jet.group.getObjectByName(prefix+'Overlapping exhaust nozzle petals');
    assert.equal(petalRing.children.length,16);
    const center=nozzle.getWorldPosition(new THREE.Vector3()),nozzleBounds=new THREE.Box3().setFromObject(nozzle);
    for(const name of ['Jet exhaust interior','Jet engine core','Jet exhaust centerbody']){
      const part=jet.group.getObjectByName(prefix+name);
      const point=part.getWorldPosition(new THREE.Vector3());
      assert.equal(point.x,center.x);assert.equal(point.y,center.y);
      const box=new THREE.Box3().setFromObject(part);
      assert(box.max.z<nozzleBounds.max.z-.15,'engine internals are recessed behind the lip');
    }
    return nozzleBounds;
  });
  assert(bounds[0].max.x<bounds[1].min.x);
  assert(Math.abs(bounds[0].max.x+bounds[1].min.x)<1e-6);
  for(const [index,side] of ['Left','Right'].entries()){
    const fairing=new THREE.Box3().setFromObject(jet.group.getObjectByName(side+' exhaust fairing'));
    assert(fairing.intersectsBox(bounds[index]));
  }
});

test('jet intake fairings finish one-third of the way along the wing roots and navigation lights sit half recessed',()=>{
  const jet=makeAircraft({livery:'jet'});jet.group.updateMatrixWorld(true);
  for(const side of ['Left','Right']){const housing=jet.group.getObjectByName(side+' side intake housing');assert(Math.abs(new THREE.Box3().setFromObject(housing).max.z+.52)<1e-6);}
  for(const lamp of jet.lights.navigation)assert(Math.abs(lamp.lens.getWorldPosition(new THREE.Vector3()).y+.57)<1e-6,'wing light center meets upper wing skin');
  assert.equal(jet.group.getObjectByName('Flashing red tail beacon'),undefined);
  assert.equal(jet.group.getObjectByName('Steady white tail light'),undefined);
  const core=jet.group.getObjectByName('Jet engine core'),halo=jet.group.getObjectByName('Purple jet exhaust outer halo');
  jet.updateEngine(0);
  const idle=core.material.emissiveIntensity;
  assert(halo.material.opacity<.05);
  jet.updateEngine(1);
  assert(core.material.emissiveIntensity>idle*10);
  assert(halo.material.opacity<.22);
  assert(halo.position.z<5.5,'glow source stays inside the engine');
});
