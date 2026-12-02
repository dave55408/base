const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{const AudioClass=window.Audio;window.demoAudioPlayers=[];window.Audio=function(...args){const player=new AudioClass(...args);window.demoAudioPlayers.push(player);return player;};window.Audio.prototype=AudioClass.prototype;window.demoComputerCalls=[];if(window.speechSynthesis){const speak=window.speechSynthesis.speak.bind(window.speechSynthesis);window.speechSynthesis.speak=line=>{window.demoComputerCalls.push(line.text);return speak(line);};}});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene&&!!window.BattlePanelDocks);
  const demoButton=await page.locator('#launch-demo').boundingBox(),freeFlight=await page.locator('#launch-practice').boundingBox();
  assert(demoButton.x>=freeFlight.x+freeFlight.width&&Math.abs(demoButton.y+demoButton.height/2-freeFlight.y-freeFlight.height/2)<1,'Demo Mode sits to the right of Free Flight in the same row');
  await page.screenshot({path:'exports/demo-mode-welcome.png'});
  const initial=await page.evaluate(()=>({panels:window.BattlePanelDocks.visible,best:document.getElementById('best-guess-state').textContent}));
  // Reproduce the user's already-collapsed Cinema panels.
  await page.evaluate(()=>{for(const id of ['cinema-tactical-title','cinema-camera-title'])document.getElementById(id).dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));});
  await page.click('#launch-demo');
  await page.waitForFunction(()=>window.battle.running&&window.battleScene.mode==='cinematic'&&document.getElementById('launch-card').hidden);
  const state=await page.evaluate(()=>({style:window.battle.turn.bestGuessStyle,captain:window.battle.captainEnabled,takeOver:document.getElementById('take-it-from-here').checked,panels:window.BattlePanelDocks.visible,tactical:document.getElementById('cinema-tactical-body').hidden,operator:document.getElementById('cinema-camera-body').hidden}));
  assert.deepEqual(state,{style:'aggressive',captain:true,takeOver:true,panels:false,tactical:true,operator:true});
  await page.waitForFunction(()=>window.demoAudioPlayers.some(audio=>audio.src.includes('Welcome%20introduction_short_Declan')&&!audio.paused));
  const link=page.locator('#exit-demo-mode'),box=await link.boundingBox(),button=await page.locator('#view-chase').boundingBox();assert(Math.abs(box.x+box.width/2-720)<1&&Math.abs(box.y+box.height/2-button.y-button.height/2)<1,'exit link is centered horizontally and aligned with the other toolbar buttons');
  assert(await link.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;}),'exit link is clickable above the toolbar');
  await page.waitForTimeout(350);
  await page.screenshot({path:'exports/demo-mode-running.png'});
  await page.evaluate(()=>{const intro=window.demoAudioPlayers.find(audio=>audio.src.includes('Welcome%20introduction_short_Declan')&&!audio.paused);if(intro){intro.pause();intro.onended?.();}window.battle.finishPass();});
  await page.waitForFunction(()=>window.battle.turn.number===2&&window.battle.maneuvering);
  await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.demoComputerCalls.length),0,'computer stays silent after the introduction and into later demo turns');
  await page.click('#exit-demo-mode');await page.waitForFunction(()=>!window.battle.running&&!document.getElementById('launch-card').hidden);
  assert.equal(await link.isVisible(),false);assert.equal(await page.evaluate(()=>window.battleScene.mode),'chase');
  assert.equal(await page.evaluate(()=>window.BattlePanelDocks.visible),initial.panels);assert.equal(await page.textContent('#best-guess-state'),initial.best);
  assert.equal(await page.locator('#cinema-tactical-body').evaluate(el=>el.hidden),true);assert.equal(await page.locator('#cinema-camera-body').evaluate(el=>el.hidden),true);
  // A second demo starts cleanly and its exit remains reachable in fullscreen.
  await page.click('#launch-demo');await page.locator('#battle-screen').evaluate(el=>el.requestFullscreen());
  await page.waitForFunction(()=>!!document.fullscreenElement);assert(await link.isVisible());
  await page.click('#exit-demo-mode');await page.waitForFunction(()=>!document.fullscreenElement&&!window.battle.running&&!document.getElementById('launch-card').hidden);
  assert.deepEqual(errors,[]);console.log('Demo Mode: Aggressive takeover, Cinema, hidden/collapsed panels, Declan intro, bottom exit, restored settings, and fullscreen exit passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
