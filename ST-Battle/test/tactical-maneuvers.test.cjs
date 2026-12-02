const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../engine.js');
function duel(route){
  const s=new B.Simulation(97);s.running=true;
  Object.assign(s.player,{x:6000,y:0,z:0,heading:0,pitch:0,speed:150});
  Object.assign(s.enemy,{x:6000,y:0,z:-900,heading:180,pitch:0,speed:150});
  s.selectManeuver(route,0);
  ['phaser','phaser','torpedo'].forEach((weapon,i)=>assert(s.updateStep(i,{weapon,target:'hull',range:300,maneuvers:[0]})));
  assert(s.commitOrders());return s;
}
test('Ram requires a solid collision and damages both ships once, regardless of shields',()=>{
  const s=duel('ram');s.enemy.z=-90;s.player.integrity.weapons=s.enemy.integrity.weapons=0;
  s.tick(.05);
  assert(s.turn.navigation.rammed);assert(s.player.hull<55);assert(s.enemy.hull<55);
  assert(s.events.some(e=>e.type==='ship-collision'));
  assert.equal(s.events.filter(e=>e.weapon==='ram').length,2);
  assert(s.player.integrity.bridge<100);assert(s.enemy.reactor<100);
  const hull=[s.player.hull,s.enemy.hull];assert.equal(s.ramImpact(300),false);
  assert.deepEqual([s.player.hull,s.enemy.hull],hull);
  assert.equal(s.shots,0);assert.equal(s.hits,0);assert(s.battleStats.score>0);
});
test('Ram misses, glancing contacts, and ordinary collisions do not get heavy damage',()=>{
  const miss=duel('ram');miss.player.integrity.weapons=miss.enemy.integrity.weapons=0;miss.tick(.05);
  assert.equal(miss.player.hull,100);assert.equal(miss.enemy.hull,100);
  const glance=duel('ram');glance.enemy.z=-80;glance.enemy.heading=0;glance.enemy.speed=glance.player.speed=15;
  glance.player.integrity.weapons=glance.enemy.integrity.weapons=0;glance.tick(.05);
  assert(!glance.turn.navigation.rammed);assert.equal(glance.player.hull,100);assert.equal(glance.enemy.hull,100);
  const normal=duel('direct');assert.equal(normal.ramImpact(300),false);
});
test('A mutual lethal ram destroys both ships and records a defeat with both damage states',()=>{
  const s=duel('ram');s.player.hull=s.enemy.hull=20;s.enemy.z=-90;
  s.player.integrity.weapons=s.enemy.integrity.weapons=0;s.tick(.05);
  assert.equal(s.player.hull,0);assert.equal(s.enemy.hull,0);assert.equal(s.result,'defeat');assert.equal(s.running,false);
  assert.equal(s.events.filter(e=>e.type==='destroyed').length,2);
  assert.equal(s.lastReplay.result,'defeat');
  const frame=s.lastReplay.frames.at(-1);assert.equal(frame.player.hull,0);assert.equal(frame.enemy.hull,0);
});
test('Ram keeps closing after firing and aims ahead of a moving Yorktown',()=>{
  const s=duel('ram');for(const order of s.turn.orders){order.status='hit';order.firedStage=0;order.firedAt=-20;}
  s.time=20;s.turn.navigation.elapsed=20;s.advanceTurn(.05);assert.equal(s.turn.stageCompletedAt,null);
  s.enemy.heading=90;let aim;s.steerFlight=(ship,point)=>{aim=point;};s.autoHelm(.05);
  assert(aim.x>s.enemy.x);assert.equal(s.turn.navigation.stage,'attack');
  assert(s.desiredFlightSpeed(s.player,s.enemy,s.enemy,{mode:'ram'}).speed>100);
});

test('Collision course prioritizes lining up the turn, then commands maximum ramming speed',()=>{
  const s=duel('ram'),p=s.player;
  let alignedSpeed;
  for(const heading of [0,45,90,180]){
    p.heading=heading;
    const command=s.desiredFlightSpeed(p,s.enemy,s.enemy,{mode:'ram'});
    if(heading===0){assert.equal(command.speed,command.maximum);assert.equal(command.reason,'RAMMING SPEED');alignedSpeed=command.speed;}
    else{assert(command.speed<alignedSpeed,'a turn must reduce thrust instead of widening the ram approach');assert.equal(command.reason,'TURNING FOR ATTACK');}
  }
  p.heading=0;p.speed=30;p.flightAcceleration=0;s.autoHelm(.05);
  assert.equal(p.flightTargetSpeed,125*s.flightMobility(p)*1.5);assert(p.speed>30&&p.speed<31,'thrust builds smoothly toward maximum');
  s.autoHelm(.05,{less:true});assert.equal(p.flightTargetSpeed,B.MIN_IMPULSE_SPEED,'manual slowdown still takes priority');
});
test('Close battle follows a changing Yorktown course and matches its speed alongside',()=>{
  const s=duel('close');s.enemy.heading=s.player.heading=90;s.enemy.speed=70;
  Object.assign(s.player,{x:s.enemy.x-200,y:0,z:s.enemy.z+220});
  let aim;s.steerFlight=(ship,point)=>{aim=point;};s.autoHelm(.05);
  assert(s.turn.navigation.matchingCourse);assert(aim.x>s.player.x);
  assert(Math.abs(s.player.flightTargetSpeed-70)<1);assert.match(s.player.speedIntent,/MATCHING YORKTOWN/);
  s.enemy.heading=0;s.autoHelm(.05);assert(aim.z<s.player.z);
  assert.equal(s.turn.navigation.stage,'attack');
});
test('Chase pursues after its attacks are spent and finishes without a withdrawal phase',()=>{
  const s=duel('chase');for(const order of s.turn.orders){order.status='hit';order.firedStage=0;order.firedAt=-20;}
  s.enemy.heading=s.player.heading;
  for(const order of s.turn.enemyOrders)order.status='skipped';
  s.time=20;s.turn.navigation.elapsed=20;s.advanceTurn(.05);
  assert.equal(s.turn.stageCompletedAt,null);assert.notEqual(s.turn.phase,'disengage');
  let aim;s.steerFlight=(ship,point)=>{aim=point;};s.autoHelm(.05);
  assert(!s.turn.navigation.retiring);assert(aim.z<s.player.z);
  s.turn.remaining=.01;s.advanceTurn(.05);assert.equal(s.turn.phase,'review');
  assert(!s.events.some(e=>e.type==='phase'&&e.phase==='disengage'));
});
test('Pursuit points at Yorktown on the first helm update regardless of her heading',()=>{
  for(const heading of [0,90,180,270]){
    const s=duel('chase'),p=s.player,e=s.enemy;
    Object.assign(e,{x:6300,y:200,z:900,heading});
    let aim;s.steerFlight=(ship,point)=>{if(ship===p)aim=point;};s.autoHelm(.05);
    assert.equal(aim,e,'steer toward the ship rather than an offset following slot');
    assert.equal(s.turn.navigation.stage,'attack');
  }
});

test('Pursuit course corrections bypass the routine reversal delay without using emergency turn rates',()=>{
  const s=duel('chase'),p=s.player,e=s.enemy;
  Object.assign(p,{heading:0,turnRate:12,steeringHeading:20,steeringPitch:0});
  Object.assign(e,{x:p.x-300,y:0,z:p.z-1000,heading:180});
  s.autoHelm(.05);
  assert(Math.abs(B.delta(p.steeringHeading,B.bearing(p,e)))<1,'the new pursuit bearing is accepted immediately');
  assert(Math.abs(p.turnRate)<=42*s.flightMobility(p)*.6,'pursuit retains normal smooth turn limits');
});

test('Chase can hand over to a following maneuver and End pass remains available',()=>{
  const s=duel('chase');s.turn.maneuvers[1]='distance';s.turn.remaining=.01;
  for(const order of s.turn.orders)order.status='skipped';s.advanceTurn(.05);
  assert.equal(s.turn.maneuver,'distance');assert.equal(s.turn.stageIndex,1);
  const c=duel('chase');assert(c.endPass());assert.equal(c.turn.phase,'review');
});

test('Chase commands maximum speed at every clear range even after its attacks are spent',()=>{
  const s=duel('chase'),p=s.player,e=s.enemy;
  for(const order of s.turn.orders)order.status='hit';
  Object.assign(e,{heading:0,speed:60,z:-1200});Object.assign(p,{heading:0,speed:60});
  s.autoHelm(.05);const maximum=125*s.flightMobility(p)*1.5;assert.equal(s.player.flightTargetSpeed,maximum);
  assert.deepEqual(s.turn.navigation.waypoint,{x:e.x,y:e.y,z:e.z});
  for(const range of [400,800,1200,1800]){
    e.z=-range;assert.equal(s.desiredFlightSpeed(p,e,e,{mode:'pursuit'}).speed,maximum);
  }
  assert.match(p.speedIntent,/PURSUING AT MAXIMUM SPEED/);assert(!s.turn.navigation.retiring);
  p.heading=90;s.autoHelm(.05);assert(p.flightTargetSpeed<maximum,'pursuit still gives turning priority');
  assert.equal(p.speedIntent,'TURNING FOR ATTACK');
  p.heading=0;p.turnRate=0;p.yawAcceleration=0;s.autoHelm(.05);
  assert.equal(p.flightTargetSpeed,maximum,'full pursuit thrust resumes promptly after the turn');
});

test('both ships can repeatedly fire aft, broadside, above and below within their normal turn budget',()=>{
 for(const heading of [0,90,180,270])for(const pitch of [-75,0,75])for(const side of ['player','enemy']){
  const s=duel('direct'),shooter=s[side],target=side==='player'?s.enemy:s.player;s.turn.navigation.stage='attack';
  Object.assign(shooter,{x:6000,y:0,z:0,heading,pitch});Object.assign(target,{x:6000,y:0,z:-250});
  const orders=side==='player'?s.turn.orders:s.turn.enemyOrders;
  for(const order of orders){order.range=1500;order.target='hull';delete order.attackArc;}
  for(const weapon of ['phaser','phaser','torpedo']){
   shooter.cooldown[weapon]=0;shooter.capacitor=100;
   assert.equal(s.status(weapon,shooter,target),'READY');assert(s.fire(weapon,shooter,target));
  }
  assert.deepEqual(s.turn.spent[side],{phaser:2,torpedo:1});
  const missile=s.projectiles.at(-1);assert(missile.pos.z<shooter.z);assert(Math.abs(B.delta(missile.heading,0))<1);
  shooter.cooldown.phaser=0;shooter.capacitor=100;assert.equal(s.fire('phaser',shooter,target),false,'normal turn budget still applies');
 }
});

test('Yorktown can spend its normal salvo while retreating in any orientation',()=>{
 const s=duel('chase');Object.assign(s.enemy,{z:-800,heading:0});s.enemyRetreating=true;s.player.integrity.weapons=0;
 s.turn.enemyOrders=['phaser','phaser','torpedo'].map(weapon=>({weapon,target:'hull',range:1500,status:'pending'}));
 for(let i=0;i<3;i++){s.enemy.cooldown.phaser=s.enemy.cooldown.torpedo=0;s.enemy.capacitor=100;s.advanceTurn(.05);}
 assert.deepEqual(s.turn.spent.enemy,{phaser:2,torpedo:1});
});

test('all-direction weapons retain resources, range and maneuver holds',()=>{
 const s=duel('close');s.player.heading=90;s.enemy.z=-250;
 s.player.capacitor=0;assert.equal(s.status('phaser'),'LOW CAPACITOR');
 s.player.capacitor=100;s.player.cooldown.phaser=2;assert.equal(s.status('phaser'),'RECHARGING');
 s.player.cooldown.phaser=0;s.enemy.z=-1800;assert.equal(s.status('phaser'),'CLOSE TO ORDERED RANGE');
 s.enemy.z=-250;s.turn.maneuver='direct';assert.equal(s.status('phaser'),'READY');
 s.turn.phase='withdraw';assert.equal(s.status('phaser'),'WITHDRAWING / WEAPONS HOLD');
});

test('both ships can fire in any direction in real-time combat',()=>{
 for(const side of ['player','enemy'])for(const weapon of ['phaser','torpedo']){
  const s=new B.Simulation(97,{turnBased:false});s.running=true;const shooter=s[side],target=side==='player'?s.enemy:s.player;
  Object.assign(shooter,{x:6000,y:0,z:0,heading:180,pitch:0});Object.assign(target,{x:6700,y:0,z:0,speed:0});
  assert.equal(s.status(weapon,shooter,target),'READY');assert(s.fire(weapon,shooter,target));
  if(weapon==='torpedo'){const missile=s.projectiles[0];assert(missile.pos.x>shooter.x);assert(Math.abs(missile.pos.z-shooter.z)<1e-8);assert(Math.abs(B.delta(missile.heading,90))<1);}
 }
});
