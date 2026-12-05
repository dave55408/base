const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,'C:/Users/David Granholm/.codex/games/elf-adventure']}));
const {createServer}=require('./server.cjs');
(async()=>{const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|WebGL/i.test(m.text()))errors.push(m.text());});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.AlpineFlight?.ready,null,{timeout:90000});
  const result=await page.evaluate(()=>{
    const a=AlpineFlight,lights=a.world.airportLighting; a.model.update=()=>{};const before=JSON.stringify(a.state);
    for(const mode of ['sunrise','sunset','night','original','spring','valley','rose-dawn']){
      document.querySelector('[data-scenery="'+mode+'"]').click();
      if(lights.enabled!==['sunrise','sunset','night'].includes(mode))throw Error('Incorrect airport lighting in '+mode);
    }
    const unchanged=JSON.stringify(a.state)===before;
    a.scenery.set('night');a.camera.position.set(-120,160,1380);a.camera.lookAt(-320,20,450);a.world.sky.position.copy(a.camera.position);lights.update(0,a.camera.position);a.renderer.render(a.scene,a.camera);
    return {unchanged,beacons:lights.beacons.length,papis:lights.papis.length,image:a.renderer.domElement.toDataURL()};
  });
  assert(result.unchanged);assert.equal(result.beacons,2);assert.equal(result.papis,4);assert.deepEqual(errors,[]);
  if(process.argv.includes('--screenshots'))fs.writeFileSync('airport-lighting-review.png',Buffer.from(result.image.split(',')[1],'base64'));
  console.log('Airport lighting scenery controls, both airports, unchanged flight state and WebGL render passed.');
}finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
