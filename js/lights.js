// The hero's string of lights: the app's bulbs (bulbs.js) and patterns (patterns.js) on a hand-hung string.
(function () {
  "use strict";

  const hero = document.querySelector("[data-lights]");
  if (!hero) return;
  const canvas = hero.querySelector(".hero-lights");
  const ctx = canvas.getContext("2d");
  const seasonInputs = hero.querySelectorAll("input[name='season']");
  const controls = hero.querySelector(".controls");
  const label = hero.querySelector("[data-lights-label]");
  const patternDots = hero.querySelector(".pattern-dots");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Each season's theme from Presets.swift, drawn by bulbs.js.
  const LOOKS = {
    halloween: { theme: "pumpkin-patch", label: "A string of orange pumpkin bulbs" },
    winter: { theme: "classic-warm", label: "A string of warm-white candle bulbs" },
    newyear: { theme: "gold-and-silver", label: "A string of gold and silver globe bulbs" }
  };
  const FRAME_MS = 1000 / 30;          // The app's frame cap.
  const EASE_IN_S = 1;                 // Start steady and ease in, as the app does (branding.md, Motion).
  // The hero plays by itself, so each season loops three of the app's calmer patterns. Scored for the hero on
  // 21 Dec 2026: Sparkle, Drift and Twinkle lead; Chase and Fade are too busy or too dark beside the headline.
  const PLAYLISTS = {
    winter: [["twinkle", 12], ["drift", 16], ["sparkle", 14]],
    newyear: [["sparkle", 14], ["drift", 16], ["wave", 12]],
    halloween: [["haunted", 16], ["drift", 14], ["sparkle", 12]]
  };
  // The app's own pattern names, kept in English on every page like its other labels.
  const PATTERN_NAMES = { twinkle: "Twinkle", drift: "Drift", sparkle: "Sparkle", wave: "Wave", glow: "Glow", haunted: "Haunted" };
  const CROSS_FADE_S = 1.5;
  const SEE_THROUGH_RADIUS = 80;
  const SEE_THROUGH_FLOOR = 0.15;

  // Translated pages carry their own words in attributes; English is the fallback.
  function lookLabel(name) {
    const key = "label" + name.charAt(0).toUpperCase() + name.slice(1);
    return (label && label.dataset[key]) || LOOKS[name].label;
  }

  let season = hero.dataset.lights === "switch" ? seasonOn(new Date()) : hero.dataset.lights;
  let paused = reduceMotion.matches;
  let width = 0, height = 0, scale = 1;
  let cord = null, bulbs = [], startedAt = null, pausedAt = null;
  let curves = {}, lengthScale = 1;
  let playing = null;    // { pattern, since, seconds, from, fadeFrom }
  let pointer = null;
  let running = false, onScreen = true, lastFrame = 0, pendingDraw = false;

  // The app's listed season windows (Seasons.swift): Halloween 25 Sep–1 Nov, New Year 26 Dec–1 Jan.
  function seasonOn(date) {
    const month = date.getMonth() + 1, day = date.getDate();
    if ((month === 9 && day >= 25) || month === 10 || (month === 11 && day === 1)) return "halloween";
    if ((month === 12 && day >= 26) || (month === 1 && day === 1)) return "newyear";
    return "winter";
  }

  function hangString() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width; height = rect.height;
    scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);

    // The app's default bulb (28 pt) and cord (4 pt), a little smaller on a phone.
    // Grows with the root font size, which the TV steps raise, so the string keeps its weight beside the headline.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    const size = (width < 600 ? 22 : Math.max(26, Math.min(32, width / 48))) * rem;
    const cordWidth = size / 7;
    const theme = window.MirabulbBulbs.THEMES[LOOKS[season].theme];
    const string = window.MirabulbBulbs.layout({ width: width, swagWidth: size * 7.2, sag: 0.13, top: 5, perSwag: 3, seed: 20271006 });

    cord = document.createElement("canvas");
    cord.width = canvas.width; cord.height = canvas.height;
    const cordContext = cord.getContext("2d");
    cordContext.setTransform(scale, 0, 0, scale, 0, 0);
    window.MirabulbBulbs.drawCord(cordContext, string.path, cordWidth, theme.cable, scale);

    bulbs = string.points.map(function (point, index) {
      return {
        x: point.x, y: point.y, index: index, presence: 1, level: 1, centre: size * 0.75,
        sprite: window.MirabulbBulbs.prepare({
          shape: theme.shape, size: size, scale: scale, color: theme.colors[index % theme.colors.length],
          cable: theme.cable, angle: point.angle, cordAngle: point.cordAngle, cordWidth: cordWidth
        })
      };
    });
    // Lengths in the app are in points across a Mac display; a narrow page scales them down so a swell still travels.
    lengthScale = Math.max(0.4, width / 1440);
    curves = {};
  }

  function curvesFor(pattern) {
    if (!curves[pattern]) curves[pattern] = window.MirabulbPatterns.builders[pattern](bulbs, lengthScale);
    return curves[pattern];
  }

  function play(pattern, seconds, at) {
    playing = { pattern: pattern, since: at, seconds: seconds, from: playing && playing.pattern, fadeFrom: at };
    showDots();
  }

  // One dot per pattern in the season's loop; the playing one stretches and fills over its time.
  function buildDots() {
    if (!patternDots) return;
    patternDots.textContent = "";
    PLAYLISTS[season].forEach(function (entry) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "dot";
      dot.setAttribute("aria-label", PATTERN_NAMES[entry[0]]);
      dot.dataset.pattern = entry[0];
      dot.appendChild(document.createElement("span"));
      dot.addEventListener("click", function () {
        play(entry[0], entry[1], performance.now() / 1000);
        if (paused) setPaused(false); else redraw();
      });
      patternDots.appendChild(dot);
    });
  }
  function showDots() {
    if (!patternDots) return;
    patternDots.querySelectorAll(".dot").forEach(function (dot) {
      const current = !!playing && dot.dataset.pattern === playing.pattern;
      dot.toggleAttribute("aria-current", current);
      if (current) {
        dot.style.setProperty("--seconds", playing.seconds + "s");
        // Restarts the fill.
        dot.classList.remove("filling"); void dot.offsetWidth; dot.classList.add("filling");
      } else dot.classList.remove("filling");
    });
  }

  // Moves on to the next pattern in the season's loop once the current one has had its time.
  function advance(at) {
    if (playing && at - playing.since < playing.seconds) return;
    const list = PLAYLISTS[season];
    const here = playing ? list.findIndex(function (entry) { return entry[0] === playing.pattern; }) : -1;
    const next = list[(here + 1) % list.length];
    play(next[0], next[1], at);
  }

  function levelOf(bulb, t) {
    const now = curvesFor(playing.pattern)[bulb.index](t);
    const into = (t - playing.fadeFrom) / CROSS_FADE_S;
    if (!playing.from || into >= 1) return now;
    const before = curvesFor(playing.from)[bulb.index](t);
    return before + (now - before) * into * into * (3 - 2 * into);
  }

  // See through, as in the app: bulbs near the pointer fade, and come back when it leaves.
  function targetPresence(bulb) {
    if (!pointer) return 1;
    const d = Math.hypot(pointer.x - bulb.x, pointer.y - (bulb.y + bulb.centre));
    const t = Math.min(1, Math.max(0, (d - SEE_THROUGH_RADIUS * 0.35) / SEE_THROUGH_RADIUS));
    return SEE_THROUGH_FLOOR + (1 - SEE_THROUGH_FLOOR) * t * t * (3 - 2 * t);
  }

  // Returns true while a See through fade is still easing, so a paused string keeps drawing until it settles.
  function draw(now) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cord, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const seconds = now / 1000;
    if (startedAt === null) startedAt = seconds;
    const easeIn = Math.min(1, (seconds - startedAt) / EASE_IN_S);
    if (!paused) advance(seconds);
    const easing = reduceMotion.matches ? 1 : 0.25;
    let settling = false;
    bulbs.forEach(function (bulb) {
      const target = targetPresence(bulb);
      bulb.presence += (target - bulb.presence) * easing;
      if (Math.abs(target - bulb.presence) > 0.01) settling = true; else bulb.presence = target;
      bulb.level = paused || !playing ? 1 : 1 + (levelOf(bulb, seconds) - 1) * easeIn * easeIn * (3 - 2 * easeIn);
    });
    window.MirabulbBulbs.drawBulbs(ctx, bulbs);
    return settling;
  }

  function frame(now) {
    if (!running) return;
    if (now - lastFrame >= FRAME_MS) { lastFrame = now; draw(now); }
    requestAnimationFrame(frame);
  }
  function start() {
    if (running || paused || !onScreen || document.hidden) return;
    running = true;
    requestAnimationFrame(frame);
  }
  function stop() { running = false; }
  function redraw() {
    if (running || pendingDraw) return;
    pendingDraw = true;
    requestAnimationFrame(function step(now) {
      pendingDraw = false;
      if (!running && draw(now)) { pendingDraw = true; requestAnimationFrame(step); }
    });
  }

  function setSeason(name) {
    season = name;
    seasonInputs.forEach(function (input) { input.checked = input.value === name; });
    // A page with one fixed look keeps its own (possibly translated) label.
    if (label && hero.dataset.lights === "switch") label.setAttribute("aria-label", lookLabel(name));
    hangString();
    playing = null;
    buildDots();
    redraw();
  }
  function setPaused(value) {
    // The loop picks up where it paused, so a pattern keeps the rest of its time.
    const now = performance.now() / 1000;
    if (value) pausedAt = now;
    else if (playing && pausedAt !== null) playing.since += now - pausedAt;
    paused = value;
    hero.classList.toggle("is-paused", paused);
    if (paused) { stop(); redraw(); } else { startedAt = null; start(); }
  }

  hero.addEventListener("pointermove", function (event) {
    if (!finePointer.matches) return;
    const rect = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    redraw();
  });
  hero.addEventListener("pointerleave", function () { pointer = null; redraw(); });
  seasonInputs.forEach(function (input) {
    input.addEventListener("change", function () { if (input.checked) setSeason(input.value); });
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else start(); });

  if ("ResizeObserver" in window) {
    new ResizeObserver(function () { hangString(); redraw(); }).observe(canvas);
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      if (onScreen) start(); else stop();
    }).observe(hero);
  }

  controls.hidden = false;
  setSeason(season);
  setPaused(paused);
})();
