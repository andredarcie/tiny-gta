import {describe,expect,it} from 'vitest';
import {RADAR_H,RADAR_W,radarView} from '../../src/js/ui/radar.ts';

describe('Divinolândia 3D radar transform',()=>{
  const player={x:30,z:-72};

  it('keeps north at the top and anchors the player cleanly on foot',()=>{
    const view=radarView(player,Math.PI/2,false);
    expect(view.project(player.x,player.z)).toEqual([view.cx,view.cy]);
    expect(view.north).toEqual([RADAR_W/2,9]);
    expect(view.project(player.x+10,player.z)[0]).toBeGreaterThan(view.cx);
  });

  it('applies subtle 3D perspective convergence ahead and extrudes building rooftops upward',()=>{
    const view=radarView(player,0,true);
    const [nearL]=view.project3D(player.x-10,player.z+10,0);
    const [nearR]=view.project3D(player.x+10,player.z+10,0);
    const [farL]=view.project3D(player.x-10,player.z+80,0);
    const [farR]=view.project3D(player.x+10,player.z+80,0);
    // Parallel road edges ahead converge inward in 3D perspective.
    expect(Math.abs(farR-farL)).toBeLessThan(Math.abs(nearR-nearL));

    // A building rooftop (h = 10 m) lifts vertically above its ground base (h = 0).
    const [bx,by]=view.project3D(player.x+15,player.z+30,0);
    const [rx,ry]=view.project3D(player.x+15,player.z+30,10);
    expect(rx).toBeCloseTo(bx);
    expect(ry).toBeLessThan(by);
  });

  it.each([0,Math.PI/2,Math.PI,3*Math.PI/2,5.3])('projects the road ahead upward while driving at heading %f',heading=>{
    const view=radarView(player,heading,true);
    const [x,y]=view.project(player.x+Math.sin(heading)*10,player.z+Math.cos(heading)*10);
    expect(x).toBeCloseTo(view.cx);
    expect(y).toBeLessThan(view.cy);
    expect(view.cy).toBeGreaterThan(RADAR_H/2);
    for(let i=0;i<32;i++){
      const wx=player.x+500*Math.cos(i),wz=player.z+500*Math.sin(i);
      const [px,py]=view.project(wx,wz);
      expect(Math.min(px,py,RADAR_W-px,RADAR_H-py)).toBeCloseTo(13);
    }
  });

  it('nudges edge-pinned blips clear of the North badge without leaving radar bounds',()=>{
    const view=radarView(player,0,false);
    const [nx,ny]=view.north;
    const pinned=view.project(player.x,player.z-600);
    const clear=view.avoidNorth(pinned);
    expect(Math.hypot(clear[0]-nx,clear[1]-ny)).toBeGreaterThanOrEqual(15.9);
    expect(clear[0]).toBeGreaterThanOrEqual(15);
    expect(clear[0]).toBeLessThanOrEqual(RADAR_W-15);
    expect(clear[1]).toBeGreaterThanOrEqual(13);
    expect(clear[1]).toBeLessThanOrEqual(RADAR_H-13);
  });

  it('leaves blips far from the North badge untouched',()=>{
    const view=radarView(player,0,false);
    const south=view.project(player.x,player.z+600);
    expect(view.avoidNorth(south)).toEqual(south);
  });
});
