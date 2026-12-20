import * as THREE from 'three';
import {scene} from '@/core/engine.ts';
import {state} from '@/core/state.ts';
import {SHIRT_COLORS,SKIN_TONES,HAIR_COLORS,PANTS_COLORS} from '@/core/palette.ts';
import bodies from '../../../data/characters.json';
import {BONE_COUNT,buildBones,createRig,type HumanRig} from './human-rig.ts';

// PEOPLE. The player and every NPC are the same body: one smooth skin with no visible joints,
// baked from the MakeHuman mesh (CC0) by tools/bake-characters.ts (npm run bake:characters) into src/data/characters.json,
// one SkinnedMesh = one draw call. Its vertices are shared by everyone; a person only owns
// their bones and a material holding the colours of their clothes, skin, hair and eyes.
// Three levels of detail swap by distance, so a crowd stays cheap on a phone: the full face
// and fingers exist only near the camera.
//
// The rig (human-rig.ts): userData.limbs are the bones the game's animations rotate, under the
// same names as ever; userData.rig is the API with the human rules (setPose, reachTo, lookAt,
// setExpression...), and every frame what is seen near the camera is held to those rules.
// userData.mouth stays the cut-scenes' talking control: .visible and .scale.y open the jaw.

const REGIONS=14;
const R={skin:0,shirt:1,pants:2,shoe:3,hair:4,lips:5,sclera:6,iris:7,pupil:8,brow:9,mouth:10,teeth:11,belt:12,sole:13};
const skinColors=SKIN_TONES,pantsColors=PANTS_COLORS,hairColors=HAIR_COLORS;
const shoeColors=[0x111117,0x33251e,0xe8e3d2,0x1f2733];
const irisColors=[0x3a2413,0x3a2413,0x4e3118,0x5b4426,0x35502f,0x35566e];
const LIPSTICK=0xb8324e;
// Shared wardrobe vocabulary — lives in the central palette (js/core/palette.ts).
export const shirtColors=SHIRT_COLORS;
function pickOf(arr: number[]): number{return arr[Math.floor(Math.random()*arr.length)];}

// ---- the shared geometry: decoded once, on the first person ----
type Sex='male'|'female';
const LOD_NEAR=13,LOD_FAR=42;     // metres
const shared:Partial<Record<Sex,THREE.BufferGeometry[]>>={};
function bytes(s: string): Uint8Array{const b=atob(s),o=new Uint8Array(b.length);for(let i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o;}
const SPHERE=new THREE.Sphere(new THREE.Vector3(0,.9,0),1.5);  // room for any pose (no per-vertex bounds at spawn)
function lodsOf(sex: Sex): THREE.BufferGeometry[]{
  const hit=shared[sex];if(hit)return hit;
  const d=(bodies as unknown as Record<Sex,{scale:number;position:string;normal:string;part:string;shade:string;face:string;skinIndex:string;skinWeight:string;lods:string[]}>)[sex];
  const raw=bytes(d.position),pos=new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2);
  const position=new Float32Array(pos.length);for(let i=0;i<pos.length;i++)position[i]=pos[i]/d.scale;
  const nr=bytes(d.normal);
  const attrs:Record<string,THREE.BufferAttribute>={
    position:new THREE.BufferAttribute(position,3),
    normal:new THREE.BufferAttribute(new Int8Array(nr.buffer,nr.byteOffset,nr.byteLength),3,true),
    aPart:new THREE.BufferAttribute(bytes(d.part),1),
    aShade:new THREE.BufferAttribute(bytes(d.shade),1,true),
    aFace:new THREE.BufferAttribute(bytes(d.face),2,true),
    skinIndex:new THREE.Uint8BufferAttribute(bytes(d.skinIndex),4),
    skinWeight:new THREE.BufferAttribute(bytes(d.skinWeight),4,true),
  };
  const list=d.lods.map(l=>{
    const g=new THREE.BufferGeometry();
    for(const[k,a]of Object.entries(attrs))g.setAttribute(k,a);
    const ix=bytes(l);g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix.buffer,ix.byteOffset,ix.byteLength/2),1));
    g.boundingSphere=SPHERE.clone();
    return g;
  });
  shared[sex]=list;
  return list;
}

// The bind pose is the same for everybody: computed once.
let boneInverses:THREE.Matrix4[]|null=null;

// The paint: what colour a point of the body is, from where it sits in the rest pose. Per pixel,
// so the hem of a sleeve, the line of the lips and an eyebrow are crisp at any distance, and
// the mouth (which opens by stretching the skin between the lips) widens with the jaw.
const M=(bodies as unknown as {rig:{marks:Record<string,number>}}).rig.marks;
const f=(n: number): string=>n.toFixed(4);
const PAINT=/* glsl */`
  uniform vec3 uRegion[${REGIONS}];uniform float uFem;
  varying vec3 vRest;varying float vPart;varying float vShade;varying vec2 vFace;
  float gloss=1.;
  vec3 paint(){
    vec3 q=vRest;float ax=abs(q.x);
    if(vPart>5.5){
      if(vPart>11.5){gloss=.5;return vec3(.42,.12,.13);}             // tongue
      if(vPart>10.5){gloss=.3;return uRegion[11];}                   // teeth
      gloss=.3;return vPart>7.5?uRegion[8]:vPart>6.5?uRegion[7]:uRegion[6];
    }
    if(vPart>2.5){                                                    // hair
      gloss=.55;
      return uRegion[4]*(.84+.28*sin(q.x*520.+sin(q.y*90.)*2.+q.z*140.)*sin(q.y*70.+q.x*60.));
    }
    if(vPart>.5){
      if(q.y>${f(M.sleeveY)}){return uRegion[1]*(abs(q.y-${f(M.sleeveY+.006)})<.0045?.72:1.);} // the sleeve and its hem
      gloss=.74;return uRegion[0];
    }
    if(q.y>${f(M.neckY-.03)}+pow(ax/.075,2.)*.05-.03*smoothstep(.02,.1,q.z)){
      // the face: lips and the inside of the mouth (their masks are baked), then brows
      if(vFace.y>.5){gloss=.9;return uRegion[10];}
      vec3 s=uRegion[0];
      gloss=.74;
      float u=ax-${f(M.eyeX)},arch=${f(M.eyeY+.0235)}-u*u*5.,th=(uFem>.5?.0019:.003)*(1.-smoothstep(.0,.03,abs(u+.002))*.62);
      if(q.z>0.&&ax>${f(M.eyeX-.022)}&&ax<${f(M.eyeX+.027)}&&abs(q.y-arch)<th)return uRegion[9];
      float blush=exp(-((ax-.045)*(ax-.045)+(q.y-${f(M.mouthY+.04)})*(q.y-${f(M.mouthY+.04)}))/.0007);
      s*=mix(vec3(1.),vec3(1.06,.95,.93),clamp(blush,0.,1.));
      float l=smoothstep(.35,.65,vFace.x);
      if(l>0.){gloss=mix(gloss,.42,l);s=mix(s,uRegion[5],l);}
      return s;
    }
    if(q.y>${f(M.beltTop)})return uRegion[1];
    if(q.y>${f(M.beltLow)}){gloss=.6;return uRegion[12];}
    if(q.y>${f(M.shoeY)})return uRegion[2];
    gloss=.68;
    return q.y>.014?uRegion[3]:uRegion[13];
  }`;
function bodyMaterial(colors: THREE.Color[],fem: {value:number}): THREE.MeshStandardMaterial{
  const m=new THREE.MeshStandardMaterial({roughness:.82,metalness:0});
  m.onBeforeCompile=s=>{
    s.uniforms.uRegion={value:colors};s.uniforms.uFem=fem;
    s.vertexShader=s.vertexShader
      .replace('#include <common>',`#include <common>
        attribute float aPart;attribute float aShade;attribute vec2 aFace;varying vec3 vRest;varying float vPart;varying float vShade;varying vec2 vFace;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vRest=position;vPart=aPart;vShade=aShade*1.2;vFace=aFace;`);
    s.fragmentShader=s.fragmentShader
      .replace('#include <common>','#include <common>\n'+PAINT)
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=paint()*vShade;')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor*=gloss;');
  };
  m.customProgramCacheKey=()=>'person';
  return m;
}

export interface PersonOptions{color?: number;pantsColor?: number;skin?: number;shoe?: number;hair?: number;eyes?: number;female?: boolean}

export function buildToonPlayer({color=0x19e3ff,pantsColor,skin,shoe,hair,eyes,female}: PersonOptions={}): THREE.Group{
  skin=skin??pickOf(skinColors);
  const pants=pantsColor??pickOf(pantsColors);
  const shoeColor=shoe??pickOf(shoeColors);
  const hairColor=hair??pickOf(hairColors);
  const irisColor=eyes??pickOf(irisColors);

  const colors=Array.from({length:REGIONS},()=>new THREE.Color());
  const skinC=new THREE.Color(skin);
  colors[R.shirt].set(color);colors[R.pants].set(pants);colors[R.shoe].set(shoeColor);colors[R.skin].copy(skinC);
  colors[R.hair].set(hairColor);colors[R.brow].set(hairColor).multiplyScalar(.72);
  colors[R.lips].copy(skinC).lerp(new THREE.Color(0xa8413f),.5);
  colors[R.sclera].set(0xe8e4dc);colors[R.iris].set(irisColor);colors[R.pupil].set(0x050505);
  colors[R.mouth].set(0x230a0a);colors[R.teeth].set(0xe9e4d6);colors[R.belt].set(0x17130f);colors[R.sole].set(0x0e0e10);

  const {bones,list,root}=buildBones();
  const fem={value:0};
  const mat=bodyMaterial(colors,fem);
  const mesh=new THREE.SkinnedMesh(lodsOf('male')[0],mat);
  mesh.castShadow=true;
  mesh.add(root);
  mesh.boundingSphere=SPHERE.clone();
  if(!boneInverses){
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(list));
    boneInverses=mesh.skeleton.boneInverses;
  }else mesh.bind(new THREE.Skeleton(list,boneInverses),new THREE.Matrix4());
  if(list.length!==BONE_COUNT)throw new Error('skeleton mismatch');

  const g=new THREE.Group();
  g.add(mesh);

  // Talking mouth: read each frame below (a plain control, it draws nothing).
  const mouth=new THREE.Object3D();mouth.visible=false;
  g.add(mouth);
  const rig:HumanRig=createRig(bones);
  const blinkAt=Math.random()*5;
  let lod=0,talking=false;
  const pos=new THREE.Vector3();
  // Per frame, only for a person actually drawn: pick the detail (for the next frame, this
  // one's geometry is already bound), hold the near ones to the human rules, move the face.
  mesh.onBeforeRender=(_r,_s,camera)=>{
    pos.setFromMatrixPosition(mesh.matrixWorld);
    const d=pos.distanceTo(camera.position);
    const want=d<LOD_NEAR?0:d<LOD_FAR?1:2;
    if(want!==lod){lod=want;mesh.geometry=lodsOf(g.userData.npcFemale?'female':'male')[lod];}
    if(d<LOD_FAR){
      rig.enforce();
      if(d<LOD_NEAR){
        if(mouth.visible)rig.setMouth(Math.min(1,(mouth.scale.y-1)/5*.75));
        else if(talking)rig.setMouth(0);
        talking=mouth.visible;
        const t=(state.time+blinkAt)%4.3;
        rig.blink(t<.13?1-Math.abs(t-.065)/.065:0);
      }
    }
    mesh.skeleton.update();
  };

  g.userData.mouth=mouth;
  g.userData.bodyMesh=mesh;
  g.userData.rig=rig;

  // rig API: limbs are BONES under the same names (the gore layer collapses `head`).
  g.userData.limbs={
    head:bones.head,
    leftArm:bones.leftArm,rightArm:bones.rightArm,leftForearm:bones.leftForearm,rightForearm:bones.rightForearm,
    leftLeg:bones.leftLeg,rightLeg:bones.rightLeg,leftCalf:bones.leftCalf,rightCalf:bones.rightCalf,
    leftHand:bones.leftHand,rightHand:bones.rightHand,leftFoot:bones.leftFoot,rightFoot:bones.rightFoot,
  };
  g.userData.rootBone=root; // the gore layer collapses it when a body is blown apart
  g.userData.fadeMats=[mat];

  // Runtime re-clothing (clothing store): just the colours, the geometry is shared.
  g.userData.clothing={shirt:color,pants,shoe:shoeColor,skin};
  g.userData.hairColor=hairColor;
  g.userData.bodyColors=colors;
  g.userData.bodyFem=fem;
  g.userData.setClothing=(cols: {shirt?: number;pants?: number;shoe?: number})=>{
    const c=Object.assign(g.userData.clothing,cols) as Record<string,number>;
    colors[R.shirt].set(c.shirt);colors[R.pants].set(c.pants);colors[R.shoe].set(c.shoe);
  };
  if(female)addFemaleLook(g);
  return g;
}

// Padrão de modelo: build() puro; descriptor pro model-viewer (descoberta automática).
export default {category:'Personagens',label:'Pedestre',build:buildToonPlayer};

// Gameplay uses makePed(color,pantsColor) and expects the ped already in the scene.
export function makePed(color: number,pantsColor?: number): THREE.Group{
  const g=buildToonPlayer({color,pantsColor});scene.add(g);return g;
}

// The player's doll (hidden in first person; seen in story cut-scenes).
export function makePlayerPed(color: number): THREE.Group{
  const g=buildToonPlayer({color});scene.add(g);return g;
}

// The female body — MANDATORY for every female NPC: her own shape and long hair, lipstick,
// finer brows. Same skeleton, same draw call; idempotent.
export function addFemaleLook(g: THREE.Object3D): void{
  g.userData.npcFemale=true;
  if(g.userData.femaleLook)return;
  g.userData.femaleLook=true;
  const body=g.userData.bodyMesh as THREE.SkinnedMesh|undefined;
  if(body)body.geometry=lodsOf('female')[0];
  const colors=g.userData.bodyColors as THREE.Color[]|undefined;
  if(colors)colors[R.lips].set(LIPSTICK);
  (g.userData.bodyFem as {value:number}|undefined)&&((g.userData.bodyFem as {value:number}).value=1);
}

// A person for a video scene: the game's standard body with its rig, placed by the caller.
// (fotossintese scenes reach it through __test.filmKit().makePerson)
export function makePerson(opts: PersonOptions={}): THREE.Group{
  return buildToonPlayer(opts);
}
