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
    await page.waitForFunction(()=>window.battleScene.cinemaShuttlePoses?.length===3);
    const result=await page.evaluate(()=>{
      const s=window.battleScene,sim=window.battle;sim.running=false;
      Object.assign(sim.player,{x:2820,y:0,z:0});Object.assign(sim.enemy,{x:3180,y:0,z:0});sim.turn.phase='attack';sim.turn.navigation??={};sim.turn.navigation.stage='attack';sim.turn.navigation.flyPast=null;
      s.cinemaTracking=null;s.camera.position.set(3000,180,1200);s.camera.lookAt(3000,0,0);
      const render=s.renderer.render;s.renderer.render=()=>{};
      try{for(let i=0;i<400;i++)s.update(.05);}finally{s.renderer.render=render;}
      s.update(0);return {poses:s.cinemaShuttlePoses.map(p=>({label:p.label,active:p.active})),cuts:s.cinemaDirector.cuts};
    });
    assert.equal(result.poses.length,3);assert(result.cuts>0);assert.equal(result.poses.filter(p=>p.active).length,1);
    for(const [index,id] of [[0,'cinema-take-a'],[1,'cinema-take-b'],[2,'cinema-take-c']]){
      await page.click('#'+id);
      await page.waitForFunction(index=>{
        const s=window.battleScene;
        return s.cinemaDirector.manual===index&&s.cinemaDirector.active===index&&s.cinemaShuttlePoses[index].active&&s.camera.position.distanceTo(s.cinemaShuttlePoses[index].position)<1e-8;
      },index);
      await page.waitForFunction(id=>document.getElementById(id).getAttribute('aria-pressed')==='true',id);
      if(index===0)assert(await page.evaluate(()=>{
        const s=window.battleScene;
        return Object.values(s.ships).every(ship=>s.cinemaSubjectBounds.get(ship).every(corner=>{
          const point=ship.localToWorld(corner.clone()).project(s.camera);return Math.abs(point.x)<.98&&Math.abs(point.y)<.98;
        }));
      }),'Camera A keeps both complete rendered ships in frame');
      assert.equal(await page.evaluate(index=>window.battleScene.cinemaTactical3D.shuttles[index].material.color.getHex(),index),0x39ff68);
      assert(await page.evaluate(index=>window.battleScene.cinemaTactical3D.shuttles.every((shuttle,i)=>shuttle.solid.visible===(i===index)&&shuttle.outline.visible===(i!==index)),index),'only the live shuttle is solid; other cameras use colored outlines');
      assert(await page.evaluate(()=>Math.abs(window.battleScene.cinemaSecondTracking.lensZoom-window.battleScene.cinemaThirdTracking.lensZoom)<1e-10),'B and C maintain a matched focal length');
      assert(await page.evaluate(index=>window.battleScene.cinemaTactical3D.shuttles.every((shuttle,i)=>shuttle.volume.visible&&shuttle.volume.geometry.attributes.position.count===12&&shuttle.arc.geometry.attributes.position.count===16&&shuttle.volume.material.color.getHex()===(i===index?0x39ff68:[0xeab273,0x80dce8,0xe3a5ff][i])),index),'each camera has a 3D viewing volume and the live volume is green');
    }
    await page.click('#cinema-take-auto');await page.waitForFunction(()=>window.battleScene.cinemaDirector.manual===null);
    await page.waitForFunction(()=>window.battleScene.cinemaTactical3D.guides.visible);
    assert(await page.evaluate(()=>window.battleScene.cinemaTactical3D.guides.material.opacity<.3));
    await page.click('#spatial-guides');await page.waitForFunction(()=>!window.battleScene.cinemaTactical3D.guides.visible);
    assert(await page.evaluate(()=>window.battleScene.spatialEnabled),'Cinema grid toggle preserves Chase preference');
    await page.click('#spatial-guides');await page.waitForFunction(()=>window.battleScene.cinemaTactical3D.guides.visible);
    await page.screenshot({path:path.resolve(__dirname,'../exports/dual-camera-cinema.png')});
    await page.click('[data-camera="chase"]');await page.waitForFunction(()=>window.battleScene.spatial.grid.visible);
    assert(await page.evaluate(()=>window.battleScene.spatial.grid.material.opacity<=.12));
    await page.click('#spatial-guides');await page.waitForFunction(()=>!window.battleScene.spatial.grid.visible);
    await page.click('#spatial-guides');await page.waitForFunction(()=>window.battleScene.spatial.grid.visible);
    await page.screenshot({path:path.resolve(__dirname,'../exports/chase-faint-grid.png')});
    await page.click('[data-camera="tactical"]');
    await page.waitForFunction(()=>window.battleScene.tacticalSecondShuttle?.visible&&window.battleScene.tacticalThirdShuttle?.visible);
    assert(await page.evaluate(()=>window.battleScene.tacticalShuttle.visible));
    await page.screenshot({path:path.resolve(__dirname,'../exports/dual-camera-tactical.png')});
    assert.deepEqual(errors,[]);console.log('Three shuttles render, manual takes select every feed, and both faint grids toggle independently.',result);
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
