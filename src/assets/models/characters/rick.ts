import * as THREE from 'three';
import {matte} from '../matte.ts';
import {buildToonPlayer} from './pedestrian.ts';

// Rick, the forest hippie hermit (secret mission — see js/story/rick.ts). The same body
// as everyone (userData.limbs + userData.mouth, so the cut-scene animates his arms and
// mouth) with a shaggy hippie look on the head bone: a mane and a beard of soft lumps and a
// red headband, in greens to match a life in nature.

const SHIRT=0x3f7d3a, PANTS=0x33502a;   // forest green (shirt + pants)
const HAIR=0x4a2f1a;                     // brown
const BAND=0xc2402e;                     // red headband (hippie touch)

// Lumps round the head (bone-local: the crown is at y .27, the face at z .15).
function addManeAndBeard(g: THREE.Group): void{
  const hairM=matte({color:HAIR,roughness:1});
  const mane=new THREE.Group();
  const lump=new THREE.IcosahedronGeometry(1,2);
  const blob=(rx:number,ry:number,rz:number,x:number,y:number,z:number,m:THREE.Material=hairM)=>{
    const b=new THREE.Mesh(lump,m);b.scale.set(rx,ry,rz);b.position.set(x,y,z);b.castShadow=true;mane.add(b);
  };
  blob(.092,.05,.112, 0,.262,-.012);        // shaggy top
  blob(.1,.2,.05, 0,.03,-.095);             // long mane down the back
  for(const sx of[-1,1])blob(.03,.14,.05, sx*.085,.09,-.015); // side locks
  blob(.05,.05,.03, 0,.083,.1);             // beard
  blob(.032,.05,.024, 0,.04,.1);            // beard tip
  for(const sx of[-1,1])blob(.016,.006,.008, sx*.013,.125,.118); // moustache
  const band=new THREE.Mesh(new THREE.TorusGeometry(.09,.0085,6,24),matte({color:BAND}));
  band.rotation.x=Math.PI/2;band.scale.set(.95,1.16,1);band.position.set(0,.235,-.008);band.castShadow=true;mane.add(band);
  mane.position.set(0,-.018,.04);
  (g.userData.limbs.head as THREE.Object3D).add(mane);
}

export function buildRick(): THREE.Group{
  const g=buildToonPlayer({color:SHIRT,pantsColor:PANTS,hair:HAIR});
  addManeAndBeard(g);
  return g;
}

// Padrão de modelo: descriptor pro model-viewer (descoberta automática).
export default {category:'Personagens',label:'Rick (hippie)',build:buildRick};
