/* Classic-script boot works with both file:// and the local HTTP server. */
(() => {
  const loading=document.getElementById('loading'),brand=loading.querySelector('.screen-brand');let finished=false;
  const timer=setTimeout(()=>fail('The first frame is taking too long. Try reloading the game or opening it in Chrome or Edge.'),30000);
  function fail(message){
    if(finished)return;clearTimeout(timer);loading.hidden=false;loading.replaceChildren(brand);
    const title=document.createElement('strong');title.textContent='The valley couldn’t open.';
    const details=document.createElement('small');details.textContent=message;details.style.cssText='max-width:430px;text-align:center;line-height:1.8;padding:0 20px';
    const retry=document.createElement('button');retry.className='primary';retry.textContent='RELOAD THE GAME ↗';retry.onclick=()=>location.reload();
    loading.append(title,details,retry);
  }
  window.AlpineBoot={
    complete(){finished=true;clearTimeout(timer);loading.hidden=true;},
    fail,
    progress(message){if(!finished)loading.querySelector('small').textContent=message;}
  };
  window.addEventListener('error',()=>{if(!finished)fail('Something interrupted startup. Reload the game; if it happens again, try Chrome or Edge.');});
  window.addEventListener('unhandledrejection',()=>{if(!finished)fail('Something interrupted startup. Reload the game and try again.');});
  const script=document.createElement('script');script.src='game.bundle.js';
  script.onerror=()=>fail('The game files could not be loaded. Keep this page and game.bundle.js in the same folder, then reload.');
  document.body.append(script);
})();
