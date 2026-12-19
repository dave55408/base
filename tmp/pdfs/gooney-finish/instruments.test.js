import test from 'node:test';
import assert from 'node:assert/strict';
import {instrumentReadings} from './flight-instruments.js';
const level={y:1000,indicatedAirspeed:40,speed:50,verticalSpeed:0,pitch:0,bank:0,heading:0,p:0,q:0,r:0,aero:{fy:0}};
test('instruments show IAS in knots, MSL in feet and vertical speed in feet/minute',()=>{
  const r=instrumentReadings({...level,verticalSpeed:2});assert(Math.abs(r.airspeed-77.754)<.01);assert(Math.abs(r.altitude-3280.84)<.01);assert(Math.abs(r.vsi-393.70)<.01);
  assert(instrumentReadings({...level,verticalSpeed:-3}).vsi<0);
});
test('barometric adjustment changes indication in the correct direction without modifying aircraft state',()=>{
  const before=structuredClone(level),base=instrumentReadings(level),high=instrumentReadings(level,30.12),low=instrumentReadings(level,29.72);
  assert(high.altitude>base.altitude+150);assert(low.altitude<base.altitude-150);assert.deepEqual(level,before);assert.equal(instrumentReadings(level,50).baro,31.5);
});
test('heading wraps, pitch and bank retain sign, and turn rate distinguishes left/right',()=>{
  const r=instrumentReadings({...level,heading:-Math.PI/2,pitch:.1,bank:-.2});assert.equal(r.heading,270);assert(r.pitch>0&&r.bank<0);
  assert(Math.abs(instrumentReadings({...level,r:3*Math.PI/180}).turnRate-3)<1e-8);assert(instrumentReadings({...level,r:-.1}).turnRate<0);
});
test('slip ball centers at zero lateral force and moves to opposite sides for slip/skid',()=>{
  assert.equal(instrumentReadings(level).slip,0);assert(instrumentReadings({...level,aero:{fy:-500}}).slip>0);assert(instrumentReadings({...level,aero:{fy:500}}).slip<0);assert.equal(instrumentReadings({...level,aero:{fy:1e6}}).slip,-1);
});
