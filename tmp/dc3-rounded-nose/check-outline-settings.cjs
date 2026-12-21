const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');

(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1000,height:720}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      const frames=[];
      window.requestAnimationFrame=callback=>frames.push(callback);
      window.stepFrame=()=>frames.splice(0).forEach(callback=>callback(performance.now()));
    });
    const url=pathToFileURL(process.argv[2]).href;
    const setup=async()=>{
      await page.goto(url);
      await page.waitForFunction(()=>Boolean(window.AlpineFlight),null,{polling:100,timeout:8000});
      await page.evaluate(()=>{
        AlpineFlight.renderer.render=()=>{};
        for(let i=0;i<3;i++)stepFrame();
        document.getElementById('start').click();
      });
    };
    const settings=page.locator('#mobile-settings');
    const open=()=>page.locator('#mobile-settings-button').click();
    const close=async name=>{
      await settings.getByRole('button',{name,exact:true}).click();
      await page.waitForFunction(()=>!document.getElementById('mobile-settings').open&&!AlpineFlight.state.paused,
        null,{polling:100,timeout:8000});
    };
    const checkbox=settings.getByRole('checkbox',{name:'Show custom airplanes'});
    const jet=settings.locator('[data-aircraft=jet]');
    const gooney=settings.locator('[data-aircraft=gooney]');
    const dc3=settings.locator('[data-aircraft=dc3]');
    const about=page.locator('#aircraft-about');
    const aboutLink=page.getByRole('button',{name:'About this aircraft'});
    const sectionNames=['History','Notable Facts','Sim Description'];
    const entryStarts={
      'Cessna 150':['Introduced by Cessna in 1958','It is one of the most popular flight-training aircraft','A lightweight, single-engine, high-wing trainer'],
      'Douglas DC-3':['First flown in December 1935','Often credited as the plane','A classic twin-engine radial taildragger'],
      'Lockheed C-130 Hercules':['Developed in the early 1950s','It holds the record for the longest continuous','A rugged, four-engine turboprop military transport'],
      'Boeing 737 MAX 8':['Launched in 2011','Its distinctive split-tip "Advanced Technology" winglets','A modern, narrow-body twinjet airliner'],
      'Northrop F-5E Tiger II':['In the game’s fictional history, the Jet started as a Cessna 150','The test pilots nicknamed it','A fast, responsive twinjet'],
      'Gooney Bird':['In the game’s fictional history, the Gooney Bird began','The mashup combines Cessna wing sections','A heavy experimental aircraft'],
    };
    async function checkAbout(title,useCloseButton=false){
      if(useCloseButton)await aboutLink.click();
      else{
        await aboutLink.focus();
        await page.keyboard.press('Enter');
      }
      assert.equal(await about.getByRole('heading',{level:2}).textContent(),title);
      assert.equal(await about.evaluate(dialog=>dialog.scrollTop),0);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'aircraft-about-content');
      assert.equal(await about.getByRole('heading',{level:2}).evaluate(title=>title.matches(':focus-visible')),false);
      if(entryStarts[title]){
        assert.deepEqual(await about.getByRole('heading',{level:3}).allTextContents(),sectionNames);
        const sections=await about.locator('#aircraft-about-details p').allTextContents();
        sections.forEach((text,index)=>assert.ok(text.startsWith(entryStarts[title][index])));
        if(title==='Boeing 737 MAX 8')assert.ok(sections[2].includes('reduce thrust early and use the speed brakes (J or the Speedbrake button)'));
        if(title==='Gooney Bird')assert.match(sections[1],/Cessna.*Jet.*DC-3.*Hercules.*737 MAX/);
        assert.equal(await about.locator('#aircraft-about-placeholder').isVisible(),false);
      }else{
        assert.equal(await about.locator('#aircraft-about-details').isVisible(),false);
        assert.equal(await about.locator('#aircraft-about-placeholder').textContent(),'A description of this airplane will go here.');
      }
      assert.equal(await page.evaluate(()=>AlpineFlight.state.paused),true);
      if(useCloseButton)await about.getByRole('button',{name:'Close'}).click();
      else await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!document.getElementById('aircraft-about').open
        &&document.activeElement.id==='world'&&!AlpineFlight.state.paused,null,{polling:100,timeout:8000});
      assert.equal(await aboutLink.evaluate(link=>link.matches(':focus-visible')),false);
    }
    await setup();
    assert.ok(await aboutLink.evaluate(link=>link.getBoundingClientRect().top>=link.previousElementSibling.getBoundingClientRect().bottom));
    await checkAbout('Cessna 150');
    await page.keyboard.press('2');
    await checkAbout('Cessna 150');
    await open();
    assert.equal(await checkbox.isChecked(),false);
    assert.equal(await jet.isVisible(),false);
    assert.equal(await gooney.isVisible(),false);
    assert.equal(await dc3.getAttribute('aria-keyshortcuts'),'3');
    assert.ok(await checkbox.evaluate(input=>input.closest('label').previousElementSibling.id==='flight-resolution'));
    await checkbox.check();
    assert.equal(await jet.isVisible(),true);
    assert.equal(await jet.getAttribute('aria-keyshortcuts'),'3');
    assert.equal(await gooney.isVisible(),true);
    assert.equal(await gooney.getAttribute('aria-keyshortcuts'),'4');
    await close('Cancel');
    await open();
    assert.equal(await checkbox.isChecked(),false);
    assert.equal(await jet.isVisible(),false);
    assert.equal(await gooney.isVisible(),false);
    await dc3.click();
    const nose=await page.evaluate(()=>{
      const {aircraft}=AlpineFlight;
      const fuselage=aircraft.group.getObjectByName('Tapered fuselage').geometry;
      fuselage.computeBoundingBox();
      const point=fuselage.attributes.position;
      const tip=new Set();
      for(let i=0;i<point.count;i++){
        if(point.getZ(i)===fuselage.boundingBox.min.z)tip.add([point.getX(i),point.getY(i),point.getZ(i)].map(value=>value.toFixed(6)).join(','));
      }
      const lamp=aircraft.landingLights.find(({light})=>light.name==='Nose landing light');
      aircraft.setLandingLights(true);
      return [AlpineFlight.state.airframe,[...tip],lamp.glow.visible];
    });
    assert.equal(nose[0],'dc3');
    assert.deepEqual(nose[1],['0.000000,0.155000,-9.955000']);
    assert.equal(nose[2],true);
    await checkbox.check();
    await gooney.click();
    assert.equal(await page.evaluate(()=>AlpineFlight.state.airframe),'gooney');
    await close('Done');
    await checkAbout('Gooney Bird');
    await setup();
    await page.keyboard.press('3');
    assert.equal(await page.evaluate(()=>AlpineFlight.state.airframe),'jet');
    await checkAbout('Northrop F-5E Tiger II');
    await page.keyboard.press('4');
    assert.equal(await page.evaluate(()=>AlpineFlight.state.airframe),'gooney');
    await open();
    assert.equal(await checkbox.isChecked(),true);
    await checkbox.uncheck();
    assert.equal(await jet.isVisible(),false);
    assert.equal(await gooney.isVisible(),false);
    await close('Done');
    await page.keyboard.press('3');
    assert.equal(await page.evaluate(()=>AlpineFlight.state.airframe),'dc3');
    await checkAbout('Douglas DC-3');
    await page.keyboard.press('4');
    await checkAbout('Lockheed C-130 Hercules');
    await page.keyboard.press('5');
    await checkAbout('Boeing 737 MAX 8');
    await page.setViewportSize({width:390,height:420});
    await checkAbout('Boeing 737 MAX 8',true);
    assert.deepEqual(errors,[]);
    console.log('Verified all aircraft descriptions, section order, placeholder handling, and the short-viewport dialog in the simulator.');
  }finally{
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
