import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {AIRPORT,AIRPORTS,SOUTH_STRIP,CLOUDREST_FIELD_Z,CLOUDREST_CROSS_RUNWAY,CLOUDREST_TAXIWAYS,cloudrestTaxiwayAt,withinRunway} from './flight.js';
import {createAirportLighting,PAPI_THRESHOLD_INSET,papiWhiteCount} from './airport-lighting.js';

test('both airports have paired white edges, blue taxiways, four-light PAPIs and civil beacons',()=>{
  const lights=createAirportLighting(new THREE.Scene(),[...AIRPORTS,SOUTH_STRIP]);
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
  const floor=new THREE.Box3(new THREE.Vector3(-500,20,CLOUDREST_FIELD_Z+202),new THREE.Vector3(-450,20.4,CLOUDREST_FIELD_Z+258));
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
test('Cloudrest lights Runway 18/36 and its taxiways while leaving Runway 05/23 unlit',()=>{
  const cross=CLOUDREST_CROSS_RUNWAY,lights=createAirportLighting(new THREE.Scene(),[...AIRPORTS,cross]);
  lights.setMode('night');
  assert.equal(lights.beacons.length,2);
  assert.equal(lights.ends.filter(row=>row.airport===AIRPORT).length,2);
  assert.equal(lights.papis.filter(papi=>papi.airport===AIRPORT).length,2);
  assert(!lights.ends.some(row=>row.airport===cross));
  assert(!lights.papis.some(papi=>papi.airport===cross));
  assert(!lights.batches.some(batch=>batch.name.startsWith(cross.name)));
  const taxi=lights.batches.find(batch=>batch.name===AIRPORT.name+' blue taxiway edges').geometry.attributes.position;
  assert(taxi.count>20);
  for(let i=0;i<taxi.count;i++){
    const x=taxi.getX(i),z=taxi.getZ(i);
    assert(x<AIRPORT.x);
    assert(!withinRunway(cross,x,z));
  }
});
test('edge, taxiway and beacon lighting is enabled only for Sunrise, Sunset and Night',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);
  for(const mode of ['original','valley','spring','rose-dawn']){lights.setMode(mode);assert.equal(lights.enabled,false);}
  for(const mode of ['sunrise','sunset','night']){lights.setMode(mode);assert.equal(lights.enabled,true);}
  lights.setMode('original');assert.equal(lights.enabled,false);
});
test('Cloudrest PAPI rows clear the crossing pavement and the taxiways',()=>{
  const scene=new THREE.Scene(),lights=createAirportLighting(scene,[...AIRPORTS,CLOUDREST_CROSS_RUNWAY]);
  const housings=scene.getObjectByName('Airport light fixtures'),matrix=new THREE.Matrix4();
  const fixtures=[];
  for(let i=0;i<housings.count;i++){
    housings.getMatrixAt(i,matrix);
    fixtures.push(new THREE.Vector3().setFromMatrixPosition(matrix));
  }
  for(const row of lights.papis.filter(papi=>papi.airport===AIRPORT)){
    assert.equal(row.boxes.length,4);
    assert.equal(row.z,row.threshold-row.end*PAPI_THRESHOLD_INSET);
    for(const {position} of row.boxes){
      assert.equal(position.z,row.z);
      assert(!withinRunway(CLOUDREST_CROSS_RUNWAY,position.x,position.z,-2));
      assert(!cloudrestTaxiwayAt(position.x,position.z,1));
      assert(fixtures.some(fixture=>Math.hypot(fixture.x-position.x,fixture.y-position.y+.12,fixture.z-position.z)<.001));
    }
  }
});
test('the south end of the main taxiway has two inset white lights and no east corner fixture',()=>{
  const scene=new THREE.Scene(),lights=createAirportLighting(scene,[...AIRPORTS,CLOUDREST_CROSS_RUNWAY]);
  const newLights=lights.batches.find(batch=>batch.name===AIRPORT.name+' south taxiway white inset lights');
  const pair=newLights.geometry.attributes.position;
  assert.equal(pair.count,2);
  assert.equal(newLights.material.color.getHex(),0xfff4df);
  const {width,points:[,[taxiX,northZ],[,southZ]]}=CLOUDREST_TAXIWAYS[0];
  const length=southZ-northZ;
  assert(Math.abs(pair.getX(0)-(taxiX-width*.225))<.01);
  assert(Math.abs(pair.getX(1)-(taxiX+width*.225))<.01);
  assert(Math.abs(pair.getZ(0)-(southZ-length/Math.ceil(length/18)))<.01);
  assert.equal(pair.getZ(0),pair.getZ(1));
  const inset=scene.getObjectByName('Taxiway inset light fixtures');
  assert.equal(inset.count,2);
  const housings=scene.getObjectByName('Airport light fixtures'),matrix=new THREE.Matrix4();
  for(let i=0;i<housings.count;i++){
    housings.getMatrixAt(i,matrix);
    const [x,,z]=matrix.elements.slice(12,15);
    assert(Math.abs(x-(taxiX+width/2+1.2))>.01||Math.abs(z-southZ)>.01);
  }
});
test('thresholds show green on approach and red inside the runway at either end',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);lights.setMode('night');
  for(const a of AIRPORTS)for(const end of [-1,1]){
    const z=a.z+end*a.length/2,row=lights.ends.find(r=>r.threshold===z&&r.end===end);
    lights.update(0,new THREE.Vector3(a.x,a.elevation+50,z+end*600));assert(row.greenRow.visible);assert(!row.redRow.visible);
    lights.update(0,new THREE.Vector3(a.x,a.elevation+1,a.z));assert(!row.greenRow.visible);assert(row.redRow.visible);
  }
});
test('PAPI shows all five indications from outboard to inboard in daylight and at night',()=>{
  assert.deepEqual([2,2.7,3,3.3,4].map(papiWhiteCount),[0,1,2,3,4]);
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);
  for(const mode of ['original','night']){
    lights.setMode(mode);
    for(const p of lights.papis){
      assert(p.boxes.every((box,i)=>box.position.z===p.z&&
        -p.end*(box.position.x-p.airport.x)>p.airport.width/2&&
        (i===0||Math.abs(p.boxes[i-1].position.x-p.airport.x)>Math.abs(box.position.x-p.airport.x))
      ));
      for(const [angle,pattern] of [[2,'RRRR'],[2.7,'WRRR'],[3,'WWRR'],[3.3,'WWWR'],[4,'WWWW']]){
        lights.update(0,new THREE.Vector3(p.airport.x,p.y+1000*Math.tan(angle*Math.PI/180),p.z+p.end*1000));
        assert(p.boxes.every(box=>box.visible&&box.parent.visible));
        assert.equal(p.boxes.map(box=>box.material.color.getHex()===0xfff4df?'W':'R').join(''),pattern);
      }
      lights.update(0,new THREE.Vector3(p.airport.x+350,p.y+50,p.z+p.end*1000));
      assert(p.boxes.every(box=>!box.visible));
      lights.update(0,new THREE.Vector3(p.airport.x,p.y+50,p.threshold-p.end*100));
      assert(p.boxes.every(box=>!box.visible));
    }
  }
});
test('beacon rotates and alternates directional white and green flashes',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS);lights.setMode('night');const b=lights.beacons[0],view=b.head.position.clone().add(new THREE.Vector3(100,0,0));
  lights.update(0,view);assert.equal(b.white.material.opacity,1);assert.equal(b.green.material.opacity,0);
  lights.update(2,view);assert(b.green.material.opacity>.99);assert.equal(b.white.material.opacity,0);
  lights.setMode('original');const angle=b.head.rotation.y;lights.update(1,view);assert.equal(b.head.rotation.y,angle);
});
test('an elevated chase camera does not change the PAPI indication',()=>{
  const lights=createAirportLighting(new THREE.Scene(),AIRPORTS),p=lights.papis[0];
  const eye=new THREE.Vector3(p.airport.x,p.y+350*Math.tan(Math.PI/60),p.z+p.end*350);
  const chase=eye.clone().add(new THREE.Vector3(0,8,p.end*30));
  lights.update(0,chase);
  assert.equal(p.whiteCount,4);
  lights.update(0,chase,eye);
  assert.equal(p.whiteCount,2);
  assert(p.boxes.every(box=>box.visible));
  eye.y-=8;
  lights.update(0,chase,eye);
  assert.equal(p.whiteCount,0);
});
