const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  const view=await page.locator('#battle-screen').boundingBox(),welcome=await page.locator('#launch-card').boundingBox();
  const helm=await page.locator('.helm').boundingBox(),rail=await page.locator('.yorktown-rail').boundingBox();
  assert(view.y+view.height<=helm.y+1&&view.x+view.width<=rail.x,'viewscreen retains the original upper-left grid area');
  assert(Math.abs(welcome.x+welcome.width/2-view.x-view.width/2)<1&&Math.abs(welcome.y+welcome.height/2-view.y-view.height/2)<1,'welcome stays centered in the upper-left viewscreen');
  await page.screenshot({path:'exports/console-docks-upper-left-welcome.png'});
  await page.click('#quick-battle');
  await page.waitForTimeout(5300);await assertPanels(true);
  const toolbar=page.locator('.view-bottom'),original=await toolbar.boundingBox();
  assert(Math.abs(original.y+original.height-1000)<1,'toolbar sits on the actual bottom edge, including letterboxed windows');
  const running=await page.evaluate(()=>window.battle.running);
  await page.keyboard.press('Escape');await page.waitForTimeout(350);await assertPanels(false);
  assert.equal(await page.evaluate(()=>window.battle.running),running,'Escape does not pause the game');
  assert.deepEqual(await toolbar.boundingBox(),original,'toolbar stays in its original location');
  await assertCaptionClear();
  assert(await toolbar.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit&&el.contains(hit);}), 'toolbar remains reachable outside the upper-left viewscreen');
  await page.mouse.move(1438,400);await page.mouse.move(700,998);await page.waitForTimeout(5300);await assertPanels(false);
  await page.screenshot({path:'exports/console-docks-escape-hidden.png'});
  await page.keyboard.press('Escape');await page.waitForTimeout(350);await assertPanels(true);
  await page.evaluate(()=>{window.battle.running=false;});
  for(const mode of ['chase','tactical','cinematic']){
    await page.click('[data-camera="'+mode+'"]');
    await page.evaluate(()=>window.battleScene.update(0,true));
    const before=await captureView();
    await page.keyboard.press('Escape');await page.waitForTimeout(350);
    const expanded=await captureView();
    if(mode!=='cinematic')await assertCaptionClear();
    assert(expanded.width>before.width&&expanded.height>before.height,'hidden consoles expose a wider and taller space view');
    before.points.forEach((point,i)=>point.forEach((value,axis)=>assert(Math.abs(value-expanded.points[i][axis])<.2,mode+' retains existing world-point pixels')));
    assert.deepEqual(expanded.position,before.position,mode+' keeps its physical camera position');
    await page.screenshot({path:'exports/console-expanded-'+mode+'.png'});
    await page.keyboard.press('Escape');await page.waitForTimeout(350);
    const restored=await captureView();
    before.points.forEach((point,i)=>point.forEach((value,axis)=>assert(Math.abs(value-restored.points[i][axis])<.2,mode+' restores its original frame without a jump')));
  }
  await page.click('#toggle-ship-panels');await page.waitForTimeout(350);await assertPanels(false);
  await page.click('#toggle-ship-panels');await page.waitForTimeout(350);await assertPanels(true);
  await page.click('#help');assert(await page.locator('#briefing').evaluate(el=>el.open));
  await page.keyboard.press('Escape');await assertPanels(true);assert.equal(await page.locator('#briefing').evaluate(el=>el.open),false);
  await page.setViewportSize({width:2560,height:1280});await page.waitForTimeout(700);
  await page.click('[data-camera="chase"]');
  assert(await page.locator('#game-shell').evaluate(el=>Number(el.style.getPropertyValue('--game-scale'))>.8),'large windows retain readable console sizes');
  await page.keyboard.press('Escape');await page.waitForTimeout(400);
  await assertCaptionClear();
  await page.screenshot({path:'exports/console-expanded-wide-window.png'});
  await page.keyboard.press('Escape');await page.waitForTimeout(400);
  assert(await page.locator('#game-shell').evaluate(el=>Number(el.style.getPropertyValue('--game-scale'))>.8),'repeated toggles cannot inflate and shrink the layout');
  assert.deepEqual(errors,[]);console.log('Escape docks: no timer or edge reveal, keyboard/toolbar toggles, dialog handling, and toolbar location passed.');
  async function assertPanels(visible){assert.equal(await page.locator('#toggle-ship-panels').getAttribute('aria-pressed'),String(visible));assert.equal(await page.locator('.helm').evaluate(el=>el.inert),!visible);assert.equal(await page.locator('.yorktown-rail').evaluate(el=>el.inert),!visible);}
  async function assertCaptionClear(){
    const bar=await page.locator('.view-bottom').boundingBox();
    for(const selector of ['.ship-caption','.visual-telemetry']){
      const box=await page.locator(selector).boundingBox();assert(box&&box.y+box.height<bar.y-5,selector+' remains above the bottom toolbar with panels hidden');
      assert.equal(await page.locator(selector).evaluate(el=>getComputedStyle(el).visibility),'visible');
    }
  }
  async function captureView(){return page.evaluate(()=>{
    const s=window.battleScene,r=s.host.getBoundingClientRect(),T=s.T;
    const points=Object.values(s.ships).flatMap(ship=>[ship.position.clone(),ship.position.clone().add(new T.Vector3(40,20,-30))]).map(point=>{point.project(s.camera);return [r.x+(point.x+1)*r.width/2,r.y+(1-point.y)*r.height/2];});
    return {width:r.width,height:r.height,points,position:s.camera.position.toArray(),aspect:s.camera.aspect,reference:s.panelViewFraming,projection:s.camera.projectionMatrix.elements.slice(),host:[s.host.clientWidth,s.host.clientHeight]};
  });}
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
