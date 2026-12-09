const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function fixture(aspect=1.8,dual=false){
  const c={window:{},console,AbortController};vm.createContext(c);
  for(const file of ['vendor/three.js','engine.js','assets/camera-shuttle-outline.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const T=c.window.AlpineThree,s=Object.create(c.window.BattleScene.prototype);
  Object.assign(s,{T,cinemaSpeedPercent:100,mode:'cinematic',zoom:1,orbit:{x:0,y:0},sim:{enemy:{hull:100}},camera:new T.PerspectiveCamera(46,aspect,.5,65000),ships:{Enterprise:new T.Group(),Yorktown:new T.Group()}});
  // Operator tests isolate physical flight from director cuts.
  if(!dual)s.cinemaCamera=s.cinemaShuttleCamera;
  s.camera.position.set(0,45,235);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  s.ships.Yorktown.position.set(0,150,-1600);
  const frame=(dt=1/60,snap=false)=>{
    const position=new T.Vector3(),target=new T.Vector3();s.cinemaCamera(position,target,dt,snap);
    s.camera.position.copy(position);s.camera.lookAt(target);s.camera.updateMatrixWorld();s.frameEnterpriseLow(dt,snap);
  };
  return {s,T,frame};
}

test('four live rigs cover opening, chase, target lock, fly-by and bridge passes',()=>{
  const {s,T,frame}=fixture(1.8,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,maneuvering:true,player:{hull:100,speed:80,pitch:0,turnRate:0}});
  Object.assign(sim.enemy,{speed:80,pitch:0,turnRate:0});
  const advance=(seconds,dt=.05)=>{
    for(let i=0;i<Math.round(seconds/dt);i++){sim.time+=dt;frame(dt);}
  };
  advance(.1);
  assert.equal(s.cinemaDirector.active,0);
  advance(3.8);
  assert.equal(s.cinemaDirector.active,2);
  advance(3.5);
  assert.equal(s.cinemaDirector.active,1);
  assert.deepEqual(Array.from(s.cinemaShuttlePoses,pose=>pose.label),['8 / WIDE','9 / CHASE','0 / TARGET','- / FLY-BY']);
  assert(s.ships.Enterprise.position.clone().project(s.camera).y<0);
  advance(1);sim.lock=true;advance(.05);assert.equal(s.cinemaDirector.active,2);
  advance(3.55);assert.equal(s.cinemaDirector.active,1);
  s.event({type:'launch',from:'Enterprise',to:'Yorktown'});advance(.05);
  assert.equal(s.cinemaDirector.active,1);assert.equal(s.cinemaDirector.lastCutReason,'torpedo');
  advance(1);assert.equal(s.cinemaDirector.active,2);
  advance(3.5);s.effects=[{kind:'beam',to:'Enterprise'}];sim.player.pitch=1;advance(.05);
  assert.equal(s.cinemaDirector.active,1);assert.equal(s.cinemaDirector.lastCutReason,'evasive-broadside');
  advance(1.3);assert.equal(s.cinemaDirector.active,6);
  const flyBy=s.cinemaShuttlePoses[3].position.clone();
  s.ships.Enterprise.position.z-=160;advance(.5);
  assert(s.cinemaShuttlePoses[3].position.equals(flyBy));
  advance(2.8);assert.equal(s.cinemaDirector.active,0);
  s.cinemaManualLenses=[null,2];
  assert(s.takeCinemaCamera(1,{bridge:true}));advance(.05);
  assert.equal(s.cinemaDirector.active,1);assert.equal(s.cinemaDirector.bridge,true);
  assert.equal(s.cinemaShuttlePoses[1].label,'= / BRIDGE');
  const forwardEye=new T.Vector3(),forwardGaze=new T.Vector3();
  s.enterpriseForwardPose(forwardEye,forwardGaze);
  assert(s.cinemaShuttlePoses[1].position.equals(forwardEye));
  assert(s.cinemaShuttlePoses[1].gaze.equals(forwardGaze));
  assert.equal(s.camera.zoom,1,'Bridge has the Forward lens even after Chase was zoomed');
  const renders=[];
  s.enterpriseViewscreen={scene:{},camera:{}};s.updateBridgeIndicatorLights=()=>{};
  s.renderer={autoClear:true,render:(scene,camera)=>renders.push([scene,camera])};
  s.renderEnterpriseViewscreen();
  s.mode='forward';
  s.renderEnterpriseViewscreen();
  assert.equal(renders.length,2);
  assert.deepEqual(renders[0],renders[1],'Cinema Bridge composites the same viewscreen as Forward');
  s.mode='cinematic';
  s.takeCinemaCamera(null);advance(4.2);
  assert.equal(s.cinemaDirector.active,1);
  s.mode='tactical';advance(.05);
  assert.equal(s.cinemaDirector.active,0);
});

test('Fly-by personality changes its standby shot and capacity caps travel to it',()=>{
  const {s,frame}=fixture(1.8,true);
  s.liveCinemaRig=true;
  Object.assign(s.sim,{time:0,running:true,player:{hull:100,speed:0,pitch:0,turnRate:0}});
  Object.assign(s.sim.enemy,{speed:0,pitch:0,turnRate:0});
  s.cinemaPersonalities=[0,1,1,1].map(value=>({value,automatic:false}));
  s.cinemaSpeedPercents=[200,75,75,0];
  frame(0);
  const flyBy=s.cinemaLiveFeeds[6],initial=flyBy.position.clone();
  s.cinemaPersonalities[3].value=0;
  frame(.1);
  assert(flyBy.position.equals(initial));
  assert(s.cinemaDirector.flyByDestination.y>initial.y);
  s.cinemaSpeedPercents[3]=40;
  frame(.1);
  assert(flyBy.position.distanceTo(initial)>0);
  assert(flyBy.velocity.length()<=flyBy.maxSpeed+1e-8);
  assert.equal(flyBy.maxSpeed,120);
});

test('live Fly-by accelerates, pans gradually and brakes into its shot',()=>{
  const {s,frame}=fixture(1.8,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,player:{hull:100}});
  frame(0);
  const flyBy=s.cinemaLiveFeeds[6],start=flyBy.position.clone(),firstAim=flyBy.gaze.clone();
  for(const ship of Object.values(s.ships))ship.position.z+=400;
  const advance=count=>{
    for(let i=0;i<count;i++){sim.time+=.1;frame(.1);}
  };
  advance(1);
  assert(flyBy.position.distanceTo(start)>0);
  assert(flyBy.velocity.length()<=17.5+1e-8,'the first move is limited by acceleration');
  assert(flyBy.gaze.angleTo(firstAim)<.035,'a new angle is picked up with a gradual pan');
  advance(6);
  const speed=flyBy.velocity.length(),beforeTake=flyBy.position.clone();
  assert(speed>40&&speed<flyBy.maxSpeed);
  assert(s.takeCinemaCamera(6));advance(1);
  assert(flyBy.position.distanceTo(beforeTake)>0,'the shuttle coasts after going live');
  assert(flyBy.velocity.length()<speed,'the shuttle brakes into the shot');
  advance(40);
  assert.equal(flyBy.velocity.length(),0);
  const settled=flyBy.position.clone();
  advance(5);
  assert(flyBy.position.equals(settled),'the settled fly-by holds its vantage point');
});

test('live automatic shots survive a replacement cue and battle ending for at least one second',()=>{
  const {s,frame}=fixture(1.8,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,player:{hull:100}});
  const advance=seconds=>{
    for(let i=0;i<Math.round(seconds/.05);i++){sim.time+=.05;frame(.05);}
  };
  advance(4.5);
  s.cueLiveCinema(2,'reaction',.4,4);
  assert(s.cinemaLiveCue.until-s.cinemaLiveCue.stages[0].start>=1);
  advance(.6);
  assert.equal(s.cinemaDirector.active,2);
  const cutTime=sim.time-s.cinemaDirector.held;
  s.cueLiveCinema(0,'impact',2,5);
  for(let i=0;i<24&&s.cinemaDirector.active===2;i++)advance(.05);
  assert.equal(s.cinemaDirector.active,0);
  assert(sim.time-cutTime>=1-1e-9,'even a higher-priority cue must wait for the current shot');

  sim.running=false;sim.result='defeat';
  advance(.9);
  assert(s.holdLiveEnding(),'keep the shot on air over the start of the ending');
  advance(.15);
  assert(!s.holdLiveEnding());
});

test('live Fly-by and Target follow the screen direction last shown by Wide',()=>{
  const {s,T,frame}=fixture(1.8,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,player:{hull:100}});
  s.ships.Yorktown.position.set(0,0,-900);
  const advance=seconds=>{
    for(let i=0;i<Math.round(seconds/.05);i++){sim.time+=.05;frame(.05);}
  };
  const sideOf=index=>{
    const a=s.ships.Enterprise.position,b=s.ships.Yorktown.position;
    const axis=b.clone().sub(a).cross(new T.Vector3(0,1,0)).normalize();
    return Math.sign(s.cinemaLiveFeeds[index].position.clone().sub(a.clone().lerp(b,.5)).dot(axis));
  };
  advance(.1);
  const initial=sideOf(0);
  assert.equal(s.cinemaDirector.liveActionSign,initial);
  assert.equal(sideOf(2),initial);
  assert.equal(sideOf(6),initial);
  s.takeCinemaCamera(1);advance(.1);
  s.ships.Yorktown.position.z=900;
  advance(.1);
  assert.equal(sideOf(0),-initial);
  assert.equal(s.cinemaDirector.liveActionSign,initial,'a reversal off air cannot reset continuity');
  s.takeCinemaCamera(null);
  s.cinemaSpeedPercents=[200,75,0,75];
  s.cueLiveCinema(2,'test-action',2,5);
  advance(1);
  assert.equal(s.cinemaDirector.active,0,'cut to Wide first when Target has crossed the line');
  advance(.1);
  assert.equal(s.cinemaDirector.liveActionSign,-initial);
  assert.equal(s.cinemaDirector.active,0,'hold Wide long enough to show the reversal');
  s.takeCinemaCamera(0);
  s.cinemaSpeedPercents[2]=75;
  advance(10);
  s.takeCinemaCamera(null);
  for(const index of [2,6]){
    s.cueLiveCinema(index,'test-action',8,5);
    advance(2.5);
    assert.equal(s.cinemaDirector.active,index);
    assert.equal(sideOf(index),sideOf(0));
  }
});

test('the establishing master tightens around both ships and frames K7 and the planet',()=>{
  const {s,T,frame}=fixture(1.5,true);
  s.liveCinemaRig=true;
  Object.assign(s.sim,{time:0,running:true,maneuvering:true,player:{hull:100},
    station:{x:-350,y:-35,z:-530,radius:190},planet:{x:-13000,y:-3000,z:-18000,radius:2800}});
  frame(.05);
  const a=s.ships.Enterprise.position,b=s.ships.Yorktown.position;
  const {station,planet}=s.sim;
  const assertVisible=point=>{
    const p=point.clone().project(s.camera);
    assert(Math.abs(p.x)<.96&&Math.abs(p.y)<.96&&p.z>-1&&p.z<1);
    return p;
  };
  const ships=[assertVisible(a),assertVisible(b)];
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    assertVisible(new T.Vector3(station.x+x*station.radius,station.y+y*station.radius,station.z+z*station.radius));
  }
  const backdrop=s.cinemaDirector.masterBackdrop,planetCenter=assertVisible(backdrop);
  for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){
    assertVisible(backdrop.clone().add(new T.Vector3(x,y,0).applyQuaternion(s.camera.quaternion).multiplyScalar(planet.radius)));
  }
  assert(planetCenter.y>Math.max(...ships.map(point=>point.y)));
  assert(s.camera.position.distanceTo(a.clone().lerp(b,.5))<2350,'the establishing shuttle moves closer than the old wide shot');
});

test('live Wide moves in after the opening and pulls back after a confirmed hit',()=>{
  const {s,T,frame}=fixture(1.5,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,maneuvering:true,player:{hull:100,x:0,y:0,z:0}});
  s.ships.Yorktown.position.set(0,180,-800);
  for(const ship of Object.values(s.ships)){
    ship.add(new T.Mesh(new T.BoxGeometry(200,100,240),new T.MeshBasicMaterial()));
  }
  s.ships.Yorktown.rotation.set(.17,-.3,.12);
  const advance=seconds=>{
    for(let i=0;i<Math.round(seconds/.05);i++){sim.time+=.05;frame(.05);}
  };
  const mid=s.ships.Enterprise.position.clone().lerp(s.ships.Yorktown.position,.5);
  const range=()=>s.cinemaShuttlePoses[0].position.distanceTo(mid);
  advance(.05);const opening=range();
  advance(3);assert(range()>opening*.95);
  for(let i=0;i<700&&s.cinemaDirector.lastCutReason!=='close-pair';i++)advance(.05);
  assert.equal(s.cinemaDirector.active,0);
  assert.equal(s.cinemaDirector.lastCutReason,'close-pair');
  advance(1);
  const close=range();
  assert(close<opening*.75,'the Wide shuttle physically closes the distance');
  const assertCrop=()=>{
    const projected=Object.values(s.ships).flatMap(ship=>
      s.cinemaSubjectBounds.get(ship).map(point=>ship.localToWorld(point.clone()).project(s.camera)));
    for(const axis of ['x','y']){
      const low=Math.min(...projected.map(point=>point[axis])),high=Math.max(...projected.map(point=>point[axis]));
      assert(low>-.76&&high<.76,'both hulls fit with room at the edges');
      assert(Math.abs(high+low)<.08,'the combined hulls are centered in the visible frame');
    }
    const span=axis=>Math.max(...projected.map(point=>point[axis]))-Math.min(...projected.map(point=>point[axis]));
    assert(Math.max(span('x'),span('y'))>1.2,'the pair fills at least 60 percent of a frame dimension');
  };
  assertCrop();
  for(let i=0;i<10;i++)frame(0);
  assert.equal(range(),close,'paused frames hold the camera position');
  s.takeCinemaCamera(0);
  s.panelProjection={visibleWidth:750,visibleHeight:600};
  s.host={getBoundingClientRect:()=>({width:1000,height:800})};
  advance(4);s.expandPanelView();assertCrop();
  s.panelProjection=null;advance(4);
  s.takeCinemaCamera(null);
  s.addHullScar=s.burst=()=>{};
  s.event({type:'impact',ship:'Yorktown',weapon:'phaser',hullDamage:8});
  advance(1);assert.equal(s.cinemaDirector.active,2);
  advance(2.2);assert.equal(s.cinemaDirector.active,0);
  assert(range()>close+200,'Wide gains context during the damage pullback');
  advance(14);assert(range()<close+120,'the camera closes in again after the aftermath at its configured speed');
});

test('live Chase, Target and Fly-by default to 75 percent and Chase translation respects the cap',()=>{
  const {s,T,frame}=fixture(1.8,true);
  s.liveCinemaRig=true;
  Object.assign(s.sim,{time:0,running:true,player:{hull:100}});
  frame(.1);
  s.takeCinemaCamera(0);
  for(let i=0;i<60;i++)frame(.1);
  const expected=225;
  for(const index of [1,2,6])assert.equal(s.cinemaLiveFeeds[index].maxSpeed,expected);
  const chase=s.cinemaLiveFeeds[1],previous=chase.position.clone(),initialSpeed=chase.velocity.length();
  s.ships.Enterprise.position.add(new T.Vector3(0,0,-35));
  frame(.1);
  assert(chase.velocity.length()<=initialSpeed+17.5+1e-8,'Chase builds speed when Enterprise pulls away');
  assert(chase.position.distanceTo(previous)<expected*.1);
  for(let i=0;i<30;i++){
    const before=chase.position.clone();
    s.ships.Enterprise.position.z-=35;frame(.1);
    assert(chase.position.distanceTo(before)<=expected*.1+1e-8);
  }
  assert(chase.velocity.length()>expected*.95,'Chase builds toward its configured top speed');
});

test('settled live Chase pushes in and drifts toward Wide at a fixed focal length',()=>{
  const {s,frame}=fixture(1.8,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,player:{hull:100}});
  const advance=seconds=>{
    for(let i=0;i<Math.round(seconds/.05);i++){sim.time+=.05;frame(.05);}
  };
  advance(3);
  assert(s.takeCinemaCamera(1));
  advance(.25);
  const chase=s.cinemaLiveFeeds[1],start=chase.position.clone(),lens=chase.lensZoom;
  const wideSide=Math.sign(s.cinemaLiveFeeds[0].position.x);
  advance(7.5);
  assert(chase.position.z<start.z-40,'Chase dollies closer behind Enterprise');
  assert((chase.position.x-start.x)*wideSide>20,'Chase slides toward the side shown by Wide');
  assert.equal(chase.lensZoom,lens);
  const close=chase.position.clone();
  for(let i=0;i<5;i++)frame(0);
  assert(chase.position.equals(close),'a paused shot holds its position');
  advance(5);
  assert(chase.position.z>close.z+25,'the camera eases back out as the shot continues');
  s.ships.Enterprise.position.z-=400;
  const phase=s.cinemaDirector.chaseDrift;
  advance(.1);
  assert.equal(s.cinemaDirector.chaseDrift,phase,'Chase catches up before resuming the move');
});

test('live Chase and Target can fly tighter shots while keeping the tracked hull in frame',()=>{
  const {s,T,frame}=fixture(1.8,true);
  s.liveCinemaRig=true;
  Object.assign(s.sim,{time:0,running:true,player:{hull:100}});
  s.cinemaPersonalities=[0,1,1,1].map(value=>({value,automatic:false}));
  s.ships.Yorktown.position.set(0,0,-800);
  s.ships.Enterprise.add(new T.Mesh(new T.BoxGeometry(140,70,200),new T.MeshBasicMaterial()));
  s.ships.Yorktown.add(new T.Mesh(new T.BoxGeometry(108,46,150),new T.MeshBasicMaterial()));
  const advance=seconds=>{
    for(let i=0;i<Math.round(seconds/.1);i++){s.sim.time+=.1;frame(.1);}
  };
  advance(4);
  for(const [index,name,maxRange] of [[1,'Enterprise',300],[2,'Yorktown',205]]){
    s.takeCinemaCamera(index);advance(7);
    const ship=s.ships[name],eye=s.cinemaLiveFeeds[index].position;
    const range=eye.distanceTo(s.cinemaSubject(ship));
    assert(range<maxRange,name+' gets physically closer, distance '+range);
    for(const corner of s.cinemaSubjectBounds.get(ship)){
      const point=ship.localToWorld(corner.clone()).project(s.camera);
      assert(Math.abs(point.x)<.95&&Math.abs(point.y)<.95&&point.z>-1&&point.z<1,name+' stays in frame');
    }
  }
});

test('live Chase swings around an Enterprise turn and pans into the new angle',()=>{
  const {s,T,frame}=fixture(1.8,true);
  s.liveCinemaRig=true;
  Object.assign(s.sim,{time:0,running:true,player:{hull:100}});
  for(let i=0;i<45;i++)frame(.1);
  s.takeCinemaCamera(1);
  const chase=s.cinemaLiveFeeds[1],before=chase.position.clone(),gaze=chase.gaze.clone();
  s.ships.Enterprise.rotation.y=-Math.PI/2;
  const aft=new T.Vector3(0,0,1).applyQuaternion(s.ships.Enterprise.quaternion);
  frame(.1);
  assert(chase.position.distanceTo(before)<5,'Chase carries its momentum into the turn');
  assert(chase.gaze.angleTo(gaze)<.035,'the aim eases into the pan');
  let mostSideTravel=0;
  for(let i=0;i<75;i++){
    frame(.1);
    mostSideTravel=Math.max(mostSideTravel,Math.abs(chase.position.x-before.x));
    assert(chase.velocity.length()<=chase.maxSpeed+1e-8);
  }
  assert(mostSideTravel>180&&chase.position.dot(aft)>190,'the shuttle swings around to the new aft quarter');
  assert(chase.gaze.angleTo(gaze)>.5,'the camera follows Enterprise into the new angle');
});

test('live Wide eases into a new aim even with its shuttle stopped',()=>{
  const {s,frame}=fixture(1.8,true);
  s.liveCinemaRig=true;
  s.cinemaSpeedPercents=[0,75,75,75];
  Object.assign(s.sim,{time:0,running:true,player:{hull:100}});
  frame(.05);
  s.takeCinemaCamera(0);
  const wide=s.cinemaLiveFeeds[0],eye=wide.position.clone(),initialAim=wide.gaze.clone(),lens=wide.lensZoom;
  for(const ship of Object.values(s.ships)){ship.position.x+=1300;ship.position.z-=600;}
  frame(.05);
  assert(wide.gaze.angleTo(initialAim)<.01,'Wide begins the pan with limited angular acceleration');
  const firstAim=wide.gaze.clone();
  frame(0);
  assert(wide.gaze.angleTo(firstAim)<1e-7,'the aim holds through a paused frame');
  for(let i=0;i<100;i++){s.sim.time+=.05;frame(.05);}
  assert(wide.gaze.angleTo(initialAim)>.2,'Wide settles into the redirected view');
  assert(wide.position.equals(eye));
  assert.equal(wide.lensZoom,lens);
});

test('live Wide respects its speed slider during Fly-by spacing moves with a fixed lens',()=>{
  const {s,T,frame}=fixture(1.8,true),sim=s.sim;
  s.liveCinemaRig=true;
  Object.assign(sim,{time:0,running:true,player:{hull:100},planet:{x:-13000,y:-3000,z:-18000,radius:2800}});
  s.ships.Yorktown.position.set(0,0,-500);
  const advance=seconds=>{
    for(let i=0;i<Math.round(seconds/.05);i++){
      const before=s.cinemaLiveFeeds?.[0]?.position.clone();
      sim.time+=.05;frame(.05);
      const wide=s.cinemaLiveFeeds[0];
      if(before)assert(before.distanceTo(wide.position)<=wide.maxSpeed*.05+1e-8);
      assert(wide.velocity.length()<=wide.maxSpeed+1e-8);
    }
  };
  advance(25);s.takeCinemaCamera(6);advance(.05);
  const wide=s.cinemaLiveFeeds[0],flyBy=s.cinemaLiveFeeds[6];
  const mid=s.ships.Enterprise.position.clone().lerp(s.ships.Yorktown.position,.5);
  const side=wide.gaze.clone().setY(0).normalize().negate();
  const firstRange=wide.position.distanceTo(mid),fixedLens=wide.lensZoom;
  s.cinemaSpeedPercents=[0,75,75,75];
  const stopped=wide.position.clone();
  flyBy.position.copy(mid).add(new T.Vector3(0,0,1600));
  advance(.2);
  assert(wide.position.equals(stopped),'at zero percent even a spacing correction must wait');
  s.cinemaSpeedPercents[0]=100;
  for(const offset of [new T.Vector3(0,0,1600),side.clone().multiplyScalar(1500)]){
    flyBy.position.copy(mid).add(offset);
    advance(30);
    assert(wide.position.distanceTo(mid)>=flyBy.position.distanceTo(mid)+99.99);
    assert(wide.position.clone().sub(flyBy.position).dot(side)>=99.99);
    assert.equal(wide.lensZoom,fixedLens);
  }
  s.takeCinemaCamera(0);advance(40);
  assert(wide.position.distanceTo(mid)<firstRange+10,'Wide moves back in once Fly-by clears');
  assert.equal(wide.lensZoom,fixedLens);
});

test('damage rack focus stays on the current feed and is occasional, visible-subject only',()=>{
  const {s,frame}=fixture(1.8,true);frame(.1,true);s.clock=30;s.project=()=>({visible:true});
  s.cinemaDirector.active=0;s.cinemaDirector.held=20;
  assert(s.startCinemaRackFocus('Yorktown'));const rack=s.cinemaRackFocus;
  assert.equal(rack.name,'Yorktown');assert.equal(rack.camera,0);assert.equal(s.startCinemaRackFocus('Enterprise'),false);
  for(let i=0;i<15;i++)frame(.1);assert.equal(s.cinemaDirector.active,0,'the director holds the rack-focus shot');
  s.cinemaRackFocus=null;s.clock=40;assert.equal(s.startCinemaRackFocus('Yorktown'),false,'cooldown prevents repeated pulls');
  s.clock=60;s.project=()=>({visible:false});assert.equal(s.startCinemaRackFocus('Yorktown'),false,'offscreen damage cannot trigger a pull');
  s.mode='tactical';s.project=()=>({visible:true});assert.equal(s.startCinemaRackFocus('Yorktown'),false);
});

test('extreme close-ups cut to another safe camera even during a manual take and rack focus',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[0,0,0];
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
  s.ships.Enterprise.position.set(-500,0,0);s.ships.Yorktown.position.set(500,0,0);s.camera.position.set(0,200,2500);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(.1);
  const synchronize=s.synchronizeCinemaTrackers.bind(s);s.synchronizeCinemaTrackers=(states,...args)=>{synchronize(states,...args);states[1].lensZoom=20;};
  s.takeCinemaCamera(1);s.cinemaRackFocus={age:0,camera:1};frame(0);assert.equal(s.cinemaDirector.active,1,'paused previews do not advance the director');
  frame(.05);assert.equal(s.cinemaDirector.active,0);assert.equal(s.cinemaDirector.manual,null);assert.equal(s.cinemaRackFocus,null);assert.equal(s.cinemaDirector.lastCutReason,'extreme-zoom');
  for(let i=0;i<20;i++){frame(.05);assert.notEqual(s.cinemaDirector.active,1,'an oversized feed cannot be selected again');}
});

test('extreme-zoom detection measures hull coverage rather than long-lens magnification',()=>{
  const {s,T}=fixture(1.8,true),ship=s.ships.Enterprise;ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
  const state={position:new T.Vector3(0,0,8000),gaze:new T.Vector3(0,0,-1),lensZoom:12,focus:'Enterprise'};
  assert.equal(s.cinemaExtremeZoom(state,1),false,'a distant ship remains well framed with a long lens');
  state.position.z=350;assert.equal(s.cinemaExtremeZoom(state,1),true,'the same lens becomes an extreme close-up nearby');
});

test('director zoom affects only the current feed and survives its automatic lens updates',()=>{
  const {s,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,.35,.55].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[0,0,0];frame(.1);
  s.takeCinemaCamera(1);const before=s.cinemaSecondTracking.lensZoom;assert(s.adjustCinemaZoom(1));frame(0);
  assert(s.cinemaSecondTracking.lensZoom>before*1.1);assert(s.cinemaZoomFactors[1]>1);assert.equal(s.cinemaZoomFactors[0],1);assert.equal(s.cinemaZoomFactors[2],1);
  const factor=s.cinemaZoomFactors[1];frame(.05);assert.equal(s.cinemaZoomFactors[1],factor);
  for(const index of [0,2,3,4,5]){s.cinemaDirector.active=index;assert(s.adjustCinemaZoom(-1));assert(s.cinemaZoomFactors[index]<1);assert.equal(s.cinemaZoomFactors[1],factor);}
  s.mode='tactical';assert.equal(s.adjustCinemaZoom(1),false);
});

test('manual Camera A zoom keeps both full hulls inside its middle 80 percent',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,.35,.55].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[0,0,0];
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
  s.ships.Enterprise.position.set(-400,0,0);s.ships.Yorktown.position.set(400,0,0);s.camera.position.set(0,200,1600);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(.1);s.takeCinemaCamera(0);
  for(let i=0;i<30;i++){
    s.adjustCinemaZoom(1);frame(.05);
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){const point=ship.localToWorld(corner.clone()).project(s.camera);assert(Math.abs(point.x)<=.801&&Math.abs(point.y)<=.801);}
  }
});

test('director overrides hold their camera and absolute zoom until Auto resumes',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,.35,.55].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[0,0,0];
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
  s.ships.Enterprise.position.set(-500,0,0);s.ships.Yorktown.position.set(500,0,0);s.camera.position.set(0,200,2500);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(.1);const synchronize=s.synchronizeCinemaTrackers.bind(s);
  s.synchronizeCinemaTrackers=(states,...args)=>{synchronize(states,...args);states[1].lensZoom=30;};
  assert(s.takeCinemaCamera(1,{override:true}));for(let i=0;i<100;i++){frame(.05);assert.equal(s.cinemaDirector.active,1,'automatic suggestions cannot replace a director take');}
  s.takeCinemaCamera(null);frame(.05);assert.notEqual(s.cinemaDirector.active,1,'Auto restores extreme-zoom cutaways');
  s.synchronizeCinemaTrackers=synchronize;s.takeCinemaCamera(2,{override:true});s.adjustCinemaZoom(1);const zoom=s.cinemaThirdTracking.lensZoom;
  for(let i=0;i<100;i++)frame(.05);assert(Math.abs(s.cinemaThirdTracking.lensZoom-zoom)<1e-8,'manual zoom is not changed by operator suggestions');
  s.takeCinemaCamera(null);assert.equal(s.cinemaManualLenses,null);assert.equal(s.cinemaZoomFactors,null);assert.equal(s.cinemaDirector.manualOverride,false);
});

test('every cinema feed supports a manual lens up to 64x',()=>{
  const {s,frame}=fixture(1.8,true);frame(.1);const states=[s.cinemaTracking,s.cinemaSecondTracking,s.cinemaThirdTracking,s.cinemaPOV,s.cinemaChaseViews[4],s.cinemaChaseViews[5]];
  for(let index=0;index<6;index++){
    s.cinemaDirector.active=index;if(index===0)states[0].safeLensZoom=64;
    for(let step=0;step<100;step++)assert(s.adjustCinemaZoom(1));
    assert(Math.abs(states[index].lensZoom-64)<1e-7,'feed '+index+' reaches its increased ceiling');assert(s.cinemaDirector.manualOverride);
  }
});

test('Cameras B and C choose port for the right-hand subject and starboard for the left-hand subject',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,1,1].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[0,75,75];
  s.ships.Enterprise.position.set(-1200,0,0);s.ships.Yorktown.position.set(1200,0,0);s.camera.position.set(0,250,4000);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(.05);
  assert.equal(s.cinemaSubjectHullSide({},'Yorktown'),-1);assert.equal(s.cinemaSubjectHullSide({},'Enterprise'),1);
  for(let i=0;i<500;i++)frame(.05);
  let local=s.cinemaThirdTracking.position.clone().sub(s.cinemaSubject(s.ships.Yorktown)).applyQuaternion(s.ships.Yorktown.quaternion.clone().invert());assert(local.x<0&&local.z>0,'right-hand Yorktown is shown from port aft');
  local=s.cinemaSecondTracking.position.clone().sub(s.cinemaSubject(s.ships.Enterprise)).applyQuaternion(s.ships.Enterprise.quaternion.clone().invert());assert(local.x>0&&local.z>0,'left-hand Enterprise is shown from starboard aft');
  s.ships.Enterprise.position.x=1200;s.ships.Yorktown.position.x=-1200;
  frame(.05);assert.equal(s.cinemaThirdTracking.hullViewSide,-1,'one crossing sample does not snap the camera side');
  for(let i=0;i<800;i++){const states=[s.cinemaSecondTracking,s.cinemaThirdTracking],before=states.map(state=>state.position.clone());frame(.05);states.forEach((state,index)=>assert(state.position.distanceTo(before[index])<=state.maxSpeed*.05+1e-5));}
  local=s.cinemaThirdTracking.position.clone().sub(s.cinemaSubject(s.ships.Yorktown)).applyQuaternion(s.ships.Yorktown.quaternion.clone().invert());assert(local.x>0&&local.z>0,'left-hand Yorktown is shown from starboard aft');
  local=s.cinemaSecondTracking.position.clone().sub(s.cinemaSubject(s.ships.Enterprise)).applyQuaternion(s.ships.Enterprise.quaternion.clone().invert());assert(local.x<0&&local.z>0,'right-hand Enterprise is shown from port aft');
  assert.equal(s.cinemaSubjectHullSide({},'Enterprise'),-1,'the same rule also applies to Enterprise as the subject');
});
test('operator personalities drift independently over minutes and manual values stay fixed',()=>{
  const {s}=fixture(1.8,true);
  s.cinemaPersonalities=[.15,.35,.55].map((value,index)=>({value,automatic:index!==1,phase:Math.acos(1-2*value),period:[280,340,310][index]}));
  const range=[[1,0],[1,0],[1,0]];
  for(let i=0;i<3500;i++){
    const before=s.cinemaPersonalities.map(p=>p.value);s.updateCinemaPersonalities(.1);
    s.cinemaPersonalities.forEach((p,index)=>{range[index][0]=Math.min(range[index][0],p.value);range[index][1]=Math.max(range[index][1],p.value);if(index>0)assert(Math.abs(p.value-before[index])<.0012,'no abrupt personality jumps');});
  }
  assert.equal(s.cinemaPersonalities[1].value,.35);
  assert.equal(s.cinemaPersonalities[0].value,0);assert.equal(s.cinemaPersonalities[0].automatic,false);
  for(const i of [2]){assert(range[i][0]<.001);assert(range[i][1]>.999);}
  const paused=s.cinemaPersonalities.map(p=>p.value);s.updateCinemaPersonalities(0);assert.deepEqual(s.cinemaPersonalities.map(p=>p.value),paused);
});

test('B and C can include a distant opponent in a trailing shot without losing their primary ship',()=>{
  for(const [index,key,name,other] of [[1,'cinemaSecondTracking','Enterprise','Yorktown'],[2,'cinemaThirdTracking','Yorktown','Enterprise']]){
    const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,1,1].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[0,0,0];
    for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(120,45,180),new T.MeshBasicMaterial()));
    s.ships[name].position.set(200,0,0);s.ships[other].position.set(-200,0,-2100);s.camera.position.set(2000,400,2500);s.camera.lookAt(0,0,-1000);s.camera.updateMatrixWorld();frame(.05);
    s[key].position.copy(s.cinemaSubject(s.ships[name])).add(new T.Vector3(-300,100,650));s[key].velocity.set(0,0,0);s[key].nextRelocation=Infinity;
    s.takeCinemaCamera(index,{override:true});for(let i=0;i<200;i++)frame(.05);
    assert.equal(s[key].focus,name);assert(s[key].framingPair,'the distant opponent is included when the angle fits');
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){const point=ship.localToWorld(corner.clone()).project(s.camera);assert(Math.abs(point.x)<.99&&Math.abs(point.y)<.99,'both complete ships remain in the shot');}
  }
});

test('returning a director camera to auto zoom clears only its own zoom and marquee framing',()=>{
  const {s,frame}=fixture(1.8,true);frame(.05);s.takeCinemaCamera(1,{override:true});s.adjustCinemaZoom(1);const bZoom=s.cinemaManualLenses[1];
  s.takeCinemaCamera(2,{override:true});s.adjustCinemaZoom(1);s.cinemaDirectorPans=[null,null,{x:.2,y:.1,zoom:2}];s.cinemaMarqueeFrames=[false,false,true];
  assert(s.resetCinemaZoom());assert.equal(s.cinemaManualLenses[2],undefined);assert.equal(s.cinemaDirectorPans[2],undefined);assert.equal(s.cinemaMarqueeFrames[2],undefined);assert.equal(s.cinemaZoomFactors[2],1);
  assert.equal(s.cinemaManualLenses[1],bZoom);assert.equal(s.cinemaDirector.active,2);assert.equal(s.cinemaDirector.manual,2);assert(s.cinemaDirector.manualOverride);
});

test('director drag pan follows the pointer and belongs only to the live feed',()=>{
  const {s,T,frame}=fixture(1.8,true);frame(.05);s.takeCinemaCamera(1,{override:true});frame(0);
  const world=new T.Vector3(0,0,0).unproject(s.camera),projection=s.camera.projectionMatrix.clone();
  assert(s.panCinemaCamera(.1,-.05));s.applyCinemaDirectorPan();const point=world.clone().project(s.camera);
  assert(Math.abs(point.x-.2)<1e-8&&Math.abs(point.y-.1)<1e-8,'the picture follows a rightward and upward drag');
  assert.equal(s.cinemaDirector.manual,1);assert(s.cinemaDirector.manualOverride);assert.equal(s.cinemaDirectorPans[2],undefined);
  s.resetCinemaZoom();s.camera.projectionMatrix.copy(projection);s.camera.projectionMatrixInverse.copy(projection).invert();s.applyCinemaDirectorPan();const reset=world.project(s.camera);assert(Math.abs(reset.x)<1e-8&&Math.abs(reset.y)<1e-8);
  s.mode='tactical';assert.equal(s.panCinemaCamera(.1,.1),false);
});

test('Camera A remains cautious even when a reckless setting is requested',()=>{
  const {s,T,frame}=fixture(1.8,true);
  s.cinemaPersonalities=[0,0,1].map(value=>({value,automatic:false}));
  s.cinemaSpeedPercents=[0,100,100];
  s.ships.Enterprise.position.set(-500,0,0);s.ships.Yorktown.position.set(500,0,0);
  s.camera.position.set(0,180,1400);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  frame(.1);s.cinemaTracking.pairZoom={next:Infinity,until:0,active:false};
  for(let i=0;i<120;i++)frame(.1);
  const anchor=s.cinemaTracking.position.clone(),wide=s.cinemaTracking.lensZoom;
  s.cinemaPersonalities[0].value=1;
  for(let i=0;i<120;i++){frame(.1);assert(s.cinemaTracking.position.distanceTo(anchor)<1e-9);assert.equal(s.cinemaTracking.velocity.length(),0);}
  assert.equal(s.cinemaPersonalities[0].value,0);assert.equal(s.cinemaPersonality(0),0);assert(Math.abs(s.cinemaTracking.lensZoom-wide)<.001,'A keeps its cautious baseline lens');
  assert(Math.abs(s.cinemaSecondTracking.lensZoom-s.cinemaThirdTracking.lensZoom)>.1,'B and C choose their own lens settings');
  for(const ship of Object.values(s.ships))ship.position.add(new T.Vector3(8000,500,0));
  for(let i=0;i<40;i++){frame(.1);assert(s.cinemaTracking.position.distanceTo(anchor)<1e-9);assert(!s.cinemaTracking.relocation,'zero capacity keeps A still without a relocation cut');}
  s.setCamera('chase');s.setCamera('cinematic');frame(.1);assert(s.cinemaTracking.position.distanceTo(anchor)<1e-9,'switching views retains A anchor');
});

test('Shuttle A repositions smoothly for both moving ships while retaining cautious safe framing',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,.35,.55].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[200,100,100];
  s.sim.player={heading:90,pitch:0,speed:120,hull:100};Object.assign(s.sim.enemy,{heading:90,pitch:0,speed:120});
  for(const ship of Object.values(s.ships)){ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));ship.rotation.y=-Math.PI/2;}
  s.ships.Enterprise.position.set(-400,0,0);s.ships.Yorktown.position.set(400,0,0);s.camera.position.set(0,200,1600);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  frame(.05);s.takeCinemaCamera(0);const start=s.cinemaTracking.position.clone();
  for(let i=0;i<600;i++){
    const previous=s.cinemaTracking.position.clone();for(const ship of Object.values(s.ships))ship.position.x+=6;frame(.05);const state=s.cinemaTracking;
    if(i<90)assert(state.position.distanceTo(start)<1e-8,'the opening establishing shot stays steady');
    assert(state.position.distanceTo(previous)<=state.maxSpeed*.05+1e-6,'repositioning obeys the shuttle speed limit');assert(!state.relocation,'A flies to its shot without teleporting');assert.equal(s.cinemaPersonality(0),0);
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){const point=ship.localToWorld(corner.clone()).project(s.camera);assert(Math.abs(point.x)<=.801&&Math.abs(point.y)<=.801,'both complete ships stay within the middle 80 percent');}
  }
  assert(s.cinemaTracking.position.distanceTo(start)>1000,'A follows the pair to a new shooting position');assert.equal(s.cinemaTracking.focus,'pair');
  const paused=s.cinemaTracking.position.clone();for(let i=0;i<20;i++)frame(0);assert(s.cinemaTracking.position.distanceTo(paused)<1e-8,'pause freezes A flight');
});

test('Shuttle A can reverse away from spreading ships while keeping both in the safe frame',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,.35,.55].map(value=>({value,automatic:false}));s.cinemaSpeedPercents=[200,100,100];
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
  s.ships.Enterprise.position.set(-1400,0,0);s.ships.Yorktown.position.set(1400,0,0);s.camera.position.set(0,200,1600);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  frame(.05);s.takeCinemaCamera(0);const start=s.cinemaTracking.position.clone();let reversed=false;
  for(let i=0;i<180;i++){
    frame(.05);const state=s.cinemaTracking;
    if(state.reversing&&state.velocity.dot(state.gaze)<-1)reversed=true;
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){const point=ship.localToWorld(corner.clone()).project(s.camera);assert(Math.abs(point.x)<=.801&&Math.abs(point.y)<=.801);}
  }
  assert(reversed,'A backs away while looking into the action');assert(s.cinemaTracking.position.z>start.z+100);assert.equal(s.cinemaTracking.focus,'pair');
});

test('rear-quarter Cinema chase holds a closer view of Enterprise',()=>{
  const {s,frame}=fixture(1.8,true);frame(.05);const state=s.cinemaChaseView(5,.05),distance=state.position.distanceTo(s.ships.Enterprise.position);
  assert(distance>130&&distance<220,'the quarter chase is close without placing the camera inside Enterprise');
});

test('Camera A fits both full hulls within the current windows middle 80 percent',()=>{
  for(const expanded of [false,true])for(const risk of [0,.5,1]){
    const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[risk,.3,.6].map(value=>({value,automatic:false}));
    for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
    s.ships.Enterprise.position.set(-400,80,0);s.ships.Yorktown.position.set(400,-80,-200);
    s.camera.position.set(0,180,1600);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
    if(expanded){s.host={clientWidth:1600,clientHeight:1000,getBoundingClientRect:()=>({width:1600,height:1000})};s.panelProjection={width:1200,height:1200/1.8,visibleWidth:1200,visibleHeight:1200/1.8};}
    for(let i=0;i<200;i++)frame(.1);
    const state=s.cinemaTracking,pose=s.cinemaShuttlePoses[0],camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);
    camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.zoom=state.lensZoom;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    if(expanded)s.expandPanelView.call({host:s.host,panelProjection:s.panelProjection,camera});
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){
      const point=ship.localToWorld(corner.clone()).project(camera);assert(Math.abs(point.x)<=.81&&Math.abs(point.y)<=.81&&point.z>-1&&point.z<1,'both hulls remain in the central 80 percent: '+JSON.stringify({risk,expanded,point:point.toArray()}));
    }
  }
});

test('Camera A occasionally pushes into a safe two-ship close view and widens when they separate',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaPersonalities=[.2,.3,.6].map(value=>({value,automatic:false}));
  s.cinemaSpeedPercents=[0,100,100];
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(180,70,230),new T.MeshBasicMaterial()));
  s.ships.Enterprise.position.set(-250,0,0);s.ships.Yorktown.position.set(250,0,0);
  s.camera.position.set(0,200,5000);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  frame(.05);s.takeCinemaCamera(0);const anchor=s.cinemaTracking.position.clone();
  let baseline=0,maximum=0,pushes=0,previous=false,firstPush=null,pushAge=0,pushStart=0;
  for(let i=0;i<1100;i++){
    frame(.05);const state=s.cinemaTracking,active=!!state.pairZoom?.active;
    if(i===85)baseline=state.lensZoom;
    if(active&&!previous){pushes++;firstPush??=state.elapsed;pushAge=0;pushStart=state.lensZoom;}if(active)pushAge+=.05;
    if(active&&pushAge>1.5&&pushAge<1.6)assert(state.lensZoom>pushStart*1.12,'a push smoothly tightens within about a second and a half');
    previous=active;maximum=Math.max(maximum,state.lensZoom);
    assert(state.position.distanceTo(anchor)<1e-8,'the zoom never flies Camera A');
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){
      const point=ship.localToWorld(corner.clone()).project(s.camera);assert(Math.abs(point.x)<=.801&&Math.abs(point.y)<=.801,'zoom pushes retain both complete hulls in the middle 80 percent');
    }
  }
  assert(pushes>=2,'safe opportunities produce occasional repeated zooms');
  assert(firstPush>=5&&firstPush<12,'A keeps its establishing shot before an earlier push-in');
  assert(maximum>baseline*1.15,'a push visibly tightens the baseline view');assert(maximum>6,'distant action can use a stronger lens when it safely fits');
  const before=s.cinemaTracking.lensZoom,age=s.cinemaTracking.elapsed;frame(0);assert.equal(s.cinemaTracking.lensZoom,before);assert.equal(s.cinemaTracking.elapsed,age);
  s.ships.Enterprise.position.x=-1200;s.ships.Yorktown.position.x=1200;frame(.05);
  assert(s.cinemaTracking.lensZoom<before*.6,'spreading action promptly widens the lens');
  for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){
    const point=ship.localToWorld(corner.clone()).project(s.camera);assert(Math.abs(point.x)<=.801&&Math.abs(point.y)<=.801,'the wider shot keeps both ships in view');
  }
});

test('B and C flight distances blend continuously between cautious and reckless',()=>{
  const distances=[];
  for(const risk of [0,.5,1]){
    const {s,frame}=fixture(1.8,true);s.cinemaPersonalities=[0,risk,risk].map(value=>({value,automatic:false}));
    s.ships.Enterprise.position.set(-500,0,0);s.ships.Yorktown.position.set(500,0,0);
    s.camera.position.set(0,180,1400);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
    for(let i=0;i<600;i++)frame(.05);
    distances.push(s.cinemaSecondTracking.position.distanceTo(s.ships.Enterprise.position));
  }
  assert(distances[0]>distances[1]+50&&distances[1]>distances[2]+50,'middle personality chooses a middle following distance: '+distances);
});

test('automatic Cinema favors Enterprise coverage and bridges her forward view through A',()=>{
  const {s,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[50,100,100];s.sim.player={hull:100};s.sim.enemy.hull=100;
  s.ships.Yorktown.position.set(0,0,-900);s.effects=[];s.sim.projectiles=[];
  const counts=[0,0,0,0,0,0];let previous=0;
  for(let i=0;i<2400;i++){
    s.effects=i>200?[{kind:'beam',from:'Enterprise',to:'Yorktown',life:.1,max:1}]:[];
    const held=s.cinemaDirector?.held??0;
    frame(.05);const active=s.cinemaDirector.active;counts[active]++;
    if(active!==previous)assert(held+.05>=2.5-1e-8,'automatic cuts leave a buffer beyond two seconds');
    if(active===3&&previous!==3)assert.equal(previous,0,'A establishes the forward axis');
    if(previous===3&&active!==3){assert.equal(active,0,'A restores geography after POV');assert(held+.05>=4-1e-8,'bridge shots hold at least four seconds');}
    previous=active;
  }
  assert(counts[3]/2400>.15,'eligible first-person footage remains a regular part of the expanded camera rotation: '+counts);
  assert(counts[4]+counts[5]>0,'the director includes chase coverage');
  assert(counts[0]>counts[2]&&counts[1]+counts[4]+counts[5]>counts[2],'Enterprise exterior coverage outranks enemy coverage');
  assert(counts[2]/2400<.2,'the Enterprise perspectives own most of the running time');
  s.takeCinemaCamera(2);frame(.05);assert.equal(s.cinemaDirector.active,2,'manual C takes still override the bias');
});

test('an urgent bridge shot keeps its four-second hold even when the forward subject leaves the opening',()=>{
  const {s,frame}=fixture(1.8,true);s.sim.player={hull:20};s.ships.Yorktown.position.set(0,0,-900);
  s.effects=[{kind:'beam',from:'Enterprise',to:'Yorktown',life:.1,max:1}];
  for(let i=0;i<1600&&s.cinemaDirector?.active!==3;i++)frame(.05);
  assert.equal(s.cinemaDirector.active,3,'a usable bridge view is acquired');
  s.ships.Yorktown.position.x=3000;
  for(let i=0;i<79;i++){frame(.05);assert.equal(s.cinemaDirector.active,3,'neither urgent reactions nor sightline recovery truncate the bridge shot');}
  assert.equal(s.cinemaShotTiming(3,true,true,true).minimum,4);
});

test('Cinema chase feeds remain smooth, pause in place, and return through A',()=>{
  const {s,T,frame}=fixture(1.8,true);s.sim.player={hull:100};s.ships.Yorktown.position.set(0,0,-900);
  s.ships.Enterprise.add(new T.Mesh(new T.BoxGeometry(120,45,180),new T.MeshBasicMaterial()));
  for(let i=0;i<100;i++)frame(.05);
  for(const index of [4,5]){
    s.cinemaDirector.active=index;s.cinemaDirector.held=0;frame(0);
    assert.equal(s.mode,'cinematic');assert.equal(s.cinemaActiveTracking,s.cinemaChaseViews[index]);
    const state=s.cinemaChaseViews[index],before=state.position.clone();
    s.ships.Enterprise.rotation.y+=.5;s.cinemaChaseView(index,0);assert(state.position.distanceTo(before)<1e-9,'paused chase feed does not fly');
    s.cinemaChaseView(index,.05);assert(state.position.distanceTo(before)>0&&state.position.distanceTo(before)<80,'course changes ease the following camera');
    s.cinemaDirector.active=index;s.cinemaDirector.held=6;frame(.05);assert.equal(s.cinemaDirector.active,0,'A establishes the next angle before leaving a chase shot');
  }
  assert(s.cinemaChaseViews[4].position.distanceTo(s.cinemaChaseViews[5].position)>40,'rear and quarter chase have distinct compositions');
});

test('Cinema cuts away from a chase immediately when Yorktown leaves the actual frame',()=>{
  for(const index of [4,5]){
    const {s,T,frame}=fixture(1.8,true);s.sim.player={hull:100};s.ships.Yorktown.position.set(0,0,-900);
    for(let i=0;i<200;i++)frame(.05);
    s.cinemaDirector.active=index;s.cinemaDirector.held=0;s.cinemaDirector.manual=null;frame(0);
    assert(s.cinemaChaseHasYorktown(s.cinemaChaseViews[index]),'the shot starts with Yorktown visible');
    s.ships.Yorktown.position.set(1500,0,-900);
    assert.equal(s.cinemaChaseHasYorktown(s.cinemaChaseViews[index]),false);
    frame(.05);assert(s.cinemaDirector.active<4,'a lost opponent overrides the minimum shot hold');
  }
});

test('Enterprise forward view follows her heading smoothly and freezes while paused',()=>{
  const {s,T}=fixture();let pov=s.cinemaEnterprisePOV(.05);
  assert(pov.position.distanceTo(s.ships.Enterprise.position.clone().add(new T.Vector3(0,30,-90)))<1e-8);
  const before=pov.gaze.clone();s.ships.Enterprise.rotation.y=.4;s.cinemaEnterprisePOV(0);
  assert(pov.gaze.distanceTo(before)<1e-8);
  s.cinemaEnterprisePOV(.05);assert(pov.gaze.angleTo(before)<.05,'a course change does not snap the view');
  for(let i=0;i<200;i++)s.cinemaEnterprisePOV(.05);
  assert(pov.gaze.angleTo(new T.Vector3(0,0,-1).applyQuaternion(s.ships.Enterprise.quaternion))<1e-5);
});

test('selected bridge shots magnify a steady subject while keeping its full hull in the viewscreen',()=>{
  const {s,T}=fixture(1.8,true);
  s.ships.Yorktown.add(new T.Mesh(new T.BoxGeometry(180,70,220),new T.MeshBasicMaterial()));
  s.ships.Yorktown.position.set(0,0,-1500);s.cinemaDirector={active:3,povShots:1,held:1};
  let pov=s.cinemaEnterprisePOV(.05);assert.equal(pov.lensZoom,1,'ordinary bridge shots retain their wider view');
  s.cinemaDirector.povShots=2;
  for(let i=0;i<100;i++){const before=pov.lensZoom;pov=s.cinemaEnterprisePOV(.05);assert(Math.abs(pov.lensZoom-before)<.12,'magnification eases in');}
  assert(pov.lensZoom>2&&pov.lensZoom<=2.8,'selected shots use substantially greater magnification');
  const camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);camera.position.copy(pov.position);camera.lookAt(pov.position.clone().add(pov.gaze));camera.zoom=pov.lensZoom;camera.updateProjectionMatrix();camera.updateMatrixWorld();
  for(const corner of s.cinemaSubjectBounds.get(s.ships.Yorktown)){
    const point=s.ships.Yorktown.localToWorld(corner.clone()).project(camera);
    assert(Math.abs(point.x)<.58&&Math.abs(point.y)<.5,'the whole hull stays inside the opening');
  }
  const paused=pov.lensZoom;s.cinemaEnterprisePOV(0);assert.equal(pov.lensZoom,paused);
  s.cinemaDirector.active=0;for(let i=0;i<160;i++)s.cinemaEnterprisePOV(.05);assert(pov.lensZoom<1.001,'inactive bridge view returns smoothly to its wider lens');
});

test('Cinema pacing establishes geography before allowing urgent montage cuts',()=>{
  const {s}=fixture();
  for(const urgent of [false,true]){
    const wide=s.cinemaShotTiming(0,true,true,urgent);assert(wide.minimum>=4&&wide.duration<=6);
    for(const index of [1,2,3]){
      const normal=s.cinemaShotTiming(index,true,false,urgent);assert(normal.minimum>=2.5&&normal.duration<=(index===3?5:4));
      const shot=s.cinemaShotTiming(index,true,true,urgent);
      assert(shot.minimum>=(index===3?4:2.5)&&shot.duration>=shot.minimum&&shot.duration<=(index===3?5:4));
    }
  }
});

test('Cinema filters small alternating aim corrections while retaining a sustained pan',()=>{
  const {s,T}=fixture(),state={rotation:new T.Group().quaternion.clone()},target=new T.Group();let excursion=0;
  for(let i=0;i<600;i++){
    target.rotation.y=.04*Math.sin(i/60*20);
    s.cinemaSmoothPan(state,'rotation','rate',target.quaternion,1/60,.3,55*Math.PI/180);
    if(i>120)excursion=Math.max(excursion,state.rotation.angleTo(new T.Group().quaternion));
  }
  assert(excursion<.01,'rapid left-right aim noise is strongly attenuated');
  target.rotation.y=.6;
  for(let i=0;i<240;i++)s.cinemaSmoothPan(state,'rotation','rate',target.quaternion,1/60,.3,55*Math.PI/180);
  assert(state.rotation.angleTo(target.quaternion)<.001,'deliberate pans still acquire the subject');
});

test('Cinema pans settle without overshoot or repeated reversals after the target changes direction',()=>{
  const {s,T}=fixture(),state={rotation:new T.Group().quaternion.clone()},target=new T.Group();
  for(const yaw of [1,-.7,.4]){
    target.rotation.y=yaw;let previous=Infinity;
    for(let i=0;i<600;i++){
      s.cinemaSmoothPan(state,'rotation','rate',target.quaternion,1/60,.22,55*Math.PI/180);
      const remaining=state.rotation.angleTo(target.quaternion);
      assert(remaining<=previous+1e-7,'a fixed target is approached monotonically');previous=remaining;
    }
    assert(previous<1e-6,'the pan reaches the new view');
  }
  const before=state.rotation.clone();target.rotation.y=-1;
  s.cinemaSmoothPan(state,'rotation','rate',target.quaternion,0,.22,1);
  assert(state.rotation.equals(before),'pause freezes the pan');
});

test('three operators provide staggered wide and subject feeds, cut on action, and freeze on pause',()=>{
  const {s,frame}=fixture(1.8,true);
  s.ships.Enterprise.position.set(-180,0,0);s.ships.Yorktown.position.set(180,0,0);
  s.camera.position.set(0,180,1200);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  s.effects=[];s.sim.projectiles=[];
  for(let i=0;i<600;i++)frame(.05);
  assert.equal(s.cinemaShuttlePoses.length,3);
  assert.notEqual(s.cinemaTracking,s.cinemaSecondTracking);
  assert.equal(s.cinemaTracking.focus,'pair');assert.notEqual(s.cinemaSecondTracking.focus,'pair');
  const mid=s.ships.Enterprise.position.clone().lerp(s.ships.Yorktown.position,.5);
  for(const pose of s.cinemaShuttlePoses)assert(pose.position.clone().sub(mid).dot(s.cinemaTracking.actionSide)>0);
  const offset=s.cinemaTracking.position.clone().sub(mid),other=s.cinemaSecondTracking.position.clone().sub(mid);
  assert(offset.angleTo(other)>.35,'coverage angles are staggered');
  s.effects=[{kind:'beam',from:'Enterprise',to:'Yorktown',life:.1,max:2}];
  const exchangeFeeds=new Set();
  for(let i=0;i<240;i++){frame(.05);exchangeFeeds.add(s.cinemaDirector.active);}
  assert(exchangeFeeds.has(2),'cut to Yorktown reaction coverage for the exchange');
  assert(s.cinemaDirector.cuts>0);assert.equal(s.cinemaSecondTracking.focus,'Enterprise');assert.equal(s.cinemaThirdTracking.focus,'Yorktown');
  assert(s.camera.position.distanceTo(s.cinemaShuttlePoses[s.cinemaDirector.active].position)<1e-8);
  const before=s.cinemaShuttlePoses.map(p=>p.position.clone()),cuts=s.cinemaDirector.cuts;
  for(let i=0;i<100;i++)frame(0,true);
  assert.equal(s.cinemaDirector.cuts,cuts);
  s.cinemaShuttlePoses.forEach((pose,index)=>assert(pose.position.distanceTo(before[index])<1e-8));
});

test('manual camera takes work while paused, hold against the director, and release to Auto',()=>{
  const {s,frame}=fixture(1.8,true);frame(.05);
  assert.equal(s.takeCinemaCamera(3),false);
  for(const index of [2,1,0]){
    const positions=s.cinemaShuttlePoses.map(pose=>pose.position.clone());
    assert(s.takeCinemaCamera(index));frame(0);
    assert.equal(s.cinemaDirector.active,index);assert.equal(s.cinemaDirector.manual,index);
    assert(s.camera.position.distanceTo(s.cinemaShuttlePoses[index].position)<1e-8);
    s.cinemaShuttlePoses.forEach((pose,i)=>assert(pose.position.distanceTo(positions[i])<1e-8,'taking a feed cannot move a paused shuttle'));
    for(let i=0;i<200;i++)frame(.05);
    assert.equal(s.cinemaDirector.active,index,'manual take overrides timed and safety cuts');
  }
  assert(s.takeCinemaCamera(null));assert.equal(s.cinemaDirector.manual,null);
  s.mode='chase';assert.equal(s.takeCinemaCamera(1),false);
});

test('paired subject coverage preserves the hemisphere and opposite screen travel while ships converge',()=>{
  const {s,T,frame}=fixture(1.8,true);s.ships.Enterprise.position.set(-250,0,0);s.ships.Yorktown.position.set(250,0,0);
  s.camera.position.set(0,200,1400);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  for(let i=0;i<400;i++)frame(.05);
  s.takeCinemaCamera(1);frame(0);s.takeCinemaCamera(null);
  let last=s.cinemaDirector.active,reacted=false;
  s.effects=[{kind:'beam',from:'Enterprise',to:'Yorktown',life:.1,max:10}];
  for(let i=0;i<220;i++){
    s.ships.Enterprise.position.x+=1;s.ships.Yorktown.position.x-=1;frame(.05);
    const active=s.cinemaDirector.active;
    if(last===1&&active===2)assert.equal(s.cinemaDirector.pairMotion,'converging','a direct opposite-direction cut must show convergence');
    if(active===2)reacted=true;last=active;
    const mid=s.ships.Enterprise.position.clone().lerp(s.ships.Yorktown.position,.5);
    for(const pose of s.cinemaShuttlePoses)assert(pose.position.clone().sub(mid).dot(s.cinemaTracking.actionSide)>0);
    assert.equal(s.cinemaSecondTracking.focus,'Enterprise');assert.equal(s.cinemaThirdTracking.focus,'Yorktown');
    assert.equal(s.cinemaTracking.focus,'pair');
  }
  assert(reacted,'C receives the converging reaction shot');
  assert(s.cinemaSecondTracking.operator&&s.cinemaThirdTracking.operator,'both subject cameras use the motion-lead operator');
});

test('all three camera markers retain independent positions but stay hidden in main Tactical',()=>{
  const {s,T,frame}=fixture(1.8,true);s.scene=new T.Scene();s.updateStationDetail=()=>{};
  frame(.05);s.setCamera('tactical');s.updateTacticalShuttle(.05);
  assert(!s.tacticalShuttle.visible&&!s.tacticalSecondShuttle.visible&&!s.tacticalThirdShuttle.visible);
  assert(s.tacticalSecondShuttle.position.distanceTo(s.cinemaShuttlePoses[1].position)<1e-8);
  assert(s.tacticalShuttle.position.distanceTo(s.tacticalSecondShuttle.position)>100);
  s.setCamera('cinematic');s.updateTacticalShuttle(0);
  assert(!s.tacticalShuttle.visible&&!s.tacticalSecondShuttle.visible&&!s.tacticalThirdShuttle.visible);
});

test('B and C share their lens and preserve A geography while moving and paused',()=>{
  for(const speed of [-150,150]){
    const {s,T,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[0,0,0];frame(0);
    for(const [state,name] of [[s.cinemaSecondTracking,'Enterprise'],[s.cinemaThirdTracking,'Yorktown']]){
      const center=s.cinemaSubject(s.ships[name]);state.position.copy(center).add(new T.Vector3(0,120,1200));state.velocity.set(0,0,0);
      state.gaze.copy(center).sub(state.position).normalize();state.operator=null;state.framingCenter=center.clone();state.panRotation=null;state.pairRotation=null;state.nextRelocation=Infinity;
    }
    for(let i=0;i<160;i++){
      for(const ship of Object.values(s.ships))ship.position.x+=speed*.05;
      frame(.05);assert.equal(s.cinemaSecondTracking.lensZoom,s.cinemaThirdTracking.lensZoom,'focal lengths remain synchronized');
    }
    const camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);camera.zoom=s.cinemaSecondTracking.lensZoom;camera.updateProjectionMatrix();
    for(const [index,name] of [[1,'Enterprise'],[2,'Yorktown']]){
      const pose=s.cinemaShuttlePoses[index];camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateMatrixWorld();
      const center=s.cinemaSubject(s.ships[name]).project(camera);
      const wideRight=new T.Vector3().crossVectors(s.cinemaShuttlePoses[0].gaze,new T.Vector3(0,1,0)).normalize();
      const side=Math.sign(s.ships.Yorktown.position.clone().sub(s.ships.Enterprise.position).dot(wideRight))*(index===1?-1:1);
      assert(center.x*side>.2&&center.x*side<.55,'each subject retains its side from Camera A');
      assert(Math.abs(center.y)<.1,'the horizon and headroom remain consistent across both feeds');
    }
    const paused=s.cinemaShuttlePoses.map(pose=>pose.gaze.clone()),lens=s.cinemaSecondTracking.lensZoom;
    for(let i=0;i<30;i++)frame(0,true);
    s.cinemaShuttlePoses.forEach((pose,index)=>assert(pose.gaze.distanceTo(paused[index])<1e-8));assert.equal(s.cinemaThirdTracking.lensZoom,lens);
  }
});

test('Cinema trackers leave room for course changes with smooth pans',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[0,0,0];frame(0);
  for(const [state,name] of [[s.cinemaSecondTracking,'Enterprise'],[s.cinemaThirdTracking,'Yorktown']]){
    const center=s.cinemaSubject(s.ships[name]);state.position.copy(center).add(new T.Vector3(0,120,1200));state.velocity.set(0,0,0);
    state.gaze.copy(center).sub(state.position).normalize();state.operator=null;state.framingCenter=center.clone();state.panRotation=null;state.pairRotation=null;state.nextRelocation=Infinity;
  }
  frame(.05);
  for(const travel of [new T.Vector3(150,0,0),new T.Vector3(-150,0,0),new T.Vector3(0,150,0)]){
    for(let i=0;i<60;i++){
      const before=s.cinemaShuttlePoses.map(pose=>pose.gaze.clone());
      for(const ship of Object.values(s.ships))ship.position.addScaledVector(travel,.05);
      frame(.05);
      for(const index of [1,2])assert(before[index].angleTo(s.cinemaShuttlePoses[index].gaze)<=55*Math.PI/180*.05+1e-7,'reframing respects the existing pan speed limit');
    }
    const camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);camera.zoom=s.cinemaSecondTracking.lensZoom;camera.updateProjectionMatrix();
    for(const [index,name] of [[1,'Enterprise'],[2,'Yorktown']]){
      const pose=s.cinemaShuttlePoses[index];camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateMatrixWorld();
      const point=s.cinemaSubject(s.ships[name]).project(camera),right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion),up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion);
      const wideRight=new T.Vector3().crossVectors(s.cinemaShuttlePoses[0].gaze,new T.Vector3(0,1,0)).normalize();
      const side=Math.sign(s.ships.Yorktown.position.clone().sub(s.ships.Enterprise.position).dot(wideRight))*(index===1?-1:1);
      assert(Number.isFinite(point.x)&&Number.isFinite(point.y),'turning compositions remain finite');
      assert(Math.abs(point.x)<.65&&Math.abs(point.y)<.5,'extra lead room keeps the subject safely inside the frame');
    }
  }
  const weight=s.cinemaSecondTracking.turnFramingWeight;frame(0);assert.equal(s.cinemaSecondTracking.turnFramingWeight,weight,'pause freezes turn composition');
});

test('turning ships move toward the trailing side of each subject camera with room ahead',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[0,0,0];frame(0);
  s.sim.player={heading:90,pitch:0,speed:150,turnRate:20,hull:100};Object.assign(s.sim.enemy,{heading:90,pitch:0,speed:150,turnRate:20});
  s.ships.Enterprise.position.set(-600,0,0);s.ships.Yorktown.position.set(600,0,0);
  for(const [state,name] of [[s.cinemaSecondTracking,'Enterprise'],[s.cinemaThirdTracking,'Yorktown']]){
    const center=s.cinemaSubject(s.ships[name]);state.position.copy(center).add(new T.Vector3(0,100,1400));state.velocity.set(0,0,0);state.gaze.copy(center).sub(state.position).normalize();state.operator=null;state.pairRotation=null;state.panRotation=null;state.nextRelocation=Infinity;
  }
  for(let i=0;i<60;i++){for(const ship of Object.values(s.ships))ship.position.x+=7.5;frame(.05);}
  for(const index of [1,2]){
    const state=index===1?s.cinemaSecondTracking:s.cinemaThirdTracking,pose=s.cinemaShuttlePoses[index],name=index===1?'Enterprise':'Yorktown';
    const camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);camera.zoom=state.lensZoom;camera.updateProjectionMatrix();camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateMatrixWorld();
    const point=s.cinemaSubject(s.ships[name]).project(camera);assert(state.turnFramingWeight>.9);assert(state.frameLead.x>.2,'the pan anticipates the new rightward course');assert(point.x<-.08&&point.x>-.7,'the moving ship sits on the left, with space ahead');
  }
});

test('Cinema rejects reversed hull headings even when the pair order agrees with A',()=>{
  const {s,T}=fixture(1.8,true);
  s.ships.Enterprise.position.set(-500,0,0);s.ships.Yorktown.position.set(500,0,0);
  const reference={gaze:new T.Vector3(.8,0,-.6)},reverse={gaze:new T.Vector3(-.8,0,-.6)};
  assert(s.cinemaScreenContinuity(reference,reference,'pair'));
  assert.equal(s.cinemaScreenContinuity(reference,reverse,'Enterprise'),false);
  s.ships.Enterprise.rotation.y=-Math.PI/2;
  assert(s.cinemaScreenContinuity(reference,reverse,'Enterprise'),'a heading that still points right is valid');
  assert.equal(s.cinemaScreenContinuity(reference,reverse,'pair'),false,'paired shots check both headings');
});

test('Cinema subject thirds switch after the ships cross in Camera A',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[0,0,0];
  s.ships.Enterprise.position.set(-500,0,0);s.ships.Yorktown.position.set(500,0,0);
  s.camera.position.set(0,200,1800);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  frame(0);
  for(const sign of [1,-1]){
    s.ships.Enterprise.position.x=-500*sign;s.ships.Yorktown.position.x=500*sign;
    for(let i=0;i<160;i++)frame(.05);
    const right=new T.Vector3().crossVectors(s.cinemaShuttlePoses[0].gaze,new T.Vector3(0,1,0)).normalize();
    const order=Math.sign(s.ships.Yorktown.position.clone().sub(s.ships.Enterprise.position).dot(right));
    assert(s.cinemaSecondTracking.frameLead.x*order> .3);
    assert(s.cinemaThirdTracking.frameLead.x*order<-.3);
  }
});

test('paired cameras retain their own subject through a hidden relocation',()=>{
  for(const [key,name] of [['cinemaSecondTracking','Enterprise'],['cinemaThirdTracking','Yorktown']]){
    const {s,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[0,0,0];frame(0);
    const state=s[key];state.position.set(9000,200,9000);state.farTime=1;state.nextRelocation=0;
    for(let i=0;i<20;i++)frame(.05);
    assert.equal(state.focus,name);assert(state.position.distanceTo(s.cinemaSubject(s.ships[name]))<1000);
    assert.equal(s.cinemaSecondTracking.lensZoom,s.cinemaThirdTracking.lensZoom);
    assert(s.cinemaShuttlePoses.every(pose=>pose.gaze.toArray().every(Number.isFinite)));
  }
});

test('paired subject framing keeps comparable full-hull scale and a common lens',()=>{
  const {s,T,frame}=fixture(1.8,true);
  for(const [name,size] of [['Enterprise',[100,45,210]],['Yorktown',[110,50,230]]])s.ships[name].add(new T.Mesh(new T.BoxGeometry(...size),new T.MeshBasicMaterial()));
  s.ships.Enterprise.position.set(-180,0,0);s.ships.Yorktown.position.set(180,0,0);
  s.camera.position.set(0,180,1300);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  for(let i=0;i<500;i++)frame(.05);
  const states=[s.cinemaSecondTracking,s.cinemaThirdTracking];assert.equal(states[0].lensZoom,states[1].lensZoom);
  assert(Math.min(...states.map(state=>state.shotScale))/Math.max(...states.map(state=>state.shotScale))>.75,'paired subjects use comparable shot scales');
  for(const [index,name] of [[1,'Enterprise'],[2,'Yorktown']]){
    const pose=s.cinemaShuttlePoses[index],camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);camera.zoom=states[0].lensZoom;camera.updateProjectionMatrix();
    camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateMatrixWorld();
    for(const corner of s.cinemaSubjectBounds.get(s.ships[name])){const point=s.ships[name].localToWorld(corner.clone()).project(camera);assert(Math.abs(point.x)<.95&&Math.abs(point.y)<.95,'the full hull fits beside its lead room');}
  }
});

test('an action handoff prepares the incoming tracker before the cut with synchronized lens motion',()=>{
  const {s,T,frame}=fixture(1.8,true);s.ships.Enterprise.position.set(-180,0,0);s.ships.Yorktown.position.set(180,0,0);s.cinemaSpeedPercents=[0,0,0];frame(0);
  for(const [state,name] of [[s.cinemaSecondTracking,'Enterprise'],[s.cinemaThirdTracking,'Yorktown']]){
    const center=s.cinemaSubject(s.ships[name]);state.position.copy(center).add(new T.Vector3(0,120,1200));state.velocity.set(0,0,0);state.pairRotation=null;state.operator=null;state.nextRelocation=Infinity;
  }
  for(let i=0;i<120;i++){for(const ship of Object.values(s.ships))ship.position.x+=5;frame(.05);}
  s.takeCinemaCamera(1);frame(0);s.takeCinemaCamera(null);s.effects=[{kind:'beam',from:'Enterprise',to:'Yorktown',life:.1,max:10}];
  let prepared=false,previous=s.cinemaSecondTracking.lensZoom;
  for(let i=0;i<100;i++){
    for(const ship of Object.values(s.ships))ship.position.x+=5;frame(.05);
    if(s.cinemaDirector.active===1&&s.cinemaDirector.handoff?.to===2){prepared=true;assert(s.cinemaThirdTracking.pairPanRate>0,'the receiving camera is already moving');}
    assert.equal(s.cinemaSecondTracking.lensZoom,s.cinemaThirdTracking.lensZoom);
    assert(Math.abs(Math.log(s.cinemaSecondTracking.lensZoom/previous))<.1,'the matched push remains gradual');previous=s.cinemaSecondTracking.lensZoom;
  }
  assert(prepared);assert.equal(s.cinemaDirector.active,2);
});

test('director holds its shot when the alternate feed has a blocked sightline',()=>{
  const {s,frame}=fixture(.7,true);s.ships.Enterprise.position.set(-180,0,0);s.ships.Yorktown.position.set(180,0,0);
  s.camera.position.set(0,180,1200);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  frame(0);s.cinemaDirector.held=10;s.cinemaDirector.active=0;
  s.sim.station={y:0};s.sim.stationTrace=(from,to,radius)=>radius===10?{t:.5}:null;
  s.effects=[{kind:'beam',from:'Enterprise',to:'Yorktown',life:.1,max:2}];
  for(let i=0;i<150;i++)frame(.05);
  assert.equal(s.cinemaDirector.active,0);assert.equal(s.cinemaDirector.cuts,0);
  assert.equal(s.cinemaShuttlePoses.filter(p=>p.active).length,1);
});
test('Cinema shuttle has its own speed limit and falls behind faster capital ships',()=>{
  const {s,frame}=fixture(),dt=1/60;let previous=s.camera.position.clone();s.cinemaSpeedPercent=50;
  frame(0);s.cinemaTracking.nextRelocation=Infinity;
  for(let i=0;i<900;i++){
    for(const ship of Object.values(s.ships))ship.position.x+=350*dt;
    frame(dt);
    assert(s.camera.position.distanceTo(previous)<=300*dt+1e-7,'camera travel is bounded by shuttle speed');previous.copy(s.camera.position);
    assert(s.cinemaTracking.velocity.length()<=300+1e-8);
  }
  assert(s.cinemaTracking.velocity.length()>110,'the shuttle can exceed its former speed limit');
  assert(s.ships.Enterprise.position.x-s.camera.position.x>400,'the camera cannot translate with the faster ships');
});

test('Reckless leaves A unchanged and tracks each ship more closely from its own rear quarter',()=>{
  const cautious=fixture(1.8,true),reckless=fixture(1.8,true);reckless.s.cinemaFlightMode='reckless';
  for(const f of [cautious,reckless]){
    f.s.ships.Yorktown.rotation.y=Math.PI;
    f.s.sim.player={speed:16};Object.assign(f.s.sim.enemy,{speed:16});
  }
  for(let i=0;i<1200;i++)for(const f of [cautious,reckless]){
    f.s.ships.Enterprise.position.z-=.8;f.s.ships.Yorktown.position.z+=.8;f.frame(.05);
  }
  assert(reckless.s.cinemaTracking.position.distanceTo(cautious.s.cinemaTracking.position)<1e-8,'wide camera flight is identical in either mode');
  for(const [key,name] of [['cinemaSecondTracking','Enterprise'],['cinemaThirdTracking','Yorktown']]){
    const state=reckless.s[key],ship=reckless.s.ships[name],center=reckless.s.cinemaSubject(ship),offset=state.position.clone().sub(center);
    const aft=new reckless.T.Vector3(0,0,1).applyQuaternion(ship.quaternion);
    assert(offset.clone().normalize().dot(aft)>.6,name+' tracker stays behind its own ship');
    assert(offset.length()<300,name+' tracker holds the closer Reckless trailing distance: '+offset.length());
    assert(offset.length()<cautious.s[key].position.distanceTo(cautious.s.cinemaSubject(cautious.s.ships[name]))-100,name+' tracker moves closer');
    const position=state.position.clone();reckless.frame(0,true);assert(state.position.equals(position),'paused tracker stays still');
  }
  const states=[reckless.s.cinemaSecondTracking,reckless.s.cinemaThirdTracking],positions=states.map(state=>state.position.clone());
  reckless.s.cinemaFlightMode='cautious';reckless.frame(0,true);
  states.forEach((state,i)=>assert(state.position.equals(positions[i]),'mode switch does not teleport trackers'));
});

test('Reckless trackers swing behind their ships after a course reversal',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaFlightMode='reckless';
  for(let i=0;i<1000;i++)frame(.05);
  for(const ship of Object.values(s.ships))ship.rotation.y=Math.PI;
  const previous=[s.cinemaSecondTracking,s.cinemaThirdTracking].map(state=>state.position.clone());frame(.05);
  [s.cinemaSecondTracking,s.cinemaThirdTracking].forEach((state,i)=>assert(state.position.distanceTo(previous[i])<=state.maxSpeed*.05+.001,'camera moves within its speed limit while swinging around'));
  for(let i=0;i<1200;i++)frame(.05);
  for(const [key,name] of [['cinemaSecondTracking','Enterprise'],['cinemaThirdTracking','Yorktown']]){
    const offset=s[key].position.clone().sub(s.cinemaSubject(s.ships[name])).normalize(),aft=new T.Vector3(0,0,1).applyQuaternion(s.ships[name].quaternion);
    assert(offset.dot(aft)>.6,name+' tracker returns to the new rear quarter');
  }
});

test('the Cinema shuttle speed setting applies to either flight mode, including zero',()=>{
  for(const mode of ['cautious','reckless']){
    const {s,frame}=fixture();s.cinemaFlightMode=mode;s.cinemaSpeedPercent=80/600*100;
    frame(0);s.cinemaTracking.nextRelocation=Infinity;
    for(let i=0;i<250;i++){
      for(const ship of Object.values(s.ships))ship.position.x+=10;
      const before=s.cinemaTracking.position.clone();frame(.05);
      assert(s.cinemaTracking.velocity.length()<=80+1e-8);assert(s.cinemaTracking.position.distanceTo(before)<=4+1e-8);
    }
    s.cinemaSpeedPercent=0;const before=s.cinemaTracking.position.clone(),speed=s.cinemaTracking.velocity.length();frame(.05);
    assert(s.cinemaTracking.velocity.length()>speed-1,'a stop request preserves momentum while braking');
    for(let i=0;i<250;i++)frame(.05);
    assert(s.cinemaTracking.velocity.length()<.05,'the shuttle settles to a stop');
    assert(s.cinemaTracking.position.distanceTo(before)>1);
  }
});

test('the light shuttle accelerates and brakes faster than a capital ship',()=>{
  const B=require('../engine.js'),big=new B.Simulation(),{s,frame}=fixture();
  s.sim.enemy.hull=0;s.ships.Enterprise.position.x=2000;s.cinemaSpeedPercent=187.5/600*100;
  for(let i=0;i<60;i++){frame(.05);big.easeFlightSpeed(big.player,187.5,.05);}
  assert(s.cinemaTracking.velocity.length()>big.player.speed+10,'the shuttle builds speed more quickly');
  s.cinemaTracking.velocity.set(100,0,0);s.cinemaTracking.flightAcceleration.set(0,0,0);s.cinemaSpeedPercent=0;
  big.player.speed=100;big.player.flightAcceleration=0;
  for(let i=0;i<40;i++){frame(.05);big.easeFlightSpeed(big.player,15,.05);}
  assert(s.cinemaTracking.velocity.length()<big.player.speed-10,'the shuttle sheds speed more quickly');
});

test('shuttle thrust changes gradually and retains momentum when the shot reverses',()=>{
  const {s,T,frame}=fixture();s.sim.enemy.hull=0;frame(0);s.cinemaTracking.nextRelocation=Infinity;
  let acceleration=new T.Vector3(),velocity=s.cinemaTracking.velocity.clone();
  for(let i=0;i<240;i++){
    s.ships.Enterprise.position.x=i<120?1600:-1600;frame(.05);
    const state=s.cinemaTracking;
    assert(state.flightAcceleration.distanceTo(acceleration)<=64*.05+1e-8,'thrust has a bounded rate of change');
    assert(state.velocity.distanceTo(velocity)<=42*.05+1e-8,'momentum cannot instantly change direction');
    acceleration.copy(state.flightAcceleration);velocity.copy(state.velocity);
  }
});

test('both Cinema flight modes back up to frame a close ship while keeping it in view',()=>{
  for(const mode of ['cautious','reckless']){
    const {s,T,frame}=fixture();s.sim.enemy.hull=0;s.cinemaFlightMode=mode;s.cinemaSpeedPercent=80/600*100;
    s.camera.position.set(0,30,100);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(0);
    const start=s.camera.position.clone(),gaze=s.cinemaTracking.gaze.clone();let reversed=false;
    for(let i=0;i<40;i++){
      frame(.05);const state=s.cinemaTracking;
      reversed||=state.reversing;
      assert(state.velocity.length()<=80+1e-8);
      assert(state.gaze.dot(s.ships.Enterprise.position.clone().sub(state.position).normalize())>.9,'the shuttle keeps facing the shot while backing up');
    }
    assert(reversed);assert(s.camera.position.clone().sub(start).dot(gaze)<-5,'the shuttle travels astern to open framing room');
    const paused=s.camera.position.clone();frame(0,true);assert(s.camera.position.distanceTo(paused)<1e-8);
    s.sim.station={y:0};s.sim.stationTrace=(from,to,radius)=>radius===18?{t:0}:null;
    frame(.05);assert(s.camera.position.distanceTo(paused)<1e-8,'obstacles also stop reverse travel');
  }
});

test('shuttle capacity uses a fixed undamaged starship maximum despite damage or engine power',()=>{
  const {s,frame}=fixture();let mobility=1;
  s.sim.player={speed:100};s.sim.flightMobility=()=>mobility;s.cinemaSpeedPercent=100;
  frame(.05);assert.equal(s.cinemaTracking.maxSpeed,600);
  mobility=1.6;frame(.05);assert.equal(s.cinemaTracking.maxSpeed,600);
  s.cinemaSpeedPercent=50;frame(.05);assert.equal(s.cinemaTracking.maxSpeed,300);
  mobility=.45;frame(.05);assert.equal(s.cinemaTracking.maxSpeed,300);
  s.cinemaSpeedPercent=100;mobility=1;frame(.05);assert.equal(s.cinemaTracking.maxSpeed,600);
  s.cinemaSpeedPercent=200;frame(.05);assert.equal(s.cinemaTracking.maxSpeed,1200,'200 percent doubles the physical shuttle speed limit');
  s.cinemaSpeedPercent=250;frame(.05);assert.equal(s.cinemaTracking.maxSpeed,1200,'capacity is capped at the slider maximum');
});

test('three shuttle capacity settings independently limit their flights and survive manual takes',()=>{
  const {s,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[90,50,0];frame(0);
  const states=[s.cinemaTracking,s.cinemaSecondTracking,s.cinemaThirdTracking];
  states.forEach(state=>state.nextRelocation=Infinity);
  assert.deepEqual(states.map(state=>state.maxSpeed),[540,150,0]);
  for(let i=0;i<400;i++){
    for(const ship of Object.values(s.ships))ship.position.x+=12;
    frame(.05);
    assert(s.cinemaSecondTracking.velocity.length()<=150+1e-8);assert.equal(s.cinemaThirdTracking.velocity.length(),0);
  }
  assert(s.cinemaTracking.velocity.length()>150,'A can fly faster than B at its separate setting');
  s.cinemaSpeedPercents[2]=50;s.takeCinemaCamera(2);frame(.05);
  assert.deepEqual(states.map(state=>state.maxSpeed),[540,150,150]);
  assert.deepEqual(s.cinemaSpeedPercents,[90,50,50]);assert(s.cinemaThirdTracking.velocity.length()>0);
});

test('Auto takes the wide shuttle for positioning and close fly-pasts, respecting a manual take',()=>{
  for(const navigation of [{stage:'position'},{stage:'hiding'},{stage:'attack',flyPast:{direction:{x:0,y:0,z:-1}}}]){
    const {s,frame}=fixture(1.8,true);s.ships.Enterprise.position.set(-180,0,0);s.ships.Yorktown.position.set(180,0,0);
    s.camera.position.set(0,180,1200);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
    for(let i=0;i<400;i++)frame(.05);
    s.takeCinemaCamera(2);frame(0);
    s.sim.turn={number:1,phase:'attack',maneuver:'flank',navigation};
    for(let i=0;i<120;i++)frame(.05);
    assert.equal(s.cinemaDirector.active,2,'manual takes remain in control');
    s.takeCinemaCamera(null);
    for(let i=0;i<120;i++)frame(.05);
    assert.equal(s.cinemaDirector.active,0,'A shows both ships while maneuvering');
  }
});

test('Camera A fits both complete ships with modest balanced side margins across viewports',()=>{
  for(const aspect of [.75,1.8,2.8]){
    const {s,T,frame}=fixture(aspect,true);s.cinemaSpeedPercents=[0,0,0];
    for(const [name,size] of [['Enterprise',[100,45,210]],['Yorktown',[110,50,230]]])s.ships[name].add(new T.Mesh(new T.BoxGeometry(...size),new T.MeshBasicMaterial()));
    s.ships.Enterprise.position.set(-400,-20,250);s.ships.Yorktown.position.set(400,120,-450);
    s.camera.position.set(0,250,1800);s.camera.lookAt(0,50,-100);s.camera.updateMatrixWorld();frame(0);s.takeCinemaCamera(0);
    for(let i=0;i<300;i++)frame(.05);
    const x=[],y=[];
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){
      const point=ship.localToWorld(corner.clone()).project(s.camera);x.push(point.x);y.push(point.y);
      assert(Math.abs(point.x)<.94&&Math.abs(point.y)<.94,'both full hulls stay inside the picture');
    }
    const left=Math.min(...x),right=Math.max(...x);
    assert(right-left>1.45,'the pair uses the frame instead of sitting in excess empty space');
    assert(Math.abs(left+right)<.08,'the visible ships have balanced side margins despite unequal depths');
    assert.equal(s.cinemaTracking.focus,'pair');
  }
});

test('Cinema confidently uses a tighter lens when both ships fit in a shared shot',()=>{
  const {s,frame}=fixture();s.ships.Enterprise.position.set(-50,0,0);s.ships.Yorktown.position.set(50,0,0);
  s.camera.position.set(0,80,900);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(0);
  s.cinemaSpeedPercent=0;
  for(let i=0;i<240;i++)frame(.05);
  assert.equal(s.cinemaTracking.focus,'pair');assert(s.camera.zoom>3.85,'use the available close framing instead of leaving extra zoom headroom');
  for(const ship of Object.values(s.ships)){
    const p=ship.position.clone().project(s.camera);assert(Math.abs(p.x)<.9&&Math.abs(p.y)<.86&&Math.abs(p.z)<1,'both subjects remain comfortably inside the frame');
  }
});

test('the operator smoothly tightens the shot as both ships move closer together',()=>{
  const {s,frame}=fixture();s.ships.Enterprise.position.set(-250,0,0);s.ships.Yorktown.position.set(250,0,0);
  s.camera.position.set(0,80,1300);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();frame(0);s.cinemaSpeedPercent=0;
  for(let i=0;i<200;i++)frame(.05);
  const wide=s.camera.zoom;s.ships.Enterprise.position.x=-40;s.ships.Yorktown.position.x=40;frame(.05);
  assert(Math.abs(s.camera.zoom-wide)<.15,'tightening starts smoothly');
  for(let i=0;i<200;i++)frame(.05);
  assert(s.camera.zoom>wide*1.5);assert(s.camera.zoom>5,'use a tighter lens when the two-ship composition permits it');
  for(const ship of Object.values(s.ships)){const p=ship.position.clone().project(s.camera);assert(Math.abs(p.x)<.9&&Math.abs(p.y)<.86);}
});

test('Cinema uses optical zoom for a distant subject and respects manual zoom smoothly',()=>{
  for(const aspect of [.7,1.8,2.5]){
    const {s,frame}=fixture(aspect);s.sim.enemy.hull=0;
    for(let i=0;i<240;i++)frame(.05);
    for(let i=0;i<400;i++){s.ships.Enterprise.position.z-=7.5;frame(.05);}
    assert(s.camera.zoom>1.2,'a distant ship gets a tighter optical shot');assert(s.camera.zoom<=4);
    const before=s.camera.zoom;s.zoom=2;frame(.05);
    assert(s.camera.zoom<=before);assert(before-s.camera.zoom<=.125+1e-8,'lens changes do not jump');
    assert.equal(s.camera.projectionMatrix.elements[9],0,'Cinema does not pin Enterprise to the bottom edge');
  }
});

test('Cinema remains horizontal through ship rolls, climbs and heading reversals',()=>{
  const {s,T,frame}=fixture();
  for(let i=0;i<400;i++){
    s.ships.Enterprise.rotation.set(.7,Math.PI,1.3);s.ships.Yorktown.rotation.set(-.6,-Math.PI,-1.1);
    s.ships.Yorktown.position.y=700*Math.sin(i*.01);frame(.05);
    const right=new T.Vector3(1,0,0).applyQuaternion(s.camera.quaternion),forward=s.camera.getWorldDirection(new T.Vector3());
    assert(Math.abs(right.y)<1e-8,'the horizon has no bank');assert(Math.abs(forward.y)<=.50001,'ordinary shots avoid steep camera pitches');
    assert.equal(s.camera.up.y,1);
  }
});

test('Cinema flies to changing shots, limits movement after stalls, and freezes when paused',()=>{
  const {s,frame}=fixture(),start=s.camera.position.clone();
  for(let i=0;i<1500;i++)frame(1/60);
  assert(s.camera.position.distanceTo(start)>100,'the shuttle explores new viewing angles');assert(s.cinemaTracking.shot>=3);
  const before=s.camera.position.clone(),direction=s.camera.getWorldDirection(new s.T.Vector3());s.orbit.x=Math.PI;
  frame(3);assert(s.camera.position.distanceTo(before)<=22+1e-7);assert(direction.angleTo(s.camera.getWorldDirection(new s.T.Vector3()))<=Math.PI/60+1e-6);
  const position=s.camera.position.clone(),gaze=s.camera.quaternion.clone(),zoom=s.camera.zoom;
  s.ships.Enterprise.position.x+=3000;s.ships.Yorktown.position.x+=3000;frame(0,true);
  assert(s.camera.position.distanceTo(position)<1e-7,'even a warp does not teleport the camera shuttle');assert(gaze.angleTo(s.camera.quaternion)<1e-7);assert.equal(s.camera.zoom,zoom);
  s.setCamera('chase');assert.equal(s.cinemaTracking,null);
});

test('Cinema shuttle also operates in Free Flight without being overridden by the Chase camera',()=>{
  const {s,T,frame}=fixture();s.sim.freeFlight=true;frame(.05);
  const position=s.camera.position.clone(),target=new T.Vector3();
  assert.equal(s.trackFreeFlightCamera(position,target),false);assert.equal(s.trackGameplayCamera(position,.05),false);
});

test('Cinema keeps action visible during natural operator pans toward Enterprise',()=>{
  for(const moving of [false,true]){
    const {s,frame}=fixture();s.ships.Yorktown.position.set(0,100,-900);let visibleFrames=0,actionFrames=0;
    for(let i=0;i<600;i++){
      if(moving)for(const ship of Object.values(s.ships))ship.position.x+=5;
      frame(.05);
      const focus=s.cinemaTracking.focus,subjects=focus==='pair'?Object.values(s.ships):[s.ships[focus]];
      if(subjects.some(ship=>{const p=ship.position.clone().project(s.camera);return Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1;}))visibleFrames++;
      if(Object.values(s.ships).some(ship=>{const p=ship.position.clone().project(s.camera);return Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1;}))actionFrames++;
    }
    assert(visibleFrames>=570,'brief operator pans still acquire the intended subject promptly');
    assert(actionFrames>=590,'the previous subject remains in view during almost all of a reframing pan');
  }
});

test('each committed turn establishes both ships for five seconds with a lens that fits the shot',()=>{
  const {s,T,frame}=fixture();s.ships.Yorktown.position.set(0,100,-900);
  s.camera.position.set(600,200,600);s.camera.lookAt(new T.Vector3(0,50,-450));s.camera.zoom=3;
  s.sim.turn={number:1,phase:'attack'};
  for(let i=0;i<100;i++)frame(.05);
  assert(s.cinemaTracking.establishing);assert.equal(s.cinemaTracking.focus,'pair');assert(s.camera.zoom>0&&s.camera.zoom<=6);
  for(const ship of Object.values(s.ships)){const p=ship.position.clone().project(s.camera);assert(Math.abs(p.x)<1&&Math.abs(p.y)<1);}
  for(let i=0;i<10;i++)frame(.05);assert.equal(s.cinemaTracking.establishing,false);
  s.sim.turn.number=2;frame(.05);assert(s.cinemaTracking.establishing);assert.equal(s.cinemaTracking.focus,'pair');
  const elapsed=s.cinemaTracking.elapsed,until=s.cinemaTracking.establishUntil;for(let i=0;i<100;i++)frame(0,true);
  assert.equal(s.cinemaTracking.elapsed,elapsed);assert.equal(s.cinemaTracking.establishUntil,until,'pausing cannot consume or repeatedly restart the opening');
});

test('Enterprise receives ST-Command motion lead, bounded lead room and a gradual recovery after stopping',()=>{
  const {s,frame}=fixture();s.sim.enemy.hull=0;frame(0);s.cinemaSpeedPercent=0;
  for(let i=0;i<300;i++){
    s.ships.Enterprise.position.x+=2;frame(.02);
    const operator=s.cinemaTracking.operator;
    assert(operator.lead.length()<=operator.leadLimit+1e-8);assert(operator.history.length<60);
  }
  const operator=s.cinemaTracking.operator,lead=operator.lead.length();
  assert(operator.lead.x>0,'the operator aims ahead of Enterprise moving to screen-right');
  assert(s.ships.Enterprise.position.clone().project(s.camera).x<0,'Enterprise has space ahead of its motion');
  const old=operator.lead.clone();frame(.02);assert(operator.lead.distanceTo(old)<lead*.3,'stopping does not snap the lead away');
  for(let i=0;i<200;i++)frame(.02);assert(operator.lead.length()<lead*.1);
});

test('Cinema follows the actual ship center as Enterprise rotates',()=>{
  const {s,T}=fixture(),ship=s.ships.Enterprise,model=new T.Group(),hull=new T.Mesh(new T.BoxGeometry(80,20,120),new T.MeshBasicMaterial());
  hull.position.set(12,5,-20);model.add(hull);ship.add(model);ship.userData.model=model;
  for(const angle of [0,.5,1]){ship.rotation.y=angle;ship.updateMatrixWorld(true);assert(s.cinemaSubject(ship).distanceTo(hull.getWorldPosition(new T.Vector3()))<1e-7);}
});

test('Cinema centers Enterprise during withdrawals instead of pairing or following Yorktown',()=>{
  for(const scenario of ['withdraw','disengage','flee','enemy-retreat','replay']){
    const {s,frame}=fixture();s.ships.Yorktown.position.set(700,100,-900);
    s.sim.turn={number:1,phase:scenario==='withdraw'||scenario==='disengage'?scenario:'attack',maneuver:scenario==='flee'?'flee':'direct'};
    if(scenario==='enemy-retreat')s.sim.enemyRetreating=true;
    if(scenario==='replay')s.sim.replayShot={kind:'withdrawal'};
    for(let i=0;i<300;i++){frame(.05);assert.equal(s.cinemaTracking.focus,'Enterprise',scenario);}
    assert.equal(s.cinemaTracking.establishing,false);assert.equal(s.cinemaTracking.operator,null);
    const p=s.ships.Enterprise.position.clone().project(s.camera);
    const offset=.1*s.camera.zoom/s.cinemaTracking.lensZoom;
    assert(Math.abs(p.x+offset)<.02&&Math.abs(p.y-offset)<.02,'the lower-right aim offset moves Enterprise left and up at the applied lens magnification');
  }
});

test('Cinema holds both fighting ships in a shared composition across shot changes',()=>{
  for(const aspect of [.7,1.8,2.5]){
    const {s,T,frame}=fixture(aspect);s.ships.Yorktown.position.set(0,100,-900);
    s.camera.position.set(700,200,700);s.camera.lookAt(new T.Vector3(0,50,-450));
    for(let i=0;i<700;i++){
      for(const ship of Object.values(s.ships))ship.position.x+=1;
      frame(.05);
      if(i<100)continue;
      assert.equal(s.cinemaTracking.focus,'pair',`scheduled shots retain the two-ship fight (${aspect}, frame ${i}, eye ${s.camera.position.toArray()})`);
      for(const ship of Object.values(s.ships)){
        const p=ship.position.clone().project(s.camera);
        assert(Math.abs(p.x)<.94&&Math.abs(p.y)<.94&&Math.abs(p.z)<1,'both ships have room inside the frame');
      }
    }
  }
});

test('Cinema eases pan direction reversals and lens reversals without a velocity jump',()=>{
  const {s,T,frame}=fixture();s.sim.enemy.hull=0;frame(.02);s.cinemaSpeedPercent=0;
  let pan=s.cinemaTracking.panRate,lens=s.cinemaTracking.lensVelocity;
  for(let i=0;i<600;i++){
    s.ships.Enterprise.position.set(i<300?250:-250,0,-900);
    s.zoom=i<300?.5:3;frame(.02);
    const state=s.cinemaTracking;
    assert(Math.abs(state.panRate-pan)<=65*Math.PI/180*.02+1e-8,'pan acceleration stays bounded through a new bearing');
    assert(Math.abs(state.lensVelocity-lens)<.3,'lens speed eases through a new framing request');
    pan=state.panRate;lens=state.lensVelocity;
  }
});

test('Cinema pans around after ships pass directly behind the shuttle, including an exact reversal',()=>{
  for(const paired of [false,true]){
    const {s,T,frame}=fixture();s.sim.enemy.hull=paired?100:0;frame(.02);
    const state=s.cinemaTracking;s.cinemaSpeedPercent=0;state.velocity.set(0,0,0);state.position.set(0,0,0);
    state.gaze.set(0,0,-1);state.panRotation=null;state.panRate=0;state.operator=null;
    s.ships.Enterprise.position.set(0,0,600);s.ships.Yorktown.position.set(0,0,900);
    state.framingCenter=new T.Vector3(0,0,paired?750:600);
    const position=state.position.clone();frame(.02);
    assert(state.gaze.z<-.99,'the reverse view starts with a gradual pan');
    const paused=state.gaze.clone(),rate=state.panRate;frame(0,true);
    assert(state.gaze.distanceTo(paused)<1e-9);assert.equal(state.panRate,rate);
    for(let i=0;i<400;i++){
      const before=state.gaze.clone();frame(.02);
      assert(before.angleTo(state.gaze)<=55*Math.PI/180*.02+1e-7,'reverse pan respects ST-Commands speed limit');
      assert(state.position.distanceTo(position)<1e-9,'panning does not relocate the shuttle');
    }
    assert(state.gaze.z>.99,'the operator acquires ships directly behind the shuttle');
    assert.equal(state.relocation,undefined);
  }
});

test('distant Cinema action triggers a short fade with relocation hidden at full black',()=>{
  const {s,frame}=fixture();frame(.05);
  s.ships.Enterprise.position.x+=8000;s.ships.Yorktown.position.x+=8000;
  const original=s.camera.position.clone();frame(0,true);assert(s.camera.position.distanceTo(original)<1e-8,'a paused warp cannot teleport the shuttle');
  let moved=false,partial=false;
  for(let i=0;i<35;i++){
    const previous=s.camera.position.clone();frame(.05);
    if(s.cinemaTracking.fadeOpacity>0&&s.cinemaTracking.fadeOpacity<1)partial=true;
    if(s.camera.position.distanceTo(previous)>300*.05+1e-7){assert.equal(s.cinemaTracking.fadeOpacity,1);moved=true;}
  }
  assert(partial&&moved);assert.equal(s.cinemaTracking.fadeOpacity,0);
  assert(s.camera.position.distanceTo(s.ships.Enterprise.position)<2200,'the shuttle resets close to the ships');
  const right=new s.T.Vector3(1,0,0).applyQuaternion(s.camera.quaternion);assert(Math.abs(right.y)<1e-8);
});

test('Cinema relocation freezes on pause, avoids blocked viewpoints and renders its fade into the canvas',()=>{
  const {s,T,frame}=fixture();frame(.05);s.ships.Enterprise.position.x+=8000;s.ships.Yorktown.position.x+=8000;
  s.sim.stationTrace=from=>from.x>8500&&Math.abs(from.z+800)<250?{}:null;
  for(let i=0;i<50&&!s.cinemaTracking.fadeOpacity;i++)frame(.05);
  const position=s.camera.position.clone(),opacity=s.cinemaTracking.fadeOpacity;
  for(let i=0;i<50;i++)frame(0,true);
  assert.equal(s.cinemaTracking.fadeOpacity,opacity);assert(s.camera.position.distanceTo(position)<1e-8);
  let renders=0;s.renderer={autoClear:true,render(scene,camera){renders++;assert.equal(this.autoClear,false);assert(camera instanceof T.OrthographicCamera);}};
  s.renderCinemaFade();assert.equal(renders,1);assert.equal(s.renderer.autoClear,true);assert.equal(s.cinemaFade.material.opacity,opacity);
  for(let i=0;i<40;i++)frame(.05);
  assert(s.camera.position.x>8000&&s.camera.position.distanceTo(s.ships.Enterprise.position)<2200,'a blocked angle is replaced by a clear viewpoint on the same side');
  s.setCamera('chase');s.renderCinemaFade();assert.equal(renders,1,'leaving Cinema removes the fade');
});

test('Cinema flies on the established side as the action line turns and ships cross',()=>{
  const {s,T,frame}=fixture();s.camera.position.set(900,180,-450);s.camera.lookAt(0,50,-450);
  let screenOrder;
  for(let i=0;i<1800;i++){
    const a=i*.0008,along=new T.Vector3(Math.sin(a),0,-Math.cos(a));
    s.ships.Enterprise.position.copy(along).multiplyScalar(-450).add(new T.Vector3(0,0,-450));
    s.ships.Yorktown.position.copy(along).multiplyScalar(450).add(new T.Vector3(0,100,-450));
    s.orbit.x=i>900?Math.PI*2:0;frame(.05);
    const midpoint=s.ships.Enterprise.position.clone().lerp(s.ships.Yorktown.position,.5);
    assert(s.camera.position.clone().sub(midpoint).dot(s.cinemaTracking.actionSide)>0,'the shuttle retains its established side');
    if(i>100){const sign=Math.sign(s.ships.Enterprise.position.clone().project(s.camera).x-s.ships.Yorktown.position.clone().project(s.camera).x);screenOrder??=sign;assert.equal(sign,screenOrder,'camera motion does not reverse the ships on screen');}
  }
  const side=s.cinemaTracking.actionSide.clone(),a=s.ships.Enterprise.position.clone(),b=s.ships.Yorktown.position.clone();
  for(let i=0;i<=100;i++){s.ships.Enterprise.position.copy(a).lerp(b,i/100);s.ships.Yorktown.position.copy(b).lerp(a,i/100);frame(.05);assert(s.cinemaTracking.actionSide.dot(side)>.99,'ships crossing do not flip the viewing hemisphere');}
});

test('Cinema flies toward Enterprises preferred rear quarter as it turns and uses that POV after a fade reset',()=>{
  const {s,frame}=fixture();s.sim.enemy.hull=0;
  for(let i=0;i<200;i++)frame(.05);
  assert(s.camera.position.x>80&&s.camera.position.z>80,'the shuttle seeks an elevated rear-quarter view');
  s.ships.Enterprise.rotation.y=Math.PI;
  let previous=s.camera.position.clone();
  for(let i=0;i<200;i++){
    frame(.05);assert(s.camera.position.distanceTo(previous)<=300*.05+1e-7,'following the preferred POV remains a physical shuttle flight');previous.copy(s.camera.position);
    assert(s.camera.position.x>0,'the approach stays on the established viewing side');
  }
  assert(s.camera.position.z<-60,'the shuttle follows the stern to Enterprises new heading');
  s.ships.Enterprise.position.x+=8000;
  for(let i=0;i<40;i++)frame(.05);
  const offset=s.camera.position.clone().sub(s.ships.Enterprise.position);
  assert(offset.x>0&&offset.z<0&&offset.length()<1000,'fade resets also acquire the preferred rear-quarter POV');
  assert.equal(s.cinemaTracking.fadeOpacity,0);
});
test('Keep Your Distance holds Enterprise as the Cinema subject, including opening and relocation',()=>{
  const {s,frame}=fixture();
  s.sim.turn={phase:'approach',number:1,maneuver:'distance'};
  s.ships.Yorktown.position.set(300,0,-500);
  for(let i=0;i<100;i++)frame(.05);
  assert.equal(s.cinemaTracking.focus,'Enterprise');
  assert.equal(s.cinemaTracking.establishing,false);
  assert(s.cinemaTracking.framingCenter.distanceTo(s.cinemaSubject(s.ships.Enterprise))<1e-7);
  s.cinemaTracking.position.set(5000,0,0);
  for(let i=0;i<20;i++)frame(.05);
  assert.equal(s.cinemaTracking.focus,'Enterprise');
  assert(s.cinemaTracking.position.distanceTo(s.cinemaSubject(s.ships.Enterprise))>200,'camera stays outside the hull');
});

test('Tactical retains the Cinema shuttle pose without displaying its outline',()=>{
  const {s,T,frame}=fixture();s.scene=new T.Scene();s.updateStationDetail=()=>{};
  frame(.05);const pose=s.cinemaShuttlePose.position.clone();
  s.setCamera('tactical');s.updateTacticalShuttle();
  assert.equal(s.tacticalShuttle.visible,false);
  assert(s.tacticalShuttle.position.distanceTo(pose)<1e-7);
  const vertices=s.tacticalShuttle.geometry.attributes.position;
  assert(vertices.count>12,'outline consists of separate short dashes');
  for(let i=0;i<vertices.count;i+=2){
    const a=new T.Vector3().fromBufferAttribute(vertices,i),b=new T.Vector3().fromBufferAttribute(vertices,i+1);
    assert(a.distanceTo(b)<=10.00001);
  }
  s.setCamera('chase');s.updateTacticalShuttle();assert(!s.tacticalShuttle.visible);
  assert(s.cinemaShuttlePose.position.distanceTo(pose)<1e-7);
});

test('the Tactical viewing arc follows the shuttle lens and remains subtle',()=>{
  const {s,T,frame}=fixture();s.scene=new T.Scene();s.updateStationDetail=()=>{};frame(0);
  const wide=s.cinemaShuttlePose.horizontalFov;s.cinemaTracking.lensZoom=3;frame(0);
  assert(s.cinemaShuttlePose.horizontalFov<wide,'optical zoom narrows the indicated view');
  s.setCamera('tactical');s.updateTacticalShuttle(0);
  const fov=s.tacticalShuttle.userData.fov,edge=fov.arc.geometry.attributes.position;
  assert(fov.fan.material.opacity<=.1);assert(fov.arc.material.opacity<=.35);
  assert.equal(fov.fan.visible,false,'full Tactical leaves the viewing cone unshaded');
  const before=Math.abs(edge.getX(0));s.cinemaTracking.lensZoom=4;s.updateTacticalShuttle(0);
  assert(Math.abs(edge.getX(0))<before,'the Tactical arc updates with a changed lens');
  assert(fov.radius>210,'the viewing line extends beyond the longer arc radius');
  const radius=fov.radius,center=s.ships.Enterprise.position.clone().lerp(s.ships.Yorktown.position,.5);
  assert(radius>Math.hypot(s.cinemaShuttlePose.position.x-center.x,s.cinemaShuttlePose.position.z-center.z)+1250*Math.hypot(1,s.camera.aspect),'the cone covers the entire tactical overview');
  s.zoom=3;s.updateTacticalShuttle(0);assert(fov.radius>radius*1.5,'extend the cone when Tactical zooms out');
  s.zoom=.5;s.updateTacticalShuttle(0);assert(fov.radius<radius,'reduce its reach when Tactical zooms back in');
});

test('Tactical shows the live Cinema flight while its own camera controls stay independent',()=>{
  const cinema=fixture(),tactical=fixture(),{s,T}=tactical;
  for(const f of [cinema,tactical]){f.s.scene=new f.T.Scene();f.s.updateStationDetail=()=>{};f.frame(.05);}
  const tracking=s.cinemaTracking,start=tracking.position.clone();
  s.setCamera('tactical');assert.equal(s.cinemaTracking,tracking);
  s.camera.position.set(300,12000,700);s.camera.lookAt(0,0,0);s.camera.zoom=4;
  s.orbit={x:2,y:.8};s.zoom=2;
  const eye=s.camera.position.clone(),rotation=s.camera.quaternion.clone();
  for(let i=0;i<200;i++){
    for(const f of [cinema,tactical])for(const ship of Object.values(f.s.ships))ship.position.x+=5;
    cinema.frame(.05);s.updateTacticalShuttle(.05);
    assert(s.tacticalShuttle.position.distanceTo(cinema.s.cinemaShuttlePose.position)<1e-7,'the outline follows the same flight as Cinema');
    assert(s.cinemaShuttlePose.gaze.distanceTo(cinema.s.cinemaShuttlePose.gaze)<1e-7);
  }
  assert(s.tacticalShuttle.position.distanceTo(start)>100,'the shuttle moves live in Tactical');
  assert(s.camera.position.distanceTo(eye)<1e-9);assert(rotation.angleTo(s.camera.quaternion)<1e-7);assert.equal(s.camera.zoom,4);
  assert.equal(s.zoom,2);assert.equal(s.orbit.x,2);
  const stopped=s.tacticalShuttle.position.clone();s.updateTacticalShuttle(0,true);
  assert(s.tacticalShuttle.position.distanceTo(stopped)<1e-9,'pause freezes the shuttle');
  s.setCamera('cinematic');assert.equal(s.cinemaTracking,tracking);assert.equal(s.zoom,1);assert.equal(s.orbit.x,0);
  tactical.frame(.05);cinema.frame(.05);
  assert(s.camera.position.distanceTo(cinema.s.camera.position)<1e-7,'returning to Cinema resumes the live shuttle');
});

test('entering Tactical before Cinema seeds the flight before the overview camera moves',()=>{
  const {s,T}=fixture();s.scene=new T.Scene();s.updateStationDetail=()=>{};
  const seed=s.camera.position.clone();s.setCamera('tactical');s.camera.position.set(0,12000,0);s.camera.zoom=4;
  s.updateTacticalShuttle(.05);
  assert(s.tacticalShuttle.position.distanceTo(seed)<1,'the shuttle starts at its saved flight position');
  assert.equal(s.cinemaTracking.lensZoom<2,true,'the Tactical lens does not seed the Cinema lens');
});


test('Cinema camera shuttle models follow all three feeds and the visibility option',()=>{
  const {s,T,frame}=fixture(1.8,true);s.scene=new T.Scene();frame(.05);
  s.updateCinemaCameraShuttles();assert.equal(s.cinemaCameraModels,undefined);
  s.showCinemaCameraShuttles=true;s.updateCinemaCameraShuttles();
  assert.equal(s.cinemaCameraModels.length,3);
  for(const [i,shuttle] of s.cinemaCameraModels.entries()){
    assert(shuttle.position.equals(s.cinemaShuttlePoses[i].position));
    assert.equal(shuttle.visible,i!==s.cinemaDirector.active,'the on-air camera cannot film its own housing');
    assert(shuttle.children.some(part=>part.isMesh));
  }
  s.showCinemaCameraShuttles=false;s.updateCinemaCameraShuttles();assert(s.cinemaCameraModels.every(shuttle=>!shuttle.visible));
  s.showCinemaCameraShuttles=true;s.mode='chase';s.updateCinemaCameraShuttles();assert(s.cinemaCameraModels.every(shuttle=>!shuttle.visible));
});


test('Reckless B and C maintain close rear-quarter positions while their own ships move and turn',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaFlightMode='reckless';s.sim.player={speed:0};s.sim.enemy.speed=0;
  s.ships.Enterprise.position.set(-1000,0,0);s.ships.Yorktown.position.set(1000,0,0);s.ships.Yorktown.rotation.y=Math.PI;
  for(let i=0;i<1200;i++)frame(.05);
  s.sim.player.speed=s.sim.enemy.speed=100;
  for(let i=0;i<1000;i++){
    const turn=Math.min(Math.PI/2,Math.max(0,i-100)/600*Math.PI/2);
    s.ships.Enterprise.rotation.y=turn;s.ships.Yorktown.rotation.y=Math.PI-turn;
    for(const ship of Object.values(s.ships))ship.position.addScaledVector(new T.Vector3(0,0,-1).applyQuaternion(ship.quaternion),5);
    frame(.05);
    if(i<800)continue;
    for(const [key,name] of [['cinemaSecondTracking','Enterprise'],['cinemaThirdTracking','Yorktown']]){
      const state=s[key],ship=s.ships[name],offset=state.position.clone().sub(s.cinemaSubject(ship)),aft=new T.Vector3(0,0,1).applyQuaternion(ship.quaternion);
      assert(offset.clone().normalize().dot(aft)>.6,name+' camera follows behind the moving ship');
      assert(offset.length()<300,name+' camera maintains its close trailing distance: '+offset.length());
      assert(state.velocity.length()<=state.maxSpeed+.001,'following a moving subject respects the capacity setting');
    }
  }
});


test('Reckless cameras carry momentum around a moving turn and face the ship bows',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaFlightMode='reckless';s.cinemaSpeedPercents=[200,200,200];s.sim.player={speed:0};s.sim.enemy.speed=0;
  s.ships.Enterprise.position.set(-2000,0,0);s.ships.Yorktown.position.set(2000,0,0);s.ships.Yorktown.rotation.y=Math.PI;
  for(let i=0;i<1000;i++)frame(.05);
  s.sim.player.speed=s.sim.enemy.speed=100;
  let worstRear=1;
  for(let i=0;i<900;i++){
    const turn=Math.min(Math.PI,Math.max(0,i-100)/240*Math.PI);
    s.ships.Enterprise.rotation.y=turn;s.ships.Yorktown.rotation.y=Math.PI-turn;
    for(const ship of Object.values(s.ships))ship.position.addScaledVector(new T.Vector3(0,0,-1).applyQuaternion(ship.quaternion),5);
    const velocities=[s.cinemaSecondTracking.velocity.clone(),s.cinemaThirdTracking.velocity.clone()];
    frame(.05);
    for(const [index,key,name] of [[0,'cinemaSecondTracking','Enterprise'],[1,'cinemaThirdTracking','Yorktown']]){
      const state=s[key],ship=s.ships[name],center=s.cinemaSubject(ship),forward=new T.Vector3(0,0,-1).applyQuaternion(ship.quaternion),offset=state.position.clone().sub(center);
      assert(state.velocity.distanceTo(velocities[index])<=130*.05+.001,'a direction change preserves momentum instead of snapping velocity');
      if(i>=150&&i<400)worstRear=Math.min(worstRear,-offset.clone().normalize().dot(forward));
      if(i>=800){
        const fore=center.clone().addScaledVector(forward,60).sub(state.position).normalize();
        assert(s.cinemaShuttlePoses[index+1].gaze.dot(fore)>.98,name+' camera aims at the bow');
        assert(-offset.normalize().dot(forward)>.6,name+' tracker remains aft after the turn');
      }
    }
  }
  assert(worstRear>.25,'trackers try to hold the rear perspective throughout a moving turn: '+worstRear);
});


test('B and C frame both nearby ships without changing their assigned trailing subjects',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaFlightMode='cautious';s.cinemaSpeedPercents=[200,200,200];s.sim.player={hull:100,speed:0};s.sim.enemy.speed=0;
  s.ships.Enterprise.position.set(0,0,0);s.ships.Yorktown.position.set(100,0,0);
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(80,30,140),new T.MeshBasicMaterial()));
  for(let i=0;i<1200;i++)frame(.05);
  const camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);
  for(const [index,key,name] of [[1,'cinemaSecondTracking','Enterprise'],[2,'cinemaThirdTracking','Yorktown']]){
    assert.equal(s[key].focus,name);assert.equal(s[key].framingPair,true,name+' tracker can include the nearby opponent');
    const pose=s.cinemaShuttlePoses[index];camera.zoom=s[key].lensZoom;camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateProjectionMatrix();camera.updateMatrixWorld();
    for(const ship of Object.values(s.ships))for(const corner of s.cinemaSubjectBounds.get(ship)){
      const point=ship.localToWorld(corner.clone()).project(camera);assert(Math.abs(point.x)<.95&&Math.abs(point.y)<.95&&point.z>-1&&point.z<1,'both full ships stay inside the picture');
    }
  }
  s.ships.Yorktown.position.x=2500;
  for(let i=0;i<200;i++)frame(.05);
  assert.equal(s.cinemaSecondTracking.framingPair,false);assert.equal(s.cinemaThirdTracking.framingPair,false,'separated ships return to individual close coverage');
});


test('Camera A has twice the capacity of B and C at matching slider settings and can use that speed',()=>{
  const {s,frame}=fixture(1.8,true);s.cinemaSpeedPercents=[200,200,200];frame(0);
  const states=[s.cinemaTracking,s.cinemaSecondTracking,s.cinemaThirdTracking];states.forEach(state=>state.nextRelocation=Infinity);
  assert.deepEqual(states.map(state=>state.maxSpeed),[1200,600,600]);
  for(let i=0;i<800;i++){for(const ship of Object.values(s.ships))ship.position.x+=40;frame(.05);}
  assert(s.cinemaTracking.velocity.length()>800,'A can exceed the other cameras maximum speed while repositioning');
  assert(s.cinemaSecondTracking.velocity.length()<=600+.001);assert(s.cinemaThirdTracking.velocity.length()<=600+.001);
});


test('automatic director prefers A for similar coverage but accepts clearly better subject detail',()=>{
  for(const gain of [1,1.3]){
    const {s,frame}=fixture(1.8,true);s.sim.player={hull:100};s.sim.enemy.hull=0;
    for(let i=0;i<500;i++)frame(.05);
    const synchronize=s.synchronizeCinemaTrackers.bind(s);
    s.synchronizeCinemaTrackers=(states,poses,positions,targets,velocity,step)=>{
      synchronize(states,poses,positions,targets,velocity,step);
      states[0].lensZoom*=.6;
      states[1].position.copy(states[0].position);states[1].lensZoom=states[0].lensZoom*gain;
      poses[1].position.copy(poses[0].position);poses[1].gaze.copy(poses[0].gaze);
      positions[1].copy(positions[0]);targets[1].copy(targets[0]);
    };
    s.takeCinemaCamera(0);s.takeCinemaCamera(null);s.cinemaDirector.sequence=3;s.cinemaDirector.held=10;frame(.05);
    assert.equal(s.cinemaDirector.active,gain===1?0:1,gain===1?'A wins equivalent framing':'B can still win with meaningfully better detail');
    s.takeCinemaCamera(2);frame(.05);assert.equal(s.cinemaDirector.active,2,'manual takes override the preference');
  }
});


test('Reckless B and C approach one kilometer with an unzoomed lens for close hull detail',()=>{
  const {s,T,frame}=fixture(1.8,true);s.cinemaFlightMode='reckless';s.cinemaAutoSpeed=true;s.cinemaSpeedPercents=[200,200,200];s.sim.player={hull:100,speed:0};s.sim.enemy.speed=0;
  s.ships.Enterprise.position.set(-1000,0,0);s.ships.Yorktown.position.set(1000,0,0);
  for(const ship of Object.values(s.ships))ship.add(new T.Mesh(new T.BoxGeometry(80,30,140),new T.MeshBasicMaterial()));
  for(let i=0;i<1000;i++){frame(.05);assert.equal(s.cinemaSecondTracking.lensZoom,1);assert.equal(s.cinemaThirdTracking.lensZoom,1);}
  const camera=new T.PerspectiveCamera(s.framingFov,s.framingAspect,.5,65000);
  for(const [index,key,name] of [[1,'cinemaSecondTracking','Enterprise'],[2,'cinemaThirdTracking','Yorktown']]){
    const state=s[key],pose=s.cinemaShuttlePoses[index],ship=s.ships[name],distance=state.position.distanceTo(s.cinemaSubject(ship));
    assert(Math.abs(distance-state.followDistance)<1,'camera reaches its calculated close framing distance');
    assert(Math.abs(distance-100)<1,'camera reaches one kilometer from its assigned ship center');
    camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateMatrixWorld();
    const corners=s.cinemaSubjectBounds.get(ship).map(point=>ship.localToWorld(point.clone()).project(camera)),edge=Math.max(...corners.flatMap(point=>[Math.abs(point.x),Math.abs(point.y)]));
    assert(edge>.5,'unzoomed view shows close hull detail: '+edge);
  }
  s.zoom=2;frame(.05);assert.equal(s.cinemaSecondTracking.lensZoom,1);assert.equal(s.cinemaThirdTracking.lensZoom,1);
});

test('automatic Camera A speed exceeds its base setting while B and C respect their speed settings',()=>{
  for(const mode of ['cautious','reckless']){
    const {s,T,frame}=fixture(1.8,true);s.cinemaFlightMode=mode;s.cinemaAutoSpeed=true;s.cinemaSpeedPercents=[50,50,50];s.sim.player={hull:100,speed:800};s.sim.enemy.speed=800;
    for(const ship of Object.values(s.ships))ship.rotation.y=-Math.PI/2;
    frame(0);const states=[s.cinemaTracking,s.cinemaSecondTracking,s.cinemaThirdTracking],maximums=[0,0,0];
    for(let i=0;i<500;i++){
      for(const ship of Object.values(s.ships))ship.position.x+=40;
      const before=states.map(state=>({position:state.position.clone(),velocity:state.velocity.clone()}));frame(.05);
      states.forEach((state,index)=>{
        maximums[index]=Math.max(maximums[index],state.velocity.length());
        if(index===0)assert(!state.relocation,'automatic A catch-up flies to the shot instead of teleporting');
        if(index===0)assert(state.position.distanceTo(before[index].position)<=Math.max(state.maxSpeed,before[index].velocity.length())*.05+.001,'A travel follows physical velocity');
        else assert(state.velocity.length()<=150+.001,'B and C respect their chosen percentage limits');
      });
    }
    assert(maximums[0]>600,'A can exceed its base limit: '+maximums);
    assert(maximums[1]<=150+.001&&maximums[2]<=150+.001);

  }
});
