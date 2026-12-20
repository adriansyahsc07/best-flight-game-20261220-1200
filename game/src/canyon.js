// canyon.js — the desert canyon itself: a teal river bending between red strata
// walls, six mesa-top mail strips, thermal columns and brush-fire sites.
// Everything is a pure function of position, so the world is identical every run.

export const WORLD = { floorAlt: 24, plateauAlt: 352, canyonHalfWidth: 460 };

/** X of the river centreline at northing z: two summed bends, an S-curve from above. */
export function riverCenterX(z) {
  return 300 * Math.sin(z * 0.00105) + 150 * Math.sin(z * 0.00036 + 1.7);
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Deterministic scrub/hill noise: layered sines, no tables, no randomness at runtime. */
function hillNoise(x, z) {
  return 26 * Math.sin(x * 0.0041 + z * 0.0017)
       + 17 * Math.sin(z * 0.0053 - x * 0.0022)
       + 9 * Math.sin((x + z) * 0.011);
}

/**
 * The six mesa strips. Each sits on a flattened bench above the canyon; heading is
 * the strip direction in degrees. `closed` is flipped by the dust front at runtime.
 */
export const MESA_STRIPS = [
  { id: 'riverbend', name: 'RIVERBEND POST', x: -720, z: 900, alt: 372, heading: 8, length: 340, closed: false },
  { id: 'redmesa', name: 'RED MESA', x: 780, z: 60, alt: 398, heading: 352, length: 310, closed: false },
  { id: 'sage', name: 'SAGE FLATS', x: -860, z: -820, alt: 384, heading: 14, length: 360, closed: false },
  { id: 'coyote', name: 'COYOTE BENCH', x: 820, z: -1680, alt: 414, heading: 344, length: 290, closed: false },
  { id: 'larkspur', name: 'LARKSPUR LEDGE', x: -780, z: -2560, alt: 402, heading: 6, length: 300, closed: false },
  { id: 'dustline', name: 'DUSTLINE FIELD', x: 760, z: -3440, alt: 428, heading: 358, length: 330, closed: false },
];

/** Thermal columns pinned to sunlit canyon walls: free lift, rough edges. */
export const THERMAL_COLUMNS = [
  { x: -330, z: 420, radius: 190, strength: 5.2 },
  { x: 360, z: -420, radius: 210, strength: 6.0 },
  { x: -380, z: -1280, radius: 200, strength: 5.6 },
  { x: 340, z: -2120, radius: 220, strength: 6.4 },
  { x: -350, z: -3000, radius: 210, strength: 5.8 },
];

/** Brush fires on the river bends, targets for the water-drop sorties. */
export const BRUSH_FIRES = [
  { id: 'fire-bend', name: 'RIVER BEND FIRE', x: 0, z: -260, intensity: 1 },
  { id: 'fire-sage', name: 'SAGE BANK FIRE', x: 0, z: -1420, intensity: 1 },
  { id: 'fire-lark', name: 'LARKSPUR FIRE', x: 0, z: -2860, intensity: 1 },
];
for (const fire of BRUSH_FIRES) fire.x = riverCenterX(fire.z) + 150;

/** Survey rings threaded through the thermals, in flight order. */
export const SURVEY_RINGS = THERMAL_COLUMNS.map((t, i) => ({
  x: t.x, y: 470 + i * 26, z: t.z, radius: 74, passed: false,
}));

/**
 * Terrain height in metres at (x, z). Canyon floor near the river, strata walls,
 * mesa plateau beyond, benches flattened under each strip so landings are honest.
 */
export function terrainHeightAt(x, z) {
  const d = Math.abs(x - riverCenterX(z));
  const wall = smoothstep(150, WORLD.canyonHalfWidth + 260, d);
  let h = WORLD.floorAlt + (WORLD.plateauAlt - WORLD.floorAlt) * Math.pow(wall, 1.35);
  h += hillNoise(x, z) * smoothstep(300, 900, d);
  // Terraced benches: quantise the wall a little so strata bands read as ledges.
  if (wall > 0.04 && wall < 0.96) h = h * 0.82 + Math.round(h / 46) * 46 * 0.18;
  for (const strip of MESA_STRIPS) {
    const sd = Math.hypot(x - strip.x, z - strip.z);
    const flat = smoothstep(430, 190, sd);
    if (flat > 0) h = h * (1 - flat) + strip.alt * flat;
  }
  return h;
}

/** Strata palette by height band: sand floor, rust, brick, ochre, pale caprock. */
const STRATA = [
  [70, '#d9a05f'], [130, '#c96f3b'], [190, '#b34a2e'], [250, '#c65f33'],
  [305, '#d98a4a'], [355, '#e0a35c'], [1e9, '#c98d54'],
];

export function strataColorAt(x, z, h) {
  const dRiver = Math.abs(x - riverCenterX(z));
  if (h < 46 && dRiver < 64) return '#1595a3';           // the teal river ribbon
  if (h < 46 && dRiver < 96) return '#7fc4a8';          // wet green bank
  if (h < 66 && dRiver < 210) return '#e3c184';          // pale sand bar
  // Sage scrub patches break up the plateau so it never reads as flat paint.
  if (h > 320 && Math.sin(x * 0.004 + z * 0.0028) * Math.sin(z * 0.005 - x * 0.0016) > 0.42) return '#a39a5c';
  if (h > 320 && Math.sin(x * 0.009 - z * 0.006) > 0.78) return '#8f7a4a';
  for (const [top, color] of STRATA) if (h < top) return color;
  return '#c98d54';
}

/**
 * Build one frame's canyon mesh: a grid of quads around the camera, each with a
 * strata colour and a cheap sun-shade from its height gradient. The renderer in
 * main.js projects and painter-sorts these; this module only knows the ground.
 */
export function buildCanyonAndRiver(centerX, centerZ, extent = 4600, cells = 58) {
  const step = extent / cells;
  const originX = Math.round((centerX - extent / 2) / step) * step;
  const originZ = Math.round((centerZ - extent / 2) / step) * step;
  const heights = [];
  for (let j = 0; j <= cells; j++) {
    heights.push([]);
    for (let i = 0; i <= cells; i++) {
      heights[j].push(terrainHeightAt(originX + i * step, originZ + j * step));
    }
  }
  const quads = [];
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x = originX + i * step, z = originZ + j * step;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const midH = (h00 + h10 + h01 + h11) / 4;
      // Sun from the south-east: east-facing slopes bright, west faces in shade.
      const scrub = 0.94 + 0.1 * Math.abs(Math.sin(x * 0.021 + z * 0.017) * Math.sin(x * 0.007 - z * 0.013));
      const shade = Math.max(0.6, Math.min(1.16, (1 + ((h00 + h01) - (h10 + h11)) / (step * 2.6)) * scrub));
      quads.push({
        corners: [
          [x, h00, z], [x + step, h10, z], [x + step, h11, z + step], [x, h01, z + step],
        ],
        color: strataColorAt(x + step / 2, z + step / 2, midH),
        shade,
        centerZ: z + step / 2,
      });
    }
  }
  return quads;
}

/** Strip and ring placement for the renderer and the mission logic alike. */
export function placeMesaStripsAndRings() {
  return { strips: MESA_STRIPS, rings: SURVEY_RINGS, thermals: THERMAL_COLUMNS, fires: BRUSH_FIRES };
}

/** The four corners of a strip's gravel surface, in world coordinates. */
export function stripCorners(strip) {
  const a = (strip.heading * Math.PI) / 180;
  const fx = Math.sin(a), fz = -Math.cos(a);       // along-strip (north-ish)
  const rx = Math.cos(a), rz = Math.sin(a);        // across-strip
  const hl = strip.length / 2, hw = 30;
  const corner = (along, across) => [
    strip.x + fx * along + rx * across,
    strip.alt + 1.2,
    strip.z + fz * along + rz * across,
  ];
  return [corner(-hl, -hw), corner(-hl, hw), corner(hl, hw), corner(hl, -hw)];
}
