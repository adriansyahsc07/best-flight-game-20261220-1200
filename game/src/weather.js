// weather.js — the canyon's pressure: a dust front marching north that closes
// strips, dust that chokes the engine, thermals that pay back free altitude,
// and a fuel plan that makes the direct line the expensive line.

import { THERMAL_COLUMNS } from './canyon.js';

export function createWeather() {
  return {
    dustFrontZ: 1750,        // the wall starts south of the first strip, moves north (-z)
    dustSpeed: 7.5,          // m/s of front advance
    crosswind: 4.2,          // m/s across the canyon, gusts on top
    gustPhase: 0,
  };
}

/**
 * March the dust front north and close every strip it has swallowed.
 * Returns the names of strips closed by this step, for the banner.
 */
export function advanceDustFront(weather, strips, dt) {
  weather.dustFrontZ -= weather.dustSpeed * dt;
  weather.gustPhase += dt;
  const newlyClosed = [];
  for (const strip of strips) {
    if (!strip.closed && weather.dustFrontZ < strip.z + 240) {
      strip.closed = true;
      newlyClosed.push(strip.name);
    }
  }
  return newlyClosed;
}

/** True when the plane is inside the dust wall (south of the front line). */
export function insideDust(weather, plane) {
  return plane.z > weather.dustFrontZ - 60;
}

/**
 * Flying in dust clogs the filter and cooks the engine: `dustDamage` and
 * `engineHeat` climb, power falls off. Clean air slowly cools the engine;
 * only a hangar refit clears the filter.
 */
export function applyDustDamage(state, weather, plane, dt, filterRefit = false) {
  if (insideDust(weather, plane) && !plane.onGround) {
    const rate = filterRefit ? 0.006 : 0.016;
    state.dustDamage = Math.min(1, state.dustDamage + rate * dt);
    state.engineHeat = Math.min(1, state.engineHeat + 0.02 * dt);
  } else {
    state.engineHeat = Math.max(0.32 + plane.throttle * 0.3, state.engineHeat - 0.012 * dt);
  }
  state.powerFactor = 1 - state.dustDamage * 0.45 - Math.max(0, state.engineHeat - 0.8) * 0.9;
  return state;
}

/**
 * Thermal lift: inside a column the air itself rises. The core is smooth and
 * strong; the ragged edge buffets a banked wing, so discipline pays.
 */
export function rideThermalLift(plane, dt) {
  let lift = 0;
  let buffet = 0;
  for (const column of THERMAL_COLUMNS) {
    const d = Math.hypot(plane.x - column.x, plane.z - column.z);
    if (d < column.radius && plane.y < 980) {
      const core = 1 - d / column.radius;
      lift = Math.max(lift, column.strength * (0.35 + 0.65 * core));
      if (core < 0.35) buffet = Math.max(buffet, (0.35 - core) * Math.abs(plane.bank) * 0.06);
    }
  }
  if (buffet > 0) plane.bank += Math.sin(plane.propAngle * 5) * buffet * dt * 22;
  return lift;
}

/**
 * Fuel burn for one step. Full throttle and climbing burn hard; riding a
 * thermal at idle throttle is nearly free, which is the whole route-planning
 * game: the straight line home may not be the line that gets you home.
 */
export function planFuelBurn(plane, dt, lift = 0, tankRefit = false) {
  const climbCost = Math.max(0, plane.verticalSpeed) * 0.0016;
  const thermalSaving = lift > 2 ? 0.45 : 1;
  const burn = (0.0016 + plane.throttle * plane.throttle * 0.0075 + climbCost)
    * thermalSaving * dt;
  return tankRefit ? burn * 0.78 : burn;
}

/** Canyon crosswind right now, gusts included, in m/s (positive = from the west). */
export function crosswindNow(weather) {
  return weather.crosswind + Math.sin(weather.gustPhase * 0.7) * 1.8;
}
