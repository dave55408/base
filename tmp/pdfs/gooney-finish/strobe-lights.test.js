import test from 'node:test';
import * as THREE from './vendor/three.module.js';
import assert from 'node:assert/strict';
import {makeAircraft} from './world.js';
import {strobeFlashOn,createStrobePulse} from './strobe-lights.js';
test('strobe timing is two rapid flashes then 1.35 seconds dark',()=>{
  for(const time of [.01,.02,.14,.15,1.52,1.65])assert(strobeFlashOn(time),String(time));
  for(const time of [.04,.10,.17,.5,1,1.35,1.50])assert(!strobeFlashOn(time),String(time));
});
test('each aircraft has synchronized wingtip strobes and a half-recessed rear fuselage strobe',()=>{
  for(const livery of ['classic','silver-red','jet']){
    const a=makeAircraft({livery}),white=a.group.getObjectByName('Steady white tail light'),tail=a.strobes[2].lens;
    assert.equal(a.strobes.length,3);assert.equal(tail.parent,a.group);assert.equal(tail.position.x,0);
    if(livery==='jet')assert(Math.abs(tail.position.z-4.63)<1e-8);
    else{
      assert(white.position.y<tail.position.y);
      assert(Math.abs(tail.position.z-white.position.z-.13)<1e-8);
      assert(tail.position.distanceTo(white.position)>.10,'the two lenses have separate mounts');
    }
    const hull=a.group.getObjectByName('Tapered fuselage')||a.group.getObjectByName('Jet fuselage');a.group.updateMatrixWorld(true);const hit=new THREE.Raycaster(new THREE.Vector3(0,-5,tail.position.z),new THREE.Vector3(0,1,0)).intersectObject(hull,false)[0];assert(Math.abs(hit.point.y-tail.position.y)<1e-6,'sphere center on underside gives 50% recession');
    assert(a.strobes[0].lens.position.x<0&&a.strobes[1].lens.position.x>0);for(let i=0;i<2;i++){const nav=a.lights.navigation[i].lens.position,strobe=a.strobes[i].lens.position;assert(strobe.y<nav.y);assert.equal(strobe.z,nav.z);assert(Math.abs(Math.abs(strobe.x)-(livery==='jet'?4.7:6.24))<1e-5);}
    const assertStrobeAppearance=flashing=>{
      for(const {lens,glow} of a.strobes){
        assert.equal(lens.material.color.getHex(),flashing?0xffffff:0x171b20);
        assert.equal(glow.visible,flashing);
      }
    };
    assertStrobeAppearance(false);
    a.setStrobes(true);a.updateLights(.01);assertStrobeAppearance(true);
    a.updateLights(.04);assertStrobeAppearance(false);
    a.updateLights(.11);assertStrobeAppearance(true);
    a.updateLights(.03);assertStrobeAppearance(false);
    a.updateLights(1.35);assertStrobeAppearance(true);
    a.setStrobes(false);assertStrobeAppearance(false);
    a.updateLights(1);assertStrobeAppearance(false);assert(a.lights.navigation.every(n=>n.light.intensity===.08));
  }
});


test('both strobe bursts get a frame even when frame time exceeds flash duration',()=>{
 for(const dt of [1/60,1/30,.1,.25]){
  const pulse=createStrobePulse();pulse.setEnabled(true);let last=false,bursts=0,dark=false;
  for(let i=0;i<Math.ceil(2/dt);i++){pulse.update(dt);if(pulse.on&&!last){bursts++;if(bursts===2)assert(dark);}if(!pulse.on&&bursts===1)dark=true;last=pulse.on;}
  assert(bursts>=2,'both bursts render at '+dt+' seconds per frame');pulse.setEnabled(false);assert(!pulse.on);
 }
});
