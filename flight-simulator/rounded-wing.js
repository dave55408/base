import * as THREE from './vendor/three.module.js';

// Half-elliptical leading edge inside the original planform and thickness.
export function roundedWingGeometry(planform,thickness=.14,leadingDepth=.14){
  const stations=[...new Set(planform.map(p=>p[0]))].sort((a,b)=>a-b),positions=[],uv=[],indices=[],profile=[];
  const arcSteps=16;
  for(let i=0;i<=arcSteps;i++){const angle=i/arcSteps*Math.PI/2;profile.push([leadingDepth*(1-Math.cos(angle)),thickness/2*(1+Math.sin(angle))]);}
  profile.push([null,thickness],[null,0]);
  for(let i=arcSteps;i>=0;i--){const angle=i/arcSteps*Math.PI/2;profile.push([leadingDepth*(1-Math.cos(angle)),thickness/2*(1-Math.sin(angle))]);}
  function chord(x){
    const cuts=[];
    for(let i=0;i<planform.length;i++){
      const a=planform[i],b=planform[(i+1)%planform.length];
      if(Math.abs(a[0]-b[0])<1e-8){if(Math.abs(x-a[0])<1e-8)cuts.push(a[1],b[1]);}
      else if(x>=Math.min(a[0],b[0])-1e-8&&x<=Math.max(a[0],b[0])+1e-8)cuts.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
    }
    return [Math.min(...cuts),Math.max(...cuts)];
  }
  const rings=stations.map(x=>{const [front,back]=chord(x);return profile.map(([depth,y])=>[x,y,depth===null?back:front+depth]);});
  for(const ring of rings)for(const [x,y,z]of ring){positions.push(x,y,z);uv.push(x/8,z/5);}
  const count=profile.length;
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<count-1;j++){const a=i*count+j,b=a+count;indices.push(a,a+1,b,a+1,b+1,b);}
  for(const [ring,side]of [[rings[0],-1],[rings.at(-1),1]]){
    const offset=positions.length/3;
    for(const [x,y,z]of ring.slice(0,-1)){positions.push(x,y,z);uv.push(x/8,z/5);}
    const triangles=THREE.ShapeUtils.triangulateShape(ring.slice(0,-1).map(p=>new THREE.Vector2(p[2],p[1])),[]);
    for(const triangle of triangles){
      const [a,b,c]=triangle.map(i=>new THREE.Vector3(...ring[i])),normal=b.clone().sub(a).cross(c.clone().sub(a)).x;
      const [i,j,k]=triangle;indices.push(offset+i,offset+(normal*side>0?j:k),offset+(normal*side>0?k:j));
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}
