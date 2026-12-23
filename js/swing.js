// The first screen's string: the app's bulbs (bulbs.js) in a slow pattern (patterns.js), changing theme every few seconds.
// It sways a little when the pointer or a finger passes, or when the page scrolls: a hint of the app's Swing
// (PointerSwing.swift), at about a third of its angle, so it never competes with the words. Without JavaScript the
// picture under the canvas shows.
(function () {
  "use strict";

  const screen = document.querySelector("[data-swing]");
  const canvas = screen && screen.querySelector("canvas"), ctx = canvas && canvas.getContext("2d");
  if (!ctx) return;
  const button = screen.querySelector(".pause");
  const drawing = window.MirabulbBulbs;
  const themes = screen.dataset.swing.split(" ");

  const FRAME_MS = 1000 / 30;             // The app's frame cap.
  const THEME_S = 6, FADE_S = 1;
  const WIDEST = 16 * Math.PI / 180;      // The app's bulbs swing up to 42°.
  const REACH = 240;                      // How near the pointer has to come, in CSS pixels.
  const FULL_PUSH = 40;                   // Nearer than this it pushes as hard as it can.
  const SIDE_MARGIN = 0.15;               // How far past a bulb's middle, in bulb sizes, before it swings to the other side.
  const PUSH_PACE = 12, PUSH_DAMPING = 0.6;
  const PACE = 7, DAMPING = 0.16;         // A free pendulum: about 0.9 s a swing, keeping a third of each one.
  const CORD_PACE = 5, CORD_DAMPING = 0.2;
  const FLOOR = 0.6;                      // The pattern stays bright, so the first look at the lights is of lit ones.
  const STEP_S = 1 / 120;
  const STILL_ANGLE = 0.001, STILL_SPEED = 0.01;

  let held = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let onScreen = true, running = false, lastFrame = 0, clock = 0;
  let width = 0, height = 0, scale = 1, size = 0, step = 0, top = 0;
  let current = 0, shownFor = 0, levels = [];
  let bulbs = [], swags = [], sprites = {};
  let pointer = null, lastScroll = window.scrollY;

  function clamp(value, limit) { return Math.max(-limit, Math.min(limit, value)); }

  function hang() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    width = rect.width; height = rect.height;
    scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    top = parseFloat(getComputedStyle(screen).getPropertyValue("--bar")) * parseFloat(getComputedStyle(document.documentElement).fontSize);
    size = Math.max(44, Math.min(width / 17, height * 0.17));
    const string = drawing.layout({ width: width, swagWidth: size * 7.6, sag: 0.13, top: top, perSwag: 3, seed: 20271006 });
    const count = string.points.length / 3;
    step = width / count;
    swags = Array.from({ length: count }, function () { return { shift: 0, speed: 0 }; });
    bulbs = string.points.map(function (point, index) {
      const share = (point.x % step) / step;
      return { index: index, x: point.x, y: point.y, restX: point.x, lean: point.angle, cordAngle: point.cordAngle,
               follow: 2 * share * (1 - share), swag: Math.floor(index / 3), swing: 0, speed: 0, side: 0, presence: 1, level: 1 };
    });
    sprites = {};
    levels = window.MirabulbPatterns.builders.drift(bulbs, Math.max(0.4, width / 1440));
    draw();
  }

  // Each theme's bulbs are drawn once, when it first hangs.
  function spritesOf(name) {
    if (!sprites[name]) {
      const theme = drawing.THEMES[name];
      sprites[name] = bulbs.map(function (bulb, index) {
        return drawing.prepare({ shape: theme.shape, size: size, scale: scale, color: theme.colors[index % theme.colors.length],
                                 cable: theme.cable, angle: bulb.lean, cordAngle: bulb.cordAngle, cordWidth: size / 7 });
      });
    }
    return sprites[name];
  }

  // A string moves only between its hooks, most at its belly.
  function cordPath() {
    const path = new Path2D(), depth = 0.26 * step;
    path.moveTo(0, top);
    swags.forEach(function (swag, i) { path.quadraticCurveTo((i + 0.5) * step + swag.shift, top + depth, (i + 1) * step, top); });
    return path;
  }

  function drawTheme(name, path, alpha) {
    const theme = spritesOf(name);
    bulbs.forEach(function (bulb, i) { bulb.sprite = theme[i]; bulb.presence = alpha; });
    ctx.globalAlpha = alpha;
    drawing.drawCord(ctx, path, size / 7, drawing.THEMES[name].cable, scale);
    ctx.globalAlpha = 1;
    drawing.drawBulbs(ctx, bulbs);
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const path = cordPath(), into = Math.max(0, (shownFor - (THEME_S - FADE_S)) / FADE_S);
    bulbs.forEach(function (bulb) {
      bulb.x = bulb.restX + bulb.follow * swags[bulb.swag].shift;
      bulb.level = FLOOR + (1 - FLOOR) * levels[bulb.index](clock);
    });
    drawTheme(themes[current], path, 1 - into);
    if (into > 0) drawTheme(themes[(current + 1) % themes.length], path, into);
  }

  // From 0 to 1, how hard the pointer pushes a bulb; it also picks the side the bulb leans to, as PointerSwing does.
  function pushOn(bulb) {
    if (!pointer) { bulb.side = 0; return 0; }
    const away = bulb.x - pointer.x, distance = Math.hypot(away, bulb.y + size * 0.75 - pointer.y);
    const near = 1 - Math.min(1, Math.max(0, (distance - FULL_PUSH) / (REACH - FULL_PUSH)));
    if (!near) bulb.side = 0;
    else if (!bulb.side) bulb.side = away >= 0 ? 1 : -1;
    else if (bulb.side * away < -SIDE_MARGIN * size) bulb.side = -bulb.side;
    return near * near * (3 - 2 * near);
  }

  function swingOn(seconds) {
    for (let left = seconds; left > 0; left -= STEP_S) {
      const dt = Math.min(left, STEP_S), tug = swags.map(function () { return 0; });
      bulbs.forEach(function (bulb) {
        const push = pushOn(bulb), pace = PACE + (PUSH_PACE - PACE) * push, damping = DAMPING + (PUSH_DAMPING - DAMPING) * push;
        // Clockwise is positive here, so a bulb pushed to the right turns the other way.
        bulb.speed += dt * (pace * pace * (-WIDEST * push * bulb.side - bulb.swing) - 2 * damping * pace * bulb.speed);
        bulb.swing = clamp(bulb.swing + dt * bulb.speed, WIDEST);
        tug[bulb.swag] -= bulb.swing * size * 0.6;
      });
      swags.forEach(function (swag, i) {
        swag.speed += dt * (CORD_PACE * CORD_PACE * (tug[i] - swag.shift) - 2 * CORD_DAMPING * CORD_PACE * swag.speed);
        swag.shift = clamp(swag.shift + dt * swag.speed, step * 0.05);
      });
    }
    bulbs.forEach(function (bulb) {
      if (Math.abs(bulb.swing) < STILL_ANGLE && Math.abs(bulb.speed) < STILL_SPEED) bulb.swing = bulb.speed = 0;
    });
  }

  // Scrolling or a tap shakes the string as a knock on its hooks would: neighbours swing a little out of step.
  function knock(strength) {
    if (running) bulbs.forEach(function (bulb) { bulb.speed += strength * Math.sin(bulb.index * 1.9 + 1); });
  }

  function frame(now) {
    if (!running) return;
    if (now - lastFrame >= FRAME_MS) {
      const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      clock += elapsed;
      shownFor += elapsed;
      if (shownFor >= THEME_S) {
        shownFor -= THEME_S;
        current = (current + 1) % themes.length;
      }
      swingOn(elapsed);
      draw();
    }
    requestAnimationFrame(frame);
  }

  function update() {
    button.textContent = held ? button.dataset.labelPlay : button.dataset.labelPause;
    button.title = button.textContent;
    button.classList.toggle("paused", held);
    const moves = !held && onScreen && !document.hidden;
    if (moves && !running) {
      running = true;
      lastFrame = performance.now();
      requestAnimationFrame(frame);
    }
    running = moves;
  }

  function follow(event) {
    const rect = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  screen.addEventListener("pointermove", follow);
  screen.addEventListener("pointerdown", function (event) { if (event.pointerType !== "mouse") knock(0.8); });
  ["pointerleave", "pointercancel"].forEach(function (name) { screen.addEventListener(name, function () { pointer = null; }); });
  screen.addEventListener("pointerup", function (event) { if (event.pointerType !== "mouse") pointer = null; });
  window.addEventListener("scroll", function () {
    knock(clamp((window.scrollY - lastScroll) / 120, 0.35));
    lastScroll = window.scrollY;
  }, { passive: true });
  document.addEventListener("visibilitychange", update);
  button.addEventListener("click", function () { held = !held; update(); });
  new ResizeObserver(hang).observe(canvas);
  new IntersectionObserver(function (entries) { onScreen = entries[0].isIntersecting; update(); }).observe(canvas);

  screen.classList.add("drawn");
  button.hidden = false;
  update();
})();
