const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('sensor dish has one outward-facing blue surface without hidden overlapping caps',()=>{
  const drawing=new Proxy({},{get:()=>()=>{}}),c={window:{},console,AbortController,document:{createElement:()=>({getContext:()=>drawing})}};
  vm.createContext(c);for(const file of ['vendor/three.js','geometry.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
  const T=c.window.AlpineThree,s=Object.create(c.window.BattleScene.prototype);s.T=T;s.texture=()=>({});
  for(const enemy of [false,true]){
    const ship=s.makeShip(enemy?'Yorktown':'Enterprise','NCC-1701',enemy),dish=ship.getObjectByName('Navigational sensor dish');
    assert(dish);assert(dish.geometry instanceof T.LatheGeometry);assert.equal(dish.material.length,2);
    const geometry=dish.geometry,positions=geometry.attributes.position,index=geometry.index;let capArea=0;
    for(const group of geometry.groups)if(group.materialIndex===1)for(let i=group.start;i<group.start+group.count;i+=3){
      const points=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(positions,index.getX(i+j)));
      if(!points.every(p=>Math.abs(p.y+.77)<1e-6))continue;
      const normal=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));assert(normal.y<=1e-10,'front faces point outward');capArea+=normal.length()/2;
    }
    assert(Math.abs(capArea-Math.PI*.1*.1)<.0001,'the blue cap covers exactly one disk');
    ship.updateMatrixWorld(true);
    for(const x of [-.07,.025,.07]){
      const start=ship.userData.model.localToWorld(new T.Vector3(x,.02,-1)),end=ship.userData.model.localToWorld(new T.Vector3(x,.02,-.65));
      const hit=s.traceHull(ship,start,end);assert.equal(hit.mesh,dish);assert(hit.normal.z<-.99);
      const local=ship.userData.model.worldToLocal(hit.point.clone());assert(Math.abs(local.z+.77)<1e-6);
    }
  }
});
