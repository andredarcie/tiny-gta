import {state,keys,input,refs} from '@/core/state.ts';
import {initAudio,AC} from '@/audio/audio.ts';
import {radioSwitch} from '@/ui/radio.ts';
import {enterCar,exitCar,cur,player,cameraRig,applyMouseLook} from '@/actors/player.ts';
import {advanceCine} from '@/story/cutscene.ts';
import {gymTrain} from '@/places/gym.ts';
import {gymGameActive,gymGamePress,closeGymGame} from '@/places/gym-game.ts';
import {clubDance} from '@/places/club.ts';
import {danceGameActive,closeDanceGame,pressLane,danceGameConfirm} from '@/places/dance-game.ts';
import {modShopActive,closeModShop} from '@/places/mod-shop.ts';
import {houseBuy,houseEat,houseGaragePark} from '@/places/property.ts';
import {houseTvInteract,closeHouseTv} from '@/places/house-tv.ts';
import {startOverkill} from '@/combat/overkill.ts';
import {setMissionHUD} from '@/activities/courier.ts';
import {message,drawFullMap,toggleMapNpcs} from '@/ui/hud.ts';
import {canPickWeapon,pickupWeapon,shootWeapon,switchWeapon,selectWeaponSlot} from '@/combat/weapons.ts';
import {openWheel,closeWheel,wheelScroll,wheelPointerDelta} from '@/combat/weapon-wheel.ts';
import {toggleModelViewer,closeModelViewer} from '@/ui/model-viewer.ts';
import {applySave,loadLocalSave,startLocalSave} from '@/core/save.ts';
import {MiniGame} from '@/activities/minigame.ts';
import {openPauseMenu,closePauseMenu,pauseBack,navigatePauseMenu} from '@/ui/pause-menu.ts';
import {applySettings} from '@/core/settings.ts';

const gameCanvas=(): HTMLElement | null=>document.getElementById('game');
const isBlocked=(): boolean=>state.paused||state.mapOpen||state.wheelOpen||state.mode==='cut'||state.orientationBlocked||state.controlsLocked;

function lockPointer(): void {
  if(state.mobile||input.touchActive)return;
  gameCanvas()?.requestPointerLock?.();
}

export function resetInput(keepTouch=false): void {
  input.moveX=0;input.moveY=0;input.turnX=0;input.lookX=0;input.lookY=0;
  input.run=false;input.brake=false;input.horn=false;input.shootHeld=false;
  input.moveActive=false;input.lookActive=false;input.brakeActive=false;input.hornActive=false;
  if(!keepTouch)input.touchActive=false;
}

export function updateKeyboardInput(): void {
  if(state.tvActive){
    input.moveX=0;input.moveY=0;input.turnX=0;input.lookX=0;input.lookY=0;
    input.run=false;input.brake=false;input.horn=false;input.shootHeld=false;
    return;
  }
  const f=(keys['KeyW']||keys['ArrowUp']?1:0)-(keys['KeyS']||keys['ArrowDown']?1:0);
  // On foot the arrow keys TURN (DOOM's classic keyboard layout) and A/D strafe; in a
  // vehicle the arrows steer like A/D.
  const onFoot=state.mode==='foot';
  const side=(keys['KeyA']||(!onFoot&&keys['ArrowLeft'])?1:0)-(keys['KeyD']||(!onFoot&&keys['ArrowRight'])?1:0);
  input.turnX=onFoot?(keys['ArrowRight']?1:0)-(keys['ArrowLeft']?1:0):0;
  const keyboardMoving=!!(f||side||keys['ShiftLeft']||keys['ShiftRight']);
  if(!input.moveActive||keyboardMoving){
    input.moveY=f;
    input.moveX=side;
    input.run=!!(keys['ShiftLeft']||keys['ShiftRight']);
    if(keyboardMoving)input.lastInput='keyboard';
  }
  if(!input.lookActive){
    input.lookX=0;
    input.lookY=0;
  }
  if(!input.brakeActive)input.brake=!!keys['Space'];
  if(!input.hornActive)input.horn=!!keys['KeyH'];
}

export function performShoot(): void {
  if(isBlocked()||state.dlgActive)return;
  shootWeapon();
}

export function performRadioSwitch(): void {
  if(isBlocked()||state.dlgActive)return;
  radioSwitch();
}

export function performPauseToggle(): void {
  if(!state.started||state.mode==='cut')return;
  state.paused=!state.paused;
  if(state.paused){resetInput(true);openPauseMenu();}
  else closePauseMenu();
}

// Android hardware "back" button. Mirrors the keydown Escape precedence so back
// closes whatever overlay is open (mini-game, map, weapon wheel, TV, …) before
// falling back to pause. Returns 'exit' only at the very top (title screen)
// so the native shell can leave the app; otherwise 'consumed'. See js/core/native.ts.
export function performBack(): 'exit' | 'consumed' {
  if(state.cine)return 'consumed';                                        // cut-scene: ignore back
  if(gymGameActive()){closeGymGame();return 'consumed';}
  if(danceGameActive()){if(!danceGameConfirm())closeDanceGame();return 'consumed';}
  if(modShopActive()){closeModShop();return 'consumed';}
  if(state.tvActive){closeHouseTv();return 'consumed';}
  if(state.viewerOpen){closeModelViewer();return 'consumed';}
  if(!state.started)return 'exit';                                        // title screen: allow exit
  if(state.dlgActive)return 'consumed';                                   // cut-scene dialogue
  if(state.wheelOpen){closeWheel(false);return 'consumed';}
  if(state.mapOpen){closeFullMap();return 'consumed';}
  if(state.paused&&pauseBack())return 'consumed';                        // pause sub-panel -> main menu
  performPauseToggle();                                                   // gameplay: pause / unpause
  return 'consumed';
}

// Mapa completo (tecla M / toque no radar): congela o mundo e mostra a visão
// geral com todos os POIs. Ver state.mapOpen e o early-return em main.js.
const fullmapEl=(): HTMLElement | null=>document.getElementById('fullmap');
export function openFullMap(): void {
  if(state.mapOpen)return;
  if(!state.started||state.mode==='cut'||state.dlgActive||state.cine
    ||state.viewerOpen||state.tvActive||state.paused)return;
  state.mapOpen=true;
  resetInput(true); // keep no movement keys stuck while the map is open
  const fmLoc=document.getElementById('fm-location');
  if(fmLoc)fmLoc.textContent=document.getElementById('location')?.textContent||'Divinolândia';
  const fmClock=document.getElementById('fm-clock');
  if(fmClock)fmClock.textContent=document.getElementById('clock')?.textContent||'';
  const fmCash=document.getElementById('fm-cash');
  if(fmCash)fmCash.textContent=document.getElementById('money')?.textContent||'';
  fullmapEl()?.classList.add('open');
  fullmapEl()?.setAttribute('aria-hidden','false');
  document.body.classList.add('map-open'); // hide touch controls behind the map
  drawFullMap();
}
export function closeFullMap(): void {
  if(!state.mapOpen)return;
  state.mapOpen=false;
  fullmapEl()?.classList.remove('open');
  fullmapEl()?.setAttribute('aria-hidden','true');
  document.body.classList.remove('map-open');
}
export function toggleFullMap(): void { state.mapOpen?closeFullMap():openFullMap(); }

export function performFullscreenToggle(): void {
  if(document.fullscreenElement){
    document.exitFullscreen?.();
    return;
  }
  const fs=document.documentElement.requestFullscreen?.();
  fs?.catch?.(()=>{});
}

export function performInteract(): void {
  if(!state.started)return;
  if(gymGameActive()){gymGamePress();return;} // mini-game do supino: E/botão = repetição
  if(danceGameActive()){danceGameConfirm();return;} // mini-game da dança: E só avança o resultado
  if(houseTvInteract())return; // ativo: E fecha; perto da TV: E abre
  if(state.dlgActive)return; // cut-scene: legendas correm sozinhas
  if(isBlocked())return;
  if(state.mode==='foot'){
    if(refs.storyFpLock?.())return; // a story hand clip is playing (hook for the story)
    if(canPickWeapon()){pickupWeapon();return;}
    if(houseEat())return;  // comer da geladeira dentro de casa (cura)
    if(houseBuy())return;  // comprar a casa de campo (perto da placa FOR SALE)
    // supino e dança também são mini-games: bloqueados durante uma sessão (um por vez)
    if(!MiniGame.busy&&gymTrain())return; // treino na academia (perto do supino)
    if(!MiniGame.busy&&clubDance())return; // dança na pista da boate (perto do centro da pista)
    if(refs.gunShopBuy?.())return; // comprar arma no balcão da loja de armas
    if(refs.clothesShopInteract?.())return; // abrir o provador (menu de roupas) na loja de roupas
    // num mini game não dá pra começar outro (um por vez): overkill e zonas travados
    if(!MiniGame.busy&&startOverkill())return; // liga o modo overkill (perto do totem)
    if(refs.rickInteract?.())return; // missão secreta do Rick no acampamento rural
    if(refs.storyInteract?.())return; // the story's own action, when it defines one
    if(!MiniGame.busy)for(const f of refs.zoneActions||[]){const a=f();if(a&&a.run){a.run();return;}} // minigames de zona (chão)
    enterCar();
  }else if(state.mode==='car'){
    // largar corrida só fora de outra sessão (um por vez)
    if(!MiniGame.busy&&refs.startRaceInteract?.())return; // pórtico de rua
    if(!MiniGame.busy&&refs.startBoatRaceInteract?.())return; // pórtico flutuante de lanchas
    if(!MiniGame.busy&&refs.startOffroadInteract?.())return; // pórtico off-road na pradaria
    if(refs.modShopInteract?.())return; // abrir o menu da oficina de custom na plataforma
    if(houseGaragePark())return; // guardar o carro na garagem da casa comprada
    if(!MiniGame.busy)for(const f of refs.zoneActions||[]){const a=f();if(a&&a.run){a.run();return;}} // minigames de zona (no carro)
    if(Math.abs(cur?.speed||0)<6)exitCar();
  }
}

export function startGameFromUserGesture(opts: {mobile?: boolean}={}): void {
  if(state.started)return;
  const mobile=!!opts.mobile;
  if(mobile){
    state.mobile=true;
    input.touchActive=true;
    input.lastInput='touch';
    document.body.classList.add('is-mobile');
  }
  initAudio();AC?.resume?.();
  applySettings(); // now that the audio graph exists, push the saved master/music volumes into it
  document.getElementById('title')!.style.display='none';
  document.getElementById('hud')!.style.display='block';
  document.body.classList.add('playing'); // reveals the in-game pause button (hidden on title)
  state.started=true;
  cameraRig.yaw=player.heading;
  if(mobile){
    const fs=document.documentElement.requestFullscreen?.();
    fs?.catch?.(()=>{});
    const orient=screen.orientation?.lock?.('landscape');
    orient?.catch?.(()=>{});
  }else if(navigator.userActivation?.isActive!==false)lockPointer();
  setMissionHUD();
  message(mobile?'PEGUE O OPALA ROSA':'PEGUE O OPALA ROSA - APERTE E','var(--gold)');
}

const isMobileEnv=(): boolean=>state.mobile||matchMedia('(pointer: coarse)').matches;

// Enters the game. Runs inside the player's click/tap (a user gesture), so audio,
// fullscreen and pointer-lock are allowed. Restores this device's local save
// (money, weapons, house, ...) and then arms autosave. Idempotent: guarded by
// state.started, so a double-tap can't restore twice.
function beginRun(): void {
  if(state.started)return;
  // not ready yet (the loader in boot.ts is still on the graphics): remember it, the loader
  // shows it on the button, and 'tg:ready' starts the run
  const w=window as unknown as {__tgReady?: boolean;__playQueued?: boolean};
  if(!w.__tgReady){
    w.__playQueued=true;document.getElementById('play')?.classList.add('is-queued');
    const hint=document.querySelector('#loading .ld-hint');if(hint)hint.textContent='Pode soltar: o jogo começa sozinho assim que terminar de carregar.';
    return;
  }
  performance.mark('tg:run-started');
  startGameFromUserGesture({mobile:isMobileEnv()});
  const save=loadLocalSave();
  if(save){
    applySave(save);
    if((save.money as number)>0)message('BEM-VINDO DE VOLTA - R$ '+Math.floor(save.money as number).toLocaleString('pt-BR'),'var(--gold)');
  }
  startLocalSave();
  (refs.divinoWelcome as (()=>void)|undefined)?.();
}

// Used by touch-controls: tapping PLAY starts the game.
export function requestStart(): void { beginRun(); }

export function setupInput(): void {
  const canvas=gameCanvas();
  addEventListener('mousemove',(e: MouseEvent)=>{
    if(document.pointerLockElement!==canvas||!state.started)return;
    // Roda de armas aberta: o mouse mira o setor, não move a câmera.
    if(state.wheelOpen){wheelPointerDelta(e.movementX,e.movementY);return;}
    if(state.paused||state.mapOpen||state.dlgActive)return;
    // Routed through player.ts, which owns the first-person yaw/pitch.
    applyMouseLook(e.movementX,e.movementY);
  });
  // Desktop: o 1º clique trava o ponteiro; com o ponteiro travado, segurar o
  // botão esquerdo dispara (e mantém o fogo automático via input.shootHeld).
  // O botão do meio (1) abre/segura a roda de armas (alternativa ao Tab/Q).
  canvas?.addEventListener('mousedown',(e: MouseEvent)=>{
    if(state.mobile||input.touchActive)return;
    if(!state.started||state.dlgActive)return;
    if(document.pointerLockElement!==canvas){lockPointer();return;}
    if(e.button===1){e.preventDefault();openWheel();return;}
    if(e.button===2){e.preventDefault();refs.toggleAim?.();return;} // right mouse toggles aim mode
    if(e.button!==0||state.wheelOpen)return; // roda aberta: clique não atira
    input.shootHeld=true;
    performShoot();
  });
  addEventListener('mouseup',(e: MouseEvent)=>{
    if(e.button===0)input.shootHeld=false;
    else if(e.button===1&&state.wheelOpen)closeWheel(true); // solta a roda = equipa
  });
  canvas?.addEventListener('contextmenu',e=>e.preventDefault()); // right mouse is "aim", not the browser menu
  // Roda do mouse: com a roda aberta gira a seleção; a pé (fechada) troca de arma.
  canvas?.addEventListener('wheel',(e: WheelEvent)=>{
    if(!state.started||state.mode!=='foot')return;
    if(state.wheelOpen){e.preventDefault();wheelScroll(e.deltaY>0?1:-1);return;}
    if(isBlocked()||state.dlgActive)return;
    e.preventDefault();
    switchWeapon(e.deltaY>0?1:-1);
  },{passive:false});

  // Cut-scene: clique (PC) ou toque na tela (celular) também avança o diálogo.
  // O botão que ABRE a cena dá stopPropagation, então não vaza pra cá e não
  // pula a primeira fala. Só roda durante a cena.
  addEventListener('pointerdown',(e: PointerEvent)=>{
    if(state.cine){e.preventDefault();advanceCine();}
  });

  addEventListener('keydown',(e: KeyboardEvent)=>{
    if(state.paused){
      if(e.code==='Escape'){if(!pauseBack())performPauseToggle();return;}
      if(e.code==='KeyP'){performPauseToggle();return;}
      navigatePauseMenu(e);
      return;
    }
    // Typing in a text field: don't capture global shortcuts.
    const t=e.target as (HTMLElement | null);
    if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable))return;
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))
      e.preventDefault();
    keys[e.code]=true;
    input.lastInput='keyboard';
    // Cut-scene: o diálogo só passa por interação. Avança com Space/Enter/E/F
    // e nenhum outro atalho funciona enquanto a cena roda.
    if(state.cine){
      if(['Space','Enter','KeyE','KeyF'].includes(e.code)){e.preventDefault();if(!e.repeat)advanceCine();} // held keys don't skip lines
      return;
    }
    if(gymGameActive()){ // mini-game do supino: Espaço/Enter/E/F = repetição, Esc desiste
      if(e.code==='Escape'){closeGymGame();return;}
      // !e.repeat: segurar a tecla NÃO spamma reps (uma rep por toque), igual à dança abaixo
      if(['Space','Enter','KeyE','KeyF'].includes(e.code)){e.preventDefault();if(!e.repeat)gymGamePress();}
      return;
    }
    if(danceGameActive()){ // mini-game da dança: setas tocam as pistas, Esc desiste
      // on the result screen Esc confirms (pays the tip via onFinish); only
      // discards/abandons mid-song. danceGameConfirm() no-ops when no result yet.
      if(e.code==='Escape'){if(!danceGameConfirm())closeDanceGame();return;}
      const lane=({ArrowLeft:0,ArrowDown:1,ArrowUp:2,ArrowRight:3} as Record<string, number>)[e.code];
      if(lane!==undefined){if(!e.repeat){e.preventDefault();pressLane(lane);}return;}
      if(['Space','Enter','KeyE','KeyF'].includes(e.code)){e.preventDefault();danceGameConfirm();}
      return;
    }
    if(modShopActive()){ // menu da oficina: Esc/E/F fecham; o resto é clique no menu
      if(['Escape','KeyE','KeyF'].includes(e.code))closeModShop();
      return;
    }
    if(state.tvActive){
      // Moto-TV: ESC é o ÚNICO atalho que sai (este handler só roda enquanto o
      // PAI tem foco — antes de clicar no iframe; com o iframe focado as teclas
      // vão pro andre-os e a saída por ESC vem do fullscreenchange em house-tv).
      if(e.code==='Escape'){e.preventDefault();closeHouseTv();}
      return; // demais teclas: ignoradas no jogo (são "da TV")
    }
    if(e.code==='KeyI'){toggleModelViewer();return;}
    if(e.code==='Escape'&&state.viewerOpen){closeModelViewer();return;}
    if(!state.started)return;
    if(state.dlgActive)return; // cut-scene: nada de pular falas
    // Roda de armas aberta: Esc cancela; demais atalhos ficam congelados (mas as
    // teclas de movimento já entraram em keys[] acima, então andar continua).
    if(state.wheelOpen){if(e.code==='Escape')closeWheel(false);return;}
    // Mapa completo aberto: só M/Esc o fecham; o resto dos atalhos fica congelado
    if(state.mapOpen){if(e.code==='KeyM'||e.code==='Escape')closeFullMap();return;}
    if(e.code==='KeyM'){toggleFullMap();return;}
    if(e.code==='KeyP'){performPauseToggle();return;}
    if(e.code==='KeyF'&&e.shiftKey){performFullscreenToggle();return;}
    if(e.code==='KeyR'){performRadioSwitch();return;} // rádio saiu do Tab (agora da roda de armas)
    if(/^Digit[0-9]$/.test(e.code)){selectWeaponSlot(e.code==='Digit0'?10:+e.code.slice(5));return;}
    // Roda de armas: TAB é o padrão de mercado (open-world); Q segue valendo de alternativa.
    if(e.code==='Tab'||e.code==='KeyQ'){if(!e.repeat)openWheel();return;} // segurar abre a roda; soltar equipa (keyup)
    // !e.repeat: segurar E/F NÃO repete a interação. Sem isso, manter a tecla
    // pressionada dispararia os DOIS toques da confirmação da loja de armas em
    // sequência (1º pede CONFIRM, o auto-repeat já compra) — a compra passaria
    // sem a confirmação. Uma interação por toque, igual ao supino/dança/roda.
    if(e.code==='KeyE'||e.code==='KeyF'){if(!e.repeat)performInteract();return;}
  });

  addEventListener('keyup',(e: KeyboardEvent)=>{
    keys[e.code]=false;
    if((e.code==='Tab'||e.code==='KeyQ')&&state.wheelOpen)closeWheel(true); // soltou Tab/Q: equipa a arma destacada
  });

  addEventListener('blur',()=>resetInput(true));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)resetInput(true);
  });

  document.getElementById('play')?.addEventListener('click',(e: MouseEvent)=>{e.stopPropagation();beginRun();});

  // Dev shortcut: on localhost, skip the title screen and jump straight into the
  // game. Deferred to a macrotask so the rest of boot (pause menu, touch, wheel,
  // settings) finishes first — then we start exactly as a PLAY click would.
  // Pointer-lock/audio simply engage on the first click. LAN access (phone
  // testing via the host IP) is NOT localhost, so it keeps the title screen.
  const onLocalhost=['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname);
  if(onLocalhost)setTimeout(()=>{ if(!state.started)beginRun(); },0);
  // PLAY was pressed on the title before the game finished loading (boot.ts remembered it
  // and said so): start as soon as the loader announces the game is ready.
  addEventListener('tg:ready',()=>{ if((window as unknown as {__playQueued?: boolean}).__playQueued&&!state.started)beginRun(); });
  // A run started outside a click (queued PLAY / localhost auto-start) has its audio
  // context suspended by the browser: resume it on the first real gesture.
  const resumeAudio=():void=>{AC?.resume?.();};
  addEventListener('pointerdown',resumeAudio,{once:true});
  addEventListener('keydown',resumeAudio,{once:true});
  // Resume / fullscreen are driven from inside the pause menu (js/ui/pause-menu.ts) via
  // late-bound refs, so it never has to import this module (which imports it).
  refs.togglePause=performPauseToggle;
  refs.toggleFullscreen=performFullscreenToggle;
  refs.openFullMap=openFullMap; // pause menu → INFO → MAP opens the full-map overlay

  // Mapa completo: X fecha; tocar/clicar no radar abre (acesso no celular, sem tecla M)
  document.getElementById('fm-close')?.addEventListener('click',(e: MouseEvent)=>{e.stopPropagation();closeFullMap();});
  // "Show NPCs" toggle: live dots + path trails for every outdoor NPC (the world
  // keeps simulating while it is on — see main.js — so the dots move in real time).
  document.getElementById('fm-npcs')?.addEventListener('click',(e: MouseEvent)=>{
    e.stopPropagation();
    const on=toggleMapNpcs();
    const btn=e.currentTarget as HTMLButtonElement;
    btn.classList.toggle('on',on);
    btn.setAttribute('aria-pressed',String(on));
    btn.textContent=on?'OCULTAR MORADORES':'MOSTRAR MORADORES';
    drawFullMap();
  });
  document.getElementById('mapwrap')?.addEventListener('pointerdown',(e: PointerEvent)=>{
    if(!state.started)return;
    e.preventDefault();e.stopPropagation();
    toggleFullMap();
  });
}
