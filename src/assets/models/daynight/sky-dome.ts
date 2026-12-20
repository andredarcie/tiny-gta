import * as THREE from 'three';

// Continuous sky in world directions. One tile of random values supplies all
// scales of the cloud field. Filtering the tile also stabilises the horizon.
function weatherNoise(){
  const data=new Uint8Array(256*256);
  let seed=8097;
  for(let i=0;i<data.length;i++){
    seed=Math.imul(1664525,seed)+1013904223|0;
    data[i]=seed>>>24;
  }
  const tex=new THREE.DataTexture(data,256,256,THREE.RedFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=tex.minFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

const fragmentShader=`
  varying vec3 direction;
  uniform vec3 stops[5], cloudTint, sunlight, toSun;
  uniform float time;
  uniform sampler2D weather;
  float sampleCloud(vec2 p){
    vec2 tile=floor(p), f=fract(p);
    return texture2D(weather,(tile+f*f*(3.-2.*f)+.5)/256.).r;
  }
  float density(vec2 p){
    mat2 rotateScale=mat2(1.67,1.24,-1.24,1.67);
    float d=0., weight=.5;
    for(int i=0;i<6;i++){
      d+=weight*sampleCloud(p);
      p=rotateScale*p+vec2(5.7,3.);
      weight*=.53;
    }
    return d;
  }
  void main(){
    vec3 d=normalize(direction);
    float h=max(d.y,0.);
    float day=smoothstep(-.14,.12,toSun.y);
    float sunset=1.-smoothstep(.0,.50,abs(toSun.y));
    float dist=length(d-toSun);
    float towards=max(0.,dot(d,toSun));
    vec3 tone=mix(stops[4],stops[3],smoothstep(-.04,.105,h));
    tone=mix(tone,stops[2],smoothstep(.02,.24,h));
    tone=mix(tone,stops[1],smoothstep(.1,.47,h));
    tone=mix(tone,stops[0],smoothstep(.29,1.,h));
    tone*=mix(vec3(1.),vec3(.63,.99,1.35),smoothstep(.0,.36,h)*day);
    vec3 light=mix(sunlight,vec3(1.,.39,.11),sunset*.68);
    float amber=sunset*day*pow(towards,3.);
    tone*=mix(vec3(1.),vec3(1.09,.72,.49),amber);
    tone+=light*(.23+1.15*sunset)*pow(towards,6.)*day;
    // Project to an elevated cloud deck. Probe the same density field a
    // short distance towards the light for silver linings and shaded bases.
    vec2 p=d.xz*(1.75/(h+.085))+vec2(12.45+time*.007,8.32);
    float mass=density(p);
    float cover=smoothstep(.492,.665,mass)*smoothstep(.005,.16,h);
    vec2 delta=(toSun.xz-d.xz*toSun.y)*.15;
    float edge=density(p+delta);
    float facing=clamp(.52+2.9*(mass-edge)+(.63-mass)*1.45,0.,1.);
    vec3 shade=mix(tone*.64,cloudTint*.48,.54);
    vec3 lit=cloudTint*(1.65+.68*towards);
    vec3 clouds=mix(shade,lit,facing);
    clouds*=mix(vec3(1.),vec3(1.,.70,.52),amber);
    clouds+=light*amber*facing;
    vec3 sky=mix(tone,clouds,cover);
    float disc=1.-smoothstep(.011,.014,dist);
    sky+=day*light*(1.-.82*cover)*(disc*14.+.017/(.0025+dist*dist)+.37*exp(-5.*dist));
    gl_FragColor=vec4(sky,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function makeSkyDome(frame:{sky:THREE.Color[];cloud:THREE.Color;sun:THREE.Color}){
  const toSun=new THREE.Vector3(),time=new THREE.Uniform(0);
  const material=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,depthFunc:THREE.LessEqualDepth,
    uniforms:{stops:{value:frame.sky},cloudTint:{value:frame.cloud},sunlight:{value:frame.sun},
      toSun:{value:toSun},time,weather:{value:weatherNoise()}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader
  });
  // Last opaque draw, at far depth, so only uncovered pixels shade the sky.
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(900,24,16),material);
  mesh.renderOrder=1000;
  mesh.frustumCulled=false;
  return {mesh,toSun,time};
}
