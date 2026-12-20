// hud.js — the big readable overlay: ALT / SPD / HDG across the top (sized to
// survive shrinking to 768x480), the sortie banner, fuel and damage readouts,
// the objective needle, and the divert-or-push decision cards.

const INK = '#fff7e6';
const SHADOW = 'rgba(43,18,6,0.72)';
const AMBER = '#ffb84d';
const RED = '#ff5a47';
const TEAL = '#37c8d8';

function plate(ctx, x, y, w, h, fill = 'rgba(36,20,10,0.66)') {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = INK, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = SHADOW;
  ctx.fillText(value, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

/**
 * ALT / SPD / HDG in three fat plates. This is criterion 1 in text form, so it
 * is deliberately oversized: still legible on a contact sheet.
 */
export function drawAltitudeSpeedHeading(ctx, width, plane, state) {
  const feet = Math.round(Math.max(0, plane.y * 3.281));
  const knots = Math.round(plane.speed * 1.944);
  const heading = String(Math.round(plane.heading) % 360).padStart(3, '0');
  const cells = [
    ['ALT', `${feet.toLocaleString('en-US')} FT`],
    ['SPD', `${knots} KT`],
    ['HDG', `${heading}°`],
  ];
  const w = 218, h = 78, gap = 14;
  const x0 = width / 2 - (w * 3 + gap * 2) / 2;
  cells.forEach(([label, value], i) => {
    const x = x0 + i * (w + gap);
    plate(ctx, x, 16, w, h);
    text(ctx, label, x + 52, 48, 21, AMBER, 'center', 800);
    text(ctx, value, x + w / 2 + 22, 74, 40, INK);
  });

  // Fuel + dust + heat mini-panel, top-left; season points top-right.
  plate(ctx, 16, 16, 252, 104);
  text(ctx, 'FUEL', 34, 44, 19, AMBER, 'left');
  ctx.fillStyle = 'rgba(255,247,230,0.22)';
  ctx.fillRect(102, 28, 148, 18);
  ctx.fillStyle = state.fuel < 0.22 ? RED : TEAL;
  ctx.fillRect(102, 28, 148 * Math.max(0, Math.min(1, state.fuel)), 18);
  text(ctx, `${Math.round(state.fuel * 100)}%`, 176, 44, 19, INK);
  text(ctx, 'DUST', 34, 76, 19, AMBER, 'left');
  ctx.fillStyle = 'rgba(255,247,230,0.22)';
  ctx.fillRect(102, 60, 148, 18);
  ctx.fillStyle = state.dustDamage > 0.5 ? RED : AMBER;
  ctx.fillRect(102, 60, 148 * state.dustDamage, 18);
  text(ctx, 'HEAT', 34, 108, 19, AMBER, 'left');
  ctx.fillStyle = 'rgba(255,247,230,0.22)';
  ctx.fillRect(102, 92, 148, 18);
  ctx.fillStyle = state.engineHeat > 0.8 ? RED : '#ff9a3d';
  ctx.fillRect(102, 92, 148 * state.engineHeat, 18);

  plate(ctx, width - 268, 16, 252, 62);
  text(ctx, `SEASON ${state.seasonPoints} PTS`, width - 142, 46, 24, INK);
  text(ctx, `SORTIE ${state.sortie.n} OF 9`, width - 142, 70, 17, AMBER);

  if (plane.stalled) text(ctx, 'STALL — nose down, add power', width / 2, 138, 30, RED);
  else if (plane.overspeeding) text(ctx, 'OVERSPEED — ease the dive', width / 2, 138, 30, RED);
  else if (state.inThermal) text(ctx, 'THERMAL LIFT — free altitude, idle throttle', width / 2, 138, 26, TEAL);
}

/** The sortie banner under the HUD plates. */
export function drawSortieBanner(ctx, width, title, objectiveText) {
  plate(ctx, width / 2 - 430, 106, 860, 58, 'rgba(122,42,18,0.78)');
  text(ctx, title, width / 2, 132, 27, '#ffe9c4');
  text(ctx, objectiveText, width / 2, 156, 19, TEAL, 'center', 700);
}

/** Objective needle + range, bottom-centre above the panel. */
export function drawObjectiveNeedle(ctx, width, height, relativeDeg, distanceM, label) {
  const cx = width / 2, cy = height - 46;
  plate(ctx, cx - 250, cy - 30, 500, 58);
  const a = (relativeDeg * Math.PI) / 180 - Math.PI / 2;
  ctx.save();
  ctx.translate(cx - 205, cy);
  ctx.rotate(a + Math.PI / 2);
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.lineTo(11, 13);
  ctx.lineTo(0, 6);
  ctx.lineTo(-11, 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, `${label} · ${(distanceM / 1000).toFixed(1)} km`, cx + 22, cy + 8, 23, INK);
}

/** Crosswind readout for the final approach, with a drift arrow. */
export function drawCrosswind(ctx, width, crosswind) {
  const x = width - 268;
  plate(ctx, x, 176, 252, 56);
  const dir = crosswind >= 0 ? '→' : '←';
  text(ctx, `CROSSWIND ${dir} ${Math.abs(crosswind).toFixed(1)} m/s`, x + 126, 212, 22,
    Math.abs(crosswind) > 6 ? RED : INK);
}

/** The divert-or-push decision: two big readable cards, keys 1 and 2. */
export function drawDivertOrPushCards(ctx, width, height, stripName) {
  plate(ctx, width / 2 - 470, height * 0.5, 940, 84, 'rgba(122,42,18,0.88)');
  text(ctx, 'DUST FRONT CLOSING THE STRIP — DIVERT or PUSH?', width / 2, height * 0.5 + 38, 33, '#ffe9c4');
  text(ctx, `${stripName} is going under the dust. Decide now, pilot.`, width / 2, height * 0.5 + 68, 21, INK, 'center', 600);
  const cardY = height * 0.5 + 100;
  plate(ctx, width / 2 - 452, cardY, 432, 118, 'rgba(18,84,94,0.88)');
  text(ctx, '[1] DIVERT', width / 2 - 236, cardY + 44, 34, TEAL);
  text(ctx, 'land safe, half points', width / 2 - 236, cardY + 78, 22, INK, 'center', 600);
  text(ctx, 'engine stays clean', width / 2 - 236, cardY + 104, 19, '#bfe6f2', 'center', 600);
  plate(ctx, width / 2 + 20, cardY, 432, 118, 'rgba(140,44,18,0.9)');
  text(ctx, '[2] PUSH', width / 2 + 236, cardY + 44, 34, AMBER);
  text(ctx, 'thread the front, full points', width / 2 + 236, cardY + 78, 22, INK, 'center', 600);
  text(ctx, 'dust chokes the engine', width / 2 + 236, cardY + 104, 19, '#ffd9b0', 'center', 600);
}

/** Big centre message: touchdown grade, crash cause, sortie result. */
export function drawCentreMessage(ctx, width, height, headline, detail, color = INK) {
  plate(ctx, width / 2 - 420, height * 0.36, 840, 132, 'rgba(36,20,10,0.8)');
  text(ctx, headline, width / 2, height * 0.36 + 58, 46, color);
  text(ctx, detail, width / 2, height * 0.36 + 100, 23, INK, 'center', 600);
}

export { plate, text };
