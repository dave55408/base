export function makeMapDraggable(panel){
  let drag=null,position=null;
  const place=(left,top)=>{
    const margin=12,x=Math.max(margin,Math.min(left,innerWidth-panel.offsetWidth-margin)),y=Math.max(margin,Math.min(top,innerHeight-panel.offsetHeight-margin));
    position={x,y};Object.assign(panel.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto'});
  };
  const gauges=document.querySelector('.flight-instruments');
  const alignInitially=()=>{
    if(position||drag||!panel.offsetWidth||!gauges.offsetHeight)return;
    const rect=gauges.getBoundingClientRect();
    const map=panel.getBoundingClientRect(),gap=12;
    const sharesWidth=map.left<rect.right+gap&&map.right+gap>rect.left;
    const lowerEdge=sharesWidth?Math.max(map.height+gap,rect.top-gap):rect.bottom;
    Object.assign(panel.style,{bottom:Math.max(gap,innerHeight-lowerEdge)+'px',top:'auto'});
  };
  const layout=new ResizeObserver(alignInitially);layout.observe(panel);layout.observe(gauges);
  panel.querySelector('.map-heading').title='Drag to move the map';panel.querySelector('canvas').title='Drag to move the map';
  panel.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.target.closest('button,input,a'))return;
    const rect=panel.getBoundingClientRect();drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
    event.preventDefault();event.stopPropagation();panel.setPointerCapture(event.pointerId);panel.classList.add('map-dragging');
  });
  panel.addEventListener('pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;event.preventDefault();place(drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y);});
  const finish=event=>{if(!drag||drag.id!==event.pointerId)return;drag=null;panel.classList.remove('map-dragging');if(panel.hasPointerCapture(event.pointerId))panel.releasePointerCapture(event.pointerId);};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])panel.addEventListener(type,finish);
  window.addEventListener('resize',()=>{if(position&&panel.offsetWidth)place(position.x,position.y);else alignInitially();});
}
