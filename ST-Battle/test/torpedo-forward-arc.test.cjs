const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../engine.js');
test('phasers and photon torpedoes target all bearings and elevations for either ship',()=>{
 for(const side of ['player','enemy'])for(const weapon of ['phaser','torpedo'])for(const heading of [0,45,90,135,180,225,270,315])for(const pitch of [-80,0,80]){
  const s=new B.Simulation(97,{turnBased:false});s.running=true;const ship=s[side],target=side==='player'?s.enemy:s.player;
  Object.assign(ship,{x:6000,y:0,z:0,heading:0,pitch:0});const d=B.direction({heading,pitch});
  Object.assign(target,{x:ship.x+d.x*600,y:d.y*600,z:d.z*600,speed:0});
  assert.equal(s.status(weapon,ship,target),'READY',side+' '+weapon+' '+heading+'/'+pitch);assert(s.fire(weapon,ship,target));
  if(weapon==='torpedo'){const p=s.projectiles[0];assert(Math.abs(p.pos.x-ship.x-d.x*30)<1e-8);assert(Math.abs(p.pos.y-ship.y-d.y*30)<1e-8);assert(Math.abs(p.pos.z-ship.z-d.z*30)<1e-8);}
 }
});
test('weapon lock remains acquired through course reversals and drops only for contact or obstruction',()=>{
 const s=new B.Simulation(97,{turnBased:false});Object.assign(s.player,{x:6000,y:0,z:0});Object.assign(s.enemy,{x:6000,y:0,z:-600});
 for(const heading of [0,90,180,270])for(const pitch of [-80,0,80]){Object.assign(s.player,{heading,pitch});assert(s.lock);}
 s.stationTrace=()=>({});assert.equal(s.lock,false);s.stationTrace=()=>null;s.player.integrity.sensors=0;assert.equal(s.lock,false);
 s.player.integrity.sensors=100;s.enemy.z=-2100;assert.equal(s.lock,false);
});
