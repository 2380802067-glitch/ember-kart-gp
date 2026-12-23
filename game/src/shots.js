// Ember Kart GP — deterministic screenshot scenes. Each scene drives the real simulation with
// the AI at the wheel (the player kart included), so screenshots are honest renders of gameplay:
// mid-race cover action, the starting grid under the gantry, a drift with items flying, and
// the podium after a full race has actually been run to the finish.

import { createRace, startCountdown, stepRace, aiInput, player } from './sim.js';

const DT = 1 / 60;

function run(state, seconds, tweak) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const input = aiInput(state, player(state));
    if (tweak) tweak(state, input, i * DT);
    stepRace(state, input, DT);
    state.events = [];
  }
}

export function makeShot(name, seed = 7) {
  const state = createRace(seed);
  if (name === 'title') {
    state.phase = 'title';
    run(state, 0.1);
    return state;
  }
  startCountdown(state);
  if (name === 'grid') {
    run(state, 1.15); // two red lights lit, karts staged on the grid
    return state;
  }
  if (name === 'cover') {
    run(state, 3.2); // countdown out
    run(state, 15.5, (s, input, t) => {
      // Player grabs and fires items like a human would, for a lively cover.
      const me = player(s);
      if (me.item && t > 5 && Math.floor(t * 2) % 7 === 0) input.item = true;
      if (t > 12.5 && t < 15.4) input.drift = Math.abs(input.steer) > 0.2 ? 1 : input.drift;
    });
    return state;
  }
  if (name === 'action') {
    run(state, 3.2);
    run(state, 47, (s, input, t) => {
      const me = player(s);
      if (me.item && t > 6 && Math.floor(t * 2) % 5 === 0) input.item = true;
      if (t > 43.5) input.drift = 1; // end mid-drift, sparks flying
    });
    return state;
  }
  if (name === 'finish') {
    run(state, 3.2);
    // Run the whole race (capped) until the player crosses the line.
    for (let i = 0; i < 60 * 300 && state.phase !== 'finished'; i++) {
      const input = aiInput(state, player(state));
      if (player(state).item && i % 260 === 0) input.item = true;
      stepRace(state, input, DT);
      state.events = [];
    }
    run(state, 1.2);
    return state;
  }
  throw new Error(`unknown shot ${name}`);
}
