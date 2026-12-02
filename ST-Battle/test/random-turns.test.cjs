const {test}=require('node:test');
const assert=require('node:assert/strict');
const B=require('../engine.js');

test('Best Guess uses a full legal weapon budget and makes consistent choices from unchanged information',()=>{
  const sim=new B.Simulation(9281),seen=new Set(),before=JSON.stringify([sim.player,sim.enemy]);let attacks=0,flee=0;
  for(let i=0;i<250;i++){
    assert.equal(sim.randomizePlan(),true);assert.equal(sim.planReady(),true);
    const t=sim.turn;seen.add(JSON.stringify(t.draft));
    if(t.draftManeuver==='flee'){
      flee++;assert.deepEqual(t.draftManeuvers,['flee',null]);assert.deepEqual(t.draft,[null,null,null]);
    }else{
      attacks++;assert.equal(t.draftManeuvers.length,2);assert(t.draftManeuvers.filter(Boolean).every(key=>B.maneuvers[key]&&key!=='flee'));
      assert.equal(t.draft.filter(shot=>shot.weapon==='phaser').length,2);assert.equal(t.draft.filter(shot=>shot.weapon==='torpedo').length,1);
      t.draft.forEach(shot=>{assert(sim.validStep(shot));assert(shot.maneuvers.every(index=>!!t.draftManeuvers[index]));assert.equal(shot.range%50,0);});
    }
  }
  assert(attacks>100);assert.equal(flee,0,'a healthy ship does not retreat at random');assert.equal(seen.size,1,'unchanged observations produce the same best-rated plan');assert.equal(JSON.stringify([sim.player,sim.enemy]),before,'generating a plan spends no ammunition and changes no ship state');
});

test('random turns commit in planning and review, and cannot replace a live turn or run after combat',()=>{
  const sim=new B.Simulation(318);sim.random=()=>.999;sim.player.hull=20;
  assert(sim.randomizePlan());sim.running=true;assert(sim.commitOrders());assert.equal(sim.turn.phase,'withdraw');assert(sim.turn.orders.every(order=>order.status==='unused'));
  const before=JSON.stringify(sim.turn);assert.equal(sim.randomizePlan(),false);assert.equal(JSON.stringify(sim.turn),before);
  sim.finishPass();sim.player.hull=100;sim.random=()=>.2;assert(sim.randomizePlan());assert(sim.commitOrders());assert.equal(sim.turn.number,2);assert.equal(sim.turn.orders.length,3);
  sim.result='victory';assert.equal(sim.randomizePlan(),false);
  sim.reset();sim.startFreeFlight();assert.equal(sim.randomizePlan(),false);
  sim.reset();sim.turnBased=false;assert.equal(sim.randomizePlan(),false);
});

test('Best Guess varies coherent Quick Pick families and opening attacks between turns',()=>{
  const s=new B.Simulation(97),styles=new Set(),openings=new Set();
  Object.assign(s.player,{x:6000,y:0,z:0,heading:0,pitch:0});Object.assign(s.enemy,{x:6000,y:0,z:-900,heading:180,pitch:0});
  const routes={strong:['flank','distance'],disabling:['flank','behind'],aggressive:['direct','flank']};
  for(let i=0;i<12;i++){
    s.turn.number=i+1;s.turn.phase='planning';assert(s.bestGuessPlan());assert(s.planReady());
    const style=s.turn.bestGuessStyle;styles.add(style);assert.deepEqual(s.turn.draftManeuvers,routes[style]);
    openings.add(JSON.stringify(s.turn.draft.slice(0,2).map(shot=>[shot.weapon,shot.target])));
    assert.equal(s.turn.draft.filter(shot=>shot.weapon==='phaser').length,2);assert.equal(s.turn.draft.filter(shot=>shot.weapon==='torpedo').length,1);
    const before=JSON.stringify(s.turn.draft);assert(s.bestGuessPlan());assert.equal(JSON.stringify(s.turn.draft),before,'reopening one turn does not reroll its orders');
  }
  assert.equal(styles.size,3);assert(openings.size>=6,'opening salvos vary in target and weapon order');
});

test('the automatic captain keeps the chosen Quick Pick system targets while steering its attack',()=>{
  const s=new B.Simulation(97);s.running=true;s.turn.number=2;
  Object.assign(s.player,{x:6000,y:0,z:0,heading:0,pitch:0});Object.assign(s.enemy,{x:6000,y:0,z:-900,heading:180,pitch:0});
  assert(s.bestGuessPlan());assert.equal(s.turn.bestGuessStyle,'disabling');const targets=s.turn.draft.map(shot=>shot.target);
  s.captainEnabled=true;assert(s.commitOrders());s.updateCaptain();
  assert.deepEqual(s.turn.orders.map(shot=>shot.target),targets,'automatic updates cannot collapse varied system attacks back into repeated shield shots');
});


test('Best Guess adapts the selected strategy to breaches, ammunition and emergency repairs',()=>{
  for(const style of ['timid','disabling','strong','aggressive','berserk']){
    const s=new B.Simulation(97);
    Object.assign(s.player,{x:6000,y:0,z:0,heading:0,pitch:0});Object.assign(s.enemy,{x:6000,y:0,z:-900,heading:180,pitch:0});
    assert(s.applyPlanPreset(style));const routes=[...s.turn.draftManeuvers];
    assert(s.bestGuessPlan(style));assert.equal(s.turn.bestGuessStyle,style);assert.deepEqual(s.turn.draftManeuvers,routes);
    const before=JSON.stringify(s.turn.draft);
    s.enemy.hull=20;for(const arc of B.arcs)s.enemy.shields[arc]=0;
    assert(s.bestGuessPlan(style));assert.equal(s.turn.bestGuessStyle,style);assert.deepEqual(s.turn.draftManeuvers,routes);
    assert.notEqual(JSON.stringify(s.turn.draft),before);assert(s.turn.draft.every(shot=>shot.target==='hull'));
    s.player.torpedoes=0;assert(s.bestGuessPlan(style));assert(s.turn.draft.every(shot=>shot.weapon==='phaser'));assert(s.planReady());
    s.player.hull=20;assert(s.bestGuessPlan(style));assert.equal(s.turn.draftManeuver,'flee');assert.equal(s.turn.bestGuessStyle,style);
    s.player.hull=100;assert(s.bestGuessPlan(style));assert.deepEqual(s.turn.draftManeuvers,routes);
  }
});
