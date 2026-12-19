import {C150,evaluateAerodynamics,engineRPMTarget} from './aerodynamics.js';
import {JET,JET_CESSNA_SPEED_FACTOR,KNOTS,evaluateJet} from './jet-flight.js';
import {DC3,DC3_MAIN_WHEELS,DC3_TAIL_WHEEL,DC3_MAIN_TIRE_RADIUS,DC3_TAIL_TIRE_RADIUS,DC3_MAIN_TIRE_WIDTH,DC3_TAIL_TIRE_WIDTH,dc3EngineRPM,evaluateDC3} from './dc3-flight.js';
import {MAX8,MAX8_GEAR,max8EngineRPM,evaluateMax8,FlapSystem} from './max8-flight.js';
import {C130,C130_GEAR,c130EngineRPM,c130ReverseForce,evaluateC130} from './c130-flight.js';
import {GOONEY,GOONEY_GEAR,gooneyEngineRPM,evaluateGooney} from './gooney-flight.js';
import {shapeSouthdellWaterTerrain,southdellLakeLevel} from './southdell-water.js';
import {FLOAT_HALF_SPAN,FLOAT_KEEL_DEPTH,FLOAT_WHEEL_EXTENSION,FLOAT_WHEELS,FLOAT_PROFILES,FLOAT_TAXI_SPEED,cessnaWaterTakeoff,dc3WaterTakeoff,gooneyWaterTakeoff,floatRestBlend,floatWaterAt,lakeObstructionAt} from './water-landing.js';
const metersPerFoot=.3048;
export const CLOUDREST_FIELD_Z=950;
export const AIRPORT={x:-224,z:1110,elevation:20,length:1100,width:150*metersPerFoot,name:'Cloudrest Airfield',id:'cloudrest'};
export const FIR_HOLLOW_AVENUE={
  x:-1060,z:CLOUDREST_FIELD_Z+115,elevation:AIRPORT.elevation,width:11,length:1100,
  name:'Fir Hollow Ave.',id:'fir-hollow',
};
const crossRunwayHeading=Math.PI/4,crossRunwaySouthExtension=30;
export const CLOUDREST_CROSS_RUNWAY={
  airport:AIRPORT,
  x:-108-Math.sin(crossRunwayHeading)*crossRunwaySouthExtension/2,
  z:1339+Math.cos(crossRunwayHeading)*crossRunwaySouthExtension/2,
  elevation:AIRPORT.elevation,length:800+crossRunwaySouthExtension,width:100*metersPerFoot,
  heading:crossRunwayHeading,designators:['23','05'],name:'Cloudrest Runway 05/23',id:AIRPORT.id,lighting:false
};
export const SECOND_AIRPORT={x:1450,z:-3900,elevation:28,length:AIRPORT.length,width:AIRPORT.width,name:'Ridgeview Airfield',id:'ridgeview'};
export const SOUTH_STRIP={x:-345,z:18950,elevation:24,length:1000,width:48,name:'Southdell Strip',id:'southfork',surface:'dirt'};
export const SOUTH_SETTLEMENT={x:-710,z:SOUTH_STRIP.z};
export const SOUTHDELL_HILL={x:-825,z:17350,radiusX:410,radiusZ:680};
export const AIRPORTS=[AIRPORT,SECOND_AIRPORT];
export const LANDING_SITES=[...AIRPORTS,SOUTH_STRIP];
export const RUNWAYS=[...LANDING_SITES,CLOUDREST_CROSS_RUNWAY];
export const MAX8_CLOUDREST_RUNWAY={...AIRPORT,z:AIRPORT.z-550,length:2200};
const MAX8_RUNWAYS=[MAX8_CLOUDREST_RUNWAY,SECOND_AIRPORT,CLOUDREST_CROSS_RUNWAY];
const runwaysFor=airframe=>airframe==='max8'?MAX8_RUNWAYS:RUNWAYS;
export const cloudrestRunwayRise=z=>1.65*clamp((AIRPORT.z-AIRPORT.length/2-z)/1100,0,1);
export function runwayPoint(runway,lateral,along){
  const heading=runway.heading??0,c=Math.cos(heading),s=Math.sin(heading);
  return [runway.x+c*lateral-s*along,runway.z+s*lateral+c*along];
}
export function runwayLocal(runway,x,z){
  const heading=runway.heading??0,c=Math.cos(heading),s=Math.sin(heading),dx=x-runway.x,dz=z-runway.z;
  return [c*dx+s*dz,-s*dx+c*dz];
}
export function withinRunway(runway,x,z,margin=0){
  const [lateral,along]=runwayLocal(runway,x,z);
  return Math.abs(lateral)<=runway.width/2-margin&&Math.abs(along)<=runway.length/2-margin;
}
export const VALLEY_WIDTH_SCALE=2;
export const VALLEY_BOUNDS={minX:-6500*VALLEY_WIDTH_SCALE,maxX:6500*VALLEY_WIDTH_SCALE,minZ:-8500,maxZ:21500};
const VALLEY_LENGTH=VALLEY_BOUNDS.maxZ-VALLEY_BOUNDS.minZ;
export const VALLEY_EDGE_MESSAGE='You reached the edge of the valley.';
export const GROUND_CLEARANCE=2.3;
export const GRASS_TAXI_MAX_KNOTS=10;
export const GRASS_TAXI_SPEED=GRASS_TAXI_MAX_KNOTS/KNOTS;
const TAXI_GRASS_ENTRY_SPEED=25/KNOTS;
const RUNWAY_GRASS_ENTRY_SPEED=9;
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const lerp=(from,to,amount)=>from+(to-from)*amount;
export const smooth=(a,b,t)=>a+(b-a)*(1-Math.exp(-t));
export const wrap=a=>((a+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;
export const riverX=z=>600+Math.sin(z*.00063)*300+Math.sin(z*.0014)*90;
export const RIVER_LEVEL=18.25;
const RIVER_CURRENT_SPEED=1.85;
export const riverWidth=z=>120+220*Math.exp(-Math.pow((z+3100)/650,2));
export function terrainHeight(x,z){
  const center=riverX(z),distance=Math.abs(x-center);
  const ridgeX=center+(x-center)/VALLEY_WIDTH_SCALE;
  const edge=Math.max(0,distance/VALLEY_WIDTH_SCALE-1100)/3600;
  const ridge=Math.pow(edge,1.3)*(900+180*Math.sin(z*.00055+ridgeX*.0003)+120*Math.sin(z*.0009-ridgeX*.0005));
  const detail=(Math.sin(ridgeX*.0031)*Math.cos(z*.0023)*35+Math.sin(ridgeX*.009+z*.004)*10)*Math.min(edge,1);
  const floor=26+Math.sin(z*.001)*5+Math.sin(x*.0017)*3;
  const channel=17*Math.exp(-Math.pow(distance/(riverWidth(z)*1.05),4));
  const endRidge=900*Math.exp(-Math.pow((z+7600)/1900,2))*(.75+Math.pow(Math.sin(ridgeX*.0008),2)*.2);
  const base=floor+ridge+detail+endRidge-channel;
  const airportBlend=clamp(Math.max(Math.max(-x-510,x+395)/1100,Math.abs(z-CLOUDREST_FIELD_Z)/1750)-.65,0,.4)/.4;
  const valley=AIRPORT.elevation+(base-AIRPORT.elevation)*airportBlend;
  const ridgeviewX=x-SECOND_AIRPORT.x,ridgeviewZ=z-SECOND_AIRPORT.z;
  // Extend the east apron plateau through the terrain cells beneath the hangar.
  const apronFalloff=clamp((Math.abs(ridgeviewZ-100)-135)/120,0,1);
  const apronExtension=ridgeviewX>0?30*(1-apronFalloff):0;
  const flatEastWest=275+apronExtension;
  const remoteBlend=clamp(Math.max((Math.abs(ridgeviewX)-flatEastWest)/(500-flatEastWest),
    (Math.abs(ridgeviewZ)-605)/495),0,1);
  const northValley=SECOND_AIRPORT.elevation+(valley-SECOND_AIRPORT.elevation)*remoteBlend;
  if(z<7000)return northValley;
  const ridgeRadius=Math.hypot((x-SOUTHDELL_HILL.x)/SOUTHDELL_HILL.radiusX,(z-SOUTHDELL_HILL.z)/SOUTHDELL_HILL.radiusZ);
  const southValley=northValley+138*Math.max(0,1-ridgeRadius*ridgeRadius)**2;
  const stripEdge=Math.max((Math.abs(x-SOUTH_STRIP.x)-165)/165,(Math.abs(z-SOUTH_STRIP.z)-SOUTH_STRIP.length/2-165)/185);
  const villageEdge=Math.max((Math.abs(x-SOUTH_SETTLEMENT.x)-225)/200,(Math.abs(z-SOUTH_SETTLEMENT.z)-220)/180);
  const blend=clamp(Math.min(stripEdge,villageEdge),0,1);
  const southHeight=SOUTH_STRIP.elevation+(southValley-SOUTH_STRIP.elevation)*blend;
  return shapeSouthdellWaterTerrain(x,z,southHeight);
}
export function riverWaterAt(x,z,ground,margin=0){
  return Math.abs(x-riverX(z))<riverWidth(z)*.92-margin&&ground<RIVER_LEVEL-.25;
}
export const runwayAt=(x,z,margin=0)=>RUNWAYS.find(runway=>withinRunway(runway,x,z,margin));
export const onRunway=(x,z,margin=0)=>Boolean(runwayAt(x,z,margin));
export const onTakeoffSurface=(x,z,airframe,margin=0)=>runwaysFor(airframe).some(runway=>withinRunway(runway,x,z,margin))
  ||airframe==='max8'&&withinRunway(SOUTH_STRIP,x,z,margin)
  ||airframe==='cessna'&&withinRunway(FIR_HOLLOW_AVENUE,x,z,margin);
export const RUNWAY_DECK={paved:{mid:.13,thickness:.22},dirt:{mid:.07,thickness:.08}};
export const CLOUDREST_HANGAR_02={x:-475,z:CLOUDREST_FIELD_Z+350,width:51,depth:56,doorOffset:24,doorHalfWidth:12};
export const CLOUDREST_TAXIWAY_LIGHT={x:-449,z:CLOUDREST_FIELD_Z+311};
export const AIRPORT_APRONS=[
  {airport:AIRPORT,x:-410,z:CLOUDREST_FIELD_Z+285,w:136,d:240,taxiZ:CLOUDREST_FIELD_Z+245},
  {airport:SECOND_AIRPORT,x:SECOND_AIRPORT.x+100,z:SECOND_AIRPORT.z+100,w:140,d:230,taxiX:SECOND_AIRPORT.x+53,taxiZ:SECOND_AIRPORT.z+80,taxiW:85,taxiD:20},
  {airport:SOUTH_STRIP,x:SOUTH_STRIP.x-62,z:SOUTH_STRIP.z+250,w:54,d:70,taxiX:SOUTH_STRIP.x-30,taxiZ:SOUTH_STRIP.z+250,taxiW:26,taxiD:16}
];
const northThreshold=AIRPORT.z-AIRPORT.length/2+8;
const taxiwayWidth=50*metersPerFoot,runwayTaxiwayGap=25;
const taxiwayOffset=AIRPORT.width/2+runwayTaxiwayGap+taxiwayWidth/2;
const apronTaxiX=-354,westTaxiX=AIRPORT.x-taxiwayOffset;
const crossRunway=CLOUDREST_CROSS_RUNWAY;
const crossTaxiwayOffset=crossRunway.width/2+runwayTaxiwayGap+taxiwayWidth/2;
const [crossTaxiX,crossTaxiZ]=runwayPoint(crossRunway,-crossTaxiwayOffset,0);
const crossTaxiSlope=Math.tan(crossRunway.heading);
const crossTaxiAtZ=z=>[crossTaxiX+(crossTaxiZ-z)*crossTaxiSlope,z];
const crossTaxiAtX=x=>[x,crossTaxiZ+(crossTaxiX-x)/crossTaxiSlope];
const crossTaxiEnd=along=>runwayPoint(crossRunway,-crossTaxiwayOffset,along);
const crossRunwayEntry=along=>runwayPoint(crossRunway,2-crossRunway.width/2,along);
const southwestStation=crossRunway.length/2-10,northeastStation=5-crossRunway.length/2;
const southwestTurn=crossTaxiEnd(southwestStation),northeastTurn=crossTaxiEnd(northeastStation);
const [southwestX,southwestZ]=southwestTurn,[northeastX,northeastZ]=northeastTurn;
const northwestTaxiEntry=[AIRPORT.x,910];
const [northwestEntryOffset,northwestTaxiStation]=runwayLocal(crossRunway,...northwestTaxiEntry);
const northwestTaxiJunction=crossTaxiEnd(northwestTaxiStation);
const northwestTurnaroundOffset=(northwestEntryOffset-crossTaxiwayOffset)/2;
const northwestTurnaround=[
  runwayPoint(crossRunway,northwestTurnaroundOffset,northwestTaxiStation),
  runwayPoint(crossRunway,northwestTurnaroundOffset,northwestTaxiStation-22)
];
export const CLOUDREST_TAXIWAYS=[
  {width:taxiwayWidth,litSegments:2,points:[[AIRPORT.x,northThreshold],[westTaxiX,northThreshold],crossTaxiAtX(westTaxiX),southwestTurn,crossRunwayEntry(southwestStation)]},
  {width:taxiwayWidth,points:[[westTaxiX,869],[AIRPORT.x,869]]},
  {width:taxiwayWidth,litSegments:1,points:[[apronTaxiX,1195],[AIRPORT.x,1195],crossTaxiAtZ(1195)]},
  {width:taxiwayWidth,litSegments:1,points:[[apronTaxiX,1324],[AIRPORT.x,1324],crossTaxiAtZ(1324),northeastTurn,crossRunwayEntry(northeastStation)]},
  {width:taxiwayWidth,litSegments:0,points:[northwestTaxiEntry,northwestTaxiJunction]},
  {width:30,points:[[westTaxiX-13,northThreshold],[westTaxiX-13,northThreshold+17]],marking:false},
  {width:30,litSegments:0,points:[[southwestX-10,southwestZ-11],southwestTurn],marking:false},
  {width:30,litSegments:0,points:[[northeastX-11,northeastZ-11],northeastTurn],marking:false},
  {width:30,litSegments:0,points:northwestTurnaround,marking:false}
];
export function cloudrestTaxiwayAt(x,z,margin=0){
  return CLOUDREST_TAXIWAYS.some(({points,width})=>points.slice(1).some(([bx,bz],i)=>{
    const [ax,az]=points[i],dx=bx-ax,dz=bz-az;
    const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);
    return Math.hypot(x-ax-t*dx,z-az-t*dz)<=width/2+margin;
  }));
}
export function airportSurfaceAt(x,z,airframe){
  const hangar=CLOUDREST_HANGAR_02;
  if(Math.abs(x-hangar.x)<=hangar.width/2&&Math.abs(z-hangar.z)<=hangar.depth/2)return AIRPORT;
  const runway=runwayAt(x,z);
  if(runway)return runway.airport??runway;
  if(airframe==='max8'&&withinRunway(MAX8_CLOUDREST_RUNWAY,x,z))return AIRPORT;
  if(withinRunway(FIR_HOLLOW_AVENUE,x,z))return FIR_HOLLOW_AVENUE;
  if(cloudrestTaxiwayAt(x,z))return AIRPORT;
  return AIRPORT_APRONS.find(a=>Math.abs(x-a.x)<=a.w/2&&Math.abs(z-a.z)<=a.d/2||Math.abs(x-a.taxiX)<=a.taxiW/2&&Math.abs(z-a.taxiZ)<=a.taxiD/2)?.airport;
}
function gearSurfaceY(x,z,airframe){
  const ground=terrainHeight(x,z),runway=runwaysFor(airframe).find(candidate=>withinRunway(candidate,x,z));
  if(runway){
    const deck=RUNWAY_DECK[runway.surface??'paved'];
    const rise=runway===MAX8_CLOUDREST_RUNWAY?cloudrestRunwayRise(z):0;
    return Math.max(ground,runway.elevation+deck.mid+deck.thickness/2+rise);
  }
  const airport=airportSurfaceAt(x,z);
  if(!airport)return ground;
  return Math.max(ground,airport.elevation+(airport.surface==='dirt'?.085:.18));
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
export const supportsFloatplane=airframe=>airframe!=='max8'&&airframe!=='c130';
const flapPresets=[0,-15,-30,-40];
const nearestFlapSetting=setting=>flapPresets.reduce((best,value)=>Math.abs(value-setting)<Math.abs(best-setting)?value:best,0);
export class FlightModel{
  constructor({mass=C150.mass,wind={x:0,y:0,z:0},thrustMultiplier=1,speedMultiplier=1,airframe='cessna'}={}){
    this.setThrustMultiplier(thrustMultiplier);this.setSpeedMultiplier(speedMultiplier);this.cessnaMass=mass;
    this.airframe=airframe;this.setJetHandling(1);this.flapSystem=new FlapSystem();
    this.wind={...wind};this.floatplane=false;this.lakeChallenge=false;this.state={};this.reset();
  }
  get mass(){return this.airframe==='jet'?this._jetDynamics.mass:this.airframe==='dc3'?DC3.mass:this.airframe==='max8'?MAX8.mass:this.airframe==='c130'?C130.mass:this.airframe==='gooney'?GOONEY.mass+(this.floatplane?this.floatProfile.mass:0):this.cessnaMass;}
  get floatProfile(){return FLOAT_PROFILES[this.airframe]??FLOAT_PROFILES.cessna;}
  get waterClearance(){
    const {clearance,restOffset}=this.floatProfile;
    if(!this.state.onGround||this.state.waterLevel===null||!restOffset)return clearance;
    // Use speed through the water so a drifting floatplane can still settle at its resting waterline.
    return clearance+restOffset*floatRestBlend(this.state.waterSpeed);
  }
  get groundClearance(){
    if(!this.floatplane)return this.airframe==='dc3'?DC3.groundClearance:this.airframe==='max8'?MAX8.groundClearance:this.airframe==='c130'?C130.groundClearance:this.airframe==='gooney'?GOONEY.groundClearance:GROUND_CLEARANCE;
    const extension=FLOAT_WHEEL_EXTENSION*(1-this.state.floatGearPosition);
    const {heightScale,offsetY=0}=this.floatProfile;
    return (FLOAT_KEEL_DEPTH+extension)*heightScale-offsetY;
  }
  groundContactY(x=this.state.x,z=this.state.z,orientation=this._orientation){
    if((this.airframe==='dc3'||this.airframe==='gooney'||!supportsFloatplane(this.airframe))&&!this.floatplane){
      const localUp=inverseRotate(orientation,[0,1,0]);
      const tireY=(center,radius,width)=>{
        const [dx,dy,dz]=rotateVector(orientation,center);
        const depth=radius*Math.hypot(localUp[1],localUp[2])+width/2*Math.abs(localUp[0]);
        return gearSurfaceY(x+dx,z+dz,this.airframe)+depth-dy;
      };
      if(this.airframe==='max8')return Math.max(...MAX8_GEAR.flatMap(({x,z,radius,width,track})=>
        [-1,1].map(side=>tireY([x+side*track/2,radius-MAX8.groundClearance,z],radius,width))));
      if(this.airframe==='c130'||this.airframe==='gooney')return Math.max(...(this.airframe==='c130'?C130_GEAR:GOONEY_GEAR).flatMap(({x,z,radius,width,track})=>
        [-1,1].map(side=>tireY([x+side*track/2,radius-this.groundClearance,z],radius,width))));
      return Math.max(...DC3_MAIN_WHEELS.map(center=>tireY(center,DC3_MAIN_TIRE_RADIUS,DC3_MAIN_TIRE_WIDTH)),
        tireY(DC3_TAIL_WHEEL,DC3_TAIL_TIRE_RADIUS,DC3_TAIL_TIRE_WIDTH));
    }
    if(!this.floatplane)return terrainHeight(x,z)+GROUND_CLEARANCE;
    const {halfSpan,heightScale,lengthScale,offsetY=0,offsetZ}=this.floatProfile;
    let height=gearSurfaceY(x,z)+FLOAT_KEEL_DEPTH*heightScale-offsetY;
    const extension=this.state.floatGearPosition;
    if(extension>=.10)return height;
    const spanScale=halfSpan/FLOAT_HALF_SPAN;
    const localUp=inverseRotate(orientation,[0,1,0]);
    const tuck=extension*extension*(3-2*extension);
    for(const wheel of FLOAT_WHEELS){
      const angle=wheel.fold*tuck;
      const dy=wheel.radius-FLOAT_KEEL_DEPTH-FLOAT_WHEEL_EXTENSION-wheel.hingeY;
      const axleY=(wheel.hingeY+dy*Math.cos(angle)-wheel.axleOffsetZ*Math.sin(angle))*heightScale+offsetY;
      const axleZ=(wheel.hingeZ+dy*Math.sin(angle)+wheel.axleOffsetZ*Math.cos(angle))*lengthScale+offsetZ;
      const tireDepth=wheel.radius*Math.hypot(localUp[1]*heightScale,localUp[2]*lengthScale)+Math.abs(localUp[0])*wheel.width*spanScale/2;
      for(const side of [-1,1]){
        const [wheelX,wheelY,wheelZ]=rotateVector(orientation,[side*(halfSpan+wheel.outboard*spanScale),axleY,axleZ]);
        height=Math.max(height,gearSurfaceY(x+wheelX,z+wheelZ)+tireDepth-wheelY);
      }
    }
    return height;
  }
  get jetHandling(){return this._jetHandling;}
  setJetHandling(amount){
    if(!Number.isFinite(amount))throw new RangeError('Jet handling mix must be finite');
    const mix=clamp(amount,0,1),blend=(from,to)=>lerp(from,to,mix);
    this._jetHandling=mix;
    this._jetDynamics={
      mass:blend(this.cessnaMass,JET.mass),
      inertia:{
        x:blend(C150.inertia.x,JET.inertia.x),
        y:blend(C150.inertia.y,JET.inertia.y),
        z:blend(C150.inertia.z,JET.inertia.z),
      },
      elevatorLimit:blend(C150.elevatorLimit,JET.elevatorLimit),
      aileronLimit:blend(C150.aileronLimit,JET.aileronLimit),
      rudderLimit:blend(C150.rudderLimit,JET.rudderLimit),
      rotationKias:blend(24*KNOTS*JET_CESSNA_SPEED_FACTOR,JET.rotationKias),
    };
    if(this.state&&this.airframe==='jet')this._publish();
  }
  setAirframe(airframe){
    if(!supportsFloatplane(airframe)&&this.floatplane)this.fitFloatplane(false);
    if(airframe==='max8'&&this.airframe!=='max8'){
      this.state.stabilizerTrim=this.state.elevatorTrim;
      this.state.elevator-=this.state.stabilizerTrim;
      const setting=nearestFlapSetting(this.state.flapSetting);
      this.flapSystem.Reset(Math.abs(setting),Math.abs(this.state.onGround?setting:this.state.flaps));
      this.state.flapSetting=setting;
      this.state.flaps=-this.flapSystem.trailingEdgeAngle||0;
    }else if(this.airframe==='max8'&&airframe!=='max8'){
      this.state.elevator+=this.state.stabilizerTrim;
      this.state.stabilizerTrim=0;
    }
    const adjustGround=this.state.onGround&&[this.airframe,airframe].some(type=>type==='dc3'||type==='gooney'||!supportsFloatplane(type));
    if(airframe!==this.airframe)this.state.propReverse=0;
    this.airframe=airframe;
    if(adjustGround){
      const water=this.floatplane&&this.state.waterLevel!==null;
      const pitch=water?this.floatProfile.restPitch??Math.PI/180:airframe==='dc3'&&!this.floatplane?DC3.groundPitch:0;
      this._orientation=attitudeQuaternion(pitch,this.state.heading,0);
      this._rates=[0,0,0];
      this.state.y=water?this.state.waterLevel+this.waterClearance:this.groundContactY();
    }
    this._publish();
  }
  setGearPosition(position){this.state.gearPosition=clamp(position,0,1);}
  setJetGearPosition(position){this.setGearPosition(position);}
  fitFloatplane(enabled){
    if(enabled&&!supportsFloatplane(this.airframe))return;
    this.floatplane=enabled;
    const s=this.state,onLand=s.onGround&&s.waterLevel===null;
    if(!enabled&&s.onGround&&!onLand){
      this.placeAtRunway(AIRPORT,90);
      return;
    }
    if(enabled)s.floatGearPosition=s.floatGearTarget=onLand?0:1;
    if(onLand&&(this.airframe==='dc3'||this.airframe==='gooney')){
      this._orientation=attitudeQuaternion(enabled||this.airframe==='gooney'?0:DC3.groundPitch,s.heading,0);
      this._rates=[0,0,0];
      s.y=this.groundContactY();
      this._publish();
    }
  }
  toggleFloatWheels(){
    const s=this.state;
    if(!this.floatplane||s.onGround||s.mode!=='playing'||s.paused)return;
    s.floatGearTarget=1-s.floatGearTarget;
  }
  reset(){
    Object.assign(this.state,{mode:'ready',airTime:0,time:0,distance:0,maxRange:0,explored:false,checkpoints:0,landings:0});
    return this.placeAtRunway(AIRPORT,90);
  }
  placeAtRunway(airport,inset=25){
    if(this.airframe==='max8'&&airport===AIRPORT)airport=MAX8_CLOUDREST_RUNWAY;
    const [x,z]=runwayPoint(airport,0,airport.length/2-inset),heading=airport.heading??0;
    this.state.floatGearPosition=this.state.floatGearTarget=this.floatplane?0:1;
    const pitch=this.airframe==='dc3'&&!this.floatplane?DC3.groundPitch:0;
    return this.setState({gearPosition:0,phase:'takeoff',x,y:this.groundContactY(x,z,attitudeQuaternion(pitch,heading,0)),z,heading,pitch,bank:0,
      pitchTravel:0,rollTravel:0,speed:0,
      throttle:0,engineRPM:800,elevatorTrim:0,stabilizerTrim:0,elevator:0,aileron:0,rudder:0,alpha:0,beta:0,stalled:false,stallWarning:false,stallSpeed:23,
      onGround:true,wasAirborne:false,airborneTime:0,waterSteer:0,landingSpeed:0,landingSink:0,
      reason:'',landingFailure:'',valleyBoundaryAt:null,paused:false,flapSetting:0,flaps:0,
      speedbrake:0,speedbrakeTarget:0,propReverse:0,landingAirport:null,touchdown:null,waterImpact:null,waterLevel:null,waterSpeed:0});
  }
  setThrustMultiplier(multiplier=1){if(!Number.isFinite(multiplier)||multiplier<=0)throw new RangeError('Thrust multiplier must be positive');this.thrustMultiplier=multiplier;}
  setSpeedMultiplier(multiplier=1){if(!Number.isFinite(multiplier)||multiplier<=0)throw new RangeError('Speed multiplier must be positive');this.speedMultiplier=multiplier;if(this.state&&this._velocity)this._publish();}
  start(){this.state.mode='playing';}
  crash(reason,landingFailure=''){this.state.mode='crashed';this.state.reason=reason;this.state.landingFailure=landingFailure;}
  setWind(x=0,y=0,z=0){this.wind=typeof x==='object'?{x:x.x||0,y:x.y||0,z:x.z||0}:{x,y,z};}
  adjustFlaps(direction){
    const s=this.state;if(s.mode!=='playing'||s.paused)return;
    const index=flapPresets.indexOf(nearestFlapSetting(s.flapSetting));
    const next=flapPresets[clamp(index+Math.sign(direction),0,flapPresets.length-1)];
    const limit=this.airframe==='jet'?JET.flapLimit:Infinity;
    if(direction<=0||s.indicatedAirspeed*KNOTS<=limit){
      s.flapSetting=next;
      if(this.airframe==='max8')this.flapSystem.SetLeverPosition(Math.abs(next));
    }
  }
  // Explicit fixture/reposition API keeps velocity and attitude coherent after a teleport.
  setState(patch={}){
    const s=this.state;Object.assign(s,patch);const speedScale=s.onGround?1:this.speedMultiplier;
    if(this.airframe==='max8'&&('flaps' in patch||'flapSetting' in patch)){
      const setting=nearestFlapSetting(s.flapSetting);
      if('flaps' in patch)this.flapSystem.Reset(Math.abs(setting),Math.abs(patch.flaps));
      else this.flapSystem.SetLeverPosition(Math.abs(setting));
      s.flapSetting=setting;
      s.flaps=-this.flapSystem.trailingEdgeAngle||0;
    }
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
    const floatDrag=this.floatplane?this.floatProfile.dragCoefficient+this.floatProfile.wheelDragCoefficient*(1-s.floatGearPosition):0;
    const input={u:-local[2],v:local[0],w:-local[1],p:this._rates[0],q:this._rates[1],r:this._rates[2],
      elevator:s.elevator,aileron:s.aileron*.875,rudder:s.rudder,flaps:s.flaps,throttle:s.throttle,rpm:s.engineRPM,altitude:s.y,
      height:Math.max(0,s.y-((this.airframe==='dc3'?s.waterLevel:null)??terrainHeight(s.x,s.z))-
        (this.airframe==='dc3'?DC3.groundClearance:GROUND_CLEARANCE))+(this.airframe==='dc3'?1.7:1.6),thrustMultiplier:this.thrustMultiplier,
      gear:this.floatplane?1:s.gearPosition,speedbrake:s.speedbrake,time:s.time,parasiteDrag:floatDrag};
    if(this.airframe==='dc3')return evaluateDC3(input);
    if(this.airframe==='c130')return evaluateC130({...input,height:Math.max(0,s.y-terrainHeight(s.x,s.z)+.05)});
    if(this.airframe==='gooney')return evaluateGooney({...input,mass:this.mass,
      height:Math.max(0,s.y-(s.waterLevel??terrainHeight(s.x,s.z))+.05)});
    if(this.airframe==='max8'){
      // Use the combined pitch authority while keeping the two physical surfaces separate.
      return evaluateMax8({...input,highLift:this.flapSystem.GetAerodynamicDeltas(),elevator:clamp(s.elevator+s.stabilizerTrim,-MAX8.elevatorLimit,MAX8.elevatorLimit)});
    }
    if(this.airframe!=='jet')return evaluateAerodynamics({...input,mass:this.cessnaMass});
    const jet=evaluateJet({...input,mass:JET.mass});
    const mix=this.jetHandling;
    if(mix===1)return jet;
    // The Cessna contribution uses equivalent airspeed while the jet keeps its actual velocity.
    const cessna=evaluateAerodynamics({...input,
      u:input.u/JET_CESSNA_SPEED_FACTOR,v:input.v/JET_CESSNA_SPEED_FACTOR,w:input.w/JET_CESSNA_SPEED_FACTOR,
      mass:this.cessnaMass
    });
    const cessnaStallSpeed=cessna.stallSpeed*JET_CESSNA_SPEED_FACTOR;
    const blend=(from,to)=>lerp(from,to,mix),inertia=this._jetDynamics.inertia;
    // Average acceleration so the heavier jet does not dominate the midpoint.
    const force=(from,to)=>blend(from/this.cessnaMass,to/JET.mass)*this.mass;
    const moment=(axis,from,to)=>blend(from/C150.inertia[axis],to/JET.inertia[axis])*inertia[axis];
    return {...jet,
      fx:force(cessna.fx,jet.fx),fy:force(cessna.fy,jet.fy),fz:force(cessna.fz,jet.fz),
      l:moment('x',cessna.l,jet.l),m:moment('y',cessna.m,jet.m),n:moment('z',cessna.n,jet.n),
      lift:force(cessna.lift,jet.lift),drag:force(cessna.drag,jet.drag),
      prop:{thrust:force(cessna.prop.thrust,jet.prop.thrust)},
      CL:blend(cessna.CL,jet.CL),CD:blend(cessna.CD,jet.CD),Cm:blend(cessna.Cm,jet.Cm),
      separation:blend(cessna.separation,jet.separation),rollAuthority:blend(cessna.rollAuthority,jet.rollAuthority),
      groundEffect:blend(cessna.groundEffect,jet.groundEffect),
      inducedDragCoefficient:blend(cessna.inducedDragCoefficient,jet.inducedDragCoefficient),
      stallMargin:blend(cessna.stallMargin,jet.stallMargin),criticalAlpha:blend(cessna.criticalAlpha,jet.criticalAlpha),
      stallSpeed:1/Math.sqrt(blend(1/cessnaStallSpeed**2,1/jet.stallSpeed**2)),
      loadFactor:blend(cessna.lift/(this.cessnaMass*C150.gravity),jet.loadFactor),
    };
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
    s.aoaUnits=aero.aoaUnits??0;s.rotationKias=this.airframe==='jet'?this._jetDynamics.rotationKias:this.airframe==='dc3'?DC3.rotationKias:this.airframe==='max8'?MAX8.rotationKias:this.airframe==='c130'?C130.rotationKias:this.airframe==='gooney'?Math.round(GOONEY.rotationKias*Math.sqrt(this.mass/GOONEY.mass)):0;
    s.afterburner=this.airframe==='jet'&&this.jetHandling>0&&s.throttle>JET.afterburnerDetent;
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
  _wrapValleyZ(){
    const s=this.state,{minZ,maxZ}=VALLEY_BOUNDS;
    const z=s.z;
    if(!Number.isFinite(z)||(z>=minZ&&z<=maxZ))return 0;
    s.z=minZ+(((z-minZ)%VALLEY_LENGTH)+VALLEY_LENGTH)%VALLEY_LENGTH;
    s.valleyBoundaryAt=s.time;
    return s.z-z;
  }
  _stepWaterTaxi(dt, steer, pull) {
    const s = this.state;
    const river=s.landingAirport==='valley-river';
    const current=river?RIVER_CURRENT_SPEED:0;
    const speed=s.waterSpeed;
    const planing = s.phase === 'water-rollout';
    const target = Math.min(FLOAT_TAXI_SPEED, Math.max(0, s.throttle - .035) * 22);
    const jet=this.airframe==='jet',dc3=this.airframe==='dc3',gooney=this.airframe==='gooney';
    const waterDrag=jet?1.03+.068*speed:gooney?.90+.052*speed:dc3?.82+.046*speed:.64+.036*speed;
    const takingOff=!planing&&s.throttle>(jet ? .65 : .80)&&s.floatGearPosition>=.90&&!this.lakeChallenge;
    const rotationSpeed=jet||dc3||gooney?s.rotationKias/KNOTS:23;
    const rotate=takingOff&&speed>=rotationSpeed;
    const waterRun=takingOff&&!jet?(gooney?gooneyWaterTakeoff(s.phase,speed,pull,rotationSpeed)
      :dc3?dc3WaterTakeoff(s.phase,speed,pull,rotationSpeed):cessnaWaterTakeoff(s.phase,speed,pull)):null;
    if (waterRun) s.phase = waterRun.phase;
    else if (!planing) s.phase = 'water-taxi';
    let nextSpeed = planing ? Math.max(target, speed - waterDrag * dt) : smooth(speed, target, dt * 1.25);
    if(takingOff){
      const {fx,fz}=this._evaluate();
      const forward=(fx*Math.cos(s.pitch)+fz*Math.sin(s.pitch))/this.mass;
      const lift=(fx*Math.sin(s.pitch)-fz*Math.cos(s.pitch))/this.mass;
      const resistance=waterRun?.resistance ?? (.40+.48*Math.max(0,1-lift/C150.gravity)+.009*speed);
      nextSpeed=Math.max(0,speed+(forward-resistance)*dt);
      if((waterRun ? waterRun.rotating : rotate&&pull>0)&&lift>C150.gravity){
        s.onGround=false;
        s.phase='airborne';
        s.wasAirborne=true;
        s.y+=.025;
        s.waterLevel=s.waterImpact=null;
        s.waterSpeed=0;
        if(waterRun){
          this._velocity[0]+=Math.sin(s.heading)*(nextSpeed-speed);
          this._velocity[2]-=Math.cos(s.heading)*(nextSpeed-speed);
        }
        this._velocity[1]=Math.min(1.5,nextSpeed*Math.sin(s.pitch));
        return 0;
      }
    }
    const movingSpeed = nextSpeed < .025 && target === 0 ? 0 : nextSpeed;
    const turn = steer * .38 * Math.min(movingSpeed / 2, 1) / (1 + (movingSpeed / 10) ** 2);
    s.heading = wrap(s.heading + turn * dt);
    const {restPitch = Math.PI / 180} = this.floatProfile;
    const taxiPitch = lerp(Math.PI / 180, restPitch, floatRestBlend(movingSpeed));
    s.pitch = smooth(s.pitch, waterRun?.pitch ?? (rotate ? .035+.18*Math.max(0,pull) : planing ? .045 : taxiPitch), dt * 2.4);
    s.airborneTime = 0;
    s.waterSteer = steer;
    this._orientation = attitudeQuaternion(s.pitch, s.heading, 0);
    this._rates = [0, 0, turn];
    const currentX=river?riverX(s.z+current*dt)-riverX(s.z):0;
    s.waterSpeed=movingSpeed;
    this._velocity=[Math.sin(s.heading)*movingSpeed+currentX/dt,0,-Math.cos(s.heading)*movingSpeed+current];
    s.x+=this._velocity[0]*dt;
    s.z+=this._velocity[2]*dt;
    const zWrap=this._wrapValleyZ();
    s.y=smooth(s.y,s.waterLevel+(waterRun?.clearance ?? this.waterClearance),dt*3);
    if (planing && movingSpeed <= FLOAT_TAXI_SPEED) s.phase = 'water-taxi';
    const ground=terrainHeight(s.x,s.z);
    if(river?!riverWaterAt(s.x,s.z,ground,this.floatProfile.halfSpan):!floatWaterAt(s.x,s.z,ground)){
      this.crash(river?'You reached the riverbank. Steer toward open water.':'You reached the shore. Stay in the water and approach the dock from the lake.', 'water');
    }else if(!river){
      const obstruction = lakeObstructionAt(s.x, s.z);
      if (obstruction) this.crash('You hit the ' + obstruction + '. Leave the floats clear of the dock and hazards.', 'water');
    }
    return zWrap;
  }
  _touchDownOnWater(floor, surface) {
    const s = this.state;
    const river=surface==='valley-river';
    const level=river?RIVER_LEVEL:southdellLakeLevel;
    if(surface)s.waterImpact={x:s.x,z:s.z,level,heading:s.heading,sink:Math.abs(s.vy),speed:s.groundSpeed};
    const obstruction=surface==='southdell-lake'?lakeObstructionAt(s.x,s.z):undefined;
    const current=river?RIVER_CURRENT_SPEED:0;
    const currentX=river?riverX(s.z+current)-riverX(s.z):0;
    const track=Math.atan2(s.vx-currentX,-(s.vz-current));
    const speedLimit=this.airframe==='jet'||this.airframe==='dc3'||this.airframe==='c130'||this.airframe==='gooney'?s.stallSpeed*Math.sqrt(s.aero.sigma)*1.34:38;
    if (!surface) this.crash('The floats touched land. Use the clear water on Southdell Lake.', 'water');
    else if (s.floatGearPosition<.90) this.crash('The float wheels were down or in transit. Retract them before touching the water.', 'water');
    else if (obstruction) this.crash('You touched down on the ' + obstruction + '. Use the clear lane between the buoys.', 'water');
    else if (s.indicatedAirspeed > speedLimit) this.crash('Too fast for water contact. Slow down on final.', 'water');
    else if (Math.abs(s.bank) > .24 || s.pitch < -.055 || s.pitch > .23 || Math.abs(wrap(track - s.heading)) > .35) {
      this.crash('A float dug in. Flare gently, keep your wings level, and align with your track.', 'water');
    } else if (s.vy < -3.9) this.crash('You hit the water too hard. Use a shallower descent and flare.', 'water');
    else {
      s.landings++;
      s.landingAirport=surface;
      s.waterLevel=level;
      s.landingSpeed = s.speed;
      s.landingSink = Math.abs(s.vy);
      s.touchdown = { x: s.x, z: s.z, heading: s.heading, track, sink: s.landingSink,
        pitch: s.pitch, bank: s.bank, airspeed: s.indicatedAirspeed };
      s.onGround = true;
      s.airborneTime = 0;
      s.y = floor;
      s.phase = 'water-rollout';
      s.throttle = 0;
      s.waterSpeed=Math.hypot(s.vx-currentX,s.vz-current)/this.speedMultiplier;
      this._velocity=[Math.sin(s.heading)*s.waterSpeed+currentX,0,-Math.cos(s.heading)*s.waterSpeed+current];
      this._rates = [0, 0, 0];
      this._orientation = attitudeQuaternion(clamp(s.pitch, 0, .13), s.heading, 0);
      s.stalled = false;
    }
  }
  _step(dt,input){
    const s=this.state,pull=clamp(input.pitch||0,-1,1),steer=clamp(input.steer||0,-1,1),rudder=clamp(input.rudder||0,-1,1),brake=!!input.brake;
    const jet=this.airframe==='jet',dc3=this.airframe==='dc3',max8=this.airframe==='max8';
    const c130=this.airframe==='c130',gooney=this.airframe==='gooney';
    const airframe=jet?this._jetDynamics:dc3?DC3:max8?MAX8:c130?C130:gooney?GOONEY:C150;
    const retractable=jet||dc3||max8||c130||gooney;
    const power=input.power||0;
    s.time+=dt;s.throttle=clamp(s.throttle+power*dt*(dc3?.28:c130?.34:.42),0,1);
    const reverseAllowed=c130&&s.onGround&&s.phase==='rollout'&&s.throttle<.02;
    s.propReverse=reverseAllowed?smooth(s.propReverse,power<0?1:0,dt*3.4):0;
    if(max8){
      this.flapSystem.Update(dt,s.indicatedAirspeed*KNOTS);
      s.flaps=-this.flapSystem.trailingEdgeAngle||0;
      if(s.throttle>.72)s.speedbrakeTarget=0;
      s.speedbrake=smooth(s.speedbrake,s.speedbrakeTarget,dt*2.6);
    }else s.flaps=smooth(s.flaps,s.flapSetting,dt*(dc3?1.35:c130?1.1:2.5));
    s.elevatorTrim=clamp(s.elevatorTrim+(input.trim||0)*dt*.045,-12*Math.PI/180,12*Math.PI/180);
    if(max8)s.stabilizerTrim=smooth(s.stabilizerTrim,s.elevatorTrim,dt*12);
    const elevatorTarget=pull*airframe.elevatorLimit+(max8?0:s.elevatorTrim);
    s.elevator=smooth(s.elevator,clamp(elevatorTarget,-airframe.elevatorLimit,airframe.elevatorLimit),dt*(c130?6.8:12));
    s.aileron=smooth(s.aileron,steer*airframe.aileronLimit,dt*(c130?4.4:12));
    s.rudder=smooth(s.rudder,rudder*airframe.rudderLimit,dt*(c130?6:10));
    const speed=s.speed/(s.onGround?1:this.speedMultiplier);
    const propRPM=engineRPMTarget(s.throttle,speed/(jet?JET_CESSNA_SPEED_FACTOR:1));
    const jetRPM=800+1950*Math.min(1,s.throttle/JET.afterburnerDetent);
    const commandedRPM=jet?lerp(propRPM,jetRPM,this.jetHandling):dc3?dc3EngineRPM(s.throttle):max8?max8EngineRPM(s.throttle):c130?c130EngineRPM(s.throttle,s.propReverse):gooney?gooneyEngineRPM(s.throttle,speed):propRPM;
    s.engineRPM=smooth(s.engineRPM,commandedRPM,dt*(dc3?1.25:max8?1.1:c130||gooney?1.5:2));
    const oldX=s.x,oldZ=s.z;
    let zWrap=0;
    if(this.floatplane)s.floatGearPosition+=clamp(s.floatGearTarget-s.floatGearPosition,-dt/.9,dt/.9);
    if(s.onGround&&s.waterLevel!==null){
      if(this.floatplane)zWrap=this._stepWaterTaxi(dt,clamp(steer+rudder,-1,1),pull);
    }else if(s.onGround){
      s.airborneTime=0;
      const oldPitch=s.pitch,groundSpeed=Math.hypot(this._velocity[0],this._velocity[2]);
      // Ground contact holds the fuselage level during parking and taxi.
      // Only a takeoff-speed pull can unload the nose wheel and rotate.
      const rotationReady=retractable?s.indicatedAirspeed*KNOTS>=s.rotationKias:groundSpeed>=24;
      // Give partial stick enough rotation authority in the MAX 8 while keeping its pitch cap and rate limit.
      const rotationInput=clamp(pull/(max8?.60:1),0,1);
      const rotationPitch=rotationReady&&!brake?rotationInput*(jet?lerp(.22,.24,this.jetHandling):max8?.172:c130?.205:.22):0;
      const nosewheelRollout=(jet||max8||c130||gooney)&&s.phase==='rollout';
      const rolloutPitch=nosewheelRollout?clamp(s.pitch*Math.min(1,groundSpeed/45)+pull*.08,0,.18):0;
      const tailwheelPitch=this.floatplane?0:DC3.groundPitch*(1-clamp((groundSpeed-12)/19,0,1));
      const targetPitch=dc3?lerp(tailwheelPitch,.20,rotationReady&&!brake&&s.phase!=='rollout'?Math.max(0,pull):0)
        :nosewheelRollout?rolloutPitch:rotationPitch;
      s.pitch=max8&&!nosewheelRollout
        ?oldPitch+clamp(targetPitch-oldPitch,-MAX8.rotationRate*dt,MAX8.rotationRate*dt)
        :smooth(s.pitch,targetPitch,dt*(dc3||c130?1.6:nosewheelRollout?1:2.5));
      const steerAngle=c130
        ?clamp(steer+rudder*.28,-1,1)*lerp(.55,.18,clamp(groundSpeed/22,0,1))
        :clamp(steer+rudder,-1,1)*Math.PI/6;
      const requestedTurn=groundSpeed*Math.tan(steerAngle)/(dc3||max8||c130||gooney?airframe.wheelbase:2.1)/(1+Math.pow(groundSpeed/12,2));
      const turn=dc3||max8||c130||gooney?smooth(s.yawRate,requestedTurn,dt*2):requestedTurn;
      s.heading=wrap(s.heading+turn*dt);
      this._orientation=attitudeQuaternion(s.pitch,s.heading,0);this._rates=[0,(s.pitch-oldPitch)/dt,turn];
      const aero=this._evaluate(),force=rotateVector(this._orientation,[aero.fy,-aero.fz,-aero.fx]);
      const normal=Math.max(0,this.mass*C150.gravity-force[1]),surface=airportSurfaceAt(s.x,s.z,this.airframe);
      const groundResistance=surface?.surface==='dirt' ? .032 : surface ? .025 : .04;
      const rolling=Math.max(this.mass*C150.gravity*.006,normal*groundResistance);
      const braking=brake?(max8?Math.max(normal,.68*this.mass*C150.gravity)*.57:normal*(jet?lerp(.55,.85,this.jetHandling):.55)):0;
      const sinHeading=Math.sin(s.heading),cosHeading=Math.cos(s.heading);
      const along=force[0]*sinHeading-force[2]*cosHeading;
      const reverse=reverseAllowed?c130ReverseForce(groundSpeed,s.propReverse):0;
      let speed=Math.max(0,groundSpeed+(along-rolling-braking-reverse)/this.mass*dt);
      const grassEntrySpeed=s.phase==='taxi'?TAXI_GRASS_ENTRY_SPEED:RUNWAY_GRASS_ENTRY_SPEED;
      if(!surface&&groundSpeed<=grassEntrySpeed)speed=Math.min(speed,GRASS_TAXI_SPEED);
      s.x+=sinHeading*speed*dt;s.z-=cosHeading*speed*dt;
      zWrap=this._wrapValleyZ();
      s.y=this.groundContactY();
      // Check the surface under the new position, including when rejoining a taxiway.
      const nextSurface=airportSurfaceAt(s.x,s.z,this.airframe);
      const unsafeExcursion=!nextSurface&&speed>grassEntrySpeed;
      if(!nextSurface&&!unsafeExcursion)speed=Math.min(speed,GRASS_TAXI_SPEED);
      this._velocity=[sinHeading*speed,0,-cosHeading*speed];
      if(onTakeoffSurface(s.x,s.z,this.airframe,2)&&force[1]>this.mass*C150.gravity&&speed>12&&(!retractable||(rotationReady&&s.phase!=='rollout'))&&(!max8||s.pitch>=MAX8.liftoffPitch)){s.onGround=false;s.wasAirborne=true;s.phase='airborne';s.y+=.002;}
      else{
        if(unsafeExcursion)this.crash('Slow down before leaving the airport surface. Return to the runway for takeoff.');
        if(!nextSurface||s.landingAirport&&speed<8&&s.throttle<.5)s.phase='taxi';
        if(s.phase==='taxi'&&s.throttle>.5&&onTakeoffSurface(s.x,s.z,this.airframe))s.phase='takeoff';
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
      zWrap=this._wrapValleyZ();
      const ground=terrainHeight(s.x,s.z);
      const onLake=this.floatplane&&floatWaterAt(s.x,s.z,ground);
      const onRiver=this.floatplane&&!this.lakeChallenge&&riverWaterAt(s.x,s.z,ground,this.floatProfile.halfSpan);
      const surface=onLake?'southdell-lake':onRiver?'valley-river':null;
      const nominalFloor=ground+this.groundClearance;
      const dryFloor=(this.floatplane||dc3||max8||c130||gooney)&&s.y<nominalFloor+6&&!surface?this.groundContactY():nominalFloor;
      const floor=surface?(onLake?southdellLakeLevel:RIVER_LEVEL)+this.floatProfile.clearance:dryFloor;
      // The two ends can have different terrain elevations at the same X.
      if(zWrap)s.y=Math.max(s.y,floor+2);
      if(s.y<=floor&&(surface||this.lakeChallenge)){
        this._publish();
        this._touchDownOnWater(floor,surface);
      }else if(s.y<=floor){
        this._publish();const groundTrack=Math.atan2(s.vx,-s.vz),up=rotateVector(this._orientation,[0,1,0]);
        const linedUp=runway=>Math.abs(Math.sin(s.heading-(runway.heading??0)))<Math.sin(.38)
          &&Math.abs(Math.sin(groundTrack-(runway.heading??0)))<Math.sin(.4);
        const landingLimit=lerp(37*Math.sqrt(aero.sigma)*KNOTS*JET_CESSNA_SPEED_FACTOR,195,this.jetHandling);
        const tooFast=retractable?s.indicatedAirspeed*KNOTS>(max8||dc3||c130||gooney?airframe.landingLimitKias:landingLimit):s.speed>=37*this.speedMultiplier;
        const gearDown=this.floatplane?s.floatGearPosition<.10:!retractable||s.gearPosition<.10;
        const runways=runwaysFor(this.airframe);
        const runway=runways.find(candidate=>withinRunway(candidate,s.x,s.z,2));
        const aligned=runway&&Math.abs(s.beta)<.3&&runways.some(candidate=>withinRunway(candidate,s.x,s.z,2)&&linedUp(candidate));
        const wingsLevel=up[1]>.9&&Math.abs(s.bank)<.27,hardLanding=s.vy<=-4.8*this.speedMultiplier;
        if(!runway)this.crash('You touched down off the runway.','runway');
        else if(!gearDown)this.crash('The landing gear was still up or in transit.','gear');
        else if(tooFast)this.crash('You were too fast at touchdown.','speed');
        else if(!aligned)this.crash('The aircraft was not aligned with the runway at touchdown.','alignment');
        else if(max8&&s.pitch>MAX8.tailStrikePitch-1.5*Math.PI/180)this.crash('The MAX 8 struck its tail. Use a gentle flare.','attitude');
        else if(!wingsLevel)this.crash('The aircraft was tilted too far at touchdown.','attitude');
        else if(hardLanding)this.crash('You were descending too quickly at touchdown.','sink');
        else{
          s.landings++;s.landingAirport=runway.id;s.landingSpeed=s.speed;s.landingSink=Math.abs(s.vy);
          s.touchdown={x:s.x,z:s.z,heading:s.heading,sink:s.landingSink};s.onGround=true;s.airborneTime=0;s.y=floor;s.phase='rollout';s.throttle=0;
          if(max8)s.speedbrakeTarget=1;
          const speed=Math.hypot(s.vx,s.vz)/this.speedMultiplier;this._velocity=[Math.sin(s.heading)*speed,0,-Math.cos(s.heading)*speed];this._rates=[0,0,0];this._orientation=attitudeQuaternion(retractable?clamp(s.pitch,0,.18):0,s.heading,0);s.stalled=false;
        }
      }
    }
    s.distance+=Math.hypot(s.x-oldX,s.z-oldZ-zWrap);s.maxRange=Math.max(s.maxRange,Math.hypot(s.x-AIRPORT.x,s.z-AIRPORT.z));
    if(s.airTime>15&&s.maxRange>650)s.explored=true;
    this._publish();
    if(![s.x,s.y,s.z,...this._velocity,...this._rates,...this._orientation].every(Number.isFinite))this.crash('The flight state became unstable. Restart at the runway.');
    if(s.x<VALLEY_BOUNDS.minX||s.x>VALLEY_BOUNDS.maxX)this.crash(VALLEY_EDGE_MESSAGE);
  }
}
