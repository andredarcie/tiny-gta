// Bakes the game's human bodies into src/data/characters.json:  npm run bake:characters
//
// The source is the MakeHuman base mesh and its macro targets (CC0, tools/makehuman/): a real
// human surface with eyelids, lips, a mouth, teeth. For each sex this tool mixes the targets,
// scales the body, lowers the arms and legs from the mesh's A-pose to a relaxed standing pose,
// smooths what clothes cover, wraps the feet in shoes, adds hair, skins every vertex to the rig
// of src/assets/models/characters/human-rig.ts and reduces it by quadric edge collapse (face and
// hands keep the most triangles). All LODs share the vertices. The result is data: the game
// still loads no model files. Colours are painted per pixel (pedestrian.ts).
import {readFileSync,writeFileSync} from 'node:fs';
import {BONE} from '../src/assets/models/characters/human-rig.ts';

type V3=[number,number,number];
const add=(a:V3,b:V3):V3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(a:V3,s:number):V3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:V3,b:V3):number=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=(a:V3):number=>Math.hypot(a[0],a[1],a[2]);
const norm=(a:V3):V3=>mul(a,1/(len(a)||1));
const sstep=(a:number,b:number,x:number):number=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Rodrigues: v turned by angle about a unit axis through the origin
const rot=(v:V3,axis:V3,ang:number):V3=>{const c=Math.cos(ang),s=Math.sin(ang);return add(add(mul(v,c),mul(cross(axis,v),s)),mul(axis,dot(axis,v)*(1-c)));};
function segDist(p:V3,a:V3,b:V3):number{const ab=sub(b,a),t=Math.max(0,Math.min(1,dot(sub(p,a),ab)/dot(ab,ab)));return len(sub(p,add(a,mul(ab,t))));}

// ---- source ------------------------------------------------------------------------------
const SRC='tools/makehuman/';
interface Base{V:V3[];groups:Record<string,number[][]>}
function loadBase():Base{
  const V:V3[]=[],groups:Record<string,number[][]>={};let g='';
  for(const l of readFileSync(SRC+'base.obj','utf8').split(/\r?\n/)){
    if(l.startsWith('v ')){const p=l.split(/\s+/);V.push([+p[1],+p[2],+p[3]]);}
    else if(l.startsWith('g ')){g=l.slice(2).trim();groups[g]=groups[g]||[];}
    else if(l.startsWith('f ')){groups[g].push(l.trim().split(/\s+/).slice(1).map(s=>parseInt(s)-1));}
  }
  return{V,groups};
}
function applyTarget(V:V3[],file:string,w:number):void{
  for(const l of readFileSync(SRC+file,'utf8').split(/\r?\n/)){
    if(!l||l[0]==='#')continue;
    const p=l.trim().split(/\s+/);const i=+p[0];
    V[i]=[V[i][0]+ +p[1]*w,V[i][1]+ +p[2]*w,V[i][2]+ +p[3]*w];
  }
}

const H=1.775;                 // the skin's height; hair takes it to about 1.79
const PALM_TWIST=.5;        // radians round the forearm, so a palm turned down in the A-pose faces the thigh
type Rest=Record<string,V3>;
function build(sex:'male'|'female'):{data:Record<string,unknown>;joints:Rest;marks:Record<string,number>}{
  const t0=Date.now(),female=sex==='female';
  const{V,groups}=loadBase();
  // a Brazilian mix, not one ethnic average
  for(const[e,w]of[['caucasian',.45],['african',.3],['asian',.25]]as[string,number][])applyTarget(V,`${e}-${sex}-young.target`,w);
  const centroid=(g:string):V3=>{const s=new Set(groups[g].flat());let a:V3=[0,0,0];for(const i of s)a=add(a,V[i]);return mul(a,1/s.size);};
  const bodySet=new Set(groups.body.flat());
  let top=-99;for(const i of bodySet)top=Math.max(top,V[i][1]);
  const gy=centroid('joint-ground')[1];
  // the feet stand on y = 0
  const S=H/(top-gy);
  for(let i=0;i<V.length;i++)V[i]=[V[i][0]*S,(V[i][1]-gy)*S,V[i][2]*S];
  const J=(n:string):V3=>centroid('joint-'+n);

  // ---- from the A-pose to standing ------------------------------------------------------
  const armOf=new Uint8Array(V.length);
  for(const s of[1,-1]){
    const side=s>0?'l':'r';
    const shoulder=J(side+'-shoulder'),elbow=J(side+'-elbow'),wrist=J(side+'-hand');
    const tip=J(side+'-finger-3-4');
    // which points are this arm (it is well away from the body in the A-pose)
    const w=new Float32Array(V.length),fore=new Float32Array(V.length);
    for(let i=0;i<V.length;i++){
      const p=V[i];if(p[0]*s<.05)continue;
      const d0=segDist(p,shoulder,elbow),d1=segDist(p,elbow,wrist),d2=segDist(p,wrist,tip);
      const d=Math.min(d0,d1,d2-.03);
      const along=dot(sub(p,shoulder),norm(sub(elbow,shoulder)));
      w[i]=sstep(.125,.09,d)*sstep(-.045,.05,along);
      if(w[i]>.5)armOf[i]=1;
      fore[i]=(d1<d0||d2<d0)&&d<.125?sstep(-.03,.03,dot(sub(p,elbow),norm(sub(wrist,elbow)))):0;
    }
    const turn=(from:V3,to:V3,pivot:V3,weights:Float32Array):void=>{
      const a=norm(from),b=norm(to),ax=cross(a,b),l=len(ax);if(l<1e-6)return;
      const axis=mul(ax,1/l),ang=Math.atan2(l,dot(a,b));
      for(let i=0;i<V.length;i++)if(weights[i]>0)V[i]=add(pivot,rot(sub(V[i],pivot),axis,ang*weights[i]));
    };
    // straighten the elbow, lower the whole arm, then the relaxed bend of a hanging arm
    turn(sub(wrist,elbow),sub(elbow,shoulder),elbow,fore);
    turn(sub(elbow,shoulder),[s*.075,-1,0],shoulder,w);
    let E=J(side+'-elbow'),W=J(side+'-hand');
    const lower=len(sub(W,E));
    turn(sub(W,E),[s*.085,-1,.09],E,fore);
    // the palm faces the thigh: twist round the forearm, more toward the wrist
    E=J(side+'-elbow');W=J(side+'-hand');
    const axis=norm(sub(W,E));
    for(let i=0;i<V.length;i++)if(fore[i]>0){
      const k=sstep(0,1,dot(sub(V[i],E),axis)/lower);
      V[i]=add(E,rot(sub(V[i],E),axis,PALM_TWIST*s*k));
    }
    // the leg: from the A-pose's stance to nearly vertical
    const hip=J(side+'-upper-leg'),ankle=J(side+'-ankle'),lw=new Float32Array(V.length);
    for(let i=0;i<V.length;i++){const p=V[i];if(p[0]*s<=0)continue;lw[i]=sstep(hip[1]+.06,hip[1]-.07,p[1])*sstep(0,.035,p[0]*s);}
    turn(sub(ankle,hip),[s*.02,-1,0],hip,lw);
  }

  // ---- landmarks --------------------------------------------------------------------------
  const eyeL=J('l-eye');
  const up=new Set(groups['helper-upper-teeth'].flat()),lo=new Set(groups['helper-lower-teeth'].flat());
  let upMin=9,loMax=-9;for(const i of up)upMin=Math.min(upMin,V[i][1]);for(const i of lo)loMax=Math.max(loMax,V[i][1]);
  const mouthY=(upMin+loMax)/2;
  let lipZ=-9;for(const i of bodySet){const p=V[i];if(Math.abs(p[0])<.012&&Math.abs(p[1]-mouthY)<.018)lipZ=Math.max(lipZ,p[2]);}
  const eyeY=eyeL[1],eyeX=Math.abs(eyeL[0]);
  const neck=J('neck');
  const ankleY=J('l-ankle')[1],elbowY=J('l-elbow')[1],wristY=J('l-hand')[1],shoulderY=J('l-shoulder')[1],hipY=J('l-upper-leg')[1];
  const sleeveY=elbowY+.085,beltTop=hipY+.072,beltLow=hipY+.054;
  const marks={eyeX,eyeY,mouthY,lipZ,sleeveY,beltTop,beltLow,neckY:neck[1],shoeY:ankleY+.03};

  // ---- what each body vertex is -------------------------------------------------------------
  const bodyIds=[...bodySet];
  const idx=new Map<number,number>();bodyIds.forEach((v,i)=>idx.set(v,i));
  const P:V3[]=bodyIds.map(v=>V[v]);
  const tri:number[]=[];
  for(const f of groups.body){const q=f.map(v=>idx.get(v)!);for(let k=1;k+1<q.length;k++)tri.push(q[0],q[k],q[k+1]);}
  const isArm=Uint8Array.from(bodyIds,v=>armOf[v]);
  // ---- what clothes cover is smooth; feet become shoes ----------------------------------------
  const nbr:Set<number>[]=P.map(()=>new Set());
  for(let t=0;t<tri.length;t+=3)for(const[a,b]of[[tri[t],tri[t+1]],[tri[t+1],tri[t+2]],[tri[t+2],tri[t]]]){nbr[a].add(b);nbr[b].add(a);}
  const clothed=(i:number):number=>{const p=P[i];
    if(isArm[i])return sstep(sleeveY-.02,sleeveY+.03,p[1]);
    return sstep(neck[1]-.01,neck[1]-.05,p[1])*sstep(ankleY,ankleY+.06,p[1]);};
  for(let it=0;it<24;it++){
    const out=P.map(p=>[...p] as V3);
    for(let i=0;i<P.length;i++){
      const c=clothed(i);if(c<=0)continue;
      let a:V3=[0,0,0],n=0;for(const j of nbr[i])if(isArm[j]===isArm[i]||P[i][1]>shoulderY-.1){a=add(a,P[j]);n++;}
      if(n)out[i]=add(mul(P[i],1-.55*c),mul(a,.55*c/n));
    }
    for(let i=0;i<P.length;i++)P[i]=out[i];
  }
  if(!female)for(let it=0;it<45;it++){
    const out=P.map(p=>[...p] as V3);
    for(let i=0;i<P.length;i++){
      const p=P[i];if(isArm[i]||p[2]<.01||p[1]<shoulderY-.26||p[1]>shoulderY+.01)continue;
      let a:V3=[0,0,0],n=0;for(const j of nbr[i]){a=add(a,P[j]);n++;}
      if(n)out[i]=add(mul(p,.45),mul(a,.55/n));
    }
    for(let i=0;i<P.length;i++)P[i]=out[i];
  }
  // cloth stands off the body: jeans and a shirt, not paint
  {
    const G:V3[]=P.map(()=>[0,0,0]);
    for(let t=0;t<tri.length;t+=3){const a=tri[t],b=tri[t+1],c=tri[t+2],n=cross(sub(P[b],P[a]),sub(P[c],P[a]));G[a]=add(G[a],n);G[b]=add(G[b],n);G[c]=add(G[c],n);}
    for(let i=0;i<P.length;i++){
      const c=clothed(i);if(c<=0)continue;
      const legs=!isArm[i]&&P[i][1]<beltLow;
      const off=isArm[i]?.007:legs?(female?.012:.017):(female?.009:.014);
      P[i]=add(P[i],mul(norm(G[i]),off*c));
    }
  }
  for(let it=0;it<60;it++){
    const out=P.map(p=>[...p] as V3);
    for(let i=0;i<P.length;i++){
      if(P[i][1]>ankleY+.02)continue;
      let a:V3=[0,0,0],n=0;for(const j of nbr[i]){a=add(a,P[j]);n++;}
      if(n)out[i]=add(mul(P[i],.4),mul(a,.6/n));
    }
    for(let i=0;i<P.length;i++)P[i]=out[i];
  }
  // shoes: every foot vertex keeps its angle round the foot's axis and takes the radius of a
  // shoe's profile, heel to toe (no toes, a flat sole)
  for(const s of[1,-1]){
    const ank=J((s>0?'l':'r')+'-ankle');
    let z0=9,z1=-9;
    for(let i=0;i<P.length;i++)if(P[i][0]*s>0&&P[i][1]<ankleY+.01){z0=Math.min(z0,P[i][2]);z1=Math.max(z1,P[i][2]);}
    const heel=z0-.016,toe=z1+.05;
    for(let i=0;i<P.length;i++){
      const p=P[i];if(p[0]*s<=0||p[1]>ankleY+.05)continue;
      const c=sstep(ankleY+.05,ankleY+.012,p[1]);
      const t=Math.max(0,Math.min(1,(p[2]-z0)/(z1-z0))),zn=heel+(toe-heel)*t;
      const round=Math.pow(Math.max(0,1-Math.pow(Math.abs(t-.5)*2,5)),.5);
      const collar=sstep(.5,.28,t);                  // the shoe rises to the ankle at the back
      const height=(.062+(ankleY+.04-.062)*collar)*(.45+.55*round);
      const cy=height/2,hw=(.036+.018*sstep(.05,.62,t)-.008*sstep(.8,1,t))*(.35+.65*round);
      const lx=ank[0]+s*.012*t;
      const a=Math.atan2(p[0]-ank[0],p[1]-cy);
      const q:V3=[lx+Math.sin(a)*hw,Math.max(0,cy+Math.cos(a)*height/2),zn];
      P[i]=add(mul(p,1-c),mul(q,c));
    }
  }

  for(let it=0;it<14;it++){
    const out=P.map(p=>[...p] as V3);
    for(let i=0;i<P.length;i++){
      if(P[i][1]>ankleY+.012)continue;
      let a:V3=[0,0,0],n=0;for(const j of nbr[i]){a=add(a,P[j]);n++;}
      if(n){out[i]=add(mul(P[i],.45),mul(a,.55/n));out[i][1]=Math.max(0,out[i][1]);}
    }
    for(let i=0;i<P.length;i++)P[i]=out[i];
  }

  // the toe's rounded outline: nothing of the foot sticks out past it
  for(const s of[1,-1]){
    const ank=J((s>0?'l':'r')+'-ankle'),toe=ank[2]+.205,lx=ank[0]+s*.012;
    for(let i=0;i<P.length;i++){
      const p=P[i];if(p[0]*s<=0||p[1]>ankleY+.012)continue;
      const u=(p[0]-lx)/.055,v=p[1]/.07;
      p[2]=Math.min(p[2],toe-.06*u*u-.05*v*v);
    }
  }

  // ---- normals, shading, faces --------------------------------------------------------------
  const N:V3[]=P.map(()=>[0,0,0]);
  for(let t=0;t<tri.length;t+=3){const a=tri[t],b=tri[t+1],c=tri[t+2],n=cross(sub(P[b],P[a]),sub(P[c],P[a]));N[a]=add(N[a],n);N[b]=add(N[b],n);N[c]=add(N[c],n);}
  for(let i=0;i<N.length;i++)N[i]=norm(N[i]);
  // creases darken: neighbours standing above a vertex's own tangent plane
  const crease=new Float32Array(P.length);
  for(let i=0;i<P.length;i++){let c=0,n=0;for(const j of nbr[i]){c+=dot(N[i],norm(sub(P[j],P[i])));n++;}crease[i]=n?c/n:0;}
  const smooth=(a:Float32Array):void=>{const b=a.slice();for(let i=0;i<a.length;i++){let s=b[i],n=1;for(const j of nbr[i]){s+=b[j];n++;}a[i]=s/n;}};
  smooth(crease);
  // lips and the inside of the mouth
  const lipW=female?.0262:.0252;
  const lip=new Float32Array(P.length),inner=new Float32Array(P.length);
  for(let i=0;i<P.length;i++){
    const p=P[i],ax=Math.abs(p[0]);
    if(ax>.05||Math.abs(p[1]-mouthY)>.05)continue;
    {const c:V3=[0,mouthY,lipZ-.045],to=sub(c,p);if(p[2]<lipZ-.004&&len(to)<.05&&dot(N[i],to)>0)inner[i]=1;}
    const k=ax<lipW?Math.sqrt(1-(ax/lipW)*(ax/lipW)):0,d=p[1]-mouthY;
    const h=d>0?(female?.0115:.0088)*k-Math.exp(-ax*ax/.00008)*.0018:(female?.0135:.0105)*k;
    if(k>0&&Math.abs(d)<h&&p[2]>lipZ-.03)lip[i]=1;
  }
  smooth(lip);
  // ---- skin weights ---------------------------------------------------------------------------
  const weightsOf=(i:number):[number,number][]=>{
    const p=P[i],[x,y,z]=p,left=x<0,ax=Math.abs(x);       // ("left" bones are the ones at x<0)
    const m=new Map<number,number>();const put=(b:number,v:number):void=>{if(v>0)m.set(b,(m.get(b)||0)+v);};
    const UA=left?BONE.leftArm:BONE.rightArm,LA=left?BONE.leftForearm:BONE.rightForearm,HA=left?BONE.leftHand:BONE.rightHand;
    const FI=left?BONE.leftFingers:BONE.rightFingers,TH=left?BONE.leftThumb:BONE.rightThumb;
    const UL=left?BONE.leftLeg:BONE.rightLeg,LL=left?BONE.leftCalf:BONE.rightCalf,FO=left?BONE.leftFoot:BONE.rightFoot;
    const knee=J(x>0?'l-knee':'r-knee');
    if(isArm[i]){
      const sh=sstep(shoulderY-.075,shoulderY+.02,y)*.5;
      const el=sstep(elbowY-.035,elbowY+.04,y),wr=sstep(wristY-.02,wristY+.03,y);
      const palmEnd=wristY-.095;
      if(y<wristY-.005){
        const n=x>0?'l':'r',dTh=segDist(p,J(n+'-finger-1-1'),J(n+'-finger-1-4'));
        const thumb=sstep(.022,.012,dTh);
        const fi=sstep(palmEnd+.012,palmEnd-.012,y)*(1-thumb);
        put(TH,thumb);put(FI,fi);put(HA,1-thumb-fi);
      }else{
        put(UA,el*(1-sh));put(BONE.spine,el*sh);put(LA,(1-el)*wr);put(HA,(1-el)*(1-wr));
      }
    }else if(y<hipY+.09&&ax>.002){
      const hip=sstep(hipY-.1,hipY+.06,y)*.7,kn=sstep(knee[1]-.05,knee[1]+.05,y),an=sstep(ankleY-.015,ankleY+.045,y);
      put(BONE.root,hip);put(UL,kn*(1-hip));put(LL,(1-kn)*an);put(FO,(1-kn)*(1-an));
    }else if(y<neck[1]-.015){
      const sp=sstep(hipY+.1,hipY+.3,y),ap=sstep(.1,.18,ax)*sstep(shoulderY-.14,shoulderY-.02,y)*.42;
      put(BONE.root,1-sp);put(BONE.spine,sp*(1-ap));put(UA,sp*ap);
    }else if(y<eyeY-.17){
      const h=sstep(neck[1]-.015,eyeY-.2,y);put(BONE.spine,1-h);put(BONE.head,h);
    }else{
      // the head and the bones of the face, each pulling the skin round it
      let rest=1;const take=(b:number,v:number):void=>{const q=Math.min(rest,Math.max(0,v));put(b,q);rest-=q;};
      if(z>0){
        const jaw=sstep(mouthY+.0012,mouthY-.0012,y)*sstep(-.01,.04,z)*sstep(.085,.055,ax);
        for(const[s,c]of[[-1,BONE.leftCorner],[1,BONE.rightCorner]]as[number,number][]){
          const d=Math.hypot(x-s*lipW,y-mouthY,z-(lipZ-.017));take(c,Math.exp(-d*d/(.015*.015))*.95);
        }
        take(BONE.jaw,jaw);
        for(const[s,b]of[[-1,BONE.leftBrow],[1,BONE.rightBrow]]as[number,number][]){
          const d=Math.hypot(x-s*(eyeX+.003),y-(eyeY+.03),z-(eyeL[2]+.002));take(b,Math.exp(-d*d/(.02*.02)));
        }
        // the upper eyelid, from its edge up to the fold
        for(const[s,b]of[[-1,BONE.leftLid],[1,BONE.rightLid]]as[number,number][]){
          const dx=Math.abs(x-s*eyeX),above=y-eyeY;
          if(dx<.0185&&above>-.0015&&above<.0135&&z>eyeL[2]-.005)take(b,sstep(.0185,.009,dx)*sstep(.0135,.0065,above));
        }
        if(y>mouthY)take(BONE.upperLip,Math.exp(-(x*x+(y-(mouthY+.012))*(y-(mouthY+.012)))/(.016*.016))*.8);
      }
      put(BONE.head,rest);
    }
    const list=[...m.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=list.reduce((s,e)=>s+e[1],0)||1;
    return list.map(([b,v])=>[b,v/sum] as [number,number]);
  };
  const imp=new Float32Array(P.length);
  for(let i=0;i<P.length;i++){const[x,y,z]=P[i],ax=Math.abs(x);
    imp[i]=y>eyeY-.2?(z>.02&&ax<.085?3000:200):isArm[i]?(y<wristY+.01?700:y>shoulderY-.12?40:12):y<.13?10:y>shoulderY-.1?30:3;}
  // the lips are joined in the source: cut the skin between them, or the jaw would stretch it
  // into a membrane across an open mouth
  const lower=(i:number):number=>sstep(mouthY+.0012,mouthY-.0012,P[i][1]);
  const open:number[]=[];
  for(let t=0;t<tri.length;t+=3){
    const a=tri[t],b=tri[t+1],c=tri[t+2];
    const inMouth=[a,b,c].every(i=>Math.abs(P[i][0])<lipW*.72&&Math.abs(P[i][1]-mouthY)<.012&&P[i][2]>lipZ-.035);
    const j=[lower(a),lower(b),lower(c)];
    if(inMouth&&Math.max(...j)-Math.min(...j)>.3)continue;
    open.push(a,b,c);
  }
  const lods=simplify({pos:P.flat(),tri:open},imp,[14000,2400,620]);
  console.log(`[${sex}] body ${P.length} vertices, ${tri.length/3} triangles -> ${lods.map(l=>l.length/3).join(' / ')} (${Date.now()-t0} ms)`);

  // ---- output --------------------------------------------------------------------------------
  const outP:number[]=[],outN:number[]=[],outPart:number[]=[],outS:number[]=[],outL:number[]=[],outI:number[]=[],outW:number[]=[];
  const emit=new Map<number,number>();
  const vertex=(v:number):number=>{
    const hit=emit.get(v);if(hit!==undefined)return hit;
    const id=outP.length/3,p=P[v];
    outP.push(...p);outN.push(...N[v]);outPart.push(isArm[v]?1:0);
    let shade=1-Math.max(0,crease[v])*2.4+Math.max(0,-crease[v])*.25;
    if(p[1]<neck[1]-.03&&p[1]>ankleY+.03&&!(isArm[v]&&p[1]<sleeveY))shade*=1+Math.sin(p[1]*38+Math.sin(p[0]*21)*2.2)*Math.sin(p[0]*17+p[2]*23)*.05;
    outS.push(Math.round(Math.max(.3,Math.min(1.2,shade))/1.2*255));
    outL.push(Math.round(lip[v]*255),Math.round(inner[v]*255));
    const ww=weightsOf(v);
    for(let q=0;q<4;q++){outI.push(ww[q]?ww[q][0]:0);outW.push(ww[q]?Math.round(ww[q][1]*255):0);}
    const sum=outW.slice(-4).reduce((a,c)=>a+c,0);outW[outW.length-4]+=255-sum;
    emit.set(v,id);return id;
  };
  const indices:number[][]=lods.map(l=>l.map(vertex));
  const appendRigid=(pos:V3[],nor:V3[],part:number,bone:number,tris:number[],lod:number[]):void=>{
    const base=outP.length/3;
    pos.forEach((p,i)=>{outP.push(...p);outN.push(...nor[i]);outPart.push(part);outS.push(Math.round(1/1.2*255));outL.push(0,0);outI.push(bone,0,0,0);outW.push(255,0,0,0);});
    const t=tris.map(i=>i+base);for(const l of lod)indices[l].push(...t);
  };
  // the eyes: spheres in the mesh's own eye sockets
  // (centre and size from the mesh's own eyeballs)
  const eyeFit=(g:string):{c:V3;r:number}=>{const ids=new Set(groups[g].flat());let a:V3=[0,0,0];for(const i of ids)a=add(a,V[i]);const c=mul(a,1/ids.size);let r=0;for(const i of ids)r+=len(sub(V[i],c));return{c,r:r/ids.size};};
  for(const[fit,bone]of[[eyeFit('helper-r-eye'),BONE.leftEye],[eyeFit('helper-l-eye'),BONE.rightEye]]as[{c:V3;r:number},number][]){
    const c=fit.c,R=fit.r;
    const cap=(from:number,to:number,rings:number,part:number,lod:number[]):void=>{
      const pos:V3[]=[],nor:V3[]=[],tris:number[]=[],segs=16;
      for(let i=0;i<=rings;i++){const a=from+(to-from)*i/rings;for(let j=0;j<=segs;j++){const b=j/segs*Math.PI*2,n:V3=[Math.cos(b)*Math.sin(a),Math.sin(b)*Math.sin(a),Math.cos(a)];nor.push(n);pos.push(add(c,mul(n,R)));}}
      for(let i=0;i<rings;i++)for(let j=0;j<segs;j++){const a=i*(segs+1)+j,b=a+1,d=a+segs+1,e=d+1;tris.push(a,d,b,b,d,e);}
      appendRigid(pos,nor,part,bone,tris,lod);
    };
    cap(0,.2,2,8,[0,1]);cap(.2,.47,2,7,[0,1]);cap(.47,1.75,4,6,[0]);
  }
  // teeth and tongue: the mesh's own, upper on the skull, lower and tongue on the jaw
  for(const[g,part,bone]of[['helper-upper-teeth',11,BONE.head],['helper-lower-teeth',11,BONE.jaw],['helper-tongue',12,BONE.jaw]]as[string,number,number][]){
    const ids=[...new Set(groups[g].flat())],m=new Map<number,number>();ids.forEach((v,i)=>m.set(v,i));
    // (the teeth a little narrower than the source's: their ends showed past the lips' corners)
    const pos=ids.map(v=>[V[v][0]*(part===11?.8:1),V[v][1],V[v][2]] as V3),nor:V3[]=pos.map(()=>[0,0,0]),tris:number[]=[];
    for(const f of groups[g]){const q=f.map(v=>m.get(v)!);for(let k=1;k+1<q.length;k++){tris.push(q[0],q[k],q[k+1]);const n=cross(sub(pos[q[k]],pos[q[0]]),sub(pos[q[k+1]],pos[q[0]]));for(const u of[q[0],q[k],q[k+1]])nor[u]=add(nor[u],n);}}
    appendRigid(pos,nor.map(norm),part,bone,tris,[0]);
  }
  // hair: a shell over the skull, cut at the hairline, its own surface
  const bb=[9,-9,-9,9,-9];
  for(const p of P)if(p[1]>eyeY+.015){bb[0]=Math.min(bb[0],p[0]);bb[1]=Math.max(bb[1],p[0]);bb[2]=Math.max(bb[2],p[1]);bb[3]=Math.min(bb[3],p[2]);bb[4]=Math.max(bb[4],p[2]);}
  const hair=hairMesh(female,{hx:(bb[1]-bb[0])/2,top:bb[2],z0:bb[3],z1:bb[4],eyeY});
  {
    const lodsH=simplify({pos:hair.P.flat(),tri:hair.tri},new Float32Array(hair.P.length).fill(1),female?[3400,700,220]:[1800,380,120]);
    const seen=new Map<number,number>();
    const hv=(v:number):number=>{const h=seen.get(v);if(h!==undefined)return h;const id=outP.length/3;outP.push(...hair.P[v]);outN.push(...hair.N[v]);outPart.push(3);outS.push(Math.round(1/1.2*255));outL.push(0,0);outI.push(BONE.head,0,0,0);outW.push(255,0,0,0);seen.set(v,id);return id;};
    lodsH.forEach((l,k)=>indices[k].push(...l.map(hv)));
  }
  const SCALE=16384;
  const data={
    vertices:outP.length/3,scale:SCALE,
    position:b64(Int16Array.from(outP,v=>Math.round(v*SCALE))),
    normal:b64(Int8Array.from(outN,v=>Math.round(v*127))),
    part:b64(Uint8Array.from(outPart)),shade:b64(Uint8Array.from(outS)),face:b64(Uint8Array.from(outL)),
    skinIndex:b64(Uint8Array.from(outI)),skinWeight:b64(Uint8Array.from(outW)),
    lods:indices.map(i=>b64(Uint16Array.from(i))),
  };
  console.log(`[${sex}] ${outP.length/3} vertices, triangles ${indices.map(i=>i.length/3).join(' / ')} (${Date.now()-t0} ms)`);
  const joints:Rest={
    root:[0,hipY+.02,0],spine:[0,hipY+.3,0],head:[0,neck[1],neck[2]],
    leftArm:J('r-shoulder'),rightArm:J('l-shoulder'),leftForearm:J('r-elbow'),rightForearm:J('l-elbow'),
    leftHand:J('r-hand'),rightHand:J('l-hand'),
    leftFingers:J('r-finger-3-1'),rightFingers:J('l-finger-3-1'),leftThumb:J('r-finger-1-1'),rightThumb:J('l-finger-1-1'),
    leftLeg:J('r-upper-leg'),rightLeg:J('l-upper-leg'),leftCalf:J('r-knee'),rightCalf:J('l-knee'),leftFoot:J('r-ankle'),rightFoot:J('l-ankle'),
    jaw:[0,mouthY+.035,lipZ-.09],
    leftEye:centroid('helper-r-eye'),rightEye:centroid('helper-l-eye'),leftLid:centroid('helper-r-eye'),rightLid:centroid('helper-l-eye'),
    leftBrow:[-(eyeX+.003),eyeY+.03,eyeL[2]+.002],rightBrow:[eyeX+.003,eyeY+.03,eyeL[2]+.002],
    leftCorner:[-lipW,mouthY,lipZ-.017],rightCorner:[lipW,mouthY,lipZ-.017],
    upperLip:[0,mouthY+.012,lipZ],
  };
  return{data,joints,marks};
}


// ---- hair -----------------------------------------------------------------------------------
interface HairBox{hx:number;top:number;z0:number;z1:number;eyeY:number}
function hairMesh(female:boolean,b:HairBox):{P:V3[];N:V3[];tri:number[]}{
  const cz=(b.z0+b.z1)/2-.004,rz=(b.z1-b.z0)/2+.007,ry=b.top-b.eyeY+.018,cy=b.eyeY;
  const ell=(p:V3,c:V3,r:V3):number=>{const x=(p[0]-c[0])/r[0],y=(p[1]-c[1])/r[1],z=(p[2]-c[2])/r[2],k0=Math.hypot(x,y,z),k1=Math.hypot(x/r[0],y/r[1],z/r[2]);return k1?k0*(k0-1)/k1:-.02;};
  const smin=(a:number,c:number,k:number):number=>{const h=Math.max(k-Math.abs(a-c),0)/k;return Math.min(a,c)-h*h*k*.25;};
  const field=(p:V3):number=>{
    let d=ell(p,[0,cy,cz],[b.hx+.01,ry+.006,rz+.004]);
    if(female){
      d=smin(d,ell(p,[0,b.eyeY-.15,b.z0+.03],[b.hx+.012,.21,.04]),.03);
      for(const s of[-1,1])d=smin(d,ell(p,[s*(b.hx+.002),b.eyeY-.075,b.z0+.1],[.02,.115,.04]),.025);
    }
    // the hairline: over the forehead, round the temples, behind the ears
    const fwd=sstep(b.z0+.06,b.z1-.012,p[2]),side=sstep(.035,b.hx-.004,Math.abs(p[0]));
    // (a man's is cut above the ears and tapers to the nape)
    let line=b.eyeY-.06+fwd*.122-fwd*side*.03+(female?0:side*.042*(1-Math.abs(fwd-.45)*1.2));
    if(female)line=line-(1-fwd)*.3-side*(1-fwd*.6)*.18;
    const c=line-p[1],k=.012,h=Math.max(k-Math.abs(d-c),0)/k;
    d=Math.max(d,c)+h*h*k*.25;
    return d+Math.sin(p[0]*210+p[2]*50)*Math.sin(p[1]*95+p[0]*40)*.0008;
  };
  // surface nets over the head's box
  const hS=.0055,x0=-(b.hx+.05),x1=b.hx+.05,y0=female?b.eyeY-.42:b.eyeY-.14,y1=b.top+.05,z0=b.z0-.06,z1=b.z1+.04;
  const nx=Math.ceil((x1-x0)/hS)+1,ny=Math.ceil((y1-y0)/hS)+1,nz=Math.ceil((z1-z0)/hS)+1;
  const pos:V3[]=[],tri:number[]=[],verts=new Map<number,number>();
  const key=(i:number,j:number,k:number):number=>(j*nz+k)*nx+i;
  let prev=new Float32Array(nx*nz),cur=new Float32Array(nx*nz);
  const sample=(j:number,o:Float32Array):void=>{for(let k=0;k<nz;k++)for(let i=0;i<nx;i++)o[k*nx+i]=field([x0+i*hS,y0+j*hS,z0+k*hS]);};
  sample(0,prev);
  const E=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  for(let j=0;j<ny-1;j++){
    sample(j+1,cur);
    for(let k=0;k<nz-1;k++)for(let i=0;i<nx-1;i++){
      const c=[prev[k*nx+i],prev[k*nx+i+1],prev[(k+1)*nx+i],prev[(k+1)*nx+i+1],cur[k*nx+i],cur[k*nx+i+1],cur[(k+1)*nx+i],cur[(k+1)*nx+i+1]];
      let mask=0;for(let n=0;n<8;n++)if(c[n]<0)mask|=1<<n;
      if(mask===0||mask===255)continue;
      let sx=0,sy=0,sz=0,cnt=0;
      for(const[a,bb]of E){if((c[a]<0)===(c[bb]<0))continue;const t=c[a]/(c[a]-c[bb]);sx+=(a&1)+((bb&1)-(a&1))*t;sy+=(a>>2&1)+((bb>>2&1)-(a>>2&1))*t;sz+=(a>>1&1)+((bb>>1&1)-(a>>1&1))*t;cnt++;}
      const me=key(i,j,k);verts.set(me,pos.length);pos.push([x0+(i+sx/cnt)*hS,y0+(j+sy/cnt)*hS,z0+(k+sz/cnt)*hS]);
      const quad=(a:number,bb:number,cc:number,dd:number,flip:boolean):void=>{const A=verts.get(a),B=verts.get(bb),C=verts.get(cc),D=verts.get(dd);if(A===undefined||B===undefined||C===undefined||D===undefined)return;if(flip)tri.push(A,C,B,A,D,C);else tri.push(A,B,C,A,C,D);};
      if((c[0]<0)!==(c[1]<0)&&j>0&&k>0)quad(key(i,j-1,k-1),key(i,j-1,k),me,key(i,j,k-1),c[0]<0);
      if((c[0]<0)!==(c[4]<0)&&i>0&&k>0)quad(key(i-1,j,k-1),key(i,j,k-1),me,key(i-1,j,k),c[0]<0);
      if((c[0]<0)!==(c[2]<0)&&i>0&&j>0)quad(key(i-1,j-1,k),key(i-1,j,k),me,key(i,j-1,k),c[0]<0);
    }
    const t=prev;prev=cur;cur=t;
  }
  const grad=(p:V3):V3=>{const e=.002;return norm([field([p[0]+e,p[1],p[2]])-field([p[0]-e,p[1],p[2]]),field([p[0],p[1]+e,p[2]])-field([p[0],p[1]-e,p[2]]),field([p[0],p[1],p[2]+e])-field([p[0],p[1],p[2]-e])]);};
  for(let i=0;i<pos.length;i++)for(let k=0;k<2;k++){const d=field(pos[i]);pos[i]=sub(pos[i],mul(grad(pos[i]),d));}
  return{P:pos,N:pos.map(grad),tri};
}

// ---- quadric simplification (half-edge collapse: LODs share the vertices) -----------------
interface Mesh{pos:number[];tri:number[]}
type Q=Float64Array;
const addQ=(a:Q,b:Q,s=1):void=>{for(let i=0;i<10;i++)a[i]+=b[i]*s;};
const errQ=(q:Q,x:number,y:number,z:number):number=>q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+q[4]*y*y+2*q[5]*y*z+2*q[6]*y+q[7]*z*z+2*q[8]*z+q[9];
class Heap{
  a:[number,number,number,number][]=[];
  push(e:[number,number,number,number]):void{const a=this.a;a.push(e);let i=a.length-1;while(i){const p=(i-1)>>1;if(a[p][0]<=a[i][0])break;[a[p],a[i]]=[a[i],a[p]];i=p;}}
  pop():[number,number,number,number]|undefined{const a=this.a;if(!a.length)return undefined;const t=a[0],l=a.pop()!;if(a.length){a[0]=l;let i=0;for(;;){const c=2*i+1,d=c+1;let m=i;if(c<a.length&&a[c][0]<a[m][0])m=c;if(d<a.length&&a[d][0]<a[m][0])m=d;if(m===i)break;[a[m],a[i]]=[a[i],a[m]];i=m;}}return t;}
}
function simplify(m:Mesh,imp:Float32Array,targets:number[]):number[][]{
  const n=m.pos.length/3,tri=Int32Array.from(m.tri),alive=new Uint8Array(tri.length/3).fill(1);
  const P=(i:number):V3=>[m.pos[i*3],m.pos[i*3+1],m.pos[i*3+2]];
  const Qs:Q[]=Array.from({length:n},()=>new Float64Array(10));
  const vt:Set<number>[]=Array.from({length:n},()=>new Set());
  const nb:Set<number>[]=Array.from({length:n},()=>new Set());
  const edgeTris=new Map<string,number>();
  for(let t=0;t<tri.length/3;t++){
    const a=tri[t*3],b=tri[t*3+1],c=tri[t*3+2],A=P(a),B=P(b),C=P(c);
    const nn=cross(sub(B,A),sub(C,A)),l=len(nn)||1,nx=nn[0]/l,ny=nn[1]/l,nz=nn[2]/l;
    const d=-(nx*A[0]+ny*A[1]+nz*A[2]),w=l*.5;
    const q=Float64Array.from([nx*nx,nx*ny,nx*nz,nx*d,ny*ny,ny*nz,ny*d,nz*nz,nz*d,d*d]);
    for(const v of[a,b,c]){addQ(Qs[v],q,w*imp[v]);vt[v].add(t);}
    for(const[u,v]of[[a,b],[b,c],[c,a]]){nb[u].add(v);nb[v].add(u);const k=u<v?u+'|'+v:v+'|'+u;edgeTris.set(k,(edgeTris.get(k)||0)+1);}
  }
  // borders (the eye openings) stay: a vertex on one never moves
  const border=new Uint8Array(n);
  for(const[k,c]of edgeTris)if(c===1){const[u,v]=k.split('|').map(Number);border[u]=1;border[v]=1;}
  const ver=new Uint32Array(n),heap=new Heap();
  const cost=(u:number,v:number):number=>{const q=new Float64Array(10);addQ(q,Qs[u]);addQ(q,Qs[v]);const p=P(v);return errQ(q,p[0],p[1],p[2]);};
  const push=(u:number,v:number):void=>{if(!border[u])heap.push([cost(u,v),u,v,ver[u]+ver[v]*65536]);};
  for(let u=0;u<n;u++)for(const v of nb[u])push(u,v);
  let count=alive.length;
  const lods:number[][]=[];
  const gone=new Uint8Array(n);
  const flips=(u:number,v:number):boolean=>{
    const V=P(v);
    for(const t of vt[u]){
      const a=tri[t*3],b=tri[t*3+1],c=tri[t*3+2];
      if(a===v||b===v||c===v)continue;
      const A=P(a),B=P(b),C=P(c),on=cross(sub(B,A),sub(C,A));
      const A2=a===u?V:A,B2=b===u?V:B,C2=c===u?V:C,nn=cross(sub(B2,A2),sub(C2,A2));
      const ln=len(nn),lo=len(on);
      if(ln<1e-12||dot(on,nn)/(ln*lo)<.25)return true;
    }
    return false;
  };
  for(const target of targets){
    while(count>target){
      const e=heap.pop();if(!e)break;
      const[,u,v,stamp]=e;
      if(gone[u]||gone[v]||stamp!==ver[u]+ver[v]*65536||!nb[u].has(v))continue;
      let common=0;for(const w of nb[u])if(nb[v].has(w))common++;
      if(common!==2||flips(u,v))continue;
      for(const t of vt[u]){
        const a=tri[t*3],b=tri[t*3+1],c=tri[t*3+2];
        if(a===v||b===v||c===v){alive[t]=0;count--;for(const w of[a,b,c])if(w!==u)vt[w].delete(t);continue;}
        if(a===u)tri[t*3]=v;if(b===u)tri[t*3+1]=v;if(c===u)tri[t*3+2]=v;
        vt[v].add(t);
      }
      vt[u].clear();gone[u]=1;addQ(Qs[v],Qs[u]);
      for(const w of nb[u]){nb[w].delete(u);if(w!==v){nb[w].add(v);nb[v].add(w);}}
      nb[v].delete(v);nb[u].clear();
      ver[v]++;
      for(const w of nb[v]){push(v,w);push(w,v);}
    }
    const o:number[]=[];for(let t=0;t<alive.length;t++)if(alive[t])o.push(tri[t*3],tri[t*3+1],tri[t*3+2]);
    lods.push(o);
  }
  return lods;
}

const b64=(a:ArrayBufferView):string=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const male=build('male'),female=build('female');
// One skeleton for both: the mean of their joints (they differ by a couple of centimetres).
const joints:Rest={};
for(const k of Object.keys(male.joints)){const a=male.joints[k],c=female.joints[k];joints[k]=[(a[0]+c[0])/2,(a[1]+c[1])/2,(a[2]+c[2])/2].map(v=>+v.toFixed(4)) as V3;}
const marks:Record<string,number>={};
for(const k of Object.keys(male.marks))marks[k]=+((male.marks[k]+female.marks[k])/2).toFixed(4);
const out={rig:{joints,marks},male:male.data,female:female.data};
writeFileSync('src/data/characters.json',JSON.stringify(out));
console.log('src/data/characters.json',Math.round(JSON.stringify(out).length/1024),'KB');
console.log(JSON.stringify(marks));
console.log(JSON.stringify(joints));
