import * as THREE from 'three';
import {state,input,refs,keys} from '@/core/state.ts';
import {economy} from '@/core/economy.ts'; // money ledger — imported here so the genesis tx seeds at boot
import {renderer,scene,camera,dlight,sunDir,setRenderScale,getRenderScale,renderFrame} from '@/core/engine.ts';
import {updateAudio,AC,master} from '@/audio/audio.ts';
import {radioPlay} from '@/ui/radio.ts';
import {drawMinimap,updateHUD,hideBig,tickFps,drawFullMap,mapNpcsShown} from '@/ui/hud.ts';
import {player,playerCar,cur,playerPos,nearestCar,idleCars,cameraRig,updateCar,updateFoot,updateCamera,getBusted,getWasted,isWasted,exitCar,enterCar,updateDrivenShadow,updateCarFx,settleParkedVehicles} from '@/actors/player.ts';
import {groundHeight,DIVINO_X_MIN} from '@/core/constants.ts';
import {poseOnGround,chassisOf,type VehicleBody} from '@/actors/vehicle-ground.ts';
import {obbsNear} from '@/world/divinolandia/collide.ts';
import {MiniGame} from '@/activities/minigame.ts';
import {traffic,trafficPos,spawnTraffic,updateTraffic} from '@/world/traffic.ts';
import {updatePeds,ejectDriver,addBloodPuddle,peds} from '@/world/pedestrians.ts';
import {updateBodyRecovery} from '@/world/body-recovery.ts'; // ambulance collects dead NPCs → hospital
import {updateGangs,gangs,gangPeds,spawnInitialGangs,setGangsHidden} from '@/actors/gangs.ts';
import {updateNpcLabels,reconcileVehicleNpcs,npcs} from '@/actors/npc.ts'; // name tags + driver→NPC roster
import {updateRuralFolk,folk} from '@/world/rural-folk.ts'; // the country folk round the sítios outside town
import {buildDivinolandia,updateDivinolandia} from '@/world/divinolandia/build.ts'; // the town itself
import {DIV_OX,DIV_OZ} from '@/world/divinolandia/data.ts';
import {cops,officers,heli,updateCops,updateHeli,initPolice} from '@/actors/police.ts';
import {updateArmy,initArmy} from '@/actors/army.ts';
import {delivery,spawnDelivery,updatePickups} from '@/activities/courier.ts';
import {updateTaxi} from '@/activities/taxi.ts';
import {updateRace} from '@/activities/race.ts';
import {updateBoatRace} from '@/activities/boat-race.ts';
import {updateOffroad} from '@/activities/offroad.ts'; // 3ª corrida: circuito off-road na pradaria rural
import {updateVigilante} from '@/activities/vigilante.ts'; // side-mission: viatura caça criminosos
import {updateParamedic} from '@/activities/paramedic.ts'; // side-mission: ambulância salva feridos
import {updateFirefighter} from '@/activities/firefighter.ts';        // Open-world: caminhão de bombeiros apaga incêndios
import {updateRampage} from '@/combat/rampage.ts';                // Open-world: caveira dá arsenal + caça por tempo
import {updateHiddenPackages} from '@/activities/hidden-packages.ts'; // Open-world: 24 pacotes escondidos pela cidade
import {updateStuntJumps} from '@/activities/stunt-jumps.ts';         // Open-world: rampas de salto insano
import {updateCarCrusher} from '@/activities/car-crusher.ts';         // Open-world: prensa de sucata
import {updateImportExport} from '@/activities/import-export.ts';     // Open-world: garagem que compra/exporta carros
import {updateBombShop} from '@/activities/bomb-shop.ts';             // Open-world: o artificeiro arma o carro-bomba
import {updateRcToyz} from '@/activities/rc-toyz.ts';                 // Open-world: carrinho de controle destrói alvos
import {updateWeaponPickups} from '@/combat/weapon-pickups.ts';  // Open-world: as 12 armas escondidas pelo mapa
import {updateIslandLoot} from '@/loot/serra-loot.ts'; // secret heavy-weapon + cash cache up on the Morro da Torre
import {updateRick,rickInteract,rickNear,getRickState} from '@/activities/rick.ts';
import {blinkBar} from '@/core/entities.ts';
import {preloadNature} from '../../assets/models/nature/kit.ts';
import {finalizeNature,updateNatureCulling} from '../../assets/models/nature/batch.ts';
// Generate the code-built nature kit, then bake every placement already recorded (the
// street palms by the shops and props) into merged chunks. Runs after the whole import
// graph, so all placements are present.
preloadNature().then(()=>{try{finalizeNature();}catch(e){console.warn('[nature] finalize failed',e);}});
import {setupInput,updateKeyboardInput,performShoot,performInteract} from '@/core/input.ts';
import {setupPauseMenu} from '@/ui/pause-menu.ts';
import {applySettings} from '@/core/settings.ts';
import {setupTouchControls,updateTouchControls} from '@/ui/touch-controls.ts';
import {setupNative} from '@/core/native.ts'; // Android (Capacitor) shell: back-button routing — no-op on web
import {canPickWeapon,updateWeapons,isWeaponHeld,canAttack,confiscateWeapon,
  switchWeapon,selectWeaponSlot,getWeaponHud,grantWeapon,equipWeaponById,startRocketRampageForTest,viewmodelArms,explodeCarIn} from '@/combat/weapons.ts';
import {setupWheel,updateWeaponWheel} from '@/combat/weapon-wheel.ts';
import {renderCensus,staticRenderGroups} from '@/core/render-census.ts';
import {materialCensus} from '@/core/material-census.ts';
import {setTod,getTod,updateDayNight} from '@/world/daynight.ts';
import {updateInteriors,interiors} from '@/world/interior.ts';
import {updateJailBreak} from '@/activities/jail-break.ts';
import {updateSpeech,updateStreetChatter} from '@/ui/speech.ts';
import {updateOverkill,overkillNear,endOverkill,getOverkillState} from '@/combat/overkill.ts';
import {clubDanceState} from '@/places/club.ts'; // instancia a boate em interiors[] + ação DANCE
import {updateDanceGame} from '@/places/dance-game.ts';
import {gymTrainState} from '@/places/gym.ts';
import {updateGymGame} from '@/places/gym-game.ts';
import {updateWeedFarm} from '@/activities/weed-farm.ts'; // Rural: cultivo de erva (atividade no mundo, a pé)
import {updateFarmView} from '@/activities/weed-farm-fp.ts'; // weed farm first-person hands/clips
import '@/places/general-store.ts'; // Rural: instancia a General Store em interiors[] + ação BUY SEEDS
import '@/activities/drug-bust.ts'; // Busted carrying the delivery backpack → crooked-cop shakedown in the woods
import {modShopState,modShopInteract,updateModShop,workshopBlip} from '@/places/mod-shop.ts';
import {hospitalAdmit} from '@/places/hospital.ts';
import {prisonAdmit} from '@/places/prison.ts';
import {gunShopState,gunShopBuy,gunShopTargets,inGunShopRange} from '@/places/gun-shop.ts';
import {clothesShopState,clothesShopInteract,updateClothesShop} from '@/places/clothing-store.ts';
import {initProperty,houseBuyState,houseEatState,houseGarageState,getHouseState} from '@/places/property.ts';
import {houseTvState,updateHouseTv,getHouseTvState} from '@/places/house-tv.ts';
import {updateDoors} from '@/world/doors.ts';
import {updatePropCulling,propChunks,finalizeProps} from '../../assets/models/props/prop-merge.ts';
import {updateRuralCulling} from '@/world/rural-cull.ts'; // big authored landmarks (the farmhouse): fog cull
import * as P from '@/core/profiler.ts'; // profiler embutido (tecla ` ou ?prof na URL)
import {makePerson} from '../../assets/models/characters/pedestrian.ts';
import {startWarmup} from '@/core/warmup.ts'; // background shader/geometry warmup (anti-hitch, non-blocking)
import {validateRefs,auditRefs} from '@/core/refs.ts'; // boot-time check of the late-binding ref contract

// Divinolândia — the real town (OSM + SRTM, see docs/divinolandia/) is the game's only
// map. The place modules imported above already stood their buildings on their lots
// (world/divinolandia/sites.ts); now the town itself goes up around them: relief,
// streets, ~3800 houses, landmarks, vegetation, collision and the radar atlas. Then the
// props every module recorded are merged into chunks (must come after all of them).
buildDivinolandia();
finalizeProps();
performance.mark('tg:modules-evaluated'); // every module (incl. the whole world build) has run

// Dev/test-only hooks attached to window (see DEBUG_HOOKS block below). Declared
// here so the assignments type-check without `any`.
declare global {
  interface Window {
    advanceTime?: (ms: number) => void;
    render_game_to_text?: () => string;
    __renderScale?: () => number;
    __test?: {
      profileView: (view: {x:number;z:number;height:number;targetX:number;targetZ:number;targetHeight:number;fov:number} | null) => unknown;
      setTod: (t: number) => number;
      obbsNear: (x: number, z: number, r: number) => unknown;
      carNear: (x: number, z: number) => {x: number; z: number} | null;
      explodeNear: (x: number, z: number) => boolean;
      cineShot: (shot: {a: CineKey; b?: CineKey; ms?: number; fov?: number; tod?: number} | null) => boolean;
      film: (on: boolean) => boolean;
      filmFrame: (cam: FilmCam, dt: number) => boolean;
      filmKit: () => {THREE: typeof THREE; scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer;
        groundHeight: (x: number, z: number) => number; setTod: (t: number) => void; setRenderScale: (s: number) => void; makePerson: typeof makePerson};
      enterCar: () => string;
      enterPrimaryCar: () => string;
      exitCar: () => string;
      interact: () => string;
      setKey: (code: string, down: boolean) => void;
      clearKeys: () => void;
      placeVehicle: (x: number, z: number, fx: number, fz: number) => boolean;
      teleport: (x: number, z: number, fx: number, fz: number) => boolean;
      lookPitch: (p: number) => number;
      attack: () => string;
      giveGun: () => string;
      startRampage: () => boolean;
      equipWeapon: (id: string) => boolean;
      setHealth: (hp: number) => number;
      setWanted: (level: number, spotted?: boolean) => number;
      vmArms: () => {x: number; y: number; z: number; visible: boolean};
      farm: (cmd: string) => unknown;
      audioStart: () => Promise<number>;
      audioStop: () => Promise<string>;
      music: (i: number) => boolean;
      aimAtNpc: (dist: number, part: string) => {name: string; dist: number} | null;
      gore: (kind: string) => {kind: string; name: string; dead: boolean; dist: number} | null;
      raceTarget: () => { x: number; z: number } | null;
    };
  }
}

// Diagnóstico de hitches: anexa posição/modo/interior do jogador a cada queda de FPS.
P.setContext(()=>{const p=playerPos();return(state.interior?'INT:'+state.interior.constructor.name
  :state.mode)+' '+Math.round(p.x)+','+Math.round(p.z);});

// Contagem barata de entidades VISÍVEIS por categoria pro overlay do profiler.
// Só é chamada no refresh do overlay (~5fps), nunca por frame. Diz direto onde
// estão os draw calls dinâmicos (carros = ~16-24 draws cada; NPCs = ~1-2).
const _visCount=(arr:Array<{g?:{visible?:boolean}}>)=>{
  let n=0;for(const e of arr){if(e?.g?.visible!==false)n++;}return n;};
P.setCounts(()=>({
  cars:_visCount(traffic)+_visCount(idleCars),
  peds:_visCount(peds),
  gang:_visCount(gangPeds),
  cops:_visCount(cops)+_visCount(officers),
  rural:_visCount(folk),
}));

// Censo de draw calls por subsistema: esconde cada grupo de entidades, faz um
// render sob demanda com a sombra DESLIGADA (senão o shadow pass corrompe os
// deltas) e mede a queda em renderer.info.render.calls/triangles. É a atribuição
// definitiva de "de onde vêm os ~N draws". Custa alguns renders — só chamar via
// window.profilerCensus() no console/harness, nunca no loop. Ver perf-profiling.
(window as any).profilerCensus=()=>{
  const wasShadow=renderer.shadowMap.enabled;
  renderer.shadowMap.enabled=false;
  const measure=()=>{renderer.render(scene,camera);
    return{calls:renderer.info.render.calls,tris:renderer.info.render.triangles};};
  const base=measure();
  const groups:Record<string,Array<{g?:THREE.Object3D}>>={
    traffic,idleCars,peds,gangPeds,cops,officers,ruralFolk:folk,
  };
  const out:Record<string,{draws:number;tris:number}>={};
  (out as any).__total={draws:base.calls,tris:base.tris};
  for(const[name,arr]of Object.entries(groups)){
    const saved=arr.map(e=>e?.g?.visible);
    for(const e of arr)if(e?.g)e.g.visible=false;
    const after=measure();
    arr.forEach((e,i)=>{if(e?.g)e.g.visible=saved[i]!==false;});
    out[name]={draws:base.calls-after.calls,tris:base.tris-after.tris};
  }
  measure(); // restaura a cena visível
  renderer.shadowMap.enabled=wasShadow;
  renderer.shadowMap.needsUpdate=true;
  return JSON.stringify(out,null,2);
};

// Color-pass draw calls/triangles, including dynamic roots so the remainder is explicit.
(window as any).profilerMaterialCensus=()=>JSON.stringify(materialCensus(renderer,scene,camera,staticRenderGroups),null,2);
(window as any).profilerCensusStatic=()=>JSON.stringify(renderCensus(renderer,scene,camera,{
  ...staticRenderGroups,props:propChunks,
  dynamic:[...traffic,...idleCars,...peds,...gangPeds,...cops,...officers,...folk]
    .flatMap(e=>e.g?[e.g]:[]),
}),null,2);

// Quebra da cena por objeto de TOPO: pra cada filho direto de scene, conta quantos
// meshes renderáveis VISÍVEIS ele tem (aprox. de draws) e a soma de triângulos.
// Acha os grandes geradores de draw que não estão no sistema de chunks.
const _bdFrustum=new THREE.Frustum(),_bdMat=new THREE.Matrix4(),_bdSphere=new THREE.Sphere();
(window as any).profilerSceneBreakdown=()=>{
  camera.updateMatrixWorld();
  _bdMat.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  _bdFrustum.setFromProjectionMatrix(_bdMat);
  const rows:Array<{label:string;draws:number;tris:number}>=[];
  const renderable=new Set(['Mesh','SkinnedMesh','Line','LineSegments','Points','Sprite']);
  const inArr=(o:THREE.Object3D,arr:THREE.Object3D[])=>arr.indexOf(o)>=0;
  let total=0;
  for(const child of scene.children){
    let draws=0,tris=0;
    child.traverseVisible((o:THREE.Object3D)=>{
      if(!renderable.has(o.type))return;
      const m=o as THREE.Mesh;const g=m.geometry as THREE.BufferGeometry|undefined;
      if(!g)return;
      // frustum-aware: só conta o que a câmera realmente desenharia (bounding sphere)
      if(!g.boundingSphere)g.computeBoundingSphere();
      _bdSphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
      if(!_bdFrustum.intersectsSphere(_bdSphere))return;
      draws++;
      const idx=g.index;const pos=g.attributes?.position;
      tris+=idx?idx.count/3:(pos?pos.count/3:0);
    });
    if(draws>0){
      total+=draws;
      const ud=Object.keys(child.userData||{}).join(',');
      const tag=inArr(child,propChunks)?'PROP':'?';
      // dica de identidade: nome do 1º descendente nomeado + posição no mundo
      let hint='';child.traverse(o=>{if(!hint&&o.name&&o!==child)hint=o.name;});
      const px=Math.round(child.position.x),pz=Math.round(child.position.z);
      const label=`${child.name||child.type}[${tag}]${ud?' ud:'+ud:''}${hint?' >'+hint:''} @${px},${pz}`;
      rows.push({label,draws,tris:Math.round(tris)});
    }
  }
  rows.sort((a,b)=>b.draws-a.draws);
  return JSON.stringify({total,groups:rows.length,rows:rows.slice(0,26)},null,2);
};

// Populate late-binding refs so cross-module code can access these without circular imports
refs.playerPos=playerPos;
refs.getCur=()=>cur;
refs.getPlayerHeading=()=>state.mode==='car'?cur?.heading:player.heading;
refs.getRadarHeading=()=>cameraRig.yaw;
refs.traffic=traffic;
refs.cops=cops;
refs.officers=officers; // hud draws each foot officer's vision cone on the minimap
refs.trafficPos=trafficPos;
refs.spawnTraffic=spawnTraffic;
refs.ejectDriver=ejectDriver;
refs.addBloodPuddle=addBloodPuddle; // morte do jogador deixa poça igual NPC
refs.gangs=gangs; // hud desenha os territórios no minimapa via refs
refs.setGangsHidden=setGangsHidden; // corrida de rua esconde/restaura as gangues
refs.interiorBlips=()=>interiors
  .filter(it=>it.mapIcon&&it.door)
  .map(it=>({x:it.door!.x,z:it.door!.z,...it.mapIcon}));
refs.getDelivery=()=>delivery;
refs.rickNear=rickNear;         // HUD mostra TALK TO RICK no acampamento secreto
refs.rickInteract=rickInteract; // performInteract abre a cut-scene do Rick
refs.getRickState=getRickState; // snapshot de debug da missão secreta
refs.getBusted=getBusted;
refs.getWasted=getWasted;
refs.isWasted=isWasted;
refs.getHeli=()=>heli;
refs.nearestCar=nearestCar;
refs.canPickWeapon=canPickWeapon;
refs.isWeaponHeld=isWeaponHeld;
refs.canAttack=canAttack;             // botão de tiro do mobile (punho inclusive)
refs.switchWeapon=switchWeapon;       // troca cíclica de arma
refs.selectWeaponSlot=selectWeaponSlot;
refs.getWeaponHud=getWeaponHud;       // HUD lê nome/munição da arma atual
refs.confiscateWeapon=confiscateWeapon;
refs.gymTrainState=gymTrainState; // HUD mostra o botão TRAIN dentro da academia
refs.clubDanceState=clubDanceState; // HUD mostra o botão DANCE no meio da pista da boate
refs.modShopState=modShopState;   // HUD mostra CUSTOMIZE CAR na plataforma da oficina
refs.modShopInteract=modShopInteract; // performInteract abre/fecha o menu de custom
refs.workshopBlip=workshopBlip;   // radar mostra o blip da oficina
refs.hospitalAdmit=hospitalAdmit; // morrer leva o jogador pra dentro do hospital
refs.prisonAdmit=prisonAdmit;     // ser preso leva o jogador pra dentro do presídio
refs.gunShopState=gunShopState;   // HUD mostra BUY $X perto de uma arma na loja
refs.gunShopBuy=gunShopBuy;       // performInteract compra a arma do balcão
refs.gunShopTargets=gunShopTargets; // armas.js acerta os alvos da sala de treino
refs.clothesShopState=clothesShopState;   // HUD mostra CHANGE OUTFIT no provador da loja de roupas
refs.clothesShopInteract=clothesShopInteract; // performInteract abre/fecha o menu de roupas
refs.inGunShopRange=inGunShopRange; // tiros na sala de treino não geram wanted
refs.overkillNear=overkillNear;   // HUD/interact mostram a ação no totem
refs.endOverkill=endOverkill;     // a morte do jogador encerra o modo overkill
refs.getOverkillState=getOverkillState;
refs.exitCar=exitCar;                 // a garagem manda sair do carro ao guardá-lo
refs.houseBuyState=houseBuyState;     // HUD: comprar a casa perto da placa
refs.houseEatState=houseEatState;     // HUD: comer da geladeira (cura) dentro de casa
refs.houseGarageState=houseGarageState; // HUD: guardar o carro na garagem
refs.getHouseState=getHouseState;
refs.houseTvState=houseTvState;         // HUD: usar/sair da TV dentro da casa
refs.getHouseTvState=getHouseTvState;

// Veículo salvo na garagem renasce parado dentro dela (precisa de idleCars/refs prontos)
initProperty();

// First delivery spawned here, after refs are set (spawnDelivery needs playerPos)
spawnDelivery();
// Gangues nascem só agora, com os prédios especiais já registrados em interiors[]
// (assim a zona de fachada vale desde o primeiro membro). Ver gangs.js.
spawnInitialGangs();
initPolice(); // the fixed pool of named patrol cops exists from the start (no spawn-from-beyond)
initArmy();   // the fixed named squad exists (stationed) from the start too

setupInput();
setupPauseMenu(); // in-game pause menu (transactions / settings / quit)
setupTouchControls();
setupNative(); // hardware back button on Android; no-op in the browser
setupWheel(); // roda de seleção de armas (overlay próprio; ver js/combat/weapon-wheel.ts)
// Apply saved graphics/FPS settings at boot (audio is re-applied after initAudio,
// from startGameFromUserGesture); the audio setters no-op until the graph exists.
applySettings();

const clock=new THREE.Clock();
let shadowTick=0;
const SHADOW_EVERY=20; // re-renderiza o shadow map 1 a cada N frames (a luz é fixa; sombras móveis ficam levemente atrasadas — trade-off aceito por perf)
// Minimapa: canvas2D pesado (drawImage com resample + dezenas de blips/arcos).
// Redesenhar todo frame era puro custo de CPU na main thread; a 22fps o radar
// fica visualmente idêntico e libera o orçamento do frame.
let mmAccum=0;
const MM_INTERVAL=1/22;
let fullMapAccum=0; // throttle the live full-map "Show NPCs" redraw (~20fps, like the radar)
// Scratch p/ o corte de veículos por frustum (REGRA MESTRA: não desenha o que o
// jogador não vê). Reusados por frame, sem alocação.
const _vFrustum=new THREE.Frustum(),_vProj=new THREE.Matrix4(),_vSphere=new THREE.Sphere();
function step(dt: number){
  updateKeyboardInput();
  updateTouchControls();
  // Sombra a ~5fps: a luz direcional é fixa (só a posição segue o jogador), então
  // o shadow pass (2º render da cena inteira) roda raramente. Sombras de coisas
  // que se movem (jogador/NPC) ficam mais "atrasadas" — trade-off aceito. Antes
  // de qualquer render abaixo.
  if(shadowTick++%SHADOW_EVERY===0){renderer.shadowMap.needsUpdate=true;P.markShadow();}
  if(updateHouseTv()){renderFrame(dt);return;}
  if(updateGymGame(dt)){renderFrame(dt);return;} // mini-game do supino congela o mundo
  if(updateDanceGame(dt)){renderFrame(dt);return;} // mini-game da dança congela o mundo
  if(updateModShop(dt)){renderFrame(dt);return;} // oficina de custom congela o mundo
  if(updateClothesShop(dt)){renderFrame(dt);return;} // provador da loja de roupas congela o mundo
  // Mapa completo (tecla M): congela o mundo — EXCETO quando o overlay "Show NPCs"
  // está ligado, daí o mundo continua simulando pros pontinhos se moverem em tempo
  // real (o jogador segue bloqueado por isBlocked). O mapa é redesenhado ao final do
  // step. Sem o overlay, mantém o congelamento estático de sempre.
  if(state.mapOpen&&!mapNpcsShown()){renderFrame(dt);return;}
  if(state.mgIntro){renderFrame(dt);return;} // mini-game briefing: frozen until the player "passes"
  if(state.paused||state.orientationBlocked){renderFrame(dt);return;}
  state.time+=dt;

  P.begin('daynight');if(profileView)setTod(.5);updateDayNight(profileView?0:dt);P.end();

  if(!state.started){
    // title backdrop: a slow orbit over the Igreja Matriz and the centre of Divinolândia
    const a=state.time*.07,cy=groundHeight(DIV_OX,DIV_OZ);
    camera.position.set(DIV_OX+Math.cos(a)*160,cy+75,DIV_OZ+Math.sin(a)*160);
    camera.lookAt(DIV_OX,cy+8,DIV_OZ);
    updateTraffic(dt);updatePeds(dt);updateGangs(dt);
    renderFrame(dt);return;
  }

  P.begin('player');
  if(state.mode==='cut'){
    state.cutT-=dt;
    if(state.cutT<=0){hideBig();const fn=state.cutFn;state.cutFn=null;fn&&fn();}
  }else if(state.mode==='car')updateCar(dt);
  else updateFoot(dt);
  P.end();

  P.begin('traffic');updateTraffic(dt);P.end();
  P.begin('peds');updatePeds(dt);updateBodyRecovery(dt);P.end();
  P.begin('gangs');updateGangs(dt);P.end();
  P.begin('rural');updateRuralFolk(dt);P.end(); // the country folk round the sítios
  // While the full map is open (even with live NPCs shown) the player is input-locked,
  // so the police/army must NOT chase, shoot or arrest them — freeze those threats.
  const combatOn=state.mode!=='cut'&&!state.cine&&!state.mapOpen;
  P.begin('cops');if(combatOn)updateCops(dt);P.end();
  P.begin('army');if(combatOn)updateArmy(dt);P.end(); // ★6: the army
  P.begin('misc');
  updateHeli(dt);
  updatePickups(dt);
  updateTaxi(dt);
  updateVigilante(dt); // viatura: patrulha vigilante (caça aos criminosos)
  updateParamedic(dt); // ambulância: plantão de paramédico (resgate de feridos)
  updateRace(dt);
  updateBoatRace(dt);
  updateOffroad(dt); // corrida off-road (circuito de terra na zona rural)
  // Minigames estilo open-world (cada um se auto-registra em refs; ver os módulos).
  // Rodam DEPOIS do update do jogador/carro (acima), então o stunt-jumps pode
  // sobrescrever a altura do carro pra desenhar o arco do salto.
  updateFirefighter(dt);
  updateRampage(dt);
  updateHiddenPackages(dt);
  updateStuntJumps(dt);
  updateCarCrusher(dt);
  updateImportExport(dt);
  updateBombShop(dt);
  updateRcToyz(dt);
  updateWeedFarm(dt); // plantação de erva: planta/rega/cresce/colhe no mundo
  updateIslandLoot(dt);  // secret heavy-weapon + cash cache on the far island
  updateWeaponPickups(dt);
  P.end();
  P.begin('weapons');updateWeapons(dt);P.end();
  P.begin('misc');
  updateInteriors(dt); // boate, academia e qualquer ambiente interno futuro
  updateJailBreak(dt); // prison hole <-> escape tunnel <-> fort triggers
  updateStreetChatter(dt); // pedestres soltam frases aleatórias/contextuais
  updateOverkill(dt);  // modo overkill: multiplicador de heat + renda
  updateDoors(); // portas por toque: interiores e telhados dos prédios
  updateSpeech(dt);    // segue/fade dos balões de diálogo (rua e interiores)
  if(input.shootHeld)performShoot();

  updateCarFx(dt);      // fumaça do carro batido (emite do dirigido + anima baforadas em voo)
  updateDrivenShadow(); // sombra some do carro/moto que o jogador está dirigindo
  if(cur)blinkBar(cur.g);
  for(const c of idleCars)blinkBar(c.g);
  settleParkedVehicles();   // parked vehicles sit on their wheels on the drawn paving
  P.end();

  P.begin('camera');updateCamera(dt);applyProfileView();applyCineShot();applyFilmCam();updateFarmView(dt);P.end(); // farm hands pose in view space after the camera moved
  updateNpcLabels(camera,playerPos()); // name tags follow each NPC's head (after camera moved)
  reconcileVehicleNpcs(); // car drivers / boat crew become named NPCs (and leave the census with their vehicle)
  P.begin('story');
  updateRick(dt);  // Rick's secret mission: campfire + the sicko hunt (uses the story cut-scene)
  P.end();
  P.begin('hud');updateHUD(dt);P.end();
  P.begin('audio');updateAudio();P.end();
  // Radar redesenhado a ~22fps (ver MM_INTERVAL): liberar a main thread sem
  // impacto visual perceptível.
  mmAccum+=dt;
  if(mmAccum>=MM_INTERVAL){mmAccum=0;P.begin('minimap');drawMinimap();P.end();}

  const pp=filmCam?filmPoint(filmCam.p):playerPos();
  P.begin('culling');
  updatePropCulling(pp.x,pp.z); // props pequenos: corte curto (LOD por tamanho)
  updateNatureCulling(pp.x,pp.z); // stylized-nature chunks (trees/rocks/grass): same size-LOD cut
  updateRuralCulling(pp.x,pp.z); // rancho + celeiro: ~130 draw calls cortados além da névoa
  updateDivinolandia(pp.x,pp.z);  // Divinolândia: houses / woods / coffee chunks by distance
  // Veículos parados (avião/barco/trator/bombeiro/ambulância/carro do jogador):
  // não desenha os que estão ALÉM da névoa — lá já são invisíveis, então é
  // visual-neutro. O corte acompanha a névoa (que abre na altitude). O carro
  // dirigido não está em idleCars; os parados voltam a aparecer ao se aproximar.
  // Perf: veículos especiais parados (avião/barco/bombeiro/ambulância ~30-45 draws cada)
  // cortados em min(névoa,160) — mais apertado que a névoa pura, pois são caros em draws
  // e o haze já os cobre bem antes disso. O carro dirigido não está em idleCars.
  {const vf=Math.min(scene.fog?(scene.fog as THREE.Fog).far:430,160),v2=vf*vf;
   for(const c of idleCars){if(!c.g)continue;
     const dx=c.g.position.x-pp.x,dz=c.g.position.z-pp.z;
     c.g.visible=dx*dx+dz*dz<v2;}}
  // REGRA MESTRA: um veículo FORA do campo de visão não precisa ser desenhado — só a
  // posição/AI seguem (nos update loops acima). O carro da polícia atrás de você continua
  // existindo/perseguindo, mas não gasta draw nem entra no shadow pass. Corte no nível do
  // GRUPO (1 teste por carro em vez de o Three testar os ~20 meshes). Câmera já atualizada
  // (updateCamera rodou), então o frustum é o do frame atual. Raio 8 mantém carros na
  // borda cuja sombra rasa poderia entrar em cena. Só ESCONDE quem o cull de distância já
  // deixou visível — nunca revela um carro distante.
  camera.updateMatrixWorld();
  _vProj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  _vFrustum.setFromProjectionMatrix(_vProj);
  for(const t of traffic)
    if(t.g.visible&&!_vFrustum.intersectsSphere(_vSphere.set(t.g.position as THREE.Vector3,8)))t.g.visible=false;
  for(const c of cops)
    if(c.g.visible&&!_vFrustum.intersectsSphere(_vSphere.set(c.g.position,8)))c.g.visible=false;
  for(const c of idleCars)
    if(c.g&&c.g.visible&&!_vFrustum.intersectsSphere(_vSphere.set(c.g.position,8)))c.g.visible=false;
  P.end();
  // the sun follows the player's height too (Divinolândia's ground is hundreds of metres up)
  const sp=filmCam?filmPoint(filmCam.t):pp;
  dlight.position.set(sp.x+sunDir.x*160,sp.y+sunDir.y*160,sp.z+sunDir.z*160);
  dlight.target.position.set(sp.x,sp.y,sp.z);

  P.begin('render');renderFrame(dt);P.end();
  // "Show NPCs" map overlay: while the world keeps simulating (map open + toggle on),
  // redraw the full map every frame so the NPC dots/trails move in real time.
  // "Show NPCs" map overlay: redraw the full map only while the toggle is on (the
  // static map is drawn once on open), throttled to ~20fps so the dots move without
  // burning a full redraw + per-NPC allocation every frame.
  if(state.mapOpen&&mapNpcsShown()){
    fullMapAccum+=dt;
    if(fullMapAccum>=1/20){fullMapAccum=0;drawFullMap();}
  }
}

// ----- Resolução adaptativa: REDE DE SEGURANÇA, decisão única no boot -----
// Princípio: NUNCA piorar o visual de quem já roda bem. Trocar resolução em jogo
// é proibido (setPixelRatio realoca o framebuffer → trava ~100ms em HiDPI), então
// fixamos uma única vez, após estabilizar o tempo de frame na abertura (o título
// renderiza a cidade INTEIRA sem culling = pior caso). E só reduzimos se esse
// pior caso estiver abaixo de ~45fps (22ms) — limiar tão alto que qualquer GPU
// decente (e a maioria travada no vsync) passa longe e fica em 1.0 (resolução
// cheia, ZERO mudança visual). Abaixo disso, ajuda o hardware que realmente
// engasga a recuperar fluidez. O piso de escala (.72 no engine) mantém nítido.
// Video: a free "drone" camera for trailer shots (window.__test.cineShot). It glides from
// one key to another over `ms` (eased) — each key is a point (x,z) `h` m over the ground
// looking at (tx,tz) `th` m over the ground. It runs as a cut-scene (state.cine: the
// player's camera, weapon and police stand down; the clock keeps the time the shot set)
// and hides the hero, who is parked by the shot so the streets around it stay alive.
type CineKey={x:number;z:number;h:number;tx:number;tz:number;th:number};
// the car (moving traffic or parked) nearest (x,z) within 80 m, with the list it lives in
function nearestCarTo(x:number,z:number){
  let best:{car:typeof traffic[number];arr:typeof traffic}|null=null,bd=80;
  for(const arr of [traffic,idleCars] as typeof traffic[])for(const c of arr){
    if(c===cur||c===playerCar)continue; // never the player's own car
    const d=Math.hypot(c.g.position.x-x,c.g.position.z-z);if(d<bd){bd=d;best={car:c,arr};}
  }
  return best;
}
let cineShot:{a:CineKey;b:CineKey;ms:number;t0:number;fov:number;restoreFov:number}|null=null;
function applyCineShot(){
  if(!cineShot)return;
  const {a,b}=cineShot,k=Math.min(1,(performance.now()-cineShot.t0)/cineShot.ms),e=k*k*(3-2*k);
  const mix=(u:number,v:number)=>u+(v-u)*e;
  // absolute heights, so a dolly over a bump doesn't bob with the ground under it
  camera.position.set(mix(a.x,b.x),mix(groundHeight(a.x,a.z)+a.h,groundHeight(b.x,b.z)+b.h),mix(a.z,b.z));
  camera.lookAt(mix(a.tx,b.tx),mix(groundHeight(a.tx,a.tz)+a.th,groundHeight(b.tx,b.tz)+b.th),mix(a.tz,b.tz));
  player.g.visible=false;
}
// Video: frame-exact filming (the documentary renderer, C:\repos\fotossintese). While
// `filming`, the rAF loop stands still: each frame is stepped by exactly dt and drawn by
// __test.filmFrame from an absolute camera pose in world metres (p = eye, t = target),
// so a render is the same every time and never depends on how fast the machine is.
// Streaming/culling follow the camera and the sun's shadow box follows what it looks at.
type FilmCam={p:[number,number,number];t:[number,number,number];fov:number;roll?:number};
let filming=false,filmCam:FilmCam|null=null;
function applyFilmCam(){
  if(!filmCam)return;
  const {p,t,fov,roll}=filmCam;
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  camera.position.set(p[0],p[1],p[2]);camera.up.set(0,1,0);camera.lookAt(t[0],t[1],t[2]);
  if(roll)camera.rotateZ(roll);
  player.g.visible=false;
  for(const c of camera.children)c.visible=false; // the first-person hands and gun ride on the camera
}
const filmPoint=(q:[number,number,number])=>({x:q[0],y:groundHeight(q[0],q[2]),z:q[2]});
type ProfileView={x:number;z:number;height:number;targetX:number;targetZ:number;targetHeight:number;fov:number};
let profileView:ProfileView|null=null;
let profileRestore:{scale:number;fov:number;tod:number}|null=null;
function applyProfileView(){
  if(!profileView)return;
  const v=profileView;
  camera.fov=v.fov;camera.updateProjectionMatrix();
  camera.position.set(v.x,groundHeight(v.x,v.z)+v.height,v.z);
  camera.lookAt(v.targetX,groundHeight(v.targetX,v.targetZ)+v.targetHeight,v.targetZ);
}
// Ignore the initial shader uploads. Reconsider quality only after sustained
// load or headroom, so a slow boot cannot leave the city permanently blurred.
let resolutionFrames=0,frameSum=0;
function adaptResolution(ms:number){
  if(profileView||document.hidden||ms<1||ms>100)return;
  frameSum+=ms;
  if(++resolutionFrames<120)return;
  const mean=frameSum/resolutionFrames,scale=getRenderScale();
  resolutionFrames=frameSum=0;
  if(mean>24)setRenderScale(scale*Math.sqrt(20/mean));
  else if(mean<17.6&&scale<1)setRenderScale(Math.min(1,scale+.08));
}
window.__renderScale=getRenderScale; // debug/profiler

// Aviso anti self-XSS no console (padrão dos grandes sites): desencoraja colar
// código de terceiros, que pode roubar/zerar a conta do jogador.
try{
  console.log('%cPARE!','color:#ff2e88;font:900 42px sans-serif;text-shadow:2px 2px 0 #000');
  console.log('%cEste console é para desenvolvedores. Se alguém pediu para você colar ou rodar código aqui, é golpe, quase com certeza — rodar scripts aqui pode comprometer seu jogo e apagar seu progresso. Não faça isso.','color:#ffd24a;font:600 15px sans-serif');
}catch(e){}

const WHEEL_TIMESCALE=.18; // roda de armas aberta: mundo em câmera lenta (estilo open-world)
function frame(){
  requestAnimationFrame(frame);
  // video: only __test.filmFrame moves the world; the loop just redraws that frame, so the
  // page always has a fresh drawing to capture (the WebGL buffer isn't preserved)
  if(filming){renderFrame(0);return;}
  P.frameStart(); // marca o início do frame pro profiler (limpa acumuladores)
  tickFps(); // antes dos early-returns: mede até pausado/tela de título
  const raw=clock.getDelta();
  const dt=Math.min(raw,.05);
  step(state.wheelOpen?dt*WHEEL_TIMESCALE:dt); // câmera lenta enquanto a roda está aberta
  updateWeaponWheel(dt); // a roda anima/redesenha em tempo real (não desacelera)
  adaptResolution(raw*1000);
  P.frameEnd(); // fecha o frame: atualiza FPS/ms/overlay do profiler
}

// Hooks de debug/teste no window: SÓ em dev (ou com ?debug). Saem do build de
// produção, onde seriam "botões" prontos de cheat (acelerar o tempo pra farmar
// renda, snapshot de estado, teleporte/colocar veículo). O harness de teste roda
// no dev server (import.meta.env.DEV=true), então continua com acesso.
const DEBUG_HOOKS=(()=>{try{return !!import.meta.env?.DEV||/[?&]debug\b/.test(location.search);}catch(e){return false;}})();
if(DEBUG_HOOKS){
window.advanceTime=(ms: number)=>{
  const steps=Math.max(1,Math.round(ms/(1000/60)));
  for(let i=0;i<steps;i++)step(1/60);
};

window.render_game_to_text=()=>{
  const pp=playerPos();
  const c=cur;
  return JSON.stringify({
    coordinateSystem:'world x/z plane, y height; x and z use map meters, y up',
    started:state.started,
    paused:state.paused,
    mode:state.mode,
    firstPerson:!!state.firstPerson, // always true: first-person only
    aiming:!!state.aiming, // GTA-style aim mode active (RMB / mobile AIM)
    activeMiniGame:state.activeMiniGame, // mini game em curso (trava "um por vez")
    interior:state.interior?.constructor?.name||null,
    money:state.money,
    ledger:economy.debugLedger(), // {balance,checkpoint,window,pending,last[]} — money as a tx ledger
    wanted:state.wanted,
    player:{x:pp.x,y:pp.y,z:pp.z,heading:state.mode==='car'?c?.heading:player.heading},
    vehicle:c?{name:c.name,x:c.g.position.x,y:c.g.position.y,z:c.g.position.z,speed:c.speed,plane:!!c.plane,taxi:!!c.taxi,
      heading:c.heading,crashes:c.g.userData.crashCount||0,air:(c.g.userData.body as VehicleBody|undefined)?.air||0,
      // how far the car sits below its resting height on its wheels (> 0 = cutting into the ground)
      sink:c.plane||c.boat?0:poseOnGround(groundHeight,c.g.position.x,c.g.position.z,c.heading,chassisOf(c.g.userData,c.bike)).y-c.g.position.y}:null,
    taxi:refs.getTaxiState?.()||null,
    race:refs.getRaceState?.()||null,
    boatRace:refs.getBoatRaceState?.()||null,
    offroad:refs.getOffroadState?.()||null,
    vigilante:refs.getVigilanteState?.()||null,
    paramedic:refs.getParamedicState?.()||null,
    firefighter:refs.getFirefighterState?.()||null,
    rampage:refs.getRampageState?.()||null,
    hiddenPackages:refs.getHiddenPackagesState?.()||null,
    stuntJumps:refs.getStuntJumpsState?.()||null,
    carCrusher:refs.getCarCrusherState?.()||null,
    importExport:refs.getImportExportState?.()||null,
    bombShop:refs.getBombShopState?.()||null,
    rcToyz:refs.getRcToyzState?.()||null,
    weedFarm:refs.getWeedFarmState?.()||null,
    seeds:{...state.seeds}, // per-strain seed counts (bought at the General Store, spent planting)
    seedSel:state.seedSel,  // strain selected to plant next
    fertilizer:state.fertilizer|0, // plant-food charges
    generalStore:refs.getGeneralStoreState?.()||null,
    overkill:refs.getOverkillState?.()||null,
    health:state.health, // dev/test: local player HP
    delivery:delivery?{x:delivery.x,z:delivery.z}:null,
    interiorBlips:refs.interiorBlips?.()||[],
    storyBlips:refs.storyBlips?.()||[],
    house:refs.getHouseState?.()||null,
    houseTv:refs.getHouseTvState?.()||null,
    rick:refs.getRickState?.()||null,
    story:refs.getStoryState?.()||null,
  });
};
// Test/debug hook (same spirit as advanceTime / render_game_to_text): lets the
// browser test harness in test/support/game.js reach a few live internals to set
// up scenarios deterministically (entering/placing the car, reading the current
// race checkpoint). The game itself never uses it. See test/support/game.js and
// the Testing section in CLAUDE.md / README.
window.__test={
  profileView:(view)=>{
    if(view){
      if(!Object.values(view).every(Number.isFinite)||view.fov<=0||view.fov>=180)throw new Error('Invalid profile view');
      profileRestore??={scale:getRenderScale(),fov:camera.fov,tod:getTod()};
      profileView={...view};
      setRenderScale(1);setTod(.5);camera.fov=view.fov;camera.updateProjectionMatrix();
      applyProfileView();
    }else{
      profileView=null;
      if(profileRestore){setRenderScale(profileRestore.scale);setTod(profileRestore.tod);camera.fov=profileRestore.fov;camera.updateProjectionMatrix();profileRestore=null;}
    }
    const size=renderer.getDrawingBufferSize(new THREE.Vector2());
    return {view:profileView,camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:camera.fov,near:camera.near,far:camera.far},
      viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},drawingBuffer:{width:size.x,height:size.y},renderScale:getRenderScale(),tod:getTod(),
      shadows:renderer.shadowMap.enabled};
  },
  // Debug/test: the collision boxes near a world point (what a car is bumping into)
  obbsNear:(x: number,z: number,r: number)=>obbsNear(x,z,r),
  // Video/test: jump the clock to time of day t (0..1; .5 = noon).
  setTod:(t: number)=>{setTod(t);return getTod();},
  // Video: the car (moving or parked) nearest (x,z), within 80 m, or null.
  carNear:(x: number,z: number)=>{const c=nearestCarTo(x,z);return c?{x:c.car.g.position.x,z:c.car.g.position.z}:null;},
  // Video: blow up the car nearest (x,z) — the real car explosion — else a blast on the
  // ground at (x,z). Returns whether a car went up.
  explodeNear:(x: number,z: number)=>{
    const c=nearestCarTo(x,z);
    if(c){explodeCarIn(c.car,c.arr);return true;}
    refs.explodeAt?.(new THREE.Vector3(x,groundHeight(x,z)+.6,z),{noSelf:true});
    return false;
  },
  // Video: start a drone shot gliding from key `a` to `b` (or hold `a`) at time of day
  // `tod` (optional), or end it (null).
  cineShot:(shot)=>{
    if(!shot){
      if(cineShot){camera.fov=cineShot.restoreFov;camera.updateProjectionMatrix();state.cine=false;cineShot=null;}
      return false;
    }
    const restoreFov=cineShot?.restoreFov??camera.fov;
    cineShot={a:shot.a,b:shot.b??shot.a,ms:Math.max(1,shot.ms??1),t0:performance.now(),fov:shot.fov??50,restoreFov};
    state.cine=true;camera.fov=cineShot.fov;camera.updateProjectionMatrix();
    if(shot.tod!=null)setTod(shot.tod);
    applyCineShot();
    return true;
  },
  // Video: frame-exact filming (see FilmCam). film(true) stops the rAF loop and the
  // player's camera; each filmFrame then steps the world by dt and draws it from `cam`.
  film:(on)=>{
    filming=!!on;state.cine=filming;
    if(!filming){filmCam=null;player.g.visible=true;}
    return filming;
  },
  filmFrame:(cam,dt)=>{
    filmCam=cam;
    step(Math.min(Math.max(dt,0),.05));
    return true;
  },
  // Video: what a renderer needs to add its own set pieces to the live scene, built with
  // the game's own three.js (one THREE instance per page).
  filmKit:()=>({THREE,scene,camera,renderer,groundHeight,setTod,setRenderScale,makePerson}),
  enterCar:()=>{
    if(state.mode!=='foot')return state.mode;
    const f=nearestCar(1e9);                 // nearest car at any distance
    if(f)player.g.position.set(f.c.g.position.x,player.g.position.y,f.c.g.position.z+2.2);
    enterCar();                              // the real entry (walk-to-door anim + seat)
    return state.mode;
  },
  enterPrimaryCar:()=>{
    if(state.mode!=='foot')return state.mode;
    const carPosition=playerCar.g.position;
    player.g.position.set(carPosition.x-1.5,carPosition.y,carPosition.z+.35);
    enterCar(playerCar);                     // the hero car itself (the plaza's taxi parks right by it)
    return state.mode;
  },
  exitCar:()=>{exitCar();return state.mode;},
  // Trigger the context action (same as pressing E): enter/exit car, start a race
  // under a gate, pick up, etc. Reliable regardless of OS keyboard focus.
  interact:()=>{performInteract();return state.mode;},
  // Drive by writing the SAME normalized key state a real keydown produces, so
  // gameplay reads it through the unmodified input pipeline (updateKeyboardInput).
  setKey:(code: string,down: boolean)=>{keys[code]=!!down;},
  clearKeys:()=>{for(const k of['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight'])keys[k]=false;},
  // Place the current vehicle at (x,z) facing (fx,fz), stopped. Test scaffolding
  // to reach an activity's start without a long cross-map drive — the activity
  // itself is then played for real through the keyboard.
  placeVehicle:(x: number,z: number,fx: number,fz: number)=>{
    if(!cur)return false;
    const h=Math.atan2(fx-x,fz-z);
    cur.g.position.set(x,groundHeight(x,z),z);
    cur.heading=h;cur.g.rotation.set(0,h,0);cur.speed=0;cameraRig.yaw=h;
    return true;
  },
  // Foot analog of placeVehicle: teleport the on-foot player to (x,z) facing
  // (fx,fz), stopped.
  teleport:(x: number,z: number,fx: number,fz: number)=>{
    if(state.mode!=='foot')return false;
    const h=Math.atan2(fx-x,fz-z);
    player.g.position.set(x,groundHeight(x,z),z);
    player.heading=h;cameraRig.yaw=h;
    return true;
  },
  // Set the first-person look pitch (rad, negative = look up) so a capture can frame tall things.
  lookPitch:(p: number)=>{cameraRig.fpPitch=p;return cameraRig.fpPitch;},
  // Fire the current weapon once through the real fire path (same as a click).
  // On foot with fists it is a melee swing. Returns the move mode for convenience.
  attack:()=>{performShoot();return state.mode;},
  // Arm the player with the full arsenal (equips the pistol) — the real grant
  // path.
  giveGun:()=>{grantWeapon();return state.weaponName||'';},
  startRampage:()=>startRocketRampageForTest(),
  // Switch to a specific owned weapon by id (e.g. 'flame','grenade') so the
  // harness can drive each attack kind deterministically.
  equipWeapon:(id: string)=>equipWeaponById(id),
  // Set the local player's HP directly. Returns the applied value.
  setHealth:(hp: number)=>{state.health=hp;return state.health;},
  // Set wanted stars directly for deterministic HUD inspection (pad fractional heat so cooldown doesn't immediately floor down).
  setWanted:(level: number,spotted=true)=>{state.wanted=level>0?Math.min(6,level+.85):0;state.spotted=spotted;return Math.floor(state.wanted);},
  vmArms:()=>viewmodelArms(), // FP arms' camera-space offset (arm-motion test)
  farm:(cmd: string)=>refs.farmTest?.(cmd), // weed farm: 'stock' | 'ripen' | 'thirsty' | 'cure' -> state
  // Gore test: dismember the nearest living outdoor NPC ('head'|'arm'|'leg'|'gib'),
  // first placing the player 5 m away facing it so the result is on screen. Returns what
  // it did (or null) — lets the harness exercise the gore layer directly.
  gore:(kind: string)=>{
    const pp=playerPos();let best=null as null|typeof npcs[number],bd=1e9;
    for(const n of npcs){if(n.dead||n.g.position.x<DIVINO_X_MIN)continue; // outdoors only (not the off-map rooms)
      const d=n.g.position.distanceTo(pp);if(d<bd){bd=d;best=n;}}
    if(!best||state.mode!=='foot')return null;
    const b=best.g.position;
    player.g.position.set(b.x-5,groundHeight(b.x-5,b.z),b.z);
    player.heading=Math.PI/2;cameraRig.yaw=Math.PI/2;cameraRig.fpPitch=.12;
    best.g.visible=true;
    const dir=new THREE.Vector3(1,0,0);
    if(kind==='head')refs.severHead?.(best,dir);
    else if(kind==='arm')refs.severArm?.(best,'R',dir);
    else if(kind==='leg')refs.severLeg?.(best,'L',dir);
    else refs.gibNpc?.(best,dir,1.5);
    return {kind,name:best.name,dead:best.dead,dist:Math.round(bd)};
  },
  // Video: record the game's whole sound mix (the master bus: SFX, music, radio) with
  // MediaRecorder. audioStart() resolves with the wall-clock ms the recording began;
  // audioStop() resolves with the recording as base64 WebM/Opus.
  audioStart:()=>new Promise<number>((res,rej)=>{
    if(!AC||!master){rej(new Error('audio graph not ready'));return;}
    void AC.resume();
    const dest=AC.createMediaStreamDestination();master.connect(dest);
    const rec=new MediaRecorder(dest.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:160000});
    const chunks: Blob[]=[];
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    rec.onstart=()=>res(Date.now());
    (window as unknown as {__audioRec:unknown}).__audioRec={rec,chunks,dest};
    rec.start(250);
  }),
  audioStop:()=>new Promise<string>((res)=>{
    const r=(window as unknown as {__audioRec?:{rec:MediaRecorder;chunks:Blob[];dest:MediaStreamAudioDestinationNode}}).__audioRec;
    if(!r){res('');return;}
    r.rec.onstop=async()=>{
      const buf=new Uint8Array(await new Blob(r.chunks,{type:'audio/webm'}).arrayBuffer());
      let bin='';for(let i=0;i<buf.length;i+=0x8000)bin+=String.fromCharCode(...buf.subarray(i,i+0x8000));
      try{master?.disconnect(r.dest);}catch{/* already gone */}
      res(btoa(bin));
    };
    r.rec.stop();
  }),
  // Video: play radio station i (0 funk, 1 pagode, 2 forró, 3 sertanejo) even on foot.
  music:(i: number)=>{radioPlay(i);return true;},
  // Video/test: stand `dist` m from the nearest living outdoor pedestrian and aim the
  // first-person view at its head/body/legs (the next attack() fires there). Returns
  // who, or null. Used by the video scenes (test/video) to film real shots.
  aimAtNpc:(dist: number,part: string)=>{
    const pp=playerPos();let best=null as null|typeof npcs[number],bd=1e9;
    for(const n of npcs){
      if(n.dead||(n as {kind?:string}).kind!=='ped'||n.g.position.x<DIVINO_X_MIN)continue; // outdoors only
      const d=n.g.position.distanceTo(pp);if(d<bd){bd=d;best=n;}
    }
    if(!best||state.mode!=='foot'||bd>90)return null;
    const b=best.g.position,a=Math.atan2(pp.x-b.x,pp.z-b.z);  // come in from where we already are
    const x=b.x+Math.sin(a)*dist,z=b.z+Math.cos(a)*dist;
    player.g.position.set(x,groundHeight(x,z),z);
    const yaw=Math.atan2(b.x-x,b.z-z);
    player.heading=yaw;cameraRig.yaw=yaw;
    const eyeY=player.g.position.y+1.56,ty=b.y+(part==='head'?1.66:part==='legs'?.55:1.2);
    cameraRig.fpPitch=Math.atan2(eyeY-ty,dist);
    best.g.visible=true;
    return {name:best.name,dist:Math.round(bd)};
  },
  // Current race checkpoint world coords (street / boat / off-road), for autopilots.
  raceTarget:()=>{
    const b=MiniGame.activeBlips?.()||[];
    if(b[0])return{x:b[0].x,z:b[0].z};
    const r=refs.raceBlips?.()||refs.boatRaceBlips?.()||[];
    return r[0]?{x:r[0].x,z:r[0].z}:null;
  },
};
} // fim do if(DEBUG_HOOKS)
// Verify the late-binding ref contract is fully wired before the loop starts: a
// missing load-bearing ref becomes a loud boot error (+ a red banner in dev)
// instead of a silent in-game no-op that ships unseen. See js/refs.ts.
validateRefs();
auditRefs();
// Start the loop NOW and warm the GPU in the background (shaders compile in parallel, then
// geometry/interiors upload one idle slot at a time) — see js/core/warmup.ts. No loading
// screen: the player sees the title/game immediately.
startWarmup();   // issue every shader compile in parallel FIRST (drawing is held until ready)
frame();
performance.mark('tg:first-frame');
