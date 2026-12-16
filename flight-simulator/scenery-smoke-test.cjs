const path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(__dirname,'../elf-adventure')]}));
const {createServer}=require('./server.cjs');
(async()=>{const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for(const file of [false,true]){
 const page=await browser.newPage({viewport:{width:1414,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&m.text().includes('THREE'))errors.push(m.text());});
 await page.goto(file?pathToFileURL(path.join(__dirname,'index.html')).href:'http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.AlpineFlight?.ready,null,{timeout:60000});await page.waitForFunction(()=>[...document.querySelectorAll('#scenery-picker img')].every(i=>i.complete&&i.naturalWidth>0));
 const cloudrestPlacements=()=>page.evaluate(()=>{
   const {scene,world}=AlpineFlight;
   scene.updateMatrixWorld(true);
   const buildings=['Cloudrest textured house walls','Cloudrest attached garages','Cloudrest church','Cloudrest municipal building',
     'Cloudrest water tower','Cloudrest pump house','Cloudline Market','Cloudrest terminal','Cloudrest glazed control cab'];
   const placements=buildings.map(name=>{
     const building=scene.getObjectByName(name);
     if(!building)throw Error(name+' is missing');
     for(let part=building;part;part=part.parent)if(!part.visible)throw Error(name+' is hidden');
     return [name,building.matrixWorld.toArray(),building.isInstancedMesh?Array.from(building.instanceMatrix.array):null];
   });
   const collisions=world.obstacles.filter(({x,z})=>x>=-1100&&x<=-380&&z>=500&&z<=1700);
   return {placements,collisions};
 });
 const initialCloudrest=await cloudrestPlacements();
 assert.equal(await page.locator('#scenery-picker button').count(),8);assert(await page.locator('[data-scenery="original"]').getAttribute('aria-label').then(label=>label.includes('Overcast')));assert.equal(await page.locator('#scenery-picker [aria-pressed=true]').getAttribute('data-scenery'),'original');
 assert.deepEqual(await page.locator('button:visible').evaluateAll(buttons=>buttons.map(button=>button.id)),['start']);
 await page.locator('#start').click();
 const buttons=await page.locator('.top-buttons').boundingBox(),picker=await page.locator('#scenery-picker').boundingBox();assert(picker.y>=buttons.y+buttons.height);
 await page.evaluate(()=>{const a=AlpineFlight;a.model.setState({...a.trim(40,{altitude:700}),x:0,y:700,z:-700,onGround:false,mode:'playing'});a.model.update=()=>{};a.toggleCamera();window.originalScenery={terrain:Array.from(a.world.terrain.geometry.attributes.color.array),fog:a.scene.fog.color.getHex(),density:a.scene.fog.density,water:a.world.water.material.color.getHex(),sun:a.world.sun.color.getHex(),sunPower:a.world.sun.intensity,exposure:a.renderer.toneMappingExposure,model:JSON.stringify(a.state)};});
 for(const id of ['valley','valley-plus','sunrise','rose-dawn','spring','sunset','night','original']){
  await page.locator('[data-scenery="'+id+'"]').click();assert.equal(await page.evaluate(()=>AlpineFlight.scenery.current.id),id);assert.equal(await page.locator('#scenery-picker [aria-pressed=true]').count(),1);assert(await page.evaluate(()=>JSON.stringify(AlpineFlight.state)===originalScenery.model));
  assert.deepEqual(await cloudrestPlacements(),initialCloudrest,'Cloudrest building layout in '+id);
  assert(await page.evaluate(id=>{const a=AlpineFlight;return (id==='spring'?a.scenery.flowers?.visible&&a.scenery.flowers.userData.flowerCount>10000:!a.scenery.flowers?.visible)&&(a.world.sky.material.uniforms.horizonGlowStrength.value>0)===(id==='sunrise'||id==='sunset');},id));
  if(!file&&process.argv.includes('--screenshots'))await page.screenshot({path:path.join(__dirname,'scenery-'+id+'.png')});
 }
 assert(await page.evaluate(()=>{const a=AlpineFlight,o=originalScenery;return a.world.terrain.geometry.attributes.color.array.every((v,i)=>v===o.terrain[i])&&a.scene.fog.color.getHex()===o.fog&&a.scene.fog.density===o.density&&a.world.water.material.color.getHex()===o.water&&a.world.sun.color.getHex()===o.sun&&a.world.sun.intensity===o.sunPower&&a.renderer.toneMappingExposure===o.exposure&&!a.scenery.peaks.visible;}));
 await page.locator('[data-scenery="valley"]').focus();await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>AlpineFlight.scenery.current.id),'valley');assert.equal(await page.evaluate(()=>document.activeElement.closest('#scenery-picker')!==null),false);await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>AlpineFlight.scenery.current.id),'valley');
 await page.evaluate(()=>AlpineFlight.restart());assert.equal(await page.evaluate(()=>AlpineFlight.scenery.current.id),'valley');
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>AlpineFlight.scenery.current.id==='sunrise');assert(await page.locator('#scenery-picker').isHidden());assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth>innerWidth),false);
 if(!file&&process.argv.includes('--screenshots'))await page.screenshot({path:path.join(__dirname,'scenery-mobile.png')});
 await page.locator('#mobile-settings-button').click();assert(await page.locator('#mobile-settings').isVisible());
 assert(await page.locator('[data-aircraft="jet"]').isVisible());assert(await page.locator('[data-aircraft="classic"]').isVisible());
 assert.equal(await page.locator('[data-resolution="low"]').getAttribute('aria-pressed'),'true');
 await page.locator('#mobile-settings [data-scenery="night"]').click();
 for(const id of ['runway-lights-switch','landing-lights-switch','strobe-lights-switch','navigation-lights-switch'])assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true');
 await page.locator('[data-scenery="sunset"]').click();await page.locator('[data-resolution="extraLow"]').click();
 await page.waitForFunction(()=>AlpineFlight.renderer.getPixelRatio()===.8);await page.getByRole('button',{name:'Done',exact:true}).click();
 await page.waitForFunction(()=>AlpineFlight.scenery.current.id==='sunset'&&!AlpineFlight.state.paused);
 await page.setViewportSize({width:480,height:844});await page.waitForFunction(()=>AlpineFlight.scenery.current.id==='valley');assert(await page.locator('#scenery-picker').isVisible());
 assert.equal(await page.locator('[data-resolution="high"]').getAttribute('aria-pressed'),'true');
 assert.deepEqual(errors,[]);console.log('Passed '+(file?'direct-file':'HTTP')+': seven unique thumbnails, scene switching, unchanged flight state, exact Original restoration, keyboard selection, restart persistence and mobile layout.');await page.close();
}
}finally{await browser?.close();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e);process.exitCode=1;});
