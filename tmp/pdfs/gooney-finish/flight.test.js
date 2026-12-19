import test from 'node:test';
import assert from 'node:assert/strict';
import {C150,liftCurve,groundEffect,propeller,atmosphere,evaluateAerodynamics,trimForSpeed} from './aerodynamics.js';
import {FlightModel,AIRPORT,LANDING_SITES,AIRPORT_APRONS,CLOUDREST_CROSS_RUNWAY,CLOUDREST_TAXIWAYS,FIR_HOLLOW_AVENUE,GROUND_CLEARANCE,VALLEY_BOUNDS,VALLEY_EDGE_MESSAGE,terrainHeight,onRunway,onTakeoffSurface,runwayAt,runwayPoint,airportSurfaceAt,collidesWithObstacle,rotateVector,clamp,wrap} from './flight.js';
import {makeAircraft} from './world.js';
import {makeMax8Aircraft} from './max8-aircraft.js';
import {PAPI_THRESHOLD_INSET} from './airport-lighting.js';
import {WINDSHIELD_COLUMNS} from './rear-window-shape.js';
import * as THREE from './vendor/three.module.js';
const D=Math.PI/180;
test('MAX 8 fore flap noses stay beneath the fixed wing skin throughout deployment',()=>{
  const aircraft=makeMax8Aircraft();
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const point=new THREE.Vector3();
  const panels=aircraft.flaps.map(flap=>({
    fore:flap.getObjectByName(flap.name+' fore section'),
    skin:flap.parent.getObjectByName(flap.name.replace(/^(Left|Right) /,'$1 wing ahead of ')),
  }));

  for(const angle of [0,5,10,15,20,25,28,30,32,34,36,40]){
    const surfaces={trailingEdge:angle,slatDeployment:0,krueger:0};
    aircraft.updateFlapTracks(angle*D,{left:surfaces,right:surfaces});
    aircraft.group.updateMatrixWorld(true);
    for(const {fore,skin} of panels){
      const vertices=fore.geometry.attributes.position;
      let overlapSamples=0;
      for(let row=0;row<vertices.count;row+=65){
        for(let chord=0;chord<=21;chord+=3){
          point.fromBufferAttribute(vertices,row+chord).applyMatrix4(fore.matrixWorld);
          ray.ray.origin.set(point.x,8,point.z);
          const hit=ray.intersectObject(skin,false)[0];
          if(!hit)continue;
          overlapSamples++;
          assert(hit.point.y-point.y>.012,fore.name+' clips the upper wing at '+angle+' degrees');
        }
      }
      assert(overlapSamples>0,fore.name+' must stay under the fixed wing lip');
    }
  }
});
test('wheel housings enclose the upper tires while leaving the lower tread exposed',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);const fairings=[];a.group.traverse(m=>{if(/wheel fairing/.test(m.name))fairings.push(m);});assert.equal(fairings.length,3);
    const stripes=a.group.children.filter(part=>part.name==='Wheel fairing stripe');
    assert.equal(stripes.length,fairings.length);
    for(const wheel of a.wheels){
      const housing=fairings.find(f=>Math.abs(f.position.x-wheel.position.x)<.01&&Math.abs(f.position.z-wheel.position.z)<.1);
      const stripe=stripes.find(part=>part.position.distanceTo(housing.position)<1e-6);
      assert(stripe,'each housing has its matching stripe');
      const band=new THREE.Box3().setFromObject(stripe,true);
      assert(Math.abs(band.min.y-housing.position.y)<1e-6&&Math.abs(band.max.y-band.min.y-.036)<.001);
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
test('north and south edges repeatedly wrap flight to the opposite end',()=>{
  const {minZ,maxZ}=VALLEY_BOUNDS;
  const m=air(60,{y:3000});
  for(const [from,to,direction] of [[minZ,maxZ,-1],[maxZ,minZ,1],[minZ,maxZ,-1]]){
    const x=1234,y=3000;
    m.setState({x,y,z:from-direction*.1,heading:direction<0?0:Math.PI,velocity:[0,0,direction*60]});
    const previousDistance=m.state.distance,previousCrossing=m.state.valleyBoundaryAt;
    m.update(.01);
    const s=m.state;
    assert.equal(s.mode,'playing');
    assert.equal(s.reason,'');
    assert(s.valleyBoundaryAt>previousCrossing);
    assert(Math.abs(s.x-x)<.01&&Math.abs(s.y-y)<.01);
    assert(direction*(s.z-to)>0&&Math.abs(s.z-to)<1);
    assert(direction*s.vz>59);
    assert(s.distance-previousDistance>.5&&s.distance-previousDistance<.7);
  }
  m.reset();
  assert.equal(m.state.valleyBoundaryAt,null);
});
test('east and west edges still end the flight with the boundary message',()=>{
  for(const [x,direction] of [[VALLEY_BOUNDS.minX,-1],[VALLEY_BOUNDS.maxX,1]]){
    const m=air(60,{x:x-direction*.1,y:3000,heading:direction*Math.PI/2,velocity:[direction*60,0,0]});
    m.update(.01);
    assert.equal(m.state.mode,'crashed');
    assert.equal(m.state.reason,VALLEY_EDGE_MESSAGE);
    assert.equal(m.state.valleyBoundaryAt,null);
  }
});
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
test('Cloudrest accepts both diagonal approaches and either runway heading at the intersection',()=>{
  const cross=CLOUDREST_CROSS_RUNWAY;
  const crossingZ=cross.z+(cross.x-AIRPORT.x)/Math.tan(cross.heading);
  for(const [x,z,heading] of [
    [...runwayPoint(cross,0,0),cross.heading],
    [...runwayPoint(cross,0,0),cross.heading+Math.PI],
    [AIRPORT.x,crossingZ,0],
    [AIRPORT.x,crossingZ,cross.heading]
  ]){
    const model=air(27,{x,z,y:AIRPORT.elevation+GROUND_CLEARANCE+.01,
      heading,pitch:0,bank:0,verticalSpeed:-1,throttle:0});
    model.update(.05);
    assert.equal(model.state.mode,'playing',model.state.reason);
    assert.equal(model.state.landingAirport,AIRPORT.id);
    assert(model.state.onGround);
  }
  const model=new FlightModel();
  model.placeAtRunway(cross);
  assert.equal(runwayAt(model.state.x,model.state.z),cross);
  assert(Math.abs(model.state.heading-cross.heading)<.001);
  for(const {points} of CLOUDREST_TAXIWAYS){
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],[bx,bz]=points[i];
      assert.equal(airportSurfaceAt(x,z),AIRPORT);
      assert.equal(airportSurfaceAt((x+bx)/2,(z+bz)/2),AIRPORT);
      assert.equal(airportSurfaceAt(bx,bz),AIRPORT);
    }
  }
});
test('the Runway 05 aiming bars clear Runway 18/36 and its taxiway reaches the extended threshold',()=>{
  const cross=CLOUDREST_CROSS_RUNWAY;
  const markingStation=cross.length/2-PAPI_THRESHOLD_INSET;
  const mainRunwayWestEdge=AIRPORT.x-AIRPORT.width/2;
  for(const side of [-1,1]){
    const barCenter=side*cross.width*.31;
    for(const lateral of [barCenter-2.75,barCenter+2.75]){
      for(const station of [markingStation-15.25,markingStation+15.25]){
        const [x]=runwayPoint(cross,lateral,station);
        assert(x<mainRunwayWestEdge-10);
      }
    }
  }
  const thresholdConnector=CLOUDREST_TAXIWAYS[0].points.at(-1);
  assert.equal(runwayAt(...thresholdConnector),cross);
  const [thresholdX,thresholdZ]=runwayPoint(cross,-cross.width/2,cross.length/2);
  assert(Math.hypot(thresholdConnector[0]-thresholdX,thresholdConnector[1]-thresholdZ)<11);
});
test('a Cessna can take off along Fir Hollow Avenue in either direction',()=>{
  const avenue=FIR_HOLLOW_AVENUE;
  for(const [heading,direction] of [[0,1],[Math.PI,-1]]){
    const x=avenue.x,z=avenue.z+direction*(avenue.length/2-45);
    const model=new FlightModel();
    model.start();
    model.setState({x,z,y:model.groundContactY(x,z),heading,onGround:true,phase:'taxi'});
    assert.equal(airportSurfaceAt(x,z),avenue);
    assert(!onRunway(x,z));
    assert(!onTakeoffSurface(x,z,'jet'));
    assert(!onTakeoffSurface(x+avenue.width/2+.05,z,'cessna'));
    takeoff(model);
    assert(Math.abs(model.state.z-avenue.z)<avenue.length/2);
  }
});
test('unsafe landings identify the cause for post-crash coaching',()=>{
  const cases=[
    ['runway',{x:AIRPORT.x+AIRPORT.width}],
    ['speed',{speed:48}],
    ['alignment',{heading:.5}],
    ['attitude',{bank:.35}],
    ['sink',{verticalSpeed:-6}]
  ];
  for(const [cause,patch] of cases){
    const x=patch.x??AIRPORT.x,z=AIRPORT.z;
    const model=air(29,{x,z,y:terrainHeight(x,z)+GROUND_CLEARANCE+.02,
      pitch:0,alpha:0,verticalSpeed:-2,throttle:0,...patch});
    model.update(.04);
    assert.equal(model.state.mode,'crashed',cause);
    assert.equal(model.state.landingFailure,cause);
    model.reset();
    assert.equal(model.state.landingFailure,'');
  }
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

test('Cessna flap roots extend inward and clear the fuselage throughout deployment',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery}),hull=a.group.getObjectByName('Tapered fuselage');
    for(const hinge of a.flaps){
      const side=hinge.userData.side,flap=hinge.children[0],positions=flap.geometry.attributes.position;
      const root=[];
      for(let i=0;i<positions.count;i++){
        if(Math.abs(positions.getX(i))<1)root.push(new THREE.Vector3().fromBufferAttribute(positions,i));
      }
      assert(Math.min(...root.map(p=>Math.abs(p.x)))<.60);
      const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(-side,0,0));
      let clearance=Infinity;
      for(let angle=0;angle<=40;angle++){
        hinge.rotation.x=angle*D;a.group.updateMatrixWorld(true);
        for(const point of root){
          const world=flap.localToWorld(point.clone());
          ray.ray.origin.set(side,world.y,world.z);
          const hit=ray.intersectObject(hull,false)[0];
          if(hit)clearance=Math.min(clearance,side*(world.x-hit.point.x));
        }
      }
      assert(clearance>.006&&clearance<.018,'the inboard flap edge fits close without touching the cabin');
    }
  }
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
    for(const [bodyName,capName,z,parent,capHeight] of [['Swept vertical tail','Red vertical tail tip',3.9,a.group,1.88],['Plain rudder skin','Red rudder tip',4.49,a.rudder,1.79]]){
      const body=a.group.getObjectByName(bodyName),cap=a.group.getObjectByName(capName);
      for(const [y,expected] of [[capHeight-.10,body],[capHeight,cap]])for(const side of [-1,1]){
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
  assert((tail.max.x-tail.min.x)/span>.31&&(tail.max.x-tail.min.x)/span<.33);
  assert((full.max.z-full.min.z)/span>.70&&(full.max.z-full.min.z)/span<.73);
  assert((body.max.x-body.min.x)/span>.10&&(body.max.x-body.min.x)/span<.112);
  assert(wing.min.z< -1.95&&wing.min.z> -2.01);
  const finTip=bounds('Red vertical tail tip').union(bounds('Red rudder tip'));
  assert(finTip.max.y-wing.max.y>.81&&finTip.max.y-wing.max.y<.86);
  for(const wheel of a.wheels){const size=new THREE.Box3().setFromObject(wheel).getSize(new THREE.Vector3());assert(size.y>.37&&size.y<.49);}
  assert.deepEqual(a.group.getObjectByName('Tapered fuselage').material.map.repeat.toArray(),[8,5]);
});

test('wing struts align fore and aft from the leading edge to the fuselage',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);
    const wing=a.group.getObjectByName('Tapered high wing'),hull=a.group.getObjectByName('Tapered fuselage');
    for(const [side,label] of [[-1,'Left'],[1,'Right']]){
      const strut=a.group.getObjectByName(label+' wing strut');
      const [doorAnchor,wingAnchor]=strut.userData.rodEnds;
      const lower=new THREE.Vector3(...a.bodyPoint(doorAnchor));
      const upper=new THREE.Vector3(...a.reference.wingPoint(wingAnchor));
      assert(Math.abs(lower.z-upper.z)<1e-6&&Math.abs(lower.y-a.bodyPoint([0,-.43,-.60])[1]-.12)<1e-6);
      const skin=new THREE.Raycaster(new THREE.Vector3(side*2,lower.y,lower.z),new THREE.Vector3(-side,0,0)).intersectObject(hull,false)[0];
      assert(skin&&side*(skin.point.x-lower.x)>.015&&side*(skin.point.x-lower.x)<.06);
      const front=new THREE.Raycaster(new THREE.Vector3(upper.x,upper.y,-3),new THREE.Vector3(0,0,1)).intersectObject(wing,false)[0];
      const bottom=new THREE.Raycaster(new THREE.Vector3(upper.x,-1,upper.z),new THREE.Vector3(0,1,0)).intersectObject(wing,false)[0];
      assert(front&&upper.z-front.point.z>.05&&upper.z-front.point.z<.15);
      assert(bottom&&upper.y-bottom.point.y>.02&&upper.y-bottom.point.y<.04);
      assert(strut.getWorldPosition(new THREE.Vector3()).distanceTo(lower.clone().lerp(upper,.5))<1e-6);
    }
  }
});

test('Cessna door fronts are vertical and clear the windshield trim',()=>{
  for(const livery of ['classic','silver-red']){
    const {group}=makeAircraft({livery});
    group.updateMatrixWorld(true);
    const windshield=new THREE.Box3().setFromObject(group.getObjectByName('Continuous front windshield bezel'),true);
    for(const side of ['Left','Right']){
      const door=group.getObjectByName(side+' door seam'),bounds=new THREE.Box3().setFromObject(door,true);
      assert(bounds.min.z-windshield.max.z>.008);
      const positions=door.geometry.attributes.position,edge=new THREE.Box3();
      for(let i=0;i<positions.count;i++){
        const point=door.localToWorld(new THREE.Vector3().fromBufferAttribute(positions,i));
        if(point.z<bounds.min.z+.010&&point.y<-.02&&point.y>-1.17)edge.expandByPoint(point);
      }
      assert(edge.max.y-edge.min.y>1.12&&edge.max.z-edge.min.z<.010);
    }
  }
});

test('front glazing is continuous and the door windows extend higher',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  assert(!a.group.getObjectByName('Left front windshield'));assert(!a.group.getObjectByName('Right front windshield'));
  const windshield=a.group.getObjectByName('Continuous front windshield'),bounds=new THREE.Box3().setFromObject(windshield);
  assert(bounds.min.x< -.59&&bounds.max.x>.59);
  const points=windshield.geometry.attributes.position;assert(Array.from({length:points.count},(_,i)=>points.getX(i)).some(x=>Math.abs(x)<1e-6));
  const lowerCenter=WINDSHIELD_COLUMNS/2,upperCenter=points.count-lowerCenter-1;
  const rake=Math.atan2(points.getY(upperCenter)-points.getY(lowerCenter),points.getZ(upperCenter)-points.getZ(lowerCenter));
  assert(rake>26*D&&rake<29*D,'the center of the windshield rises steeply behind the hood');
  const cowlCrown=a.bodyPoint([0,.58,-3.05]),hoodRear=a.bodyPoint([0,.67,-1.70]);
  assert(Math.abs(hoodRear[2]+2.55)<.005&&Math.abs(hoodRear[1]-cowlCrown[1])<.005,'the shorter hood stays flat up to the windshield');
  const sill=windshield.localToWorld(new THREE.Vector3().fromBufferAttribute(points,lowerCenter));
  assert(Math.abs(sill.z-hoodRear[2])<1e-5&&Math.abs(sill.y-hoodRear[1])<.026,'the windshield lower edge meets the hood');
  let previousZ=points.getZ(lowerCenter);
  for(const fraction of [.5,.7,.8]){
    const offset=Math.round(fraction*lowerCenter),z=points.getZ(lowerCenter+offset);
    assert(z>previousZ+.007,'the windshield bows forward in plan');
    assert(Math.abs(z-points.getZ(lowerCenter-offset))<1e-6,'the rounded sill is centered');
    previousZ=z;
  }
  assert(points.getZ(0)>points.getZ(lowerCenter)+.75,'the sill sweeps aft around the cowl');
  const hull=a.group.getObjectByName('Tapered fuselage');
  for(let row=0;row<6;row++)for(let column=0;column<=WINDSHIELD_COLUMNS;column++){
    const angle=(column/WINDSHIELD_COLUMNS-.5)*Math.PI;
    const normal=new THREE.Vector3(.9*Math.sin(angle),Math.cos(angle),0).normalize();
    const point=windshield.localToWorld(new THREE.Vector3().fromBufferAttribute(points,row*(WINDSHIELD_COLUMNS+1)+column));
    const origin=point.clone().addScaledVector(normal,2);
    const skin=new THREE.Raycaster(origin,normal.clone().negate()).intersectObject(hull,false)[0];
    assert(skin&&point.sub(skin.point).dot(normal)>.002,'the recessed windshield clears the hull along the curved sill');
  }
  const rearEdgeRake=points.getZ(points.count-WINDSHIELD_COLUMNS-1)-points.getZ(0);
  assert(rearEdgeRake>.075&&rearEdgeRake<.085,'the rear edge of the windshield leans aft');
  const headerStart=points.count-WINDSHIELD_COLUMNS-1,headerCenter=headerStart+lowerCenter;
  for(let offset=-24;offset<=24;offset++){
    assert(Math.abs(points.getY(headerCenter+offset)-points.getY(headerCenter))<.001,'the header stays parallel to the wing across the crown');
    assert(Math.abs(points.getZ(headerCenter+offset)-points.getZ(headerCenter))<.001,'the level span is straight in plan');
  }
  for(const side of ['Left','Right']){
    const doorGlass=a.group.getObjectByName(side+' front side window');
    const front=new THREE.Box3().setFromObject(doorGlass);
    const windshieldCorner=windshield.localToWorld(new THREE.Vector3().fromBufferAttribute(points,side==='Left'?0:WINDSHIELD_COLUMNS));
    const doorSill=doorGlass.localToWorld(new THREE.Vector3().fromBufferAttribute(doorGlass.geometry.attributes.position,0));
    assert(Math.abs(windshieldCorner.y-doorSill.y)<.006,'the sill meets the height of the adjacent door window');
    const rear=new THREE.Box3().setFromObject(a.group.getObjectByName(side+' rear side window'));
    const post=front.min.z-bounds.max.z;
    assert(post>.055&&post<.12,'a narrow post separates the windshield and door glass');
    assert(front.max.y-front.min.y>.48&&front.max.y-front.min.y<.51,'the door pane reaches up toward the roof');
    const headerIndex=points.count-WINDSHIELD_COLUMNS-1+(side==='Left'?0:WINDSHIELD_COLUMNS);
    const header=windshield.localToWorld(new THREE.Vector3().fromBufferAttribute(points,headerIndex));
    const doorFrontTop=doorGlass.localToWorld(new THREE.Vector3().fromBufferAttribute(doorGlass.geometry.attributes.position,6));
    assert(Math.abs(header.y-doorFrontTop.y)<.001,'the windshield corner meets the top of the side window');
    assert(points.getY(headerIndex)<points.getY(headerCenter)-.10,'the corner cuts down from the level header');
    assert(front.max.z-front.min.z<.95);assert(rear.max.z-rear.min.z<.51);
    assert(Math.abs(rear.min.z-front.max.z-.21)<.005,'the rear window is closer to the door window');
  }
});

test('rear window follows the tapered outline and rounded aft corner',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  for(const side of ['Left','Right']){
    const rear=a.group.getObjectByName(side+' rear side window'),positions=rear.geometry.attributes.position;
    const point=i=>rear.localToWorld(new THREE.Vector3().fromBufferAttribute(positions,i));
    const lowerFront=point(0),lowerMiddle=point(20*7),lowerRear=point(40*7),upperFront=point(6),upperRear=point(40*7+6);
    assert(Math.abs(lowerMiddle.y-lowerFront.y-.0525)<.003);
    assert(Math.abs(lowerRear.y-lowerFront.y-.157)<.003);
    assert(Math.abs(upperFront.y-upperRear.y-.073)<.003);
    assert(upperFront.y-lowerFront.y>.40&&upperFront.y-lowerFront.y<.43);
    assert(upperRear.y-lowerRear.y>.17&&upperRear.y-lowerRear.y<.20);
  }
});

test('every glazed window has a narrow solid bezel',()=>{
  const a=makeAircraft({livery:'silver-red'}),glass=[],bezels=[];
  a.group.traverse(part=>{if(part.userData.glazing)glass.push(part);if(part.userData.windowBezel)bezels.push(part);});
  assert.equal(glass.length,5);assert.equal(bezels.length,5);
  for(const window of glass){
    const bezel=a.group.getObjectByName(window.name+' bezel');assert(bezel&&bezel.isMesh);
    assert.equal(bezel.material.transparent,false);assert.equal(bezel.material.opacity,1);assert.equal(bezel.castShadow,false);
    const {radius,radialSegments,tubularSegments,path}=bezel.geometry.parameters;
    assert.equal(radius,.013);assert(radialSegments>=16);
    assert(path.curves.some(curve=>curve.isQuadraticBezierCurve3));
    const normal=bezel.geometry.attributes.normal,stride=radialSegments+1;
    const at=i=>new THREE.Vector3().fromBufferAttribute(normal,i);
    for(const row of [0,Math.floor(tubularSegments/2),tubularSegments])assert(at(row*stride).distanceTo(at(row*stride+radialSegments))<1e-6);
    for(const col of [0,radialSegments/2,radialSegments])assert(at(col).distanceTo(at(tubularSegments*stride+col))<1e-6);
  }
});

test('the fin and rudder share a straight crown line and the rudder carries an ID on both sides',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const fixed=a.group.getObjectByName('Red vertical tail tip'),moving=a.group.getObjectByName('Red rudder tip');
  const trace=[];
  for(const [crown,stations] of [[fixed,[3.72,3.92,4.13]],[moving,[4.22,4.33,4.41]]])for(const station of stations){
    const [,,z]=a.reference.finPoint([0,0,station]);
    const hit=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0)).intersectObject(crown,false)[0];
    assert(hit);trace.push(hit.point);
  }
  const first=trace[0],last=trace.at(-1),slope=(last.y-first.y)/(last.z-first.z);
  assert(slope>-.20&&slope<-.18,'the crown slopes toward the trailing edge');
  for(const point of trace)assert(Math.abs(point.y-first.y-slope*(point.z-first.z))<1e-5,'both pieces follow the same crown line');
  assert.equal(a.registration,'MN89563');const decals=a.rudder.children.filter(p=>p.userData.rudderMarking);assert.equal(decals.length,2);
  for(const decal of decals){assert(decal.geometry.attributes.position.count>0);assert.equal(decal.userData.registration,a.registration);assert.equal(decal.parent,a.rudder);assert(decal.material.map);assert(decal.material.isMeshStandardMaterial,'tail lettering uses lit paint');assert.equal(decal.material.emissive.getHex(),0);assert(decal.receiveShadow);}
});

test('drawn tail outline has a forward root fillet and a broad rudder below and aft of the stabilizer',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const fin=new THREE.Box3().setFromObject(a.group.getObjectByName('Swept vertical tail'));
  const rudder=new THREE.Box3().setFromObject(a.rudder),fixedTail=a.group.getObjectByName('Horizontal stabilizer');
  const stabilizer=new THREE.Box3().setFromObject(fixedTail);
  const elevators=new THREE.Box3();for(const elevator of a.elevators)elevators.union(new THREE.Box3().setFromObject(elevator));
  assert(fin.min.z>2.14&&fin.min.z<2.17);
  const fixedFin=a.group.getObjectByName('Swept vertical tail');
  const dorsalHeights=[2.25,2.55,2.85,3.10].map(z=>new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0)).intersectObject(fixedFin,false)[0].point.y);
  assert(Math.max(...dorsalHeights)-Math.min(...dorsalHeights)<.003,'the dorsal edge holds a straight line before curving up into the fin');
  const leadingEdge=new THREE.Raycaster(new THREE.Vector3(0,.75,3),new THREE.Vector3(0,0,1)).intersectObject(fixedFin,false)[0];
  assert(leadingEdge&&leadingEdge.point.z>3.67&&leadingEdge.point.z<3.71,'the vertical fin reaches forward to the traced outline');
  const finPanels=[fixedFin,a.group.getObjectByName('Red vertical tail tip')];
  const leadingAt=y=>new THREE.Raycaster(new THREE.Vector3(0,y,3),new THREE.Vector3(0,0,1)).intersectObjects(finPanels,false)[0].point.z;
  const straightProjection=leadingAt(.85)+(leadingAt(.96)-leadingAt(.85))*(1.15-.85)/(.96-.85);
  assert(leadingAt(1.15)-straightProjection>.02,'the front of the crown rounds away from the leading edge');
  const rudderSkin=a.rudder.getObjectByName('Plain rudder skin');
  const trailingAt=y=>new THREE.Raycaster(new THREE.Vector3(0,y,6),new THREE.Vector3(0,0,-1)).intersectObject(rudderSkin,false)[0].point.z;
  const lower=trailingAt(-.16),upper=trailingAt(.74),middle=trailingAt(.44);
  assert(lower-upper>.165&&lower-upper<.175,'the upper trailing edge slopes forward relative to the bottom');
  assert(Math.abs(middle-THREE.MathUtils.lerp(lower,upper,2/3))<1e-5,'the trailing edge stays straight between the rounded corners');
  assert(Math.abs(fixedTail.position.y+.44)<1e-6,'the stabilizer aligns with the green side-view trace');
  for(const elevator of a.elevators)assert(Math.abs(elevator.position.y-fixedTail.position.y)<1e-6,'the elevator hinges align with the stabilizer');
  const innerElevator=a.elevators[0].getObjectByName('Elevator airfoil');
  const elevatorPoints=innerElevator.geometry.attributes.position;
  const point=new THREE.Vector3();let leading=Infinity;
  for(let i=0;i<elevatorPoints.count;i++){
    innerElevator.localToWorld(point.fromBufferAttribute(elevatorPoints,i));
    if(Math.abs(point.x)<.20)leading=Math.min(leading,point.z);
  }
  assert(Math.abs(a.rudder.position.z-leading)<.001,'the rudder starts at the front edge of the elevators');
  for(const elevator of a.elevators){
    const label=elevator.name.split(' ')[0];
    const skin=elevator.getObjectByName('Elevator airfoil'),tip=elevator.getObjectByName(label+' red elevator tip');
    const fixedTip=fixedTail.getObjectByName(label+' red stabilizer tip');
    const wingtip=a.group.getObjectByName(label+' red wingtip');
    assert.equal(tip.material,wingtip.material);
    assert.equal(fixedTip.material,wingtip.material);
    const sections=new Map();
    const spans=part=>{
      const positions=part.geometry.attributes.position;
      return Array.from({length:positions.count},(_,i)=>Math.abs(part.localToWorld(point.fromBufferAttribute(positions,i)).x));
    };
    const paintEdge=Math.max(...spans(skin));
    assert(Math.abs(paintEdge-1.79*.975)<1e-6,'the red paint starts at the revised span station');
    assert(Math.abs(paintEdge-Math.min(...spans(tip)))<1e-6,'moving paint meets at the split');
    assert(Math.abs(paintEdge-Math.min(...spans(fixedTip)))<1e-6,'fixed and moving paint align');
    for(const part of [skin,tip]){
      const positions=part.geometry.attributes.position;
      for(let i=0;i<positions.count;i++){
        part.localToWorld(point.fromBufferAttribute(positions,i));
        const span=Math.abs(point.x);
        const [front,back]=sections.get(span)??[Infinity,-Infinity];
        sections.set(span,[Math.min(front,point.z),Math.max(back,point.z)]);
      }
    }
    const ordered=[...sections].sort(([a],[b])=>a-b);
    for(const [,[front]] of ordered)assert(Math.abs(front-leading)<.001,'hinge stays straight to the outer tip');
    const [[rootX,[,rootZ]],[midX,[,midZ]],,[tipX,[,tipZ]]]=ordered.slice(1,5);
    assert(Math.abs(midZ-THREE.MathUtils.lerp(rootZ,tipZ,(midX-rootX)/(tipX-rootX)))<.001,'trailing edge stays straight between its corners');
    assert(ordered[0][1][1]<rootZ-.45,'inner corner angles away from the rudder');
    assert(ordered.at(-1)[1][1]<tipZ-.25,'outer corner tapers into the tip');
    const [outerX,[,outerZ]]=ordered.at(-1);
    for(const [span,[,back]] of ordered.slice(5,-1)){
      assert(Math.abs(back-THREE.MathUtils.lerp(tipZ,outerZ,(span-tipX)/(outerX-tipX)))<1e-5,'the outboard taper follows a straight line');
    }
  }
  assert(a.rudder.position.z-fin.max.z>.01&&a.rudder.position.z-fin.max.z<.02,'fixed fin ends at the rudder hinge clearance');
  assert(Math.abs(a.bodyPoint([0,0,4.10])[2]-4.317)<1e-6);
  assert(Math.abs(elevators.max.z-4.85695)<.002);
  assert(rudder.max.z>elevators.max.z+.05&&rudder.max.z<elevators.max.z+.07);
  assert(stabilizer.min.y-rudder.min.y>.35&&stabilizer.min.y-rudder.min.y<.38);
  assert(a.rudderAxis.distanceTo(new THREE.Vector3(0,1,0))<1e-6);
  assert.equal(a.registration,'MN89563');
});

test('window bezels join to the fuselage with textured metal surrounds',()=>{
  const a=makeAircraft({livery:'silver-red'}),surrounds=[];a.group.traverse(p=>{if(p.userData.windowSurround)surrounds.push(p);});
  assert.equal(surrounds.length,5);
  for(const surround of surrounds){assert(surround.material.map);assert.equal(surround.material.side,THREE.DoubleSide);assert(surround.geometry.index.count>0);assert(surround.geometry.attributes.position.array.every(Number.isFinite));assert(surround.geometry.attributes.uv.array.every(Number.isFinite));}
  const sill=a.group.getObjectByName('Painted windshield sill');
  const hood=a.group.getObjectByName('Red painted hood');
  const windshield=a.group.getObjectByName('Continuous front windshield fitted surround');
  assert.equal(sill.material.map,hood.material.map,'the windshield sill continues the hood paint');
  assert(sill.geometry.index.count>0&&sill.geometry.index.count<windshield.geometry.index.count);
  assert.deepEqual(sill.geometry.attributes.uv.array,windshield.geometry.attributes.uv.array);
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

test('tailcone supports the stabilizer and stops ahead of the moving rudder',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const body=a.group.getObjectByName('Tapered fuselage'),bounds=new THREE.Box3().setFromObject(body);
  const tailplaneY=a.group.getObjectByName('Horizontal stabilizer').position.y;
  const neutralRudder=new THREE.Box3().setFromObject(a.rudder,true);
  assert(neutralRudder.min.z-bounds.max.z<.015,'fuselage ends just ahead of the straight rudder edge');
  assert(Math.abs(neutralRudder.min.z-a.rudder.position.z)<1e-5,'rudder front edge stays on its vertical hinge');
  for(const angle of [-C150.rudderLimit,0,C150.rudderLimit]){
    a.rudder.setRotationFromAxisAngle(a.rudderAxis,angle);a.group.updateMatrixWorld(true);
    const rudder=new THREE.Box3().setFromObject(a.rudder,true);
    assert(rudder.min.z-bounds.max.z>.004,'tailcone clears the rudder throughout its travel');
    if(angle)assert(rudder.min.z-bounds.max.z<.009,'tailcone sits just ahead of the rudder at full deflection');
  }
  for(const z of [3.5,3.6,3.7]){
    const ray=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0));
    const hits=ray.intersectObject(body,false);assert(hits.length,'continuous upper tailcone');
    const keel=new THREE.Raycaster(new THREE.Vector3(0,-2,z),new THREE.Vector3(0,1,0)).intersectObject(body,false)[0];
    assert(keel&&keel.point.y<tailplaneY&&hits[0].point.y>tailplaneY,'the tailplane remains inside the tailcone at its root');
  }
});

test('rear fuselage tapers straight in plan and has a straight rising keel',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const body=a.group.getObjectByName('Tapered fuselage');
  const keelAt=z=>{
    const ray=new THREE.Raycaster(new THREE.Vector3(0,-3,z),new THREE.Vector3(0,1,0));
    const hit=ray.intersectObject(body,false)[0];assert(hit);
    return hit.point.y;
  };
  const frontZ=-1.25,rearZ=3.7,frontY=keelAt(frontZ);
  assert(frontY> -1.39&&frontY< -1.38,'the belly tucks up under the cabin');
  assert(Math.abs(keelAt(-1.8)-frontY)<1e-5,'the lower cabin stays level ahead of the break');
  const risePerMeter=(keelAt(rearZ)-frontY)/(rearZ-frontZ);
  assert(risePerMeter>.09&&risePerMeter<.095);
  for(const z of [-.2,.5,1.5,2.5,3.5]){
    const expected=frontY+(z-frontZ)*risePerMeter;
    assert(Math.abs(keelAt(z)-expected)<1e-5,'straight lower silhouette at '+z);
  }
  const widthAt=(side,z)=>{
    const roof=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0)).intersectObject(body,false)[0];
    assert(roof);
    const y=(roof.point.y+keelAt(z))/2;
    const skin=new THREE.Raycaster(new THREE.Vector3(side*2,y,z),new THREE.Vector3(-side,0,0)).intersectObject(body,false)[0];
    assert(skin);
    return side*skin.point.x;
  };
  for(const side of [-1,1]){
    const start=-.20,end=3.48,near=widthAt(side,start),far=widthAt(side,end);
    assert(near>.63&&near<.65&&far>.17&&far<.18);
    for(const z of [.10,.55,1.25,2.10,3.25]){
      const expected=THREE.MathUtils.lerp(near,far,(z-start)/(end-start));
      assert(Math.abs(widthAt(side,z)-expected)<1e-5,'straight side silhouette at '+z);
    }
  }
});

test('spinner clears the cowling and seats in the intake while propeller blades stay in place',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const spinner=a.group.getObjectByName('Recessed propeller spinner'),center=spinner.getWorldPosition(new THREE.Vector3());
  const spinnerBounds=new THREE.Box3().setFromObject(spinner,true);
  assert(spinnerBounds.max.y-spinnerBounds.min.y>.32);
  assert(spinnerBounds.min.z< -3.85&&spinnerBounds.min.z> -3.86,'the exposed spinner extends forward of the cowling');
  const cowling=new THREE.Box3().setFromObject(a.group.getObjectByName('Cowling front face'),true);
  assert(Math.abs(center.z-cowling.min.z)<1e-6,'the spinner shoulder is flush with the cowling');
  assert(spinnerBounds.max.z> -3.32&&spinnerBounds.max.z< -3.30,'the tapered spinner seat recesses into the cooling opening');
  assert(cowling.max.x-cowling.min.x>.95&&cowling.max.x-cowling.min.x<.97);
  const face=[a.group.getObjectByName('Cowling front face'),a.group.getObjectByName('Metal intake lip')];
  for(const spin of [.5,1.25]){
    a.propeller.rotation.z=spin;
    a.group.updateMatrixWorld(true);
    for(const z of [-3.41,-3.4])for(let i=0;i<24;i++){
      const angle=i*Math.PI/12,direction=new THREE.Vector3(Math.cos(angle),Math.sin(angle),0);
      const origin=new THREE.Vector3(center.x,center.y,z).add(direction);
      const hit=new THREE.Raycaster(origin,direction.negate()).intersectObject(spinner,false)[0];
      assert(hit,'the spinner still reaches the cowling');
      const probe=new THREE.Raycaster(new THREE.Vector3(hit.point.x,hit.point.y,z-.001),new THREE.Vector3(0,0,1),0,.002);
      assert.equal(probe.intersectObjects(face,false).length,0,'the spinner fits inside the rim at every angle');
    }
  }
  assert(Math.abs(a.propeller.position.z+3.52)<1e-6,'propeller plane stays fixed');
  for(const blade of a.propeller.children.filter(p=>p.name==='Propeller blade')){
    assert(Math.abs(blade.getWorldPosition(new THREE.Vector3()).z+3.52)<1e-6);
    const {geometry}=blade,side=Math.sign(blade.position.y);
    const tip=geometry.groups.find(group=>group.materialIndex===1);
    assert.equal(blade.material[tip.materialIndex].color.getHex(),0xf2f2ed);
    let capWidth=0;
    for(let i=tip.start;i<tip.start+tip.count;i++){
      const v=geometry.index.getX(i),positions=geometry.attributes.position;
      assert(positions.getY(v)*side>.59,'only the outer end is painted white');
      if(positions.getY(v)*side>.749)capWidth=Math.max(capWidth,Math.abs(positions.getX(v)));
    }
    assert(capWidth>.30,'the blade has a flat outer end with softened corners');
  }
});

test('front paint stays outside the finished fuselage facets',()=>{
  const a=makeAircraft({livery:'silver-red'});a.group.updateMatrixWorld(true);
  const body=a.group.getObjectByName('Tapered fuselage'),hood=a.group.getObjectByName('Red painted hood');
  for(const z of [-3.25,-3.1,-2.95,-2.8]){
    const ray=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0));
    const skin=ray.intersectObject(body,false)[0],paint=ray.intersectObject(hood,false)[0];assert(skin&&paint);
    assert(paint.distance<skin.distance-.001,'hood paint is above the gray skin');
  }
  const crown=a.bodyPoint([0,.58,-3.05])[1];
  for(const z of [-3.395,-3.35,-3.24,-3.05]){
    const ray=new THREE.Raycaster(new THREE.Vector3(0,2,z),new THREE.Vector3(0,-1,0));
    const skin=ray.intersectObject(body,false)[0];
    assert(skin&&Math.abs(skin.point.y-crown)<.007,'the hood stays level to the front lip');
  }
  assert.equal(hood.material.side,THREE.FrontSide,'red paint renders from outside the hull');
  for(const side of [-1,1])for(const [z,y] of [[-2.40,-.66],[-2.20,-.68],[-2,-.64],[-1.67,-.649],[1.7,-.53]]){
    const ray=new THREE.Raycaster(new THREE.Vector3(side*3,y,z),new THREE.Vector3(-side,0,0));
    const skin=ray.intersectObject(body,false)[0],paint=ray.intersectObject(hood,false)[0];assert(skin&&paint);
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

test('navigation lenses reveal a dark interior when switched off',()=>{
  const luminance=({r,g,b})=>.2126*r+.7152*g+.0722*b;
  for(const livery of ['classic','silver-red','jet']){
    const aircraft=makeAircraft({livery});
    const {navigation,steady}=aircraft.lights;
    aircraft.setNavigationLights(false);
    for(const {lens,interior,light,glow} of [...navigation,...steady]){
      assert(lens.material.transparent&&lens.material.opacity<.5);
      assert(interior.visible&&interior.parent===lens&&interior.scale.x<1);
      assert(luminance(interior.material.color)<luminance(lens.material.color)*.3);
      assert(!light.visible&&!glow.visible);
    }
    assert(navigation[0].interior.material.color.r>navigation[0].interior.material.color.g);
    assert(navigation[1].interior.material.color.g>navigation[1].interior.material.color.r);
    aircraft.setNavigationLights(true);
    for(const {lens,interior,light,glow,onColor} of [...navigation,...steady]){
      assert.equal(lens.material.color.getHex(),onColor);
      assert(!lens.material.transparent&&!interior.visible&&light.visible&&glow.visible);
    }
  }
});

test('wing navigation and white tail lights stay steady while the red beacon flashes',()=>{
  const a=makeAircraft({livery:'silver-red'}),{steady,navigation,beacon}=a.lights;
  assert.equal(steady.length,1);assert.equal(navigation.length,2);
  const white=a.group.getObjectByName('Steady white tail light');assert.equal(white.parent,a.group);
  const bodyBounds=new THREE.Box3().setFromObject(a.group.getObjectByName('Tapered fuselage'));
  const below=white.position.clone().add(new THREE.Vector3(0,-1,0));
  const hull=a.group.getObjectByName('Tapered fuselage');
  const underside=new THREE.Raycaster(below,new THREE.Vector3(0,1,0)).intersectObject(hull,false)[0];
  assert(underside&&Math.abs(underside.point.y-white.position.y-.011)<1e-6,'white lens sits beneath the tailcone');
  assert(white.position.z<bodyBounds.max.z-.10,'the lens clears the rudder hinge');
  const rudderBounds=new THREE.Box3().setFromObject(a.rudder,true);
  assert(Math.abs(rudderBounds.min.y-a.bodyPoint([0,-.074,4.10])[1])<1e-6,'rudder reaches the rear keel');
  assert.equal(white.geometry.parameters.radius,.055);assert.equal(white.getObjectByName('Steady white tail light glow').scale.x,navigation[0].glow.scale.x);
  assert.equal(beacon.lens.geometry.type,'LatheGeometry');assert.equal(beacon.glow.scale.x,navigation[0].glow.scale.x);
  const beaconBounds=new THREE.Box3().setFromObject(beacon.lens,true);
  assert(beaconBounds.max.y-beacon.lens.position.y>.08&&beacon.lens.position.y-beaconBounds.min.y>.08);
  assert(a.group.getObjectByName('Tail beacon mounting collar'));
  a.group.updateMatrixWorld(true);
  for(const light of navigation){
    const lens=light.lens.position;
    const tip=a.group.getObjectByName((lens.x<0?'Left':'Right')+' red wingtip');
    assert(Math.abs(Math.abs(lens.x)-6.1492)<1e-6,'wing lights sit at the existing span position');
    assert(Math.abs(lens.x)+.055<6.24,'lens stays inside the wingtip edge');
    const origin=lens.clone().add(new THREE.Vector3(0,1,0));
    const mount=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0)).intersectObject(tip,false)[0];
    assert(mount&&Math.abs(lens.y-mount.point.y)<1e-6,'half the lens sits above the wingtip skin');
  }
  assert(Math.abs(navigation[0].lens.position.y-navigation[1].lens.position.y)<1e-6);
  let time=0;
  function sample(next){
    a.updateLights(next-time);time=next;
    for(const lamp of navigation){assert.equal(lamp.light.intensity,.08);assert(lamp.glow.visible);assert.equal(lamp.lens.material.color.getHex(),lamp.onColor);assert.equal(lamp.light.color.getHex(),lamp.lens.position.x<0?0xff0000:0x00ff00);}
    for(const p of steady){assert(p.lens.material.isMeshBasicMaterial);assert(p.glow.visible);assert.equal(p.light.intensity,p.lens===white?.08:1.2);}
    assert(Math.abs(beacon.glow.material.opacity*.08-beacon.light.intensity)<1e-9);
    return beacon.light.intensity;
  }
  assert.equal(sample(0),0);
  assert(Math.abs(sample(.05)-.04)<1e-9,'the beacon ramps up over 100 ms');
  for(const t of [.10,.20,.30]){
    assert.equal(sample(t),.08,'the red peak holds for 200 ms');
    assert.equal(beacon.lens.material.color.getHex(),0xff2018);
    assert.equal(beacon.light.color.getHex(),0xff0000);
  }
  const earlyFade=sample(.35);
  assert(earlyFade<.08&&beacon.light.color.g>0,'the afterglow warms as brightness falls');
  const lateFade=sample(.465);
  assert(lateFade>0&&lateFade<earlyFade);
  assert.equal(beacon.glow.material.color.getHex(),0xff4d10);
  assert.equal(sample(.476),0,'the 175 ms afterglow has finished');
  assert(!beacon.glow.visible);
  assert.equal(sample(1.19),0,'the beacon stays dark for the remainder of the cycle');
  assert(Math.abs(sample(1.25)-.04)<1e-9,'the next rise starts at 1.2 seconds');
  const crown=a.group.getObjectByName('Red vertical tail tip'),lens=beacon.lens;
  assert(Math.abs(lens.position.z-a.reference.finPoint([0,0,3.765])[2])<1e-6,'the beacon sits farther forward on the crown');
  a.group.updateMatrixWorld(true);
  const upright=new THREE.Vector3(0,1,0);
  assert(upright.clone().transformDirection(lens.matrixWorld).distanceTo(upright.transformDirection(a.group.matrixWorld))<1e-6,'the beacon stands upright on the sloped crown');
  const collar=a.group.getObjectByName('Tail beacon mounting collar');
  const down=new THREE.Vector3(0,-1,0).transformDirection(collar.matrixWorld);
  for(let i=0;i<24;i++){
    const angle=i/24*2*Math.PI,radius=.062;
    const x=radius*Math.cos(angle),z=radius*Math.sin(angle);
    const origin=collar.localToWorld(new THREE.Vector3(x,1,z)),seat=collar.localToWorld(new THREE.Vector3(x,-.002,z));
    const hit=new THREE.Raycaster(origin,down).intersectObject(crown,false)[0];
    assert(hit&&hit.point.distanceTo(seat)<.002,'the fin crown supports the full collar footprint');
  }
});

test('both Cessnas follow the traced wing section through the flaps and ailerons',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);
    const wing=a.group.getObjectByName('Tapered high wing');
    const flap=a.flaps.find(part=>part.userData.side>0).children[0];
    const aileron=a.ailerons.find(part=>part.userData.side>0).children[0],tip=a.group.getObjectByName('Right red wingtip');
    const skinY=(part,x,z,direction)=>{
      const origin=new THREE.Vector3(...a.reference.wingPoint([x,direction<0?3:0,z]));
      const hit=new THREE.Raycaster(origin,new THREE.Vector3(0,direction,0)).intersectObject(part,false)[0];
      assert(hit);return hit.point.y;
    };
    const [,leadingY,leadingZ]=a.reference.wingPoint([2,1.34,-.95]);
    const [,,trailingZ]=a.reference.wingPoint([2,0,.90]);
    const chord=trailingZ-leadingZ;
    for(const [x,top,bottom] of [[513,80,96],[495,71,103],[430,61,111],[350,61,113],[260,68,112.5],[200,74.5,111],[110,89,106],[80,94,103]]){
      const depth=(517-x)/471,z=-.95+1.85*depth,part=z<.38?wing:flap;
      assert(Math.abs(skinY(part,2,z,-1)-(leadingY+chord*(88-top)/471))<.004);
      assert(Math.abs(skinY(part,2,z,1)-(leadingY+chord*(88-bottom)/471))<.004);
    }
    const trailing=skinY(flap,2,.899,-1)-skinY(flap,2,.899,1);
    assert(trailing>.011&&trailing<.013,'the pointed silhouette ends in a thin solid face');
    for(const direction of [-1,1]){
      for(const z of [.14,.26,.43])assert(Math.abs(skinY(aileron,5.96,z,direction)-skinY(tip,5.982,z,direction))<.0015,
        'the aileron skin follows the fixed red tip contour in neutral');
      for(const z of [.48,.62,.88])assert(Math.abs(skinY(flap,2.749,z,direction)-skinY(aileron,2.781,z,direction))<.0015,
        'the flap and aileron skins follow the same contour in neutral');
    }
    for(const name of ['Tapered high wing','Left red wingtip','Right red wingtip']){
      const part=a.group.getObjectByName(name);assert(part.userData.roundedLeadingEdge);assert(part.geometry.attributes.position.array.every(Number.isFinite));
    }
  }
});

test('Cessna swept ailerons end at the rounded fixed red caps',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});a.group.updateMatrixWorld(true);
    for(const side of [-1,1]){
      const label=side<0?'Left':'Right',tip=a.group.getObjectByName(label+' red wingtip');
      const aileron=a.ailerons.find(p=>p.userData.side===side),skin=aileron.children[0];
      const meshPoints=part=>{
        const positions=part.geometry.attributes.position;
        return Array.from({length:positions.count},(_,i)=>part.localToWorld(new THREE.Vector3().fromBufferAttribute(positions,i)));
      };
      const tipPoints=meshPoints(tip),controlPoints=meshPoints(skin);
      const leadingZ=Math.min(...tipPoints.map(p=>p.z));
      const apex=a.strobes.find(({lens})=>side*lens.position.x>6).lens.position.z;
      const widthAt=z=>Math.max(...tipPoints.filter(p=>Math.abs(p.z-z)<1e-5).map(p=>side*p.x));
      assert(Math.abs(widthAt(apex)-6.24)<1e-5);
      assert(widthAt(leadingZ)>6.03&&widthAt(leadingZ)<6.09);
      const span=Math.max(...controlPoints.map(p=>side*p.x));
      const inner=Math.min(...controlPoints.filter(p=>side*p.x<2.8).map(p=>p.z));
      const ends=controlPoints.filter(p=>Math.abs(side*p.x-span)<1e-5);
      const aileronStart=Math.min(...ends.map(p=>p.z)),aileronEnd=Math.max(...ends.map(p=>p.z));
      assert(span>5.95&&span<5.97&&inner-aileronStart>.38);
      const seam=tipPoints.filter(p=>Math.abs(side*p.x-5.98)<1e-5);
      assert(Math.abs(Math.max(...seam.map(p=>p.z))-aileronEnd)<.006);
      const origin=new THREE.Vector3(...a.reference.wingPoint([side*6.01,2,.45]));
      const ray=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0));
      assert(ray.intersectObject(tip,false).length>0&&ray.intersectObject(skin,false).length===0);
      assert(tip.parent===a.group,'the red cap extends behind the hinge and stays fixed');
      const axis=aileron.userData.hingeAxis,outerHinge=axis.clone().multiplyScalar(side*span/axis.x);
      const rest=aileron.localToWorld(outerHinge.clone());
      assert(Math.abs(rest.z-aileronStart)<1e-6&&side*axis.z<-.11);
      aileron.setRotationFromAxisAngle(axis,C150.aileronLimit);
      assert(aileron.localToWorld(outerHinge).distanceTo(rest)<1e-6,'the swept hinge stays fixed when deflected');
      assert(ray.intersectObject(tip,false).length>0);
    }
  }
});

test('Cessna rib markings follow both faces of the flaps, ailerons, and elevators',()=>{
  const green=makeAircraft({livery:'classic'});
  for(const control of [...green.flaps,...green.ailerons,...green.elevators]){
    control.traverse(part=>{
      assert(!part.name.endsWith('rib markings'));
      assert(!part.geometry?.attributes.controlRibPosition);
    });
  }
  const aircraft=makeAircraft({livery:'silver-red'});
  aircraft.group.updateMatrixWorld(true);
  for(const control of [...aircraft.flaps,...aircraft.ailerons,...aircraft.elevators]){
    const [skin]=control.children,ribCoordinates=skin.geometry.attributes.controlRibPosition;
    assert(ribCoordinates&&ribCoordinates.count===skin.geometry.attributes.position.count);
    assert(ribCoordinates.array.every(Number.isFinite));
    assert.equal(skin.material.transparent,false);
    assert.equal(skin.children.length,0,'lines share the control panel depth');
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <opaque_fragment>'};
    skin.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/fwidth\(vControlRibPosition\.x\)/);
    const {value:layout}=shader.uniforms.controlRibLayout;
    assert(layout.z>1&&layout.w>0);
  }
  for(const control of aircraft.elevators){
    const {position,controlRibPosition}=control.children[0].geometry.attributes;
    const stations=new Map();
    for(let i=0;i<position.count;i++){
      const x=controlRibPosition.getX(i),z=controlRibPosition.getY(i);
      const front=controlRibPosition.getZ(i),back=controlRibPosition.getW(i);
      assert(back>front&&z>=front&&z<=back,'rib chord stays on the actual elevator skin');
      const station=stations.get(x)??{front,back,faces:new Set()};
      assert.equal(front,station.front);
      assert.equal(back,station.back);
      station.faces.add(Math.sign(position.getY(i)));
      stations.set(x,station);
    }
    assert(stations.size>2,'rib chords follow the elevator taper across stations');
    for(const {faces} of stations.values())assert(faces.has(-1)&&faces.has(1));
  }
});

test('Cessna fin thickness carries across the front half of the rudder before tapering',()=>{
  const aircraft=makeAircraft({livery:'silver-red'});
  aircraft.group.updateMatrixWorld(true);
  const fin=aircraft.group.getObjectByName('Swept vertical tail');
  const rudder=aircraft.rudder.getObjectByName('Plain rudder skin');
  const hinge=aircraft.rudder.position.z;
  const y=aircraft.reference.finPoint([0,1,0])[1];
  const rear=new THREE.Raycaster(new THREE.Vector3(0,y,6),new THREE.Vector3(0,0,-1))
    .intersectObject(rudder,false)[0].point.z;
  const thickness=(surface,z)=>{
    const hit=new THREE.Raycaster(new THREE.Vector3(2,y,z),new THREE.Vector3(-1,0,0))
      .intersectObject(surface,false)[0];
    assert(hit);
    return 2*hit.point.x;
  };
  const fixed=thickness(fin,hinge-.026),chord=rear-hinge;
  for(const fraction of [.24,.40,.5]){
    assert(Math.abs(thickness(rudder,hinge+chord*fraction)-fixed)<.001);
  }
  assert(thickness(rudder,hinge+chord*.92)<fixed*.45);
});

test('Cessna rudder trailing-edge thickness is constant through the painted tip',()=>{
  const aircraft=makeAircraft({livery:'silver-red'});
  aircraft.group.updateMatrixWorld(true);
  const skins=['Plain rudder skin','Red rudder tip'].map(name=>aircraft.rudder.getObjectByName(name));
  for(const height of [0,.5,1,1.25,1.5,1.75,1.8]){
    const y=aircraft.reference.finPoint([0,height,0])[1];
    const rear=new THREE.Raycaster(new THREE.Vector3(0,y,6),new THREE.Vector3(0,0,-1))
      .intersectObjects(skins,false)[0];
    assert(rear,`trailing edge at height ${height}`);
    const hit=new THREE.Raycaster(new THREE.Vector3(2,y,rear.point.z-.00001),new THREE.Vector3(-1,0,0))
      .intersectObjects(skins,false)[0];
    assert(hit&&Math.abs(2*hit.point.x-.0216)<.00002,`trailing-edge thickness at height ${height}`);
  }
});

test('Cessna crown rivet rows stay straight from the nose through the tailcone',()=>{
  const aircraft=makeAircraft({livery:'silver-red'});
  aircraft.group.updateMatrixWorld(true);
  const hull=aircraft.group.getObjectByName('Tapered fuselage');
  for(const x of [-.05,0,.05]){
    for(const z of [-3.34,-2.6,-1.8,-.6,.9,2.5,3.78]){
      const ray=new THREE.Raycaster(new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0));
      const hit=ray.intersectObject(hull,false)[0];
      assert(hit?.uv);
      assert(Math.abs(hit.uv.x-(z+3.4)/7.95)<1e-6);
      assert(Math.abs(hit.uv.y-(.0625-x/9))<1e-6);
    }
  }
  const hood=aircraft.group.getObjectByName('Red painted hood');
  assert.deepEqual(hood.geometry.attributes.uv.array,hull.geometry.attributes.uv.array);
});

test('Cessna nose rounds into its original intake plane',()=>{
  const aircraft=makeAircraft({livery:'silver-red'});
  aircraft.group.updateMatrixWorld(true);
  const hull=aircraft.group.getObjectByName('Tapered fuselage');
  const face=aircraft.group.getObjectByName('Cowling front face');
  const outline=hull.geometry.userData.noseOutline;
  assert.equal(outline.length,40);
  const chin=Math.min(...outline.map(([x,y])=>aircraft.bodyPoint([x,y,-3.4])[1]));
  assert(chin> -1.08&&chin< -1.05,'the lower cowling tucks up beneath the spinner');
  assert(hull.geometry.attributes.normal.array.every(Number.isFinite));
  assert(Math.abs(new THREE.Box3().setFromObject(face,true).min.z+3.4)<1e-6);
});
