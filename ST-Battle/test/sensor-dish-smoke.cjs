const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);await page.click('#launch-practice');
  assert((await page.textContent('#toast')).includes('scroll to zoom.\nHit the escape key to hide/show the engineering panels.'));
  assert.equal(await page.getAttribute('#spatial-guides','aria-pressed'),'false');
  assert.equal(await page.getAttribute('#toggle-ship-panels','aria-pressed'),'true','help begins with engineering panels still visible');
  await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('visible'));
  assert.equal(await page.getAttribute('#toggle-ship-panels','aria-pressed'),'false','engineering panels hide with the help message');
  await page.keyboard.press('Escape');assert.equal(await page.getAttribute('#toggle-ship-panels','aria-pressed'),'true','Escape can show the panels afterward');
  const results=await page.evaluate(()=>{
    const s=window.battleScene,T=s.T;s.sim.running=false;s.update(0,true);
    const ship=s.ships.Enterprise,dish=ship.getObjectByName('Navigational sensor dish'),target=ship.userData.model.localToWorld(new T.Vector3(0,.02,-.77)),front=new T.Vector3(0,0,-1).transformDirection(ship.userData.model.matrixWorld),results=[];
    for(const distance of [180,5000]){
      const camera=new T.PerspectiveCamera(46,s.camera.aspect,.5,65000);camera.zoom=distance/180;camera.updateProjectionMatrix();
      const colors=[];let image;
      for(let i=0;i<20;i++){
        camera.position.copy(target).addScaledVector(front,distance).add(new T.Vector3(Math.sin(i)*.03,Math.cos(i)*.03,0));camera.lookAt(target);camera.updateMatrixWorld();s.renderer.render(s.scene,camera);
        const gl=s.renderer.getContext(),size=s.renderer.getDrawingBufferSize(new T.Vector2()),pixel=new Uint8Array(4);gl.readPixels(Math.floor(size.x/2),Math.floor(size.y/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);colors.push([...pixel]);
        if(i===0)image=s.renderer.domElement.toDataURL().split(',')[1];
      }
      results.push({distance,colors,image});
    }
    return results;
  });
  for(const result of results){for(const pixel of result.colors){assert(pixel[2]>pixel[0],'sensor center remains blue');assert(pixel.every((value,i)=>Math.abs(value-result.colors[0][i])<=1),'tiny camera movement does not alternate dish surfaces');}fs.writeFileSync('exports/sensor-dish-'+result.distance+'.png',Buffer.from(result.image,'base64'));}
  assert.deepEqual(errors,[]);console.log('Sensor dish renders without center-pixel flicker at close and distant camera depths; Free Flight Escape help is visible.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
