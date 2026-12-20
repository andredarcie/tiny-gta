import * as THREE from 'three';
import {matte} from '../matte.ts';

// A single top-down atlas for the town. R = pool of light, G = shade around
// trunks and planted beds. It is populated once, as the street blocks load.
const size=2048;
const data=new Uint8Array(size*size*2);
const atlas=new THREE.DataTexture(data,size,size,THREE.RGFormat);
atlas.minFilter=atlas.magFilter=THREE.LinearFilter;
atlas.needsUpdate=true;
export const lightLevel=new THREE.Uniform(0);

function stamp(x:number,z:number,radius:number,channel:number,power:number){
  const u=x-5000+size/2,v=z-5000+size/2;
  for(let j=Math.max(1,Math.floor(v-radius));j<=Math.min(size-2,v+radius);j++){
    for(let i=Math.max(1,Math.floor(u-radius));i<=Math.min(size-2,u+radius);i++){
      const falloff=1-((i+.5-u)**2+(j+.5-v)**2)/(radius*radius);
      if(falloff<=0)continue;
      const k=(j*size+i)*2+channel;
      data[k]=Math.min(255,data[k]+Math.round(power*falloff**3));
    }
  }
}
export function streetLight(x:number,z:number,radius=15,power=210){
  stamp(x,z,radius,0,power);
}
export function treeShade(x:number,z:number,scale=1){
  stamp(x,z,5*scale,1,123);
  stamp(x,z,2*scale,1,149);
}

// The grain follows world coordinates, crossing the UV seams of the street
// ribbons. Mipmaps keep the small aggregate from shimmering on the move.
function aggregate(){
  const n=256,noise=new Uint8Array(n*n);
  let state=153;
  for(let i=0;i<noise.length;i++){
    state=Math.imul(state,1664525)+1013904223|0;
    noise[i]=state>>>24;
  }
  const texture=new THREE.DataTexture(noise,n,n,THREE.RedFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;texture.needsUpdate=true;
  return texture;
}
const grit=aggregate();

export function pavement(opts:THREE.MeshLambertMaterialParameters){
  const material=matte(opts);
  material.onBeforeCompile=shader=>{
    shader.uniforms.illumination={value:atlas};
    shader.uniforms.grit={value:grit};
    shader.uniforms.lamps=lightLevel;
    shader.vertexShader='varying vec2 groundXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ngroundXZ=(modelMatrix*vec4(position,1.)).xz;');
    shader.fragmentShader=`
      varying vec2 groundXZ;
      uniform sampler2D illumination,grit;
      uniform float lamps;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 pool=texture2D(illumination,(groundXZ-5000.)/2048.+.5).rg;
      float coarse=texture2D(grit,groundXZ/525.).r-.5;
      float medium=texture2D(grit,groundXZ/61.).r-.5;
      float fine=texture2D(grit,groundXZ/5.7).r-.5;
      float dust=texture2D(grit,groundXZ/1.16).r-.5;
      diffuseColor.rgb*=.94+.27*coarse+.22*medium+.46*fine+.38*dust;
      diffuseColor.rgb*=1.-pool.g*.64;
    `).replace('#include <opaque_fragment>',`
      outgoingLight+=diffuseColor.rgb*vec3(1.9,1.02,.36)*pool.r*lamps;
      #include <opaque_fragment>
    `);
  };
  return material;
}

// Mark the light sources before geometry batching. The lenses retain a
// shared HDR material and the halo comes from the night bloom pass.
export const lantern=matte({color:0xfff1cc,emissive:0xffd08a,emissiveIntensity:.12});
export function collectLighting(mesh:THREE.Mesh){
  if(mesh.material!==lantern&&!mesh.userData.treeBase)return;
  const e=mesh.matrixWorld.elements;
  if(mesh.material===lantern)streetLight(e[12],e[14],e[13]-mesh.parent!.matrixWorld.elements[13]>6?15:9,126);
  else treeShade(e[12],e[14],mesh.userData.treeBase);
}

// Each pane carries a stable room index, so windows in the same block
// can light up independently without splitting the geometry into draws.
export function roomWindows(opts:THREE.MeshLambertMaterialParameters){
  const material=matte(opts);
  material.onBeforeCompile=shader=>{
    shader.uniforms.night=lightLevel;
    shader.vertexShader='attribute float room;varying float lamp;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nlamp=room;');
    shader.fragmentShader='varying float lamp;uniform float night;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        if(lamp>.01){
          float on=smoothstep(lamp*.82,lamp*.82+.15,night);
          vec3 tint=mix(vec3(1.,.48,.14),vec3(.82,.9,1.),step(.86,lamp));
          float indoor=.28+.9*lamp;
          #ifdef USE_MAP
            vec2 windowUV=vMapUv;
            float folds=.86+.10*sin(windowUV.x*51.)+.04*sin(windowUV.x*107.);
            float edge=min(1.-windowUV.x,windowUV.x);
            indoor*=folds*(.68+windowUV.y*.83)*(.54+.46*smoothstep(.0,.11,edge));
          #endif
          outgoingLight+=tint*on*indoor;
        }
        #include <opaque_fragment>
      `);
  };
  return material;
}
