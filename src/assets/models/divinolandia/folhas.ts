import * as THREE from 'three';
import {FOLIAGE_MEAN} from './copa.ts';
import {matte} from '../matte.ts';

// Different scales reuse a cluster of twigs. The alpha cutout participates
// in the shadow map, so light also falls through the gaps onto the paths.
function randomSequence(seed:number){
  let x=seed;
  return ()=>{x=Math.imul(1664525,x)+1013904223|0;return (x>>>0)/4294967296;};
}

function foliage(){
  if(typeof document==='undefined')return new THREE.Texture();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d')!,rand=randomSequence(913);
  ctx.lineCap='round';
  for(let i=0;i<44;i++){
    const angle=rand()*Math.PI*2;
    const r=35+Math.sqrt(rand())*161;
    const cx=256+Math.cos(angle)*r,cy=259+Math.sin(angle)*r*.8;
    ctx.beginPath();ctx.moveTo(256,382);
    ctx.quadraticCurveTo(256+(cx-256)*.4,cy+43,cx,cy);
    ctx.lineWidth=.8+rand()*1.8;
    ctx.strokeStyle='#63553f';ctx.stroke();
    const value=146+rand()*89+(290-cy)*.15;
    for(let j=0;j<29;j++){
      const a=rand()*Math.PI*2,d=Math.sqrt(rand())*54;
      const x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d;
      const length=5+rand()*10;
      const v=Math.min(255,Math.round(value+rand()*78-32));
      ctx.save();ctx.translate(x,y);ctx.rotate(a+rand()-.5);
      ctx.fillStyle='rgb('+v+','+v+','+Math.floor(v*.86)+')';
      ctx.beginPath();ctx.moveTo(-length,0);
      ctx.quadraticCurveTo(0,-length*.82,length,0);
      ctx.quadraticCurveTo(0,length*.61,-length,0);ctx.fill();
      ctx.restore();
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

const leafMap=foliage();
export function canopyMaterial(tint:THREE.ColorRepresentation){
  const m=matte({color:new THREE.Color(tint).multiplyScalar(1/FOLIAGE_MEAN),map:leafMap,
    side:THREE.DoubleSide,alphaTest:.32});
  // Cards on both sides of a branch borrow the enclosing crown's normal.
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  return m;
}

export function canopyGeometry(seed:number,count=28):THREE.BufferGeometry{
  const rand=randomSequence(seed*65291);
  const positions:number[]=[],normals:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let i=0;i<count;i++){
    const y=1-2*(i+.5)/count,a=i*2.39996+rand()*.5;
    const radius=Math.sqrt(1-y*y);
    const axis=new THREE.Vector3(Math.cos(a)*radius,y,Math.sin(a)*radius);
    const center=axis.clone().multiplyScalar(.43+rand()*.31);
    const w=.39+rand()*.26,h=w*(.87+.32*rand());
    const turn=a+rand()*1.45-.72,tilt=y*1.2+(rand()-.5)*1.12;
    const across=new THREE.Vector3(-Math.sin(turn),0,Math.cos(turn));
    const up=new THREE.Vector3(-Math.cos(turn)*Math.sin(tilt),Math.cos(tilt),-Math.sin(turn)*Math.sin(tilt));
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const p=center.clone().addScaledVector(across,w*u).addScaledVector(up,h*v);
      positions.push(p.x,p.y,p.z);
      p.normalize().addScaledVector(axis,.6);
      p.y=p.y*.7+.92+rand()*.42;
      p.normalize();normals.push(p.x,p.y,p.z);
      uv.push((u+1)/2,(v+1)/2);
    }
    const k=i*4;
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  return geo;
}

function barkTexture(){
  if(typeof document==='undefined')return new THREE.Texture();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!,rand=randomSequence(381);
  ctx.fillStyle='#d5cbbf';ctx.fillRect(0,0,256,256);
  for(let i=0;i<2300;i++){
    const x=rand()*256,y=rand()*256,l=rand()*65;
    ctx.lineWidth=.4+rand()*3;
    ctx.strokeStyle=rand()<.6?'rgba(41,33,27,.26)':'rgba(255,250,237,.32)';
    for(const offset of [0,-256]){
      ctx.beginPath();ctx.moveTo(x,y+offset);
      ctx.lineTo(x+rand()*5-2.5,y+offset+l*.46);
      ctx.lineTo(x+rand()*4-2,y+offset+l);ctx.stroke();
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

export const bark=matte({map:barkTexture(),color:0x836e5d});
