import * as THREE from 'three';
import {ContactShading} from './contact-shading.ts';
import {EffectComposer,RenderPass,EffectPass,BloomEffect,ToneMappingEffect,ToneMappingMode,SMAAEffect,SMAAPreset} from 'postprocessing';

export const canvas=document.getElementById('game') as HTMLCanvasElement;
export const renderer=new THREE.WebGLRenderer({canvas,antialias:true,
  powerPreference:'high-performance'});
const isMobileLike=()=>matchMedia('(pointer: coarse)').matches||innerWidth<900;
const viewportSize=()=>({
  w:Math.round(window.visualViewport?.width||innerWidth),
  h:Math.round(window.visualViewport?.height||innerHeight)
});
// Teto do pixel ratio. Desktop limitado a 1.5: em telas HiDPI (DPR≥2) renderizar a 2x =
// 4x os pixels, e ao varrer a câmera pela cidade o custo de fill-rate/overdraw estourava
// (medido: pico de 175ms). A 1.5x fica suave e, COM antialias, nítido (sem serrilhado).
// Telas com DPR ≤1.5 (a maioria dos desktops) não mudam — Math.min preserva o DPR real.
function pixelRatioLimit(){return 1.5;}
const initialSize=viewportSize();
// Resolução adaptativa: basePR é o teto pelo DPR do aparelho; renderScale
// (0.72..1) é ajustado em runtime por adaptResolution() (main.js) pra segurar a
// taxa de atualização sob carga. Com folga de GPU fica em 1.0 — ou seja, ZERO
// mudança visual quando a máquina dá conta; só reduz a resolução interna quando
// os frames passam a cair, e mesmo assim com piso alto (antialias mantém nítido).
let basePR=Math.min(devicePixelRatio,pixelRatioLimit());
let renderScale=1;
renderer.setPixelRatio(basePR*renderScale);
renderer.setSize(initialSize.w,initialSize.h);
export function setRenderScale(s:number){
  s=Math.max(.72,Math.min(1,s));
  if(Math.abs(s-renderScale)<.015)return false;
  renderScale=s;
  renderer.setPixelRatio(basePR*renderScale);
  const {w,h}=viewportSize();
  composer.setSize(w,h,false); // keep the pipeline buffers at the new internal resolution
  return true;
}
export const getRenderScale=()=>renderScale;

// --- Player-facing graphics toggles (driven by js/core/settings.ts / the pause menu) ---
// Shadows: the shadow map is throttled (autoUpdate=false; main.js flags needsUpdate
// every ~12 frames). Flipping `enabled` off stops the shadow pass entirely; flipping
// it back on, plus a one-shot needsUpdate, repaints the depth map on the next frame.
export function setShadowsEnabled(on:boolean){
  renderer.shadowMap.enabled=!!on;
  renderer.shadowMap.needsUpdate=true;
}
// Brightness maps to the tone-mapping exposure (default 1.25; see below).
export function setBrightness(exposure:number){
  renderer.toneMappingExposure=Math.max(.1,Number(exposure)||1.25);
}

renderer.shadowMap.enabled=true;
// Soft shadows (PCFSoft) on desktop for smooth penumbras; phones keep plain PCF,
// whose single tap per pixel is much cheaper on mobile GPUs.
renderer.shadowMap.type=isMobileLike()?THREE.PCFShadowMap:THREE.PCFSoftShadowMap;
// Sombra throttlada: a luz direcional é fixa (só a POSIÇÃO segue o jogador),
// então o depth map não precisa ser redesenhado todo frame. main.js liga
// needsUpdate 1 frame sim / 1 não (~30fps de sombra), cortando ~metade do
// shadow pass — que é um 2º render da cena inteira por frame.
renderer.shadowMap.autoUpdate=false;
// AgX: the photographic tone curve (desaturates highlights the way film and phone cameras
// do, instead of ACES's punchy, saturated look) — part of the photoreal art direction.
renderer.toneMapping=THREE.AgXToneMapping;
renderer.toneMappingExposure=1.25;

export const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xb9c7d3,120,430);
// The renderer's per-frame scene.updateMatrixWorld() recomputes the world matrix of EVERY
// object, hidden or not — and most of the scene is hidden at any moment: the off-map
// interiors (300–400 objects each), the cars out of sight (~70 each), LOD levels. During
// that automatic pass a hidden branch is skipped: it only flags itself, and recomputes the
// moment it shows again (before it is drawn). Explicit calls — updateMatrixWorld(true) to
// bake or merge, getWorldPosition — are untouched. Static town roots are frozen besides
// (render-census.ts freezeStatic).
// Code that hides most of the scene for a moment (the warmup's sliced upload) runs under
// withFullMatrixPass(): there the skip would flag every branch and the next frame would
// recompute the whole scene at once.
let skipHidden=true;
export function withFullMatrixPass(fn:()=>void):void{
  const was=skipHidden;skipHidden=false;
  try{fn();}finally{skipHidden=was;}
}
{
  const base=THREE.Object3D.prototype.updateMatrixWorld;
  let framePass=false;
  THREE.Object3D.prototype.updateMatrixWorld=function(this:THREE.Object3D,force?:boolean){
    if(framePass&&!this.visible){this.matrixWorldNeedsUpdate=true;return;}
    base.call(this,force);
  };
  scene.updateMatrixWorld=function(this:THREE.Scene,force?:boolean){
    framePass=skipHidden;
    try{base.call(this,force);}finally{framePass=false;}
  };
}
export const camera=new THREE.PerspectiveCamera(62,initialSize.w/initialSize.h,.1,2000);
camera.position.set(0,60,120);
// The camera is part of the scene graph so objects parented to it render — used by
// the first-person weapon viewmodel (js/combat/weapons.ts), which hangs the held gun off
// the camera. A camera with no children just traverses as an empty node otherwise.
scene.add(camera);

export function resizeRenderer(){
  const {w,h}=viewportSize();
  basePR=Math.min(devicePixelRatio,pixelRatioLimit());
  renderer.setPixelRatio(basePR*renderScale); // preserva o renderScale atual
  camera.aspect=w/h;camera.updateProjectionMatrix();
  renderer.setSize(w,h);
}

addEventListener('resize',resizeRenderer);
addEventListener('orientationchange',resizeRenderer);
window.visualViewport?.addEventListener?.('resize',resizeRenderer);

// Céu, sol, lua e estrelas vivem em daynight.js (ciclo de dia e noite)

export const hemi=new THREE.HemisphereLight(0xa9c4e0,0x6b6152,.8);scene.add(hemi);
export const sunDir=new THREE.Vector3(-.45,.9,-.55).normalize();
export const dlight=new THREE.DirectionalLight(0xfff3e2,3.2);
dlight.castShadow=true;
// Shadow map resolution: 2048 on desktop (crisp contact shadows under cars, people and
// props), 1024 on phones. The shadow pass is throttled (see main.ts), so the extra
// resolution costs little per frame.
dlight.shadow.mapSize.set(isMobileLike()?1024:2048,isMobileLike()?1024:2048);
// Frustum mais apertado (era ±95→±80→±66): foca a sombra perto do jogador, melhora a
// densidade de texel e reduz a área rasterizada + casters incluídos no shadow pass.
dlight.shadow.camera.left=-66;dlight.shadow.camera.right=66;
dlight.shadow.camera.top=66;dlight.shadow.camera.bottom=-66;
dlight.shadow.camera.far=420;dlight.shadow.bias=-.0004;dlight.shadow.normalBias=.04;
dlight.shadow.radius=3; // PCFSoft kernel spread
scene.add(dlight);scene.add(dlight.target);

// ---- Post-processing: the quality render pipeline ----------------------------------
// The scene renders into an HDR (half-float) buffer, then ONE merged effect chain:
//   Bloom — only HDR-bright pixels glow (neon, lit windows, lamps, headlights, muzzle
//           flashes, the sun's glint); tuned per time of day by daynight.ts.
//   SMAA  — edge anti-aliasing.
//   AgX   — the same photographic tone mapping as the direct render (exposure from
//           renderer.toneMappingExposure, so daynight + the Brightness setting still work).
// No film overlays (grain, scanlines, vignette).
// Desktops reuse the same depth buffer for contact shading. Coarse pointers
// and GPUs without HDR render targets retain the direct daylight path.
const mobilePipe=isMobileLike();
const hdr=renderer.capabilities.isWebGL2&&renderer.extensions.has('EXT_color_buffer_float');
const contact=hdr&&!mobilePipe?new ContactShading(camera):null;
export const composer=new EffectComposer(renderer,{
  frameBufferType:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,
  multisampling:0,
});
composer.addPass(new RenderPass(scene,camera));
class NightBloom extends BloomEffect {
  override update(...args:Parameters<BloomEffect['update']>){
    if(this.blendMode.opacity.value>0)super.update(...args);
  }
}
export const bloom=new NightBloom({
  mipmapBlur:true,
  luminanceThreshold:.82,
  luminanceSmoothing:.18,
  intensity:.55,
  radius:.72,
});
const toneMap=new ToneMappingEffect({mode:ToneMappingMode.AGX});
const effects=[...(contact?[contact]:[]),bloom,new SMAAEffect({preset:mobilePipe?SMAAPreset.MEDIUM:SMAAPreset.HIGH}),toneMap];
export const effectPass=new EffectPass(camera,...effects);
composer.addPass(effectPass);

let bloomOn=true,night=false;
function pipelineOn(){
  return (contact!==null&&renderer.shadowMap.enabled)||(hdr&&bloomOn&&night);
}
// Day/night switch for the pipeline (daynight.ts, with hysteresis so dusk never flickers).
export function setNightBloom(on:boolean){night=!!on;syncPipeline();}
function syncPipeline(){
  bloom.blendMode.opacity.value=night&&bloomOn?1:0;
}
syncPipeline();
export function setBloomEnabled(on:boolean){bloomOn=!!on;syncPipeline();}
// Time-of-day bloom strength (daynight.ts): subtle by day, strong for the neon night.
export function setBloomStrength(intensity:number,threshold:number){
  bloom.intensity=intensity;
  bloom.luminanceMaterial.threshold=threshold;
}

// While the boot shader compile is still running in the background (js/core/warmup.ts),
// 3D drawing is held so the first frames don't compile every program synchronously
// (a ~1.5 s freeze). The game loop keeps running; the canvas just isn't redrawn yet.
let renderHeld=false,firstRenderMarked=false;
export function holdRendering(on:boolean){renderHeld=on;}

// Draw one frame: through the pipeline, or straight to the screen when it's off.
export function renderFrame(dt=0){
  if(renderHeld)return;
  if(!firstRenderMarked){firstRenderMarked=true;performance.mark('tg:first-render-start');}
  if(contact)contact.blendMode.opacity.value=renderer.shadowMap.enabled?1:0;
  if(pipelineOn()){
    // Preserve the profiler's frame counts across the scene and fullscreen passes.
    const info=renderer.info,reset=info.autoReset;
    if(reset){info.reset();info.autoReset=false;}
    try{composer.render(dt);}finally{info.autoReset=reset;}
  }else renderer.render(scene,camera);
  if(firstRenderMarked&&!performance.getEntriesByName('tg:first-render-end').length)performance.mark('tg:first-render-end');
}
// The render target the scene is drawn into. Shader programs differ between drawing to a
// target and to the screen, so the boot warmup (warmup.ts) compiles with this bound —
// otherwise every material would recompile (and hitch) on first sight in game.
export function sceneTarget():THREE.WebGLRenderTarget|null{
  return pipelineOn()?composer.inputBuffer:null;
}
// Also compile the fallback for changes to shadows, bloom or time of day.
export function otherSceneTarget():THREE.WebGLRenderTarget|null{
  return pipelineOn()?null:composer.inputBuffer;
}
function resizeComposer(){
  const {w,h}=viewportSize();
  composer.setSize(w,h,false);
}
addEventListener('resize',resizeComposer);
addEventListener('orientationchange',resizeComposer);
window.visualViewport?.addEventListener?.('resize',resizeComposer);
resizeComposer();
