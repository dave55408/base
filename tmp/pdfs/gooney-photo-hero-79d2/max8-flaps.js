export const MAX8_FLAP_DETENTS=Object.freeze([0,1,2,5,10,15,25,30,40]);
export const MAX8_FLAP_TRANSIT_SECONDS=15;
export const MAX8_FLAP_ASYMMETRY_DEGREES=2;
const RELIEF={30:{target:25,above:176,below:171},40:{target:30,above:163,below:158}};
const SIDES=['left','right'];
export const MAX8_SLAT_TUNING=Object.freeze({
  sealedDeployment:.5,
  extensionSeconds:2.5,
  pitchDegrees:15,
  trackCenterBelow:.54, // As a fraction of slat chord.
  trackCenterAft:.27,
  rearOverlap:.12,
  deltaCL:.16,
  deltaCLMax:.25,
  deltaStallDegrees:8,
  sealedDrag:.003,
  fullDrag:.009,
});
export const MAX8_KRUEGER_TUNING=Object.freeze({swingDegrees:112,extensionSeconds:1.5});
const INTERMEDIATE_SLAT=MAX8_SLAT_TUNING.sealedDeployment;

// Simulator tuning. Angles are degrees and the coefficient increments are dimensionless.
const TE_COEFFICIENTS=[
  // degrees, lift, maximum lift, drag, pitching moment, critical AoA change
  [0,  0,   0,   0,    0,     0],
  [1, .11,.13,.001,-.004, -.6],
  [2, .20,.21,.003,-.008, -.8],
  [5, .40,.39,.009,-.018,-1.1],
  [10,.50,.48,.020,-.028,-1.65],
  [15,.57,.52,.039,-.043,-2.2],
  [25,.70,.62,.071,-.077,-2.6],
  [30,.78,.68,.094,-.092,-3.1],
  [40,.87,.75,.146,-.129,-3.7],
];
const clampAngle=angle=>Math.max(0,Math.min(40,angle));
const moveToward=(value,target,step)=>value+Math.sign(target-value)*Math.min(step,Math.abs(target-value));
const kruegerTarget=detent=>detent===0?0:1;
const slatTarget=detent=>detent===0?0:detent<10?INTERMEDIATE_SLAT:1;
const settledSlat=angle=>angle<=1?angle*INTERMEDIATE_SLAT:
  INTERMEDIATE_SLAT+(1-INTERMEDIATE_SLAT)*Math.max(0,Math.min(1,(angle-5)/5));

export function max8FlapDeltas(trailingEdge,kruegerExtension,slatDeployment){
  const angle=clampAngle(trailingEdge);
  const high=TE_COEFFICIENTS.findIndex(([detent])=>detent>=angle);
  const a=TE_COEFFICIENTS[Math.max(0,high-1)],b=TE_COEFFICIENTS[high];
  const fraction=high?(angle-a[0])/(b[0]-a[0]):0;
  const interpolate=i=>a[i]+(b[i]-a[i])*fraction;
  // The LE contributions follow actual actuator travel independently of the TE surfaces.
  const krueger=kruegerExtension??Math.min(1,angle);
  const slat=slatDeployment??settledSlat(angle),tuning=MAX8_SLAT_TUNING;
  const slatDrag=slat<=INTERMEDIATE_SLAT?tuning.sealedDrag*slat/INTERMEDIATE_SLAT:
    tuning.sealedDrag+(tuning.fullDrag-tuning.sealedDrag)*(slat-INTERMEDIATE_SLAT)/(1-INTERMEDIATE_SLAT);
  return {
    deltaCL:interpolate(1)+.04*krueger+tuning.deltaCL*slat,
    deltaCLMax:interpolate(2)+.10*krueger+tuning.deltaCLMax*slat,
    deltaCD:interpolate(3)+.001*krueger+slatDrag,
    deltaCm:interpolate(4)-.003*krueger-.006*slat,
    deltaAlphaCrit:(interpolate(5)+.4*krueger+tuning.deltaStallDegrees*slat)*Math.PI/180,
  };
}

export class FlapSystem {
  #surfaces;
  #leverPosition;
  #targetDetent;
  #loadRelief=false;
  #asymmetryLocked=false;
  #aerodynamics;

  constructor(detent=0){
    this.Reset(detent);
  }

  SetLeverPosition(detent){
    if(!MAX8_FLAP_DETENTS.includes(detent))throw new RangeError('Invalid 737 flap detent');
    if(detent!==this.#leverPosition){
      this.#leverPosition=detent;
      this.#targetDetent=detent;
      this.#loadRelief=false;
    }
  }

  Reset(detent=0,left=detent,right=left){
    this.SetLeverPosition(detent);
    this.#loadRelief=false;
    this.#targetDetent=detent;
    this.#asymmetryLocked=false;
    this.#surfaces={left:{},right:{}};
    this.SetTrailingEdgeFeedback(left,right);
    for(const side of SIDES){
      const surface=this.#surfaces[side],angle=surface.trailingEdge;
      surface.kruegerExtension=Math.min(1,angle);
      surface.slatDeployment=settledSlat(angle);
    }
  }

  // Use independent position feedback for faults or an external hydraulic model.
  SetTrailingEdgeFeedback(left,right){
    if(!Number.isFinite(left)||!Number.isFinite(right))throw new RangeError('Flap feedback must be finite');
    this.#surfaces.left.trailingEdge=clampAngle(left);
    this.#surfaces.right.trailingEdge=clampAngle(right);
    this.#asymmetryLocked ||= Math.abs(this.#surfaces.left.trailingEdge-this.#surfaces.right.trailingEdge)>MAX8_FLAP_ASYMMETRY_DEGREES;
    this.#aerodynamics=undefined;
  }

  Update(deltaTime,airspeedKnots){
    if(!Number.isFinite(deltaTime)||deltaTime<0||!Number.isFinite(airspeedKnots))throw new RangeError('Invalid flap update');
    if(this.#asymmetryLocked)return;
    const relief=RELIEF[this.#leverPosition];
    this.#loadRelief=Boolean(relief&&(this.#loadRelief?airspeedKnots>=relief.below:airspeedKnots>relief.above));
    this.#targetDetent=this.#loadRelief?relief.target:this.#leverPosition;
    for(const side of SIDES){
      const surface=this.#surfaces[side];
      surface.trailingEdge=moveToward(surface.trailingEdge,this.#targetDetent,deltaTime*40/MAX8_FLAP_TRANSIT_SECONDS);
      surface.kruegerExtension=moveToward(surface.kruegerExtension,kruegerTarget(this.#leverPosition),deltaTime/MAX8_KRUEGER_TUNING.extensionSeconds);
      surface.slatDeployment=moveToward(surface.slatDeployment,slatTarget(this.#leverPosition),deltaTime/MAX8_SLAT_TUNING.extensionSeconds);
    }
    this.#aerodynamics=undefined;
  }

  get leverPosition(){return this.#leverPosition;}
  get targetDetent(){return this.#targetDetent;}
  get loadRelief(){return this.#loadRelief;}
  get asymmetryLocked(){return this.#asymmetryLocked;}
  get trailingEdgeAngle(){return (this.#surfaces.left.trailingEdge+this.#surfaces.right.trailingEdge)/2;}
  get inTransit(){
    if(this.#asymmetryLocked)return false;
    const krueger=kruegerTarget(this.#leverPosition),slats=slatTarget(this.#leverPosition);
    return SIDES.some(side=>{
      const surface=this.#surfaces[side];
      return surface.trailingEdge!==this.#targetDetent||surface.kruegerExtension!==krueger||surface.slatDeployment!==slats;
    });
  }

  GetSurfaceAngles(){
    const angles=({trailingEdge,kruegerExtension,slatDeployment})=>({
      trailingEdge,kruegerExtension,slatDeployment,
      krueger:MAX8_KRUEGER_TUNING.swingDegrees*kruegerExtension,slat:MAX8_SLAT_TUNING.pitchDegrees*slatDeployment,
    });
    return {left:angles(this.#surfaces.left),right:angles(this.#surfaces.right)};
  }

  GetAerodynamicDeltas(){
    if(!this.#aerodynamics){
      const deltas=({trailingEdge,kruegerExtension,slatDeployment})=>Object.freeze(max8FlapDeltas(trailingEdge,kruegerExtension,slatDeployment));
      const left=deltas(this.#surfaces.left),right=deltas(this.#surfaces.right);
      const average=Object.fromEntries(Object.keys(left).map(key=>[key,(left[key]+right[key])/2]));
      this.#aerodynamics=Object.freeze({...average,left,right});
    }
    return this.#aerodynamics;
  }
}
