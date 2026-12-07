const {test}=require('node:test');
const assert=require('node:assert/strict');
const B=require('../engine.js');

test('opposite manual helm input reverses heading on the first frame and holds after release',()=>{
  for(const sign of [-1,1])for(const dt of [1/60,.1]){
    const s=new B.Simulation();s.startFreeFlight();
    Object.assign(s.player,{x:50000,y:50000,z:50000,heading:sign<0?359.99:.01,turnRate:sign*30});
    const before=s.player.heading,keys=sign<0?{right:true}:{left:true};
    s.tick(dt,keys);
    assert(s.player.turnRate*sign<0,'the first opposite input starts the requested turn');
    assert(B.delta(before,s.player.heading)*sign<0,'heading immediately changes in the requested direction across north');
    const rate=s.player.turnRate,heading=s.player.heading;
    s.tick(dt);
    assert.equal(s.player.turnRate,rate,'releasing helm retains the newly selected turn');
    assert(B.delta(heading,s.player.heading)*sign<0);
    s.tick(dt,keys);assert(Math.abs(s.player.turnRate)>Math.abs(rate),'holding the same direction still increases its turn rate');
  }
});

test('practice phaser beam follows the player bow instead of tracking Yorktown',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),c={window:{},Battle:B,console,AbortController};
  vm.createContext(c);for(const file of ['vendor/three.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const scene=Object.create(c.window.BattleScene.prototype),T=scene.T=c.window.AlpineThree;
  scene.sim=new B.Simulation();scene.sim.startFreeFlight();const ship=new T.Group(),model=new T.Group();ship.add(model);ship.userData.model=model;
  scene.ships={Enterprise:ship};
  for(const heading of [0,90,217]){
    scene.sim.player.heading=heading;scene.sim.player.pitch=25;
    const {start,end}=scene.weaponEndpoints('Enterprise','Yorktown',null,true),beam=end.sub(start).normalize(),forward=B.direction(scene.sim.player);
    const emitter=model.worldToLocal(start.clone());assert.equal(emitter.x,0);assert.equal(emitter.y,.265);assert.equal(emitter.z,-1.65);
    assert(Math.abs(beam.x-forward.x)<1e-8);assert(Math.abs(beam.y-forward.y)<1e-8);assert(Math.abs(beam.z-forward.z)<1e-8);
  }
  const target=new T.Group(),targetModel=new T.Group();target.add(targetModel);target.userData.model=targetModel;target.position.set(250,200,-300);scene.station=target;
  const point={x:0,y:18,z:0};
  const {end}=scene.weaponEndpoints('Enterprise','K7',{emitter:{x:0,y:.265,z:-1.65},point});
  assert.deepEqual([...end.toArray()],[250,218,-300]);
});

test('free flight permits manual movement while both ships remain safe and Yorktown stays near K7',()=>{
  const s=new B.Simulation();s.startFreeFlight();
  const origin={...s.player},enemyOrigin={...s.enemy};let maxPatrolRange=0;
  for(let i=0;i<6000;i++){
    if(i%100===0){assert.equal(s.fire('phaser',s.enemy,s.player),false);assert.equal(s.fire('torpedo',s.enemy,s.player),false);}
    s.tick(.1,i<20?{right:true,more:true}:{});
    assert.equal(s.enemy.y,s.station.y+350);assert.equal(s.enemy.pitch,0);
    assert(Math.abs(Math.hypot(s.enemy.x-s.station.x,s.enemy.z-s.station.z)-700)<1e-6);
    assert(!s.stationTrace(s.enemy,s.enemy,60),'closer orbit keeps Yorktown clear of K7');
    maxPatrolRange=Math.max(maxPatrolRange,B.distance(s.enemy,s.station));
  }
  assert(B.distance(origin,s.player)>100);assert(B.distance(enemyOrigin,s.enemy)>100);
  assert(maxPatrolRange<800,`Patrol strayed ${maxPatrolRange} units`);
  assert.equal(s.shots,0);assert.equal(s.projectiles.length,0);assert.equal(s.result,null);
  for(const ship of [s.player,s.enemy]){assert.equal(ship.hull,100);assert.equal(ship.torpedoes,24);assert(Object.values(ship.shields).every(v=>v===100));}
  s.reset();assert.equal(s.freeFlight,false);assert.equal(s.turnBased,true);assert.equal(s.running,false);
});

test('free-flight weapons fire straight ahead with unlimited ammunition when no target is in range',()=>{
  const s=new B.Simulation();s.startFreeFlight();
  Object.assign(s.player,{x:50000,y:50000,z:50000,heading:73,pitch:22,capacitor:0,heat:100,torpedoes:0});
  s.player.integrity.weapons=0;
  s.resolveWeaponHit=()=>{throw new Error('practice shots must not resolve hull collisions');};
  const player=JSON.stringify({hull:s.player.hull,shields:s.player.shields}),enemy=JSON.stringify({hull:s.enemy.hull,shields:s.enemy.shields,integrity:s.enemy.integrity});
  assert.equal(s.contact,false);assert.equal(s.status('phaser'),'READY');assert.equal(s.status('torpedo'),'READY');
  assert.equal(s.fire('phaser'),true);assert.equal(s.fire('torpedo'),true);
  assert(s.events.some(event=>event.type==='beam'&&event.practice));assert(s.events.some(event=>event.type==='launch'&&event.practice));
  assert.equal(s.status('phaser'),'RECHARGING');assert.equal(s.fire('torpedo'),false);
  assert.equal(s.player.torpedoes,0);assert.equal(s.player.capacitor,0);
  const torpedo=s.projectiles[0],origin={...torpedo.pos},d=B.direction(s.player);
  assert.equal(torpedo.heading,73);assert.equal(torpedo.pitch,22);
  s.tick(.1);assert(Math.abs(torpedo.pos.x-origin.x-d.x*40)<1e-7);assert(Math.abs(torpedo.pos.y-origin.y-d.y*40)<1e-7);
  // An untargeted torpedo remains a practice shot.
  Object.assign(torpedo.pos,{x:s.station.x,y:s.station.y,z:s.station.z});
  for(let i=0;i<90;i++)s.tick(.1);
  assert.equal(s.projectiles.length,0);assert.equal(s.fire('phaser'),true);assert.equal(s.fire('torpedo'),true);
  assert.equal(JSON.stringify({hull:s.player.hull,shields:s.player.shields}),player);
  assert.equal(JSON.stringify({hull:s.enemy.hull,shields:s.enemy.shields,integrity:s.enemy.integrity}),enemy);
  assert.equal(s.result,null);assert(!s.events.some(event=>['impact','station-impact','destroyed'].includes(event.type)));
  s.running=false;assert.equal(s.fire('phaser'),false);assert.equal(s.status('torpedo'),'STANDING BY');
});

test('Free Flight phasers and torpedoes damage both targets without retaliation',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const drawing=new Proxy({}, {get:()=>()=>{}}),c={window:{},Battle:B,console,AbortController,document:{createElement:()=>({getContext:()=>drawing})}};
  vm.createContext(c);
  for(const file of ['vendor/three.js','geometry.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const scene=Object.create(c.window.BattleScene.prototype);
  scene.T=c.window.AlpineThree;scene.texture=()=>({});
  scene.ships={Enterprise:scene.makeShip('Enterprise','NCC-1701',false),Yorktown:scene.makeShip('Yorktown','NCC-1717',true)};
  for(const section of ['center','habitat 0','habitat 1','habitat 2','cargo pod','Yorktown'])for(const type of ['phaser','torpedo']){
    const s=new B.Simulation(97);s.startFreeFlight();s.setEnemyPersonality('k7');s.stopEnterprise();
    scene.sim=s;scene.station=scene.makeStation();
    s.resolveWeaponHit=(...args)=>scene.resolveWeaponHit(...args);
    const p=s.player,target=section==='Yorktown'?s.enemy:s.station;
    let point=target;
    if(section.startsWith('habitat')){
      const pod=target.pods[Number(section.at(-1))];
      point={x:target.x+pod.x*target.scale,y:target.y,z:target.z+pod.z*target.scale};
    }else if(section==='cargo pod'){
      point={x:target.x+target.cargo.x*target.scale,y:target.y+target.cargo.y*target.scale,z:target.z};
    }
    const dx=point.x-target.x,dz=point.z-target.z,radius=Math.hypot(dx,dz);
    Object.assign(p,{x:point.x+(radius?500*dx/radius:0),y:point.y,z:point.z+(radius?500*dz/radius:500)});
    Object.assign(p,{heading:B.bearing(p,point),pitch:B.elevation(p,point)});
    if(target===s.enemy)Object.assign(target.shields,Object.fromEntries(B.arcs.map(arc=>[arc,0])));
    assert(s.fire(type));assert(s.events.some(event=>['beam','launch'].includes(event.type)&&event.to===target.name&&!event.practice));
    for(let i=0;i<120;i++)s.tick(.05);
    assert(target.hull<100,type+' should damage '+section);
    if(target===s.station){
      const impact=s.events.find(event=>event.type==='station-impact');
      assert(impact.hit,type+' should hit the actual '+section+' mesh');
      assert(B.distance(impact.pos,point)<90,type+' should impact '+section+' where aimed');
    }
    assert(!s.events.some(event=>['beam','launch'].includes(event.type)&&event.from!=='Enterprise'));
    assert.equal(s.enemyRetreating,false);assert.equal(p.hull,100);assert.equal(p.torpedoes,24);assert.equal(s.battleStats.score,0);
  }
});

test('destroying both targets leaves Free Flight active and a committed battle restores them',()=>{
  const s=new B.Simulation(97);s.startFreeFlight();
  s.enemy.hull=1;s.enemy.repair='hull';s.station.hull=1;
  s.damageStation(s.player,100,'phaser');
  s.damage(s.enemy,s.player,1000,'torpedo','hull');
  const position={x:s.enemy.x,y:s.enemy.y,z:s.enemy.z};
  for(let i=0;i<160;i++)s.tick(.05);
  assert.equal(s.station.destroyed,true);assert.equal(s.enemy.hull,0);
  assert.deepEqual({x:s.enemy.x,y:s.enemy.y,z:s.enemy.z},position);
  assert.equal(s.result,null);assert.equal(s.running,true);
  assert.equal(s.events.filter(event=>event.type==='destroyed').length,1);
  s.freeFlight=false;s.turnBased=true;assert(s.applyPlanPreset('strong'));
  assert(s.commitOrders({fromFreeFlight:true}));
  assert.equal(s.station.hull,100);assert.equal(s.enemy.hull,100);
  assert.deepEqual({x:s.enemy.x,y:s.enemy.y,z:s.enemy.z},position);
});
