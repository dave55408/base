import * as THREE from './vendor/three.module.js';
import {AIRCRAFT_PAINT_OPACITY} from './paint-finish.js';

export function paintIntakeWarning(geometry,material,side){
  const positions=geometry.attributes.position,uv=new Float32Array(positions.count*2);
  for(let i=0;i<positions.count;i++){
    const along=(positions.getZ(i)+2.48)/.45;
    uv[i*2]=side>0?1-along:along;
    uv[i*2+1]=(positions.getY(i)+.48)/.53;
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  if(typeof document==='undefined')return;

  const canvas=document.createElement('canvas');canvas.width=272;canvas.height=320;
  const context=canvas.getContext('2d'),red='#a91e24';
  const towardIntake=x=>side>0?x:canvas.width-x;
  context.fillStyle=red;
  context.beginPath();
  context.moveTo(towardIntake(12),143);
  context.lineTo(towardIntake(canvas.width),20);
  context.lineTo(towardIntake(canvas.width),55);
  context.lineTo(towardIntake(54),151);
  context.lineTo(towardIntake(canvas.width),242);
  context.lineTo(towardIntake(canvas.width),279);
  context.lineTo(towardIntake(12),160);
  context.closePath();
  context.fill();

  context.textBaseline='middle';
  context.save();
  context.translate(towardIntake(135),201);
  context.rotate(side*Math.atan2(102,218));
  context.fillStyle='#e5e1d5';
  context.textAlign='center';
  context.font='bold 28px "Arial Narrow", Arial, sans-serif';
  context.fillText('INTAKE',0,0);
  context.restore();

  context.fillStyle=red;
  context.font='bold 23px "Arial Narrow", Arial, sans-serif';
  context.textAlign=side>0?'right':'left';
  const dangerEdge=225,dangerCenterY=149;
  context.fillText('DANGER',towardIntake(dangerEdge),dangerCenterY);
  context.beginPath();
  context.moveTo(towardIntake(dangerEdge+8),dangerCenterY-7);
  context.lineTo(towardIntake(dangerEdge+22),dangerCenterY);
  context.lineTo(towardIntake(dangerEdge+8),dangerCenterY+7);
  context.closePath();
  context.fill();

  const warning=new THREE.CanvasTexture(canvas);
  warning.name='Intake danger chevron';
  warning.colorSpace=THREE.SRGBColorSpace;
  warning.anisotropy=8;
  material.map=warning;
  material.onBeforeCompile=shader=>{
    // Mix the painted warning over the already patterned base color.
    shader.uniforms.intakePaintOpacity={value:AIRCRAFT_PAINT_OPACITY};
    shader.fragmentShader='uniform float intakePaintOpacity;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>','')
      .replace('#include <color_fragment>',`#include <color_fragment>
      vec4 intakeWarning=texture2D(map,vMapUv);
      diffuseColor.rgb=mix(diffuseColor.rgb,intakeWarning.rgb,intakeWarning.a*intakePaintOpacity);
    `);
  };
}
