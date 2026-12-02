const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#plan-attack');await page.locator('#take-it-from-here').check();await page.click('#preset-strong');
  await page.waitForFunction(()=>window.battle.running&&!document.getElementById('plan-wizard').open);
  const plans=[await page.evaluate(()=>({style:window.battle.turn.bestGuessStyle,routes:[...window.battle.turn.maneuvers]}))];
  for(let number=2;number<=6;number++){
    await page.evaluate(()=>window.battle.finishPass());await page.waitForFunction(number=>window.battle.turn.number===number&&window.battle.maneuvering,number);
    plans.push(await page.evaluate(()=>({style:window.battle.turn.bestGuessStyle,routes:[...window.battle.turn.maneuvers]})));
  }
  assert(plans.every(p=>p.style==='strong'));assert(new Set(plans.map(p=>JSON.stringify(p.routes))).size>=5);
  assert(plans.some(p=>p.routes.includes('above'))&&plans.some(p=>p.routes.includes('below')));
  assert(plans.every(p=>!p.routes.includes('ram')));assert.deepEqual(errors,[]);
  console.log('Take it from here keeps Strong selected and cycles distinct valid maneuver plans including above and below.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
