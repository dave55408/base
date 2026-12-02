const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../engine.js');
function duel(){const s=new B.Simulation();Object.assign(s.player,{x:3000,y:0,z:0,heading:0});Object.assign(s.enemy,{x:3000,y:0,z:-900,heading:180});return s;}
function commit(s){assert(s.randomizePlan());s.captainEnabled=true;s.running=true;assert(s.commitOrders());s.updateCaptain();}

test('a selected Quick Pick varies above and below approaches without changing its philosophy',()=>{
  for(const style of ['timid','disabling','strong','aggressive','berserk']){
    const s=duel(),pairs=new Set(),maneuvers=new Set(),before=JSON.stringify([s.player,s.enemy]);
    s.random=()=>{throw new Error('Reviewing a plan must not reroll its maneuvers');};
    for(let number=1;number<=12;number++){
      s.turn.number=number;s.turn.phase='planning';assert(s.bestGuessPlan(style));assert(s.planReady());
      assert.equal(s.turn.bestGuessStyle,style);pairs.add(JSON.stringify(s.turn.draftManeuvers));s.turn.draftManeuvers.forEach(route=>maneuvers.add(route));
      const plan=JSON.stringify(s.turn);assert(s.bestGuessPlan(style));assert.equal(JSON.stringify(s.turn),plan,'reopening the same planning turn is stable');
      for(const shot of s.turn.draft)for(const index of shot.maneuvers)assert(!['ram','flee'].includes(s.turn.draftManeuvers[index]),'scheduled shots stay assigned to actual firing maneuvers');
      if(style==='timid'){assert(s.turn.draftManeuvers.some(route=>['distance','flee'].includes(route)));assert(!s.turn.draftManeuvers.some(route=>['direct','ram'].includes(route)));assert(s.turn.draft.every(shot=>shot.range>=1200));}
      if(style==='disabling')assert(s.turn.draft.every(shot=>['weapons','sensors','engines','mainEngines'].includes(shot.target)),'disabling keeps its system-targeting priority');
      if(style==='strong')assert(!s.turn.draftManeuvers.includes('ram'));
      if(style==='aggressive')assert(!s.turn.draftManeuvers.some(route=>['distance','flee','hide'].includes(route)),'aggressive keeps pressing the attack');
      if(style==='berserk'){assert.equal(s.turn.draftManeuvers[1],'ram');assert(s.turn.draft.every(shot=>shot.range<=500));}
    }
    assert(pairs.size>=5,'each philosophy has real maneuver variety');assert(maneuvers.has('above')&&maneuvers.has('below'),'both vertical attack recordings can be reached');
    assert.equal(JSON.stringify([s.player,s.enemy]),before,'planning does not move ships or spend resources');
  }
});

test('Best Guess ignores randomness and selects safer firing ranges when Enterprise is vulnerable',()=>{
  const s=duel();s.random=()=>{throw new Error('Best Guess must not roll dice');};assert(s.bestGuessPlan());
  assert.equal(s.turn.bestGuessStyle,'strong');assert.deepEqual(s.turn.draft.map(shot=>shot.range),[1000,1200,1400]);
  s.player.hull=45;assert(s.bestGuessPlan());assert.equal(s.turn.bestGuessStyle,'timid');assert.deepEqual(s.turn.draft.map(shot=>shot.range),[1400,1200,1600]);
});

test('captain concentrates on a visible breach and launches a finishing torpedo before phasers',()=>{
  const s=duel();for(const arc of B.arcs)s.enemy.shields[arc]=100;s.enemy.shields.fore=0;s.enemy.hull=20;
  assert(s.randomizePlan());assert.equal(s.turn.draftManeuvers[0],'direct');assert.equal(s.turn.draft[0].weapon,'torpedo');assert.equal(s.turn.draft[0].target,'hull');
  assert(s.turn.draft.every(order=>order.attackArc==='fore'));assert(s.planReady());
});

test('captain chooses a vertical approach for a weak vertical shield and avoids blocked direct approaches',()=>{
  const s=duel();s.enemy.shields.ventral=0;assert(s.randomizePlan());assert.equal(s.playerMind.arc,'ventral');assert.equal(s.turn.draftManeuver,'below');
  const k=s.station;Object.assign(s.player,{x:k.x,y:k.y,z:k.z+700,heading:0});Object.assign(s.enemy,{x:k.x,y:k.y,z:k.z-700,heading:180});for(const arc of B.arcs)s.enemy.shields[arc]=100;
  assert(s.randomizePlan());assert.notEqual(s.turn.draftManeuver,'direct');
});

test('captain cannot inspect hidden enemy condition or orders when sensors fail',()=>{
  const a=duel(),b=duel();a.player.integrity.sensors=b.player.integrity.sensors=0;a.player.repairBudget=b.player.repairBudget=0;
  Object.assign(b.enemy,{x:-20000,y:5000,z:10000,heading:75,speed:200});
  for(const s of [a,b]){
    for(const key of ['hull','shields','integrity','reactor'])Object.defineProperty(s.enemy,key,{get(){throw new Error('hidden enemy state: '+key);}});
    Object.defineProperty(s.turn,'enemyOrders',{get(){throw new Error('enemy orders are private');}});
    assert(s.randomizePlan());
  }
  assert.deepEqual(a.turn.draft,b.turn.draft);assert.deepEqual(a.turn.draftManeuvers,b.turn.draftManeuvers);
});

test('captain withdraws to repair critical damage, but does not flee a healthy ship at random',()=>{
  const s=duel();s.player.hull=20;assert(s.randomizePlan());assert.deepEqual(s.turn.draftManeuvers,['flee',null]);assert.deepEqual(s.turn.draft,[null,null,null]);
  s.player.hull=100;s.player.integrity.weapons=5;commit(s);assert.equal(s.player.repair,'weapons');assert.equal(Object.values(s.player.power).reduce((a,b)=>a+b,0),100);
  const healthy=duel();healthy.random=()=>.999;assert(healthy.randomizePlan());assert.notEqual(healthy.turn.draftManeuver,'flee');
});

test('captain takes an immediately available finishing shot instead of withdrawing unnecessarily',()=>{
  const s=duel();s.enemy.z=-650;s.enemy.hull=1;s.enemy.shields.fore=0;s.player.hull=15;
  assert(s.randomizePlan());assert.equal(s.turn.draftManeuver,'direct');assert.equal(s.turn.draft[0].weapon,'torpedo');assert.equal(s.turn.draft[0].range,700);
});

test('captain adapts pending shots and shields without granting ammunition, capacitor or extra attacks',()=>{
  const s=duel();commit(s);const order=s.nextOrder(),ammo=s.player.torpedoes,cap=s.player.capacitor;
  assert(order.target.startsWith('shield-'));s.enemy.shields.fore=0;s.enemy.hull=15;s.time+=1;s.updateCaptain();
  assert.equal(order.target,'hull');assert.equal(order.attackArc,'fore');assert.equal(s.player.torpedoes,ammo);assert.equal(s.player.capacitor,cap);assert.equal(s.turn.spent.player.phaser,0);
  assert.equal(Object.values(s.player.bias).reduce((a,b)=>a+b,0).toFixed(6),'100.000000');
  s.player.torpedoes=0;s.time+=1;s.updateCaptain();assert(s.turn.orders.filter(shot=>shot.weapon==='torpedo').every(shot=>shot.status==='skipped'));
});

test('captain reacts to detectable incoming torpedoes and remembers failed approaches',()=>{
  const s=duel();commit(s);s.projectiles.push({id:'incoming',target:s.player.name,pos:{x:s.player.x,y:s.player.y,z:s.player.z-300}});s.time+=1;s.updateCaptain();
  assert.equal(s.playerMind.threatId,'incoming');assert(s.playerMind.evadeUntil>s.time);assert(s.playerMind.evadeAim);
  const route=s.turn.maneuver;s.projectiles=[];s.finishPass();assert.equal(s.playerMind.failedRoutes[route],1);
  s.reset();assert.equal(s.captainEnabled,false);assert.deepEqual(s.playerMind.failedRoutes,{});
});

test('captain boosts weapons during a firing window and engines while pursuing',()=>{
  const s=duel();commit(s);assert.equal(s.player.power.weapons,40);
  assert.equal(Object.values(s.player.power).reduce((a,b)=>a+b,0),100);
  s.enemy.z=-1800;s.time+=1;s.updateCaptain();assert.equal(s.player.power.engines,36);
  s.enemy.z=-2500;s.time+=1;s.updateCaptain();assert.equal(s.player.power.engines,40);assert.equal(s.player.power.sensors,30);
});

test('captain finishes a weakened hull and does not retreat forever without repair parts',()=>{
  const s=duel();s.enemy.hull=50;s.enemy.shields.fore=0;assert(s.bestGuessPlan());
  assert(s.turn.draft.every(order=>order.target==='hull'));
  s.player.hull=15;s.player.repairBudget=0;assert(s.bestGuessPlan());assert.notEqual(s.turn.draftManeuver,'flee');
  s.player.integrity.weapons=5;assert(s.bestGuessPlan());assert.equal(s.turn.draftManeuver,'close');
});

test('Best Guess resolves varied close-start engagements within ten simulated minutes plus the final short maneuver',()=>{
  for(const seed of [12,37,73,97,121,318,477,601]){
    const s=new B.Simulation(seed,{randomStart:true,openingApproach:false});s.running=true;
    for(let i=0;i<(600+B.TURN.approach)/.1&&!s.result;i++){
      if(['planning','review'].includes(s.turn.phase)){assert(s.bestGuessPlan());s.captainEnabled=true;assert(s.commitOrders());}
      s.tick(.1);s.events=[];
    }
    assert(['victory','defeat'].includes(s.result),'Seeded battle did not resolve for '+seed);
  }
});
