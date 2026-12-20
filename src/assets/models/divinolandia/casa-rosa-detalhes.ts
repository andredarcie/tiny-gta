import * as THREE from 'three';
import {folhinhaTexture} from './texturas.ts';
import {matte} from '../matte.ts';
import {DIVINO} from '../../../js/core/palette.ts';
import {Kit,plain,glassM,louvre,type Hole} from './kit-fachada.ts';

const C=DIVINO.casaRosa;
const white=plain(C.trim),ivory=plain(C.steel),dark=plain(C.glass);
type Point=[number,number,number];

// Rectangular sections baked directly into the façade mesh. Both the stair
// handrail and the grille patterns use the same sloping members.
export function bar(k:Kit,m:THREE.Material,x:number,y:number,u:number,v:number,z:number,w:number,d=w):void{
  const length=Math.hypot(u-x,v-y);
  if(length<.001)return;
  const dx=(y-v)*w/(2*length),dy=(u-x)*w/(2*length);
  const a:Point=[x-dx,y-dy,z+d/2],b:Point=[u-dx,v-dy,z+d/2];
  const c:Point=[u+dx,v+dy,z+d/2],e:Point=[x+dx,y+dy,z+d/2];
  const back=([x,y]:Point):Point=>[x,y,z-d/2];
  k.quad(m,a,b,c,e);k.quad(m,back(e),back(c),back(b),back(a));
  k.quad(m,back(a),back(b),b,a);k.quad(m,e,c,back(c),back(e));
}

// Each panel has thin horizontals interrupted by a group of parallel
// diagonal strips. The uphill fence has only diagonals, changing direction
// at the step in the stonework (fps-S-620).
export function grade(k:Kit,left:number,right:number,y:number,h:number,z:number,
  panels:number,pattern:'rising'|'falling'|'alternate'|'fence'|'reverseFence',rise=0):void{
  const w=(right-left)/panels;
  const base=(x:number)=>y+rise*(x-left)/(right-left);
  for(const dy of [.035,h-.015])bar(k,white,left,y+dy,right,y+dy+rise,z,.031,.04);
  for(let i=0;i<=panels;i++){
    const x=left+i*w;
    k.box(white,x-.017,x+.017,base(x),base(x)+h,z-.02,z+.02);
    if(i===panels)break;
    const reverse=pattern==='falling'||pattern==='reverseFence'||(pattern==='alternate'&&i%2===0);
    const line=(a:number,b:number,c:number,d:number,t:number)=>{
      const x1=x+(reverse?w-a:a),x2=x+(reverse?w-c:c);
      bar(k,white,x1,base(x1)+b,x2,base(x2)+d,z,t);
    };
    if(pattern==='fence'||pattern==='reverseFence'){
      for(let u=-h+.15;u<w-.02;u+=.21){
        const lo=Math.max(.045,-u),hi=Math.min(h-.02,w-u);
        if(hi>lo)line(u+lo,lo,u+hi,hi,.018);
      }
    }else{
      const run=w*(h<1.1?.72:.55),band=w-run;
      for(let j=0;j<=3;j++)line(j*band/3,.04,run+j*band/3,h-.02,.018);
      const rows=Math.round(h/.115);
      for(let j=1;j<rows;j++){
        const v=j/rows,dy=.04+(h-.06)*v;
        line(0,dy,v*run,dy,.013);
        line(v*run+band,dy,w,dy,.013);
      }
    }
  }
}

export function surround(k:Kit,{x0:a,x1:b,y0:y,y1:t}:Hole,z:number,w=.12):void{
  for(const x of [a-w,b])k.box(white,x,x+w,y-.035,t+w,z-.012,z+.05);
  k.box(white,a,b,t,t+w,z-.012,z+.05);
  k.box(white,a,b,y-.035,y,z-.04,z+.065);
}

// Sliding panes with channels, alternating tracks and a recessed lower sill.
export function panes(k:Kit,h:Hole,z:number,count:number,frame=ivory,transom=false):void{
  const {x0:a,x1:b,y0:y,y1:t}=h,w=(b-a)/count;
  for(let i=0;i<count;i++){
    const x=a+i*w,d=z-.136+(i%2)*.025;
    k.quadUV(glassM(),[x,y,d],[x+w,y,d],[x+w,t,d],[x,t,d],1,1);
    for(const u of [x,x+w-.031])k.box(frame,u,u+.031,y,t,d+.003,d+.044);
  }
  for(const v of [y,t-.05])k.box(frame,a,b,v,v+.05,z-.13,z-.045);
  if(transom)k.box(frame,a,b,t-.26,t-.222,z-.13,z-.041);
}

// The centre leaves are partly open on the house front, vented on the side.
export function veneziana(k:Kit,h:Hole,z:number,mode:'front'|'side'|'door'):void{
  const {x0:a,x1:b,y0:y,y1:t}=h,w=(b-a)/4;
  panes(k,h,z,mode==='front'?4:2);
  const slats=louvre(C.steel);
  for(let i=0;i<4;i++){
    const closed=mode==='side'||i===0||i===3||(mode==='front'&&i===1);
    if(!closed)continue;
    const u=a+i*w,v=u+w,vent=mode==='side'&&(i===1||i===2),lo=vent?y+.57:y;
    k.quadUV(slats,[u,lo,z-.061],[v,lo,z-.061],[v,t,z-.061],[u,t,z-.061],w*2,(t-lo)*2.6);
    if(vent)for(let r=1;r<=10;r++){
      const at=y+r*.052;
      k.box(ivory,u,v,at,at+.019,z-.07,z-.041);
    }
    for(const x of [u,v-.025])k.box(ivory,x,x+.025,y,t,z-.065,z-.018);
  }
  for(const v of [y,t-.047])k.box(ivory,a,b,v,v+.047,z-.072,z-.014);
  if(mode!=='door')surround(k,h,z);
}

export function garage(k:Kit,h:Hole,z:number,vent:boolean):void{
  const {x0:a,x1:b,y0:y,y1:t}=h,top=t-(vent?.29:.06);
  surround(k,h,z,.092);
  k.box(dark,a,b,y,t,z-.17,z-.14);
  k.box(ivory,a+.045,b-.045,y+.035,top,z-.129,z-.098);
  const step=(b-a-.09)/18;
  for(let i=0;i<18;i++){
    const x=a+.045+i*step;
    k.box(plain(C.aluminium),x-.009,x,y+.035,top,z-.098,z-.092);
    k.box(ivory,x,x+step*.32,y+.035,top,z-.097,z-.075);
  }
  if(vent){
    const mid=(a+b)/2;
    for(let i=0;i<16;i++)for(const s of [-1,1]){
      const u=i*(mid-a-.04)/16,run=Math.min(.22,u);
      bar(k,ivory,mid+s*u,top,mid+s*(u-run),top+run,z-.092,.022);
    }
    k.box(ivory,mid-.018,mid+.018,top,t,z-.113,z-.072);
    k.box(ivory,a,b,top,top+.025,z-.12,z-.076);
  }
  for(const x of [a,b-.045])k.box(ivory,x,x+.045,y,t,z-.14,z-.069);
  k.box(ivory,a,b,t-.055,t,z-.14,z-.069);
  k.box(plain(DIVINO.kerb),a,b,y-.075,y+.033,z-.14,z+.067);
}

// Small leaf sprays and five-petalled flowers. All tufts share the same
// material buffers, including the plants on the garage balcony.
const leaves=matte({map:folhinhaTexture(),side:THREE.DoubleSide,alphaTest:.39});
export function shrub(k:Kit,x:number,y:number,z:number,r:number,h:number,flower:string,seed:number):void{
  const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  const petals=plain(flower),wood=plain(DIVINO.frame);
  const count=Math.ceil(5+r*26);
  for(let i=0;i<count;i++){
    const a=i*2.4,l=r*(.25+.7*rand()),u=x+l*Math.cos(a),v=z+l*Math.sin(a)*.8;
    const top=y+h*(.48+.46*rand()+.08*(1-l/r));
    k.quad(wood,[x,y,z],[x+.018,y,z],[u+.01,top,v],[u,top,v]);
    for(let j=0;j<8;j++){
      const t=.28+j*.09+rand()*.06;
      const px=x+(u-x)*t,py=y+(top-y)*t,pz=z+(v-z)*t;
      const ang=j*2.4+a,rad=(.086+r*.26)*(.65+rand()*.47);
      const dx=Math.cos(ang)*rad,dz=Math.sin(ang)*rad;
      const tipX=px-dz*.63,tipY=py+1.49*rad,tipZ=pz+dx*.63;
      k.quadUV(leaves,[px-dx,py,pz-dz],[px+dx,py,pz+dz],
        [tipX+dx,tipY,tipZ+dz],[tipX-dx,tipY,tipZ-dz],1,1);
    }
    if(i%3===0){
      for(let f=0;f<4;f++){
        const cx=u+.09*Math.cos(f*1.6)-r*.1,cy=top+rand()*.12+.08,cz=v+.078*Math.sin(f*1.6)+r*.1;
        const size=Math.min(.046,r*.123);
        for(let j=0;j<5;j++){
          const angle=j*1.257+f,dx=Math.cos(angle)*size,dy=Math.sin(angle)*size;
          const petal=(du:number,dv:number,d:number):Point=>[cx+du*.79-d,cy+dv,cz+du*.61+d];
          k.quad(petals,[cx,cy,cz],petal(dx*.6+dy*.46,dy*.6-dx*.46,size*.18),
            petal(dx,dy,size*.24),petal(dx*.6-dy*.46,dy*.6+dx*.46,size*.21));
        }
      }
    }
  }
}
