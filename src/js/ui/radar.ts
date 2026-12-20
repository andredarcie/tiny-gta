// Logical minimap dimensions (the canvas renders at 2x for crisp 3D vectors and pins).
// Every ground layer, 3D building extrusion, GPS line, and blip shares this projection.
export const RADAR_W=240,RADAR_H=136;

export interface RadarView {
  cx: number;
  cy: number;
  angle: number;
  scale: number;
  tilt: number;
  squashY: number;
  liftH: number;
  reach: number;
  driving: boolean;
  /** Rotate world coordinates into player-local radar ground pixels (u = right, v = screen-down). */
  toGround: (x: number, z: number) => [number, number];
  /** Project ground-local (u, v) and world height `h` (metres) into 3D perspective screen space [sx, sy, k]. */
  groundToScreen: (u: number, v: number, h?: number) => [number, number, number];
  /** Project world coordinates + optional elevation into 3D perspective screen space [sx, sy, k]. */
  project3D: (x: number, z: number, h?: number) => [number, number, number];
  /** Project a world point to 2D minimap screen space, optionally pinned to the rectangular rim. */
  project: (x: number, z: number, pin?: boolean) => [number, number];
  /** Perimeter coordinates of the North compass badge. */
  north: [number, number];
  /** Nudge an edge-pinned blip laterally along the perimeter if it would sit on top of the North badge. */
  avoidNorth: (pt: [number, number], minDist?: number) => [number, number];
}

export function radarView(player:{x:number;z:number},heading:number,driving:boolean): RadarView {
  const angle=driving?heading-Math.PI:0;
  const cx=RADAR_W/2;
  const cy=driving?RADAR_H*.72:RADAR_H*.57;
  const scale=driving ? .74 : .94;
  // Subtle GTA VI forward 3D pitch: stronger while driving so roads converge ahead like a 3D GPS.
  const tilt=driving ? .42 : .24;
  const squashY=driving ? .78 : .88;
  const liftH=driving ? .88 : .74;
  const cos=Math.cos(angle)*scale,sin=Math.sin(angle)*scale;
  // Extra forward visibility because perspective foreshortening fits more road ahead toward the top edge.
  const reach=(Math.hypot(cx,cy)/scale)*(1+tilt*1.45)+28;

  // Clamp a ray onto the rectangular radar perimeter while preserving bearing.
  function edge(dx:number,dy:number,inset:number):[number,number]{
    const k=Math.max(1,Math.abs(dx)/(cx-inset),Math.abs(dy)/((dy<0?cy:RADAR_H-cy)-inset));
    return [cx+dx/k,cy+dy/k];
  }

  function toGround(x:number,z:number):[number,number]{
    const dx=x-player.x,dz=z-player.z;
    return [dx*cos-dz*sin,dx*sin+dz*cos];
  }

  function groundToScreen(u:number,v:number,h=0):[number,number,number]{
    // Ahead is v < 0 (denom > 1 -> k < 1: converges inward); behind is v > 0 (denom < 1 -> k > 1: widens).
    const denom=Math.max(.38,1-(v/RADAR_H)*tilt);
    const k=1/denom;
    const sx=cx+u*k;
    const sy=cy+v*k*squashY-h*scale*liftH*k;
    return [sx,sy,k];
  }

  function project3D(x:number,z:number,h=0):[number,number,number]{
    const [u,v]=toGround(x,z);
    return groundToScreen(u,v,h);
  }

  function project(x:number,z:number,pin=true):[number,number]{
    const [u,v]=toGround(x,z);
    if(!pin){
      const [sx,sy]=groundToScreen(u,v,0);
      return [sx,sy];
    }
    // Check if the point projects cleanly inside the padded minimap frame; otherwise pin along the true bearing.
    const rawDenom=1-(v/RADAR_H)*tilt;
    if(rawDenom>.38){
      const [sx,sy]=groundToScreen(u,v,0);
      if(sx>=13&&sx<=RADAR_W-13&&sy>=13&&sy<=RADAR_H-13)return [sx,sy];
    }
    return edge(u,v*squashY,13);
  }

  const north=edge(sin*1000,-cos*1000,9);

  function avoidNorth(pt:[number,number],minDist=16):[number,number]{
    const [px,py]=pt,[nx,ny]=north;
    const d=Math.hypot(px-nx,py-ny);
    if(d>=minDist)return pt;
    const topOrBottom=Math.min(ny,RADAR_H-ny)<Math.min(nx,RADAR_W-nx);
    if(topOrBottom){
      const dir=px>=nx?1:-1;
      return [Math.max(15,Math.min(RADAR_W-15,nx+dir*minDist)),py];
    }
    const dir=py>=ny?1:-1;
    return [px,Math.max(15,Math.min(RADAR_H-15,ny+dir*minDist))];
  }

  return {cx,cy,angle,scale,tilt,squashY,liftH,reach,driving,toGround,groundToScreen,project3D,project,north,avoidNorth};
}
