export function createAircraftPicker(onSelect,onToggleFloats){
  const nav=document.getElementById('aircraft-picker');
  for(const [id,label,color,title] of [
    ['silver-red','Red Cessna','#bd1825','Cessna 150'],['classic','Green Cessna','#235d59','Cessna 150'],
    ['jet','Jet','#91a3b0','Northrop F-5E Tiger II'],['dc3','DC-3','#c8d0d9','Douglas DC-3'],
  ]){
    const button=document.createElement('button');button.type='button';button.dataset.aircraft=id;button.title=title;button.setAttribute('aria-pressed',String(id==='silver-red'));
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 64 48');icon.setAttribute('aria-hidden','true');
    const shape=(d,fill)=>{const p=document.createElementNS(icon.namespaceURI,'path');p.setAttribute('d',d);p.setAttribute('fill',fill);icon.append(p);};
    if(id==='jet'){
      shape('M32 2 36 20 58 35 57 40 37 34 36 40 44 45 42 47 32 43 22 47 20 45 28 40 27 34 7 40 6 35 28 20Z',color);
      shape('M31 10Q32 7 33 10L34 22Q32 25 30 22Z','#203c4b');
    }else if(id==='dc3'){
      shape('M32 2C34.5 2.8 36 6 36 10L36.5 14 59.5 22Q63 23.5 62 26Q61.5 28 58.5 28L36 27.5Q35.2 33 34.3 36L40.5 39.5Q43 41 42.6 44Q42.5 46 39.7 46L34 45.6 32 47 30 45.6 24.3 46Q21.5 46 21.4 44Q21 41 23.5 39.5L29.7 36Q28.8 33 28 27.5L5.5 28Q2.5 28 2 26Q1 23.5 4.5 22L27.5 14 28 10C28 6 29.5 2.8 32 2Z',color);
      shape('M24.5 11.5Q27 11.5 27 14L26.8 19.5Q26.5 21.5 24.5 23Q22.5 21.5 22.2 19.5L22 14Q22 11.5 24.5 11.5ZM39.5 11.5Q42 11.5 42 14L41.8 19.5Q41.5 21.5 39.5 23Q37.5 21.5 37.2 19.5L37 14Q37 11.5 39.5 11.5Z','#95a4b3');
      shape('M29 10L32 7 35 10 35 12 32 9.5 29 12ZM22 14Q22 11.5 24.5 11.5Q27 11.5 27 14ZM37 14Q37 11.5 39.5 11.5Q42 11.5 42 14ZM32 34 33 43 32 46 31 43Z','#203c4b');
    }else{
      shape('M4 18 28 15 28 8Q28 3 32 3Q36 3 36 8L36 15 60 18 60 24 36 24 35 36 43 39 43 43 33 41 31 41 21 43 21 39 29 36 28 24 4 24Z',id==='silver-red'?'#cbd0d4':'#f0dfb8');
      shape('M30 8H34V36H30ZM4 18H9V24H4ZM55 18H60V24H55ZM21 41 31 39 33 39 43 41 43 43 33 41 31 41 21 43Z',color);
    }
    button.append(icon,document.createTextNode(label));
    button.addEventListener('click',()=>{onSelect(id);for(const b of nav.querySelectorAll('[data-aircraft]'))b.setAttribute('aria-pressed',String(b===button));if(!nav.closest('dialog'))button.blur();});
    button.addEventListener('keydown',event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();});nav.append(button);
  }
  const floats=document.createElement('button');
  floats.type='button';floats.id='aircraft-floats';floats.textContent='Floats';
  floats.title='Toggle pontoons on the selected aircraft';
  floats.setAttribute('aria-pressed','false');
  floats.addEventListener('click',()=>{
    onToggleFloats(floats.getAttribute('aria-pressed')!=='true');
    if(!nav.closest('dialog'))floats.blur();
  });
  floats.addEventListener('keydown',event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();});
  nav.append(floats);
}
