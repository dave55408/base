(() => {
  "use strict";
  const width = 1000;
  const height = 640;
  const TAU = 2 * Math.PI;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const point = ([x, y]) => ({ x, y });
  const circle = ([x, y, r]) => ({ x, y, r });
  const sectors = [
    {
      name: "Lantern Reach", icon: "✦", color: "#92ddba", water: ["#2c6263", "#102d3a"],
      dispatch: "Pip and Bramble are drifting near the headlands. Slow down beside them so they can hop aboard.",
      dock: [120, 500], relay: [840, 178], pairs: 2,
      passengers: [[330, 468, "Pip"], [738, 390, "Bramble"]],
      islands: [[67, 89, 86], [348, 233, 88], [418, 180, 67], [510, 343, 58], [882, 539, 111], [955, 480, 53]],
      rocks: [[607, 200, 21, 23, 20], [810, 296, 18, 15, 26]],
      wisps: [], rings: [[257, 492, 29], [603, 410, 28], [782, 239, 27]],
    },
    {
      name: "Bramble Narrows", icon: "❋", color: "#f7bf85", water: ["#525862", "#232e43"],
      dispatch: "The narrows are full of drifting rocks. A pulse will break nearby debris and push the fragments away.",
      dock: [112, 488], relay: [880, 488], pairs: 3,
      passengers: [[225, 177, "Juniper"], [565, 182, "Tansy"], [768, 418, "Moth"]],
      islands: [[48, 66, 103], [322, 382, 97], [350, 478, 89], [503, 65, 78], [551, 397, 95], [651, 350, 78], [894, 199, 114], [982, 589, 81]],
      rocks: [[259, 279, 23, 18, 28], [702, 190, 26, -23, 15], [648, 534, 19, 17, 19], [859, 358, 17, 22, 13]],
      wisps: [[733, 265, 112, 63]], rings: [[170, 345, 29], [444, 222, 29], [789, 525, 31]],
    },
    {
      name: "The Last Light", icon: "☾", color: "#cfb6f7", water: ["#414c70", "#161e38"],
      dispatch: "Storm wisps follow your wake. Boost past them, or pulse when they get close. Four skylings are counting on you.",
      dock: [130, 499], relay: [886, 143], pairs: 4,
      passengers: [[208, 148, "Clover"], [469, 335, "Kite"], [668, 104, "Wren"], [834, 509, "Sol"]],
      islands: [[53, 223, 97], [380, 112, 104], [338, 207, 62], [349, 506, 105], [438, 542, 71], [608, 343, 94], [687, 398, 80], [860, 296, 87], [983, 503, 87]],
      rocks: [[272, 299, 26, -24, 28], [514, 226, 23, 30, -18], [545, 495, 22, -33, 22], [801, 108, 18, 21, 14], [763, 525, 17, -23, 30]],
      wisps: [[480, 300, 80, 55], [755, 213, 114, 75], [747, 481, 121, 65]],
      rings: [[289, 357, 28], [579, 151, 31], [761, 370, 26], [881, 408, 28]],
    },
  ];

  function newFlight(index) {
    const sector = sectors[index];
    const dock = point(sector.dock);
    return {
      index, sector, dock, relay: point(sector.relay),
      plane: { ...dock, vx: 0, vy: 0, heading: -0.4, hull: 4, charge: 100, immune: 0, cooldown: 0 },
      islands: sector.islands.map(circle),
      passengers: sector.passengers.map(([x, y, name]) => ({ x, y, name, rescued: false })),
      rings: sector.rings.map((ring) => ({ ...circle(ring), collected: false })),
      rocks: sector.rocks.map(([x, y, r, vx, vy], i) => ({ x, y, r, vx, vy, spin: i * 1.3, grace: 0 })),
      wisps: sector.wisps.map(([x, y, rangeX, rangeY], i) => ({ x, y, homeX: x, homeY: y, rangeX, rangeY, phase: i * 2, stun: 0 })),
      time: 0, tuned: false, pulse: 0, streak: 0, points: 0, trail: [{ ...dock }], trailAt: 0,
      relayLatched: false, finished: false,
    };
  }

  function pushOut(entity, obstacle, spacing, bounce) {
    const dx = entity.x - obstacle.x;
    const dy = entity.y - obstacle.y;
    const dist = Math.hypot(dx, dy);
    const edge = obstacle.r + spacing;
    if (dist >= edge) return false;
    const nx = dist ? dx / dist : 1;
    const ny = dist ? dy / dist : 0;
    entity.x = obstacle.x + nx * edge;
    entity.y = obstacle.y + ny * edge;
    const inward = entity.vx * nx + entity.vy * ny;
    if (inward < 0) {
      entity.vx -= (1 + bounce) * inward * nx;
      entity.vy -= (1 + bounce) * inward * ny;
    }
    return true;
  }

  function tick(flight, input, dt) {
    if (flight.finished) return [];
    const events = [];
    const { plane, islands } = flight;
    flight.time += dt;
    plane.immune = Math.max(0, plane.immune - dt);
    plane.cooldown = Math.max(0, plane.cooldown - dt);
    flight.pulse = Math.max(0, flight.pulse - dt);
    const inputLength = Math.hypot(input.x, input.y);
    const boosting = input.boost && !input.brake && inputLength > 0 && plane.charge > 0;
    plane.charge = clamp(plane.charge + (boosting ? -45 : 20) * dt, 0, 100);
    const speedLimit = input.brake ? 73 : boosting ? 390 : 218;
    const blend = 1 - Math.exp(-(input.brake ? 11 : inputLength ? 5 : 3.5) * dt);
    const targetScale = speedLimit / Math.max(1, inputLength);
    plane.vx += (input.x * targetScale - plane.vx) * blend;
    plane.vy += (input.y * targetScale - plane.vy) * blend;
    const speed = Math.hypot(plane.vx, plane.vy);
    if (speed > 12) {
      const nextHeading = Math.atan2(plane.vy, plane.vx);
      const turn = (nextHeading - plane.heading + 3 * Math.PI) % TAU - Math.PI;
      plane.heading = (plane.heading + turn * Math.min(1, 13 * dt) + TAU) % TAU;
    }
    plane.x = clamp(plane.x + plane.vx * dt, 12, width - 12);
    plane.y = clamp(plane.y + plane.vy * dt, 12, height - 12);
    flight.boosting = boosting;

    function damage() {
      if (plane.immune > 0) return;
      plane.hull--;
      plane.immune = 1.45;
      flight.streak = 0;
      events.push({ type: "hit", x: plane.x, y: plane.y });
    }
    for (const island of islands) {
      if (pushOut(plane, island, 10, .4) && speed > 125) damage();
    }

    if (input.pulse && plane.cooldown === 0) {
      plane.cooldown = 1.25;
      flight.pulse = .38;
      events.push({ type: "pulse", x: plane.x, y: plane.y });
      const survivors = [];
      for (const rock of flight.rocks) {
        if (distance(plane, rock) > 125 + rock.r) {
          survivors.push(rock);
          continue;
        }
        events.push({ type: "clear", x: rock.x, y: rock.y });
        flight.points += 20;
        if (rock.r < 22) continue;
        const away = Math.atan2(rock.y - plane.y, rock.x - plane.x);
        for (const angle of [away - .64, away + .64]) {
          survivors.push({ ...rock, r: 9, vx: Math.cos(angle) * 95, vy: Math.sin(angle) * 95, grace: .65 });
        }
      }
      flight.rocks = survivors;
      for (const wisp of flight.wisps) {
        if (distance(plane, wisp) < 150) wisp.stun = 3;
      }
    }

    for (const rock of flight.rocks) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.spin += dt * .65;
      rock.grace = Math.max(0, rock.grace - dt);
      if (rock.x < rock.r || rock.x > width - rock.r) rock.vx *= -1;
      if (rock.y < rock.r || rock.y > height - rock.r) rock.vy *= -1;
      rock.x = clamp(rock.x, rock.r, width - rock.r);
      rock.y = clamp(rock.y, rock.r, height - rock.r);
      for (const island of islands) pushOut(rock, island, rock.r, 1);
      if (!rock.grace && pushOut(plane, rock, 9, .55)) damage();
    }

    for (const wisp of flight.wisps) {
      wisp.stun = Math.max(0, wisp.stun - dt);
      if (wisp.stun) continue;
      const near = distance(plane, wisp) < 170;
      const orbit = flight.time * .92 + wisp.phase;
      const x = near ? plane.x : wisp.homeX + Math.cos(orbit) * wisp.rangeX;
      const y = near ? plane.y : wisp.homeY + Math.sin(orbit * 1.31) * wisp.rangeY;
      const step = Math.min(1, dt * (near ? 94 : 64) / Math.max(1, Math.hypot(x - wisp.x, y - wisp.y)));
      wisp.x += (x - wisp.x) * step;
      wisp.y += (y - wisp.y) * step;
      if (distance(plane, wisp) < 23) damage();
    }

    if (plane.hull <= 0) {
      flight.finished = true;
      events.push({ type: "crash" });
      return events;
    }

    for (const ring of flight.rings) {
      if (ring.collected || distance(plane, ring) > ring.r + 4) continue;
      ring.collected = true;
      flight.points += 80 + 20 * flight.streak++;
      plane.charge = Math.min(100, plane.charge + 34);
      events.push({ type: "ring", ...ring });
    }
    for (const passenger of flight.passengers) {
      if (passenger.rescued || distance(plane, passenger) > 45 || speed > 88) continue;
      passenger.rescued = true;
      flight.points += 200;
      plane.hull = Math.min(4, plane.hull + 1);
      events.push({ type: "rescue", ...passenger });
    }
    if (flight.time >= flight.trailAt && distance(plane, flight.trail.at(-1)) > 3) {
      flight.trail.push({ x: plane.x, y: plane.y });
      flight.trailAt = flight.time + .09;
    }
    if (!input.brake || distance(plane, flight.relay) > 60) flight.relayLatched = false;
    if (!flight.tuned && !flight.relayLatched && input.brake && speed < 88 && distance(plane, flight.relay) < 45) {
      flight.relayLatched = true;
      events.push({ type: "relay" });
    }
    if (flight.tuned && flight.passengers.every((passenger) => passenger.rescued) && input.brake && speed < 88 && distance(plane, flight.dock) < 42) {
      flight.points += 150 + plane.hull * 70;
      flight.finished = true;
      events.push({ type: "land" });
    }
    return events;
  }

  globalThis.Sunward = { sectors, tick, newFlight, width, height, TAU, clamp, distance };
})();
