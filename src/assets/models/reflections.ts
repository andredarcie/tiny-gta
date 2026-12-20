import * as THREE from 'three';

// Shared reflection probe for small pieces of polished metal, body paint and
// glass. A low skyline, trees, windows and a bright band of sky give curved
// surfaces a horizon to reflect without rendering the city six extra times.
function townProbe(){
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');
  c.width=512;c.height=256;
  const ctx=c.getContext('2d')!;
  const g=ctx.createLinearGradient(0,0,0,256);
  for(const [p,tint] of [[0,'#649cd9'],[.35,'#aed2f3'],[.47,'#ffffff'],[.51,'#b9ada2'],[.59,'#716961'],[1,'#302d29']] as const){
    g.addColorStop(p,tint);
  }
  ctx.fillStyle=g;ctx.fillRect(0,0,512,256);
  let s=4741;
  const random=()=>{s=(s*16807)%2147483647;return s/2147483647;};
  for(let x=0;x<512;){
    const width=6+Math.floor(random()*21),h=6+Math.floor(random()*32);
    if(random()<.35){
      ctx.fillStyle='#233025';
      for(let i=0;i<10;i++){
        ctx.beginPath();ctx.arc(x+random()*width,128-random()*h,3+random()*5,0,Math.PI*2);ctx.fill();
      }
    }else{
      ctx.fillStyle=random()<.5?'#514a43':'#201f22';
      ctx.fillRect(x,130-h,width,h);
      ctx.fillStyle='#998475';
      for(let k=x+2;k<x+width-2;k+=5)ctx.fillRect(k,134-h,2,4);
    }
    x+=width+Math.floor(random()*9);
  }
  const map=new THREE.CanvasTexture(c);
  map.mapping=THREE.EquirectangularReflectionMapping;map.colorSpace=THREE.SRGBColorSpace;
  return map;
}
const probe=townProbe();
const surfaces=new Map<THREE.MeshStandardMaterial,number>();
let illumination=1;
export function polished(opts:THREE.MeshStandardMaterialParameters,strength=1){
  const material=new THREE.MeshStandardMaterial({...opts,envMap:probe,envMapIntensity:illumination*strength});
  surfaces.set(material,strength);
  return material;
}
export function setReflectionLight(intensity:number){
  illumination=intensity;
  for(const [surface,gain] of surfaces)surface.envMapIntensity=gain*illumination;
}
