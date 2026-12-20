import {state,input,refs} from '@/core/state.ts';
import {RADAR_W,RADAR_H,radarView,type RadarView} from './radar.ts';
import {getTod} from '@/world/daynight.ts';
import {paintWeaponGlyph} from '@/combat/weapon-icon.ts';
import {MiniGame} from '@/activities/minigame.ts';
import {inGangTerritory} from '@/actors/gangs.ts';
import {getNpcMapBlips} from '@/actors/npc.ts';
import {regionAt,mapRegionLabels} from '@/world/regions.ts';
import {COP_VIEW_RANGE,COP_VIEW_HALF,OFF_VIEW_RANGE,OFF_VIEW_HALF} from '@/actors/vision.ts';

// The interact prompt descriptor computed for the E button (HUD label + prompt +
// whether it is actionable). Some sources (zone actions) also carry a `run`
// callback; the pure label entries do not, so it is optional here.
interface InteractAction { label: string; prompt?: string; enabled?: boolean; run?: () => void; }

// A radar/map blip with the extra render hints used by the icon painter (letter
// for mission markers, kind for the taxi, col, current/faded flags). Loose by
// design — many producers add a couple of their own fields.
interface HudBlip {
  x: number; z: number;
  icon?: string; color?: string; col?: string;
  label?: string; letter?: string; kind?: string;
  current?: boolean; reveal?: boolean; faded?: boolean;
  big?: boolean; // the story objective: drawn larger with a pulsing halo
  [k: string]: any;
}
// 2D point the world->radar transform returns.
type Pt = [number, number];
// The weapon HUD mirror produced by refs.getWeaponHud().
interface WeaponHud { id?: string; name: string; ammo?: number; max?: number; low?: boolean; infinite?: boolean; }

const $=(id: string): HTMLElement | null=>document.getElementById(id);
export const hudMoney=$('money')!,hudClock=$('clock')!,hudHealth=$('health-val')!,
  hudStarsBox=$('stars'),hudStars=[...document.querySelectorAll('#stars .s')] as HTMLElement[],
  hudCar=$('carname'),hudPrompt=$('prompt')!,hudMsg=$('msg')!,hudBig=$('bigtext')!,
  hudWeaponIcon=$('weapon-icon') as HTMLCanvasElement | null,hudWeaponAmmo=$('weapon-ammo')!,hudWeaponName=$('weapon-name'),
  hudAmmoNow=$('ammo-now')!,hudAmmoMax=$('ammo-max')!,hudCrosshair=$('crosshair')!,
  hudSpeedo=$('speedo'),hudSpeedoVal=$('speedo-val')!,
  hudBreath=$('breath'),hudBreathFill=$('breath-fill')!;
const weaponIconCtx=hudWeaponIcon&&hudWeaponIcon.getContext('2d');
let weaponIconKey='';

const hudVitals=$('vitals')!,hudStatus=$('vchud')!,healthMeter=$('health')!;
const cashFormat=new Intl.NumberFormat('pt-BR');
let shownMoney=250,msgT=0,moneyT=0;
let driving:boolean|null=null;
// Cache dos últimos valores escritos no DOM do HUD: setar textContent/innerHTML
// troca nós de texto e invalida layout mesmo quando o valor não mudou. Só
// escrevemos quando muda de fato (a maioria dos frames não muda nada).
let _money=-1,_clock='',_health=-1,_wanted=-1,_wname='',_prompt='',_promptShown: boolean | null=null;
let _breath=-1,_breathShown: boolean | null=null;
let _searching=false; // last 'police searching' (blinking-stars) state pushed to the DOM
// Letreiro de localização (estilo open-world): anuncia o nome do bairro/região ao
// entrar numa nova e some depois de alguns segundos. _region guarda a última
// região mostrada pra disparar a troca só quando o jogador cruza pra outra.
const hudLocation=$('location');
let _region: string | null=null,_regionT=0;

// Medidor de FPS: conta frames reais e só toca no DOM 2x por segundo —
// atualizar texto todo frame custaria mais que aquilo que o medidor mede
const hudFps=$('fps')!;
let fpsFrames=0,fpsLast=performance.now();
export function tickFps(): void {
  fpsFrames++;
  const now=performance.now();
  if(now-fpsLast<500)return;
  const fps=Math.round(fpsFrames*1000/(now-fpsLast));
  hudFps.textContent=fps+' FPS';
  hudFps.style.color=fps>=50?'#7cb85a':fps>=30?'#f0be3a':'#e0705a';
  fpsFrames=0;fpsLast=now;
}

export function message(t: string,col?: string): void {
  hudMsg.textContent=t;hudMsg.style.setProperty('--notice',col||'var(--cream)');
  hudMsg.style.opacity='1';msgT=2.6;
}
refs.message=message; // exposto p/ módulos que não podem importar hud sem ciclo (ex.: minigame.js)
export function bigText(t: string,col: string): void {
  hudBig.textContent=t;hudBig.style.color=col;
  hudBig.style.textShadow=`4px 4px 0 #000,0 0 40px ${col}`;
  hudBig.classList.add('show');
}
export function hideBig(): void {hudBig.classList.remove('show');}

// Police radio caption (bottom of screen). The sheriff dispatches units over it,
// always by name — pass <b>Name</b> for emphasis. Auto-hides after `dur` ms.
const hudRadio=$('police-radio');
let radioTimer: ReturnType<typeof setTimeout>|null=null;
export function radioMessage(html: string,dur=8000): void {
  if(!hudRadio)return;
  hudRadio.innerHTML=html; // styled as a discreet movie-style subtitle (no emoji/label)
  hudRadio.classList.add('show');
  // linger long enough to read comfortably: a generous floor that scales with length.
  const plain=html.replace(/<[^>]+>/g,'');
  const shown=Math.max(dur,Math.min(15000,4500+plain.length*60));
  if(radioTimer)clearTimeout(radioTimer);
  radioTimer=setTimeout(()=>hudRadio.classList.remove('show'),shown);
}
refs.radioMessage=radioMessage; // exposed for modules that can't import hud without a cycle

// A ação de interação (label/prompt do botão E) é consultada por updateHUD e
// pelo touch-controls TODO frame, e percorre uma cascata de refs + nearestCar
// (loop por carros/tráfego/viaturas). O alvo muda devagar do ponto de vista do
// jogador, então memoizamos ~12fps: corta esse custo da maioria dos frames sem
// atraso perceptível no HUD.
let _iaCache: InteractAction | null=null,_iaT=-1;
export function getInteractAction(): InteractAction {
  const now=performance.now();
  if(_iaCache&&now-_iaT<80)return _iaCache;
  _iaT=now;
  return _iaCache=computeInteractAction();
}
function computeInteractAction(): InteractAction {
  const tv=refs.houseTvState?.();
  if(tv)return tv;
  if(state.cine||state.dlgActive)return{label:'...',prompt:'',enabled:false}; // cut-scene: sem ações
  if(state.paused||state.mode==='cut'||state.orientationBlocked)return{label:'...',prompt:'',enabled:false};
  if(refs.canPickWeapon?.())return{label:'PEGAR',prompt:'PEGAR ARMA',enabled:true};
  if(state.mode==='foot'){
    const eat=refs.houseEatState?.(); // perto da geladeira dentro de casa
    if(eat)return eat;
    const buy=refs.houseBuyState?.(); // perto da placa FOR SALE da casa de campo
    if(buy)return buy;
    // supino e dança são mini-games: o prompt some durante uma sessão (um por vez)
    if(!MiniGame.busy){
      const gym=refs.gymTrainState?.(); // perto do supino dentro da academia
      if(gym)return gym;
      const dance=refs.clubDanceState?.(); // no meio da pista dentro da boate
      if(dance)return dance;
    }
    const shop=refs.gunShopState?.(); // perto de uma arma dentro da loja de armas
    if(shop)return shop;
    const wear=refs.clothesShopState?.(); // perto do provador dentro da loja de roupas
    if(wear)return wear;
    if(!MiniGame.busy){ // num mini game não dá pra começar outro (um por vez)
      const ov=refs.overkillNear?.(); // perto do totem do modo overkill
      if(ov)return{label:'OVERKILL',prompt:ov,enabled:true};
    }
  }
  if(state.mode==='foot'){
    const rk=refs.rickNear?.(); // acampamento secreto do Rick (sem blip no mapa)
    if(rk)return{label:'FALAR',prompt:'FALAR COM '+rk,enabled:true};
    const st=refs.storyAction?.(); // story: answer the pay phone / take the shovel / bury a body
    if(st)return st;
    // ações de zona (car-crusher/export/bomba): bloqueadas durante outra sessão
    if(!MiniGame.busy)for(const f of refs.zoneActions||[]){const a=f();if(a)return a;}
  }
  if(state.mode==='foot'){
    const near=refs.nearestCar?.(3.6);
    if(near){
      const c=near.c;
      // entrar em veículo de mini game só fora de outra sessão (um por vez)
      if(!MiniGame.busy){
        if(refs.isTaxiCar?.(c))return{label:'TÁXI',prompt:'COMEÇAR TURNO DE TÁXI',enabled:true};
        if(refs.isVigilanteCar?.(c))return{label:'JUSTIÇA',prompt:'COMEÇAR JUSTIÇA NAS RUAS',enabled:true};
        if(refs.isAmbulanceCar?.(c))return{label:'RESGATE',prompt:'COMEÇAR PLANTÃO DE AMBULÂNCIA',enabled:true};
        for(const f of refs.carEnterLabels||[]){const a=f(c);if(a)return a;} // veículo especial de minigame
      }
      return c.boat
        ?{label:'LANCHA',prompt:'PILOTAR A LANCHA',enabled:true}
        :c.bike
          ?{label:'MOTO',prompt:'SUBIR NA MOTO',enabled:true}
          :{label:'CARRO',prompt:'PEGAR O CARRO',enabled:true};
    }
  }
  if(state.mode==='car'){
    if(!MiniGame.busy){ // largar uma corrida só fora de outra sessão (um por vez)
      if(refs.raceNear?.())return{label:'CORRIDA',prompt:'COMEÇAR A CORRIDA',enabled:true};
      if(refs.boatRaceNear?.())return{label:'CORRIDA',prompt:'COMEÇAR A CORRIDA DE LANCHAS',enabled:true};
      if(refs.offroadNear?.())return{label:'CORRIDA',prompt:'COMEÇAR O OFF-ROAD',enabled:true};
    }
    const mod=refs.modShopState?.(); // carro parado na plataforma da oficina de custom
    if(mod)return mod;
    const garage=refs.houseGarageState?.(); // carro parado dentro da garagem da casa
    if(garage)return garage;
    // ações de zona (car-crusher/export/bomba): bloqueadas durante outra sessão
    if(!MiniGame.busy)for(const f of refs.zoneActions||[]){const a=f();if(a)return a;}
    const c=refs.getCur?.();
    const speed=Math.abs(c?.speed||0);
    return speed<6
      ?{label:'SAIR',prompt:c?.boat?'SAIR DA LANCHA':c?.bike?'DESCER DA MOTO':'SAIR DO CARRO',enabled:true}
      :{label:'...',prompt:'',enabled:false};
  }
  return{label:'...',prompt:'',enabled:false};
}

const mmCanvas=$('minimap') as HTMLCanvasElement;
export const mm=mmCanvas.getContext('2d')!;
const MM_POI_REVEAL=150;
const LAND_COL='#15192a';

// GTA VI map pin taxonomy:
//   - venue/shop pins: warm blush-cream shield pin (#efd9d6) with dark charcoal glyph
//   - safehouse pin: vibrant mint-teal (#3ce0b5) badge with dark glyph
//   - story / priority pins: hot pink teardrop pin (#f0528e) with dark glyph (+ 4-arc mint reticle when big)
//   - side activities / jobs: dark dusk pin (#1b192d) with colored border & bright glyph
//   - police units: compact dark tactical badge with crisp police-blue rim
const VENUE_ICONS=new Set(['gun','gym','hospital','prison','club','wrench','bomb','crusher','store','shirt']);
const STORY_ICONS=new Set(['phone','shovel','diamond','letter','skull']);

interface PinTheme {
  shape: 'shield' | 'drop' | 'circle';
  fill: string;
  stroke: string;
  glyph: string;
  accent?: string;
}
function pinTheme(b: HudBlip): PinTheme {
  const ic=b.icon||'';
  if(ic==='house')return {shape:'shield',fill:'#3ce0b5',stroke:'#141222',glyph:'#141222'};
  if(b.big||STORY_ICONS.has(ic))return {shape:'drop',fill:'#f0528e',stroke:'#141222',glyph:'#141222'};
  if(ic==='cop')return {shape:'circle',fill:'#161b30',stroke:'#549bff',glyph:'#7eb6ff'};
  if(!ic||VENUE_ICONS.has(ic))return {shape:'shield',fill:'#efd9d6',stroke:'#151422',glyph:'#171524'};
  // Side activities & active job markers: GTA VI inverted dark pin with bright accent icon.
  let accent='#ff6aa2';
  if(ic==='taxi'||ic==='package')accent='#f7c85c';
  else if(ic==='person')accent='#4be6c4';
  else if(ic==='cross')accent='#58b4ff';
  else if(ic==='target'||ic==='fire')accent='#ff546b';
  else if(ic==='flag')accent=b.color==='#1ec8ff'?'#4be6c4':b.color==='#5eff8a'?'#4be6c4':'#ff689f';
  return {shape:'drop',fill:'#1a182b',stroke:accent,glyph:accent,accent};
}

function drawPinBody(ctx: CanvasRenderingContext2D,shape: PinTheme['shape']): void {
  ctx.beginPath();
  if(shape==='shield'){
    // Rounded-square GTA VI shop/venue pin with a small centered pointer tip at the bottom.
    const w=8.2,top=-9.2,bot=6.2,r=2.8;
    ctx.moveTo(-w+r,top);
    ctx.lineTo(w-r,top);
    ctx.quadraticCurveTo(w,top,w,top+r);
    ctx.lineTo(w,bot-r);
    ctx.quadraticCurveTo(w,bot,w-r,bot);
    ctx.lineTo(2.7,bot);
    ctx.lineTo(0,bot+3.6);
    ctx.lineTo(-2.7,bot);
    ctx.lineTo(-w+r,bot);
    ctx.quadraticCurveTo(-w,bot,-w,bot-r);
    ctx.lineTo(-w,top+r);
    ctx.quadraticCurveTo(-w,top,-w+r,top);
    ctx.closePath();
  }else if(shape==='drop'){
    // Circular-top teardrop pin (matches GTA VI's pink $ mission pin & dark side-activity pins).
    ctx.arc(0,-2,8.4,Math.PI*.72,Math.PI*2.28);
    ctx.lineTo(0,10.2);
    ctx.closePath();
  }else{
    ctx.arc(0,0,7.2,0,Math.PI*2);
  }
}

function mmCircleIcon(ctx: CanvasRenderingContext2D,px: number,py: number,b: HudBlip,scale=1): void {
  const onRadar=ctx===mm;
  if(onRadar)scale*=.74;
  const theme=pinTheme(b);
  const cyOff=theme.shape==='circle'?0:-2;
  ctx.save();
  // Anchor pointer pins slightly upward so the bottom tip sits on the exact world point.
  ctx.translate(px,py-(theme.shape==='circle'?0:5*scale));
  if(scale!==1)ctx.scale(scale,scale);

  // Subtle dark drop shadow beneath every pin for crisp 3D lift over roads and buildings.
  ctx.save();
  ctx.shadowColor='rgba(7,8,18,.68)';
  ctx.shadowBlur=onRadar?4:6;
  ctx.shadowOffsetY=1.6;
  drawPinBody(ctx,theme.shape);
  ctx.fillStyle=theme.fill;
  ctx.fill();
  ctx.restore();

  drawPinBody(ctx,theme.shape);
  ctx.strokeStyle=theme.stroke;
  ctx.lineWidth=theme.shape==='circle'||theme.accent?1.45:1.15;
  ctx.stroke();

  ctx.translate(0,cyOff);
  ctx.scale(.84,.84);
  ctx.fillStyle=theme.glyph;ctx.strokeStyle=theme.glyph;ctx.lineCap='round';ctx.lineJoin='round';
  const cutoutCol=theme.fill;
  switch(b.icon){
    case'gun':
      ctx.beginPath();
      ctx.moveTo(-6.4,-3.1);ctx.lineTo(4.9,-3.1);ctx.lineTo(4.9,-1.2);
      ctx.lineTo(1.4,-1.2);ctx.lineTo(.6,.5);ctx.lineTo(-4.2,.5);
      ctx.lineTo(-4.8,2.3);ctx.lineTo(-6.4,2.3);ctx.closePath();ctx.fill();
      ctx.fillRect(3.9,-4.0,3.0,1.25);
      ctx.beginPath();ctx.moveTo(-.7,.6);ctx.lineTo(2.4,.6);ctx.lineTo(1.1,5.7);
      ctx.lineTo(-2.2,5.7);ctx.closePath();ctx.fill();
      ctx.strokeStyle=theme.glyph;ctx.lineWidth=1.25;
      ctx.beginPath();ctx.arc(-1.8,2.0,1.8,-.6,1.55);ctx.stroke();
      break;
    case'gym':
      ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-4.8,0);ctx.lineTo(4.8,0);ctx.stroke();
      for(const x of[-6.2,-4.5,4.5,6.2])ctx.fillRect(x-.55,-3.8,1.1,7.6);
      break;
    case'hospital':
      ctx.fillRect(-2.1,-5.4,4.2,10.8);
      ctx.fillRect(-5.4,-2.1,10.8,4.2);
      break;
    case'prison':
      ctx.fillRect(-5.5,-4.7,11,1.35);ctx.fillRect(-5.5,3.35,11,1.35);
      for(const x of[-3.6,0,3.6])ctx.fillRect(x-.55,-4.7,1.1,9.4);
      break;
    case'club':
      ctx.lineWidth=1.8;
      ctx.beginPath();ctx.moveTo(.8,-5.3);ctx.lineTo(.8,2.2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(.8,-5.3);ctx.quadraticCurveTo(4.9,-4.7,5.1,-2.6);ctx.stroke();
      ctx.beginPath();ctx.ellipse(-2.2,3.0,2.6,1.8,-.25,0,Math.PI*2);ctx.fill();
      break;
    case'house':
      ctx.beginPath();ctx.moveTo(-6,.2);ctx.lineTo(0,-5.3);ctx.lineTo(6,.2);
      ctx.lineTo(4.7,.2);ctx.lineTo(4.7,5);ctx.lineTo(-4.7,5);ctx.lineTo(-4.7,.2);
      ctx.closePath();ctx.fill();
      ctx.fillStyle=cutoutCol;ctx.fillRect(-1.2,1.5,2.4,3.5);
      break;
    case'wrench':
      ctx.lineWidth=2.4;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-3.4,-3.4);ctx.lineTo(3.4,3.4);ctx.stroke(); // cabo
      ctx.lineWidth=1.6;
      ctx.beginPath();ctx.arc(-3.8,-3.8,2.2,-1.0,2.2);ctx.stroke();           // boca
      ctx.beginPath();ctx.arc(3.8,3.8,2.2,2.1,5.3);ctx.stroke();
      break;
    case'cop': // distintivo policial (estrela de 5 pontas)
      ctx.beginPath();
      for(let i=0;i<10;i++){
        const a=-Math.PI/2+i*Math.PI/5,rr=i%2?2.7:6.3;
        const fx=Math.cos(a)*rr,fy=Math.sin(a)*rr;
        i?ctx.lineTo(fx,fy):ctx.moveTo(fx,fy);
      }
      ctx.closePath();ctx.fill();
      break;
    case'package': // entrega: caixa com fita
      ctx.fillRect(-5.2,-4.6,10.4,9.2);
      ctx.fillStyle=cutoutCol;
      ctx.fillRect(-1.1,-4.6,2.2,9.2);
      ctx.fillRect(-5.2,-1.1,10.4,2.2);
      break;
    case'person': // passageiro do táxi
      ctx.beginPath();ctx.arc(0,-3.3,2.4,0,Math.PI*2);ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-4.3,5.3);ctx.quadraticCurveTo(-4.3,-.8,0,-.8);
      ctx.quadraticCurveTo(4.3,-.8,4.3,5.3);ctx.closePath();ctx.fill();
      break;
    case'target': // alvo (criminoso em fuga / vigilante)
      ctx.lineWidth=1.6;
      ctx.beginPath();ctx.arc(0,0,5,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,1.5,0,Math.PI*2);ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0,-6.8);ctx.lineTo(0,-3.6);ctx.moveTo(0,3.6);ctx.lineTo(0,6.8);
      ctx.moveTo(-6.8,0);ctx.lineTo(-3.6,0);ctx.moveTo(3.6,0);ctx.lineTo(6.8,0);
      ctx.stroke();
      break;
    case'cross': // cruz médica (paramédico / feridos)
      ctx.fillRect(-1.9,-5.6,3.8,11.2);
      ctx.fillRect(-5.6,-1.9,11.2,3.8);
      break;
    case'flag': // bandeira quadriculada (checkpoint de corrida)
      ctx.fillRect(-4.7,-6,1.4,12);                 // mastro
      ctx.fillRect(-3.3,-6,7.8,5.61);               // pano
      ctx.fillStyle=cutoutCol;             // checkered cutout matching the pin fill
      ctx.fillRect(-3.3,-6,1.95,1.87);ctx.fillRect(.6,-6,1.95,1.87);
      ctx.fillRect(-1.35,-4.13,1.95,1.87);ctx.fillRect(2.55,-4.13,1.95,1.87);
      ctx.fillRect(-3.3,-2.26,1.95,1.87);ctx.fillRect(.6,-2.26,1.95,1.87);
      break;
    case'diamond': // objetivo genérico da história (item)
      ctx.beginPath();
      ctx.moveTo(0,-6);ctx.lineTo(5.2,0);ctx.lineTo(0,6);ctx.lineTo(-5.2,0);
      ctx.closePath();ctx.fill();
      break;
    case'phone': // story: the pay phone (a telephone receiver)
      ctx.lineWidth=3.2;
      ctx.beginPath();ctx.moveTo(-3.6,3.9);ctx.quadraticCurveTo(0,-.6,3.6,3.9);ctx.stroke();  // handle
      ctx.fillRect(-6.2,1.6,4.2,3.4);ctx.fillRect(2,1.6,4.2,3.4);                            // ear + mouth cups
      ctx.lineWidth=1.3;
      for(const r of[3.2,5.4]){ctx.beginPath();ctx.arc(0,-1.4,r,-2.3,-.84);ctx.stroke();}     // ringing waves
      break;
    case'shovel': // story: the burial job
      ctx.save();ctx.rotate(-.7);
      ctx.fillRect(-.8,-6.4,1.6,8.4);                                                        // shaft
      ctx.fillRect(-2.6,-7.2,5.2,1.4);                                                       // D-grip
      ctx.beginPath();ctx.moveTo(-3.2,1.6);ctx.lineTo(3.2,1.6);ctx.lineTo(2.6,5.6);
      ctx.quadraticCurveTo(0,7.6,-2.6,5.6);ctx.closePath();ctx.fill();                        // blade
      ctx.restore();
      break;
    case'letter': // marcador de missão com a inicial do NPC
      ctx.font='bold 9px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(b.letter||'?',0,.6);
      break;
    case'taxi': // ponto de táxi (carro de perfil)
      ctx.fillRect(-6,0,12,3.4);                                   // chassi
      ctx.beginPath();ctx.moveTo(-3.4,0);ctx.lineTo(-2,-3.4);
      ctx.lineTo(2.4,-3.4);ctx.lineTo(3.8,0);ctx.closePath();ctx.fill(); // cabine
      ctx.fillStyle=cutoutCol;
      ctx.beginPath();ctx.arc(-3.4,3.6,1.7,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(3.4,3.6,1.7,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=theme.glyph;
      ctx.beginPath();ctx.arc(-3.4,3.6,.8,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(3.4,3.6,.8,0,Math.PI*2);ctx.fill();
      break;
    case'skull': // modo overkill (caveira)
      ctx.beginPath();ctx.arc(0,-1.4,5.2,Math.PI,0);
      ctx.lineTo(3.6,3.2);ctx.lineTo(2,3.2);ctx.lineTo(2,5);
      ctx.lineTo(-2,5);ctx.lineTo(-2,3.2);ctx.lineTo(-3.6,3.2);ctx.closePath();ctx.fill();
      ctx.fillStyle=cutoutCol;
      ctx.beginPath();ctx.arc(-2.1,-1.2,1.5,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(2.1,-1.2,1.5,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.moveTo(0,.4);ctx.lineTo(.9,2.2);ctx.lineTo(-.9,2.2);ctx.closePath();ctx.fill();
      break;
    case'fire': // chama (bombeiro)
      ctx.beginPath();
      ctx.moveTo(0,6);
      ctx.quadraticCurveTo(-5,2.4,-2.4,-1.6);
      ctx.quadraticCurveTo(-2,-4.6,0,-6.6);
      ctx.quadraticCurveTo(2,-4.6,2.4,-1.6);
      ctx.quadraticCurveTo(5,2.4,0,6);
      ctx.closePath();ctx.fill();
      break;
    case'bomb': // bomba (loja de bombas / o artificeiro)
      ctx.beginPath();ctx.arc(-.6,1.9,4.5,0,Math.PI*2);ctx.fill();
      ctx.fillRect(1.1,-3.3,2.1,2.3);                                  // gargalo
      ctx.lineWidth=1.4;ctx.beginPath();
      ctx.moveTo(2.2,-3.3);ctx.quadraticCurveTo(5.2,-5.2,4.1,-6.6);ctx.stroke(); // pavio
      break;
    case'crusher': // prensa de sucata
      ctx.fillRect(-5.4,-5.4,10.8,2.3);                                // placa de cima
      ctx.fillRect(-5.4,3.1,10.8,2.3);                                 // base
      ctx.fillRect(-1.1,-3.1,2.2,6.2);                                 // pistão
      break;
    case'store': // sacola de compras (mercadinho rural)
      ctx.fillRect(-4.3,-1.2,8.6,7);                                   // corpo da sacola
      ctx.lineWidth=1.5;ctx.lineCap='round';
      ctx.beginPath();ctx.arc(-1.7,-1.2,1.7,Math.PI,2*Math.PI);ctx.stroke(); // alças
      ctx.beginPath();ctx.arc(1.7,-1.2,1.7,Math.PI,2*Math.PI);ctx.stroke();
      break;
    default:
      // GTA VI clothing / venue hanger-or-shirt silhouette for general shop markers.
      ctx.beginPath();
      ctx.moveTo(-2.8,-5.2);ctx.lineTo(2.8,-5.2);ctx.lineTo(6.4,-2.4);ctx.lineTo(4.7,.2);
      ctx.lineTo(3.2,-.9);ctx.lineTo(3.2,5.4);ctx.lineTo(-3.2,5.4);ctx.lineTo(-3.2,-.9);
      ctx.lineTo(-4.7,.2);ctx.lineTo(-6.4,-2.4);ctx.closePath();ctx.fill();
  }
  ctx.restore();
}
// GTA VI signature 4-arc segmented mint-teal targeting ring around active story/priority pins.
function storyHalo(ctx: CanvasRenderingContext2D,px: number,py: number,_color: string,scale: number): void {
  const t=performance.now()/1000;
  const r=(12.8+Math.sin(t*3.2)*.9)*scale;
  ctx.save();
  ctx.translate(px,py-7*scale);
  ctx.rotate(t*.25);
  ctx.strokeStyle='#4be6c4';
  ctx.lineWidth=2.1*scale;
  ctx.lineCap='round';
  ctx.shadowColor='rgba(75,230,196,.65)';
  ctx.shadowBlur=6*scale;
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.22;
    ctx.beginPath();
    ctx.arc(0,0,r,a,a+Math.PI/2-.44);
    ctx.stroke();
  }
  ctx.restore();
}
function drawHudWeaponIcon(wh: WeaponHud): void {
  if(!weaponIconCtx)return;
  const key=wh.id||wh.name;
  if(weaponIconKey===key)return;
  weaponIconKey=key;
  const c=weaponIconCtx;
  c.setTransform(2,0,0,2,0,0);
  c.clearRect(0,0,64,64);
  c.save();c.translate(32,32);
  paintWeaponGlyph(c,wh.id as string); // mesmo glifo usado pela roda de seleção (weapon-icon.js)
  c.restore();
}

const mapWrap=$('mapwrap');
export function drawMinimap(): void {
  // Em interiores e na arena isolada o minimapa nao faz sentido: esconde o painel inteiro.
  // Ver tambem a seta 3D de missao em story.js.
  const hideMap=state.interior;
  if(mapWrap)mapWrap.style.display=hideMap?'none':'';
  if(hideMap)return;
  const pp=refs.playerPos?.();if(!pp)return;
  const cur=refs.getCur?.();
  // a seta segue para onde o jogador/veículo está virado, não a câmera
  const h=refs.getPlayerHeading?.()??cur?.heading??0;
  const view=radarView(pp,h,state.mode==='car');
  const {cx,cy,angle,reach,project,north,avoidNorth}=view;
  const pinPt=(x:number,z:number):[number,number]=>avoidNorth(project(x,z));
  const rOn=(refs.getRaceState?.()?.phase||'idle')!=='idle';
  const bOn=(refs.getBoatRaceState?.()?.phase||'idle')!=='idle';
  const raceOn=rOn||bOn;
  const mgActive=!!state.activeMiniGame&&!raceOn;

  mm.setTransform(mm.canvas.width/RADAR_W,0,0,mm.canvas.height/RADAR_H,0,0);
  mm.fillStyle=LAND_COL;mm.fillRect(0,0,RADAR_W,RADAR_H);

  // Project a closed polygon onto the tilted 3D ground plane, clipping behind the near plane.
  const nearV=RADAR_H*.76;
  const drawGroundPoly=(worldPts:[number,number][],fill:string,stroke:string,lw:number):void=>{
    const raw=worldPts.map(([wx,wz])=>view.toGround(wx,wz));
    const clipped:[number,number][]=[];
    for(let i=0;i<raw.length;i++){
      const a=raw[i],b=raw[(i+1)%raw.length];
      const aIn=a[1]<=nearV,bIn=b[1]<=nearV;
      if(aIn)clipped.push(a);
      if(aIn!==bIn){
        const t=(nearV-a[1])/(b[1]-a[1]);
        clipped.push([a[0]+(b[0]-a[0])*t,nearV]);
      }
    }
    if(clipped.length<3)return;
    mm.beginPath();
    for(let i=0;i<clipped.length;i++){
      const [sx,sy]=view.groundToScreen(clipped[i][0],clipped[i][1],0);
      i?mm.lineTo(sx,sy):mm.moveTo(sx,sy);
    }
    mm.closePath();
    mm.fillStyle=fill;mm.fill();
    mm.strokeStyle=stroke;mm.lineWidth=lw;mm.stroke();
  };

  // Ground-plane overlays rendered after roads and underneath 3D extruded buildings.
  const drawGroundOverlays=():void=>{
    const gangsArr=refs.gangs;
    if(!raceOn&&!mgActive&&gangsArr)for(const g of gangsArr){
      if(g.defeated||Math.hypot(g.x-pp.x,g.z-pp.z)>reach+g.r)continue;
      const pts:[number,number][]=[];
      for(let i=0;i<24;i++){
        const a=i*Math.PI*2/24;
        pts.push([g.x+Math.cos(a)*g.r,g.z+Math.sin(a)*g.r]);
      }
      drawGroundPoly(pts,g.cssA,g.css,1.3);
    }

    if(!raceOn&&!mgActive){
      const drawCone=(ux:number,uz:number,facing:number,range:number,half:number,hot:boolean):void=>{
        if(Math.hypot(ux-pp.x,uz-pp.z)>reach+range)return;
        const a0=Math.atan2(Math.cos(facing),Math.sin(facing));
        const pts:[number,number][]=[[ux,uz]];
        const segs=8;
        for(let i=0;i<=segs;i++){
          const a=a0-half+(2*half*i)/segs;
          pts.push([ux+Math.cos(a)*range,uz+Math.sin(a)*range]);
        }
        drawGroundPoly(
          pts,
          hot?'rgba(255,66,94,.34)':'rgba(128,156,255,.16)',
          hot?'rgba(255,98,122,.78)':'rgba(136,168,255,.42)',
          1.1,
        );
      };
      for(const c of refs.cops||[])
        drawCone(c.g.position.x,c.g.position.z,c.heading,COP_VIEW_RANGE,COP_VIEW_HALF,!!c.sees);
      for(const o of refs.officers||[]){
        if(o.dead||o.mode==='return')continue;
        drawCone(o.g.position.x,o.g.position.z,o.g.rotation.y,OFF_VIEW_RANGE,OFF_VIEW_HALF,!!o.sees);
      }
    }

    // GTA VI neon-pink / mint GPS guideline on the 3D ground plane toward an active objective.
    let gpsTarget:{x:number;z:number;col:string}|null=null;
    if(raceOn){
      const list=(bOn?(refs.boatRaceBlips?.()||[]):(refs.raceBlips?.()||[])) as HudBlip[];
      const curCp=list.find(b=>b.current);
      if(curCp)gpsTarget={x:curCp.x,z:curCp.z,col:'#ff5298'};
    }else if(mgActive){
      const curMg=(MiniGame.activeBlips() as HudBlip[]).find(b=>b.reveal===false&&(b.current||true));
      if(curMg)gpsTarget={x:curMg.x,z:curMg.z,col:'#ff5298'};
    }else{
      const sb=((refs.storyBlips?.()||[]) as HudBlip[])[0];
      if(sb)gpsTarget={x:sb.x,z:sb.z,col:'#4be6c4'};
      else{
        const tx=refs.taxiTarget?.();
        if(tx&&tx.kind!=='taxi'&&!inGangTerritory(tx.x,tx.z))gpsTarget={x:tx.x,z:tx.z,col:'#ff5298'};
        else{
          const dl=refs.getDelivery?.();
          if(dl&&!inGangTerritory(dl.x,dl.z))gpsTarget={x:dl.x,z:dl.z,col:'#ff5298'};
        }
      }
    }
    if(gpsTarget){
      const [tx,ty]=pinPt(gpsTarget.x,gpsTarget.z);
      const grad=mm.createLinearGradient(cx,cy,tx,ty);
      grad.addColorStop(0,'rgba(255,82,152,0)');
      grad.addColorStop(.24,gpsTarget.col);
      grad.addColorStop(1,gpsTarget.col);
      mm.save();
      mm.strokeStyle=grad;
      mm.lineWidth=2.8;
      mm.lineCap='round';
      mm.shadowColor=gpsTarget.col;
      mm.shadowBlur=6;
      mm.beginPath();mm.moveTo(cx,cy);mm.lineTo(tx,ty);mm.stroke();
      mm.restore();
    }
  };

  // 3D tilted vector radar (parks, Rio do Peixe, tapered streets, ground overlays, and 3D extruded buildings).
  (refs.divinoMinimap as ((c:CanvasRenderingContext2D,v:RadarView,p:{x:number;z:number},g?:()=>void)=>void)|undefined)?.(mm,view,pp,drawGroundOverlays);

  // Blips de objetivo agora usam o MESMO esquema de ícone dos POIs (em vez de
  // quadradinhos coloridos sem significado): polícia=distintivo, entrega=caixa,
  // táxi=pessoa, vigilante=alvo, paramédico=cruz, história=letra/losango.
  const cops=refs.cops||[];
  for(const c of cops){
    const[px,py]=pinPt(c.g.position.x,c.g.position.z);
    mmCircleIcon(mm,px,py,{x:0,z:0,icon:'cop',color:'#3e7bff'},.78);
  }
  // Active mini-game session (non-race): show only its targets on the radar.
  if(mgActive){
    for(const b of MiniGame.activeBlips() as HudBlip[]){
      if(b.reveal!==false){
        if(Math.hypot(b.x-pp.x,b.z-pp.z)>MM_POI_REVEAL)continue;
        mmCircleIcon(mm,...project(b.x,b.z,false),b);
      }else{
        const[px,py]=pinPt(b.x,b.z);
        mmCircleIcon(mm,px,py,b,b.current?1:.82);
      }
    }
  }
  else if(!raceOn){
    for(const b of refs.interiorBlips?.()||[]){
      if(Math.hypot(b.x-pp.x,b.z-pp.z)>MM_POI_REVEAL)continue;
      mmCircleIcon(mm,...project(b.x,b.z,false),b);
    }
    const ws=refs.workshopBlip?.();
    if(ws&&Math.hypot(ws.x-pp.x,ws.z-pp.z)<=MM_POI_REVEAL)
      mmCircleIcon(mm,...project(ws.x,ws.z,false),ws);
    const ov=refs.overkillBlip?.(),vg=refs.vigilanteStart?.(),pm=refs.paramedicStart?.();
    for(const m of[ov&&{...ov,icon:'skull',color:'#ff2e88'},
      vg&&{...vg,icon:'cop',color:'#3e7bff'},
      pm&&{...pm,icon:'cross',color:'#19e3ff'}] as (HudBlip | undefined | false)[]){
      if(!m||inGangTerritory(m.x,m.z)||Math.hypot(m.x-pp.x,m.z-pp.z)>MM_POI_REVEAL)continue;
      mmCircleIcon(mm,...project(m.x,m.z,false),m);
    }
    const delivery=refs.getDelivery?.();
    if(delivery&&!inGangTerritory(delivery.x,delivery.z)){
      const[px,py]=pinPt(delivery.x,delivery.z);
      mmCircleIcon(mm,px,py,{x:0,z:0,icon:'package',color:'#ffd24a'});
    }
    const taxiT=refs.taxiTarget?.();
    if(taxiT&&!inGangTerritory(taxiT.x,taxiT.z)){
      const[px,py]=pinPt(taxiT.x,taxiT.z);
      mmCircleIcon(mm,px,py,{x:0,z:0,
        icon:taxiT.kind==='taxi'?'taxi':taxiT.kind==='pickup'?'person':'flag',
        color:taxiT.kind==='taxi'?'#f5c518':'#5eff8a'});
    }
    for(const b of refs.vigilanteBlips?.()||[]){
      const[px,py]=pinPt(b.x,b.z);
      mmCircleIcon(mm,px,py,{x:0,z:0,icon:'target',color:b.col||'#ff3b56'},b.current?1:.82);
    }
    for(const b of refs.paramedicBlips?.()||[]){
      const[px,py]=pinPt(b.x,b.z);
      mmCircleIcon(mm,px,py,{x:0,z:0,icon:'cross',color:b.col||'#5eff8a'},b.current?1:.82);
    }
    for(const fn of refs.miniBlips||[])for(const b of fn()){
      if(inGangTerritory(b.x,b.z))continue;
      if(b.reveal!==false){
        if(Math.hypot(b.x-pp.x,b.z-pp.z)>MM_POI_REVEAL)continue;
        mmCircleIcon(mm,...project(b.x,b.z,false),b);
      }else{
        const[px,py]=pinPt(b.x,b.z);
        mmCircleIcon(mm,px,py,b,b.current?1:.82);
      }
    }
  }
  if(!mgActive){
    const rb: HudBlip[]=[];
    if(!bOn)rb.push(...(refs.raceBlips?.()||[]));
    if(!rOn)rb.push(...(refs.boatRaceBlips?.()||[]));
    for(const b of rb){
      if(!raceOn&&inGangTerritory(b.x,b.z))continue;
      const[px,py]=pinPt(b.x,b.z);
      if(b.current)mmCircleIcon(mm,px,py,{x:0,z:0,icon:'flag',color:'#ff8a1e'});
      else{
        mm.fillStyle='rgba(255,138,30,.5)';mm.strokeStyle='rgba(20,9,31,.8)';mm.lineWidth=1.4;
        mm.beginPath();mm.arc(px,py,3.4,0,Math.PI*2);mm.fill();mm.stroke();
      }
    }
  }

  // The story objective: drawn LAST (on top) and BIG, with a pulsing halo, so it reads
  // as more important than anything else on the radar. Hidden during a race or a
  // mini-game session (the radar then shows only that session).
  if(!mgActive&&!raceOn)for(const b of refs.storyBlips?.()||[]){
    const[px,py]=pinPt(b.x,b.z);
    storyHalo(mm,px,py,b.color||'#ffd24a',1);
    mmCircleIcon(mm,px,py,b,1.32);
  }

  mm.save();
  mm.translate(cx,cy);mm.rotate(angle-(h-Math.PI));
  mm.shadowColor='rgba(6,8,16,.72)';mm.shadowBlur=5;
  mm.beginPath();mm.arc(0,0,7.2,0,2*Math.PI);
  mm.fillStyle='#15141f';mm.fill();mm.strokeStyle='#fff';mm.lineWidth=1.35;mm.stroke();
  mm.shadowBlur=0;
  mm.beginPath();mm.moveTo(0,-4.9);mm.lineTo(-3.4,3.6);mm.lineTo(0,1.7);mm.lineTo(3.4,3.6);
  mm.closePath();mm.fillStyle='#fff';mm.fill();
  mm.restore();
  const [nx,ny]=north;
  mm.fillStyle='#14131e';mm.strokeStyle='rgba(255,255,255,.72)';mm.lineWidth=1;
  mm.beginPath();mm.arc(nx,ny,5.8,0,2*Math.PI);mm.fill();mm.stroke();
  mm.font='800 8px "Outfit Variable",sans-serif';mm.fillStyle='#fff';
  mm.textAlign='center';mm.textBaseline='middle';mm.fillText('N',nx,ny+.35);
}

// ---- Mapa completo (tecla M) ----------------------------------------------
// Visão geral do mundo inteiro (cidade + península rural) com TODOS os blips,
// inclusive os POIs que o radar esconde quando estão longe. O mundo fica
// congelado enquanto o mapa está aberto (ver state.mapOpen / main.js).
const fmCanvas=$('fullmap-canvas') as HTMLCanvasElement | null;
const fm=fmCanvas&&fmCanvas.getContext('2d');
// Internal resolution following the town's proportions (the CSS scales it to the screen).
if(fmCanvas){fmCanvas.width=1280;fmCanvas.height=1400;}
// "Show NPCs" overlay: live dots for every outdoor NPC plus a trail to where each
// is currently headed. Toggled by the button in the full-map header (input.ts);
// while on, main.js keeps the world simulating so the dots move in real time.
let showNpcsOnMap=false;
export function toggleMapNpcs(): boolean { showNpcsOnMap=!showNpcsOnMap; return showNpcsOnMap; }
export function mapNpcsShown(): boolean { return showNpcsOnMap; }
// Dot colour per NPC kind on the map.
const NPC_DOT: Record<string,string>={
  ped:'#ffffff',gang:'#b06bff',officer:'#3e7bff',soldier:'#8fae5a',rural:'#7ad06b',
  driver:'#f5c518',dancer:'#ff5fae',gymgoer:'#ff8a1e',guard:'#3e7bff',inmate:'#d9a06b',
  clerk:'#f4c542',medic:'#19e3ff',patient:'#ff6f6f',fare:'#5eff8a',buyer:'#9dff2e',
  criminal:'#ff3b56',camper:'#ff3b56',zombie:'#9dff2e',priest:'#f4f1e8',villager:'#7ad06b',sicko:'#9dff2e',
};
export function drawFullMap(): void {
  if(!fm)return;
  // the whole of Divinolândia: the town build draws its atlas and hands back the
  // world→canvas mapping, then every territory, icon, label and NPC goes on top
  const dvMap=refs.divinoFullMap as ((c:CanvasRenderingContext2D,w:number,h:number)=>(wx:number,wz:number)=>Pt)|undefined;
  if(!dvMap)return;
  fm.setTransform(1,0,0,1,0,0);
  fm.clearRect(0,0,fmCanvas!.width,fmCanvas!.height);
  const P=dvMap(fm,fmCanvas!.width,fmCanvas!.height);
  const s=(P(1000,0)[0]-P(0,0)[0])/1000;               // canvas px per world metre
  const rOn=(refs.getRaceState?.()?.phase||'idle')!=='idle';
  const bOn=(refs.getBoatRaceState?.()?.phase||'idle')!=='idle';
  // sessão de mini game (não-corrida) em curso: o mapa grande mostra SÓ os alvos
  // dela — sem POIs, gangues nem outros mini games (mapa "limpo").
  const mgActive=!!state.activeMiniGame&&!rOn&&!bOn;
  // territórios das gangues
  const gangsArr=refs.gangs;
  if(!mgActive&&gangsArr)for(const g of gangsArr){
    if(g.defeated)continue; // gangue eliminada: some do mapa
    const[cx,cy]=P(g.x,g.z);
    fm.fillStyle=g.cssA;fm.beginPath();fm.arc(cx,cy,g.r*s,0,Math.PI*2);fm.fill();
    fm.strokeStyle=g.css;fm.lineWidth=2;fm.stroke();
  }
  // ---- REGRA: todo ícone do mapa grande leva um rótulo embaixo ----
  // Junta TODOS os marcadores num formato único {x,z,icon,color,label,letter},
  // incluindo os pontos de início de cada minigame (corrida, lanchas, táxi,
  // vigilante, paramédico, overkill), e desenha ícone + descrição pra todos.
  const marks: HudBlip[]=[];
  const push=(b: HudBlip | undefined | false | null,icon?: string,color?: string,label?: string | null,faded?: boolean): void=>{
    if(b)marks.push({x:b.x,z:b.z,icon,color,label:label as string | undefined,letter:b.letter,faded});
  };
  // ícone de mini-game: igual ao push, mas nunca em território de gangue viva
  const pushMG=(b: HudBlip | undefined | false | null,icon?: string,color?: string,label?: string | null,faded?: boolean): void=>{
    if(b&&!inGangTerritory(b.x,b.z))push(b,icon,color,label,faded);
  };
  if(mgActive){
    // sessão de mini game em curso: o mapa grande mostra SÓ os alvos dela
    for(const b of MiniGame.activeBlips() as HudBlip[])marks.push({...b});
  }else{
    const raceOn=rOn||bOn; // numa corrida o mapa grande também fica só com a corrida
    // POIs/serviços e demais minigames: escondidos durante uma corrida (igual ao
    // radar e às sessões de mini game). Antes a largada do off-road, o táxi, as
    // entregas etc. vazavam no mapa enquanto a prova de rua/lanchas rolava.
    if(!raceOn){
      for(const b of refs.interiorBlips?.()||[])marks.push({...b});  // lojas/serviços (já têm label)
      const ws=refs.workshopBlip?.();if(ws)marks.push({...ws});      // oficina de custom
      // minigames de ponto fixo (nunca em território de gangue)
      pushMG(refs.overkillBlip?.(),'skull','#ff2e88','OVERKILL');
      pushMG(refs.vigilanteStart?.(),'cop','#3e7bff','JUSTIÇA');
      pushMG(refs.paramedicStart?.(),'cross','#19e3ff','RESGATE');
      // táxi: livre / passageiro / destino
      const tx=refs.taxiTarget?.();
      if(tx)pushMG(tx,tx.kind==='taxi'?'taxi':tx.kind==='pickup'?'person':'flag',
                  tx.kind==='taxi'?'#f5c518':'#5eff8a',
                  tx.kind==='taxi'?'TÁXI':tx.kind==='pickup'?'PASSAGEIRO':'DESEMBARQUE');
      // entrega
      pushMG(refs.getDelivery?.(),'package','#ffd24a','ENTREGA');
      // plantões ativos
      for(const b of refs.vigilanteBlips?.()||[])push(b,'target',b.col||'#ff3b56','SUSPEITO');
      for(const b of refs.paramedicBlips?.()||[])
        push(b,'cross',b.col||'#5eff8a',b.col==='#19e3ff'?'HOSPITAL':'PACIENTE');
      // story objective (drawn big, see below)
      for(const b of refs.storyBlips?.()||[])marks.push({...b});
      // minigames registrados: o mapa completo mostra TODOS (longe ou perto), menos
      // os que caem em território de gangue (regra fundamental)
      for(const fn of refs.miniBlips||[])for(const b of fn())
        if(!inGangTerritory(b.x,b.z))marks.push({...b});
    }
    // corridas: largada nomeada quando ociosa; durante a prova, checkpoint atual +
    // boias seguintes (anel apagado, sem rótulo). Durante UMA corrida a largada da
    // OUTRA some (rua x lanchas não vazam uma na outra).
    if(!bOn)for(const b of refs.raceBlips?.()||[])
      push(b,'flag','#ff8a1e',rOn?(b.current?'CHECKPOINT':null):'RACHA DE RUA',rOn&&!b.current);
    if(!rOn)for(const b of refs.boatRaceBlips?.()||[])
      push(b,'flag','#1ec8ff',bOn?(b.current?'PRÓXIMA BOIA':null):'CORRIDA DE LANCHAS',bOn&&!b.current);
  }

  // Region labels on the full map: GTA VI wide uppercase slate-lavender county labels.
  const iconPts=marks.filter(m=>!m.faded).map(m=>{const[ix,iy]=P(m.x,m.z);return{x:ix,y:iy};});
  fm.textAlign='center';fm.textBaseline='middle';
  for(const r of mapRegionLabels){
    const txt=r.name.toUpperCase();
    fm.font=`700 ${r.kind==='city'?14:17}px "Barlow Condensed","Outfit Variable",sans-serif`;
    const hw=fm.measureText(txt).width/2+14;
    const[bx,by]=P(r.cx,r.cz);
    const lx=Math.round(bx);
    let ly=Math.round(by);
    for(let pass=0;pass<3;pass++){
      let top=Infinity;
      for(const p of iconPts)if(Math.abs(p.x-lx)<hw&&Math.abs(p.y-ly)<22)top=Math.min(top,p.y);
      if(top===Infinity)break;
      ly=Math.round(top-26);
    }
    fm.lineWidth=3.5;fm.lineJoin='round';fm.strokeStyle='rgba(15,18,32,.78)';fm.strokeText(txt,lx,ly);
    fm.fillStyle='#7882a6';fm.fillText(txt,lx,ly);
  }
  const labelBoxes:{x0:number;y0:number;x1:number;y1:number}[]=[];
  for(const m of marks){
    const[px,py]=P(m.x,m.z);
    if(m.faded){
      fm.fillStyle='rgba(255,104,159,.45)';fm.strokeStyle='rgba(21,25,42,.9)';fm.lineWidth=1.6;
      fm.beginPath();fm.arc(px,py,5,0,Math.PI*2);fm.fill();fm.stroke();
      continue;
    }
    if(m.big)storyHalo(fm,px,py,m.color||'#4be6c4',1.5);
    mmCircleIcon(fm,px,py,m,m.big?1.7:1.2);
    if(m.label){
      fm.font='600 11px "Outfit Variable",sans-serif';fm.textAlign='center';fm.textBaseline='top';
      const w=fm.measureText(m.label).width+6;
      let ly=py+(m.big?16:11);
      for(let step=0;step<2;step++){
        const hit=labelBoxes.some(b=>px-w/2<b.x1&&px+w/2>b.x0&&ly<b.y1&&ly+12>b.y0);
        if(!hit)break;
        ly=step===0?py-(m.big?34:28):ly+13;
      }
      labelBoxes.push({x0:px-w/2,y0:ly,x1:px+w/2,y1:ly+12});
      fm.lineWidth=3.2;fm.lineJoin='round';fm.strokeStyle='rgba(15,18,32,.92)';fm.strokeText(m.label,px,ly);
      fm.fillStyle=m.big?'#ff86b6':'#eee4ea';fm.fillText(m.label,px,ly);
    }
  }
  // ---- live NPC overlay ("Show NPCs"): trail to the current destination, then a
  // coloured dot per NPC. Off-map points (NPCs inside interiors) are clipped out.
  if(showNpcsOnMap){
    const blips=getNpcMapBlips();
    for(const b of blips){                            // trails first, under the dots
      if(b.tx==null||b.tz==null)continue;
      const[px,py]=P(b.x,b.z),[tx,ty]=P(b.tx,b.tz);
      fm.strokeStyle=NPC_DOT[b.kind]||'#cccccc';fm.globalAlpha=.4;fm.lineWidth=1.3;
      fm.beginPath();fm.moveTo(px,py);fm.lineTo(tx,ty);fm.stroke();
    }
    fm.globalAlpha=1;
    for(const b of blips){
      const[px,py]=P(b.x,b.z);
      if(px<-4||py<-4||px>fmCanvas!.width+4||py>fmCanvas!.height+4)continue; // interiors are off-map
      fm.fillStyle=NPC_DOT[b.kind]||'#dddddd';
      fm.beginPath();fm.arc(px,py,2.4,0,Math.PI*2);fm.fill();
      fm.strokeStyle='rgba(5,3,8,.7)';fm.lineWidth=.7;fm.stroke();
    }
  }

  drawFmPlayer(P);
}
// Player marker on the full map: GTA VI dark circular disc + white chevron + subtle white reticle arcs.
function drawFmPlayer(P:(wx:number,wz:number)=>Pt):void{
  if(!fm)return;
  const pp=refs.playerPos?.();
  if(pp){
    const[px,py]=P(pp.x,pp.z);
    const c=refs.getCur?.();
    const h=refs.getPlayerHeading?.()??c?.heading??0;
    fm.save();fm.translate(px,py);
    // Subtle 4-arc white reticle ring matching GTA VI's pause map player focus.
    fm.strokeStyle='rgba(255,255,255,.78)';fm.lineWidth=2;fm.lineCap='round';
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+.26;
      fm.beginPath();fm.arc(0,0,17,a,a+Math.PI/2-.52);fm.stroke();
    }
    fm.rotate(-(h-Math.PI));
    fm.beginPath();fm.arc(0,0,11.5,0,Math.PI*2);
    fm.fillStyle='#15141f';fm.fill();fm.strokeStyle='#ffffff';fm.lineWidth=2.2;fm.stroke();
    fm.fillStyle='#ffffff';
    fm.beginPath();fm.moveTo(0,-7.2);fm.lineTo(-5.2,5.3);fm.lineTo(0,2.5);fm.lineTo(5.2,5.3);
    fm.closePath();fm.fill();fm.restore();
    fm.font='700 12px "Outfit Variable",sans-serif';fm.textAlign='center';fm.textBaseline='top';
    fm.lineWidth=3.5;fm.lineJoin='round';fm.strokeStyle='rgba(15,18,32,.92)';fm.strokeText('VOCÊ',px,py+20);
    fm.fillStyle='#ffffff';fm.fillText('VOCÊ',px,py+20);
  }
}

export function updateHUD(dt: number): void {
  shownMoney+=(state.money-shownMoney)*Math.min(1,8*dt);
  if(Math.abs(shownMoney-state.money)<1)shownMoney=state.money;
  const nextMoney=Math.max(0,Math.round(shownMoney));
  if(nextMoney!==_money){
    hudMoney.textContent='R$ '+cashFormat.format(nextMoney);
    hudMoney.classList.add('show');moneyT=3;
    _money=nextMoney;
  }
  if(moneyT>0&&(moneyT-=dt)<=0)hudMoney.classList.remove('show');
  if(driving!==(state.mode==='car')){
    driving=state.mode==='car';
    hudStatus.classList.toggle('driving',driving);
    hudVitals.classList.toggle('driving',driving);
  }
  const min=Math.floor(getTod()*1440);              // clock follows the day/night cycle
  const clockS=String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');
  if(clockS!==_clock){hudClock.textContent=clockS;_clock=clockS;}
  const hp=Math.max(0,Math.round(state.health));
  if(hp!==_health){
    hudHealth.textContent=String(hp);
    healthMeter.setAttribute('aria-valuenow',String(hp));
    healthMeter.style.setProperty('--hp',Math.min(100,hp)+'%');
    healthMeter.classList.toggle('low',hp<=25);
    healthMeter.classList.toggle('full',hp>=100);
    _health=hp;
  }
  const w=Math.floor(state.wanted);
  if(w!==_wanted){
    // As estrelas só aparecem com pelo menos 1 nível de procurado; em w=0 o
    // container inteiro some (sem estrelas vazias na HUD).
    hudStarsBox?.classList.toggle('show',w>0);
    hudStars.forEach((s,i)=>s.classList.toggle('on',i<w));
    _wanted=w;
  }
  // Stars blink while the police have LOST sight of a wanted player (you slipped out of
  // every vision cone — the cooldown is now counting down) and go solid the moment a unit
  // re-acquires you. Mirrors GTA's flashing-stars "they're searching for you" cue. This is
  // checked every frame because `spotted` flips independently of the star count `w`.
  const searching=w>0&&!state.spotted;
  if(searching!==_searching){hudStarsBox?.classList.toggle('searching',searching);_searching=searching;}
  // Fôlego: aparece nadando (e até reencher fora d'água); pisca/vermelho sem ar
  if(hudBreath){
    const showB=state.swimming||state.swimAir<.999;
    if(showB!==_breathShown){hudBreath.classList.toggle('show',showB);_breathShown=showB;}
    if(showB){
      const pct=Math.round(state.swimAir*100);
      if(pct!==_breath){hudBreathFill.style.width=pct+'%';_breath=pct;}
      hudBreath.classList.toggle('low',state.swimAir<.25);
    }
  }
  // Letreiro de localização: nome da região atual (bairro / área rural / ilha).
  // Em interior não há posição de mundo válida — esconde e zera pra reanunciar ao
  // sair. Quando o jogador cruza pra uma região nova, mostra; sai de cena após uns
  // segundos (geografia, não um alerta permanente).
  if(hudLocation){
    const pp=!state.interior?refs.playerPos?.():null;
    // the real street / plaza / landmark name where the player stands
    const dvPlace=refs.divinoPlace as ((x:number,z:number)=>string)|undefined;
    const reg=pp?(dvPlace?dvPlace(pp.x,pp.z):regionAt(pp.x,pp.z)):null;
    if(reg!==_region){
      _region=reg;
      if(reg){hudLocation.textContent=reg;hudLocation.classList.add('show');_regionT=5;}
      else{hudLocation.classList.remove('show');_regionT=0;}
    }
    if(_regionT>0){_regionT-=dt;if(_regionT<=0)hudLocation.classList.remove('show');}
  }
  // Painel da arma: ícone (punho p/ melee, pistola p/ o resto), nome e munição
  // (∞ para punho/lança-chamas/detonador). Lê a arma atual via refs.
  const wh=refs.getWeaponHud?.() as WeaponHud | undefined;
  if(wh){
    drawHudWeaponIcon(wh);
    if(hudWeaponName&&wh.name!==_wname){hudWeaponName.textContent=wh.name;hudWeaponName.classList.toggle('melee',!!wh.infinite);_wname=wh.name;}
    if(wh.infinite){hudWeaponAmmo.style.display='none';}
    else{
      hudWeaponAmmo.style.display='flex';
      hudAmmoNow.textContent=String(wh.ammo);
      hudAmmoMax.textContent=String(wh.max);
      hudWeaponAmmo.classList.toggle('low',!!wh.low);
    }
  }
  // velocímetro (canto inferior direito): SÓ no modo corrida
  if(hudSpeedo){
    const racing=((refs.getRaceState?.()?.phase||'idle')!=='idle')
      ||((refs.getBoatRaceState?.()?.phase||'idle')!=='idle')
      ||((refs.getOffroadState?.()?.phase||'idle')!=='idle');
    if(racing&&state.mode==='car'){
      const kmh=Math.round(Math.abs(refs.getCur?.()?.speed||0)*5);
      hudSpeedoVal.textContent=String(kmh);
      hudSpeedo.style.display='flex';
    }else hudSpeedo.style.display='none';
  }
  const aiming=state.started&&refs.isWeaponHeld?.()&&(state.aiming||state.firstPerson)&&!state.paused&&!state.dlgActive&&!state.orientationBlocked&&!state.wheelOpen;
  hudCrosshair.classList.toggle('show',!!aiming);
  hudCrosshair.classList.toggle('target',!!aiming&&state.crosshairTarget);
  hudCrosshair.classList.toggle('shoot',state.crosshairKick>.01);
  if(state.crosshairKick>0)state.crosshairKick=Math.max(0,state.crosshairKick-dt*7);
  if(msgT>0){msgT-=dt;if(msgT<=0)hudMsg.style.opacity='0';}
  const action=getInteractAction();
  const showPrompt=action.enabled&&!input.touchActive;
  if(showPrompt){
    const html=`<b>E</b> ${action.prompt??""}`;
    if(html!==_prompt){hudPrompt.innerHTML=html;_prompt=html;}
  }
  if(showPrompt!==_promptShown){hudPrompt.style.display=showPrompt?'block':'none';_promptShown=showPrompt as boolean;}
}
