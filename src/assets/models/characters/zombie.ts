import * as THREE from 'three';
import {matte} from '../matte.ts';
import {buildToonPlayer} from './pedestrian.ts';
import {bakeGeometry,bakedMat} from '../bake.ts';

// A ZOMBIE — one of the buried rednecks, risen (the story's third mission,
// js/story/zombies.ts). The same body as everyone, with grey-green rotten skin,
// torn filthy flannel, blood soaked over the chest, the face and one forearm, and
// dead red eyes; the body is left a little crooked (one shoulder hanging, the head
// lolling) — the AI poses the outstretched arms every frame.
//
// Kept cheap: the doll is one skinned mesh, and the gore on each bone (head, chest,
// forearm) is baked into ONE small mesh per bone — 4 draw calls per zombie.

const flannel=[0x5a2a26,0x3a4632,0x4f4524,0x2e3a4c];
const denim=[0x2e3a4a,0x3a3f46,0x33302a];
const SKIN=0x7f9a6e;                                    // rotten grey-green
const bloodM=matte({color:0x6a0d0d});
const darkBloodM=matte({color:0x3d0707});
const boneM=matte({color:0xe8e3d2});

const pick=(a: number[])=>a[Math.floor(Math.random()*a.length)];

// Bake a few boxes (bone-local) into one vertex-coloured mesh and hang it on `bone`.
function gore(bone: THREE.Object3D,parts: [THREE.Material,[number,number,number],[number,number,number]][]): void{
  const tmp=new THREE.Group();
  for(const[m,size,pos]of parts){
    const b=new THREE.Mesh(new THREE.BoxGeometry(...size),m);b.position.set(...pos);tmp.add(b);
  }
  const geo=bakeGeometry(tmp);if(!geo)return;
  const mesh=new THREE.Mesh(geo,bakedMat);mesh.castShadow=false;
  bone.add(mesh);
}

function build(): THREE.Group{
  const g=buildToonPlayer({color:pick(flannel),pantsColor:pick(denim),skin:SKIN,eyes:0xd11f1f});
  const l=g.userData.limbs;
  const spine=l.head.parent as THREE.Object3D;
  // chest: a soaked patch, a torn hole with a rib showing, drips down the belly
  gore(spine,[
    [bloodM,[.2,.17,.016],[.02,.03,.135]],
    [darkBloodM,[.08,.08,.018],[-.06,.09,.14]],
    [boneM,[.07,.016,.02],[-.06,.1,.146]],
    [bloodM,[.05,.15,.016],[.07,-.11,.125]],
  ]);
  // head: red eyes, a bloody mouth, a gash on the scalp
  gore(l.head,[
    [bloodM,[.05,.024,.012],[0,.078,.155]],
    [darkBloodM,[.07,.016,.12],[.025,.266,.025]],
  ]);
  // one forearm chewed up
  gore(l.rightForearm,[
    [bloodM,[.085,.13,.085],[0,-.09,0]],
    [boneM,[.022,.07,.022],[0,-.18,.028]],
  ]);
  g.userData.zombie=true;
  return g;
}

export default {category:'Personagens',label:'Zumbi',build};
