const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const B=require('../engine.js');

test('Planet image loader uses the bundled texture API and a packaged offline surface map',()=>{
  const images=[],draws=[],canvas={getContext:()=>({fillRect(){},drawImage(...args){draws.push(args);}})};
  const c={window:{},Battle:B,console,AbortController,document:{createElement:()=>canvas},Image:class{constructor(){images.push(this);}}};
  vm.createContext(c);for(const file of ['vendor/three.js','assets/gas-giant-surface.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const scene=Object.create(c.window.BattleScene.prototype);scene.T=c.window.AlpineThree;
  scene.renderer={capabilities:{getMaxAnisotropy:()=>4}};
  const texture=scene.loadPlanetMap();assert(texture.isCanvasTexture);assert.equal(texture.image,canvas);assert.equal(canvas.width,2048);assert.equal(canvas.height,1024);
  const image=images[0];assert(image.src.startsWith('data:image/png;base64,'),'embedded image avoids file:// canvas security restrictions');
  const png=fs.readFileSync(path.join(__dirname,'../assets/gas-giant-surface.png'));
  assert.deepEqual(Buffer.from(image.src.split(',')[1],'base64'),png);
  assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),png.readUInt32BE(20)*2,'full longitude/latitude map has a 2:1 aspect ratio');
  image.naturalWidth=1774;image.naturalHeight=887;const version=texture.version;image.onload();
  assert.equal(canvas.width,2048);assert.equal(canvas.height,1024);assert.equal(draws.length,1);assert(texture.version>version);
  assert.equal(draws[0][3],2048);assert.equal(draws[0][4],1024,'draw into fixed GPU dimensions instead of resizing a texture after upload');
});

test('Enterprise can reach the fixed planet and stays safely above its cloud tops',()=>{
  const s=new B.Simulation();s.startFreeFlight();const body={...s.planet};
  Object.assign(s.player,{x:body.x,y:body.y,z:body.z+body.radius+body.atmosphere+2200,heading:0,pitch:0,turnRate:0,throttle:100});
  const initial=s.planetClearance();let closest=initial;
  for(let i=0;i<600;i++){s.tick(.1);const clearance=s.planetClearance();assert(clearance>=120-1e-6);closest=Math.min(closest,clearance);}
  assert(closest<125,'reaches the protected cloud-top boundary');assert(initial-closest>2000);assert.deepEqual(s.planet,body);assert.equal(s.player.hull,100);
});

test('planet collision guard prevents tunneling and rejects warp destinations inside the planet',()=>{
  const s=new B.Simulation();s.startFreeFlight();const b=s.planet;
  const previous={x:b.x,y:b.y,z:b.z+b.radius+1000};Object.assign(s.player,{x:b.x,y:b.y,z:b.z-b.radius-1000});
  s.moveAroundPlanet(s.player,previous);assert(s.planetClearance()>120);assert(s.player.z>b.z);
  Object.assign(s.player,{x:b.x,y:b.y,z:b.z+3000,heading:0,pitch:0});assert.equal(s.warp(),false);assert.equal(s.warpUsed,false);
  assert.equal(s.warpCharges,7,'blocked destinations do not consume charges');
});

test('Enterprise can fly through the shorter hangar into Mars, turn, and leave the way it came',()=>{
  const s=new B.Simulation();
  s.startFreeFlight();
  const b=s.planet,p=s.player,doorZ=b.z-b.radius,h=B.PLANET_HANGAR;
  const position={x:b.x,y:b.y,z:doorZ-550,heading:180,pitch:0,bank:0,turnRate:0,throttle:100,speed:0,flightVelocity:null};
  Object.assign(p,position,{x:position.x+h.width*2});
  for(let i=0;i<160;i++)s.tick(.1);
  assert(s.planetClearance()>=120,'the adjacent terrain still blocks flight');
  Object.assign(p,position,{x:b.x+45,y:b.y+40,fullStop:false});
  for(let i=0;i<200&&!p.planetInterior;i++)s.tick(.1);
  assert(p.planetInterior,'the entrance accepts a wider and higher lineup');
  assert(p.z>=doorZ+h.depth&&h.depth===90);
  for(let i=0;i<130;i++)s.tick(.1);
  assert(p.z>doorZ+h.depth+1000,'there is no wall across the back of the hangar');
  const previous={x:p.x,y:p.y,z:p.z};
  Object.assign(p,{x:b.x+b.radius+200,heading:90});
  s.moveAroundPlanet(p,previous);
  assert(p.fullStop&&B.distance(p,b)<b.radius,'the planetary shell blocks a swept move from inside');
  assert.equal(p.hull,100);
  Object.assign(p,{x:b.x,y:b.y,z:doorZ+900,heading:180,pitch:0,bank:0,fullStop:false,speed:0,throttle:-100,flightVelocity:null});
  for(let i=0;i<220;i++)s.tick(.1);
  assert(p.z<doorZ-200);
  assert.equal(p.planetHangarAttitude,undefined);
  assert.equal(p.planetInterior,undefined);
});

test('planet completes one rotation in twenty simulation minutes and follows replay seeks',()=>{
  const c={window:{},Battle:B,console,AbortController};vm.createContext(c);
  for(const file of ['vendor/three.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const scene=Object.create(c.window.BattleScene.prototype);scene.T=c.window.AlpineThree;scene.sim=new B.Simulation();scene.planet=scene.makePlanet();
  const position=scene.planet.position.clone(),ringOrientation=scene.planetRings.getWorldQuaternion(scene.planetRings.quaternion.clone());
  for(const [time,angle] of [[0,0],[300,Math.PI/2],[600,Math.PI],[1200,0],[1500,Math.PI/2],[300,Math.PI/2]]){
    scene.sim.time=time;scene.updatePlanetRotation();assert(Math.abs(scene.planetSurface.rotation.y-angle)<1e-8);
    assert(scene.planet.position.equals(position),'rotation does not move the navigation body');
    assert(scene.planetRings.getWorldQuaternion(scene.planetRings.quaternion.clone()).angleTo(ringOrientation)<1e-7,'the ring plane stays fixed as the globe spins');
  }
  scene.sim.running=false;scene.updatePlanetRotation();assert(Math.abs(scene.planetSurface.rotation.y-Math.PI/2)<1e-8,'unchanged simulation time freezes rotation');
});

test('the flush Mars hangar doors slide apart on approach and close on departure',()=>{
  const c={window:{},Battle:B,console,AbortController};vm.createContext(c);
  for(const file of ['vendor/three.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const scene=Object.create(c.window.BattleScene.prototype);scene.T=c.window.AlpineThree;scene.sim=new B.Simulation();scene.planet=scene.makePlanet();
  const {planet,player}=scene.sim,entranceZ=planet.z-planet.radius;
  const {hangarSlide,hangarDetail}=scene.planetSurface.material.uniforms;
  Object.assign(player,{x:planet.x,y:planet.y+B.PLANET_HANGAR.centerY});
  const approach=(range,seconds=0)=>{
    player.z=entranceZ-range;
    for(let i=0;i<Math.round(seconds/.1);i++){scene.sim.time+=.1;scene.updatePlanetRotation();}
    if(seconds===0)scene.updatePlanetRotation();
  };
  approach(4000);assert.equal(hangarSlide.value,0);assert.equal(hangarDetail.value,0);
  approach(1500);assert.equal(hangarSlide.value,0);assert(hangarDetail.value>.8,'the aqua panels appear before the doors move');
  approach(925,.8);assert(Math.abs(hangarSlide.value-.5)<1e-8);
  approach(925,.8);assert(Math.abs(hangarSlide.value-1)<1e-8,'both doors finish opening even if Enterprise stops');
  approach(550);assert.equal(hangarSlide.value,1,'the full aperture is clear before entry');
  approach(-100);assert.equal(hangarSlide.value,1,'the doors stay open from inside near the entrance');
  approach(1250);assert.equal(hangarSlide.value,1,'the doors hold for a departing ship near the entrance');
  approach(1700,.8);assert(Math.abs(hangarSlide.value-.5)<1e-8);
  approach(4000,1);assert.equal(hangarSlide.value,0);assert.equal(hangarDetail.value,0);
});

test('rendered planet is a uniformly scaled sphere at the physical navigation position',()=>{
  const c={window:{},Battle:B,console,AbortController};vm.createContext(c);
  for(const file of ['vendor/three.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const scene=Object.create(c.window.BattleScene.prototype);scene.T=c.window.AlpineThree;scene.sim=new B.Simulation();
  const planet=scene.makePlanet();assert.deepEqual(Array.from(planet.scale.toArray()),[1,1,1]);
  const axis=new scene.T.Vector3(0,1,0).applyQuaternion(planet.quaternion);
  assert.deepEqual(Array.from(axis.toArray()),[0,1,0],'the original north pole points straight up');
  const rings=scene.planetRings,normal=new scene.T.Vector3(0,0,1).applyQuaternion(rings.quaternion);
  assert.equal(rings.visible,false,'the rings are temporarily hidden');
  assert(rings.children.every(band=>band.material.transparent&&band.material.uniforms.opacity.value===.5));
  const ringGeometry=rings.children[0].geometry.attributes.position.array,radius=scene.sim.planet.radius;
  assert(Math.abs(ringGeometry[0]/radius-1.43)<1e-6,'the first ring starts .43 planet radii above the surface');
  assert(Math.abs(ringGeometry[3]/radius-2.366)<1e-6,'the outer edge stops just beyond the retained bands');
  assert.equal(rings.children.length,1,'the rings share one flat disk');
  assert(ringGeometry.every((value,index)=>index%3!==2||value===0),'the ring vertices lie in one plane');
  const profile=rings.children[0].material.uniforms.profile.value;
  const density=(radius,channel=0)=>profile.image.data[4*Math.round(radius/.60*(profile.image.width-1))+channel];
  assert(profile.generateMipmaps);
  assert(density(.039)>density(.09)*3&&density(.244)>density(.510)*2,'bright inner bands stand out against dark gaps and faint outer strands');
  for(const center of [.339,.418,.510])assert(density(center,1)>density(center+.025,1),'the three dark outer bands remain visible');
  for(const center of [.380,.465]){
    assert(density(center,1)>195,'each outer accent is light blue');
    assert(density(center-.017,1)<110&&density(center+.017,1)<110,'each outer accent is thinner than the surrounding bands');
  }
  for(const center of [.086,.192,.292]){
    assert(density(center,2)>245,'each dark inner ring has its own opacity mask');
    assert(density(center+.035,2)<5,'dark inner rings remain distinct from adjacent bands');
  }
  assert(Math.abs(Math.abs(normal.y)-1)<1e-8,'the ring plane follows the equator');
  assert(Math.abs(Math.abs(normal.applyQuaternion(planet.quaternion).dot(axis))-1)<1e-8,'the ring plane follows the planet axis');
  assert.deepEqual(Array.from(planet.position.toArray()),[scene.sim.planet.x,scene.sim.planet.y,scene.sim.planet.z]);
  assert.equal(scene.planetHangar.parent,planet,'the fixed hangar stays aligned while the surface rotates');
  assert.equal(scene.planetHangar.position.z,-scene.sim.planet.radius);
  assert.deepEqual(Array.from(scene.planetSurface.material.uniforms.hangarOpening.value.toArray()),[96,84,14]);
  assert.equal(scene.planetSurface.material.side,scene.T.DoubleSide);
  const vertices=planet.children[0].geometry.attributes.position.array;
  for(let i=0;i<vertices.length;i+=3)assert(Math.abs(Math.hypot(vertices[i],vertices[i+1],vertices[i+2])-scene.sim.planet.radius)<.001);
  const atmosphere=planet.children[1],body=scene.sim.planet;
  const shellVertices=atmosphere.geometry.attributes.position.array;
  const outerRadius=Math.hypot(shellVertices[0],shellVertices[1],shellVertices[2]);
  assert(outerRadius>body.radius+body.atmosphere+10,'camera can enter the atmosphere before reaching its protected altitude');
  assert(Math.abs(outerRadius/body.radius-1.15)<1e-5,'restores the earlier lightweight halo dimensions');
  assert.equal(atmosphere.material.side,scene.T.DoubleSide,'restores the earlier atmosphere material');
  assert.equal(atmosphere.material.depthWrite,false,'transparent haze does not obscure other objects in the depth buffer');
  assert.equal(atmosphere.material.blending,scene.T.AdditiveBlending,'uses the original inexpensive glow');
});
