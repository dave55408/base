const {test}=require('node:test'),assert=require('node:assert/strict');
const {Recorder,infer}=require('../director-recorder.js');
function fixture(options={}){
  let clock=0;const state={position:{x:1,y:2,z:3},velocity:{x:0,y:0,z:10,length:()=>10},lensZoom:2,maxSpeed:100};
  const scene={mode:'cinematic',sim:{time:0,running:true,player:{x:1,y:2,z:3,hull:100},enemy:{x:4,y:5,z:6,hull:90}},cinemaTracking:state,cinemaSecondTracking:state,cinemaThirdTracking:state,cinemaSpeedPercents:[200,75,75],cinemaPersonalities:[{value:0,automatic:false},{value:1,automatic:true},{value:.7,automatic:false}],camera:{zoom:2},cinemaDirector:{active:0,manual:null},
    takeCinemaCamera(index){this.cinemaDirector.active=index??0;this.cinemaDirector.manual=index;return true;},
    zoomCinemaAt(){this.camera.zoom++;this.cinemaManualLenses=[this.camera.zoom];return true;},
    zoomCinemaMarquee(){return this.zoomCinemaAt();},event(){},update(){}};
  const recorder=new Recorder(scene,{now:()=>clock,date:()=>'2026-12-01T00:00:00Z',...options});return {scene,recorder,advance(n=1){clock+=n;recorder.tick();}};
}
test('captures three real camera states and manual direction without treating automatic changes as direction',()=>{
  const {scene,recorder,advance}=fixture();advance();scene.cinemaDirector.active=1;advance();assert.equal(recorder.session.events.length,0);
  scene.takeCinemaCamera(0);scene.zoomCinemaAt();advance(2);const data=recorder.export();
  assert.deepEqual(data.samples[0].state.cameras.map(c=>c.capacityPercent),[200,75,75]);
  assert.deepEqual(data.samples[0].state.ships[0].position,{x:1,y:2,z:3});
  assert.equal(data.samples[0].state.cameras[1].personalityMode,'automatic');
  assert.equal(data.samples.at(-1).state.director.zoom,3);assert.equal(data.events.length,2);
  assert.equal(data.styleProfile.appliedToAutomaticDirector,false);assert.equal(data.styleProfile.rules.length,0);
  scene.camera.zoom=20;assert.equal(data.events.at(-1).state.director.zoom,3,'export and historical events are immutable snapshots');
});
test('nested marquee produces one semantic event; pauses and other views do not record',()=>{
  const {scene,recorder,advance}=fixture();scene.zoomCinemaMarquee();assert.equal(recorder.session.events.length,1);assert.equal(recorder.session.events[0].action,'marquee');
  recorder.setEnabled(false);scene.zoomCinemaAt();advance();assert.equal(recorder.session.samples.length,0);
  recorder.setEnabled(true);scene.mode='tactical';advance();scene.takeCinemaCamera(1);assert.equal(recorder.session.events.length,1);
});
test('bounded recording reports dropped history and captures battle context',()=>{
  const {scene,recorder,advance}=fixture({maxSamples:2,maxEvents:2});for(let i=0;i<4;i++){scene.takeCinemaCamera(i%3);advance();}
  scene.event({type:'impact',ship:'Yorktown',amount:12});scene.event({type:'irrelevant'});
  assert.equal(recorder.session.battleEvents.length,1);assert.deepEqual(recorder.session.dropped,{samples:2,events:2,battleEvents:0});
  recorder.reset();assert.equal(recorder.session.events.length,0);assert.equal(recorder.session.battleEvents.length,0);
});
test('style proposals require manual evidence and summarize framing, settings, and pacing',()=>{
  const {scene,recorder,advance}=fixture();
  for(let i=0;i<4;i++){scene.takeCinemaCamera(i%2);advance(4);scene.takeCinemaCamera(0);scene.zoomCinemaAt();for(let j=0;j<3;j++)advance(2);}
  recorder.record('speed-setting',{camera:1,value:55});recorder.record('personality-setting',{camera:2,value:.8,mode:'manual'});
  const profile=infer(recorder.session);assert(profile.rules.some(r=>r.kind==='camera-preference'));assert(profile.rules.some(r=>r.kind==='framing'&&r.zoom.median>0));assert(profile.rules.some(r=>r.kind==='shot-duration'));
  assert(profile.rules.some(r=>r.kind==='speed-setting'&&r.value===55));assert(profile.rules.some(r=>r.kind==='personality-setting'&&r.value===.8));
  const empty=infer({samples:recorder.session.samples,events:[]});assert.equal(empty.rules.length,0,'telemetry alone cannot invent preferences');
});
