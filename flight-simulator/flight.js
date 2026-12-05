import {C150,evaluateAerodynamics,engineRPMTarget} from './aerodynamics.js';
import {JET,KNOTS,evaluateJet,jetMass,jetRotationSpeed} from './jet-flight.js';
export const AIRPORT={x:-300,z:550,elevation:20,length:1100,width:56,name:'Cloudrest Airfield',id:'cloudrest'};
export const SECOND_AIRPORT={x:1450,z:-3900,elevation:28,length:900,width:50,name:'Ridgeview Airfield',id:'ridgeview'};
export const SOUTH_STRIP={x:-345,z:18950,elevation:24,length:930,width:48,name:'Southdell Strip',id:'southfork',surface:'dirt'};
export const SOUTH_SETTLEMENT={x:-710,z:SOUTH_STRIP.z};
export const AIRPORTS=[AIRPORT,SECOND_AIRPORT];
export const LANDING_SITES=[...AIRPORTS,SOUTH_STRIP];
export const VALLEY_BOUNDS={minX:-6500,maxX:6500,minZ:-8500,maxZ:21500};
export const GROUND_CLEARANCE=2.3;
export const GRASS_TAXI_SPEED=5/1.94384449; // Walking-pace ground speed, in m/s.
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const smooth=(a,b,t)=>a+(b-a)*(1-Math.exp(-t));
export const wrap=a=>((a+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;
export const riverX=z=>600+Math.sin(z*.00063)*300+Math.sin(z*.0014)*90;
export const riverWidth=z=>120+220*Math.exp(-Math.pow((z+3100)/650,2));
export function terrainHeight(x,z){
  const distance=Math.abs(x-riverX(z)),edge=Math.max(0,distance-1100)/3600;
  const ridge=Math.pow(edge,1.3)*(900+180*Math.sin(z*.00055+x*.0003)+120*Math.sin(z*.0009-x*.0005));
  const detail=(Math.sin(x*.0031)*Math.cos(z*.0023)*35+Math.sin(x*.009+z*.004)*10)*Math.min(edge,1);
  const floor=26+Math.sin(z*.001)*5+Math.sin(x*.0017)*3;
  const channel=17*Math.exp(-Math.pow(distance/(riverWidth(z)*1.05),4));
  const endRidge=900*Math.exp(-Math.pow((z+7600)/1900,2))*(.75+Math.pow(Math.sin(x*.0008),2)*.2);
  const base=floor+ridge+detail+endRidge-channel;
  const airportBlend=clamp(Math.max(Math.abs(x+510)/1100,Math.abs(z-550)/1750)-.65,0,.4)/.4;
  const valley=20+(base-20)*airportBlend;
  const remoteBlend=clamp((Math.max(Math.abs(x-SECOND_AIRPORT.x)/500,Math.abs(z-SECOND_AIRPORT.z)/1100)-.55)/.45,0,1);
  const northValley=SECOND_AIRPORT.elevation+(valley-SECOND_AIRPORT.elevation)*remoteBlend;
  if(z<7000)return northValley;
  const ridgeRadius=Math.hypot((x+825)/410,(z-17350)/680);
  const southValley=northValley+138*Math.max(0,1-ridgeRadius*ridgeRadius)**2;
  const stripEdge=Math.max((Math.abs(x-SOUTH_STRIP.x)-165)/165,(Math.abs(z-SOUTH_STRIP.z)-SOUTH_STRIP.length/2-165)/185);
  const villageEdge=Math.max((Math.abs(x-SOUTH_SETTLEMENT.x)-225)/200,(Math.abs(z-SOUTH_SETTLEMENT.z)-220)/180);
  const blend=clamp(Math.min(stripEdge,villageEdge),0,1);
  return SOUTH_STRIP.elevation+(southValley-SOUTH_STRIP.elevation)*blend;
}
export const runwayAt=(x,z,margin=0)=>LANDING_SITES.find(a=>Math.abs(x-a.x)<=a.width/2-margin&&Math.abs(z-a.z)<=a.length/2-margin);
export const onRunway=(x,z,margin=0)=>Boolean(runwayAt(x,z,margin));
export const AIRPORT_APRONS=[
  {airport:AIRPORT,x:-418,z:835,w:120,d:240,taxiX:-355,taxiZ:795,taxiW:100,taxiD:20},
  {airport:SECOND_AIRPORT,x:SECOND_AIRPORT.x+100,z:SECOND_AIRPORT.z+100,w:140,d:230,taxiX:SECOND_AIRPORT.x+53,taxiZ:SECOND_AIRPORT.z+80,taxiW:85,taxiD:20},
  {airport:SOUTH_STRIP,x:SOUTH_STRIP.x-62,z:SOUTH_STRIP.z+250,w:54,d:70,taxiX:SOUTH_STRIP.x-30,taxiZ:SOUTH_STRIP.z+250,taxiW:26,taxiD:16}
];
export function airportSurfaceAt(x,z){
  return runwayAt(x,z)||AIRPORT_APRONS.find(a=>Math.abs(x-a.x)<=a.w/2&&Math.abs(z-a.z)<=a.d/2||Math.abs(x-a.taxiX)<=a.taxiW/2&&Math.abs(z-a.taxiZ)<=a.taxiD/2)?.airport;
}
export function collidesWithObstacle(s,b){
  return Math.abs(s.x-b.x)<b.w/2+2&&Math.abs(s.z-b.z)<b.d/2+2&&s.y<b.top+2.3&&s.y>(b.bottom??-Infinity)-2.3;
}
// Unit quaternions map model axes (right/up/aft) into the world (east/up/south).
export function attitudeQuaternion(pitch=0,heading=0,bank=0){
  const x=pitch/2,y=-heading/2,z=bank/2,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
  return [sx*cy*cz+cx*sy*sz,cx*sy*cz-sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz];
}
export function rotateVector(q,v){
  const [x,y,z,w]=q,[a,b,c]=v,tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);
  return [a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx];
}
function inverseRotate(q,v){return rotateVector([-q[0],-q[1],-q[2],q[3]],v);}
function advanceQuaternion(a,p,q,r,dt){
  const wx=q,wy=-r,wz=-p,rate=Math.hypot(wx,wy,wz),half=rate*dt/2,k=rate>1e-10?Math.sin(half)/rate:dt/2;
  const [x,y,z,w]=a,bx=wx*k,by=wy*k,bz=wz*k,bw=Math.cos(half);
  const result=[w*bx+x*bw+y*bz-z*by,w*by-x*bz+y*bw+z*bx,w*bz+x*by-y*bx+z*bw,w*bw-x*bx-y*by-z*bz],n=Math.hypot(...result);
  return result.map(v=>v/n);
}
export class FlightModel{
  constructor({mass=C150.mass,wind={x:0,y:0,z:0},thrustMultiplier=1,speedMultiplier=1,airframe='cessna'}={}){
    this.setThrustMultiplier(thrustMultiplier);this.setSpeedMultiplier(speedMultiplier);this.cessnaMass=mass;
    this.airframe=airframe;this.jetFuelLoad=.5;this.jetPayloadLoad=0;
    this.wind={...wind};this.state={};this.reset();
  }
  get mass(){return this.airframe==='jet'?jetMass(this.state.fuel,this.jetPayloadLoad*JET.payloadCapacity):this.cessnaMass;}
  setAirframe(airframe){this.airframe=airframe;this._publish();}
  setJetLoad(fuel,payload){
    if(this.airframe!=='jet'||!this.state.onGround||this.state.groundSpeed>.5||this.state.wasAirborne)return;
    this.jetFuelLoad=clamp(fuel,0,1);this.jetPayloadLoad=clamp(payload,0,1);
    this.state.fuel=this.jetFuelLoad*JET.fuelCapacity;this._publish();
  }
  setJetGearPosition(position){this.state.gearPosition=clamp(position,0,1);}
  reset(){
    Object.assign(this.state,{fuel:this.jetFuelLoad*JET.fuelCapacity,gearPosition:0,mode:'ready',phase:'takeoff',x:AIRPORT.x,y:AIRPORT.elevation+GROUND_CLEARANCE,z:1010,heading:0,pitch:0,bank:0,
      pitchRate:0,rollRate:0,yawRate:0,p:0,q:0,r:0,pitchTravel:0,rollTravel:0,speed:0,groundSpeed:0,verticalSpeed:0,vx:0,vy:0,vz:0,
      throttle:0,engineRPM:800,elevatorTrim:0,elevator:0,aileron:0,rudder:0,alpha:0,beta:0,stalled:false,stallWarning:false,stallSpeed:23,
      onGround:true,wasAirborne:false,airTime:0,airborneTime:0,time:0,distance:0,maxRange:0,explored:false,checkpoints:0,landingSpeed:0,landingSink:0,
      reason:'',paused:false,flapSetting:0,flaps:0,landingAirport:null,landings:0});
    this._orientation=[0,0,0,1];this._velocity=[0,0,0];this._rates=[0,0,0];this._publish();return this.state;
  }
  setThrustMultiplier(multiplier=1){if(!Number.isFinite(multiplier)||multiplier<=0)throw new RangeError('Thrust multiplier must be positive');this.thrustMultiplier=multiplier;}
  setSpeedMultiplier(multiplier=1){if(!Number.isFinite(multiplier)||multiplier<=0)throw new RangeError('Speed multiplier must be positive');this.speedMultiplier=multiplier;if(this.state&&this._velocity)this._publish();}
  start(){this.state.mode='playing';}
  crash(reason){this.state.mode='crashed';this.state.reason=reason;}
  setWind(x=0,y=0,z=0){this.wind=typeof x==='object'?{x:x.x||0,y:x.y||0,z:x.z||0}:{x,y,z};}
  adjustFlaps(direction){
    const s=this.state;if(s.mode!=='playing'||s.paused)return;
    if(this.airframe==='jet'&&direction>0&&s.indicatedAirspeed*KNOTS>JET.flapLimit)return;
    const stops=[0,-15,-30,-40],index=stops.reduce((best,v,i)=>Math.abs(v-s.flapSetting)<Math.abs(stops[best]-s.flapSetting)?i:best,0);
    s.flapSetting=stops[clamp(index+Math.sign(direction),0,stops.length-1)];
  }
  // Explicit fixture/reposition API keeps velocity and attitude coherent after a teleport.
  setState(patch={}){
    const s=this.state;Object.assign(s,patch);const speedScale=s.onGround?1:this.speedMultiplier;
    this._orientation=patch.quaternion?patch.quaternion.slice():attitudeQuaternion(s.pitch,s.heading,s.bank);
    const length=Math.hypot(...this._orientation);this._orientation=this._orientation.map(v=>v/length);
    if(patch.velocity)this._velocity=patch.velocity.map(v=>v/speedScale);
    else if(['vx','vy','vz'].some(k=>k in patch))this._velocity=[s.vx/speedScale,s.vy/speedScale,s.vz/speedScale];
    else if(s.onGround)this._velocity=[Math.sin(s.heading)*s.speed/speedScale,0,-Math.cos(s.heading)*s.speed/speedScale];
    else{
      const alpha=patch.alpha||0,beta=patch.beta||0,V=s.speed/speedScale;
      const local=[V*Math.sin(beta),-V*Math.cos(beta)*Math.sin(alpha),-V*Math.cos(beta)*Math.cos(alpha)];
      const air=rotateVector(this._orientation,local);this._velocity=[air[0]+this.wind.x,air[1]+this.wind.y,air[2]+this.wind.z];
      if('verticalSpeed' in patch)this._velocity[1]=patch.verticalSpeed/speedScale;
    }
    this._rates=[patch.p??-(patch.rollRate||0),patch.q??patch.pitchRate??0,patch.r??patch.yawRate??0];
    this._publish();return s;
  }
  _syncExternal(){
    const s=this.state,fields=['pitch','heading','bank','speed','pitchRate','rollRate','yawRate','verticalSpeed'];
    if(fields.some(k=>Math.abs(s[k]-this._published[k])>1e-8)){
      const patch={pitch:s.pitch,heading:s.heading,bank:s.bank,speed:s.speed,onGround:s.onGround,pitchRate:s.pitchRate,rollRate:s.rollRate,yawRate:s.yawRate};
      if(Math.abs(s.verticalSpeed-this._published.verticalSpeed)>1e-8)patch.verticalSpeed=s.verticalSpeed;
      this.setState(patch);
    }
  }
  _evaluate(){
    const s=this.state,relative=[this._velocity[0]-this.wind.x,this._velocity[1]-this.wind.y,this._velocity[2]-this.wind.z],local=inverseRotate(this._orientation,relative);
    const evaluate=this.airframe==='jet'?evaluateJet:evaluateAerodynamics;
    return evaluate({u:-local[2],v:local[0],w:-local[1],p:this._rates[0],q:this._rates[1],r:this._rates[2],
      elevator:s.elevator,aileron:s.aileron*.875,rudder:s.rudder,flaps:s.flaps,throttle:this.airframe==='jet'&&s.fuel===0?0:s.throttle,rpm:s.engineRPM,altitude:s.y,
      height:Math.max(0,s.y-terrainHeight(s.x,s.z)-GROUND_CLEARANCE)+1.6,mass:this.mass,thrustMultiplier:this.thrustMultiplier,
      gear:s.gearPosition,fuel:s.fuel,time:s.time});
  }
  _publish(aero=this._evaluate()){
    const s=this.state,forward=rotateVector(this._orientation,[0,0,-1]),right=rotateVector(this._orientation,[1,0,0]),up=rotateVector(this._orientation,[0,1,0]);
    s.pitch=Math.asin(clamp(forward[1],-1,1));s.heading=wrap(Math.atan2(forward[0],-forward[2]));s.bank=Math.atan2(right[1],up[1]);
    const speedScale=s.onGround?1:this.speedMultiplier;[s.vx,s.vy,s.vz]=this._velocity.map(v=>v*speedScale);s.speed=aero.speed*speedScale;s.groundSpeed=Math.hypot(s.vx,s.vz);s.verticalSpeed=s.vy;
    [s.p,s.q,s.r]=this._rates;s.pitchRate=s.q;s.rollRate=-s.p;s.yawRate=s.r;s.quaternion=[...this._orientation];
    s.leftAileron=s.aileron>=0?s.aileron*.75:s.aileron;s.rightAileron=s.aileron>=0?-s.aileron:-s.aileron*.75;
    s.alpha=aero.alpha;s.beta=aero.beta;s.stallSpeed=aero.stallSpeed*speedScale;s.indicatedAirspeed=aero.speed*Math.sqrt(aero.sigma)*speedScale;
    s.stalled=!s.onGround&&(s.stalled?aero.separation>.15:aero.separation>.5);s.aero=aero;
    s.airframe=this.airframe;s.mass=this.mass;s.mach=aero.mach??0;
    s.aoaUnits=aero.aoaUnits??0;s.rotationKias=this.airframe==='jet'?jetRotationSpeed(this.mass):0;
    s.afterburner=this.airframe==='jet'&&s.fuel>0&&s.throttle>JET.afterburnerDetent;
    // AoA margin follows the same flap-dependent lift curve as separation.
    // One degree of hysteresis prevents chatter at the warning boundary.
    s.stallWarning=s.mode==='playing'&&!s.onGround&&(s.stalled||aero.stallMargin<(s.stallWarning?4:3)*Math.PI/180);
    this._published=Object.fromEntries(['pitch','heading','bank','speed','pitchRate','rollRate','yawRate','verticalSpeed'].map(k=>[k,s[k]]));
  }
  update(dt,input={}){
    const s=this.state;if(s.mode!=='playing'||s.paused||dt<=0)return;
    this._syncExternal();const count=Math.max(1,Math.ceil(dt/(1/120))),step=dt/count;
    for(let i=0;i<count&&s.mode==='playing';i++)this._step(step,input);
  }
  _step(dt,input){
    const s=this.state,pull=clamp(input.pitch||0,-1,1),steer=clamp(input.steer||0,-1,1),rudder=clamp(input.rudder||0,-1,1),brake=!!input.brake;
    const jet=this.airframe==='jet',airframe=jet?JET:C150;
    s.time+=dt;s.throttle=clamp(s.throttle+(input.power||0)*dt*.42,0,1);s.flaps=smooth(s.flaps,s.flapSetting,dt*2.5);
    s.elevatorTrim=clamp(s.elevatorTrim+(input.trim||0)*dt*.045,-12*Math.PI/180,12*Math.PI/180);
    s.elevator=smooth(s.elevator,clamp(pull*airframe.elevatorLimit+s.elevatorTrim,-airframe.elevatorLimit,airframe.elevatorLimit),dt*12);
    s.aileron=smooth(s.aileron,steer*airframe.aileronLimit,dt*12);s.rudder=smooth(s.rudder,rudder*airframe.rudderLimit,dt*10);
    const commandedRPM=jet?800+1950*Math.min(1,s.throttle/JET.afterburnerDetent):engineRPMTarget(s.throttle,s.speed/(s.onGround?1:this.speedMultiplier));
    s.engineRPM=smooth(s.engineRPM,commandedRPM,dt*2);
    if(jet&&(s.wasAirborne||s.groundSpeed>.5)){
      s.fuel=Math.max(0,s.fuel-dt*(.10+.72*s.throttle+2.5*Math.max(0,s.throttle-JET.afterburnerDetent)/(1-JET.afterburnerDetent)));
      if(s.fuel===0)s.throttle=0;
    }
    const oldX=s.x,oldZ=s.z;
    if(s.onGround){
      s.airborneTime=0;
      const oldPitch=s.pitch,groundSpeed=Math.hypot(this._velocity[0],this._velocity[2]);
      // Ground contact holds the fuselage level during parking and taxi.
      // Only a takeoff-speed pull can unload the nose wheel and rotate.
      const rotationReady=jet?s.indicatedAirspeed*KNOTS>=s.rotationKias:groundSpeed>=24;
      const rotationPitch=rotationReady&&!brake?Math.max(0,pull)*(jet ? .24 : .22):0;
      const rolloutPitch=jet&&s.phase==='rollout'?clamp(s.pitch*Math.min(1,groundSpeed/45)+pull*.08,0,.18):0;
      s.pitch=smooth(s.pitch,s.phase==='rollout'&&jet?rolloutPitch:rotationPitch,dt*(jet&&s.phase==='rollout'?1:2.5));
      const steerAngle=clamp(steer+rudder,-1,1)*Math.PI/6;
      const turn=groundSpeed*Math.tan(steerAngle)/2.1/(1+Math.pow(groundSpeed/12,2));s.heading=wrap(s.heading+turn*dt);
      this._orientation=attitudeQuaternion(s.pitch,s.heading,0);this._rates=[0,(s.pitch-oldPitch)/dt,turn];
      const aero=this._evaluate(),force=rotateVector(this._orientation,[aero.fy,-aero.fz,-aero.fx]);
      const normal=Math.max(0,this.mass*C150.gravity-force[1]),surface=airportSurfaceAt(s.x,s.z);
      const groundResistance=surface?.surface==='dirt' ? .032 : surface ? .025 : .04;
      const rolling=Math.max(this.mass*C150.gravity*.006,normal*groundResistance),braking=brake?normal*(jet ? .85 : .55):0;
      const along=force[0]*Math.sin(s.heading)-force[2]*Math.cos(s.heading);
      let speed=Math.max(0,groundSpeed+(along-rolling-braking)/this.mass*dt);
      // Slow excursions are taxiing; entering the grass at flying/rollout speed stays unsafe.
      if(!surface&&groundSpeed<=9)speed=Math.min(speed,GRASS_TAXI_SPEED);
      this._velocity=[Math.sin(s.heading)*speed,0,-Math.cos(s.heading)*speed];
      s.x+=this._velocity[0]*dt;s.z+=this._velocity[2]*dt;s.y=terrainHeight(s.x,s.z)+GROUND_CLEARANCE;
      if(onRunway(s.x,s.z,2)&&force[1]>this.mass*C150.gravity&&speed>12&&(!jet||(rotationReady&&s.phase!=='rollout'))){s.onGround=false;s.wasAirborne=true;s.phase='airborne';s.y+=.002;}
      else{
        if(!surface&&speed>9)this.crash('Slow down before leaving the airport surface. Return to the runway for takeoff.');
        if(!surface||s.landingAirport&&speed<8&&s.throttle<.5)s.phase='taxi';
        if(s.phase==='taxi'&&s.throttle>.5&&onRunway(s.x,s.z))s.phase='takeoff';
      }
    }else{
      s.airTime+=dt;s.airborneTime+=dt;const aero=this._evaluate(),[p,q,r]=this._rates,I=airframe.inertia;
      const pd=(aero.l+(I.y-I.z)*q*r)/I.x,qd=(aero.m+(I.z-I.x)*r*p)/I.y,rd=(aero.n+(I.x-I.y)*p*q)/I.z;
      const mid=[p+pd*dt/2,q+qd*dt/2,r+rd*dt/2];
      const force=rotateVector(this._orientation,[aero.fy,-aero.fz,-aero.fx]);
      this._velocity[0]+=force[0]/this.mass*dt;this._velocity[1]+=(force[1]/this.mass-C150.gravity)*dt;this._velocity[2]+=force[2]/this.mass*dt;
      this._rates=[p+pd*dt,q+qd*dt,r+rd*dt];this._orientation=advanceQuaternion(this._orientation,...mid,dt);
      s.pitchTravel+=mid[1]*dt;s.rollTravel+=mid[0]*dt;
      s.x+=this._velocity[0]*dt*this.speedMultiplier;s.y+=this._velocity[1]*dt*this.speedMultiplier;s.z+=this._velocity[2]*dt*this.speedMultiplier;
      const floor=terrainHeight(s.x,s.z)+GROUND_CLEARANCE;
      if(s.y<=floor){
        this._publish();const groundTrack=Math.atan2(s.vx,-s.vz),up=rotateVector(this._orientation,[0,1,0]);
        const linedUp=Math.abs(Math.sin(s.heading))<Math.sin(.38)&&Math.abs(Math.sin(groundTrack))<Math.sin(.4);
        const tooFast=jet?s.indicatedAirspeed*KNOTS>195:s.speed>=37*this.speedMultiplier;
        const gearDown=!jet||s.gearPosition<.10;
        if(onRunway(s.x,s.z,2)&&linedUp&&up[1]>.9&&Math.abs(s.bank)<.27&&!tooFast&&gearDown&&s.vy>-4.8*this.speedMultiplier&&Math.abs(s.beta)<.3){
          s.landings++;s.landingAirport=runwayAt(s.x,s.z).id;s.landingSpeed=s.speed;s.landingSink=Math.abs(s.vy);s.onGround=true;s.airborneTime=0;s.y=floor;s.phase='rollout';s.throttle=0;
          const speed=Math.hypot(s.vx,s.vz)/this.speedMultiplier;this._velocity=[Math.sin(s.heading)*speed,0,-Math.cos(s.heading)*speed];this._rates=[0,0,0];this._orientation=attitudeQuaternion(jet?clamp(s.pitch,0,.18):0,s.heading,0);s.stalled=false;
        }else this.crash(!onRunway(s.x,s.z)?'Touch down on a runway.':!gearDown?'Lower the landing gear before touchdown.':tooFast?'Too fast on landing. Reduce power on approach.':'Touch down aligned, wings level, with a gentle descent.');
      }
    }
    s.distance+=Math.hypot(s.x-oldX,s.z-oldZ);s.maxRange=Math.max(s.maxRange,Math.hypot(s.x-AIRPORT.x,s.z-AIRPORT.z));
    if(s.airTime>15&&s.maxRange>650)s.explored=true;
    this._publish();
    if(![s.x,s.y,s.z,...this._velocity,...this._rates,...this._orientation].every(Number.isFinite))this.crash('The flight state became unstable. Restart at the runway.');
    if(s.x<VALLEY_BOUNDS.minX||s.x>VALLEY_BOUNDS.maxX||s.z<VALLEY_BOUNDS.minZ||s.z>VALLEY_BOUNDS.maxZ)this.crash('You reached the edge of the valley.');
  }
}
