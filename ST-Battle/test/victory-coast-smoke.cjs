const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
  try{
    browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
    const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
    const result=await page.evaluate(()=>{
      const s=window.battleScene,sim=window.battle,T=s.T;sim.running=false;
      Object.assign(sim.player,{x:3000,y:0,z:0,heading:43,pitch:15,speed:180,hull:100});
      Object.assign(sim.enemy,{x:3000,y:0,z:-900,heading:180,pitch:0,speed:100,hull:0});
      sim.result='victory';s.event({type:'destroyed',ship:'Yorktown'});
      const pieces=s.effects.filter(fx=>fx.kind==='debris'),initial=pieces.map(fx=>fx.object.position.clone());
      const saved=JSON.stringify(sim.player),time=sim.time,render=s.renderer.render;s.renderer.render=()=>{};
      try{for(let i=0;i<160;i++)s.update(.1);}finally{s.renderer.render=render;}
      const d=Battle.direction(sim.player),expected=new T.Vector3(3000,0,0).addScaledVector(new T.Vector3(d.x,d.y,d.z),180*16);
      const stable=JSON.stringify(sim.player)===saved&&sim.time===time;
      const retained=pieces.every(fx=>s.effects.includes(fx));
      const ballistic=pieces.every((fx,i)=>fx.object.position.distanceTo(initial[i].clone().addScaledVector(fx.velocity,16))<1e-6);
      const accurate=s.ships.Enterprise.position.distanceTo(expected)<1e-6;
      const before=s.ships.Enterprise.position.clone();s.update(0);const paused=s.ships.Enterprise.position.distanceTo(before)<1e-8;
      sim.replayShot={destructionElapsed:2};s.updateVictoryCoast(0);const seek=s.victoryCoast.elapsed===2;
      sim.result=null;sim.replayShot=null;s.updateVictoryCoast(0);const cleared=s.victoryCoast===null;
      return {stable,retained,ballistic,accurate,paused,seek,cleared,count:pieces.length};
    });
    for(const key of ['stable','retained','ballistic','accurate','paused','seek','cleared'])assert(result[key],JSON.stringify(result));
    assert.deepEqual(errors,[]);console.log('Victory retains ship momentum and scattering wreckage beyond the end-screen delay:',result);
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
