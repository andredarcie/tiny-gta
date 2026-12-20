// ----- RODA DE SELEÇÃO DE ARMAS (roda de armas radial) -----
//
// PC: segura Tab (ou Q, ou o botão do meio do mouse) → a roda abre e o tempo entra
// em câmera lenta (ver WHEEL_TIMESCALE em main.js). O movimento do mouse (pointer
// lock) aponta para um setor e a roda do mouse rotaciona a seleção; SOLTAR a
// tecla equipa a arma destacada. Esc cancela.
//
// Mobile: tocar no botão WPN abre a roda (que congela em câmera lenta); aí é só
// TOCAR no setor da arma pra equipar, ou tocar no centro/fora pra cancelar.
//
// A roda desenha num <canvas> próprio em tela cheia, redesenhado a cada frame só
// enquanto aberta (custo nulo fora disso). Reaproveita o glifo de cada arma do
// js/combat/weapon-icon.ts (o mesmo do painel do HUD).

import {state} from '@/core/state.ts';
import {blip} from '@/audio/audio.ts';
import {getInventory,equipWeaponById} from '@/combat/weapons.ts';
import type {InventoryItem} from '@/combat/weapons.ts';
import {paintWeaponGlyph} from '@/combat/weapon-icon.ts';

const $=(id: string)=>document.getElementById(id);
let root: HTMLElement|null=null,canvas: HTMLCanvasElement|null=null,ctx: CanvasRenderingContext2D|null=null;
let items: InventoryItem[]=[];            // snapshot do inventário no momento da abertura
let sel=0;               // índice do setor destacado
let openT=0;             // progresso da animação de abertura (0→1)
let dpr=1,cssW=0,cssH=0;
const aim={x:0,y:0};     // vetor de mira acumulado (PC, pointer lock)
let ptrA=-Math.PI/2;     // ângulo suavizado do ponteiro de seleção (desliza até o setor)
let touchInDead=false;   // mobile: dedo está na zona morta central (= cancelar)
const AIM_SENS=.006,AIM_DEAD=.34; // sensibilidade do mouse e zona morta da mira

export function isWheelOpen(){return state.wheelOpen;}

function canOpen(){
  return state.started&&state.mode==='foot'&&!state.swimming&&
    !state.paused&&!state.dlgActive&&!state.cine&&!state.mapOpen&&
    !state.orientationBlocked&&!state.controlsLocked;
}

export function openWheel(){
  if(state.wheelOpen||!canOpen())return false;
  items=getInventory();
  if(items.length<2)return false; // só o punho: nada a escolher
  sel=Math.max(0,items.findIndex(it=>it.current));
  aim.x=0;aim.y=0;touchInDead=false;openT=0;
  ptrA=segAngle(sel); // ponteiro já nasce alinhado à arma atual
  state.wheelOpen=true;
  document.body.classList.add('wheel-open');
  root?.classList.add('open');
  resize();
  blip([430,600],.05,'sine',.12);
  return true;
}

// equip=true: equipa o setor destacado ao fechar (release/tap). false: cancela.
export function closeWheel(equip=true){
  if(!state.wheelOpen)return;
  state.wheelOpen=false;
  document.body.classList.remove('wheel-open');
  root?.classList.remove('open');
  if(equip&&items[sel])equipWeaponById(items[sel].id); // no-op se já é a atual
  else if(!equip)blip([300,230],.05,'square',.08);
  items=[];
}

const segAngle=(i: number)=>-Math.PI/2+i*2*Math.PI/items.length; // setor 0 no topo, horário
function angDiff(a: number,b: number){let d=(a-b)%(2*Math.PI);if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;return d;}
function selFromAngle(theta: number){
  let best=0,bd=1e9;
  for(let i=0;i<items.length;i++){
    const d=Math.abs(angDiff(theta,segAngle(i)));
    if(d<bd){bd=d;best=i;}
  }
  sel=best;
}
function pointAimAt(i: number){const a=segAngle(i);aim.x=Math.cos(a);aim.y=Math.sin(a);}

// PC: delta do mouse (pointer lock) gira a mira da roda.
export function wheelPointerDelta(dx: number,dy: number){
  if(!state.wheelOpen)return;
  aim.x+=dx*AIM_SENS;aim.y+=dy*AIM_SENS;
  const len=Math.hypot(aim.x,aim.y);
  if(len>1){aim.x/=len;aim.y/=len;}
  if(len>AIM_DEAD)selFromAngle(Math.atan2(aim.y,aim.x));
}
// PC: roda do mouse gira a seleção de 1 em 1.
export function wheelScroll(dir: number){
  if(!state.wheelOpen||!items.length)return;
  sel=(sel+dir+items.length)%items.length;
  pointAimAt(sel);
  blip([560,680],.03,'square',.07);
}

// Mobile: posição absoluta do toque define o destaque (ou a zona morta central).
function handleTouch(clientX: number,clientY: number){
  const dx=clientX-cssW/2,dy=clientY-cssH/2;
  const len=Math.hypot(dx,dy);
  touchInDead=len<holeRadius();
  if(!touchInDead)selFromAngle(Math.atan2(dy,dx));
}

// ----- geometria do desenho/hit-test -----
function dims(){
  const base=Math.min(cssW,cssH);
  const R=Math.max(140,Math.min(300,base*.34)); // raio externo do anel
  return{R,r:R*.52,cx:cssW/2,cy:cssH/2};         // r = raio interno (buraco)
}
function holeRadius(){return dims().r;}

function resize(){
  if(!canvas)return;
  dpr=Math.min(2,window.devicePixelRatio||1);
  cssW=innerWidth;cssH=innerHeight;
  canvas.width=Math.round(cssW*dpr);
  canvas.height=Math.round(cssH*dpr);
}

export function updateWeaponWheel(dt: number){
  if(!state.wheelOpen){if(openT)openT=0;return;}
  if(!canOpen()){closeWheel(false);return;} // mudou de estado com a roda aberta
  openT=Math.min(1,openT+dt/.12);
  ptrA+=angDiff(segAngle(sel),ptrA)*Math.min(1,dt*16); // ponteiro desliza até o setor
  draw();
}

function draw(){
  if(!ctx)return;
  if(cssW!==innerWidth||cssH!==innerHeight)resize();
  const n=items.length;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,cssW,cssH);
  const{R,r,cx,cy}=dims();
  const ease=openT*openT*(3-2*openT);

  // Focus vignette: softly darkens the viewport edges as the wheel opens.
  const vg=ctx.createRadialGradient(cx,cy,Math.min(cssW,cssH)*.14,cx,cy,Math.max(cssW,cssH)*.62);
  vg.addColorStop(0,'rgba(12,10,22,0)');
  vg.addColorStop(1,'rgba(12,10,22,'+(.56*ease).toFixed(3)+')');
  ctx.fillStyle=vg;
  ctx.fillRect(0,0,cssW,cssH);

  ctx.save();
  ctx.translate(cx,cy);
  const sc=.78+.22*ease;
  ctx.scale(sc,sc);
  ctx.globalAlpha=ease;

  // Soft rose ambient halo behind the radial ring.
  const halo=ctx.createRadialGradient(0,0,r*.7,0,0,R*1.26);
  halo.addColorStop(0,'rgba(255,146,180,.18)');
  halo.addColorStop(.62,'rgba(36,30,58,.10)');
  halo.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=halo;
  ctx.beginPath();ctx.arc(0,0,R*1.26,0,Math.PI*2);ctx.fill();

  const seg=2*Math.PI/n,gap=Math.min(.045,seg*.11);
  const band=R-r;
  // Scale glyphs to fit inside both the radial band (leaving outer room for ammo) and the angular chord.
  const midChord=2*Math.PI*(r+band*.44)/Math.max(6,n);
  const baseScale=Math.min((band*.52)/60,(midChord*.74)/64);

  for(let i=0;i<n;i++){
    const a=segAngle(i),on=i===sel,it=items[i];
    const oR=R+(on?10:0);
    const empty=!it.infinite&&it.ammo<=0;
    const a0=a-seg/2+gap,a1=a+seg/2-gap;

    ctx.beginPath();
    ctx.arc(0,0,oR,a0,a1);
    ctx.arc(0,0,r,a1,a0,true);
    ctx.closePath();

    const g=ctx.createRadialGradient(0,0,r,0,0,oR);
    if(on){
      g.addColorStop(0,'rgba(255,232,238,.28)');
      g.addColorStop(.55,'rgba(255,146,180,.48)');
      g.addColorStop(1,'rgba(235,104,152,.72)');
    }else{
      g.addColorStop(0,'rgba(28,25,45,.72)');
      g.addColorStop(1,'rgba(17,15,29,.88)');
    }
    ctx.fillStyle=g;
    if(on){ctx.shadowColor='rgba(12,8,24,.55)';ctx.shadowBlur=12;}
    ctx.fill();
    ctx.shadowBlur=0;

    ctx.lineWidth=on?2.2:1;
    ctx.strokeStyle=on?'rgba(255,230,238,.96)':'rgba(255,249,244,.14)';
    ctx.stroke();

    // Crisp rose highlight bar along the outer arc of the active slice.
    if(on){
      ctx.beginPath();
      ctx.arc(0,0,oR-1,a0+.01,a1-.01);
      ctx.lineWidth=3.5;
      ctx.strokeStyle='#ff92b4';
      ctx.stroke();
    }

    // Weapon glyph positioned cleanly in the inner-middle portion of the wedge.
    const gm=r+(oR-r)*(it.infinite?.5:.43);
    ctx.save();
    ctx.translate(Math.cos(a)*gm,Math.sin(a)*gm);
    const gs=baseScale*(on?1.16:.94);
    ctx.scale(gs,gs);
    ctx.globalAlpha=empty?ease*.32:ease;
    if(on){ctx.shadowColor='rgba(12,8,24,.55)';ctx.shadowBlur=6;}
    paintWeaponGlyph(ctx,it.id!);
    ctx.restore();

    // Ammo readout tucked cleanly near the outer rim, guaranteed clear of the weapon glyph.
    if(!it.infinite){
      const ar=oR-Math.max(12,band*.12);
      ctx.save();
      ctx.translate(Math.cos(a)*ar,Math.sin(a)*ar);
      ctx.fillStyle=empty?'#ff6f7d':(on?'#fff9f4':'#f3dbe5d9');
      ctx.font=(on?'800 ':'700 ')+Math.max(10,Math.round(band*.105))+'px "Outfit Variable",sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.shadowColor='rgba(12,10,22,.85)';ctx.shadowBlur=4;
      ctx.fillText(String(it.ammo),0,0);
      ctx.restore();
    }
  }
  drawPointer(r,ptrA);
  drawHub(r,items[sel]);
  ctx.restore();

  // Bottom usage hint outside the wheel (unscaled during open animation).
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.globalAlpha=ease;
  const hint=state.mobile?'Toque numa arma  ·  Toque no centro para fechar'
                         :'Mire para escolher  ·  Solte para equipar';
  ctx.font='600 12px "Outfit Variable",sans-serif';
  const tw=ctx.measureText(hint).width+24;
  const hy=Math.min(cssH-22,cy+R+34);
  ctx.fillStyle='rgba(23,21,39,.72)';
  ctx.beginPath();
  if(ctx.roundRect)ctx.roundRect(cx-tw/2,hy-12,tw,24,12);
  else ctx.rect(cx-tw/2,hy-12,tw,24);
  ctx.fill();
  ctx.strokeStyle='rgba(255,249,244,.16)';ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle='rgba(255,249,244,.86)';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(hint,cx,hy+.5);
  ctx.globalAlpha=1;
}

// Triangular selection pointer hugging the inner hub edge.
function drawPointer(r: number,ang: number){
  if(!ctx)return;
  ctx.save();
  ctx.rotate(ang);
  ctx.translate(r-4,0);
  ctx.beginPath();
  ctx.moveTo(10,0);ctx.lineTo(-3,-7);ctx.lineTo(-3,7);ctx.closePath();
  ctx.fillStyle='#ff92b4';
  ctx.shadowColor='rgba(255,146,180,.85)';ctx.shadowBlur=10;
  ctx.fill();
  ctx.restore();
}

function drawHub(r: number,it: InventoryItem|undefined){
  if(!ctx||!it)return;
  const hub=ctx.createRadialGradient(0,-r*.35,r*.12,0,0,r);
  hub.addColorStop(0,'rgba(40,35,62,.95)');
  hub.addColorStop(1,'rgba(20,18,34,.96)');
  ctx.beginPath();ctx.arc(0,0,r-6,0,Math.PI*2);
  ctx.fillStyle=hub;ctx.fill();
  ctx.lineWidth=1.8;ctx.strokeStyle='rgba(255,220,232,.34)';
  ctx.shadowColor='rgba(255,146,180,.35)';ctx.shadowBlur=14;
  ctx.stroke();ctx.shadowBlur=0;
  ctx.textAlign='center';ctx.textBaseline='middle';

  // Weapon name, auto-fitted to the inner hub diameter.
  const maxW=(r-12)*1.66;
  let fs=Math.round(r*.2);
  ctx.font='700 '+fs+'px "Outfit Variable",sans-serif';
  while(fs>9&&ctx.measureText(it.name).width>maxW){fs--;ctx.font='700 '+fs+'px "Outfit Variable",sans-serif';}
  ctx.fillStyle='#fff9f4';
  ctx.fillText(it.name,0,-fs*.58);

  // Ammo counter styled to match the top-right combat HUD (current bright + reserve muted).
  const ammoFs=Math.round(r*.165);
  if(it.infinite){
    ctx.fillStyle='#ffbfd3';
    ctx.font='600 '+ammoFs+'px "Outfit Variable",sans-serif';
    ctx.fillText('∞',0,fs*.72);
  }else{
    const now=String(it.ammo),res=String(it.max);
    ctx.font='800 '+ammoFs+'px "Outfit Variable",sans-serif';
    const wNow=ctx.measureText(now).width;
    ctx.font='600 '+Math.round(ammoFs*.86)+'px "Outfit Variable",sans-serif';
    const wRes=ctx.measureText(res).width;
    const gapW=Math.max(6,ammoFs*.34);
    const total=wNow+gapW+wRes;
    const x0=-total/2;
    ctx.textAlign='left';
    ctx.fillStyle=it.ammo<=0?'#ff6f7d':'#fff9f4';
    ctx.font='800 '+ammoFs+'px "Outfit Variable",sans-serif';
    ctx.fillText(now,x0,fs*.72);
    ctx.fillStyle='rgba(255,190,212,.82)';
    ctx.font='600 '+Math.round(ammoFs*.86)+'px "Outfit Variable",sans-serif';
    ctx.fillText(res,x0+wNow+gapW,fs*.74);
  }
}

export function setupWheel(){
  root=$('weapon-wheel');canvas=$('ww-canvas') as HTMLCanvasElement|null;
  ctx=canvas?canvas.getContext('2d'):null;
  if(!root)return;
  // Mobile: a roda captura os toques (pointer-events:auto via CSS quando aberta).
  // No PC o ponteiro fica travado no #game, então estes handlers não disparam.
  // `touching` garante que só fechamos no pointerup de um toque que COMEÇOU na
  // roda (o tap que ABRE a roda é capturado pelo botão WPN, não vaza pra cá).
  let touching=false;
  const onDown=(e: PointerEvent)=>{if(!state.wheelOpen)return;e.preventDefault();touching=true;handleTouch(e.clientX,e.clientY);};
  const onMove=(e: PointerEvent)=>{if(!state.wheelOpen||!touching)return;handleTouch(e.clientX,e.clientY);};
  const onUp=(e: PointerEvent)=>{if(!state.wheelOpen||!touching)return;e.preventDefault();touching=false;closeWheel(!touchInDead);};
  root.addEventListener('pointerdown',onDown);
  root.addEventListener('pointermove',onMove);
  root.addEventListener('pointerup',onUp);
  root.addEventListener('pointercancel',()=>{touching=false;if(state.wheelOpen)closeWheel(false);});
  addEventListener('resize',()=>{if(state.wheelOpen)resize();});
}
