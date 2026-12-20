// main.js — THERMAL POST: a canyon mail plane, nine sorties, six mesa strips,
// fourteen refits and a lit six-gauge panel. This file owns the renderer
// (hand-projected polygons on canvas 2D), the camera, the screens and the loop;
// flight, weather, missions and the hangar live in their own modules.

import {
  buildCanyonAndRiver, placeMesaStripsAndRings, terrainHeightAt,
  riverCenterX, stripCorners, MESA_STRIPS, SURVEY_RINGS, BRUSH_FIRES,
} from './canyon.js';
import { createFlightState, updateFlightModel, planeAxes } from './flight-model.js';
import { buildStolMailPlane } from './aircraft.js';
import { drawLitGaugePanel } from './cockpit.js';
import {
  drawAltitudeSpeedHeading, drawSortieBanner, drawObjectiveNeedle,
  drawCrosswind, drawDivertOrPushCards, drawCentreMessage, plate, text,
} from './hud.js';
import { SORTIES, startSortie, decideDivertOrPush, gradeTouchdown, objectiveVector, objectiveLabel } from './missions.js';
import {
  createWeather, advanceDustFront, applyDustDamage, rideThermalLift,
  planFuelBurn, crosswindNow, insideDust,
} from './weather.js';
import { REFITS, applyRefit, hasRefit, seasonLog, recordSortie } from './refits.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const state = {
  screen: 'menu',            // menu | hangar | fly | result
  camera: 'chase',           // chase | cockpit
  sortieIndex: 0,
  sortie: SORTIES[0],
  seasonPoints: 0,
  fuel: 0.82,
  water: 0,
  dustDamage: 0,
  engineHeat: 0.45,
  powerFactor: 1,
  inThermal: false,
  ringsPassed: 0,
  objective: { x: 780, z: 60, label: 'LAND AT RED MESA' },
  decision: null,
  decisionMade: false,
  pointsFactor: 1,
  refitsOwned: new Set(),
  log: [],
  message: '',
  messageDetail: '',
  hangarNote: 'Click a refit to fit it. ENTER flies the next sortie.',
  time: 0,
  waterParticles: [],
  dropping: 0,
};
let plane = createFlightState({ x: 60, y: 540, z: 320, heading: 16, bank: -11, speed: 44, throttle: 0.78 });
let weather = createWeather();
const world = placeMesaStripsAndRings();

// ---------- small vector helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

function shadeColor(hex, shade, alpha = 1) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * shade);
  const g = Math.min(255, ((n >> 8) & 255) * shade);
  const b = Math.min(255, (n & 255) * shade);
  return `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
}

// ---------- camera + projection ----------
function makeCamera() {
  const axes = planeAxes(plane);
  const focal = canvas.height * 0.92;
  if (state.camera === 'cockpit') {
    const pos = addScaled(addScaled([plane.x, plane.y, plane.z], axes.up, 1.35), axes.forward, -0.6);
    return { pos, forward: axes.forward, right: axes.right, up: axes.up, focal };
  }
  // Chase: behind, above and off the right shoulder, looking past the plane so
  // it sits big in the lower centre with the objective ahead of it.
  let pos = [plane.x, plane.y, plane.z];
  pos = addScaled(pos, axes.forward, -26);
  pos = addScaled(pos, axes.up, 5);
  pos = addScaled(pos, axes.right, 6.5);
  const target = addScaled(addScaled([plane.x, plane.y, plane.z], axes.forward, 120), axes.up, -26);
  const forward = norm(sub(target, pos));
  const right = norm(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  return { pos, forward, right, up, focal };
}

function project(camera, point) {
  const rel = sub(point, camera.pos);
  const depth = dot(rel, camera.forward);
  if (depth < 2.5) return null;
  return {
    x: canvas.width / 2 + (camera.focal * dot(rel, camera.right)) / depth,
    y: canvas.height / 2 - (camera.focal * dot(rel, camera.up)) / depth,
    depth,
  };
}

function drawPolygon(camera, points, fill) {
  const projected = points.map((p) => project(camera, p));
  if (projected.some((p) => !p)) return;
  ctx.beginPath();
  projected.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---------- scenery ----------
function drawSky(camera) {
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, '#2f8fd0');
  gradient.addColorStop(0.42, '#79c4e8');
  gradient.addColorStop(0.62, '#cdeef5');
  gradient.addColorStop(1, '#f7e3b8');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Sun, high south-east, with a warm halo.
  const sunX = canvas.width * 0.84, sunY = canvas.height * 0.13;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  halo.addColorStop(0, 'rgba(255,244,190,0.95)');
  halo.addColorStop(0.25, 'rgba(255,224,140,0.55)');
  halo.addColorStop(1, 'rgba(255,224,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3c4';
  ctx.fill();
  // Far mesa silhouettes, parallaxed by heading.
  const shift = ((plane.heading % 360) / 360) * canvas.width * 0.6;
  for (const [base, amp, color] of [[0.56, 62, 'rgba(186,102,66,0.5)'], [0.6, 44, 'rgba(158,76,46,0.65)']]) {
    ctx.beginPath();
    ctx.moveTo(0, canvas.height);
    for (let x = 0; x <= canvas.width; x += 32) {
      const y = canvas.height * base
        - Math.abs(Math.sin((x + shift) * 0.006)) * amp
        - Math.sin((x + shift * 1.7) * 0.017) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(canvas.width, canvas.height);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  // Puffy daylight clouds on a fixed world grid.
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const cx = Math.round(camera.pos[0] / 1500) * 1500 + i * 1500 + ((i * 37 + j * 91) % 300);
      const cz = Math.round(camera.pos[2] / 1500) * 1500 + j * 1500 + ((i * 53 - j * 29) % 300);
      const p = project(camera, [cx, 1420 + ((i + j) % 3) * 110, cz]);
      if (!p || p.depth > 5200) continue;
      const s = Math.min(120, (camera.focal * 190) / p.depth);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      for (const [ox, oy, r] of [[-0.7, 0.12, 0.5], [0, -0.14, 0.72], [0.72, 0.1, 0.52], [0.2, 0.22, 0.6]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * s, p.y + oy * s, r * s, r * s * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawTerrain(camera) {
  drawTerrainMesh(camera, buildCanyonAndRiver(camera.pos[0], camera.pos[2] - 1600, 9800, 44));
  drawTerrainMesh(camera, buildCanyonAndRiver(camera.pos[0], camera.pos[2] - 700, 5600, 78));
}

function drawTerrainMesh(camera, quads) {
  const drawable = [];
  for (const quad of quads) {
    const projected = quad.corners.map((c) => project(camera, c));
    if (projected.some((p) => !p)) continue;
    const depth = projected.reduce((sum, p) => sum + p.depth, 0) / 4;
    drawable.push({ projected, depth, fill: shadeColor(quad.color, quad.shade) });
  }
  drawable.sort((a, b) => b.depth - a.depth);
  for (const quad of drawable) {
    ctx.beginPath();
    quad.projected.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = quad.fill;
    ctx.fill();
    ctx.strokeStyle = quad.fill;      // seal hairline gaps between quads
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawBox(camera, cx, cy, cz, w, h, d, color, headingDeg = 0) {
  const a = (headingDeg * Math.PI) / 180;
  const fx = Math.sin(a), fz = -Math.cos(a), rx = Math.cos(a), rz = Math.sin(a);
  const corner = (along, across, up) => [
    cx + fx * along + rx * across, cy + up, cz + fz * along + rz * across,
  ];
  const faces = [
    { pts: [corner(-d / 2, -w / 2, h), corner(-d / 2, w / 2, h), corner(d / 2, w / 2, h), corner(d / 2, -w / 2, h)], shade: 1.18 },
    { pts: [corner(d / 2, -w / 2, 0), corner(d / 2, w / 2, 0), corner(d / 2, w / 2, h), corner(d / 2, -w / 2, h)], shade: 0.92 },
    { pts: [corner(-d / 2, w / 2, 0), corner(d / 2, w / 2, 0), corner(d / 2, w / 2, h), corner(-d / 2, w / 2, h)], shade: 0.74 },
    { pts: [corner(d / 2, -w / 2, 0), corner(-d / 2, -w / 2, 0), corner(-d / 2, -w / 2, h), corner(d / 2, -w / 2, h)], shade: 1.02 },
  ];
  faces.sort((f1, f2) => {
    const depth = (f) => f.pts.reduce((s, p) => s + Math.hypot(p[0] - camera.pos[0], p[2] - camera.pos[2]), 0);
    return depth(f2) - depth(f1);
  });
  for (const face of faces) drawPolygon(camera, face.pts, shadeColor(color, face.shade));
}

function drawStrips(camera) {
  for (const strip of world.strips) {
    const corners = stripCorners(strip);
    drawPolygon(camera, corners, strip.closed ? 'rgba(146,110,74,0.95)' : '#8a6a4a');
    // White threshold bars and centreline dashes.
    const a = (strip.heading * Math.PI) / 180;
    const fx = Math.sin(a), fz = -Math.cos(a), rx = Math.cos(a), rz = Math.sin(a);
    const at = (along, across) => [
      strip.x + fx * along + rx * across, strip.alt + 2.2, strip.z + fz * along + rz * across,
    ];
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      drawPolygon(camera, [at(i * 34 - 9, -2.6), at(i * 34 + 9, -2.6), at(i * 34 + 9, 2.6), at(i * 34 - 9, 2.6)], '#f7ecd2');
    }
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const along = end * (strip.length / 2 - 16);
        drawPolygon(camera, [
          at(along - 11, i * 10 - 3), at(along + 11, i * 10 - 3),
          at(along + 11, i * 10 + 3), at(along - 11, i * 10 + 3),
        ], '#ffffff');
      }
    }
    // Amber edge lights, lit even at noon so the bench reads from the canyon.
    for (let i = -5; i <= 5; i++) {
      for (const side of [-1, 1]) {
        const p = project(camera, at(i * (strip.length / 11), side * 33));
        if (!p) continue;
        const r = Math.max(2.2, Math.min(7, (camera.focal * 2.4) / p.depth));
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = strip.closed ? '#8a7a5f' : '#ffd23e';
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,50,10,0.8)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    // Settlement: hangar, houses, water tower beside the strip.
    const bx = strip.x + rx * 95, bz = strip.z + rz * 95;
    drawBox(camera, bx, strip.alt, bz, 46, 17, 64, '#a34a2c', strip.heading);
    drawBox(camera, bx + fx * 70, strip.alt, bz + fz * 70, 26, 12, 30, '#e8d3ac', strip.heading);
    drawBox(camera, bx - fx * 66, strip.alt, bz - fz * 66, 22, 11, 26, '#d9b77c', strip.heading);
    drawBox(camera, strip.x - rx * 88, strip.alt, strip.z - rz * 88, 10, 34, 10, '#7c5a3a', strip.heading);
    drawBox(camera, strip.x - rx * 88, strip.alt + 34, strip.z - rz * 88, 20, 13, 20, '#177e8c', strip.heading);
  }
}

function drawRing(camera, ring, active) {
  const points = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    points.push([ring.x + Math.cos(a) * ring.radius, ring.y + Math.sin(a) * ring.radius, ring.z]);
  }
  const projected = points.map((p) => project(camera, p));
  if (projected.some((p) => !p)) return;
  const depth = projected[0].depth;
  ctx.beginPath();
  projected.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = active ? 'rgba(255,210,62,0.35)' : 'rgba(55,200,216,0.3)';
  ctx.lineWidth = Math.max(7, (camera.focal * 7) / depth);
  ctx.stroke();
  ctx.beginPath();
  projected.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = active ? '#ffd23e' : '#37c8d8';
  ctx.lineWidth = Math.max(3, (camera.focal * 3) / depth);
  ctx.stroke();
}

function drawThermals(camera) {
  for (const column of world.thermals) {
    for (let level = 0; level < 3; level++) {
      const y = 180 + level * 150 + Math.sin(state.time * 1.4 + level) * 12;
      const points = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2 + state.time * 0.5 + level * 0.6;
        points.push([column.x + Math.cos(a) * column.radius * 0.62, y, column.z + Math.sin(a) * column.radius * 0.62]);
      }
      const projected = points.map((p) => project(camera, p));
      if (projected.some((p) => !p)) continue;
      ctx.beginPath();
      projected.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
}

function drawFire(camera, fire) {
  if (fire.intensity <= 0.02) return;
  const baseY = terrainHeightAt(fire.x, fire.z);
  // Smoke column first, then flame tongues, then the glowing scar.
  for (let i = 0; i < 9; i++) {
    const rise = ((state.time * 26 + i * 47) % 420);
    const p = project(camera, [fire.x + rise * 0.22, baseY + 30 + rise, fire.z]);
    if (!p) continue;
    const r = Math.max(6, (camera.focal * (16 + rise * 0.09)) / p.depth);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(70,58,52,${0.5 * fire.intensity * (1 - rise / 480)})`;
    ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    const spread = ((i * 67) % 130) - 65;
    const flicker = 0.75 + 0.45 * Math.sin(state.time * 9 + i * 2.4);
    const h = (76 + ((i * 41) % 62)) * flicker * fire.intensity;
    drawPolygon(camera, [
      [fire.x + spread - 15, baseY + 2, fire.z + ((i * 31) % 60) - 30],
      [fire.x + spread + 15, baseY + 2, fire.z + ((i * 31) % 60) - 30],
      [fire.x + spread, baseY + h, fire.z + ((i * 31) % 60) - 30],
    ], i % 3 === 0 ? 'rgba(255,210,62,0.92)' : 'rgba(240,96,28,0.9)');
  }
  drawPolygon(camera, [
    [fire.x - 95, baseY + 3, fire.z - 55], [fire.x + 95, baseY + 3, fire.z - 55],
    [fire.x + 95, baseY + 3, fire.z + 55], [fire.x - 95, baseY + 3, fire.z + 55],
  ], 'rgba(52,34,24,0.75)');
}

function drawDustFront(camera) {
  const z = weather.dustFrontZ;
  // The wall: segmented translucent slabs so it rolls instead of looking flat.
  for (let i = -6; i < 6; i++) {
    const x0 = i * 480, x1 = x0 + 480;
    const top = 920 + Math.sin(state.time * 0.8 + i * 1.7) * 110;
    drawPolygon(camera, [
      [x0, 0, z], [x1, 0, z], [x1, top, z - 130], [x0, top + 60, z - 130],
    ] , `rgba(214,138,66,${0.42 + (i % 2) * 0.1})`);
  }
  for (let i = 0; i < 26; i++) {
    const x = -2600 + ((i * 211 + Math.floor(state.time * 40)) % 5200);
    const y = 60 + ((i * 137) % 620);
    const p = project(camera, [x, y, z - 60]);
    if (!p || p.depth > 4200) continue;
    const r = Math.max(10, (camera.focal * 95) / p.depth);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(222,152,84,0.42)';
    ctx.fill();
  }
}

function drawPlane(camera) {
  const axes = planeAxes(plane);
  const faces = buildStolMailPlane(plane.propAngle, state.dropping > 0);
  const drawable = [];
  for (const face of faces) {
    const worldPts = face.pts.map(([lx, ly, lz]) => {
      // Local: x right, y up, z toward tail = -forward.
      let p = [plane.x, plane.y, plane.z];
      p = addScaled(p, axes.right, lx);
      p = addScaled(p, axes.up, ly);
      p = addScaled(p, axes.forward, -lz);
      return p;
    });
    const projected = worldPts.map((p) => project(camera, p));
    if (projected.some((p) => !p)) continue;
    const depth = projected.reduce((s, p) => s + p.depth, 0) / projected.length;
    drawable.push({ projected, depth, fill: shadeColor(face.color, face.shade, face.alpha ?? 1) });
  }
  drawable.sort((a, b) => b.depth - a.depth);
  for (const face of drawable) {
    ctx.beginPath();
    face.projected.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = face.fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,14,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Soft shadow blob on the ground below, so height reads at a glance.
  const groundY = terrainHeightAt(plane.x, plane.z);
  const shadow = project(camera, [plane.x + 14, groundY + 3, plane.z + 10]);
  if (shadow && plane.y - groundY < 420) {
    const r = Math.max(8, (camera.focal * 13) / shadow.depth);
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(50,24,10,${0.32 * (1 - (plane.y - groundY) / 460)})`;
    ctx.fill();
  }
}

function drawWater(camera) {
  for (const drop of state.waterParticles) {
    const p = project(camera, [drop.x, drop.y, drop.z]);
    if (!p) continue;
    const r = Math.max(1.6, (camera.focal * 1.5) / p.depth);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(84,199,232,0.6)';
    ctx.fill();
  }
}

// ---------- screens ----------
function drawFlightScene() {
  const camera = makeCamera();
  drawSky(camera);
  drawTerrain(camera);
  drawDustFront(camera);
  drawStrips(camera);
  drawThermals(camera);
  if (state.sortie.type === 'survey') {
    world.rings.forEach((ring, i) => { if (!ring.passed) drawRing(camera, ring, i === state.ringsPassed); });
  } else {
    if (state.camera === 'chase') drawRing(camera, world.rings[1], true);   // lit thermal ring on the mail route
  }
  for (const fire of world.fires) drawFire(camera, fire);
  drawWater(camera);
  if (state.camera === 'chase') drawPlane(camera);
  else {
    // Cockpit: the nose and prop arc over the panel.
    const nose = project(camera, addScaled([plane.x, plane.y, plane.z], planeAxes(plane).forward, 6));
    if (nose) {
      ctx.beginPath();
      ctx.ellipse(nose.x, canvas.height * 0.7, canvas.width * 0.13, canvas.height * 0.08, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#c33d26';
      ctx.fill();
      ctx.strokeStyle = 'rgba(58,51,44,0.22)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(nose.x, canvas.height * 0.64, canvas.height * 0.21, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return camera;
}

function drawMenu() {
  drawFlightScene();
  plate(ctx, 56, 84, 560, 552, 'rgba(36,20,10,0.78)');
  text(ctx, 'THERMAL POST', 336, 158, 58, '#ffe9c4');
  text(ctx, 'canyon mail, water drops & the dust front', 336, 194, 21, '#37c8d8', 'center', 600);
  const lines = [
    '9 sorties · 6 mesa strips · 14 refits',
    'Ride wall thermals to save fuel. Drop water',
    'on brush fires. When dust closes your strip:',
    'DIVERT safe, or PUSH for full points.',
    '',
    'Arrows / drag — pitch & bank    W/S — throttle',
    'SPACE — drop water    C — cockpit / chase',
    '1 / 2 — divert or push    ENTER — fly',
  ];
  lines.forEach((line, i) => text(ctx, line, 92, 248 + i * 33, 22, '#fff7e6', 'left', 600));
  plate(ctx, 140, 548, 392, 56, 'rgba(140,44,18,0.92)');
  text(ctx, 'ENTER — TO THE HANGAR', 336, 585, 26, '#ffe9c4');
}

const hangarRects = [];
function drawHangar() {
  const W = canvas.width, H = canvas.height;
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, '#8a4a2a');
  gradient.addColorStop(1, '#5d2f1a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'THERMAL POST HANGAR', W / 2, 52, 40, '#ffe9c4');
  text(ctx, `SEASON ${state.seasonPoints} PTS · SORTIE ${Math.min(state.sortieIndex + 1, 9)} OF 9 NEXT: ${SORTIES[Math.min(state.sortieIndex, 8)].title}`,
    W / 2, 86, 21, '#37c8d8', 'center', 700);

  // Season map: the river S-curve and the six strips with dust status.
  plate(ctx, 28, 108, 330, 470, 'rgba(36,20,10,0.72)');
  text(ctx, 'CANYON MAP — 6 STRIPS', 193, 140, 21, '#ffb84d');
  ctx.beginPath();
  for (let z = 1250; z >= -3800; z -= 90) {
    const mx = 193 + riverCenterX(z) * 0.105;
    const my = 160 + ((1250 - z) / 5050) * 380;
    if (z === 1250) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.strokeStyle = '#1595a3';
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,247,230,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const strip of MESA_STRIPS) {
    const mx = 193 + strip.x * 0.105;
    const my = 160 + ((1250 - strip.z) / 5050) * 380;
    ctx.beginPath();
    ctx.arc(mx, my, 11, 0, Math.PI * 2);
    ctx.fillStyle = strip.closed ? '#8a7a5f' : '#ffd23e';
    ctx.fill();
    ctx.strokeStyle = '#2b1206';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, strip.name, mx + (strip.x < 0 ? 18 : -18), my + 5, 15,
      strip.closed ? '#c9b896' : '#fff7e6', strip.x < 0 ? 'left' : 'right', 700);
    if (strip.closed) text(ctx, 'DUST-CLOSED', mx + (strip.x < 0 ? 18 : -18), my + 24, 13, '#ff9a7a', strip.x < 0 ? 'left' : 'right', 700);
  }
  const dustY = 160 + ((1250 - weather.dustFrontZ) / 5050) * 380;
  ctx.fillStyle = 'rgba(214,162,102,0.38)';
  ctx.fillRect(40, 150, 306, Math.max(0, Math.min(560, dustY) - 150));
  text(ctx, 'DUST FRONT', 193, Math.max(172, Math.min(566, dustY - 10)), 16, '#ffe0b0');

  // Fourteen refits in two columns.
  hangarRects.length = 0;
  plate(ctx, 378, 108, 560, 470, 'rgba(36,20,10,0.72)');
  text(ctx, '14 REFITS — click to fit', 658, 140, 21, '#ffb84d');
  REFITS.forEach((refit, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 394 + col * 272, y = 156 + row * 59;
    const owned = hasRefit(state, refit.id);
    plate(ctx, x, y, 260, 52, owned ? 'rgba(18,84,94,0.9)' : 'rgba(255,247,230,0.1)');
    text(ctx, refit.name, x + 12, y + 22, 16, owned ? '#37c8d8' : '#fff7e6', 'left', 800);
    text(ctx, owned ? `FITTED · ${refit.effect}` : `${refit.cost} PTS · ${refit.effect}`,
      x + 12, y + 42, 14, owned ? '#bfe6f2' : '#ffd9a0', 'left', 600);
    hangarRects.push({ x, y, w: 260, h: 52, id: refit.id });
  });

  // Season log: all nine sorties.
  plate(ctx, 958, 108, 294, 470, 'rgba(36,20,10,0.72)');
  text(ctx, 'SEASON LOG — 9 SORTIES', 1105, 140, 20, '#ffb84d');
  seasonLog(state, SORTIES).forEach((entry, i) => {
    const y = 172 + i * 45;
    text(ctx, `${entry.n}. ${entry.title.split('—')[0].trim()}`, 974, y, 16, '#fff7e6', 'left', 700);
    text(ctx, `${entry.status} · ${entry.points} pts`, 974, y + 20, 14,
      entry.status === 'NEXT' ? '#ffd23e' : '#c9e8ef', 'left', 600);
  });

  plate(ctx, W / 2 - 430, H - 96, 860, 66, 'rgba(140,44,18,0.92)');
  text(ctx, state.hangarNote, W / 2, H - 68, 21, '#ffe9c4', 'center', 700);
  text(ctx, 'ENTER — FLY THE SORTIE', W / 2, H - 40, 19, '#ffd23e');
}

function drawHudLayer() {
  drawAltitudeSpeedHeading(ctx, canvas.width, plane, state);
  const vector = objectiveVector(state, plane);
  drawSortieBanner(ctx, canvas.width,
    `SORTIE ${state.sortie.n} — ${state.sortie.title}`,
    `${state.objective.label} · ${(vector.distance / 1000).toFixed(1)} km`);
  if (state.camera === 'cockpit') {
    drawCrosswind(ctx, canvas.width, crosswindNow(weather));
    drawLitGaugePanel(ctx, canvas.width, canvas.height, plane, state);
    plate(ctx, canvas.width / 2 - 360, canvas.height * 0.55, 720, 52, 'rgba(36,20,10,0.7)');
    text(ctx, 'FINAL APPROACH — graded: sink · alignment · crosswind',
      canvas.width / 2, canvas.height * 0.55 + 34, 21, '#ffe9c4', 'center', 700);
  } else {
    if (!state.decision) drawObjectiveNeedle(ctx, canvas.width, canvas.height, vector.relative, vector.distance, state.objective.label);
  }
  if (state.decision) {
    drawDivertOrPushCards(ctx, canvas.width, canvas.height, state.decision);
  }
  if (state.message) {
    drawCentreMessage(ctx, canvas.width, canvas.height, state.message, state.messageDetail);
  }
}

// ---------- gameplay ----------
function beginSortie() {
  const { spawn } = startSortie(state, state.sortieIndex);
  plane = createFlightState(spawn);
  state.pointsFactor = 1;
  state.message = '';
  state.screen = 'fly';
  state.camera = 'chase';
  audio.unlock();
}

function finishSortie(headline, detail, points) {
  recordSortie(state, headline, Math.round(points * state.pointsFactor));
  state.message = headline;
  state.messageDetail = `${detail} · +${Math.round(points * state.pointsFactor)} pts — ENTER for the hangar`;
  state.screen = 'result';
  audio.chime();
}

function crashSortie(cause) {
  state.message = 'DOWN IN THE CANYON';
  state.messageDetail = `${cause} — ENTER to refit and retry the sortie`;
  state.screen = 'result';
  state.crashed = true;
  audio.crash();
}

function updateFlight(dt) {
  const controls = input.controls(canvas.width, canvas.height);
  const lift = rideThermalLift(plane, dt);
  state.inThermal = lift > 2;
  updateFlightModel(plane, controls, dt, lift, state.powerFactor);
  // Canyon crosswind pushes the plane sideways, gusts included.
  plane.x += crosswindNow(weather) * dt * 0.55;

  const closed = advanceDustFront(weather, MESA_STRIPS, dt);
  if (closed.length && !state.decisionMade && state.sortie.to) {
    const target = MESA_STRIPS.find((s) => s.id === state.sortie.to);
    if (target && (target.closed || weather.dustFrontZ < target.z + 1500)) {
      state.decision = target.name;
    }
  }
  applyDustDamage(state, weather, plane, dt, hasRefit(state, 'filter'));
  state.fuel -= planFuelBurn(plane, dt, lift, hasRefit(state, 'tank'));
  if (state.fuel <= 0) {
    state.fuel = 0;
    plane.throttle = 0;
    state.message = '';
    if (plane.y - terrainHeightAt(plane.x, plane.z) < 6) crashSortie('Out of fuel — the thermal route was the way home');
  }
  audio.updateEngine(plane.throttle, plane.speed, true);

  // Water particles fall and soak the fire they land on.
  if (state.dropping > 0) {
    state.dropping -= dt;
    for (let i = 0; i < 3; i++) {
      state.waterParticles.push({
        x: plane.x + (Math.random() - 0.5) * 6, y: plane.y - 3, z: plane.z + (Math.random() - 0.5) * 6,
        vy: -6, vx: Math.sin((plane.heading * Math.PI) / 180) * plane.speed * 0.7,
        vz: -Math.cos((plane.heading * Math.PI) / 180) * plane.speed * 0.7,
      });
    }
  }
  state.waterParticles = state.waterParticles.filter((drop) => {
    drop.vy -= 22 * dt;
    drop.x += drop.vx * dt; drop.y += drop.vy * dt; drop.z += drop.vz * dt;
    const ground = terrainHeightAt(drop.x, drop.z);
    if (drop.y <= ground + 4) {
      for (const fire of BRUSH_FIRES) {
        if (Math.hypot(drop.x - fire.x, drop.z - fire.z) < 150) {
          fire.intensity = Math.max(0, fire.intensity - 0.02);
        }
      }
      return false;
    }
    return true;
  });

  // Objectives.
  const sortie = state.sortie;
  if (sortie.type === 'survey') {
    const ring = SURVEY_RINGS[state.ringsPassed];
    if (ring && Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z) < ring.radius + 26) {
      ring.passed = true;
      state.ringsPassed += 1;
      audio.ringPassed();
      if (state.ringsPassed >= sortie.rings) {
        finishSortie('SURVEY COMPLETE', `${sortie.rings} thermal columns mapped`, sortie.points);
        return;
      }
      const next = SURVEY_RINGS[state.ringsPassed];
      state.objective = { x: next.x, z: next.z, label: objectiveLabel(sortie, state) };
    }
  }
  if (sortie.type === 'water' && state.water <= 0) {
    const fire = BRUSH_FIRES.find((f) => f.id === sortie.fire);
    if (fire.intensity <= 0.25 && state.objective.label.includes('BRUSH')) {
      const home = MESA_STRIPS.find((s) => s.id === sortie.to);
      state.objective = { x: home.x, z: home.z, label: `FIRE OUT — land at ${home.name}` };
    }
  }

  // Ground contact: a graded touchdown on a strip, or a readable crash.
  const ground = terrainHeightAt(plane.x, plane.z);
  if (plane.y - 2.8 <= ground) {
    const strip = MESA_STRIPS.find((s) => Math.hypot(plane.x - s.x, plane.z - s.z) < s.length / 2 + 30
      && Math.abs(plane.y - s.alt) < 26);
    if (strip && plane.speed < 46) {
      const graded = gradeTouchdown(plane, strip, crosswindNow(weather));
      audio.touchdown(graded.points > 0);
      const isTarget = sortie.to === strip.id || sortie.type === 'survey';
      if (isTarget && graded.grade !== 'GEAR DAMAGE') {
        const mailBonus = sortie.type === 'mail' && hasRefit(state, 'seats') ? 30 : 0;
        finishSortie(`${graded.grade} TOUCHDOWN — ${strip.name}`,
          `sink ${Math.abs(graded.sink).toFixed(1)} m/s · alignment ${graded.align.toFixed(0)}°`,
          sortie.points + graded.points + mailBonus);
      } else if (graded.grade === 'GEAR DAMAGE') {
        crashSortie(`Gear collapsed at ${strip.name} — sink ${Math.abs(graded.sink).toFixed(1)} m/s was too much`);
      } else {
        finishSortie(`LANDED AT ${strip.name}`, 'Wrong strip for this sortie — half credit', Math.round(sortie.points / 2));
      }
    } else if (plane.speed >= 46) {
      crashSortie('Too fast at the ground — bleed speed with flaps and a slip');
    } else {
      const nearRiver = Math.abs(plane.x - riverCenterX(plane.z)) < 130;
      crashSortie(nearRiver ? 'Ditched in the river — the strips are up on the mesas'
        : 'Struck the canyon wall — climb in a thermal first');
    }
  }
}

function handlePresses() {
  const pressed = input.takePressed();
  if (pressed.size) audio.unlock();
  if (state.screen === 'menu' && (pressed.has('enter') || pressed.has(' '))) {
    state.screen = 'hangar';
  } else if (state.screen === 'hangar') {
    if (pressed.has('enter')) beginSortie();
  } else if (state.screen === 'fly') {
    if (pressed.has('c')) state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    if (pressed.has(' ') && state.water > 0 && state.dropping <= 0) {
      state.water -= hasRefit(state, 'tank2') ? 0.5 : 1;
      state.dropping = 1.6;
      audio.waterDrop();
    }
    if (state.decision && pressed.has('1')) {
      state.hangarNote = decideDivertOrPush(state, 'divert');
    }
    if (state.decision && pressed.has('2')) {
      state.hangarNote = decideDivertOrPush(state, 'push');
    }
    if (pressed.has('h')) state.screen = 'hangar';
  } else if (state.screen === 'result' && pressed.has('enter')) {
    if (!state.crashed && state.sortieIndex < SORTIES.length - 1) state.sortieIndex += 1;
    state.crashed = false;
    state.message = '';
    state.hangarNote = state.sortieIndex >= SORTIES.length - 1 && state.log.length >= 9
      ? `SEASON COMPLETE — ${state.seasonPoints} pts. The canyon keeps the mail moving.`
      : 'Click a refit to fit it. ENTER flies the next sortie.';
    state.screen = 'hangar';
  }
}

canvas.addEventListener('click', (event) => {
  audio.unlock();
  if (state.screen !== 'hangar') return;
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  for (const card of hangarRects) {
    if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) {
      state.hangarNote = applyRefit(state, card.id);
      audio.chime();
    }
  }
});

// ---------- deterministic screenshot presets ----------
function applyShotPreset(name) {
  state.time = 12.5;
  state.seasonPoints = 640;
  state.refitsOwned = new Set(['tank', 'filter', 'lamps']);
  if (name === 'cover') {
    startSortie(state, 3);
    state.screen = 'fly';
    state.camera = 'chase';
    state.fuel = 0.68; state.dustDamage = 0.18; state.engineHeat = 0.58;
    plane = createFlightState({ x: 138, y: 488, z: 262, heading: 20, bank: -13, pitch: 2, speed: 44, throttle: 0.78 });
    plane.propAngle = 0.7;
    weather.dustFrontZ = 1500;
  } else if (name === 'cockpit') {
    startSortie(state, 0);
    state.screen = 'fly';
    state.camera = 'cockpit';
    state.fuel = 0.54; state.dustDamage = 0.12; state.engineHeat = 0.52;
    plane = createFlightState({ x: 758, y: 446, z: 468, heading: 3, bank: -3, pitch: -4, speed: 31, throttle: 0.42 });
    plane.verticalSpeed = -2.4;
    plane.propAngle = 1.9;
    weather.dustFrontZ = 1600;
  } else if (name === 'decision') {
    startSortie(state, 3);
    state.screen = 'fly';
    state.camera = 'chase';
    state.fuel = 0.34; state.dustDamage = 0.46; state.engineHeat = 0.83;
    state.water = 0.5;
    state.dropping = 1.2;
    plane = createFlightState({ x: 105, y: 545, z: 40, heading: 21, bank: 15, pitch: 0, speed: 43, throttle: 0.86 });
    plane.propAngle = 2.6;
    weather.dustFrontZ = -560;
    state.decision = 'COYOTE BENCH';
    // A frozen curtain of water under the belly, mid-drop.
    for (let i = 0; i < 130; i++) {
      const fall = (i % 26) / 26;
      state.waterParticles.push({
        x: plane.x + Math.sin(0.37) * fall * 120 + Math.sin(i * 12.9) * 14 * fall,
        y: plane.y - 4 - fall * fall * 300,
        z: plane.z - Math.cos(0.37) * fall * 120 + Math.cos(i * 7.7) * 12 * fall,
        vy: 0, vx: 0, vz: 0,
      });
    }
  } else if (name === 'hangar') {
    state.screen = 'hangar';
    state.sortieIndex = 4;
    state.seasonPoints = 780;
    state.log = [
      { outcome: 'PERFECT TOUCHDOWN', points: 210 },
      { outcome: 'SURVEY COMPLETE', points: 150 },
      { outcome: 'FIRM TOUCHDOWN', points: 185 },
      { outcome: 'FIRE OUT · PERFECT', points: 270 },
    ];
    MESA_STRIPS[0].closed = true;
    MESA_STRIPS[1].closed = true;
    weather.dustFrontZ = -240;
    state.hangarNote = 'DUST FILTER fitted: dust damage −60%. ENTER flies sortie 5.';
  }
}
if (shotMode) applyShotPreset(shotMode);

// ---------- loop ----------
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotMode) {
    state.time += dt;
    handlePresses();
    if (state.screen === 'fly' && !state.decision) updateFlight(dt);
    else if (state.screen === 'menu') {
      plane.propAngle += dt * 30;
      plane.bank = Math.sin(state.time * 0.4) * 10;
    }
  }
  if (state.screen === 'hangar') drawHangar();
  else if (state.screen === 'menu') drawMenu();
  else {
    drawFlightScene();
    drawHudLayer();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
