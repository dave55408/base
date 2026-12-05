import * as THREE from './vendor/three.module.js';

const REGISTRATION='MN89563';
export function addRudderDetails(aircraft){
  const {rudder}=aircraft,skin=rudder.getObjectByName('Plain rudder skin');
  aircraft.group.updateMatrixWorld(true);
  const inverse=rudder.matrixWorld.clone().invert(),source=skin.geometry.attributes.position,index=skin.geometry.index;
  const points=Array.from({length:source.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(source,i).applyMatrix4(skin.matrixWorld).applyMatrix4(inverse));
  const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y)),minZ=Math.min(...points.map(p=>p.z)),maxZ=Math.max(...points.map(p=>p.z));
  const stabilizerBounds=new THREE.Box3().setFromObject(aircraft.group.getObjectByName('Horizontal stabilizer'));
  const visibleBottom=new THREE.Vector3(0,stabilizerBounds.max.y,0).applyMatrix4(inverse).y+.12;
  const numberEnd=Math.min(760,1024*(maxY-visibleBottom)/(maxY-minY)),numberStep=(numberEnd-100)/(REGISTRATION.length-1);
  for(const side of [-1,1]){
    const positions=[],uv=[];
    for(let i=0;i<(index?index.count:source.count);i+=3){
      const triangle=[0,1,2].map(j=>points[index?index.getX(i+j):i+j]);
      if(triangle.some(p=>Math.sign(p.x)!==side)||Math.max(...triangle.map(p=>p.x))-Math.min(...triangle.map(p=>p.x))>1e-5)continue;
      for(const p of triangle){positions.push(p.x+side*.002,p.y,p.z);const u=(p.z-minZ)/(maxZ-minZ);uv.push(side<0?u:1-u,(p.y-minY)/(maxY-minY));}
    }
    const texture=new THREE.Texture();texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;texture.name='Rudder ribs and '+REGISTRATION;
    if(typeof document!=='undefined'){
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=1024;const c=canvas.getContext('2d');
      const green=aircraft.group.userData.livery==='classic';
      const spacing=canvas.height*(green?.24:.105)/(maxY-minY);
      for(let y=spacing*.6;y<canvas.height;y+=spacing){
        c.strokeStyle=green?'#f0dfb8':'#707b80';c.lineWidth=green?canvas.height*.012/(maxY-minY):2;c.beginPath();c.moveTo(0,y);c.lineTo(256,y);c.stroke();
      }
      c.fillStyle=aircraft.group.userData.livery==='classic'?'#e6bb63':'#7f101a';c.font='bold 80px Arial';c.textAlign='center';c.textBaseline='middle';
      const digitWidth=c.measureText('8').width;
      for(let i=0;i<REGISTRATION.length;i++)c.fillText(REGISTRATION[i],canvas.width*(side<0?.33:.67),100+i*numberStep,digitWidth);
      texture.image=canvas;texture.needsUpdate=true;
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({map:texture,roughness:aircraft.group.userData.livery==='classic'?.88:.45,metalness:aircraft.group.userData.livery==='classic'?0:.35,envMap:skin.material.envMap,envMapIntensity:.55,transparent:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const decal=new THREE.Mesh(geometry,material);decal.name=(side<0?'Left':'Right')+' rudder ribs and ID';decal.userData.rudderMarking=true;decal.userData.registration=REGISTRATION;decal.userData.noShadow=true;decal.receiveShadow=true;rudder.add(decal);
  }
  aircraft.registration=REGISTRATION;
  return aircraft;
}
