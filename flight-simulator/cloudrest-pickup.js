import * as THREE from './vendor/three.module.js';
import { CLOUDREST_FIELD_Z } from './flight.js';
import { cloudrestAirportAccess, cloudrestStreets } from './cloudrest-valley-plus.js';
import { makeHomePickup } from './delivery-trucks.js';

const laneOffset = 2.2;
const cruiseSpeed = 9.4;
const cornerSpeed = 7.0;
const brakingDistance = 13;
const recoveryDistance = 5;
const stopDuration = 3;

export function buildCloudrestPickupPath(parking) {
  const [west, middleWest, middleEast, east] = cloudrestStreets.northSouth;
  const [first, second, third, fourth, fifth] = cloudrestStreets.eastWest.map(offset => CLOUDREST_FIELD_Z + offset);
  const {x: lotX, y, z: lotZ} = parking.position;
  const accessX = lotX + cloudrestAirportAccess.parkingOffsetX;
  const junctionZ = cloudrestAirportAccess.crossStreetZ;
  const lotTurn = [accessX, lotZ];
  const stops = [
    [west,first], [middleEast,first], [middleEast,second], // A, B, C
    [east,second], [east,junctionZ], [accessX,junctionZ], lotTurn, // D via the airport junction
    [accessX,junctionZ], [east,junctionZ], [east,fourth],
    [middleEast,fourth], [middleWest,fourth], [middleWest,fifth], // E, F, G
    [west,fifth], [west,third], [middleWest,third],              // H, I, J
    [middleWest,second], [west,second],                         // K, L
  ];
  const roadHeight = y + .006;
  const point = (x,z) => new THREE.Vector3(x,roadHeight,z);
  const drivingPoints = [];
  const right = ([x,z],[targetX,targetZ]) => {
    const length = Math.hypot(targetX-x,targetZ-z);
    return [-(targetZ-z)/length,(targetX-x)/length];
  };
  for (const [index, stop] of stops.entries()) {
    if(stop===lotTurn){
      // Loop west through the aisle south of the stalls, then leave by the same driveway.
      const radius = 4.5, turnX = lotX - 8, turnZ = lotZ + 3;
      drivingPoints.push(point(accessX + laneOffset, turnZ - radius));
      for(let step=0;step<=12;step++){
        const angle = -Math.PI / 2 - Math.PI * step / 12;
        drivingPoints.push(point(turnX + radius * Math.cos(angle), turnZ + radius * Math.sin(angle)));
      }
      drivingPoints.push(point(accessX - laneOffset, turnZ + radius));
      continue;
    }
    const previous=stops[(index+stops.length-1)%stops.length],following=stops[(index+1)%stops.length];
    const [ax,az]=right(previous,stop),[bx,bz]=right(stop,following);
    const scale=ax===bx&&az===bz ? .5 : 1;
    drivingPoints.push(point(stop[0]+(ax+bx)*laneOffset*scale,stop[1]+(az+bz)*laneOffset*scale));
  }
  const corners = drivingPoints.map((corner,index)=>{
    const previous=drivingPoints[(index+drivingPoints.length-1)%drivingPoints.length];
    const next=drivingPoints[(index+1)%drivingPoints.length];
    const incoming=corner.clone().sub(previous),outgoing=next.clone().sub(corner);
    const trim=Math.min(4.2,incoming.length()*.42,outgoing.length()*.42);
    incoming.normalize();outgoing.normalize();
    if(incoming.dot(outgoing)>.9999)return {corner,entry:corner,exit:corner};
    return {corner,entry:corner.clone().addScaledVector(incoming,-trim),exit:corner.clone().addScaledVector(outgoing,trim)};
  });
  const route=new THREE.CurvePath();
  for(const [index,current] of corners.entries()){
    const next=corners[(index+1)%corners.length];
    route.add(new THREE.LineCurve3(current.exit,next.entry));
    if(next.entry!==next.exit)route.add(new THREE.QuadraticBezierCurve3(next.entry,next.corner,next.exit));
  }
  return route;
}

export function createCloudrestPickup(parking) {
  const truck=makeHomePickup();
  truck.name='Cloudrest red pickup';
  const route=buildCloudrestPickupPath(parking),length=route.getLength();
  const curveEnds=route.getCurveLengths();
  // The east sign faces traffic returning west from the airport. Stop with
  // the front of the truck short of the sign, before starting the turn.
  const stopX=cloudrestStreets.northSouth.at(-1)+cloudrestAirportAccess.eastStopOffsetX+3;
  const stopZ=cloudrestAirportAccess.crossStreetZ-laneOffset;
  const stopIndex=route.curves.findIndex(curve=>curve.isLineCurve3&&
    Math.abs(curve.v1.z-stopZ)<.01&&Math.abs(curve.v2.z-stopZ)<.01&&
    curve.v1.x>stopX&&curve.v2.x<stopX);
  const stopCurve=route.curves[stopIndex];
  const stopDistance=(curveEnds[stopIndex-1]??0)+stopCurve.v1.x-stopX;
  const turns=[];
  for(const [index,curve] of route.curves.entries()){
    if(!curve.isQuadraticBezierCurve3)continue;
    const angle=curve.getTangent(0).angleTo(curve.getTangent(1));
    const start=curveEnds[index-1]??0;
    turns.push({start,length:curveEnds[index]-start,
      speed:THREE.MathUtils.lerp(cruiseSpeed,cornerSpeed,THREE.MathUtils.smoothstep(angle,.08,Math.PI/2))});
  }
  const ahead=new THREE.Vector3(),behind=new THREE.Vector3();
  let distance=0,speed=0,stopRemaining=0;
  function sample(offset,point) {
    return route.getPoint(((distance+offset+length)%length)/length,point);
  }
  function position() {
    sample(0,truck.position);
    sample(1,ahead);sample(-1,behind);
    truck.rotation.y=Math.atan2(behind.x-ahead.x,behind.z-ahead.z);
  }
  position();
  function update(dt) {
    if(dt<=0)return;
    if(stopRemaining>0){
      const paused=Math.min(dt,stopRemaining);
      stopRemaining-=paused;
      dt-=paused;
      if(dt<=0)return;
    }
    const distanceToStop=(stopDistance-distance+length)%length;
    let target=cruiseSpeed;
    for(const turn of turns){
      const afterStart=(distance-turn.start+length)%length;
      const progress=afterStart>length-brakingDistance?afterStart-length:afterStart;
      const slowdown=1-THREE.MathUtils.smoothstep(
        progress<0?-progress/brakingDistance:(progress-turn.length)/recoveryDistance,0,1);
      target=Math.min(target,THREE.MathUtils.lerp(cruiseSpeed,turn.speed,slowdown));
    }
    if(distanceToStop>0&&distanceToStop<brakingDistance){
      target=Math.min(target,Math.max(.8,cruiseSpeed*distanceToStop/brakingDistance));
    }
    speed=THREE.MathUtils.damp(speed,target,3.2,dt);
    if(distanceToStop>0&&speed*dt>=distanceToStop){
      distance=stopDistance;
      stopRemaining=stopDuration-(dt-distanceToStop/speed);
      speed=0;
    }else{
      distance=(distance+speed*dt)%length;
    }
    position();
  }
  return {truck,update};
}
