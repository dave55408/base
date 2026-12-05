import {bodyPoint} from './aircraft-proportions.js';

// Define the silhouette in the reshaped aircraft's space, so the rear corner
// stays rounded and the lower edge level despite the cabin's taper.
const front=.28,back=.78,bottom=bodyPoint([0,.53,front])[1],top=bodyPoint([0,1.04,front])[1];
export const REAR_WINDOW_PROFILE=Array.from({length:41},(_,i)=>{
  const t=i/40,z=front+(back-front)*t,corner=Math.max(0,(z-.64)/.14);
  const lower=bottom+.12*(1-Math.sqrt(Math.max(0,1-corner*corner))),upper=top-.06*t;
  const y0=bodyPoint([0,0,z])[1],scale=bodyPoint([0,1,z])[1]-y0;
  return [z,(lower-y0)/scale,(upper-y0)/scale];
});

// The interior cutout uses the very same profile as the exterior glass.
const n=x=>x.toFixed(7);
export const REAR_WINDOW_SHADER=`  if(z>${n(front)} && z<${n(back)}){\n    float bottom;float top;\n`+
  REAR_WINDOW_PROFILE.slice(0,-1).map((a,i)=>{
    const b=REAR_WINDOW_PROFILE[i+1],condition=i===39?'else':`${i?'else ':''}if(z<${n(b[0])})`;
    return `    ${condition}{float t=(z-${n(a[0])})/${n(b[0]-a[0])};bottom=mix(${n(a[1])},${n(b[1])},t);top=mix(${n(a[2])},${n(b[2])},t);}`;
  }).join('\n')+`\n    if(p.y>bottom && p.y<top)return true;\n  }\n`;
