(() => {
  "use strict";
  const W = 1000;
  const H = 550;
  const CY = 263;
  const cyan = "#a1edf3";
  const amber = "#ffc079";
  const PI2 = Math.PI * 2;
  const react = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1;
  let seed = 81037;
  function random() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const stars = Array.from({ length: 250 }, () => [random() * W, random() * H, .7 + random() * 1.3, .2 + random() * .62]);
  const dust = Array.from({ length: 47 }, (_, i) => ({
    x: (random() - .5) * 9, y: (random() - .5) * 6, z: i * 65, r: 5 + random() * 18, roll: random() * PI2,
  }));

  function path(ctx, coords, fill, stroke, weight = 1) {
    ctx.beginPath();
    coords.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }

  function circle(ctx, x, y, r, fill, stroke, weight = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, PI2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }

  function text(ctx, value, x, y, color, size = 16, align = "left") {
    ctx.font = "700 " + size + "px Consolas, monospace";
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function sky(ctx, p) {
    const glow = ctx.createRadialGradient(744, 195, 20, 655, 265, 740);
    glow.addColorStop(0, "#313552");
    glow.addColorStop(.47, "#131f36");
    glow.addColorStop(1, "#080e19");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    for (const [x, y, r, alpha] of stars) {
      const dx = p ? p.x * r * 12 * react : 0;
      const dy = p ? p.y * r * 13 * react : 0;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = r > 1.8 ? "#fff0c5" : "#c5dff4";
      ctx.fillRect((x - dx + W) % W, (y + dy + H) % H, r, r * .74);
    }
    ctx.globalAlpha = 1;
  }

  function planet(ctx, x, y, r) {
    const shade = ctx.createRadialGradient(x - r * .46, y - r * .42, 5, x + r * .14, y + r * .12, r * 1.09);
    shade.addColorStop(0, "#72859c");
    shade.addColorStop(.57, "#33435a");
    shade.addColorStop(.90, "#151f34");
    shade.addColorStop(1, "#0a1020");
    circle(ctx, x, y, r, shade, "#7693b3aa", 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.23);
    for (const [i, ratio] of [1.16, 1.25, 1.36, 1.54, 1.58].entries()) {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * ratio, r * .29 * ratio, 0, 0, Math.PI);
      ctx.lineWidth = [2, 4, 8, 3, 1][i];
      ctx.strokeStyle = ["#a5b4d29c", "#b2a1dc62", "#987fbc3f", "#a297ce47", "#d2abc34d"][i];
      ctx.stroke();
    }
    ctx.restore();
  }

  function grid(ctx) {
    for (let x = 43; x < W; x += 42) path(ctx, [[x, 30], [x, H - 35]], null, "#a6cde11f");
    for (let y = 43; y < H; y += 42) path(ctx, [[30, y], [W - 30, y]], null, "#a6cde11f");
  }

  function ship(ctx, x, y, scale, friendly) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const fill = friendly ? "#a5b9c9" : "#827ca0";
    const accent = friendly ? amber : "#ed94ce";
    const shell = [[0, -49], [24, -19], [52, 21], [38, 36], [16, 24], [0, 33], [-16, 24], [-38, 36], [-52, 21], [-24, -19], [0, -49]];
    path(ctx, shell, fill, "#dfecff", 1.1);
    path(ctx, [[0, -48], [19, -12], [14, 24], [0, 33], [-14, 24], [-19, -12]], "#334358");
    path(ctx, [[0, -35], [9, -12], [0, 2], [-9, -12]], "#c5e1eb");
    path(ctx, [[-48, 22], [-24, 11], [-17, 23], [-38, 34]], "#3c4f66");
    path(ctx, [[48, 22], [24, 11], [17, 23], [38, 34]], "#3c4f66");
    for (const dx of [-31, 31]) {
      const jet = ctx.createRadialGradient(dx, 31, 1, dx, 32, 18);
      jet.addColorStop(0, accent);
      jet.addColorStop(1, "#b589f400");
      circle(ctx, dx, 32, 18, jet);
      path(ctx, [[dx - 6, 27], [dx + 6, 27], [dx + 3, 34], [dx - 3, 34]], accent);
    }
    ctx.restore();
  }

  function chart(ctx, state) {
    sky(ctx);
    planet(ctx, 472, 217, 139);
    grid(ctx);
    Blackglass.routes.forEach((route, i) => {
      const chosen = state.index === i;
      const color = chosen ? cyan : "#8895b4a9";
      ctx.setLineDash(chosen ? [] : [8, 11]);
      path(ctx, route.points, null, color, chosen ? 3 : 1.7);
      ctx.setLineDash([]);
      for (const [x, y] of route.points) circle(ctx, x, y, chosen ? 5 : 3, "#131a28", color, 2);
      const [x, y] = route.points[2];
      text(ctx, route.name.toUpperCase(), x, y + (i ? 28 : 30), color, 15, "center");
    });
    circle(ctx, 90, 356, 11, "#202b3d", amber, 3);
    text(ctx, "USS CINDER", 64, 327, amber, 16);
    circle(ctx, 838, 231, 13, "#202b3d", amber, 3);
    path(ctx, [[838, 211], [838, 188], [871, 188]], null, amber, 1.5);
    text(ctx, "BLACKGLASS", 880, 193, amber, 16);
  }

  function project(p, x, y, depth) {
    const scale = 382 / (1 + Math.max(0, depth) / 216);
    return { x: W / 2 + (x - p.x) * scale, y: CY - (y - p.y) * scale * 1.16, scale };
  }

  function reticle(ctx, p) {
    ctx.save();
    ctx.translate(W / 2, CY);
    path(ctx, [[-26, 0], [-9, 0], [-4, 6]], null, amber, 2);
    path(ctx, [[26, 0], [9, 0], [4, 6]], null, amber, 2);
    circle(ctx, 0, 0, 2, amber);
    path(ctx, [[-19, 29], [0, 25], [19, 29]], null, "#ffc07977", 1.5);
    ctx.restore();
    for (const x of [45, W - 45]) {
      for (let i = -4; i <= 4; i++) path(ctx, [[x - 5, CY + i * 21], [x + (i % 2 ? 3 : 11), CY + i * 21]], null, "#c6ebf099", 1);
    }
    text(ctx, Math.round(p.speed) + " m/s", 65, CY + 113, cyan, 21);
    text(ctx, p.flaps ? "FLAPS EXT" : "FLAPS RET", W - 61, CY + 113, p.flaps ? amber : cyan, 19, "right");
  }

  function approach(ctx, state) {
    const p = state.pilot;
    const route = Blackglass.routes[state.index];
    sky(ctx, p);
    planet(ctx, 770 - p.x * 55, 75 + p.y * 44, 137);
    for (const rock of dust) {
      const z = (rock.z - p.z + 3055) % 3055;
      if (z > 980 || (Math.abs(rock.x) < 1.2 && Math.abs(rock.y) < .93)) continue;
      const q = project(p, rock.x, rock.y, z);
      const radius = rock.r * q.scale / 194;
      const shape = Array.from({ length: 7 }, (_, i) => {
        const a = i / 7 * PI2 + rock.roll + state.time * .32 * react;
        const r = radius * (i % 3 === 0 ? .74 : 1);
        return [q.x + Math.cos(a) * r, q.y + Math.sin(a) * r];
      });
      path(ctx, [...shape, shape[0]], "#30374b", "#b2a4bc85");
    }
    route.gates.slice(state.nextGate, state.nextGate + 3).reverse().forEach(([x, y, z], j, upcoming) => {
      const q = project(p, x, y, z - p.z);
      const r = route.radius * q.scale;
      const active = j === upcoming.length - 1;
      circle(ctx, q.x, q.y, r, active ? "#65c9d31c" : null, active ? cyan : "#90acda54", active ? 3 : 1.5);
      if (!active) return;
      circle(ctx, q.x, q.y, 4, cyan);
      for (const a of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
        path(ctx, [[q.x + Math.cos(a) * r, q.y + Math.sin(a) * r], [q.x + Math.cos(a) * (r + 11), q.y + Math.sin(a) * (r + 11)]], null, cyan, 2);
      }
      text(ctx, Math.ceil(z - p.z) + " m", q.x, Math.min(H - 45, q.y + r + 27), cyan, 18, "center");
      const edgeX = Math.max(76, Math.min(W - 76, q.x));
      const edgeY = Math.max(64, Math.min(H - 64, q.y));
      if (edgeX !== q.x || edgeY !== q.y) {
        const angle = Math.atan2(q.y - CY, q.x - W / 2);
        ctx.save();
        ctx.translate(edgeX, edgeY);
        ctx.rotate(angle);
        path(ctx, [[-10, -8], [8, 0], [-10, 8]], null, cyan, 3);
        ctx.restore();
      }
    });
    reticle(ctx, p);
  }

  function tactical(ctx, state, effect) {
    sky(ctx);
    planet(ctx, 807, 99, 150);
    grid(ctx);
    for (const [x, color] of [[273, cyan], [732, "#f5a9d7"]]) {
      circle(ctx, x, 257, 100, "#312b4933", color + "65", 2);
      circle(ctx, x, 257, 116, null, color + "4d");
    }
    ship(ctx, 273, 252, 1.45, true);
    ship(ctx, 732, 252, 1.58, false);
    if (effect && effect.life > 0) {
      ctx.save();
      ctx.globalAlpha = react ? Math.min(1, effect.life * 2) : .8;
      if (effect.outgoing) path(ctx, [[335, 244], [664, 247]], null, cyan, 4);
      if (effect.incoming) path(ctx, [[654, 274], [332, 268]], null, "#f5a9d7", 4);
      if (!effect.outgoing && !effect.incoming) circle(ctx, 273, 257, 76, null, cyan, 3);
      ctx.restore();
    }
    const info = [[273, state.hull / 100, "CINDER SHUTTLE", cyan], [732, state.enemy / Blackglass.routes[state.index].sentry, "RELAY SENTRY", "#f5a9d7"]];
    for (const [x, ratio, label, color] of info) {
      text(ctx, label, x, 407, color, 19, "center");
      ctx.fillStyle = "#333b58";
      ctx.fillRect(x - 83, 421, 166, 4);
      ctx.fillStyle = color;
      ctx.fillRect(x - 83, 421, 166 * ratio, 4);
    }
  }

  function docking(ctx, state) {
    const p = state.pilot;
    sky(ctx, p);
    const q = project(p, 0, 0, p.z);
    const r = q.scale;
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.scale(r, r);
    const checks = Blackglass.dockingStatus(state);
    const bay = Object.values(checks).every(Boolean) ? "#b0f3ca" : amber;
    path(ctx, [[-.97, -.44], [-.58, -.61], [.56, -.61], [.97, -.41], [.98, .37], [.61, .53], [-.67, .57], [-.98, .38], [-.97, -.44]], "#28354b", "#8096ae", .012);
    for (const x of [-.68, -.48, .48, .68]) {
      ctx.fillStyle = "#4b6077";
      ctx.fillRect(x - .048, -.46, .087, .85);
      for (let y = -.32; y < .37; y += .17) ctx.fillRect(x - .09, y, .14, .021);
    }
    ctx.fillStyle = "#07111d";
    ctx.fillRect(-.30, -.31, .60, .62);
    ctx.strokeStyle = bay;
    ctx.lineWidth = .012;
    ctx.strokeRect(-.26, -.255, .52, .51);
    for (const x of [-.26, .26]) {
      for (const y of [-.255, .255]) circle(ctx, x, y, .028, bay);
    }
    path(ctx, [[-.13, .07], [0, -.015], [.13, .07]], null, "#81cbe8b4", .012);
    ctx.restore();
    reticle(ctx, p);
  }

  function render(ctx, state, effect) {
    if (state.phase === "nav") chart(ctx, state);
    if (state.phase === "flight") approach(ctx, state);
    if (state.phase === "tactics") tactical(ctx, state, effect);
    if (state.phase === "dock") docking(ctx, state);
  }
  globalThis.BlackglassView = { render };
})();
