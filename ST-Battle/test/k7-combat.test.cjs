const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../engine.js'),Replay=require('../replay.js');
function battle(){
  const s=new B.Simulation(97);s.running=true;s.setEnemyPersonality('k7');s.selectManeuver('defend',0);
  Object.assign(s.enemy,{x:s.station.x,y:s.station.y,z:s.station.z-1000,heading:180});
  Object.assign(s.player,{x:s.station.x+1200,y:0,z:s.station.z-500,heading:270});
  ['phaser','phaser','torpedo'].forEach((weapon,i)=>s.updateStep(i,{weapon,target:'hull',range:1500,maneuvers:[0]}));
  assert(s.commitOrders());return s;
}
test('K-7 attacker targets the station with its normal salvo and Enterprise defends it',()=>{
  const s=battle();assert.equal(s.enemyCombatTarget(),s.station);assert(s.turn.enemyOrders.every(o=>o.station));
  const guard=s.stationGuardPoint();assert(B.distance(guard,s.station)>s.station.radius);assert(B.distance(guard,s.enemy)<B.distance(s.station,s.enemy));
  s.autoHelm(.1);assert.equal(s.turn.navigation.stage,'attack');assert.deepEqual(s.turn.navigation.waypoint,guard);
  const hull=s.station.hull,playerHull=s.player.hull;assert(s.fire('phaser',s.enemy,s.station));assert(s.station.hull<hull);assert.equal(s.player.hull,playerHull);
  s.enemy.cooldown.phaser=0;assert(s.fire('phaser',s.enemy,s.station));s.enemy.capacitor=100;assert(s.fire('torpedo',s.enemy,s.station));
  assert.equal(s.projectiles[0].target,'K7');assert.deepEqual(s.turn.spent.enemy,{phaser:2,torpedo:1});
  s.enemy.capacitor=100;s.enemy.cooldown.phaser=0;assert.equal(s.fire('phaser',s.enemy,s.station),false);
  for(let i=0;i<60&&s.projectiles.length;i++)s.tick(.05);
  assert(s.station.damage.some(d=>d.weapon==='torpedo'));assert.equal(s.result,null);
});
test('K-7 attacker protects itself, evades torpedoes, repairs and resumes its station attack',()=>{
  const s=battle();s.enemy.hull=30;s.thinkEnemy();assert(s.enemyRetreating);assert.equal(s.enemy.repair,'hull');assert.equal(s.weaponStatus('phaser',s.enemy,s.station),'RETREATING / WEAPONS HOLD');
  s.enemy.hull=60;s.enemyMind.nextThink=0;s.thinkEnemy();assert.equal(s.enemyRetreating,false);assert.equal(s.enemyCombatTarget(),s.station);
  s.projectiles.push({id:'threat',target:'Yorktown',pos:{x:s.enemy.x+200,y:s.enemy.y,z:s.enemy.z}});s.enemyMind.nextThink=0;s.thinkEnemy();assert(s.enemyMind.evadeUntil>s.time);assert.match(s.enemy.tactic,/EVADING/);
});
test('K7 destruction is recorded, leaves combat active and redirects surviving Yorktown orders',()=>{
  const s=battle(),record=new Replay.Recorder(s);record.capture(s,true);s.time=1;s.damageStation(s.enemy,1000,'torpedo');record.capture(s,true);
  assert.equal(s.station.hull,0);assert(s.station.destroyed);assert.equal(s.result,null);assert(s.running);assert.equal(s.enemyCombatTarget(),s.player);
  assert(s.events.some(e=>e.type==='station-destroyed'));assert(s.turn.enemyOrders.every(o=>!o.station));
  const movie=new Replay.Player(record.record,s);movie.sample(0);assert.equal(movie.state.station.hull,100);movie.sample(1);assert(movie.state.station.destroyed);
  assert.equal(movie.state.result,null);assert.equal(s.station.hull,0);
});
test('ordinary Yorktown AI may elect to attack K7 and cannot damage it in Free Flight',()=>{
  const s=new B.Simulation(97);s.enemyPersonality='aggressive';s.random=()=>0;assert(s.planEnemy().every(o=>o.station));
  s.freeFlight=true;s.damageStation(s.enemy,1000,'phaser');assert.equal(s.station.hull,100);assert.equal(s.enemyCombatTarget(),s.player);
});

test('Yorktown attacks K7 from an orbit without repeatedly hitting the station',()=>{
  for(const [range,speed,heading] of [[1600,200,270],[1000,200,270],[650,180,270],[750,180,180]]){
    const s=new B.Simulation(97,{turnBased:false});s.running=true;s.setEnemyPersonality('k7');
    Object.assign(s.player,{x:10000,y:0,z:10000,fullStop:true,speed:0});Object.assign(s.enemy,{x:s.station.x+range,y:s.station.y,z:s.station.z,heading,speed});
    s.damageStation=()=>{};let contacts=0,lateContacts=0,shots=0;
    for(let i=0;i<1800;i++){
      s.tick(.05);for(const event of s.events){if(event.type==='station-collision'&&event.ship==='Yorktown'){contacts++;if(s.time>10)lateContacts++;}if(['beam','launch'].includes(event.type)&&event.to==='K7')shots++;}s.events=[];
    }
    assert(contacts<=(range<800?1:0),'an approach does not repeatedly contact K7');assert.equal(lateContacts,0,'Yorktown stays clear once established');assert(shots>=3,'Yorktown continues firing at K7 even with Enterprise far away');
    assert(B.distance(s.enemy,s.station)>s.station.radius+300);assert.equal(s.enemyCombatTarget(),s.station);
  }
});
