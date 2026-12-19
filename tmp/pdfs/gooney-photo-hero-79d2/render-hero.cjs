const {chromium}=require('../../../.dc3-build/node_modules/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',event=>{if(event.type()==='error')errors.push(event.text());});
    await page.goto(pathToFileURL(path.join(__dirname,'hero-photo.html')).href);
    const hero=await page.evaluate(()=>window.hero);
    assert.deepEqual(errors,[]);
    assert.ok(hero.length>120000);
    fs.writeFileSync(path.join(__dirname,'hero-photo.jpg'),Buffer.from(hero,'base64'));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
