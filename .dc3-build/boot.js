/* Classic-script boot works with both file:// and the local HTTP server. */
(() => {
  const loading=document.getElementById('loading'),content=loading.querySelector('.loading-content'),brand=content.querySelector('.screen-brand');let finished=false;
  const timer=setTimeout(()=>fail('The first frame is taking too long. Reload the game or try another browser.'),30000);
  function fail(message){
    if(finished)return;clearTimeout(timer);loading.hidden=false;content.replaceChildren(brand);
    const title=document.createElement('strong');title.textContent='The valley couldn’t open.';
    const details=document.createElement('small');details.textContent=message;details.style.lineHeight='1.8';
    const retry=document.createElement('button');retry.className='primary';retry.textContent='RELOAD THE GAME ↗';retry.onclick=()=>location.reload();
    content.append(title,details,retry);
  }
  window.AlpineBoot={
    complete(){finished=true;clearTimeout(timer);loading.hidden=true;},
    fail,
    progress(message){
      if(finished)return;
      const details=content.querySelector('small');
      details.textContent=message;
      details.hidden=false;
    }
  };
  window.addEventListener('error',()=>{if(!finished)fail('Something interrupted startup. Reload the game to try again.');});
  window.addEventListener('unhandledrejection',()=>{if(!finished)fail('Something interrupted startup. Reload the game and try again.');});
  const script=document.createElement('script');script.src='game.bundle.js';
  script.onerror=()=>fail(location.protocol==='file:'||location.protocol==='content:'
    ?'The browser could not load the game files. Open the game from a web address, or keep index.html and game.bundle.js in the same folder.'
    :'The browser could not load game.bundle.js from this web address. Check that the game files are available, then reload.');
  document.body.append(script);
})();
