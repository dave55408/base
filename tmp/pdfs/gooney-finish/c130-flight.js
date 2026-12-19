import {DC3} from './dc3-flight.js';
import {atmosphere,evaluateAerodynamics} from './aerodynamics.js';

export const C130_FUEL_TANK_RADIUS=.655;

// Representative simulator coefficients for the four-engine transport.
export const C130=Object.freeze({
  ...DC3,
  length:29.8,span:40.4,area:162,chord:4.1,mass:57000,maxTakeoffMass:70307,
  inertia:Object.freeze({x:4.4e6,y:5.2e6,z:7.0e6}),
  power:13.7e6,staticThrust:194000,propDiameter:4.12,
  clAlpha:5.05,clMax:1.46,flapLift:.57,flapShift:.155,cd0:.027,
  clP:-.57,clAileron:.105,cm0:.047,cmAlpha:-1.02,cmQ:-26,cmElevator:.92,
  rotationKias:110,approachKias:121,landingLimitKias:146,gearLimitKias:155,
  cruiseKtas:292,maxKias:320,serviceCeilingFeet:33000,
  groundPitch:0,groundClearance:2.68,wheelbase:9.5,
});

export const C130_GEAR=Object.freeze([
  {x:0,z:-11.32,radius:.48,width:.26,track:.33},
  {x:-2.05,z:-2.40,radius:.60,width:.32,track:0},
  {x:-2.05,z:-.84,radius:.60,width:.32,track:0},
  {x:2.05,z:-2.40,radius:.60,width:.32,track:0},
  {x:2.05,z:-.84,radius:.60,width:.32,track:0},
]);

const knots=3600/1852;
const clamp=(value,low,high)=>Math.max(low,Math.min(value,high));
const smoothstep=(value,low,high)=>{
  const t=clamp((value-low)/(high-low),0,1);
  return t*t*(3-2*t);
};

export const c130EngineRPM=(throttle,reverse=0)=>1050+1050*smoothstep(throttle+reverse*.45,0,.46);

export function c130ReverseForce(speed,beta){
  return C130.staticThrust*.49*beta*smoothstep(speed,1,12);
}

function turboprop(throttle,airspeed,rho,rpm,profile,powerLapse){
  const sigma=rho/profile.rho0;
  const setting=clamp(throttle,0,1);
  const advanceRatio=airspeed/(Math.max(1,rpm/60)*profile.propDiameter);
  const power=profile.power*powerLapse*setting;
  const efficiency=.80+.035*smoothstep(advanceRatio,.3,.95);
  const diskLimit=profile.staticThrust*setting**.78*sigma**.36/(1+.32*(airspeed/160)**2);
  const powerLimit=power*efficiency/Math.max(14,airspeed);
  return {thrust:Math.min(diskLimit,powerLimit),power,efficiency,advanceRatio};
}

export function evaluateC130(input){
  const altitude=input.altitude??0,throttle=input.throttle??0;
  const {sigma}=atmosphere(altitude);
  const airspeed=Math.hypot(input.u??0,input.v??0,input.w??0);
  const kias=airspeed*Math.sqrt(sigma)*knots;
  const flap=clamp(Math.abs(input.flaps??0)/40,0,1);
  const gear=clamp(1-(input.gear??1),0,1);
  const propDiskDrag=.020*(1-smoothstep(throttle,0,.27))*smoothstep(airspeed,12,48);
  const speedDrag=.028*smoothstep(kias,300,C130.maxKias);
  const ceiling=C130.serviceCeilingFeet*.3048;
  const powerLapse=sigma**.51*(1-.38*smoothstep(altitude,ceiling-2200,ceiling+1600));
  const highLift=flap||gear?{
    deltaCL:C130.clAlpha*C130.flapShift*flap,deltaCLMax:C130.flapLift*flap,
    deltaAlphaCrit:.018*flap,deltaCD:.092*flap**1.5,deltaCm:.042*flap-.019*gear,
  }:undefined;
  return evaluateAerodynamics({...input,profile:C130,mass:C130.mass,highLift,
    parasiteDrag:(input.parasiteDrag??0)+.033*gear+propDiskDrag+speedDrag,
    torqueScale:.12,engine:(...parameters)=>turboprop(...parameters,powerLapse)});
}
