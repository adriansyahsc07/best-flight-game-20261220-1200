// missions.js — the season: nine sorties of three kinds (mail runs to mesa
// strips, water drops on brush fires, thermal surveys through the rings),
// the divert-or-push call when dust closes a strip, and graded touchdowns.

import { MESA_STRIPS, BRUSH_FIRES, SURVEY_RINGS } from './canyon.js';

const strip = (id) => MESA_STRIPS.find((s) => s.id === id);
const fire = (id) => BRUSH_FIRES.find((f) => f.id === id);

/**
 * The nine sorties. Fuel is tight on purpose: the planner in weather.js means
 * a thermal route lands with margin and a full-throttle dash may not land at all.
 */
export const SORTIES = [
  { n: 1, type: 'mail', title: 'MAIL RUN — medicine to RED MESA', from: 'riverbend', to: 'redmesa', fuel: 0.82, points: 120 },
  { n: 2, type: 'survey', title: 'THERMAL SURVEY — map the wall lift', from: 'redmesa', rings: 3, fuel: 0.78, points: 150 },
  { n: 3, type: 'mail', title: 'MAIL RUN — letters to SAGE FLATS', from: 'redmesa', to: 'sage', fuel: 0.8, points: 130 },
  { n: 4, type: 'water', title: 'WATER DROP — brush fire on the river bend', from: 'sage', fire: 'fire-bend', to: 'coyote', fuel: 0.86, points: 180 },
  { n: 5, type: 'mail', title: 'MAIL RUN — seed grain to COYOTE BENCH', from: 'coyote', to: 'larkspur', fuel: 0.8, points: 150 },
  { n: 6, type: 'water', title: 'WATER DROP — sage bank fire', from: 'larkspur', fire: 'fire-sage', to: 'sage', fuel: 0.84, points: 190 },
  { n: 7, type: 'survey', title: 'THERMAL SURVEY — the northern columns', from: 'sage', rings: 5, fuel: 0.76, points: 210 },
  { n: 8, type: 'mail', title: 'MAIL RUN — mail sacks to DUSTLINE FIELD', from: 'larkspur', to: 'dustline', fuel: 0.82, points: 220 },
  { n: 9, type: 'water', title: 'WATER DROP — larkspur fire, last light', from: 'dustline', fire: 'fire-lark', to: 'riverbend', fuel: 0.9, points: 260 },
];

/** Set up a sortie: spawn over the home strip, aim at the first objective. */
export function startSortie(state, index) {
  const sortie = SORTIES[Math.min(index, SORTIES.length - 1)];
  const home = strip(sortie.from);
  state.sortieIndex = index;
  state.sortie = sortie;
  state.phase = 'fly';
  state.fuel = sortie.fuel;
  state.water = sortie.type === 'water' ? 1 : 0;
  state.ringsPassed = 0;
  state.decision = null;
  state.decisionMade = false;
  for (const ring of SURVEY_RINGS) ring.passed = false;
  const target = sortie.type === 'water' ? fire(sortie.fire)
    : sortie.type === 'survey' ? SURVEY_RINGS[0]
    : strip(sortie.to);
  state.objective = { x: target.x, z: target.z, label: objectiveLabel(sortie, state) };
  return {
    spawn: {
      x: home.x, y: home.alt + 150, z: home.z + 420,
      heading: home.heading, speed: 41, throttle: 0.74, pitch: 1,
    },
  };
}

export function objectiveLabel(sortie, state) {
  if (sortie.type === 'water' && state.water > 0) return 'BRUSH FIRE — drop water (SPACE)';
  if (sortie.type === 'survey') return `SURVEY RING ${state.ringsPassed + 1} OF ${sortie.rings}`;
  return `LAND AT ${strip(sortie.to).name}`;
}

/**
 * The call every season turns on: dust has closed (or is closing) the strip
 * ahead. DIVERT lands safe at the nearest open strip for half points; PUSH
 * threads the front for full points with a choking engine. Returns the
 * outcome text and applies the scoring consequence.
 */
export function decideDivertOrPush(state, choice) {
  state.decisionMade = true;
  state.decision = null;
  if (choice === 'divert') {
    const open = MESA_STRIPS.filter((s) => !s.closed);
    const home = open[open.length - 1] ?? MESA_STRIPS[0];
    state.sortie = { ...state.sortie, to: home.id };
    state.objective = { x: home.x, z: home.z, label: `DIVERTED — land at ${home.name} (half points)` };
    state.pointsFactor = 0.5;
    return `DIVERTING to ${home.name} — safe, half points`;
  }
  state.pointsFactor = 1;
  return 'PUSHING through the dust — full points, watch the heat gauge';
}

/**
 * Grade a touchdown from sink rate, alignment with the strip and crosswind.
 * The grade is shown big on screen, so a landing always reads as what happened.
 */
export function gradeTouchdown(plane, stripDef, crosswind) {
  const sink = -plane.verticalSpeed;
  let align = Math.abs(((plane.heading - stripDef.heading + 540) % 360) - 180);
  align = Math.min(align, 180 - align);
  const score = 100 - sink * 16 - align * 1.6 - Math.abs(crosswind) * 2.2
    - Math.max(0, plane.speed - 34) * 1.8;
  if (sink > 6.5 || align > 38) return { grade: 'GEAR DAMAGE', points: 0, sink, align, score };
  if (score >= 82) return { grade: 'PERFECT', points: 90, sink, align, score };
  if (score >= 62) return { grade: 'FIRM', points: 55, sink, align, score };
  return { grade: 'HARD', points: 25, sink, align, score };
}

/** Distance and bearing from the plane to the current objective, for the HUD. */
export function objectiveVector(state, plane) {
  const dx = state.objective.x - plane.x;
  const dz = state.objective.z - plane.z;
  const distance = Math.hypot(dx, dz);
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  let relative = bearing - plane.heading;
  while (relative > 180) relative -= 360;
  while (relative < -180) relative += 360;
  return { distance, bearing: (bearing + 360) % 360, relative };
}
