import * as THREE from 'three';
import {matte} from '../matte.ts';
import {buildToonPlayer} from './pedestrian.ts';
import {scene} from '@/core/engine.ts';

// Rural NPC ("redneck"): the same body as the player / street peds, only varying the
// clothes — flannel shirt + denim pants — topped with a trucker cap or a straw hat (or
// bareheaded). build() is pure (on the origin, facing +z); makeRedneck() adds one to the
// scene. The hats ride on the head bone.
const flannelColors=[0x8a3030,0x3f5a3a,0x6b5526,0x394f6e,0x6a2f2f,0x55402a,0x7a4a24];
const denimColors=[0x39507a,0x2e3a4a,0x46566a,0x3a3f46,0x4a4a52];
const capColors=[0x6a2f2f,0x394f3a,0x2e3a4a,0x4a4636,0x5a5247,0x7a3320];
const strawM=matte({color:0xc8a85a,roughness:.95});
const hatBandM=matte({color:0x3a2a1a,roughness:.9});

const pick=(a: number[])=>a[Math.floor(Math.random()*a.length)];

// trucker/baseball cap: a rounded crown with a forward brim
function addCap(g: THREE.Group,color: number): void{
  const m=matte({color,roughness:.9});
  const head=g.userData.limbs.head as THREE.Object3D;
  const crown=new THREE.Mesh(new THREE.SphereGeometry(.094,16,8,0,Math.PI*2,0,Math.PI/2),m);
  crown.scale.set(.98,.82,1.17);crown.position.set(0,.222,.022);crown.castShadow=true;head.add(crown);
  const brim=new THREE.Mesh(new THREE.CylinderGeometry(.075,.08,.009,16),m);
  brim.scale.z=1.1;brim.position.set(0,.219,.132);head.add(brim);
}

// wide-brim straw hat with a dark band
function addStrawHat(g: THREE.Group): void{
  const head=g.userData.limbs.head as THREE.Object3D;
  const brim=new THREE.Mesh(new THREE.CylinderGeometry(.24,.25,.012,24),strawM);
  brim.position.set(0,.232,.024);brim.castShadow=true;head.add(brim);
  const crown=new THREE.Mesh(new THREE.CylinderGeometry(.08,.098,.11,20),strawM);
  crown.scale.z=1.15;crown.position.set(0,.287,.024);crown.castShadow=true;head.add(crown);
  const band=new THREE.Mesh(new THREE.CylinderGeometry(.097,.1,.024,20),hatBandM);
  band.scale.z=1.15;band.position.set(0,.249,.024);head.add(band);
}

export function buildRedneck(opts: {color?: number; pants?: number}={}): THREE.Group{
  const color=opts.color??pick(flannelColors);
  const pants=opts.pants??pick(denimColors);
  const g=buildToonPlayer({color,pantsColor:pants});
  const r=Math.random();
  if(r<.5)addCap(g,pick(capColors));
  else if(r<.78)addStrawHat(g);
  // else: bareheaded (the doll already has hair)
  return g;
}

export default {category:'Personagens',label:'Caipira',build:buildRedneck};

export function makeRedneck(opts?: {color?: number; pants?: number}): THREE.Group{
  const g=buildRedneck(opts);scene.add(g);return g;
}
