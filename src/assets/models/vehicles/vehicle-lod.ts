import * as THREE from 'three';
import {bakeGeometry,bakedMat} from '../bake.ts';

// Distance LOD for road vehicles. A detailed car is ~17 meshes (body, glass, doors,
// wheels, lights, steering wheel…) — ~17 draw calls each, the biggest share of the city's
// draws. Past VEHICLE_LOD_DIST the whole vehicle swaps to ONE baked mesh (bake.ts): same
// shape and colours, a single draw. Up close (and whenever the player could notice: the
// car they drive is always near the camera) the full detailed model is shown.
//
// Live parts stay OUTSIDE the LOD, always drawn: anything flagged userData.lodKeep (the
// police light bar that blinks, the headlight beam) and anything added later (the seated
// driver, custom parts). A customised car (paint/rims/spoiler…) just keeps full detail
// (disableVehicleLod) so its baked copy never shows stale colours.

export const VEHICLE_LOD_DIST=38; // metres

// Baked geometry is shared between vehicles of the same model + colour.
// Broad contact on the paving between shadow-map updates. This belongs
// only to the near LOD and follows the pitch and roll of the wheel contacts.
let shadeMaterial:THREE.MeshBasicMaterial|undefined;
const shadeGeometry=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
function chassisShade(key:string){
  if(!shadeMaterial){
    const canvas=document.createElement('canvas');canvas.width=64;canvas.height=128;
    const ctx=canvas.getContext('2d')!;
    const pixels=ctx.createImageData(64,128);
    for(let j=0;j<128;j++)for(let i=0;i<64;i++){
      const d=((i-31.5)/31)**4+((j-63.5)/63)**6;
      pixels.data[4*(j*64+i)+3]=Math.round(167*Math.max(0,1-d)**2);
    }
    ctx.putImageData(pixels,0,0);
    shadeMaterial=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false});
  }
  const shade=new THREE.Mesh(shadeGeometry,shadeMaterial);
  const bike=key.startsWith('bike:'),pickup=key.startsWith('hilux:');
  shade.scale.set(bike?.82:2.73,1,bike?2.7:pickup?6.7:5.95);
  shade.position.y=.044;
  return shade;
}

const cache=new Map<string,THREE.BufferGeometry|null>();

/** Wrap a finished vehicle's static parts in a THREE.LOD (detail near, one mesh far). */
export function addVehicleLod(g: THREE.Object3D,key: string): void{
  if(g.userData.lod)return;
  const detail=new THREE.Group();
  detail.name='lod-detail';
  for(const c of [...g.children])if(!c.userData.lodKeep)detail.add(c);
  let geo=cache.get(key);
  if(geo===undefined){geo=bakeGeometry(detail);cache.set(key,geo);}
  if(typeof document!=='undefined'){
    const contact=chassisShade(key);detail.add(contact);g.userData.contactShade=contact;
  }
  const lod=new THREE.LOD();
  lod.name='vehicle-lod';
  lod.addLevel(detail,0);
  if(geo){
    const low=new THREE.Mesh(geo,bakedMat);
    low.name='lod-low';
    low.castShadow=true;
    lod.addLevel(low,VEHICLE_LOD_DIST,.08);
  }
  g.add(lod);
  g.userData.lod=lod;
  g.userData.lodDetail=detail;
}

/** Always show the detailed model from now on (customised / player-modified vehicles). */
export function disableVehicleLod(g: THREE.Object3D): void{
  const lod=g.userData.lod as THREE.LOD|undefined;
  if(!lod||lod.levels.length<2)return;
  lod.levels[1].distance=Infinity;
}
