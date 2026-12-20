import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import bodies from '../../src/data/characters.json';
import {ANATOMY,BONE_COUNT,BONE_ORDER,EXPRESSIONS,buildBones,createRig,enforceAnatomy,type BoneName,type ExpressionName} from '../../src/assets/models/characters/human-rig.ts';

const fresh=()=>{const{bones,root}=buildBones();const holder=new THREE.Group();holder.add(root);holder.updateMatrixWorld(true);return{bones,rig:createRig(bones)};};
let seed=7;const rnd=():number=>{seed=seed*16807%2147483647;return seed/2147483647;};
const worldOf=(b:THREE.Object3D):THREE.Vector3=>{b.updateWorldMatrix(true,false);return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);};

describe('human rig: the rules of a body',()=>{
  it('an elbow and a knee only bend the human way',()=>{
    const{bones,rig}=fresh();
    rig.setPose({rightForearm:{x:1.5},leftForearm:{x:1.5},rightCalf:{x:-1.5},leftCalf:{x:-1.5}});
    for(const n of['rightForearm','leftForearm','rightCalf','leftCalf'] as BoneName[])expect(Math.abs(bones[n].rotation.x)).toBeLessThan(1e-9);
    rig.setPose({rightForearm:{x:-9},rightCalf:{x:9}});
    expect(bones.rightForearm.rotation.x).toBeCloseTo(-150*Math.PI/180,5);
    expect(bones.rightCalf.rotation.x).toBeCloseTo(145*Math.PI/180,5);
  });
  it('every joint stays in range whatever is asked',()=>{
    const{bones}=fresh();
    for(let i=0;i<300;i++){
      for(const n of Object.keys(ANATOMY) as BoneName[])bones[n].rotation.set((rnd()-.5)*12,(rnd()-.5)*12,(rnd()-.5)*12);
      enforceAnatomy(bones);
      for(const n of Object.keys(ANATOMY) as BoneName[]){
        const r=ANATOMY[n]!,e=bones[n].rotation;
        expect(e.x).toBeGreaterThanOrEqual(r.x[0]-1e-9);expect(e.x).toBeLessThanOrEqual(r.x[1]+1e-9);
        expect(e.y).toBeGreaterThanOrEqual(r.y[0]-1e-9);expect(e.y).toBeLessThanOrEqual(r.y[1]+1e-9);
        expect(e.z).toBeGreaterThanOrEqual(r.z[0]-1e-9);expect(e.z).toBeLessThanOrEqual(r.z[1]+1e-9);
      }
    }
  });
  it('an arm never ends inside the torso',()=>{
    const{bones,rig}=fresh();
    const inside=(p:THREE.Vector3):boolean=>{
      const q=p.clone().applyMatrix4(bones.spine.matrixWorld.clone().invert());const y=q.y+1.24;
      return y>.9&&y<1.5&&Math.hypot(q.x/.135,q.z/.1)<1;
    };
    for(let i=0;i<300;i++){
      rig.setPose({
        rightArm:{x:(rnd()-.5)*5,y:(rnd()-.5)*3,z:(rnd()-.8)*2},leftArm:{x:(rnd()-.5)*5,y:(rnd()-.5)*3,z:(rnd()-.2)*2},
        rightForearm:{x:-rnd()*2.6,y:0,z:0},leftForearm:{x:-rnd()*2.6,y:0,z:0},
      });
      for(const n of['rightForearm','rightHand','leftForearm','leftHand'] as BoneName[])expect(inside(worldOf(bones[n])),`${n} pose ${i}`).toBe(false);
    }
  });
  it('a hand reaches a point in range, and stops short of one out of reach',()=>{
    const{bones,rig}=fresh();
    const target=new THREE.Vector3(.4,1.3,.35);
    expect(rig.reachTo('right',target)).toBe(true);
    expect(worldOf(bones.rightHand).distanceTo(target)).toBeLessThan(.03);
    expect(rig.reachTo('right',new THREE.Vector3(3,1.3,3))).toBe(false);
    expect(worldOf(bones.rightHand).distanceTo(worldOf(bones.rightArm))).toBeLessThan(.63);
  });
  it('the head only turns as far as a neck',()=>{
    const{bones,rig}=fresh();
    rig.lookAt(new THREE.Vector3(0,1.7,-5));             // straight behind
    expect(Math.abs(bones.head.rotation.y)).toBeLessThanOrEqual(ANATOMY.head!.y[1]+1e-9);
  });
  it('every expression moves the face, and an unknown bone or expression is an error',()=>{
    const{bones,rig}=fresh();
    const snap=():string=>JSON.stringify(['jaw','leftCorner','rightCorner','leftBrow','rightBrow','leftLid','upperLip'].flatMap(n=>{const b=bones[n as BoneName];return[...b.position.toArray(),b.rotation.x,b.rotation.z];}));
    rig.setExpression('neutro');const neutral=snap();
    for(const name of Object.keys(EXPRESSIONS) as ExpressionName[]){
      rig.setExpression(name);
      if(name!=='neutro')expect(snap(),name).not.toBe(neutral);
    }
    expect(()=>rig.setPose({asa:{x:1}})).toThrow();
    expect(()=>rig.setExpression('raiva' as ExpressionName)).toThrow();
  });
});

describe('the baked bodies',()=>{
  const data=bodies as unknown as Record<string,{face:string;vertices:number;scale:number;position:string;normal:string;skinIndex:string;skinWeight:string;part:string;lods:string[]}>;
  const buf=(s:string):Buffer=>Buffer.from(s,'base64');
  for(const sex of['male','female']){
    const d=data[sex];
    it(`${sex}: weights sum to 1, bones and indices are valid, the body stands on the ground`,()=>{
      const si=buf(d.skinIndex),sw=buf(d.skinWeight);
      expect(si.length).toBe(d.vertices*4);
      for(let i=0;i<d.vertices;i++){
        expect(sw[i*4]+sw[i*4+1]+sw[i*4+2]+sw[i*4+3]).toBe(255);
        for(let k=0;k<4;k++)expect(si[i*4+k]).toBeLessThan(BONE_COUNT);
      }
      const p=buf(d.position),pos=new Int16Array(p.buffer,p.byteOffset,p.length/2);
      let minY=9,maxY=-9;for(let i=1;i<pos.length;i+=3){minY=Math.min(minY,pos[i]/d.scale);maxY=Math.max(maxY,pos[i]/d.scale);}
      expect(minY).toBeGreaterThan(-.012);expect(minY).toBeLessThan(.02);
      expect(maxY).toBeGreaterThan(1.76);expect(maxY).toBeLessThan(1.82);
      const sizes=d.lods.map(l=>buf(l).length/6);
      expect(sizes[0]).toBeGreaterThan(sizes[1]);expect(sizes[1]).toBeGreaterThan(sizes[2]);
      expect(sizes[2]).toBeLessThan(950);
      for(const l of d.lods){const b=buf(l),ix=new Uint16Array(b.buffer,b.byteOffset,b.length/2);for(const v of ix)expect(v).toBeLessThan(d.vertices);}
    });
  }
  // Drillis & Contini (1966): fractions of stature, H = 1.79 m. The first version of this body had
  // 53 cm shoulders and a forearm 3 cm too long: nothing but a table catches that.
  const H=1.79;
  for(const sex of['male','female']){
    it(`${sex}: the body has human proportions`,()=>{
      const d=data[sex],p=buf(d.position),pos=new Int16Array(p.buffer,p.byteOffset,p.length/2);
      const part=buf(d.part);
      let crown=0,sole=9,tip=9,shoulder=0,footZ0=9,footZ1=-9;
      const widthAt=(y0:number,y1:number,arms:boolean):number=>{let w=0;for(let i=0;i<d.vertices;i++){if(part[i]>2||(part[i]===1)!==arms)continue;const y=pos[i*3+1]/d.scale;if(y>y0&&y<y1)w=Math.max(w,Math.abs(pos[i*3]/d.scale));}return w*2;};
      for(let i=0;i<d.vertices;i++){
        const x=pos[i*3]/d.scale,y=pos[i*3+1]/d.scale,z=pos[i*3+2]/d.scale;
        crown=Math.max(crown,y);sole=Math.min(sole,y);
        if(part[i]===1){tip=Math.min(tip,y);if(y>1.3)shoulder=Math.max(shoulder,Math.abs(x));}
        if(y<.1){footZ0=Math.min(footZ0,z);footZ1=Math.max(footZ1,z);}
      }
      expect(crown-sole).toBeGreaterThan(H-.01);expect(crown-sole).toBeLessThan(H+.03);
      expect(Math.abs(tip/H-.377)).toBeLessThan(.03);                       // fingertips
      expect(Math.abs(shoulder*2/H-(sex==='male'?.262:.245))).toBeLessThan(.025); // shoulder width
      expect(Math.abs(widthAt(1.28,1.36,false)/H-(sex==='male'?.174:.155))).toBeLessThan(.03); // chest
      expect(Math.abs(widthAt(.9,.98,false)/H-(sex==='male'?.191:.2))).toBeLessThan(.03);    // hips
      expect(Math.abs((footZ1-footZ0)/H-.152)).toBeLessThan(.025);          // foot length
    });
  }
  it('bone order is stable (the bake depends on it)',()=>{expect(BONE_ORDER.slice(0,11)).toEqual(['root','spine','head','leftArm','leftForearm','rightArm','rightForearm','leftLeg','leftCalf','rightLeg','rightCalf']);});
});
