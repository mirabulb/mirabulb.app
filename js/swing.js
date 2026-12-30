// The first screen's string: the app's bulbs (bulbs.js) in the app's patterns (patterns.js), changing theme and pattern
// every few seconds, or at once on a click, a tap or a swipe. It always stirs a little, and it runs from the pointer or a
// finger: a playful take on the app's Swing (PointerSwing.swift). Without JavaScript the picture under the canvas shows.
// It says "lookchange" with a look's number as that look starts to fade in, and hangs the one a "looktake" event names.
(function () {
  "use strict";

  const screen = document.querySelector("[data-swing]");
  const canvas = screen && screen.querySelector("canvas"), ctx = canvas && canvas.getContext("2d");
  if (!ctx) return;
  const button = screen.querySelector(".pause");
  const drawing = window.MirabulbBulbs;
  // "holly:wave" hangs Holly in the Wave pattern.
  const looks = screen.dataset.swing.split(" ").map(function (look) {
    const parts = look.split(":");
    return { theme: parts[0], pattern: parts[1] || "drift" };
  });

  const FRAME_MS = 1000 / 30;             // The app's frame cap.
  const EARLY_MS = 1;                     // Refreshes can come a hair early; without this most frames wait for one more.
  const THEME_S = Number(screen.dataset.seconds) || 6, FADE_S = 1;
  const ASKED_PACE = 2;                   // A look asked for fades in twice as fast. Asking again waits for it, so the lights never flash.
  const EASE_S = 1;                       // Start steady and ease in, as the app does (branding.md, Motion), and back out.
  const WIDEST = 28 * Math.PI / 180;      // The app's bulbs swing up to 42°.
  // How deep a swag hangs, by its width, how wide it is, in bulb sizes, and its bulbs. Version 1.11's drawing has its own.
  const HANG = drawing.HANG || { sag: 0.14, swagBulbs: 5.8, perSwag: 3 };
  const SAG = HANG.sag;
  const BREEZE = 4 * Math.PI / 180;       // How far the bulbs stir with nobody near.
  const RUN = 1.5, DROP = 0.3;            // How far the string runs from the pointer, and how far down at most, in bulb sizes.
  const BULB_LENGTH = 1.5;                // Holder and glow included, in bulb sizes: a small screen has less room to drop.
  const STARTLED_S = 0.6;                 // How long the string keeps away from a finger that has left.
  const SWIPE = 40, TAP = 10;             // In CSS pixels.
  const REACH = 240;                      // How near the pointer has to come, in CSS pixels.
  const FULL_PUSH = 40;                   // Nearer than this it pushes as hard as it can.
  const SIDE_MARGIN = 0.15;               // How far past a bulb's middle, in bulb sizes, before it swings to the other side.
  const PUSH_PACE = 12, PUSH_DAMPING = 0.6;
  const PACE = 7, DAMPING = 0.16;         // A free pendulum: about 0.9 s a swing, keeping a third of each one.
  const CORD_PACE = 7, CORD_DAMPING = 0.3;
  const SETTLING = 1;                     // The damping while Pause brings the string to rest: upright in about EASE_S, with no swing past it.
  const FLOOR = 0.6;                      // The pattern stays bright, so the first look at the lights is of lit ones.
  const STEP_S = 1 / 120;
  const STILL_ANGLE = 0.001, STILL_SPEED = 0.01, STILL_SHIFT = 0.05;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const layer = document.createElement("canvas"), layerContext = layer.getContext("2d");
  let held = reduceMotion.matches;
  let motion = 0;                         // From 0, lit and still, to 1, the pattern in full.
  let onScreen = true, running = false, lastFrame = 0, clock = 0;
  let width = 0, height = 0, scale = 1, size = 0, step = 0, top = 0;
  let current = 0, coming = 1 % looks.length, shownFor = 0, told = 0, pace = 1, levels = [];
  let bulbs = [], swags = [], sprites = {};
  let pointer = null, leaving = 0, press = null, lastScroll = window.scrollY;

  function clamp(value, limit) { return Math.max(-limit, Math.min(limit, value)); }

  function hang() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    width = rect.width; height = rect.height;
    scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = layer.width = Math.round(width * scale);
    canvas.height = layer.height = Math.round(height * scale);
    top = parseFloat(getComputedStyle(screen).getPropertyValue("--bar")) * parseFloat(getComputedStyle(document.documentElement).fontSize);
    size = Math.max(44, Math.min(width / 17, height * 0.17));
    if (drawing.loopHeight) top += drawing.loopHeight(size / 7) + 2;
    const string = drawing.layout({ width: width, swagWidth: size * HANG.swagBulbs, sag: SAG, top: top, perSwag: HANG.perSwag, cordWidth: size / 7, seed: 20271006 });
    const count = string.points.length / HANG.perSwag;
    step = width / count;
    swags = Array.from({ length: count }, function () { return { shift: 0, speed: 0, lift: 0, liftSpeed: 0 }; });
    bulbs = string.points.map(function (point, index) {
      const share = (point.x % step) / step;
      return { index: index, x: point.x, y: point.y, restX: point.x, restY: point.y, lean: point.angle, cordAngle: point.cordAngle,
               follow: 2 * share * (1 - share), swag: Math.floor(index / HANG.perSwag), swing: 0, speed: 0, side: 0, presence: 1, level: 1 };
    });
    sprites = {};
    levels = looks.map(function (look) {
      return window.MirabulbPatterns.builders[look.pattern](bulbs, Math.max(0.4, width / 1440));
    });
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
    const depth = 2 * SAG * step;
    if (drawing.cordOf) {
      return drawing.cordOf(swags.map(function (swag, i) { return { x: (i + 0.5) * step + swag.shift, y: top + depth + swag.lift }; }), step, top, size / 7);
    }
    const path = new Path2D();
    path.moveTo(0, top);
    swags.forEach(function (swag, i) { path.quadraticCurveTo((i + 0.5) * step + swag.shift, top + depth + swag.lift, (i + 1) * step, top); });
    return path;
  }

  function eased(share) { return share * share * (3 - 2 * share); }

  function fading() { return looks.length > 1 && shownFor > THEME_S - FADE_S; }

  function drawTheme(context, name, path) {
    const theme = spritesOf(name);
    bulbs.forEach(function (bulb, i) { bulb.sprite = theme[i]; });
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    drawing.drawCord(context, path, size / 7, drawing.THEMES[name].cable, scale);
    drawing.drawBulbs(context, bulbs);
  }

  // Adds a share of a whole theme. The two shares of a fade add up to one, so the cord and glass stay solid through it.
  function addTheme(name, path, share) {
    drawTheme(layerContext, name, path);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = share;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  function draw() {
    const path = cordPath(), depth = eased(motion);
    const into = fading() ? eased((shownFor - (THEME_S - FADE_S)) / FADE_S) : 0;
    bulbs.forEach(function (bulb) {
      bulb.x = bulb.restX + bulb.follow * swags[bulb.swag].shift;
      bulb.y = bulb.restY + bulb.follow * swags[bulb.swag].lift;
      const now = levels[current][bulb.index](clock), next = into ? levels[coming][bulb.index](clock) : now;
      bulb.level = 1 - depth * (1 - FLOOR) * (1 - (now + into * (next - now)));
    });
    if (!into) return drawTheme(ctx, looks[current].theme, path);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    addTheme(looks[current].theme, path, 1 - into);
    addTheme(looks[coming].theme, path, into);
  }

  // From 0 to 1, how hard the pointer pushes a bulb; it also picks the side the bulb leans to, as PointerSwing does.
  function pushOn(bulb) {
    if (!pointer || held) { bulb.side = 0; return 0; }
    const away = bulb.x - pointer.x, distance = Math.hypot(away, bulb.y + size * 0.75 - pointer.y);
    const near = 1 - Math.min(1, Math.max(0, (distance - FULL_PUSH) / (REACH - FULL_PUSH)));
    if (!near) bulb.side = 0;
    else if (!bulb.side) bulb.side = away >= 0 ? 1 : -1;
    else if (bulb.side * away < -SIDE_MARGIN * size) bulb.side = -bulb.side;
    return near * near * (3 - 2 * near);
  }

  function swingOn(seconds) {
    const freeDamping = held ? SETTLING : DAMPING, cordDamping = held ? SETTLING : CORD_DAMPING;
    const flat = -2 * SAG * step * 0.85, room = height - top - SAG * step - BULB_LENGTH * size;
    const lowest = Math.max(0, Math.min(2 * DROP * size, 2 * room));
    for (let left = seconds; left > 0; left -= STEP_S) {
      const dt = Math.min(left, STEP_S);
      const aside = swags.map(function () { return 0; }), away = swags.map(function () { return 0; });
      bulbs.forEach(function (bulb) {
        const push = pushOn(bulb), pace = PACE + (PUSH_PACE - PACE) * push, damping = freeDamping + (PUSH_DAMPING - freeDamping) * push;
        const breeze = motion * BREEZE * Math.sin(1.7 * clock - bulb.restX / 170) * (1 - push);
        // Clockwise is positive here, so a bulb pushed to the right turns the other way.
        bulb.speed += dt * (pace * pace * (breeze - WIDEST * push * bulb.side - bulb.swing) - 2 * damping * pace * bulb.speed);
        bulb.swing = clamp(bulb.swing + dt * bulb.speed, WIDEST);
        aside[bulb.swag] -= bulb.swing * size * 0.6;
        if (!push) return;
        const x = bulb.x - pointer.x, y = bulb.y + size * 0.75 - pointer.y, distance = Math.max(1, Math.hypot(x, y));
        aside[bulb.swag] += push * RUN * size * x / distance;
        away[bulb.swag] += push * RUN * size * y / distance;
      });
      swags.forEach(function (swag, i) {
        swag.speed += dt * (CORD_PACE * CORD_PACE * (aside[i] - swag.shift) - 2 * cordDamping * CORD_PACE * swag.speed);
        swag.shift = clamp(swag.shift + dt * swag.speed, step * 0.14);
        swag.liftSpeed += dt * (CORD_PACE * CORD_PACE * (away[i] - swag.lift) - 2 * cordDamping * CORD_PACE * swag.liftSpeed);
        swag.lift = Math.max(flat, Math.min(lowest, swag.lift + dt * swag.liftSpeed));
      });
    }
    bulbs.forEach(function (bulb) {
      if (Math.abs(bulb.swing) < STILL_ANGLE && Math.abs(bulb.speed) < STILL_SPEED) bulb.swing = bulb.speed = 0;
    });
  }

  // Scrolling or a tap shakes the string as a knock on its hooks would: neighbours swing a little out of step.
  function knock(strength) {
    if (running && !held) bulbs.forEach(function (bulb) { bulb.speed += strength * Math.sin(bulb.index * 1.9 + 1); });
  }

  function hangsStill() {
    return bulbs.every(function (bulb) { return !bulb.swing && !bulb.speed; })
      && swags.every(function (swag) { return Math.abs(swag.shift) < STILL_SHIFT && Math.abs(swag.lift) < STILL_SHIFT; });
  }

  // Pause lets a change of theme finish, so the string never stops as a mix of two.
  function settled() { return held && motion === 0 && !fading() && hangsStill(); }

  function frame(now) {
    if (!running) return;
    if (now - lastFrame >= FRAME_MS - EARLY_MS) {
      const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      clock += elapsed;
      const change = held && reduceMotion.matches ? 1 : elapsed / EASE_S;
      motion = held ? Math.max(0, motion - change) : Math.min(1, motion + change);
      if (!held || fading()) shownFor += elapsed * pace;
      tell();
      if (looks.length > 1 && shownFor >= THEME_S) {
        shownFor = 0;
        pace = 1;
        current = coming;
        coming = (current + 1) % looks.length;
      }
      if (leaving && (leaving -= elapsed) <= 0) { leaving = 0; pointer = null; }
      swingOn(elapsed);
      draw();
      if (settled()) { running = false; return; }
    }
    requestAnimationFrame(frame);
  }

  function update() {
    button.textContent = held ? button.dataset.labelPlay : button.dataset.labelPause;
    button.title = button.textContent;
    button.classList.toggle("paused", held);
    const moves = !settled() && onScreen && !document.hidden;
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
    leaving = 0;
  }

  // Says once per change which look is coming.
  function tell() {
    if (!fading() || told === coming) return;
    told = coming;
    screen.dispatchEvent(new CustomEvent("lookchange", { detail: coming }));
  }

  // Fades to the look before or after this one.
  function change(by) { take((current + by + looks.length) % looks.length); }

  function take(look) {
    if (fading() || look === current) return;
    coming = look;
    shownFor = THEME_S - FADE_S * 0.99;
    pace = ASKED_PACE;
    update();
  }

  screen.addEventListener("pointermove", follow);
  screen.addEventListener("pointerdown", function (event) {
    follow(event);
    knock(1.6);
    // Links and buttons keep their own click, and dragging a mouse over the words selects them.
    press = event.target.closest("a, button") || !event.isPrimary || event.button ? null : { x: event.clientX, y: event.clientY };
  });
  screen.addEventListener("pointerup", function (event) {
    if (event.pointerType !== "mouse") leaving = STARTLED_S;
    if (!press) return;
    const x = event.clientX - press.x, y = event.clientY - press.y;
    press = null;
    if (Math.hypot(x, y) < TAP) change(1);
    else if (Math.abs(x) > SWIPE && Math.abs(x) > 1.5 * Math.abs(y) && getSelection().isCollapsed) change(x < 0 ? 1 : -1);
  });
  screen.addEventListener("looktake", function (event) { take(event.detail); });
  screen.addEventListener("pointercancel", function () { press = null; leaving = STARTLED_S; });
  screen.addEventListener("pointerleave", function (event) { if (event.pointerType === "mouse") pointer = press = null; });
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
