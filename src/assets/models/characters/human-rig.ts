import * as THREE from 'three';
import bodies from '../../../data/characters.json';

// The human skeleton of every character (player, NPCs, the people in the videos) and its
// rules. The bones are the old doll's, in the same order and with the same rest pose (identity
// rotations; limbs hang down -Y; the body faces +Z), so all the game's animations keep working;
// hands, fingers, feet and the face were added below them.
//
// THE RULES: a joint only turns the way a person's turns. ANATOMY holds each joint's range
// of motion, from the clinical tables (AAOS) rounded for a non-athlete; enforceAnatomy() clamps
// to it and resolveBodyCollisions() keeps the arms out of the torso and head and the legs out
// of each other. They run every frame on what is seen near the camera, so a pose can't look
// broken even if the code asking for it is wrong. Video scenes and anything new should go
// through createRig(): setPose, reachTo, lookAt, setExpression, blink, setMouth.
//
// Signs: x<0 raises a limb forward. An elbow only bends with x<0 and a knee only with x>0.
// The "left" limbs are the ones at x<0 (the game's old naming, seen from the front).

export const BONE={
  root:0,spine:1,head:2,leftArm:3,leftForearm:4,rightArm:5,rightForearm:6,leftLeg:7,leftCalf:8,rightLeg:9,rightCalf:10,
  leftHand:11,rightHand:12,leftFingers:13,rightFingers:14,leftThumb:15,rightThumb:16,leftFoot:17,rightFoot:18,
  jaw:19,leftEye:20,rightEye:21,leftLid:22,rightLid:23,leftBrow:24,rightBrow:25,leftCorner:26,rightCorner:27,upperLip:28,
} as const;
export type BoneName=keyof typeof BONE;
export const BONE_COUNT=29;

// Each bone: its parent; the world position at rest comes from the bake (the source mesh's own joints).
const PARENT:Record<BoneName,BoneName|null>={
  root:null,spine:'root',head:'spine',leftArm:'spine',leftForearm:'leftArm',rightArm:'spine',rightForearm:'rightArm',
  leftLeg:'root',leftCalf:'leftLeg',rightLeg:'root',rightCalf:'rightLeg',
  leftHand:'leftForearm',rightHand:'rightForearm',leftFingers:'leftHand',rightFingers:'rightHand',leftThumb:'leftHand',rightThumb:'rightHand',
  leftFoot:'leftCalf',rightFoot:'rightCalf',
  jaw:'head',leftEye:'head',rightEye:'head',leftLid:'head',rightLid:'head',leftBrow:'head',rightBrow:'head',leftCorner:'head',rightCorner:'head',upperLip:'head',
};
const JOINTS=(bodies as unknown as {rig:{joints:Record<BoneName,[number,number,number]>}}).rig.joints;
export const BONE_REST=Object.fromEntries((Object.keys(BONE) as BoneName[]).map(n=>[n,{parent:PARENT[n],at:JOINTS[n]}])) as Record<BoneName,{parent:BoneName|null;at:[number,number,number]}>;
export const BONE_ORDER=(Object.entries(BONE) as [BoneName,number][]).sort((a,b)=>a[1]-b[1]).map(e=>e[0]);

const D=Math.PI/180;
type Range=[number,number];
export interface JointRange{x:Range;y:Range;z:Range}
const R=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number):JointRange=>({x:[x0*D,x1*D],y:[y0*D,y1*D],z:[z0*D,z1*D]});
// z ranges of the arms and legs are per side: "out" is -z on the left, +z on the right... the
// left ranges are the mirror (mirrorZ) of the right ones below.
const ARM=R(-180,55,-85,85,-22,175);      // flexion/extension, twist, across the body/out to the side
const FOREARM=R(-150,0,-80,85,0,18);      // a hinge: bends one way, the wrist turns; z is the carrying angle
const HAND=R(-75,70,-20,20,-20,30);
const FINGERS=R(-100,20,0,0,0,0);
const THUMB=R(-60,15,-20,45,-30,30);
const THIGH=R(-125,28,-40,45,-28,50);
const CALF=R(0,145,-20,20,0,0);           // a hinge: never bends forward
const FOOT=R(-25,50,-15,15,-20,20);
const mirror=(r:JointRange):JointRange=>({x:r.x,y:[-r.y[1],-r.y[0]],z:[-r.z[1],-r.z[0]]});
export const ANATOMY:Partial<Record<BoneName,JointRange>>={
  spine:R(-50,30,-45,45,-35,35),
  head:R(-65,55,-80,80,-45,45),
  rightArm:ARM,leftArm:mirror(ARM),
  rightForearm:FOREARM,leftForearm:mirror(FOREARM),
  rightHand:HAND,leftHand:mirror(HAND),
  rightFingers:FINGERS,leftFingers:FINGERS,
  rightThumb:THUMB,leftThumb:mirror(THUMB),
  rightLeg:THIGH,leftLeg:mirror(THIGH),
  rightCalf:CALF,leftCalf:mirror(CALF),
  rightFoot:FOOT,leftFoot:mirror(FOOT),
  jaw:R(0,28,-7,7,0,0),
};

export type Bones=Record<BoneName,THREE.Bone>;

export function buildBones():{bones:Bones;list:THREE.Bone[];root:THREE.Bone}{
  const bones={} as Bones,list:THREE.Bone[]=[];
  for(const name of BONE_ORDER){
    const def=BONE_REST[name],bone=new THREE.Bone();bone.name=name;
    const p=def.parent?BONE_REST[def.parent].at:[0,0,0];
    bone.position.set(def.at[0]-p[0],def.at[1]-p[1],def.at[2]-p[2]);
    bone.userData.rest=bone.position.clone();
    bones[name]=bone;list.push(bone);
    if(def.parent)bones[def.parent].add(bone);
  }
  return{bones,list,root:bones.root};
}

const clamp=(v:number,[a,b]:Range):number=>v<a?a:v>b?b:v;
// Force every joint back into its range. Returns how many had to be corrected.
export function enforceAnatomy(bones:Bones):number{
  let fixed=0;
  for(const name of Object.keys(ANATOMY) as BoneName[]){
    const r=ANATOMY[name]!,e=bones[name].rotation;
    const x=clamp(e.x,r.x),y=clamp(e.y,r.y),z=clamp(e.z,r.z);
    if(x!==e.x||y!==e.y||z!==e.z){e.set(x,y,z,e.order);fixed++;}
  }
  return fixed;
}

// ---- collisions --------------------------------------------------------------------------
// The body as simple shapes, in the frame of the group (scales of the rest pose). The torso and
// the head are ellipses in x/z at each height; a limb is its joints.
const _inv=new THREE.Matrix4(),_p=new THREE.Vector3();
const LIMB_R=.02;
function torsoHalf(y:number):[number,number]{           // half width and half depth at a height (spine frame, rest heights)
  const t=(y-1.0)/.5;
  const w=.118+.012*Math.min(1,Math.max(0,t));
  return[w,.09+.012*Math.min(1,Math.max(0,t))];
}
// How deep point p (world) is inside the torso or head; <=0 means outside.
function bodyDepth(bones:Bones,p:THREE.Vector3):number{
  _inv.copy(bones.spine.matrixWorld).invert();
  _p.copy(p).applyMatrix4(_inv);
  const y=_p.y+1.24;
  if(y<.88)return 0;
  if(y>1.53){                                            // head and neck, on their own bone
    _inv.copy(bones.head.matrixWorld).invert();
    _p.copy(p).applyMatrix4(_inv);
    const hx=_p.x/(.085+LIMB_R),hy=(_p.y+1.5-1.67)/(.125+LIMB_R),hz=(_p.z)/(.105+LIMB_R);
    return 1-Math.hypot(hx,hy,hz);
  }
  const[w,d]=torsoHalf(y);
  return 1-Math.hypot(_p.x/(w+LIMB_R),_p.z/(d+LIMB_R));
}
const _w=new THREE.Vector3(),_e=new THREE.Vector3(),_a=new THREE.Vector3();
function updateChain(bones:Bones,arm:THREE.Bone):void{arm.updateWorldMatrix(true,true);void bones;}
function armDepth(bones:Bones,arm:THREE.Bone,fore:THREE.Bone,hand:THREE.Bone):number{
  _e.setFromMatrixPosition(fore.matrixWorld);
  _w.setFromMatrixPosition(hand.matrixWorld);
  let depth=0;
  // along the forearm and the upper arm (the shoulder itself is meant to touch the chest)
  for(const u of[.25,.5,.75,1]){_a.lerpVectors(_e,_w,u);depth=Math.max(depth,bodyDepth(bones,_a));}
  _a.setFromMatrixPosition(arm.matrixWorld).lerp(_e,.65);depth=Math.max(depth,bodyDepth(bones,_a));
  depth=Math.max(depth,bodyDepth(bones,_e));
  return depth;
}
// Push the arms out of the body and the thighs off each other. An arm is moved the way a
// person would: first away from the body sideways, then forward. Returns true if it moved.
export function resolveBodyCollisions(bones:Bones):boolean{
  let moved=false;
  for(const[arm,fore,hand,out]of[[bones.rightArm,bones.rightForearm,bones.rightHand,1],[bones.leftArm,bones.leftForearm,bones.leftHand,-1]]as[THREE.Bone,THREE.Bone,THREE.Bone,number][]){
    // an arm hanging at the side can't cross inward: the hip and the thigh are in the way
    const hang=Math.max(0,1-Math.abs(arm.rotation.x)/.9),least=hang*.015-(1-hang)*.38;
    if(arm.rotation.z*out<least){arm.rotation.z=least*out;moved=true;}
    updateChain(bones,arm);
    if(armDepth(bones,arm,fore,hand)<=0)continue;
    const ra=ANATOMY[arm.name as BoneName]!;
    for(let i=0;i<40;i++){
      // the arm comes out to the side and to the front, untwists, and the elbow opens: at the
      // end of this road the arm is straight and away from the body, so it always gets out
      arm.rotation.z=clamp(arm.rotation.z+out*.07,ra.z);
      arm.rotation.x=clamp(arm.rotation.x-.045,ra.x);
      arm.rotation.y*=.86;fore.rotation.y*=.86;
      if(i>3)fore.rotation.x=Math.min(0,fore.rotation.x+.07);
      updateChain(bones,arm);moved=true;
      if(armDepth(bones,arm,fore,hand)<=0)break;
    }
  }
  // the knees can't cross: thighs turned inward stop at the other's
  for(const[leg,sign]of[[bones.rightLeg,1],[bones.leftLeg,-1]]as[THREE.Bone,number][]){
    const bend=Math.abs(leg.rotation.x);
    const lim=bend>.8?-.5:-.26;                          // sitting legs may cross a little more
    if(leg.rotation.z*sign<lim){leg.rotation.z=lim*sign;moved=true;}
  }
  return moved;
}

// ---- faces ---------------------------------------------------------------------------------
// A face is a few controls in 0..1 (or -1..1), combined by the expressions below. Brows and
// corners move in metres at full strength.
export interface FaceState{
  jaw:number;          // 0 closed .. 1 open
  smile:number;        // -1 corners down .. 1 up and out
  browUp:number;       // -1 frown .. 1 raised
  browIn:number;       // 0..1 pulled together (anger, worry)
  browSad:number;      // 0..1 inner ends up (sadness)
  lids:number;         // 0 open .. 1 closed
  wide:number;         // 0..1 eyes wide open
  lipRaise:number;     // 0..1 the upper lip lifts (disgust)
  pucker:number;       // 0..1 corners in
}
export type ExpressionName='neutro'|'feliz'|'gargalhada'|'triste'|'bravo'|'surpreso'|'medo'|'nojo'|'desconfiado'|'dor'|'dormindo';
const NEUTRAL:FaceState={jaw:0,smile:0,browUp:0,browIn:0,browSad:0,lids:.04,wide:0,lipRaise:0,pucker:0};
export const EXPRESSIONS:Record<ExpressionName,Partial<FaceState>>={
  neutro:{},
  feliz:{smile:.85,browUp:.18,lids:.14},
  gargalhada:{smile:1,jaw:.7,browUp:.3,lids:.34},
  triste:{smile:-.75,browSad:1,lids:.24},
  bravo:{smile:-.42,browUp:-.85,browIn:1,lids:.16,lipRaise:.24},
  surpreso:{jaw:.62,browUp:1,wide:1,pucker:.28},
  medo:{jaw:.42,smile:-.3,browUp:.72,browIn:.7,browSad:.8,wide:1},
  nojo:{smile:-.4,browUp:-.45,browIn:.5,lids:.3,lipRaise:1},
  desconfiado:{smile:-.1,browUp:-.28,browIn:.4,lids:.42},
  dor:{jaw:.3,smile:-.6,browUp:-.6,browIn:1,lids:.72},
  dormindo:{lids:1,smile:.02},
};

export function applyFace(bones:Bones,f:FaceState):void{
  const rest=(n:BoneName):THREE.Vector3=>bones[n].userData.rest as THREE.Vector3;
  bones.jaw.rotation.x=f.jaw*.36;
  for(const[c,s]of[[bones.rightCorner,1],[bones.leftCorner,-1]]as[THREE.Bone,number][]){
    const r=c.userData.rest as THREE.Vector3;
    c.position.set(r.x+s*(f.smile*.0078-f.pucker*.009-f.jaw*.002),r.y+f.smile*.0068-f.jaw*.0075,r.z+Math.max(0,f.smile)*-.0026+f.pucker*.003);
  }
  for(const[b,s]of[[bones.rightBrow,1],[bones.leftBrow,-1]]as[THREE.Bone,number][]){
    const r=b.userData.rest as THREE.Vector3;
    b.position.set(r.x-s*f.browIn*.0045,r.y+f.browUp*.0058,r.z+f.browIn*.0012);
    b.rotation.z=s*(f.browIn*.3-f.browSad*.42);
  }
  const lidRest=f.lids*.62-f.wide*.1;
  bones.rightLid.rotation.x=bones.leftLid.rotation.x=lidRest;
  const u=rest('upperLip');
  bones.upperLip.position.set(u.x,u.y+f.lipRaise*.004+f.jaw*.0012,u.z+f.lipRaise*.001);
}

// ---- the API for animators --------------------------------------------------------------
export interface Pose{[joint:string]:Partial<{x:number;y:number;z:number}>}
const _t=new THREE.Vector3(),_v=new THREE.Vector3(),_d=new THREE.Vector3();

export interface HumanRig{
  bones:Bones;
  // Set joints (radians, bone names), clamped to what a person can do; then collisions resolved.
  setPose(pose:Pose):void;
  // The hand of `side` goes to a world point as far as the arm reaches (two-bone IK), the elbow
  // falling naturally down and out; the joints still obey ANATOMY and collisions.
  reachTo(side:'left'|'right',target:THREE.Vector3):boolean;
  // Head and eyes turn to a world point, within the neck's range; null looks ahead.
  lookAt(point:THREE.Vector3|null):void;
  setExpression(name:ExpressionName,amount?:number):void;
  blink(amount:number):void;
  // Speech: 0 closed .. 1 wide open, on top of the expression.
  setMouth(open:number):void;
  // Clamp + collisions now (also runs each frame on the character on screen).
  enforce():void;
  // Closes the fingers of a hand, 0 open .. 1 fist.
  grip(side:'left'|'right',amount:number):void;
  face:FaceState;
}
export function createRig(bones:Bones):HumanRig{
  const face:FaceState={...NEUTRAL};
  let blinkAmt=0,mouth=0;
  const syncFace=():void=>{
    const f={...face,lids:Math.max(face.lids,blinkAmt),jaw:Math.max(face.jaw,mouth)};
    applyFace(bones,f);
  };
  const rig:HumanRig={
    bones,face,
    setPose(pose){
      for(const name of Object.keys(pose)){
        const b=bones[name as BoneName];if(!b)throw new Error('osso desconhecido: '+name);
        const v=pose[name];
        b.rotation.set(v.x??b.rotation.x,v.y??b.rotation.y,v.z??b.rotation.z);
      }
      rig.enforce();
    },
    enforce(){
      enforceAnatomy(bones);
      bones.root.updateWorldMatrix(true,true);
      if(resolveBodyCollisions(bones)){enforceAnatomy(bones);bones.root.updateWorldMatrix(false,true);}
    },
    reachTo(side,target){
      const arm=bones[side==='left'?'leftArm':'rightArm'],fore=bones[side==='left'?'leftForearm':'rightForearm'];
      arm.parent!.updateWorldMatrix(true,false);
      // the target in the shoulder's own frame
      _inv.copy(arm.parent!.matrixWorld).invert();
      _t.copy(target).applyMatrix4(_inv).sub(arm.position);
      const hand=bones[side==='left'?'leftHand':'rightHand'];
      const U=fore.position.length(),F=hand.position.length();
      const dist=_t.length(),reach=U+F-.002;
      const ok=dist<=reach;
      const L=Math.min(reach,Math.max(Math.abs(U-F)+.01,dist));
      // the elbow's bend, by the law of cosines
      const cosE=(U*U+F*F-L*L)/(2*U*F);
      const elbow=Math.PI-Math.acos(Math.max(-1,Math.min(1,cosE)));
      fore.rotation.set(-elbow,0,0);
      // where that leaves the hand with the shoulder at rest, then the turn that aims it at the target
      _v.copy(hand.position).applyEuler(fore.rotation).add(fore.position).normalize();
      arm.quaternion.setFromUnitVectors(_v,_d.copy(_t).normalize());
      rig.enforce();
      return ok;
    },
    lookAt(point){
      if(!point){bones.head.rotation.set(0,0,0);bones.leftEye.rotation.set(0,0,0);bones.rightEye.rotation.set(0,0,0);return;}
      bones.head.parent!.updateWorldMatrix(true,false);
      _inv.copy(bones.head.parent!.matrixWorld).invert();
      _t.copy(point).applyMatrix4(_inv).sub(bones.head.position);
      _t.y-=.18;                                          // from the eyes, not the neck
      const yaw=Math.atan2(_t.x,_t.z),pitch=-Math.atan2(_t.y,Math.hypot(_t.x,_t.z));
      const r=ANATOMY.head!;
      bones.head.rotation.set(clamp(pitch*.75,r.x),clamp(yaw*.8,r.y),0);
      // the eyes make up the remainder, within their own small range
      const ey=Math.max(-.5,Math.min(.5,yaw-bones.head.rotation.y)),ex=Math.max(-.4,Math.min(.4,pitch-bones.head.rotation.x));
      bones.leftEye.rotation.set(ex,ey,0);bones.rightEye.rotation.set(ex,ey,0);
    },
    setExpression(name,amount=1){
      const e=EXPRESSIONS[name];if(!e)throw new Error('expressão desconhecida: '+name);
      for(const k of Object.keys(NEUTRAL) as (keyof FaceState)[])face[k]=NEUTRAL[k]+((e[k]??NEUTRAL[k])-NEUTRAL[k])*amount;
      syncFace();
    },
    blink(amount){blinkAmt=amount;syncFace();},
    setMouth(open){mouth=open;syncFace();},
    grip(side,amount){
      bones[side==='left'?'leftFingers':'rightFingers'].rotation.x=-1.6*amount;
      bones[side==='left'?'leftThumb':'rightThumb'].rotation.x=-.8*amount;
    },
  };
  syncFace();
  return rig;
}
