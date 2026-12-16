const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,'C:/Users/David Granholm/.codex/games/elf-adventure']}));
const {createServer}=require('./server.cjs');
(async()=>{const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|WebGL/i.test(m.text()))errors.push(m.text());});
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'commit'});
  await page.waitForFunction(()=>window.AlpineFlight?.ready,null,{timeout:120000});
  const result=await page.evaluate(async()=>{
    const a=AlpineFlight,lights=a.world.airportLighting; a.model.update=()=>{};const before=JSON.stringify(a.state);
    for(const mode of ['sunrise','sunset','night','original','spring','valley','rose-dawn']){
      document.querySelector('[data-scenery="'+mode+'"]').click();
      if(lights.enabled!==['sunrise','sunset','night'].includes(mode))throw Error('Incorrect airport lighting in '+mode);
    }
    const unchanged=JSON.stringify(a.state)===before;
    a.scenery.set('original');
    const papi=lights.papis.find(p=>p.airport.id==='cloudrest'&&p.end===1);
    a.camera.position.set(papi.airport.x,papi.y+650*Math.tan(Math.PI/60),papi.z+650);
    a.camera.lookAt(papi.airport.x,papi.y,papi.z);
    a.world.sky.position.copy(a.camera.position);lights.update(0,a.camera.position);a.renderer.render(a.scene,a.camera);
    if(!papi.boxes.every(box=>box.visible&&box.parent.visible))throw Error('PAPI is hidden on the daylight approach');
    const pattern=papi.boxes.map(box=>box.material.color.getHex()===0xfff4df?'W':'R').join('');
    if(pattern!=='WWRR')throw Error('Incorrect PAPI indication: '+pattern);
    const gl=a.renderer.getContext(),pixel=new Uint8Array(4);
    const sampleLights=()=>papi.boxes.map(box=>{
      const point=box.position.clone().project(a.camera);
      gl.readPixels(Math.floor((point.x+1)*gl.drawingBufferWidth/2),Math.floor((point.y+1)*gl.drawingBufferHeight/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return Array.from(pixel.slice(0,3));
    });
    const daylight=sampleLights();
    a.scenery.set('night');lights.update(0,a.camera.position);a.renderer.render(a.scene,a.camera);
    const night=sampleLights(),image=a.renderer.domElement.toDataURL();
    const [eyeX,eyeY,eyeZ]=a.aircraft.pilotEye||a.aircraft.bodyPoint([0,1.35,-1.9]);
    a.model.setState({x:papi.airport.x-eyeX,y:papi.y+350*Math.tan(Math.PI/60)-eyeY,z:papi.z+350-eyeZ,
      mode:'playing',onGround:false,heading:0,quaternion:[0,0,0,1]});
    const viewCounts=[];
    for(let i=0;i<3;i++){
      await new Promise(requestAnimationFrame);
      viewCounts.push(papi.whiteCount);
      a.toggleCamera();
    }
    return {unchanged,beacons:lights.beacons.length,papis:lights.papis.length,daylight,night,image,viewCounts};
  });
  assert(result.unchanged);assert.equal(result.beacons,2);assert.equal(result.papis,4);assert.deepEqual(errors,[]);
  assert.deepEqual(result.viewCounts,[2,2,2]);
  for(const colors of [result.daylight,result.night]){
    const [white1,white2,red1,red2]=colors;
    assert([white1,white2].every(([r,g,b])=>r>180&&g>170&&b>150),JSON.stringify(colors));
    assert([red1,red2].every(([r,g,b])=>r>150&&r>g*1.5&&r>b*1.5),JSON.stringify(colors));
  }
  if(process.argv.includes('--screenshots'))fs.writeFileSync('airport-lighting-review.png',Buffer.from(result.image.split(',')[1],'base64'));
  console.log('Airport lighting scenery controls, both airports, unchanged flight state and WebGL render passed.');
}finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
