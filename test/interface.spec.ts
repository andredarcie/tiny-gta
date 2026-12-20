import {test,expect} from './support/game.ts';
import type {Page} from '@playwright/test';

async function capture(page:Page,name:string){
  await page.waitForTimeout(360);
  await page.screenshot({path:'output/visual/interface/'+(process.env.SHOTS_LABEL||'atual')+'-'+name+'.jpg',quality:94});
}

test('HUD e menus durante exploração e direção',async({game,page})=>{
  test.setTimeout(120_000);
  const errors:string[]=[];
  page.on('pageerror',e=>{if(!/Pointer Lock/i.test(e.message))errors.push(e.message);});
  await page.waitForTimeout(1400);
  expect((await game.snapshot()).mode).toBe('foot');

  // Capture the title screen (auto-skipped on localhost during boot).
  await page.evaluate(()=>{
    const t=document.getElementById('title')!;
    t.style.display='flex';
    const b=document.getElementById('play')!;
    b.classList.remove('is-loading','is-queued');
    b.textContent='JOGAR';
    document.getElementById('loading')?.classList.add('done');
  });
  await capture(page,'titulo');
  await page.evaluate(()=>{document.getElementById('title')!.style.display='none';});

  // On-foot HUD at Praça da Matriz.
  await capture(page,'praca');
  await expect(page.locator('#ammo-max')).not.toHaveText(/^\//);

  // Combat state: damaged health + active wanted stars.
  await game.inPage(()=>{
    const t=(window as any).__test;
    t.setHealth(42);
    t.setWanted(3,true);
  });
  await expect(page.locator('#stars')).toHaveClass(/show/);
  await expect(page.locator('#stars .s.on')).toHaveCount(3);
  await expect(page.locator('#health-val')).toHaveText('42');
  await capture(page,'combate');
  await game.inPage(()=>{
    const t=(window as any).__test;
    t.setHealth(100);
    t.setWanted(0,false);
  });

  // Radial weapon wheel.
  await page.keyboard.down('q');
  await capture(page,'roda');
  await page.keyboard.up('q');

  // Pause menu + keyboard navigation + Settings.
  await page.keyboard.press('p');
  await expect(page.locator('#pauseov')).toBeVisible();
  await capture(page,'pausa');
  await expect(page.locator('[data-act="map"]')).toBeFocused();
  for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-act="settings"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await capture(page,'ajustes');
  const mute=page.locator('[data-set="muted"]');
  const old=await mute.getAttribute('aria-checked');
  await mute.click();
  await expect(mute).not.toHaveAttribute('aria-checked',old!);
  await mute.click();
  await page.locator('[data-set="master"]').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-act="settings"]')).toBeFocused();

  // Pause INFO submenu + all four sub-panels (Extrato, Novidades, Minigames, Moradores).
  await page.locator('[data-act="info"]').click();
  await capture(page,'info');

  await page.locator('[data-act="transactions"]').click();
  await expect(page.locator('#pause-title')).toHaveText('Extrato');
  await expect(page.locator('#pause-body')).not.toContainText('recent activity');
  await capture(page,'extrato');
  await page.keyboard.press('Escape');

  await page.locator('[data-act="updates"]').click();
  await expect(page.locator('#pause-title')).toHaveText('Novidades');
  await capture(page,'novidades');
  await page.keyboard.press('Escape');

  await page.locator('[data-act="minigames"]').click();
  await expect(page.locator('#pause-title')).toHaveText('Minigames');
  await capture(page,'minigames');
  await page.keyboard.press('Escape');

  await page.locator('[data-act="npcs"]').click();
  await expect(page.locator('#pause-title')).toHaveText('Moradores');
  await page.locator('.npc-filter-toggle').click();
  await expect(page.locator('.pause-filter')).toHaveCount(2);
  await capture(page,'moradores');
  await page.keyboard.press('Escape');

  // Fullscreen map from INFO -> Mapa.
  await page.locator('[data-act="map"]').click();
  await expect(page.locator('#fullmap')).toBeVisible();
  await expect(page.locator('#fm-location')).not.toHaveText('');
  await capture(page,'mapa');
  await page.locator('#fm-npcs').click();
  await expect(page.locator('#fm-npcs')).toHaveAttribute('aria-pressed','true');
  await page.locator('#fm-npcs').click();
  await page.keyboard.press('Escape');

  // Driving HUD: rotating radar, radio HUD, car name, hidden weapon HUD.
  await game.inPage(()=>(window as any).__test.enterPrimaryCar());
  await page.waitForTimeout(1600);
  await game.down('w');
  await page.waitForTimeout(650);
  await capture(page,'carro');
  await game.up('w');
  expect((await game.snapshot()).mode).toBe('car');
  await expect(page.locator('#weaponhud')).toBeHidden();
  expect(errors).toEqual([]);
});

test.describe('Tela de toque',()=>{
  test.use({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  test('Pausa, mapa e configurações sem sobreposição por toque',async({game,page})=>{
    test.setTimeout(90_000);
    expect((await game.snapshot()).started).toBe(true);
    await page.waitForTimeout(1600);
    await capture(page,'celular');

    await page.locator('#minimap').tap();
    await expect(page.locator('#fullmap')).toBeVisible();
    await capture(page,'mapa-celular');
    await page.locator('#fm-close').tap();

    await page.locator('#btn-pause').tap();
    await capture(page,'pausa-celular');

    await page.locator('[data-act="settings"]').tap();
    await capture(page,'ajustes-celular');
    // Assert the scrollable settings pane never overlaps the bottom reset bar on short screens.
    const scrollBox=await page.locator('#pause-body .pause-scroll').boundingBox();
    const barBox=await page.locator('#pause-body .pause-bar').boundingBox();
    expect(scrollBox).not.toBeNull();
    expect(barBox).not.toBeNull();
    expect(scrollBox!.y+scrollBox!.height).toBeLessThanOrEqual(barBox!.y+1);

    await page.locator('[data-act="back"]').tap();
    await page.locator('[data-act="resume"]').tap();
    await expect(page.locator('#pauseov')).toBeHidden();
  });
});
