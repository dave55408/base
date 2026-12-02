const {test}=require('node:test');
const assert=require('node:assert/strict');
const B=require('../engine.js');
function duel(range=900){
  const s=new B.Simulation();s.running=true;s.selectManeuver('direct');
  Object.assign(s.player,{x:2000,y:0,z:0,heading:0});Object.assign(s.enemy,{x:2000,y:0,z:-range,heading:180});
  ['phaser','phaser','torpedo'].forEach((weapon,i)=>s.updateStep(i,{weapon,target:'hull',range:1000}));s.commitOrders();return s;
}
test('a healthier Yorktown pursues and fires during Enterprise repair withdrawal within its normal salvo',()=>{
  const s=new B.Simulation(97);s.running=true;s.selectManeuver('flee');
  Object.assign(s.player,{x:6000,y:0,z:0,heading:0,hull:60});Object.assign(s.enemy,{x:6000,y:0,z:-900,heading:180});
  assert(s.commitOrders());assert.equal(s.turn.phase,'withdraw');assert(s.enemyPursuesRepairs());
  s.enemyRetreating=true;s.enemyMind.reengageUntil=30;
  let pursued=false;const adjust=s.adjustFlightSpeed.bind(s);
  s.adjustFlightSpeed=(ship,target,aim,options,dt)=>{if(ship===s.enemy&&options.mode==='pursuit')pursued=true;return adjust(ship,target,aim,options,dt);};
  for(let i=0;i<60&&!s.result;i++)s.tick(.1);
  assert(pursued);assert.equal(s.enemyRetreating,false);assert.equal(s.enemy.tactic,'PURSUING REPAIR WITHDRAWAL');
  assert(s.events.some(event=>event.type==='beam'&&event.from==='Yorktown'),'Yorktown fires instead of waiting for a flank');
  assert(s.turn.spent.enemy.phaser<=2&&s.turn.spent.enemy.torpedo<=1);
  assert.equal(s.shots,0,'Enterprise remains on weapons hold while repairing');
  assert(Math.abs(Object.values(s.enemy.power).reduce((sum,value)=>sum+value,0)-100)<1e-8);
});

test('repair pursuit requires a real withdrawal, better condition, working weapons and detailed contact',()=>{
  const s=duel();s.player.hull=60;
  assert.equal(s.enemyPursuesRepairs(),false,'an attack plan does not trigger the repair pursuit');
  s.turn.phase='withdraw';assert(s.enemyPursuesRepairs());
  s.enemy.hull=50;assert.equal(s.enemyPursuesRepairs(),false);
  s.enemy.hull=100;s.enemy.integrity.weapons=0;assert.equal(s.enemyPursuesRepairs(),false);
  s.enemy.integrity.weapons=100;s.enemy.integrity.sensors=0;assert.equal(s.enemyPursuesRepairs(),false);
  s.enemy.integrity.sensors=100;s.player.hull=100;assert.equal(s.enemyPursuesRepairs(),false);
  s.player.hull=60;s.freeFlight=true;assert.equal(s.enemyPursuesRepairs(),false);
});

test('Yorktown exploits an observed breach with a torpedo first and aims at vulnerable internal systems',()=>{
  const s=duel();s.player.shields.fore=0;s.player.integrity.weapons=35;
  const plan=s.planEnemy();assert.equal(plan[0].weapon,'torpedo');assert.equal(plan[0].target,'weapons');assert.equal(plan[0].attackArc,'fore');
  assert.equal(plan.filter(v=>v.weapon==='phaser').length,2);assert.equal(plan.filter(v=>v.weapon==='torpedo').length,1);
  s.player.hull=20;assert.equal(s.planEnemy()[0].target,'hull');
});
test('captain cannot read the player plan or fire precisely with failed sensors',()=>{
  const s=duel(),first=s.planEnemy();s.turn.draftManeuvers=['hide','above','flee'];s.turn.draft[0].target='reactor';assert.deepEqual(s.planEnemy(),first);
  s.enemy.integrity.sensors=0;s.enemyMind.lastKnown=null;const blind=s.planEnemy();assert(blind.every(v=>v.target==='hull'&&v.attackArc===null));
  s.turn.enemyOrders=blind.map(v=>({...v,status:'pending'}));assert.equal(s.status('phaser',s.enemy,s.player),'SENSOR LOCK LOST');assert.equal(s.fire('phaser',s.enemy,s.player),false);
});
test('lost sensor contact uses a last-known track instead of hidden player movement',()=>{
  const s=duel();s.rememberEnemyContact();s.enemy.integrity.sensors=0;s.time=2;const tracked=s.enemyTrack();
  s.player.x+=4000;s.player.y+=900;assert.deepEqual(s.enemyTrack(),tracked);assert.notEqual(s.enemyTrack().x,s.player.x);
});
test('captain shifts power from pursuit to attack and reinforces the threatened shield within shared budgets',()=>{
  const s=duel(1800),original={...s.player.power};s.thinkEnemy();assert.equal(s.enemy.tactic,'PURSUING');const cruise=s.enemy.power.engines;
  s.enemy.z=-600;s.time=1;s.thinkEnemy();assert.equal(s.enemy.tactic,'ATTACKING');assert(s.enemy.power.engines<cruise);assert(s.enemy.power.weapons>30);
  s.enemy.shields.fore=10;s.time=2;s.thinkEnemy();assert.equal(s.enemy.tactic,'DEFENSIVE');assert.equal(s.enemy.bias.fore,55);
  assert(Math.abs(Object.values(s.enemy.power).reduce((a,b)=>a+b,0)-100)<1e-8);assert(Math.abs(Object.values(s.enemy.bias).reduce((a,b)=>a+b,0)-100)<1e-8);assert.deepEqual(s.player.power,original);
});
test('captain reacts to visible incoming torpedoes and prioritizes restoring a failed sensor lock',()=>{
  const s=duel(),e=s.enemy;s.projectiles.push({id:'incoming',from:s.player.name,target:e.name,pos:{x:e.x,y:e.y,z:e.z+200}});
  s.thinkEnemy();assert(s.enemyMind.evadeUntil>s.time);assert(s.enemyMind.evadeAim);assert.equal(e.tactic,'DEFENSIVE');assert.equal(e.torpedoes,24);
  e.integrity.sensors=0;s.enemyMind.evadeUntil=0;s.enemyMind.threatId=null;s.time=1;s.thinkEnemy();assert.equal(e.repair,'sensors');assert.equal(s.enemyMind.evadeUntil,0);
});
test('live target updates exploit new breaches without adding shots or resetting cooldowns',()=>{
  const s=duel();s.turn.enemyOrders[0].status='hit';s.turn.spent.enemy.phaser=1;s.enemy.cooldown.phaser=1.2;s.enemy.capacitor=63;
  s.player.shields.fore=0;s.player.hull=20;s.thinkEnemy();assert.equal(s.nextOrder(s.enemy).target,'hull');assert.equal(s.nextOrder(s.enemy).attackArc,'fore');
  assert.equal(s.enemy.cooldown.phaser,1.2);assert.equal(s.enemy.capacitor,63);assert.equal(s.turn.spent.enemy.phaser,1);assert.equal(s.turn.enemyOrders.length,3);
});
test('a retreating captain can repair using finite parts and re-engage after stabilizing',()=>{
  const s=duel();s.enemyManeuver='engage';s.enemyPersonality='flanker';s.enemyMind.attackK7=false;s.fire=()=>false;s.player.repairBudget=0;s.enemy.hull=24;
  for(let i=0;i<430&&!s.result;i++){if(s.turn.phase==='review')s.commitOrders();s.tick(.1);}
  assert(s.enemy.hull>=35);assert(s.enemy.repairBudget<30);assert(s.enemy.repairBudget>=0);assert.equal(s.enemyRetreating,false);
  assert(s.turn.spent.enemy.phaser<=2&&s.turn.spent.enemy.torpedo<=1);
});

test('Yorktown retreats for at most ten seconds and returns on a different maneuver after each retreat',()=>{
  const s=duel();s.fire=()=>false;s.player.repairBudget=0;s.enemy.hull=24;s.enemy.repairBudget=0;
  for(let i=0;i<95;i++)s.tick(.1);
  assert.equal(s.enemyRetreating,true);assert.equal(s.enemyMind.returnManeuver,undefined);
  const time=s.time;s.running=false;for(let i=0;i<200;i++)s.tick(.1);assert.equal(s.time,time,'pause does not consume the retreat timer');s.running=true;
  for(let i=0;i<10;i++)s.tick(.1);
  assert.equal(s.enemyRetreating,false);const first=s.enemyMind.returnManeuver;assert(['port','starboard','above','below','behind'].includes(first));
  const due=s.enemyMind.reengageUntil;
  for(let i=0;i<100;i++)s.tick(.1);assert.equal(s.enemyRetreating,false,'critical hull cannot immediately restart its retreat');
  for(let i=0;i<1000&&s.time<due+10.5&&!s.result;i++){if(s.turn.phase==='review')s.commitOrders();s.tick(.1);}
  assert.equal(s.enemyRetreating,false);assert.notEqual(s.enemyMind.returnManeuver,first);
  assert(s.turn.spent.enemy.phaser<=2&&s.turn.spent.enemy.torpedo<=1,'returning preserves the existing weapon budget');
  s.reset();assert.equal(s.enemyMind.returnManeuver,undefined);assert.equal(s.enemyMind.runAwaySince,undefined);
});

test('Yorktown stays engaged after exhausting its plan instead of pulling away',()=>{
  const s=duel();s.beforePlayerFire=()=>false;s.player.repairBudget=0;
  for(const order of s.turn.enemyOrders)order.status='hit';
  Object.assign(s.turn.spent.enemy,{phaser:2,torpedo:1});
  for(let i=0;i<110;i++)s.tick(.1);
  assert.equal(s.enemyRetreating,false);assert.equal(s.enemyMind.returnManeuver,undefined);assert.equal(s.enemyMind.runAwaySince,null);
  assert.equal(s.nextOrder(s.enemy),undefined);assert.deepEqual(s.turn.spent.enemy,{phaser:2,torpedo:1});
});


test('Yorktown pursues a damaged Enterprise after spending its salvo and during Enterprise breakaway',()=>{
  for(const phase of ['attack','disengage']){
    const s=duel(),e=s.enemy,p=s.player;p.hull=60;p.fullStop=true;p.throttle=0;s.beforePlayerFire=()=>false;s.stationTrace=()=>null;
    for(const order of s.turn.enemyOrders)order.status='hit';Object.assign(s.turn.spent.enemy,{phaser:2,torpedo:1});s.turn.phase=phase;s.turn.remaining=3;s.turn.elapsed=0;
    let mode,aim;const steering=s.steerFlight.bind(s),speed=s.adjustFlightSpeed.bind(s);
    s.steerFlight=(ship,target,...args)=>{if(ship===e)aim={...target};return steering(ship,target,...args);};
    s.adjustFlightSpeed=(ship,target,point,options,dt)=>{if(ship===e)mode=options.mode;return speed(ship,target,point,options,dt);};
    s.tick(.1);assert.equal(mode,'pursuit');assert(aim.z>e.z,'Yorktown aims toward Enterprise, not away');assert.equal(s.enemyRetreating,false);assert.equal(s.enemyMind.runAwaySince,null);
    assert.deepEqual(s.turn.spent.enemy,{phaser:2,torpedo:1},'pressing an advantage does not grant additional attacks');
  }
});

test('damaged Enterprise cancels Yorktown retreat even at critical hull, while Free Flight stays independent',()=>{
  const s=duel();s.player.hull=60;s.enemy.hull=24;s.enemyRetreating=true;s.fire=()=>false;s.tick(.1);assert.equal(s.enemyRetreating,false);
  s.enemy.hull=10;s.tick(.1);assert.equal(s.enemyPressesAdvantage(),true);assert.equal(s.enemyRetreating,false,'critical Yorktown keeps pressing a wounded opponent');
  s.freeFlight=true;s.enemy.hull=100;assert.equal(s.enemyPressesAdvantage(),false);
});

test('Enterprise red alert prevents Yorktown breakaway even with critical hull and disabled weapons',()=>{
  for(const phase of ['attack','disengage']){
    const s=duel(),e=s.enemy,p=s.player;
    p.hull=24;p.repairBudget=0;p.fullStop=true;p.throttle=0;
    e.hull=10;e.integrity.weapons=0;e.repairBudget=0;
    s.enemyRetreating=true;s.enemyMind.runAwaySince=s.time-5;
    s.enemyMind.reengageUntil=s.time+20;s.enemyMind.returnManeuver='behind';
    for(const order of s.turn.enemyOrders)order.status='hit';
    Object.assign(s.turn.spent.enemy,{phaser:2,torpedo:1});
    s.turn.phase=phase;s.turn.remaining=3;s.turn.elapsed=0;
    s.fire=()=>false;s.beforePlayerFire=()=>false;s.stationTrace=()=>null;
    let mode,aim;
    s.steerFlight=(ship,target)=>{if(ship===e)aim={...target};};
    s.adjustFlightSpeed=(ship,target,point,options)=>{if(ship===e)mode=options.mode;};
    s.tick(.1);
    assert.equal(s.enemyPressesAdvantage(),true);
    assert.equal(s.enemyRetreating,false);assert.equal(s.enemyMind.runAwaySince,null);
    assert.equal(mode,'pursuit');assert.equal(aim.x,p.x);assert.equal(aim.z,p.z);
    assert.deepEqual(s.turn.spent.enemy,{phaser:2,torpedo:1});
    p.hull=25;assert.equal(s.enemyPressesAdvantage(),true,'pressure continues above the red alert threshold while Enterprise is wounded');
    p.hull=24;s.freeFlight=true;assert.equal(s.enemyPressesAdvantage(),false);
  }
});

test('Yorktown commits offensive power against wounded Enterprise despite its own moderate damage or return maneuver',()=>{
  for(const wound of ['hull','engines','breach']){
    const s=duel();
    if(wound==='hull')s.player.hull=60;
    if(wound==='engines')s.player.integrity.engines=40;
    if(wound==='breach')s.player.shields.fore=0;
    s.enemy.hull=24;s.enemyRetreating=true;s.enemyMind.reengageUntil=s.time+20;
    for(const arc of B.arcs)s.enemy.shields[arc]=15;
    s.thinkEnemy();
    assert.equal(s.enemyRetreating,false);assert.equal(s.enemy.tactic,'PRESSING ATTACK');
    assert.equal(s.enemy.power.weapons,34);assert.equal(s.enemy.power.engines,34);
    s.enemyMind.nextThink=0;s.enemyMind.evadeUntil=s.time+2;s.thinkEnemy();
    assert.equal(s.enemy.tactic,'PRESSING ATTACK','a defensive dodge cannot override pressure on wounded Enterprise');
    assert.equal(s.enemyMind.evadeUntil,0);
  }
});

test('Yorktown presses every kind of Enterprise vulnerability despite its own critical damage',()=>{
  for(const wound of ['hull','reactor','weapons','engines','shields','nacelle']){
    const s=duel(),p=s.player,e=s.enemy;
    if(wound==='hull')p.hull=60;
    else if(wound==='reactor')p.reactor=45;
    else if(wound==='shields')p.shields.fore=20;
    else if(wound==='nacelle')p.detachedNacelles.port=true;
    else p.integrity[wound]=20;
    e.hull=10;e.integrity.weapons=0;e.repairBudget=0;s.enemyRetreating=true;
    s.enemyMind.reengageUntil=100;s.enemyMind.evadeUntil=100;s.enemyMind.evadeAim={x:5000,y:500,z:-5000};
    s.projectiles=[{id:71,target:'Yorktown',pos:{x:e.x,y:e.y,z:e.z+200}}];
    s.thinkEnemy();assert.equal(e.tactic,'PRESSING ATTACK',wound);assert.equal(s.enemyMind.evadeAim,null);
    s.projectiles=[];s.stationTrace=()=>null;s.fire=()=>false;s.beforePlayerFire=()=>false;
    let aim;s.steerFlight=(ship,target)=>{if(ship===e)aim={...target};};
    s.adjustFlightSpeed=()=>{};s.tick(.05);
    assert.equal(s.enemyRetreating,false);assert.equal(aim.x,p.x);assert(aim.z>=p.z,'pursuit or a forward firing lead replaces a defensive flank');
    assert(s.turn.spent.enemy.phaser<=2&&s.turn.spent.enemy.torpedo<=1);
    s.result='defeat';assert.equal(s.enemyPressesAdvantage(),false);
  }
});

test('Yorktown keeps closing on wounded Enterprise after firing instead of holding distant pursuit range',()=>{
  const s=duel(1300),e=s.enemy,p=s.player;p.hull=60;p.fullStop=true;p.throttle=0;s.stationTrace=()=>null;s.beforePlayerFire=()=>false;s.fire=()=>false;
  for(const order of s.turn.enemyOrders)order.status='hit';
  let mode,aim;s.steerFlight=(ship,target)=>{if(ship===e)aim={...target};};
  s.adjustFlightSpeed=(ship,target,point,options)=>{if(ship===e)mode=options.mode;};
  s.tick(.1);assert.equal(mode,'pursuit');assert.equal(aim.x,p.x);assert.equal(aim.z,p.z);
  const command=s.desiredFlightSpeed(e,p,p,{mode:'pursuit'});
  assert(command.speed>50,'Yorktown keeps closing into firing range even without a pending shot');
  assert(!command.reason.includes('WITHDRAWAL')||command.reason.includes('NO WITHDRAWAL'));
});
