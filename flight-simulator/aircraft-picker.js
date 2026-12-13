export function createAircraftPicker(onSelect,onToggleFloats){
  const nav=document.getElementById('aircraft-picker');
  for(const [id,label,color] of [['silver-red','Red Cessna','#bd1825'],['classic','Green Cessna','#235d59'],['jet','Jet','#91a3b0']]){
    const button=document.createElement('button');button.type='button';button.dataset.aircraft=id;button.title=id==='jet'?'Northrop F-5E Tiger II':'Cessna 150';button.setAttribute('aria-pressed',String(id==='silver-red'));
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 64 48');icon.setAttribute('aria-hidden','true');
    const shape=(d,fill)=>{const p=document.createElementNS(icon.namespaceURI,'path');p.setAttribute('d',d);p.setAttribute('fill',fill);icon.append(p);};
    if(id==='jet'){
      shape('M32 2 36 20 58 35 57 40 37 34 36 40 44 45 42 47 32 43 22 47 20 45 28 40 27 34 7 40 6 35 28 20Z',color);
      shape('M31 10Q32 7 33 10L34 22Q32 25 30 22Z','#203c4b');;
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
