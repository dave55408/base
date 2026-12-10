export function makeMapDraggable(panel,compactViewport){
  let drag=null,position=null;
  const place=(left,top)=>{
    const margin=12,x=Math.max(margin,Math.min(left,innerWidth-panel.offsetWidth-margin)),y=Math.max(margin,Math.min(top,innerHeight-panel.offsetHeight-margin));
    position={x,y};Object.assign(panel.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto'});
  };
  const gauges=document.querySelector('.flight-instruments');
  const alignInitially=()=>{
    if(compactViewport.matches||position||drag||!panel.offsetWidth||!gauges.offsetHeight)return;
    const rect=gauges.getBoundingClientRect();
    const map=panel.getBoundingClientRect(),gap=12;
    const sharesWidth=map.left<rect.right+gap&&map.right+gap>rect.left;
    const lowerEdge=sharesWidth?Math.max(map.height+gap,rect.top-gap):rect.bottom;
    Object.assign(panel.style,{bottom:Math.max(gap,innerHeight-lowerEdge)+'px',top:'auto'});
  };
  const layout=new ResizeObserver(alignInitially);layout.observe(panel);layout.observe(gauges);
  const heading=panel.querySelector('.map-heading');
  heading.addEventListener('pointerdown',event=>{
    if(compactViewport.matches||drag||event.button!==0||event.target.closest('button,input,a'))return;
    const rect=panel.getBoundingClientRect();drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
    event.preventDefault();event.stopPropagation();panel.setPointerCapture(event.pointerId);panel.classList.add('map-dragging');
  });
  panel.addEventListener('pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;event.preventDefault();place(drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y);});
  const finish=event=>{if(!drag||drag.id!==event.pointerId)return;drag=null;panel.classList.remove('map-dragging');if(panel.hasPointerCapture(event.pointerId))panel.releasePointerCapture(event.pointerId);};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])panel.addEventListener(type,finish);
  return function layoutMap(){
    heading.title=compactViewport.matches?'':'Drag to move the map panel';
    if(compactViewport.matches){
      if(drag)finish({pointerId:drag.id});
      for(const side of ['left','right','top','bottom'])panel.style.removeProperty(side);
    }else if(position&&panel.offsetWidth)place(position.x,position.y);
    else alignInitially();
  };
}

export function createMapViewport(canvas,redraw){
  const view={x:0,y:0,zoom:1};
  const panel=canvas.closest('.map-panel'),zoomIn=panel.querySelector('#map-zoom-in'),zoomOut=panel.querySelector('#map-zoom-out');
  const center={x:canvas.width/2,y:canvas.height/2},maxZoom=6,zoomStep=1.5;
  let drag=null;
  const point=event=>{
    const rect=canvas.getBoundingClientRect();
    return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height};
  };
  function setView(x,y,zoom){
    const left=Math.max(0,Math.min(x,canvas.width*(1-1/zoom)));
    const top=Math.max(0,Math.min(y,canvas.height*(1-1/zoom)));
    if(left===view.x&&top===view.y&&zoom===view.zoom)return;
    view.x=left;
    view.y=top;
    view.zoom=zoom;
    zoomIn.disabled=zoom===maxZoom;
    zoomOut.disabled=zoom===1;
    redraw();
  }
  function zoomBy(factor,anchor=center){
    const zoom=Math.max(1,Math.min(maxZoom,view.zoom*factor));
    if(zoom===view.zoom)return;
    const offset=1/view.zoom-1/zoom;
    setView(view.x+anchor.x*offset,view.y+anchor.y*offset,zoom);
  }
  zoomIn.addEventListener('click',()=>zoomBy(zoomStep));
  zoomOut.addEventListener('click',()=>zoomBy(1/zoomStep));
  canvas.title='Scroll up to zoom in, then drag to pan. Scroll down for the full valley.';
  panel.addEventListener('wheel',event=>{
    const mode=event.deltaMode,delta=event.deltaY;
    if(!delta)return;
    event.preventDefault();
    const units=mode===1?16:mode===2?canvas.clientHeight:1;
    zoomBy(Math.exp(-delta*units*.002),event.target===canvas?point(event):center);
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    if(drag||event.button!==0)return;
    event.preventDefault();
    drag={id:event.pointerId,point:point(event)};
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('map-panning');
  });
  canvas.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    const next=point(event),previous=drag.point;
    drag.point=next;
    setView(view.x+(previous.x-next.x)/view.zoom,view.y+(previous.y-next.y)/view.zoom,view.zoom);
  });
  const finish=event=>{
    if(drag?.id!==event.pointerId)return;
    drag=null;
    canvas.classList.remove('map-panning');
    if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
  };
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,finish);
  return view;
}
