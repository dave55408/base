(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const ctx = $("screen").getContext("2d");
  const { routes, makeMission, beginFlight, fly, attackFor, exchange, commit, goAround, dockingStatus } = Blackglass;
  const phases = ["nav", "flight", "tactics", "dock"];
  const keys = new Set();
  const touch = new Map();
  const navigationKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyS", "KeyF"]);
  const recordKey = "blackglass-relay-best";
  let state = makeMission();
  let active = false;
  let effect;
  let last = 0;
  let audio;
  let sound = false;
  let best = loadBest();

  function loadBest() {
    try { return Math.max(0, Number(localStorage.getItem(recordKey)) || 0); }
    catch { return 0; }
  }

  function storeBest(score) {
    best = score;
    try { localStorage.setItem(recordKey, String(score)); }
    catch { /* The record is still available for the current tab. */ }
  }

  function tone(notes) {
    if (!sound || audio?.state !== "running") return;
    notes.forEach((hz, i) => {
      const time = audio.currentTime + i * .085;
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      oscillator.type = hz < 160 ? "triangle" : "sine";
      oscillator.frequency.value = hz;
      envelope.gain.setValueAtTime(.001, time);
      envelope.gain.exponentialRampToValueAtTime(.12, time + .027);
      envelope.gain.exponentialRampToValueAtTime(.001, time + .23);
      oscillator.connect(envelope).connect(audio.destination);
      oscillator.start(time);
      oscillator.stop(time + .24);
    });
  }

  function log(text) {
    const line = document.createElement("li");
    line.textContent = text;
    $("messages").append(line);
    while ($("messages").children.length > 5) $("messages").firstElementChild.remove();
  }

  function set(id, value) {
    const el = $(id);
    if (el.textContent !== String(value)) el.textContent = value;
  }

  function readOrders() {
    return { power: $("power").value, maneuver: $("maneuver").value, action: $("action").value };
  }

  function forecast() {
    const pass = exchange(state, readOrders());
    const incoming = pass.incoming ? pass.incoming + " hull damage" : "no hull damage";
    const parts = [pass.outgoing ? pass.outgoing + " sentry damage" : "no shot", incoming];
    if (pass.recovered) parts.push("+" + pass.recovered + " hull");
    if (pass.crewLoss) parts.push("−" + pass.crewLoss + " crew signals");
    if (readOrders().action === "jam") parts.push("next pulse gains 10 damage");
    set("forecast", "Projected exchange · " + parts.join(" · "));
  }

  function indicators() {
    const { phase, pilot } = state;
    const route = routes[state.index];
    set("hull", state.hull + "%");
    set("crew", phase === "nav" ? route.crew + " on approach" : state.crew + " / 12");
    if (phase === "nav") {
      set("metric-a-label", "ROUTE");
      set("metric-a", route.name);
      set("metric-b-label", "GATES");
      set("metric-b", route.gates.length);
      set("view-label", "NAVIGATION");
      set("view-state", "DISTRESS SIGNAL ACTIVE");
      set("view-hint", "");
      return;
    }
    if (phase === "tactics") {
      set("metric-a-label", "SENTRY");
      set("metric-a", state.enemy + " / " + route.sentry);
      set("metric-b-label", "PASS");
      set("metric-b", state.turns + 1);
      set("view-label", "TACTICAL");
      set("view-state", "PASS " + (state.turns + 1));
      set("view-hint", state.jam ? "SENTRY JAMMED · NEXT PULSE BOOSTED" : "");
      return;
    }
    if (phase !== "flight" && phase !== "dock") return;
    const docking = phase === "dock";
    $("throttle").value = Math.round(pilot.throttle);
    set("throttle-value", Math.round(pilot.throttle) + "%");
    set("flaps", pilot.flaps ? "Flaps extended" : "Flaps retracted");
    $("flaps").setAttribute("aria-pressed", String(pilot.flaps));
    set("metric-a-label", "SPEED");
    set("metric-a", Math.round(pilot.speed) + " m/s");
    set("metric-b-label", docking ? "TO BAY" : "GATES CLEARED");
    set("metric-b", docking ? Math.max(0, Math.ceil(pilot.z)) + " m" : state.gates + " / " + route.gates.length);
    set("view-label", docking ? "DOCKING CAMERA" : "SHUTTLE CAMERA");
    set("view-state", docking ? Math.max(0, Math.ceil(pilot.z)) + " m TO BAY" : "GATE " + (state.nextGate + 1) + " / " + route.gates.length);
    if (!docking) {
      set("view-hint", "ALIGN CROSSHAIR WITH GATE");
      return;
    }
    const checks = dockingStatus(state);
    const callouts = [];
    if (!checks.config) callouts.push("Extend flaps");
    if (!checks.speed) callouts.push(pilot.speed > 82 ? "Slow to 45–82 m/s" : "Accelerate to 45–82 m/s");
    if (!checks.alignment) callouts.push("Center the crosshair");
    if (!checks.settled) callouts.push("Release steering to settle");
    set("docking-guide", callouts.length ? callouts.join(" · ") : "On profile. Hold alignment through the bay.");
    set("view-hint", callouts.length ? "STABILIZE APPROACH" : "CLEARED TO DOCK");
  }

  function clearInput() {
    keys.clear();
    touch.clear();
  }

  function updatePhase(focus = true) {
    const phase = state.phase;
    const index = phases.indexOf(phase);
    [...$("timeline").children].forEach((item, i) => {
      item.dataset.done = i < index || Boolean(state.success);
      if (i === index) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    $("navigation").hidden = phase !== "nav";
    $("tactics").hidden = phase !== "tactics";
    $("pilot").hidden = phase !== "flight" && phase !== "dock";
    $("flaps").hidden = false;
    $("go-around").hidden = phase !== "dock";
    $("docking-guide").hidden = phase !== "dock";
    $("pause").hidden = phase === "result";
    set("record", best ? "PERSONAL BEST  " + best.toLocaleString() : "PERSONAL BEST  —");
    if (phase === "tactics") {
      const attack = attackFor(state);
      const expiry = state.turns >= (state.index === 0 ? 3 : 4) ? " The station is losing crew signals each pass." : "";
      set("intent", attack.name + " incoming. " + attack.hint + expiry);
      forecast();
    }
    indicators();
    if (!focus || phase === "result") return;
    if (phase === "flight" || phase === "dock") $("screen").focus({ preventScroll: true });
    if (phase === "tactics") $("power").focus({ preventScroll: true });
    if (phase === "nav") $("routes").children[state.index].focus({ preventScroll: true });
  }

  function plan() {
    state = makeMission(state.index);
    effect = null;
    active = true;
    clearInput();
    $("intro").hidden = true;
    $("mission").hidden = false;
    $("messages").replaceChildren();
    log("Operations: twelve crew are trapped on Blackglass. Select an approach and launch the shuttle.");
    selectRoute(state.index);
    updatePhase();
    tone([220, 330, 440]);
  }

  function selectRoute(i) {
    state.index = i;
    [...$("routes").children].forEach((button, index) => button.setAttribute("aria-pressed", String(index === i)));
    indicators();
  }

  function scorecard() {
    const win = state.success;
    const record = win && state.score > best;
    if (record) storeBest(state.score);
    updatePhase(false);
    set("hull", state.hull + "%");
    set("crew", state.crew + " / 12");
    set("result-kicker", win ? (record ? "Rescue complete · New personal best" : "Rescue complete") : "Mission ended");
    set("result-title", win ? "Blackglass crew aboard" : "Blackglass lost");
    set("result-detail", win ? state.crew + " crew members are safe aboard the shuttle." : state.reason);
    const figures = [
      ["ROUTE", routes[state.index].name], ["GATES CLEARED", state.gates + " / " + routes[state.index].gates.length],
      ["HULL REMAINING", state.hull + "%"], ["TACTICAL PASSES", state.turns], ["GO-AROUNDS", state.dockAttempts],
    ];
    if (win) figures.push(["MISSION SCORE", state.score.toLocaleString()]);
    $("scorecard").replaceChildren(...figures.map(([name, value]) => {
      const row = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = name;
      dd.textContent = value;
      row.append(dt, dd);
      return row;
    }));
    $("result").showModal();
    $("retry").focus();
  }

  function event(event) {
    const { type, pass } = event;
    if (pass) {
      effect = { ...pass, life: .75 };
      const outcome = [];
      if (pass.outgoing) outcome.push(pass.outgoing + " damage to sentry");
      if (pass.incoming) outcome.push(pass.incoming + " hull damage");
      if (pass.recovered) outcome.push(pass.recovered + " hull restored");
      if (pass.crewLoss) outcome.push(pass.crewLoss + " crew signals lost");
      log("Pass " + state.turns + " · " + (outcome.length ? outcome.join(" · ") : "No damage exchanged"));
    }
    switch (type) {
      case "gate":
        tone(event.clean ? [440, 660, 880] : [440, 660]);
        log("Navigation: gate " + state.nextGate + " cleared" + (event.clean ? " on centerline." : "."));
        break;
      case "miss":
        tone([135, 92]);
        log("Damage control: debris strike at gate " + state.nextGate + ". Hull −13.");
        break;
      case "tactics":
        clearInput();
        tone([175, 220, 294]);
        $("power").value = "weapons";
        $("maneuver").value = "close";
        $("action").value = "pulse";
        log("Tactical: the sentry is blocking the bay. Read its next attack before committing.");
        updatePhase();
        break;
      case "pass":
        tone(pass.incoming ? [145, 93] : [370, 494]);
        updatePhase(false);
        break;
      case "dock":
        clearInput();
        tone([330, 440, 554]);
        log("Blackglass: sentry disabled. You’re cleared to dock when the checklist is green.");
        updatePhase();
        break;
      case "waveoff": {
        tone([176, 125]);
        const labels = { config: "flaps", speed: "approach speed", alignment: "alignment", settled: "drift" };
        const failures = event.checks ? Object.entries(event.checks).filter(([, good]) => !good).map(([key]) => labels[key]) : [];
        log(event.automatic ? "Automatic wave-off: " + failures.join(", ") + ". Lost two crew signals and 12 hull." : "Going around. One crew signal lost.");
        clearInput();
        $("screen").focus({ preventScroll: true });
        break;
      }
      case "failure":
      case "success":
        tone(type === "success" ? [330, 440, 554, 660, 880] : [135, 107, 72]);
        clearInput();
        scorecard();
        break;
    }
  }

  function flying() {
    return state.phase === "flight" || state.phase === "dock";
  }

  function hasModal() {
    return Boolean(document.querySelector("dialog[open]"));
  }

  function frame(time) {
    const dt = Math.min(.04, (time - last) / 1000);
    last = time;
    if (active && !hasModal()) {
      if (flying()) {
        const touchActions = [...touch.values()];
        const move = (direction) => Number(keys.has("Arrow" + direction) || touchActions.includes(direction.toLowerCase()));
        const input = { x: move("Right") - move("Left"), y: move("Up") - move("Down"), throttle: Number(keys.has("KeyW")) - Number(keys.has("KeyS")) };
        for (const entry of fly(state, input, dt)) event(entry);
        indicators();
      }
      if (effect) effect.life = Math.max(0, effect.life - dt);
      BlackglassView.render(ctx, state, effect);
    }
    requestAnimationFrame(frame);
  }

  $("routes").replaceChildren(...routes.map(({ name, note }, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "route";
    const title = document.createElement("strong");
    title.textContent = name;
    const summary = document.createElement("span");
    summary.textContent = note;
    button.append(title, summary);
    button.addEventListener("click", () => selectRoute(i));
    return button;
  }));
  $("start").addEventListener("click", plan);
  $("launch").addEventListener("click", () => {
    beginFlight(state);
    log("Helm: shuttle away via " + routes[state.index].name + ". Fly through the cyan gates.");
    tone([220, 330, 494]);
    updatePhase();
  });
  $("commit").addEventListener("click", () => {
    const outcome = commit(state, readOrders());
    if (outcome) event(outcome);
  });
  for (const id of ["power", "maneuver", "action"]) $(id).addEventListener("change", forecast);
  $("throttle").addEventListener("input", () => {
    if (flying()) state.pilot.throttle = Number($("throttle").value);
  });
  function flaps() {
    if (!flying()) return;
    state.pilot.flaps = !state.pilot.flaps;
    indicators();
    tone([state.pilot.flaps ? 410 : 315]);
  }
  $("flaps").addEventListener("click", flaps);
  $("go-around").addEventListener("click", () => {
    const outcome = goAround(state, false);
    if (outcome) event(outcome);
  });
  function pause() {
    if (!active || state.phase === "result" || hasModal()) return;
    clearInput();
    $("halted").showModal();
    $("resume").focus();
  }
  $("help").addEventListener("click", () => {
    clearInput();
    $("manual").showModal();
    $("close-manual").focus();
  });
  $("close-manual").addEventListener("click", () => $("manual").close());
  $("pause").addEventListener("click", pause);
  $("resume").addEventListener("click", () => $("halted").close());
  $("halted").addEventListener("close", () => updatePhase());
  $("manual").addEventListener("close", () => { if (active) updatePhase(); });
  $("retry").addEventListener("click", () => { $("result").close(); plan(); });
  $("result").addEventListener("cancel", (e) => e.preventDefault());
  $("mute").addEventListener("click", async () => {
    sound = !sound;
    if (sound) {
      try {
        audio ??= new AudioContext();
        await audio.resume();
      } catch { sound = false; }
    }
    $("mute").setAttribute("aria-pressed", String(sound));
    set("mute", sound ? "Sound on" : "Sound off");
    tone([330, 440]);
  });
  window.addEventListener("keydown", (e) => {
    if (!active || hasModal() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "KeyP") {
      if (!e.repeat) pause();
      return;
    }
    if (!flying() || !navigationKeys.has(e.code)) return;
    if (e.target.matches?.("input, select") && e.code.startsWith("Arrow")) return;
    e.preventDefault();
    if (e.code === "KeyF") {
      if (!e.repeat) flaps();
      return;
    }
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", clearInput);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  for (const button of document.querySelectorAll("[data-axis]")) {
    button.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      touch.set(e.pointerId, button.dataset.axis);
    });
    button.addEventListener("lostpointercapture", (e) => touch.delete(e.pointerId));
  }
  requestAnimationFrame(frame);
})();
