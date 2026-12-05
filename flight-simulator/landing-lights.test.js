import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {makeAircraft} from './world.js';
test('both Cessnas have two wing landing lights and one nose light aimed onto the runway ahead',()=>{
  for(const livery of ['classic','silver-red']){
    const a=makeAircraft({livery});assert.equal(a.landingLights.length,3);assert.equal(a.landingLightRig.visible,false);
    a.setLandingLights(false,true);assert.equal(a.landingLightRig.visible,false);assert(a.landingLights.every(lamp=>lamp.glow.visible&&lamp.lens.material.emissiveIntensity===.75));
    a.setLandingLights(false);assert(a.landingLights.every(lamp=>!lamp.glow.visible&&lamp.lens.material.emissiveIntensity===0));
    a.group.position.set(-300,22.3,1000);a.syncLandingLights();a.setLandingLights(true);a.landingLightRig.updateMatrixWorld(true);
    for(const {light,lens,glow,fixture,direction} of a.landingLights){
      assert(light.isSpotLight);assert.equal(light.intensity,light.name.startsWith('Nose')?5500:4500);assert(direction.y<0&&direction.z<0);assert.equal(lens.material.emissiveIntensity,.75);assert.equal(glow.material.opacity,.2);
      const source=light.getWorldPosition(new THREE.Vector3()),target=light.target.getWorldPosition(new THREE.Vector3()),ray=target.sub(source).normalize();
      const distance=(20.24-source.y)/ray.y,hit=source.clone().addScaledVector(ray,distance);assert(distance>5&&distance<50);assert(hit.z<990&&hit.z>950);
      const originalSource=fixture.getWorldPosition(new THREE.Vector3()).addScaledVector(direction,.035);
      const originalHit=originalSource.clone().addScaledVector(direction,(20.24-originalSource.y)/direction.y);
      assert(hit.distanceTo(originalHit.add(new THREE.Vector3(0,0,-.3048)))<1e-6);
    }
    assert.equal(a.landingLights.filter(l=>Math.abs(l.fixture.position.x)===3.5).length,2);
    a.group.visible=false;assert(a.landingLightRig.visible,'beams remain visible when the cockpit camera hides the exterior');
    a.group.rotation.y=Math.PI/2;a.syncLandingLights();a.landingLightRig.updateMatrixWorld(true);
    const l=a.landingLights[0].light,heading=l.target.getWorldPosition(new THREE.Vector3()).sub(l.getWorldPosition(new THREE.Vector3())).normalize();assert(heading.x<-.9&&heading.y<0);
  }
});
test('jet has mirrored underwing lamps and a centerline nose lamp with separate beam switching',()=>{
  const jet=makeAircraft({livery:'jet'});
  const [left,right,nose]=jet.landingLights;
  const lp=left.fixture.position,rp=right.fixture.position,np=nose.fixture.position;
  assert(lp.x<0&&rp.x>0);
  assert.deepEqual(lp.toArray(),[-rp.x,rp.y,rp.z]);
  assert.equal(left.light.intensity,right.light.intensity);
  assert(left.direction.equals(right.direction));
  assert.equal(np.x,0);
  assert(np.y<lp.y&&np.z<lp.z);
  assert.equal(jet.landingLightRig.visible,false);
  jet.setLandingLights(false,true);
  assert(jet.landingLights.every(lamp=>lamp.glow.visible));
  assert.equal(jet.landingLightRig.visible,false);
  jet.setLandingLights(true);
  assert(jet.landingLightRig.visible);
  assert(jet.landingLights.every(lamp=>lamp.light.isSpotLight&&lamp.direction.y<0&&lamp.direction.z<0));
});


