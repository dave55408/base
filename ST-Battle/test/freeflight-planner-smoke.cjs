const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#launch-practice');assert(await page.locator('#open-planner').isEnabled());
  await page.click('#open-planner');assert(await page.locator('#plan-wizard').evaluate(el=>el.open));assert.equal(await page.evaluate(()=>window.battle.running),false);
  assert((await page.textContent('#wizard-intro')).includes('Free Flight'));
  const takeover=page.locator('#take-it-from-here');assert(await takeover.isEnabled());
  await takeover.check();assert(await takeover.isChecked());
  assert.equal(await page.evaluate(()=>window.battle.freeFlight&&!window.battle.running&&!window.battle.captainEnabled),true);
  await takeover.uncheck();assert.equal(await takeover.isChecked(),false);
  await page.click('#preset-strong');assert(await page.locator('#wizard-commit').isEnabled());
  await page.click('#wizard-cancel');assert.equal(await page.evaluate(()=>window.battle.freeFlight&&window.battle.running),true);
  await page.evaluate(()=>window.battle.running=false);const positions=await page.evaluate(()=>[window.battle.player,window.battle.enemy].map(s=>[s.x,s.y,s.z,s.heading]));
  await page.click('#open-planner');await takeover.check();await page.click('#preset-strong');
  assert(await page.locator('#plan-wizard').evaluate(el=>el.open));assert.equal(await page.evaluate(()=>window.battle.freeFlight),true);
  await page.screenshot({path:'exports/freeflight-review-edit-plan.png'});
  await page.click('#wizard-commit');
  // Stop further motion, then inspect the transition rather than elapsed combat.
  await page.evaluate(()=>window.battle.running=false);
  assert.equal(await page.evaluate(()=>window.battle.freeFlight),false);assert.equal(await page.evaluate(()=>window.battle.turnBased),true);
  assert.equal(await page.evaluate(()=>window.battle.captainEnabled),true,'Take it from here enables the captain when the plan is committed');
  assert.equal(await page.locator('#plan-wizard').evaluate(el=>el.open),false);
  assert(await page.evaluate(()=>!!window.battle.turn.orders));assert.deepEqual(errors,[]);
  console.log('Free Flight planner opens, pauses, edits, cancels back to flight, and commits into combat.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
