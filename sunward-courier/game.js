(() => {
  "use strict";
  const { sectors, tick, newFlight, TAU, distance } = Sunward;
  const $ = (id) => document.getElementById(id);
  const ctx = $("airspace").getContext("2d");
  const reports = [];
  const pressed = new Set();
  const held = new Map();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const directions = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
  const flightKeys = new Set([...Object.keys(directions), "Space", "ShiftLeft", "ShiftRight", "KeyX", "KeyP", "Escape"]);
  const symbols = [["✦", "Star"], ["☾", "Moon"], ["▲", "Peak"], ["❋", "Bloom"]];
  const stick = $("stick");
  let touch = null;
  let flight;
  let mode = "hangar";
  let particles = [];
  let board;
  let audio;
  let sound = false;
  let best = readBest();
  let afterReport;
  let lastTime = 0;

  function readBest() {
    try {
      return Math.max(0, Number(localStorage.getItem("sunward-courier-best")) || 0);
    } catch {
      return 0;
    }
  }

  function updateBest(score) {
    if (score <= best) return false;
    best = score;
    try {
      localStorage.setItem("sunward-courier-best", String(best));
    } catch {
      // Keep the record for the current tab when browser storage is unavailable.
    }
    return true;
  }

  function play(notes) {
    if (!sound || !audio || audio.state !== "running") return;
    notes.forEach((frequency, i) => {
      const time = audio.currentTime + i * .075;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = frequency < 130 ? "triangle" : "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, time);
      gain.gain.exponentialRampToValueAtTime(.12, time + .026);
      gain.gain.exponentialRampToValueAtTime(.001, time + .21);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(time);
      oscillator.stop(time + .22);
    });
  }

  function clearInputs() {
    pressed.clear();
    held.clear();
    touch = null;
    stick.firstElementChild.style.transform = "";
  }

  function say(text) {
    $("announce").textContent = text;
  }

  function updateLog() {
    $("best").textContent = best ? best.toLocaleString() : "—";
    $("sectors").replaceChildren(...sectors.map((sector, i) => {
      const item = document.createElement("li");
      const active = flight?.index === i && mode !== "hangar";
      const completed = Boolean(reports[i]);
      item.className = "sector";
      item.dataset.state = completed ? "done" : active ? "active" : "waiting";
      const mark = document.createElement("span");
      mark.className = "sector-symbol";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = completed ? "✓" : sector.icon;
      const text = document.createElement("span");
      const name = document.createElement("strong");
      const detail = document.createElement("small");
      name.textContent = sector.name;
      const onBoard = active ? flight.passengers.filter((p) => p.rescued).length : 0;
      detail.textContent = completed ? "All home" : active ? onBoard + " / " + sector.passengers.length + " aboard" : sector.passengers.length + " to rescue";
      text.append(name, detail);
      item.append(mark, text);
      return item;
    }));
    if (mode === "hangar") {
      $("brief-kicker").textContent = "Dispatch";
      $("brief-title").textContent = "Light the way home";
      $("brief-text").textContent = "Rescue the skylings, tune each island’s relay, and follow the light back to the dock.";
      return;
    }
    const rescued = flight.passengers.filter((p) => p.rescued).length;
    const allAboard = rescued === flight.passengers.length;
    $("brief-kicker").textContent = flight.sector.name;
    $("brief-title").textContent = allAboard ? (flight.tuned ? "Return to the dock" : "Tune the relay") : "Find the skylings";
    $("brief-text").textContent = allAboard
      ? (flight.tuned ? "The dock is open. Hold Brake inside the landing circle." : "Brake inside the relay circle, then match the signal pairs.")
      : rescued ? (flight.tuned ? "The relay is lit. Pick up the remaining skylings." : "Brake beside each skyling to bring it aboard. You can tune the relay at any point.")
        : flight.sector.dispatch;
  }

  function instruments() {
    const { plane } = flight;
    $("hull").textContent = "♥ ".repeat(plane.hull) + "♡ ".repeat(4 - plane.hull);
    $("hull").setAttribute("aria-label", plane.hull + " of 4 hull");
    $("boost").value = plane.charge;
    const waiting = flight.passengers.some((p) => !p.rescued && distance(plane, p) < 78);
    const allAboard = flight.passengers.every((p) => p.rescued);
    $("context").textContent = waiting ? "Slow down to pick up" :
      !flight.tuned && distance(plane, flight.relay) < 82 ? "Hold Brake to tune the relay" :
      distance(plane, flight.dock) < 62 ? (allAboard && flight.tuned ? "Hold Brake to land" : "Find the skylings and tune the relay") : "";
  }

  function start(index) {
    flight = newFlight(index);
    board = null;
    mode = "flight";
    particles = [];
    clearInputs();
    $("cover").hidden = true;
    $("flight").hidden = false;
    $("pause").hidden = false;
    $("pause").textContent = "Pause";
    $("airspace").tabIndex = 0;
    $("airspace").focus({ preventScroll: true });
    instruments();
    updateLog();
    say(flight.sector.name + ". " + flight.sector.dispatch);
    play([261, 392, 523]);
  }

  function hangar() {
    mode = "hangar";
    flight = null;
    reports.length = 0;
    clearInputs();
    $("flight").hidden = true;
    $("pause").hidden = true;
    $("cover").hidden = false;
    updateLog();
    $("start").focus();
  }

  function showReport(kicker, title, description, next, callback, postcardFlights = []) {
    mode = "report";
    clearInputs();
    afterReport = callback;
    $("report-kicker").textContent = kicker;
    $("report-title").textContent = title;
    $("report-text").textContent = description;
    $("continue").textContent = next;
    $("postcard").hidden = !postcardFlights.length;
    $("save").hidden = !postcardFlights.length;
    if (postcardFlights.length) SunwardArt.postcard($("postcard"), postcardFlights, postcardFlights.reduce((sum, leg) => sum + leg.points, 0));
    $("report").showModal();
    $("continue").focus();
  }

  function land() {
    reports.push(flight);
    const next = flight.index + 1;
    const last = next === sectors.length;
    const total = reports.reduce((sum, leg) => sum + leg.points, 0);
    const record = last && updateBest(total);
    const rings = reports.reduce((sum, leg) => sum + leg.rings.filter((ring) => ring.collected).length, 0);
    const possible = sectors.reduce((sum, sector) => sum + sector.rings.length, 0);
    const title = last ? "Everyone made it home." : flight.sector.name + " is glowing.";
    const description = last
      ? "All nine skylings rescued. " + total.toLocaleString() + " points · " + rings + "/" + possible + " wind rings." + (record ? " New personal best!" : "")
      : flight.passengers.map((p) => p.name).join(", ") + " made it safely to the dock. " + flight.points.toLocaleString() + " points earned.";
    play([330, 440, 554, 659, 880]);
    showReport(last ? "Patrol complete" : "Sector complete", title, description, last ? "Fly again" : "Next island", () => {
      if (last) reports.length = 0;
      start(last ? 0 : next);
    }, last ? reports : [flight]);
    updateLog();
  }

  function pause() {
    if (mode !== "flight") return;
    showReport("Flight paused", "Holding position", "Your skylings and flight path are safe here.", "Resume flight", resume);
  }

  function resume() {
    mode = "flight";
    $("airspace").focus({ preventScroll: true });
  }

  function revealBoard() {
    const grid = $("cards");
    grid.replaceChildren(...board.deck.map((_, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.addEventListener("click", () => pick(i));
      return button;
    }));
    const ready = document.createElement("button");
    ready.type = "button";
    ready.className = "primary";
    ready.id = "relay-ready";
    ready.textContent = "Hide signals";
    ready.addEventListener("click", () => {
      board.preview = false;
      $("relay-note").textContent = "Choose two matching signals.";
      refreshCards();
      grid.firstElementChild.focus();
    });
    $("relay-close-action")?.remove();
    const action = document.createElement("span");
    action.id = "relay-close-action";
    action.append(ready, " ");
    $("close-relay").before(action);
  }

  function refreshCards() {
    $("relay-ready").hidden = !board.preview;
    [...$("cards").children].forEach((button, i) => {
      const match = board.matched.has(i);
      const face = board.preview || match || board.open.includes(i);
      const [glyph, name] = symbols[board.deck[i]];
      button.textContent = face ? glyph : "·";
      button.dataset.face = face;
      button.dataset.match = match;
      button.setAttribute("aria-disabled", String(board.preview || match || board.open.length === 2));
      button.setAttribute("aria-label", "Signal " + (i + 1) + (face ? ", " + name : ", hidden") + (match ? ", matched" : ""));
    });
  }

  function openRelay() {
    mode = "relay";
    clearInputs();
    if (!board) {
      const deck = Array.from({ length: flight.sector.pairs * 2 }, (_, i) => i % flight.sector.pairs);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      board = { deck, preview: true, open: [], matched: new Set(), misses: 0 };
      revealBoard();
    }
    $("relay-note").textContent = board.preview ? "Study the signals, then hide them and match the pairs." : "Choose two matching signals.";
    refreshCards();
    $("relay").showModal();
    (board.preview ? $("relay-ready") : $("cards").firstElementChild).focus();
    play([392, 494]);
  }

  function pick(i) {
    if (!board || board.preview || board.matched.has(i) || board.open.length === 2 || board.open.includes(i)) return;
    board.open.push(i);
    refreshCards();
    if (board.open.length < 2) {
      play([440]);
      return;
    }
    const [a, b] = board.open;
    if (board.deck[a] === board.deck[b]) {
      board.matched.add(a);
      board.matched.add(b);
      board.open = [];
      refreshCards();
      if (board.matched.size === board.deck.length) {
        flight.tuned = true;
        flight.points += Math.max(100, 240 - board.misses * 20);
        $("relay-note").textContent = "Relay lit. The home dock can see you again.";
        $("close-relay").focus();
        updateLog();
        play([392, 523, 659, 784]);
      } else {
        $("relay-note").textContent = board.matched.size / 2 + " of " + flight.sector.pairs + " pairs matched.";
        play([523, 659]);
      }
      return;
    }
    board.misses++;
    $("relay-note").textContent = "Different signals. Try another pair.";
    play([175, 147]);
    const current = board;
    setTimeout(() => {
      if (current !== board) return;
      board.open = [];
      refreshCards();
    }, 850);
  }

  function spark(event, color) {
    if (reducedMotion) return;
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * TAU;
      const speed = 24 + Math.random() * 86;
      particles.push({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .4 + Math.random() * .5, size: 1.5 + Math.random() * 2.5, color });
    }
  }

  function handleEvent(event) {
    switch (event.type) {
      case "rescue":
        spark(event, "#ffe3a0");
        play([523, 659, 784]);
        say(event.name + " is aboard.");
        updateLog();
        break;
      case "pulse": play([108, 220]); break;
      case "ring": spark(event, "#ffcd82"); play([660, 880]); break;
      case "clear": spark(event, "#ebc4dc"); break;
      case "hit": spark(event, "#ff9b88"); play([115, 78]); say("Hull hit."); break;
      case "relay": openRelay(); break;
      case "land": land(); break;
      case "crash":
        showReport("Emergency tow", "Back to the airstrip", "The lighthouse crew towed your plane to safety. Try this sector again with a fresh hull.", "Retry sector", () => start(flight.index));
        break;
    }
  }

  function frame(time) {
    const dt = Math.min(.033, (time - lastTime) / 1000);
    lastTime = time;
    if (mode === "flight") {
      let x = touch?.x || 0;
      let y = touch?.y || 0;
      for (const key of pressed) {
        if (!directions[key]) continue;
        x += directions[key][0];
        y += directions[key][1];
      }
      const actions = [...held.values()];
      const input = {
        x, y, brake: pressed.has("Space") || actions.includes("brake"),
        boost: pressed.has("ShiftLeft") || pressed.has("ShiftRight") || actions.includes("boost"),
        pulse: pressed.has("KeyX") || actions.includes("pulse"),
      };
      for (const event of tick(flight, input, dt)) handleEvent(event);
      particles = particles.filter((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        return p.life > 0;
      });
      instruments();
      SunwardArt.render(ctx, flight, particles);
    }
    requestAnimationFrame(frame);
  }

  $("start").addEventListener("click", () => start(0));
  $("pause").addEventListener("click", pause);
  $("help").addEventListener("click", () => {
    if (mode === "flight") {
      mode = "help";
      clearInputs();
    }
    $("instructions").showModal();
  });
  $("close-help").addEventListener("click", () => $("instructions").close());
  $("instructions").addEventListener("close", () => { if (mode === "help") resume(); });
  $("close-relay").addEventListener("click", () => $("relay").close());
  $("relay").addEventListener("close", resume);
  $("report").addEventListener("cancel", (event) => event.preventDefault());
  $("continue").addEventListener("click", () => {
    $("report").close();
    afterReport();
  });
  $("hangar").addEventListener("click", () => {
    $("report").close();
    hangar();
  });
  $("save").addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "sunward-flight-postcard.png";
    link.href = $("postcard").toDataURL("image/png");
    link.click();
  });
  $("sound").addEventListener("click", async () => {
    sound = !sound;
    if (sound) {
      try {
        audio ??= new AudioContext();
        await audio.resume();
      } catch {
        sound = false;
      }
    }
    $("sound").setAttribute("aria-pressed", String(sound));
    $("sound").textContent = sound ? "Sound on" : "Sound off";
    if (sound) play([392, 523]);
  });

  window.addEventListener("keydown", (event) => {
    if (mode !== "flight" || !flightKeys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === "Space" && event.target.closest?.("button, a")) return;
    event.preventDefault();
    if (event.code === "KeyP" || event.code === "Escape") {
      if (!event.repeat) pause();
      return;
    }
    pressed.add(event.code);
  });
  window.addEventListener("keyup", (event) => pressed.delete(event.code));
  window.addEventListener("blur", clearInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });

  function steer(event) {
    const rect = stick.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / 26;
    const y = (event.clientY - rect.top - rect.height / 2) / 26;
    const scale = Math.max(1, Math.hypot(x, y));
    touch = { id: event.pointerId, x: x / scale, y: y / scale };
    stick.firstElementChild.style.transform = "translate(" + touch.x * 22 + "px," + touch.y * 22 + "px)";
  }
  stick.addEventListener("pointerdown", (event) => {
    if (touch) return;
    stick.setPointerCapture(event.pointerId);
    steer(event);
  });
  stick.addEventListener("pointermove", (event) => { if (touch?.id === event.pointerId) steer(event); });
  stick.addEventListener("lostpointercapture", (event) => {
    if (touch?.id !== event.pointerId) return;
    touch = null;
    stick.firstElementChild.style.transform = "";
  });
  for (const button of document.querySelectorAll("[data-hold]")) {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId, button.dataset.hold);
    });
    button.addEventListener("lostpointercapture", (event) => held.delete(event.pointerId));
  }

  updateLog();
  requestAnimationFrame(frame);
})();
