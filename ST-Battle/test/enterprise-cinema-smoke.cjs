const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
  try{
    browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
    const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
    await page.click('#quick-battle');await page.click('[data-camera="cinematic"]');
    const result=await page.evaluate(()=>{
      const s=window.battleScene,sim=window.battle;sim.running=false;sim.turn.phase='idle';
      Object.assign(sim.player,{x:3000,y:0,z:0,heading:0,pitch:0,bank:0});
      Object.assign(sim.enemy,{x:3000,y:0,z:-900,heading:180,pitch:0,bank:0});
      s.cinemaTracking=null;s.camera.position.set(3000,180,1200);s.camera.lookAt(3000,0,-450);
      const render=s.renderer.render;let hiddenDuringPOV=false,found=false;
      s.renderer.render=(scene,camera)=>{if(camera===s.camera&&s.cinemaDirector?.active===3)hiddenDuringPOV=!s.ships.Enterprise.visible;};
      try{for(let i=0;i<2400;i++){s.update(.05);if(s.cinemaDirector.active===3){found=true;break;}}}finally{s.renderer.render=render;}
      s.update(0);
      return {found,hiddenDuringPOV,restored:s.ships.Enterprise.visible,liveShuttles:s.cinemaShuttlePoses.filter(p=>p.active).length};
    });
    assert(result.found&&result.hiddenDuringPOV&&result.restored,JSON.stringify(result));
    assert.equal(result.liveShuttles,0,'POV does not falsely illuminate a camera shuttle');
    await page.waitForFunction(()=>document.getElementById('cinema-tactical-title').textContent.includes('ENT POV'));
    await page.waitForFunction(()=>!!window.battleScene.cinemaTactical3D);
    assert(await page.evaluate(()=>!!window.battleScene.enterpriseViewscreen?.texture),'forward footage has a viewscreen surround in the rendered canvas');
    assert(await page.evaluate(()=>window.battleScene.cinemaTactical3D.models.find(model=>model.name==='Enterprise').group.visible),'Enterprise remains in the tactical inset');
    await page.screenshot({path:path.resolve(__dirname,'../exports/enterprise-cinema-pov.png'),fullPage:true});
    assert.deepEqual(errors,[]);console.log('Enterprise forward cut renders, labels its feed and preserves tactical visibility.');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
