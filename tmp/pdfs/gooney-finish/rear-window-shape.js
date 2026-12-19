import {bodyPoint} from './aircraft-proportions.js';

export const FRONT_SIDE_WINDOW_PROFILE=[
  [-.795,.615,1.115],[-.75,.60,1.145],[-.68,.60,1.156],
  [.025,.60,1.156],[.052,.611,1.145],[.07,.629,1.122],
];

export const WINDSHIELD_SILL={z:-1.70,height:.51,sweep:.765,exponent:7.25,rounding:.065};

export const WINDSHIELD_COLUMNS=64;

const [doorGlassZ,doorGlassBottom,doorGlassTop]=FRONT_SIDE_WINDOW_PROFILE[0];
const sillEndZ=WINDSHIELD_SILL.z+WINDSHIELD_SILL.sweep;
const header={z:-.93,height:1.14,sweep:.075,cornerStart:.84};
const headerEndZ=header.z+header.sweep;
function heightAtDoorLevel(z,doorHeight){
  const base=bodyPoint([0,0,z])[1],scale=bodyPoint([0,1,z])[1]-base;
  return (bodyPoint([0,doorHeight,doorGlassZ])[1]-base)/scale;
}
const sillEndHeight=heightAtDoorLevel(sillEndZ,doorGlassBottom);
const headerEndHeight=heightAtDoorLevel(headerEndZ,doorGlassTop);

export function windshieldHeader(lateral){
  // Hold a straight header across the crown and turn it down at the pillars.
  const t=Math.max(0,(lateral-header.cornerStart)/(1-header.cornerStart));
  const corner=t*t*(3-2*t);
  return {z:header.z+header.sweep*corner,height:header.height+(headerEndHeight-header.height)*corner,corner};
}

export function windshieldSillHeight(z){
  const {z:start,height,sweep}=WINDSHIELD_SILL;
  const t=Math.min(1,Math.max(0,(z-start)/sweep));
  return height+(sillEndHeight-height)*t*t*(3-2*t);
}

export function windshieldSillZ(lateral){
  const {z,sweep,exponent,rounding}=WINDSHIELD_SILL;
  return z+sweep*((1-rounding)*lateral**exponent+rounding*lateral*lateral);
}

// Move the aft pane forward while preserving its curved outline in finished coordinates.
const front=.34,back=.79,bottom=bodyPoint([0,.648,front])[1],top=bodyPoint([0,1.039,front])[1]+.077;
export const REAR_WINDOW_PROFILE=Array.from({length:41},(_,i)=>{
  const t=i/40,originalZ=front+(back-front)*t,z=originalZ-.06,corner=Math.max(0,(originalZ-.665)/.125);
  const lower=bottom+.105*t+.052*(1-Math.sqrt(Math.max(0,1-corner*corner))),upper=top-.073*t;
  const y0=bodyPoint([0,0,z])[1],scale=bodyPoint([0,1,z])[1]-y0;
  return [z,(lower-y0)/scale,(upper-y0)/scale];
});

export const WINDSHIELD_SILL_GLSL=`
float windshieldSillHeight(float z){
  return mix(${WINDSHIELD_SILL.height},${sillEndHeight.toFixed(7)},smoothstep(${WINDSHIELD_SILL.z},${sillEndZ.toFixed(6)},z));
}
float windshieldSillZ(vec3 p){
  float height=max(p.y-windshieldSillHeight(p.z),.0001);
  float lateral=atan(abs(p.x),height)/1.570796327;
  float sweep=mix(pow(lateral,${WINDSHIELD_SILL.exponent}),lateral*lateral,${WINDSHIELD_SILL.rounding});
  return ${WINDSHIELD_SILL.z}+${WINDSHIELD_SILL.sweep}*sweep;
}
`;
// Invert the swept header by finding its corner parameter at the source Z.
export function windshieldOpeningShader(edgeInset=.005){
  const inset=edgeInset.toFixed(3),sillInset=(edgeInset+.001).toFixed(3);
  return `
  if(z>windshieldSillZ(p)+(${inset}) && z<${headerEndZ.toFixed(6)}-(${inset}) && p.y>windshieldSillHeight(z)+(${sillInset})){
    float cutZ=z+(${inset});
    float rearT=clamp((p.y-${sillEndHeight.toFixed(7)})/(${headerEndHeight.toFixed(7)}-${sillEndHeight.toFixed(7)}),0.0,1.0);
    float rearZ=mix(${sillEndZ.toFixed(6)},${headerEndZ.toFixed(6)},rearT);
    if(cutZ<rearZ){
      if(cutZ<=${header.z})return true;
      float corner=(cutZ-(${header.z}))/${header.sweep};
      float lo=0.0,hi=1.0;
      for(int i=0;i<8;i++){
        float t=(lo+hi)*.5;
        if(t*t*(3.0-2.0*t)<corner)lo=t;
        else hi=t;
      }
      float lateral=mix(${header.cornerStart},1.0,(lo+hi)*.5);
      float height=mix(${header.height},${headerEndHeight.toFixed(7)},corner);
      if(atan(abs(p.x),max(p.y-height,.0001))>lateral*1.570796327)return true;
    }
  }
`;
}
export const WINDSHIELD_SHADER=windshieldOpeningShader();

// Keep the interior cutouts fitted to the exterior side glass.
function sideWindowShader(profile){
  const n=x=>x.toFixed(7),steps=profile.length-1;
  return '  if(z>'+n(profile[0][0])+' && z<'+n(profile.at(-1)[0])+') {\n    float bottom;float top;\n'
    +profile.slice(0,-1).map((a,i)=>{
      const b=profile[i+1],condition=i===steps-1?'else':(i?'else ':'')+'if(z<'+n(b[0])+')';
      return '    '+condition+'{float t=(z-('+n(a[0])+'))/'+n(b[0]-a[0])
        +';bottom=mix('+n(a[1])+','+n(b[1])+',t);top=mix('+n(a[2])+','+n(b[2])+',t);}';
    }).join('\n')+'\n    if(p.y>bottom && p.y<top)return true;\n  }\n';
}
export const SIDE_WINDOW_SHADER=sideWindowShader(FRONT_SIDE_WINDOW_PROFILE)+sideWindowShader(REAR_WINDOW_PROFILE);
