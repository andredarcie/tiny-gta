// Divinolândia (SP) — builds the real town into the scene and drops the player in it.
// Loaded LAZILY by main.ts only when the Divinolândia map is on (?map=divinolandia), so
// the ~1 MB of baked town data never weighs on the classic map. Everything visual comes
// from the model files in src/assets/models/divinolandia/ (this module only places them);
// the layout comes from src/data/divinolandia.json (tools/bake-divinolandia.ts).
//
// v1 scope: the whole real street grid on the real relief, ~3800 houses, the Matriz and
// its plazas, the Rio do Peixe, the Hospital Regional on the hill, the Morro da Torre
// mirante, stadium, cemetery, Prefeitura, coffee rows and riparian forest, parked cars,
// collision, radar, fog and the hospital respawn. Traffic/peds/police/missions still live
// in the classic map and migrate to the town step by step.
import * as THREE from 'three';
import {scene,camera} from '@/core/engine.ts';
import {trackStatic,type StaticCategory} from '@/core/render-census.ts';
import {refs} from '@/core/state.ts';
import {RADAR_H,RADAR_W,type RadarView} from '@/ui/radar.ts';
import {setDivinoTerrain} from '@/core/terrain.ts';
import {player,playerCar,idleCars,cameraRig} from '@/actors/player.ts';
import {message} from '@/ui/hud.ts';
import {mergeStatic} from '../../../assets/models/props/prop-merge.ts';
import {divData as D,divinoHeight,nearGrid,farGrid,PLAY,DIV_OX,DIV_OZ,altitudeAt,SITE_FLOOR,RIO_FINE_CELLS,RIO_BRIDGES,RIO_DEPTH,RIO_BANK,rioNearest} from './data.ts';
import {makeRiverBank} from '../../../assets/models/divinolandia/mata-ciliar.ts';
import {riverBankSpots} from './rio-margem.ts';
import Ponte,{RAIL_Z} from '../../../assets/models/divinolandia/ponte-rio.ts';
import {addObb,obbsNear,setPlayBounds} from './collide.ts';
import {parkOnGround} from '@/actors/vehicle-ground.ts';
import {addSurfaceStrip,addSurfacePolygon} from '../surface-lift.ts';
import {groundHeight} from '@/core/constants.ts';
import {groundRange,fitBuilding,rect} from './ground-fit.ts';
import {makeTerrainTiles,makeTerrainFine,farTerrainMat} from '../../../assets/models/divinolandia/terreno.ts';
import {enableTerrainLod,updateTerrainLod} from '../../../assets/models/divinolandia/terrain-tiles.ts';
import {makeStreets,makeWater,STREET_LIFT,type StreetLine} from '../../../assets/models/divinolandia/rua.ts';
import {addCasa,finalizeCasas,casaTop,EAVE,type CasaSpec} from '../../../assets/models/divinolandia/casa.ts';
import {makeTrees,makeCoffee} from '../../../assets/models/divinolandia/vegetacao.ts';
import {makeSurface,makeWall,makeTomb,makeGoal,type Surface} from '../../../assets/models/divinolandia/praca.ts';
import {streetLight,treeShade,collectLighting} from '../../../assets/models/divinolandia/superficies.ts';
import {makePostes,makePoleWires} from '../../../assets/models/divinolandia/poste.ts';
import Hospital,{HOSP_FOOT,HOSP_LOT} from '../../../assets/models/divinolandia/hospital-regional.ts';
import HospitalAnexo,{ANNEX_FOOT,ANNEX_LOT} from '../../../assets/models/divinolandia/hospital-anexo.ts';
import Torre from '../../../assets/models/divinolandia/torre-mirante.ts';
import MorroDaTorre,{ORIGIN as MORRO_O,MORRO_FOOT} from '../../../assets/models/divinolandia/morro-da-torre.ts';
import Placa from '../../../assets/models/divinolandia/placa.ts';
import Predio from '../../../assets/models/divinolandia/predio-publico.ts';
import Prefeitura,{PREF_FOOT} from '../../../assets/models/divinolandia/prefeitura.ts';
import {buildEuclidesSchool,EUCLIDES_SITE} from '../../../assets/models/divinolandia/escola-euclides.ts';
import Igreja,{IGREJA_FOOT,setChurchFrame} from '../../../assets/models/divinolandia/igreja-matriz.ts';
import PracaAlcindo,{ALCINDO} from '../../../assets/models/divinolandia/praca-alcindo.ts';
import PracaLadislau,{LADISLAU,MATRIZ_AT} from '../../../assets/models/divinolandia/praca-ladislau.ts';
import {CORETO_R} from '../../../assets/models/rural/coreto.ts';
import {STREET_TOP,type GroundAt} from '../../../assets/models/divinolandia/praca-chao.ts';
import Bench from '../../../assets/models/props/park-bench.ts';
import PostoTriangulo,{ORIGIN as TRI_O,POSTO_FOOT as TRI_FOOT} from '../../../assets/models/divinolandia/posto-triangulo.ts';
import PostoPassoni,{ORIGIN as PAS_O,POSTO_FOOT as PAS_FOOT} from '../../../assets/models/divinolandia/posto-passoni.ts';
import PostoLurain,{ORIGIN as LUR_O,POSTO_FOOT as LUR_FOOT} from '../../../assets/models/divinolandia/posto-lurain.ts';
import PostoTaurus,{ORIGIN as TAU_O,POSTO_FOOT as TAU_FOOT} from '../../../assets/models/divinolandia/posto-taurus.ts';
import PostoTaurusCentro,{ORIGIN as TC_O,POSTO_FOOT as TC_FOOT} from '../../../assets/models/divinolandia/posto-taurus-centro.ts';
import MonumentoCiclista,{ORIGIN as MON_O,MONUMENTO_FOOT as MON_FOOT} from '../../../assets/models/divinolandia/monumento-ciclista.ts';
import EntornoCiclista,{ORIGIN as ENT_O,ENTORNO_FOOT as ENT_FOOT} from '../../../assets/models/divinolandia/entorno-ciclista.ts';
import CristoRedentor,{ORIGIN as CRI_O,CRISTO_FOOT as CRI_FOOT} from '../../../assets/models/divinolandia/cristo-redentor.ts';
import Galpao from '../../../assets/models/divinolandia/galpao.ts';
import {IGREJAS} from '../../../assets/models/divinolandia/igrejas-bairro.ts';
import {GALPOES,type GalpaoSpec} from './galpoes.ts';
import Mahindra,{ORIGIN as MAH_O,MAHINDRA_FOOT as MAH_FOOT} from '../../../assets/models/divinolandia/concessionaria-mahindra.ts';
import {buildLoja} from '../../../assets/models/divinolandia/loja-comercio.ts';
import {PUBLICOS,PUBLICOS_OSM} from '../../../assets/models/divinolandia/publicos.ts';
import {PRACAS} from '../../../assets/models/divinolandia/pracas-centro.ts';
import {SITIO} from '../../../assets/models/divinolandia/sitio-maconaria.ts';
import {makeFiatUno} from '../../../assets/models/vehicles/fiat-uno.ts';
import {makeHilux} from '../../../assets/models/vehicles/hilux.ts';
import {makeKombi} from '../../../assets/models/vehicles/kombi.ts';
import {hospitalParked} from './ruas/frente-hospital.ts';
import {splitDetail,updateDetailLod} from '../detail-lod.ts';
import {buildSurveyedStreet} from './ruas/build-rua.ts';
import {STREETS} from './ruas/index.ts';
import {planRoadPoles} from './postes-rua.ts';
import {waterLines,riverAt} from './water.ts';
import {SITE_TABLE,ALL_LOTS,onSiteLot,siteLotPolygon,type LotId} from './sites-table.ts';
import {LOJAS} from './comercio/lojas.ts';
import {planLojas,type Placed} from './comercio/plan.ts';

type P2=[number,number];
const H=divinoHeight;
const w=(p:number[]):P2=>[p[0]+DIV_OX,p[1]+DIV_OZ];

// Static landmark group → identity parent → merged by material (few draw calls).
function placeStatic(obj:THREE.Object3D,category:StaticCategory='landmarks'):THREE.Group{
  const root=new THREE.Group();root.add(obj);
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(o instanceof THREE.Mesh)collectLighting(o);
    if(o!==root){o.matrixAutoUpdate=false;o.updateMatrix();}
  });
  mergeStatic(root,new Set(),{vertexColors:true});
  splitDetail(root);                      // the fine detail drawn only near the camera (detail-lod.ts)
  root.matrixAutoUpdate=false;scene.add(trackStatic(category,root));
  return root;
}
// world-space footprint box of a model-frame box (cx,cz,w,d) under yaw θ (THREE rotation.y)
function obbFromModel(px:number,pz:number,theta:number,cx:number,cz:number,bw:number,bd:number,top:number):void{
  const c=Math.cos(theta),s=Math.sin(theta);
  addObb(px+cx*c+cz*s,pz-cx*s+cz*c,bw,bd,-theta,top);
}
const yawTo=(fx:number,fz:number,tx:number,tz:number):number=>Math.atan2(tx-fx,tz-fz);

const cullGroups:{g:THREE.Group;r:number}[]=[];
let built=false;
let farTerrain:THREE.Group|null=null;

export function buildDivinolandia():void{
  if(built)return;built=true;
  setDivinoTerrain(divinoHeight);
  setPlayBounds(PLAY);

  // ---------- "town" mask (coarse grid around the houses) for ground colour ----------
  const TC=16,tx0=nearGrid.x0,tz0=nearGrid.z0,tnx=Math.ceil((nearGrid.nx*nearGrid.cell)/TC),tnz=Math.ceil((nearGrid.nz*nearGrid.cell)/TC);
  const town=new Float32Array(tnx*tnz);
  for(const h of D.houses){const[x,z]=w(h);const i=Math.floor((x-tx0)/TC),j=Math.floor((z-tz0)/TC);
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const k=(j+b)*tnx+i+a;if(k>=0&&k<town.length)town[k]=Math.max(town[k],a||b?.5:1);}}
  const townAt=(x:number,z:number):number=>{const i=Math.floor((x-tx0)/TC),j=Math.floor((z-tz0)/TC);return i<0||j<0||i>=tnx||j>=tnz?0:town[j*tnx+i];};

  // ---------- terrain: near (playable, 8 m) + far serras (48 m, hole under the near) ----------
  scene.add(trackStatic('terrain',makeTerrainTiles(nearGrid,{town:townAt,fine:RIO_FINE_CELLS})));
  // the Rio do Peixe's bed and banks: the corridor's finer relief (data.ts RIO_FINE)
  scene.add(trackStatic('terrain',makeTerrainFine(nearGrid,RIO_FINE_CELLS,{town:townAt})));
  const nx1=nearGrid.x0+(nearGrid.nx-1)*nearGrid.cell,nz1=nearGrid.z0+(nearGrid.nz-1)*nearGrid.cell,m=farGrid.cell*1.5;
  farTerrain=makeTerrainTiles(farGrid,{skip:{x0:nearGrid.x0+m,x1:nx1-m,z0:nearGrid.z0+m,z1:nz1-m},drop:1.2,mat:farTerrainMat},768);
  enableTerrainLod(farTerrain,farGrid,{distance:1800,stride:4,maxError:3});
  scene.add(trackStatic('terrain',farTerrain));

  // ---------- streets, sidewalks, water ----------
  const SURVEYED=new Set(STREETS.map(s=>s.rua));
  const surveyedLots:{x:number;z:number;width:number;depth:number;rotation:number}[]=[];
  const lines:StreetLine[]=D.roads.map(r=>{
    const pts=r.pts.map(p=>w(p));
    const mid=pts[Math.floor(pts.length/2)];
    // surveyed streets draw their own raised sidewalks, poles and lamps (ruas/build-rua.ts)
    // granite setts: tagged in OSM, or round the Matriz squares (every Street View panorama
    // there shows paralelepípedo; OSM does not tag it)
    const sett=r.sf==='sett'||r.sf!=='hex'&&!!r.p&&Math.hypot(mid[0]-DIV_OX-45,mid[1]-DIV_OZ-5)<130;
    const hex=r.sf==='hex';             // hexagonal concrete pavers (bloquete)
    // road paint as Street View shows it: the double yellow line on the highways and avenues
    // (with white edge lines where there is no kerb), a dashed one on the collector streets,
    // none on the residential streets
    const main=r.k==='primary'||r.k==='primary_link'||r.k==='secondary';
    // (the paver drives — the hospital's — carry their own kerbs: ruas/frente-hospital.ts)
    const sidewalk=!SURVEYED.has(r.n)&&!!r.p&&!hex&&r.k!=='primary'&&r.k!=='primary_link'&&townAt(mid[0],mid[1])>0;
    return{pts,hw:r.hw,paved:!!r.p,sett,hex,sidewalk,verge:!SURVEYED.has(r.n),
      centre:main?'double':r.k==='tertiary'?'dashed':undefined,edges:main&&!sidewalk};
  });
  // zebra crossings at the junctions round the centre: a few metres back from the street crossing
  {
    const key=(p:[number,number]):string=>p[0].toFixed(1)+','+p[1].toFixed(1);
    const owners=new Map<string,number[]>();
    lines.forEach((l,k)=>{for(const p of l.pts){const kk=key(p);const o=owners.get(kk)??[];if(!o.includes(k))o.push(k);owners.set(kk,o);}});
    lines.forEach((l,k)=>{
      if(!l.paved||l.sett||l.hex)return;
      const S=[0];for(let i=1;i<l.pts.length;i++)S.push(S[i-1]+Math.hypot(l.pts[i][0]-l.pts[i-1][0],l.pts[i][1]-l.pts[i-1][1]));
      const junctions=l.pts.map((p,i)=>({i,o:owners.get(key(p))!})).filter(j=>j.o.length>1&&Math.hypot(l.pts[j.i][0]-DIV_OX-45,l.pts[j.i][1]-DIV_OZ-5)<420);
      const zebras:number[]=[];
      for(const j of junctions){
        const back=Math.max(...j.o.filter(q=>q!==k).map(q=>lines[q].hw))+1.5;
        const near=(s:number):boolean=>junctions.some(o=>o!==j&&Math.abs(S[o.i]-s)<back+5);
        if(j.i<l.pts.length-1&&!near(S[j.i]+back+1.5))zebras.push(S[j.i]+back);
        if(j.i>0&&!near(S[j.i]-back-1.5))zebras.push(S[j.i]-back-3);
      }
      if(zebras.length)l.zebras=zebras;
    });
  }
  // sidewalks and verges stay off the Matriz squares (their own paving) and the places' lots
  const squarePolys=[ALCINDO,LADISLAU].map(sq=>{
    const c=Math.cos(sq.rot),s=Math.sin(sq.rot),m=8;
    return([[sq.u0-m,sq.v0-m],[sq.u1+m,sq.v0-m],[sq.u1+m,sq.v1+m],[sq.u0-m,sq.v1+m]] as [number,number][])
      .map(([u,v])=>[sq.x+DIV_OX+u*c-v*s,sq.z+DIV_OZ+u*s+v*c] as [number,number]);
  });
  const inPoly=(x:number,z:number,P:[number,number][]):boolean=>{
    let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const[xi,zi]=P[i],[xj,zj]=P[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)c=!c;}return c;
  };
  scene.add(trackStatic('otherStatic',makeStreets(lines,H,nearGrid,{
    keepWalk:(x,z)=>!squarePolys.some(P=>inPoly(x,z,P))&&!onSiteLot(x-DIV_OX,z-DIV_OZ,1),
    onWalk:(poly,lift)=>addSurfacePolygon(poly,lift),       // the sidewalks people walk (and park) on
  })));
  // ... and register the roadways as the surface wheels and feet rest on (world/surface-lift.ts)
  for(const l of lines)addSurfaceStrip(l.pts,l.hw,l.sett||l.hex?STREET_LIFT.sett+.012:l.paved?STREET_LIFT.paved:STREET_LIFT.dirt);
  // is (x,z) within `margin` of a street's drawn width (roadway + sidewalk)?
  const SC=24,streetHash=new Map<string,{ax:number;az:number;bx:number;bz:number;r:number}[]>();
  for(const l of lines)for(let i=1;i<l.pts.length;i++){
    const[ax,az]=l.pts[i-1],[bx,bz]=l.pts[i],seg={ax,az,bx,bz,r:l.hw+(l.sidewalk?2.1:0)},m=seg.r+3;
    for(let a=Math.floor((Math.min(ax,bx)-m)/SC);a<=Math.floor((Math.max(ax,bx)+m)/SC);a++)
      for(let b=Math.floor((Math.min(az,bz)-m)/SC);b<=Math.floor((Math.max(az,bz)+m)/SC);b++){
        const key=a+'_'+b;let arr=streetHash.get(key);if(!arr){arr=[];streetHash.set(key,arr);}arr.push(seg);
      }
  }
  const nearStreet=(x:number,z:number,margin:number):boolean=>(streetHash.get(Math.floor(x/SC)+'_'+Math.floor(z/SC))||[]).some(g=>{
    const dx=g.bx-g.ax,dz=g.bz-g.az,l2=dx*dx+dz*dz||1;let t=((x-g.ax)*dx+(z-g.az)*dz)/l2;t=t<0?0:t>1?1:t;
    return Math.hypot(x-g.ax-t*dx,z-g.az-t*dz)<g.r+Math.min(margin,3);
  });

  // ---------- surveyed streets (lot by lot from Street View) ----------
  // the bake chained each one into a single polyline (ruas/spec.ts chainPieces), cut into
  // its surface pieces in order: concatenating them gives the arc-length frame of the spec
  // The streets are merged by 200 m block of the town, not one by one: neighbouring
  // streets share the same plaster, tile and paint, so a block draws in a few calls.
  const STREET_BLOCK=200,streetBlocks=new Map<string,THREE.Group>();
  const blockOf=(x:number,z:number):THREE.Group=>{
    const k=Math.floor(x/STREET_BLOCK)+'_'+Math.floor(z/STREET_BLOCK);
    let g=streetBlocks.get(k);if(!g){g=new THREE.Group();streetBlocks.set(k,g);}
    return g;
  };
  const _bc=new THREE.Box3(),_bv=new THREE.Vector3();
  for(const spec of STREETS){
    const pts:[number,number][]=[];
    for(const r of D.roads)if(r.n===spec.rua)for(const p of r.pts){const q=w(p);const last=pts[pts.length-1];if(!last||Math.hypot(last[0]-q[0],last[1]-q[1])>.5)pts.push(q);}
    if(pts.length<2)continue;
    const r=buildSurveyedStreet(spec,pts,D.roads.find(r=>r.n===spec.rua)!.hw,H,o=>{
      // each piece (a lot, a sidewalk run, a tree…) goes to the block of its centre
      o.updateMatrixWorld(true);_bc.setFromObject(o);
      if(_bc.isEmpty())_bv.copy(o.position);else _bc.getCenter(_bv);
      blockOf(_bv.x,_bv.z).add(o);
    });
    scene.add(trackStatic('surveyedStreets',r.wires));                                      // lines aren't merged with the meshes
    surveyedLots.push(...r.footprints);
  }
  for(const g of streetBlocks.values())placeStatic(g,'surveyedStreets');
  // ---------- the cell towers of the centre (seen over the roofs from the street) ----------
  for(const p of D.landmarks.torresCelular){
    const[x,z]=w(p);const t=Torre.build({h:38,painted:false,mirante:false});t.position.set(x,H(x,z),z);placeStatic(t);
    addObb(x,z,3.6,3.6,0,H(x,z)+40);
  }
  scene.add(trackStatic('otherStatic',makeWater(waterLines)));
  // ---------- the bridges over the Rio do Peixe (data.ts RIO_BRIDGES: deck, ramps) ----------
  for(const b of RIO_BRIDGES){
    const road=b.hw-3.4,len=2*b.L,mid=(b.y0+b.y1)/2,bed=riverAt(b.s).y-RIO_DEPTH;
    const p=Ponte.build({len,road,depth:mid-bed+.6,style:/Rodovia/.test(b.name)?'balaustre':'tubo'});
    p.position.set(b.cx,mid,b.cz);p.rotation.order='YXZ';p.rotation.y=Math.atan2(-b.uz,b.ux);p.rotation.z=Math.atan2(b.y1-b.y0,len);
    placeStatic(p);
    // its rails hang over the river: whatever is on the deck hits them, a boat passes beneath
    for(const s of[-1,1]){const rz=RAIL_Z(road);addObb(b.cx-b.uz*s*rz,b.cz+b.ux*s*rz,len,.35,Math.atan2(b.uz,b.ux),mid+1.3,'ponte',mid-.7);}
  }

  // ---------- plazas, greens, pitches, cemetery, schools ----------
  const ground=new THREE.Group();
  const trees:{x:number;y:number;z:number;s:number;r:number}[]=[];
  const deco=new THREE.Group();
  for(const p of [...D.plazas,...D.areas]){
    const pts=p.pts.map(q=>w(q)) as P2[];
    const k=p.k as Surface|'hospital'|'torre';
    if(k==='hospital'||k==='torre')continue;
    if(p.n&&MATRIZ_SQUARES.has(p.n))continue;             // laid out 1:1 below (praca-alcindo/ladislau)
    if(p.n&&SURVEYED_GROUNDS.has(p.n))continue;           // squares and grounds rebuilt from Street View (publicos.ts, pracas-centro.ts)
    if(p.n!=='Escola Municipal Euclides da Cunha')ground.add(makeSurface(k,pts,H,nearGrid));
    let cx=0,cz=0;for(const q of pts){cx+=q[0];cz+=q[1];}cx/=pts.length;cz/=pts.length;
    if(k==='praca'||k==='verde'){
      // a ring of shade trees + benches around the middle of each plaza
      // (an OSM plaza is no circle: keep only the spots well inside it and off the streets)
      let r=1e9;for(const q of pts)r=Math.min(r,Math.hypot(q[0]-cx,q[1]-cz));
      const n=Math.max(4,Math.min(10,Math.floor(r/4)));
      for(let i=0;i<n;i++){const a=i/n*Math.PI*2,rr=r*.62;const x=cx+Math.cos(a)*rr,z=cz+Math.sin(a)*rr;
        if(pointIn([x,z],pts,2.5)&&!nearStreet(x,z,1.5)&&!inOsmBuilding(x,z,2.5))trees.push({x,y:H(x,z),z,s:.75,r:a});}
      if(k==='praca'&&r>8)for(let i=0;i<4;i++){
        const a=i*Math.PI/2+.4,x=cx+Math.cos(a)*r*.38,z=cz+Math.sin(a)*r*.38;
        if(!pointIn([x,z],pts,1.5)||nearStreet(x,z,1.2)||inOsmBuilding(x,z,1))continue;
        const b=Bench.build();b.position.set(x,H(x,z)+.15,z);b.rotation.y=-a+Math.PI/2;deco.add(b);
      }
    }else if(k==='cemiterio'){
      // (the streets and the driveways through it stay open: a gate in the wall, no graves)
      deco.add(makeWall(pts,H,2.2,(x,z)=>nearStreet(x,z,.3)));
      for(let a=-60;a<=60;a+=3.2)for(let b=-60;b<=60;b+=4.6){
        const x=cx+a,z=cz+b;
        if(!pointIn([x,z],pts,3)||nearStreet(x,z,1.3))continue;
        const t=makeTomb();t.position.set(x,H(x,z),z);deco.add(t);
      }
    }else if(k==='campo'||k==='estadio'){
      const o=longAxis(pts);
      for(const s of[-1,1]){
        const gx=cx+Math.cos(o.a)*(o.len/2-3)*s,gz=cz+Math.sin(o.a)*(o.len/2-3)*s;
        const g=makeGoal();g.position.set(gx,H(gx,gz)+.16,gz);g.rotation.y=Math.atan2(-Math.cos(o.a)*s,-Math.sin(o.a)*s);deco.add(g);
      }
    }else if(k==='escola'){
      if(p.n==='Escola Municipal Euclides da Cunha'){
        // The photographed façade faces Rua São Vicente de Paula at the parcel's north edge.
        const schoolX=DIV_OX+EUCLIDES_SITE.x,schoolZ=DIV_OZ+EUCLIDES_SITE.z,schoolYaw=EUCLIDES_SITE.yaw;
        const sine=Math.sin(schoolYaw),cosine=Math.cos(schoolYaw);
        const localHeight=(localX:number,localZ:number):number=>H(schoolX+localX*cosine+localZ*sine,schoolZ-localX*sine+localZ*cosine);
        const baseHeight=localHeight(0,24.5);
        const school=buildEuclidesSchool({groundAt:(x,z)=>localHeight(x,z)-baseHeight});
        school.position.set(schoolX,baseHeight,schoolZ);school.rotation.y=schoolYaw;deco.add(school);
        obbFromModel(schoolX,schoolZ,schoolYaw,0,EUCLIDES_SITE.centerZ,EUCLIDES_SITE.width,EUCLIDES_SITE.depth,baseHeight+10);
      }else{
        const o=longAxis(pts),bw=Math.min(40,o.len*.55),th=Math.atan2(-Math.sin(o.a),Math.cos(o.a));
        const f=slopeFloor(cx,cz,bw,11,-th);
        const b=Predio.build({w:bw,d:11,floors:2,color:0xdfe6cf,base:f.base});b.position.set(cx,f.y,cz);b.rotation.y=th;deco.add(b);
        obbFromModel(cx,cz,th,0,0,bw,11,f.y+8);
      }
    }
  }
  for(const g of ground.children){(g as THREE.Mesh).matrixAutoUpdate=false;}
  scene.add(trackStatic('otherStatic',ground));
  placeStatic(deco);

  // ---------- Igreja Matriz + its two squares, 1:1 from the satellite and Street View ----------
  // Each square is laid out in its own frame (u along the street grid, v across) and draped
  // on the real terrain; the church stands on its terrace, the levelled `matriz` lot.
  const L=D.landmarks;
  const [mx,mz]=w([L.matriz.cx,L.matriz.cz]);
  const [px,pz]=w([L.pracaMatriz.x,L.pracaMatriz.z]);
  const square=(sq:{x:number;z:number;rot:number})=>{
    const ox=sq.x+DIV_OX,oz=sq.z+DIV_OZ,c=Math.cos(sq.rot),s=Math.sin(sq.rot),y0=H(ox,oz);
    const at:GroundAt=(u:number,v:number):number=>H(ox+u*c-v*s,oz+u*s+v*c)-y0;
    // the terrain grid's lines in the square's frame, so its surfaces lie exactly on the ground
    at.grid=[(u,v)=>(ox+u*c-v*s-nearGrid.x0)/nearGrid.cell,(u,v)=>(oz+u*s+v*c-nearGrid.z0)/nearGrid.cell];
    const world=(u:number,v:number):[number,number]=>[ox+u*c-v*s,oz+u*s+v*c];
    return{ox,oz,y0,th:-sq.rot,at,world};
  };
  {
    // the squares' paving and the setts of the streets round them are drawn at STREET_TOP
    for(const sq of[ALCINDO,LADISLAU]){
      const Q=square(sq),m=8;                                    // (the ring streets: ~8 m round each block)
      addSurfacePolygon([[sq.u0-m,sq.v0-m],[sq.u1+m,sq.v0-m],[sq.u1+m,sq.v1+m],[sq.u0-m,sq.v1+m]].map(([u,v])=>Q.world(u,v)),STREET_TOP);
    }
    const A=square(ALCINDO);
    const g=PracaAlcindo.build({groundAt:A.at});g.position.set(A.ox,A.y0,A.oz);g.rotation.y=A.th;placeStatic(g);
    const top=(u:number,v:number,h:number):number=>A.y0+A.at(u,v)+h;
    obbFromModel(A.ox,A.oz,A.th,40.5,4.5,CORETO_R*2,CORETO_R*2,top(40.5,4.5,1.3));        // coreto (stand on it: floor 1.3)
    obbFromModel(A.ox,A.oz,A.th,4.5,4.5,10.8,10.8,top(4.5,4.5,.6));                       // fountain basin
    obbFromModel(A.ox,A.oz,A.th,-32.2,-29.8,10.5,8.5,top(-32.2,-29.8,3.3));               // shelter
    obbFromModel(A.ox,A.oz,A.th,-36.4,35.5,2.8,5.6,top(-36.4,35.5,2.9));                  // snack kiosk
    {const[x,z]=A.world(4.6,-26.2);addObb(x,z,9.4,9.4,ALCINDO.rot+.56,top(4.6,-26.2,4.2));} // white pavilion
    const Ld=square(LADISLAU);
    const gl=PracaLadislau.build({groundAt:Ld.at});gl.position.set(Ld.ox,Ld.y0,Ld.oz);gl.rotation.y=Ld.th;placeStatic(gl);
    const[cx,cz]=Ld.world(MATRIZ_AT.u,MATRIZ_AT.v),fy=SITE_FLOOR.matriz;
    const church=Igreja.build();church.position.set(cx,fy,cz);church.rotation.y=Ld.th;setChurchFrame(church);placeStatic(church);
    for(const[bx,bz,bw,bd,ht]of IGREJA_FOOT)obbFromModel(cx,cz,Ld.th,bx,bz,bw,bd,fy+ht);
  }

  // ---------- Prefeitura and the other mapped public buildings ----------
  // the Prefeitura, rebuilt from Street View on its levelled lot (sites-table.ts)
  {
    const s=SITE_TABLE.prefeitura,th=s.face;
    const ox=s.x+DIV_OX-Math.sin(th)*.8,oz=s.z+DIV_OZ-Math.cos(th)*.8,y=SITE_FLOOR.prefeitura;
    const pref=Prefeitura.build();pref.position.set(ox,y,oz);pref.rotation.y=th;placeStatic(pref);
    for(const[cx,cz,bw,bd,ht]of PREF_FOOT)obbFromModel(ox,oz,th,cx,cz,bw,bd,y+ht);
  }
  for(const b of D.buildings){
    if(b.kind==='townhall')continue;                      // built above
    if(PUBLICOS_OSM.has(b.name??'')&&(b.name||Math.hypot(b.cx-590,b.cz-322)<10))continue;   // rebuilt from Street View (publicos.ts)
    const [bx,bz]=w([b.cx,b.cz]),th=-b.rot;
    const fl=b.kind==='church'||b.kind==='place_of_worship'?1:2;
    const f=slopeFloor(bx,bz,Math.max(8,b.w),Math.max(8,b.d),b.rot);
    const pr=Predio.build({w:Math.max(8,b.w),d:Math.max(8,b.d),floors:fl,color:0xe7e1d3,base:f.base});
    pr.position.set(bx,f.y,bz);pr.rotation.y=th;placeStatic(pr);
    obbFromModel(bx,bz,th,0,0,Math.max(8,b.w),Math.max(8,b.d),f.y+fl*3.4+1);
  }

  // ---------- Hospital Regional: the old sanatorium + its modern annex, on their real
  // footprint (sites-table.ts); both share the sanatorium's frame, each on its own lot ----------
  for(const[id,model,lot,foot]of[['hospital',Hospital,HOSP_LOT,HOSP_FOOT],['hospitalAnnex',HospitalAnexo,ANNEX_LOT,ANNEX_FOOT]] as const){
    const s=SITE_TABLE[id],th=s.face,c=Math.cos(th),sn=Math.sin(th),y=SITE_FLOOR[id];
    const ox=s.x+DIV_OX-(lot.x*c+lot.z*sn),oz=s.z+DIV_OZ-(-lot.x*sn+lot.z*c);
    const m=model.build();m.position.set(ox,y,oz);m.rotation.y=th;placeStatic(m);
    for(const[cx,cz,bw,bd,ht]of foot)obbFromModel(ox,oz,th,cx,cz,bw,bd,y+ht);
  }
  // the sanatorium's glass entrance is the street door of the game's hospital (models/city/hospital.ts)

  // ---------- the four fuel stations, the Monumento ao Ciclista and its surroundings (the
  // lots round the east entrance, the Mahindra dealer), 1:1 from Street View (posto-*.ts,
  // monumento-ciclista.ts, entorno-ciclista.ts, concessionaria-mahindra.ts) and the Cristo Redentor on the hill north of the
  // river (cristo-redentor.ts): each is built in town-local metres and stands on the
  // real slope of its lot (sites-table.ts DRAPED_LOTS) ----------
  for(const[model,origin,foot]of[[PostoTriangulo,TRI_O,TRI_FOOT],[PostoPassoni,PAS_O,PAS_FOOT],[PostoLurain,LUR_O,LUR_FOOT],[PostoTaurus,TAU_O,TAU_FOOT],[PostoTaurusCentro,TC_O,TC_FOOT],
    [MonumentoCiclista,MON_O,MON_FOOT],[EntornoCiclista,ENT_O,ENT_FOOT],[Mahindra,MAH_O,MAH_FOOT],[CristoRedentor,CRI_O,CRI_FOOT]] as const){
    const[ox,oz]=w(origin),y0=H(ox,oz);
    const at:GroundAt=(x:number,z:number):number=>H(x+DIV_OX,z+DIV_OZ)-y0;
    at.grid=[(x,_z)=>(x+DIV_OX-nearGrid.x0)/nearGrid.cell,(_x,z)=>(z+DIV_OZ-nearGrid.z0)/nearGrid.cell];
    const m=model.build({groundAt:at});m.position.set(ox,y0,oz);placeStatic(m);
    for(const[x,z,bw,bd,rot,ht]of foot){const[wx,wz]=w([x,z]);addObb(wx,wz,bw,bd,rot,H(wx,wz)+ht);}
  }

  // ---------- Morro da Torre: the telecom compound, the masts and the mirante (morro-da-torre.ts) ----------
  {
    const[ox,oz]=w(MORRO_O),y0=H(ox,oz);
    const at:GroundAt=(x:number,z:number):number=>H(x+DIV_OX,z+DIV_OZ)-y0;
    at.grid=[(x,_z)=>(x+DIV_OX-nearGrid.x0)/nearGrid.cell,(_x,z)=>(z+DIV_OZ-nearGrid.z0)/nearGrid.cell];
    const m=MorroDaTorre.build({groundAt:at});m.position.set(ox,y0,oz);placeStatic(m);
    for(const[x,z,bw,bd,rot,ht]of MORRO_FOOT){const[wx,wz]=w([x,z]);addObb(wx,wz,bw,bd,rot,H(wx,wz)+ht);}
  }

  // ---------- welcome sign on the highway at the east entrance (by the Petrobras station) ----------
  {
    const [ex,ez]=w(L.posto);let best:[number,number,number]|null=null,bd=1e9;
    for(const r of D.roads){if(r.k!=='primary')continue;for(let i=1;i<r.pts.length;i++){
      const[x,z]=w(r.pts[i]),d=Math.hypot(x-ex-120,z-ez);if(d<bd){bd=d;const[x0,z0]=w(r.pts[i-1]);best=[x,z,Math.atan2(x-x0,z-z0)];}}}
    if(best){
      const[x,z,hd]=best,nx=Math.cos(hd)*7,nz=-Math.sin(hd)*7;
      const sg=Placa.build({lines:['DIVINOLÂNDIA','ALT. 1058 m'],w:5.2,h:1.8});
      sg.position.set(x+nx,H(x+nx,z+nz),z+nz);sg.rotation.y=hd+Math.PI;placeStatic(sg);
    }
  }

  // ---------- public buildings, grounds and squares rebuilt from Street View (publicos.ts,
  // pracas-centro.ts), each on the real slope of its lot ----------
  for(const p of[...PUBLICOS,...PRACAS,...SITIO,...IGREJAS]){
    const[ox,oz]=w(p.origin),y0=H(ox,oz);
    const at:GroundAt=(x:number,z:number):number=>H(x+DIV_OX,z+DIV_OZ)-y0;
    at.grid=[(x,_z)=>(x+DIV_OX-nearGrid.x0)/nearGrid.cell,(_x,z)=>(z+DIV_OZ-nearGrid.z0)/nearGrid.cell];
    const m=p.build(at);m.position.set(ox,y0,oz);placeStatic(m);
    for(const[x,z,bw,bd,rot,ht]of p.foot){const[wx,wz]=w([x,z]);addObb(wx,wz,bw,bd,rot,H(wx,wz)+ht);}
  }

  // ---------- the real businesses (supermarkets, banks, shops), from Street View ----------
  // (comercio/lojas.ts + plan.ts): each a Fachada dressed as the shop it is, on the
  // sidewalk line of its street; the generated houses under them are left out below
  const lojas=planLojas(LOJAS);
  {
    const shops=new THREE.Group();
    for(const p of lojas){
      // (on a surveyed street the shop floor is the top of its raised sidewalk: KERB_H + .15)
      const[x,z]=w([p.x,p.z]),y=H(x,z)+(SURVEYED.has(p.road)?.32:.15);
      const lo=Math.min(y,groundRange(lojaCorners(p).map(([lx,lz])=>[lx+DIV_OX,lz+DIV_OZ] as P2)).min);   // exact low under the shop
      // built at its surveyed frontage (signs and openings are laid out for it), then squeezed
      // to the frontage the planner could give it at a street corner
      const g=buildLoja({w:p.spec.w,f:{...p.spec.f,d:p.d-(p.spec.f.setback??0)},shop:p.spec.shop,kind:p.spec.kind,base:Math.min(-.4,lo-y-.4),seed:[...p.spec.id].reduce((h,c)=>(h*31+c.charCodeAt(0))%9973,7)});
      g.position.set(x,y,z);g.rotation.y=Math.atan2(p.nx,p.nz);g.scale.x=p.w/p.spec.w;shops.add(g);
      const c=p.d/2;addObb(x-p.nx*c,z-p.nz*c,p.w,p.d,-Math.atan2(p.nx,p.nz),y+(p.spec.f.floors??1)*3+1.2);
    }
    placeStatic(shops,'shops');
  }

  // ---------- the sheds and large buildings (galpoes.ts, from Street View + satellite) ----------
  // each on the real slope of its lot; one touching a game place, a rebuilt public building,
  // a surveyed business or the school campus is left out (those were surveyed first)
  const galpoes:{spec:GalpaoSpec;rect:P2[]}[]=[];
  for(const spec of GALPOES){
    const rect=rectCorners(spec.c[0],spec.c[1],spec.w,spec.d,spec.rot);
    if(houseOnSite(spec.c[0],spec.c[1],spec.w,spec.d,spec.rot))continue;
    if(PUB_SOLIDS.some(([sx,sz,sw,sd,sr])=>Math.hypot(sx-spec.c[0],sz-spec.c[1])<90&&rectsOverlap(rect,rectCorners(sx,sz,sw+1,sd+1,sr))))continue;
    if(lojas.some(p=>Math.hypot(p.x-spec.c[0],p.z-spec.c[1])<90&&rectsOverlap(rect,lojaCorners(p,.3))))continue;
    if(rectsOverlap(rect,EUCLIDES_LOT))continue;
    galpoes.push({spec,rect});
  }
  {
    const sheds=new THREE.Group();
    for(const{spec}of galpoes){
      const c=Math.cos(spec.rot),sn=Math.sin(spec.rot);
      const toWorld=(lx:number,lz:number):[number,number]=>[spec.c[0]+DIV_OX+lx*c-lz*sn,spec.c[1]+DIV_OZ+lx*sn+lz*c];
      const[fx,fz]=toWorld(0,spec.d/2),y0=H(fx,fz),[x,z]=toWorld(0,0);  // floor = the ground at the middle of the street front
      const at:GroundAt=(lx:number,lz:number):number=>{const[wx,wz]=toWorld(lx,lz);return H(wx,wz)-y0;};
      const g=Galpao.build({...spec.o,w:spec.w,d:spec.d,groundAt:at});
      g.position.set(x,y0,z);g.rotation.y=-spec.rot;sheds.add(g);
      // collision: the closed body; an open shed only by its posts, a front open on posts by its back half
      const top=y0+spec.o.h+3,open=spec.o.open??'none';
      if(spec.o.net)continue;
      if(open==='none')addObb(x,z,spec.w,spec.d,spec.rot,top);
      else if(open==='front'){const[bx,bz]=toWorld(0,-spec.d/4);addObb(bx,bz,spec.w,spec.d/2,spec.rot,top);}
      else for(const[u,v]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const[px,pz]=toWorld(u*spec.w/2,v*spec.d/2);addObb(px,pz,.5,.5,0,top);}
    }
    placeStatic(sheds,'sheds');
  }
  const onGalpao=(x:number,z:number,m=2):boolean=>galpoes.some(({spec})=>{
    const dx=x-spec.c[0],dz=z-spec.c[1],c=Math.cos(spec.rot),sn=Math.sin(spec.rot);
    return Math.abs(dx*c+dz*sn)<spec.w/2+m&&Math.abs(-dx*sn+dz*c)<spec.d/2+m;});

  // ---------- houses ----------
  const casas:CasaSpec[]=[];
  for(let i=0;i<D.houses.length;i++){
    const[hx0,hz0,hw,hd,rot,fl,c,roof,shop]=D.houses[i];
    if(houseOnSite(hx0,hz0,hw,hd,rot))continue;           // the lot of a game place (sites-table.ts)
    if(PUB_SOLIDS.some(([sx,sz,sw,sd,sr])=>Math.hypot(sx-hx0,sz-hz0)<60&&rectsOverlap(rectCorners(hx0,hz0,hw,hd,rot),rectCorners(sx,sz,sw+1,sd+1,sr))))continue;   // a rebuilt public building
    if(lojas.some(p=>Math.hypot(p.x-hx0,p.z-hz0)<40&&rectsOverlap(rectCorners(hx0,hz0,hw,hd,rot),lojaCorners(p,.3))))continue;   // a real business stands there
    if(rectsOverlap(rectCorners(hx0,hz0,hw,hd,rot),EUCLIDES_LOT))continue;   // the school's campus and its entrance
    if(galpoes.some(gp=>Math.hypot(gp.spec.c[0]-hx0,gp.spec.c[1]-hz0)<90&&rectsOverlap(rectCorners(hx0,hz0,hw,hd,rot),gp.rect)))continue;   // a real shed stands there
    const[x,z]=w([hx0,hz0]),cs=Math.cos(rot),sn=Math.sin(rot);
    // level floor at the doorstep (street side), base down to the lowest ground under the
    // whole footprint — exact (ground-fit.ts), so no wall ever floats over a dip
    const front=H(x-sn*hd/2,z+cs*hd/2);
    const fit=fitBuilding(rect(x,z,hw,hd,rot),[x-sn*hd/2,z+cs*hd/2],{footing:.6,maxBuried:HOUSE_CUT,lift:.36});   // floor above the kerbed sidewalk (rua.ts STREET_LIFT.walk)
    const floor=fit.floor,base=fit.base;
    if(floor-front>1.45)continue;                         // a place's levelled pad left it on a bank too steep for a doorstep
    casas.push({x,z,w:hw,d:hd,rot,floor,base,floors:fl,color:c,flat:!!roof,shop,seed:i+1,step:floor-front});
  }
  sideEaves(casas);
  for(const spec of casas){
    addCasa(spec);
    addObb(spec.x,spec.z,spec.w,spec.d,spec.rot,spec.floor+casaTop(spec));
  }
  for(const g of finalizeCasas()){scene.add(trackStatic('houses',g));cullGroups.push({g,r:1100});}

  // Capture all surveyed downtown houses, shops, public buildings, and sheds for 3D radar & map rendering.
  extraMapBlocks=[
    ...surveyedLots.map(s=>({cx:s.x,cz:s.z,w:s.width,d:s.depth,rot:s.rotation,h:7.8,landmark:false})),
    ...lojas.map(p=>({cx:p.x-p.nx*p.d/2+DIV_OX,cz:p.z-p.nz*p.d/2+DIV_OZ,w:p.w,d:p.d,rot:Math.atan2(p.uz,p.ux),h:8.5,landmark:false})),
    ...PUB_SOLIDS.map(([x,z,width,depth,rotation])=>({cx:x+DIV_OX,cz:z+DIV_OZ,w:width,d:depth,rot:rotation,h:11.5,landmark:true})),
    ...galpoes.map(({spec})=>({cx:spec.c[0]+DIV_OX,cz:spec.c[1]+DIV_OZ,w:spec.w,d:spec.d,rot:spec.rot,h:9.5,landmark:false})),
  ];
  atlas=null;
  radarCache=null;

  // ---------- utility poles along inhabited streets ----------
  const poleRoutes=planRoadPoles({
    roads:lines.map((line,index)=>{
      const road=D.roads[index],mid=line.pts[Math.floor(line.pts.length/2)];
      const arterial=road.k==='primary'||road.k==='secondary';
      return{name:road.n,pts:line.pts,halfWidth:line.hw,paved:line.paved,sidewalk:line.sidewalk,
        enabled:line.sidewalk||arterial&&townAt(mid[0],mid[1])>0};
    }),
    houses:[...D.houses.map(([x,z,width,depth,rotation])=>({x:x+DIV_OX,z:z+DIV_OZ,width,depth,rotation})),...surveyedLots,
      ...lojas.map(p=>({x:p.x-p.nx*p.d/2+DIV_OX,z:p.z-p.nz*p.d/2+DIV_OZ,width:p.w,depth:p.d,rotation:Math.atan2(p.uz,p.ux)})),
      ...PUB_SOLIDS.map(([x,z,width,depth,rotation])=>({x:x+DIV_OX,z:z+DIV_OZ,width,depth,rotation})),
      ...D.buildings.map(b=>({x:b.cx+DIV_OX,z:b.cz+DIV_OZ,width:Math.max(8,b.w),depth:Math.max(8,b.d),rotation:b.rot})),
      ...galpoes.map(({spec})=>({x:spec.c[0]+DIV_OX,z:spec.c[1]+DIV_OZ,width:spec.w,depth:spec.d,rotation:spec.rot}))],
    protectedAreas:[...[...D.areas,...D.plazas].map(area=>area.pts),...(Object.keys(ALL_LOTS) as LotId[]).map(id=>siteLotPolygon(id,3))]
      .map(area=>area.map(point=>w(point))),
    surveyedStreets:[...SURVEYED],
  }).map(route=>route.map(site=>({...site,y:H(site.x,site.z)})));
  const poles=poleRoutes.flat();
  for(const pole of poles)streetLight(pole.x+2.2*Math.sin(pole.r),pole.z+2.2*Math.cos(pole.r));
  scene.add(trackStatic('otherStatic',makePostes(poles)),trackStatic('otherStatic',makePoleWires(poleRoutes)));
  for(const pole of poles)addObb(pole.x,pole.z,.36,.36,0,pole.y+10.5);

  // ---------- vegetation ----------
  // (the Rio do Peixe's channel and muddy banks were reshaped at load: nothing of the bake there)
  const inRio=(lx:number,lz:number,m:number):boolean=>{const q=rioNearest(lx+DIV_OX,lz+DIV_OZ);return!!q&&q.d<q.w+RIO_BANK+m;};
  for(let i=0;i<D.trees.length;i+=3){
    if(onSiteLot(D.trees[i],D.trees[i+1],3))continue;
    if(inRio(D.trees[i],D.trees[i+1],1))continue;
    if(inMatrizSquare(D.trees[i],D.trees[i+1]))continue;      // their trees are the surveyed ones
    if(onGalpao(D.trees[i],D.trees[i+1]))continue;
    const[x,z]=w([D.trees[i],D.trees[i+1]]);trees.push({x,y:H(x,z)-.1,z,s:D.trees[i+2],r:i});
  }
  // the Rio do Peixe's banks (rio-margem.ts): clear of the streets, the bridges, the places and
  // anything with a collision box
  {
    const free=(x:number,z:number,r:number):boolean=>!nearStreet(x,z,2)&&!onSiteLot(x-DIV_OX,z-DIV_OZ,2)&&!obbsNear(x,z,r).length&&
      x>PLAY.x0&&x<PLAY.x1&&z>PLAY.z0&&z<PLAY.z1;
    const{bank,trees:rt}=riverBankSpots(H,free);
    trees.push(...rt);
    for(const g of makeRiverBank(bank)){scene.add(trackStatic('vegetation',g));cullGroups.push({g,r:520});}
  }
  for(const t of trees)treeShade(t.x,t.z,t.s);
  for(const g of makeTrees(trees)){scene.add(trackStatic('vegetation',g));cullGroups.push({g,r:900});}
  const cof:{x:number;y:number;z:number;s:number;r:number}[]=[];
  for(let i=0;i<D.coffee.length;i+=3){
    if(onSiteLot(D.coffee[i],D.coffee[i+1],3)||onGalpao(D.coffee[i],D.coffee[i+1])||inRio(D.coffee[i],D.coffee[i+1],3))continue;
    const[x,z]=w([D.coffee[i],D.coffee[i+1]]);cof.push({x,y:H(x,z)-.15,z,s:1,r:D.coffee[i+2]});
  }
  for(const g of makeCoffee(cof)){scene.add(trackStatic('vegetation',g));cullGroups.push({g,r:650});}

  // ---------- parked cars on the streets around the Matriz (enter with E) ----------
  const parked:{k:'uno'|'kombi'|'hilux';c:number}[]=[{k:'hilux',c:0xaeb2b5},{k:'uno',c:0xc23b4e},{k:'kombi',c:0},{k:'uno',c:0xe8e6df},{k:'uno',c:0x3b7ac2},{k:'uno',c:0x5b5f6b},{k:'kombi',c:0}];
  const spots=streetSpots(lines,px,pz,parked.length+1);
  // the pink hero car waits right next to the plaza
  if(spots[0]){const s=spots[0];parkOnGround(playerCar.g,groundHeight,s.x,s.z,s.h);playerCar.heading=s.h;}
  parked.forEach((p,i)=>{
    const s=spots[i+1];if(!s)return;
    const g=p.k==='uno'?makeFiatUno(p.c):p.k==='hilux'?makeHilux(p.c):makeKombi();
    parkOnGround(g,groundHeight,s.x,s.z,s.h);                // on its four wheels, on the drawn paving
    idleCars.push({g,heading:s.h,speed:0,name:p.k==='uno'?'UNO MILLE':p.k==='hilux'?'HILUX':'KOMBI',police:false});
  });
  // ... and in the Hospital Regional's red-earth car park (ruas/frente-hospital.ts)
  for(const p of hospitalParked()){
    const g=p.k==='uno'?makeFiatUno(p.c):p.k==='hilux'?makeHilux(p.c):makeKombi();
    parkOnGround(g,groundHeight,p.x,p.z,p.h);
    idleCars.push({g,heading:p.h,speed:0,name:p.k==='uno'?'UNO MILLE':p.k==='hilux'?'HILUX':'KOMBI',police:false});
  }

  // ---------- the player: in the Praça, facing the Matriz ----------
  const sx=px+(mx-px)*.35,sz=pz+(mz-pz)*.35+6;
  player.g.position.set(sx,H(sx,sz),sz);
  player.heading=yawTo(sx,sz,mx,mz);cameraRig.yaw=player.heading;

  // ---------- radar ----------
  refs.divinoMinimap=drawRadar;
  refs.divinoFullMap=drawFullMap;
  refs.divinoPlace=placeName;
  refs.divinoAltitude=altitudeAt;
  refs.divinoWelcome=():void=>message('DIVINOLÂNDIA · SP — '+Math.round(altitudeAt(player.g.position.x,player.g.position.z))+' m','var(--gold)');
}

// distance culling for the big batched groups (houses, woods, coffee)
export function updateDivinolandia(px:number,pz:number):void{
  if(farTerrain)updateTerrainLod(farTerrain,camera.position);
  updateDetailLod(camera.position);
  for(const{g,r}of cullGroups){const dx=g.userData.cx-px,dz=g.userData.cz-pz;g.visible=dx*dx+dz*dz<r*r;}
}

// ---------- helpers ----------
// Side eaves of the terraced houses: a neighbour standing within two eaves of a side wall
// (and facing it along the house's depth) gets half the gap each, so the roofs meet
// instead of one eave running into the other house's wall.
function sideEaves(list:CasaSpec[]):void{
  const C=24,grid=new Map<string,number[]>();
  list.forEach((h,k)=>{const key=Math.floor(h.x/C)+'_'+Math.floor(h.z/C);let a=grid.get(key);if(!a){a=[];grid.set(key,a);}a.push(k);});
  list.forEach((h,k)=>{
    const c=Math.cos(h.rot),s=Math.sin(h.rot),e:[number,number]=[EAVE,EAVE];
    const i0=Math.floor(h.x/C),j0=Math.floor(h.z/C);
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const o of grid.get((i0+a)+'_'+(j0+b))||[]){
      if(o===k)continue;
      const n=list[o];
      // the neighbour's corners in this house's frame (u along the façade, v along its depth)
      let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;
      for(const[x,z]of rectCorners(n.x,n.z,n.w,n.d,n.rot)){
        const dx=x-h.x,dz=z-h.z,u=dx*c+dz*s,v=-dx*s+dz*c;
        u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);
      }
      if(v1<-h.d/2-EAVE||v0>h.d/2+EAVE)continue;              // not beside it
      if(u0>=h.w/2-.05&&u0-h.w/2<2*EAVE)e[1]=Math.min(e[1],Math.max(0,(u0-h.w/2)/2-.02));
      if(u1<=-h.w/2+.05&&-h.w/2-u1<2*EAVE)e[0]=Math.min(e[0],Math.max(0,(-h.w/2-u1)/2-.02));
    }
    h.eave=e;
  });
}
// inside (or within m of) one of the mapped buildings drawn as a Predio box (world x,z)
function inOsmBuilding(x:number,z:number,m:number):boolean{
  return D.buildings.some(b=>{
    if(b.kind==='townhall')return false;
    const dx=x-b.cx-DIV_OX,dz=z-b.cz-DIV_OZ,c=Math.cos(b.rot),s=Math.sin(b.rot);
    return Math.abs(dx*c+dz*s)<Math.max(8,b.w)/2+m&&Math.abs(-dx*s+dz*c)<Math.max(8,b.d)/2+m;
  });
}
// How deep a generated house may be cut into the slope behind it (a storey: the graded
// streets leave the ground behind the front lots higher than the doorstep on hillsides)
const HOUSE_CUT=3.5;
// Floor of a plain box building (Predio) on a slope: the mean ground, but buried at most
// 1.2 m on the high side; its plinth (`base` below the floor) reaches the lowest ground.
function slopeFloor(x:number,z:number,w:number,d:number,rot:number):{y:number;base:number}{
  const{min,max}=groundRange(rect(x,z,w,d,rot));               // exact, over the whole footprint
  const y=Math.max((min+max)/2,max-1.2);
  return{y,base:Math.max(1.5,y-min+.4)};
}
// the Euclides da Cunha campus (escola-euclides.ts frame: x across, z toward the street),
// grown 1.5 m, town-local
const EUCLIDES_LOT:P2[]=(()=>{
  const E=EUCLIDES_SITE,c=Math.cos(E.yaw),s=Math.sin(E.yaw),hw=E.width/2+1.5,z0=E.centerZ-E.depth/2-1.5,z1=E.centerZ+E.depth/2+1.5;
  return[[-hw,z0],[hw,z0],[hw,z1],[-hw,z1]].map(([x,z])=>[E.x+x*c+z*s,E.z-x*s+z*c] as P2);
})();
// a generated house touching a game place's lot (the two rectangles overlap)
function houseOnSite(x:number,z:number,hw:number,hd:number,rot:number):boolean{
  if(onSiteLot(x,z))return true;
  const house=rectCorners(x,z,hw,hd,rot);
  return(Object.keys(ALL_LOTS) as LotId[]).some(id=>{
    const s=ALL_LOTS[id];
    return Math.hypot(s.x-x,s.z-z)<(Math.hypot(s.w,s.d)+Math.hypot(hw,hd))/2+2&&rectsOverlap(house,siteLotPolygon(id,2));
  });
}
// the four corners (town-local) of a business's lot, grown by m
function lojaCorners(p:Placed,m=0):P2[]{
  const a=p.w/2+m;
  return[[-a,-m],[a,-m],[a,p.d+m],[-a,p.d+m]].map(([u,v])=>[p.x+p.ux*u-p.nx*v,p.z+p.uz*u-p.nz*v] as P2);
}
// corners of a w×d rectangle centred at (x,z) whose local +x runs along (cos rot, sin rot)
function rectCorners(x:number,z:number,w:number,d:number,rot:number):P2[]{
  const c=Math.cos(rot),s=Math.sin(rot);
  return[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[x+u*w/2*c-v*d/2*s,z+u*w/2*s+v*d/2*c] as P2);
}
// separating-axis test of two convex quads
function rectsOverlap(a:P2[],b:P2[]):boolean{
  for(const poly of[a,b])for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],nx=q[1]-p[1],nz=p[0]-q[0];
    let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
    for(const v of a){const d=v[0]*nx+v[1]*nz;a0=Math.min(a0,d);a1=Math.max(a1,d);}
    for(const v of b){const d=v[0]*nx+v[1]*nz;b0=Math.min(b0,d);b1=Math.max(b1,d);}
    if(a1<=b0||b1<=a0)return false;
  }
  return true;
}
function pointIn(p:P2,poly:P2[],inset:number):boolean{
  let ins=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const[xi,zi]=poly[i],[xj,zj]=poly[j];
    if((zi>p[1])!==(zj>p[1])&&p[0]<(xj-xi)*(p[1]-zi)/(zj-zi)+xi)ins=!ins;
  }
  if(!ins)return false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const[ax,az]=poly[j],[bx,bz]=poly[i],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1;
    let t=((p[0]-ax)*dx+(p[1]-az)*dz)/l2;t=t<0?0:t>1?1:t;
    if(Math.hypot(p[0]-ax-t*dx,p[1]-az-t*dz)<inset)return false;
  }
  return true;
}
function longAxis(pts:P2[]):{a:number;len:number}{
  let best={a:0,len:0};
  for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){
    const d=Math.hypot(pts[j][0]-pts[i][0],pts[j][1]-pts[i][1]);
    if(d>best.len)best={a:Math.atan2(pts[j][1]-pts[i][1],pts[j][0]-pts[i][0]),len:d};
  }
  return best;
}
// Kerbside parking spots on paved streets nearest to (cx,cz), spaced ≥14 m apart.
function streetSpots(lines:StreetLine[],cx:number,cz:number,n:number):{x:number;z:number;h:number}[]{
  const cand:{x:number;z:number;h:number;d:number}[]=[];
  for(const r of lines){
    if(!r.paved)continue;
    for(let i=1;i<r.pts.length;i++){
      const[ax,az]=r.pts[i-1],[bx,bz]=r.pts[i],Lg=Math.hypot(bx-ax,bz-az);if(Lg<12)continue;
      const ux=(bx-ax)/Lg,uz=(bz-az)/Lg,o=r.hw-1.3;
      for(let s=5;s<Lg-5;s+=7){
        const x=ax+ux*s-uz*o,z=az+uz*s+ux*o;
        cand.push({x,z,h:Math.atan2(ux,uz),d:Math.hypot(x-cx,z-cz)});
      }
    }
  }
  cand.sort((a,b)=>a.d-b.d);
  const out:{x:number;z:number;h:number}[]=[];
  // The cab rank and the parked bikes already occupy some of these bays.
  const occupied=idleCars.filter(car=>car!==playerCar).map(car=>car.g.position);
  for(const c of cand){
    if(c.d<25||occupied.some(o=>Math.hypot(o.x-c.x,o.z-c.z)<6.2))continue;
    if(out.every(o=>Math.hypot(o.x-c.x,o.z-c.z)>14))out.push(c);
    if(out.length>=n)break;
  }
  return out;
}

// GTA VI-inspired cartography palette shared by the 3D minimap and the full map.
const MAP_LAND='#15192a';
const MAP_PARK='#11664a';
const MAP_PARK_EDGE='#1c8562';
const MAP_WATER_GLOW='#292d66';
const MAP_WATER='#3b428c';
const MAP_ROAD_CASE='#0c0f1c';
const MAP_ROAD_PAVED='#9ea1b4';
const MAP_ROAD_CENTER='#bfc2d1';
const MAP_ROAD_DIRT='#50566e';
const MAP_BLDG_SHADOW='rgba(6,8,16,.48)';
const MAP_BLDG_SIDE_DARK='#232940';
const MAP_BLDG_SIDE_LIT='#353e5c';
const MAP_BLDG_ROOF='#4b5470';
const MAP_BLDG_ROOF_EDGE='#697599';
const MAP_LANDMARK_ROOF='#606a8d';

interface RadarPoly { pts: P2[]; minX: number; maxX: number; minZ: number; maxZ: number; }
interface RadarLine { pts: P2[]; hw: number; paved: boolean; minX: number; maxX: number; minZ: number; maxZ: number; }
interface RadarBlock { cx: number; cz: number; corners: [P2,P2,P2,P2]; h: number; landmark: boolean; r: number; }
interface RadarCache { parks: RadarPoly[]; waters: RadarLine[]; roads: RadarLine[]; blocks: RadarBlock[]; }

interface ExtraMapBlock { cx: number; cz: number; w: number; d: number; rot: number; h: number; landmark: boolean; }
let extraMapBlocks: ExtraMapBlock[] = [];
let radarCache: RadarCache | null = null;
function makeBBox(pts: P2[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(const [x,z] of pts){if(x<minX)minX=x;if(x>maxX)maxX=x;if(z<minZ)minZ=z;if(z>maxZ)maxZ=z;}
  return {minX,maxX,minZ,maxZ};
}
function boxCornersWorld(cx: number,cz: number,w: number,d: number,rot: number): [P2,P2,P2,P2] {
  const cs=Math.cos(rot),sn=Math.sin(rot),hw=w/2,hd=d/2;
  // Ordered consistently in world (x, z) so outward face normals are deterministic.
  return [
    [cx-hw*cs+hd*sn, cz-hw*sn-hd*cs],
    [cx+hw*cs+hd*sn, cz+hw*sn-hd*cs],
    [cx+hw*cs-hd*sn, cz+hw*sn+hd*cs],
    [cx-hw*cs-hd*sn, cz-hw*sn+hd*cs],
  ];
}
function buildRadarCache(): RadarCache {
  const parks: RadarPoly[]=[];
  for(const p of [...D.plazas,...D.areas]){
    const pts=p.pts.map(([x,z]): P2=>[x+DIV_OX,z+DIV_OZ]);
    if(pts.length<3)continue;
    parks.push({pts,...makeBBox(pts)});
  }
  const waters: RadarLine[]=[];
  for(const wt of D.waters){
    const pts=wt.pts.map(([x,z]): P2=>[x+DIV_OX,z+DIV_OZ]);
    if(pts.length<2)continue;
    waters.push({pts,hw:wt.hw,paved:false,...makeBBox(pts)});
  }
  const roads: RadarLine[]=[];
  for(const r of D.roads){
    const pts=r.pts.map(([x,z]): P2=>[x+DIV_OX,z+DIV_OZ]);
    if(pts.length<2)continue;
    roads.push({pts,hw:r.hw,paved:!!r.p,...makeBBox(pts)});
  }
  const blocks: RadarBlock[]=[];
  const pushBlock=(lx: number,lz: number,w: number,d: number,rot: number,h: number,landmark: boolean)=>{
    const cx=lx+DIV_OX,cz=lz+DIV_OZ;
    blocks.push({cx,cz,corners:boxCornersWorld(cx,cz,w,d,rot),h,landmark,r:Math.hypot(w,d)/2});
  };
  for(const h of D.houses){
    const [x,z,hw,hd,rot,fl]=h;
    pushBlock(x,z,hw,hd,rot,fl>1?10.5:6.4,false);
  }
  for(const b of D.buildings){
    pushBlock(b.cx,b.cz,Math.max(8,b.w),Math.max(8,b.d),b.rot,12.5,true);
  }
  for(const eb of extraMapBlocks){
    blocks.push({cx:eb.cx,cz:eb.cz,corners:boxCornersWorld(eb.cx,eb.cz,eb.w,eb.d,eb.rot),h:eb.h,landmark:eb.landmark,r:Math.hypot(eb.w,eb.d)/2});
  }
  const L=D.landmarks;
  // Igreja Matriz (nave + taller bell tower) and Hospital Regional stand out in 3D.
  pushBlock(L.matriz.cx,L.matriz.cz,18,30,L.matriz.rot||0,16,true);
  pushBlock(L.matriz.cx-7,L.matriz.cz-10,6.5,6.5,L.matriz.rot||0,27,true);
  pushBlock(L.hospital[0],L.hospital[1],32,22,0,13.5,true);
  return {parks,waters,roads,blocks};
}

// Clip a 2D polyline segment against the near plane v <= maxV in radar-local ground coordinates.
function clipNearSeg(u0:number,v0:number,u1:number,v1:number,maxV:number):[number,number,number,number]|null{
  if(v0>maxV&&v1>maxV)return null;
  if(v0<=maxV&&v1<=maxV)return [u0,v0,u1,v1];
  const t=(maxV-v0)/(v1-v0);
  const um=u0+(u1-u0)*t;
  return v0>maxV?[um,maxV,u1,v1]:[u0,v0,um,maxV];
}

// Clip a polygon against the half-plane v <= maxV (Sutherland-Hodgman) before 3D projection.
function clipNearPoly(pts:[number,number][],maxV:number):[number,number][]{
  const out:[number,number][]=[];
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length];
    const aIn=a[1]<=maxV,bIn=b[1]<=maxV;
    if(aIn)out.push(a);
    if(aIn!==bIn){
      const t=(maxV-a[1])/(b[1]-a[1]);
      out.push([a[0]+(b[0]-a[0])*t,maxV]);
    }
  }
  return out;
}

// Full-map atlas: pre-drawn once in the exact GTA VI midnight-navy palette with subtle 2.5D building reliefs.
let atlas:HTMLCanvasElement|null=null;
const AS=.6;
function buildAtlas():HTMLCanvasElement{
  const x0=nearGrid.x0,z0=nearGrid.z0,Wm=(nearGrid.nx-1)*nearGrid.cell,Hm=(nearGrid.nz-1)*nearGrid.cell;
  const c=document.createElement('canvas');c.width=Math.round(Wm*AS);c.height=Math.round(Hm*AS);
  const g=c.getContext('2d')!;
  const P=(p:number[]):[number,number]=>[(p[0]+DIV_OX-x0)*AS,(p[1]+DIV_OZ-z0)*AS];
  g.fillStyle=MAP_LAND;g.fillRect(0,0,c.width,c.height);
  // Parks and squares in deep emerald-teal.
  for(const p of[...D.plazas,...D.areas]){
    g.beginPath();p.pts.forEach((q,i)=>{const[a,b]=P(q);i?g.lineTo(a,b):g.moveTo(a,b);});g.closePath();
    g.fillStyle=MAP_PARK;g.fill();
    g.strokeStyle=MAP_PARK_EDGE;g.lineWidth=1;g.stroke();
  }
  g.lineCap='round';g.lineJoin='round';
  // Rio do Peixe: twilight indigo outer channel + lighter core.
  for(const wt of D.waters){
    g.beginPath();wt.pts.forEach((q,i)=>{const[a,b]=P(q);i?g.lineTo(a,b):g.moveTo(a,b);});
    g.strokeStyle=MAP_WATER_GLOW;g.lineWidth=Math.max(3.6,wt.hw*2.8*AS);g.stroke();
    g.strokeStyle=MAP_WATER;g.lineWidth=Math.max(1.8,wt.hw*1.9*AS);g.stroke();
  }
  // Unpaved rural roads first, then paved streets with dark casing + cool silver deck.
  for(const r of D.roads){
    if(r.p)continue;
    g.beginPath();r.pts.forEach((q,i)=>{const[a,b]=P(q);i?g.lineTo(a,b):g.moveTo(a,b);});
    g.strokeStyle=MAP_ROAD_DIRT;g.lineWidth=Math.max(1.6,r.hw*1.9*AS);g.stroke();
  }
  for(const r of D.roads){
    if(!r.p)continue;
    g.beginPath();r.pts.forEach((q,i)=>{const[a,b]=P(q);i?g.lineTo(a,b):g.moveTo(a,b);});
    g.strokeStyle=MAP_ROAD_CASE;g.lineWidth=Math.max(3.6,r.hw*2.2*AS+2.6);g.stroke();
  }
  for(const r of D.roads){
    if(!r.p)continue;
    g.beginPath();r.pts.forEach((q,i)=>{const[a,b]=P(q);i?g.lineTo(a,b):g.moveTo(a,b);});
    g.strokeStyle=MAP_ROAD_PAVED;g.lineWidth=Math.max(2.1,r.hw*2*AS+.9);g.stroke();
  }
  // Subtle 2.5D extruded buildings (shaded base wall + lifted cool-slate roof), matching GTA VI's pause map.
  const drawAtlasBlock=(lx:number,lz:number,w:number,d:number,rot:number,lift:number,roofCol:string)=>{
    const cs=Math.cos(rot),sn=Math.sin(rot);
    const pts:[number,number][]=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
      P([lx+u*w/2*cs-v*d/2*sn,lz+u*w/2*sn+v*d/2*cs]));
    // Side wall / extruded base shifted slightly down-right.
    g.fillStyle=MAP_BLDG_SIDE_DARK;
    g.beginPath();pts.forEach(([a,b],i)=>{i?g.lineTo(a+lift*.45,b+lift):g.moveTo(a+lift*.45,b+lift);});g.closePath();g.fill();
    // Rooftop polygon.
    g.fillStyle=roofCol;
    g.beginPath();pts.forEach(([a,b],i)=>{i?g.lineTo(a,b):g.moveTo(a,b);});g.closePath();g.fill();
    g.strokeStyle=MAP_BLDG_ROOF_EDGE;g.lineWidth=.5;g.stroke();
  };
  for(const h of D.houses){
    const[x,z,hw,hd,rot,fl]=h;
    drawAtlasBlock(x,z,hw,hd,rot,fl>1?2.3:1.4,MAP_BLDG_ROOF);
  }
  for(const b of D.buildings){
    drawAtlasBlock(b.cx,b.cz,Math.max(8,b.w),Math.max(8,b.d),b.rot,2.8,MAP_LANDMARK_ROOF);
  }
  for(const eb of extraMapBlocks){
    drawAtlasBlock(eb.cx-DIV_OX,eb.cz-DIV_OZ,eb.w,eb.d,eb.rot,eb.landmark?2.6:1.8,eb.landmark?MAP_LANDMARK_ROOF:MAP_BLDG_ROOF);
  }
  const L=D.landmarks;
  drawAtlasBlock(L.matriz.cx,L.matriz.cz,18,30,L.matriz.rot||0,3.6,MAP_LANDMARK_ROOF);
  drawAtlasBlock(L.hospital[0],L.hospital[1],32,22,0,3,MAP_LANDMARK_ROOF);
  return c;
}

// 3D perspective minimap renderer: projects parks, water, roads, optional ground overlays, and 3D buildings.
function drawRadar(ctx:CanvasRenderingContext2D,view:RadarView,pp:{x:number;z:number},onGround?:()=>void):void{
  if(!radarCache)radarCache=buildRadarCache();
  const cache=radarCache;
  const vis=view.reach;
  const nearV=RADAR_H*.76;
  const pMinX=pp.x-vis,pMaxX=pp.x+vis,pMinZ=pp.z-vis,pMaxZ=pp.z+vis;

  // Deep GTA VI midnight-navy ground base.
  ctx.fillStyle=MAP_LAND;
  ctx.fillRect(0,0,RADAR_W,RADAR_H);

  // 1. Parks & plazas projected onto the tilted 3D ground plane.
  ctx.fillStyle=MAP_PARK;
  ctx.strokeStyle=MAP_PARK_EDGE;
  ctx.lineWidth=.8;
  for(const p of cache.parks){
    if(p.maxX<pMinX||p.minX>pMaxX||p.maxZ<pMinZ||p.minZ>pMaxZ)continue;
    const gPts=clipNearPoly(p.pts.map(([x,z])=>view.toGround(x,z)),nearV);
    if(gPts.length<3)continue;
    ctx.beginPath();
    for(let i=0;i<gPts.length;i++){
      const [sx,sy]=view.groundToScreen(gPts[i][0],gPts[i][1],0);
      i?ctx.lineTo(sx,sy):ctx.moveTo(sx,sy);
    }
    ctx.closePath();ctx.fill();ctx.stroke();
  }

  // Helper to stroke perspective-tapered polylines (subdividing long stretches so width tapers smoothly).
  const drawLinePass=(lines:RadarLine[],filter:(r:RadarLine)=>boolean,stroke:string,widthMul:number,extraPx:number)=>{
    ctx.strokeStyle=stroke;ctx.lineCap='round';ctx.lineJoin='round';
    for(const r of lines){
      if(!filter(r)||r.maxX<pMinX||r.minX>pMaxX||r.maxZ<pMinZ||r.minZ>pMaxZ)continue;
      const pts=r.pts;
      for(let i=1;i<pts.length;i++){
        const ax=pts[i-1][0],az=pts[i-1][1],bx=pts[i][0],bz=pts[i][1];
        if((ax<pMinX&&bx<pMinX)||(ax>pMaxX&&bx>pMaxX)||(az<pMinZ&&bz<pMinZ)||(az>pMaxZ&&bz>pMaxZ))continue;
        const dist=Math.hypot(bx-ax,bz-az);
        const steps=dist>34?Math.min(4,Math.ceil(dist/28)):1;
        for(let s=0;s<steps;s++){
          const t0=s/steps,t1=(s+1)/steps;
          const [u0,v0]=view.toGround(ax+(bx-ax)*t0,az+(bz-az)*t0);
          const [u1,v1]=view.toGround(ax+(bx-ax)*t1,az+(bz-az)*t1);
          const seg=clipNearSeg(u0,v0,u1,v1,nearV);
          if(!seg)continue;
          const [x0,y0,k0]=view.groundToScreen(seg[0],seg[1],0);
          const [x1,y1,k1]=view.groundToScreen(seg[2],seg[3],0);
          if((x0<-30&&x1<-30)||(x0>RADAR_W+30&&x1>RADAR_W+30)||(y0<-30&&y1<-30)||(y0>RADAR_H+30&&y1>RADAR_H+30))continue;
          const km=(k0+k1)*.5;
          ctx.lineWidth=Math.max(1.2,(r.hw*widthMul*view.scale+extraPx)*km);
          ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
        }
      }
    }
  };

  // 2. Rio do Peixe water channel.
  drawLinePass(cache.waters,()=>true,MAP_WATER_GLOW,2.7,1.4);
  drawLinePass(cache.waters,()=>true,MAP_WATER,1.9,.6);

  // 3. Dirt roads, paved casings, paved road surfaces, and subtle major-avenue highlights.
  drawLinePass(cache.roads,r=>!r.paved,MAP_ROAD_DIRT,1.8,.4);
  drawLinePass(cache.roads,r=>r.paved,MAP_ROAD_CASE,2.25,2.4);
  drawLinePass(cache.roads,r=>r.paved,MAP_ROAD_PAVED,2.0,.8);
  drawLinePass(cache.roads,r=>r.paved&&r.hw>=4.6,MAP_ROAD_CENTER,.45,0);

  // Optional ground-plane layers (gang zones, police cones, neon-pink GPS route) sit beneath 3D buildings.
  onGround?.();

  // 4. 3D extruded buildings (painter-sorted back-to-front by ground depth v).
  const visBlocks:{b:RadarBlock;v:number;g:[number,number][]}[]=[];
  for(const b of cache.blocks){
    if(Math.abs(b.cx-pp.x)>vis+b.r||Math.abs(b.cz-pp.z)>vis+b.r)continue;
    const [uc,vc]=view.toGround(b.cx,b.cz);
    if(vc>nearV-4||vc<-RADAR_H*1.9)continue;
    const [scx]=view.groundToScreen(uc,vc,0);
    if(scx<-36||scx>RADAR_W+36)continue;
    const g=b.corners.map(([x,z])=>view.toGround(x,z));
    if(g.some(([,v])=>v>nearV))continue;
    visBlocks.push({b,v:vc,g});
  }
  visBlocks.sort((a,b)=>a.v-b.v);

  for(const {b,g} of visBlocks){
    const B=g.map(([u,v])=>view.groundToScreen(u,v,0));
    const T=g.map(([u,v])=>view.groundToScreen(u,v,b.h));
    // Soft ground contact shadow.
    ctx.fillStyle=MAP_BLDG_SHADOW;
    ctx.beginPath();
    for(let i=0;i<4;i++){const [x,y]=B[i];i?ctx.lineTo(x+1.8,y+2):ctx.moveTo(x+1.8,y+2);}
    ctx.closePath();ctx.fill();

    // Determine winding sign in ground space so we draw only camera-facing vertical walls.
    const area=(g[1][0]-g[0][0])*(g[2][1]-g[0][1])-(g[1][1]-g[0][1])*(g[2][0]-g[0][0]);
    const wSign=area>=0?1:-1;
    for(let i=0;i<4;i++){
      const j=(i+1)&3;
      const du=g[j][0]-g[i][0],dv=g[j][1]-g[i][1];
      // Outward normal in ground space (viewer sits toward +v).
      const nu=dv*wSign,nv=-du*wSign;
      if(nv<=0)continue;
      ctx.fillStyle=nu<0?MAP_BLDG_SIDE_LIT:MAP_BLDG_SIDE_DARK;
      ctx.beginPath();
      ctx.moveTo(B[i][0],B[i][1]);
      ctx.lineTo(B[j][0],B[j][1]);
      ctx.lineTo(T[j][0],T[j][1]);
      ctx.lineTo(T[i][0],T[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    // Lit cool-slate rooftop with crisp subtle highlight edge.
    ctx.fillStyle=b.landmark?MAP_LANDMARK_ROOF:MAP_BLDG_ROOF;
    ctx.beginPath();
    for(let i=0;i<4;i++){const [x,y]=T[i];i?ctx.lineTo(x,y):ctx.moveTo(x,y);}
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle=MAP_BLDG_ROOF_EDGE;
    ctx.lineWidth=.7;
    ctx.stroke();
  }

  // Subtle atmospheric depth fade at the far top horizon edge of the 3D radar.
  const haze=ctx.createLinearGradient(0,0,0,26);
  haze.addColorStop(0,'rgba(21,25,42,.56)');
  haze.addColorStop(1,'rgba(21,25,42,0)');
  ctx.fillStyle=haze;
  ctx.fillRect(0,0,RADAR_W,26);
}

// Full map (M): the whole town fitted to the canvas; returns world→canvas for the marker.
function drawFullMap(ctx:CanvasRenderingContext2D,cw:number,ch:number):(x:number,z:number)=>[number,number]{
  if(!atlas)atlas=buildAtlas();
  const s=Math.min(cw/atlas.width,ch/atlas.height),ox=(cw-atlas.width*s)/2,oy=(ch-atlas.height*s)/2;
  ctx.fillStyle=MAP_LAND;ctx.fillRect(0,0,cw,ch);
  ctx.drawImage(atlas,ox,oy,atlas.width*s,atlas.height*s);
  const P=(x:number,z:number):[number,number]=>[ox+(x-nearGrid.x0)*AS*s,oy+(z-nearGrid.z0)*AS*s];
  ctx.font='600 12px "Outfit Variable",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const L=D.landmarks;
  for(const[name,p]of[['Igreja Matriz',[L.matriz.cx,L.matriz.cz]],['Hospital Regional',L.hospital],['Mirante · Morro da Torre',L.torre],
    ['Estádio',L.estadio],['Cemitério',L.cemiterio],['Rio do Peixe',riverLabelAt()],['Cristo Redentor',CRI_O]] as [string,number[]][]){
    const[x,y]=P(p[0]+DIV_OX,p[1]+DIV_OZ);
    ctx.lineWidth=3.5;ctx.lineJoin='round';ctx.strokeStyle='rgba(15,17,30,.92)';ctx.strokeText(name,x,y-12);
    ctx.fillStyle='#e8dce4';ctx.fillText(name,x,y-12);
    ctx.fillStyle='#eed8d5';ctx.strokeStyle='#15192a';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.moveTo(x,y-4.5);ctx.lineTo(x+4.5,y);ctx.lineTo(x,y+4.5);ctx.lineTo(x-4.5,y);ctx.closePath();
    ctx.fill();ctx.stroke();
  }
  return P;
}

// the Rio do Peixe point closest to the centre (label anchor)
function riverLabelAt():number[]{
  let best=[0,-600],bd=1e9;
  for(const wt of D.waters)if(wt.name==='Rio do Peixe')for(const q of wt.pts){const d=Math.hypot(q[0],q[1]);if(d<bd){bd=d;best=[q[0],q[1]-40];}}
  return best;
}

// "Where am I": the named street within reach, else a landmark zone, else the town.
let lastQ={x:1e9,z:1e9,name:'Divinolândia'};
function placeName(x:number,z:number):string{
  if(Math.hypot(x-lastQ.x,z-lastQ.z)<6)return lastQ.name;
  const lx=x-DIV_OX,lz=z-DIV_OZ,L=D.landmarks;
  let name='Divinolândia';
  const near=(p:number[],r:number):boolean=>Math.hypot(lx-p[0],lz-p[1])<r;
  if(near(L.torre,90))name='Mirante · Morro da Torre';
  else if(near(CRI_O,40))name='Cristo Redentor';
  else if(near(L.hospital,75))name='Hospital Regional';
  else if(near([L.matriz.cx,L.matriz.cz],32))name='Igreja Matriz do Divino Espírito Santo';
  else{
    let best=14,bn='';
    for(const p of D.plazas){if(p.n&&pointIn([lx,lz],p.pts as P2[],0)){bn=p.n;best=0;break;}}
    if(!bn)for(const r of D.roads){
      if(!r.n)continue;
      for(let i=1;i<r.pts.length;i++){
        const[ax,az]=r.pts[i-1],[bx,bz]=r.pts[i],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1;
        let t=((lx-ax)*dx+(lz-az)*dz)/l2;t=t<0?0:t>1?1:t;
        const d=Math.hypot(lx-ax-t*dx,lz-az-t*dz);if(d<best){best=d;bn=r.n;}
      }
    }
    if(!bn)for(const wt of D.waters){if(wt.name!=='Rio do Peixe')continue;
      for(const q of wt.pts)if(Math.hypot(lx-q[0],lz-q[1])<45){bn='Beira do Rio · Rio do Peixe';break;}
      if(bn)break;}
    if(bn)name=bn.replace(/#.*$/,'');                      // (a street surveyed in two parts: bake NAMED_WAYS)
  }
  lastQ={x,z,name};
  return name;
}

// the collision boxes of the rebuilt public buildings (town-local): no generated house there
const PUB_SOLIDS=[...PUBLICOS,...IGREJAS].flatMap(p=>p.foot);
const SURVEYED_GROUNDS=new Set(['Praça Dom Bosco','Praça Nossa Senhora do Rosário','Praça Jorge Galhano','Praça Pedro Ribeiro de Paiva',
  'Escola Estadual Deputado Vicente Nasser','Estádio Municipal Armando Grespan','Cemitério Municipal']);
// the two squares of the Matriz, laid out 1:1 (praca-alcindo.ts / praca-ladislau.ts)
const MATRIZ_SQUARES=new Set(['Praça Doutor Alcindo Cardoso de Paiva','Praça Professor Ladislau Rodrigues Pinto']);
function inMatrizSquare(lx:number,lz:number):boolean{
  for(const sq of[ALCINDO,LADISLAU]){
    const dx=lx-sq.x,dz=lz-sq.z,c=Math.cos(sq.rot),s=Math.sin(sq.rot),u=dx*c+dz*s,v=-dx*s+dz*c;
    if(u>sq.u0-1&&u<sq.u1+1&&v>sq.v0-1&&v<sq.v1+1)return true;
  }
  return false;
}
