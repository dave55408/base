function makeSilhouette(){
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 64 48');
  icon.setAttribute('aria-hidden','true');
  const shape=(d,fill)=>{
    const path=document.createElementNS(icon.namespaceURI,'path');
    path.setAttribute('d',d);
    path.setAttribute('fill',fill);
    icon.append(path);
  };
  return {icon,shape};
}

export function createAircraftPicker(onSelect,onToggleFloats){
  const picker=document.getElementById('aircraft-picker');
  const primary=document.getElementById('aircraft-primary'),other=document.getElementById('aircraft-other');
  const buttons=[],customButtons=[];
  for(const [id,label,color,title,custom] of [
    ['silver-red','Red Cessna','#bd1825','Cessna 150'],['classic','Green Cessna','#235d59','Cessna 150'],
    ['jet','"Fast-Cessna" Jet','#91a3b0','Northrop F-5E Tiger II',true],
    ['gooney','Gooney Bird','#e0dac8','Gooney Bird',true],
    ['dc3','DC-3','#c8d0d9','Douglas DC-3'],
    ['c130','C-130 Hercules','#a8adb3','Lockheed C-130 Hercules'],
    ['max8','737 MAX 8','#e9efee','Boeing 737 MAX 8 · 39.47 m long · 35.92 m span · 12.30 m high · 82,644 kg MTOW'],
  ]){
    const button=document.createElement('button');button.type='button';button.dataset.aircraft=id;button.title=title;button.setAttribute('aria-pressed',String(id==='silver-red'));
    const {icon,shape}=makeSilhouette();
    if(id==='jet'){
      shape('M32 2 36 20 58 35 57 40 37 34 36 40 44 45 42 47 32 43 22 47 20 45 28 40 27 34 7 40 6 35 28 20Z',color);
      shape('M31 10Q32 7 33 10L34 22Q32 25 30 22Z','#203c4b');
    }else if(id==='dc3'){
      shape('M32 2C34.5 2.8 36 6 36 10L36.5 14 59.5 22Q63 23.5 62 26Q61.5 28 58.5 28L36 27.5Q35.2 33 34.3 36L40.5 39.5Q43 41 42.6 44Q42.5 46 39.7 46L34 45.6 32 47 30 45.6 24.3 46Q21.5 46 21.4 44Q21 41 23.5 39.5L29.7 36Q28.8 33 28 27.5L5.5 28Q2.5 28 2 26Q1 23.5 4.5 22L27.5 14 28 10C28 6 29.5 2.8 32 2Z',color);
      shape('M24.5 11.5Q27 11.5 27 14L26.8 19.5Q26.5 21.5 24.5 23Q22.5 21.5 22.2 19.5L22 14Q22 11.5 24.5 11.5ZM39.5 11.5Q42 11.5 42 14L41.8 19.5Q41.5 21.5 39.5 23Q37.5 21.5 37.2 19.5L37 14Q37 11.5 39.5 11.5Z','#95a4b3');
      shape('M29 10L32 7 35 10 35 12 32 9.5 29 12ZM22 14Q22 11.5 24.5 11.5Q27 11.5 27 14ZM37 14Q37 11.5 39.5 11.5Q42 11.5 42 14ZM32 34 33 43 32 46 31 43Z','#203c4b');
    }else if(id==='gooney'){
      shape('M3 25 21 21 43 21 61 25 62 30 43 28 21 28 2 30Z','#a5aca0');
      shape('M7 18 26 14 38 14 57 18 58 24 38 22 26 22 6 24Z',color);
      shape('M32 3Q36 4 37 11L36 36 45 39 46 43 35 42 32 46 29 42 18 43 19 39 28 36 27 11Q28 4 32 3Z',color);
      shape('M29 10 32 7 35 10 35 12 32 11 29 12ZM31 34H33L34 43 32 46 30 43Z','#285951');
      shape('M18 12Q21 11 22 15L22 22Q21 25 19 24L17 22 17 15ZM46 12Q43 11 42 15L42 22Q43 25 45 24L47 22 47 15Z','#53756a');
      shape('M13 11H26V13H13ZM38 11H51V13H38Z','#203c4b');
    }else if(id==='c130'){
      shape('M32 1Q36 2 37 9L37 15 61 16 61 23 37 23 37 35 46 38 46 42 35 41 32 46 29 41 18 42 18 38 27 35 27 23 3 23 3 16 27 15 27 9Q28 2 32 1Z',color);
      shape('M10 13H15V25H10ZM20 12H25V25H20ZM39 12H44V25H39ZM49 13H54V25H49Z','#69757e');
      shape('M6 13H19V14H6ZM16 12H29V13H16ZM35 12H48V13H35ZM45 13H58V14H45ZM28 8L32 6 36 8 36 10H28Z','#26353d');
    }else if(id==='max8'){
      shape('M32 1Q36 3 36 10V18L60 33 62 37 36 28V38L45 45 44 47 32 43 20 47 19 45 28 38V28L2 37 4 33 28 18V10Q28 3 32 1Z',color);
      shape('M21 17Q24 16 25 19V27Q23 29 21 27ZM39 19Q40 16 43 17V27Q41 29 39 27ZM31 33H33V46H31Z','#208991');
      shape('M29 8 32 6 35 8 34 10 32 9 30 10Z','#123151');
    }else{
      shape('M4 18 28 15 28 8Q28 3 32 3Q36 3 36 8L36 15 60 18 60 24 36 24 35 36 43 39 43 43 33 41 31 41 21 43 21 39 29 36 28 24 4 24Z',id==='silver-red'?'#cbd0d4':'#f0dfb8');
      shape('M30 8H34V36H30ZM4 18H9V24H4ZM55 18H60V24H55ZM21 41 31 39 33 39 43 41 43 43 33 41 31 41 21 43Z',color);
    }
    button.append(icon,document.createTextNode(label));
    button.addEventListener('click',()=>{onSelect(id);for(const b of picker.querySelectorAll('[data-aircraft]'))b.setAttribute('aria-pressed',String(b===button));if(!picker.closest('dialog'))button.blur();});
    button.addEventListener('keydown',event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();});
    const group=['silver-red','classic'].includes(id)?primary:other;
    group.append(button);
    buttons.push(button);
    if(custom)customButtons.push(button);
  }
  function showCustomAircraft(show){
    for(const button of customButtons){
      button.hidden=!show;
      button.removeAttribute('aria-keyshortcuts');
    }
    buttons.filter(button=>!button.hidden).forEach((button,index)=>{
      button.setAttribute('aria-keyshortcuts',String(index+1));
    });
  }
  showCustomAircraft(false);
  const floats=document.createElement('button');
  floats.type='button';floats.id='aircraft-floats';
  const {icon,shape}=makeSilhouette();
  shape('M16 36H48L55 34L53 38L40 40H16L12 38Z','#78949b');
  shape('M29 26H32L24 40H21ZM44 27H47L42 40H39Z','#b0bec3');
  shape('M4 23L9 21L6 11H11L18 20L25 20L30 13H43L48 20L56 21Q62 22 59 27L54 29H37L21 26L5 26Z','#e7ecea');
  shape('M25 12Q26 10 29 10H48Q50 10 50 12L46 14H25Z','#f7f6e8');
  shape('M30 16H36V21H27ZM38 16H42L46 21H38Z','#315461');
  shape('M19 24H43L53 23H58V25L52 26H37Z','#b74742');
  shape('M60 17Q62 17 62 21V29Q62 32 60 32Z','#9aadb3');
  shape('M13 40Q16 39 20 39H52L58 37L56 42L45 44H15L9 42Z','#c4d3d6');
  floats.append(icon,document.createTextNode('Floats'));
  floats.title='Toggle pontoons on the selected aircraft';
  floats.setAttribute('aria-pressed','false');
  floats.addEventListener('click',()=>{
    onToggleFloats(floats.getAttribute('aria-pressed')!=='true');
    if(!picker.closest('dialog'))floats.blur();
  });
  floats.addEventListener('keydown',event=>{if(event.key===' '||event.key==='Enter')event.stopPropagation();});
  primary.append(floats);
  return showCustomAircraft;
}
