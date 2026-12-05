import test from 'node:test';
import assert from 'node:assert/strict';
import {C150,liftCurve,groundEffect,propeller,atmosphere,evaluateAerodynamics,trimForSpeed} from './aerodynamics.js';
import {FlightModel,AIRPORT,LANDING_SITES,AIRPORT_APRONS,GROUND_CLEARANCE,terrainHeight,onRunway,airportSurfaceAt,collidesWithObstacle,rotateVector,clamp,wrap} from './flight.js';
import {makeAircraft} from './world.js';
import * as THREE from './vendor/three.module.js';
const D=Math.PI/180;
test('wheel housings enclose the upper tires while leaving the lower tread exposed',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);const fairings=[];a.group.traverse(m=>{if(/wheel fairing/.test(m.name))fairings.push(m);});assert.equal(fairings.length,3);
    for(const wheel of a.wheels){
      const housing=fairings.find(f=>Math.abs(f.position.x-wheel.position.x)<.01&&Math.abs(f.position.z-wheel.position.z)<.1);
      const material=housing.material;housing.material=material.clone();housing.material.side=THREE.DoubleSide;
      const points=wheel.geometry.attributes.position;let upperCount=0,minY=Infinity;
      for(let i=0;i<points.count;i++){
        const p=wheel.localToWorld(new THREE.Vector3().fromBufferAttribute(points,i));minY=Math.min(minY,p.y);
        if(p.y<wheel.position.y-1e-5)continue;upperCount++;
        const hit=new THREE.Raycaster(p,new THREE.Vector3(0,1,0)).intersectObject(housing,false)[0];
        assert(hit&&hit.distance>.015,'upper tire stays inside the opaque housing');
      }
      assert(upperCount>0);assert(minY<new THREE.Box3().setFromObject(housing).min.y-.1,'lower tread remains exposed');housing.material.dispose();housing.material=material;
    }
  }
});
function air(speed=40,patch={}){const m=new FlightModel();m.start();m.setState({...trimForSpeed(speed,{altitude:patch.y??1000,flaps:patch.flaps??0}),x:0,y:1000,z:0,heading:0,...patch});return m;}
function pilot(m,gamma=.06){const s=m.state,t=trimForSpeed(Math.max(25,s.speed),{altitude:s.y,flaps:s.flaps});return{pitch:clamp((t.elevatorTrim-s.elevatorTrim)/C150.elevatorLimit+(t.pitch+gamma-s.pitch)*2-s.q*.8,-1,1),steer:clamp(s.bank*1.8-s.p*.4,-1,1),rudder:clamp(s.beta*2-s.r*.6+t.rudderInput,-1,1)};}
function takeoff(m){for(let i=0;i<5000&&m.state.onGround&&m.state.mode==='playing';i++)m.update(.01,{power:1,pitch:m.state.speed>24?1:0});assert.equal(m.state.mode,'playing');assert.equal(m.state.onGround,false);}
test('reference geometry, gross mass and inertias use consistent SI units',()=>{
  assert(Math.abs(C150.mass-725.75)<.1);assert(Math.abs(C150.span-10.18)<.01);assert(Math.abs(C150.area-14.86)<.01);
  assert(Math.abs(C150.inertia.x-1288)<1);assert(Math.abs(C150.inertia.y-1830)<1);assert(Math.abs(C150.inertia.z-2712)<1);
});
test('lift slope, zero-lift angle, clean peak, and full-flap peak match the requested ranges',()=>{
  assert(Math.abs(liftCurve(C150.alphaZero).cl)<1e-9);assert(Math.abs((liftCurve(6*D).cl-liftCurve(2*D).cl)/(4*D)-5)<.001);
  for(const [f,lo,hi] of [[0,1.45,1.55],[40,1.9,2.1]]){let maximum=-Infinity,angle=0;for(let a=5;a<25;a+=.05){const cl=liftCurve(a*D,f).cl;if(cl>maximum){maximum=cl;angle=a;}}assert(maximum>=lo&&maximum<=hi);if(!f)assert(angle>=14&&angle<=16);}
  for(let a=12;a<19;a+=.05)assert(Math.abs(liftCurve(a*D).cl-liftCurve((a+.05)*D).cl)<.02,'rounded peak has no discontinuity');
});
test('post-stall drag rises and aileron authority degrades progressively with AoA',()=>{
  const a=evaluateAerodynamics({u:35*Math.cos(8*D),w:35*Math.sin(8*D),aileron:.2}),b=evaluateAerodynamics({u:35*Math.cos(23*D),w:35*Math.sin(23*D),aileron:.2});
  assert(b.CD>a.CD+.1);assert(b.CL<a.CL+.5);assert(b.rollAuthority<a.rollAuthority*.4);assert(b.separation>.9);
});
test('drag polar and ground-effect formula reduce induced drag close to the surface',()=>{
  const high=evaluateAerodynamics({u:35,w:4,height:1000}),low=evaluateAerodynamics({u:35,w:4,height:.5});
  const AR=C150.span*C150.span/C150.area;assert(Math.abs(high.inducedDragCoefficient-high.CL*high.CL/(Math.PI*AR*.75))<1e-5);
  assert.equal(groundEffect(0),0);assert(low.inducedDragCoefficient<high.inducedDragCoefficient*.6);assert(low.drag<high.drag);assert.equal(low.lift,high.lift);
});
test('flaps add lift, substantial drag, and a nose-up moment',()=>{
  const clean=evaluateAerodynamics({u:35,w:2}),flaps=evaluateAerodynamics({u:35,w:2,flaps:-40});
  assert(flaps.lift>clean.lift);assert(flaps.drag>clean.drag*2);assert(flaps.m>clean.m);assert(flaps.stallSpeed<clean.stallSpeed);
});
test('100 hp propeller has 350-400 lbf static thrust and loses thrust with speed and density',()=>{
  const staticT=propeller(1,0).thrust;assert(staticT/4.44822>350&&staticT/4.44822<400);assert(Math.abs(propeller(1,0).power-74570)<1);
  assert(propeller(1,45).thrust<propeller(1,20).thrust);assert(propeller(1,45,atmosphere(2500).rho).thrust<propeller(1,45).thrust);assert.equal(propeller(0,30).thrust,0);
});
test('stability derivatives provide pitch/roll/yaw damping, dihedral and weathercock stability',()=>{
  const base={u:40,w:2},neutral=evaluateAerodynamics(base),q=evaluateAerodynamics({...base,q:.4}),p=evaluateAerodynamics({...base,p:.4}),r=evaluateAerodynamics({...base,r:.4}),slip=evaluateAerodynamics({...base,v:4});
  assert(q.m<neutral.m);assert(p.l<neutral.l);assert(r.n<neutral.n);assert(slip.l<neutral.l);assert(slip.n>neutral.n);
});
test('ailerons produce adverse yaw; high-power high-AoA propulsion produces left yaw',()=>{
  const neutral=evaluateAerodynamics({u:30,w:3}),roll=evaluateAerodynamics({u:30,w:3,aileron:.2}),power=evaluateAerodynamics({u:25,w:4,throttle:1,rpm:2600});
  assert(roll.l>neutral.l);assert(roll.n<neutral.n);assert(power.n<0);assert(evaluateAerodynamics({u:25,w:4,throttle:1,rpm:2600,rudder:.1}).n>power.n);
});
test('uncoordinated stalls generate asymmetric wing-drop moments',()=>{
  const a=evaluateAerodynamics({u:25,w:12,v:3,r:.2}),b=evaluateAerodynamics({u:25,w:12,v:-3,r:-.2});assert(a.separation>.9);assert(a.l>0);assert(b.l<0);
});
test('trimmed cruise stays near its speed and altitude without attitude clamps',()=>{
  const trim=trimForSpeed(40),m=air(40,{...trim,y:500});for(let i=0;i<2400;i++)m.update(1/120,{steer:trim.aileronInput,rudder:trim.rudderInput});
  assert.equal(m.state.mode,'playing');assert(Math.abs(m.state.y-500)<15);assert(Math.abs(m.state.speed-40)<3);assert(Math.abs(m.state.q)<.1);assert.equal(m.state.stalled,false);
});
test('small inertias produce an immediate physical response to an aileron input',()=>{
  const m=air(40,{aileron:C150.aileronLimit});m.update(.05,{steer:1});assert(m.state.p>.1);assert(m.state.bank<0);
});
test('quaternions stay normalized through complete rolls and arbitrary attitudes',()=>{
  const m=air(55,{y:4000});for(let i=0;i<1500&&m.state.mode==='playing';i++)m.update(.01,{steer:1});
  assert.equal(m.state.mode,'playing');assert(m.state.rollTravel>Math.PI*2);assert(Math.abs(Math.hypot(...m.state.quaternion)-1)<1e-10);
  m.setState({pitch:2.4,bank:4.2,heading:2.9,speed:45,onGround:false});const forward=rotateVector(m.state.quaternion,[0,0,-1]);assert(forward.every(Number.isFinite));
});
test('stall is determined by AoA, even at high airspeed, and reducing AoA recovers lift',()=>{
  const m=air(40,{alpha:25*D,pitch:25*D,throttle:0,y:1500});assert(m.state.speed>m.state.stallSpeed*1.5);assert.equal(m.state.stalled,true);
  for(let i=0;i<100;i++)m.update(.01,{pitch:-.3});assert(m.state.alpha<20*D);
  m.state.throttle=1;for(let i=0;i<1400&&m.state.mode==='playing';i++)m.update(.01,pilot(m,0));
  assert.equal(m.state.mode,'playing');assert.equal(m.state.stalled,false);assert(m.state.speed>m.state.stallSpeed);
});
test('wind gusts change sideslip and aerodynamic forces instead of moving attitude directly',()=>{
  const m=air(40),heading=m.state.heading;m.setWind(8,0,0);m.update(.01);assert(m.state.beta<-.1);assert(m.state.aero.n<0);assert(Math.abs(m.state.heading-heading)<.01);
});
test('integration is consistent across rendering frame rates',()=>{
  const a=air(40),b=air(40);for(let i=0;i<300;i++)a.update(1/30);for(let i=0;i<600;i++)b.update(1/60);
  assert(Math.hypot(a.state.x-b.state.x,a.state.y-b.state.y,a.state.z-b.state.z)<.1);assert(Math.abs(a.state.speed-b.state.speed)<.01);
});
test('runway takeoff and a controlled climb clear the airport',()=>{
  const m=new FlightModel();m.start();takeoff(m);assert(m.state.speed>22&&m.state.speed<33);
  for(let i=0;i<3000&&m.state.mode==='playing';i++)m.update(.01,pilot(m,.06));assert.equal(m.state.mode,'playing');assert(m.state.y>AIRPORT.elevation+45);assert.equal(m.state.stalled,false);
});
test('all landing sites support a trimmed approach, touchdown, braking and continued taxi',()=>{
  for(const a of LANDING_SITES)for(const heading of [0,Math.PI]){
    for(const offset of [-a.length/2,0,a.length/2])assert.equal(terrainHeight(a.x,a.z+offset),a.elevation);
    const trim=trimForSpeed(29,{flaps:-30,altitude:a.elevation+4,height:2}),m=new FlightModel();m.start();m.setState({...trim,x:a.x,z:a.z+(heading===0?300:-300),y:a.elevation+4,heading,pitch:trim.pitch-.06,alpha:trim.alpha,flaps:-30,flapSetting:-30});
    for(let i=0;i<2500&&m.state.mode==='playing';i++)m.update(.02,{brake:m.state.onGround});
    assert.equal(m.state.mode,'playing');assert.equal(m.state.onGround,true);assert.equal(m.state.phase,'taxi');assert.equal(m.state.landingAirport,a.id);assert.equal(m.state.groundSpeed,0);
  }
});
test('unsafe landings still crash',()=>{
  for(const [x,speed] of [[100,29],[-300,48]]){const m=air(speed,{x,z:550,y:terrainHeight(x,550)+GROUND_CLEARANCE+1,pitch:-.08,alpha:0,verticalSpeed:-3,throttle:0});for(let i=0;i<100&&m.state.mode==='playing';i++)m.update(.01);assert.equal(m.state.mode,'crashed');}
});
test('brakes stop taxi motion, ground steering can turn around, and another takeoff is possible',()=>{
  for(const apron of AIRPORT_APRONS){const a=apron.airport,m=new FlightModel();m.start();m.setState({x:apron.x,y:a.elevation+GROUND_CLEARANCE,z:apron.z,onGround:true,landingAirport:a.id,phase:'taxi',heading:0,speed:4,throttle:.12});
    assert.equal(airportSurfaceAt(m.state.x,m.state.z),a);let turned=0;for(let i=0;i<500;i++){const before=m.state.heading;m.update(.01,{steer:1});turned+=wrap(m.state.heading-before);}assert(turned>Math.PI);m.state.throttle=0;for(let i=0;i<300;i++)m.update(.01,{brake:true});assert.equal(m.state.groundSpeed,0);assert.equal(m.state.mode,'playing');
    m.setState({x:a.x,z:a.z+a.length/2-100,y:a.elevation+GROUND_CLEARANCE,onGround:true,heading:0,pitch:0,speed:0,throttle:0});takeoff(m);
  }
});
test('flap detents end at 40 degrees and paused state remains unchanged',()=>{
  const m=new FlightModel();m.start();for(const angle of [-15,-30,-40,-40]){m.adjustFlaps(1);assert.equal(m.state.flapSetting,angle);}for(const angle of [-30,-15,0,0]){m.adjustFlaps(-1);assert.equal(m.state.flapSetting,angle);}
  m.state.paused=true;const before=structuredClone(m.state);m.update(1,{pitch:1,power:1,rudder:1});m.adjustFlaps(1);assert.deepEqual(m.state,before);
});
test('bridge deck and pillars remain solid but the space underneath is open',()=>{
  const deck={x:0,z:0,w:360,d:18,bottom:30.5,top:33.5},pillar={x:0,z:0,w:5,d:13,bottom:12.5,top:31.5};
  assert(!collidesWithObstacle({x:60,y:25,z:0},deck));assert(collidesWithObstacle({x:60,y:31,z:0},deck));assert(collidesWithObstacle({x:0,y:25,z:0},pillar));assert(!collidesWithObstacle({x:60,y:25,z:0},pillar));
});
test('control surfaces are separately hinged and move in the correct directions',()=>{
  const a=makeAircraft();assert.equal(a.flaps.length,2);assert.equal(a.ailerons.length,2);assert.equal(a.elevators.length,2);assert(a.rudder);
  for(const wing of a.ailerons)wing.rotation.x=wing.userData.side<0?.15:-.2;
  for(const elevator of a.elevators)elevator.rotation.x=-.2;
  for(const flap of a.flaps)flap.rotation.x=40*D;a.rudder.quaternion.setFromAxisAngle(a.rudderAxis,.2);a.group.updateMatrixWorld(true);
  for(const wing of a.ailerons){const side=wing.userData.side,tip=wing.localToWorld(a.group.position.clone().set(side*4,0,.3));assert(side<0?tip.y<wing.position.y:tip.y>wing.position.y);}
  for(const e of a.elevators)assert(e.localToWorld(a.group.position.clone().set(1,0,.3)).y>e.position.y);
  assert(a.rudder.localToWorld(a.group.position.clone().set(0,.5,.2)).x>0);
});
test('polished aircraft keeps panel seams and textured skin without modeled rivets',()=>{
  const a=makeAircraft({livery:'silver-red'}),classic=makeAircraft();a.group.traverse(part=>assert(!part.isInstancedMesh,'no modeled rivet batches'));assert(a.group.getObjectByName('Tapered fuselage').material.map);assert(a.group.getObjectByName('Metal panel seams'));assert.equal(classic.group.getObjectByName('Tapered fuselage').material.color.getHex(),0xf0dfb8);
  const body=a.group.getObjectByName('Tapered fuselage');assert(body.material.metalness>.8);assert.equal(body.geometry.attributes.uv.count,body.geometry.attributes.position.count);
  for(const name of ['Continuous front windshield','Right rear side window'])assert.equal(a.group.getObjectByName(name).material.color.getHex(),0x123c2b);
  assert.equal(a.wheels.length,3);assert.equal(a.propeller.children.filter(m=>m.name==='Propeller blade').length,2);assert.equal(a.propeller.children.filter(m=>m.name==='Propeller tip').length,0);a.group.updateMatrixWorld(true);
  for(const wheel of a.wheels){const p=wheel.geometry.attributes.position;let bottom=Infinity;for(let i=0;i<p.count;i++)bottom=Math.min(bottom,a.group.position.clone().fromBufferAttribute(p,i).applyMatrix4(wheel.matrixWorld).y);assert(GROUND_CLEARANCE+bottom>.24&&GROUND_CLEARANCE+bottom<.36);}
  a.group.traverse(o=>{if(o.isMesh)assert(o.geometry.attributes.position.array.every(Number.isFinite));});
});

test('stall warning uses flap-dependent AoA with hysteresis, independent of speed',()=>{
  for(const flaps of [0,-15,-30,-40]){
    const critical=liftCurve(0,flaps).criticalAlpha;
    for(const speed of [25,60]){
      const m=air(speed,{flaps,alpha:critical-5*D});assert.equal(m.state.stallWarning,false);
      m.setState({alpha:critical-2.5*D});assert.equal(m.state.stalled,false);assert.equal(m.state.stallWarning,true);
      m.setState({alpha:critical-3.5*D});assert.equal(m.state.stallWarning,true);
      m.setState({alpha:critical-4.5*D});assert.equal(m.state.stallWarning,false);
      m.setState({alpha:critical+5*D});assert.equal(m.state.stalled,true);assert.equal(m.state.stallWarning,true);
      m.setState({onGround:true,alpha:0});assert.equal(m.state.stallWarning,false);
      m.reset();assert.equal(m.state.stallWarning,false);
    }
  }
  const negative=air(60,{alpha:-25*D});assert.equal(negative.state.stallWarning,true);
});

test('moving controls have plain silver skin and fixed airframe keeps the supplied pattern',()=>{
  const a=makeAircraft({livery:'silver-red'});
  for(const control of [...a.flaps,...a.ailerons,...a.elevators,a.rudder]){
    let plain=0;control.traverse(part=>{if(part.isMesh&&!part.userData.rudderMarking){if(part.material.name==='Plain silver control surfaces'){assert.equal(part.material.map,null);plain++;}else if(part.material.map)assert.equal(part.material.userData.paintOpacity,.8);}});
    assert(plain>0,control.name+' has plain silver skin');
  }
  for(const name of ['Tapered fuselage','Tapered high wing','Swept vertical tail','Main wheel fairing'])assert(a.group.getObjectByName(name).material.map,name+' retains pattern');
});
test('red wingtips meet the main wing without overlapping painted skins',()=>{
  const a=makeAircraft({livery:'silver-red'}),wing=a.group.getObjectByName('Tapered high wing');a.group.updateMatrixWorld(true);
  const p=wing.geometry.attributes.position;for(let i=0;i<p.count;i++)assert(Math.abs(p.getX(i))<=5.98001);
  for(const side of [-1,1]){
    const tip=a.group.getObjectByName((side<0?'Left':'Right')+' red wingtip'),pos=tip.geometry.attributes.position;
    for(let i=0;i<pos.count;i++)assert(side*pos.getX(i)>=5.97999);
    for(const [x,expected] of [[5.97,wing],[5.99,tip],[6.12,tip]])for(const direction of [-1,1]){
      const hits=new THREE.Raycaster(new THREE.Vector3(...a.reference.wingPoint([side*x,direction<0?3:0,-.15])),new THREE.Vector3(0,direction,0)).intersectObjects([wing,tip],false);
      assert(hits.length>0);assert(hits.every(hit=>hit.object===expected));
    }
  }
});

test('tail and rudder paint meet without overlapping skins from either side, including rudder deflection',()=>{
  const a=makeAircraft({livery:'silver-red'});
  for(const angle of [0,-.3,.3]){
    a.rudder.quaternion.setFromAxisAngle(a.rudderAxis,angle);a.group.updateMatrixWorld(true);
    for(const [bodyName,capName,z,parent] of [['Swept vertical tail','Red vertical tail tip',3.9,a.group],['Plain rudder skin','Red rudder tip',4.32,a.rudder]]){
      const body=a.group.getObjectByName(bodyName),cap=a.group.getObjectByName(capName);
      for(const [y,expected] of [[1.85,body],[1.97,cap]])for(const side of [-1,1]){
        const origin=new THREE.Vector3(...a.reference.finPoint([side*2,y,z]));if(parent===a.rudder)origin.sub(parent.position);parent.localToWorld(origin);
        const direction=new THREE.Vector3(-side,0,0).transformDirection(parent.matrixWorld);
        const hits=new THREE.Raycaster(origin,direction).intersectObjects([body,cap],false);
        assert(hits.length>0,expected.name+' is continuous');assert(hits.every(hit=>hit.object===expected),'only one painted skin occupies each face');
      }
    }
  }
});

test('visual airframe proportions match the supplied orthographic reference',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const bounds=name=>new THREE.Box3().setFromObject(a.group.getObjectByName(name));
  const wing=bounds('Tapered high wing').union(bounds('Left red wingtip')).union(bounds('Right red wingtip'));
  const tail=bounds('Horizontal stabilizer'),full=new THREE.Box3().setFromObject(a.group),body=bounds('Tapered fuselage');
  const span=wing.max.x-wing.min.x;
  assert(Math.abs(span-12.48)<.01);
  assert((tail.max.x-tail.min.x)/span>.29&&(tail.max.x-tail.min.x)/span<.31);
  assert((full.max.z-full.min.z)/span>.64&&(full.max.z-full.min.z)/span<.69);
  assert((body.max.x-body.min.x)/span>.10&&(body.max.x-body.min.x)/span<.112);
  assert(wing.min.z< -1.95&&wing.min.z> -2.01);
  const finTip=bounds('Red vertical tail tip').union(bounds('Red rudder tip'));
  assert(finTip.max.y-wing.max.y>1&&finTip.max.y-wing.max.y<1.15);
  for(const wheel of a.wheels){const size=new THREE.Box3().setFromObject(wheel).getSize(new THREE.Vector3());assert(size.y>.37&&size.y<.49);}
  assert.deepEqual(a.group.getObjectByName('Tapered fuselage').material.map.repeat.toArray(),[8,5]);
});

test('front glazing is continuous and side windows are compact',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  assert(!a.group.getObjectByName('Left front windshield'));assert(!a.group.getObjectByName('Right front windshield'));
  const windshield=a.group.getObjectByName('Continuous front windshield'),bounds=new THREE.Box3().setFromObject(windshield);
  assert(bounds.min.x< -.59&&bounds.max.x>.59);
  const points=windshield.geometry.attributes.position;assert(Array.from({length:points.count},(_,i)=>points.getX(i)).some(x=>Math.abs(x)<1e-6));
  for(const side of ['Left','Right']){
    const front=new THREE.Box3().setFromObject(a.group.getObjectByName(side+' front side window'));
    const rear=new THREE.Box3().setFromObject(a.group.getObjectByName(side+' rear side window'));
    assert(front.max.z-front.min.z<.95);assert(rear.max.z-rear.min.z<.51);
    assert(rear.min.z-front.max.z>.2);
  }
});

test('rear window follows the outlined flat bottom and rounded aft corner',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  for(const side of ['Left','Right']){
    const rear=a.group.getObjectByName(side+' rear side window'),positions=rear.geometry.attributes.position;
    const point=i=>rear.localToWorld(new THREE.Vector3().fromBufferAttribute(positions,i));
    const lowerFront=point(0),lowerMiddle=point(20*7),lowerRear=point(40*7),upperFront=point(6),upperRear=point(40*7+6);
    assert(Math.abs(lowerFront.y-lowerMiddle.y)<.003);
    assert(Math.abs(lowerRear.y-lowerFront.y-.12)<.003);
    assert(Math.abs(upperFront.y-upperRear.y-.06)<.003);
    assert(upperRear.y-lowerRear.y>.25);
  }
});

test('every glazed window has a narrow solid bezel',()=>{
  const a=makeAircraft({livery:'silver-red'}),glass=[],bezels=[];
  a.group.traverse(part=>{if(part.userData.glazing)glass.push(part);if(part.userData.windowBezel)bezels.push(part);});
  assert.equal(glass.length,5);assert.equal(bezels.length,5);
  for(const window of glass){const bezel=a.group.getObjectByName(window.name+' bezel');assert(bezel&&bezel.isMesh);assert.equal(bezel.material.transparent,false);assert.equal(bezel.material.opacity,1);assert.equal(bezel.geometry.parameters.radius,.013);assert.equal(bezel.castShadow,false);}
});

test('tail has a level upper edge and the rudder carries ribs and an ID on both sides',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const fixed=new THREE.Box3().setFromObject(a.group.getObjectByName('Red vertical tail tip')),moving=new THREE.Box3().setFromObject(a.group.getObjectByName('Red rudder tip'));
  assert(Math.abs(fixed.max.y-moving.max.y)<.001);
  assert.equal(a.registration,'MN89563');const decals=a.rudder.children.filter(p=>p.userData.rudderMarking);assert.equal(decals.length,2);
  for(const decal of decals){assert(decal.geometry.attributes.position.count>0);assert.equal(decal.userData.registration,a.registration);assert.equal(decal.parent,a.rudder);assert(decal.material.map);assert(decal.material.isMeshStandardMaterial,'tail lettering uses lit paint');assert.equal(decal.material.emissive.getHex(),0);assert(decal.receiveShadow);}
});

test('drawn tail outline has a forward root fillet and a broad rudder below and aft of the stabilizer',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const fin=new THREE.Box3().setFromObject(a.group.getObjectByName('Swept vertical tail'));
  const rudder=new THREE.Box3().setFromObject(a.rudder),stabilizer=new THREE.Box3().setFromObject(a.group.getObjectByName('Horizontal stabilizer'));
  const elevators=new THREE.Box3();for(const elevator of a.elevators)elevators.union(new THREE.Box3().setFromObject(elevator));
  assert(fin.min.z<2.45);
  assert(rudder.max.z>elevators.max.z+.20);
  assert(rudder.min.y<stabilizer.min.y-.35);
  assert(a.rudderAxis.distanceTo(new THREE.Vector3(0,1,0))<1e-6);
  assert.equal(a.registration,'MN89563');
});

test('window bezels join to the fuselage with textured metal surrounds',()=>{
  const a=makeAircraft({livery:'silver-red'}),surrounds=[];a.group.traverse(p=>{if(p.userData.windowSurround)surrounds.push(p);});
  assert.equal(surrounds.length,5);
  for(const surround of surrounds){assert(surround.material.map);assert.equal(surround.material.side,THREE.DoubleSide);assert(surround.geometry.index.count>0);assert(surround.geometry.attributes.position.array.every(Number.isFinite));assert(surround.geometry.attributes.uv.array.every(Number.isFinite));}
});

test('continuous nose cooling opening extends behind the propeller with a recessed back wall',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);const front=a.group.getObjectByName('Cowling front face');assert(front);const expectedHeight=(-.51+a.bodyPoint([0,.035,-3.4])[1])/2;assert(Math.abs(a.propeller.position.y-expectedHeight)<1e-6,'hub is at the midpoint of the previous hub and inlet heights');const noseZero=a.bodyPoint([0,0,-3.4])[1],sourceY=(expectedHeight-noseZero)/(a.bodyPoint([0,1,-3.4])[1]-noseZero);
  for(const x of [-.272,-.10,0,.10,.272]){
    const point=new THREE.Vector3(...a.bodyPoint([x,sourceY,-3.4])),ray=new THREE.Raycaster(new THREE.Vector3(point.x,point.y,-5),new THREE.Vector3(0,0,1));
    assert.equal(ray.intersectObject(front,false).length,0,'the nose skin is open at the cooling inlet');
    const back=a.group.getObjectByName('Cooling intake back wall'),hits=ray.intersectObject(back,false);assert(hits.length>0);assert(hits[0].point.z> -3.29,'the dark rear wall is inside the cowling');
    const intake=a.group.getObjectByName('Continuous cooling intake');assert(intake.getObjectByName('Metal intake lip'));assert(intake.getObjectByName('Recessed intake walls'));
  }
});

test('tailcone supports the stabilizer and stops ahead of the unchanged moving rudder',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const body=a.group.getObjectByName('Tapered fuselage'),bounds=new THREE.Box3().setFromObject(body);
  const neutralRudder=new THREE.Box3().setFromObject(a.rudder);
  assert(neutralRudder.min.z-bounds.max.z<.06,'fuselage ends just ahead of the straight rudder edge');
  assert(Math.abs(neutralRudder.min.z-a.rudder.position.z)<1e-5,'rudder front edge stays on its vertical hinge');
  for(const angle of [-.5,0,.5]){
    a.rudder.setRotationFromAxisAngle(a.rudderAxis,angle);a.group.updateMatrixWorld(true);
    const rudder=new THREE.Box3().setFromObject(a.rudder);
    assert(bounds.max.z<rudder.min.z-.02,'tailcone clears rudder throughout its travel');
  }
  for(const z of [3.5,3.6,3.7]){
    const ray=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0));
    const hits=ray.intersectObject(body,false);assert(hits.length,'continuous upper tailcone');
    assert(hits[0].point.y>=-.37,'tailcone meets the underside of the stabilizer');
  }
});

test('lower rear fuselage follows a straight rising keel behind the main wheels',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const body=a.group.getObjectByName('Tapered fuselage');
  for(const z of [-.6,-.2,.5,1.5,2.5,3.5,3.7]){
    const ray=new THREE.Raycaster(new THREE.Vector3(0,-3,z),new THREE.Vector3(0,1,0));
    const hit=ray.intersectObject(body,false)[0];assert(hit);
    const expected=-1.5128125+(z+.65)/5.25*.7428125;
    assert(Math.abs(hit.point.y-expected)<1e-5,'straight lower silhouette at '+z);
  }
});

test('spinner widest section is flush with the cowling while propeller blades stay in place',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const spinner=a.group.getObjectByName('Recessed propeller spinner'),center=spinner.getWorldPosition(new THREE.Vector3());
  assert(Math.abs(center.z+3.4)<1e-6,'spinner equator matches cowling front');
  assert(Math.abs(a.propeller.position.z+3.52)<1e-6,'propeller plane stays fixed');
  for(const blade of a.propeller.children.filter(p=>p.name==='Propeller blade'))assert(Math.abs(blade.getWorldPosition(new THREE.Vector3()).z+3.52)<1e-6);
});

test('front paint stays outside the finished fuselage facets',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const body=a.group.getObjectByName('Tapered fuselage'),hood=a.group.getObjectByName('Red painted hood');
  for(const z of [-3.25,-3.1,-2.95,-2.8]){
    const ray=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0));
    const skin=ray.intersectObject(body,false)[0],paint=ray.intersectObject(hood,false)[0];assert(skin&&paint);
    assert(paint.distance<skin.distance-.001,'hood paint is above the gray skin');
  }
  const stripes=[];a.group.traverse(p=>{if(p.name==='Swept red side stripe')stripes.push(p);});
  for(const stripe of stripes)for(const [z,y] of [[-3.05,-.50],[-2.9,-.53],[-2.7,-.56],[-2,-.64]]){
    const center=new THREE.Box3().setFromObject(stripe).getCenter(new THREE.Vector3()),side=Math.sign(center.x),ray=new THREE.Raycaster(new THREE.Vector3(side*3,y,z),new THREE.Vector3(-side,0,0));
    const skin=ray.intersectObject(body,false)[0],paint=ray.intersectObject(stripe,false)[0];assert(skin&&paint);
    assert(paint.distance<skin.distance-.0005,'side paint clears the gray skin');
  }
});

test('elevators move without pitching the parked or taxiing aircraft',()=>{
  for(const speed of [0,8])for(const pitch of [-1,1]){
    const m=new FlightModel();m.start();m.setState({speed,onGround:true,pitch:0,throttle:0});
    for(let i=0;i<150;i++)m.update(.01,{pitch,trim:pitch});
    assert(m.state.onGround);assert(Math.abs(m.state.pitch)<1e-10);assert(Math.abs(m.state.pitchRate)<1e-10);
    assert(Math.sign(m.state.elevator)===pitch,'elevator surface still responds on the ground');
  }
});

test('wing navigation and white tail lights stay steady while the red beacon flashes',()=>{
  const a=makeAircraft({livery:'silver-red'}),{steady,navigation,beacon}=a.lights;
  assert.equal(steady.length,1);assert.equal(navigation.length,2);
  const white=a.group.getObjectByName('Steady white tail light');assert.equal(white.parent,a.group);
  const bodyBounds=new THREE.Box3().setFromObject(a.group.getObjectByName('Tapered fuselage'));
  assert(Math.abs(white.position.z-bodyBounds.max.z-.011)<1e-6,'60% of the rear lens diameter is exposed');
  assert.equal(white.geometry.parameters.radius,.055);assert.equal(white.getObjectByName('Steady white tail light glow').scale.x,navigation[0].glow.scale.x);
  assert.equal(beacon.lens.geometry.parameters.radius,.055);assert.equal(beacon.glow.scale.x,navigation[0].glow.scale.x);
  for(const light of navigation){assert(Math.abs(Math.abs(light.lens.position.x)-6.1492)<1e-6,'wing lights sit two inches farther inboard');assert(Math.abs(light.lens.position.x)+.055<6.24,'lens stays inside the wingtip edge');assert(Math.abs(light.lens.position.y-.301)<1e-6,'60% of wingtip lens diameter sits above wing skin');}
  assert.equal(beacon.lens.material.color.getHex(),0xff2018);assert.equal(beacon.glow.material.color.getHex(),0xff0000);assert.equal(beacon.light.color.getHex(),0xff0000);assert.equal(beacon.light.intensity,.08);
  for(let i=0;i<30;i++){
    a.updateLights(.1);
    const expected=((i+1)%10)<2;
    if((i+1)%10!==0)assert.equal(beacon.light.intensity>0,expected,'single short beacon flash per second');
    for(const lamp of navigation){assert.equal(lamp.light.intensity,.08);assert(lamp.glow.visible);assert.equal(lamp.lens.material.color.getHex(),lamp.onColor);assert.equal(lamp.light.color.getHex(),lamp.lens.position.x<0?0xff0000:0x00ff00);}
    for(const p of steady){assert(p.lens.material.isMeshBasicMaterial);assert(p.glow.visible);assert.equal(p.light.intensity,p.lens===white?.08:1.2);}
  }
  assert(Math.abs(beacon.lens.position.y-a.reference.finPoint([0,2.06,3.86])[1]-.011)<1e-6,'60% of beacon lens diameter is exposed');assert(beacon.lens.position.z<3.7);
});

test('both aircraft have a curved wing leading edge with the existing span and thickness',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);const wing=a.group.getObjectByName('Tapered high wing');
    const hit=y=>new THREE.Raycaster(new THREE.Vector3(...a.reference.wingPoint([2,y,-5])),new THREE.Vector3(0,0,1)).intersectObject(wing,false)[0];
    const middle=hit(1.34),upper=hit(1.405),lower=hit(1.275);assert(middle&&upper&&lower);
    assert(upper.point.z>middle.point.z+.035&&lower.point.z>middle.point.z+.035,'nose curves aft toward the upper and lower skins');
    const bounds=new THREE.Box3().setFromObject(wing);assert(Math.abs(bounds.max.y-bounds.min.y-.14)<1e-6);
    for(const name of ['Tapered high wing','Left red wingtip','Right red wingtip']){
      const part=a.group.getObjectByName(name);assert(part.userData.roundedLeadingEdge);assert(part.geometry.attributes.position.array.every(Number.isFinite));
    }
  }
});

test('Cessna wingtip outlines stay square from above with flat outer end faces',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);
    for(const side of [-1,1]){
      const tip=a.group.getObjectByName((side<0?'Left':'Right')+' red wingtip'),positions=tip.geometry.attributes.position,normals=tip.geometry.attributes.normal,points=[];
      for(let i=0;i<positions.count;i++){const p=new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(tip.matrixWorld);if(Math.abs(p.x-side*6.24)<1e-5)points.push(p);}
      const bounds=new THREE.Box3().setFromObject(tip);assert(points.length>0);
      assert(Math.abs(Math.min(...points.map(p=>p.z))-bounds.min.z)<1e-5);assert(Math.abs(Math.max(...points.map(p=>p.z))-bounds.max.z)<1e-5,'outer edge reaches both square corners');
      assert(Array.from({length:normals.count},(_,i)=>normals.getX(i)).some(x=>Math.abs(x)> .999),'outer cap is a flat spanwise end face');
    }
  }
});
