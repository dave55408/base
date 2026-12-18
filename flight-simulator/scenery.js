import * as THREE from './vendor/three.module.js';
import {SCENERY_THUMBNAILS} from './scenery-thumbnails.js';
import {createAlpineFlowers} from './alpine-flowers.js';
import {addCessnaSceneryLighting} from './paint-finish.js';
import {AIRPORT,VALLEY_WIDTH_SCALE} from './flight.js';
import {createValleyHorizonTerrain} from './valley-horizon-terrain.js';
import {addValleyGrassDetail,bakeValleyPlusTerrain,makeValleyGrassTexture} from './valley-plus.js';

const AIRFRAME_DAYLIGHT_CONTRAST=new Map([['original',.26],['valley',.20],['valley-plus',.20],['spring',.20]]);
const RUNWAY_DAYLIGHT_DARKENING={original:.14,valley:.18,'valley-plus':.18,spring:.18};

export const SCENERY_PRESETS=[
  {id:'original',label:'Overcast',caption:'Overcast',cabinFloor:0x3a3a3a,fog:'#b8c0bc',fogDensity:.00029},
  {id:'valley',label:'Alpine valley',caption:'Valley',cabinFloor:0x3d4746,top:'#4b82b6',horizon:'#e2eaec',skyFalloff:.70,cloud:'#f9f9f3',shade:'#9caab7',clouds:.28,glow:'#fae8bc',disk:'#fff6db',offset:[-1700,2400,-2700],sun:'#fff4e4',sunPower:2.55,hemi:'#d6e8f5',ground:'#75816b',hemiPower:2.08,fog:'#c6d3dc',fogDensity:.000069,water:'#3eaaa9',low:'#778b5f',field:'#a5a173',forest:['#4d664b','#6d8058'],rock:'#818c88',snow:'#e9eee5',snowLine:1650,exposure:1.07,peaks:.55},
  {id:'valley-plus',label:'Valley Plus',caption:'Valley Plus',cabinFloor:0x3d4746,top:'#4b82b6',horizon:'#e2eaec',skyFalloff:.70,cloud:'#fff2da',shade:'#91a4bb',clouds:.36,glow:'#f1b571',disk:'#fff2d8',horizonGlow:.66,horizonGlowCore:0,offset:[-3600,1065,1700],fixedSunElevation:true,sun:'#ffdcaf',sunPower:3.1,hemi:'#d1e2ff',ground:'#687665',hemiPower:1.46,fog:'#c7d5e0',fogDensity:.000074,aerialHaze:.46,water:'#2d536f',lakeHorizon:'#9ab1c2',lakeZenith:'#4c7193',lakeReflection:.81,low:'#778b5f',field:'#a5a173',forest:['#455b49','#657850'],rock:'#818c88',snow:'#e9eee5',snowLine:1650,exposure:1.07,peaks:.68},
  {id:'sunrise',label:'Golden sunrise',caption:'Sunrise',cabinFloor:0x4a4033,top:'#d99261',horizon:'#ffe3a0',cloud:'#ffd28a',shade:'#a36b64',clouds:.48,glow:'#ffac45',disk:'#fff3ba',offset:[-1100,220,-4000],sun:'#ffc279',sunPower:2.5,hemi:'#dfc1a4',ground:'#665447',hemiPower:1.2,fog:'#c6a181',fogDensity:.00006,water:'#ba9d7a',low:'#8b8450',field:'#b99a60',forest:['#5e6650','#82775b'],rock:'#8c8174',snow:'#eee3c8',snowLine:1350,exposure:1.02,peaks:.95},
  {id:'rose-dawn',label:'Rose dawn',caption:'Dawn',cabinFloor:0x443a40,top:'#758fa8',horizon:'#f4b8ad',cloud:'#efb3c3',shade:'#687789',clouds:.78,glow:'#ffc394',disk:'#ffe6c7',offset:[1700,360,-3800],sun:'#f8c6b7',sunPower:1.5,hemi:'#a8c6df',ground:'#475b4f',hemiPower:1.15,fog:'#a6b6c2',fogDensity:.000065,water:'#527a87',low:'#54754c',field:'#7a8d65',forest:['#3b6050','#5d7965'],rock:'#677985',snow:'#d8dfe6',snowLine:1550,exposure:1.0,peaks:.8},
  {id:'spring',label:'Spring alpine',caption:'Alpine',cabinFloor:0x4b5055,top:'#275fa8',horizon:'#b6dce6',cloud:'#f5fbff',shade:'#a7c5d8',clouds:.12,glow:'#fff0bf',disk:'#fff7e2',offset:[-1700,2600,-2200],sun:'#fff1d5',sunPower:3.4,hemi:'#c7eaff',ground:'#608548',hemiPower:1.9,fog:'#b9d2dc',fogDensity:.00004,water:'#50b5b8',low:'#70a43b',field:'#b4bf53',forest:['#315d3b','#648d40'],rock:'#849398',snow:'#f2f5ef',snowLine:1700,exposure:1.1,peaks:1.15},
  {id:'sunset',label:'Mountain sunset',caption:'Sunset',cabinFloor:0x3c3029,top:'#302b43',horizon:'#f8ad62',cloud:'#d97755',shade:'#4c3b50',clouds:.32,glow:'#ff9c3b',disk:'#ffda70',offset:[1035.27618,180,3863.703305],sun:'#ffae6b',sunPower:2.05,hemi:'#8d88a5',ground:'#443747',hemiPower:1.0,fog:'#6d6379',fogDensity:.000075,water:'#494c62',low:'#515442',field:'#76694c',forest:['#39433d','#55564a'],rock:'#514959',snow:'#b2acbd',snowLine:1450,exposure:.98,peaks:.85},
  {id:'night',label:'Night',caption:'Night',cabinFloor:0x2c2622,top:'#040b1b',horizon:'#132039',cloud:'#607ba6',shade:'#111b31',clouds:.72,glow:'#5075b7',disk:'#d5e7ff',offset:[-1300,1700,-3500],sun:'#93baff',sunPower:.22,hemi:'#6288bb',ground:'#17251e',hemiPower:.42,fog:'#0b1427',fogDensity:.000055,water:'#20384f',low:'#384b3a',field:'#495a3c',forest:['#142b25','#263c2e'],rock:'#293447',snow:'#8396b2',snowLine:1700,exposure:.80,peaks:.9}
];

const skyFragment=`
varying vec3 vPosition;
uniform vec3 sun,skyTop,skyHorizon,cloudLight,cloudShade,sunGlow,sunDisk;
uniform float cloudAmount,horizonGlowStrength,horizonGlowCoreStrength,nightMode,sunsetMode,skyFalloff;
#ifdef REFLECTION_CAPTURE
uniform float skyDominantReflection;
#endif
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
float fbm(vec2 p){float n=0.,a=.55;for(int i=0;i<4;i++){n+=a*noise(p);p=p*2.03+vec2(17.1,9.2);a*=.48;}return n;}
void main(){
  vec3 d=normalize(vPosition);float t=pow(max(0.,d.y),skyFalloff);
  if(sunsetMode>.5)t=pow(clamp(d.y*2.7,0.,1.),.40);
  vec3 c=mix(skyHorizon,skyTop,t);float s=max(0.,dot(d,sun));
  if(nightMode>.5){
    float angle=acos(clamp(s,-1.,1.));
    float disk=1.-smoothstep(.014,.018,angle);
    float mottling=.88+.12*noise(d.xz*1700.);
    c+=sunGlow*pow(max(s,0.),120.)*.24;
    c=mix(c,sunDisk*mottling,disk);
  }else{c+=sunGlow*pow(s,20.)*.22;c+=sunDisk*pow(s,900.)*1.1;}
  if(cloudAmount>.001){
    vec2 p=d.xz/max(.12,d.y+.20)*2.4;
    if(sunsetMode>.5)p=vec2(p.x*.72+p.y*.16,p.y*1.48);
    float n=fbm(p);
    float mask=smoothstep(.58-.30*cloudAmount,.79-.25*cloudAmount,n)*smoothstep(-.02,.16,d.y);
    float lit=smoothstep(.25,.75,fbm(p*1.7+vec2(7.,2.)));
    if(sunsetMode>.5)lit*=.48+.52*pow(s,1.4);
    vec3 cloud=mix(cloudShade,cloudLight,lit);
    if(nightMode>.5)cloud*=.30+.70*pow(max(s,0.),5.);
    c=mix(c,cloud,mask*.9);
  }
  if(horizonGlowStrength>.001){
    // A broad aureole remains visible above the ridge while the low solar
    // core is naturally hidden by the opaque mountains in front of the sky.
    float azimuth=pow(max(0.,dot(normalize(d.xz),normalize(sun.xz))),16.);
    float band=exp(-pow((d.y-.045)/mix(.17,.10,sunsetMode),2.));
    float halo=azimuth*exp(-pow((d.y-.095)/mix(.245,.18,sunsetMode),2.));
    float core=pow(max(0.,dot(d,normalize(vec3(sun.x,.055,sun.z)))),700.);
    vec3 warmth=mix(sunGlow,sunDisk,.55);
    c=mix(c,warmth,clamp((halo*.42+band*.12)*horizonGlowStrength,0.,.72));
    c+=sunDisk*(halo*.21+core*.9*horizonGlowCoreStrength)*horizonGlowStrength;
  }
  #ifdef REFLECTION_CAPTURE
    // Keep some underside contrast while carrying the sky color below the horizon.
    vec3 lowerSky=mix(skyHorizon,skyTop,.28)*.73;
    c=mix(c,lowerSky,skyDominantReflection*smoothstep(0.,.85,-d.y));
    gl_FragColor=sRGBTransferEOTF(vec4(max(c,vec3(0.)),1.));
  #else
    gl_FragColor=vec4(c,1.);
  #endif
}`;

// These mountains sit beyond the flyable valley; changing scenery never moves
// runways, obstacles, terrain contacts, or the aircraft.
function distantPeaks(){
  const group=new THREE.Group();group.name='Scenery distant peaks';const positions=[],colors=[],indices=[],segments=160;
  const radii=[11800,14500,17500,18800];
  for(let i=0;i<segments;i++){
    const a=i/segments*Math.PI*2,south=Math.sin(a),east=Math.cos(a);
    const broadMass=.5+.5*Math.sin(a*5+.8*Math.sin(a*2));
    const summit=Math.pow(.5+.5*Math.sin(a*13+1.15*Math.sin(a*4)+.32*Math.sin(a*7)),2.2);
    const peak=2050+850*broadMass+1050*summit+130*Math.sin(a*31+.7);
    const shoulder=peak*(.61+.065*Math.sin(a*19+1.2)) + 145*Math.sin(a*9-.65);
    const heights=[-180,shoulder,peak,-200];
    const ridgeOffset=300*Math.sin(a*7+1.4)+130*Math.sin(a*17);
    for(let ring=0;ring<radii.length;ring++){
      const radius=radii[ring]+(ring===1||ring===2?ridgeOffset:0);
      positions.push(east*radius*VALLEY_WIDTH_SCALE,heights[ring],south*radius+Math.max(0,south)*17000-1000);
      colors.push(1,1,1);
      if(ring<radii.length-1){
        const j=i*radii.length+ring,k=((i+1)%segments)*radii.length+ring;
        indices.push(j,j+1,k,k,j+1,k+1);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));group.add(mesh);group.visible=false;return group;
}

function applyLandscapeHaze(material,strength,midgroundHaze,aerialHaze,valleyAtmosphere,coniferHaze){
  const fogStrength=coniferHaze?`mix(1.,${strength.toFixed(2)},step(.001,midgroundHaze))`:strength.toFixed(2);
  const coniferTint=coniferHaze?`
        tint=mix(tint,vec3(.46,.55,.50),.22*step(.001,midgroundHaze));
        tint=mix(tint,tint*vec3(.50,.63,.56),coniferHaze);
  `:'';
  material.onBeforeCompile=shader=>{
    shader.uniforms.midgroundHaze=midgroundHaze;
    shader.uniforms.aerialHaze=aerialHaze;
    shader.uniforms.valleyAtmosphere=valleyAtmosphere.enabled;
    shader.uniforms.valleyCloudTime=valleyAtmosphere.time;
    if(coniferHaze)shader.uniforms.coniferHaze=coniferHaze;
    shader.vertexShader='varying vec3 landscapePosition;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      landscapePosition=cameraPosition+vec3(dot(viewMatrix[0].xyz,mvPosition.xyz),
        dot(viewMatrix[1].xyz,mvPosition.xyz),dot(viewMatrix[2].xyz,mvPosition.xyz));
    `);
    shader.fragmentShader='varying vec3 landscapePosition;\nuniform float midgroundHaze,aerialHaze,valleyAtmosphere,valleyCloudTime;\n'+shader.fragmentShader;
    if(coniferHaze)shader.fragmentShader='uniform float coniferHaze;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float mountainFog=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth*${fogStrength});
        #else
          float mountainFog=smoothstep(fogNear,fogFar,vFogDepth)*${fogStrength};
        #endif
        float valleyHaze=midgroundHaze*smoothstep(350.,2800.,vFogDepth);
        float depthHaze=aerialHaze*(.56*smoothstep(950.,11000.,vFogDepth)+.44*smoothstep(4400.,23500.,vFogDepth));
        float haze=1.-(1.-mountainFog)*(1.-valleyHaze)*(1.-depthHaze);
        if(valleyAtmosphere>.5){
          float floorHaze=.24*(1.-smoothstep(65.,490.,landscapePosition.y))*smoothstep(650.,8200.,vFogDepth);
          haze=1.-(1.-haze)*(1.-floorHaze);
          vec2 p=landscapePosition.xz*.0011+vec2(.0036,-.0024)*valleyCloudTime;
          float cloud=.48+.28*sin(p.x*1.7+p.y*.46+1.2*sin(p.y*.8))+.21*sin(p.y*1.62-p.x*.74);
          gl_FragColor.rgb*=1.-.19*smoothstep(.48,.86,cloud);
        }
        vec3 tint=fogColor;
        ${coniferTint}
        gl_FragColor.rgb=mix(gl_FragColor.rgb,tint,haze);
      #endif
    `);
  };
  material.customProgramCacheKey=()=>`landscape-haze-${strength}-${Boolean(coniferHaze)}`;material.needsUpdate=true;
}

function createSceneryEnvironment(renderer,scene,world,hemi,peaks){
  const capture=new THREE.Scene();
  capture.fog=scene.fog;
  const sky=world.sky.clone(false);
  sky.material=world.sky.material.clone();
  sky.material.defines.REFLECTION_CAPTURE=1;
  const skyDominantReflection={value:0};
  sky.material.uniforms={...world.sky.material.uniforms,skyDominantReflection};
  const terrain=world.terrain.clone(false),water=world.water.clone(false);
  const runway=scene.getObjectByName(AIRPORT.name+' paved runway').clone(false);
  const distantTerrain=peaks.clone();
  const direct=new THREE.DirectionalLight(),ambient=hemi.clone();
  capture.add(sky,terrain,water,runway,distantTerrain,direct,ambient);
  const position=new THREE.Vector3(AIRPORT.x,AIRPORT.elevation+36,AIRPORT.z+100);
  sky.position.copy(position);
  const prefilter=new THREE.PMREMGenerator(renderer),maps=new Map();

  function get(id, reflectGround=false){
    const skyDominant=!reflectGround&&AIRFRAME_DAYLIGHT_CONTRAST.has(id);
    const key=skyDominant?id+':sky':id;
    if(!maps.has(key)){
      skyDominantReflection.value=skyDominant?1:0;
      terrain.visible=water.visible=runway.visible=!skyDominant;
      distantTerrain.visible=peaks.visible&&!skyDominant;
      distantTerrain.scale.copy(peaks.scale);
      ambient.copy(hemi,false);
      direct.color.copy(world.sun.color);
      direct.intensity=world.sun.intensity;
      direct.position.copy(sky.material.uniforms.sun.value);
      const map=prefilter.fromScene(capture,0,1,38000,{size:128,position});
      map.texture.name='Scenery reflection: '+key;
      maps.set(key,map);
    }
    return maps.get(key).texture;
  }

  renderer.domElement.addEventListener('webglcontextrestored',()=>{
    for(const map of maps.values())map.dispose();
    maps.clear();
  });
  return get;
}

export function createSceneryController(scene,world,renderer,onChange=()=>{},initialScenery='original'){
  const hemi=scene.children.find(p=>p.isHemisphereLight),forests=scene.children.filter(p=>p.name==='Forest trees');
  const groundMaterials=new Set();scene.traverse(p=>{if(p.isMesh&&p.material?.color?.getHex()===0x9fae70)groundMaterials.add(p.material);});
  const terrainColors=world.terrain.geometry.attributes.color,original={
    terrain:terrainColors.array.slice(),water:world.water.material.color.clone(),
    sun:world.sun.color.clone(),sunPower:world.sun.intensity,hemi:hemi.color.clone(),ground:hemi.groundColor.clone(),hemiPower:hemi.intensity,
    trees:forests.map(p=>p.material.color.clone()),grass:[...groundMaterials].map(m=>[m,m.color.clone()]),exposure:renderer.toneMappingExposure,
    skySun:world.sky.material.uniforms.sun.value.clone()
  };
  const terrainGeometry=world.terrain.geometry, originalTerrainNormals=terrainGeometry.attributes.normal;
  let valleyTerrain,cloudrestWithConiferHaze;
  const uniforms=world.sky.material.uniforms;
  for(const key of ['skyTop','skyHorizon','cloudLight','cloudShade','sunGlow','sunDisk'])uniforms[key]={value:new THREE.Color()};
  uniforms.cloudAmount={value:0};uniforms.horizonGlowStrength={value:0};uniforms.horizonGlowCoreStrength={value:1};uniforms.nightMode={value:0};uniforms.sunsetMode={value:0};uniforms.skyFalloff={value:.45};world.sky.material.fragmentShader=skyFragment;world.sky.material.needsUpdate=true;
  const peaks=distantPeaks();scene.add(peaks);const sunOffset=new THREE.Vector3(-1600,2200,-2300);
  const midgroundHaze={value:0},aerialHaze={value:0};
  const coniferHaze={value:0};
  const valleyAtmosphere={enabled:{value:0},time:{value:0}};
  const valleyTurfEnabled={value:0};
  applyLandscapeHaze(world.terrain.material,.3,midgroundHaze,aerialHaze,valleyAtmosphere);
  applyLandscapeHaze(peaks.children[0].material,.14,midgroundHaze,aerialHaze,valleyAtmosphere);
  for(const trees of forests)applyLandscapeHaze(trees.material,.3,midgroundHaze,aerialHaze,valleyAtmosphere,coniferHaze);
  let current=SCENERY_PRESETS[0],flowers=null,horizonTerrain;
  const environmentIntensities=new Map();
  const tintedCessnaMaterials=new WeakSet();
  const reflectionTint={horizon:new THREE.Color(),
    zenith:new THREE.Color(),sunGlow:new THREE.Color(),sunDirection:new THREE.Vector3(),
    atmosphere:{value:0},contrast:{value:0},reflectionGain:{value:1},controlReflectionNeutrality:{value:0}};
  const silverRedTint={...reflectionTint,reflectionGain:{value:1}};
  const getSceneryEnvironment=createSceneryEnvironment(renderer,scene,world,hemi,peaks);
  function refreshMaterials(){
    const twilight=['rose-dawn','sunrise','sunset'].includes(current.id);
    const night=current.id==='night';
    reflectionTint.atmosphere.value=twilight?1:0;
    reflectionTint.contrast.value=AIRFRAME_DAYLIGHT_CONTRAST.get(current.id)??0;
    reflectionTint.reflectionGain.value=AIRFRAME_DAYLIGHT_CONTRAST.has(current.id) ? .74 : 1;
    // Let the polished Cessna pick up more of the broad cloud reflections in Overcast.
    silverRedTint.reflectionGain.value=current.id==='original'?1.18:reflectionTint.reflectionGain.value;
    reflectionTint.controlReflectionNeutrality.value=twilight||night?.85:0;
    if(twilight){
      reflectionTint.horizon.copy(uniforms.skyHorizon.value).convertSRGBToLinear();
      reflectionTint.zenith.copy(uniforms.skyTop.value).convertSRGBToLinear();
      reflectionTint.sunGlow.copy(uniforms.sunGlow.value).convertSRGBToLinear();
      reflectionTint.sunDirection.copy(sunOffset).normalize();
    }
    let cessnaEnvironment;
    scene.traverse(part=>{for(const material of (Array.isArray(part.material)?part.material:[part.material])){
      if(!material)continue;
      if(material.userData.controlTowerMirror){
        material.envMap=getSceneryEnvironment(current.id,true);
      }else if(material.userData.cessnaEnvironment){
        cessnaEnvironment??=getSceneryEnvironment(current.id);
        material.envMap=cessnaEnvironment;
      }else if(material.envMap){
        if(!environmentIntensities.has(material))environmentIntensities.set(material,material.envMapIntensity);
        material.envMapIntensity=environmentIntensities.get(material)*(night?.14:1);
      }
      if(material.userData.cessnaCoat&&!tintedCessnaMaterials.has(material)){
        let airframe=part;
        while(airframe&&!airframe.userData.livery)airframe=airframe.parent;
        addCessnaSceneryLighting(material,airframe?.userData.livery==='silver-red'?silverRedTint:reflectionTint);
        tintedCessnaMaterials.add(material);
      }
    }});
  }
  renderer.domElement.addEventListener('webglcontextrestored',refreshMaterials);
  // This custom sky writes display colors directly, matching the original shader.
  const displayColor=(key,value)=>uniforms[key].value.copy(new THREE.Color(value).convertLinearToSRGB());
  function set(id){
    const preset=SCENERY_PRESETS.find(p=>p.id===id);if(!preset)throw new Error('Unknown scenery: '+id);current=preset;world.airportLighting?.setMode(id);world.houseLights?.setMode(id);world.hangarLighting?.setMode(id);uniforms.nightMode.value=id==='night'?1:0;
    world.setRunwayDarkening(RUNWAY_DAYLIGHT_DARKENING[id]??0);
    uniforms.sunsetMode.value=id==='sunset'?1:0;
    uniforms.skyFalloff.value=preset.skyFalloff??.45;
    midgroundHaze.value=id==='original'?.25:0;
    aerialHaze.value=preset.aerialHaze??0;
    const valleyPlus=id==='valley-plus';
    world.setValleyPlusRiverRipples(valleyPlus);
    coniferHaze.value=Number(valleyPlus);
    valleyAtmosphere.enabled.value=Number(valleyPlus);
    valleyTurfEnabled.value=Number(valleyPlus);
    const terrainMaterial=world.terrain.material;
    if(valleyPlus&&!valleyTerrain){
      valleyTerrain=bakeValleyPlusTerrain(terrainGeometry,preset);
      terrainGeometry.setAttribute('valleyGrassCoverage',valleyTerrain.grassCoverage);
      const turf=makeValleyGrassTexture();
      addValleyGrassDetail(terrainMaterial,valleyTurfEnabled,turf,true);
      for(const material of groundMaterials)addValleyGrassDetail(material,valleyTurfEnabled,turf);
    }
    if(terrainMaterial.flatShading===valleyPlus){
      terrainGeometry.setAttribute('normal',valleyPlus?valleyTerrain.normals:originalTerrainNormals);
      terrainMaterial.flatShading=!valleyPlus;
      terrainMaterial.needsUpdate=true;
    }
    world.setValleyGroves(valleyPlus);
    const cloudrest=world.setCloudrestValleyPlus(valleyPlus,preset.offset,id);
    if(cloudrest!==cloudrestWithConiferHaze){
      for(const name of ['Cloudrest approach conifer trunks','Cloudrest approach conifer crowns']){
        applyLandscapeHaze(cloudrest.getObjectByName(name).material,.3,midgroundHaze,aerialHaze,valleyAtmosphere,coniferHaze);
      }
      cloudrestWithConiferHaze=cloudrest;
    }
    world.floatWaterEffects.setReflection(preset.lakeReflection??0,preset.lakeHorizon??preset.horizon,preset.lakeZenith??preset.top);
    world.lakeSurface.setReflectivity(valleyPlus?1:0);
    uniforms.horizonGlowStrength.value=preset.horizonGlow??(id==='sunset'?1.55:id==='sunrise'?1:0);
    uniforms.horizonGlowCoreStrength.value=preset.horizonGlowCore??1;
    if(id==='spring'&&!flowers){flowers=createAlpineFlowers(world.terrain,world.obstacles);scene.add(flowers);}
    if(flowers)flowers.visible=id==='spring';
    if(id==='original'){
      terrainColors.array.set(original.terrain);for(let i=0;i<terrainColors.array.length;i++)terrainColors.array[i]*=.85;scene.fog.color.set(preset.fog);scene.fog.density=preset.fogDensity;world.water.material.color.copy(original.water);
      world.sun.color.copy(original.sun);world.sun.intensity=original.sunPower;hemi.color.copy(original.hemi);hemi.groundColor.copy(original.ground);hemi.intensity=original.hemiPower;
      forests.forEach((p,i)=>p.material.color.copy(original.trees[i]));for(const [m,c] of original.grass)m.color.copy(c).multiplyScalar(.85);renderer.toneMappingExposure=original.exposure*.9;
      uniforms.skyTop.value.setRGB(.40,.47,.51);uniforms.skyHorizon.value.setRGB(.73,.76,.74);uniforms.cloudLight.value.setRGB(.78,.80,.79);uniforms.cloudShade.value.setRGB(.52,.58,.60);uniforms.sunGlow.value.setRGB(.74,.70,.62);uniforms.sunDisk.value.setRGB(.83,.83,.78);uniforms.cloudAmount.value=.6;
      uniforms.sun.value.copy(original.skySun);sunOffset.set(-1600,2200,-2300);peaks.visible=false;
    }else{
      displayColor('skyTop',preset.top);displayColor('skyHorizon',preset.horizon);displayColor('cloudLight',preset.cloud);displayColor('cloudShade',preset.shade);displayColor('sunGlow',preset.glow);displayColor('sunDisk',preset.disk);uniforms.cloudAmount.value=preset.clouds;
      sunOffset.set(...preset.offset);uniforms.sun.value.copy(sunOffset).normalize();world.sun.color.set(preset.sun);world.sun.intensity=preset.sunPower;
      hemi.color.set(preset.hemi);hemi.groundColor.set(preset.ground);hemi.intensity=preset.hemiPower;scene.fog.color.set(preset.fog);scene.fog.density=preset.fogDensity;renderer.toneMappingExposure=preset.exposure;
      world.water.material.color.set(preset.water);for(const [material] of original.grass)material.color.set(preset.field);
      forests.forEach((p,i)=>{if(i>0)p.material.color.set(preset.forest[i-1]);});
      const positions=world.terrain.geometry.attributes.position,low=new THREE.Color(preset.low),field=new THREE.Color(preset.field),rock=new THREE.Color(preset.rock),snow=new THREE.Color(preset.snow),color=new THREE.Color();
      if(valleyPlus)terrainColors.array.set(valleyTerrain.colors);
      else for(let i=0;i<positions.count;i+=3){
        const y=(positions.getY(i)+positions.getY(i+1)+positions.getY(i+2))/3,x=positions.getX(i),z=positions.getZ(i);
        if(y+Math.sin(x*.004+z*.003)*85>preset.snowLine)color.copy(snow);
        else if(y>760)color.copy(rock).lerp(snow,Math.min(.55,(y-760)/1900));
        else color.copy(low).lerp(field,.22+.22*Math.sin(x*.0017+z*.0012));
        color.multiplyScalar(.94+.07*Math.sin(x*.041+z*.037));for(let j=0;j<3;j++)color.toArray(terrainColors.array,(i+j)*3);
      }
      peaks.visible=true;peaks.scale.y=preset.peaks;
      const mountain=peaks.children[0],p=mountain.geometry.attributes.position,c=mountain.geometry.attributes.color;
      const spring=id==='spring',cap=spring?new THREE.Color(0xffffff):snow;
      const lowerSnow=spring?2450:2250,upperSnow=spring?3100:3450;
      for(let i=0;i<p.count;i++){
        const h=p.getY(i),x=p.getX(i),z=p.getZ(i);
        const snowlineOffset=155*Math.sin(x*.0019+z*.0012)+95*Math.sin(z*.0031-x*.001);
        const snowCover=THREE.MathUtils.smoothstep(h+snowlineOffset,lowerSnow,upperSnow);
        const rockShade=1+.12*Math.sin(x*.0024-z*.0017);
        color.copy(rock).multiplyScalar(rockShade*(spring?.32:1)).lerp(cap,snowCover);
        if(!spring)color.multiplyScalar(.40);
        color.toArray(c.array,i*3);
      }c.needsUpdate=true;
    }
    // Ground-level fields keep their palette; higher ridges retain darker faces
    // in every mode instead of fading into the bright atmospheric fog.
    const mountainPositions=world.terrain.geometry.attributes.position;
    for(let i=0;i<mountainPositions.count;i++){
      const altitude=mountainPositions.getY(i),amount=Math.max(0,Math.min(1,(altitude-320)/850)),shade=1-.53*amount;
      for(let c=0;c<3;c++)terrainColors.array[i*3+c]*=shade;
    }
    terrainColors.needsUpdate=true;
    if(valleyPlus&&!horizonTerrain){
      horizonTerrain=createValleyHorizonTerrain(world.terrain,peaks.children[0],preset);
      scene.add(horizonTerrain);
    }
    if(horizonTerrain)horizonTerrain.visible=valleyPlus;
    refreshMaterials();onChange(current);return current;
  }
  set(initialScenery);
  function updateAtmosphere(dt){
    if(valleyAtmosphere.enabled.value)valleyAtmosphere.time.value+=dt;
  }
  return {set,sunOffset,refreshMaterials,updateAtmosphere,get current(){return current;},get peaks(){return peaks;},get flowers(){return flowers;}};
}

export function createSceneryPicker(controller,onChange=()=>{}){
  const nav=document.getElementById('scenery-picker');
  for(const preset of SCENERY_PRESETS){
    const button=document.createElement('button');button.type='button';button.dataset.scenery=preset.id;button.title=preset.label;button.setAttribute('aria-label','Scenery: '+preset.label);button.setAttribute('aria-pressed',String(preset.id===controller.current.id));
    const thumbnail=document.createElement('img');thumbnail.src=SCENERY_THUMBNAILS[preset.id];thumbnail.alt='';thumbnail.draggable=false;
    const label=document.createElement('small');label.textContent=preset.caption;button.append(thumbnail,label);
    button.addEventListener('click',()=>{controller.set(preset.id);for(const b of nav.children)b.setAttribute('aria-pressed',String(b===button));if(!nav.closest('dialog'))button.blur();onChange();});
    button.addEventListener('keydown',event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();});
    nav.append(button);
  }
  document.body.classList.add('scenery-enabled');
}

