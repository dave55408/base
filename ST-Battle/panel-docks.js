/* Escape toggles ship consoles together, independently of simulation state. */
(()=>{
  const shell=document.getElementById('game-shell');
  const panels=[...shell.querySelectorAll('main>.enterprise-console,.yorktown-rail')];
  const toggle=document.getElementById('toggle-ship-panels');
  const reference=document.getElementById('console-view-reference');
  let visible=true;
  shell.classList.add('console-docks');
  function syncView(){
    const width=reference.clientWidth,height=reference.clientHeight,rect=reference.getBoundingClientRect();
    if(!width||!height)return;
    shell.style.setProperty('--console-view-width',width+'px');
    shell.style.setProperty('--console-view-height',height+'px');
    const scene=window.battleScene;
    if(scene){
      const previous=scene.panelViewFraming;
      const next=visible?null:{width,height,visibleWidth:rect.width,visibleHeight:rect.height};
      if(JSON.stringify(previous)!==JSON.stringify(next)){scene.panelViewFraming=next;scene.resizeViewport();}
    }
  }
  new ResizeObserver(syncView).observe(reference);
  syncView();
  function togglePanels(){
    visible=!visible;
    shell.classList.toggle('enterprise-collapsed',!visible);
    shell.classList.toggle('yorktown-collapsed',!visible);
    // Keep keyboard focus reachable when its console disappears.
    if(!visible&&panels.some(panel=>panel.contains(document.activeElement)))toggle.focus();
    panels.forEach(panel=>panel.inert=!visible);
    toggle.setAttribute('aria-pressed',String(visible));
    syncView();
  }
  toggle.addEventListener('click',togglePanels);
  window.BattlePanelDocks={get visible(){return visible;},setVisible(value){if(visible!==!!value)togglePanels();}};
  window.addEventListener('keydown',event=>{
    if(event.key!=='Escape'&&event.code!=='Escape')return;
    // Dialogs and browser fullscreen retain their own Escape behavior.
    if(event.ctrlKey||event.altKey||event.metaKey||document.querySelector('dialog[open]')||document.fullscreenElement)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat)togglePanels();
  },true);
})();
