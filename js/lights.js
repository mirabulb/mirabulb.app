// The hero's string of lights. A stand-in drawn in code until the bulb renders are exported
// from the app's BulbImageRenderer (website.md, Hero behaviour); the hang and the timing follow the app.
(function () {
  "use strict";

  const hero = document.querySelector("[data-lights]");
  if (!hero) return;
  const canvas = hero.querySelector(".hero-lights");
  const ctx = canvas.getContext("2d");
  const pauseButton = hero.querySelector(".pause");
  const seasonInputs = hero.querySelectorAll("input[name='season']");
  const controls = hero.querySelector(".controls");
  const label = hero.querySelector("[data-lights-label]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Colours from Presets.swift; the cable from CableSettings.swift.
  const LOOKS = {
    halloween: { cable: "#1F4D2B", colors: ["#FF7A1A"], shape: "pumpkin", label: "A string of orange pumpkin bulbs" },
    winter: { cable: "#1F4D2B", colors: ["#F4C288"], shape: "candle", label: "A string of warm-white candle bulbs" },
    newyear: { cable: "#05070C", colors: ["#FFC64C", "#DBE0EF"], shape: "globe", label: "A string of gold and silver globe bulbs" }
  };
  const FRAME_MS = 1000 / 30;          // The app's frame cap.
  const GLOW_PERIOD_S = 4.2;           // Far under the cap of two flashes a second.
  const SEE_THROUGH_RADIUS = 80;
  const SEE_THROUGH_FLOOR = 0.15;

  // Translated pages carry their own words in data attributes; English is the fallback.
  const pauseText = pauseButton.textContent.trim() || "Pause lights";
  const playText = pauseButton.dataset.playLabel || "Play lights";
  function lookLabel(name) {
    const key = "label" + name.charAt(0).toUpperCase() + name.slice(1);
    return (label && label.dataset[key]) || LOOKS[name].label;
  }

  let season = hero.dataset.lights === "switch" ? seasonOn(new Date()) : hero.dataset.lights;
  let paused = reduceMotion.matches;
  let width = 0, height = 0, scale = 1;
  let swags = [], bulbs = [];
  let pointer = null;
  let running = false, onScreen = true, lastFrame = 0, pendingDraw = false;

  // The app's listed season windows (Seasons.swift): Halloween 25 Sep–1 Nov, New Year 26 Dec–1 Jan.
  function seasonOn(date) {
    const month = date.getMonth() + 1, day = date.getDate();
    if ((month === 9 && day >= 25) || month === 10 || (month === 11 && day === 1)) return "halloween";
    if ((month === 12 && day >= 26) || (month === 1 && day === 1)) return "newyear";
    return "winter";
  }

  // A seeded generator keeps the hand-hung string the same across redraws and season changes.
  function seeded(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hangString() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width; height = rect.height;
    scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);

    const random = seeded(20271006);
    const spacing = width < 600 ? 150 : Math.max(170, Math.min(250, width / 6));
    const count = Math.max(2, Math.round(width / spacing));
    const step = (width + 12) / count;
    const hooks = [];
    for (let i = 0; i <= count; i++) hooks.push({ x: -6 + i * step, y: 3 + random() * 5 });

    const look = LOOKS[season];
    swags = []; bulbs = [];
    let index = 0;
    for (let i = 0; i < count; i++) {
      const a = hooks[i], b = hooks[i + 1];
      const sag = 36 * (step / 220) * (0.82 + random() * 0.36);
      const c = { x: (a.x + b.x) / 2 + (random() - 0.5) * step * 0.12, y: (a.y + b.y) / 2 + 2 * sag };
      swags.push([a, c, b]);
      const perSwag = Math.max(3, Math.round(step / 50));
      for (let j = 0; j < perSwag; j++) {
        const t = (j + 0.5) / perSwag, u = 1 - t;
        const dx = 2 * u * (c.x - a.x) + 2 * t * (b.x - c.x);
        const dy = 2 * u * (c.y - a.y) + 2 * t * (b.y - c.y);
        bulbs.push({
          x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
          y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
          lean: Math.atan2(dy, dx) * 0.4 + (random() - 0.5) * 0.14,
          rgb: toRGB(look.colors[index % look.colors.length]),
          phase: random() * Math.PI * 2,
          speed: 0.85 + random() * 0.3,
          presence: 1
        });
        index++;
      }
    }
  }

  function toRGB(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")"; }
  function mix(c, target, amount) { return c.map(function (v) { return Math.round(v + (target - v) * amount); }); }

  const GLASS = {
    candle: (function () { const p = new Path2D(); p.moveTo(0, 7); p.bezierCurveTo(5.6, 11, 6.2, 18, 0, 26.5); p.bezierCurveTo(-6.2, 18, -5.6, 11, 0, 7); return p; })(),
    globe: (function () { const p = new Path2D(); p.arc(0, 15, 7.6, 0, Math.PI * 2); return p; })(),
    pumpkin: (function () { const p = new Path2D(); p.ellipse(0, 14.5, 9.6, 7.4, 0, 0, Math.PI * 2); return p; })()
  };

  // See through, as in the app: bulbs near the pointer fade, and come back when it leaves.
  function targetPresence(bulb) {
    if (!pointer) return 1;
    const d = Math.hypot(pointer.x - bulb.x, pointer.y - (bulb.y + 15));
    const t = Math.min(1, Math.max(0, (d - SEE_THROUGH_RADIUS * 0.35) / SEE_THROUGH_RADIUS));
    return SEE_THROUGH_FLOOR + (1 - SEE_THROUGH_FLOOR) * t * t * (3 - 2 * t);
  }

  function drawBulb(bulb, level, look) {
    const presence = bulb.presence;
    const centre = look.shape === "candle" ? 16 : 15;
    ctx.save();
    ctx.translate(bulb.x, bulb.y);
    ctx.rotate(bulb.lean);

    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(0, centre, 0, 0, centre, 30);
    glow.addColorStop(0, rgba(bulb.rgb, 0.5 * level * presence));
    glow.addColorStop(1, rgba(bulb.rgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, centre, 30, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";

    ctx.globalAlpha = presence;
    ctx.fillStyle = look.cable;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-3.3, 0, 6.6, 7.5, 1.6); else ctx.rect(-3.3, 0, 6.6, 7.5);
    ctx.fill();

    const glass = ctx.createRadialGradient(-2, centre - 4, 0.5, 0, centre, 12);
    glass.addColorStop(0, rgba(mix(bulb.rgb, 255, 0.72), 0.62 + 0.38 * level));
    glass.addColorStop(0.45, rgba(bulb.rgb, 0.55 + 0.45 * level));
    glass.addColorStop(1, rgba(mix(bulb.rgb, 0, 0.45), 0.9));
    ctx.fillStyle = glass;
    ctx.fill(GLASS[look.shape]);

    if (look.shape === "pumpkin") {
      ctx.strokeStyle = rgba(mix(bulb.rgb, 0, 0.45), 0.7);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, 7.4); ctx.bezierCurveTo(-3.6, 10.5, -3.6, 18.5, 0, 21.8);
      ctx.moveTo(0, 7.4); ctx.bezierCurveTo(3.6, 10.5, 3.6, 18.5, 0, 21.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Returns true while a See through fade is still easing, so a paused string keeps drawing until it settles.
  function draw(now) {
    const look = LOOKS[season];
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.lineCap = "round";
    ctx.beginPath();
    swags.forEach(function (s, i) {
      if (i === 0) ctx.moveTo(s[0].x, s[0].y);
      ctx.quadraticCurveTo(s[1].x, s[1].y, s[2].x, s[2].y);
    });
    ctx.lineWidth = 2.3; ctx.strokeStyle = look.cable; ctx.stroke();
    ctx.lineWidth = 0.7; ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.stroke();

    const seconds = now / 1000;
    const easing = reduceMotion.matches ? 1 : 0.25;
    let settling = false;
    bulbs.forEach(function (bulb) {
      const target = targetPresence(bulb);
      bulb.presence += (target - bulb.presence) * easing;
      if (Math.abs(target - bulb.presence) > 0.01) settling = true; else bulb.presence = target;
      const level = paused ? 1 : 0.74 + 0.26 * Math.sin(seconds * bulb.speed * (2 * Math.PI / GLOW_PERIOD_S) + bulb.phase);
      drawBulb(bulb, level, look);
    });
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
    redraw();
  }
  function setPaused(value) {
    paused = value;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? playText : pauseText;
    if (paused) { stop(); redraw(); } else { start(); }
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
  pauseButton.addEventListener("click", function () { setPaused(!paused); });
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
