import * as THREE from './vendor/three.module.js';
import {C150} from './aerodynamics.js';
import {jetInstrumentReadings} from './flight-instruments.js';

// A physical panel in the cabin; canvas artwork keeps its small instruments crisp.
export function makeCockpitPanel(){
  const group=new THREE.Group();group.name='Cessna-style cockpit dashboard';
  group.position.y=-.05;
  const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=720;
  const c=canvas.getContext('2d'),base=document.createElement('canvas');base.width=1600;base.height=720;
  const b=base.getContext('2d'),texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  const dark=new THREE.MeshStandardMaterial({color:0x161a1c,roughness:.78});
  const rim=new THREE.MeshStandardMaterial({color:0x34393b,roughness:.62});
  const silver=new THREE.MeshStandardMaterial({color:0xb8babe,roughness:.35,metalness:.65});
  function box(w,h,d,material,x,y,z,parent=group){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);parent.add(m);return m;}
  function tube(points,r=.012,parent=group,material=dark){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));const m=new THREE.Mesh(new THREE.TubeGeometry(curve,36,r,8,false),material);parent.add(m);return m;}
  const outline=new THREE.Shape();outline.moveTo(-.69,.22);outline.lineTo(.69,.22);outline.lineTo(.69,.65);outline.quadraticCurveTo(.68,.78,.52,.79);outline.quadraticCurveTo(0,.88,-.52,.79);outline.quadraticCurveTo(-.68,.78,-.69,.65);outline.closePath();
  const shell=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{depth:.09,bevelEnabled:true,bevelSize:.012,bevelThickness:.01,bevelSegments:3,steps:1}),rim);shell.position.z=-1.4;group.add(shell);
  const faceGeometry=new THREE.ShapeGeometry(outline,32),positions=faceGeometry.attributes.position,uv=faceGeometry.attributes.uv;
  for(let i=0;i<positions.count;i++)uv.setXY(i,(positions.getX(i)+.70)/1.4,(positions.getY(i)-.20)/.68);
  const face=new THREE.Mesh(faceGeometry,new THREE.MeshBasicMaterial({map:texture}));face.position.z=-1.294;face.name='Live instrument panel';group.add(face);
  tube([[-.70,.65,-1.31],[-.65,.77,-1.31],[-.44,.82,-1.31],[0,.85,-1.31],[.44,.82,-1.31],[.65,.77,-1.31],[.70,.65,-1.31]],.025);
  const lowerPanel=box(1.36,.07,.10,dark,0,.23,-1.275);lowerPanel.name='Lower throttle panel';
  // The two yokes share the real elevator and aileron positions.
  const yokes=[];
  for(const x of [-.36,.36]){
    const assembly=new THREE.Group();assembly.name=x<0?'Pilot yoke':'Copilot yoke';assembly.position.set(x,.50,-1.2);group.add(assembly);
    tube([[0,-.11,-.2],[0,-.03,0],[0,0,.06]],.018,assembly);
    const wheel=new THREE.Group();wheel.position.z=.06;assembly.add(wheel);
    tube([[-.14,.10,0],[-.145,-.035,0],[-.10,-.055,0],[0,-.035,.012],[.10,-.055,0],[.145,-.035,0],[.14,.10,0]],.018,wheel);
    box(.10,.09,.045,dark,0,0,.01,wheel);box(.064,.035,.004,rim,0,.006,.035,wheel);
    for(const side of [-1,1])box(.036,.018,.031,silver,side*.14,.105,0,wheel);
    yokes.push({assembly,wheel});
  }
  // Push/pull engine controls below the avionics, including the red mixture knob.
  for(const [x,color] of [[-.06,0x202224],[.035,0x202224],[.13,0xb91e24]]){
    const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.009,.009,.055,12),silver);shaft.rotation.x=Math.PI/2;shaft.position.set(x,.245,-1.20);shaft.name='Engine control shaft';group.add(shaft);
    const knob=new THREE.Mesh(new THREE.CylinderGeometry(.023,.023,.025,16),new THREE.MeshStandardMaterial({color,roughness:.55}));knob.rotation.x=Math.PI/2;knob.position.set(x,.245,-1.155);knob.name='Engine control knob';group.add(knob);
  }
  function text(ctx,s,x,y,size=16,color='#d6d8cc',align='center'){ctx.fillStyle=color;ctx.font=`${size}px Arial`;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y);}
  function rect(ctx,x,y,w,h,fill,r=5){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
  function screw(ctx,x,y){ctx.fillStyle='#8c9190';ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#303537';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x-2,y+2);ctx.lineTo(x+2,y-2);ctx.stroke();}
  function dial(ctx,x,y,r,label,values){
    ctx.fillStyle='#101315';ctx.beginPath();ctx.arc(x,y,r+7,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#737979';ctx.lineWidth=3;ctx.stroke();
    const g=ctx.createRadialGradient(x-r*.3,y-r*.4,4,x,y,r);g.addColorStop(0,'#293033');g.addColorStop(1,'#080c0e');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    ctx.save();ctx.translate(x,y);ctx.strokeStyle='#e3e0cf';
    for(let i=0;i<=40;i++){const a=(-135+i*6.75)*Math.PI/180;ctx.lineWidth=i%5?1:2;ctx.beginPath();ctx.moveTo(Math.sin(a)*(r-5),-Math.cos(a)*(r-5));ctx.lineTo(Math.sin(a)*(r-(i%5?10:16)),-Math.cos(a)*(r-(i%5?10:16)));ctx.stroke();}
    values.forEach((v,i)=>{const a=(-135+i*270/(values.length-1))*Math.PI/180;text(ctx,v,Math.sin(a)*r*.66,-Math.cos(a)*r*.66,14);});
    text(ctx,label,0,r*.40,10,'#ced1c8');ctx.restore();
    for(const [dx,dy] of [[-.8,-.8],[.8,-.8],[-.8,.8],[.8,.8]])screw(ctx,x+dx*r,y+dy*r);
  }
  function needle(x,y,r,value,max,min=0,color='#f1ead6'){
    const angle=(-135+Math.max(0,Math.min(1,(value-min)/(max-min)))*270)*Math.PI/180;c.save();c.translate(x,y);c.rotate(angle);c.fillStyle=color;c.beginPath();c.moveTo(-3,10);c.lineTo(-2,-r*.78);c.lineTo(1,-r*.85);c.lineTo(4,10);c.closePath();c.fill();c.fillStyle='#a9ac9e';c.beginPath();c.arc(0,0,5,0,Math.PI*2);c.fill();c.restore();
  }
  const instruments=[
    [130,205,69,'AIRSPEED',['0','40','80','120','160']],
    [310,205,69,'ATTITUDE',[]],
    [490,205,69,'ALTITUDE',['0','2','4','6','8']],
    [130,390,69,'TURN COORD.',['L','','','R']],
    [310,390,69,'HEADING',['N','09','18','27','N']],
    [490,390,69,'VERTICAL SPEED',['-20','-10','0','10','20']],
    [1130,235,70,'RPM x100',['0','7','14','21','28']],
    [1380,235,65,'OIL PRESSURE',['0','20','40','60','80']],
    [1130,425,63,'ENGINE POWER',['0','25','50','75','100']],
    [1380,425,63,'FLAP POSITION',['0','10','20','30','40']]
  ];
  const background=b.createLinearGradient(0,0,0,720);background.addColorStop(0,'#555a5b');background.addColorStop(.7,'#3d4345');background.addColorStop(1,'#202527');b.fillStyle=background;b.fillRect(0,0,1600,720);
  for(const x of [24,620,1034,1574]){b.fillStyle='#202729';b.fillRect(x,94,2,515);for(const y of [115,580])screw(b,x+9,y);}
  instruments.forEach(args=>dial(b,...args));
  // Center avionics stack, with a small moving-map display and warm radio digits.
  rect(b,652,108,354,464,'#101719',8);
  for(const y of [125,390,472,540]){rect(b,665,y,328,56,'#1e2729',2);for(let i=0;i<10;i++)rect(b,679+i*30,y+35,19,8,'#626b6c',1);}
  rect(b,715,192,234,181,'#081019',3);text(b,'NAV / GPS',832,181,11);
  for(let i=0;i<7;i++){rect(b,673,201+i*23,24,15,'#444d50',2);rect(b,965,201+i*23,16,15,'#444d50',2);}
  text(b,'COM  122.800     NAV  110.50',830,408,21,'#efaa67');
  text(b,'STBY 121.500     109.90',830,427,13,'#d4915e');
  text(b,'ALPINE  /  VFR',829,490,19,'#b8d575');
  text(b,'ALT     1200',831,557,22,'#c4d78a');
  for(const x of [683,975])for(const y of [153,447,511,563]){b.fillStyle='#090e10';b.beginPath();b.arc(x,y,10,0,Math.PI*2);b.fill();b.strokeStyle='#7d8888';b.lineWidth=2;b.stroke();}
  rect(b,1049,327,216,45,'#1d2426');for(let i=0;i<5;i++)rect(b,1065+i*39,338,18,24,'#e8e6da',1);
  for(let i=0;i<13;i++){const x=76+i*40;rect(b,x,574,19,23,i<3?'#cbc9b8':'#a8adac',2);text(b,['BAT','ALT','AV','LND','TAX','NAV','BCN','STR','PIT','CAB','FAN','PMP','AUX'][i],x+9,612,9);}
  for(let i=0;i<7;i++){b.strokeStyle='#959b99';b.lineWidth=2;b.beginPath();b.arc(160+i*63,654,7,0,Math.PI*2);b.stroke();}
  text(b,'THROTTLE     CARB HEAT     MIXTURE',827,625,12);text(b,'FLIGHT INSTRUMENTS',310,507,11,'#abb4b3');
  for(const [x,y] of [[58,120],[580,120],[58,510],[580,510],[1070,120],[1520,120],[1070,530],[1520,530]])screw(b,x,y);
  let nightMode=false,last=-Infinity,lighting={runway:false,landing:false,strobes:false,navigation:true,landingAvailable:true};
  const lightSwitches=[{key:'runway',label:'RUNWAY'},{key:'landing',label:'LANDING'},{key:'strobes',label:'STROBES'},{key:'navigation',label:'NAV LIGHTS'}];
  const jetSwitches=[...lightSwitches,{key:'gear',label:'GEAR'}];
  let gearControl;
  function setGearControl(next){
    if(gearControl?.direction!==next?.direction||gearControl?.enabled!==next?.enabled){gearControl=next;last=-Infinity;}
  }
  function panelSwitches(){
    const width=gearControl?96:120;
    return (gearControl?jetSwitches:lightSwitches).map((sw,i)=>({...sw,x:1060+i*(width+12),width}));
  }
  function setLighting(next,landingAvailable=true){
    if(lightSwitches.some(({key})=>lighting[key]!==next[key])||lighting.landingAvailable!==landingAvailable){lighting={...next,landingAvailable};last=-Infinity;}
  }
  function lightSwitchAt(uv){const x=uv.x*1600,y=(1-uv.y)*720;return panelSwitches().find(s=>x>=s.x&&x<=s.x+s.width&&y>=310&&y<=360)?.key;}

  function update(state,force=false){
    group.visible=!!force;
    if(!force)return;
    for(const yoke of yokes){yoke.wheel.rotation.z=-state.aileron/C150.aileronLimit*.85;yoke.assembly.position.z=-1.2+state.elevator/C150.elevatorLimit*.075;}
    if(Math.abs(state.time-last)<.10&&last!==-Infinity)return;last=state.time;
    const lakeAltitude=Number.isFinite(state.altitudeDatum);
    c.drawImage(base,0,0);const speed=(state.indicatedAirspeed??state.speed)*1.943844,alt=(state.y-(state.altitudeDatum??0))*3.28084,heading=(state.heading*180/Math.PI+360)%360;
    const jet=state.airframe==='jet';
    const dc3=state.airframe==='dc3';
    const max8=state.airframe==='max8';
    if(jet){
      const readings=jetInstrumentReadings(state);
      const labels=[[readings.speed],[readings.mach],[readings.indexer,readings.onSpeed?'#90eaa8':'#f4c477'],[readings.aoa],
        [readings.load],[readings.afterburner?'AFTERBURNER':'','#f0aeff']].filter(([label])=>label);
      c.font='14px Arial';
      const gap=9,widths=labels.map(([label])=>c.measureText(label).width);
      const width=widths.reduce((sum,value)=>sum+value,0)+gap*(labels.length-1);
      let x=312-width/2;
      const panelWidth=Math.max(176,width+14);
      rect(c,312-panelWidth/2,85,panelWidth,51,'#101719',4);
      labels.forEach(([label,color],i)=>{
        text(c,label,x+widths[i]/2,112,14,color??'#f1ead6');
        x+=widths[i]+gap;
      });
      dial(c,130,205,69,'AIRSPEED',['0','200','400','600','800']);
      dial(c,490,390,69,'VSI ×1000',['-20','-10','0','10','20']);
      dial(c,1130,235,70,'SPOOL %',['0','25','50','75','100']);
    }
    if(dc3)dial(c,130,205,69,'AIRSPEED',['0','60','120','180','240']);
    if(max8){
      dial(c,130,205,69,'AIRSPEED',['0','100','200','300','400']);
      dial(c,1130,235,70,'SPOOL %',['0','25','50','75','100']);
      rect(c,219,89,182,32,'#101719',4);
      text(c,'M '+state.mach.toFixed(2)+'    FLAPS '+Math.abs(state.flapSetting),310,105,15,'#a9dfdb');
    }
    if(lakeAltitude){
      rect(c,674,543,305,42,'#1e2729',2);
      text(c,'LAKE ALT   '+Math.round(alt)+' FT',830,557,22,'#c4d78a');
      text(c,'LAKE ZERO',490,246,8,'#e6b95a');
    }
    // Banked artificial horizon, clipped inside the original round bezel.
    c.save();c.beginPath();c.arc(310,205,62,0,Math.PI*2);c.clip();c.translate(310,205);c.rotate(state.bank);const pitch=Math.max(-70,Math.min(70,state.pitch*180/Math.PI))*2;
    c.fillStyle='#507e94';c.fillRect(-150,-220+pitch,300,220);c.fillStyle='#8a633e';c.fillRect(-150,pitch,300,220);c.strokeStyle='#eee7cf';c.lineWidth=2;c.beginPath();c.moveTo(-150,pitch);c.lineTo(150,pitch);c.stroke();
    for(const d of [-20,-10,10,20]){const y=pitch-d*2;c.beginPath();c.moveTo(-12,y);c.lineTo(12,y);c.stroke();text(c,Math.abs(d),25,y,10);}c.restore();
    c.strokeStyle='#e6b95a';c.lineWidth=4;c.beginPath();c.moveTo(271,205);c.lineTo(300,205);c.lineTo(310,212);c.lineTo(320,205);c.lineTo(349,205);c.stroke();
    needle(130,205,69,speed,jet?800:max8?400:dc3?240:160);needle(490,205,69,(alt%1000+1000)%1000,1000);needle(490,205,40,(alt%10000+10000)%10000,10000,0,'#aeb5aa');
    needle(130,390,69,state.r*180/Math.PI,6,-6);needle(310,390,69,heading,360);needle(490,390,69,state.verticalSpeed*196.8504,jet?20000:2000,jet?-20000:-2000);
    needle(1130,235,70,state.engineRPM,2800);needle(1380,235,65,state.engineRPM>900?55:0,80);needle(1130,425,63,state.throttle*100,100);needle(1380,425,63,Math.abs(state.flaps),40);
    rect(c,455,220,71,20,'#080e10',2);text(c,Math.round(alt).toString().padStart(5,'0'),490,230,14,'#e1e5d2');
    rect(c,273,410,74,22,'#080e10',2);text(c,Math.round(heading).toString().padStart(3,'0'),310,421,16);
    // GPS map, rotating aircraft symbol and live ground position.
    c.save();c.beginPath();c.rect(723,200,218,164);c.clip();c.fillStyle='#173b4a';c.fillRect(723,200,218,164);c.strokeStyle='#305365';c.lineWidth=1;
    for(let i=0;i<8;i++){c.beginPath();c.moveTo(725+i*34,200);c.lineTo(725+i*34,364);c.moveTo(723,201+i*30);c.lineTo(941,201+i*30);c.stroke();}
    c.strokeStyle='#84a2b1';c.lineWidth=3;c.beginPath();c.moveTo(748-state.x*.005,350+state.z*.002);c.bezierCurveTo(900,290,740,235,940,208);c.stroke();
    c.setLineDash([5,5]);c.strokeStyle='#da72d5';c.lineWidth=2;c.beginPath();c.moveTo(825,335);c.lineTo(882,218);c.stroke();c.setLineDash([]);
    c.translate(832,285);c.rotate(state.heading);c.fillStyle='#eef3dd';c.beginPath();c.moveTo(0,-16);c.lineTo(4,-2);c.lineTo(14,5);c.lineTo(14,8);c.lineTo(3,4);c.lineTo(3,11);c.lineTo(7,14);c.lineTo(-7,14);c.lineTo(-3,11);c.lineTo(-3,4);c.lineTo(-14,8);c.lineTo(-14,5);c.lineTo(-4,-2);c.closePath();c.fill();c.restore();
    text(c,`${Math.round(speed)} KT   ${Math.round(heading).toString().padStart(3,'0')} DEG`,832,351,13,'#bde4c5');
    for(const sw of panelSwitches()){
      const isGear=sw.key==='gear';
      const available=isGear?gearControl.enabled:sw.key==='strobes'||sw.key==='navigation'||lighting.landingAvailable;
      const active=available&&(isGear||lighting[sw.key]);
      const value=isGear?gearControl.direction.toUpperCase():available?(active?'ON':'OFF'):'N/A';
      const center=sw.x+sw.width/2;
      rect(c,sw.x,310,sw.width,50,'#171e21',5);text(c,sw.label,center,320,12,available?'#dce1d5':'#68716f');
      rect(c,sw.x+12,332,sw.width-24,23,active?'#66845b':'#303a3d',4);text(c,value,center,344,14,available?'#dce1d5':'#8b9692');
    }
    if(nightMode){c.save();c.globalCompositeOperation='multiply';c.fillStyle='#9b7957';c.fillRect(0,0,1600,720);c.restore();}
    texture.needsUpdate=true;
  }
  return {group,update,texture,yokes,face,setLighting,lightSwitchAt,setGearControl,setNightMode(enabled){if(nightMode!==!!enabled){nightMode=!!enabled;last=-Infinity;}},get nightMode(){return nightMode;}};
}

