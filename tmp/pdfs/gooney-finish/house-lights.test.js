import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {createHouseLights} from './house-lights.js';
import {randomGenerator} from './world.js';
test('a selection of houses gets warm windows on front and airport-facing walls in dim scenery',()=>{
 const lights=createHouseLights(new THREE.Scene(),randomGenerator(86753));
 for(let index=0;index<40;index++)lights.addHouse({x:index*50,z:500,w:20,d:24,h:12});
 const panes=lights.group.children.filter(o=>o.name==='Warm lit house window');assert(panes.length>40&&panes.length<240);assert(panes.every(p=>p.material.color.getHex()===0xffcf82));
 const houseCounts=Array.from({length:40},()=>[0,0]);
 for(const pane of panes)houseCounts[Math.round(pane.position.x/50)][pane.rotation.y===Math.PI?0:1]++;
 const totals=houseCounts.map(([front,side])=>front+side);
 assert(totals.includes(0)&&totals.includes(1)&&totals.includes(6));
 assert(totals.some((total,index)=>total>0&&totals[index+1]>0));
 assert(houseCounts.some(([front,side])=>front!==side));
 for(const mode of ['night','sunrise','sunset','rose-dawn']){lights.setMode(mode);assert(lights.group.visible);}
 for(const mode of ['original','spring','valley']){lights.setMode(mode);assert(!lights.group.visible);}
});
