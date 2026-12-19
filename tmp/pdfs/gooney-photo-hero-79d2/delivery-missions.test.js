import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryMissions, createDeliveryRun} from './delivery-missions.js';
import {airportSurfaceAt, riverX, riverWidth, terrainHeight} from './flight.js';

const [mail, supplies, home] = deliveryMissions;
const flight = {mode:'playing', paused:false, onGround:true, groundSpeed:0, landings:0, time:120, distance:5000};
function touchdown(mission, {heading=0, offset=0, sink=1, fromThreshold=80}={}) {
  const {airport} = mission;
  const direction = heading === 0 ? -1 : 1;
  return {...flight, landings:1, landingAirport:airport.id, x:airport.x+offset,
    z:airport.z+direction*(fromThreshold-airport.length/2),
    groundSpeed:25,
    touchdown:{x:airport.x+offset,z:airport.z+direction*(fromThreshold-airport.length/2),heading,sink}};
}

test('delivery trucks and handoff bays sit on the destination airport surface', () => {
  for (const {airport, truck, bay} of deliveryMissions) {
    if (truck) assert.equal(airportSurfaceAt(truck.x, truck.z), airport);
    assert.equal(airportSurfaceAt(bay.x, bay.z), airport);
    if (truck) assert(Math.hypot(truck.x-bay.x, truck.z-bay.z)>10);
  }
});

test('mail only completes after the correct landing and a stop in the bay', () => {
  const run = createDeliveryRun(mail);
  const landed = touchdown(mail);
  assert.equal(run.update({...flight,...mail.bay}), null);
  assert.equal(run.update({...landed,...mail.bay,landingAirport:'cloudrest',groundSpeed:0}), null);
  assert.equal(run.update({...landed,landings:2}), null);
  assert.equal(run.update({...landed,...mail.bay,landings:2,groundSpeed:3}), null);
  assert.equal(run.update({...landed,...mail.bay,landings:2,groundSpeed:0,paused:true}), null);
  assert.equal(run.update({...landed,...mail.bay,landings:2,groundSpeed:0}).score, 100);
  assert.equal(run.update({...landed,...mail.bay,landings:2,groundSpeed:0}), null);
});

test('taking off again clears landing credit until another safe touchdown', () => {
  const run = createDeliveryRun(mail);
  const landed = touchdown(mail);
  run.update(landed);
  assert.equal(run.landed, true);
  run.update({...landed,onGround:false});
  assert.equal(run.landed, false);
  assert.equal(run.update({...landed,...mail.bay,groundSpeed:0}), null);
  const retry = touchdown(mail,{offset:11,sink:2.1});
  assert.equal(run.update({...retry,...mail.bay,landings:2,groundSpeed:0}).score, 60);
});

test('short-field stop scores from either threshold and requires a runway stop', () => {
  for (const heading of [0, Math.PI]) {
    for (const [distance, fromThreshold, onStrip, score] of [[120,80,true,100],[160,80,true,80],[120,325,true,80],[100,80,false,80]]) {
      const run = createDeliveryRun(supplies);
      const landed = touchdown(supplies,{heading,fromThreshold});
      run.update(landed);
      run.update({...landed,x:landed.x+(onStrip?0:30),z:landed.z+(heading===0?-1:1)*distance,groundSpeed:0});
      const result = run.update({...landed,...supplies.bay,groundSpeed:0});
      assert.equal(result.score, score);
      assert.equal(result.stopDistance, onStrip?distance:null);
    }
  }
});


test('Last Flight Home starts southeast on the far side of the river', () => {
  const {airport, approach} = home;
  const x = airport.x + approach.eastOffset, z = airport.z + approach.zOffset;
  assert(z > airport.z);
  assert(x > riverX(z) + riverWidth(z));
  assert(airport.elevation + approach.altitude > terrainHeight(x, z) + 150);
});

test('the passenger note requires a Cloudrest landing, entry through the doors, and a stop inside', () => {
  const run = createDeliveryRun(home);
  const {hangar} = home;
  const doorX = hangar.x + hangar.doorOffset;
  const land = touchdown(home);
  const taxi = (x,z,groundSpeed=0) => run.update({...land,x,z,groundSpeed});
  assert.equal(run.update({...flight,...home.bay}), null);
  assert.equal(run.update(land), null);
  assert.equal(taxi(doorX + 4,hangar.z + 17), null);
  assert.equal(taxi(doorX - 4,hangar.z + 17), null);
  assert.equal(taxi(hangar.x,hangar.z), null);
  assert.equal(taxi(doorX + 4,hangar.z), null);
  assert.equal(taxi(doorX - 4,hangar.z,2), null);
  assert.equal(taxi(hangar.x,hangar.z,2), null);
  assert.equal(taxi(hangar.x,hangar.z).score, 100);
  assert.equal(taxi(hangar.x,hangar.z), null);
});

