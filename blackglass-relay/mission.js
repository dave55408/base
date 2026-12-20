(() => {
  "use strict";
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const routes = [
    {
      name: "Outer Drift", note: "Wide gates · 9 crew signals", crew: 9, radius: .59, drift: .08,
      points: [[90, 356], [227, 419], [420, 401], [643, 339], [838, 231]],
      gates: [[0, 0, 365], [.56, .19, 645], [-.44, .44, 945], [.36, -.34, 1235], [-.19, -.13, 1510]],
      pattern: ["lance", "missile", "charge", "sweep"], sentry: 116,
    },
    {
      name: "Fracture Cut", note: "Tight gates · 12 crew signals", crew: 12, radius: .40, drift: .19,
      points: [[90, 356], [294, 258], [465, 272], [638, 226], [838, 231]],
      gates: [[.23, .15, 315], [-.58, .45, 540], [.72, -.39, 770], [-.65, -.32, 1020], [.52, .55, 1270], [0, 0, 1490]],
      pattern: ["missile", "sweep", "lance", "charge", "missile"], sentry: 128,
    },
  ];
  const attacks = {
    lance: { name: "Focused lance", damage: 29, hint: "Break turn cuts the incoming beam." },
    missile: { name: "Tracking missiles", damage: 34, hint: "Jamming breaks the lock, and engine power helps outrun the missiles." },
    sweep: { name: "Wide sweep", damage: 26, hint: "Hold range to stay outside the sweep." },
    charge: { name: "Shield recharge", damage: 0, hint: "It won’t fire this pass. Use the opening to attack or repair." },
  };
  const dockEnvelope = { slow: 45, fast: 82, lateral: .26, vertical: .22, drift: .29 };

  function makeMission(index = 0) {
    return {
      index, phase: "nav", time: 0, hull: 100, crew: 12, attempted: 0,
      gates: 0, missed: 0, turns: 0, dockAttempts: 0, score: 0,
    };
  }

  function beginFlight(state) {
    const route = routes[state.index];
    Object.assign(state, {
      phase: "flight", crew: route.crew, nextGate: 0,
      pilot: { x: 0, y: 0, vx: 0, vy: 0, throttle: 49, speed: 119, flaps: false, z: 0 },
    });
  }

  function fail(state, reason) {
    state.phase = "result";
    state.success = false;
    state.reason = reason;
    return { type: "failure", reason };
  }

  function startTactics(state) {
    state.phase = "tactics";
    state.enemy = routes[state.index].sentry;
    state.jam = 0;
  }

  function attackFor(state) {
    const pattern = routes[state.index].pattern;
    return attacks[pattern[state.turns % pattern.length]];
  }

  function exchange(state, orders) {
    const profile = routes[state.index];
    const attack = attackFor(state);
    const { power, maneuver, action } = orders;
    const base = { close: 26, bank: 16, hold: 21 }[maneuver];
    const outgoing = action === "pulse" ? base + (power === "weapons" ? 16 : power === "drive" ? 4 : 0) + (state.jam ? 10 : 0) - (attack === attacks.charge ? 6 : 0) : 0;
    let incoming = attack.damage;
    if (attack === attacks.lance && maneuver === "bank") incoming -= 17;
    if (attack === attacks.sweep && maneuver === "hold") incoming -= 15;
    if (attack === attacks.missile && power === "drive") incoming -= 15;
    if (power === "shields") incoming -= 13;
    if (action === "jam") incoming -= attack === attacks.missile ? 25 : 6;
    if (attack.damage && maneuver === "close") incoming += 5;
    if (outgoing >= state.enemy) incoming = 0;
    const recovered = action === "repair" ? Math.min(100 - state.hull, power === "shields" ? 29 : 17) : 0;
    const crewLoss = outgoing < state.enemy && state.turns >= (profile.crew === 9 ? 3 : 4) ? Math.min(state.crew, 2) : 0;
    return { outgoing, incoming: Math.max(0, incoming), recovered, crewLoss, attack };
  }

  function startDock(state) {
    state.phase = "dock";
    state.pilot = { x: .38, y: -.29, vx: 0, vy: 0, throttle: 45, speed: 111, flaps: false, z: 650 };
  }

  function commit(state, orders) {
    if (state.phase !== "tactics") return null;
    const pass = exchange(state, orders);
    state.turns++;
    state.enemy = Math.max(0, state.enemy - pass.outgoing);
    state.hull = clamp(state.hull + pass.recovered - pass.incoming, 0, 100);
    state.crew -= pass.crewLoss;
    state.jam = orders.action === "jam" ? 1 : 0;
    if (!state.hull || !state.crew) return { ...fail(state, !state.hull ? "The shuttle lost hull integrity in the exchange." : "The relay ran out of life support during the duel."), pass };
    if (!state.enemy) {
      startDock(state);
      return { type: "dock", pass };
    }
    return { type: "pass", pass };
  }

  function dockingStatus(state) {
    const p = state.pilot;
    return {
      config: p.flaps,
      speed: p.speed >= dockEnvelope.slow && p.speed <= dockEnvelope.fast,
      alignment: Math.abs(p.x) <= dockEnvelope.lateral && Math.abs(p.y) <= dockEnvelope.vertical,
      settled: Math.hypot(p.vx, p.vy) <= dockEnvelope.drift,
    };
  }

  function goAround(state, automatic) {
    if (state.phase !== "dock") return null;
    state.dockAttempts++;
    state.crew = Math.max(0, state.crew - (automatic ? 2 : 1));
    if (automatic) state.hull = Math.max(0, state.hull - 12);
    if (!state.crew || !state.hull) {
      return fail(state, !state.crew ? "The station ran out of life support during the docking attempts." : "The shuttle could no longer survive another approach.");
    }
    const p = state.pilot;
    p.x = clamp(p.x * .6, -.6, .6);
    p.y = clamp(p.y * .6, -.6, .6);
    p.vx = p.vy = 0;
    p.z = 620;
    return { type: "waveoff", automatic };
  }

  function fly(state, controls, dt) {
    if (state.phase !== "flight" && state.phase !== "dock") return [];
    const docking = state.phase === "dock";
    const p = state.pilot;
    const route = routes[state.index];
    state.time += dt;
    p.throttle = clamp(p.throttle + controls.throttle * dt * 43, 0, 100);
    const speedTarget = Math.max(24, 30 + 1.83 * p.throttle - (p.flaps ? 22 : 0));
    p.speed += (speedTarget - p.speed) * (1 - Math.exp(-dt * (p.flaps ? 2.2 : 1.45)));
    const authority = p.flaps ? .94 : 1.4;
    const gust = docking ? .058 : route.drift;
    const drag = 1 - Math.exp(-dt * (p.flaps ? 8 : 5));
    p.vx += (controls.x * authority + gust * Math.sin(state.time * 2.3) - p.vx) * drag;
    p.vy += (controls.y * authority + gust * .62 * Math.cos(state.time * 1.8) - p.vy) * drag;
    p.x = clamp(p.x + p.vx * dt, -1.8, 1.8);
    p.y = clamp(p.y + p.vy * dt, -1.4, 1.4);
    p.z += p.speed * dt * (docking ? -1 : 1);
    const events = [];

    if (docking && p.z <= 0) {
      const checks = dockingStatus(state);
      if (!Object.values(checks).every(Boolean)) {
        const event = goAround(state, true);
        return [{ ...event, checks }];
      }
      state.phase = "result";
      state.success = true;
      state.score = Math.max(0, state.crew * 100 + state.hull * 5 + state.gates * 95 - state.turns * 26 - state.dockAttempts * 80);
      return [{ type: "success" }];
    }
    if (docking) return events;

    while (route.gates[state.nextGate] && p.z >= route.gates[state.nextGate][2]) {
      const [x, y] = route.gates[state.nextGate++];
      const error = Math.hypot(p.x - x, (p.y - y) * 1.16);
      if (error <= route.radius) {
        state.gates++;
        events.push({ type: "gate", clean: error <= route.radius * .35 });
      } else {
        state.missed++;
        state.hull = Math.max(0, state.hull - 13);
        events.push({ type: "miss" });
      }
    }
    if (!state.hull) return [...events, fail(state, "Debris strikes breached the shuttle before it reached the relay.")];
    if (state.nextGate === route.gates.length) {
      startTactics(state);
      events.push({ type: "tactics" });
    }
    return events;
  }

  const engine = { routes, attacks, dockEnvelope, makeMission, beginFlight, attackFor, exchange, commit, dockingStatus, goAround, fly };
  if (typeof module === "object" && module.exports) module.exports = engine;
  else globalThis.Blackglass = engine;
})();
