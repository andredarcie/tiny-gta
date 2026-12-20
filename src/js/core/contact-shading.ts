import * as THREE from 'three';
import {BlendFunction,Effect,EffectAttribute} from 'postprocessing';

// Reconstruct view positions from the colour pass's depth. A second scene
// traversal for normals would be particularly costly on the town blocks.
const shader=`
uniform vec2 halfFrustum;
vec3 positionAt(vec2 uv,float depth){
  float z=getViewZ(depth);
  return vec3((1.-2.*uv)*halfFrustum*z,z);
}

void mainImage(const in vec4 inputColor,const in vec2 uv,const in float depth,out vec4 outputColor){
  vec3 p=positionAt(uv,depth);
  vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
  outputColor=inputColor;
  if(p.z< -95.||depth>=1.)return;
  // Twelve spiral taps in a sphere of up to 1.65 m, shrinking near the lens.
  float radius=clamp(-p.z*.24,.07,1.65);
  vec2 footprint=radius/(-2.*p.z*halfFrustum);
  vec2 axis=vec2(.8,.6);
  float occ=0.;
  for(int i=0;i<12;i++){
    float r=(float(i)+1.)/12.;
    vec2 q=uv+axis*footprint*r;
    vec3 delta=positionAt(q,readDepth(q))-p;
    float len=length(delta);
    float face=max(0.,dot(normal,delta)/max(len,.0001)-.085);
    occ+=face*(1.-smoothstep(.12,1.,len/radius));
    axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
  }
  float ao=min(.70,occ*.31)*(1.-smoothstep(52.,95.,-p.z));
  outputColor.rgb*=1.-ao*vec3(1.,.95,.86);
}`;

export class ContactShading extends Effect {
  private readonly frustum:THREE.Vector2;
  constructor(private readonly lens:THREE.PerspectiveCamera){
    const frustum=new THREE.Vector2();
    super('ContactShading',shader,{
      blendFunction:BlendFunction.NORMAL,attributes:EffectAttribute.DEPTH,
      uniforms:new Map([['halfFrustum',new THREE.Uniform(frustum)]])
    });
    this.frustum=frustum;
  }
  override update(){
    const m=this.lens.projectionMatrix.elements;
    this.frustum.set(1/m[0],1/m[5]);
  }
}
