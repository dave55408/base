import {C150,atmosphere,engineRPMTarget,evaluateAerodynamics,liftCurve} from './aerodynamics.js';
import {JET,KNOTS,evaluateJet,jetThrust} from './jet-flight.js';
import {DC3,dc3EngineRPM,evaluateDC3} from './dc3-flight.js';
import {MAX8,max8EngineRPM,evaluateMax8} from './max8-flight.js';
import {C130,c130EngineRPM,evaluateC130} from './c130-flight.js';

const donors=[
  {profile:C150,engine:engineRPMTarget,evaluate:evaluateAerodynamics,rotation:24*KNOTS,landing:37*KNOTS},
  {profile:JET,jet:true,engine:throttle=>800+1950*Math.min(1,throttle/JET.afterburnerDetent),evaluate:evaluateJet,rotation:JET.rotationKias,landing:195,gear:JET.gearLimit},
  {profile:DC3,engine:dc3EngineRPM,evaluate:evaluateDC3,rotation:DC3.rotationKias,landing:DC3.landingLimitKias,gear:DC3.gearLimitKias},
  {profile:MAX8,jet:true,engine:max8EngineRPM,evaluate:evaluateMax8,rotation:MAX8.rotationKias,landing:MAX8.landingLimitKias,gear:MAX8.gearLimitKias},
  {profile:C130,engine:c130EngineRPM,evaluate:evaluateC130,rotation:C130.rotationKias,landing:C130.landingLimitKias,gear:C130.gearLimitKias},
];
const average=values=>values.reduce((total,value)=>total+value,0)/values.length;
const parameter=key=>average(donors.map(({profile})=>profile[key]));
const seaStall=profile=>Math.sqrt(2*profile.mass*C150.gravity/(C150.rho0*profile.area*profile.clMax));
const referenceStall=average(donors.map(({profile})=>seaStall(profile)));
const baseMass=Math.exp(average(donors.map(({profile})=>Math.log(profile.mass))));
const wingSpanScale=1.10,wingSectionBlend=.5;
const observationDomeSize=Object.freeze({halfWidth:.39,halfLength:.53,rise:.20});
const baseSpan=parameter('span'),referenceWingSpan=baseSpan*1.30*wingSpanScale,chord=parameter('chord');
const primarySpanExtension=1.10,span=referenceWingSpan*primarySpanExtension;
const upperSpanRatio=.90,upperChordScale=.95,upperWingSetback=.20;
const mainAileronHinge=Object.freeze([.75,.74]),upperAileronHinge=Object.freeze([.90,.82]);
const wingForwardOffset=5.40/3,loadedCGOffset=1.50;
const airframeMass=baseMass*1.045;
// Partly loaded external tanks, including their pylons.
const fuelTankSpans=Object.freeze([8.95,(referenceWingSpan/2+2*8.20)/3]);
const fuelTankScale=.72;
const fuelTankMass=600,fuelTankDragArea=.25;
const fuelTankCount=2*fuelTankSpans.length,totalTankDragArea=fuelTankCount*fuelTankDragArea;
const mass=airframeMass+fuelTankCount*fuelTankMass,massScale=mass/baseMass;
const horizontalTailEffect=1.20,rudderEffect=1.12;
// Approximate the extra drag from the two domes, paired intake mouths, and low center fairing.
const domeDragArea=2*.45*Math.PI*observationDomeSize.halfWidth*observationDomeSize.rise/2;
const accessoryDragArea=domeDragArea+.18+.04;
// The auxiliary jet delivers its extra boost progressively near full throttle.
const tailJetCruiseScale=.20,tailJetBoostScale=.14,tailJetBoostStart=.70;
const symmetricSection={...C150,alphaZero:0};
const camberedSection={...C150,alphaZero:C150.alphaZero*wingSectionBlend};
const sectionLiftDelta=(alpha,flaps)=>
  liftCurve(alpha,flaps,camberedSection).cl-liftCurve(alpha,flaps,symmetricSection).cl;
const baseMainAreaScale=1.27*wingSpanScale;
const upperAreaScale=baseMainAreaScale*upperSpanRatio*upperChordScale;
// Extending the tapered outer panels adds about 8% area for 10% more span.
const mainAreaScale=baseMainAreaScale*(1+.8*(primarySpanExtension-1));
// The overlapping wings share airflow, so the upper wing adds less lift than it would alone.
const upperLiftScale=upperAreaScale*.68,liftAreaScale=mainAreaScale+upperLiftScale;
const chordBehindHinge=([inboard,outboard])=>1-(inboard+outboard)/2;
const upperControlMomentScale=upperLiftScale*upperSpanRatio*
  chordBehindHinge(upperAileronHinge)/chordBehindHinge(mainAileronHinge);
const stallScale=Math.sqrt(massScale/liftAreaScale);
// The deeper chord shifts lift forward, while the aft stagger moves it back.
const upperLiftArm=.95+chord*(upperWingSetback-.75*(upperChordScale-.60));
// Both wings have winglets.
const mainSpanFactor=(baseSpan/span)**2,upperSpanFactor=(baseSpan/referenceWingSpan)**2;
const mainInducedScale=mainSpanFactor*mainAreaScale**2,upperInducedScale=upperSpanFactor*(upperLiftScale/upperSpanRatio)**2;
const interferenceScale=Math.sqrt(mainSpanFactor*upperSpanFactor)*.65*mainAreaScale*upperLiftScale;
const mainProfileScale=(mainAreaScale-1)*.45,upperProfileScale=upperAreaScale*.45,strutDragCoefficient=.012;
const airframeInertia=Object.fromEntries(['x','y','z'].map(axis=>{
  const scale=axis==='x'?'span':'chord',length=axis==='x'?span:chord;
  const ratio=average(donors.map(({profile})=>profile.inertia[axis]/(profile.mass*profile[scale]**2)));
  return [axis,airframeMass*length**2*ratio];
}));
const tankInertia=2*fuelTankMass*fuelTankSpans.reduce((sum,x)=>sum+x*x,0);
const inertia=Object.freeze({
  x:airframeInertia.x+tankInertia,y:airframeInertia.y,z:airframeInertia.z+tankInertia,
});

export const GOONEY=Object.freeze({
  length:22.15,mass,baseSpan,span,referenceWingSpan,wingSpanScale,wingSectionBlend,observationDomeSize,wingForwardOffset,upperSpan:referenceWingSpan*upperSpanRatio,upperChordScale,upperWingSetback,chord,inertia,fuelTankScale,fuelTankSpans,mainAileronHinge,upperAileronHinge,
  area:parameter('area')*(mainAreaScale+upperAreaScale),elevatorLimit:parameter('elevatorLimit'),
  aileronLimit:parameter('aileronLimit'),rudderLimit:parameter('rudderLimit'),
  rotationKias:Math.round(average(donors.map(donor=>donor.rotation))*stallScale),
  approachKias:Math.round(120*stallScale),
  landingLimitKias:Math.round(average(donors.map(donor=>donor.landing))*stallScale),
  gearLimitKias:Math.round(average(donors.map(donor=>donor.gear).filter(Number.isFinite))),
  groundClearance:2.46,wheelbase:8.30,
});

export const GOONEY_GEAR=Object.freeze([
  {x:0,z:-8.15,radius:.32,width:.19,track:.32},
  {x:-1.78,z:.15,radius:.45,width:.24,track:.28},
  {x:1.78,z:.15,radius:.45,width:.24,track:.28},
]);

const tuning=donors.map(donor=>{
  const {profile}=donor;
  const speed=seaStall(profile)/referenceStall;
  const roll=1.10*GOONEY.span*speed/profile.span,pitch=GOONEY.chord*speed/profile.chord;
  return {...donor,speed,roll,pitch,yaw:baseSpan*speed/profile.span};
});

// Match the donor blend's force normalization when adding airfoil corrections.
const normalizedWingArea=(mainAreaScale+upperAreaScale)*average(tuning.map(({profile,speed})=>
  profile.area*speed**2*baseMass/profile.mass));
const propDonors=tuning.filter(model=>!model.jet);
const propThrustScale=tuning.length/propDonors.length;
export const gooneyEngineRPM=(throttle,speed)=>average(propDonors.map(model=>model.engine(throttle,speed*model.speed)));

export function evaluateGooney(input){
  const {u=0,v=0,w=0,p=0,q=0,r=0,elevator=0,aileron=0,rudder=0,
    flaps=0,throttle=0,height=100,altitude=0,gear=0,thrustMultiplier=1,mass:loadedMass=mass,parasiteDrag=0}=input;
  const speed=Math.hypot(u,v,w),{rho,sigma}=atmosphere(altitude);
  const qbar=.5*rho*speed*speed;
  const alpha=speed>.001?Math.atan2(w,u):0,cosAlpha=Math.cos(alpha),sinAlpha=Math.sin(alpha);
  const inverseSpeed=speed>.001?1/speed:0;
  const responses=tuning.map(model=>{
    const {profile,speed:scale,roll,pitch,yaw}=model;
    const conditions={...input,altitude,gear,throttle:model.jet?0:throttle,mass:profile.mass,thrustMultiplier:1,parasiteDrag:0,
      u:u*scale,v:v*scale,w:w*scale,p:p*roll,q:q*pitch*horizontalTailEffect,r:r*yaw*rudderEffect,height:height*profile.span/GOONEY.span,
      elevator:elevator*profile.elevatorLimit/GOONEY.elevatorLimit*horizontalTailEffect,
      aileron:aileron*profile.aileronLimit/GOONEY.aileronLimit,
      rudder:rudder*profile.rudderLimit/GOONEY.rudderLimit*rudderEffect,
      rpm:model.engine(model.jet?0:throttle,speed*scale),
    };
    const result=model.evaluate(conditions);
    const upperConditions={...conditions,flaps:0,gear:1};
    const upper=flaps||gear!==1?model.evaluate(upperConditions):result;
    const upperNeutral=aileron?model.evaluate({...upperConditions,aileron:0}):upper;

    const upperRoll=(upper.l-upperNeutral.l)*upperControlMomentScale;
    const upperYaw=(upper.n-upperNeutral.n)*upperControlMomentScale;
    const force=baseMass/profile.mass;
    const thrust=model.jet?0:result.prop.thrust*propThrustScale*thrustMultiplier;
    const upperLift=upper.lift*upperLiftScale;
    const addedLift=result.lift*(mainAreaScale-1)+upperLift;
    const mainInduced=result.inducedDragCoefficient,upperInduced=upper.inducedDragCoefficient;
    const induced=mainInducedScale*mainInduced+upperInducedScale*upperInduced
      +interferenceScale*Math.sign(result.CL*upper.CL)*Math.sqrt(mainInduced*upperInduced);
    const addedDragCoefficient=mainProfileScale*(result.CD-mainInduced)+upperProfileScale*(upper.CD-upperInduced)
      +strutDragCoefficient+induced-mainInduced;
    const addedDrag=result.qbar*profile.area*addedDragCoefficient;
    const areaAverage=key=>(mainAreaScale*result[key]+upperLiftScale*upper[key])/liftAreaScale;
    const stallFactor=Math.sqrt((loadedMass/baseMass)/(mainAreaScale+upperLiftScale*(result.stallSpeed/upper.stallSpeed)**2));
    return {
      ...result,stallSpeed:result.stallSpeed/scale*stallFactor,
      fx:(result.fx-result.prop.thrust+thrust+addedLift*sinAlpha-addedDrag*u*inverseSpeed)*force,
      fy:(result.fy-addedDrag*v*inverseSpeed)*force,
      fz:(result.fz-addedLift*cosAlpha-addedDrag*w*inverseSpeed)*force,
      l:(result.l+upperRoll)*airframeInertia.x/(profile.inertia.x*roll),
      m:result.m*airframeInertia.y/(profile.inertia.y*pitch)-upperLiftArm*upperLift*force,
      n:(result.n+upperYaw)*airframeInertia.z/(profile.inertia.z*yaw),
      lift:(result.lift+addedLift)*force,drag:(result.drag+addedDrag)*force,thrust:thrust*force,
      CL:areaAverage('CL'),CD:(result.CD+addedDragCoefficient)/liftAreaScale,
      separation:areaAverage('separation'),stallMargin:areaAverage('stallMargin'),criticalAlpha:areaAverage('criticalAlpha'),
      inducedDragCoefficient:induced/liftAreaScale,
    };
  });
  // Equal-weight blend of accelerations at the same fraction of each donor's clean stall speed.
  const value=key=>average(responses.map(result=>result[key]));
  const blended=Object.fromEntries([
    'fx','fy','fz','l','m','n','lift','drag','CL','CD','Cm','separation','rollAuthority',
    'groundEffect','inducedDragCoefficient','stallMargin','criticalAlpha',
  ].map(key=>[key,value(key)]));
  const externalDragCoefficient=(totalTankDragArea+accessoryDragArea)/GOONEY.area+parasiteDrag;
  const bodyDrag=externalDragCoefficient*GOONEY.area*qbar;
  const mainCamber=mainAreaScale*sectionLiftDelta(alpha,flaps),upperCamber=upperLiftScale*sectionLiftDelta(alpha,0);
  const camberCL=(mainCamber+upperCamber)/(mainAreaScale+upperAreaScale);
  const camberLift=qbar*normalizedWingArea*camberCL;
  const upperCamberLift=qbar*normalizedWingArea*upperCamber/(mainAreaScale+upperAreaScale);
  const aspectRatio=GOONEY.span**2/GOONEY.area;
  const inducedChange=Math.max(-blended.inducedDragCoefficient,
    (2*blended.CL*camberCL+camberCL**2)*blended.groundEffect/(Math.PI*aspectRatio*C150.efficiency));
  const externalDrag=bodyDrag+qbar*normalizedWingArea*inducedChange;
  const power=Math.min(1,Math.max(0,throttle));
  const jetThrottle=JET.afterburnerDetent*power;
  const boost=Math.max(0,(power-tailJetBoostStart)/(1-tailJetBoostStart));
  const tailJetScale=tailJetCruiseScale+tailJetBoostScale*boost*boost*(3-2*boost);
  const mach=speed/340;
  const auxiliaryThrust=tailJetScale*(jetThrust(jetThrottle,mach,sigma)-jetThrust(0,mach,sigma))*thrustMultiplier;
  const tailRestoringMoment=-.04*qbar*GOONEY.area*GOONEY.chord*sinAlpha;
  // The relocated wing, engines, and tanks also shift the loaded CG forward.
  const lift=blended.lift+camberLift;
  const wingShiftMoment=(wingForwardOffset-loadedCGOffset)*lift;
  return {...blended,speed,rho,sigma,qbar,
    fx:blended.fx+auxiliaryThrust+camberLift*sinAlpha-externalDrag*u*inverseSpeed,
    fy:blended.fy-externalDrag*v*inverseSpeed,fz:blended.fz-camberLift*cosAlpha-externalDrag*w*inverseSpeed,
    m:blended.m+tailRestoringMoment+wingShiftMoment-upperLiftArm*upperCamberLift,
    lift,CL:blended.CL+camberCL,drag:blended.drag+externalDrag,CD:blended.CD+externalDragCoefficient+inducedChange,
    inducedDragCoefficient:blended.inducedDragCoefficient+inducedChange,
    stallMargin:blended.stallMargin+camberedSection.alphaZero,criticalAlpha:blended.criticalAlpha+camberedSection.alphaZero,
    alpha,beta:speed>.001?Math.asin(Math.max(-1,Math.min(1,v/speed))):0,
    stallSpeed:1/Math.sqrt(average(responses.map(result=>1/result.stallSpeed**2))),
    prop:{thrust:value('thrust')},auxiliaryThrust,loadFactor:lift/(loadedMass*C150.gravity),
  };
}
