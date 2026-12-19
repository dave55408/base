import * as THREE from './vendor/three.module.js';

// The plan and side polygons trace the large color fields in the supplied splinter
// drawings, with their outlines fitted to the simulator's single-fin airframe.
const palette={gray:'#a5afb6',white:'#e5ecef',blue:'#36718e'};
const upper={
  white:[
    [[-4.85,1.45],[-4.22,.91],[-3.5,.72],[-2.9,.19],[-1.52,-.61],[-1.08,-.58],[-1.17,.33],[-2.05,.77],[-2.66,.84],[-3.14,1.12],[-3.72,1.16],[-4.32,1.72]],
    [[-4.7,2.12],[-3.65,1.62],[-3.06,1.79],[-2.64,2.36],[-3.94,2.7]],
    [[-.46,3.8],[.28,3.25],[.71,2.09],[1.15,.70],[.77,-.7],[.40,-1.14],[-.02,-.18],[-.02,.83],[-.19,1.87]],
    [[3.62,.55],[4.55,1.1],[4.96,1.53],[4.97,1.79],[4.23,1.68],[3.57,1.41],[3.12,1.08]],
    [[-.88,-4.81],[-.15,-4.4],[-.29,-3.19],[-.22,-2.58],[-.92,-2.31],[-1.1,-3.12]],
    [[-2.47,4.46],[-1.72,4.48],[-.83,3.87],[-1.06,4.71],[-2.37,5.07]],
    [[.77,4.08],[2.45,4.69],[2.46,5.02],[1.30,4.73],[.69,4.44]]
  ],
  blue:[
    [[-.72,-3.11],[.81,-2.83],[.97,-2.23],[.49,-1.39],[-.42,-1.21],[-.93,-.67],[-.96,-1.41],[-.35,-1.85]],
    [[-1.31,-1.5],[-.7,-.77],[-.81,.24],[-.56,1.69],[-.89,2.38],[-1.43,1.36],[-2.17,.67],[-3.17,1.37],[-4.37,1.62],[-3.51,.68],[-2.55,.44],[-2.2,.13]],
    [[-4.86,1.49],[-4.32,1.23],[-3.8,1.51],[-4.12,1.94],[-4.77,2.14]],
    [[.82,.78],[1.08,-.55],[1.68,-.35],[2.4,.52],[2.07,.89],[1.78,.48],[1.48,1.08]],
    [[1.53,1.64],[2.2,1.42],[2.39,.5],[1.86,.61]],
    [[3.12,.78],[3.63,.19],[4.88,1.19],[4.95,1.43],[4.17,1.39],[3.74,1.07]],
    [[3.86,1.62],[4.9,1.87],[4.98,2.35],[4.28,2.45]],
    [[-.73,2.73],[.47,3.58],[.57,4.52],[-.36,4.08]],
    [[-2.47,5.05],[-1.10,4.58],[-.62,5.12],[-2.48,5.57]],
    [[1.18,3.89],[2.50,4.34],[2.49,4.72],[1.53,4.43],[2.39,5.15],[2.45,5.54],[.82,4.66]]
  ]
};
const lower={
  white:[
    [[-.88,-4.19],[-.28,-3.83],[.08,-2.76],[-.33,-2.31],[-.84,-2.38],[-1.04,-3.14]],
    [[-1.49,-.45],[-.7,.28],[-.65,1.07],[-1.32,1.61],[-2.01,1.38],[-2.32,.57]],
    [[-4.62,1.08],[-3.91,1.21],[-3.63,1.5],[-3.99,1.82],[-4.85,1.85]],
    [[4.8,1.37],[4.31,1.03],[3.95,.79],[3.63,1.01],[4.08,1.48],[4.73,1.72]],
    [[1.02,.13],[1.83,.54],[2.69,1.21],[2.28,1.51],[1.5,1.65],[.9,2.2],[.36,2.58],[.64,1.43]],
    [[-.34,2.76],[.75,2.62],[1.25,3.53],[.56,4.48],[-.19,4.27],[-.45,3.45]],
    [[-2.38,4.34],[-1.03,4.11],[-.74,4.44],[-1.48,4.77],[-2.48,4.84]],
    [[1.03,4.58],[1.79,4.81],[2.42,4.63],[2.42,5.27],[1.89,5.25]]
  ],
  blue:[
    [[-.27,-3.12],[.25,-2.81],[.91,-2.24],[.91,-1.44],[.43,-1.83],[-.21,-1.96],[-.58,-2.47]],
    [[-.84,-1.37],[-1.41,-1.04],[-1.66,-.46],[-1.42,.21],[-.99,.53],[-.54,1.33],[-.48,2.57],[-1.14,2.39],[-1.57,1.32],[-2.12,.61],[-2.38,-.24],[-1.97,-.45],[-1.6,-.91]],
    [[-3.12,.44],[-3.82,.75],[-4.5,1.17],[-4.08,1.3],[-3.42,1.23],[-3.02,1.47],[-4.26,1.82],[-4.87,1.79],[-4.86,2.44],[-3.24,2.21],[-2.95,1.72]],
    [[.95,-1.04],[1.56,-.73],[1.61,.09],[2.17,.26],[2.72,.10],[2.8,.62],[2.29,1.04],[1.81,.69],[1.88,1.31],[1.38,1.62],[.87,.91],[.57,.38]],
    [[3.27,.48],[3.82,.82],[3.41,1.04],[3.74,1.35],[4.48,1.2],[4.95,1.51],[4.93,1.94],[4.28,1.87],[3.81,1.56],[3.58,1.68],[3.25,1.16]],
    [[4.45,1.94],[4.86,1.68],[4.97,2.24],[4.36,2.45]],
    [[-.69,2.16],[.52,1.97],[1.04,2.49],[.37,3.14],[-.39,2.82]],
    [[-2.35,4.62],[-.74,4.86],[-1.68,5.25],[-2.45,5.29]],
    [[.72,4.40],[1.73,4.43],[2.52,4.88],[2.41,5.19],[1.63,4.83],[.68,4.87]]
  ]
};
const profile={
  white:[
    [[-3.65,-1.65],[-3.55,.45],[-1.67,.46],[-2.32,-.11],[-2.54,-1.35]],
    [[1.55,-1.58],[2.49,-.69],[2.83,-.82],[2.76,-1.63]],
    [[3.35,-1.61],[3.44,-.40],[4.04,-.44],[4.08,-1.61]],
    [[3.08,1.84],[4.97,2.24],[5.05,2.65],[4.33,2.59],[3.55,2.35]],
    [[4.05,1.52],[4.74,1.76],[5.35,2.07],[5.45,.61],[4.44,.74]]
  ],
  blue:[
    [[-2.65,-1.55],[-2.72,-.43],[-1.66,.46],[-.66,.32],[.31,.14],[.14,-.04],[.67,-.17],[.35,-.42],[.55,-1.5]],
    [[2.43,-1.57],[2.33,-.56],[2.72,-.42],[3.54,-.37],[3.43,-.69],[3.36,-1.57]],
    [[2.48,1.44],[3.04,1.65],[4.81,1.93],[4.60,1.48],[3.40,1.30]]
  ]
};

function makeColorMap(name,design,minX,maxX,minY,maxY){
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=832;
  const context=canvas.getContext('2d');
  context.fillStyle=palette.gray;
  context.fillRect(0,0,canvas.width,canvas.height);
  context.setTransform(canvas.width/(maxX-minX),0,0,canvas.height/(maxY-minY),
    -minX*canvas.width/(maxX-minX),-minY*canvas.height/(maxY-minY));
  for(const [color,polygons] of Object.entries(design)){
    context.fillStyle=palette[color];
    for(const polygon of polygons){
      context.beginPath();
      polygon.forEach(([x,y],i)=>i?context.lineTo(x,y):context.moveTo(x,y));
      context.closePath();
      context.fill();
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.name=name;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  return map;
}

export function makeJetFloatCamouflage(){
  if(typeof document==='undefined')return null;
  return makeColorMap('Jet pontoon sky camouflage',{
    white:[
      [[-3.54,-1.82],[-2.41,-1.82],[-2.88,-2.07],[-2.09,-2.11],[-2.46,-2.39],[-3.38,-2.32]],
      [[.32,-1.84],[1.48,-1.83],[.91,-2.11],[1.69,-2.20],[1.30,-2.47],[.07,-2.35]],
    ],
    blue:[
      [[-1.97,-1.83],[-.77,-1.84],[-.30,-2.02],[-.86,-2.17],[-.40,-2.51],[-1.25,-2.49],[-1.56,-2.11]],
      [[2.25,-1.84],[3.02,-1.86],[3.02,-2.48],[1.94,-2.55],[2.29,-2.30],[1.86,-2.23]],
    ],
  },-3.62,2.99,-2.82,-1.83);
}

export function applyJetCamouflage(group,materials,finPaint){
  if(typeof document==='undefined')return;
  const top=makeColorMap('Upper sky camouflage',upper,-5,5,-7.4,5.6);
  const bottom=makeColorMap('Lower sky camouflage',lower,-5,5,-7.4,5.6);
  const side=makeColorMap('Side sky camouflage',profile,-7.4,5.6,-2,3);

  // Project in aircraft space so paint runs across the separate body and wing meshes.
  group.updateMatrixWorld(true);
  const toAircraft=group.matrixWorld.clone().invert();
  const transform=new THREE.Matrix4(),point=new THREE.Vector3();
  group.traverse(part=>{
    if(!part.isMesh||![part.material].flat().some(material=>materials.has(material)))return;
    const positions=part.geometry.attributes.position,coordinates=new Float32Array(positions.count*3);
    transform.multiplyMatrices(toAircraft,part.matrixWorld);
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(transform).toArray(coordinates,i*3);
    }
    part.geometry.setAttribute('jetCamoPosition',new THREE.BufferAttribute(coordinates,3));
  });

  for(const material of materials){
    const compile=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>cacheKey+'|jet-camouflage';
    material.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      shader.uniforms.jetCamoTop={value:top};shader.uniforms.jetCamoBottom={value:bottom};shader.uniforms.jetCamoSide={value:side};
      // Side projection runs across the narrow leading edge of the vertical tail.
      shader.uniforms.jetCamoPlanMix={value:material===finPaint?0:1};
      shader.vertexShader='attribute vec3 jetCamoPosition; varying vec3 jetCamoPoint;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\njetCamoPoint=jetCamoPosition;');
      shader.fragmentShader='uniform sampler2D jetCamoTop,jetCamoBottom,jetCamoSide; uniform float jetCamoPlanMix; varying vec3 jetCamoPoint;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 camoNormal=normalize(cross(dFdx(jetCamoPoint),dFdy(jetCamoPoint)));
        camoNormal*=gl_FrontFacing?1.:-1.;
        vec2 camoPlanUv=vec2((jetCamoPoint.x+5.)/10.,1.-(jetCamoPoint.z+7.4)/13.);
        vec2 camoSideUv=vec2((jetCamoPoint.z+7.4)/13.,1.-(jetCamoPoint.y+2.)/5.);
        vec3 planColor=mix(texture2D(jetCamoBottom,camoPlanUv).rgb,texture2D(jetCamoTop,camoPlanUv).rgb,step(0.,camoNormal.y));
        vec3 sideColor=texture2D(jetCamoSide,camoSideUv).rgb;
        diffuseColor.rgb=mix(sideColor,planColor,jetCamoPlanMix*smoothstep(.28,.62,abs(camoNormal.y)));
      `);
    };
  }
}
