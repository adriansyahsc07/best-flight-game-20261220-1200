// aircraft.js — the STOL mail plane as built geometry: tapered fuselage, high
// wing on struts, spinning prop, big tundra wheels, tail feathers, lit windows
// and a mail sack in the open door. Polygons in local space (x right, y up,
// z toward the tail), transformed and projected by the renderer each frame.

const CREAM = '#f4e3c2';
const RED = '#c33d26';
const RED_DARK = '#9c2d1b';
const TEAL = '#177e8c';
const DARK = '#2b2622';
const GLASS = '#bfe6f2';
const TYRE = '#26221f';

/** A tapered box segment between two stations along the fuselage. */
function hullSegment(z0, w0, h0, y0, z1, w1, h1, y1, color) {
  const a = [[-w0, y0 - h0, z0], [w0, y0 - h0, z0], [w0, y0 + h0, z0], [-w0, y0 + h0, z0]];
  const b = [[-w1, y1 - h1, z1], [w1, y1 - h1, z1], [w1, y1 + h1, z1], [-w1, y1 + h1, z1]];
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    faces.push({ pts: [a[i], a[j], b[j], b[i]], color, shade: [0.72, 1.05, 1.18, 0.88][i] });
  }
  return faces;
}

/** A flat slab (wing, tailplane, fin) with thickness, from four top corners. */
function slab(corners, thickness, color) {
  const top = corners;
  const bottom = corners.map(([x, y, z]) => [x, y - thickness, z]);
  const faces = [
    { pts: top, color, shade: 1.16 },
    { pts: [...bottom].reverse(), color, shade: 0.66 },
  ];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    faces.push({ pts: [top[i], top[j], bottom[j], bottom[i]], color, shade: 0.85 });
  }
  return faces;
}

function strut(from, to, color = DARK) {
  const w = 0.07;
  return [{
    pts: [
      [from[0] - w, from[1], from[2]], [from[0] + w, from[1], from[2]],
      [to[0] + w, to[1], to[2]], [to[0] - w, to[1], to[2]],
    ],
    color, shade: 0.8,
  }];
}

/**
 * Build the whole mail plane. `propAngle` spins the two-blade prop inside its
 * translucent disc; `waterDoorOpen` swings the drop doors under the belly.
 * Wingspan 15 m, length 11 m — drawn big in the chase view on purpose.
 */
export function buildStolMailPlane(propAngle = 0, waterDoorOpen = false) {
  const faces = [];
  // Fuselage: engine cowling, cabin, tapering tail cone.
  faces.push(...hullSegment(-5.4, 0.72, 0.78, 0.1, -3.4, 0.95, 1.0, 0.18, RED));
  faces.push(...hullSegment(-3.4, 0.95, 1.0, 0.18, 0.6, 1.02, 1.08, 0.22, CREAM));
  faces.push(...hullSegment(0.6, 1.02, 1.08, 0.22, 3.6, 0.55, 0.72, 0.55, CREAM));
  faces.push(...hullSegment(3.6, 0.55, 0.72, 0.55, 5.6, 0.16, 0.34, 0.85, RED));
  // Teal cheatline along the cabin.
  faces.push(...hullSegment(-3.38, 0.97, 0.16, -0.28, 0.58, 1.04, 0.16, -0.24, TEAL));

  // High wing with red tips, slight dihedral, on V-struts.
  const wingY = 1.55;
  faces.push(...slab([[-7.5, wingY + 0.55, -1.9], [-1.0, wingY, -2.15], [-1.0, wingY, 0.15], [-7.5, wingY + 0.55, 0.0]], 0.16, CREAM));
  faces.push(...slab([[1.0, wingY, -2.15], [7.5, wingY + 0.55, -1.9], [7.5, wingY + 0.55, 0.0], [1.0, wingY, 0.15]], 0.16, CREAM));
  faces.push(...slab([[-7.5, wingY + 0.55, -1.9], [-5.9, wingY + 0.42, -1.96], [-5.9, wingY + 0.42, -0.02], [-7.5, wingY + 0.55, 0.0]], 0.17, RED));
  faces.push(...slab([[5.9, wingY + 0.42, -1.96], [7.5, wingY + 0.55, -1.9], [7.5, wingY + 0.55, 0.0], [5.9, wingY + 0.42, -0.02]], 0.17, RED));
  faces.push(...slab([[-1.05, wingY + 0.02, -2.15], [1.05, wingY + 0.02, -2.15], [1.05, wingY + 0.02, 0.15], [-1.05, wingY + 0.02, 0.15]], 0.16, RED_DARK));
  for (const side of [-1, 1]) {
    faces.push(...strut([side * 0.85, -0.75, -1.5], [side * 3.4, wingY + 0.18, -1.75]));
    faces.push(...strut([side * 0.85, -0.75, -0.2], [side * 3.4, wingY + 0.18, -0.35]));
  }

  // Tail: fin with rudder stripe, tailplane with red tips.
  faces.push(...slab([[-0.09, 0.9, 3.9], [0.09, 0.9, 3.9], [0.09, 2.85, 5.35], [-0.09, 2.85, 5.35]], 0.0, RED));
  faces.push(...slab([[-2.9, 1.05, 4.55], [2.9, 1.05, 4.55], [2.9, 1.05, 5.75], [-2.9, 1.05, 5.75]], 0.13, CREAM));
  faces.push(...slab([[-2.9, 1.06, 4.55], [-2.15, 1.06, 4.55], [-2.15, 1.06, 5.75], [-2.9, 1.06, 5.75]], 0.14, RED));
  faces.push(...slab([[2.15, 1.06, 4.55], [2.9, 1.06, 4.55], [2.9, 1.06, 5.75], [2.15, 1.06, 5.75]], 0.14, RED));

  // Windows: windshield and cabin glass, lit pale against the cream hull.
  faces.push({ pts: [[-0.8, 0.55, -3.42], [0.8, 0.55, -3.42], [0.72, 1.28, -2.7], [-0.72, 1.28, -2.7]], color: GLASS, shade: 1.1 });
  for (const side of [-1, 1]) {
    faces.push({
      pts: [[side * 1.04, 0.42, -2.5], [side * 1.04, 0.42, -1.2], [side * 1.04, 1.12, -1.2], [side * 1.04, 1.12, -2.5]],
      color: GLASS, shade: 1.02,
    });
    faces.push({
      pts: [[side * 1.04, 0.42, -0.9], [side * 1.0, 0.42, 0.3], [side * 1.0, 1.08, 0.3], [side * 1.04, 1.12, -0.9]],
      color: '#8a6b45', shade: 0.95,   // open door, mail sacks inside
    });
  }

  // Big tundra wheels on spring legs, plus a tail wheel: the STOL stance.
  for (const side of [-1, 1]) {
    faces.push(...strut([side * 0.8, -0.8, -2.2], [side * 1.55, -2.05, -2.0], RED_DARK));
    faces.push(...strut([side * 0.8, -0.8, -0.9], [side * 1.55, -2.05, -2.0], RED_DARK));
    const wheel = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      wheel.push([side * 1.55, -2.05 + Math.sin(a) * 0.78, -2.0 + Math.cos(a) * 0.78]);
    }
    faces.push({ pts: wheel, color: TYRE, shade: 0.9 });
    const hub = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      hub.push([side * 1.72, -2.05 + Math.sin(a) * 0.34, -2.0 + Math.cos(a) * 0.34]);
    }
    faces.push({ pts: hub, color: '#e8dcc0', shade: 1.05 });
  }
  faces.push(...strut([0, 0.45, 5.2], [0, -0.35, 5.55], RED_DARK));

  // Belly drop tank; doors swing open for the water drop.
  faces.push(...hullSegment(-2.4, 0.62, 0.42, -1.15, 0.8, 0.62, 0.42, -1.15, TEAL));
  if (waterDoorOpen) {
    for (const side of [-1, 1]) {
      faces.push({
        pts: [[side * 0.6, -1.5, -1.9], [side * 1.35, -2.15, -1.9], [side * 1.35, -2.15, 0.2], [side * 0.6, -1.5, 0.2]],
        color: '#0f5d68', shade: 0.9,
      });
    }
  }

  // Propeller: translucent disc plus two blades at the current angle, red tips.
  const disc = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    disc.push([Math.cos(a) * 2.05, 0.12 + Math.sin(a) * 2.05, -5.62]);
  }
  faces.push({ pts: disc, color: '#3a332c', shade: 1, alpha: 0.28 });
  for (const flip of [0, Math.PI]) {
    const a = propAngle + flip;
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy * 0.17, py = dx * 0.17;
    faces.push({
      pts: [
        [px, 0.12 + py, -5.68], [dx * 2.0 + px * 0.5, 0.12 + dy * 2.0 + py * 0.5, -5.68],
        [dx * 2.0 - px * 0.5, 0.12 + dy * 2.0 - py * 0.5, -5.68], [-px, 0.12 - py, -5.68],
      ],
      color: DARK, shade: 1,
    });
    faces.push({
      pts: [
        [dx * 1.62 + px * 0.6, 0.12 + dy * 1.62 + py * 0.6, -5.7],
        [dx * 2.0 + px * 0.5, 0.12 + dy * 2.0 + py * 0.5, -5.7],
        [dx * 2.0 - px * 0.5, 0.12 + dy * 2.0 - py * 0.5, -5.7],
        [dx * 1.62 - px * 0.6, 0.12 + dy * 1.62 - py * 0.6, -5.7],
      ],
      color: '#f2c14e', shade: 1.1,
    });
  }
  faces.push({ pts: [[-0.3, -0.18, -5.75], [0.3, -0.18, -5.75], [0.3, 0.42, -5.75], [-0.3, 0.42, -5.75]], color: RED, shade: 1.1 });

  // Navigation lights: red left, green right, white tail — lit, always.
  faces.push({ pts: [[-7.55, wingY + 0.62, -1.0], [-7.25, wingY + 0.62, -1.0], [-7.4, wingY + 0.9, -1.0]], color: '#ff4b3e', shade: 1.3 });
  faces.push({ pts: [[7.25, wingY + 0.62, -1.0], [7.55, wingY + 0.62, -1.0], [7.4, wingY + 0.9, -1.0]], color: '#3eff7a', shade: 1.3 });
  return faces;
}
