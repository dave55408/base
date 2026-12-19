import test from 'node:test';
import assert from 'node:assert/strict';
import {FlightModel,AIRPORTS,GROUND_CLEARANCE,GRASS_TAXI_SPEED,terrainHeight,airportSurfaceAt} from './flight.js';
import {KNOTS} from './jet-flight.js';
test('slow taxi can leave either runway onto grass, steer, brake and return to pavement',()=>{
 for(const a of AIRPORTS){
  const side=a.id==='cloudrest'?1:-1,z=a.id==='cloudrest'?a.z-375:a.z;
  const m=new FlightModel();m.start();m.setState({x:a.x+side*(a.width/2-1),z,y:a.elevation+GROUND_CLEARANCE,onGround:true,phase:'taxi',speed:2,heading:side*Math.PI/2,throttle:.25});
  for(let i=0;i<800;i++)m.update(.02);
  assert.equal(m.state.mode,'playing');assert(m.state.onGround);assert(!airportSurfaceAt(m.state.x,m.state.z));assert.equal(m.state.phase,'taxi');assert(m.state.groundSpeed<=GRASS_TAXI_SPEED+1e-6);assert(side*(m.state.x-a.x)>a.width/2+10);assert.equal(m.state.y,terrainHeight(m.state.x,m.state.z)+GROUND_CLEARANCE);
  const before=m.state.heading;m.update(1,{steer:1});assert(Math.abs(m.state.heading-before)>.1);m.state.throttle=0;for(let i=0;i<200;i++)m.update(.02,{brake:true});assert.equal(m.state.groundSpeed,0);assert.equal(m.state.mode,'playing');
  m.setState({heading:-side*Math.PI/2,speed:1,throttle:.25});for(let i=0;i<2000;i++){m.update(.02);if(airportSurfaceAt(m.state.x,m.state.z))break;}assert(airportSurfaceAt(m.state.x,m.state.z));assert.equal(m.state.mode,'playing');
 }
});
test('grass taxi is governed at ten knots under high power, including the jet boost',()=>{
 for(const multiplier of [1,5]){const a=AIRPORTS[0],m=new FlightModel({thrustMultiplier:multiplier,speedMultiplier:multiplier===5?10:1});m.start();m.setState({x:a.x+80,z:a.z-375,y:a.elevation+GROUND_CLEARANCE,onGround:true,speed:0,throttle:1});for(let i=0;i<500;i++)m.update(.02,{pitch:1});assert.equal(m.state.mode,'playing');assert(m.state.onGround);assert(Math.abs(m.state.groundSpeed*KNOTS-10)<1e-6);}
});
test('high-speed excursions onto grass still damage the plane',()=>{const a=AIRPORTS[0],m=new FlightModel();m.start();m.setState({x:a.x+80,z:a.z-375,y:a.elevation+GROUND_CLEARANCE,onGround:true,speed:12,throttle:0});m.update(.02);assert.equal(m.state.mode,'crashed');});

