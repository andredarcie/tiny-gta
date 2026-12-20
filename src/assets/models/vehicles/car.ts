import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {polished} from '../reflections.ts';
import {paintMat} from './car-customs.ts';
import {mergeVertices,mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {scene} from '@/core/engine.ts';
import {addVehicleLod} from './vehicle-lod.ts';

function rounded(w:number,h:number,d:number,r:number){
  return mergeVertices(new RoundedBoxGeometry(w,h,d,1,r));
}

function pillar(side:number,front:boolean){
  const bottom=new THREE.Vector3(side*.732,.764,front?.841:-1.241);
  const top=new THREE.Vector3(side*.572,1.35,front?.461:-.861);
  const vertical=top.clone().sub(bottom);
  const geo=rounded(front?.058:.105,vertical.length()+.07,front?.068:.164,.017);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),vertical.normalize()));
  return geo.translate(...bottom.lerp(top,.5).toArray());
}

// Wheel openings are cut out of the stamped side panels. The outer lip is
// rolled over the tyre and the narrower core closes the underside.
function fender(side:number,front:boolean){
  const axle=front?1.45:-1.08;
  const lo=front?1.019:-2.138,hi=front?2.138:-.168;
  const shape=new THREE.Shape();
  shape.moveTo(lo,.196);shape.lineTo(axle-.353,.196);
  shape.absarc(axle,.295,.353,Math.PI,0,true);
  shape.lineTo(axle+.353,.196);shape.lineTo(hi,.196);
  shape.lineTo(hi,.735);shape.lineTo(lo,.746);shape.closePath();
  const shell=new THREE.ExtrudeGeometry(shape,{depth:.195,bevelSegments:2,
    bevelSize:.014,bevelThickness:.015,curveSegments:9});
  shell.rotateY(-Math.PI/2).translate(side*.746+.0975,0,0);
  return mergeVertices(shell);
}

function lensTexture(){
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d')!,g=ctx.createRadialGradient(64,60,3,64,64,64);
  g.addColorStop(0,'#fafafa');g.addColorStop(.46,'#c0c0c0');
  g.addColorStop(.71,'#ffffff');g.addColorStop(.93,'#828282');g.addColorStop(1,'#505050');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  ctx.fillStyle='rgba(52,40,34,.3)';
  for(let k=0;k<128;k+=5)ctx.fillRect(k,0,1.6,128);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}

function badgeTexture(){
  const c=document.createElement('canvas');c.width=256;c.height=64;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='#14161a';ctx.fillRect(0,0,256,64);
  ctx.fillStyle='#e7e2d5';ctx.textAlign='center';ctx.font='italic bold 46px Georgia';
  ctx.fillText('O P A L A',128,47);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  return map;
}
function plateTexture(){
  const c=document.createElement('canvas');c.width=384;c.height=128;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='#1b2329';ctx.fillRect(0,0,384,128);
  ctx.fillStyle='#faf8ec';ctx.fillRect(5,5,374,118);
  ctx.fillStyle='#154391';ctx.fillRect(5,5,374,24);
  ctx.textAlign='center';ctx.fillStyle='#ffffff';ctx.font='bold 20px Arial';
  ctx.fillText('BRASIL',192,24);
  ctx.fillStyle='#14151b';ctx.font='bold 90px monospace';
  ctx.fillText('DIV1N70',192,109,348);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

// Stock steel wheel. Keep two material groups for the garage's rim swaps.
function classicWheel(){
  const rubber=new THREE.CylinderGeometry(.3,.3,.242,24);
  const rim:THREE.BufferGeometry[]=[];
  for(const s of [-1,1]){
    rim.push(new THREE.CylinderGeometry(.071,.071,.038,16).translate(0,.125*s,0));
    rim.push(new THREE.TorusGeometry(.173,.013,5,24).rotateX(Math.PI/2).translate(0,.125*s,0));
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4;
      rim.push(new THREE.BoxGeometry(.034,.011,.122).translate(0,.126*s,.117).rotateY(angle));
    }
  }
  return mergeGeometries([rubber,mergeGeometries(rim)],true);
}

function chromeTrim(){
  const parts:THREE.BufferGeometry[]=[];
  for(const side of [-1,1]){
    parts.push(placed(new THREE.BoxGeometry(1.65,.026,.176),0,.435,side*2.248));
    parts.push(placed(new THREE.BoxGeometry(.024,.031,1.73),side*.867,.291,.19));
    parts.push(placed(new THREE.BoxGeometry(.024,.023,2.13),side*.735,.782,-.2));
    parts.push(placed(new THREE.BoxGeometry(.026,.027,1.51),side*.59,1.348,-.2));
    for(const z of [-2.203,2.206])for(const x of [.442,.663]){
      parts.push(new THREE.TorusGeometry(.095,.012,6,20).translate(x*side,.62,z));
    }
  }
  for(const z of [-2.232,2.232]){
    for(const y of [.503,.743])parts.push(placed(new THREE.BoxGeometry(1.55,.013,.022),0,y,z));
  }
  for(let i=0;i<4;i++)parts.push(placed(new THREE.BoxGeometry(.65,.012,.024),0,.555+i*.045,2.232));
  return mergeGeometries(parts);
}

function taperTop(geo: THREE.BufferGeometry,sx: number,sz: number): THREE.BufferGeometry{
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>0){p.setX(i,p.getX(i)*sx);p.setZ(i,p.getZ(i)*sz);}
  }
  geo.computeVertexNormals();
  return geo;
}

// Shared geometry for the playable coupé and traffic. The original door
// pivots, seats and axle positions remain the animation and physics anchors.
const noseG=rounded(1.32,.58,1.16,.06);
const tailG=rounded(1.32,.58,1.11,.06);
const sillG=rounded(.095,.16,1.15,.013);
const floorG=new THREE.BoxGeometry(1.54,.06,2.57);
const cowlG=new THREE.BoxGeometry(1.5,.12,.44);  // fecha o vão capô → para-brisa
const shelfG=new THREE.BoxGeometry(1.4,.1,.22);  // fecha o vão vidro traseiro → mala
const spokeG=new THREE.BoxGeometry(.3,.035,.02); // raios do volante (giro visível)
const cabG=taperTop(new THREE.BoxGeometry(1.46,.6,2.1),.8,.64);
const hoodG=rounded(1.68,.105,1.32,.043);
const trunkG=rounded(1.68,.112,.964,.043);
const roofG=rounded(1.207,.076,1.506,.037);
const bumperG=rounded(1.74,.148,.23,.049);
const grilleG=rounded(1.565,.253,.07,.029);
const plateG=new THREE.PlaneGeometry(.49,.157);
const mirrorG=rounded(.155,.099,.071,.022);
const exhaustG=new THREE.CylinderGeometry(.04,.04,.18,6);
const columnG=new THREE.CylinderGeometry(.03,.03,.52,6);
const wheelG=classicWheel();
const bezelG=chromeTrim();
const lampG=new THREE.CylinderGeometry(.087,.087,.042,20).rotateX(Math.PI/2);
const seatBaseG=new THREE.BoxGeometry(.5,.14,.5);
const seatBackG=new THREE.BoxGeometry(.5,.5,.11);
const benchG=new THREE.BoxGeometry(1.26,.14,.45);
const benchBackG=new THREE.BoxGeometry(1.26,.42,.11);
const dashG=new THREE.BoxGeometry(1.38,.18,.3);
const wheelRimG=new THREE.TorusGeometry(.16,.03,6,14);
const doorG=rounded(.06,.42,1.15,.021);
const handleG=rounded(.034,.026,.15,.01);
const beamGeo=new THREE.PlaneGeometry(4.4,6.2);

// Clona a geometria base já posicionada em coordenadas do carro
function placed(geo: THREE.BufferGeometry,x: number,y: number,z: number,rx=0,rz=0): THREE.BufferGeometry{
  const g=geo.clone();
  if(rx)g.rotateX(rx);
  if(rz)g.rotateZ(rz);
  g.translate(x,y,z);
  return g;
}

// Carroceria pintada: tudo que amassa + espelhos (mesmas posições de antes)
const bodyGeo=mergeGeometries([
  placed(noseG,0,.46,1.595),placed(tailG,0,.46,-1.624),
  ...[-1,1].flatMap(side=>[fender(side,true),fender(side,false)]),
  placed(sillG,-.808,.25,.425),placed(sillG,.808,.25,.425),
  placed(hoodG,0,.783,1.524,.036),
  placed(trunkG,0,.78,-1.703,-.036),
  placed(cowlG,0,.735,1.05),
  placed(shelfG,0,.71,-1.27),
  placed(roofG,0,1.37,-.2),
  pillar(1,true),pillar(-1,true),pillar(1,false),pillar(-1,false),
  placed(mirrorG,-.88,.92,.78),placed(mirrorG,.88,.92,.78),
],false);
const bumpersGeo=mergeGeometries([
  placed(bumperG,0,.38,2.21),placed(bumperG,0,.38,-2.21),
],false);
const interiorGeo=mergeGeometries([ // piso, painel e coluna da direção
  placed(floorG,0,.12,-.055),
  placed(dashG,0,.754,.61),
  ...[-1,1].map(side=>placed(new THREE.BoxGeometry(.14,.032,.045),side*.788,.88,.78,0,side*.46)),
  ...[-1,1].map(side=>placed(rounded(.292,.20,.129,.054),side*.38,.843,-.48)),
  placed(columnG,-.38,.84,.58,1.4),
],false);
const sedanInterior=mergeGeometries([
  interiorGeo,placed(grilleG,0,.62,2.157),placed(grilleG,0,.62,-2.157),
  ...[-1,1].map(side=>placed(new THREE.BoxGeometry(.14,.032,.045),side*.788,.88,.78,0,side*.46)),
  ...[-1,1].map(side=>placed(new THREE.BoxGeometry(.046,.63,.065),side*.666,1.05,-.24,0,side*.243)),
]);
const seatsGeo=mergeGeometries([
  placed(seatBaseG,-.38,.26,-.15),placed(seatBaseG,.38,.26,-.15),
  placed(seatBackG,-.38,.50,-.43,-.12),placed(seatBackG,.38,.50,-.43,-.12),
  placed(benchG,0,.26,-.95),
  placed(benchBackG,0,.47,-1.13,-.12),
],false);
const steerGeo=mergeGeometries([ // aro + raios, no espaço local do volante
  wheelRimG.clone(),
  spokeG.clone(),
  placed(spokeG,0,0,0,0,Math.PI/2),
],false);
const lamps=(z:number)=>mergeGeometries([-.663,-.442,.442,.663].map(x=>placed(lampG,x,.62,z)));
const headlightsGeo=lamps(2.197),taillightsGeo=lamps(-2.197);
// faixas escuras da viatura no capô e na traseira
const policeStripesGeo=mergeGeometries([
  placed(new THREE.BoxGeometry(1.68,.2,.96),0,.46,1.705),
  placed(new THREE.BoxGeometry(1.68,.2,.86),0,.46,-1.765),
],false);
const policeLightG=new THREE.BoxGeometry(.36,.16,.36);

const tireM=new THREE.MeshStandardMaterial({color:0x14121a,roughness:.95});
const hubM=polished({color:0xc2c5ca,roughness:.23,metalness:.91},1.15);
const darkM=new THREE.MeshStandardMaterial({color:0x1a1d24,roughness:.6,metalness:.25});
const glassM=polished({color:0x406373,roughness:.09,metalness:.46,
  transparent:true,opacity:.56,depthWrite:false},1.25);
const seatM=new THREE.MeshStandardMaterial({color:0x2a2d38,roughness:.85});
const badgeM=new THREE.MeshLambertMaterial({map:badgeTexture()});
const plateM=new THREE.MeshLambertMaterial({map:plateTexture()});
const lenses=lensTexture();
export const headlampLevel=new THREE.Uniform(0);
function lensMaterial(tint:number,textured:boolean){
  const mat=new THREE.MeshBasicMaterial({color:tint,map:textured?lenses:null});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.bulbs=headlampLevel;
    shader.fragmentShader='uniform float bulbs;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight*=1.+bulbs*3.6;\n#include <opaque_fragment>');
  };
  return mat;
}
const utilityLamp=lensMaterial(0xfff2c0,false);
const utilityTail=mergeGeometries([-1,1].map(side=>new THREE.BoxGeometry(.3,.11,.06).translate(side*.58,.63,-2.20)));
const utilityHead=mergeGeometries([-1,1].map(side=>new THREE.BoxGeometry(.26,.13,.06).translate(side*.58,.62,2.20)));
const hlM=lensMaterial(0xfff2c0,true);
// giroflex: todas as viaturas piscam em sincronia (blinkBar usa o mesmo clock),
// então os materiais podem ser compartilhados
const barRM=new THREE.MeshBasicMaterial({color:0xff2222});
const barBM=new THREE.MeshBasicMaterial({color:0x2266ff});

const beamCanvas=document.createElement('canvas');
beamCanvas.width=256;beamCanvas.height=256;
{
  const x=beamCanvas.getContext('2d')!;
  for(const cx of[92,164]){
    x.save();x.translate(cx,74);x.scale(.69,1.32);
    const g=x.createRadialGradient(0,0,4,0,0,132);
    g.addColorStop(0,'rgba(255,238,190,.9)');
    g.addColorStop(.35,'rgba(255,222,155,.38)');
    g.addColorStop(1,'rgba(255,205,125,0)');
    x.fillStyle=g;x.beginPath();x.arc(0,0,132,0,7);x.fill();x.restore();
  }
  const fade=x.createLinearGradient(0,0,0,256);
  fade.addColorStop(0,'transparent');fade.addColorStop(.23,'#fff');
  fade.addColorStop(.9,'#fff');fade.addColorStop(1,'transparent');
  x.globalCompositeOperation='destination-in';x.fillStyle=fade;x.fillRect(0,0,256,256);
}
const beamTex=new THREE.CanvasTexture(beamCanvas);
beamTex.colorSpace=THREE.SRGBColorSpace;
export const beamMat=new THREE.MeshBasicMaterial({map:beamTex,transparent:true,
  opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
beamMat.visible=false;

// The Uno, Hilux, Kombi and ambulance share moving parts but supply
// their own bodywork. Keep all coupé trim out of those models.
export function carRig(color:number):THREE.Group{
  return buildCar({color,rigOnly:true});
}
function buildCar({color=0xff2e88,police=false,rigOnly=false}: {color?: number; police?: boolean; rigOnly?:boolean}={}): THREE.Group{
  const g=new THREE.Group();
  const paint=paintMat(color);
  g.userData.color=color; // a garagem rural lê isto pra recriar o carro salvo

  // geometria fundida compartilhada entre os carros; dentCar clona na 1ª batida
  const body=new THREE.Mesh(bodyGeo,paint);
  body.castShadow=body.receiveShadow=true;g.add(body);
  const bumpers=new THREE.Mesh(bumpersGeo,darkM);g.add(bumpers);
  g.userData.dentable=[body,bumpers];
  if(!rigOnly){
    const trim=new THREE.Mesh(bezelG,hubM);g.add(trim);
    g.userData.dentable.push(trim);
  }
  g.add(new THREE.Mesh(rigOnly?interiorGeo:sedanInterior,darkM));
  g.add(new THREE.Mesh(seatsGeo,seatM));

  const cab=new THREE.Mesh(cabG,glassM);
  cab.position.set(0,1.05,-.2);cab.renderOrder=3;g.add(cab);

  // Volante de pé, de frente pro motorista; spinWheels gira via userData.steer
  const wheel=new THREE.Mesh(steerGeo,darkM);
  wheel.position.set(-.38,.88,.34);wheel.rotation.x=-.35;g.add(wheel);
  g.userData.steer=wheel;

  // Duas portas com dobradiça na frente; sign = sentido de abertura de cada lado
  g.userData.doors=[];
  for(const side of[-1,1]){
    const doorPivot=new THREE.Group();
    doorPivot.position.set(side*.84,.54,1.0); // da soleira (.33) à cintura (.75)
    doorPivot.userData.sign=side<0?1:-1;
    const door=new THREE.Mesh(doorG,paint);
    door.position.set(0,0,-.575);
    door.receiveShadow=true;
    doorPivot.add(door);g.add(doorPivot);
    if(!rigOnly){
      const handle=new THREE.Mesh(handleG,hubM);handle.position.set(.046*side,.12,-1.);
      doorPivot.add(handle);
    }
    g.userData.doors.push(doorPivot);
  }
  g.userData.door=g.userData.doors[0]; // porta do motorista (compatibilidade)

  if(!rigOnly){
    const plate=new THREE.Mesh(plateG,plateM);
    plate.rotation.y=Math.PI;plate.position.set(0,.38,-2.34);g.add(plate);
    if(color===0xff2e88){
      const badge=new THREE.Mesh(plateG,badgeM);
      badge.rotation.y=Math.PI;badge.position.set(0,.62,-2.201);g.add(badge);
    }
    const frontPlate=new THREE.Mesh(plateG,plateM);frontPlate.position.set(0,.38,2.34);g.add(frontPlate);
  }
  const ex=new THREE.Mesh(exhaustG,hubM);
  ex.rotation.x=Math.PI/2;ex.position.set(-.5,.24,-2.24);g.add(ex);

  // Eixos no entre-eixos real: dianteiro +1.45, traseiro -1.08.
  // Rodas em ±.75 pra face externa (.88) passar da lateral do corpo (.83);
  // coplanar dá z-fighting (roda piscando contra a carroceria)
  g.userData.wheels=[];g.userData.front=[];
  for(const[sx,sz]of[[1,1.45],[-1,1.45],[1,-1.08],[-1,-1.08]]){
    const wg=new THREE.Group();wg.position.set(sx*.75,.30,sz);wg.rotation.order='YXZ';
    const w=new THREE.Mesh(wheelG,[tireM,hubM]);
    w.rotation.z=Math.PI/2;wg.add(w);
    g.add(wg);g.userData.wheels.push(wg);
    if(sz>0)g.userData.front.push(wg);
  }

  g.add(rigOnly?new THREE.Mesh(utilityHead,utilityLamp):new THREE.Mesh(headlightsGeo,hlM));
  const tlM=lensMaterial(0xca1915,!rigOnly); // freio muda a cor: por carro
  g.userData.tailM=tlM;
  g.add(new THREE.Mesh(rigOnly?utilityTail:taillightsGeo,tlM));

  const beam=new THREE.Mesh(beamGeo,beamMat);
  beam.rotation.x=-Math.PI/2;beam.position.set(0,.07,4.8);
  beam.renderOrder=2;beam.userData.lodKeep=true;g.add(beam); // stays live outside the LOD (night beam)

  if(police){
    const r=new THREE.Mesh(policeLightG,barRM);
    const b=new THREE.Mesh(policeLightG,barBM);
    r.position.set(-.22,1.46,-.2);b.position.set(.22,1.46,-.2);
    r.userData.lodKeep=b.userData.lodKeep=true; // the bar blinks: kept live outside the LOD
    g.add(r,b);g.userData.bar=[r,b];
    g.add(new THREE.Mesh(policeStripesGeo,darkM));
  }
  return g;
}

// Padrão de modelo: build() puro; descriptor com 2 variações pro model-viewer.
export default {category:'Veículos',label:'Carro',build:buildCar,
  variants:[{label:'Carro — jogador',opts:{color:0xff2e88}},
            {label:'Carro — viatura',opts:{color:0x1b2b4a,police:true}}]};

// Compat: gameplay usa makeCar(color,police) e espera o carro já na cena.
export function makeCar(color: number,police: boolean): THREE.Group{
  const g=buildCar({color,police});
  addVehicleLod(g,'car:'+color+(police?':police':''));
  scene.add(g);return g;
}
