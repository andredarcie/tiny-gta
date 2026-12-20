import * as THREE from 'three';
import {matte} from '../matte.ts';
import {buildToonPlayer} from './pedestrian.ts';
import {bakeGeometry,bakedMat} from '../bake.ts';

// The village PRIEST of Pine Hollow (the story's third mission, js/story/priest.ts): the
// common body in a black cassock (black shirt and trousers), a white clerical collar, a
// gold cross on the chest and grey hair. The extras are baked into one mesh on the
// spine bone.

const collarM=matte({color:0xf4f1e8});
const goldM=matte({color:0xd7af4f});

function build(): THREE.Group{
  const g=buildToonPlayer({color:0x17151c,pantsColor:0x17151c,skin:0xe0b48c,hair:0x9a9a9a});
  const l=g.userData.limbs;
  const spine=l.head.parent as THREE.Object3D;
  const bake=(bone: THREE.Object3D,parts: [THREE.Material,[number,number,number],[number,number,number]][])=>{
    const tmp=new THREE.Group();
    for(const[m,size,pos]of parts){const b=new THREE.Mesh(new THREE.BoxGeometry(...size),m);b.position.set(...pos);tmp.add(b);}
    const geo=bakeGeometry(tmp);if(geo)bone.add(new THREE.Mesh(geo,bakedMat));
  };
  // collar at the neck, the cross hanging on the chest
  bake(spine,[
    [collarM,[.125,.026,.135],[0,.262,.012]],
    [goldM,[.018,.09,.012],[0,.09,.142]],
    [goldM,[.056,.016,.012],[0,.112,.142]],
  ]);
  return g;
}

export default {category:'Personagens',label:'Padre',build};
