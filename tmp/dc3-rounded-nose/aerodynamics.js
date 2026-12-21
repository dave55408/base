// SI units. Baseline dimensions/inertias follow the supplied C150 brief.
// Stability derivatives and the propeller map are representative estimates, not flight-test data.
export const C150=Object.freeze({
  mass:1600*.45359237,area:160*.09290304,span:33.4*.3048,chord:4.85*.3048,
  inertia:Object.freeze({x:950*1.3558179483,y:1350*1.3558179483,z:2000*1.3558179483}),
  gravity:9.80665,rho0:1.225,power:100*745.699872,propDiameter:69*.0254,
  staticThrust:1720,efficiency:.75,clAlpha:5,alphaZero:-2.5*Math.PI/180,
  clMax:1.5,cd0:.034,cm0:.04,cmAlpha:-.8,cmQ:-18,cmElevator:.9,
  cyBeta:-.4,cyRudder:-.18,clBeta:-.12,clP:-.5,clR:.12,clAileron:.16,clRudder:.025,
  cnBeta:.09,cnR:-.18,cnP:-.035,cnAileron:-.025,cnRudder:.065,
  elevatorLimit:20*Math.PI/180,aileronLimit:20*Math.PI/180,rudderLimit:20*Math.PI/180
});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function atmosphere(altitude){
  const h=Math.max(-500,altitude),troposphere=Math.min(h,11000);
  const rho=C150.rho0*Math.pow(1-2.25577e-5*troposphere,4.25588)*Math.exp(-Math.max(0,h-11000)/6341.6);
  return {rho,sigma:rho/C150.rho0};
}
export function groundEffect(height,span=C150.span){const x=16*Math.max(0,height)/span;return x*x/(1+x*x);}
export function liftCurve(alpha,flapDegrees=0,profile=C150,highLift){
  const flap=clamp(Math.abs(flapDegrees)/40,0,1),maximum=profile.clMax+(highLift?.deltaCLMax??(profile.flapLift??.5)*flap);
  const shift=highLift?highLift.deltaCL/profile.clAlpha:(profile.flapShift??.11)*flap;
  const effective=wrap(alpha-profile.alphaZero+shift),sign=Math.sign(effective)||1,a=Math.abs(effective);
  const peak=highLift?profile.clMax/profile.clAlpha+highLift.deltaAlphaCrit+shift:maximum/profile.clAlpha;
  const shapedHighLift=highLift&&highLift.deltaCLMax>0;
  const stallWidth=1.4*Math.PI/180;
  // A delayed stall can raise the peak angle more than it raises peak lift. Start
  // rounding the lift curve sooner so it still reaches its maximum at that angle.
  const riseWidth=shapedHighLift?Math.max(4*Math.PI/180,2*(peak-maximum/profile.clAlpha)):stallWidth;
  const fallWidth=shapedHighLift?4*Math.PI/180:stallWidth;
  const left=peak-riseWidth,right=peak+fallWidth;
  const post=x=>.8*Math.sin(2*x)+(maximum-.8*Math.sin(2*peak))/Math.cos(peak)*Math.exp(-4*Math.max(0,x-peak))*Math.cos(x);
  let cl;
  if(a<=left)cl=profile.clAlpha*a;
  else if(a>=right)cl=post(a);
  else if(shapedHighLift){
    if(a>=peak)cl=maximum+(post(a)-maximum)*ease((a-peak)/fallWidth);
    else{
      const t=(a-left)/riseWidth;
      cl=(1-ease(t))*profile.clAlpha*left+ease(t)*maximum+t*(1-t)**2*riseWidth*profile.clAlpha;
    }
  }
  else{
    const t=(a-left)/(right-left),t2=t*t,t3=t2*t,delta=right-left;
    const slope=(post(right+.0001)-post(right-.0001))/.0002;
    cl=(2*t3-3*t2+1)*(profile.clAlpha*left)+(t3-2*t2+t)*delta*profile.clAlpha+(-2*t3+3*t2)*post(right)+(t3-t2)*delta*slope;
  }
  return {cl:sign*cl,separation:ease((a-peak+stallWidth)/(2*stallWidth)),clMax:maximum,stallMargin:peak-a,criticalAlpha:peak+profile.alphaZero-shift,flap};
}
export const engineRPMTarget=(throttle,speed)=>800+1750*Math.sqrt(Math.max(0,throttle))+200*Math.min(1,Math.max(0,speed)/55)*throttle;
export function propeller(throttle,airspeed,rho=C150.rho0,rpm=2750,profile=C150){
  const t=clamp(throttle,0,1),sigma=rho/C150.rho0,v=Math.max(0,airspeed),n=Math.max(1,rpm/60),diameter=profile.propDiameter;
  const advanceRatio=v/(n*diameter),power=profile.power*t*sigma;
  const eta=.78*(1-Math.exp(-advanceRatio/.15))*Math.exp(-.4*Math.pow(Math.max(0,advanceRatio-.8),2));
  const staticLimit=profile.staticThrust*Math.pow(t,.75)*sigma/(1+.6*advanceRatio*advanceRatio);
  const powerLimit=v>.01?eta*power/v:power*.78/(.15*n*diameter);
  const thrust=t===0?0:Math.max(0,.5*(staticLimit+powerLimit-Math.sqrt(Math.pow(staticLimit-powerLimit,2)+400)));
  return {thrust,power,efficiency:eta,advanceRatio};
}
export function evaluateAerodynamics({u=0,v=0,w=0,p=0,q=0,r=0,elevator=0,aileron=0,rudder=0,flaps=0,throttle=0,rpm=2750,altitude=0,height=100,mass=C150.mass,thrustMultiplier=1,parasiteDrag=0,profile=C150,torqueScale=1,engine=propeller,highLift}={}){
  const {rho,sigma}=atmosphere(altitude),speed=Math.hypot(u,v,w),alpha=speed>.001?Math.atan2(w,u):0,beta=speed>.001?Math.asin(clamp(v/speed,-1,1)):0;
  const curve=liftCurve(alpha,flaps,profile,highLift),f=curve.flap,sep=curve.separation,attached=1-sep;
  const qbar=.5*rho*speed*speed,aspectRatio=profile.span*profile.span/profile.area,phi=groundEffect(height,profile.span);
  const induced=curve.cl*curve.cl/(Math.PI*aspectRatio*profile.efficiency)*phi;
  const cd=profile.cd0+parasiteDrag+(highLift?.deltaCD??.085*Math.pow(f,1.5))+induced+.5*beta*beta+sep*(.15+1.7*Math.pow(Math.sin(alpha),2))+1.2*Math.pow(Math.max(0,-Math.cos(alpha)),2);
  const lift=qbar*profile.area*curve.cl,drag=qbar*profile.area*cd;
  const phat=p*profile.span/(2*Math.max(5,speed)),qhat=q*profile.chord/(2*Math.max(5,speed)),rhat=r*profile.span/(2*Math.max(5,speed));
  const rollAuthority=1-.85*sep,tailAuthority=1-.6*sep;
  const cy=profile.cyBeta*beta+profile.cyRudder*rudder*tailAuthority;
  const cl=profile.clBeta*beta*attached+profile.clP*phat*(1-.35*sep)+profile.clR*rhat+profile.clAileron*aileron*rollAuthority+profile.clRudder*rudder+.1*sep*(2*beta+3*rhat);
  const cm=profile.cm0+profile.cmAlpha*Math.sin(alpha)+profile.cmQ*qhat+(highLift?.deltaCm??.045*f)-.1*sep*Math.sign(alpha);
  const cn=profile.cnBeta*beta*(1-.7*sep)+profile.cnR*rhat*(1-.6*sep)+profile.cnP*phat+profile.cnAileron*aileron*rollAuthority+profile.cnRudder*rudder*tailAuthority;
  const prop=engine(throttle,Math.max(0,u),rho,rpm,profile),thrust=prop.thrust*thrustMultiplier,scale=qbar*profile.area;
  const tailQ=qbar+.5*rho*Math.pow(8*Math.sqrt(Math.max(0,throttle)),2);
  const engineRoll=-.35*prop.power*torqueScale/Math.max(40,rpm*Math.PI/30);
  const engineYaw=-prop.thrust*profile.propDiameter*torqueScale*(.025+.16*Math.max(0,Math.sin(alpha)))/(1+speed/25);
  // Aerospace body axes: forward X, right Y, down Z. All forces are Newtons and moments N m.
  return {fx:(speed>0?-drag*u/speed:0)+lift*Math.sin(alpha)+thrust,
    fy:(speed>0?-drag*v/speed:0)+scale*cy,fz:(speed>0?-drag*w/speed:0)-lift*Math.cos(alpha),
    l:scale*profile.span*cl+engineRoll,m:scale*profile.chord*cm+tailQ*profile.area*profile.chord*profile.cmElevator*elevator*(.35+.65*attached),n:scale*profile.span*cn+engineYaw,
    alpha,beta,speed,rho,sigma,qbar,lift,drag,CL:curve.cl,CD:cd,Cm:cm,separation:sep,rollAuthority,groundEffect:phi,inducedDragCoefficient:induced,
    stallMargin:curve.stallMargin,criticalAlpha:curve.criticalAlpha,stallSpeed:Math.sqrt(2*mass*profile.gravity/(rho*profile.area*curve.clMax)),prop:thrustMultiplier===1?prop:{...prop,thrust}};
}
export function trimForSpeed(speed,{flaps=0,altitude=500,mass=C150.mass,height=100}={}){
  const {rho}=atmosphere(altitude),f=clamp(Math.abs(flaps)/40,0,1),qbar=.5*rho*speed*speed;
  let alpha=mass*C150.gravity/(qbar*C150.area*C150.clAlpha)+C150.alphaZero-.11*f,throttle=.5;
  for(let i=0;i<4;i++){
    const aero=evaluateAerodynamics({u:speed*Math.cos(alpha),w:speed*Math.sin(alpha),flaps,altitude,height,mass});
    let lo=0,hi=1;for(let n=0;n<30;n++){const mid=(lo+hi)/2;if(propeller(mid,speed,rho,engineRPMTarget(mid,speed)).thrust*Math.cos(alpha)<aero.drag)lo=mid;else hi=mid;}throttle=(lo+hi)/2;
    alpha=(mass*C150.gravity-propeller(throttle,speed,rho,engineRPMTarget(throttle,speed)).thrust*Math.sin(alpha))/(qbar*C150.area*C150.clAlpha)+C150.alphaZero-.11*f;
  }
  const tailRatio=1+64*throttle/(speed*speed);
  const elevator=(.8*Math.sin(alpha)-C150.cm0-.045*f)/(C150.cmElevator*tailRatio);
  const rpm=engineRPMTarget(throttle,speed);
  const aero=evaluateAerodynamics({u:speed*Math.cos(alpha),w:speed*Math.sin(alpha),flaps,throttle,altitude,height,mass,elevator,rpm});
  const scale=qbar*C150.area*C150.span,L=aero.l/scale,N=aero.n/scale,det=C150.clAileron*C150.cnRudder-C150.clRudder*C150.cnAileron;
  const aileron=(-L*C150.cnRudder+C150.clRudder*N)/det,rudder=(-C150.clAileron*N+C150.cnAileron*L)/det;
  return {speed,pitch:alpha,alpha,throttle,engineRPM:rpm,elevator,elevatorTrim:elevator,flaps,flapSetting:flaps,onGround:false,aileronInput:aileron/(C150.aileronLimit*.875),rudderInput:rudder/C150.rudderLimit};
}
