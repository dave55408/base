import {JET} from './jet-flight.js';

const D=Math.PI/180,KNOTS=1.94384449,FEET=3.2808399,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const COMPACT_DIAL_ROW_HEIGHT=176,COMPACT_DIAL_ROW_GAP=12;
const COMPACT_DIAL_LABEL_SIZE=28;
// Cessna 150M POH figure 2-2 (KIAS); indications only, not flight-model limits.
export const AIRSPEED_MARKS=Object.freeze({white:[42,85],green:[47,107],yellow:[107,141],red:141});
export function instrumentReadings(s,baro=29.92){
  const pitch=s.pitch||0,bank=s.bank||0,cos=Math.cos(pitch);
  const yawRate=Math.abs(cos)>.1?((s.r||0)*Math.cos(bank)-(s.q||0)*Math.sin(bank))/cos:(s.r||0);
  const pressureRatio=Math.pow(Math.max(.05,1-2.25577e-5*s.y),5.25588)*29.92/clamp(baro,28,31.5);
  const lateral=s.aero?.fy,lakeAltitude=Number.isFinite(s.altitudeDatum);
  return {airspeed:(s.indicatedAirspeed??s.speed??0)*KNOTS,pitch:pitch/D,bank:bank/D,
    altitude:(lakeAltitude?s.y-s.altitudeDatum:(1-Math.pow(pressureRatio,1/5.25588))/2.25577e-5)*FEET,lakeAltitude,
    heading:((s.heading||0)/D%360+360)%360,vsi:(s.verticalSpeed||0)*FEET*60,
    turnRate:yawRate/D+(s.p||0)/D*.18,
    slip:clamp(Number.isFinite(lateral)?-lateral/((s.mass??725.7478)*9.80665*.15):(s.beta||0)/.12,-1,1)||0,baro:clamp(baro,28,31.5)};
}

export function jetInstrumentReadings(state){
  const aoa=state.aoaUnits,onSpeed=!state.onGround&&Math.abs(aoa-JET.onSpeedAoA)<=.65;
  return {
    speed:Math.round(state.indicatedAirspeed*KNOTS)+' KIAS',
    mach:'M '+state.mach.toFixed(2),
    aoa:state.onGround?'':'AOA '+aoa.toFixed(1)+(onSpeed?' ON SPEED':''),
    indexer:state.onGround?'':onSpeed?'\u25cb':aoa>JET.onSpeedAoA?'\u2304':'\u2303',
    onSpeed,
    load:state.onGround?'':state.aero.loadFactor.toFixed(1)+' G',
    afterburner:state.afterburner,
  };
}

export function createFlightInstruments(canvas){
  const c=canvas.getContext('2d');let baro=29.92,readings,compactLayout;
  let compactLabelSize=COMPACT_DIAL_LABEL_SIZE;
  function setCompactLayout(compact){
    if(compactLayout===compact)return;
    compactLayout=compact;
    canvas.width=compact?720:1920;
    canvas.height=compact?2*COMPACT_DIAL_ROW_HEIGHT+COMPACT_DIAL_ROW_GAP:318;
  }
  setCompactLayout(false);
  new ResizeObserver(([{contentRect:{width,height}}])=>{
    const scale=Math.min(width/canvas.width,height/canvas.height);
    const style=getComputedStyle(canvas);
    // Convert the shared CSS font size to canvas pixels after object-fit scaling.
    compactLabelSize=compactLayout&&scale>0&&style.getPropertyValue('--compact-label-size')
      ?Math.min(38,parseFloat(style.fontSize)/scale)
      :COMPACT_DIAL_LABEL_SIZE;
  }).observe(canvas);
  let night=false,white='#e4e6de',muted='#9ca8a7',gold='#efc781';
  function setNightMode(enabled){night=!!enabled;white=night?'#c99868':'#e4e6de';muted=night?'#8e7964':'#9ca8a7';gold=night?'#df9a51':'#efc781';}
  function text(s,x,y,size=17,color=white,weight=400,maxWidth=canvas.width){c.font=`${weight} ${size}px Arial`;c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.fillText(s,x,y,maxWidth);}
  function line(x1,y1,x2,y2,color=white,width=2){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
  function circle(x,y,r,fill,stroke){c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=3;c.stroke();}}
  function bezel(x,y,title){circle(x,y,133,night?'#060b10':'#0a1012',night?'#303034':'#4c595b');circle(x,y,125,night?'#090f16':'#121b1f',night?'#24262b':'#26373b');text(title,x,y+155,24,night?'#deb78c':'#f1f4ed',700);}
  function radial(x,y,r,angle,length=15,color=white,width=2){const a=angle*D;line(x+Math.sin(a)*(r-length),y-Math.cos(a)*(r-length),x+Math.sin(a)*r,y-Math.cos(a)*r,color,width);}
  function pointer(x,y,angle,r=98,color=white,width=5){const a=angle*D;line(x-Math.sin(a)*18,y+Math.cos(a)*18,x+Math.sin(a)*r,y-Math.cos(a)*r,color,width);circle(x,y,7,'#c9cebf');}
  function arc(x,y,r,start,end,color,width=8){c.beginPath();c.arc(x,y,r,(start-90)*D,(end-90)*D);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
  function digital(value,x,y,unit){c.fillStyle='#070d10';c.fillRect(x-67,y-15,134,31);text(value,x,y,23);if(unit)text(unit,x,y+25,12,muted);}
  function airspeed(x,y,r,airframe){
    const jet=airframe==='jet',dc3=airframe==='dc3',max8=airframe==='max8',cessna=!jet&&!dc3&&!max8;
    const max=jet?800:max8?400:dc3?240:160,major=jet||max8?100:20;
    bezel(x,y,'AIRSPEED');const angle=v=>-140+v/max*280;
    if(cessna)for(const [color,range,radius] of [['#42b67c',AIRSPEED_MARKS.green,116],['#efc35b',AIRSPEED_MARKS.yellow,116],['#f3f2df',AIRSPEED_MARKS.white,106]])arc(x,y,radius,angle(range[0]),angle(range[1]),color,7);
    for(let v=0;v<=max;v+=major/4){const a=angle(v);radial(x,y,100,a,v%major?7:16,white,v%major?1.5:2);if(v%major===0)text(v,x+Math.sin(a*D)*78,y-Math.cos(a*D)*78,18);}
    if(cessna)radial(x,y,123,angle(AIRSPEED_MARKS.red),27,'#fa675c',5);
    text('KNOTS / IAS',x,y-24,14,muted);pointer(x,y,angle(clamp(r.airspeed,0,max)),96);digital(Math.round(r.airspeed),x,y+48);
  }
  function attitude(x,y,r){
    bezel(x,y,'ATTITUDE');c.save();c.beginPath();c.arc(x,y,119,0,Math.PI*2);c.clip();c.translate(x,y);c.rotate(r.bank*D);const p=clamp(r.pitch,-90,90)*2.5;
    c.fillStyle=night?'#263f50':'#4f859e';c.fillRect(-300,-500+p,600,500);c.fillStyle=night?'#493629':'#89613b';c.fillRect(-300,p,600,500);line(-300,p,300,p,white,3);
    for(let a=-40;a<=40;a+=5){if(!a)continue;const yy=p-a*2.5,w=a%10?15:28;line(-w,yy,w,yy,white,2);if(a%10===0){text(Math.abs(a),-44,yy,15);text(Math.abs(a),44,yy,15);}}
    for(const a of [-60,-45,-30,-20,-10,0,10,20,30,45,60])radial(0,0,111,a,a%30?8:15,white,2);c.restore();
    line(x-78,y,x-23,y,gold,5);line(x+23,y,x+78,y,gold,5);line(x-23,y,x,y+8,gold,5);line(x,y+8,x+23,y,gold,5);circle(x,y,3,gold);
    c.fillStyle=gold;c.beginPath();c.moveTo(x,y-121);c.lineTo(x-8,y-105);c.lineTo(x+8,y-105);c.fill();
    text(`${r.pitch>=0?'+':''}${r.pitch.toFixed(0)} PITCH`,x,y+86,14,white);
  }
  function altimeter(x,y,r){
    bezel(x,y,'ALTIMETER');for(let v=0;v<50;v++){const a=v*7.2;radial(x,y,113,a,v%5?8:16,white,v%5?1:2);if(v%5===0)text(v/5,x+Math.sin(a*D)*87,y-Math.cos(a*D)*87,20);}
    text(r.lakeAltitude?'FEET ABOVE LAKE':'FEET / MSL',x,y-42,14,muted);pointer(x,y,(r.altitude/10000*360)%360,57,'#bdc9bc',8);pointer(x,y,(r.altitude/1000*360)%360,102,white,4);
    digital(Math.round(r.altitude).toLocaleString('en-US'),x,y+43);text(r.lakeAltitude?'LAKE ZERO':r.baro.toFixed(2)+' inHg',x,y+88,17,gold);
  }
  function turn(x,y,r){
    bezel(x,y,'TURN COORDINATOR');text('L',x-94,y-40,24);text('R',x+94,y-40,24);text('2 MIN',x,y+33,13,muted);
    for(const sign of [-1,1]){const a=sign*20*D;line(x+sign*70,y+Math.sin(a)*70*sign,x+sign*95,y+Math.sin(a)*95*sign,white,4);}
    c.save();c.translate(x,y-11);c.rotate(clamp(r.turnRate/3,-1.5,1.5)*20*D);line(-83,0,83,0,gold,6);line(0,-20,0,22,gold,5);line(-20,20,20,20,gold,4);c.restore();
    c.strokeStyle='#9eaaa4';c.lineWidth=3;c.beginPath();c.roundRect(x-85,y+57,170,34,17);c.stroke();line(x-12,y+58,x-12,y+90,muted,2);line(x+12,y+58,x+12,y+90,muted,2);circle(x+r.slip*65,y+74,12,'#e3e3ce','#6e7772');
    text(`${Math.abs(r.turnRate).toFixed(1)} DEG/SEC`,x,y-77,15,muted);
  }
  function heading(x,y,r){
    bezel(x,y,'HEADING');c.save();c.beginPath();c.arc(x,y,119,0,Math.PI*2);c.clip();c.translate(x,y);c.rotate(-r.heading*D);
    for(let v=0;v<360;v+=5){radial(0,0,113,v,v%30?9:18,white,v%30?1.5:3);if(v%30===0)text(({0:'N',90:'E',180:'S',270:'W'})[v]??String(v/10),Math.sin(v*D)*83,-Math.cos(v*D)*83,24,v%90?white:gold);}
    c.restore();line(x,y-35,x,y+40,gold,4);line(x-30,y,x+30,y,gold,4);line(x-12,y+29,x+12,y+29,gold,3);c.fillStyle=gold;c.beginPath();c.moveTo(x,y-105);c.lineTo(x-8,y-123);c.lineTo(x+8,y-123);c.fill();digital(Math.round(r.heading)%360===0?'360':String(Math.round(r.heading)).padStart(3,'0'),x,y+65);
  }
  function vsi(x,y,r,jet){
    const max=jet?20000:2000,major=max/4;
    bezel(x,y,'VERTICAL SPEED');const angle=v=>-90+v/max*135;
    for(let v=-max;v<=max;v+=major/5){const a=angle(v);radial(x,y,113,a,v%major?8:16,white,v%major?1:2);if(v%major===0)text(Math.abs(v/(jet?1000:100)),x+Math.sin(a*D)*84,y-Math.cos(a*D)*84,19);}
    text('UP',x+43,y-32,14,muted);text('DOWN',x+43,y+29,14,muted);text(jet?'1000 FT / MIN':'100 FT / MIN',x,y-66,13,muted);pointer(x,y,angle(clamp(r.vsi,-max,max)),100);digital(`${r.vsi>=0?'+':''}${Math.round(r.vsi/10)*10}`,x,y+65);
  }
  const gauges=[airspeed,attitude,altimeter,turn,heading,vsi];
  function compactHorizon(x,y,{pitch,bank}){
    const radius=65;
    c.save();
    c.beginPath();
    c.arc(x,y,radius,0,Math.PI*2);
    c.clip();
    c.translate(x,y);
    c.rotate(bank*D);
    // Project world level into the aircraft's forward view, with 32° at the rim.
    const horizon=clamp(radius*Math.tan(pitch*D)/Math.tan(32*D),-radius,radius);
    c.fillStyle=night?'#1c2d39':'#284451';
    c.fillRect(-radius,-radius,2*radius,radius+horizon);
    c.fillStyle=night?'#36281f':'#49362a';
    c.fillRect(-radius,horizon,2*radius,radius-horizon);
    if(Math.abs(horizon)<radius){
      line(-radius,horizon,radius,horizon,night?'#fff1dc66':'#ffffff88',2);
    }
    c.restore();
    const tickColor=night?'#fff1dcb3':'#ffffffcc';
    line(x-radius,y,x-radius+9,y,tickColor,4);
    line(x+radius-9,y,x+radius,y,tickColor,4);
  }
  function compactTurnPlane(x,y,turnRate){
    const color=night?'#544336':'#4b626a';
    c.save();
    c.translate(x,y);
    c.rotate(clamp(turnRate/3,-1.5,1.5)*20*D);
    line(-46,-2,46,-2,color,5);
    line(0,-26,0,27,color,7);
    line(-16,22,16,22,color,4);
    c.restore();
  }
  function drawCompact(r){
    const signed=value=>value>0?'+'+value:String(value);
    const heading=String(Math.round(r.heading)%360||360).padStart(3,'0');
    const readouts=[
      ['AIRSPEED',Math.round(r.airspeed),'KIAS'],
      ['ATTITUDE',signed(Math.round(r.pitch))+'°'],
      ['ALTITUDE',Math.round(r.altitude).toLocaleString('en-US'),r.lakeAltitude?'FT ABOVE LAKE':'FT MSL'],
      ['TURN RATE',signed(Number(r.turnRate.toFixed(1)))+'°','PER SEC'],
      ['HEADING',heading+'°'],
      ['VERTICAL SPEED',signed(Math.round(r.vsi/10)*10),'FT/MIN'],
    ];
    readouts.forEach(([label,value,unit],i)=>{
      const x=120+240*(i%3),y=(COMPACT_DIAL_ROW_HEIGHT+COMPACT_DIAL_ROW_GAP)*Math.floor(i/3);
      const numberSize=Math.min(52,205/String(value).length);
      circle(x,y+103,66,night?'#090f16':'#121f26',night?'#76604a':'#6d858e');
      if(i===1)compactHorizon(x,y+103,r);
      if(i===3)compactTurnPlane(x,y+95,r.turnRate);
      text(label,x,y+Math.max(13,compactLabelSize*.45),compactLabelSize,muted,700,240);
      text(value,x,y+(i===4?103:91),numberSize,white,700);
      if(unit)text(unit,x,y+(i===3?125:131),22,muted);

      if(i===3){
        line(x-27,y+147,x+27,y+147,muted,3);
        line(x,y+142,x,y+152,muted,3);
        circle(x+r.slip*25,y+147,6,gold);
      }
    });
  }
  function update(state){
    readings=instrumentReadings(state,baro);c.clearRect(0,0,canvas.width,canvas.height);
    if(compactLayout)drawCompact(readings);
    else gauges.forEach((draw,i)=>draw(160+320*i,140,readings,state.airframe));
    canvas.setAttribute('aria-label',`Airspeed ${Math.round(readings.airspeed)} knots; pitch ${readings.pitch.toFixed(0)} degrees, bank ${readings.bank.toFixed(0)} degrees; altitude ${Math.round(readings.altitude)} feet ${readings.lakeAltitude?'above the lake':'MSL'}; turn ${readings.turnRate.toFixed(1)} degrees per second, slip ${readings.slip.toFixed(2)}; heading ${Math.round(readings.heading)} degrees; vertical speed ${Math.round(readings.vsi)} feet per minute.`);
    return readings;
  }
  return {update,setCompactLayout,setNightMode,get nightMode(){return night;},get readings(){return readings;},get baro(){return baro;},setBaro(value){if(Number.isFinite(value))baro=Math.round(clamp(value,28,31.5)*100)/100;return baro;}};
}
