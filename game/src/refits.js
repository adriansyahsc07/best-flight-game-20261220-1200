// refits.js — the hangar between sorties: fourteen refits bought with season
// points, each one answering a problem the canyon actually gave you, plus the
// season log that records all nine sorties.

export const REFITS = [
  { id: 'tank', name: 'LONG-RANGE TANK', cost: 140, effect: 'fuel burn −22%', blurb: 'The direct line home, finally affordable.' },
  { id: 'filter', name: 'DUST FILTER', cost: 120, effect: 'dust damage −60%', blurb: 'Push through the front, keep your power.' },
  { id: 'flaps', name: 'STOL FLAPS', cost: 110, effect: 'stall speed −4 m/s', blurb: 'Float onto the short benches.' },
  { id: 'scoop', name: 'RIVER SCOOP', cost: 90, effect: 'refill water on the river', blurb: 'Skim the teal ribbon, drop again.' },
  { id: 'tank2', name: 'BIG DROP TANK', cost: 130, effect: 'water drops ×2', blurb: 'Two loads for a stubborn fire.' },
  { id: 'lamps', name: 'STRIP LAMPS', cost: 70, effect: 'edge lights at every strip', blurb: 'See the bench through the murk.' },
  { id: 'tyres', name: 'ROUGH-FIELD TYRES', cost: 80, effect: 'HARD landings forgiven', blurb: 'Big soft wheels for gravel.' },
  { id: 'beacon', name: 'RADIO BEACON', cost: 60, effect: 'objective arrow + range', blurb: 'The needle always knows.' },
  { id: 'prop', name: 'CLIMB PROP', cost: 150, effect: 'climb power +18%', blurb: 'Out of the canyon, over the wall.' },
  { id: 'oil', name: 'OIL COOLER', cost: 100, effect: 'engine heat −35%', blurb: 'Full throttle without the red line.' },
  { id: 'spar', name: 'SPAR BRACING', cost: 95, effect: 'overspeed limit +8 m/s', blurb: 'Dive for the strip, legally.' },
  { id: 'seats', name: 'MAIL RACKS', cost: 75, effect: 'mail sorties +30 pts', blurb: 'More sacks, more season points.' },
  { id: 'glass', name: 'CLEAR CANOPY', cost: 55, effect: 'thermal columns marked', blurb: 'See the lift before you feel it.' },
  { id: 'paint', name: 'SIGNAL PAINT', cost: 45, effect: 'season style +10/sortie', blurb: 'Red wings over red rock. Morale.' },
];

/** Buy a refit with season points. Returns a message for the hangar footer. */
export function applyRefit(state, refitId) {
  const refit = REFITS.find((r) => r.id === refitId);
  if (!refit) return 'No such refit on the bench.';
  if (state.refitsOwned.has(refitId)) return `${refit.name} is already bolted on.`;
  if (state.seasonPoints < refit.cost) {
    return `${refit.name} costs ${refit.cost} pts — you have ${state.seasonPoints}. Fly another sortie.`;
  }
  state.seasonPoints -= refit.cost;
  state.refitsOwned.add(refitId);
  if (refitId === 'filter') state.dustDamage = Math.max(0, state.dustDamage - 0.5);
  return `${refit.name} fitted: ${refit.effect}.`;
}

export function hasRefit(state, refitId) {
  return state.refitsOwned.has(refitId);
}

/**
 * The season log: one line per sortie, flown or still to come, with the grade
 * or outcome recorded. Drawn in the hangar so the nine-sortie season is visible.
 */
export function seasonLog(state, sorties) {
  return sorties.map((sortie, i) => {
    const done = state.log[i];
    return {
      n: sortie.n,
      title: sortie.title,
      status: done ? done.outcome : i === state.sortieIndex ? 'NEXT' : '—',
      points: done ? done.points : sortie.points,
    };
  });
}

/** Record a finished sortie in the log and bank its points. */
export function recordSortie(state, outcome, points) {
  state.log[state.sortieIndex] = { outcome, points };
  state.seasonPoints += points;
  return state;
}
