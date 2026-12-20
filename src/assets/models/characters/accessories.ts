import * as THREE from 'three';

// Clothing-store accessories: small procedural hats + glasses sized to the player's tiny
// head and positioned in player-LOCAL space (the head is static relative to the body, so
// a fixed offset rides along with the player correctly, including aim turns). Variant 0 is
// always "none". Builders are pure; js/actors/player.ts attaches/removes them on the
// player group via applyPlayerClothing(). NPCs never use these.

// Fitted to the head (crown 1.785, half-width .08, eyes at y 1.665, face at z .15).
const HAT_Y=1.765, EYE_Y=1.668, EYE_Z=.148;

function m(color:number,rough=.7,metal=0):THREE.MeshStandardMaterial{
  return new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});
}

export function makeHat(variant:number):THREE.Object3D|null{
  if(!variant)return null;
  const g=new THREE.Group();
  const col=variant===2?0xc23b4e:0x1b1d24;            // 2 = red beanie, 1 = dark cap
  const crown=new THREE.Mesh(new THREE.SphereGeometry(.094,16,8,0,Math.PI*2,0,Math.PI/2),m(col));
  crown.scale.set(.98,variant===2?.95:.8,1.17);
  crown.position.set(0,HAT_Y-.03,.028);
  g.add(crown);
  if(variant===1){                                    // cap: flat brim in front
    const brim=new THREE.Mesh(new THREE.CylinderGeometry(.075,.08,.009,16),m(0x14161c));
    brim.scale.z=1.1;brim.position.set(0,HAT_Y-.032,.138);
    g.add(brim);
  }else{                                              // beanie: folded band
    const band=new THREE.Mesh(new THREE.CylinderGeometry(.096,.096,.036,18),m(0x9a2c3b));
    band.scale.z=1.17;band.position.set(0,HAT_Y-.032,.028);
    g.add(band);
  }
  g.traverse(o=>{(o as THREE.Mesh).castShadow=false;});
  return g;
}

export function makeGlasses(variant:number):THREE.Object3D|null{
  if(!variant)return null;
  const g=new THREE.Group();
  const lensM=m(variant===2?0x123a6b:0x0a0a0e,.25,.3); // 2 = blue tint, 1 = black shades
  for(const sx of[-1,1]){
    const lens=new THREE.Mesh(new THREE.BoxGeometry(.044,.03,.006),lensM);
    lens.position.set(sx*.031,EYE_Y,EYE_Z);
    g.add(lens);
    const temple=new THREE.Mesh(new THREE.BoxGeometry(.005,.005,.1),lensM);
    temple.position.set(sx*.08,EYE_Y,EYE_Z-.05);
    g.add(temple);
  }
  const bridge=new THREE.Mesh(new THREE.BoxGeometry(.026,.005,.006),lensM);
  bridge.position.set(0,EYE_Y+.008,EYE_Z);
  g.add(bridge);
  g.traverse(o=>{(o as THREE.Mesh).castShadow=false;});
  return g;
}
