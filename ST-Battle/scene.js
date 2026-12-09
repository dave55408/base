/* Lightweight Enterprise silhouette based on ST Command's third model.
   Shared proportions: .69 saucer radius, raised nacelles, swept pylons,
   tapered engineering hull. No ST Command runtime dependency. */
const cinemaRigLabels=['8 / WIDE','9 / CHASE','0 / TARGET','- / FLY-BY'];
const cinemaBridgeLabel='= / BRIDGE';
const cinemaRigColors=[0xeab273,0x80dce8,0xe3a5ff,0xffa286];
const cinemaRigFeeds=[0,1,2,6];
const cinemaMinimumShot=1;
const cinemaTargetCloseLens=.62;
const cinemaTargetApproachLens=.48;

window.BattleScene=class{
  constructor(host,sim){
    const T=this.T=window.AlpineThree;this.sim=sim;this.host=host;this.effects=[];this.projectiles=new Map();this.mode='chase';this.zoom=1;this.orbit={x:0,y:0};this.clock=0;this.shake=0;
    this.renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.3;host.append(this.renderer.domElement);
    this.scene=new T.Scene();this.scene.background=new T.Color(0x050914);this.camera=new T.PerspectiveCamera(46,1,.5,65000);
    this.cinemaFlightMode='cautious';this.cinemaSpeedPercent=200;this.cinemaSpeedPercents=[200,75,75,75];this.cinemaAutoSpeed=false;
    this.liveCinemaRig=true;
    this.cinemaPersonalities=[0,1,1,1].map((value,index)=>({value,automatic:index!==0,phase:Math.acos(1-2*value),period:[280,340,310,330][index]}));
    this.scene.add(new T.HemisphereLight(0xa6cee8,0x1d1429,1.6));
    const sun=new T.DirectionalLight(0xe4f3ff,3.5);sun.position.set(-3000,4000,-800);this.scene.add(sun);
    const rim=new T.DirectionalLight(0x5597df,2.5);rim.position.set(1200,300,2000);this.scene.add(rim);
    const warm=new T.DirectionalLight(0xef946a,1.2);warm.position.set(-1800,-500,1200);this.scene.add(warm);this.sunLight=sun;this.rimLight=rim;this.warmLight=warm;
    // Simplified cloudy gas giant adapted from the supplied cyan planet reference.
    this.planetMap=this.loadPlanetMap();
    this.ships={Enterprise:this.makeShip('Enterprise','NCC-1701',false),Yorktown:this.makeShip('Yorktown','NCC-1717',true)};
    this.scene.add(...Object.values(this.ships));this.makeSpace();this.station=this.makeStation();this.scene.add(this.station);this.makeSpatialGuides();
    this.resize=new ResizeObserver(()=>this.resizeViewport());this.resize.observe(host);
    const canvas=this.renderer.domElement;let drag=null;
    const point=e=>{const r=canvas.getBoundingClientRect();return {x:Battle.clamp((e.clientX-r.left)/r.width,0,1),y:Battle.clamp((e.clientY-r.top)/r.height,0,1)};};
    canvas.addEventListener('pointerdown',e=>{
      const director=this.mode==='cinematic'&&!this.sim.replayShot&&!this.sim.result;
      const pan=director&&(e.button===2||e.button===1||e.button===0&&e.shiftKey);
      if(e.button!==0&&!pan)return;
      const marquee=director&&!pan&&!e.altKey;
      drag={x:e.clientX,y:e.clientY,ox:this.orbit.x,oy:this.orbit.y,marquee,pan,start:point(e),last:point(e)};
      if(pan){e.preventDefault();canvas.style.cursor='grabbing';}
      if(marquee){
        this.directorMarqueeOverlay??=document.createElement('div');
        this.directorMarqueeOverlay.className='director-marquee';this.directorMarqueeOverlay.style.cssText='position:absolute;z-index:3;pointer-events:none;border:1px solid #7bd3da;background:#7bd3da20;display:none';host.append(this.directorMarqueeOverlay);
      }
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove',e=>{
      if(!drag)return;
      if(drag.pan){const p=point(e);if(this.panCinemaCamera(p.x-drag.last.x,p.y-drag.last.y))this.update(0,true);drag.last=p;return;}
      if(drag.marquee){const p=point(e),box=this.directorMarqueeOverlay.style;box.display='block';box.left=Math.min(p.x,drag.start.x)*host.clientWidth+'px';box.top=Math.min(p.y,drag.start.y)*host.clientHeight+'px';box.width=Math.abs(p.x-drag.start.x)*host.clientWidth+'px';box.height=Math.abs(p.y-drag.start.y)*host.clientHeight+'px';return;}
      this.orbit.x=drag.ox+(e.clientX-drag.x)*.006;this.orbit.y=Battle.clamp(drag.oy+(e.clientY-drag.y)*.004,-.8,.9);
    });
    const end=e=>{
      const selection=drag;drag=null;canvas.style.cursor='';if(this.directorMarqueeOverlay)this.directorMarqueeOverlay.style.display='none';
      if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId);
      if(selection?.marquee&&e.type==='pointerup'){const p=point(e),r=canvas.getBoundingClientRect();if(Math.abs(p.x-selection.start.x)*r.width>12&&Math.abs(p.y-selection.start.y)*r.height>12)this.zoomCinemaMarquee(selection.start,p);}
    };canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
    canvas.addEventListener('contextmenu',e=>{if(this.mode==='cinematic'&&!this.sim.replayShot&&!this.sim.result)e.preventDefault();});
    canvas.addEventListener('wheel',e=>{e.preventDefault();if(this.mode==='cinematic'&&!this.sim.replayShot&&!this.sim.result){this.zoomCinemaAt(Battle.clamp(-e.deltaY/100,-2,2));return;}this.zoom=Battle.clamp(this.zoom*Math.exp(e.deltaY*.0008),['chase','cinematic'].includes(this.mode)?.35:.5,2.5);},{passive:false});
    canvas.addEventListener('dblclick',e=>{if(e.button===0&&this.mode==='cinematic'&&this.cinemaDirector?.manualOverride&&!this.sim.replayShot&&!this.sim.result){e.preventDefault();e.stopPropagation();if(this.resetCinemaZoom())this.update(0,true);}});
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();window.dispatchEvent(new CustomEvent('battle-render-error',{detail:'Graphics context lost. Reload the page to restore the viewscreen.'}));});
    this.update(0,true);
  }
  get framingAspect(){return this.fullscreenFraming?.aspect??this.camera.aspect;}
  get cinemaMaxZoom(){return 64;}
  get cinemaTopSpeed(){return Battle.MAX_STARSHIP_SPEED;}
  get framingFov(){return this.fullscreenFraming?.fov??this.camera.fov;}
  cinemaPersonality(index){if(index===0&&this.cinemaPersonalities)return 0;return this.cinemaPersonalities?.[index]?.value??(this.cinemaFlightMode==='reckless'?1:0);}
  updateCinemaPersonalities(dt){
    for(const [index,operator] of (this.cinemaPersonalities||[]).entries()){
      if(index===0){operator.value=0;operator.automatic=false;continue;}
      if(!operator.automatic||dt<=0)continue;
      operator.phase=(operator.phase+Math.min(.1,dt)*Math.PI*2/operator.period)%(Math.PI*2);
      operator.value=(1-Math.cos(operator.phase))/2;
    }
  }
  resizeViewport(){
    if(this.exportResolution){const {width,height}=this.exportResolution;this.renderer.setPixelRatio(1);this.renderer.setSize(width,height,false);this.camera.aspect=width/height;this.camera.updateProjectionMatrix();return;}
    const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;
    const visibleHeight=this.host.getBoundingClientRect().height||h;
    const fullscreen=!!document.fullscreenElement?.contains(this.host);
    this.panelProjection=!fullscreen?this.panelViewFraming:null;
    if(fullscreen&&this.windowedFraming){
      this.fullscreenFraming={...this.windowedFraming};
      const tangent=Math.tan(this.fullscreenFraming.fov*Math.PI/360)*visibleHeight/this.fullscreenFraming.height;
      this.camera.fov=2*Math.atan(tangent)*180/Math.PI;
    }else{
      if(this.fullscreenFraming)this.camera.fov=this.fullscreenFraming.fov;
      this.fullscreenFraming=null;
      this.windowedFraming={height:visibleHeight*(this.panelProjection?this.panelProjection.height/h:1),aspect:this.panelProjection?this.panelProjection.width/this.panelProjection.height:w/h,fov:this.camera.fov};
    }
    this.renderer.setSize(w,h,false);this.camera.aspect=this.panelProjection?this.panelProjection.width/this.panelProjection.height:w/h;this.camera.updateProjectionMatrix();
  }
  expandPanelView(){
    if(!this.panelProjection||this.exportResolution)return;
    // Extend the existing film plane to the right and below. Keep every ray
    // in the original upper-left frame at exactly the same pixel position.
    // Apply after normal camera composition, including Chase's lower framing.
    const rect=this.host.getBoundingClientRect();
    const x=this.panelProjection.visibleWidth?this.panelProjection.visibleWidth/rect.width:this.panelProjection.width/this.host.clientWidth;
    const y=this.panelProjection.visibleHeight?this.panelProjection.visibleHeight/rect.height:this.panelProjection.height/this.host.clientHeight;
    const matrix=this.camera.projectionMatrix,e=matrix.elements;
    for(let column=0;column<4;column++){
      const i=column*4,w=e[i+3];
      e[i]=x*e[i]+(x-1)*w;
      e[i+1]=y*e[i+1]+(1-y)*w;
    }
    this.camera.projectionMatrixInverse.copy(matrix).invert();
  }
  setReplayHD(enabled){
    if(enabled&&!window.BattleReplayHD)throw Error('HD replay is unavailable. Reload ST Battle.');
    if(enabled&&!this.hdShips)this.hdShips={Enterprise:window.BattleReplayHD.createShip(this,'Enterprise',false),Yorktown:window.BattleReplayHD.createShip(this,'Yorktown',true)};
    this.standardShips??=this.ships;
    for(const ship of Object.values(this.ships))this.scene.remove(ship);
    this.ships=enabled?this.hdShips:this.standardShips;
    this.scene.add(...Object.values(this.ships));
    const limit=enabled?Math.min(3840,this.renderer.capabilities.maxTextureSize,this.renderer.getContext().getParameter(this.renderer.getContext().MAX_RENDERBUFFER_SIZE)):3840;
    const width=Math.max(2,Math.floor(limit/32)*32);
    this.exportResolution=enabled?{width,height:width*9/16}:null;
    this.renderer.setPixelRatio(enabled?1:Math.min(devicePixelRatio,1.6));this.resizeViewport();
  }
  texture(canvas){const t=new this.T.CanvasTexture(canvas);t.colorSpace=this.T.SRGBColorSpace;t.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy());return t;}
  loadPlanetMap(){
    // CanvasTexture is available in the game's trimmed Three.js build.
    // Keep the GPU texture dimensions fixed after its first upload.
    const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
    const context=canvas.getContext('2d');context.fillStyle='#65c8cc';context.fillRect(0,0,canvas.width,canvas.height);
    const texture=this.texture(canvas),image=new Image();
    image.onload=()=>{context.drawImage(image,0,0,canvas.width,canvas.height);texture.needsUpdate=true;};
    image.onerror=()=>console.warn('Planet surface texture could not load: assets/gas-giant-surface.png');
    image.src=window.BattlePlanetSurface||'assets/gas-giant-surface.png';return texture;
  }
  hullPanelCanvas(columns,rows,base='#ffffff',width=512,height=1024){
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const c=canvas.getContext('2d');c.fillStyle=base;c.fillRect(0,0,width,height);
    let seed=137;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const w=width/columns,h=height/rows;
    const gunmetal=base==='#3b4249';
    c.lineWidth=.7;c.strokeStyle=gunmetal?'#536b6c60':'rgba(48,68,72,.16)';
    for(let row=0;row<rows;row++)for(let column=0;column<columns;column++){
      const x=(column+(row%2)*.5)*w,y=row*h;
      c.fillStyle=gunmetal?`rgba(${random()>.5?'240,245,239':'15,24,29'},${.025+random()*.05})`:`rgba(39,64,68,${.018+random()*.04})`;
      // Repeat each edge panel with the same shade across the wrapped seam.
      for(const at of [x,x-width]){c.fillRect(at+1,y+1,w-2,h-2);c.strokeRect(at,y,w,h);}
    }
    return canvas;
  }
  wrapLathePlating(geometry,profile,segments){
    // Follow the turned surface around its circumference and along its profile,
    // rather than projecting saucer UVs through the sides of an engine hull.
    const lengths=[0];
    for(let i=1;i<profile.length;i++)lengths.push(lengths[i-1]+Math.hypot(profile[i].x-profile[i-1].x,profile[i].y-profile[i-1].y));
    const uv=geometry.attributes.uv,total=lengths.at(-1)||1;
    for(let row=0;row<profile.length;row++)for(let column=0;column<=segments;column++)uv.setXY(row*(segments+1)+column,column/segments,lengths[row]/total);
    uv.needsUpdate=true;return geometry;
  }
  horizontalPlating(mesh){
    // Map in ship coordinates so a swept neck cannot tilt the panel rows.
    const positions=mesh.geometry.attributes.position,normals=mesh.geometry.attributes.normal,uv=mesh.geometry.attributes.uv;
    const points=Array.from({length:positions.count},(_,i)=>new this.T.Vector3().fromBufferAttribute(positions,i).applyQuaternion(mesh.quaternion).add(mesh.position));
    const bounds=Object.fromEntries(['x','y','z'].map(axis=>[axis,[Math.min(...points.map(p=>p[axis])),Math.max(...points.map(p=>p[axis]))]]));
    for(const [i,point] of points.entries()){
      const normal=new this.T.Vector3().fromBufferAttribute(normals,i).applyQuaternion(mesh.quaternion),axis=Math.abs(normal.x)>.5?'z':'x';
      uv.setXY(i,(point[axis]-bounds[axis][0])/(bounds[axis][1]-bounds[axis][0]||1),(point.y-bounds.y[0])/(bounds.y[1]-bounds.y[0]||1));
    }
    uv.needsUpdate=true;
  }
  trimNeckTop(mesh,top){
    // Clip the neck's swept rectangular cross-section, preserving its transform.
    const T=this.T,original=mesh.geometry,position=original.attributes.position,outline=new Map();
    let halfWidth=0;
    for(let i=0;i<position.count;i++){
      const local=new T.Vector3().fromBufferAttribute(position,i);halfWidth=Math.max(halfWidth,Math.abs(local.x));
      const point=local.applyQuaternion(mesh.quaternion).add(mesh.position);
      outline.set(point.y.toFixed(7)+','+point.z.toFixed(7),{y:point.y,z:point.z});
    }
    const points=[...outline.values()],cy=points.reduce((s,p)=>s+p.y,0)/points.length,cz=points.reduce((s,p)=>s+p.z,0)/points.length;
    points.sort((a,b)=>Math.atan2(a.z-cz,a.y-cy)-Math.atan2(b.z-cz,b.y-cy));
    const clipped=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],inside=a.y<=top;
      if(inside)clipped.push(a);
      if(inside!==(b.y<=top)){const t=(top-a.y)/(b.y-a.y);clipped.push({y:top,z:a.z+(b.z-a.z)*t});}
    }
    const inverse=mesh.quaternion.clone().invert(),vertices=[];
    const vertex=(side,i)=>new T.Vector3(mesh.position.x+side*halfWidth,clipped[i].y,clipped[i].z).sub(mesh.position).applyQuaternion(inverse);
    const triangle=(a,b,c)=>vertices.push(...a.toArray(),...b.toArray(),...c.toArray());
    for(let i=1;i<clipped.length-1;i++){
      triangle(vertex(1,0),vertex(1,i),vertex(1,i+1));
      triangle(vertex(-1,0),vertex(-1,i+1),vertex(-1,i));
    }
    for(let i=0;i<clipped.length;i++){
      const j=(i+1)%clipped.length;
      triangle(vertex(-1,i),vertex(-1,j),vertex(1,j));triangle(vertex(-1,i),vertex(1,j),vertex(1,i));
    }
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(vertices.length/3*2),2));geometry.computeVertexNormals();
    mesh.geometry=geometry;original.dispose();
  }
  makeShip(name,registry,enemy){
    const T=this.T,root=new T.Group(),model=new T.Group();root.add(model);model.scale.setScalar(57);model.position.z=25;
    const panelBase=enemy?'#3b4249':'#ffffff';
    const hull=new T.MeshStandardMaterial({color:enemy?0xffffff:0xbbc6bf,roughness:enemy?.42:.55,metalness:enemy?.68:.4});
    if(enemy)hull.userData.yorktownHullFinish=true;
    const dark=new T.MeshStandardMaterial({color:0x293b43,metalness:.65,roughness:.45});const bronze=new T.MeshStandardMaterial({color:0x946c40,metalness:.8,roughness:.35});
    hull.map=this.texture(this.hullPanelCanvas(16,20,panelBase));
    dark.map=enemy?this.texture(this.hullPanelCanvas(16,20)):hull.map;bronze.map=this.texture(this.hullPanelCanvas(16,6));
    const domeHull=hull.clone();domeHull.map=this.texture(this.hullPanelCanvas(16,8,panelBase));
    const strutHull=hull.clone();strutHull.map=this.texture(this.hullPanelCanvas(4,16,panelBase));
    const neckHull=hull.clone();neckHull.map=this.texture(this.hullPanelCanvas(8,16,panelBase));
    const glow=c=>new T.MeshBasicMaterial({color:c});const blue=glow(0x8ae4ff),red=glow(0xff6746),windowMat=glow(0xc4f5ff);
    const mesh=(g,m,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);model.add(o);return o;};
    const sphere=(x,y,z,rx,ry,rz,m=domeHull)=>{const o=mesh(new T.SphereGeometry(1,24,16),m,x,y,z);o.scale.set(rx,ry,rz);return o;};
    const box=(x,y,z,w,h,d,m=hull)=>mesh(new T.BoxGeometry(w,h,d),m,x,y,z);
    const beam=(a,b,w,d,m=hull)=>{const v=new T.Vector3(...b).sub(new T.Vector3(...a)),o=mesh(new T.BoxGeometry(w,v.length(),d),m,...a);o.position.addScaledVector(v,.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;};
    const saucerCanvas=document.createElement('canvas');saucerCanvas.width=saucerCanvas.height=1024;const c=saucerCanvas.getContext('2d');c.fillStyle=enemy?'#3b4249':'#b4c0b9';c.fillRect(0,0,1024,1024);c.translate(512,512);
    // Native canvas hull plating and painted registry remain crisp when zoomed.
    let seed=53;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let r=74;r<495;r+=18){const seg=Math.round(r/9);for(let j=0;j<seg;j++){const a=j/seg*Math.PI*2;c.beginPath();c.arc(0,0,r,a,a+Math.PI*2/seg);c.arc(0,0,r+17,a+Math.PI*2/seg,a,true);c.closePath();c.fillStyle=`rgba(${rnd()>.5?'240,245,239':'39,64,68'},${.025+rnd()*.05})`;c.fill();}}
    c.strokeStyle='#536b6c60';c.lineWidth=1;for(const r of [100,180,250,320,403,455,480]){c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();}
    for(let j=0;j<64;j++){const a=j/64*Math.PI*2;c.beginPath();c.moveTo(Math.cos(a)*100,Math.sin(a)*100);c.lineTo(Math.cos(a)*480,Math.sin(a)*480);c.stroke();}
    // The underside has the same concentric plating, without registry lettering.
    const undersideCanvas=document.createElement('canvas');undersideCanvas.width=undersideCanvas.height=1024;
    undersideCanvas.getContext('2d').drawImage(saucerCanvas,0,0);
    const undersideMat=hull.clone();undersideMat.color.set(0xffffff);undersideMat.map=this.texture(undersideCanvas);
    // Bow-facing registry follows the saucer's curve; the smaller ship name
    // sits on a straight line between the bridge and the registry number.
    const bowLettering=(text,radius,advance,font)=>{
      c.save();c.rotate(Math.PI);c.fillStyle='#171b1c';c.textAlign='center';c.textBaseline='alphabetic';c.font=font;
      for(const [index,letter] of [...text].entries()){
        const angle=(index-(text.length-1)/2)*advance/radius;
        c.save();c.translate(Math.sin(angle)*radius,Math.cos(angle)*radius);c.rotate(-angle);
        c.fillText(letter,0,0);c.restore();
      }
      c.restore();
    };
    c.save();c.rotate(Math.PI);c.fillStyle='#171b1c';c.textAlign='center';c.textBaseline='alphabetic';c.font='24px Arial';
    c.fillText('U.S.S. '+name.toUpperCase(),0,238);c.restore();
    bowLettering(registry,350,74,'500 72px Bahnschrift, Arial, sans-serif');
    c.fillStyle='#923c34';for(const x of [-235,235]){c.fillRect(x-11,40,22,130);c.fillStyle='#d0c5a6';c.fillRect(x-3,47,6,115);c.fillStyle='#923c34';}
    const saucerSource=new T.LatheGeometry([[0,-.09],[.15,-.09],[.36,-.05],[.57,-.02],[.68,.015],[.69,.04],[.69,.075],[.64,.09],[.49,.12],[.29,.16],[.15,.19],[0,.19]].map(([x,y])=>new T.Vector2(x,y)),96);
    // Separate UVs at the rim without adding any new faces or hull geometry.
    const saucerGeo=saucerSource.toNonIndexed();
    const sa=mesh(saucerGeo,hull,0,.30,-1.12);
    const topMat=new T.MeshStandardMaterial({map:this.texture(saucerCanvas),roughness:enemy?.42:.64,metalness:enemy?.68:.25,side:T.DoubleSide});
    const saucerEdgeMat=hull.clone();saucerEdgeMat.map=this.texture(this.hullPanelCanvas(128,3,panelBase,2048,128));
    // Keep registry lettering on top; use unlettered radial plating underneath.
    const saucerIndices=saucerSource.index.array,saucerPositions=saucerSource.attributes.position;
    saucerGeo.clearGroups();let groupStart=0,groupMaterial=null;
    for(let i=0;i<saucerIndices.length;i+=3){
      const y=(saucerPositions.getY(saucerIndices[i])+saucerPositions.getY(saucerIndices[i+1])+saucerPositions.getY(saucerIndices[i+2]))/3;
      const radius=[0,1,2].reduce((sum,j)=>sum+Math.hypot(saucerPositions.getX(saucerIndices[i+j]),saucerPositions.getZ(saucerIndices[i+j])),0)/3;
      const material=y>=.075?0:y>=.015&&radius>=.679?2:1;
      if(material===2)for(let j=0;j<3;j++){
        const vertex=saucerIndices[i+j];
        saucerGeo.attributes.uv.setXY(i+j,(vertex%97)/96,(saucerPositions.getY(vertex)-.015)/.06);
      }
      if(groupMaterial!==null&&material!==groupMaterial){saucerGeo.addGroup(groupStart,i-groupStart,groupMaterial);groupStart=i;}
      groupMaterial=material;
    }
    saucerGeo.addGroup(groupStart,saucerIndices.length-groupStart,groupMaterial);
    saucerGeo.attributes.uv.needsUpdate=true;
    sa.material=[topMat,undersideMat,saucerEdgeMat];
    // Central dome and lower planetary sensor array.
    sphere(0,.474,-1.12,.18,.065,.18);sphere(0,.538,-1.12,.088,.035,.088);sphere(0,.228,-1.12,.22,.085,.22);sphere(0,.158,-1.12,.07,.024,.07,blue);
    const saucerTopLight=sphere(0,.554,-1.12,.063,.024,.063,blue);saucerTopLight.name='Upper saucer blue light';
    const rimline=mesh(new T.TorusGeometry(.681,.008,5,96),dark,0,.346,-1.12);rimline.rotation.x=Math.PI/2;
    const rimWindows=[];
    // ST Command's classic neck, spindle hull, and elevated warp nacelles.
    const aftShift=.18;
    const neck=beam([0,.08,-.58+aftShift],[0,.36,-.86+aftShift],.063,.25,neckHull);
    this.trimNeckTop(neck,.395);
    this.horizontalPlating(neck);
    const engineeringProfile=[[0,-.70],[.14,-.69],[.155,-.59],[.15,-.24],[.13,.05],[.11,.29],[.075,.46],[0,.49]].map(([x,y])=>new T.Vector2(x,y));
    const eng=mesh(this.wrapLathePlating(new T.LatheGeometry(engineeringProfile,48),engineeringProfile,48),hull,0,.02,-.02);eng.rotation.x=Math.PI/2;
    // Port and starboard windows follow the tapered lower engineering hull.
    // Attach them to that hull so they move with it during the breakup animation.
    const lowerHullWindows=[],profile=engineeringProfile;
    for(const side of [-1,1])for(let i=1;i<5;i++){
      const axial=-.52+i*.04;
      const j=profile.findIndex((point,index)=>index>0&&point.y>=axial),a=profile[j-1],b=profile[j];
      const radius=a.x+(b.x-a.x)*(axial-a.y)/(b.y-a.y),slope=(b.x-a.x)/(b.y-a.y),z=-.025;
      const x=side*Math.sqrt(radius*radius-z*z),normal=new T.Vector3(x/radius,-slope,z/radius).normalize();
      const w=new T.Mesh(new T.PlaneGeometry(.012,.024),windowMat);
      w.position.set(x,axial,z).addScaledVector(normal,.0008);
      w.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),normal);
      eng.add(w);lowerHullWindows.push(w);rimWindows.push(w);
    }

    // One continuous surface: separate capped cylinders left near-coincident
    // faces behind the blue dish, which could fight for depth in distant shots.
    const dishProfile=[[0,-.77],[.10,-.77],[.105,-.7575],[.115,-.7575],[.135,-.7125],[0,-.7125]];
    const dishGeometry=new T.LatheGeometry(dishProfile.map(([r,z])=>new T.Vector2(r,z)),48);
    dishGeometry.clearGroups();
    for(let band=0;band<dishProfile.length-1;band++)dishGeometry.addGroup(band*48*6,48*6,band<2?1:0);
    const dish=mesh(dishGeometry,[bronze,blue],0,.02,0);dish.rotation.x=Math.PI/2;dish.name='Navigational sensor dish';
    const rings=mesh(new T.TorusGeometry(.12,.009,8,48),bronze,0,.02,-.766);
    // Extend down to the main saucer rim's mid-height, keeping the top fixed.
    const impulseTop=.395,impulseBottom=sa.position.y+(.015+.075)/2,impulseHeight=impulseTop-impulseBottom;
    const impulse=box(0,(impulseTop+impulseBottom)/2,-.445,.27,impulseHeight,.055,bronze);
    impulse.name='Impulse engine gold housing';
    // Build the orange exhaust into the rear face instead of layering a plane
    // over the gold housing, which flickered at distant camera depths.
    this.insetImpulseExhaust(impulse,.27,impulseHeight,.055,bronze,red);
    const engineGlows=[],pylons=[],nacelles=[];
    // Color maps paint the existing surfaces without adding meshes or relief.
    const pylonCanvas=this.hullPanelCanvas(4,16,panelBase,256,1024);
    const pc=pylonCanvas.getContext('2d');
    pc.fillStyle=enemy?'#505b63':'#c0cbce';for(const y of [160,416,672])pc.fillRect(58,y,140,192);
    const pylonPaint=strutHull.clone();pylonPaint.map=this.texture(pylonCanvas);
    const nacelleCanvas=this.hullPanelCanvas(16,40,enemy?panelBase:hull.color.getStyle(),1024,1024);
    const nacellePaint=hull.clone();nacellePaint.color.set(0xffffff);nacellePaint.map=this.texture(nacelleCanvas);
    for(const side of [-1,1]){
      // Keep the pylon's fore/aft edges parallel to the ship's Z axis. A full
      // 3D beam rotation twisted those edges sideways along the swept support.
      const rise=.51-.05,outboard=side*(.55-.075),sweep=.17-(-.05),span=Math.hypot(outboard,rise);
      const pylonGeometry=new T.BoxGeometry(.035,span,.182),pylonPositions=pylonGeometry.attributes.position;
      for(let i=0;i<pylonPositions.count;i++)pylonPositions.setZ(i,pylonPositions.getZ(i)+pylonPositions.getY(i)/span*sweep);
      pylonGeometry.computeVertexNormals();
      const pylon=mesh(pylonGeometry,strutHull,side*(.075+.55)/2,(.05+.51)/2,(-.05+.17)/2);
      pylon.rotation.z=-Math.atan2(outboard,rise);
      pylon.material=[strutHull,strutHull,strutHull,strutHull,strutHull,strutHull];pylon.material[side<0?0:1]=pylonPaint;
      pylon.userData.attachmentPoint={x:side*.075,y:.05,z:-.05};pylon.userData.pylonSide=side<0?'port':'starboard';pylon.name=side<0?'Port nacelle strut':'Starboard nacelle strut';pylons.push(pylon);
      // Match the lower-hull panes: same size and light, with the long edge
      // fore/aft. Move each pane aft by its own width from the marked position.
      const pylonWindow=new T.Mesh(new T.PlaneGeometry(.024,.012),windowMat);
      pylonWindow.name=side<0?'Port pylon window':'Starboard pylon window';
      pylonWindow.position.set(side*.0183,span*.28,sweep*.28+.024);
      pylonWindow.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(side,0,0));
      pylon.add(pylonWindow);rimWindows.push(pylonWindow);
      // Roll the complete nacelle around its fore/aft axis, leaving the pylon fixed.
      const nacelleStart=model.children.length;
      const x=side*.56,nacelle=mesh(new T.CylinderGeometry(.073,.091,1.38,32),hull,x,.53,-.02);nacelle.rotation.x=Math.PI/2;
      nacelle.material=[nacellePaint,undersideMat,undersideMat];
      nacelle.name=side<0?'Port nacelle housing':'Starboard nacelle housing';
      // Round the front housing, ending flush at the tube's front ring:
      // -.75 + .04 = -.02 - 1.38 / 2, with the same .091 radius.
      const frontProfile=[[0,-.09],[.046,-.078],[.073,-.055],[.087,-.03],[.092,0],[.092,.02],[.091,.04]].map(([r,z])=>new T.Vector2(r,z));
      const frontHousing=mesh(this.wrapLathePlating(new T.LatheGeometry(frontProfile,32),frontProfile,32),bronze,x,.53,-.75);
      frontHousing.rotation.x=Math.PI/2;frontHousing.name='Gold nacelle front housing';
      const cap=sphere(x,.53,-.80,.079,.079,.06,red);
      const rear=sphere(x,.53,.69,.067,.067,.08,blue);engineGlows.push(rear);
      for(let j=0;j<6;j++)box(x,.608,.39+j*.024,.065,.01,.009,dark);
      // Paired rear fittings retain their original orientation before the nacelle roll.
      for(const clockAngle of [-Math.PI/3,Math.PI/3]){
        const angle=clockAngle-side*Math.PI/2;
        const fitting=box(x+Math.sin(angle)*.065,.53+Math.cos(angle)*.065,.65,.04,.07,.22,hull);
        fitting.rotation.z=-angle;
      }
      const nacelleParts=model.children.slice(nacelleStart),rolledNacelle=new T.Group();
      rolledNacelle.position.set(x,.53,-.02);model.add(rolledNacelle);
      for(const part of nacelleParts){part.position.sub(rolledNacelle.position);rolledNacelle.add(part);}
      // Preserve the mirrored quarter turns and original raised nacelle details.
      rolledNacelle.rotation.z=-side*Math.PI/2;
      // Slide the complete engine aft along its fixed pylon, including caps and fittings.
      rolledNacelle.position.z+=aftShift;
      nacelles.push(rolledNacelle);
      sphere(side*.66,.385,-1.12,.012,.012,.012,glow(side===-1?0xff5540:0x64ffd1));
    }
    root.updateMatrixWorld(true);
    // Shields absorb damage in the simulation but have no visible bubble.
    root.userData={model,engineeringHull:eng,nacelles:{port:nacelles[0],starboard:nacelles[1]},detachedVisuals:new Set(),nacelleAftOffset:aftShift,saucer:sa,windows:rimWindows,lowerHullWindows,scars:[],engineGlows,damageGlows:[],impulse,breakupParts:[sa,eng,neck,...pylons,...nacelles]};root.name=name;
    this.addPhaserEmitters(root);
    root.userData.trails=this.makeEngineTrails(model);
    for(let i=0;i<7;i++){const glow=sphere((i%2?1:-1)*(.11+(i%3)*.16),.44,-1.10+i*.17,.025,.012,.025,new T.MeshBasicMaterial({color:0xff5822,transparent:true,opacity:0}));root.userData.damageGlows.push(glow);}
    return root;
  }
  insetImpulseExhaust(mesh,width,height,depth,housing,exhaust){
    const T=this.T,original=mesh.geometry,source=original.toNonIndexed(),positions=[],normals=[],uvs=[];
    const append=(x,y,z,nx,ny,nz,u,v)=>{positions.push(x,y,z);normals.push(nx,ny,nz);uvs.push(u,v);};
    // Box material 4 is the aft (+Z) face. Keep the other five faces intact.
    for(const group of source.groups)if(group.materialIndex!==4)for(let i=group.start;i<group.start+group.count;i++){
      const p=source.attributes.position,n=source.attributes.normal,uv=source.attributes.uv;
      append(p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),uv.getX(i),uv.getY(i));
    }
    const geometry=new T.BufferGeometry();geometry.addGroup(0,positions.length/3,0);
    const quad=(x0,y0,x1,y1,material)=>{
      const start=positions.length/3;
      for(const [x,y] of [[x0,y0],[x1,y0],[x1,y1],[x0,y0],[x1,y1],[x0,y1]])append(x,y,depth/2,0,0,1,x/width+.5,y/height+.5);
      geometry.addGroup(start,6,material);
    };
    const x=width/2,y=height/2,ix=x-.016,iy=y-.008;
    quad(-x,-y,x,-iy,0);quad(-x,iy,x,y,0);quad(-x,-iy,-ix,iy,0);quad(ix,-iy,x,iy,0);quad(-ix,-iy,ix,iy,1);
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    mesh.geometry=geometry;mesh.material=[housing,exhaust];original.dispose();source.dispose();
  }
  makeEngineTrails(model){
    const T=this.T,geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(48*3),3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(48*3),3));
    const trails=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0x91dfff,vertexColors:true,transparent:true,opacity:.6,depthWrite:false,blending:T.AdditiveBlending}));
    trails.frustumCulled=false;trails.visible=false;model.add(trails);return trails;
  }
  updateEngineTrails(ship,state){
    const trails=ship.userData.trails,speed=Math.abs(state.speed);
    const holding=this.sim?.freeFlight||this.sim?.running===false||this.sim?.result||this.sim?.turnBased&&['planning','review'].includes(this.sim.turn?.phase);
    trails.visible=this.mode!=='cinematic'&&this.engineTrailsEnabled!==false&&!holding&&!state.coastingTurn&&state.hull>0&&speed>.5;if(!trails.visible)return;
    const fraction=Battle.clamp(speed/300,0,1),length=.3+4.5*fraction,reverse=state.speed<0;
    const start=(reverse?-.87:.79)+(ship.userData.nacelleAftOffset||0),direction=reverse?-1:1;
    const positions=trails.geometry.attributes.position,colors=trails.geometry.attributes.color;let index=0;
    for(const side of [-1,1])for(let lane=-1;lane<=1;lane++)for(let segment=0;segment<4;segment++){
      const phase=(this.clock*(.8+fraction)+lane*.13+1)%1;
      const a=(segment+phase)/4,b=Math.min(1,a+.16);
      for(const t of [a,b]){
        positions.setXYZ(index,side*.56+lane*.014,.53+Math.abs(lane)*.012,start+direction*length*t);
        const fade=state.detachedNacelles?.[side<0?'port':'starboard']?0:(1-t)*(.8-Math.abs(lane)*.2);colors.setXYZ(index,fade,fade,fade);index++;
      }
    }
    trails.material.opacity=.35+fraction*.45;positions.needsUpdate=true;colors.needsUpdate=true;
  }
  makeStation(){
    const T=this.T,root=new T.Group(),state=this.sim.station;
    root.name='K7 Space Station';root.position.set(state.x,state.y,state.z);root.scale.setScalar(state.scale);
    const hull=new T.MeshStandardMaterial({color:0xb8c1bc,roughness:.57,metalness:.4});
    const dark=new T.MeshStandardMaterial({color:0x293d46,roughness:.6,metalness:.5});
    // Use Enterprise's painted plating; the station's separate grid lines stay untouched.
    const plating=this.texture(this.hullPanelCanvas(16,20));hull.map=dark.map=plating;
    const lit=new T.MeshBasicMaterial({color:0xb5efff});
    const windowOffset={polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1};
    const windowLit=new T.MeshBasicMaterial({color:0xb5efff,...windowOffset});
    const windowDark=new T.MeshStandardMaterial({color:0x101b26,roughness:.58,metalness:.15,...windowOffset});
    const lights=new Set(),windowBatches=new Set();
    const mesh=(geometry,material,x=0,y=0,z=0)=>{if(material.isMeshStandardMaterial&&!material.map)material.map=plating;const o=new T.Mesh(geometry,material);o.position.set(x,y,z);root.add(o);return o;};
    const cylinder=(x,y,z,r,h,material=hull)=>mesh(new T.CylinderGeometry(r,r,h,32),material,x,y,z);
    const link=(a,b,r=10)=>{const v=new T.Vector3(...b).sub(new T.Vector3(...a)),o=mesh(new T.CylinderGeometry(r,r,v.length(),20),hull,...a);o.position.addScaledVector(v,.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;};
    const lathe=(profile,x,y,z,material=hull)=>{
      const points=profile.map(([r,h])=>new T.Vector2(r,h)),geometry=this.wrapLathePlating(new T.LatheGeometry(points,64),points,64);
      return mesh(geometry,material,x,y,z);
    };
    const saucer=(x,y,z,r)=>{
      const o=lathe([[0,-.13*r],[.3*r,-.13*r],[.75*r,-.08*r],[r,0],[.97*r,.045*r],[.75*r,.13*r],[.28*r,.17*r],[0,.17*r]],x,y,z);
      const seams=[];
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8;
        for(const [lo,hi] of [[.3,.75],[.75,.97]]){
          const h=t=>t<.75?.17-(t-.28)/(.75-.28)*.04:.13-(t-.75)/(.97-.75)*.085;
          seams.push(Math.sin(a)*r*lo,h(lo)*r+.2,Math.cos(a)*r*lo,Math.sin(a)*r*hi,h(hi)*r+.2,Math.cos(a)*r*hi);
        }
      }
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(seams,3));o.add(new T.LineSegments(g,new T.LineBasicMaterial({color:0x52666b,transparent:true,opacity:.45})));
      return o;
    };
    const tower=(saucer,y,r,h,color,rows)=>{
      // Native cylinder UVs wrap around the taper with V fixed to horizontal height bands.
      const o=mesh(new T.CylinderGeometry(r*.19,r,h,40),hull,0,y+h/2,0);
      saucer.add(o);
      // Zero-thickness windows lie on the actual sloping tower facets.
      const windows=new T.InstancedMesh(new T.PlaneGeometry(1,1),windowLit,rows*15),stamp=new T.Object3D();let index=0;
      const facet=Math.cos(Math.PI/40),slope=r*.81*facet/h,tilt=Math.atan(slope);
      for(let row=0;row<rows;row++){
        const f=(row+.6)/rows,rr=r*(1-f*.81)*facet;
        for(let i=0;i<20;i++)if((i+row)%4!==0){
          const a=(i+.25)*Math.PI/10;stamp.position.set(Math.sin(a)*rr,(f-.5)*h,Math.cos(a)*rr);
          stamp.rotation.set(-tilt,a,0,'YXZ');stamp.scale.set(rr*.11,h/rows*.22*Math.sqrt(1+slope*slope),1);
          stamp.updateMatrix();windows.setMatrixAt(index++,stamp.matrix);
        }
      }
      windows.instanceMatrix.needsUpdate=true;
      const cap=mesh(new T.ConeGeometry(r*.23,h*.15,24),new T.MeshStandardMaterial({color,roughness:.4,metalness:.3}),0,h*.555,0);
      o.add(windows,cap);windowBatches.add(windows);
    };
    cylinder(0,0,0,38,42);cylinder(0,45,0,16,44);
    const centralSaucer=saucer(0,76,0,110);
    centralSaucer.add(cylinder(0,18,0,34,5));tower(centralSaucer,21,32,70,0x326bb8,10);
    link([0,171,0],[0,213,0],1.1);
    const beacon=mesh(new T.SphereGeometry(2.2,10,8),new T.MeshBasicMaterial({color:0xffe2a2}),0,214,0);
    beacon.name='K7 navigation beacon';lights.add(beacon);
    cylinder(0,-31,0,17,20);cylinder(0,-59,0,8,38);
    const hangar=lathe([[0,-24],[35,-24],[46,-17],[46,17],[35,24],[0,24]],0,-100,0);
    // Wrap the hangar door, lintel and dividers around the lower drum.
    const hangarPanel=(width,height,radius,y,material,angle=0)=>{
      const arc=width/radius,o=mesh(new T.CylinderGeometry(radius,radius,height,Math.max(2,Math.ceil(arc*64)),1,true,angle-arc/2,arc),material,0,y,0);
      o.name='K7 curved hangar '+(material===dark?'door':material===lit?'lintel':'divider');
      o.position.sub(hangar.position);hangar.add(o);return o;
    };
    hangarPanel(43,15,46.25,-101,dark);
    lights.add(hangarPanel(45,1.2,46.5,-93,lit));
    for(const x of [-20,-10,0,10,20])hangarPanel(.7,13,46.5,-101,hull,x/46.25);
    // Small rear cargo pod, separate from the three radial habitats.
    const cargo=state.cargo;
    link([cargo.armStart,cargo.armStartY,0],[cargo.armEnd,cargo.armStartY,0],10);
    lathe([[0,-33],[11,-31],[18,-22],[18,22],[11,31],[0,33]],cargo.x,cargo.y,0);
    const colors=[0xe9b94d,0xc8493f,0x3aab75];
    // Small warm-white lenses sit inside apertures in the saucer plating.
    const runningGeometry=new T.BufferGeometry(),runningVertices=[];
    for(let i=0;i<32;i++){const a=i*Math.PI/16,b=(i+1)*Math.PI/16;runningVertices.push(0,0,0,Math.cos(a)*2,Math.sin(a)*2,0,Math.cos(b)*2,Math.sin(b)*2,0);}
    runningGeometry.setAttribute('position',new T.Float32BufferAttribute(runningVertices,3));runningGeometry.computeVertexNormals();runningGeometry.userData.recessedLightRadius=2;
    const runningWhite=new T.MeshBasicMaterial({color:0xffedcd,toneMapped:false});
    const runningLights=[];
    state.pods.forEach(({x,z},i)=>{
      const length=Math.hypot(x,z);link([x/length*38,0,z/length*38],[x/length*246,0,z/length*246]);
      const collar=mesh(new T.BoxGeometry(30,25,32),hull,x*.84,0,z*.84);collar.rotation.y=-Math.atan2(z,x);
      const podSaucer=saucer(x,0,z,52);
      podSaucer.add(cylinder(0,10,0,19,4));tower(podSaucer,12,17,36,colors[i],5);
      const lamp=new T.Group(),dx=x*.17,dz=z*.17,radius=Math.hypot(dx,dz);
      lamp.name='K7 pod '+(i+1)+' underside running light';
      const undersideY=-52*.08*(52-radius)/(52*.25);
      lamp.position.set(x+dx,undersideY,z+dz);
      lamp.quaternion.setFromUnitVectors(new T.Vector3(0,-1,0),new T.Vector3(dx/radius*.32,-1,dz/radius*.32).normalize());
      const lens=new T.Mesh(runningGeometry,runningWhite);lens.name='White running light lens';lens.position.y=.12;lens.rotation.x=Math.PI/2;lamp.add(lens);
      // Keep the same half-sized aperture and inward edge as the previous lamp.
      const radial=new T.Vector3(dx/radius,0,dz/radius),localRadial=radial.clone().applyQuaternion(lamp.quaternion.clone().invert());
      const innerOffset=-1.05*localRadial.y-Math.hypot(2*localRadial.x,1.4*localRadial.y,2*localRadial.z);
      const recessedOffset=.5*(lens.position.y*localRadial.y-2*Math.hypot(localRadial.x,localRadial.z)),inset=innerOffset-recessedOffset;
      lamp.scale.setScalar(.5);lamp.position.addScaledVector(radial,inset);lamp.position.y+=.32*inset;
      this.recessStationLight(podSaucer,lamp,lens);
      root.add(lamp);lights.add(lamp);runningLights.push(lens);
    });
    const model=new T.Group();model.add(...root.children);root.add(model);
    root.userData.model=model;root.userData.scars=[];root.userData.breakupParts=[...model.children];root.userData.damageCount=0;
    root.userData.breakupMotion=root.userData.breakupParts.map((part,i)=>{
      const position=part.position.clone(),rotation=part.rotation.clone(),velocity=position.clone();
      if(velocity.lengthSq()<100)velocity.set(Math.sin(i*2.4),Math.cos(i),Math.cos(i*2.4));
      velocity.setLength(5+(i%5)*1.25);
      const spin=i%3===0?0:(i%2===0?-.025:.035);
      return {part,position,rotation,velocity,spin};
    });
    root.userData.lights=lights;root.userData.windowBatches=windowBatches;root.userData.windowDark=windowDark;
    root.userData.beacon=beacon;root.userData.runningLights=runningLights;return root;
  }
  recessStationLight(saucer,lamp,lens){
    const T=this.T,g=saucer.geometry,p=g.attributes.position,uv=g.attributes.uv,normals=g.attributes.normal,index=g.index.array,keep=[],patch=[],patchUV=[],patchNormals=[];
    const inverse=lamp.quaternion.clone().invert(),circle=Array.from({length:32},(_,i)=>({x:Math.cos(i*Math.PI/16)*2,z:Math.sin(i*Math.PI/16)*2}));
    const vertex=j=>{const point=new T.Vector3().fromBufferAttribute(p,j),local=point.clone().add(saucer.position).sub(lamp.position).applyQuaternion(inverse).multiplyScalar(2);return {point,normal:new T.Vector3().fromBufferAttribute(normals,j),u:uv.getX(j),v:uv.getY(j),x:local.x,z:local.z};};
    const mix=(a,b,t)=>({point:a.point.clone().lerp(b.point,t),normal:a.normal.clone().lerp(b.normal,t),u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t,x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
    const clip=(polygon,a,b,inside)=>{
      const output=[],side=v=>(b.x-a.x)*(v.z-a.z)-(b.z-a.z)*(v.x-a.x);
      for(let i=0;i<polygon.length;i++){
        const c=polygon[i],d=polygon[(i+1)%polygon.length],sc=side(c),sd=side(d),ic=inside?sc>=0:sc<=0,id=inside?sd>=0:sd<=0;
        if(ic)output.push(c);if(ic!==id)output.push(mix(c,d,sc/(sc-sd)));
      }
      return output;
    };
    // Clip a circular aperture out of the existing underside triangles only.
    for(let i=0;i<index.length;i+=3){
      const ids=[index[i],index[i+1],index[i+2]],triangle=ids.map(vertex);
      if(triangle.some(v=>v.point.y>1e-6)||Math.min(...triangle.map(v=>v.x))>2||Math.max(...triangle.map(v=>v.x))< -2||Math.min(...triangle.map(v=>v.z))>2||Math.max(...triangle.map(v=>v.z))< -2){keep.push(...ids);continue;}
      let remaining=triangle;const pieces=[];
      for(let j=0;j<32&&remaining.length>=3;j++){const a=circle[j],b=circle[(j+1)%32];pieces.push(clip(remaining,a,b,false));remaining=clip(remaining,a,b,true);}
      if(remaining.length<3){keep.push(...ids);continue;}
      for(const polygon of pieces)for(let j=1;j<polygon.length-1;j++)for(const v of [polygon[0],polygon[j],polygon[j+1]]){patch.push(...v.point.toArray());patchUV.push(v.u,v.v);patchNormals.push(...v.normal.toArray());}
    }
    g.setIndex(keep);g.clearGroups();g.addGroup(0,keep.length,0);
    const patched=new T.BufferGeometry();patched.setAttribute('position',new T.Float32BufferAttribute(patch,3));patched.setAttribute('uv',new T.Float32BufferAttribute(patchUV,2));patched.setAttribute('normal',new T.Float32BufferAttribute(patchNormals,3));
    const plating=new T.Mesh(patched,saucer.material);plating.name='K7 underside recessed-light aperture';saucer.add(plating);
    const top=[],bottom=[],outward=new T.Vector3(0,-1,0).applyQuaternion(lamp.quaternion);
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,point=new T.Vector3(Math.cos(a)*2,lens.position.y,Math.sin(a)*2).multiplyScalar(.5).applyQuaternion(lamp.quaternion).add(lamp.position).sub(saucer.position);
      const sector=Math.floor(((Math.atan2(point.x,point.z)+Math.PI*2)%(Math.PI*2))/(Math.PI/32)),mid=(sector+.5)*Math.PI/32;
      const sx=.32*Math.sin(mid)/Math.cos(Math.PI/64),sz=.32*Math.cos(mid)/Math.cos(Math.PI/64);
      const depth=(sx*point.x+sz*point.z-.32*52-point.y)/(outward.y-sx*outward.x-sz*outward.z);
      bottom.push(point);top.push(point.clone().addScaledVector(outward,depth));
    }
    const walls=[];
    for(let i=0;i<32;i++){
      const j=(i+1)%32;for(const point of [top[i],bottom[i],top[j],top[j],bottom[i],bottom[j]])walls.push(...point.toArray());
    }
    const well=new T.BufferGeometry();well.setAttribute('position',new T.Float32BufferAttribute(walls,3));well.setAttribute('uv',new T.Float32BufferAttribute(Array(walls.length/3*2).fill(0),2));well.computeVertexNormals();
    const recess=new T.Mesh(well,saucer.material);recess.material=recess.material.clone();recess.material.side=T.DoubleSide;recess.name='K7 recessed light inner wall';saucer.add(recess);
  }
  makePlanet(){
    const T=this.T,body=this.sim?.planet||Battle.PLANET,planet=new T.Group();planet.position.set(body.x,body.y,body.z);
    const hangar=Battle.PLANET_HANGAR;
    const vertexShader='varying vec2 surfaceUv;varying vec3 worldNormal;varying vec3 worldOffset;void main(){surfaceUv=uv;worldNormal=normalize(mat3(modelMatrix)*normal);worldOffset=mat3(modelMatrix)*position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
    // Full longitude/latitude map: distinct terrain on every side, with no
    // black photo background or baked globe shading in the surface texture.
    const surface=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{marsMap:{value:this.planetMap||null},hangarOpening:{value:new T.Vector3(hangar.width/2,hangar.height/2,hangar.centerY)},hangarSlide:{value:0},hangarDetail:{value:0}},vertexShader,fragmentShader:`
      uniform sampler2D marsMap;uniform vec3 hangarOpening;uniform float hangarSlide;uniform float hangarDetail;
      varying vec2 surfaceUv;varying vec3 worldNormal;varying vec3 worldOffset;
      void main(){
        vec2 entrance=vec2(worldOffset.x,worldOffset.y-hangarOpening.z);
        vec2 portal=abs(entrance)-hangarOpening.xy;
        float frameEdge=max(portal.x,portal.y);
        bool atEntrance=worldOffset.z<0.&&frameEdge<0.;
        float panelX=abs(entrance.x)-hangarOpening.x*hangarSlide;
        if(atEntrance&&panelX<0.)discard;
        vec3 n=normalize(worldNormal);
        vec2 photoUv=vec2(fract(surfaceUv.x+.34),surfaceUv.y);
        vec3 color=texture2D(marsMap,photoUv).rgb;
        color=clamp((color-vec3(.18))*1.08+vec3(.18),vec3(.025),vec3(1.));
        float sunward=smoothstep(-.12,.85,dot(n,normalize(vec3(-.3,.5,.81))));
        float daylight=gl_FrontFacing ? .65+.35*sunward : .085+.09*sunward;
        if(atEntrance){
          // Both flush aqua panels slide into the sides, carrying their seams with them.
          vec3 aqua=vec3(.12,.52,.54);
          if(panelX<2.||abs(panelX-22.)<1.||abs(panelX-74.)<1.)aqua=vec3(.09,.30,.32);
          color=mix(color,aqua,hangarDetail*.87);
        }else if(worldOffset.z<0.&&frameEdge<8.){
          vec3 frame=vec3(.25,.29,.33);
          if(portal.x>2.&&portal.x<5.&&portal.y<-5.)frame=vec3(1.,.56,.19);
          if(entrance.y>0.&&portal.y>2.&&portal.y<5.&&abs(entrance.x)<14.)frame=vec3(.79,.90,1.);
          color=mix(color,frame,hangarDetail);
        }
        gl_FragColor=vec4(color*daylight*.98,1.);
        #include <colorspace_fragment>
      }`});
    this.planetSurface=new T.Mesh(new T.SphereGeometry(body.radius,96,64),surface);
    planet.add(this.planetSurface);
    const atmosphereRadius=body.radius+Math.max(body.atmosphere,body.radius*.15);
    // Soft exterior-only glow: fragments over the planet surface are discarded.
    // The outer extent remains 15% of the planet radius.
    // Ray-to-center distance keeps the halo aligned with the limb even at close camera ranges.
    const atmosphere=new T.Mesh(new T.SphereGeometry(atmosphereRadius,96,64),new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,uniforms:{innerRatio:{value:body.radius/atmosphereRadius},outerRadius:{value:atmosphereRadius},innerColor:{value:new T.Color(0x167ca8)},outerColor:{value:new T.Color(0x07456d)}},vertexShader:'varying vec3 viewPoint;varying vec3 centerView;void main(){vec4 p=modelViewMatrix*vec4(position,1.);viewPoint=p.xyz;centerView=(modelViewMatrix*vec4(0.,0.,0.,1.)).xyz;gl_Position=projectionMatrix*p;}',fragmentShader:`
      varying vec3 viewPoint;varying vec3 centerView;
      uniform float innerRatio;uniform float outerRadius;uniform vec3 innerColor;uniform vec3 outerColor;
      void main(){
        bool inside=length(centerView)<outerRadius;
        if((inside&&gl_FrontFacing)||(!inside&&!gl_FrontFacing))discard;
        float projectedRadius=length(cross(normalize(viewPoint),centerView))/outerRadius;
        if(projectedRadius<innerRatio)discard;
        float edge=clamp((projectedRadius-innerRatio)/(1.-innerRatio),0.,1.);
        float overlap=1.;
        vec3 color=mix(innerColor,outerColor,smoothstep(.05,.9,edge));
        float haze=.38*exp(-pow(edge/.45,2.));
        float fade=haze*(1.-smoothstep(.65,1.,edge));
        gl_FragColor=vec4(color,overlap*fade);
        #include <colorspace_fragment>
      }`}));
    planet.add(atmosphere);
    const rings=this.planetRings=new T.Group();
    rings.add(this.makePlanetRingDisk(body.radius));
    rings.visible=false;
    // Rotate the disk from the XY plane onto the planet's XZ equator.
    rings.rotation.x=Math.PI/2;planet.add(rings);
    planet.add(this.makePlanetHangar(body));
    return planet;
  }
  makePlanetHangar(body){
    const T=this.T,h=Battle.PLANET_HANGAR,hangar=this.planetHangar=new T.Group();
    hangar.name='Mars hangar';hangar.position.set(0,h.centerY,-body.radius);
    const steel=new T.MeshStandardMaterial({color:0x313f4c,roughness:.72,emissive:0x121b25,side:T.DoubleSide});
    const deck=new T.MeshStandardMaterial({color:0x45535a,roughness:.8,emissive:0x152028,side:T.DoubleSide});
    const amber=new T.MeshBasicMaterial({color:0xffb95a}),white=new T.MeshBasicMaterial({color:0xd1edff});
    const box=(material,w,height,depth,x,y,z)=>{
      const mesh=new T.Mesh(new T.BoxGeometry(w,height,depth),material);
      mesh.position.set(x,y,z);hangar.add(mesh);
    };
    const w=h.width/2,height=h.height/2,corners=[[-w,-height],[w,-height],[w,height],[-w,height]];
    const quad=(material,a,b,c,d)=>{
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...a,...c,...d],3));
      geometry.computeVertexNormals();hangar.add(new T.Mesh(geometry,material));
    };
    const front=corners.map(([x,y])=>[x,y,body.radius-Math.sqrt(body.radius**2-x**2-(y+h.centerY)**2)]);
    const back=corners.map(([x,y])=>[x,y,h.depth]);
    for(let edge=0;edge<4;edge++){
      const next=(edge+1)%4;
      quad(edge===0?deck:steel,front[edge],front[next],back[next],back[edge]);
    }
    for(const side of [-1,1]){
      for(const z of [20,52,77]){
        box(white,3,.8,18,side*(w-5),-height+.4,z);
        box(white,10,1,22,side*(w-15),height-.5,z);
      }
      box(amber,1,h.height-26,3,side*(w-.5),0,h.depth-3);
    }
    return hangar;
  }
  makePlanetRingDisk(planetRadius){
    const T=this.T,profileExtent=.60,opacity=.5;
    const innerRadius=planetRadius*1.43,outerRadius=innerRadius+planetRadius*1.56*profileExtent;
    const vertices=[],segments=256;
    const point=(segment,radius)=>{
      const angle=2*Math.PI*segment/segments;
      return [Math.cos(angle)*radius,Math.sin(angle)*radius,0];
    };
    for(let i=0;i<segments;i++){
      const a=point(i,innerRadius),b=point(i,outerRadius),c=point(i+1,outerRadius),d=point(i+1,innerRadius);
      vertices.push(...a,...b,...c,...a,...c,...d);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));

    // The radial profile combines bright ice bands, dark divisions and finer strands.
    const width=1024,profile=new Uint8Array(width*4);
    const bandSpread=.035;
    const bands=[[.035,1],[.139,.87],[.249,1],[.339,.40],[.418,.32],[.510,.33]];
    const outerAccents=[[.380,.008,.78],[.465,.010,.83]];
    const darkInnerBands=[.086,.192,.292];
    for(let i=0;i<width;i++){
      const radius=profileExtent*i/(width-1);
      let density=bands.reduce((sum,[center,strength])=>{
        const offset=(radius-center)/bandSpread;
        return sum+strength*Math.exp(-offset*offset);
      },0);
      for(const [center,spread,strength] of outerAccents){
        const offset=(radius-center)/spread;
        density+=strength*Math.exp(-offset*offset);
      }
      const strands=.72+.12*Math.sin(radius*370)+.09*Math.sin(radius*887+1)+.07*Math.sin(radius*1997+2);
      const fade=Math.min(1,radius/.012,(profileExtent-radius)/.035);
      let dark=0;
      for(const center of darkInnerBands){
        const offset=(radius-center)/.014;
        dark=Math.max(dark,Math.exp(-offset*offset));
      }
      profile[i*4]=Math.round(255*Math.min(1,density*strands*1.65)*fade);
      profile[i*4+1]=Math.round(255*Math.min(1,density)*fade);
      // Keep the dark bands independently opaque enough to show against the globe.
      profile[i*4+2]=Math.round(255*dark*fade);
      profile[i*4+3]=255;
    }
    // Mipmaps retain the luminous bands when the individual strands become subpixel.
    const texture=new T.DataTexture(profile,width,1);
    texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
    texture.generateMipmaps=true;texture.needsUpdate=true;
    const material=new T.ShaderMaterial({transparent:true,opacity,depthWrite:false,side:T.DoubleSide,
      uniforms:{profile:{value:texture},inner:{value:innerRadius/outerRadius},radius:{value:outerRadius},opacity:{value:opacity}},
      vertexShader:`
        uniform float radius;varying vec2 disk;varying vec2 viewOffset;
        void main(){
          disk=position.xy/radius;
          viewOffset=(mat3(modelViewMatrix)*position).xy/radius;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform sampler2D profile;uniform float inner;uniform float opacity;
        varying vec2 disk;varying vec2 viewOffset;
        void main(){
          float radial=(length(disk)-inner)/(1.-inner);
          vec3 ice=texture2D(profile,vec2(radial,.5)).rgb;
          float light=mix(.76,1.,smoothstep(-.65,.65,dot(viewOffset,vec2(.78,-.62))));
          // Echo the planet's aqua in the inner bands and one thin outer band.
          float outerAqua=(radial-.6333)/.025;
          float aqua=max(1.-smoothstep(.24,.53,radial),.55*exp(-outerAqua*outerAqua));
          vec3 blue=mix(vec3(.010,.095,.52),vec3(.075,.46,1.),ice.g);
          blue=mix(blue,vec3(.045,.72,.65),.75*aqua*smoothstep(.22,.85,ice.g));
          vec3 glint=mix(vec3(.50,.83,1.),vec3(.36,1.,.86),aqua);
          vec3 color=mix(blue,glint,smoothstep(.78,1.,ice.g)*ice.r*light);
          color=mix(color,vec3(.004,.025,.16),ice.b);
          gl_FragColor=vec4(color,opacity*max(ice.r*light,ice.b*.80));
          #include <colorspace_fragment>
        }`});
    return new T.Mesh(geometry,material);
  }
  makeSpace(){
    const T=this.T;let seed=811;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const positions=[],colors=[];for(let i=0;i<6000;i++){const theta=rnd()*Math.PI*2,u=rnd()*2-1,r=46000+rnd()*8000,l=Math.sqrt(1-u*u);positions.push(Math.cos(theta)*l*r,u*r,Math.sin(theta)*l*r);const c=new T.Color().setHSL(rnd()<.15?.08:.58,.05+rnd()*.10,.78+rnd()*.20);colors.push(c.r,c.g,c.b);}
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));this.stars=new T.Points(geometry,new T.PointsMaterial({size:190,sizeAttenuation:true,vertexColors:true,transparent:true,opacity:1}));this.stars.renderOrder=-100;this.scene.add(this.stars);
    // Continuous volumetric-style gas avoids texture seams and stays sharp in every view.
    const sky=new T.ShaderMaterial({side:T.BackSide,transparent:true,depthWrite:false,
      vertexShader:'varying vec3 skyRay;void main(){skyRay=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec3 skyRay;
        float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
        float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
        float fbm(vec3 p){float n=0.,a=.5;for(int i=0;i<5;i++){n+=noise(p)*a;p=p*2.07+vec3(1.3,2.8,4.1);a*=.5;}return n;}
        void main(){vec3 d=normalize(skyRay),p=d*4.+vec3(2.,4.,6.);
          float cloud=fbm(p*1.8+vec3(fbm(p+7.))*2.3);
          float band=exp(-pow((d.y+.06+sin(d.x*3.+d.z*4.)*.13)*3.,2.));
          float wisps=pow(smoothstep(.22,.84,cloud),1.5)*band;
          vec3 color=vec3(.006,.012,.025)+mix(vec3(.08,.22,.31),vec3(.27,.07,.24),smoothstep(.25,.76,fbm(p+16.)))*wisps;
          float opacity=.32+.64*smoothstep(.08,.75,wisps);
          gl_FragColor=vec4(color,opacity);}`
    });
    this.nebula=new T.Mesh(new T.SphereGeometry(38000,32,20),sky);this.nebula.rotation.y=.8;this.nebula.renderOrder=-90;this.scene.add(this.nebula);
    this.planet=this.makePlanet();this.scene.add(this.planet);
    this.makeRedSun();
  }
  makeRedSun(){
    const T=this.T;
    // The visible star and its red directional fill share one fixed sky direction.
    this.redSunDirection=new T.Vector3(-.28,-.32,-.94).normalize();
    this.redSun=new T.Group();this.redSun.name='Distant red sun';
    const core=new T.Mesh(new T.SphereGeometry(900,48,32),new T.ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec3 sunNormal;varying vec3 sunSurface;void main(){sunNormal=normalMatrix*normal;sunSurface=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec3 sunNormal;varying vec3 sunSurface;
        void main(){
          float limb=pow(max(0.,normalize(sunNormal).z),.45);
          float grain=.93+.07*sin(sunSurface.x*.04+sin(sunSurface.y*.035)*3.)*sin(sunSurface.z*.05);
          vec3 color=mix(vec3(.45,.006,.003),vec3(1.,.13,.025),limb)*grain;
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`
    }));core.name='Red stellar disk';core.renderOrder=-79;this.redSun.add(core);
    this.redSunHalo=new T.Mesh(new T.PlaneGeometry(6000,6000),new T.ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
      vertexShader:'varying vec2 haloUv;void main(){haloUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 haloUv;void main(){
        float radius=length(haloUv-.5)*2.;
        float glow=exp(-radius*radius*7.)*(1.-smoothstep(.65,1.,radius));
        gl_FragColor=vec4(vec3(1.,.075,.018),glow*.48);
        #include <colorspace_fragment>
      }`
    }));this.redSunHalo.name='Red stellar corona';this.redSunHalo.renderOrder=-80;this.redSun.add(this.redSunHalo);
    this.scene.add(this.redSun);
    if(this.warmLight){this.warmLight.color.setHex(0xff654b);this.scene.add(this.warmLight.target);}
  }
  updateRedSun(){
    if(!this.redSun)return;
    const anchor=this.camera.position;
    this.redSun.position.copy(anchor).addScaledVector(this.redSunDirection,50000);
    this.redSunHalo.quaternion.copy(this.camera.quaternion);
    if(this.warmLight){
      this.warmLight.position.copy(this.redSun.position);this.warmLight.target.position.copy(anchor);
      this.warmLight.target.updateMatrixWorld(true);
    }
  }
  makeSpatialGuides(){
    const T=this.T;
    const lines=(color,opacity,count)=>{
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(count*3),3));
      const o=new T.LineSegments(g,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}));
      o.frustumCulled=false;this.scene.add(o);return o;
    };
    this.spatial={levels:lines(0x6399b7,.10,256),grid:lines(0x589ba8,.12,84),rings:lines(0x76cbd5,.14,384),
      player:lines(0x79e4f0,.85,146),enemy:lines(0xff9c85,.85,146)};
    this.spatialEnabled=true;
  }
  updateTacticalPaths(){
    const T=this.T,sim=this.sim,now=sim.time||0;
    if(!this.tacticalPaths){
      this.tacticalPaths={};
      for(const [name,color] of [['Enterprise',0x398cff],['Yorktown',0x45e68b]]){
        const create=(opacity,fade=false)=>{
          const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(2400),3));geometry.setDrawRange(0,0);
          if(fade)geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(2400),3));
          const line=new T.LineSegments(geometry,new T.LineBasicMaterial({color,vertexColors:fade,transparent:true,opacity,depthWrite:false}));
          line.frustumCulled=false;this.scene.add(line);return line;
        };
        this.tacticalPaths[name]={history:[],warps:[],past:create(.9,true),future:create(.65,true)};
      }
    }
    if(this.pathSimulation!==sim||this.pathPlayer!==sim.player||now<(this.pathTime??-1)){
      for(const path of Object.values(this.tacticalPaths)){path.history=[];path.warps=[];}
      this.pathSimulation=sim;this.pathPlayer=sim.player;
    }
    this.pathTime=now;
    const write=(line,vertices)=>{const attr=line.geometry.attributes.position;attr.array.set(vertices);attr.needsUpdate=true;line.geometry.setDrawRange(0,vertices.length/3);};
    for(const [name,state] of [['Enterprise',sim.player],['Yorktown',sim.enemy]]){
      const path=this.tacticalPaths[name],history=path.history;
      const known=name==='Enterprise'||sim.freeFlight||sim.contact;
      while(history.length&&history[0].time<now-30)history.shift();
      path.warps=path.warps.filter(warp=>warp.time>=now-30);
      const last=history[history.length-1];
      if(known&&state.hull>0&&(!last||now-last.time>=.1-1e-6))history.push({time:now,x:state.x,y:state.y,z:state.z});
      const visible=this.mode==='tactical'&&!sim.replayShot&&!sim.result&&known&&state.hull>0;
      path.past.visible=path.future.visible=visible;
      if(!visible)continue;
      const vertices=[],colors=[],trace=[...history,{time:now,x:state.x,y:state.y,z:state.z}];
      for(const warp of path.warps){
        vertices.push(warp.from.x,warp.from.y,warp.from.z,warp.to.x,warp.to.y,warp.to.z);
        const strength=Math.pow(Battle.clamp(1-(now-warp.time)/30,0,1),1.3);
        for(let i=0;i<2;i++)colors.push(strength,strength,strength);
      }
      const oldest=history[0]?.time??now,fadeSpan=Math.max(.1,now-oldest);
      for(let i=1;i<trace.length;i++){
        const a=trace[i-1],b=trace[i],elapsed=b.time-a.time;
        // Warp events supply their exact jump lines; other gaps stay disconnected.
        if(elapsed<=0||elapsed>.3||Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)>Math.max(100,elapsed*400))continue;
        vertices.push(a.x,a.y,a.z,b.x,b.y,b.z);
        for(const point of [a,b]){const strength=Math.pow(Battle.clamp((point.time-oldest)/fadeSpan,0,1),1.3);colors.push(strength,strength,strength);}
      }
      write(path.past,vertices);
      const colorAttribute=path.past.geometry.attributes.color;colorAttribute.array.set(colors);colorAttribute.needsUpdate=true;
      const forecast=[],forecastColors=[],point={x:state.x,y:state.y,z:state.z,heading:state.heading,pitch:state.pitch};
      const speed=state.speed||0,yaw=state.turnRate||0,pitchRate=state.pitchRate||0,dt=.25;
      for(let i=0;i<60;i++){
        const before={x:point.x,y:point.y,z:point.z};
        point.heading+=yaw*dt*.5;point.pitch=Battle.clamp(point.pitch+pitchRate*dt*.5,-85,85);
        const d=Battle.direction(point);point.x+=d.x*speed*dt;point.y+=d.y*speed*dt;point.z+=d.z*speed*dt;
        point.heading+=yaw*dt*.5;point.pitch=Battle.clamp(point.pitch+pitchRate*dt*.5,-85,85);
        if(i%4<2||i===59){
          forecast.push(before.x,before.y,before.z,point.x,point.y,point.z);
          for(const fraction of [i/60,(i+1)/60]){const strength=Math.pow(1-fraction,1.3);forecastColors.push(strength,strength,strength);}
        }
      }
      write(path.future,forecast);
      const forecastAttribute=path.future.geometry.attributes.color;forecastAttribute.array.set(forecastColors);forecastAttribute.needsUpdate=true;
    }
  }
  updateSpatialGuides(){
    const p=this.sim.player,e=this.sim.enemy,T=this.T,tactical=this.mode==='tactical',chase=this.mode==='chase';
    const active=this.spatialEnabled&&this.mode!=='cinematic'&&!this.sim.result;
    for(const [key,o] of Object.entries(this.spatial))o.visible=active&&!(tactical&&['levels','rings','player','enemy'].includes(key))&&
      !(chase&&['rings','player'].includes(key))&&!(this.sim.freeFlight&&['player','enemy'].includes(key))&&(key!=='enemy'||this.sim.contact);
    if(!active)return;
    const write=(o,points)=>{const a=o.geometry.attributes.position;a.array.set(points);a.needsUpdate=true;o.geometry.setDrawRange(0,points.length/3);};
    // Fixed world axes: pitching or turning never tilts the reference plane.
    const range=this.sim.contact?this.sim.range:600;
    // Tactical uses a calm, single-plane 5 km grid instead of stacked decks and range rings.
    const raw=tactical?500*Math.max(1,this.zoom||1):Math.max(100,range/4),base=10**Math.floor(Math.log10(raw));
    const step=([1,2,5,10].find(n=>n*base>=raw))*base;
    this.gridStep=chase?step*2:step;
    const x=Math.round(p.x/step)*step,z=Math.round(p.z/step)*step,extent=(chase?4:5)*step,grid=[];
    for(let i=chase?-4:-5;i<=(chase?4:5);i+=chase?2:1)grid.push(x+i*step,p.y,z-extent,x+i*step,p.y,z+extent,x-extent,p.y,z+i*step,x+extent,p.y,z+i*step);
    write(this.spatial.grid,grid);
    this.spatial.grid.material.opacity=tactical||chase?.10:.12;
    this.spatial.levels.material.opacity=chase?.065:.10;
    // Chase keeps only two faint deck outlines and corner rails for depth.
    const levels=[];this.levelLabels=[];
    if(!tactical)for(const level of chase?[-1,1]:[-2,-1,1,2]){
      const y=p.y+level*step;
      if(chase)levels.push(x-extent,y,z-extent,x+extent,y,z-extent,x+extent,y,z-extent,x+extent,y,z+extent,x+extent,y,z+extent,x-extent,y,z+extent,x-extent,y,z+extent,x-extent,y,z-extent);
      else for(let i=-5;i<=5;i++)levels.push(x+i*step,y,z-extent,x+i*step,y,z+extent,x-extent,y,z+i*step,x+extent,y,z+i*step);
      this.levelLabels.push({x:x+step*2,y,z:z+step*2,text:(level>0?'+':'')+(level*step/100).toFixed(1)+' KM'});
    }
    if(!tactical)for(const ix of chase?[-4,4]:[-4,0,4])for(const iz of chase?[-4,4]:[-4,0,4])levels.push(x+ix*step,p.y-(chase?1:2)*step,z+iz*step,x+ix*step,p.y+(chase?1:2)*step,z+iz*step);
    write(this.spatial.levels,levels);
    const rings=[];
    if(!tactical&&!chase)for(let r=1;r<=3;r++)for(let i=0;i<64;i++){
      const a=i*Math.PI/32,b=(i+1)*Math.PI/32;
      rings.push(p.x+Math.cos(a)*step*r,p.y,p.z+Math.sin(a)*step*r,p.x+Math.cos(b)*step*r,p.y,p.z+Math.sin(b)*step*r);
    }
    write(this.spatial.rings,rings);
    const marker=Math.max(15,Math.min(step*.13,90));
    for(const [key,s] of [['player',p],['enemy',e]]){
      if(tactical||chase&&key==='player'){write(this.spatial[key],[]);continue;}
      const points=[s.x,p.y,s.z,s.x,s.y,s.z];
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
        points.push(s.x+Math.cos(a)*marker,p.y,s.z+Math.sin(a)*marker,s.x+Math.cos(b)*marker,p.y,s.z+Math.sin(b)*marker);
      }
      // Cross at the footprint; keep the space ahead of each ship clear.
      points.push(s.x-marker*1.4,p.y,s.z,s.x+marker*1.4,p.y,s.z,s.x,p.y,s.z-marker*1.4,s.x,p.y,s.z+marker*1.4);
      write(this.spatial[key],points);
    }
    const obstruction=this.sim.stationTrace?.(p,e);
    const aligned=this.sim.lock,inRange=this.sim.range<=1500;
    const seen=this.project(e).visible;
    this.targetGuideColor=Battle.targetingColor(this.sim,seen);
    this.targetGuideState=obstruction?'K7 BLOCKING SHOT':aligned&&inRange?'IN PHASER ARC / RANGE':aligned?'ALIGNED / CLOSE RANGE':seen?'IN VIEW':'TRACKING CONTACT';
  }
  frameCloseEngagement(){
    // Keep the user's distance: enemy range must not trigger camera reframing.
    this.closeFraming=false;return false;
  }
  levelChaseRotation(){
    const ship=this.ships.Enterprise,euler=ship.rotation.clone();
    euler.z=0;return ship.quaternion.clone().setFromEuler(euler);
  }
  setCamera(mode){
    const previous=this.mode,shuttleView=value=>['cinematic','tactical'].includes(value);
    if(mode==='tactical'&&previous!=='tactical'){
      if(!this.cinemaShuttlePose&&this.camera)this.cinemaShuttlePose={position:this.camera.position.clone(),gaze:this.camera.getWorldDirection(new this.T.Vector3())};
      this.cinemaViewControls=previous==='cinematic'?{zoom:this.zoom,orbit:{...this.orbit}}:{zoom:1,orbit:{x:0,y:0}};
      this.tacticalBaseDistance=null;
    }
    if(mode!==previous&&!(shuttleView(mode)&&shuttleView(previous))){this.cinemaTracking=null;this.cinemaActiveTracking=null;this.cinemaSecondTracking=null;this.cinemaThirdTracking=null;this.cinemaDirector=null;}
    const chaseStyle=value=>value==='chase'||value==='cinematic',preserve=mode!==previous&&chaseStyle(mode)&&chaseStyle(previous);
    this.mode=mode;this.updateStationDetail();
    if(!preserve){this.closeFraming=false;this.orbit={x:0,y:0};this.zoom=1;if(mode!=='tactical'&&this.camera&&this.camera.zoom!==1){this.camera.zoom=1;this.camera.updateProjectionMatrix();}}
    if(mode==='cinematic'&&previous==='tactical'&&this.cinemaViewControls){this.zoom=this.cinemaViewControls.zoom;this.orbit={...this.cinemaViewControls.orbit};}
  }
  updateStationDetail(){
    if(!this.station)return;
    const simplified=this.mode==='tactical'&&!this.sim?.replayShot;
    const destroyed=!!this.sim?.station?.destroyed;
    if(this.stationDetail?.station!==this.station){
      const T=this.T,materials=new Map(),records=[];
      const plain=material=>{
        if(!materials.has(material))materials.set(material,new T.MeshStandardMaterial({color:material.color?.clone()||0xb8c1bc,roughness:.95,metalness:0,side:material.side}));
        return materials.get(material);
      };
      this.station.traverse(part=>{
        const light=this.station.userData.lights.has(part);
        const hide=light||part.isInstancedMesh||part.isLineSegments||part.name.startsWith('K7 curved hangar');
        if(this.station.userData.windowBatches.has(part))records.push({part,window:true,material:part.material,visible:part.visible});
        else if(hide)records.push({part,hide:true,light,visible:part.visible});
        else if(part.isMesh&&part.material)records.push({part,material:part.material,plain:Array.isArray(part.material)?part.material.map(plain):plain(part.material)});
      });
      this.stationDetail={station:this.station,records,simplified:null,destroyed:null};
    }
    if(this.stationDetail.simplified===simplified&&this.stationDetail.destroyed===destroyed)return;
    for(const record of this.stationDetail.records){
      if(record.window){
        record.part.visible=!simplified&&record.visible;
        record.part.material=destroyed?this.station.userData.windowDark:record.material;
      }else if(record.hide)record.part.visible=!simplified&&record.visible&&!(destroyed&&record.light);
      else record.part.material=simplified?record.plain:record.material;
    }
    this.stationDetail.simplified=simplified;
    this.stationDetail.destroyed=destroyed;
  }
  trackFreeFlightCamera(position,target){
    if(!this.sim.freeFlight||this.sim.replayShot||this.sim.result||this.mode==='cinematic'||this.liveCinemaRig&&this.mode==='tactical'){this.freeFlightCamera=null;return false;}
    const p=this.sim.player,anchor=new this.T.Vector3(p.x,p.y,p.z);
    if(this.mode==='chase'||this.mode==='cinematic'){
      const T=this.T,yaw=-(p.heading||0)*Math.PI/180,pitch=(p.pitch||0)*Math.PI/180,up=new T.Vector3(0,1,0),right=new T.Vector3(1,0,0);
      const offset=new T.Vector3(0,48,235).applyAxisAngle(up,this.orbit.x);offset.y+=this.orbit.y*230;
      offset.multiplyScalar(this.zoom*Math.max(1,1.4/this.framingAspect)).applyAxisAngle(right,pitch).applyAxisAngle(up,yaw);
      if(offset.length()<110)offset.setLength(110);
      position.copy(anchor).add(offset);target.copy(anchor);return true;
    }
    const key=[this.mode,this.zoom,this.orbit.x,this.orbit.y].join('/');
    if(this.freeFlightCamera?.key!==key)this.freeFlightCamera={key,position:position.clone().sub(anchor),target:target.clone().sub(anchor)};
    position.copy(anchor).add(this.freeFlightCamera.position);target.copy(anchor).add(this.freeFlightCamera.target);return true;
  }
  tacticalCamera(camPos,targetPos){
    const T=this.T,a=this.ships.Enterprise.position,b=this.ships.Yorktown.position;
    targetPos.copy(a).lerp(b,.5);
    const tilt=.015+Math.abs(this.orbit.y)*.18;
    const direction=new T.Vector3(Math.sin(this.orbit.x)*tilt,1,Math.cos(this.orbit.x)*tilt).normalize();
    // A long lens keeps equal ships similarly sized across different altitudes.
    // The fixed 25 km vertical span matches the requested overview reference.
    const compression=4,aspect=this.camera.aspect||1,tan=Math.tan(this.camera.fov*Math.PI/360);
    const span=2500*Math.max(1,1/aspect),distance=span/2/tan*compression*Math.max(.5,this.zoom);
    if(this.camera.zoom!==compression){this.camera.zoom=compression;this.camera.updateProjectionMatrix();}
    camPos.copy(targetPos).addScaledVector(direction,distance);
    this.camera.far=Math.max(65000,distance+a.distanceTo(b)+1000);
  }
  frameEnterpriseLow(dt=0,snap=false,endingCinema=this.liveVictoryCinema()||this.holdLiveEnding()){
    // Extra wheel zoom uses the lens once the camera reaches safe hull clearance.
    if(this.sim.replayShot?.cinema||this.mode==='cinematic'&&!this.sim.replayShot&&(!this.sim.result||endingCinema)){
      this.camera.zoom=this.sim.replayShot?.cinemaCloseup?1:(this.cinemaActiveTracking||this.cinemaTracking)?.lensZoom??1;this.camera.updateProjectionMatrix();
      if([4,5].includes(this.cinemaDirector?.active)&&!this.sim.replayShot?.cinemaCloseup){
        const anchor=this.ships.Enterprise.position.clone().project(this.camera);
        if(anchor.z>=-1&&anchor.z<=1){this.camera.projectionMatrix.elements[8]+=anchor.x;this.camera.projectionMatrix.elements[9]+=anchor.y+.32;this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();}
      }
      return;
    }
    const eligible=this.mode==='chase'&&!this.sim.replayShot&&!this.sim.result;
    if(this.mode!=='tactical'&&!this.sim.replayShot){
      const desired=eligible?Math.max(1,.5/(this.zoom||1)):1;
      this.gameplayLensZoom=snap||!Number.isFinite(this.gameplayLensZoom)||dt<=0?desired:this.gameplayLensZoom+(desired-this.gameplayLensZoom)*(1-Math.exp(-dt*3));
      this.camera.zoom=this.gameplayLensZoom;
    }
    this.camera.updateProjectionMatrix();
    if(!eligible)return;
    const anchor=this.ships.Enterprise.position.clone().project(this.camera);
    if(anchor.z<-1||anchor.z>1)return;
    // Stable bottom-center framing, independent of Yorktown's screen position.
    this.camera.projectionMatrix.elements[8]+=anchor.x;
    this.camera.projectionMatrix.elements[9]+=anchor.y+.44;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
  applyReplayDrift(){
    const shot=this.sim.replayShot,composition=this.replayComposition;if(!shot||!composition||shot.cinema)return;
    const age=Math.max(0,(shot.screenAt??shot.at??0)-composition.started),progress=Math.min(1,age/6),sign=composition.focus==='Yorktown'?-1:1;
    // A small film-plane pan leaves the chosen damage-facing angle and lens scale intact.
    this.camera.projectionMatrix.elements[8]+=sign*.08*progress;
    this.camera.projectionMatrix.elements[9]+=.012*progress;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
  chaseCamera(camPos,targetPos){
    const T=this.T,q=this.levelChaseRotation();
    const offset=new T.Vector3(0,45,235).applyAxisAngle(new T.Vector3(0,1,0),this.orbit.x);
    offset.y+=this.orbit.y*230;offset.multiplyScalar(this.zoom*Math.max(1,1.4/this.framingAspect)).applyQuaternion(q);
    if(offset.length()<110)offset.setLength(110);
    camPos.copy(this.ships.Enterprise.position).add(offset);
    targetPos.copy(this.ships.Enterprise.position);
  }
  tacticalShipOutline(ship){
    if(!ship?.userData.model)return null;
    this.tacticalOutlines??=new WeakMap();if(this.tacticalOutlines.has(ship))return this.tacticalOutlines.get(ship);
    const T=this.T,model=ship.userData.model;model.updateWorldMatrix(true,true);
    const inverse=model.matrixWorld.clone().invert(),point=new T.Vector3();
    const hull=points=>{
      points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const chain=items=>{const out=[];for(const p of items){while(out.length>1&&cross(out.at(-2),out.at(-1),p)<=1e-10)out.pop();out.push(p);}return out;};
      return [...chain(points).slice(0,-1),...chain([...points].reverse()).slice(0,-1)];
    };
    const parts=(ship.userData.breakupParts||[]).map(part=>{
      const points=[];part.traverse(mesh=>{
        const vertices=mesh.geometry?.attributes.position;if(!vertices)return;
        for(let i=0;i<vertices.count;i++){point.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);points.push([point.x,point.z]);}
      });
      const side=part.userData.pylonSide||Object.entries(ship.userData.nacelles||{}).find(([,object])=>object===part)?.[0];
      return {side,points:hull(points)};
    }).filter(part=>part.points.length>2);
    const z=parts.flatMap(part=>part.points.map(point=>point[1])),min=Math.min(...z),max=Math.max(...z);
    const outline={parts,centerZ:(min+max)/2,length:max-min,scale:25/(max-min||1)};
    this.tacticalOutlines.set(ship,outline);return outline;
  }
  cinemaSubject(ship){
    const T=this.T;this.cinemaSubjectCenters??=new WeakMap();this.cinemaSubjectBounds??=new WeakMap();
    if(!this.cinemaSubjectCenters.has(ship)){
      ship.updateWorldMatrix(true,true);const min=new T.Vector3(Infinity,Infinity,Infinity),max=new T.Vector3(-Infinity,-Infinity,-Infinity),point=new T.Vector3();let found=false;
      const inverse=ship.matrixWorld.clone().invert(),localMin=min.clone(),localMax=max.clone();
      (ship.userData.model||ship).traverse(mesh=>{
        if(!mesh.isMesh||!mesh.geometry)return;if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox;
        for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){point.set(x,y,z).applyMatrix4(mesh.matrixWorld);min.min(point);max.max(point);point.applyMatrix4(inverse);localMin.min(point);localMax.max(point);found=true;}
      });
      this.cinemaSubjectCenters.set(ship,found?ship.worldToLocal(min.add(max).multiplyScalar(.5)):new T.Vector3());
      const corners=[];
      if(found)for(const x of [localMin.x,localMax.x])for(const y of [localMin.y,localMax.y])for(const z of [localMin.z,localMax.z])corners.push(new T.Vector3(x,y,z));
      this.cinemaSubjectBounds.set(ship,corners);
    }
    return ship.localToWorld(this.cinemaSubjectCenters.get(ship).clone());
  }
  cinemaMotionAim(center,state,step,leadRoom=false){
    const T=this.T,relative=center.clone().sub(state.position),time=state.elapsed;
    if(!state.operator||state.operator.focus!==state.focus)state.operator={focus:state.focus,time,observed:relative.clone(),history:[{time,relative:relative.clone()}],velocity:new T.Vector3(),lead:new T.Vector3()};
    const operator=state.operator,elapsed=time-operator.time;
    if(elapsed>0)operator.history.push({time,relative:relative.clone()});
    while(operator.history.length>2&&operator.history[1].time<time-1)operator.history.shift();
    // ST-Command's shuttle operator: delayed observation, smoothed apparent
    // velocity, and 1.1 seconds of transverse lead capped to 28% of half-frame.
    const observedTime=time-(.28+.06*Math.sin(time*.85)),history=operator.history;let observed=history[0].relative.clone();
    for(let i=1;i<history.length;i++){
      const a=history[i-1],b=history[i];
      if(observedTime<=b.time){observed.copy(a.relative).lerp(b.relative,Battle.clamp((observedTime-a.time)/(b.time-a.time),0,1));break;}
      observed.copy(b.relative);
    }
    if(elapsed>0)operator.velocity.lerp(observed.clone().sub(operator.observed).multiplyScalar(1/elapsed),1-Math.exp(-step/.28));
    const forward=relative.clone().normalize(),lead=operator.velocity.clone().addScaledVector(forward,-operator.velocity.dot(forward)).multiplyScalar(1.1);
    operator.leadLimit=relative.length()*Math.tan(this.framingFov*Math.PI/360)/Math.max(.3,state.lensZoom)*Math.min(1,this.framingAspect)*.28;
    if(lead.length()>operator.leadLimit)lead.setLength(operator.leadLimit);
    operator.lead.lerp(lead,1-Math.exp(-step/.4));if(operator.lead.length()>operator.leadLimit)operator.lead.setLength(operator.leadLimit);
    operator.observed.copy(observed);operator.time=time;
    const aim=state.position.clone().add(observed).add(operator.lead);
    if(leadRoom){
      // Preserve ST-Command's reaction lag, but do not let that lag consume all
      // the look room when a fast subject reaches the lead cap. Ease the
      // composition ahead of the apparent motion, leaving the ship trailing.
      operator.roomCorrection??=new T.Vector3();
      const correction=new T.Vector3(),length=operator.lead.length();
      if(length>.01){
        const along=operator.lead.clone().multiplyScalar(1/length),room=aim.clone().sub(center).dot(along);
        correction.copy(along).multiplyScalar(Math.max(0,length*.35-room));
      }
      operator.roomCorrection.lerp(correction,1-Math.exp(-step/.4));aim.add(operator.roomCorrection);
    }
    return aim;
  }
  cinemaPreferredAzimuth(state){
    const T=this.T,yaw=this.ships.Enterprise.rotation.y,aft=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const along=new T.Vector3(state.actionSide.z,0,-state.actionSide.x);
    // Seek Enterprise's rear quarter on the established side of the action.
    // Project the aft preference along the line instead of flipping camera sides.
    const quarter=Math.atan2(aft.dot(along)*.9,.85),manual=Battle.clamp(this.orbit.x||0,-.3,.3);
    return Math.atan2(state.actionSide.x,state.actionSide.z)+Battle.clamp(quarter+manual+Math.sin(state.elapsed*.025)*.08,-1.05,1.05);
  }
  cinemaSubjectHullSide(state,name,step=0){
    const T=this.T,wide=this.cinemaWideTracking||this.cinemaTracking;
    if(!wide)return state.hullViewSide??1;
    const right=new T.Vector3().crossVectors(wide.gaze,new T.Vector3(0,1,0)).normalize();
    const screenX=subject=>{const sight=this.cinemaSubject(this.ships[subject]).sub(wide.position);return sight.dot(right)/Math.max(1,sight.dot(wide.gaze));};
    const separation=screenX(name)-screenX(name==='Enterprise'?'Yorktown':'Enterprise');
    if(Math.abs(separation)>.025){
      const side=separation>0?-1:1;
      if(state.hullViewSide===undefined||state.hullViewSide===side){state.hullViewSide=side;state.pendingHullSide=null;state.pendingHullSideTime=0;}
      else if(step>0){
        if(state.pendingHullSide!==side){state.pendingHullSide=side;state.pendingHullSideTime=0;}
        state.pendingHullSideTime+=step;
        if(state.pendingHullSideTime>=.6){state.hullViewSide=side;state.pendingHullSide=null;state.pendingHullSideTime=0;}
      }
    }else{state.pendingHullSide=null;state.pendingHullSideTime=0;}
    return state.hullViewSide??1;
  }
  relocateCinemaShuttle(state,a,b,paired,withdrawing){
    const T=this.T,tracker=this.cinemaCoverage==='tight',pair=!tracker&&paired&&!withdrawing&&a.distanceTo(b)<2200,center=pair?a.clone().lerp(b,.5):tracker&&this.cinemaCoverageSubject==='Yorktown'?b.clone():a.clone();
    const range=pair?Math.max(900,Math.min(1800,a.distanceTo(b)*.95/Math.min(1,this.framingAspect))):tracker?600:650;
    for(const elevation of [.18,.4,.55])for(const offset of [0,.55,-.55,1.05,-1.05]){
      const axis=Math.atan2(state.actionSide.x,state.actionSide.z),preferred=this.cinemaPreferredAzimuth(state)-axis;
      const azimuth=axis+Battle.clamp(preferred+offset,-1.05,1.05);
      const direction=tracker&&[1,2].includes(this.cinemaCoverageIndex)?new T.Vector3(this.cinemaSubjectHullSide(state,this.cinemaCoverageSubject)*Math.max(.4,.8-Math.abs(offset)*.25),elevation,.7+Math.abs(offset)*.2).applyQuaternion(this.ships[this.cinemaCoverageSubject].quaternion).normalize():new T.Vector3(Math.sin(azimuth),elevation,Math.cos(azimuth)).normalize(),position=center.clone().addScaledVector(direction,range);
      if(this.sim.stationTrace?.(position,position,100)||this.sim.stationTrace?.(position,center,20)||(this.sim.planetClearance?.(position)??Infinity)<200)continue;
      state.position.copy(position);state.velocity.set(0,0,0);state.flightAcceleration?.set(0,0,0);state.gaze.copy(center).sub(position).normalize();
      state.framingCenter=center;state.operator=null;state.panRotation=null;state.panRate=0;state.lensVelocity=0;state.lensZoom=pair?.5:1;
      state.focus=tracker?this.cinemaCoverageSubject:pair?'pair':'Enterprise';state.detour=null;state.nextShot=state.elapsed+8;return true;
    }
    return false;
  }
  isLiveCinemaBridge(){
    return this.liveCinemaRig&&this.mode==='cinematic'&&!this.sim.replayShot&&this.cinemaDirector?.bridge;
  }
  enterpriseForwardPose(position,gaze){
    const ship=this.ships.Enterprise;
    position.set(0,30,-90).applyQuaternion(ship.quaternion).add(ship.position);
    gaze.set(0,0,-1).applyQuaternion(ship.quaternion);
  }
  renderEnterpriseViewscreen(endingCinema=false){
    const cinemaPOV=this.cinemaDirector?.active===3&&(this.sim.replayShot?.cinema||this.mode==='cinematic'&&!this.sim.result);
    const bridge=this.isLiveCinemaBridge()&&(!this.sim.result||endingCinema);
    if(!cinemaPOV&&!bridge&&!(this.mode==='forward'&&!this.sim.replayShot&&!this.sim.result))return;
    if(!this.enterpriseViewscreen){
      const T=this.T,canvas=document.createElement('canvas');canvas.width=1536;canvas.height=960;
      const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
      const wall=c.createLinearGradient(0,0,0,h);wall.addColorStop(0,'#090c15');wall.addColorStop(.55,'#172237');wall.addColorStop(1,'#253b54');
      c.fillStyle=wall;c.fillRect(0,0,w,h);
      const opening=()=>{
        const left=w*.16,right=w*.84,top=h*.12,bottom=h*.79,radius=h*.004;
        c.beginPath();c.moveTo(left+radius,top);c.lineTo(right-radius,top);c.quadraticCurveTo(right,top,right,top+radius);
        c.lineTo(right,bottom-radius);c.quadraticCurveTo(right,bottom,right-radius,bottom);c.lineTo(left+radius,bottom);
        c.quadraticCurveTo(left,bottom,left,bottom-radius);c.lineTo(left,top+radius);c.quadraticCurveTo(left,top,left+radius,top);c.closePath();
      };
      // A real transparent opening reveals the live 3D render. The same cached
      // frame is composited into the canvas for Cinema, forward view and exports.
      opening();c.save();c.globalCompositeOperation='destination-out';c.fill();c.restore();
      opening();c.strokeStyle='#101c32';c.lineWidth=20;c.stroke();
      opening();c.shadowColor='#458aff';c.shadowBlur=15;c.strokeStyle='#518bce';c.lineWidth=5;c.stroke();
      c.shadowBlur=0;c.strokeStyle='#9dcae5';c.lineWidth=1;c.stroke();
      for(const side of [0,1]){
        c.fillStyle='#251719';c.strokeStyle='#35282c';c.lineWidth=3;
        const x=side?w*.89:0;c.fillRect(x,h*.22,w*.11,h*.30);c.strokeRect(x,h*.22,w*.11,h*.30);
        for(let row=0;row<6;row++)for(let col=0;col<3;col++){
          c.beginPath();c.fillStyle=row===2&&col===(side?2:0)?'#52a546':'#11151a';
          c.ellipse(x+w*(.025+col*.03),h*(.25+row*.045),5,3,0,0,Math.PI*2);c.fill();
        }
      }
      c.fillStyle='#142236';c.fillRect(w*.36,h*.845,w*.28,h*.045);
      c.fillStyle='#b7a178';c.font='11px monospace';c.textAlign='center';c.fillText('U.S.S. ENTERPRISE  /  FORWARD VIEW',w*.5,h*.045);
      c.fillStyle='#7393a7';c.font='9px monospace';c.textAlign='left';c.fillText('BRIDGE VIEWSCREEN',w*.04,h*.95);
      const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
      const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,2);camera.position.z=1;
      const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
      // Keep the large wall texture cached; only upload the small animated strip.
      const lights=document.createElement('canvas');lights.width=512;lights.height=80;
      const lightTexture=new T.CanvasTexture(lights);lightTexture.colorSpace=T.SRGBColorSpace;lightTexture.generateMipmaps=false;lightTexture.minFilter=T.LinearFilter;
      const lightMaterial=new T.MeshBasicMaterial({map:lightTexture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
      const lightPanel=new T.Mesh(new T.PlaneGeometry(.60,.10),lightMaterial);lightPanel.position.set(0,-.735,.01);lightPanel.renderOrder=1;scene.add(lightPanel);
      this.enterpriseViewscreen={scene,camera,texture,lights,lightTexture,lightFrame:-1};
    }
    this.updateBridgeIndicatorLights();
    const autoClear=this.renderer.autoClear;this.renderer.autoClear=false;
    try{this.renderer.render(this.enterpriseViewscreen.scene,this.enterpriseViewscreen.camera);}finally{this.renderer.autoClear=autoClear;}
  }
  updateBridgeIndicatorLights(){
    const panel=this.enterpriseViewscreen,time=Math.max(0,this.sim.time||0),frame=Math.floor(time*32);
    if(panel.lightFrame===frame)return;panel.lightFrame=frame;
    const c=panel.lights.getContext('2d'),w=panel.lights.width,h=panel.lights.height;
    c.clearRect(0,0,w,h);
    // ST Command's 3 / 6 / 3 lenses: eight steps per second, then a dark pause.
    const positions=[4638,4655,4672,4707,4724,4741,4758,4775,4792,4827,4844,4861];
    const cycle=time%2.75,head=Math.floor(cycle*8),progress=cycle*8-head;
    for(let i=0;i<positions.length;i++){
      const x=w*(.08+.84*(positions[i]-4638)/(4861-4638)),y=h*.5;
      c.fillStyle='#101820';c.fillRect(x-5,y-9,10,18);
      const phase=head-i,age=phase+progress;
      const fade=Battle.clamp((age-2.5)/.5,0,1),smoothFade=fade*fade*(3-2*fade);
      const brightness=cycle>=1.75||phase<0?0:phase===0?1:phase<2.5?.7*Math.exp(-.7*(age-1))*(1-smoothFade):0;
      if(brightness<=0)continue;
      c.save();c.globalAlpha=brightness;c.fillStyle=phase===0?'#fff0c2':'#ff8f29';
      c.shadowColor=c.fillStyle;c.shadowBlur=12;c.fillRect(x-4,y-7,8,14);c.restore();
    }
    panel.lightTexture.needsUpdate=true;
  }
  renderCinemaFade(){
    const opacity=this.mode==='cinematic'&&!this.sim.result&&(!this.sim.replayShot||this.sim.replayShot.cinema)?(this.cinemaActiveTracking||this.cinemaTracking)?.fadeOpacity||0:0;
    if(opacity<=0)return;
    if(!this.cinemaFade){
      const T=this.T,scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,2);camera.position.z=1;
      const material=new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity,depthTest:false,depthWrite:false,toneMapped:false});
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material));this.cinemaFade={scene,camera,material};
    }
    this.cinemaFade.material.opacity=opacity;
    const autoClear=this.renderer.autoClear;this.renderer.autoClear=false;
    try{this.renderer.render(this.cinemaFade.scene,this.cinemaFade.camera);}finally{this.renderer.autoClear=autoClear;}
  }
  cinemaRigLabel(){
    if(this.liveCinemaRig&&!this.sim.replayShot){
      if(this.cinemaDirector?.bridge&&this.mode==='cinematic')return cinemaBridgeLabel;
      return cinemaRigLabels[cinemaRigFeeds.indexOf(this.cinemaDirector?.active??0)];
    }
  }
  takeCinemaCamera(index=null,{override=false,bridge=false}={}){
    if(this.liveCinemaRig&&index===4)index=1;
    const allowed=this.liveCinemaRig?cinemaRigFeeds:override?[0,1,2,3,4,5]:[0,1,2,4];
    if(this.mode!=='cinematic'||this.sim.replayShot||this.sim.result||index!==null&&!allowed.includes(index))return false;
    if(!this.cinemaDirector||!this.cinemaShuttlePoses?.[2])return false;
    const director=this.cinemaDirector;director.manual=index;director.manualOverride=index!==null&&override;director.held=0;
    director.bridgeManual=index===1&&bridge;director.bridgeUntil=0;
    if(index===null){this.cinemaManualLenses=null;this.cinemaZoomFactors=null;this.cinemaDirectorPans=null;this.cinemaMarqueeFrames=null;}
    if(index!==null&&director.active!==index){director.active=index;director.cuts++;}
    return true;
  }
  adjustCinemaZoom(direction){
    if(this.mode!=='cinematic'||this.sim.replayShot||this.sim.result||this.isLiveCinemaBridge()||!Number.isFinite(direction)||!direction)return false;
    const index=this.cinemaDirector?.active,state=this.cinemaLiveFeeds?.[index]??
      [this.cinemaTracking,this.cinemaSecondTracking,this.cinemaThirdTracking,this.cinemaPOV,this.cinemaChaseViews?.[4],this.cinemaChaseViews?.[5]][index];
    if(!state)return false;this.cinemaZoomFactors??=Array(7).fill(1);
    const previous=this.cinemaZoomFactors[index]??1;let factor=Battle.clamp(previous*Math.exp(Battle.clamp(direction,-40,40)*.12),.25,Math.max(.25,previous*this.cinemaMaxZoom/Math.max(.01,state.lensZoom)));
    if(index===0&&state.safeLensZoom&&!this.cinemaMarqueeFrames?.[0])factor=Math.min(factor,Math.max(.25,previous*state.safeLensZoom/state.lensZoom));
    this.cinemaZoomFactors[index]=factor;state.lensZoom=Battle.clamp(state.lensZoom*factor/previous,.01,this.cinemaMaxZoom);state.lensVelocity=0;
    this.cinemaManualLenses??=[];this.cinemaManualLenses[index]=state.lensZoom;
    this.cinemaDirector.manual=index;this.cinemaDirector.manualOverride=true;this.cinemaDirector.bridgeManual=!!this.cinemaDirector.bridge;this.cinemaDirector.held=0;return true;
  }
  zoomCinemaAt(direction,x=0,y=0){
    if(this.mode!=='cinematic'||this.sim.replayShot||this.sim.result||!Number.isFinite(direction)||!direction)return false;
    const T=this.T,index=this.cinemaDirector?.active;if(!Number.isInteger(index))return false;
    const ray=new T.Vector3(x,y,0).unproject(this.camera).sub(this.camera.position).normalize();
    const selected=this.camera.position.clone().addScaledVector(ray,1000);
    if(!this.adjustCinemaZoom(direction))return false;
    this.update(0,true);const projected=selected.project(this.camera),zoom=this.camera.zoom,previous=this.cinemaDirectorPans?.[index];
    this.cinemaDirectorPans??=[];this.cinemaDirectorPans[index]={x:(previous?previous.x*zoom/previous.zoom:0)+projected.x,y:(previous?previous.y*zoom/previous.zoom:0)+projected.y,zoom};
    this.update(0,true);return true;
  }
  zoomCinemaMarquee(start,end){
    const width=Math.abs(end.x-start.x),height=Math.abs(end.y-start.y),index=this.cinemaDirector?.active;
    if(this.mode!=='cinematic'||this.sim.replayShot||this.sim.result||this.isLiveCinemaBridge()||!Number.isInteger(index)||width<.005||height<.005)return false;
    this.cinemaMarqueeFrames??=[];this.cinemaMarqueeFrames[index]=true;
    const scale=Math.min(1/width,1/height);return this.zoomCinemaAt(Math.log(scale)/.12,start.x+end.x-1,1-start.y-end.y);
  }
  applyCinemaDirectorPan(){
    if(this.mode!=='cinematic'||this.sim.replayShot||this.isLiveCinemaBridge())return;
    const pan=this.cinemaDirectorPans?.[this.cinemaDirector?.active];if(!pan)return;
    this.camera.projectionMatrix.elements[8]+=pan.x*this.camera.zoom/pan.zoom;this.camera.projectionMatrix.elements[9]+=pan.y*this.camera.zoom/pan.zoom;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
  panCinemaCamera(dx,dy){
    const index=this.cinemaDirector?.active;
    if(this.mode!=='cinematic'||this.sim.replayShot||this.sim.result||this.isLiveCinemaBridge()||!Number.isInteger(index)||!Number.isFinite(dx)||!Number.isFinite(dy)||!dx&&!dy)return false;
    const zoom=this.camera.zoom,previous=this.cinemaDirectorPans?.[index];
    this.cinemaDirectorPans??=[];this.cinemaDirectorPans[index]={x:(previous?previous.x*zoom/previous.zoom:0)-2*dx,y:(previous?previous.y*zoom/previous.zoom:0)+2*dy,zoom};
    this.cinemaManualLenses??=[];this.cinemaManualLenses[index]??=zoom;this.cinemaMarqueeFrames??=[];this.cinemaMarqueeFrames[index]=true;
    this.cinemaDirector.manual=index;this.cinemaDirector.manualOverride=true;this.cinemaDirector.bridgeManual=!!this.cinemaDirector.bridge;this.cinemaDirector.held=0;return true;
  }
  resetCinemaZoom(){
    const index=this.cinemaDirector?.active;
    if(this.mode!=='cinematic'||this.sim.replayShot||this.sim.result||this.isLiveCinemaBridge()||!Number.isInteger(index))return false;
    if(this.cinemaManualLenses)delete this.cinemaManualLenses[index];if(this.cinemaZoomFactors)this.cinemaZoomFactors[index]=1;
    if(this.cinemaDirectorPans)delete this.cinemaDirectorPans[index];if(this.cinemaMarqueeFrames)delete this.cinemaMarqueeFrames[index];
    return true;
  }
  cinemaShotTiming(index,action,established,urgent){
    if(index===0)return {type:'wide',minimum:4,duration:5};
    if(index>=3)return {type:index>=4?'chase':'tracking',minimum:4,duration:5};
    if(action&&established&&urgent)return {type:'montage',minimum:2.5,duration:2.75};
    return {type:'tracking',minimum:2.5,duration:3};
  }
  cinemaExtremeZoom(state,index){
    const T=this.T,forward=index<3?this.cinemaShuttlePoses?.[index]?.gaze||state.gaze:state.gaze,right=new T.Vector3().crossVectors(forward,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,forward);
    const tan=Math.tan(this.framingFov*Math.PI/360)/Math.max(.01,state.lensZoom||1);
    const rect=this.host?.getBoundingClientRect(),sx=this.panelProjection?.visibleWidth&&rect?.width?this.panelProjection.visibleWidth/rect.width:1,sy=this.panelProjection?.visibleHeight&&rect?.height?this.panelProjection.visibleHeight/rect.height:1;
    const names=index===3?['Yorktown']:index>=4?['Enterprise']:state.focus==='pair'?['Enterprise','Yorktown']:[state.focus||'Enterprise'];
    return names.some(name=>{
      const ship=this.ships[name];if(!ship)return false;this.cinemaSubject(ship);
      const corners=this.cinemaSubjectBounds.get(ship);if(!corners?.length)return false;
      let left=Infinity,rightmost=-Infinity,bottom=Infinity,top=-Infinity,near=Infinity,far=-Infinity;
      for(const corner of corners){
        const offset=ship.localToWorld(corner.clone()).sub(state.position),depth=offset.dot(forward);near=Math.min(near,depth);far=Math.max(far,depth);
        if(depth<=0)continue;const x=offset.dot(right)/(depth*tan*this.framingAspect)*sx,y=offset.dot(up)/(depth*tan)*sy;
        left=Math.min(left,x);rightmost=Math.max(rightmost,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
      }
      // Judge the visible hull size, rather than the lens number: a distant
      // two-ship shot can safely use a long lens without becoming a close-up.
      return near<=1&&far>1||rightmost-left>1.8||top-bottom>1.8;
    });
  }
  cinemaEnterprisePOV(step){
    const T=this.T,ship=this.ships.Enterprise;
    const state=this.cinemaPOV??={position:new T.Vector3(),gaze:new T.Vector3(),focus:'Enterprise',lensZoom:1,fadeOpacity:0};
    state.position.copy(ship.position).add(new T.Vector3(0,30,-90).applyQuaternion(ship.quaternion));
    state.rotation??=ship.quaternion.clone();
    this.cinemaSmoothPan(state,'rotation','panRate',ship.quaternion,step,.4,35*Math.PI/180);
    state.gaze.set(0,0,-1).applyQuaternion(state.rotation).normalize();
    // Alternate bridge shots may gently magnify a clear forward subject. Fit
    // its entire hull inside the actual viewscreen opening before pushing in.
    const enemy=this.ships.Yorktown,center=this.cinemaSubject(enemy),corners=this.cinemaSubjectBounds.get(enemy);
    const points=corners?.length?corners.map(point=>enemy.localToWorld(point.clone())):[center];
    const right=new T.Vector3().crossVectors(state.gaze,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,state.gaze),tan=Math.tan(this.framingFov*Math.PI/360),padding=corners?.length?15:70;
    let limit=2.8;
    for(const point of points){
      const offset=point.clone().sub(state.position),depth=offset.dot(state.gaze)-padding;
      limit=Math.min(limit,depth*tan*this.framingAspect*.54/(Math.abs(offset.dot(right))+padding),depth*tan*.46/(Math.abs(offset.dot(up))+padding));
    }
    const director=this.cinemaDirector,detail=director?.active===3&&director.povShots>0&&director.povShots%2===0&&director.held>.6&&state.panRate<.2;
    const zoom=Battle.clamp(this.cinemaManualLenses?.[3]??(detail?Math.max(1,limit):1)*(this.cinemaZoomFactors?.[3]??1),.25,this.cinemaMaxZoom);
    if(step>0)state.lensZoom+=(zoom-state.lensZoom)*(1-Math.exp(-step/.8));
    return state;
  }
  cinemaChaseView(index,step){
    const T=this.T,position=new T.Vector3(),target=new T.Vector3();
    this.chaseCamera(position,target);
    // Cinema follows closer to the Enterprise; the interactive chase view keeps its distance.
    position.sub(this.ships.Enterprise.position).multiplyScalar(.72).add(this.ships.Enterprise.position);
    if(index===5){
      const rotation=this.levelChaseRotation(),side=this.cinemaTracking.actionSide.dot(new T.Vector3(1,0,0).applyQuaternion(rotation))<0?-1:1;
      position.add(new T.Vector3(side*72,36,94).applyQuaternion(rotation));
      position.sub(this.ships.Enterprise.position).multiplyScalar(.72).add(this.ships.Enterprise.position);
    }
    const forward=new T.Vector3(0,0,-1).applyQuaternion(this.levelChaseRotation());
    target.addScaledVector(forward,index===4?85:120);
    this.cinemaChaseViews??={};
    const state=this.cinemaChaseViews[index]??={position:position.clone(),target:target.clone(),gaze:target.clone().sub(position).normalize(),focus:'Enterprise',lensZoom:1,fadeOpacity:0};
    state.lensZoom=this.cinemaManualLenses?.[index]??this.cinemaZoomFactors?.[index]??1;
    if(step>0){state.position.lerp(position,1-Math.exp(-step*3));state.target.lerp(target,1-Math.exp(-step*3));state.gaze.copy(state.target).sub(state.position).normalize();}
    return state;
  }
  cinemaChaseHasYorktown(state){
    const T=this.T,ship=this.ships.Yorktown,reference=this.ships.Enterprise.position;
    const right=new T.Vector3().crossVectors(state.gaze,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,state.gaze);
    const tan=Math.tan(this.framingFov*Math.PI/360)/state.lensZoom,anchor=reference.clone().sub(state.position),anchorDepth=anchor.dot(state.gaze);
    if(anchorDepth<=0||this.sim.enemy.hull<=0)return false;
    const ax=anchor.dot(right)/(anchorDepth*tan*this.framingAspect),ay=anchor.dot(up)/(anchorDepth*tan);
    const rect=this.host?.getBoundingClientRect(),sx=this.panelProjection?.visibleWidth&&rect?.width?this.panelProjection.visibleWidth/rect.width:1,sy=this.panelProjection?.visibleHeight&&rect?.height?this.panelProjection.visibleHeight/rect.height:1;
    const corners=this.cinemaSubjectBounds.get(ship),points=corners?.length?corners.map(point=>ship.localToWorld(point.clone())):[this.cinemaSubject(ship)];
    return points.every(point=>{
      const offset=point.sub(state.position),depth=offset.dot(state.gaze);if(depth<=0)return false;
      const x=(offset.dot(right)/(depth*tan*this.framingAspect)-ax)*sx+sx-1;
      const y=(offset.dot(up)/(depth*tan)-ay-.32)*sy+1-sy;
      return Math.abs(x)<.98&&Math.abs(y)<.98;
    });
  }
  cinemaSmoothPan(state,rotationKey,rateKey,target,step,response,maxRate){
    if(step<=0)return;
    const rotation=state[rotationKey],goalKey=rotationKey+'Goal',sourceKey=rotationKey+'Source';
    if(state[sourceKey]!==rotation){state[sourceKey]=rotation;state[goalKey]=target.clone();}
    const goal=state[goalKey];goal.slerp(target,1-Math.exp(-step/.3));
    const angle=rotation.angleTo(goal),wanted=Math.min(maxRate,angle*(1-Math.exp(-step/response))/step),acceleration=65*Math.PI/180*step;
    state[rateKey]=(state[rateKey]||0)+Battle.clamp(wanted-(state[rateKey]||0),-acceleration,acceleration);
    // Bound the actual angular step, not a free-running velocity. The camera
    // can approach its goal smoothly but can never sail past and oscillate.
    if(angle>1e-9)rotation.slerp(goal,Math.min(angle,state[rateKey]*step)/angle);
  }
  easeLiveShuttleVelocity(velocity,wanted,speedLimit,step){
    const change=wanted.clampLength(0,speedLimit).sub(velocity).multiplyScalar(1-Math.exp(-step/.35));
    velocity.add(change.clampLength(0,175*step)).clampLength(0,speedLimit);
  }
  easeLiveShuttleAim(director,rotationKey,rateKey,direction,step,reset){
    const T=this.T,target=new T.Group();target.lookAt(direction);target.rotateY(Math.PI);
    if(reset){director[rotationKey]=null;director[rateKey]=0;}
    const rotation=director[rotationKey]??=target.quaternion.clone();
    this.cinemaSmoothPan(director,rotationKey,rateKey,target.quaternion,step,.38,45*Math.PI/180);
    return new T.Vector3(0,0,-1).applyQuaternion(rotation);
  }
  recklessFollowingDistance(ship,center,orbit){
    const T=this.T,corners=this.cinemaSubjectBounds.get(ship);
    const points=corners?.length?corners.map(point=>ship.localToWorld(point.clone())):[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>center.clone().add(new T.Vector3(x*65,y*40,z*65)))));
    // One world unit is ten meters. Permit hull detail to fill the picture
    // at one kilometer, leaving eight units beyond the hull in this direction.
    const clearance=Math.max(...points.map(point=>point.clone().sub(center).dot(orbit)))+8;
    return Math.max(100,clearance);
  }
  liveTrackingDistance(ship,center,outward,zoom,minimum,margin=.74){
    const T=this.T,right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),outward);
    if(right.lengthSq()<1e-8)right.set(1,0,0);
    right.normalize();
    const up=new T.Vector3().crossVectors(outward,right),tan=Math.tan(this.framingFov*Math.PI/360)/zoom;
    let distance=minimum;
    for(const corner of this.cinemaSubjectBounds.get(ship)||[]){
      const offset=ship.localToWorld(corner.clone()).sub(center);
      const width=(Math.abs(offset.dot(right))+8)/(tan*this.framingAspect*margin);
      const height=(Math.abs(offset.dot(up))+8)/(tan*margin);
      distance=Math.max(distance,offset.dot(outward)+Math.max(30,width,height));
    }
    return distance;
  }
  liveTrackingLensLimit(points,eye,gaze){
    const T=this.T,right=new T.Vector3().crossVectors(gaze,new T.Vector3(0,1,0));
    if(right.lengthSq()<1e-8)right.set(1,0,0);
    right.normalize();
    const up=new T.Vector3().crossVectors(right,gaze),tan=Math.tan(this.framingFov*Math.PI/360)*.9;
    let limit=this.cinemaMaxZoom;
    for(const point of points){
      const offset=point.clone().sub(eye),depth=offset.dot(gaze)-3;
      const span=Math.max((Math.abs(offset.dot(right))+4)/this.framingAspect,Math.abs(offset.dot(up))+4);
      limit=Math.min(limit,Math.max(.01,depth*tan/span));
    }
    return limit;
  }
  cinemaScreenContinuity(reference,pose,focus){
    const T=this.T,up=new T.Vector3(0,1,0);
    const right=view=>new T.Vector3().crossVectors(view.gaze,up).normalize();
    const established=right(reference),candidate=right(pose);
    const agrees=direction=>{
      const before=direction.dot(established),after=direction.dot(candidate);
      // Nearly end-on views do not establish a readable horizontal direction.
      return Math.abs(before)<.12||Math.abs(after)<.12||before*after>=0;
    };
    const line=this.cinemaSubject(this.ships.Yorktown).sub(this.cinemaSubject(this.ships.Enterprise)).normalize();
    if(!agrees(line))return false;
    const names=focus==='pair'?['Enterprise','Yorktown']:[focus];
    return names.every(name=>agrees(new T.Vector3(0,0,-1).applyQuaternion(this.ships[name].quaternion)));
  }
  synchronizeCinemaTrackers(states,poses,positions,targets,velocity,step){
    const T=this.T,tan=Math.tan(this.framingFov*Math.PI/360),aspect=this.framingAspect,worldUp=new T.Vector3(0,1,0);
    const pair=this.cinemaPair??={zoom:Math.min(states[1].lensZoom,states[2].lensZoom),zoomVelocity:0};
    const tracks=[1,2].map(index=>{
      const risk=this.cinemaPersonality(index);
      const state=states[index],ship=this.ships[state.focus],center=this.cinemaSubject(ship),relative=center.clone().sub(state.position),distance=Math.max(1,relative.length()),forward=relative.clone().normalize();
      const right=new T.Vector3().crossVectors(forward,worldUp).normalize(),up=new T.Vector3().crossVectors(right,forward).normalize();
      const corners=this.cinemaSubjectBounds.get(ship);let halfWidth=65,halfHeight=65,depth=distance-65;
      if(corners?.length){
        halfWidth=halfHeight=0;depth=distance;
        for(const corner of corners){const offset=ship.localToWorld(corner.clone()).sub(center);halfWidth=Math.max(halfWidth,Math.abs(offset.dot(right)));halfHeight=Math.max(halfHeight,Math.abs(offset.dot(up)));depth=Math.min(depth,distance+offset.dot(forward));}
      }
      const foreLead=new T.Vector3(0,0,-60*risk).applyQuaternion(ship.quaternion);
      const horizontalFill=.64-Math.min(.08,Math.abs(state.frameLead?.x||0)*.2),verticalFill=.76-Math.min(.15,Math.abs(state.frameLead?.y||0)*.4);
      const singleFit=Math.min(6,Math.max(1,depth)*tan*aspect*horizontalFill/(halfWidth+12+Math.abs(foreLead.dot(right))),Math.max(1,depth)*tan*verticalFill/(halfHeight+12+Math.abs(foreLead.dot(up))));
      let fit=singleFit,pairAim=null;
      const otherShip=this.ships[state.focus==='Enterprise'?'Yorktown':'Enterprise'],other=this.cinemaSubject(otherShip),otherSight=other.clone().sub(state.position);
      const wasPair=!!state.framingPair;
      if(this.sim.enemy.hull>0&&this.sim.player?.hull!==0&&center.distanceTo(other)<3600&&
        relative.angleTo(otherSight)<(wasPair?.8:.65)&&otherSight.length()>distance*.45&&otherSight.length()<distance*12&&
        !this.sim.stationTrace?.(state.position,other,10)){
        const aim=state.position.clone().add(relative.clone().normalize().lerp(otherSight.clone().normalize(),.3).normalize().multiplyScalar(distance)).addScaledVector(foreLead,.5),axis=aim.clone().sub(state.position).normalize();
        const pairRight=new T.Vector3().crossVectors(axis,worldUp).normalize(),pairUp=new T.Vector3().crossVectors(pairRight,axis);
        let pairFit=6;
        for(const object of [ship,otherShip]){
          const bounds=this.cinemaSubjectBounds.get(object),points=bounds?.length?bounds.map(point=>object.localToWorld(point.clone())):[this.cinemaSubject(object)],padding=bounds?.length?12:65;
          for(const point of points){
            const offset=point.sub(state.position),depth=offset.dot(axis)-padding;
            pairFit=Math.min(pairFit,Math.max(0,depth)*tan*aspect*.82/(Math.abs(offset.dot(pairRight))+padding),Math.max(0,depth)*tan*.78/(Math.abs(offset.dot(pairUp))+padding));
          }
        }
        // Include the opponent only when the primary ship can remain large.
        if(this.cinemaFlightMode==='reckless'?pairFit>=1:pairFit>=singleFit*(wasPair?.62:.72)){fit=Math.min(singleFit,pairFit);pairAim=aim;}
      }
      state.framingPair=!!pairAim;
      // Measure sustained travel before changing composition. A sign-only
      // trailing-third switch made tiny course changes request opposing pans.
      const measured=velocity[index-1].clone(),shipState=index===1?this.sim.player:this.sim.enemy;
      const turnRate=Math.max(Math.abs(shipState?.turnRate||0),Math.abs(shipState?.pitchRate||0));
      if(turnRate>3&&Number.isFinite(shipState?.heading)&&Math.abs(shipState.speed)>12){
        const course=Battle.direction({...shipState,heading:shipState.heading+(shipState.turnRate||0)*.7,pitch:(shipState.pitch||0)+(shipState.pitchRate||0)*.7});
        measured.lerp(new T.Vector3(course.x,course.y,course.z).multiplyScalar(shipState.speed),.45);
        state.turnFramingUntil=state.elapsed+1.2;
      }
      const speed=measured.length();
      if(step>0&&speed>12){
        const course=measured.clone().multiplyScalar(1/speed);
        state.framingCourse??=course.clone();
        if(state.framingCourse.angleTo(course)>Math.PI/6){state.turnFramingUntil=state.elapsed+2;state.framingCourse.copy(course);}
      }
      // A committed course change moves the subject farther toward the new
      // trailing edge. Ease the extra room in and out without a pan snap.
      state.turnFramingWeight??=0;
      state.turnFramingWeight+=((state.elapsed<(state.turnFramingUntil||0)?1:0)-state.turnFramingWeight)*(1-Math.exp(-step/.4));
      const turning=state.turnFramingWeight;
      state.framingVelocity??=velocity[index-1].clone();
      state.framingVelocity.lerp(measured,1-Math.exp(-step/(.55-.25*turning)));
      const movement=state.framingVelocity,horizontal=movement.dot(right),vertical=movement.dot(up);
      const softLead=(value,threshold)=>Math.sign(value)*Battle.clamp((Math.abs(value)-2)/Math.max(3,threshold),0,1);
      const wideRight=new T.Vector3().crossVectors(poses[0].gaze,worldUp).normalize();
      const line=this.cinemaSubject(this.ships.Yorktown).sub(this.cinemaSubject(this.ships.Enterprise));
      const screenSeparation=line.dot(wideRight),readable=Math.abs(screenSeparation)>Math.max(20,line.length()*.08);
      // A establishes geography even when a ship stops or flies away from its
      // opponent. Change thirds only when the ships actually cross in A.
      const subjectSide=Math.sign(screenSeparation)*(index===1?-1:1);
      const motionLead=softLead(horizontal,Math.abs(vertical)*.35)*(1/3+.10*turning);
      const geographyLead=this.sim.enemy.hull>0&&readable?-subjectSide/3:motionLead;
      const offsetX=geographyLead+(motionLead-geographyLead)*turning;
      const offsetY=softLead(vertical,Math.abs(horizontal)*.8)*(.36+.06*turning);
      state.frameLead??={x:0,y:0};const blend=1-Math.exp(-step/(.7-.25*turning));
      state.frameLead.x+=(offsetX-state.frameLead.x)*blend;state.frameLead.y+=(offsetY-state.frameLead.y)*blend;
      return {index,state,center,relative,distance,forward,right,up,fit,halfWidth,halfHeight,foreLead,pairAim,risk};
    });
    const cue=this.cinemaDirector.handoff;
    if(cue){cue.age+=step;if(cue.age>2)this.cinemaDirector.handoff=null;}
    const push=cue?1+.04*Math.min(1,cue.age/.7)*Math.min(1,Math.max(0,(2-cue.age)/.6)):1;
    const desiredZoom=Battle.clamp(Math.min(...tracks.map(track=>track.fit))*push/Math.max(.35,this.zoom||1),.18,6);
    if(this.cinemaFlightMode==='reckless'){pair.zoom=1;pair.zoomVelocity=0;}
    else if(step>0){
      const error=Math.log(pair.zoom)-Math.log(desiredZoom),omega=2,decay=Math.exp(-omega*step),change=(pair.zoomVelocity+omega*error)*step;
      pair.zoom=Math.exp(Math.log(desiredZoom)+(error+change)*decay);pair.zoomVelocity=(pair.zoomVelocity-omega*change)*decay;
    }
    for(const track of tracks){
      const {index,state,center,relative,distance,forward,right,up}=track,operator=state.operator;
      let lensZoom=pair.zoom;
      if(this.cinemaPersonalities){
        let desired=Battle.clamp(Math.exp(Math.log(Math.max(.18,track.fit))*(1-track.risk))*(1+.35*track.risk)/Math.max(.35,this.zoom||1),.18,6);
        if(track.pairAim)desired=Math.min(desired,track.fit);
        state.personalityZoom??=state.lensZoom;
        if(step>0)state.personalityZoom=Math.exp(Math.log(state.personalityZoom)+(Math.log(desired)-Math.log(state.personalityZoom))*(1-Math.exp(-step*1.5)));
        lensZoom=state.personalityZoom;
      }
      lensZoom=Battle.clamp(this.cinemaManualLenses?.[index]??lensZoom*(this.cinemaZoomFactors?.[index]??1),.18,this.cinemaMaxZoom);
      // ST-Command's delayed observation and measured mount-relative motion,
      // with a matched trailing-third composition for the two subject cameras.
      const observed=operator?.observed||relative,motion=(operator?.velocity||new T.Vector3()).clone();
      if(state.turnFramingWeight>0)motion.lerp(state.framingVelocity.clone().sub(state.velocity),state.turnFramingWeight*.8);
      const transverse=motion.clone().addScaledVector(forward,-motion.dot(forward));
      const prediction=transverse.multiplyScalar(.65),halfHeight=distance*tan/lensZoom;
      if(prediction.length()>halfHeight*Math.min(1,aspect)*.85)prediction.setLength(halfHeight*Math.min(1,aspect)*.85);
      const aim=state.position.clone().add(observed).add(prediction)
        .addScaledVector(right,state.frameLead.x*halfHeight*aspect).addScaledVector(up,state.frameLead.y*halfHeight);
      // From the trailing quarter, look toward the bow and into the action.
      // Physical shuttle momentum remains independent of this smooth pan.
      if(track.pairAim)aim.lerp(track.pairAim,1-state.turnFramingWeight*.85);
      else if(track.risk>0)aim.lerp(center.clone().add(track.foreLead),track.risk*(1-state.turnFramingWeight));
      const gaze=aim.sub(state.position).normalize(),view=new T.Group();view.up.copy(worldUp);view.lookAt(gaze);view.rotateY(Math.PI);
      if(state.relocation?.moved&&state.pairRelocation!==state.relocation){state.pairRotation=null;state.pairRelocation=state.relocation;}
      if(!state.pairRotation){const seed=new T.Group();seed.up.copy(worldUp);seed.lookAt(poses[index].gaze);seed.rotateY(Math.PI);state.pairRotation=seed.quaternion.clone();state.pairPanRate=0;}
      const current=new T.Vector3(0,0,-1).applyQuaternion(state.pairRotation),largePan=Battle.clamp((current.angleTo(forward)-25*Math.PI/180)/(60*Math.PI/180),0,1);
      const response=.30+largePan*.28;
      this.cinemaSmoothPan(state,'pairRotation','pairPanRate',view.quaternion,step,response,((55+25*track.risk)-25*largePan)*Math.PI/180);
      const optical=new T.Vector3(0,0,-1).applyQuaternion(state.pairRotation).normalize();
      state.lensZoom=lensZoom;state.lensVelocity=pair.zoomVelocity;
      state.shotScale=Math.max(track.halfWidth/aspect,track.halfHeight)/(distance*tan)*lensZoom;
      poses[index].gaze.copy(optical);poses[index].horizontalFov=2*Math.atan(tan*aspect/lensZoom);poses[index].verticalFov=2*Math.atan(tan/lensZoom);
      positions[index].copy(state.position);targets[index].copy(state.position).addScaledVector(optical,distance);
    }
  }
  cueLiveCinema(feed,kind,duration,priority,flight=null){
    this.sequenceLiveCinema(kind,priority,[[feed,duration]],flight);
  }
  liveVictoryCinema(){
    const cue=this.cinemaLiveCue;
    return this.liveCinemaRig&&this.mode==='cinematic'&&!this.sim.replayShot&&this.sim.result==='victory'&&
      cue?.kind==='critical-torpedo'&&this.sim.time+(this.victoryCoast?.elapsed??0)<cue.until;
  }
  holdLiveEnding(){
    return this.liveCinemaRig&&this.mode==='cinematic'&&!this.sim.replayShot&&this.sim.result&&
      this.cinemaActiveTracking&&this.cinemaDirector?.held<cinemaMinimumShot;
  }
  sequenceLiveCinema(kind,priority,shots,flight=null){
    const now=this.sim.time;
    const current=this.cinemaLiveCue;
    if(current?.until>now&&current.priority>priority)return false;
    let ends=now;
    const stages=shots.map(([feed,duration])=>{
      const start=ends;ends+=Math.max(cinemaMinimumShot,duration);
      return {feed,start,end:ends};
    });
    this.cinemaLiveCue={kind,priority,flight,stages,until:ends};
    return true;
  }
  cinemaMasterShot(a,b,side,step,overview,warp,openingAge){
    const T=this.T,director=this.cinemaDirector,mid=a.clone().lerp(b,.5),up=new T.Vector3(0,1,0);
    const tilt=.06+Math.abs(this.orbit.y)*.22;
    const direction=overview?new T.Vector3(Math.sin(this.orbit.x)*tilt,1,Math.cos(this.orbit.x)*tilt).normalize():
      side.clone().setY(.9).normalize();
    const right=new T.Vector3().crossVectors(up,direction).normalize(),vertical=new T.Vector3().crossVectors(direction,right);
    const planet=this.sim.planet;
    const planetPoint=!overview&&planet?new T.Vector3(planet.x,planet.y,planet.z):null;
    const lens=overview?1.4:.72,tan=Math.tan(this.framingFov*Math.PI/360)/lens;
    const halfWidth=tan*this.framingAspect;
    const close=overview?0:director.masterClose;
    const minimum=overview?1250/Math.min(tan,halfWidth):2350;
    const anchor=director.masterAnchor??=mid.clone();
    const capacity=(this.cinemaSpeedPercents?.[0]??200)/200;
    const targetSpeed=(this.cinemaSpeedPercents?.[2]??75)/100;
    const speedLimit=Battle.MAX_STARSHIP_SPEED*targetSpeed*.5*capacity;
    if(overview||warp&&director.masterWarp!==warp)anchor.copy(mid);
    else if(step>0){
      const travel=mid.clone().sub(anchor).multiplyScalar(1-Math.exp(-step/1.3));
      const limit=speedLimit*step;
      if(travel.length()>limit)travel.setLength(limit);
      anchor.add(travel);
    }
    director.masterWarp=warp;
    const sweep=1-Battle.clamp(openingAge/3.8,0,1);
    if(planetPoint)director.masterMatteSide??=planetPoint.clone().sub(mid).dot(right)<0?-1:1;
    const backdropSide=director.masterMatteSide??1;
    const lateral=overview?0:(.13+.035*sweep)*backdropSide,verticalBias=overview?0:.12;
    const horizontalSafe=overview?.84:.49,verticalSafe=overview?.83:.70;
    let distance=minimum*(overview?this.zoom:1);
    for(const point of [a,b]){
      const offset=point.clone().sub(anchor),depth=offset.dot(direction)+145;
      const wideFit=((Math.abs(offset.dot(right))+145)/halfWidth+depth*horizontalSafe)/(horizontalSafe-Math.abs(lateral));
      const tallFit=((Math.abs(offset.dot(vertical))+145)/tan+depth*verticalSafe)/(verticalSafe-verticalBias);
      distance=Math.max(distance,wideFit,tallFit);
    }
    const eye=anchor.clone().addScaledVector(right,lateral*halfWidth*distance)
      .addScaledVector(vertical,verticalBias*tan*distance).addScaledVector(direction,distance);
    const geography=!overview&&openingAge<4;
    const rect=this.host?.getBoundingClientRect(),panel=this.panelProjection;
    const sx=panel?.visibleWidth&&rect?.width?panel.visibleWidth/rect.width:1;
    const sy=panel?.visibleHeight&&rect?.height?panel.visibleHeight/rect.height:1;
    const visibleTan=Math.tan(this.camera.fov*Math.PI/360)/lens,visibleHalfWidth=visibleTan*this.camera.aspect;
    if(geography||close>0){
      // Fit both hulls. Establishing shots also reserve room for K7 and the Mars backdrop.
      const subjects=[this.ships.Enterprise,this.ships.Yorktown].flatMap((ship,index)=>{
        const corners=this.cinemaSubjectBounds.get(ship);
        return corners?.length?corners.map(point=>ship.localToWorld(point.clone())):[index===0?a:b];
      });
      const station=this.sim.station;
      if(geography&&station){
        if(this.station){
          this.cinemaSubject(this.station);
          for(const corner of this.cinemaSubjectBounds.get(this.station))subjects.push(this.station.localToWorld(corner.clone()));
        }else{
          const radius=station.radius??350;
          for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
            subjects.push(new T.Vector3(station.x+x*radius,station.y+y*radius,station.z+z*radius));
          }
        }
      }
      const points=subjects.map(point=>{
        const offset=point.clone().sub(mid);
        return {x:offset.dot(right),y:offset.dot(vertical),depth:offset.dot(direction)};
      });
      const frame=(axis,shift,scale,tangent,margin)=>{
        const center=-shift*tangent/scale,half=margin*tangent/scale;
        const lower=center-half,upper=center+half;
        const nearEdge=Math.max(...points.map(point=>point[axis]+upper*point.depth));
        const farEdge=Math.min(...points.map(point=>point[axis]+lower*point.depth));
        return {axis,center,lower,upper,nearEdge,farEdge,distance:(nearEdge-farEdge)/(upper-lower)};
      };
      const horizontal=frame('x',sx-1,sx,visibleHalfWidth,geography?.76:.68);
      const verticalFrame=frame('y',1-sy+(geography&&planetPoint?.20:0),sy,visibleTan,geography?.57:.72);
      const closeDistance=Math.max(geography?1350:420,horizontal.distance,verticalFrame.distance,
        Math.max(...points.map(point=>point.depth))+180);
      const centeredOffset=({axis,center,lower,upper,nearEdge,farEdge})=>{
        let low=nearEdge-upper*closeDistance,high=farEdge-lower*closeDistance;
        for(let i=0;i<10;i++){
          const offset=(low+high)*.5;
          const projected=points.map(point=>(point[axis]-offset)/(closeDistance-point.depth));
          if((Math.min(...projected)+Math.max(...projected))*.5>center)low=offset;
          else high=offset;
        }
        return (low+high)*.5;
      };
      const closeEye=mid.clone().addScaledVector(direction,closeDistance)
        .addScaledVector(right,centeredOffset(horizontal)).addScaledVector(vertical,centeredOffset(verticalFrame));
      eye.lerp(closeEye,geography?1:close);
    }
    // Treat the planet as a matte plate in the master, behind the battlespace.
    const depth=Math.max(distance+7500,planet?planet.radius*7.2:0,
      geography&&planet?planet.radius/(.22*Math.min(visibleHalfWidth/sx,visibleTan/sy)):0);
    const backdropX=geography?((.35+.03*sweep)*backdropSide+1-sx)*visibleHalfWidth/sx:(.34+.045*sweep)*backdropSide*halfWidth;
    const backdropY=geography?(.62-1+sy)*visibleTan/sy:.24*tan;
    director.masterBackdrop=planetPoint?eye.clone().addScaledVector(direction,-depth)
      .addScaledVector(right,backdropX*depth).addScaledVector(vertical,backdropY*depth):null;
    return {eye,gaze:direction.negate(),lens,speedLimit};
  }
  liveCinemaCamera(position,target,step,states,a,b,velocity){
    const T=this.T,sim=this.sim,director=this.cinemaDirector,ship=this.ships.Enterprise;
    const feeds=this.cinemaLiveFeeds??={};
    const updateFeed=(index,eye,direction,zoom,focus)=>{
      const state=feeds[index]??={position:eye.clone(),gaze:direction.clone(),velocity:new T.Vector3(),fadeOpacity:0,focus};
      if(step>0)state.velocity.copy(eye).sub(state.position).divideScalar(step);
      state.position.copy(eye);state.gaze.copy(direction).normalize();state.focus=focus;
      state.lensZoom=Battle.clamp(this.cinemaManualLenses?.[index]??zoom*(this.cinemaZoomFactors?.[index]??1),.18,this.cinemaMaxZoom);
      return state;
    };
    const now=sim.time+(this.victoryCoast?.elapsed??0),overview=this.mode==='tactical';
    const advancing=step>0&&(sim.running||this.liveVictoryCinema());
    if(advancing){
      if(sim.running&&sim.maneuvering&&!this.cinemaOpened){
        this.cinemaOpened=true;
        if(!this.cinemaLiveCue||this.cinemaLiveCue.until<=now)this.sequenceLiveCinema('opening',3,[[0,3.8],[2,3.4],[1,1]]);
      }
      const sequence=this.cinemaLiveCue?.until>now?this.cinemaLiveCue:null;
      const locked=!!sim.lock&&sim.maneuvering;
      if(locked&&!director.locked&&!sequence)this.cueLiveCinema(2,'target-lock',3.4,1);
      director.locked=locked;
      const moving=subject=>Math.abs(subject.speed)>35;
      const hardTurn=(subject,index)=>moving(subject)&&(Math.abs(subject.turnRate)>12||
        Math.abs((subject.pitch-(director.previousPitch?.[index]??subject.pitch))/step)>9);
      const playerTurning=hardTurn(sim.player,0),enemyTurning=hardTurn(sim.enemy,1);
      director.previousPitch=[sim.player.pitch,sim.enemy.pitch];
      const evading=!!(sim.playerMind?.evadeUntil>now||sim.enemyMind?.evadeUntil>now||sim.turn?.navigation?.flyPast||playerTurning||enemyTurning);
      const maneuverShip=sim.enemyMind?.evadeUntil>now||!playerTurning&&enemyTurning?1:0;
      const underFire=this.effects?.some(fx=>fx.kind==='beam'&&fx.to==='Enterprise')||
        sim.projectiles?.some(shot=>shot.from==='Yorktown'&&shot.target==='Enterprise');
      const evadingUnderFire=playerTurning&&underFire;
      if(evadingUnderFire&&!director.evadingUnderFire){
        this.sequenceLiveCinema('evasive-broadside',4,[[1,1.15],[6,3.25],[0,3.4]],{subject:0});
      }else if(evading&&!director.evading)this.cueLiveCinema(6,'evasion',4,1,{subject:maneuverShip});
      director.evading=evading;director.evadingUnderFire=evadingUnderFire;
      if(!overview&&director.manual==null&&director.active===1&&!director.bridge&&director.held>=5&&
          !(this.cinemaLiveCue?.until>now)&&sim.maneuvering&&director.masterClose>.75&&director.masterSettled&&a.distanceTo(b)<1450&&
          now>=(director.nextPairShot??0)){
        this.cueLiveCinema(0,'close-pair',3.8,1);
        director.nextPairShot=now+16;
      }
    }
    const cue=this.cinemaLiveCue?.until>now?this.cinemaLiveCue:null;
    const stage=cue?.stages.find(shot=>now<shot.end);
    const warp=cue?.kind==='sector-arrival'?cue:null;
    const arriving=warp&&director.masterWarp!==warp;
    const opening=cue?.kind==='opening'?cue:warp;
    const establishing=director.elapsed<4||opening;
    const aftermath=['heavy-damage','hull-breach','critical-torpedo'].includes(cue?.kind);
    director.masterClose??=0;
    if(arriving)director.masterClose=0;
    if(advancing&&!overview){
      const close=establishing||aftermath?0:1;
      director.masterClose+=(close-director.masterClose)*(1-Math.exp(-step/(close?1.1:.65)));
    }
    const mid=a.clone().lerp(b,.5),up=new T.Vector3(0,1,0);
    const master=this.cinemaMasterShot(a,b,states[0].actionSide,step,overview,warp,opening?now-opening.stages[0].start:director.elapsed);
    const actionAxis=b.clone().sub(a).cross(up);
    const clearAxis=actionAxis.length()>120;
    actionAxis.normalize();
    const sideOf=eye=>eye.clone().sub(mid).dot(actionAxis);
    const wideSide=sideOf(master.eye);
    const liveWideSide=sideOf(director.masterEye??master.eye);
    // The audience follows the ship order last shown by Wide, even if its standby angle changes.
    if(clearAxis&&Math.abs(liveWideSide)>90&&!overview&&director.active===0&&(director.manual==null||director.manual===0)){
      const sign=Math.sign(liveWideSide);
      if(director.liveActionSign&&director.liveActionSign!==sign){
        director.lineBridgeUntil=Math.max(director.lineBridgeUntil??0,now+cinemaMinimumShot);
      }
      director.liveActionSign=sign;
    }
    const actionSign=director.liveActionSign??(Math.sign(liveWideSide)||1);
    const onActionSide=eye=>!clearAxis||sideOf(eye)*actionSign>=0;

    const q=this.levelChaseRotation(),orbitRotation=director.chaseOrbitRotation??=q.clone();
    if(arriving){
      orbitRotation.copy(q);director.chaseOrbitRotationSource=null;director.chaseOrbitRate=0;
    }else this.cinemaSmoothPan(director,'chaseOrbitRotation','chaseOrbitRate',q,step,.5,48*Math.PI/180);
    const right=new T.Vector3(1,0,0).applyQuaternion(orbitRotation);
    const wideSideDirection=clearAxis?right.dot(actionAxis)*actionSign:right.dot(states[0].actionSide);
    const chaseOffset=director.chaseOffset??=new T.Vector3(0,112,340);
    const followingEye=chaseOffset.clone().applyQuaternion(orbitRotation).add(ship.position);
    const chaseEye=director.chaseEye??=new T.Vector3(115*wideSideDirection,145,435).applyQuaternion(orbitRotation).add(ship.position);
    const chaseVelocity=director.chaseVelocity??=new T.Vector3();
    const armSpeed=Battle.MAX_STARSHIP_SPEED*(this.cinemaSpeedPercents?.[1]??75)/100;
    const travelLimit=armSpeed*step;
    // Let Chase catch up behind Enterprise before adding a push-in and a lateral move.
    director.chaseDrift??=0;
    if(arriving){
      chaseEye.copy(followingEye);
      chaseVelocity.set(0,0,0);director.chaseDrift=0;
    }
    if(advancing&&!overview&&director.active===1&&!director.bridge&&armSpeed>0&&chaseEye.distanceToSquared(followingEye)<65**2){
      director.chaseDrift=(director.chaseDrift+step*(Math.PI*2/14))%(Math.PI*2);
    }
    const phase=director.chaseDrift,push=(1-Math.cos(phase))*.5;
    const slide=42*wideSideDirection*push*(.66-.34*Math.sin(phase));
    const arm=new T.Vector3(slide,110-24*this.cinemaPersonality(1)+7*push,275-55*push);
    const chaseLens=.86;
    const outward=arm.clone().applyQuaternion(orbitRotation).add(ship.position).sub(a);
    const clearDistance=this.liveTrackingDistance(ship,a,outward.clone().normalize(),chaseLens,195,.79);
    const closeEye=outward.setLength(Math.max(outward.length(),clearDistance)).add(a);
    if(this.sim.stationTrace?.(closeEye,a,20)||(this.sim.planetClearance?.(closeEye)??Infinity)<30){
      arm.set(slide,125-28*this.cinemaPersonality(1)+7*push,340-52*push);
    }else arm.copy(closeEye).sub(ship.position).applyQuaternion(orbitRotation.clone().invert());
    const armTravel=arm.sub(chaseOffset).multiplyScalar(1-Math.exp(-step*4)).clampLength(0,travelLimit);
    chaseOffset.add(armTravel);
    const chaseDestination=chaseOffset.clone().applyQuaternion(orbitRotation).add(ship.position);
    // Carry momentum through the swing and brake into the trailing position.
    const wantedVelocity=chaseDestination.sub(chaseEye).multiplyScalar(1.5);
    if(!arriving)wantedVelocity.add(velocity[0]);
    this.easeLiveShuttleVelocity(chaseVelocity,wantedVelocity,armSpeed,step);
    chaseEye.addScaledVector(chaseVelocity,step);
    const forward=a.clone().sub(chaseEye).normalize(),enemyDirection=b.clone().sub(chaseEye).normalize();
    const turn=forward.angleTo(enemyDirection),chaseDistance=chaseEye.distanceTo(a);
    const leadRoom=Battle.clamp((chaseDistance-155)/175,.2,1);
    // Favor the enemy within the wide lens while keeping Enterprise low in frame.
    const desiredAim=forward.clone().lerp(enemyDirection,leadRoom*Math.min(.56,.42/Math.max(.42,turn))).normalize();
    desiredAim.addScaledVector(up,.13*leadRoom).addScaledVector(right,.045*leadRoom).normalize();
    const chaseHull=this.cinemaSubjectBounds.get(ship).map(point=>ship.localToWorld(point.clone()));
    if(this.liveTrackingLensLimit(chaseHull,chaseEye,desiredAim)<chaseLens){
      const probe=forward.clone();
      let low=0,high=1;
      for(let i=0;i<8;i++){
        const weight=(low+high)*.5;
        probe.lerpVectors(forward,desiredAim,weight).normalize();
        if(this.liveTrackingLensLimit(chaseHull,chaseEye,probe)>=chaseLens)low=weight;
        else high=weight;
      }
      desiredAim.lerp(forward,1-low).normalize();
    }
    const aim=this.easeLiveShuttleAim(director,'chaseAimRotation','chaseAimRate',desiredAim,step,arriving);

    const tracker=states[2],targetDirection=b.clone().sub(tracker.position),distance=targetDirection.length();
    const targetZoom=Battle.clamp(distance/420,cinemaTargetCloseLens,4.6);
    director.targetLens??=targetZoom;
    director.targetLens+=(targetZoom-director.targetLens)*(1-Math.exp(-step*4));
    const targetShip=this.ships.Yorktown,targetHull=this.cinemaSubjectBounds.get(targetShip).map(point=>targetShip.localToWorld(point.clone()));
    targetDirection.normalize();
    const targetFit=this.liveTrackingLensLimit(targetHull,tracker.position,targetDirection);
    const trackerFeed=updateFeed(2,tracker.position,targetDirection,Math.min(director.targetLens,targetFit),'Yorktown');
    trackerFeed.maxSpeed=tracker.maxSpeed;trackerFeed.reversing=tracker.reversing;trackerFeed.fadeOpacity=tracker.fadeOpacity;

    // Approach the fly-by position off air, then brake into a stationary shot.
    const flyByCue=cue?.stages.some(shot=>shot.feed===6&&now<shot.end)?cue:null;
    const flyBySubject=flyByCue?.flight?.subject??0;
    const subject=[a,b][flyBySubject],motion=velocity[flyBySubject];
    const focus=subject.clone();
    const flyByOperator=this.cinemaPersonalities?.[3],flyByRisk=flyByOperator?.value??1;
    const manualRiskChanged=flyByOperator?.automatic===false&&director.flyByRisk!==flyByRisk;
    if(arriving||!feeds[6]||director.active!==6&&(!flyByCue||director.flyByCue!==flyByCue||manualRiskChanged||
        !onActionSide(director.flyByDestination))){
      const pass=motion.clone();
      if(pass.lengthSq()<1)pass.copy(b).sub(a);
      if(pass.lengthSq()<1)pass.set(0,0,-1);
      const side=new T.Vector3().crossVectors(pass,up).normalize();
      if(side.lengthSq()<.1)side.copy(right);
      const preferredSide=clearAxis?actionAxis.clone().multiplyScalar(actionSign):states[0].actionSide;
      if(side.dot(preferredSide)<0)side.negate();
      const crossing=mid.clone().lerp(subject.clone().addScaledVector(motion,.75),.38);
      const cautiousOffset=1-flyByRisk;
      const standOff=Math.max(205,Math.min(560,a.distanceTo(b)*.26))+150*cautiousOffset;
      director.flyByDestination=crossing.addScaledVector(side,standOff).addScaledVector(up,-95+50*cautiousOffset);
      const sideDistance=director.flyByDestination.clone().sub(mid).dot(preferredSide);
      if(sideDistance<145)director.flyByDestination.addScaledVector(preferredSide,145-sideDistance);
      director.flyByCue=flyByCue;
      director.flyByRisk=flyByRisk;
    }
    const flyBySpeed=Battle.MAX_STARSHIP_SPEED*(this.cinemaSpeedPercents?.[3]??75)/100;
    const flyByEye=arriving||!feeds[6]?director.flyByDestination.clone():feeds[6].position.clone();
    const flyByStart=flyByEye.clone(),cameraGap=100;
    const flyByVelocity=director.flyByVelocity??=new T.Vector3();
    if(arriving)flyByVelocity.set(0,0,0);
    if(advancing){
      const wanted=new T.Vector3();
      if(director.active!==6)wanted.copy(director.flyByDestination).sub(flyByEye).multiplyScalar(1.5);
      this.easeLiveShuttleVelocity(flyByVelocity,wanted,flyBySpeed,step);
      if(director.active===6&&flyByVelocity.lengthSq()<.25**2)flyByVelocity.set(0,0,0);
      flyByEye.addScaledVector(flyByVelocity,step);
    }
    const masterTravel=new T.Vector3();
    if(!overview){
      // Dolly back along the optical axis to preserve the spacing and side order.
      const outward=master.gaze.clone().negate(),wideOffset=master.eye.clone().sub(mid);
      const wideDepth=wideOffset.dot(outward),flyByRange=flyByEye.distanceTo(mid)+cameraGap;
      const radialRetreat=Math.sqrt(Math.max(0,wideDepth**2+flyByRange**2-wideOffset.lengthSq()))-wideDepth;
      const sideSign=Math.sign(wideSide),sideTravel=outward.dot(actionAxis)*sideSign;
      const flyBySide=sideOf(flyByEye)*sideSign;
      const sideRetreat=clearAxis&&sideTravel>.15&&flyBySide>0?(flyBySide+cameraGap-Math.abs(wideSide))/sideTravel:0;
      const previous=arriving?0:director.masterRetreat??0;
      director.masterRetreat=Math.max(radialRetreat,sideRetreat,previous*Math.exp(-step/.65));
      const retreat=outward.multiplyScalar(director.masterRetreat);
      master.eye.add(retreat);
      director.masterBackdrop?.add(retreat);

      // Cap the complete physical move after computing the crop and Fly-by spacing.
      const destination=master.eye.clone(),planet=this.sim.planet;
      const planetCenter=planet?new T.Vector3(planet.x,planet.y,planet.z):null;
      const clearance=planet?planet.radius+(planet.atmosphere??0)+20:0;
      if(planetCenter&&destination.distanceToSquared(planetCenter)<clearance**2){
        const offset=destination.sub(planetCenter);
        if(offset.lengthSq()<1e-8)offset.copy(master.gaze).negate();
        destination.copy(planetCenter).add(offset.setLength(clearance));
      }
      const eye=director.masterEye??=destination.clone();
      masterTravel.copy(destination).sub(eye).clampLength(0,advancing?master.speedLimit*step:0);
      if(planetCenter&&eye.clone().add(masterTravel).distanceToSquared(planetCenter)<clearance**2){
        const normal=eye.clone().sub(planetCenter).normalize();
        masterTravel.addScaledVector(normal,-Math.min(0,masterTravel.dot(normal)));
      }
      eye.add(masterTravel);
      director.masterSettled=eye.distanceToSquared(destination)<110**2;
      if(!eye.equals(master.eye)){
        const depth=Math.max(200,mid.clone().sub(master.eye).dot(master.gaze));
        const aim=master.eye.clone().addScaledVector(master.gaze,depth).sub(eye).normalize();
        if(director.masterBackdrop){
          const rotation=ship.quaternion.clone().setFromUnitVectors(master.gaze,aim);
          director.masterBackdrop.sub(master.eye).applyQuaternion(rotation).add(eye);
        }
        master.gaze.copy(aim);
        master.eye.copy(eye);
      }
      if(!flyByEye.equals(flyByStart)){
        // Fly-by can move out as Wide makes room. It cannot spend clearance Wide has yet to gain.
        const rangeLimit=Math.max(eye.distanceTo(mid)-cameraGap,flyByStart.distanceTo(mid));
        const eyeSide=sideOf(eye),sign=Math.sign(eyeSide);
        const sideLimit=Math.max(0,Math.abs(eyeSide)-cameraGap,sideOf(flyByStart)*sign);
        const inFormation=point=>point.distanceToSquared(mid)<=rangeLimit**2&&(!clearAxis||sideOf(point)*sign<=sideLimit);
        if(!inFormation(flyByEye)){
          const waypoint=flyByEye.clone();
          let low=0,high=1;
          for(let i=0;i<12;i++){
            const fraction=(low+high)*.5;
            if(inFormation(waypoint.lerpVectors(flyByStart,flyByEye,fraction)))low=fraction;
            else high=fraction;
          }
          flyByEye.lerp(flyByStart,1-low);
          flyByVelocity.copy(flyByEye).sub(flyByStart).divideScalar(step);
        }
      }
    }
    if(!overview){
      const aim=this.easeLiveShuttleAim(director,'masterAimRotation','masterAimRate',master.gaze,advancing?step:0);
      if(director.masterBackdrop){
        const rotation=ship.quaternion.clone().setFromUnitVectors(master.gaze,aim);
        director.masterBackdrop.sub(master.eye).applyQuaternion(rotation).add(master.eye);
      }
      master.gaze.copy(aim);
    }
    const masterFeed=updateFeed(0,master.eye,master.gaze,master.lens,'pair');
    if(!overview)masterFeed.velocity.copy(masterTravel).multiplyScalar(step>0?1/step:0);
    masterFeed.maxSpeed=master.speedLimit;
    const desiredFlyByAim=focus.lerp(mid,flyByCue?.kind==='critical-torpedo'?.72:.35).sub(flyByEye).normalize();
    const flyByAim=this.easeLiveShuttleAim(director,'flyByAimRotation','flyByAimRate',desiredFlyByAim,step,arriving);
    const flyBy=updateFeed(6,flyByEye,flyByAim,.62,flyBySubject?'Yorktown':'Enterprise');
    flyBy.velocity.copy(flyByVelocity);
    flyBy.maxSpeed=flyBySpeed;

    const bow=new T.Vector3(),bowGaze=new T.Vector3();
    this.enterpriseForwardPose(bow,bowGaze);
    const clear=(eye,point)=>!sim.stationTrace?.(eye,point,12)&&(sim.planetClearance?.(eye)??Infinity)>30;
    const flyByReady=flyByEye.distanceTo(a)>115&&flyByEye.distanceTo(b)>115&&flyByAim.dot(desiredFlyByAim)>.55&&clear(flyByEye,subject);
    const targetReady=(sim.enemy.hull>0||this.liveVictoryCinema())&&distance>60&&targetFit>.25&&!trackerFeed.fadeOpacity&&clear(trackerFeed.position,b);
    const chaseReady=chaseDistance>150&&aim.dot(forward)>.55&&clear(chaseEye,a)&&(!clearAxis||sideOf(chaseEye)*actionSign>=-90);
    const firstWide=director.active===0&&!director.liveEstablished&&director.held<4;
    if(!firstWide&&advancing)director.liveEstablished=true;
    const cruise=firstWide||!chaseReady?0:1;
    let desired=cruise;
    const outgoingTorpedo=sim.projectiles?.some(shot=>shot.from==='Enterprise'&&shot.target==='Yorktown');
    if(stage?.feed===6&&flyByReady)desired=onActionSide(flyByEye)?6:0;
    else if(stage?.feed===2&&targetReady)desired=onActionSide(tracker.position)?2:0;
    else if(stage?.feed===1&&chaseReady)desired=1;
    else if(stage?.feed===0)desired=0;
    else if(outgoingTorpedo&&targetReady)desired=onActionSide(tracker.position)?2:0;
    else if(!cue&&cruise===1&&director.active===0&&director.held<1)desired=0;
    if(desired!==director.active&&director.active!==0&&desired!==0){
      const eye=index=>index===1?chaseEye:feeds[index].position;
      // Bridge a reverse angle through the master rather than jump the line.
      const fromSide=sideOf(eye(director.active)),toSide=sideOf(eye(desired));
      const chaseTravel=velocity[0].dot(new T.Vector3().crossVectors(aim,up).normalize());
      const flyByTravel=velocity[0].dot(new T.Vector3().crossVectors(flyByAim,up).normalize());
      const reverseMotion=director.active===1&&desired===6&&chaseTravel*flyByTravel<0&&Math.min(Math.abs(chaseTravel),Math.abs(flyByTravel))>18;
      if(reverseMotion||fromSide*toSide<0&&Math.min(Math.abs(fromSide),Math.abs(toSide))>95){
        director.lineBridgeUntil=now+cinemaMinimumShot;
        desired=0;
      }
    }
    if(clearAxis&&[2,6].includes(director.active)&&sideOf(feeds[director.active].position)*actionSign<-90)desired=0;
    if(director.lineBridgeUntil>now&&director.active===0)desired=0;
    const mayCut=advancing&&director.held>=cinemaMinimumShot-1e-9;
    const selected=overview?0:director.manual??(mayCut?desired:director.active);
    const forwardClear=b.clone().sub(bow).normalize().dot(bowGaze)>.97&&clear(bow,b);
    if(mayCut&&selected===1&&director.active===1&&!director.bridge&&director.manual==null&&!cue&&director.held>=10&&forwardClear){
      director.bridgeUntil=now+3;
    }
    if(selected!==1)director.bridgeUntil=0;
    const bridge=selected===1&&(director.bridgeManual||director.bridgeUntil>now||director.manual==null&&director.bridge&&!mayCut);
    if(selected!==director.active||bridge!==!!director.bridge){director.held=0;director.cuts++;}
    director.active=selected;director.bridge=bridge;
    const chase=updateFeed(1,director.bridge?bow:chaseEye,director.bridge?bowGaze:aim,director.bridge?1:chaseLens,'Enterprise');
    if(bridge)chase.lensZoom=1;
    chase.velocity.copy(chaseVelocity);
    chase.maxSpeed=armSpeed;
    director.lastCutReason=director.manual==null?(selected===stage?.feed?cue.kind:'cruise'):'manual';
    director.impactJolt=director.manual==null&&cue?.kind==='heavy-damage'&&stage?.feed===1&&selected===1?
      Math.max(0,1-(now-stage.start)/.8):0;
    director.shotType=director.bridge?'bridge':selected===6?'fly-by':selected===0?'wide':'tracking';
    this.cinemaActiveTracking=feeds[selected];
    position.copy(this.cinemaActiveTracking.position);
    target.copy(position).addScaledVector(this.cinemaActiveTracking.gaze,1000);
    const tan=Math.tan(this.framingFov*Math.PI/360);
    this.cinemaShuttlePoses=cinemaRigFeeds.map((index,slot)=>{
      const state=feeds[index],gaze=state.gaze;
      return {position:state.position,gaze,velocity:state.velocity,active:index===selected,label:index===1&&director.bridge?cinemaBridgeLabel:cinemaRigLabels[slot],
        horizontalFov:2*Math.atan(tan*this.framingAspect/state.lensZoom),verticalFov:2*Math.atan(tan/state.lensZoom)};
    });
    this.cinemaShuttlePose=this.cinemaShuttlePoses[0];
  }
  liveTargetActionSide(a,b,fallback){
    const side=b.clone().sub(a).cross(new this.T.Vector3(0,1,0));
    const sign=this.cinemaDirector?.liveActionSign;
    return sign&&side.length()>120?side.normalize().multiplyScalar(sign):fallback;
  }
  cinemaCamera(position,target,dt=0,snap=false){
    // Both operators keep flying while the director selects an optical feed.
    const T=this.T;this.updateCinemaPersonalities(dt);
    if(!this.cinemaTracking){this.cinemaSecondTracking=null;this.cinemaThirdTracking=null;this.cinemaPair=null;this.cinemaPOV=null;this.cinemaChaseViews=null;this.cinemaLiveFeeds=null;this.cinemaDirector={active:0,held:0,cuts:0};}
    this.cinemaDirector??={active:0,held:0,cuts:0};
    const positions=Array.from({length:3},()=>new T.Vector3()),targets=Array.from({length:3},()=>new T.Vector3());
    this.cinemaCoverage='wide';
    this.cinemaShuttleCamera(positions[0],targets[0],dt,snap);
    const wide=this.cinemaTracking,widePose=this.cinemaShuttlePose;
    const poses=[widePose],states=[wide];this.cinemaWideTracking=wide;
    for(const [index,key,subject] of [[1,'cinemaSecondTracking','Enterprise'],[2,'cinemaThirdTracking','Yorktown']]){
      if(!this[key]){
        const center=this.cinemaSubject(this.ships[subject]),hullSide=this.cinemaSubjectHullSide({},subject);
        const targetSide=index===2&&this.liveCinemaRig&&!this.sim.replayShot?
          this.liveTargetActionSide(this.cinemaSubject(this.ships.Enterprise),center,wide.actionSide):null;
        const approach=new T.Vector3(hullSide*.6,0,.8).applyQuaternion(this.ships[subject].quaternion);
        const eye=center.clone().add(approach.clone().add(new T.Vector3(0,.28,0)).normalize().multiplyScalar(750));
        for(const elevation of [.28,.65,1.2,2]){
          const candidate=center.clone().add(approach.clone().add(new T.Vector3(0,elevation,0)).normalize().multiplyScalar(750));
          if(targetSide){
            const clearance=candidate.clone().sub(center).dot(targetSide);
            if(clearance<145)candidate.addScaledVector(targetSide,145-clearance);
          }
          if(this.sim.stationTrace?.(candidate,candidate,25)||this.sim.stationTrace?.(candidate,center,10)||(this.sim.planetClearance?.(candidate)??Infinity)<200)continue;
          eye.copy(candidate);break;
        }
        this[key]={...wide,hullViewSide:hullSide,position:eye,velocity:new T.Vector3(),gaze:center.clone().sub(eye).normalize(),actionSide:wide.actionSide.clone(),operator:null,framingCenter:center.clone(),panRotation:null,flightAcceleration:new T.Vector3(),lensZoom:1,lensVelocity:0,relocation:null,fadeOpacity:0};
      }
      this.cinemaTracking=this[key];this.cinemaTracking.actionSide.copy(wide.actionSide);
      this.cinemaCoverage='tight';this.cinemaCoverageSubject=subject;this.cinemaCoverageIndex=index;
      try{this.cinemaShuttleCamera(positions[index],targets[index],dt,snap);this[key]=this.cinemaTracking;states.push(this[key]);poses.push(this.cinemaShuttlePose);}
      finally{this.cinemaTracking=wide;this.cinemaCoverage=null;this.cinemaCoverageSubject=null;}
    }
    this.cinemaShuttlePoses=poses;this.cinemaShuttlePose=widePose;
    const director=this.cinemaDirector,step=Math.min(.1,Math.max(0,dt));
    director.held+=step;
    director.elapsed=(director.elapsed||0)+step;
    const a=this.cinemaSubject(this.ships.Enterprise),b=this.cinemaSubject(this.ships.Yorktown),mid=a.clone().lerp(b,.5);
    const velocity=[a,b].map((point,index)=>director.previousSubjects&&step>0?point.clone().sub(director.previousSubjects[index]).multiplyScalar(1/step):director.subjectVelocity?.[index]?.clone()||new T.Vector3());
    if(step>0){director.previousSubjects=[a.clone(),b.clone()];director.subjectVelocity=velocity.map(value=>value.clone());}
    this.synchronizeCinemaTrackers(states,poses,positions,targets,velocity,step);
    if(this.liveCinemaRig&&!this.sim.replayShot){
      this.liveCinemaCamera(position,target,step,states,a,b,velocity);
      return;
    }
    const pov=this.cinemaEnterprisePOV(step);
    states[3]=pov;positions[3]=pov.position;targets[3]=pov.position.clone().addScaledVector(pov.gaze,1000);
    for(const index of [4,5]){const chase=this.cinemaChaseView(index,step);states[index]=chase;positions[index]=chase.position;targets[index]=chase.target;}
    const extremeZoom=states.map((state,index)=>this.cinemaExtremeZoom(state,index));
    const closing=b.clone().sub(a).dot(velocity[1].clone().sub(velocity[0]))< -1;
    const converging=closing&&velocity[0].dot(velocity[1])<0;
    director.pairMotion=converging?'converging':velocity[0].dot(velocity[1])>0?'together':'independent';
    const ready=index=>{
      if(extremeZoom[index])return false;
      if(index>=4){
        const chase=states[index],offset=a.clone().sub(chase.position),depth=offset.dot(chase.gaze);
        return this.sim.player?.hull!==0&&depth>120&&chase.gaze.dot(offset.normalize())>.8&&this.cinemaChaseHasYorktown(chase)&&
          !this.sim.stationTrace?.(chase.position,a,10)&&(this.sim.planetClearance?.(chase.position)??Infinity)>30&&
          this.cinemaScreenContinuity(poses[0],chase,'Enterprise');
      }
      if(index===3){
        if(!(this.sim.player?.hull>0&&this.sim.enemy.hull>0))return false;
        const offset=b.clone().sub(pov.position),depth=offset.dot(pov.gaze),right=new T.Vector3().crossVectors(pov.gaze,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,pov.gaze),tan=Math.tan(this.framingFov*Math.PI/360)/pov.lensZoom;
        return depth>150&&Math.abs(offset.dot(right))+70<depth*tan*this.framingAspect*.58&&Math.abs(offset.dot(up))+70<depth*tan*.5&&!this.sim.stationTrace?.(pov.position,b,10);
      }
      const state=states[index],pose=this.cinemaShuttlePoses[index],points=state.focus==='pair'||state.framingPair?[a,b]:[state.focus==='Yorktown'?b:a];
      const rearTracker=index===1||index===2;
      // A establishes the viewing side itself, including an end-on fixed view.
      if(state.fadeOpacity||index>0&&!rearTracker&&pose.position.clone().sub(mid).dot(wide.actionSide)<30)return false;
      const right=new T.Vector3().crossVectors(pose.gaze,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,pose.gaze),tan=Math.tan(this.framingFov*Math.PI/360)/state.lensZoom;
      if(rearTracker&&!state.framingPair){
        const point=state.focus==='Yorktown'?b:a,offset=point.clone().sub(pose.position),depth=offset.dot(pose.gaze);
        return depth>20&&Math.abs(offset.dot(right))<depth*tan*this.framingAspect*.85&&Math.abs(offset.dot(up))<depth*tan*.85&&!this.sim.stationTrace?.(pose.position,point,10);
      }
      const samples=index===0?(state.focus==='pair'?['Enterprise','Yorktown']:[state.focus]).flatMap(name=>{
        const ship=this.ships[name],corners=this.cinemaSubjectBounds.get(ship);
        return corners?.length?corners.map(point=>({point:ship.localToWorld(point.clone()),padding:8})):[{point:this.cinemaSubject(ship),padding:65}];
      }):points.map(point=>({point,padding:70}));
      return points.every(point=>!this.sim.stationTrace?.(pose.position,point,10))&&samples.every(({point,padding})=>{
        const offset=point.clone().sub(pose.position),depth=offset.dot(pose.gaze)-padding;
        return depth>0&&Math.abs(offset.dot(right))+padding<depth*tan*this.framingAspect*(index===0?.94:.92)&&Math.abs(offset.dot(up))+padding<depth*tan*(index===0?.92:.88);
      });
    };
    const action=this.effects?.some(fx=>['beam','flash','burst','detonations'].includes(fx.kind)&&fx.life<fx.max)||this.sim.projectiles?.length>0||['impact','phaser','torpedo','component','destruction'].includes(this.sim.replayShot?.kind);
    // Compare screen-space travel before cutting between the two subject trackers.
    const momentumMatches=(from,to)=>{
      if(from===0||to===0)return true;
      // The forward view changes the viewing axis: establish that change in A.
      if(from>=3||to>=3)return false;
      const scales=[states[from].shotScale,states[to].shotScale];
      if(Math.min(...scales)/Math.max(...scales)<.7)return false;
      const screenMotion=index=>{
        const gaze=poses[index].gaze,right=new T.Vector3().crossVectors(gaze,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,gaze);
        return new T.Vector3(velocity[index-1].dot(right),velocity[index-1].dot(up),0);
      };
      const before=screenMotion(from),after=screenMotion(to);
      if(before.length()<=2||after.length()<=2)return false;
      const agreement=before.normalize().dot(after.normalize());
      return converging?agreement<-.2:agreement>.2;
    };
    const firing=this.effects?.find(fx=>fx.kind==='beam'&&fx.life<fx.max),focus=this.sim.replayShot?.focus||firing?.to||this.sim.projectiles?.[0]?.target;
    const reaction=focus==='Enterprise'?1:2;
    const turn=this.sim.turn,navigation=turn?.navigation;
    const spatialManeuver=!!turn&&['approach','attack'].includes(turn.phase)&&
      (['position','hiding'].includes(navigation?.stage)||!!navigation?.flyPast||turn.maneuver==='close'&&!!navigation?.matchingCourse);
    const showGeography=wide.establishing||spatialManeuver;
    if(director.active===0&&director.held>=4)director.geographyEstablished=true;
    const urgent=action&&Math.min(this.sim.player?.hull??100,this.sim.enemy?.hull??100)<25;
    const pacing=this.cinemaShotTiming(director.active,action,director.geographyEstablished,urgent);
    director.shotType=pacing.type;
    const due=director.held>=pacing.duration;
    const lostChaseTarget=director.active>=4&&!this.cinemaChaseHasYorktown(states[director.active]);
    // Enterprise owns the story. Use A as the bridge between her tracker and
    // her forward view; reserve C for occasional confirmed enemy reactions.
    const enemyReaction=action&&focus==='Yorktown'&&director.elapsed-(director.lastEnemyReaction??-Infinity)>=20;
    const sequence=[3,4,3,1,3,5,3,3],scheduled=sequence[(director.sequence||0)%sequence.length];
    let desired=director.active;
    if(showGeography)desired=0;
    else if(enemyReaction&&director.active!==2)desired=reaction;
    else if(due){
      desired=(director.active>=3||director.active===2)?0:scheduled;
      if(desired>=3&&!ready(desired)||desired===2&&!enemyReaction)desired=director.active===0?1:0;
      if(desired===director.active)desired=director.active===0?1:0;
    }
    if((desired===1||desired===2)&&ready(0)&&!enemyReaction){
      const subject=desired===1?a:b;
      const scale=index=>states[index].lensZoom/Math.max(100,subject.clone().sub(positions[index]).dot(poses[index].gaze));
      // A wins close calls; a subject tracker needs visibly better detail
      // to justify giving up the wide view of the action.
      if(!ready(desired)||scale(desired)<scale(0)*1.25)desired=0;
    }
    if(desired!==director.active&&!momentumMatches(director.active,desired))desired=0;
    if(desired!==director.active&&!ready(desired))desired=0;
    // Skip unavailable coverage instead of waiting forever on one sequence slot.
    if(due&&director.active===0&&desired===0&&!showGeography)director.sequence=((director.sequence||0)+1)%sequence.length;
    if(lostChaseTarget)desired=[0,3,2].find(index=>ready(index))??0;
    if(this.cinemaRackFocus&&this.cinemaRackFocus.age<4&&!lostChaseTarget)desired=director.active;
    if(action&&desired>0&&director.active>0&&desired!==director.active&&director.held>=1.5&&!director.handoff)director.handoff={from:director.active,to:desired,age:0};
    if(director.manualOverride&&Number.isInteger(director.manual)&&director.manual>=0&&director.manual<=5||[0,1,2,4].includes(director.manual)){director.active=director.manual;}
    else if(step>0&&desired!==director.active&&(lostChaseTarget||director.held>=pacing.minimum)&&(ready(desired)||lostChaseTarget&&desired===0)){
      // Bridge and reaction cuts must not consume the next planned POV slot.
      if(director.active===0&&desired===scheduled)director.sequence=((director.sequence||0)+1)%sequence.length;
      director.active=desired;director.held=0;director.cuts++;
      if(desired===3)director.povShots=(director.povShots||0)+1;
      if(desired===2)director.lastEnemyReaction=director.elapsed;
    }else if(step>0&&!(this.cinemaRackFocus?.age<4)&&!ready(director.active)&&director.held>=(director.active>=3?4:2.5)){
      const alternate=[0,1,3,4,5,2].find(index=>index!==director.active&&ready(index)&&momentumMatches(director.active,index));
      if(alternate!==undefined){director.active=alternate;director.held=0;director.cuts++;}
    }
    if(step>0&&!director.manualOverride&&extremeZoom[director.active]){
      const alternate=[0,1,3,4,5,2].find(index=>index!==director.active&&ready(index));
      if(alternate!==undefined){
        director.active=alternate;director.manual=null;director.held=0;director.cuts++;director.lastCutReason='extreme-zoom';
        director.handoff=null;this.cinemaRackFocus=null;
      }
    }
    this.cinemaActiveTracking=states[director.active];
    position.copy(positions[director.active]);target.copy(targets[director.active]);
    this.cinemaShuttlePoses.forEach((pose,index)=>{pose.active=index===director.active;pose.label=['A / WIDE','B / ENTERPRISE','C / YORKTOWN'][index];});
  }
  cinemaShuttleCamera(position,target,dt=0,snap=false){
    const T=this.T,a=this.cinemaSubject(this.ships.Enterprise),b=this.cinemaSubject(this.ships.Yorktown),paired=this.sim.enemy.hull>0;
    const separation=a.distanceTo(b),step=Math.min(.1,Math.max(0,dt)),worldUp=new T.Vector3(0,1,0);
    if(!this.cinemaTracking){
      const seed=this.mode==='tactical'?this.cinemaShuttlePose:null,initialEye=seed?.position||this.camera.position;
      const eye=this.cinemaPersonalities?(this.cinemaFixedPosition??=initialEye.clone()):initialEye;
      const along=b.clone().sub(a);along.y=0;if(along.lengthSq()<1)along.set(0,0,-1);along.normalize();
      const side=new T.Vector3(-along.z,0,along.x);
      if(eye.clone().sub(a.clone().lerp(b,.5)).dot(side)<0)side.negate();
      const initialGaze=this.cinemaPersonalities?(paired?a.clone().lerp(b,.5):a.clone()).sub(eye).normalize():seed?.gaze.clone()||this.camera.getWorldDirection(new T.Vector3());
      this.cinemaTracking={position:eye.clone(),velocity:new T.Vector3(),gaze:initialGaze,elapsed:0,shot:0,nextShot:8,focus:paired&&separation<2200?'pair':'Enterprise',azimuth:Math.atan2(side.x,side.z),lensZoom:this.mode==='tactical'?1:this.camera.zoom||1,maxSpeed:this.cinemaTopSpeed};
      this.cinemaTracking.actionSide=side;
    }
    const state=this.cinemaTracking,previousFocus=state.focus;state.elapsed+=step;
    const cameraIndex=this.cinemaCoverage==='tight'?this.cinemaCoverageIndex:0;
    const risk=this.cinemaPersonality(cameraIndex),wideOperator=!!this.cinemaPersonalities&&cameraIndex===0;
    const sideAwareTracker=this.cinemaCoverage==='tight'&&[1,2].includes(cameraIndex);
    const rearTracker=this.cinemaCoverage==='tight'&&(sideAwareTracker||!!this.cinemaPersonalities||risk===1);
    const speedMultiplier=cameraIndex===0?2:1;
    const speedPercent=this.cinemaSpeedPercents?.[cameraIndex]??(this.liveCinemaRig&&cameraIndex>0?75:this.cinemaSpeedPercent??100);
    state.maxSpeed=this.cinemaTopSpeed*speedMultiplier*Battle.clamp(speedPercent,0,200)/100;
    if(wideOperator){state.relocation=null;state.fadeOpacity=0;}
    const autoSpeed=!!this.cinemaAutoSpeed&&cameraIndex===0&&state.maxSpeed>0;
    // Treat the line of action as undirected so ships crossing one another
    // do not suddenly reverse the established viewing side.
    const actionLine=b.clone().sub(a);actionLine.y=0;
    if(paired&&actionLine.length()>250){
      actionLine.normalize();const side=new T.Vector3(-actionLine.z,0,actionLine.x);
      if(side.dot(state.actionSide)<0)side.negate();state.actionSide.copy(side);
    }
    const turn=this.sim.turn,turnActive=!!turn&&['closing','approach','attack','withdraw'].includes(turn.phase);
    const keepDistance=turn?.maneuver==='distance';
    const withdrawing=['withdraw','disengage'].includes(turn?.phase)||turn?.maneuver==='flee'||this.sim.enemyRetreating||this.sim.replayShot?.kind==='withdrawal';
    const enterpriseCentered=withdrawing||keepDistance;
    if(turnActive&&(!state.turnActive||state.turnNumber!==turn.number)){
      state.establishUntil=state.elapsed+5;state.nextShot=state.establishUntil;state.focus=paired?'pair':'Enterprise';state.operator=null;
    }
    state.turnActive=turnActive;state.turnNumber=turn?.number;
    const establishing=paired&&!enterpriseCentered&&(turn?.phase==='closing'||state.elapsed<(state.establishUntil||0));state.establishing=establishing;
    const sightA=a.clone().sub(state.position),sightB=b.clone().sub(state.position);
    // Hold a two-ship composition through an exchange instead of cutting back
    // and forth as either ship briefly approaches the edge of the picture.
    const pairAngle=sightA.angleTo(sightB),canPair=paired&&pairAngle<(state.focus==='pair'?1.9:1.65)&&Math.min(sightA.length(),sightB.length())>150;
    const score=point=>{const sight=point.clone().sub(state.position);return sight.angleTo(state.gaze)+(sight.length()<150?2:0);};
    const visibleFocus=()=>paired&&score(b)+.25<score(a)?'Yorktown':'Enterprise';
    if(!establishing&&state.elapsed>=state.nextShot){
      state.shot++;state.nextShot=state.elapsed+8;
      const firing=this.effects?.find(effect=>effect.kind==='beam'&&effect.life<effect.max);
      const planned=state.shot%3===2&&firing?.from==='Yorktown'?'Yorktown':'Enterprise';
      state.focus=!paired?'Enterprise':state.shot%3===0&&canPair?'pair':score(planned==='Yorktown'?b:a)<1?planned:visibleFocus();
    }
    if(establishing||canPair)state.focus='pair';
    else if(!paired)state.focus='Enterprise';
    else if(state.focus==='pair'&&!canPair||state.focus!=='pair'&&score(state.focus==='Yorktown'?b:a)>1.1)state.focus=visibleFocus();
    if(enterpriseCentered)state.focus='Enterprise';
    if(this.cinemaCoverage==='wide')state.focus=paired?'pair':'Enterprise';
    if(this.cinemaCoverage==='tight'){state.focus=this.cinemaCoverageSubject;state.establishing=false;}
    if(state.focus==='pair'&&previousFocus!=='pair')state.widenUntil=state.elapsed+.8;
    const subjects=state.focus==='pair'?[a,b]:[state.focus==='Yorktown'?b:a];
    const center=subjects.length===2?a.clone().lerp(b,.5):subjects[0].clone();
    let azimuth=this.cinemaPreferredAzimuth(state);
    if(this.cinemaCoverage==='wide'){
      const axis=Math.atan2(state.actionSide.x,state.actionSide.z);
      azimuth=wideOperator?axis:axis+Battle.clamp(azimuth-axis,-.5,.5);
    }
    if(this.cinemaCoverage==='tight'){
      const wide=this.cinemaWideTracking,axis=Math.atan2(wide.actionSide.x,wide.actionSide.z),relative=Battle.clamp(this.cinemaPreferredAzimuth(wide)-axis,-.5,.5);
      azimuth=axis+relative+(this.cinemaCoverageIndex===1?-.72:.72);
    }
    const direction=new T.Vector3(Math.sin(azimuth),Battle.clamp(.14+(this.orbit.y||0)*.2,.05,.4),Math.cos(azimuth)).normalize();
    const standOff=subjects.length===2?Math.max(650,Math.min(2200,separation*.95/Math.min(1,Math.max(.7,this.framingAspect)))):rearTracker&&!this.cinemaPersonalities?240:this.cinemaCoverage==='tight'?600:340;
    const flightCenter=this.cinemaCoverage==='tight'||wideOperator?center:establishing?center:a.clone().lerp(center,state.focus==='pair'?.55:state.focus==='Yorktown'?.25:0);
    let destination=flightCenter.clone().addScaledVector(direction,standOff);
    if(this.cinemaCoverage==='tight'){
      const ship=state.focus==='Yorktown'?this.sim.enemy:this.sim.player;
      if(ship&&Number.isFinite(ship.heading)&&Number.isFinite(ship.pitch)){const motion=Battle.direction(ship);destination.add(new T.Vector3(motion.x,motion.y,motion.z).multiplyScalar((ship.speed||0)*.8));}
    }
    if(rearTracker){
      // Each tracker seeks its own ship's rear quarter. Ease the orbit around
      // the hull on course changes instead of driving straight through it.
      const ship=this.ships[state.focus],aft=new T.Vector3(0,0,1).applyQuaternion(ship.quaternion);
      const side=new T.Vector3(1,0,0).applyQuaternion(ship.quaternion);
      if(sideAwareTracker)side.multiplyScalar(this.cinemaSubjectHullSide(state,state.focus,step));
      else if(side.dot(state.actionSide)<0)side.negate();
      const quarter=aft.multiplyScalar(sideAwareTracker?.65+.25*risk:.94).addScaledVector(side,sideAwareTracker?.85-.4*risk:.28).addScaledVector(worldUp,.2).normalize();
      if(cameraIndex===1&&this.cinemaPersonalities&&paired&&separation<1350&&this.mode==='cinematic'&&!this.sim.replayShot){
        const passWeight=Battle.clamp((1350-separation)/850,0,1);
        const along=new T.Vector3().crossVectors(worldUp,state.actionSide);
        const behind=-Battle.clamp(b.clone().sub(a).dot(along)/150,-1,1);
        const bowAlong=new T.Vector3(0,0,-1).applyQuaternion(ship.quaternion).dot(along);
        const phase=this.cinemaDirector?.active===1?Battle.clamp(this.cinemaDirector.held/1.5,0,1):0;
        const flyby=state.actionSide.clone().addScaledVector(worldUp,.72)
          .addScaledVector(along,bowAlong*.65+.27-.54*phase+behind*passWeight*1.5).normalize();
        quarter.lerp(flyby,passWeight).normalize();
      }
      const basis=new T.Vector3(0,0,1),goal=ship.quaternion.clone().identity().setFromUnitVectors(basis,quarter);
      if(!state.rearOrbit){
        const offset=state.position.clone().sub(center);if(offset.lengthSq()<1)offset.copy(quarter);
        state.rearOrbit=ship.quaternion.clone().identity().setFromUnitVectors(basis,offset.normalize());
      }
      const angle=state.rearOrbit.angleTo(goal);
      const previousOrbit=basis.clone().applyQuaternion(state.rearOrbit);
      if(angle>1e-9)state.rearOrbit.slerp(goal,Math.min(1,step*1.8/angle));
      const orbit=basis.applyQuaternion(state.rearOrbit);
      const liveTarget=cameraIndex===2&&this.liveCinemaRig&&!this.sim.replayShot;
      const closeDistance=liveTarget?this.liveTrackingDistance(ship,center,orbit,cinemaTargetApproachLens,105):this.recklessFollowingDistance(ship,center,orbit);
      const cautiousDistance=liveTarget?Math.max(390,closeDistance):600;
      const distance=sideAwareTracker?cautiousDistance+(closeDistance-cautiousDistance)*risk:closeDistance,offset=orbit.clone().multiplyScalar(distance);
      const previousOffset=state.rearDestinationOffset||previousOrbit.multiplyScalar(distance);
      state.rearOrbitVelocity=step>0?offset.clone().sub(previousOffset).multiplyScalar(1/step):new T.Vector3();
      state.rearDestinationOffset=offset;state.followDistance=distance;
      const closeDestination=center.clone().add(offset);
      if(this.cinemaPersonalities&&!sideAwareTracker){destination.lerp(closeDestination,risk);state.rearOrbitVelocity.multiplyScalar(risk);}
      else destination=closeDestination;
    }else{state.rearOrbit=null;state.rearOrbitVelocity=null;state.rearDestinationOffset=null;}
    // Dolly backwards while looking at the action when the planned position
    // would crowd the frame. Use the same ship clearance and framing margins
    // as the lens, instead of turning the shuttle away to make room.
    const lookingAtAction=state.gaze.dot(center.clone().sub(state.position).normalize())>.85;
    if(!rearTracker&&lookingAtAction&&subjects.every(point=>point.clone().sub(state.position).dot(state.gaze)>0)){
      const right=new T.Vector3().crossVectors(state.gaze,worldUp).normalize(),up=new T.Vector3().crossVectors(right,state.gaze).normalize();
      const tan=Math.tan(this.framingFov*Math.PI/360);let reverseRoom=0;
      for(const point of subjects){
        const offset=point.clone().sub(destination),depth=offset.dot(state.gaze);
        const room=65+Math.max((Math.abs(offset.dot(right))+65)*.8/(tan*this.framingAspect*.8),(Math.abs(offset.dot(up))+65)*.8/(tan*.76));
        reverseRoom=Math.max(reverseRoom,room-depth);
      }
      if(reverseRoom>0)destination.addScaledVector(state.gaze,-Math.min(1800,reverseRoom+40));
    }
    const axisCenter=a.clone().lerp(b,.5);
    const targetSide=cameraIndex===2&&this.liveCinemaRig&&!this.sim.replayShot?this.liveTargetActionSide(a,b,state.actionSide):null;
    if(targetSide){
      const clearance=destination.clone().sub(axisCenter).dot(targetSide);
      if(clearance<70){
        destination.addScaledVector(targetSide,70-clearance);
        const outward=destination.clone().sub(b),range=outward.length();
        const minimum=this.liveTrackingDistance(this.ships.Yorktown,b,outward.clone().normalize(),cinemaTargetApproachLens,105);
        if(range<minimum)destination.copy(outward.setLength(minimum)).add(b);
      }
    }
    const obstruction=this.sim.stationTrace?.(state.position,destination,20);
    if(obstruction&&(!state.detour||state.elapsed>=state.detourUntil)){
      state.detour=obstruction.pos?new T.Vector3(obstruction.pos.x,obstruction.pos.y,obstruction.pos.z).addScaledVector(new T.Vector3(obstruction.normal.x,obstruction.normal.y,obstruction.normal.z),120):state.position.clone();
      state.detour.y=Math.max(state.detour.y,this.sim.station.y+350);state.detourUntil=state.elapsed+3;
    }
    if(state.detour&&state.elapsed<state.detourUntil)destination=state.detour;
    // Fly on the established side, with room to brake before the axis.
    const sideDistance=destination.clone().sub(axisCenter).dot(state.actionSide),sideMargin=Math.min(300,standOff*.35);
    if(paired&&!rearTracker&&sideDistance<sideMargin)destination=destination.clone().addScaledVector(state.actionSide,sideMargin-sideDistance);
    if(step>0){
      // The shuttle has its own momentum. Never translate it with the capital ships.
      const travel=destination.clone().sub(state.position),wanted=travel.clone();
      if(autoSpeed)wanted.multiplyScalar(1.5);
      else if(wanted.length()>0)wanted.setLength(Math.min(state.maxSpeed,travel.length()*(rearTracker?1.1:.5)));
      if(rearTracker){
        // Match the subject's forward motion while correcting toward its aft
        // quarter, so moving ships do not leave the tracker hanging behind.
        const ship=this.ships[state.focus],subject=state.focus==='Yorktown'?this.sim.enemy:this.sim.player;
        wanted.addScaledVector(new T.Vector3(0,0,-1).applyQuaternion(ship.quaternion),(subject?.speed||0)*(this.cinemaPersonalities?risk:1));
        if(state.rearOrbitVelocity)wanted.add(state.rearOrbitVelocity);
        if(!autoSpeed&&wanted.length()>state.maxSpeed)wanted.setLength(state.maxSpeed);
      }
      if((autoSpeed||wideOperator)&&!rearTracker){
        const motion=name=>new T.Vector3(0,0,-1).applyQuaternion(this.ships[name].quaternion).multiplyScalar((name==='Enterprise'?this.sim.player:this.sim.enemy)?.speed||0);
        wanted.add(state.focus==='pair'?motion('Enterprise').add(motion('Yorktown')).multiplyScalar(.5):motion(state.focus));
      }
      if(autoSpeed)state.maxSpeed=Math.max(state.maxSpeed,wanted.length());
      if(wideOperator){
        // Translation is independent of the optical axis: A can back away
        // from spreading action while keeping its camera aimed at both ships.
        if(wanted.length()>state.maxSpeed)wanted.setLength(state.maxSpeed);
        if(state.elapsed<5||travel.length()<60&&state.velocity.length()<20)wanted.set(0,0,0);
      }
      // The light shuttle responds faster than the capital ships, while
      // retaining independent momentum and smoothly changing its thrust.
      const oldVelocity=state.velocity.clone(),acceleration=wanted.clone().sub(state.velocity).multiplyScalar(autoSpeed?3:1.4);
      const maximumAcceleration=autoSpeed?Math.max(130,state.maxSpeed*2):wideOperator?70:rearTracker?42+88*risk:42;
      if(acceleration.length()>maximumAcceleration)acceleration.setLength(maximumAcceleration);
      state.flightAcceleration??=new T.Vector3();
      const thrustChange=acceleration.sub(state.flightAcceleration);
      const thrustRate=autoSpeed?Math.max(220,state.maxSpeed*8):wideOperator?110:rearTracker?64+156*risk:64;
      if(thrustChange.length()>thrustRate*step)thrustChange.setLength(thrustRate*step);
      state.flightAcceleration.add(thrustChange);state.velocity.addScaledVector(state.flightAcceleration,step);
      // A lower speed setting brakes existing momentum instead of erasing it.
      const limit=Math.max(state.maxSpeed,oldVelocity.length());
      if(state.velocity.length()>limit)state.velocity.setLength(limit);
      if(wanted.lengthSq()<1e-8&&oldVelocity.dot(state.velocity)<=0){state.velocity.set(0,0,0);state.flightAcceleration.set(0,0,0);}
      if(targetSide){
        const clearance=state.position.clone().sub(axisCenter).dot(targetSide);
        const minimumSideSpeed=-Math.max(0,clearance-40)/step;
        const correction=minimumSideSpeed-state.velocity.dot(targetSide);
        if(correction>0)state.velocity.addScaledVector(targetSide,correction);
      }
      const next=state.position.clone().addScaledVector(state.velocity,step);
      if(this.sim.stationTrace?.(state.position,next,18))state.velocity.multiplyScalar(.3);else state.position.copy(next);
      state.reversing=state.velocity.dot(state.gaze)<-1;
      let rawAim=state.focus==='pair'||enterpriseCentered&&this.cinemaCoverage!=='tight'?center.clone():this.cinemaMotionAim(center,state,step,this.cinemaCoverage==='tight');
      if(this.cinemaCoverage==='wide'&&state.focus==='pair'){
        // Center the visible angular bounds, rather than the world midpoint:
        // a nearer hull must not crowd one edge while the far side stays empty.
        const forward=center.clone().sub(state.position).normalize(),right=new T.Vector3().crossVectors(forward,worldUp).normalize(),up=new T.Vector3().crossVectors(right,forward);
        let left=Infinity,rightmost=-Infinity,bottom=Infinity,top=-Infinity,valid=true;
        for(const ship of [this.ships.Enterprise,this.ships.Yorktown]){
          const corners=this.cinemaSubjectBounds.get(ship),points=corners?.length?corners.map(point=>ship.localToWorld(point.clone())):[this.cinemaSubject(ship)];
          for(const point of points){
            const offset=point.clone().sub(state.position),depth=offset.dot(forward);if(depth<=1){valid=false;continue;}
            const x=Math.atan2(offset.dot(right),depth),y=Math.atan2(offset.dot(up),depth);left=Math.min(left,x);rightmost=Math.max(rightmost,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
          }
        }
        if(valid)rawAim=state.position.clone().addScaledVector(forward,1000).addScaledVector(right,Math.tan((left+rightmost)/2)*1000).addScaledVector(up,Math.tan((bottom+top)/2)*1000);
      }
      state.framingCenter??=rawAim.clone();
      state.framingCenter.lerp(rawAim,1-Math.exp(-step/(state.focus==='pair'?.65:.12)));
      const aim=state.framingCenter;
      if(state.focus==='pair'||enterpriseCentered&&this.cinemaCoverage!=='tight')state.operator=null;
      const desired=aim.clone().sub(state.position),horizontal=Math.max(1,Math.hypot(desired.x,desired.z));
      desired.y=Battle.clamp(desired.y,-horizontal*.577,horizontal*.577);desired.normalize();
      // ST-Command's close-pass operator pans around after the ships, including
      // an exact 180-degree reversal where a direction cross-product is zero.
      const rotationFor=direction=>{const view=new T.Group();view.up.copy(worldUp);view.lookAt(direction);view.rotateY(Math.PI);return view.quaternion.clone();};
      if(!state.panRotation){state.panRotation=rotationFor(state.gaze);}
      const view=rotationFor(desired),largePan=Battle.clamp((state.gaze.angleTo(center.clone().sub(state.position))-25*Math.PI/180)/(60*Math.PI/180),0,1);
      const response=.30+largePan*.28,maxRate=(55-25*largePan)*Math.PI/180;
      this.cinemaSmoothPan(state,'panRotation','panRate',view,step,response,maxRate);
      state.gaze.set(0,0,-1).applyQuaternion(state.panRotation).normalize();
      // World-up framing stays level even while the operator eases a pan.
      state.gaze.y=Battle.clamp(state.gaze.y,-.5,.5);state.gaze.normalize();
      const right=new T.Vector3().crossVectors(state.gaze,worldUp).normalize(),up=new T.Vector3().crossVectors(right,state.gaze).normalize(),tan=Math.tan(this.framingFov*Math.PI/360);
      const lensSubjects=this.cinemaCoverage==='tight'?subjects:paired&&canPair?[a,b]:subjects;
      const twoShipShot=lensSubjects.length===2;
      let horizontalMargin=twoShipShot?.9:.8,verticalMargin=twoShipShot?.86:.76,safeHorizontal=horizontalMargin,safeVertical=verticalMargin;
      if(wideOperator){
        const margin=.64+.08*risk,rect=this.host?.getBoundingClientRect();
        // The expanded image keeps the old upper-left rays. Account for its
        // offset when keeping both ships inside the CURRENT window's 80%.
        const x=this.panelProjection?.visibleWidth&&rect?.width?this.panelProjection.visibleWidth/rect.width:1;
        const y=this.panelProjection?.visibleHeight&&rect?.height?this.panelProjection.visibleHeight/rect.height:1;
        horizontalMargin=Math.max(.05,(margin-Math.abs(1-x))/x);
        verticalMargin=Math.max(.05,(margin-Math.abs(1-y))/y);
        safeHorizontal=Math.max(.05,(.8-Math.abs(1-x))/x);
        safeVertical=Math.max(.05,(.8-Math.abs(1-y))/y);
      }
      let fit=wideOperator?this.cinemaMaxZoom:twoShipShot?6:4,safeFit=this.cinemaMaxZoom,allForward=true;
      const trackedShip=this.cinemaCoverage==='tight'?this.ships[state.focus]:null;
      const framedShips=this.cinemaCoverage==='wide'&&twoShipShot?[this.ships.Enterprise,this.ships.Yorktown]:trackedShip?[trackedShip]:[];
      const wholeHull=framedShips.length>0&&framedShips.every(ship=>this.cinemaSubjectBounds.get(ship)?.length);
      const lensPoints=wholeHull?framedShips.flatMap(ship=>this.cinemaSubjectBounds.get(ship).map(point=>ship.localToWorld(point.clone()))):lensSubjects,padding=wholeHull?12:65;
      for(const point of lensPoints){
        const offset=point.clone().sub(state.position),depth=offset.dot(state.gaze)-padding;
        if(depth<=1)allForward=false;
        fit=depth<=1?.18:Math.min(fit,depth*tan*this.framingAspect*horizontalMargin/(Math.abs(offset.dot(right))+padding),depth*tan*verticalMargin/(Math.abs(offset.dot(up))+padding));
        if(wideOperator)safeFit=depth<=1?.01:Math.min(safeFit,depth*tan*this.framingAspect*safeHorizontal/(Math.abs(offset.dot(right))+padding),depth*tan*safeVertical/(Math.abs(offset.dot(up))+padding));
      }
      const pullingWide=establishing||state.elapsed<(state.widenUntil||0);
      // Continuously tighten a shared shot whenever both complete ships fit,
      // including the opening. Smooth lens motion supplies the transition.
      let desiredZoom=twoShipShot?fit/Math.max(1,this.zoom||1):.9*fit/(this.zoom||1);
      const safeZoom=Battle.clamp(safeFit/Math.max(1,this.zoom||1),.01,this.cinemaMaxZoom);
      if(wideOperator&&twoShipShot){
        const push=state.pairZoom??={next:state.elapsed+5.5,until:0,active:false};
        if(state.elapsed>=push.next){
          if(allForward&&(state.panRate||0)<.3&&safeZoom>state.lensZoom*1.04){push.until=state.elapsed+10;push.next=state.elapsed+14;}
          else push.next=state.elapsed+1;
        }
        push.active=state.elapsed<push.until&&allForward;
        if(push.active)desiredZoom=safeZoom;
      }
      if(wideOperator){desiredZoom=this.cinemaManualLenses?.[0]??desiredZoom*(this.cinemaZoomFactors?.[0]??1);state.safeLensZoom=safeZoom;}
      const zoom=Battle.clamp(desiredZoom,wideOperator?.01:twoShipShot||this.cinemaCoverage==='tight'?.18:.5,wideOperator?this.cinemaMaxZoom:twoShipShot?6:pullingWide?.8:4);
      // A critically damped lens in log space eases both ends of each zoom,
      // including reversals, with a consistent perceived magnification speed.
      const logZoom=Math.log(state.lensZoom),error=logZoom-Math.log(zoom),omega=wideOperator&&state.pairZoom?.active?4:2,decay=Math.exp(-omega*step);
      const velocity=state.lensVelocity||0,change=(velocity+omega*error)*step;
      state.lensZoom=Math.exp(Math.log(zoom)+(error+change)*decay);
      state.lensVelocity=(velocity-omega*change)*decay;
      // If the action spreads during a push, widen immediately enough to keep
      // both complete ships inside the safe frame, then ease the lens normally.
      if(wideOperator&&twoShipShot&&state.lensZoom>safeZoom&&!this.cinemaMarqueeFrames?.[0]){state.lensZoom=safeZoom;state.lensVelocity=Math.min(0,state.lensVelocity);}
    }
    const actionDistance=state.focus==='pair'?Math.min(state.position.distanceTo(a),state.position.distanceTo(b)):state.position.distanceTo(state.focus==='Yorktown'?b:a);
    state.farTime=actionDistance>3200?(state.farTime||0)+step:0;
    if(!wideOperator&&!autoSpeed&&step>0&&!state.relocation&&state.farTime>=.6&&state.elapsed>=(state.nextRelocation||0))state.relocation={elapsed:0,moved:false};
    if(state.relocation&&step>0){
      const cut=state.relocation;cut.elapsed+=step;
      if(!cut.moved&&cut.elapsed>=.24){
        this.relocateCinemaShuttle(state,a,b,paired,enterpriseCentered);cut.moved=true;cut.elapsed=.24;state.fadeOpacity=1;
        state.farTime=0;state.nextRelocation=state.elapsed+10;
      }else state.fadeOpacity=cut.moved?Math.max(0,1-(cut.elapsed-.24)/.28):Math.min(1,cut.elapsed/.24);
      if(cut.elapsed>=.52){state.relocation=null;state.fadeOpacity=0;}
    }
    // Apply the planet clearance to each physical shuttle, including the idle feed.
    const planet=this.sim.planet;
    if(planet){
      const center=new T.Vector3(planet.x,planet.y,planet.z),offset=state.position.clone().sub(center),radius=planet.radius+planet.atmosphere+20;
      if(offset.length()<radius){if(offset.lengthSq()<1e-8)offset.copy(state.actionSide);state.position.copy(center).add(offset.setLength(radius));}
    }
    if(wideOperator)this.cinemaFixedPosition=state.position.clone();
    // Aim five percent of the visible frame toward the lower-right. Keep the
    // camera aboard the shuttle and show the same optical axis in Tactical.
    const halfHeight=Math.tan(this.framingFov*Math.PI/360)/state.lensZoom;
    const opticalRight=new T.Vector3().crossVectors(state.gaze,worldUp).normalize(),opticalUp=new T.Vector3().crossVectors(opticalRight,state.gaze).normalize();
    const compositionOffset=this.cinemaCoverage==='tight'||this.cinemaCoverage==='wide'?0:.1;
    const opticalGaze=state.gaze.clone().addScaledVector(opticalRight,compositionOffset*halfHeight*this.framingAspect).addScaledVector(opticalUp,-compositionOffset*halfHeight).normalize();
    position.copy(state.position);target.copy(position).addScaledVector(opticalGaze,Math.max(200,position.distanceTo(center)));
    this.cinemaShuttlePose={position:state.position.clone(),gaze:opticalGaze,horizontalFov:2*Math.atan(Math.tan(this.framingFov*Math.PI/360)*this.framingAspect/state.lensZoom),verticalFov:2*Math.atan(Math.tan(this.framingFov*Math.PI/360)/state.lensZoom)};
    this.camera.up.copy(worldUp);
  }
  cinemaShuttleBodyGeometry(){
    const T=this.T;
    // Class F side profile, simplified from the model and facing -Z.
    // Its windshield/roof is set back from the lower nose, not a vertical box.
    const section=[[3.40,.70,1.11],[2.10,2.26,.96],[-3.10,2.26,.96],[-3.40,.72,1.11],[-3,.40,.98],[-2.30,.28,.92],[1.80,.28,.92],[2.80,.42,1.02]];
    const points=section.map(([z,y,w])=>({z:-z*65/6.8,y:(y-1.27)*25/1.98,w:w*17.5/1.11})),vertices=[];
    const triangle=(a,b,c)=>vertices.push(...a,...b,...c);
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],v=[[-a.w,a.y,a.z],[a.w,a.y,a.z],[b.w,b.y,b.z],[-b.w,b.y,b.z]];
      triangle(v[0],v[2],v[1]);triangle(v[0],v[3],v[2]);
    }
    for(const side of [-1,1])for(let i=1;i<points.length-1;i++){
      const v=[points[0],points[i],points[i+1]].map(p=>[side*p.w,p.y,p.z]);
      if(side>0)triangle(...v);else triangle(v[0],v[2],v[1]);
    }
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();return geometry;
  }
  cinemaShuttleOutlineGeometry(geometry){
    const T=this.T,positions=geometry.attributes.position,indices=geometry.index,edges=new Map();
    const point=index=>new T.Vector3().fromBufferAttribute(positions,index);
    const key=point=>point.toArray().map(value=>value.toFixed(5)).join(',');
    for(let i=0;i<(indices?.count??positions.count);i+=3){
      const points=[0,1,2].map(offset=>point(indices?indices.getX(i+offset):i+offset));
      const normal=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
      for(const [a,b] of [[points[0],points[1]],[points[1],points[2]],[points[2],points[0]]]){
        const id=[key(a),key(b)].sort().join('|'),edge=edges.get(id);
        if(edge){edge.shared=true;if(edge.normal.dot(normal)<.98)edge.corner=true;}
        else edges.set(id,{a,b,normal,shared:false,corner:false});
      }
    }
    const vertices=[];for(const edge of edges.values())if(!edge.shared||edge.corner)vertices.push(edge.a,edge.b);
    return new T.BufferGeometry().setFromPoints(vertices);
  }
  cinemaCameraCoverage(pose,depth){
    const T=this.T,origin=pose.position,forward=pose.gaze.clone().normalize(),right=new T.Vector3().crossVectors(forward,new T.Vector3(0,1,0));
    if(right.lengthSq()<1e-8)right.set(1,0,0);right.normalize();
    const up=new T.Vector3().crossVectors(right,forward).normalize(),horizontal=pose.horizontalFov??Math.PI/3;
    const vertical=pose.verticalFov??2*Math.atan(Math.tan(horizontal/2)/this.framingAspect),range=Math.max(1,depth);
    const halfWidth=Math.tan(horizontal/2)*range,halfHeight=Math.tan(vertical/2)*range;
    const center=origin.clone().addScaledVector(forward,range),corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>center.clone().addScaledVector(right,x*halfWidth).addScaledVector(up,y*halfHeight));
    const lines=[],faces=[];
    for(let i=0;i<4;i++){
      const a=corners[i],b=corners[(i+1)%4];
      lines.push(...origin.toArray(),...a.toArray(),...a.toArray(),...b.toArray());
      faces.push(...origin.toArray(),...a.toArray(),...b.toArray());
    }
    return {lines,faces,corners,depth:range};
  }
  renderCinemaTactical(canvas,width,height,controls){
    const T=this.T;
    if(!this.cinemaTactical3D){
      const renderer=new T.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      const scene=new T.Scene();scene.background=new T.Color(0x07111b);
      scene.add(new T.HemisphereLight(0xc6e8ff,0x172b36,2));
      const light=new T.DirectionalLight(0xffffff,3);light.position.set(-1,3,2);scene.add(light);
      const camera=new T.OrthographicCamera(-1,1,1,-1,1,100000),models=[];
      for(const [name,color] of [['Enterprise',0x7eb4ff],['Yorktown',0xed9889]]){
        const group=new T.Group(),pairs=[],material=new T.MeshStandardMaterial({color,roughness:.65,metalness:.15});
        for(const part of this.ships[name].userData.breakupParts){
          // Hull components supply the recognizable 3D shape without tiny windows and surface details.
          let count=0;part.traverse(source=>{
            if(!source.isMesh||!source.geometry||[].concat(source.material).every(m=>m.transparent)||count>=3)return;
            const mesh=new T.Mesh(source.geometry,material);mesh.matrixAutoUpdate=false;group.add(mesh);pairs.push({source,mesh});count++;
          });
        }
        scene.add(group);models.push({name,group,pairs});
      }
      const station=new T.Group(),stationPairs=[],stationMaterial=new T.MeshStandardMaterial({color:0x899ba5,roughness:.8});
      // Use K7's actual hull, arms and conical towers at the same scale as the ships.
      // Omit tiny lights, windows and surface fittings from this small overview.
      const fadingMaterials=this.station.userData.fadingMaterials;
      this.station.traverse(source=>{
        if(!source.isMesh||source.isInstancedMesh||!source.geometry)return;
        if([].concat(source.material).every(m=>m.isMeshBasicMaterial||(fadingMaterials?.get(m)?.transparent??m.transparent)))return;
        const cone=source.geometry.type==='ConeGeometry';
        source.geometry.computeBoundingSphere();if(!cone&&source.geometry.boundingSphere.radius<5)return;
        const material=cone?new T.MeshStandardMaterial({color:source.material.color.clone(),roughness:.6}):stationMaterial;
        const mesh=new T.Mesh(source.geometry,material);
        mesh.name=cone?'K7 cone':source.name;mesh.matrixAutoUpdate=false;station.add(mesh);stationPairs.push({source,mesh});
      });
      scene.add(station);
      const shuttles=[];
      const shuttleBody=this.cinemaShuttleBodyGeometry(),glass=new T.MeshStandardMaterial({color:0x101e30,roughness:.3,metalness:.2,side:T.DoubleSide});
      const glassVertices=[],noseZ=y=>(3.40-(y-.70)*1.30/1.56)*-65/6.8-.12;
      for(const center of [-8.5,0,8.5]){
        const points=[[center-3.4,1.37],[center+3.4,1.37],[center+3.4,1.90],[center-3.4,1.90]].map(([x,y])=>[x,(y-1.27)*25/1.98,noseZ(y)]);
        for(const i of [0,1,2,0,2,3])glassVertices.push(...points[i]);
      }
      const windshield=new T.BufferGeometry();windshield.setAttribute('position',new T.Float32BufferAttribute(glassVertices,3));windshield.computeVertexNormals();
      const nacelleGeometry=new T.BoxGeometry(10,12,70),bodyOutline=this.cinemaShuttleOutlineGeometry(shuttleBody),nacelleOutline=this.cinemaShuttleOutlineGeometry(nacelleGeometry);
      for(let index=0;index<cinemaRigFeeds.length;index++){
        const group=new T.Group(),material=new T.MeshStandardMaterial({color:cinemaRigColors[index],roughness:.5,emissive:0x000000});
        const solid=new T.Group(),outline=new T.Group(),lineMaterial=new T.LineBasicMaterial({color:cinemaRigColors[index]});
        const body=new T.Mesh(shuttleBody,material);body.name='Class F slanted cabin';solid.add(body,new T.Mesh(windshield,glass));outline.add(new T.LineSegments(bodyOutline,lineMaterial));
        for(const x of [-27,27]){
          const nacelle=new T.Mesh(nacelleGeometry,material),edge=new T.LineSegments(nacelleOutline,lineMaterial);
          nacelle.position.set(x,-10,8);edge.position.copy(nacelle.position);solid.add(nacelle);outline.add(edge);
        }
        group.add(solid,outline);
        const arc=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xe4ce6a,transparent:true,opacity:.4,depthWrite:false}));
        const volume=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0xe4ce6a,transparent:true,opacity:.025,depthWrite:false,side:T.DoubleSide,toneMapped:false}));
        scene.add(group,arc,volume);shuttles.push({group,solid,outline,material,arc,volume});
      }
      const guides=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x42647a,transparent:true,opacity:.13}));scene.add(guides);
      this.cinemaTactical3D={renderer,scene,camera,models,station,stationPairs,shuttles,guides};
    }
    const inset=this.cinemaTactical3D,{renderer,scene,camera,models,station,stationPairs,shuttles,guides}=inset;
    const poses=this.cinemaShuttlePoses||[this.cinemaShuttlePose].filter(Boolean),p=this.sim.player,e=this.sim.enemy,k=this.sim.station;
    const wreckOpacity=Battle.stationWreckOpacity(k,this.sim.time),points=[p,e,...poses.map(pose=>pose.position)];
    if(wreckOpacity>0)points.push(k);
    // The fighting ships drive the overview. Distant K7 and support cameras
    // may leave the frame instead of shrinking the action to tiny markers.
    const center=new T.Vector3((p.x+e.x)/2,(p.y+e.y)/2,(p.z+e.z)/2);
    const direction=new T.Vector3(Math.sin(controls.yaw)*Math.cos(controls.elevation),Math.sin(controls.elevation),Math.cos(controls.yaw)*Math.cos(controls.elevation));
    camera.position.copy(center).addScaledVector(direction,30000);camera.lookAt(center);camera.updateMatrixWorld();
    const right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion),up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion);
    let halfW=500,halfH=400;
    for(const point of [p,e]){const offset=new T.Vector3(point.x,point.y||0,point.z).sub(center),margin=350;halfW=Math.max(halfW,Math.abs(offset.dot(right))+margin);halfH=Math.max(halfH,Math.abs(offset.dot(up))+margin);}
    const half=Math.max(halfH,halfW*height/width)/controls.zoom,scale=height/(2*half);
    center.x+=controls.pan.x;center.z+=controls.pan.z;camera.position.copy(center).addScaledVector(direction,30000);camera.lookAt(center);
    camera.left=-half*width/height;camera.right=-camera.left;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    // A shared, bounded magnification keeps distant models legible without
    // changing the ships' proportions relative to the much larger station.
    const modelScale=Math.max(1,Math.min(2,12/(scale*200)));
    for(const {name,group,pairs} of models){
      const ship=this.ships[name];ship.updateWorldMatrix(true,true);group.position.copy(ship.position);group.scale.setScalar(modelScale);group.visible=ship.visible;
      const inverse=camera.matrixWorld.clone().makeTranslation(-ship.position.x,-ship.position.y,-ship.position.z);
      for(const {source,mesh} of pairs){mesh.matrix.multiplyMatrices(inverse,source.matrixWorld);let visible=true;for(let node=source;node&&node!==ship;node=node.parent)visible=visible&&node.visible;mesh.visible=visible;}
    }
    this.station.updateWorldMatrix(true,true);station.position.copy(this.station.position);station.scale.setScalar(modelScale);
    const stationInverse=camera.matrixWorld.clone().makeTranslation(-this.station.position.x,-this.station.position.y,-this.station.position.z);
    for(const {source,mesh} of stationPairs)mesh.matrix.multiplyMatrices(stationInverse,source.matrixWorld);
    this.fadeStation(station,wreckOpacity);
    const lines=[],grid=500*Math.max(1,Math.ceil(half/1500)),floor=p.y-grid,extent=2*grid;
    const gx=Math.round(center.x/grid)*grid,gz=Math.round(center.z/grid)*grid;
    // Three sparse decks give altitude context without covering the models.
    for(const level of [-1,0,1]){
      const y=p.y+level*grid;
      for(let d=-extent;d<=extent;d+=grid)lines.push(gx+d,y,gz-extent,gx+d,y,gz+extent,gx-extent,y,gz+d,gx+extent,y,gz+d);
    }
    for(const point of points)lines.push(point.x,floor,point.z,point.x,point.y||0,point.z);
    guides.visible=this.cinemaTacticalGridEnabled!==false;
    guides.geometry.dispose();guides.geometry=new T.BufferGeometry();guides.geometry.setAttribute('position',new T.Float32BufferAttribute(lines,3));
    const inactiveOpacityScale=this.cinemaDirector?.manual!=null ? .8 : 1;
    for(const [index,shuttle] of shuttles.entries()){
      const pose=poses[index];shuttle.group.visible=shuttle.arc.visible=shuttle.volume.visible=!!pose;if(!pose)continue;
      shuttle.solid.visible=!!pose.active;shuttle.outline.visible=!pose.active;
      shuttle.group.position.copy(pose.position);shuttle.group.quaternion.setFromUnitVectors(new T.Vector3(0,0,-1),pose.gaze);shuttle.group.scale.setScalar(Math.max(1,12/(scale*70)));
      shuttle.material.color.setHex(pose.active?0x39ff68:cinemaRigColors[index]);shuttle.material.emissive.setHex(pose.active?0x16bd37:0x000000);
      const subjects=index===0||index===3?[p,e]:[index===1?p:e];
      const depth=Math.max(250,...subjects.map(subject=>new T.Vector3(subject.x,subject.y,subject.z).sub(pose.position).dot(pose.gaze)+180));
      const coverage=this.cinemaCameraCoverage(pose,depth),color=pose.active?0x39ff68:cinemaRigColors[index];
      shuttle.arc.material.color.setHex(color);shuttle.arc.material.opacity=pose.active?.55:.3*inactiveOpacityScale;
      shuttle.volume.material.color.setHex(color);shuttle.volume.material.opacity=pose.active?.045:.018*inactiveOpacityScale;
      shuttle.arc.geometry.dispose();shuttle.arc.geometry=new T.BufferGeometry();shuttle.arc.geometry.setAttribute('position',new T.Float32BufferAttribute(coverage.lines,3));
      shuttle.volume.geometry.dispose();shuttle.volume.geometry=new T.BufferGeometry();shuttle.volume.geometry.setAttribute('position',new T.Float32BufferAttribute(coverage.faces,3));
    }
    if(inset.width!==width||inset.height!==height){renderer.setSize(width,height,false);inset.width=width;inset.height=height;}
    renderer.render(scene,camera);
    const context=canvas.getContext('2d'),dpr=canvas.width/width;context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,width,height);context.drawImage(renderer.domElement,0,0,width,height);
    const label=(point,text,color,offset=0)=>{const v=new T.Vector3(point.x,point.y||0,point.z).project(camera);if(Math.abs(v.x)>1.05||Math.abs(v.y)>1.05||v.z<-1||v.z>1)return;context.fillStyle=color;context.font='8px Consolas';context.fillText(text,Battle.clamp((v.x+1)*width/2+8,3,width-context.measureText(text).width-3),Battle.clamp((1-v.y)*height/2+offset,10,height-8));};
    label(p,'ENT','#7eb4ff',-10);label(e,'YT','#ed9889',-10);
    if(wreckOpacity>0){context.globalAlpha=wreckOpacity;label(k,'K7','#9fb1bc',-12);context.globalAlpha=1;}
    poses.forEach((pose,index)=>label(pose.position,(pose.active?'ON AIR ':'')+(pose.label||cinemaRigLabels[index]),pose.active?'#39ff68':'#'+cinemaRigColors[index].toString(16),index?-10:15));
    return {w:width,h:height,scale,right,up};
  }
  updateTacticalShuttle(dt=0,snap=false){
    this.updateTacticalShuttleMarker(dt,snap);
    if(!this.cinemaShuttlePoses?.[1])return;
    const first=this.tacticalShuttle,pose=this.cinemaShuttlePose;
    try{
      for(const [index,key] of [[1,'tacticalSecondShuttle'],[2,'tacticalThirdShuttle']]){
        if(!this.cinemaShuttlePoses[index])continue;
        this.tacticalShuttle=this[key];this.cinemaShuttlePose=this.cinemaShuttlePoses[index];
        this.updateTacticalShuttleMarker(0,snap,true);this[key]=this.tacticalShuttle;
      }
    }finally{this.tacticalShuttle=first;this.cinemaShuttlePose=pose;}
  }
  updateCinemaCameraShuttles(){
    const visible=this.mode==='cinematic'&&!!this.showCinemaCameraShuttles&&!this.sim.result;
    if(!visible){for(const shuttle of this.cinemaCameraModels||[])shuttle.visible=false;return;}
    const T=this.T;
    this.cinemaCameraModels??=[];
    for(const model of this.cinemaCameraModels)model.visible=false;
    for(const [index,pose] of (this.cinemaShuttlePoses||[]).entries()){
      let shuttle=this.cinemaCameraModels[index];
      if(!shuttle){
        shuttle=new T.Group();shuttle.name='Cinema camera '+cinemaRigLabels[index][0]+' shuttle';
        const hull=new T.MeshStandardMaterial({color:cinemaRigColors[index],roughness:.6,metalness:.3});
        const trim=new T.MeshStandardMaterial({color:cinemaRigColors[index],roughness:.55});
        // A strongly raked face ends in a short, flat nose below the glass.
        const profile=[[-4,10],[-4,-10],[-2.8,-10],[4,-3],[4,10]],vertices=[];
        const point=(x,i)=>[x,profile[i][0],profile[i][1]],triangle=(a,b,c)=>vertices.push(...a,...b,...c);
        for(let i=1;i<profile.length-1;i++){
          triangle(point(5,0),point(5,i),point(5,i+1));
          triangle(point(-5,0),point(-5,i+1),point(-5,i));
        }
        for(let i=0;i<profile.length;i++){
          const next=(i+1)%profile.length;
          triangle(point(-5,i),point(-5,next),point(5,next));
          triangle(point(-5,i),point(5,next),point(5,i));
        }
        const bodyGeometry=new T.BufferGeometry();bodyGeometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));bodyGeometry.computeVertexNormals();
        const body=new T.Mesh(bodyGeometry,hull);body.name='Sloped-front box cabin';shuttle.add(body);
        const glass=new T.MeshBasicMaterial({color:0x244e64,toneMapped:false});
        const windscreenGeometry=new T.BufferGeometry();
        const frontZ=y=>-10+(y+2.8)*7/6.8-.035,lower=frontZ(.3),upper=frontZ(3);
        windscreenGeometry.setAttribute('position',new T.Float32BufferAttribute([
          -3.7,.3,lower,-3.7,3,upper,3.7,3,upper,
          -3.7,.3,lower,3.7,3,upper,3.7,.3,lower
        ],3));windscreenGeometry.computeVertexNormals();
        const windscreen=new T.Mesh(windscreenGeometry,glass);windscreen.name='Forward windscreen';shuttle.add(windscreen);
        const frontCap=new T.MeshBasicMaterial({color:0x7bd3da,toneMapped:false}),exhaust=new T.MeshBasicMaterial({color:0xed9a54,toneMapped:false});
        for(const side of [-1,1]){
          const support=new T.Mesh(new T.BoxGeometry(4,1.2,7),hull);support.position.set(side*6,0,6);shuttle.add(support);
          // Short rear-mounted engines leave the sloped nose clearly exposed.
          for(const y of [-2,2]){
            const tube=new T.Mesh(new T.CylinderGeometry(1.35,1.35,12,12),trim);
            tube.name=(side<0?'Port':'Starboard')+' tubular engine '+(y<0?'lower':'upper');
            tube.rotation.x=Math.PI/2;tube.position.set(side*8,y,8);shuttle.add(tube);
            for(const [z,material] of [[1.85,frontCap],[14.15,exhaust]]){
              const cap=new T.Mesh(new T.CylinderGeometry(1.12,1.12,.3,12),material);
              cap.rotation.x=Math.PI/2;cap.position.set(side*8,y,z);shuttle.add(cap);
            }
          }
        }
        this.scene.add(shuttle);this.cinemaCameraModels[index]=shuttle;
      }
      shuttle.position.copy(pose.position);
      const aim=new T.Object3D();aim.position.copy(pose.position);aim.lookAt(pose.position.clone().add(pose.gaze));aim.rotateY(Math.PI);shuttle.quaternion.copy(aim.quaternion);
      shuttle.visible=!pose.active;
    }
  }
  renderCinemaCameraLabels(){
    if(this.mode!=='cinematic'||!this.showCinemaCameraShuttles||this.sim.result)return;
    const T=this.T;
    if(!this.cinemaCameraLabels){
      const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,2);camera.position.z=1;
      const labels=cinemaRigLabels.map((name,index)=>{
        const canvas=document.createElement('canvas');canvas.width=320;canvas.height=64;
        const c=canvas.getContext('2d'),color='#'+cinemaRigColors[index].toString(16);
        c.font='bold 26px Consolas, monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.shadowColor='#000';c.shadowBlur=5;c.fillText(name,160,33);
        const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
        const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));scene.add(sprite);return sprite;
      });
      this.cinemaCameraLabels={scene,camera,labels};
    }
    const width=this.renderer.domElement.clientWidth||this.host.clientWidth,height=this.renderer.domElement.clientHeight||this.host.clientHeight;
    const overlay=this.cinemaCameraLabels;
    overlay.labels.forEach((label,index)=>{
      const shuttle=this.cinemaCameraModels?.[index],point=shuttle?.position.clone().project(this.camera);
      label.visible=!!shuttle?.visible&&point.z>-1&&point.z<1&&Math.abs(point.x)<.98&&Math.abs(point.y)<.94;
      if(!label.visible)return;
      label.position.set(Battle.clamp(point.x,-1+150/width,1-150/width),Math.min(1-30/height,point.y+46/height),0);
      label.scale.set(288/width,56/height,1);
    });
    const autoClear=this.renderer.autoClear;this.renderer.autoClear=false;
    try{this.renderer.render(overlay.scene,overlay.camera);}finally{this.renderer.autoClear=autoClear;}
  }
  updateTacticalShuttleMarker(dt=0,snap=false,markerOnly=false){
    if(!markerOnly&&!this.liveCinemaRig&&this.mode==='tactical'&&!this.sim.replayShot&&!this.sim.result){
      // Advance the same Cinema flight without using Tactical's orbit or lens.
      const controls=this.cinemaViewControls||{zoom:1,orbit:{x:0,y:0}},zoom=this.zoom,orbit=this.orbit,up=this.camera.up.clone();
      try{
        this.zoom=controls.zoom;this.orbit=controls.orbit;
        this.cinemaCamera(new this.T.Vector3(),new this.T.Vector3(),dt,snap);
      }finally{this.zoom=zoom;this.orbit=orbit;this.camera.up.copy(up);}
    }
    const T=this.T,pose=this.cinemaShuttlePose;
    if(!this.tacticalShuttle&&this.mode==='tactical'&&pose&&window.BattleCameraShuttleOutline){
      const yorktown=this.tacticalShipOutline(this.ships.Yorktown),modelScale=this.ships.Yorktown.userData.model?.scale.z||57;
      const size=(yorktown?.length*modelScale||200)*.5,points=[];
      for(const path of window.BattleCameraShuttleOutline.paths)for(let i=0;i<path.length;i++){
        const a=path[i],b=path[(i+1)%path.length];points.push([a[0]*size,0,a[1]*size],[b[0]*size,0,b[1]*size]);
      }
      points.push([0,0,-size*.5],[0,0,-size*.5-210]);
      const dashes=[];
      for(let i=0;i<points.length;i+=2){const start=new T.Vector3(...points[i]),end=new T.Vector3(...points[i+1]),length=start.distanceTo(end);for(let d=0;d<length;d+=17)dashes.push(start.clone().lerp(end,d/length),start.clone().lerp(end,Math.min(length,d+10)/length));}
      const geometry=new T.BufferGeometry().setFromPoints(dashes);
      this.tacticalShuttle=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0xeab273,transparent:true,opacity:.9,depthTest:false,depthWrite:false}));
      this.tacticalShuttle.scale.setScalar(1);this.tacticalShuttle.renderOrder=20;this.scene.add(this.tacticalShuttle);
      const liveFill=new T.Group(),liveMaterial=new T.MeshBasicMaterial({color:0x39ff68,transparent:true,opacity:.65,depthTest:false,depthWrite:false,side:T.DoubleSide,toneMapped:false});
      for(const path of window.BattleCameraShuttleOutline.paths){
        const triangles=[];
        for(let i=1;i<path.length-1;i++)for(const [x,z] of [path[0],path[i],path[i+1]])triangles.push(x*size,0,z*size);
        const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(triangles,3));
        const fill=new T.Mesh(geometry,liveMaterial);fill.renderOrder=19;liveFill.add(fill);
      }
      liveFill.visible=false;this.tacticalShuttle.add(liveFill);this.tacticalShuttle.userData.liveFill=liveFill;
      const fanGeometry=new T.BufferGeometry();fanGeometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(48*9),3));
      const arcGeometry=new T.BufferGeometry();arcGeometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array((48*2+4)*3),3));
      const fan=new T.Mesh(fanGeometry,new T.MeshBasicMaterial({color:0xf5dc62,transparent:true,opacity:.07,depthTest:false,depthWrite:false,side:T.DoubleSide}));
      fan.visible=false;
      const arc=new T.LineSegments(arcGeometry,new T.LineBasicMaterial({color:0xf5dc62,transparent:true,opacity:.3,depthTest:false,depthWrite:false}));
      fan.renderOrder=18;arc.renderOrder=19;fan.frustumCulled=arc.frustumCulled=false;
      this.tacticalShuttle.add(fan,arc);this.tacticalShuttle.userData.fov={fan,arc,baseRadius:size*.5+210,radius:size*.5+210};
    }
    if(!this.tacticalShuttle)return;
    // Camera markers belong in the Cinema tactical inset, not the main Tactical view.
    this.tacticalShuttle.visible=false;
    if(pose){
      this.tacticalShuttle.material.color.setHex(pose.active?0x39ff68:pose.label?.startsWith('C')?0xe3a5ff:pose.label?.startsWith('B')?0x80dce8:0xeab273);
      this.tacticalShuttle.userData.liveFill.visible=!!pose.active;
      this.tacticalShuttle.position.copy(pose.position);this.tacticalShuttle.rotation.y=Math.atan2(-pose.gaze.x,-pose.gaze.z);
      const fov=this.tacticalShuttle.userData.fov,{fan,arc}=fov,half=(pose.horizontalFov??Math.PI/3)/2;
      const aspect=this.camera.aspect||1,span=2500*Math.max(1,1/aspect)*Math.max(.5,this.zoom||1);
      const center=this.ships.Enterprise.position.clone().lerp(this.ships.Yorktown.position,.5);
      const radius=Math.max(fov.baseRadius,Math.hypot(pose.position.x-center.x,pose.position.z-center.z)+span*.6*Math.hypot(1,aspect));
      fov.radius=radius;
      const fill=fan.geometry.attributes.position,edge=arc.geometry.attributes.position;
      for(let i=0;i<48;i++){
        const a=-half+2*half*i/48,b=-half+2*half*(i+1)/48;
        const ax=Math.sin(a)*radius,az=-Math.cos(a)*radius,bx=Math.sin(b)*radius,bz=-Math.cos(b)*radius;
        fill.setXYZ(i*3,0,0,0);fill.setXYZ(i*3+1,ax,0,az);fill.setXYZ(i*3+2,bx,0,bz);
        edge.setXYZ(i*2,ax,0,az);edge.setXYZ(i*2+1,bx,0,bz);
      }
      for(const [i,angle] of [[96,-half],[98,half]]){edge.setXYZ(i,0,0,0);edge.setXYZ(i+1,Math.sin(angle)*radius,0,-Math.cos(angle)*radius);}
      fill.needsUpdate=edge.needsUpdate=true;
    }
  }
  trackGameplayCamera(position,dt,snap=false){
    if(this.sim.replayShot||this.sim.result||!['chase','cinematic'].includes(this.mode)||this.mode==='cinematic'){this.gameplayCameraOffset=null;return false;}
    const ship=this.ships.Enterprise;
    const frame=this.levelChaseRotation();
    const offset=position.clone().sub(ship.position).applyQuaternion(frame.clone().invert());
    if(snap||!this.gameplayCameraOffset){this.gameplayCameraOffset=offset;this.gameplayCameraRotation=frame;}
    else{
      this.gameplayCameraOffset.lerp(offset,1-Math.exp(-dt*3));
      this.gameplayCameraRotation??=frame.clone();
      this.gameplayCameraRotation.slerp(frame,1-Math.exp(-dt*2));
    }
    if(this.gameplayCameraOffset.length()<110)this.gameplayCameraOffset.setLength(110);
    this.camera.position.copy(this.gameplayCameraOffset).applyQuaternion(this.gameplayCameraRotation).add(ship.position);
    this.camera.up.set(0,1,0);
    return true;
  }
  replayDamageDirection(ship,hit,preferred,distance){
    const T=this.T,model=ship.userData?.model;if(!model||!hit?.point||!hit.normal)return null;
    ship.updateMatrixWorld(true);
    const normal=new T.Vector3(hit.normal.x,hit.normal.y,hit.normal.z);if(normal.lengthSq()<1e-8)return null;
    normal.transformDirection(model.matrixWorld);
    const target=model.localToWorld(new T.Vector3(hit.point.x,hit.point.y,hit.point.z));
    const tangent=preferred.clone().addScaledVector(normal,-preferred.dot(normal));
    if(tangent.lengthSq()<.01)tangent.crossVectors(normal,Math.abs(normal.y)<.9?new T.Vector3(0,1,0):new T.Vector3(1,0,0));tangent.normalize();
    const across=new T.Vector3().crossVectors(normal,tangent).normalize();let best=null,bestScore=-Infinity;
    // Favor a nearly face-on view, moving sideways only when hull fittings hide the burn.
    for(const [side,up]of [[.25,0],[0,0],[-.35,0],[.55,.35],[-.55,-.35],[0,.65],[0,-.65]]){
      const candidate=normal.clone().addScaledVector(tangent,side).addScaledVector(across,up).normalize();
      const position=target.clone().addScaledVector(candidate,distance),contact=this.traceHull(ship,position,target,{camera:true});
      const visible=!contact||contact.point.distanceTo(target)<2;
      const score=(visible?10:0)+candidate.dot(normal)*3+candidate.dot(preferred)*.25;
      if(score>bestScore){bestScore=score;best=candidate;}
      if(visible&&side===.25)break;
    }
    return best;
  }
  replayCinemaCamera(camPos,targetPos,dt=0){
    // The storyboard supplies action cues; both live and replay footage use
    // the same physical camera operators and continuity-aware director.
    if(this.replayCut==null){this.cinemaTracking=null;this.replayCinemaEdits=null;}
    const cut=this.replayCamera(camPos,targetPos),shot=this.sim.replayShot;
    if(!this.cinemaTracking){
      this.camera.position.copy(camPos);this.camera.lookAt(targetPos);this.camera.updateMatrixWorld();
    }
    const cinemaPosition=new this.T.Vector3(),cinemaTarget=new this.T.Vector3();
    this.cinemaCamera(cinemaPosition,cinemaTarget,shot.frameDt??dt);
    shot.cinema=true;
    camPos.copy(cinemaPosition);targetPos.copy(cinemaTarget);
    const active=this.cinemaActiveTracking||this.cinemaTracking;
    shot.cameraKind=this.cinemaDirector.active>=4?'chase':active.establishing?'establishing':'tracking';
    shot.cameraFocus=active.focus==='pair'||active.framingPair?'Enterprise & Yorktown':active.focus;
    shot.framing=active.focus==='pair'||active.framingPair?'wide':'medium';
    shot.cameraShuttle=['A','B','C','ENT POV','ENT CHASE','ENT QUARTER CHASE'][this.cinemaDirector.active];shot.zoom=active.lensZoom;
    this.replayCinemaInsert(camPos,targetPos,shot);
    return cut;
  }
  replayCinemaInsert(position,target,shot){
    const T=this.T,now=shot.screenAt??shot.at??0;
    if(!this.replayCinemaEdits||now<this.replayCinemaEdits.time)this.replayCinemaEdits={time:now,next:10,pending:null,close:null};
    const edits=this.replayCinemaEdits;edits.time=now;shot.cinemaCloseup=false;
    if(shot.damageInsert&&shot.event?.hullDamage>0&&shot.event.hit?.point&&shot.event.hit.normal&&shot.key!==edits.lastKey)
      edits.pending={key:shot.key,event:shot.event,focus:shot.focus,expires:now+8};
    if(edits.pending?.expires<now)edits.pending=null;
    if(shot.kind==='destruction'||this.sim.result){edits.pending=null;edits.close=null;return;}
    const director=this.cinemaDirector;
    const bridge=()=>{
      director.active=0;director.held=0;this.cinemaActiveTracking=this.cinemaTracking;
      const pose=this.cinemaShuttlePoses[0];position.copy(pose.position);target.copy(pose.position).addScaledVector(pose.gaze,1000);
      shot.cameraKind='establishing';shot.cameraFocus='Enterprise & Yorktown';shot.cameraShuttle='A';shot.framing='wide';
    };
    if(edits.close&&now>=edits.close.until){edits.close=null;edits.next=now+18;bridge();return;}
    if(!edits.close&&edits.pending&&now>=edits.next&&director.active===0&&director.held>=4){
      const cue=edits.pending,ship=this.ships[cue.focus],state=cue.focus==='Yorktown'?this.sim.enemy:this.sim.player;
      if(ship&&state.hull>0){
        const preferred=this.replayAxisSide||new T.Vector3(1,0,0),distance=110*Math.max(1,1.3/this.framingAspect);
        const direction=this.replayDamageDirection(ship,cue.event.hit,preferred,distance);
        if(direction){ship.updateMatrixWorld(true);edits.close={...cue,until:now+2.75,distance,direction:direction.transformDirection(ship.userData.model.matrixWorld.clone().invert())};edits.lastKey=cue.key;}
      }
      edits.pending=null;
    }
    if(!edits.close)return;
    const close=edits.close,ship=this.ships[close.focus],model=ship.userData.model,point=close.event.hit.point;
    bridge();ship.updateMatrixWorld(true);target.copy(model.localToWorld(new T.Vector3(point.x,point.y,point.z)));
    position.copy(target).addScaledVector(close.direction.clone().transformDirection(model.matrixWorld),close.distance);
    shot.cinemaCloseup=true;shot.cameraKind='component';shot.cameraFocus=close.focus;shot.cameraShuttle='DETAIL';shot.framing='close';shot.zoom=1;
  }
  replayCamera(camPos,targetPos){
    const T=this.T,sim=this.sim,screenAt=sim.replayShot.screenAt??sim.replayShot.at;let shot=sim.replayShot;
    const a=this.ships.Enterprise.position,b=this.ships.Yorktown.position,mid=a.clone().lerp(b,.5);
    // Keep a fixed world-space viewing side for the entire replay. Ships may
    // cross naturally without dragging the camera around their changing axis.
    if(this.replayCut==null||!this.replayAlong){
      const line=b.clone().sub(a);line.y=0;this.replayAlong=line.length()<1?new T.Vector3(0,0,-1):line.normalize();
    }
    const along=this.replayAlong.clone();
    const side=new T.Vector3(-along.z,0,along.x);this.replayAxisSide=side;
    const sameSide=direction=>{
      const amount=direction.dot(side);
      if(amount<.35)direction.addScaledVector(side,.35-amount).normalize();
      return direction;
    };
    if(this.replayCut==null)this.replayComposition=null;
    const previous=this.replayComposition,portrait=Math.max(1,1.3/this.framingAspect),radius=85;
    if(!previous){this.replayReactions=[];this.replayDetail=null;}
    if(this.replayReactions)this.replayReactions=this.replayReactions.filter(item=>screenAt-item.queuedAt<10);
    const age=previous?screenAt-previous.started:Infinity;
    const reactionReady=previous&&previous.kind!=='establishing'&&age>=3.5;
    if(!shot.sequenceKey&&shot.kind!=='destruction'&&reactionReady){
      if(this.replayDetail&&previous.kind==='impact')shot={...this.replayDetail,screenAt};
      else if(this.replayReactions?.length)shot={...this.replayReactions[0],screenAt};
    }
    const wideDistance=(direction)=>{
      let right=new T.Vector3().crossVectors(direction,new T.Vector3(0,1,0));if(right.length()<.01)right.set(1,0,0);right.normalize();
      const up=new T.Vector3().crossVectors(right,direction).normalize(),tan=Math.tan(this.framingFov*Math.PI/360);
      let required=650*portrait;
      const subjects=[{point:a,radius},{point:b,radius}];
      if(shot.kind==='establishing'&&sim.station)subjects.push({point:new T.Vector3(sim.station.x,sim.station.y,sim.station.z),radius:sim.station.radius||350});
      for(const item of subjects){const v=item.point.clone().sub(mid),depth=v.dot(direction),r=item.radius;required=Math.max(required,depth+(Math.abs(v.dot(right))+r)/(tan*this.framingAspect*.85)+r,depth+(Math.abs(v.dot(up))+r)/(tan*.75)+r);}
      return required;
    };
    const fitPair=(direction,target=mid)=>{
      const right=new T.Vector3().crossVectors(direction,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,direction).normalize();
      const tan=Math.tan(this.framingFov*Math.PI/360);let required=210*portrait;
      for(const point of [a,b]){
        const offset=point.clone().sub(target),depth=offset.dot(direction);
        required=Math.max(required,depth+radius+35,depth+radius+(Math.abs(offset.dot(right))+radius)/(tan*this.framingAspect*.88),depth+radius+(Math.abs(offset.dot(up))+radius)/(tan*.85));
      }
      return required;
    };
    // A shot is held in screen time, so slow motion cannot produce rapid cuts.
    const special=['establishing','phaser','torpedo','destruction','component'].includes(shot.kind);
    const responseCut=['impact','component'].includes(shot.kind)&&reactionReady;
    const minimum=previous?.kind==='establishing'?4.5:['duel','tracking','flyby','trailing','withdrawal'].includes(previous?.kind)?7:5;
    const sequenceCut=shot.sequenceKey&&previous?.sequenceKey!==shot.sequenceKey;
    const damageCut=shot.damageInsert&&this.replayCut!==shot.key&&previous?.kind!=='establishing'&&age>=1.5;
    const returnFromDamage=previous?.damageInsert&&!shot.damageInsert&&age>=2.5;
    const cut=!previous||sequenceCut||damageCut||returnFromDamage||this.replayCut!==shot.key&&(age>=minimum||responseCut||shot.kind==='destruction');
    if(cut){
      const twoShips=!['component','destruction'].includes(shot.kind)&&(shot.kind!=='impact'||a.distanceTo(b)<800)&&(shot.kind!=='withdrawal'||a.distanceTo(b)<1800);
      const framing=twoShips?'medium':special?'close':'medium';
      const focus=shot.focus==='Yorktown'?'Yorktown':'Enterprise',subject=framing==='wide'||twoShips?mid:this.ships[focus].position;
      let direction;
      if(framing==='wide'){
        direction=new T.Vector3(-along.z,.55,along.x).normalize();
      }else{direction=side.clone().addScaledVector(along,framing==='close'?.25:-.25);direction.y=framing==='close'?.25:.42;direction.normalize();}

      if(shot.kind==='phaser'){direction=side.clone().addScaledVector(along,.25);direction.y=-.5;direction.normalize();}
      if(shot.kind==='torpedo'){direction=side.clone().addScaledVector(along,-.35);direction.y=.2;direction.normalize();}
      if(shot.kind==='destruction'){direction=side.clone().addScaledVector(along,.3);direction.y=.5;direction.normalize();}
      if(shot.kind==='trailing'){
        const state=focus==='Enterprise'?sim.player:sim.enemy,f=Battle.direction({...state,pitch:state.pitch||0});
        direction=new T.Vector3(-f.x,.22,-f.z).addScaledVector(side,.9).normalize();
      }
      if(shot.kind==='component'){direction=side.clone().addScaledVector(along,-.2);direction.y=.2;direction.normalize();}
      if(twoShips){
        // Search fixed views from the established side of the line of action.
        // Foreshortening can show both hulls much closer than a distant broadside.
        let best=-Infinity;
        for(const bias of [-.65,-.25,.25,.65,1.05])for(const elevation of [.16,.34,.55]){
          const candidate=side.clone().addScaledVector(along,bias);candidate.y=elevation;candidate.normalize();
          if(previous&&previous.kind!=='establishing'&&candidate.dot(previous.direction)<.74)continue;
          const distance=fitPair(candidate),da=distance-a.clone().sub(mid).dot(candidate),db=distance-b.clone().sub(mid).dot(candidate);
          const separation=b.clone().sub(a).cross(candidate).length(),balance=Math.min(da,db)/Math.max(da,db);
          const score=(2/Math.max(da,db)+.25/Math.min(da,db))*(separation<radius*2.2?.3:1)*(.85+.15*balance);
          if(score>best){best=score;direction=candidate;}
        }
      }
      const damageDirection=shot.kind==='component'?this.replayDamageDirection(this.ships[focus],shot.event?.hit,direction,110*portrait):null;
      if(damageDirection)direction=damageDirection;
      else{
        if(previous&&previous.kind!=='establishing'&&direction.dot(previous.direction)<.74)direction.lerp(previous.direction,.8).normalize();
        sameSide(direction);
      }
      const nearMargin=framing==='close'?100:140,frontDistance=Math.max(nearMargin,...[a,b].map(point=>point.clone().sub(subject).dot(direction)+nearMargin));
      let distance=Math.max(frontDistance,framing==='wide'?wideDistance(direction):(framing==='medium'?430:110)*portrait);
      if(shot.kind==='phaser'&&!twoShips){direction.y=-Math.max(.3,Math.abs(direction.y));direction.normalize();distance=155*portrait;}
      if(shot.kind==='torpedo'&&!twoShips)distance=165*portrait;
      if(shot.kind==='component')distance=110*portrait;
      if(shot.kind==='trailing')distance=Math.max(260*portrait,Math.min(distance,500*portrait));
      if(twoShips)distance=fitPair(direction);
      this.replayComposition={damageInsert:!!shot.damageInsert,tracking:['tracking','trailing','component','hero'].includes(shot.kind),sequenceKey:shot.sequenceKey,framing,focus,kind:shot.kind,twoShips,direction,distance,started:screenAt,event:shot.event,projectileId:shot.projectileId,origin:this.ships[focus].position.clone()};this.replayCut=shot.key;
      if(damageDirection)this.replayComposition.damageLocalDirection=damageDirection.clone().transformDirection(this.ships[focus].userData.model.matrixWorld.clone().invert());
      if(shot.kind==='impact'){
        this.replayReactions=(this.replayReactions||[]).filter(item=>item.key!==shot.key&&item.event!==shot.event);
        this.replayDetail=shot.event?.hullDamage>0?{kind:'component',focus,key:shot.key+'-detail',event:shot.event}:null;
      }else if(shot.kind==='component')this.replayDetail=null;
    }
    const composition=this.replayComposition;
    if(composition.damageLocalDirection){
      const ship=this.ships[composition.focus];ship.updateMatrixWorld(true);
      composition.direction=composition.damageLocalDirection.clone().transformDirection(ship.userData.model.matrixWorld);
    }
    if(composition.fixedPosition){
      camPos.copy(composition.fixedPosition);targetPos.copy(composition.fixedTarget);
      this.zoomReplayAction(camPos,targetPos,false);
      sim.replayShot.framing=composition.framing;sim.replayShot.cameraKind=composition.kind;sim.replayShot.cameraFocus=composition.focus;
      return cut;
    }
    targetPos.copy(composition.framing==='wide'||composition.twoShips?mid:this.ships[composition.focus].position);
    if(composition.kind==='component'){
      const point=composition.event?.hit?.point,model=this.ships[composition.focus].userData?.model;
      if(point&&model){this.ships[composition.focus].updateMatrixWorld(true);targetPos.copy(model.localToWorld(new T.Vector3(point.x,point.y,point.z)));}
      else if(['engines','mainEngines'].includes(composition.event?.system))targetPos.add(new T.Vector3(0,25,35));
    }
    if(composition.kind==='trailing'&&!composition.twoShips){
      const state=composition.focus==='Enterprise'?sim.player:sim.enemy,f=Battle.direction({...state,pitch:state.pitch||0});
      targetPos.add(new T.Vector3(f.x,f.y,f.z).multiplyScalar(80));
    }
    if(composition.kind==='phaser'&&!composition.twoShips&&this.ships[composition.focus].userData?.model){
      const event=composition.event||{},other=event.to||(composition.focus==='Enterprise'?'Yorktown':'Enterprise');
      targetPos.copy(this.weaponEndpoints(composition.focus,other,event.hit).start);
    }
    if(composition.kind==='torpedo'&&!composition.twoShips){
      const projectile=sim.projectiles?.find(p=>p.id===composition.projectileId);
      if(projectile)targetPos.set(projectile.pos.x,projectile.pos.y,projectile.pos.z);
      else if(composition.lastTarget)targetPos.copy(composition.lastTarget);
    }
    if(composition.kind==='destruction'){
      const pieces=(this.effects||[]).filter(effect=>effect.kind==='debris');
      if(pieces.length){targetPos.set(0,0,0);for(const piece of pieces)targetPos.add(piece.object.position);targetPos.multiplyScalar(1/pieces.length);}
      const spread=pieces.reduce((r,piece)=>Math.max(r,piece.object.position.distanceTo(targetPos)),0);
      const drift=Math.max(100,...pieces.map(piece=>piece.velocity?.length()||0));
      composition.distance=Math.max(700,(spread+85+drift*Battle.DESTRUCTION_DURATION)/Math.tan(this.framingFov*Math.PI/360)/Math.min(1,this.framingAspect));
    }
    const direction=composition.direction.clone();
    const distance=composition.twoShips?fitPair(direction,targetPos):(composition.framing==='wide'?Math.max(composition.distance,wideDistance(direction)):composition.distance)*(composition.kind==='destruction'?1:1-.035*Math.min(1,(screenAt-composition.started)/5));
    camPos.copy(targetPos).addScaledVector(direction,distance);
    if(composition.kind==='flyby'&&!composition.twoShips){
      const traveled=this.ships[composition.focus].position.clone().sub(composition.origin);
      const length=traveled.length();if(length>0)camPos.addScaledVector(traveled,-Math.min(.7,300/length));
    }
    this.keepReplayScreenDirection(camPos,targetPos,composition.framing==='close'?100:140);
    if(!composition.tracking){composition.fixedPosition=camPos.clone();composition.fixedTarget=targetPos.clone();}
    this.zoomReplayAction(camPos,targetPos,cut);
    composition.lastTarget=targetPos.clone();
    sim.replayShot.framing=composition.framing;sim.replayShot.cameraKind=composition.kind;sim.replayShot.cameraFocus=composition.focus;
    return cut;
  }
  replayHullPoints(ship){
    const T=this.T,points=[];if(!ship.updateMatrixWorld||!(ship.userData?.model||ship).traverse)return points;ship.updateMatrixWorld(true);
    (ship.userData?.model||ship).traverse(mesh=>{
      if(!(mesh instanceof T.Mesh)||mesh.userData.scorch||!mesh.geometry?.attributes?.position)return;
      for(let parent=mesh;parent;parent=parent.parent)if(!parent.visible)return;
      if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox;if(!box||box.isEmpty())return;
      for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(new T.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld));
    });return points;
  }
  zoomReplayAction(position,target,snap=false){
    const T=this.T,composition=this.replayComposition,shot=this.sim.replayShot;
    if(!composition)return;
    const forward=target.clone().sub(position).normalize(),right=new T.Vector3().crossVectors(forward,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(right,forward).normalize();
    let subjects=composition.twoShips?Object.values(this.ships).map(ship=>({point:ship.position,radius:85})):[{point:this.ships[composition.focus].position,radius:85}];
    const closeAction=composition.twoShips&&this.ships.Enterprise.position.distanceTo(this.ships.Yorktown.position)<450&&composition.kind!=='establishing';
    if(closeAction){
      const hullPoints=Object.values(this.ships).flatMap(ship=>this.replayHullPoints(ship));
      if(hullPoints.length)subjects=hullPoints.map(point=>({point,radius:0}));
    }
    if(composition.kind==='component')subjects=[{point:target,radius:18}];
    if(composition.kind==='establishing'){
      subjects=Object.values(this.ships).map(ship=>({point:ship.position,radius:85}));

    }
    if(composition.kind==='destruction'){
      const debris=(this.effects||[]).filter(effect=>effect.kind==='debris');
      if(debris.length)subjects=debris.map(effect=>({point:effect.object.position,radius:65}));
    }
    const tan=Math.tan(this.framingFov*Math.PI/360);let desired=closeAction?3.4:2.4;
    for(const {point,radius} of subjects){
      const offset=point.clone().sub(position),depth=offset.dot(forward)-radius;
      if(depth<=1){desired=.25;break;}
      desired=Math.min(desired,depth*tan*this.framingAspect*(closeAction?.94:.86)/Math.max(.001,Math.abs(offset.dot(right))+radius),depth*tan*(closeAction?.92:.82)/Math.max(.001,Math.abs(offset.dot(up))+radius));
    }
    desired=Battle.clamp(desired,.25,closeAction?3.4:2.4);
    const current=composition.opticalZoom??1,dt=Math.max(0,shot.frameDt??1/60);
    // Widen promptly for departing action; tighten gradually to avoid pumping.
    const blend=1-Math.exp(-dt*(desired<current?4:closeAction?2:1.2));
    const next=snap?desired:Math.abs(desired-current)<.025?current:current+(desired-current)*blend;
    composition.opticalZoom=next;shot.zoom=next;
    if(Math.abs(this.camera.zoom-next)>1e-6){this.camera.zoom=next;this.camera.updateProjectionMatrix();}
  }
  keepReplayScreenDirection(position,target,nearMargin=this.sim.replayShot?.framing==='close'?100:140){
    if(this.replayComposition?.damageLocalDirection)return;
    if(this.replayComposition?.fixedPosition||!this.replayAxisSide)return;
    const offset=position.clone().sub(target),margin=offset.length()*.2,side=offset.dot(this.replayAxisSide);
    if(side<margin)offset.addScaledVector(this.replayAxisSide,margin-side);
    if(['phaser','torpedo','destruction','component','trailing'].includes(this.replayComposition?.kind)){position.copy(target).add(offset);return;}
    const length=offset.length();if(length<.001)return;
    const direction=offset.clone().multiplyScalar(1/length);
    // A subject behind a perspective camera reverses its projected screen side.
    // Keep both hull centers safely forward, even in a portrait of only one ship.
    const distance=Math.max(length,...['Enterprise','Yorktown'].map(name=>this.ships[name].position.clone().sub(target).dot(direction)+nearMargin));
    position.copy(target).addScaledVector(direction,distance);
  }
  trackReplayCamera(position,target,viewDt,snap=false){
    if(this.replayComposition?.damageLocalDirection){
      // Recorded movement is already interpolated. Keep the actual burn centered without chase lag.
      this.camera.position.copy(position);this.replayCameraTarget=target.clone();this.replayCameraOffset=position.clone().sub(target);return;
    }
    if(this.replayComposition?.fixedPosition){
      target.copy(this.replayComposition.fixedTarget);this.camera.position.copy(this.replayComposition.fixedPosition);
      this.replayCameraTarget=target.clone();this.replayCameraOffset=this.camera.position.clone().sub(target);return;
    }
    const offset=position.clone().sub(target),blend=1-Math.exp(-viewDt*4);
    if(snap||!this.replayCameraTarget){this.replayCameraTarget=target.clone();this.replayCameraOffset=offset;}
    else{this.replayCameraTarget.lerp(target,blend);this.replayCameraOffset.lerp(offset,blend);}
    target.copy(this.replayCameraTarget);this.camera.position.copy(target).add(this.replayCameraOffset);
  }
  event(event){
    const T=this.T;
    const live=this.liveCinemaRig&&!this.sim.replayShot;
    const critical=live&&event.type==='impact'&&event.ship==='Yorktown'&&event.weapon==='torpedo'&&
      event.hullDamage>0&&event.shieldDepleted&&(event.hullDamage>=10||this.sim.enemy.hull<35);
    const heavy=live&&event.type==='impact'&&event.ship==='Enterprise'&&event.hullDamage>0&&event.shieldDepleted;
    if(critical&&(!this.sim.result||this.sim.result==='victory')){
      const shots=this.sim.result?[[2,2.15],[6,3.4]]:[[2,3.25],[6,3.4],[0,3.5]];
      this.sequenceLiveCinema('critical-torpedo',8,shots,{subject:0});
    }else if(live&&!this.sim.result){
      if(event.type==='warp')this.sequenceLiveCinema('sector-arrival',6,[[0,3.8],[2,3.4],[1,1]]);
      if(event.type==='launch'&&event.from==='Enterprise'&&event.to==='Yorktown'){
        this.sequenceLiveCinema('torpedo',5,[[1,.45],[2,3.4]]);
      }
      if(event.type==='beam'&&[event.from,event.to].includes('Enterprise')&&[event.from,event.to].includes('Yorktown')){
        const {player,enemy}=this.sim;
        const side=arc=>arc==='port'||arc==='starboard';
        const incoming=event.from==='Yorktown';
        const playerArc=Battle.facing(player,enemy);
        if(incoming&&(player.shields?.[playerArc]??100)<=20){
          this.cueLiveCinema(2,'enemy-firing',1,4);
        }else if(Battle.distance(player,enemy)<=600&&(side(playerArc)||side(Battle.facing(enemy,player)))&&
            !(this.cinemaLiveCue?.kind==='evasive-broadside'&&this.cinemaLiveCue.until>this.sim.time)){
          this.cueLiveCinema(6,'broadside',3,4,{subject:event.from==='Yorktown'?1:0});
        }
      }
      if(heavy)this.sequenceLiveCinema('heavy-damage',7,[[2,.85],[1,1.65],[0,3.5]]);
      else if(event.type==='impact'&&(event.hullDamage>0||event.amount>0)){
        const broadsideHit=event.weapon==='phaser'&&['broadside','evasive-broadside'].includes(this.cinemaLiveCue?.kind)&&this.cinemaLiveCue.until>this.sim.time;
        if(!broadsideHit){
          if(event.hullDamage>0&&event.ship==='Yorktown')this.sequenceLiveCinema('hull-breach',4,[[2,3],[0,3.5]]);
          else this.cueLiveCinema(event.ship==='Yorktown'?2:0,event.hullDamage>0?'hull-breach':'shield-hit',event.hullDamage>0?3:2,4);
        }
      }
    }else if(event.type==='impact'&&(event.hullDamage>0||event.amount>0))this.startCinemaRackFocus(event.ship);
    if(event.type==='station-impact'||event.type==='station-collision'||event.type==='ship-collision'){this.burst(new T.Vector3(event.pos.x,event.pos.y,event.pos.z),0xffc486,30);}
    if(event.type==='station-collision'||event.type==='ship-collision')this.collisionDebris(event);
    if(event.type==='station-destroyed'){this.burst(this.station.position.clone(),0xffac55,180);}
    if(event.type==='warp'){
      this.updateTacticalPaths();
      if(event.from&&event.to)this.tacticalPaths.Enterprise.warps.push({time:this.sim.time||0,from:{...event.from},to:{...event.to}});
      // Move the viewscreen immediately to the destination instead of flying the camera across the gap.
      this.update(0,true);
      const points=[],q=this.ships.Enterprise.quaternion;
      for(let i=0;i<50;i++){
        const a=Math.random()*Math.PI*2,r=90+Math.random()*240,z=(Math.random()-.5)*700;
        const start=new T.Vector3(Math.cos(a)*r,Math.sin(a)*r,z).applyQuaternion(q);
        const end=new T.Vector3(Math.cos(a)*r,Math.sin(a)*r,z+120+Math.random()*250).applyQuaternion(q);
        points.push(...start.toArray(),...end.toArray());
      }
      const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
      const streaks=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0x9cddff,transparent:true,opacity:.8,depthWrite:false,blending:T.AdditiveBlending}));
      streaks.position.set(event.to.x,event.to.y,event.to.z);this.scene.add(streaks);this.effects.push({object:streaks,life:0,max:.8,kind:'warp'});
    }
    if(event.type==='beam'){
      for(const state of [this.sim.player,this.sim.enemy])if(state.name)this.syncWeaponShip(state);
      const {start:a,end:b}=this.weaponEndpoints(event.from,event.to,event.hit,event.missed);
      const g=new T.Group(),v=b.clone().sub(a),length=v.length();
      const enemyBeam=event.from==='Yorktown',beamColors=enemyBeam?[0xff4d24,0xffad64,0xfff7e8]:[0x103cff,0x2864ff,0x92b4ff];
      for(const [radius,color,opacity] of [[7,beamColors[0],.2],[2.4,beamColors[1],.8],[.8,beamColors[2],1]]){const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,length,8),new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending}));mesh.position.copy(a).addScaledVector(v,.5);mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());g.add(mesh);}
      this.scene.add(g);this.effects.push({object:g,life:0,max:event.duration||Battle.PHASER_DURATION,kind:'beam',from:event.from,to:event.to,hit:event.hit,missed:event.missed,baseLength:Math.max(.001,length)});
      // Broad launch flare and impact bloom frame the bright sustained beam.
      for(const [position,size] of (event.practice||event.missed?[[a,30]]:[[a,30],[b,50]])){
        const flare=new T.Sprite(new T.SpriteMaterial({map:this.glowMap(),color:enemyBeam?0xffa660:0x2864ff,transparent:true,opacity:1,depthWrite:false,blending:T.AdditiveBlending}));
        flare.position.copy(position);flare.scale.setScalar(size);this.scene.add(flare);this.effects.push({object:flare,life:0,max:.6,kind:'flash'});
      }
    }
    if(event.type==='impact'){
      if(this.sim.replayShot){
        this.replayReactions??=[];
        this.replayReactions.push({kind:'impact',focus:event.ship,event,key:'reaction-'+this.sim.time+'-'+event.ship,queuedAt:this.sim.replayShot.screenAt??0});
        if(this.replayReactions.length>3)this.replayReactions.shift();
      }
      const ship=this.ships[event.ship];if(event.ship==='Enterprise')this.shake=.7;
      const source=event.ship==='Enterprise'?this.sim.enemy:this.sim.player,pos=ship.position.clone(),v=new T.Vector3(source.x-pos.x,source.y-pos.y,source.z-pos.z).normalize();pos.addScaledVector(v,35);
      if(event.hit){ship.updateMatrixWorld(true);pos.copy(ship.userData.model.localToWorld(new T.Vector3(event.hit.point.x,event.hit.point.y,event.hit.point.z)));}
      if(this.mode==='cinematic'&&!this.sim.replayShot&&!this.sim.result&&!event.shieldDepleted&&!event.hullDamage){
        this.cinemaShieldFlash(ship,ship.userData.model.worldToLocal(pos.clone()));
      }
      if(event.hullDamage>0){if(event.hit)this.addImpactScar(ship,event.weapon,event.hit);else this.addHullScar(ship,event.weapon);}
      this.burst(pos,event.hullDamage>0?0xff793c:0x9bdfff,event.weapon==='phaser'?(event.hullDamage>0?65:40):(event.hullDamage>0?45:24));
      if(this.mode==='cinematic'&&(critical||heavy)){
        const port=ship.userData.nacelles.port;
        const origin=heavy&&port?.visible?port.getWorldPosition(new T.Vector3()):pos;
        if(heavy)this.burst(origin,0xffb76c,28);
        this.cinemaDamageSmoke(ship,ship.worldToLocal(origin.clone()));
      }
    }
    if(event.type==='nacelle-detached')this.detachNacelle(event.ship,event.side);
    if(event.type==='destroyed')this.breakApart(event.ship);
    if(event.type==='scan'){const o=new T.Mesh(new T.SphereGeometry(1,32,20),new T.MeshBasicMaterial({color:0x6de4e5,wireframe:true,transparent:true,opacity:.25,depthWrite:false}));o.position.copy(this.ships.Enterprise.position);this.scene.add(o);this.effects.push({object:o,life:0,max:2,kind:'scan'});}
  }
  cinemaShieldFlash(ship,contact){
    const T=this.T,saucer=new T.Vector3(0,.3,-1.12);
    const dir=contact.clone().sub(saucer);
    if(dir.lengthSq()<.001)dir.set(0,0,-1);
    const material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.FrontSide,blending:T.AdditiveBlending,
      uniforms:{age:{value:0},contactAxis:{value:dir.normalize()}},
      vertexShader:`varying vec3 shell; void main(){
        shell=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader:`uniform float age;uniform vec3 contactAxis;varying vec3 shell;
        void main(){
          float angle=acos(clamp(dot(normalize(shell),contactAxis),-1.,1.));
          float front=(angle-age*1.8)*10.;
          float wave=exp(-front*front);
          float bloom=exp(-angle*angle*8.)*exp(-age*5.);
          gl_FragColor=vec4(.27,.69,1.,(wave*.55+bloom*.8)*(1.-age));
        }`
    });
    const object=new T.Mesh(new T.SphereGeometry(1,32,20),material);
    const local=saucer.clone().lerp(contact,.3);
    this.scene.add(object);this.effects.push({kind:'cinema-shield',object,ship,local,life:0,max:1.35});
  }
  cinemaDamageSmoke(ship,local){
    const T=this.T;
    for(let i=0;i<5;i++){
      const material=new T.SpriteMaterial({map:this.glowMap(),color:0x676875,transparent:true,depthWrite:false,opacity:0});
      const object=new T.Sprite(material);this.scene.add(object);
      this.effects.push({kind:'cinema-smoke',ship,local,object,life:0,max:5.4,delay:i*.55});
    }
  }
  addHullScar(ship,weapon){
    const T=this.T,u=ship.userData,index=u.scars.length;
    // Conform scorch geometry to the saucer surface so it stays attached in every attitude.
    const a=index*2.399963+Math.random()*.5,r=.23+Math.random()*.18;
    const cx=Math.cos(a)*r,cz=Math.sin(a)*r;
    const attacker=ship.name==='Enterprise'?this.ships.Yorktown:this.ships.Enterprise;
    ship.updateMatrixWorld(true);
    const source=ship.worldToLocal(attacker.getWorldPosition(new T.Vector3()));
    const top=source.y>=0;
    const profile=top?[[0,.19],[.15,.19],[.29,.16],[.49,.12],[.64,.09],[.69,.075]]:[[0,-.09],[.15,-.09],[.36,-.05],[.57,-.02],[.68,.015],[.69,.04]];
    const surface=(x,z)=>{
      const radius=Math.hypot(x,z);
      for(let i=1;i<profile.length;i++)if(radius<=profile[i][0]){
        const [a,y]=profile[i-1],[b,v]=profile[i];return y+(v-y)*(radius-a)/(b-a)+(top?.002:-.002);
      }
      return top?.077:.038;
    };
    const point=u.model.worldToLocal(u.saucer.localToWorld(new T.Vector3(cx,surface(cx,cz),cz)));
    this.addImpactScar(ship,weapon,{point,normal:{x:0,y:top?1:-1,z:0}});
  }
  disposeScar(scar){scar.parent?.remove(scar);scar.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
  cloneHullMaterial(material){
    const clone=material.clone();
    if(material.userData.hdDetailPatch){clone.onBeforeCompile=material.onBeforeCompile;clone.customProgramCacheKey=material.customProgramCacheKey;}
    return clone;
  }
  syncWeaponShip(state){
    const ship=state.name==='K7'?this.station:this.ships[state.name];ship.position.set(state.x,state.y,state.z);
    if(state.name==='K7'){this.updateStationRotation();ship.updateMatrixWorld(true);return ship;}
    if(state.name==='Enterprise'&&this.sim.result==='victory'&&this.victoryCoast)ship.position.addScaledVector(this.victoryCoast.velocity,this.victoryCoast.elapsed);
    const pose=this.sim.replayShot&&this.sim.replayPoses?.[state.name]||state;
    ship.rotation.set((pose.pitch||0)*Math.PI/180,-(pose.heading||0)*Math.PI/180,pose.bank||0,'YXZ');this.syncNacelles(ship,state);ship.updateMatrixWorld(true);return ship;
  }
  traceHull(ship,origin,aim,{camera=false}={}){
    const T=this.T;let nearest=null;
    ship.updateMatrixWorld(true);
    ship.userData.model.traverse(mesh=>{
      if(!(mesh instanceof T.Mesh)||mesh.userData.scorch||mesh.material?.transparent&&mesh.material.opacity===0||!mesh.geometry?.attributes?.position)return;
      for(let parent=mesh;parent;parent=parent.parent)if(!parent.visible)return;
      if(camera&&[].concat(mesh.material).every(material=>material.transparent))return;
      const start=mesh.worldToLocal(origin.clone()),end=mesh.worldToLocal(aim.clone()),d=end.sub(start);
      if(camera){
        if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox;let near=0,far=1;
        for(const axis of ['x','y','z']){
          if(Math.abs(d[axis])<1e-10){if(start[axis]<box.min[axis]||start[axis]>box.max[axis])return;}
          else{const a=(box.min[axis]-start[axis])/d[axis],b=(box.max[axis]-start[axis])/d[axis];near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));if(near>far)return;}
        }
      }
      const positions=mesh.geometry.attributes.position.array,indices=mesh.geometry.index?.array,count=indices?indices.length:positions.length/3;
      for(let i=0;i<count;i+=3){
        const ai=(indices?indices[i]:i)*3,bi=(indices?indices[i+1]:i+1)*3,ci=(indices?indices[i+2]:i+2)*3;
        const ax=positions[ai],ay=positions[ai+1],az=positions[ai+2];
        const ux=positions[bi]-ax,uy=positions[bi+1]-ay,uz=positions[bi+2]-az,vx=positions[ci]-ax,vy=positions[ci+1]-ay,vz=positions[ci+2]-az;
        const px=d.y*vz-d.z*vy,py=d.z*vx-d.x*vz,pz=d.x*vy-d.y*vx,det=ux*px+uy*py+uz*pz;
        if(Math.abs(det)<1e-10)continue;
        const tx=start.x-ax,ty=start.y-ay,tz=start.z-az,u=(tx*px+ty*py+tz*pz)/det;if(u<0||u>1)continue;
        const qx=ty*uz-tz*uy,qy=tz*ux-tx*uz,qz=tx*uy-ty*ux,v=(d.x*qx+d.y*qy+d.z*qz)/det;if(v<0||u+v>1)continue;
        const t=(vx*qx+vy*qy+vz*qz)/det;if(t<0||t>1.05||nearest&&t>=nearest.t)continue;
        const point=new T.Vector3(start.x+d.x*t,start.y+d.y*t,start.z+d.z*t).applyMatrix4(mesh.matrixWorld);
        const a=new T.Vector3(ax,ay,az).applyMatrix4(mesh.matrixWorld),b=new T.Vector3(positions[bi],positions[bi+1],positions[bi+2]).applyMatrix4(mesh.matrixWorld),c=new T.Vector3(positions[ci],positions[ci+1],positions[ci+2]).applyMatrix4(mesh.matrixWorld);
        const normal=b.sub(a).cross(c.sub(a)).normalize();if(normal.dot(origin.clone().sub(point))<0)normal.multiplyScalar(-1);
        nearest={t,point,normal,mesh};
      }
    });return nearest;
  }
  addPhaserEmitters(ship){
    const T=this.T,u=ship.userData,model=u.model;
    if(u.phaserEmitters)return;
    const hull=[].concat(u.engineeringHull?.material||[]).find(material=>material.map);
    const material=new T.MeshStandardMaterial({color:hull?.color.clone()||0xbbc6bf,metalness:hull?.metalness??.4,roughness:hull?.roughness??.55,map:hull?.map||null});
    const forward=this.phaserEmitter({ship}),aft=this.phaserEmitter({aft:true,ship});
    u.phaserEmitters=[];
    for(const [name,point,parent,offset] of [['Forward',forward,u.saucer,.012],['Aft',aft,u.engineeringHull,-.007]]){
      const nub=new T.Mesh(new T.SphereGeometry(.012,16,12),material);
      nub.name=name+' phaser emitter';nub.userData.phaserEmitter=name.toLowerCase();
      nub.position.copy(point);nub.position.y+=offset;
      model.add(nub);ship.updateMatrixWorld(true);if(parent)parent.attach(nub);
      u.phaserEmitters.push(nub);
    }
    // The aft beam starts just above the exposed tip of its new mount.
    u.aftPhaserEmitter=aft.clone();u.aftPhaserEmitter.y+=.007;
  }
  phaserEmitter({aft=false,ship}={}){
    const T=this.T;if(!aft)return new T.Vector3(0,.265,-1.65);
    const u=ship?.userData;if(u?.aftPhaserEmitter)return u.aftPhaserEmitter.clone();
    const hull=u?.engineeringHull,model=u?.model;if(!hull||!model)return new T.Vector3(0,.14,.32);
    ship.updateMatrixWorld(true);if(!hull.geometry.boundingBox)hull.geometry.computeBoundingBox();
    const box=hull.geometry.boundingBox,matrix=model.matrixWorld.clone().invert().multiply(hull.matrixWorld),points=[];
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(new T.Vector3(x,y,z).applyMatrix4(matrix));
    const zMin=Math.min(...points.map(p=>p.z)),zMax=Math.max(...points.map(p=>p.z)),yMin=Math.min(...points.map(p=>p.y)),yMax=Math.max(...points.map(p=>p.y)),aftZ=zMax-(zMax-zMin)*.15;
    const top=model.localToWorld(new T.Vector3(0,yMax+.3,aftZ)),bottom=model.localToWorld(new T.Vector3(0,yMin-.3,aftZ)),contact=this.traceHull(ship,top,bottom,{camera:true});
    const emitter=contact?model.worldToLocal(contact.point.clone()):new T.Vector3(0,yMax,aftZ);emitter.y+=.002;
    u.aftPhaserEmitter=emitter;return emitter.clone();
  }
  resolveWeaponHit(shooter,target,aim,weapon='phaser',projectilePosition=null,projectileEnd=null){
    const T=this.T,from=this.syncWeaponShip(shooter),to=this.syncWeaponShip(target),model=to.userData.model;
    const aft=!(this.sim.freeFlight&&target.name==='K7'&&projectileEnd)&&Battle.angle(shooter,target)>90;
    const emitter=this.phaserEmitter({aft,ship:from});
    const r=Battle.distance(shooter,target)||1,forward={x:(target.x-shooter.x)/r,y:(target.y-shooter.y)/r,z:(target.z-shooter.z)/r};
    const origin=projectilePosition?new T.Vector3(projectilePosition.x,projectilePosition.y,projectilePosition.z):weapon==='torpedo'?from.position.clone().add(new T.Vector3(forward.x,forward.y,forward.z).multiplyScalar(30)):from.userData.model.localToWorld(emitter.clone());
    if(target.name==='K7'){
      const endpoint=projectileEnd?new T.Vector3(projectileEnd.x,projectileEnd.y,projectileEnd.z):to.position.clone();
      const result=this.traceHull(to,origin,endpoint,{camera:!!projectileEnd&&this.sim.freeFlight});if(!result)return;
      const plain=v=>({x:v.x,y:v.y,z:v.z});return {emitter:plain(emitter),point:plain(model.worldToLocal(result.point.clone())),normal:plain(result.normal.clone().transformDirection(model.matrixWorld.clone().invert())),worldPoint:plain(result.point),component:'hull'};
    }
    const localSource=model.worldToLocal(origin.clone()),side=localSource.x<0?-1:1;
    const anchors={hull:[0,.3,-1.12],bridge:[0,.55,-1.12],engines:[0,.375,-.445],mainEngines:[side*.56,.53,.1+(to.userData.nacelleAftOffset||0)],reactor:[0,.02,-.02],shields:[0,.1,-.58+(to.userData.nacelleAftOffset||0)],weapons:[side*.4,.32,-1.3],sensors:[0,.15,-1.12]};
    const previewPylon=this.sim.previewNacelleBreakoff&&shooter===this.sim.enemy&&target===this.sim.player&&!this.sim.freeFlight;
    const hunterPylon=aim==='mainEngines'&&this.sim.enemyPersonality==='hunter'&&shooter===this.sim.enemy&&target===this.sim.player&&this.sim.enemyHasContact(true)?this.sim.enemyMind.warpEngineSide:null;
    const pylonSide=previewPylon?(this.sim.previewAttackArc||(side<0?'port':'starboard')):hunterPylon;
    const pylon=pylonSide?to.userData.breakupParts.find(part=>part.userData.pylonSide===pylonSide):null;
    const selected=pylon?pylon.position.toArray():anchors[aim]||anchors.hull,endpoint=model.localToWorld(new T.Vector3(...selected));
    const result=projectileEnd?this.traceHull(to,origin,new T.Vector3(projectileEnd.x,projectileEnd.y,projectileEnd.z)):this.traceHull(to,origin,endpoint)||this.traceHull(to,origin,model.localToWorld(new T.Vector3(...anchors.hull)));
    if(!result)return undefined;
    const point=model.worldToLocal(result.point.clone()),normal=result.normal.clone().transformDirection(model.matrixWorld.clone().invert());
    let component=null,best=Infinity;
    for(const [key,anchor] of Object.entries(anchors))if(key!=='hull'){
      const score=point.distanceTo(new T.Vector3(...anchor));if(score<best){best=score;component=key;}
    }
    const plain=v=>({x:v.x,y:v.y,z:v.z});return {emitter:plain(emitter),point:plain(point),normal:plain(normal),worldPoint:plain(result.point),component:result.mesh?.userData.pylonSide?'mainEngines':component,...(result.mesh?.userData.pylonSide?{pylonSide:result.mesh.userData.pylonSide}:{})};
  }
  weaponEndpoints(fromName,toName,hit,missed=false){
    const T=this.T,from=this.ships[fromName],to=toName==='K7'?this.station:this.ships[toName];
    if(missed||this.sim.freeFlight&&!hit){
      from.updateMatrixWorld(true);
      const state=fromName==='Enterprise'?this.sim.player:this.sim.enemy,target=toName==='Enterprise'?this.sim.player:this.sim.enemy;
      const aft=!this.sim.freeFlight&&(fromName==='Yorktown'||this.sim.turn?.maneuver==='close')&&Battle.angle(state,target)>90;
      const start=from.userData.model.localToWorld(this.phaserEmitter({aft,ship:from})),d=Battle.direction(state);
      return {start,end:start.clone().add(new T.Vector3(d.x,d.y,d.z).multiplyScalar(aft?-1500:1500))};
    }
    from.updateMatrixWorld(true);to.updateMatrixWorld(true);
    const aft=hit?.emitter&&Math.abs(hit.emitter.x)<.001&&hit.emitter.z>-.4;
    const emitter=aft?this.phaserEmitter({aft:true,ship:from}):hit?.emitter||this.phaserEmitter(),point=hit?.point||{x:0,y:.3,z:-1.12};
    return {start:from.userData.model.localToWorld(new T.Vector3(emitter.x,emitter.y,emitter.z)),end:to.userData.model.localToWorld(new T.Vector3(point.x,point.y,point.z))};
  }
  damageScorchMask(variant){
    this.scorchMasks??=new Map();variant&=15;if(this.scorchMasks.has(variant))return this.scorchMasks.get(variant);
    const T=this.T,width=64,data=new Uint8Array(width*width*4);let seed=variant+1701;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const phases=Array.from({length:4},()=>random()*Math.PI*2);
    for(let y=0;y<width;y++)for(let x=0;x<width;x++){
      const u=(x+.5)/width*2-1,v=(y+.5)/width*2-1,radius=Math.hypot(u,v),angle=Math.atan2(v,u);
      const edge=.75+.10*Math.sin(angle*3+phases[0])+.07*Math.sin(angle*5+phases[1])+.045*Math.sin(angle*9+phases[2])+.03*Math.sin(angle*13+phases[3]);
      const alpha=Math.max(0,Math.min(1,(edge-radius)/.035+.5)),i=(y*width+x)*4;
      data[i]=Math.round(Math.max(0,Math.min(1,radius/edge))*255);data[i+1]=Math.round(alpha*alpha*(3-2*alpha)*255);data[i+2]=data[i+1];data[i+3]=255;
    }
    const texture=new T.DataTexture(data,width,width);texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
    this.scorchMasks.set(variant,texture);return texture;
  }
  addImpactScar(ship,weapon,hit){
    const T=this.T,model=ship.userData.model,center=new T.Vector3(hit.point.x,hit.point.y,hit.point.z),size=(weapon==='torpedo'?.12:.065)*(ship===this.station?180:1);
    ship.updateMatrixWorld(true);
    const toModel=model.matrixWorld.clone().invert(),triangles=[];
    let owner=null,nearest=Infinity;
    // Work on real hull facets, not a plane facing the incoming weapon. Keep
    // the mark on its physical breakup piece so it travels with the wreckage.
    model.traverse(mesh=>{
      if(!(mesh instanceof T.Mesh)||mesh.userData.scorch||!mesh.geometry?.attributes?.position)return;
      for(let parent=mesh;parent;parent=parent.parent)if(!parent.visible)return;
      const materials=[].concat(mesh.material);
      // HD hull maps include lit windows; that does not make the hull a lamp.
      if(materials.every(m=>m.transparent||m.emissive?.getHex()>0&&!m.emissiveMap))return;
      let part=mesh;
      while(part.parent&&part.parent!==model&&!ship.userData.breakupParts.includes(part))part=part.parent;
      const matrix=toModel.clone().multiply(mesh.matrixWorld),positions=mesh.geometry.attributes.position,indices=mesh.geometry.index;
      const count=indices?indices.count:positions.count;
      for(let i=0;i<count;i+=3){
        const vertices=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(positions,indices?indices.getX(i+j):i+j).applyMatrix4(matrix));
        // Ignore distant facets before the more expensive clipping work.
        const reach=size*1.7;
        if(['x','y','z'].some(axis=>Math.min(...vertices.map(v=>v[axis]))>center[axis]+reach||Math.max(...vertices.map(v=>v[axis]))<center[axis]-reach))continue;
        const [a,b,c]=vertices,ab=b.clone().sub(a),ac=c.clone().sub(a),n=ab.clone().cross(ac).normalize();
        const projected=center.clone().addScaledVector(n,-center.clone().sub(a).dot(n));
        const inside=n.lengthSq()>0&&vertices.every((v,j)=>vertices[(j+1)%3].clone().sub(v).cross(projected.clone().sub(v)).dot(n)>=-1e-10);
        const distance=inside?projected.distanceToSquared(center):Math.min(...vertices.map((v,j)=>{
          const edge=vertices[(j+1)%3].clone().sub(v),t=Math.max(0,Math.min(1,center.clone().sub(v).dot(edge)/(edge.lengthSq()||1)));
          return v.clone().addScaledVector(edge,t).distanceToSquared(center);
        }));
        if(distance<nearest){nearest=distance;owner=part;}
        triangles.push({part,vertices});
      }
    });
    if(!owner)return;
    const scar=new T.Group(),modelToPart=owner.matrixWorld.clone().invert().multiply(model.matrixWorld);
    scar.position.copy(center.clone().applyMatrix4(modelToPart));
    scar.userData.scorch=true;
    this.scorchMarkSerial=(this.scorchMarkSerial||0)+1;
    let seed=(Math.imul(Math.round(center.x*100000),73856093)^Math.imul(Math.round(center.y*100000),19349663)^Math.imul(Math.round(center.z*100000),83492791)^Math.imul(this.scorchMarkSerial,2654435761))>>>0;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;},variant=seed&15,mask=this.damageScorchMask(variant);
    const rotation=random()*Math.PI*2,cos=Math.cos(rotation),sin=Math.sin(rotation),stretchX=.85+random()*.3,stretchY=.8+random()*.3;
    const hitNormal=new T.Vector3(hit.normal?.x||0,hit.normal?.y||0,hit.normal?.z||0);if(hitNormal.lengthSq()<1e-8)hitNormal.set(0,1,0);hitNormal.normalize();
    const tangent=new T.Vector3().crossVectors(hitNormal,Math.abs(hitNormal.y)>.9?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize(),bitangent=new T.Vector3().crossVectors(hitNormal,tangent).normalize();
    scar.userData.maskVariant=variant;
    // A conservative clipping envelope wraps the existing triangles. Cached masks
    // give each burn an irregular edge across curved surfaces and thin pieces,
    // without extending a floating decal beyond their silhouette.
    const planes=[];
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
      if(!x&&!y&&!z)continue;
      const normal=new T.Vector3(x,y,z).normalize(),roughness=1.15;
      planes.push({normal,roughness});
    }
    for(const [layer,[scale,opacity,color]] of [[1.45,.65,0x170c09],[1.28,.95,0xff2108],[1,.995,0x010101]].entries()){
      const vertices=[],scarPoints=[],uvs=[];
      for(const triangle of triangles){
        if(triangle.part!==owner)continue;
        let polygon=triangle.vertices;
        for(const {normal,roughness} of planes){
          const clipped=[],limit=size*scale*roughness;
          for(let i=0;i<polygon.length;i++){
            const a=polygon[i],b=polygon[(i+1)%polygon.length],da=normal.dot(a.clone().sub(center))-limit,db=normal.dot(b.clone().sub(center))-limit;
            if(da<=0)clipped.push(a);
            if((da<=0)!==(db<=0))clipped.push(a.clone().lerp(b,da/(da-db)));
          }
          polygon=clipped;if(polygon.length<3)break;
        }
        if(polygon.length<3)continue;
        const [a,b,c]=triangle.vertices,normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        const point=p=>p.clone().addScaledVector(normal,.0006+layer*.0002).applyMatrix4(modelToPart).sub(scar.position).toArray();
        for(let i=1;i<polygon.length-1;i++)for(const vertex of [polygon[0],polygon[i],polygon[i+1]]){
          const offset=vertex.clone().sub(center),u=offset.dot(tangent)/(size*scale),v=offset.dot(bitangent)/(size*scale);
          vertices.push(...point(vertex));scarPoints.push(...offset.clone().multiplyScalar(1/size).toArray());uvs.push(.5+(u*cos-v*sin)/stretchX*.5,.5+(u*sin+v*cos)/stretchY*.5);
        }
      }
      if(!vertices.length)continue;
      const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
      const options={transparent:true,opacity,side:T.DoubleSide,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2};
      let material;
      if(layer===1){
        geometry.setAttribute('scarPoint',new T.Float32BufferAttribute(scarPoints,3));
        material=new T.ShaderMaterial({...options,
          uniforms:{emberTime:{value:this.clock||0},scorchMask:{value:mask},wreckOpacity:{value:1}},
          vertexShader:`attribute vec3 scarPoint;varying vec3 vScarPoint;varying vec2 vScorchUv;
            void main(){vScarPoint=scarPoint;vScorchUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader:`uniform float emberTime;uniform sampler2D scorchMask;uniform float wreckOpacity;varying vec3 vScarPoint;varying vec2 vScorchUv;
            float grain(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
            void main(){
              vec2 mask=texture2D(scorchMask,vScorchUv).rg;if(mask.g<.02)discard;
              float fade=mask.g*(1.-smoothstep(.90,1.,mask.r));
              float cluster=grain(floor(vScarPoint*12.)),spark=grain(floor(vScarPoint*42.));
              float flicker=.65+.35*sin(emberTime*(3.+cluster*4.)+cluster*60.);
              float ember=smoothstep(.58,.94,spark)*smoothstep(.18,.55,cluster)*flicker;
              vec3 red=mix(vec3(.85,.008,.001),vec3(1.,.24,.012),ember);
              gl_FragColor=vec4(red,fade*(.3+.65*ember)*wreckOpacity);
            }`
        });
        material.userData.damageEmbers=true;
      }else material=new T.MeshBasicMaterial({color,alphaMap:mask,alphaTest:.02,...options});
      const mark=new T.Mesh(geometry,material);mark.userData.scorch=true;scar.add(mark);
    }
    if(!scar.children.length)return;
    owner.add(scar);ship.userData.scars.push(scar);if(ship.userData.scars.length>80)this.disposeScar(ship.userData.scars.shift());return scar;
  }
  syncNacelles(ship,state){
    for(const [side,nacelle] of Object.entries(ship.userData.nacelles||{})){
      const attached=!state.detachedNacelles?.[side];nacelle.visible=attached;
      const pylon=ship.userData.breakupParts.find(part=>part.userData.pylonSide===side);if(pylon)pylon.visible=attached;
      if(!attached)this.scarNacelleMount(ship,side);
      else if(ship.userData.mountScars?.[side]){const scar=ship.userData.mountScars[side];this.disposeScar(scar);ship.userData.scars=ship.userData.scars.filter(item=>item!==scar);delete ship.userData.mountScars[side];}
    }
  }
  scarNacelleMount(ship,side){
    const T=this.T,u=ship.userData;u.mountScars??={};if(u.mountScars[side]?.parent)return;
    const pylon=u.breakupParts.find(part=>part.userData.pylonSide===side),base=pylon?.userData.attachmentPoint;if(!base)return;
    const direction=new T.Vector3(side==='port'?-.475:.475,.46,.22).normalize(),anchor=new T.Vector3(base.x,base.y,base.z);
    const origin=u.model.localToWorld(anchor.clone().addScaledVector(direction,.35)),aim=u.model.localToWorld(anchor.clone()),contact=this.traceHull(ship,origin,aim);
    const point=contact?u.model.worldToLocal(contact.point.clone()):anchor;
    const normal=contact?contact.normal.clone().transformDirection(u.model.matrixWorld.clone().invert()):direction;
    const scar=this.addImpactScar(ship,'torpedo',{point,normal});if(scar){scar.userData.mountSide=side;u.mountScars[side]=scar;}
  }
  detachNacelle(name,side){
    const T=this.T,ship=this.ships[name],u=ship.userData,part=u.nacelles?.[side];
    if(!part||u.detachedVisuals.has(side))return;
    const state=name==='Enterprise'?this.sim.player:this.sim.enemy;
    if(state.name)this.syncWeaponShip(state);ship.updateMatrixWorld(true);u.detachedVisuals.add(side);
    const piece=part.clone(true);piece.visible=true;
    piece.position.copy(part.getWorldPosition(new T.Vector3()));part.getWorldQuaternion(piece.quaternion);piece.scale.copy(part.getWorldScale(new T.Vector3()));
    const pylon=u.breakupParts.find(candidate=>candidate.userData.pylonSide===side);
    if(pylon){
      const support=pylon.clone(true);support.visible=true;piece.updateMatrixWorld(true);
      const local=piece.matrixWorld.clone().invert().multiply(pylon.matrixWorld);
      local.decompose(support.position,support.quaternion,support.scale);piece.add(support);pylon.visible=false;
    }
    piece.traverse(mesh=>{if(mesh.geometry)mesh.geometry=new T.BufferGeometry().copy(mesh.geometry);if(mesh.material)mesh.material=Array.isArray(mesh.material)?mesh.material.map(m=>this.cloneHullMaterial(m)):this.cloneHullMaterial(mesh.material);});
    part.visible=false;
    const sign=side==='port'?-1:1,forward=Battle.direction(state),outward=new T.Vector3(sign*14,-5,3).applyQuaternion(ship.quaternion);
    const velocity=new T.Vector3(forward.x,forward.y,forward.z).multiplyScalar(state.speed||0).add(outward);
    this.scene.add(piece);this.effects.push({object:piece,kind:'nacelle-debris',ship:name,side,life:0,max:30,velocity,spin:new T.Vector3(.12,sign*.16,sign*.22)});
    this.burst(piece.position,0xff793c,35);
  }
  breakApart(name){
    this.destroyedShips??=new Set();if(this.destroyedShips.has(name))return;this.destroyedShips.add(name);
    const T=this.T,ship=this.ships[name],state=name==='Enterprise'?this.sim.player:this.sim.enemy;
    if(state.name)this.syncWeaponShip(state);ship.updateMatrixWorld(true);ship.visible=false;this.destructionFocus=name;this.shake=1.1;
    // Space supplies no drag: every piece inherits the full signed velocity
    // at destruction, with its breakup impulse added rather than substituted.
    const origin=ship.position.clone(),forward=Battle.direction(state),drift=new T.Vector3(forward.x,forward.y,forward.z).multiplyScalar(state.speed||0);
    let seed=name==='Enterprise'?7123:1947;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const register=(object,velocity,spin)=>{this.scene.add(object);this.effects.push({object,kind:'debris',life:0,max:8,velocity,spin});};
    for(const part of ship.userData.breakupParts){
      if(!part.visible)continue;
      const piece=part.clone(true);piece.position.copy(part.getWorldPosition(new T.Vector3()));part.getWorldQuaternion(piece.quaternion);piece.scale.copy(part.getWorldScale(new T.Vector3()));
      piece.traverse(mesh=>{if(mesh.geometry)mesh.geometry=new T.BufferGeometry().copy(mesh.geometry);if(mesh.material){mesh.material=Array.isArray(mesh.material)?mesh.material.map(m=>this.cloneHullMaterial(m)):this.cloneHullMaterial(mesh.material);for(const material of [].concat(mesh.material)){material.color?.multiplyScalar(.7);material.emissive?.setRGB(.6,.09,.005);}}});
      const outward=piece.position.clone().sub(origin);if(outward.length()<1)outward.set(random()-.5,random()-.5,random()-.5);
      register(piece,outward.normalize().multiplyScalar(12+random()*16).add(drift),new T.Vector3(random()-.5,random()-.5,random()-.5).multiplyScalar(1.1));
    }
    for(let i=0;i<18;i++){
      const shard=new T.Mesh(new T.BoxGeometry(3+random()*6,1+random()*3,3+random()*8),new T.MeshStandardMaterial({color:0x42464a,roughness:.85,emissive:0x8b2507}));
      shard.position.copy(origin).add(new T.Vector3(random()-.5,random()-.5,random()-.5).multiplyScalar(45));
      register(shard,new T.Vector3(random()-.5,random()-.5,random()-.5).normalize().multiplyScalar(18+random()*22).add(drift),new T.Vector3(random()-.5,random()-.5,random()-.5).multiplyScalar(3));
    }
    this.burst(origin,0xffa14c,180);
    const object=new T.Group();this.scene.add(object);
    const centers=[.2,.45,.7,1.0].map(at=>({at,position:origin.clone().addScaledVector(drift,at).add(new T.Vector3(random()-.5,random()-.5,random()-.5).multiplyScalar(85))}));
    this.effects.push({object,kind:'detonations',life:0,max:Battle.DESTRUCTION_DURATION,centers});
  }
  collisionDebris(event){
    const T=this.T,now=this.clock||0,key=event.type+':'+(event.ship||'Enterprise');
    this.collisionDebrisTimes??=new Map();
    if(now-(this.collisionDebrisTimes.get(key)??-Infinity)<.3)return;
    this.collisionDebrisTimes.set(key,now);
    const count=Math.min(event.type==='ship-collision'?12:8,80-this.effects.filter(effect=>effect.kind==='collision-debris').length);
    const origin=new T.Vector3(event.pos.x,event.pos.y,event.pos.z),state=event.ship===this.sim?.enemy?.name?this.sim.enemy:this.sim?.player;
    const forward=Battle.direction({heading:state?.heading||0,pitch:state?.pitch||0}),drift=new T.Vector3(forward.x,forward.y,forward.z).multiplyScalar((state?.speed||0)*.25);
    let seed=(Math.round(origin.x*17+origin.y*31+origin.z*47)^0x4b719)>>>0;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<count;i++){
      const size=2+random()*4,direction=new T.Vector3(random()-.5,random()-.5,random()-.5).normalize();
      const shard=new T.Mesh(new T.BoxGeometry(size,.5+random(),size*(.7+random())),new T.MeshStandardMaterial({color:[0xb8c1bc,0x647079,0x333a40][i%3],metalness:.5,roughness:.7,emissive:i<3?0x8b2507:0x000000,transparent:true,opacity:1}));
      shard.name='Collision hull fragment';shard.position.copy(origin).addScaledVector(direction,2+random()*6);shard.rotation.set(random()*Math.PI,random()*Math.PI,random()*Math.PI);
      this.scene.add(shard);this.effects.push({object:shard,kind:'collision-debris',life:0,max:2.5+random()*1.5,velocity:direction.multiplyScalar(12+random()*20).add(drift),spin:new T.Vector3(random()-.5,random()-.5,random()-.5).multiplyScalar(5)});
    }
  }
  advanceDebris(effect,dt){
    effect.object.position.addScaledVector(effect.velocity,dt);effect.object.rotation.x+=effect.spin.x*dt;effect.object.rotation.y+=effect.spin.y*dt;effect.object.rotation.z+=effect.spin.z*dt;
    effect.object.traverse(mesh=>{for(const material of [].concat(mesh.material||[])){material.emissive?.multiplyScalar(Math.exp(-dt*2));if(material.uniforms?.emberTime)material.uniforms.emberTime.value+=dt;}});
    if(effect.kind==='collision-debris')effect.object.material.opacity=Battle.clamp((effect.max-effect.life)/.7,0,1);
  }
  burst(position,color,count){
    const T=this.T,positions=new Float32Array(count*3),velocity=[];for(let i=0;i<count;i++)velocity.push(new T.Vector3((Math.random()-.5)*100,(Math.random()-.5)*100,(Math.random()-.5)*100));
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3));const points=new T.Points(geo,new T.PointsMaterial({map:this.glowMap(),color,size:9,transparent:true,opacity:1,depthWrite:false,blending:T.AdditiveBlending}));points.position.copy(position);this.scene.add(points);this.effects.push({object:points,velocity,life:0,max:1.4,kind:'burst'});
    const flash=new T.Sprite(new T.SpriteMaterial({map:this.glowMap(),color,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));flash.position.copy(position);flash.scale.setScalar(count>50?140:45);this.scene.add(flash);this.effects.push({object:flash,life:0,max:.65,kind:'flash'});
  }
  glowMap(){if(this.glow)return this.glow;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#fff');g.addColorStop(.1,'#fff');g.addColorStop(.25,'#ffffff90');g.addColorStop(1,'#ffffff00');x.fillStyle=g;x.fillRect(0,0,64,64);return this.glow=this.texture(c);}
  cinemaTorpedoGlow(){
    if(this.cinemaTorpedoMap)return this.cinemaTorpedoMap;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const context=canvas.getContext('2d'),glow=context.createRadialGradient(32,32,0,32,32,32);
    for(const [stop,color] of [[0,'#fff'],[.19,'#fff'],[.38,'#ff3c28'],[.7,'#ed181788'],[1,'#bd141400']])glow.addColorStop(stop,color);
    context.fillStyle=glow;context.fillRect(0,0,64,64);
    return this.cinemaTorpedoMap=this.texture(canvas);
  }
  disposeEffect(effect){this.scene.remove(effect.object);effect.object.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of [].concat(o.material))m.dispose();}});}
  fadeStation(station,opacity){
    station.visible=opacity>0;
    const materials=station.userData.fadingMaterials;
    if(!station.visible||opacity===1&&!materials)return;
    const apply=(material,original)=>{
      const transparent=opacity<1||original.transparent;
      if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true;}
      material.depthWrite=opacity===1&&original.depthWrite;
      material.opacity=original.opacity*opacity;
      if(material.uniforms?.wreckOpacity)material.uniforms.wreckOpacity.value=opacity;
    };
    if(opacity===1){
      for(const [material,original] of materials)apply(material,original);
      station.userData.fadingMaterials=null;
      return;
    }
    const fading=station.userData.fadingMaterials??=new Map();
    station.traverse(part=>{
      if(!part.material)return;
      for(const material of [].concat(part.material)){
        if(!fading.has(material))fading.set(material,{opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite});
      }
    });
    for(const [material,original] of fading)apply(material,original);
  }
  updateStationDamage(){
    const station=this.station,state=this.sim.station;if(!station?.userData.model||!state)return;
    const opacity=Battle.stationWreckOpacity(state,this.sim.time);
    station.visible=opacity>0;
    if(!station.visible)return;
    const u=station.userData,marks=state.damage||[];
    // Rebuild new damage marks on the intact hull before moving their pieces.
    for(const {part,position,rotation} of u.breakupMotion){
      part.position.copy(position);part.rotation.copy(rotation);
    }
    if(u.damageState!==state&&(!marks.length||u.damageCount>marks.length)||u.damageCount>marks.length){for(const scar of u.scars)this.disposeScar(scar);u.scars=[];u.damageCount=0;}
    u.damageState=state;
    for(const mark of marks.slice(u.damageCount)){
      let hit=mark.hit;
      if(!hit&&mark.pos){const point=new this.T.Vector3(mark.pos.x,mark.pos.y,mark.pos.z),out=point.clone().sub(station.position).normalize(),contact=this.traceHull(station,point.clone().addScaledVector(out,500),station.position.clone());if(contact){const model=u.model;hit={point:model.worldToLocal(contact.point.clone()),normal:contact.normal.clone().transformDirection(model.matrixWorld.clone().invert())};}}
      if(hit)this.addImpactScar(station,mark.weapon,hit);
    }
    u.damageCount=marks.length;
    for(const scar of u.scars)for(const layer of scar.children)if(layer.material?.uniforms?.emberTime)layer.material.uniforms.emberTime.value=this.clock;
    if(state.destroyed){
      // The final hit time is recorded in replays, so seeking gives the same wreck pose.
      const time=this.sim.time||0,elapsed=Math.max(0,time-(state.lastHit??time));
      for(const {part,velocity,spin} of u.breakupMotion){
        part.position.addScaledVector(velocity,elapsed);part.rotation.z+=spin*elapsed;
      }
    }
    this.fadeStation(station,opacity);
  }
  updateStationRotation(){if(this.station)this.station.rotation.y=(this.sim.time||0)*Battle.K7_ROTATION_RATE;}
  updatePlanetRotation(){
    if(!this.planetSurface)return;
    const time=this.sim.time||0;
    this.planetSurface.rotation.y=(time%1200)*Math.PI*2/1200;
    const {planet,player}=this.sim,h=Battle.PLANET_HANGAR;
    const range=Math.hypot(player.x-planet.x,player.y-planet.y-h.centerY,player.z-planet.z+planet.radius);
    const door=this.planetHangarDoor??={open:false,travel:0,time};
    const elapsed=time-door.time;
    door.open=range<(door.open?1450:1150);
    const target=door.open?1:0;
    // A replay seek or a warp beside the entrance can skip the approach.
    if(elapsed<0||elapsed>.5||range<650)door.travel=target;
    else door.travel+=Battle.clamp(target-door.travel,-elapsed/1.6,elapsed/1.6);
    door.time=time;
    const ease=t=>t*t*(3-2*t);
    const uniforms=this.planetSurface.material.uniforms;
    uniforms.hangarSlide.value=ease(door.travel);
    uniforms.hangarDetail.value=ease(Battle.clamp((3000-range)/1700,0,1));
  }
  updateVictoryCoast(dt){
    if(this.sim.result!=='victory'||this.sim.player.hull<=0){this.victoryCoast=null;return;}
    if(!this.victoryCoast){
      const p=this.sim.player,direction=Battle.direction(p);
      this.victoryCoast={elapsed:0,velocity:new this.T.Vector3(direction.x,direction.y,direction.z).multiplyScalar(p.speed||0)};
    }
    // Replay supplies an absolute aftermath time so pausing and seeking do not
    // accumulate extra drift. Live victory continues behind the result panel.
    this.victoryCoast.elapsed=this.sim.replayShot?.destructionElapsed??this.victoryCoast.elapsed+Math.max(0,dt);
  }
  update(dt,snap=false){
    const T=this.T,sim=this.sim,p=sim.player,e=sim.enemy;this.clock+=dt;
    this.updateVictoryCoast(dt);
    const endingCinema=this.liveVictoryCinema()||this.holdLiveEnding();
    this.updateStationRotation();this.updateStationDetail();this.updateStationDamage();
    this.updatePlanetRotation();
    if(!sim.replayShot&&!['tactical','chase','cinematic'].includes(this.mode)&&this.camera.zoom!==1){this.camera.zoom=1;this.camera.updateProjectionMatrix();}
    for(const [name,state] of [['Enterprise',p],['Yorktown',e]]){
      const ship=this.ships[name],pose=sim.replayShot&&sim.replayPoses?.[name]||state;this.syncNacelles(ship,state);this.updateEngineTrails(ship,state);ship.position.set(state.x,state.y,state.z);ship.rotation.order='YXZ';ship.rotation.set(pose.pitch*Math.PI/180,-pose.heading*Math.PI/180,pose.bank||0,'YXZ');
      if(name==='Enterprise'&&this.victoryCoast)ship.position.addScaledVector(this.victoryCoast.velocity,this.victoryCoast.elapsed);
      ship.visible=state.hull>0;const u=ship.userData;
      u.model.rotation.z=!sim.replayShot&&state.hull<25?Math.sin(this.clock*.6)*.03:0;
      u.engineGlows.forEach(o=>o.material.color.setHex(state.integrity.engines<20?0x553323:0x8ae4ff));
      u.damageGlows.forEach((o,i)=>{o.material.opacity=state.hull<(85-i*10)?(.4+Math.sin(this.clock*7+i)*.3):0;});
      for(const scar of u.scars)for(const layer of scar.children)if(layer.material?.uniforms?.emberTime)layer.material.uniforms.emberTime.value=this.clock;
    }
    if(this.sunLight){this.sunLight.intensity=sim.replayShot?3.8:3.5;this.rimLight.intensity=sim.replayShot?2.2:2.5;this.warmLight.intensity=sim.replayShot?.35:1.2;}
    this.nebula.visible=sim.environment==='nebula'&&!sim.replayShot;this.nebula.position.copy(this.ships.Enterprise.position);this.stars.position.copy(this.ships.Enterprise.position);
    const targetPos=new T.Vector3(),camPos=new T.Vector3();
    if(sim.replayShot){snap=this.replayCinemaCamera(camPos,targetPos,dt)||snap;
    }else if(this.mode==='forward'){
      this.enterpriseForwardPose(camPos,targetPos);
      targetPos.multiplyScalar(1000).add(camPos);this.ships.Enterprise.visible=false;
    }else if(this.mode==='tactical'){
      if(this.liveCinemaRig&&!sim.result){
        this.cinemaCamera(camPos,targetPos,dt,snap);
        this.camera.zoom=this.cinemaActiveTracking.lensZoom;this.camera.updateProjectionMatrix();
      }else this.tacticalCamera(camPos,targetPos);
    }else if(this.mode==='cinematic'&&(!sim.result||endingCinema)){
      this.cinemaCamera(camPos,targetPos,dt,snap);
    }else{
      this.chaseCamera(camPos,targetPos);
    }
    if(sim.result&&!sim.replayShot&&this.destructionFocus&&!endingCinema){
      const debris=this.effects.filter(effect=>effect.kind==='debris');
      targetPos.copy(this.ships[this.destructionFocus].position);
      if(debris.length){targetPos.set(0,0,0);for(const piece of debris)targetPos.add(piece.object.position);targetPos.multiplyScalar(1/debris.length);}
      const spread=debris.reduce((radius,piece)=>Math.max(radius,piece.object.position.distanceTo(targetPos)),0);
      const distance=Math.max(390,(spread+70)/Math.sin(this.framingFov*Math.PI/360)/Math.min(1,this.framingAspect));
      camPos.copy(targetPos).add(new T.Vector3(220,120,300).normalize().multiplyScalar(distance));
    }
    else if(!sim.replayShot)this.frameCloseEngagement(camPos,targetPos);
    this.trackFreeFlightCamera(camPos,targetPos);
    if(sim.freeFlight||!sim.replayShot&&!sim.result&&['chase','cinematic'].includes(this.mode))this.shake=0;
    if(sim.replayShot){
      this.gameplayCameraOffset=null;
      if(sim.replayShot.cinema)this.camera.position.copy(camPos);
      else this.trackReplayCamera(camPos,targetPos,sim.replayShot.frameDt??dt,snap);
    }else if(!this.trackGameplayCamera(camPos,dt,snap)){
      if(snap||this.mode==='tactical'||this.mode==='cinematic'&&(!sim.result||endingCinema))this.camera.position.copy(camPos);else this.camera.position.lerp(camPos,1-Math.exp(-dt*5));
    }
    this.shake=Math.max(0,this.shake-dt);if(this.shake>0&&!sim.replayShot)this.camera.position.add(new T.Vector3(Math.sin(this.clock*100),Math.cos(this.clock*119),0).multiplyScalar(this.shake*1.4));
    if(sim.replayShot&&!sim.replayShot.cinema)this.keepReplayScreenDirection(this.camera.position,targetPos);
    const jolt=this.mode==='cinematic'&&!sim.replayShot&&!sim.result?this.cinemaDirector?.impactJolt||0:0;
    if(jolt)this.camera.position.add(new T.Vector3(Math.sin(this.clock*68)*8,Math.cos(this.clock*53)*10,0).multiplyScalar(jolt));
    this.keepCameraOutsidePlanet();this.camera.lookAt(targetPos);
    if(jolt)this.camera.rotateZ(Math.sin(this.clock*45)*.045*jolt);
    this.camera.updateMatrixWorld();this.frameEnterpriseLow(dt,snap,endingCinema);this.applyReplayDrift();this.expandPanelView();this.applyCinemaDirectorPan();this.updateRedSun();
    const director=this.cinemaDirector,cue=this.cinemaLiveCue;
    if(this.mode==='cinematic'&&!sim.replayShot&&!sim.result&&director?.active===2&&
        ['opening','sector-arrival'].includes(director.lastCutReason)&&director.openingShimmer!==cue){
      director.openingShimmer=cue;
      this.cinemaShieldFlash(this.ships.Yorktown,new T.Vector3(0,.4,-1.65));
    }
    const active=new Set();
    const liveTorps=this.liveCinemaRig&&this.mode==='cinematic'&&!sim.replayShot;
    for(const t of sim.projectiles){
      active.add(t.id);let o=this.projectiles.get(t.id);
      if(!o){
        o=new T.Sprite(new T.SpriteMaterial({depthWrite:false,blending:T.AdditiveBlending,transparent:true}));
        o.scale.setScalar(22);this.scene.add(o);this.projectiles.set(t.id,o);
      }
      const map=liveTorps?this.cinemaTorpedoGlow():this.glowMap();
      if(o.material.map!==map){o.material.map=map;o.material.needsUpdate=true;}
      o.material.color.setHex(liveTorps?0xffffff:t.from==='Enterprise'?0xffbe77:0xff6555);
      o.position.set(t.pos.x,t.pos.y,t.pos.z);
    }
    for(const [id,o] of this.projectiles)if(!active.has(id)){this.scene.remove(o);o.material.dispose();this.projectiles.delete(id);}
    for(const fx of [...this.effects]){
      fx.life+=dt;const t=fx.life/fx.max;
      if(fx.kind==='debris'||fx.kind==='nacelle-debris'||fx.kind==='collision-debris')this.advanceDebris(fx,dt);
      if(fx.kind==='detonations')while(fx.centers.length&&fx.centers[0].at<=fx.life)this.burst(fx.centers.shift().position,0xff843b,90);
      const persistentWreckage=sim.result==='victory'&&!sim.replayShot&&['debris','nacelle-debris'].includes(fx.kind);
      if(t>=1&&!persistentWreckage){this.disposeEffect(fx);this.effects.splice(this.effects.indexOf(fx),1);continue;}
      if(fx.kind==='burst'){const a=fx.object.geometry.attributes.position;fx.velocity.forEach((v,i)=>a.setXYZ(i,v.x*fx.life,v.y*fx.life,v.z*fx.life));a.needsUpdate=true;fx.object.material.opacity=1-t;}
      if(fx.kind==='warp')fx.object.material.opacity=(1-t)*.8;
      if(fx.kind==='scan'){fx.object.scale.setScalar(30+t*1400);fx.object.material.opacity=(1-t)*.22;}
      if(fx.kind==='flash'){fx.object.material.opacity=1-t;fx.object.scale.multiplyScalar(1+dt*.5);}
      if(fx.kind==='cinema-shield'){
        fx.object.visible=this.mode==='cinematic'&&!sim.replayShot&&!sim.result;
        fx.object.position.copy(fx.ship.userData.model.localToWorld(fx.local.clone()));
        fx.ship.getWorldQuaternion(fx.object.quaternion);
        fx.object.scale.set(57,34,76).multiplyScalar(1+t*.13);
        fx.object.material.uniforms.age.value=t;
      }
      if(fx.kind==='cinema-smoke'){
        const age=Math.max(0,fx.life-fx.delay);
        fx.object.position.copy(fx.ship.localToWorld(fx.local.clone())).add(new T.Vector3(0,age*7,age*30).applyQuaternion(fx.ship.quaternion));
        fx.object.scale.set(16+age*9,11+age*5,1);
        fx.object.material.opacity=Math.min(age*2,1)*(1-t)*.34;
      }
      if(fx.kind==='beam'){
        // Keep sustained beams attached as both ships maneuver during the burst.
        const {start,end}=this.weaponEndpoints(fx.from,fx.to,fx.hit,fx.missed),vector=end.clone().sub(start),length=vector.length(),midpoint=start.clone().lerp(end,.5);
        for(const mesh of fx.object.children){mesh.position.copy(midpoint);mesh.scale.y=length/fx.baseLength;if(length>0)mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),vector.clone().normalize());}
        const pulse=.85+.15*Math.sin(fx.life*90),fade=Math.min(1,fx.life/.035)*Math.pow(1-t,.45);
        fx.object.children.forEach((o,i)=>{o.material.opacity=[.2,.8,1][i]*fade*pulse;o.scale.x=o.scale.z=1+Math.sin(fx.life*70)*.12;});
      }
    }
    this.updateSpatialGuides();this.updateTacticalPaths();this.updateTacticalShuttle(dt,snap);
    this.updateCinemaCameraShuttles();
    const liveCinema=this.mode==='cinematic'&&!sim.replayShot&&(!sim.result||endingCinema);
    const matte=liveCinema&&director?.active===0?director.masterBackdrop:null;
    const planetPosition=matte&&this.planet?this.planet.position.clone():null;
    if(planetPosition)this.planet.position.copy(matte);
    const hideForPOV=this.cinemaDirector?.active===3&&(sim.replayShot?.cinema||liveCinema)||liveCinema&&this.cinemaDirector?.bridge;
    const enterpriseVisible=this.ships.Enterprise.visible;
    if(hideForPOV)this.ships.Enterprise.visible=false;
    try{this.renderCinemaRackFocus(dt);}finally{
      this.ships.Enterprise.visible=enterpriseVisible;
      if(planetPosition){this.planet.position.copy(planetPosition);this.planet.updateMatrixWorld(true);}
    }
    this.renderCinemaCameraLabels();this.renderEnterpriseViewscreen(endingCinema);this.renderCinemaFade();
  }
  project(state){const v=new this.T.Vector3(state.x,state.y,state.z).project(this.camera);return {x:(v.x+1)/2,y:(1-v.y)/2,visible:v.z<1&&v.z>-1&&Math.abs(v.x)<.92&&Math.abs(v.y)<.88};}
  startCinemaRackFocus(name){
    if(this.mode!=='cinematic'||this.sim.result||this.sim.replayShot||!this.ships[name]||this.cinemaRackFocus||this.clock-(this.lastCinemaRackAt??-30)<24)return false;
    const ship=name==='Enterprise'?this.sim.player:this.sim.enemy;
    if(!this.project(ship).visible||name==='Enterprise'&&(this.cinemaDirector?.active===3||this.cinemaDirector?.bridge))return false;
    this.cinemaRackHitCount=(this.cinemaRackHitCount||0)+1;if(this.cinemaRackHitCount%3!==1)return false;
    const other=this.ships[name==='Enterprise'?'Yorktown':'Enterprise'],forward=this.camera.getWorldDirection(new this.T.Vector3());
    const depth=object=>object.position.clone().sub(this.camera.position).dot(forward),destination=depth(this.ships[name]);
    if(destination<=this.camera.near)return false;
    this.cinemaRackFocus={name,age:0,from:Math.max(this.camera.near,depth(other)),distance:destination,camera:this.cinemaDirector?.active};this.lastCinemaRackAt=this.clock;return true;
  }
  renderCinemaRackFocus(dt){
    const T=this.T,rack=this.cinemaRackFocus;
    if(!rack||this.mode!=='cinematic'||this.sim.result||rack.camera!==this.cinemaDirector?.active){this.cinemaRackFocus=null;this.renderer.render(this.scene,this.camera);return;}
    rack.age+=Math.max(0,dt);if(rack.age>=4){this.cinemaRackFocus=null;this.renderer.render(this.scene,this.camera);return;}
    const size=this.renderer.getDrawingBufferSize(new T.Vector2());
    if(!this.cinemaFocusPass){
      const target=new T.WebGLRenderTarget(size.x,size.y,{depthBuffer:true});target.depthTexture=new T.DepthTexture(size.x,size.y,T.UnsignedIntType);
      const picture=new T.DataTexture(new Uint8Array(size.x*size.y*4),size.x,size.y);picture.minFilter=picture.magFilter=T.LinearFilter;picture.needsUpdate=true;
      const uniforms={picture:{value:picture},depthMap:{value:target.depthTexture},resolution:{value:size.clone()},nearPlane:{value:this.camera.near},farPlane:{value:this.camera.far},focusDistance:{value:rack.from},strength:{value:0}};
      const material=new T.ShaderMaterial({uniforms,toneMapped:false,depthTest:false,depthWrite:false,vertexShader:'varying vec2 uvPoint;void main(){uvPoint=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
        uniform sampler2D picture;uniform sampler2D depthMap;uniform vec2 resolution;
        uniform float nearPlane,farPlane,focusDistance,strength;varying vec2 uvPoint;
        float viewDepth(vec2 uv){float z=texture2D(depthMap,uv).x;return nearPlane*farPlane/(farPlane-z*(farPlane-nearPlane));}
        void main(){
          float depth=viewDepth(uvPoint);
          // Keep the distant sky unchanged; pull focus on the physical subjects.
          if(depth>farPlane*.999){gl_FragColor=texture2D(picture,uvPoint);return;}
          float blur=clamp(abs(depth-focusDistance)/max(depth,focusDistance)*strength,0.,5.);
          vec4 color=texture2D(picture,uvPoint);float weight=1.;
          for(int i=0;i<12;i++){float a=float(i)*2.399963;vec2 offset=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.)*blur/resolution;
            vec2 samplePoint=clamp(uvPoint+offset,vec2(0.),vec2(1.));float neighbor=viewDepth(samplePoint);
            float w=neighbor<depth&&abs(neighbor-focusDistance)<abs(depth-focusDistance)*.5?.08:1.;
            color+=texture2D(picture,samplePoint)*w;weight+=w;}
          gl_FragColor=color/weight;
        }`});
      const scene=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2),material);quad.frustumCulled=false;scene.add(quad);
      this.cinemaFocusPass={target,picture,uniforms,scene,camera:new T.Camera()};
    }
    const pass=this.cinemaFocusPass;if(pass.target.width!==size.x||pass.target.height!==size.y){pass.target.setSize(size.x,size.y);pass.picture.dispose();pass.picture=new T.DataTexture(new Uint8Array(size.x*size.y*4),size.x,size.y);pass.picture.minFilter=pass.picture.magFilter=T.LinearFilter;pass.picture.needsUpdate=true;pass.uniforms.picture.value=pass.picture;}pass.uniforms.resolution.value.copy(size);
    const forward=this.camera.getWorldDirection(new T.Vector3()),destination=this.ships[rack.name].position.clone().sub(this.camera.position).dot(forward),t=Battle.clamp(rack.age/1.2,0,1),ease=t*t*(3-2*t);
    rack.distance=rack.from+(Math.max(this.camera.near,destination)-rack.from)*ease;pass.uniforms.focusDistance.value=rack.distance;
    pass.uniforms.strength.value=5*Math.min(1,rack.age/.25,(4-rack.age)/.7);
    const previous=this.renderer.getRenderTarget();
    try{
      this.renderer.setRenderTarget(pass.target);this.renderer.render(this.scene,this.camera);
      this.renderer.setRenderTarget(previous);this.renderer.render(this.scene,this.camera);
      // Blur the already displayed image. Re-applying tone mapping or color
      // conversion here changes the nebula's brightness whenever a hit racks focus.
      this.renderer.copyFramebufferToTexture(pass.picture);this.renderer.render(pass.scene,pass.camera);
    }finally{this.renderer.setRenderTarget(previous);}
  }
  keepCameraOutsidePlanet(){
    const body=this.sim.planet;if(!body)return;
    const center=new this.T.Vector3(body.x,body.y,body.z),offset=this.camera.position.clone().sub(center),radius=body.radius+body.atmosphere+10;
    const inside=offset.lengthSq()<radius*radius,p=this.sim.player;
    const followHangar=p?.planetHangarAttitude&&['chase','forward'].includes(this.mode);
    if(!inside&&!followHangar)return;
    const h=Battle.PLANET_HANGAR,depth=offset.z+body.radius;
    const halfWidth=h.width/2,halfHeight=h.height/2;
    if(p?.planetInterior&&offset.lengthSq()<(body.radius-4)**2)return;
    if(depth<h.depth&&Math.abs(offset.x)<halfWidth-2&&Math.abs(offset.y-h.centerY)<halfHeight-2)return;
    if(followHangar){
      if(p.planetInterior){
        this.camera.position.copy(center).add(offset.setLength(body.radius-6));
        return;
      }
      const cameraDepth=Battle.clamp(depth,-body.atmosphere-12,h.depth-4);
      this.camera.position.set(
        body.x+Battle.clamp(offset.x,4-halfWidth,halfWidth-4),
        body.y+h.centerY+Battle.clamp(offset.y-h.centerY,4-halfHeight,halfHeight-4),
        body.z-body.radius+cameraDepth);
      return;
    }
    if(offset.length()<.001)offset.set(0,1,0);
    this.camera.position.copy(center).add(offset.normalize().multiplyScalar(radius));
  }
  clearTransientEffects(){for(const fx of this.effects)this.disposeEffect(fx);this.effects=[];for(const o of this.projectiles.values()){this.scene.remove(o);o.material.dispose();}this.projectiles.clear();this.shake=0;}
  clearReplayTransient(){
    this.victoryCoast=null;
    for(const effect of this.effects)this.disposeEffect(effect);this.effects=[];
    for(const object of this.projectiles.values()){this.scene.remove(object);object.material.dispose();}this.projectiles.clear();
    this.replayReactions=[];this.replayDetail=null;this.shake=0;
  }
  reset(){this.cinemaOpened=false;this.cinemaLiveCue=null;this.cinemaLiveFeeds=null;this.cinemaDirectorPans=null;this.cinemaMarqueeFrames=null;this.cinemaManualLenses=null;this.cinemaZoomFactors=null;this.cinemaFixedPosition=null;this.victoryCoast=null;this.scorchMarkSerial=0;this.cinemaShuttlePose=null;this.cinemaShuttlePoses=null;this.cinemaActiveTracking=null;this.cinemaSecondTracking=null;this.cinemaThirdTracking=null;this.cinemaDirector=null;if(this.tacticalThirdShuttle)this.tacticalThirdShuttle.visible=false;if(this.tacticalSecondShuttle)this.tacticalSecondShuttle.visible=false;if(this.tacticalShuttle)this.tacticalShuttle.visible=false;this.collisionDebrisTimes?.clear();this.destroyedShips=new Set();this.destructionFocus=null;for(const fx of this.effects)this.disposeEffect(fx);this.effects=[];for(const o of this.projectiles.values()){this.scene.remove(o);o.material.dispose();}this.projectiles.clear();for(const s of Object.values(this.ships)){for(const scar of s.userData.scars)this.disposeScar(scar);s.userData.scars=[];s.userData.mountScars={};s.userData.detachedVisuals?.clear();for(const part of [...Object.values(s.userData.nacelles||{}),...s.userData.breakupParts.filter(part=>part.userData.pylonSide)])part.visible=true;}this.shake=0;this.setCamera('chase');this.update(0,true);}
};
