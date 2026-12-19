import {C150,evaluateAerodynamics} from './aerodynamics.js';

// SI units. Gross weight and dimensions follow the Smithsonian DC-3.
// Stability, takeoff speeds, and control response are tuned for the simulator.
export const DC3=Object.freeze({
  ...C150,
  mass:25200*.45359237,length:19.71,span:29.16,area:91.7,chord:3.55,
  inertia:Object.freeze({x:210000,y:290000,z:460000}),
  power:2*1200*745.699872,staticThrust:39000,propDiameter:3.5,
  clAlpha:4.85,alphaZero:-.052,clMax:1.45,flapLift:.65,cd0:.0256,
  cm0:.055,cmAlpha:-.96,cmQ:-23,cmElevator:.85,
  clBeta:-.15,clAileron:.12,cnR:-.21,
  rotationKias:83,landingLimitKias:103,approachKias:90,gearLimitKias:135,cruiseKias:180,
  groundPitch:.1625,wheelbase:11.56,groundClearance:3.05,
});

export const DC3_MAIN_WHEELS=Object.freeze([-2.98,2.98].map(x=>Object.freeze([x,-2.43,-3.72])));
export const DC3_TAIL_WHEEL=Object.freeze([0,-.91,7.84]);
export const DC3_MAIN_TIRE_RADIUS=.62;
export const DC3_TAIL_TIRE_RADIUS=.25;
export const DC3_MAIN_TIRE_WIDTH=.36;
export const DC3_TAIL_TIRE_WIDTH=.16;

export const dc3EngineRPM=throttle=>800+1900*Math.sqrt(throttle);

export function evaluateDC3(input){
  return evaluateAerodynamics({...input,profile:DC3,mass:DC3.mass,
    parasiteDrag:(input.parasiteDrag??0)+.024*(1-input.gear),torqueScale:.35});
}
