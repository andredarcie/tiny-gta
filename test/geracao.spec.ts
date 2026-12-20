import {test,expect} from './support/game.ts';

const views:[string,number,number,number,number,number,number,number,number][]=[
  ['centro',.5,5060,5030,2.2,5000,5000,1.6,60],
  ['rua-noite',.96,5110,4980,2.7,5097,4900,3,59],
  ['rua',.5,5110,4980,1.8,5110,4880,2,59],
  ['casa',.54,5124.1075,5122.432,3.75,5106.0957,5133.62,2.7,42],
  ['encosta',.5,4880,6306,3,5020,6320,18,61],
  ['serra',.5,4890,6300,2.6,5000,6300,4,60],
  ['panorama-noite',.92,5120,5200,65,5025,4960,0,51],
  ['panorama',.58,5120,5200,65,5025,4960,0,51],
  ['crepusculo',.744,5060,5030,20,5000,4990,19,54],
  ['tarde',.722,5060,5030,2.2,5000,5000,1.6,60],
  ['noite',.98,5060,5030,2.2,5000,5000,1.6,60],
];
// Run with SHOTS_LABEL=depois for a labelled set alongside the baseline.
test('Divinolândia em movimento e sob diferentes condições de luz',async({game,page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>{if(!/Pointer Lock/i.test(e.message))errors.push(e.message);});
  page.on('console',m=>{if(m.type()==='error' && !/Pointer Lock|Failed to load resource/.test(m.text()))errors.push(m.text().slice(0,800));});
  const shot=async(name:string)=>page.screenshot({path:'output/visual/geracao/'+(process.env.SHOTS_LABEL||'atual')+'-'+name+'.jpg',quality:94});
  await page.waitForTimeout(1100);
  const snap=await game.snapshot();
  expect(snap.mode).toBe('foot');
  expect(snap.started).toBe(true);
  const measure=async(label:string)=>console.log(label,await page.evaluate(async()=>{
    const frames:number[]=[];
    let prev=performance.now();
    for(let i=0;i<55;i++){
      await new Promise(requestAnimationFrame);
      const now=performance.now();
      if(i>4)frames.push(now-prev);
      prev=now;
    }
    const fps=50000/frames.reduce((a,b)=>a+b);
    const canvas=document.querySelector('#game') as HTMLCanvasElement;
    return {fps:fps.toFixed(1),median:frames.sort((a,b)=>a-b)[25].toFixed(1),width:canvas.width};
  }));
  await measure('praça');
  await shot('inicio');
  await game.inPage(()=>(window as any).__test.enterPrimaryCar());
  await page.waitForTimeout(2000);
  await shot('carro');
  await game.down('w');await page.waitForTimeout(750);await game.up('w');
  await shot('trajeto');
  expect((await game.snapshot()).mode).toBe('car');
  await game.inPage(()=>{const t=(window as any).__test;t.film(true);t.filmKit().setRenderScale(1);});
  for(const [name,tod,x,z,h,tx,tz,th,fov] of views){
    const info=await page.evaluate(({tod,x,z,h,tx,tz,th,fov})=>{
      const t=(window as any).__test;
      const {groundHeight:g,renderer}=t.filmKit();
      const cam={p:[x,g(x,z)+h,z],t:[tx,g(tx,tz)+th,tz],fov};
      for(let i=0;i<6;i++){
        t.setTod(tod);
        renderer.shadowMap.needsUpdate=i===5;
        t.filmFrame(cam,.04);
      }
      return [cam.p[1],cam.t[1],renderer.info.render.calls,renderer.info.render.triangles];
    },{tod,x,z,h,tx,tz,th,fov});
    console.log(name,info);
    await page.waitForTimeout(200);
    await shot(name);
    if(name==='centro')await measure('centro');
  }
  await game.inPage(()=>{(window as any).__test.placeVehicle(5100,4974,5140,4980);});
  for(const [name,offset] of [['opala',-1],['frente',1]] as const){
    await page.evaluate(offset=>{
      const t=(window as any).__test;
      const {groundHeight:g}=t.filmKit(),y=g(5100,4974);
      const cam={p:[5100+offset*5.2,y+1.48,4978],t:[5100,y+.68,4974],fov:34};
      for(let i=0;i<6;i++){t.setTod(.5);t.filmFrame(cam,.04);}
    },offset);
    await page.waitForTimeout(240);
    await shot(name);
  }
  expect(errors).toEqual([]);
});
