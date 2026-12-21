import {C150,atmosphere,groundEffect,liftCurve} from './aerodynamics.js';

const DEG=Math.PI/180;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const KNOTS=1.94384449;
export const JET_CESSNA_SPEED_FACTOR=2;
export const JET=Object.freeze({
  area:17.3,span:8.1,chord:2.3,mass:5600,rotationKias:161,
  inertia:Object.freeze({x:8300,y:28500,z:32800}),
  elevatorLimit:19*DEG,aileronLimit:20*DEG,rudderLimit:23*DEG,
  flapLimit:220,gearLimit:240,gearRetractDelay:10,afterburnerDetent:.88,onSpeedAoA:15.8,
  clMax:1.03,clAlpha:4.25,alphaZero:-1.5*DEG,flapLift:.234,flapShift:.021
});

export const jetAoA=alpha=>8.7+alpha/DEG;
export function jetThrust(throttle,mach,sigma){
  const militaryPower=clamp(throttle/JET.afterburnerDetent,0,1);
  const reheat=clamp((throttle-JET.afterburnerDetent)/(1-JET.afterburnerDetent),0,1);
  const available=(36000*(.012+.988*militaryPower)+22000*reheat);
  return available*Math.pow(sigma,.68)*(1+.24*Math.min(mach,1.5))/(1+.50*Math.max(0,mach-1.1));
}

export function evaluateJet({u,v,w,p,q,r,elevator,aileron,rudder,flaps,throttle,altitude,height,mass,gear,time=0,parasiteDrag=0}){
  const {rho,sigma}=atmosphere(altitude);
  const speed=Math.hypot(u,v,w),alpha=speed>.001?Math.atan2(w,u):0;
  const beta=speed>.001?Math.asin(clamp(v/speed,-1,1)):0;
  const temperature=288.15-.0065*clamp(altitude,-500,11000);
  const mach=speed/Math.sqrt(1.4*287.05*temperature);
  const curve=liftCurve(alpha,flaps,JET);
  const {flap,separation}=curve,gearDown=1-gear,qbar=.5*rho*speed*speed;
  const aspectRatio=JET.span**2/JET.area,phi=groundEffect(height,JET.span);
  const induced=curve.cl**2/(Math.PI*aspectRatio*.78)*phi;
  const waveDrag=.022*Math.exp(-(((mach-1.08)/.20)**2))+.016*clamp((mach-.86)/.72,0,1);
  const cd=.018+parasiteDrag+induced+.09*flap**1.5+.027*gearDown+waveDrag+.45*beta**2
    +separation*(.19+1.4*Math.sin(alpha)**2)+Math.max(0,-Math.cos(alpha))**2;
  const scale=qbar*JET.area,lift=scale*curve.cl,drag=scale*cd;
  const velocity=Math.max(10,speed),phat=p*JET.span/(2*velocity);
  const qhat=q*JET.chord/(2*velocity),rhat=r*JET.span/(2*velocity);
  const controlFactor=clamp(Math.sqrt(16500/Math.max(16500,qbar)),.28,1);
  const rollAuthority=(1-.70*separation)*controlFactor,tailAuthority=1-.42*separation;
  const wingRock=separation*.036*Math.sin(time*8.5)*Math.min(1,Math.abs(alpha)/.20);
  const cl=-.07*beta-.62*phat+.12*rhat+.26*aileron*rollAuthority+.022*rudder+wingRock;
  const pitchBias=.038*(1+flap);
  // Offset part of the trim change needed as airspeed varies. Limit the
  // correction at low speed and fade it out as the wing stalls.
  const levelCL=Math.min(mass*C150.gravity/Math.max(scale,1),.8*curve.clMax);
  const levelAlpha=JET.alphaZero-JET.flapShift*flap+levelCL/JET.clAlpha;
  const speedTrim=.70*(1-separation)*(.82*Math.sin(levelAlpha)-pitchBias);
  const cm=pitchBias-.82*Math.sin(alpha)-15*qhat-.13*separation*Math.sign(alpha)+speedTrim
    +1.22*elevator*tailAuthority*controlFactor;
  const cn=.13*beta-.29*rhat-.03*phat-.009*aileron+.11*rudder*tailAuthority;
  const cy=-.56*beta-.20*rudder*tailAuthority;
  const thrust=jetThrust(throttle,mach,sigma),inverseSpeed=speed>.001?1/speed:0;
  return {fx:-drag*u*inverseSpeed+lift*Math.sin(alpha)+thrust,
    fy:-drag*v*inverseSpeed+scale*cy,fz:-drag*w*inverseSpeed-lift*Math.cos(alpha),
    l:scale*JET.span*cl,m:scale*JET.chord*cm,n:scale*JET.span*cn,
    alpha,beta,speed,rho,sigma,mach,qbar,lift,drag,CL:curve.cl,CD:cd,Cm:cm,
    separation,rollAuthority,groundEffect:phi,inducedDragCoefficient:induced,
    stallMargin:curve.stallMargin,criticalAlpha:curve.criticalAlpha,
    stallSpeed:Math.sqrt(2*mass*9.80665/(rho*JET.area*curve.clMax)),
    prop:{thrust},aoaUnits:jetAoA(alpha),loadFactor:lift/(mass*9.80665),
  };
}
