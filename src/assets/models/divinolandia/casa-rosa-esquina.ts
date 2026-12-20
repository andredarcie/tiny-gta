import * as THREE from 'three';
import {DIVINO} from '../../../js/core/palette.ts';
import {matte} from '../matte.ts';
import {Kit,P,plain,holedWall,wallX,wallZ,dirt,dirtM,roof,dish,type Hole} from './kit-fachada.ts';
import {calcadaTexture,quartzitoTexture,vidroTexture,manchaTexture,rendaTexture} from './texturas.ts';
import {bar,grade,surround,panes,veneziana,garage,shrub} from './casa-rosa-detalhes.ts';

// Entrance, masonry, stairs and wall revised from five user-supplied photographs.
// José Augusto Machado 248 × Francisco Pereira de Souza. Street View, Nov 2024:
// Nr01Sbh4QMs315ywS4h4AA (porch), fnMVwu43kSBtykd8lnSSlw (garage), fps-S-620
// and 628 (uphill elevation). The 2015 view also shows the external stair.
// Draw in the façade kit's frame: x increases to the right from the corner
// looking at the house, z is negative into the parcel. Turn it around once
// at the end for the street's east/south coordinates.
export const ROSA_W=19.74,ROSA_D=24.1;
const C=DIVINO.casaRosa;
const PORCH=.55,UPPER=3.43,EAVE=6.22,HIGH_EAVE=6.56;
const SIDE=-.32,REAR=-.58;
// Endpoints of the diagonal gate in the street's east/south frame.
export const ROSA_GATE={x0:-.98,z0:0,x1:-SIDE,z1:1.3,top:2.25};
const pink=P(C.plaster),shade=P(C.recess),white=plain(C.trim),steel=plain(C.steel);
const sill=plain(DIVINO.kerb),alu=plain(C.aluminium),dark=plain(C.glass);

function side(parent:Kit,x:number,draw:(k:Kit)=>void):void{
  const k=new Kit();
  draw(k);
  const g=k.finish();
  g.rotation.y=-Math.PI/2;
  g.position.x=x;
  parent.add(g);
}

function canopy(k:Kit,cx:number,front:number,w:number,d:number,y:number,rise:number):void{
  const r=new Kit(),over=.65;
  // A boxed white fascia conceals the first courses of a shallow clay roof.
  r.box(white,-w/2-over,w/2+over,y-.21,y+.035,-d-over,over);
  r.box(alu,-w/2-over-.018,w/2+over+.018,y+.035,y+.066,-d-over-.018,over+.018);
  roof(r,'hip',w-.64,d-.64,y+.065,-.32,{wall:C.plaster,ov:over,fascia:C.trim,
    soffit:C.trim,tile:C.steel,rise});
  const g=r.finish();g.position.set(cx,0,front);k.add(g);
}

function pot(k:Kit,x:number,y:number,z:number,i:number):void{
  const material=i%2?plain(C.pot):steel;
  const vase=new THREE.Mesh(new THREE.CylinderGeometry(.17,.115,.29,12),material);
  vase.position.set(x,y+.145,z);vase.castShadow=true;k.add(vase);
  shrub(k,x,y+.265,z,.23,.44+.13*(i%3),i===1?C.yellow:C.rose,326+i);
}

function light(k:Kit,x:number,y:number,z:number):void{
  const base=new THREE.Mesh(new THREE.CylinderGeometry(.116,.105,.05,12),dark);
  base.position.set(x,y-.026,z);k.add(base);
  const bulb=new THREE.Mesh(new THREE.SphereGeometry(.088,10,6),steel);
  bulb.position.set(x,y-.056,z);k.add(bulb);
}

// Thin rails in front of the sliding glass, with the original chevron
// door visible through the side pane and a shadowed room behind the glass.
function sunroom(k:Kit):void{
  const reflection=matte({map:vidroTexture(),transparent:true,opacity:.43,depthWrite:false,side:THREE.DoubleSide});
  const a=4.55,b=7.52,head=5.83;
  k.box(pink,4.23,a,UPPER,EAVE-.21,-.32,0);
  k.box(pink,a,b,head,EAVE-.21,-.15,0);
  k.box(pink,4.23,4.42,head,EAVE-.21,-2.65,-.32);
  k.box(shade,4.23,7.56,UPPER,6.02,-2.8,-2.65);
  k.box(shade,7.52,7.69,UPPER,head,-2.65,0);
  const door={x0:4.37,x1:5.53,y0:UPPER,y1:5.62};
  panes(k,door,-2.49,2,steel,true);
  for(let i=0;i<4;i++)for(const sign of [-1,1]){
    const y=UPPER+.15+i*.45;
    bar(k,steel,4.95,y,4.95+.55*sign,y+.42,-2.556,.037);
  }
  k.box(plain(DIVINO.rock),a,b,UPPER-.03,UPPER+.025,-.24,.086);

  const glazing=(r:Kit,x0:number,x1:number,n:number)=>{
    for(const y of [UPPER,UPPER+.98,head-.065])r.box(alu,x0,x1,y,y+.055,-.15,-.027);
    for(let i=0;i<=n;i++){
      const x=x0+(x1-x0)*i/n;
      r.box(i===n/2?dark:alu,x-.016,x+.016,UPPER,head,-.135,-.063);
    }
    for(let row=0;row<3;row++){
      const y=head-.39-row*.23;
      bar(r,alu,x0,y,x1,y-.025,-.073,.014);
    }
    r.quadUV(reflection,[x0,UPPER,-.12],[x1,UPPER,-.12],[x1,head,-.12],[x0,head,-.12],1,1);
  };
  glazing(k,a,b,4);
  side(k,4.23,r=>glazing(r,-2.65,-.32,2));
  // Recessed reflective panes and a pair of chairs along the glass.
  panes(k,{x0:5.67,x1:7.46,y0:UPPER+.14,y1:5.78},-2.49,3,dark);
  for(const x of [5.24,6.83]){
    k.box(steel,x-.235,x+.235,UPPER+.42,UPPER+.463,-1.1,-.64);
    for(const u of [x-.205,x+.205]){
      bar(k,steel,u,UPPER,u,UPPER+.92,-1.07,.032);
      bar(k,steel,u,UPPER,u,UPPER+.43,-.67,.032);
    }
    for(let i=0;i<4;i++)k.box(steel,x-.213,x+.213,UPPER+.64+i*.084,UPPER+.68+i*.084,-1.09,-1.055);
  }
  grade(k,a,b,UPPER,.98,.04,3,'rising');
  // Enamel address tile on the narrow corner pier.
  k.box(dark,4.303,4.493,5.11,5.29,0,.016);
  const digits=['111001111100111','101101111001001','111101111101111'];
  digits.forEach((mask,i)=>{
    for(let j=0;j<15;j++)if(mask[j]==='1'){
      const x=4.325+i*.052+j%3*.014,y=5.231-Math.floor(j/3)*.022;
      k.box(white,x,x+.014,y,y+.022,.016,.02);
    }
  });
}

// Both garage doors are level, but each pavement climbs across the opening.
// Heights at the two jambs are sampled from divinoHeight plus the sidewalk lift.
function ramp(k:Kit,{x0:a,x1:b,y0}:Hole,left:number,right:number,run:number):void{
  const y=y0+.03;
  k.quad(sill,[a,y,.061],[a,left,run],[b,right,run],[b,y,.061]);
  k.tri(sill,[a,y,.061],[a,left,.061],[a,left,run],[0,0],[1,0],[0,1]);
  k.tri(sill,[b,y,.061],[b,right,run],[b,right,.061],[0,0],[1,0],[0,1]);
}

function entrance(k:Kit,h:Hole,z:number):void{
  const {x0:a,x1:b,y0:y,y1:t}=h,w=(b-a)/4,head=t-.22;
  const lace=matte({map:rendaTexture(),side:THREE.DoubleSide,alphaTest:.38});
  k.box(dark,a,b,y,t,z-.42,z-.39);
  for(let i=0;i<4;i++){
    const x=a+i*w;
    k.box(steel,x,x+.034,head,t,z-.12,z-.036);
    k.box(steel,x,x+w,t-.066,t-.044,z-.09,z-.008);
    if(i===2)continue;
    panes(k,{x0:x,x1:x+w,y0:y,y1:head},z,1,steel);
    k.box(steel,x,x+w,y,y+.105,z-.109,z-.04);
    for(let j=0;j<4;j++){
      const v=y+.11+j*.46;
      bar(k,steel,x+.014,v+(i===3?0:.45),x+w-.014,v+(i===3?.45:0),z-.054,.031);
    }
  }
  for(const v of [head,t-.043])k.box(steel,a,b,v,v+.043,z-.14,z-.034);
  for(const x of [a,b-.038])k.box(steel,x,x+.038,y,t,z-.14,z-.03);
  for(let j=0;j<16;j++){
    const x=a+w*2+j*w/16,d=z-.19+(j%2)*.04;
    k.quadUV(lace,[x,y+.05,d],[x+w/16,y+.05,2*z-.34-d],
      [x+w/16,head,2*z-.34-d],[x,head,d],.5,16);
  }
  k.box(sill,a,b,y,y+.018,z-.14,z+.053);
  // Pendant light and its porcelain holder.
  k.box(white,5.89,6.06,2.98,3,-1.14,-.97);
  k.box(steel,5.945,6.005,2.902,2.98,-1.085,-1.025);
  const bulb=new THREE.Mesh(new THREE.SphereGeometry(.043,10,8),white);
  bulb.position.set(5.975,2.88,-1.055);k.add(bulb);
}

function front(k:Kit,tile:THREE.Material):void{
  // Two bays behind the street gates share a tiled porch.
  k.box(sill,4.23,10.6,-.7,PORCH-.038,-2.67,0);
  k.quad(tile,[4.23,PORCH,.006],[10.6,PORCH,.006],[10.6,PORCH,-2.66],[4.23,PORCH,-2.66],2.75);
  k.box(sill,4.23,10.6,PORCH-.038,PORCH,-.04,.006);
  k.box(pink,4.23,10.6,UPPER-.43,UPPER,-2.65,0);
  for(const [a,b] of [[4.23,4.55],[7.52,7.8],[10.41,10.65]]){
    k.box(pink,a,b,-.55,UPPER-.43,-.28,0);
  }
  const openings:Hole[]=[
    {x0:4.99,x1:6.98,y0:PORCH,y1:2.8},{x0:7.31,x1:8.21,y0:PORCH,y1:2.8},
    {x0:8.49,x1:10.24,y0:1.61,y1:2.8},
  ];
  holedWall(k,shade,4.22,10.65,-.6,3,-2.12,openings);
  entrance(k,openings[0],-2.12);
  openings.slice(1).forEach((o,i)=>panes(k,o,-2.12,i?4:2,steel,true));
  k.box(white,4.54,10.41,2.975,2.997,-2.12,-.27);
  wallX(k,shade,10.41,-2.12,-.28,PORCH,3);
  k.box(sill,4.23,7.52,-.26,.28,0,.19);
  k.box(sill,4.23,7.52,.28,.39,0,.091);
  dirt(k,4.23,7.52,.29,.24,.001);
  // Sliding gate parked partly open on the right-hand track.
  grade(k,4.55,5.72,PORCH,1.73,.015,1,'fence');
  grade(k,6.15,7.52,PORCH+.073,1.657,-.035,2,'rising');
  k.box(alu,4.55,7.52,PORCH,PORCH+.011,-.065,-.008);
  for(const x of [6.31,6.86])k.box(white,x,x+.045,PORCH,PORCH+.113,-.06,-.01);
  grade(k,7.8,10.41,PORCH,1.73,.015,2,'alternate');

  sunroom(k);

  const centre={x0:8.13,x1:9.94,y0:4.22,y1:5.54};
  holedWall(k,pink,7.52,10.6,UPPER,EAVE-.21,0,[centre]);
  veneziana(k,centre,0,'front');
  const entry={x0:10.73,x1:13.54,y0:.584,y1:2.99};
  holedWall(k,pink,10.6,13.86,-.7,UPPER,0,[entry]);
  garage(k,entry,0,true);
  ramp(k,entry,.37,.56,.86);

  // Open balcony above the solid garage door, recessed by a full bay.
  const patio={x0:11.12,x1:13.06,y0:UPPER,y1:5.67};
  holedWall(k,shade,10.49,13.86,UPPER,EAVE-.21,-1.84,[patio]);
  veneziana(k,patio,-1.84,'door');
  k.box(pink,10.36,10.6,UPPER,EAVE-.21,-1.84,0);
  k.box(pink,13.57,13.86,UPPER,EAVE-.21,-.27,0);
  k.box(pink,10.6,13.57,5.8,EAVE-.21,-.26,0);
  k.box(tile,10.6,13.57,UPPER-.04,UPPER,-1.84,-.015);
  grade(k,10.6,13.57,UPPER,.94,0,3,'falling');
  side(k,13.73,r=>grade(r,-1.84,-.27,UPPER,.94,0,2,'falling'));
  light(k,12.08,EAVE-.21,-.95);
  for(const [i,x] of [10.91,11.38,12.63,13.18].entries())pot(k,x,UPPER,-.42,i);

  wallX(k,pink,13.86,-2.65,0,-.65,UPPER);
  wallX(k,pink,13.86,-2.65,-1.84,UPPER,EAVE-.21);
  const split=1.96;
  // Narrow ventilator and shutter seen over the wall from the driveway.
  const east=new Kit();
  panes(east,{x0:3.55,x1:4.76,y0:4.98,y1:5.63},.16,3);
  veneziana(east,{x0:6.1,x1:7.88,y0:4.14,y1:5.62},.16,'side');
  const returnWall=east.finish();returnWall.rotation.y=Math.PI/2;returnWall.position.x=13.86;k.add(returnWall);
  k.box(pink,13.86,ROSA_W,-.62,3.32,-.21,0);
  k.box(P('#bcaea5'),13.86,ROSA_W,-.48,split,0,.027);
  k.box(sill,13.86,ROSA_W,split,split+.025,0,.032);
  dirt(k,13.86,ROSA_W,.55,.59,.031);
  const weather=matte({map:manchaTexture(),transparent:true,depthWrite:false,side:THREE.DoubleSide});
  for(const [x,w,h] of [[14.8,.73,.47],[15.53,1.1,.32],[17.9,1.33,.25],[18.98,.48,.35]]){
    k.quadUV(weather,[x,3.32,.009],[x+w,3.32,.009],[x+w,3.32-h,.009],[x,3.32-h,.009],1,1);
  }
  for(const [i,x] of [ROSA_W-.96,ROSA_W-.61].entries()){
    k.box(i?steel:dark,x,x+.286,split+.03,split+.6,0,.07);
    k.box(i?dark:alu,x+.065,x+.221,split+.42,split+.52,.07,.077);
    for(let j=0;j<5;j++)k.box(alu,x+.076+j*.032,x+.083+j*.032,split+.42,split+.52,.077,.08);
  }
  k.box(plain(C.steel),ROSA_W-.75,ROSA_W-.46,2.79,3.07,0,.015);
  const drain=new THREE.Mesh(new THREE.CylinderGeometry(.052,.052,.1,12),dark);
  drain.rotation.x=Math.PI/2;drain.position.set(14.65,2.22,.05);k.add(drain);
  shrub(k,18.32,1.14,-3.44,.72,2.73,C.yellow,392);
  // Aerial on the far side of the balcony.
  for(const x of [15.48,15.62])k.box(alu,x,x+.017,1,6.95,-4.6,-4.58);
  for(let i=0;i<18;i++)bar(k,alu,15.48,3.35+i*.19,15.62,3.54+i*.19,-4.59,.011);
  k.box(alu,15.54,15.555,6.95,8.13,-4.6,-4.58);
  for(let i=0;i<6;i++)k.box(alu,15.21+i*.03,15.89-i*.03,7.62+i*.08,7.631+i*.08,-4.6,-4.58);
  canopy(k,9.045,0,9.63,4.55,EAVE,.77);
}

// The stone return faces the corner. The tall windows around the turn
// belong to the same upper floor, level with the top of the outside stair.
function wing(k:Kit,stone:THREE.Material):void{
  const wall=1.68;
  const high:Hole[]=[
    {x0:-11.57,x1:-9.61,y0:4.26,y1:5.64},
    {x0:-8.84,x1:-7.45,y0:4.93,y1:5.64},
    {x0:-6.69,x1:-4.73,y0:4.26,y1:5.64},
  ];
  side(k,wall,r=>{
    holedWall(r,pink,-13.85,-2.65,-.62,HIGH_EAVE-.21,0,high);
    veneziana(r,high[0],0,'side');veneziana(r,high[2],0,'side');
    panes(r,high[1],0,2);surround(r,high[1],0);
    dirt(r,-13.85,-5.7,2.95,.57,0);
  });
  k.quad(stone,[wall,-.6,-2.65],[4.23,-.6,-2.65],[4.23,HIGH_EAVE-.21,-2.65],[wall,HIGH_EAVE-.21,-2.65],3.55);
  wallZ(k,pink,-2.65,4.23,13.86,6,HIGH_EAVE-.21);
  wallX(k,pink,13.86,-13.85,-2.65,-.5,HIGH_EAVE-.21);
  wallZ(k,pink,-13.85,13.86,wall,1,HIGH_EAVE-.21);
  k.box(shade,4.23,4.4,-.4,UPPER-.28,-2.65,-2.12);
  k.box(dark,3.24,3.4,5.98,6.06,-2.65,-2.46);
  light(k,3.32,5.98,-2.47);
  canopy(k,7.77,-2.65,12.18,11.2,HIGH_EAVE,1.5);
}

function stair(k:Kit,stone:THREE.Material):void{
  // Two opposite flights with a common landing at the garden end.
  // The first climbs away from the front door, the return hugs the stone wall.
  const turn=1.41,end=3.51,n=8,run=(end-turn)/n,rise=(UPPER-PORCH)/(2*n);
  const mid=PORCH+n*rise;
  const granite=[P('#aea79e'),P('#aaa49a'),P('#bcb4a5'),P('#a59f96')];
  k.box(stone,.25,turn,PORCH,mid,-2.49,-.78);
  k.box(stone,.67,turn,PORCH,mid,-.78,-.39);
  k.box(stone,.25,.67,PORCH,mid,-.78,-.714);
  k.quad(stone,[.25,mid,-.714],[.67,mid,-.39],[.67,mid,-.78],[.25,mid,-.78],3);
  k.quad(stone,[.25,PORCH,-.714],[.67,PORCH,-.39],[.67,mid,-.39],[.25,mid,-.714],3);
  const corner=new Kit();
  grade(corner,0,Math.hypot(.42,.324),mid,.91,0,1,'falling');
  const rail=corner.finish();rail.position.set(.25,0,-.714);rail.rotation.y=-Math.atan2(.324,.42);k.add(rail);
  k.box(sill,end,4.23,UPPER-.29,UPPER,-2.65,0);
  k.box(stone,end,4.23,UPPER-.26,UPPER+.006,0,.015);
  grade(k,end,4.23,UPPER,.99,.02,1,'rising');
  side(k,end,r=>grade(r,-1.35,0,UPPER,.99,0,1,'rising'));
  for(let i=0;i<n;i++){
    const x=turn+i*run;
    for(const upper of [false,true]){
      const y=mid+(upper?i:-i)*rise,z=upper?-2.64:-1.36;
      for(let j=0;j<3;j++){
        const a=z+j*.414,b=a+.41,m=granite[(i*3+j*5+i*j)%4];
        k.box(m,x,x+run,upper?y-.24:PORCH-.01,y-.023,a,b);
        k.box(m,x-(upper?.023:0),x+run+(upper?0:.023),y-.024,y,a,b);
      }
    }
  }
  bar(k,shade,turn,mid-.29,end,UPPER-.29,-2.02,.186,1.27);
  grade(k,turn,end,mid,.91,-1.388,2,'rising',n*rise);
  for(const z of [-.136,-1.325])grade(k,turn,end,mid+.045,.86,z,2,'falling',-(n-1)*rise);
  grade(k,.67,turn,mid,.91,-.39,1,'falling');
  side(k,.25,r=>grade(r,-2.49,-.714,mid,.91,0,2,'rising'));
  side(k,turn,r=>grade(r,-.39,-.136,mid,.91,0,1,'rising'));
  // Folded drying rack propped against the bottom tread.
  side(k,end+.085,r=>{
    const tube=plain('#a8c8dc');
    for(const y of [PORCH+.02,PORCH+.53])r.box(tube,-1.26,-.21,y,y+.02,-.016,.01);
    for(const x of [-1.26,-.94,-.52,-.23])r.box(tube,x,x+.02,PORCH+.02,PORCH+.54,-.015,.01);
    for(let j=1;j<6;j++)bar(r,tube,-1.25,PORCH+.02+j*.083,-.22,PORCH+.02+j*.083,0,.005);
  });
}

function garden(k:Kit,stone:THREE.Material,tile:THREE.Material):void{
  // Chamfered corner at pavement level, with the white grille continuing
  // across the diagonal instead of a solid retaining wall around the shrub.
  k.box(sill,.98,4.23,-.55,.268,-2.65,0);
  k.box(sill,SIDE,.98,-.55,.268,-2.65,-1.3);
  k.quad(sill,[SIDE,.268,-1.3],[.98,.268,0],[.98,-.55,0],[SIDE,-.55,-1.3]);
  k.tri(sill,[SIDE,.268,-1.3],[.98,.268,0],[.98,.268,-1.3],[0,0],[1,0],[0,1]);
  k.box(plain(DIVINO.soil),SIDE+.09,1.64,.268,.30,-2.6,-1.38);
  k.box(sill,1.66,4.23,.268,PORCH-.006,-2.65,-.045);
  k.quad(tile,[1.66,PORCH,-.045],[4.23,PORCH,-.045],[4.23,PORCH,-2.65],[1.66,PORCH,-2.65],2.75);
  const bevel=new Kit();
  const {x0,z0,x1,z1,top}=ROSA_GATE;
  grade(bevel,0,Math.hypot(x1-x0,z1-z0),.27,top-.27,0,2,'falling');
  const b=bevel.finish();b.position.set(-x1,0,-z1);b.rotation.y=-Math.atan2(z1-z0,x1-x0);k.add(b);
  grade(k,.98,4.23,.27,1.98,0,2,'rising');
  // Pave the triangular sliver between the chamfer and the two walks.
  const paving=matte({map:calcadaTexture('ceramica'),side:THREE.DoubleSide});
  k.quad(paving,[-.45,.203,-1.38],[-.45,-.001,.07],[1.17,.012,.07],[1.17,.203,-1.38]);
  // Rounded crown over the chamfer with low foliage at the base of the rails.
  for(const [i,x,z,h] of [[0,.46,-1.52,3.26],[1,.99,-.69,3.12],[2,.35,-1.98,2.88],[3,1.46,-.47,2.75]]){
    shrub(k,x,.3,z,.78,h,C.yellow,248+i);
    shrub(k,x,2.03,z,.84,h-1.28,C.yellow,529+i);
    shrub(k,x,.29,z,.54,.93,C.yellow,711+i);
  }

  side(k,SIDE,r=>{
    grade(r,-2.65,-1.3,.268,1.98,0,1,'falling');
    for(const [a,b,y] of [[-6.53,-2.65,2.55],[-13.52,-6.53,3.07]]){
      r.box(sill,a,b,-.6,y,-.2,0);
      r.quad(stone,[a,-.55,.008],[b,-.55,.008],[b,y,.008],[a,y,.008],3.55);
      r.box(steel,a,b,y,y+.055,-.22,.034);
      const lowA=a<-7?1.8:.86,lowB=a<-7?.86:.28;
      r.quadUV(dirtM(),[a,lowA,.014],[b,lowB,.014],[b,lowB+.58,.014],[a,lowA+.58,.014],1,1);
      r.box(tile,a,b,y-.11,y-.04,-2,-.2);
      grade(r,a,b,y+.05,1,-.082,2,a<-7?'fence':'reverseFence');
    }
    // Low gate to the steps up to the service yard.
    r.box(sill,-14.72,-13.52,-.6,2.12,-.2,0);
    grade(r,-14.72,-13.52,2.12,2,0,1,'fence');
    for(let i=0;i<6;i++)r.box(sill,-14.72,-13.52,1.6,2.13+i*.174,-(i+1)*.29,-i*.29);
  });
  k.box(stone,SIDE,1.68,-.5,2.55,-2.65,-2.49);
  k.box(sill,SIDE,1.68,2.4,3.07,-6.55,-6.44);
  k.box(sill,SIDE,1.68,1.65,3.07,-13.52,-13.39);
  for(const [i,z] of [4.49,6.07,8.55,10.2,12.62].entries()){
    const y=z<6.53?2.51:3.03;
    k.box(plain(DIVINO.soil),-.12,.4,y,y+.055,-z-.56,-z+.56);
    shrub(k,.16,y,-z,.395,i===2?1.72:1.27,C.rose,181+i);
  }
}

function service(k:Kit,stone:THREE.Material):void{
  // Flat-roof garage on the high street, a low wall, and a small roofed
  // passage connecting to the house behind it.
  side(k,REAR,r=>{
    const door={x0:-23.58,x1:-20.47,y0:3.16,y1:5.88};
    holedWall(r,pink,-ROSA_D,-20,1.45,6.6,0,[door]);
    garage(r,door,0,false);
    ramp(r,door,3.17,2.78,.89);
    r.box(white,-ROSA_D,-19.92,6.6,6.66,-6,.05);
    r.box(pink,-ROSA_D,-20,5.97,6.6,-6,-.22);
    r.box(pink,-20,-19.8,2.6,6.6,-5.96,-.26);
    r.box(pink,-20,-15.22,1.72,4.95,-.32,0);
    r.box(pink,-15.22,-14.72,1.72,4.52,-.36,0);
    r.quad(stone,[-20,1.7,.01],[-14.72,1.7,.01],[-14.72,3.17,.01],[-20,3.17,.01],3.55);
    r.box(sill,-20,-14.72,3.17,3.22,-.04,.03);
    r.box(steel,-18.47,-17.88,3.24,3.7,.01,.037);
    for(let i=0;i<7;i++)r.box(dark,-18.36,-18.15,3.28+i*.055,3.305+i*.055,.037,.042);
    // Basket projecting from the wall beside the driveway.
    for(const v of [4.49,4.74])r.box(alu,-20.3,-19.6,v,v+.016,.22,.241);
    for(let i=0;i<=6;i++){
      const u=-20.3+i*.113;
      r.box(alu,u,u+.012,4.49,4.505,0,.237);
      r.box(alu,u,u+.012,4.49,4.75,.217,.232);
    }
    dish(r,-21.9,6.65,-2,1.03);
  });
  k.box(pink,REAR,5.5,1.5,6.59,-ROSA_D,-ROSA_D+.2);
  shrub(k,1.33,3.19,-17.42,.66,1.98,C.rose,173);
  k.box(pink,5.36,5.5,1.5,6.59,-ROSA_D,-20);
  k.box(pink,REAR,5.46,1.5,6.59,-20.22,-20);
  k.box(sill,REAR,4,2,3.19,-20,-14.72);
  k.box(sill,1.38,4,2.6,3.19,-14.72,-13.85);
  k.box(pink,2.76,11.94,2.24,5.79,-20,-13.85);
  side(k,2.76,r=>{
    panes(r,{x0:-16.14,x1:-14.89,y0:3.2,y1:5.49},.145,2);
    for(let i=0;i<5;i++)for(const s of [-1,1]){
      bar(r,steel,-15.515,3.26+i*.43,-15.515+s*.61,3.69+i*.43,.074,.048);
    }
    panes(r,{x0:-18.48,x1:-17.16,y0:4.42,y1:5.51},.145,2);
    for(let i=0;i<5;i++)r.box(steel,-18.48,-17.16,4.48+i*.2,4.51+i*.2,.07,.09);
  });
  canopy(k,7.35,-13.85,9.18,6.15,5.99,.74);
  k.box(pink,5.93,9.2,6,7.26,-19.91,-17.74);
  k.box(sill,5.85,9.28,7.26,7.34,-20,-17.66);
}

function build():THREE.Group{
  const k=new Kit();
  const stone=matte({map:quartzitoTexture(),side:THREE.DoubleSide});
  const tile=matte({map:quartzitoTexture(),color:C.plaster,side:THREE.DoubleSide});
  wing(k,stone);
  front(k,tile);
  stair(k,stone);
  garden(k,stone,tile);
  service(k,stone);
  const house=k.finish();
  house.rotation.y=Math.PI;
  const g=new THREE.Group();
  g.add(house);g.userData.h=8.25;
  return g;
}

// Local east/south bounds in metres. Keep the clipped corner walkable.
export const ROSA_SOLIDS:[number,number,number,number,number][]=[
  [-13.86,-4.23,0,2.65,7.1],[-13.86,-1.68,2.65,13.85,8.2],
  [-ROSA_W,-13.86,0,.21,3.37],[-4.23,-.98,0,2.65,4.42],
  [-.98,-SIDE,1.3,2.65,2.25],[-1.68,-SIDE,2.65,6.53,3.6],
  [-1.68,-SIDE,6.53,14.72,4.12],[-2.76,-REAR,14.72,20,4.95],
  [-11.94,-2.76,13.85,20,6.8],[-5.5,-REAR,20,ROSA_D,6.66],
];
export default {category:'Divinolândia',label:'Casa rosa da esquina (R. José Augusto Machado, 248)',build};
