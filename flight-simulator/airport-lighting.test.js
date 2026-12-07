import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {AIRPORT,AIRPORTS} from './flight.js';
import {createAirportLighting,papiWhiteCount} from './airport-lighting.js';

test('both airports have paired white edges, blue taxiways, four-light PAPIs and civil beacons',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);
  assert.equal(lights.ends.length,4);assert.equal(lights.papis.length,4);assert.equal(lights.beacons.length,2);
  for(const a of AIRPORTS){
    const row=lights.batches.find(b=>b.name===a.name+' white runway edges'),p=row.geometry.attributes.position;
    assert(p.count>=36);
    for(let i=0;i<p.count;i+=2){assert.equal(p.getZ(i),p.getZ(i+1));assert(Math.abs((p.getX(i)+p.getX(i+1))/2-a.x)<.001);}
    assert(lights.batches.find(b=>b.name===a.name+' blue taxiway edges').geometry.attributes.position.count>20);
  }
  assert(lights.papis.every(p=>p.boxes.length===4));
  for(const beacon of lights.beacons){
    assert.equal(beacon.white.scale.x,18);
    assert.equal(beacon.green.scale.x,18);
    assert(beacon.white.material.color.r>1&&beacon.green.material.color.g>1);
  }
});
test('taxiway markers and their fixtures stay outside hangar footprints',()=>{
  const floor=new THREE.Box3(new THREE.Vector3(-500,20,AIRPORT.z+202),new THREE.Vector3(-450,20.4,AIRPORT.z+258));
  const inside=(x,z)=>x>=floor.min.x&&x<=floor.max.x&&z>=floor.min.z&&z<=floor.max.z;
  const bluePositions=lighting=>lighting.batches.find(batch=>batch.name==='Cloudrest Airfield blue taxiway edges').geometry.attributes.position;
  const before=bluePositions(createAirportLighting(new THREE.Scene(),AIRPORTS));
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS,[floor]),after=bluePositions(lights);
  assert(after.count>0&&after.count<before.count);
  for(let i=0;i<after.count;i++)assert(!inside(after.getX(i),after.getZ(i)));
  const fixtures=lights.root.getObjectByName('Airport light fixtures');
  const matrix=new THREE.Matrix4(),position=new THREE.Vector3();
  for(let i=0;i<fixtures.count;i++){
    fixtures.getMatrixAt(i,matrix);
    position.setFromMatrixPosition(matrix);
    assert(!inside(position.x,position.z));
  }
});
test('airport illumination is enabled only for Sunrise, Sunset and Night',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);
  for(const mode of ['original','valley','spring','rose-dawn']){lights.setMode(mode);assert.equal(lights.enabled,false);}
  for(const mode of ['sunrise','sunset','night']){lights.setMode(mode);assert.equal(lights.enabled,true);}
  lights.setMode('original');assert.equal(lights.enabled,false);
});
test('thresholds show green on approach and red inside the runway at either end',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);lights.setMode('night');
  for(const a of AIRPORTS)for(const end of [-1,1]){
    const z=a.z+end*a.length/2,row=lights.ends.find(r=>r.threshold===z&&r.end===end);
    lights.update(0,new THREE.Vector3(a.x,a.elevation+50,z+end*600));assert(row.greenRow.visible);assert(!row.redRow.visible);
    lights.update(0,new THREE.Vector3(a.x,a.elevation+1,a.z));assert(!row.greenRow.visible);assert(row.redRow.visible);
  }
});
test('PAPI transitions from four red through two white/two red to four white on both approaches',()=>{
  assert.deepEqual([2,2.7,3,3.3,4].map(papiWhiteCount),[0,1,2,3,4]);
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);lights.setMode('night');
  for(const p of lights.papis)for(const [angle,count] of [[2,0],[3,2],[4,4]]){
    lights.update(0,new THREE.Vector3(p.airport.x,p.y+1000*Math.tan(angle*Math.PI/180),p.z+p.end*1000));
    assert.equal(p.whiteCount,count);assert(p.boxes.every(b=>b.visible));
    assert.equal(p.boxes.filter(b=>b.material.color.getHex()===0xfff4df).length,count);
  }
});
test('beacon rotates and alternates directional white and green flashes',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);lights.setMode('night');const b=lights.beacons[0],view=b.head.position.clone().add(new THREE.Vector3(100,0,0));
  lights.update(0,view);assert.equal(b.white.material.opacity,1);assert.equal(b.green.material.opacity,0);
  lights.update(2,view);assert(b.green.material.opacity>.99);assert.equal(b.white.material.opacity,0);
  lights.setMode('original');const angle=b.head.rotation.y;lights.update(1,view);assert.equal(b.head.rotation.y,angle);
});
