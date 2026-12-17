import * as THREE from './vendor/three.module.js';
import {bodyPoint} from './aircraft-proportions.js';
import {FRONT_SIDE_WINDOW_PROFILE,windshieldOpeningShader,WINDSHIELD_SILL_GLSL} from './rear-window-shape.js';

// Final airframe heights keep the painted sweep independent of the cabin warp.
const doorStripe=[-.55,-.616,.066];
const doorStripeBottom=doorStripe[1]-doorStripe[2];
const cabinStripeTop=-.555,cabinStripeBottom=-.675;
const cabinStripeWidth=cabinStripeTop-cabinStripeBottom;
const rearLevel=[(cabinStripeTop+cabinStripeBottom)/2,cabinStripeWidth/2];
const rearStart=.19;
const sweep=[[-2.72,-.655,0],[-2.40,-.655,.075],[-1.85,-.660,.090],[-.95,-.65,.10],doorStripe,
  [.14,...rearLevel],[rearStart,...rearLevel],
].map(point=>new THREE.Vector3(...point));

// Trace the two edges separately from the cabin to the pointed tail end.
// Each station is [finished Z, upper paint edge, lower paint edge] in meters.
const rearEdges=[
  [bodyPoint([0,0,rearStart])[2],rearLevel[0]+rearLevel[1],rearLevel[0]-rearLevel[1]],
  [-.37,cabinStripeTop,cabinStripeBottom],[0,-.555,-.673],[.34,-.555,-.668],[.80,-.552,-.658],
  [1.13,-.543,-.645],[1.45,-.533,-.614],[1.76,-.509,-.579],[2.11,-.471,-.527],
  [2.47,-.415,-.466],[2.80,-.362,-.394],[2.99,-.316,-.344],
  [bodyPoint([0,0,3.18])[2],-.25,-.25],
].map(point=>new THREE.Vector3(...point));

// Use monotone cubic tangents to smooth the traced edges without overshooting them.
const rearSlopes=rearEdges.slice(1).map((point,i)=>{
  const previous=rearEdges[i],length=point.x-previous.x;
  return new THREE.Vector2((point.y-previous.y)/length,(point.z-previous.z)/length);
});
function edgeTangent(incoming,outgoing){
  return incoming*outgoing>0?2*incoming*outgoing/(incoming+outgoing):0;
}
const rearTangents=rearEdges.map((_,i)=>{
  if(i===0)return new THREE.Vector2();
  const previous=rearSlopes[i-1],next=rearSlopes[i]??previous;
  return new THREE.Vector2(edgeTangent(previous.x,next.x),edgeTangent(previous.y,next.y));
});

// The bare-metal line runs level, with an aft taper and an upturned nose end.
const insetHeight=-.60;
const inset=[[-2.80,insetHeight+.261,0],[-2.85,insetHeight+.191,.009],[-2.985,insetHeight,.013],
  [-.20,insetHeight,.010],[.20,insetHeight,0]];

// Match the cabin paint's diagonal to the inclination of the gray nose cutback.
const sillToPaint=([z,y])=>new THREE.Vector2(z,bodyPoint([0,y,z])[1]-.008);
const doorWindowPaint=FRONT_SIDE_WINDOW_PROFILE.map(sillToPaint);
const doorCorner=doorWindowPaint.at(-1);
const noseCutbackSlope=(inset[1][1]-inset[2][1])/(inset[1][0]-inset[2][0]);
const [cornerZ,joinZ]=[doorCorner.x,rearStart].map(z=>bodyPoint([0,0,z])[2]);
const transitionRun=(doorCorner.y-cabinStripeTop)/noseCutbackSlope;
const transitionEnd=THREE.MathUtils.lerp(doorCorner.x,rearStart,transitionRun/(joinZ-cornerZ));
const doorPaintEdge=[
  sillToPaint([-.955,FRONT_SIDE_WINDOW_PROFILE[0][1]]),
  ...doorWindowPaint,
  new THREE.Vector2(transitionEnd,cabinStripeTop),
];

const insetPoints=inset.map(([z,y])=>new THREE.Vector2(z,y));
const insetNormals=insetPoints.slice(1).map((point,i)=>{
  const tangent=point.clone().sub(insetPoints[i]).normalize();
  return new THREE.Vector2(-tangent.y,tangent.x);
});
const insetSections=inset.map(([z,y,width],i)=>{
  const before=insetNormals[Math.max(0,i-1)],after=insetNormals[Math.min(i,insetNormals.length-1)];
  const miter=before.clone().add(after).normalize();
  miter.multiplyScalar(width/miter.dot(after));
  return new THREE.Vector4(z,y,miter.x,miter.y);
});

const insetOutline=[
  ...insetSections.map(p=>new THREE.Vector2(p.x-p.z,p.y-p.w)),
  ...insetSections.slice(1,-1).reverse().map(p=>new THREE.Vector2(p.x+p.z,p.y+p.w)),
];

const insetMask=`
varying vec2 paintProfile;
uniform vec2 insetOutline[${insetOutline.length}];
float insetDistance(vec2 p){
  bool inside=false;
  float distanceSquared=1e6;
  vec2 a=insetOutline[${insetOutline.length-1}];
  for(int i=0;i<${insetOutline.length};i++){
    vec2 b=insetOutline[i],edge=b-a,delta=p-a;
    vec2 nearest=delta-edge*clamp(dot(delta,edge)/dot(edge,edge),0.0,1.0);
    distanceSquared=min(distanceSquared,dot(nearest,nearest));
    if((a.y>p.y)!=(b.y>p.y) && p.x<a.x+edge.x*(p.y-a.y)/edge.y)inside=!inside;
    a=b;
  }
  return (inside?-1.0:1.0)*sqrt(distanceSquared);
}
`;



const stripeMask=`
uniform vec3 sweep[${sweep.length}];
uniform vec2 doorPaintEdge[${doorPaintEdge.length}];
uniform vec3 rearEdges[${rearEdges.length}];
uniform vec2 rearTangents[${rearTangents.length}];
float stripeTop(float z,float top){
  if(z<doorPaintEdge[0].x || z>doorPaintEdge[${doorPaintEdge.length-1}].x)return top;
  for(int i=1;i<${doorPaintEdge.length};i++){
    vec2 a=doorPaintEdge[i-1],b=doorPaintEdge[i];
    if(z<=b.x)return max(top,mix(a.y,b.y,(z-a.x)/(b.x-a.x)));
  }
  return top;
}
float rearStripeDistance(vec2 profile){
  float end=rearEdges[${rearEdges.length-1}].x;
  float sampleZ=min(profile.x,end);
  for(int i=1;i<${rearEdges.length};i++){
    vec3 a=rearEdges[i-1],b=rearEdges[i];
    if(sampleZ<=b.x){
      float span=b.x-a.x,t=(sampleZ-a.x)/span,t2=t*t;
      vec2 edges=mix(a.yz,b.yz,t2*(3.0-2.0*t))
        +span*t*(1.0-t)*(rearTangents[i-1]*(1.0-t)-rearTangents[i]*t);
      float bottom=max(edges.y,edges.x-${cabinStripeWidth.toFixed(3)});
      return min(min(edges.x-profile.y,profile.y-bottom),end-profile.x);
    }
  }
  return -1.0;
}
float stripeDistance(float z,vec2 profile){
  if(profile.x>=rearEdges[0].x)return rearStripeDistance(profile);
  float start=sweep[0].x,end=sweep[${sweep.length-1}].x;
  float sampleZ=clamp(z,start,end);
  for(int i=1;i<${sweep.length};i++){
    vec3 a=sweep[i-1],b=sweep[i];
    if(sampleZ<=b.x){
      vec2 band=mix(a.yz,b.yz,(sampleZ-a.x)/(b.x-a.x));
      float y=profile.y;
      float top=stripeTop(sampleZ,band.x+band.y),bottom=band.x-band.y;
      return min(min(top-y,y-bottom),z-start);
    }
  }
  return -1.0;
}
`;

export function addRedCowling(group,fuselage,red){
  const geometry=fuselage.geometry.clone();
  geometry.setAttribute('paintSourcePosition',geometry.attributes.position.clone());
  // A single fitted paint layer joins the hood and side band without overlapping faces.
  const material=red.clone();material.side=THREE.FrontSide;
  material.userData.paintEdgeBlend=true;material.transparent=true;
  material.polygonOffset=true;material.polygonOffsetFactor=-2;material.polygonOffsetUnits=-2;
  const paint=new THREE.Mesh(geometry,material);paint.name='Red painted hood';paint.userData.noShadow=true;paint.renderOrder=-1;
  material.onBeforeCompile=shader=>{
    shader.uniforms.insetOutline={value:insetOutline};
    shader.uniforms.sweep={value:sweep};
    shader.uniforms.doorPaintEdge={value:doorPaintEdge};
    shader.uniforms.rearEdges={value:rearEdges};
    shader.uniforms.rearTangents={value:rearTangents};
    shader.uniforms.paintOrigin={value:new THREE.Vector2(paint.position.z,paint.position.y)};
    shader.vertexShader='attribute vec3 paintSourcePosition; varying vec3 cowlingPosition; varying vec2 paintProfile; uniform vec2 paintOrigin;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npaintProfile=position.zy+paintOrigin; cowlingPosition=paintSourcePosition;');
    shader.fragmentShader='varying vec3 cowlingPosition;\n'+insetMask+stripeMask+WINDSHIELD_SILL_GLSL+`
bool windshieldOpening(vec3 p){
  float z=p.z;
${windshieldOpeningShader(-.008)}
  return false;
}
`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
      if(windshieldOpening(cowlingPosition))discard;
      float lowerEdge=mix(-.320,${doorStripeBottom.toFixed(3)},smoothstep(-3.4,-3.13,paintProfile.x));
      float aboveEdge=paintProfile.y-lowerEdge;
      // Bias the cutout under the painted flange, keeping the raised hood skin away from the glass.
      float hood=min(windshieldSillZ(cowlingPosition)+.006-cowlingPosition.z,aboveEdge);
      float red=max(hood,stripeDistance(cowlingPosition.z,paintProfile));
      float doorEdge=max(cowlingPosition.z-(${doorStripe[0]}),aboveEdge);
      float distanceToEdge=min(min(red,doorEdge),insetDistance(paintProfile));
      float feather=max(fwidth(distanceToEdge),1e-6);
      diffuseColor.a*=smoothstep(-feather,feather,distanceToEdge);
      if(diffuseColor.a==0.0)discard;
    `);
  };
  material.customProgramCacheKey=()=> 'red-cowling-and-stripe-v23';
  group.add(paint);
}

