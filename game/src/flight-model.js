// flight-model.js — how the mail plane flies: throttle, pitch, banked turns,
// stall and overspeed. Deliberately forgiving at low speed (it is a STOL plane)
// but honest about energy: climb bleeds speed, dives build it, turns cost both.

export const FLIGHT_LIMITS = {
  stallSpeed: 17,        // m/s, below this the wing lets go
  cruiseSpeed: 42,
  overspeed: 68,         // m/s, airframe starts to complain
  maxThrottle: 1,
  turnRate: 34,          // deg/s at full bank, scaled by speed
};

export function createFlightState(spawn = {}) {
  return {
    x: spawn.x ?? -720, y: spawn.y ?? 430, z: spawn.z ?? 1150,
    heading: spawn.heading ?? 4,     // degrees, 0 = north, clockwise
    pitch: spawn.pitch ?? 0,         // degrees, + nose up
    bank: spawn.bank ?? 0,           // degrees, + right wing down
    speed: spawn.speed ?? 40,        // m/s
    throttle: spawn.throttle ?? 0.72,
    verticalSpeed: 0,
    stalled: false,
    overspeeding: false,
    onGround: false,
    propAngle: 0,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Advance the plane one step. `controls` is {pitch, roll, throttleDelta} in
 * -1..1; `lift` is extra vertical air movement (thermals) in m/s; `powerFactor`
 * shrinks with dust damage and engine heat, so a sick engine climbs worse.
 */
export function updateFlightModel(plane, controls, dt, lift = 0, powerFactor = 1) {
  plane.throttle = clamp(plane.throttle + (controls.throttleDelta ?? 0) * dt * 0.55, 0, 1);

  // Attitude answers at every speed, but a slow wing answers slowly.
  const authority = clamp(plane.speed / FLIGHT_LIMITS.cruiseSpeed, 0.35, 1.25);
  const targetBank = clamp((controls.roll ?? 0) * 52, -58, 58);
  plane.bank = lerp(plane.bank, targetBank, Math.min(1, dt * 3.4 * authority));
  plane.pitch = clamp(plane.pitch + (controls.pitch ?? 0) * dt * 26 * authority, -32, 30);
  if (!controls.pitch) plane.pitch = lerp(plane.pitch, plane.stalled ? -14 : 1.5, dt * 0.7);

  // Banked turn: heading follows bank, tighter when slow, wider when fast.
  const turn = Math.tan((plane.bank * Math.PI) / 180) * FLIGHT_LIMITS.turnRate
    * clamp(38 / Math.max(plane.speed, 12), 0.55, 1.5);
  plane.heading = (plane.heading + turn * dt + 360) % 360;

  // Energy: engine pushes toward a throttle speed, pitch trades speed for height.
  const engineSpeed = (13 + plane.throttle * 52) * (0.55 + 0.45 * powerFactor);
  plane.speed += (engineSpeed - plane.speed) * dt * 0.32;
  plane.speed -= Math.sin((plane.pitch * Math.PI) / 180) * 9.8 * dt * 0.72;
  plane.speed = clamp(plane.speed, 6, 86);

  applyStallAndOverspeed(plane, dt);

  const hdg = (plane.heading * Math.PI) / 180;
  const pit = (plane.pitch * Math.PI) / 180;
  const groundEffect = plane.onGround ? 0 : 1;
  plane.verticalSpeed = Math.sin(pit) * plane.speed * groundEffect + lift
    - (plane.stalled ? 7.5 : 0);
  plane.x += Math.sin(hdg) * Math.cos(pit) * plane.speed * dt;
  plane.z += -Math.cos(hdg) * Math.cos(pit) * plane.speed * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.propAngle = (plane.propAngle + dt * (14 + plane.throttle * 46)) % (Math.PI * 2);
  return plane;
}

/**
 * Stall: under the stall speed with the nose up, lift collapses, the nose drops
 * and the plane mushes down until speed returns. Overspeed: past the red line
 * the airframe shakes (the HUD and audio read `overspeeding`) and drag caps it.
 */
export function applyStallAndOverspeed(plane, dt) {
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < FLIGHT_LIMITS.stallSpeed && !plane.onGround;
  if (plane.stalled) {
    plane.pitch = Math.max(plane.pitch - dt * 30, -16);
    plane.bank += Math.sin(plane.propAngle * 3) * dt * 9;   // wing rock
  } else if (wasStalled) {
    plane.pitch = Math.min(plane.pitch + 6, 4);              // recovery flare
  }
  plane.overspeeding = plane.speed > FLIGHT_LIMITS.overspeed;
  if (plane.overspeeding) plane.speed -= (plane.speed - FLIGHT_LIMITS.overspeed) * dt * 0.8;
  return plane;
}

/** Forward / right / up unit vectors for the plane's current attitude. */
export function planeAxes(plane) {
  const h = (plane.heading * Math.PI) / 180;
  const p = (plane.pitch * Math.PI) / 180;
  const b = (plane.bank * Math.PI) / 180;
  const forward = [Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)];
  const flatRight = [Math.cos(h), 0, Math.sin(h)];
  const flatUp = [   // flatRight x forward = up (northbound: east x north = up)
    flatRight[1] * forward[2] - flatRight[2] * forward[1],
    flatRight[2] * forward[0] - flatRight[0] * forward[2],
    flatRight[0] * forward[1] - flatRight[1] * forward[0],
  ];
  const right = flatRight.map((v, i) => v * Math.cos(b) - flatUp[i] * Math.sin(b));
  const up = flatRight.map((v, i) => v * Math.sin(b) + flatUp[i] * Math.cos(b));
  return { forward, right, up };
}
