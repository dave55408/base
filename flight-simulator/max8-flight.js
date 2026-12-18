import {C150,evaluateAerodynamics,liftCurve} from './aerodynamics.js';
import {MAX8_FLAP_DETENTS,max8FlapDeltas} from './max8-flaps.js';
export {FlapSystem,MAX8_FLAP_DETENTS} from './max8-flaps.js';

// Dimensions and maximum takeoff mass use the supplied 737-8 specifications.
// Aerodynamic coefficients and operating speeds are tuned for Cloudrest Valley.
export const MAX8=Object.freeze({
  ...C150,
  length:39.47,span:35.92,tailHeight:12.30,maxTakeoffMass:82644,mass:64500,area:127,chord:4.1,
  inertia:Object.freeze({x:2550000,y:7600000,z:8700000}),
  groundClearance:3.75,wheelbase:15.60,
  rotationKias:135,rotationRate:2.4*Math.PI/180,liftoffPitch:7.5*Math.PI/180,tailStrikePitch:11*Math.PI/180,
  approachKias:145,landingLimitKias:163,gearLimitKias:220,
  clAlpha:5.45,alphaZero:-.06,clMax:1.55,
  efficiency:.82,cd0:.023,cm0:.016,cmAlpha:-.46,cmQ:-26,cmElevator:.92,
  clAileron:.12,clP:-.68,cnR:-.23,
  elevatorLimit:.28,aileronLimit:.31,rudderLimit:.35
});

export const MAX8_GEAR=[
  {name:'Nose',x:0,z:-15.65,pivotY:-1.34,radius:.35,width:.22,track:.49,fold:Math.PI/2},
  {name:'Left main',x:-2.8575,z:-.05,pivotY:-1.05,radius:.64,width:.36,track:.59,fold:-Math.PI/2},
  {name:'Right main',x:2.8575,z:-.05,pivotY:-1.05,radius:.64,width:.36,track:.59,fold:Math.PI/2}
];

const turbofan=(throttle,speed,density)=>({
  thrust:298000*Math.pow(throttle,2.2)*Math.pow(density/C150.rho0,.72)/(1+speed*.0017),
  power:0
});

export const max8EngineRPM=throttle=>550+2200*Math.pow(throttle,1.35);

export const MAX8_FLAPS=Object.freeze(MAX8_FLAP_DETENTS.map(detent=>detent===0?0:-detent));
export const max8FlapLimit=setting=>Math.abs(setting)<=1?230:Math.abs(setting)<=10?205:Math.abs(setting)<=25?185:Math.abs(setting)<=30?176:163;

export function evaluateMax8(input){
  const {altitude=0,u=0,v=0,w=0,aileron=0,rpm=2750,gear=0}=input;
  const temperature=288.15-.0065*Math.min(11000,Math.max(0,altitude));
  const mach=Math.hypot(u,v,w)/Math.sqrt(1.4*287.05*temperature);
  const waveDrag=.24*Math.max(0,mach-.77)**2;
  const flapAngle=Math.abs(input.flaps??0);
  const highLift=input.highLift??max8FlapDeltas(flapAngle);
  const rollSpoiler=Math.sign(aileron)*Math.max(0,Math.abs(aileron)/MAX8.aileronLimit-.35);
  const spool=Math.pow(Math.max(0,(rpm-550)/2200),1/1.35);
  const result=evaluateAerodynamics({...input,throttle:spool,highLift,profile:MAX8,mass:MAX8.mass,engine:turbofan,torqueScale:0,
    parasiteDrag:.022*(1-gear)+waveDrag+Math.abs(rollSpoiler)*.011+(input.speedbrake??0)*.055});
  // Engine changes require trim. Add a bounded nose-down tendency near clean-wing stall.
  const highAlpha=flapAngle<.2&&input.height>4?Math.max(0,Math.min(1,(result.alpha-.20)/.10)):0;
  const trimMoment=result.qbar*MAX8.area*MAX8.chord*(.035*(spool-.35)-.035*highAlpha);
  const {left,right}=highLift;
  const split=left&&right&&left.deltaCL!==right.deltaCL?
    liftCurve(result.alpha,0,MAX8,left).cl-liftCurve(result.alpha,0,MAX8,right).cl:0;
  const differentialDrag=left&&right?right.deltaCD-left.deltaCD:0;
  const spanMoment=result.qbar*MAX8.area*MAX8.span;
  return {...result,mach,m:result.m+trimMoment,l:result.l+spanMoment*(.014*rollSpoiler+.11*split),
    n:result.n+spanMoment*.11*differentialDrag};
}
