import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {createHangarLighting} from './hangar-lights.js';
test('each hangar has two inside doorway floods aimed down and outside, plus a wider taxiway pole flood',()=>{
 const scene=new THREE.Scene(),hangars=Array.from({length:3},(_,i)=>{const h=new THREE.Group();h.name='Hangar '+i;h.position.set(i*300,20,0);if(i===2)h.rotation.y=Math.PI;scene.add(h);return h;});
 const lights=createHangarLighting(scene,hangars);assert.equal(lights.lamps.length,8);assert.equal(lights.poles.length,2);
 for(const hangar of hangars){const lamps=lights.lamps.filter(l=>l.light.parent===hangar);assert.equal(lamps.length,2);for(const {light}of lamps){assert(light.isSpotLight);assert.equal(light.intensity,2800);assert(Math.abs(light.target.position.z)>Math.abs(light.position.z));assert(light.position.x<24.3);assert(Math.abs(light.position.z)<12);assert(light.target.position.y<light.position.y);assert(light.target.position.x>light.position.x);}}
 const pole=lights.lamps.find(l=>l.light.parent===lights.pole).light;assert.equal(pole.intensity,10000);assert.equal(pole.parent,lights.pole);assert.equal(lights.pole.position.z,861);assert(861>806&&861<874);assert(Math.abs(861-900)<Math.abs(861-780));assert.equal(lights.pole.children.find(o=>o.geometry?.type==='CylinderGeometry').geometry.parameters.height,25.3);assert.equal(pole.target.position.x,55);assert.equal(pole.target.position.z,-42);assert(pole.angle>lights.lamps[0].light.angle);assert(pole.intensity>lights.lamps[0].light.intensity);
 for(const mode of ['night','sunset','sunrise','rose-dawn']){lights.setMode(mode);assert(lights.lamps.every(l=>l.light.visible&&l.glow.visible));}
 scene.updateMatrixWorld(true);const remote=lights.lamps.find(l=>l.light.parent===lights.ridgeviewPole).light;assert(remote);assert.equal(remote.intensity,10000);const source=remote.getWorldPosition(new THREE.Vector3()),target=remote.target.getWorldPosition(new THREE.Vector3());assert(target.x<source.x&&target.y<source.y);assert.equal(lights.ridgeviewPole.position.y,28.2);
 lights.setMode('original');assert(lights.lamps.every(l=>!l.light.visible&&!l.glow.visible));
});



