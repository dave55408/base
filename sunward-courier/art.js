(() => {
  "use strict";
  const { width, height, TAU } = Sunward;
  const backdrop = document.createElement("canvas");
  backdrop.width = width;
  backdrop.height = height;
  let paintedSector = -1;

  function disc(ctx, x, y, radius, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  function line(ctx, points, color, weight = 1, closed = false) {
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    if (closed) ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  function shape(ctx, coords, fill) {
    ctx.beginPath();
    coords.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function randomizer(seed) {
    return () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function paintBackdrop(flight) {
    if (paintedSector === flight.index) return;
    paintedSector = flight.index;
    const ctx = backdrop.getContext("2d");
    const rand = randomizer(51 + flight.index);
    const sea = ctx.createRadialGradient(695, 210, 20, 565, 330, 690);
    sea.addColorStop(0, flight.sector.water[0]);
    sea.addColorStop(1, flight.sector.water[1]);
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 330; i++) {
      const x = rand() * width;
      const y = rand() * height;
      ctx.globalAlpha = .08 + rand() * .26;
      ctx.strokeStyle = i % 7 ? "#a4d1d3" : "#ffdcab";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 8, y - 2, x + 12 + rand() * 23, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let x = 40; x < width; x += 80) {
      for (let y = 40; y < height; y += 80) disc(ctx, x, y, 1.4, "#c0e4e445");
    }
    for (const island of flight.islands) {
      const { x, y, r } = island;
      const offsets = Array.from({ length: 26 }, () => .94 + rand() * .13);
      const outline = (scale, dx = 0, dy = 0) => offsets.map((n, i) => {
        const a = i / offsets.length * TAU;
        return [x + dx + Math.cos(a) * r * scale * n, y + dy + Math.sin(a) * r * scale * n];
      });
      shape(ctx, outline(1.19, 8, 13), "#0f243b5c");
      shape(ctx, outline(1.06, 3, 6), "#a3d3c958");
      shape(ctx, outline(1, 3, 6), "#253e40");
      shape(ctx, outline(.91), flight.index === 2 ? "#56677a" : "#627d65");
      shape(ctx, outline(.81, -3, -5), flight.index === 2 ? "#40566a" : "#456650");
      for (const scale of [.73, .59, .44]) {
        line(ctx, outline(scale, -4, -6).map(([x, y]) => ({ x, y })), "#dbefbc2d", 1.2, true);
      }
      for (let i = 0; i < Math.floor(r / 3); i++) {
        const a = rand() * TAU;
        const offset = Math.sqrt(rand()) * r * .75;
        const px = x + Math.cos(a) * offset;
        const py = y + Math.sin(a) * offset;
        const size = 4 + rand() * 9;
        shape(ctx, [[px + 1, py - size], [px - size * .5, py + 4], [px + size * .6, py + 4]], "#203a3c");
        shape(ctx, [[px, py - size], [px - size * .46, py + 2], [px + 1, py]], "#85a694");
        if (i % 5 === 0) disc(ctx, px + 5, py + 6, 1.5, "#eed19b");
      }
    }
    ctx.strokeStyle = "#b8d2cb44";
    ctx.lineWidth = 1;
    ctx.strokeRect(8.5, 8.5, width - 17, height - 17);
  }

  function label(ctx, text, x, y, color) {
    ctx.font = "bold 16px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width;
    ctx.fillStyle = "#0e2634ee";
    ctx.beginPath();
    ctx.roundRect(x - w / 2 - 6, y - 10, w + 12, 20, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 1);
  }

  function beacon(ctx, marker, time, color) {
    const wave = (time * .58) % 1;
    disc(ctx, marker.x, marker.y, 31, "#0d263581");
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = (1 - wave) * .65;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, 24 + wave * 19, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function skyling(ctx, passenger, time) {
    const bob = Math.sin(time * 4 + passenger.x) * 3;
    beacon(ctx, passenger, time + passenger.x / 17, "#ffcf85");
    ctx.save();
    ctx.translate(passenger.x, passenger.y + bob);
    shape(ctx, [[-3, 3], [-11, -9], [-23, -17], [-20, -4], [-10, 7], [0, 7], [10, 7], [20, -4], [23, -17], [11, -9], [3, 3]], "#ffc88a");
    shape(ctx, [[-11, -7], [-19, -13], [-16, -3], [-4, 4]], "#ffecc6");
    shape(ctx, [[11, -7], [19, -13], [16, -3], [4, 4]], "#ffecc6");
    disc(ctx, 0, -2, 8.5, "#ffefc9");
    disc(ctx, -3, -3, 1.5, "#253646");
    disc(ctx, 3, -3, 1.5, "#253646");
    shape(ctx, [[-2, 0], [2, 0], [0, 4]], "#ad5546");
    ctx.restore();
    label(ctx, passenger.name, passenger.x, passenger.y + 29, "#ffdfa2");
  }

  function planeArt(ctx, plane, time, boosting) {
    ctx.save();
    ctx.translate(plane.x, plane.y);
    ctx.rotate(plane.heading);
    if (boosting) {
      const flame = 35 + Math.sin(time * 54) * 5;
      shape(ctx, [[-12, -5], [-flame, 0], [-12, 5]], "#ffc57a");
      shape(ctx, [[-13, -3], [-flame + 9, 0], [-13, 3]], "#fff4cf");
    }
    shape(ctx, [[-12, -4], [-6, -20], [3, -21], [9, -5], [22, 0], [9, 5], [3, 21], [-6, 20], [-12, 4], [-22, 8], [-21, -8]], "#061b2aaa");
    shape(ctx, [[-11, -4], [-4, -21], [4, -23], [8, -18], [11, 0], [8, 18], [4, 23], [-4, 21], [-11, 4]], "#fff0cc");
    shape(ctx, [[1, -22], [4, -23], [8, -18], [8, -15], [-6, -15], [-4, -21]], "#ec806b");
    shape(ctx, [[1, 22], [4, 23], [8, 18], [8, 15], [-6, 15], [-4, 21]], "#ec806b");
    shape(ctx, [[-21, -8], [-13, -6], [-10, -3], [10, -5], [23, 0], [10, 5], [-10, 3], [-13, 6], [-21, 8], [-18, 0]], "#ef8e77");
    shape(ctx, [[3, -3], [11, -4], [16, 0], [11, 4], [3, 3]], "#164d59");
    line(ctx, [{ x: 22, y: -8 }, { x: 22, y: 8 }], "#fff5dc94", 1.5);
    ctx.restore();
  }

  function render(ctx, flight, particles) {
    paintBackdrop(flight);
    ctx.drawImage(backdrop, 0, 0);
    const { plane, relay, dock, time } = flight;
    const homeOpen = flight.tuned && flight.passengers.every((p) => p.rescued);
    const dockColor = homeOpen ? "#a8f3ca" : "#a9c2c7";
    beacon(ctx, dock, time, dockColor);
    ctx.fillStyle = "#a07a55";
    ctx.fillRect(dock.x - 23, dock.y - 13, 46, 26);
    for (let i = -19; i < 23; i += 8) {
      ctx.fillStyle = "#593e36";
      ctx.fillRect(dock.x + i, dock.y - 12, 1.5, 24);
    }
    for (const offset of [-19, 19]) disc(ctx, dock.x + offset, dock.y - 11, 3, dockColor);
    label(ctx, homeOpen ? "LAND HERE" : "HOME DOCK", dock.x, dock.y + 34, dockColor);
    const relayColor = flight.tuned ? "#a8f3ca" : "#e2c7ff";
    beacon(ctx, relay, time, relayColor);
    shape(ctx, [[relay.x, relay.y - 18], [relay.x + 14, relay.y], [relay.x, relay.y + 18], [relay.x - 14, relay.y]], relayColor);
    disc(ctx, relay.x, relay.y, 5, "#344557");
    label(ctx, flight.tuned ? "RELAY LIT" : "RELAY", relay.x, relay.y + 31, relayColor);

    for (const ring of flight.rings) {
      if (ring.collected) continue;
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffd18ab9";
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -time * 17;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      line(ctx, [{ x: ring.x - 5, y: ring.y - 7 }, { x: ring.x + 4, y: ring.y }, { x: ring.x - 5, y: ring.y + 7 }], "#ffdf9d", 2);
    }
    for (const rock of flight.rocks) {
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.rotate(rock.spin);
      const corners = Array.from({ length: 7 }, (_, i) => {
        const a = i / 7 * TAU;
        const r = rock.r * (.82 + (i % 3) * .09);
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
      shape(ctx, corners, "#977787");
      line(ctx, corners.map(([x, y]) => ({ x, y })), "#ecc0b4", 1.6, true);
      line(ctx, [{ x: -rock.r * .46, y: 0 }, { x: 2, y: -rock.r * .35 }, { x: rock.r * .5, y: -2 }], "#f7d1ba", 1.8);
      ctx.restore();
    }
    for (const wisp of flight.wisps) {
      const glow = ctx.createRadialGradient(wisp.x, wisp.y, 4, wisp.x, wisp.y, 31);
      glow.addColorStop(0, wisp.stun ? "#9bcfbd" : "#fdb3b3");
      glow.addColorStop(1, "#f85d9800");
      disc(ctx, wisp.x, wisp.y, 31, glow);
      shape(ctx, [[wisp.x - 8, wisp.y - 7], [wisp.x + 8, wisp.y - 7], [wisp.x + 5, wisp.y + 7], [wisp.x, wisp.y + 12], [wisp.x - 5, wisp.y + 7]], wisp.stun ? "#9ad4c6" : "#a54872");
      disc(ctx, wisp.x - 3, wisp.y, 1.6, "#fff3d9");
      disc(ctx, wisp.x + 3, wisp.y, 1.6, "#fff3d9");
    }
    for (const passenger of flight.passengers) {
      if (!passenger.rescued) skyling(ctx, passenger, time);
    }
    const trail = flight.trail.slice(-19);
    if (trail.length) line(ctx, [...trail, plane], "#a4e7d27a", 2);
    if (flight.pulse > 0) {
      const radius = 125 * (1 - flight.pulse / .38) + 5;
      ctx.strokeStyle = "rgba(167, 245, 231, " + flight.pulse / .38 + ")";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(plane.x, plane.y, radius, 0, TAU);
      ctx.stroke();
    }
    for (const particle of particles) {
      ctx.globalAlpha = Math.min(1, particle.life * 2);
      disc(ctx, particle.x, particle.y, particle.size, particle.color);
    }
    ctx.globalAlpha = plane.immune && Math.floor(plane.immune * 11) % 2 ? .53 : 1;
    planeArt(ctx, plane, time, flight.boosting);
    ctx.globalAlpha = 1;
  }

  function postcard(canvas, flights, score) {
    const ctx = canvas.getContext("2d");
    const { width: w, height: h } = canvas;
    ctx.fillStyle = "#e9ddbd";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#958367";
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = "#203d43";
    ctx.font = "bold 40px Georgia";
    ctx.fillText("Sunward Courier", 34, 65);
    ctx.font = "bold 14px Consolas";
    ctx.textAlign = "right";
    ctx.fillText(score.toLocaleString() + " POINTS", w - 34, 61);
    ctx.textAlign = "left";
    const cellWidth = (w - 60) / flights.length;
    flights.forEach((flight, i) => {
      const scale = Math.min((cellWidth - 13) / width, 278 / height);
      const x = 30 + i * cellWidth + (cellWidth - width * scale) / 2;
      const y = 101 + (278 - height * scale) / 2;
      paintBackdrop(flight);
      ctx.drawImage(backdrop, x, y, width * scale, height * scale);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      line(ctx, flight.trail, "#ffe0a3", 2.6 / scale);
      for (const spot of [...flight.passengers, flight.relay]) disc(ctx, spot.x, spot.y, 3 / scale, flight.sector.color);
      disc(ctx, flight.dock.x, flight.dock.y, 4 / scale, "#fff5dc");
      ctx.restore();
      ctx.font = "bold 18px Georgia";
      ctx.fillText(flight.sector.name, x, y + height * scale + 24);
    });
    ctx.font = "bold 11px Consolas";
    ctx.fillText("FLIGHT RECORDER  /  THE LANTERN ARCHIPELAGO", 34, h - 33);
  }

  globalThis.SunwardArt = { render, postcard };
})();
