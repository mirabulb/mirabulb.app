// The hero's string of lights: the app's bulbs (bulbs.js) and patterns (patterns.js) on a hand-hung string.
(function () {
  "use strict";

  const hero = document.querySelector("[data-lights]");
  if (!hero) return;
  const canvas = hero.querySelector(".hero-lights");
  const ctx = canvas.getContext("2d");
  const controls = hero.querySelector(".controls");
  const label = hero.querySelector("[data-lights-label]");
  const picks = controls.querySelector(".picks");
  const pauseButton = controls.querySelector(".pause");
  const nowPlaying = controls.querySelector(".now");
  const shuffleButton = controls.querySelector(".shuffle");
  const shuffled = controls.querySelector("[role='status']");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // The looks a page can hang, by season; their colours and shapes are in bulbs.js.
  const LOOKS = {
    winter: ["classic-warm", "holly", "candy-cane", "icy-blue"],
    newyear: ["gold-and-silver"],
    halloween: ["pumpkin-patch", "bats", "ghosts"]
  };
  // The app's own theme and pattern names, kept in English on every page like its other labels.
  const LOOK_NAMES = {
    "classic-warm": "Classic Warm", "holly": "Holly", "candy-cane": "Candy Cane", "icy-blue": "Icy Blue",
    "gold-and-silver": "Gold and Silver", "pumpkin-patch": "Pumpkin Patch", "bats": "Bats", "ghosts": "Ghosts"
  };
  const FRAME_MS = 1000 / 30;          // The app's frame cap.
  const EARLY_MS = 1;                  // Refreshes can come a hair early; without this most frames wait for one more.
  const EASE_S = 1;                    // Start steady and ease in, as the app does (branding.md, Motion), and back out.
  // The hero plays by itself, so each season loops three of the app's calmer patterns. Scored for the hero on
  // 21 Dec 2026: Sparkle, Drift and Twinkle lead; Chase and Fade are too busy or too dark beside the headline.
  const PLAYLISTS = {
    winter: [["twinkle", 12], ["drift", 16], ["sparkle", 14]],
    newyear: [["sparkle", 14], ["drift", 16], ["wave", 12]],
    halloween: [["haunted", 16], ["drift", 14], ["sparkle", 12]]
  };
  const PATTERN_NAMES = { twinkle: "Twinkle", drift: "Drift", sparkle: "Sparkle", wave: "Wave", glow: "Glow", haunted: "Haunted" };
  const CROSS_FADE_S = 1.5;
  const LOOK_FADE_S = 0.6;
  const TURN_S = 6;                    // How long a look hangs before the lights shuffle by themselves.
  const SEE_THROUGH_RADIUS = 80;
  const SEE_THROUGH_FLOOR = 0.15;

  const looks = hero.dataset.lights === "switch" ? [].concat(LOOKS.winter, LOOKS.newyear, LOOKS.halloween) : LOOKS[hero.dataset.lights];
  let look = LOOKS[hero.dataset.lights === "switch" ? seasonOn(new Date()) : hero.dataset.lights][0];
  let deck = [];         // The looks Shuffle has left, so it shows every one before any comes back.
  let outgoing = null;   // { picture, since }: the look before, fading out over the new one
  let paused = reduceMotion.matches;
  let shufflesItself = !reduceMotion.matches;  // Until a look is picked by hand, so nobody's choice is taken away.
  let turn = 0;          // Seconds this look has hung while its lights played on screen.
  let width = 0, height = 0, scale = 1;
  let cord = null, bulbs = [], motion = 0, lastDraw = null;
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

    // Larger than the app's default bulb (28 pt), so the glass reads as glass; the cord keeps its share.
    // Grows with the root font size, which the TV steps raise, so the string keeps its weight beside the headline.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    const size = (width < 600 ? 28 : Math.max(32, Math.min(44, width / 34))) * rem;
    const cordWidth = size / 7;
    const theme = window.MirabulbBulbs.THEMES[look];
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
    showPattern();
  }

  function playlist() {
    return PLAYLISTS[Object.keys(LOOKS).find(function (season) { return LOOKS[season].includes(look); })];
  }

  // Under the string: which look hangs there, and the pattern it plays. Steady is the app's name for a string held still.
  function showPattern() {
    const pattern = paused || !playing ? controls.dataset.labelSteady : PATTERN_NAMES[playing.pattern];
    nowPlaying.textContent = LOOK_NAMES[look];
    const detail = document.createElement("span");
    detail.textContent = " · " + pattern;
    nowPlaying.append(detail);
  }

  // One bulb per look, drawn as the hero draws it, to pick from.
  // Icy Blue starts with a white bulb, so it shows its second colour to earn its name.
  function pickColor(name, theme) { return theme.colors[name === "icy-blue" ? 1 : 0]; }
  function buildPicks() {
    const bulbsJs = window.MirabulbBulbs;
    looks.forEach(function (name) {
      const option = document.createElement("label"), input = document.createElement("input"), swatch = document.createElement("canvas");
      input.type = "radio";
      input.name = "look";
      input.value = name;
      input.setAttribute("aria-label", LOOK_NAMES[name]);
      option.title = LOOK_NAMES[name];
      option.append(input, swatch);
      picks.appendChild(option);
    });
    controls.hidden = false;
    picks.querySelectorAll("canvas").forEach(function (swatch, i) {
      const theme = bulbsJs.THEMES[looks[i]], box = swatch.getBoundingClientRect(), dots = 2;
      const size = box.height * 0.52, cordWidth = size / 8;
      swatch.width = box.width * dots;
      swatch.height = box.height * dots;
      const context = swatch.getContext("2d");
      context.setTransform(dots, 0, 0, dots, 0, 0);
      const string = bulbsJs.layout({ width: box.width, swagWidth: box.width, sag: 0.1, top: box.height * 0.16, perSwag: 1, seed: 7 });
      bulbsJs.drawCord(context, string.path, cordWidth, theme.cable, dots);
      bulbsJs.drawBulbs(context, string.points.map(function (point) {
        return { x: point.x, y: point.y, level: 1, presence: 1, sprite: bulbsJs.prepare({
          shape: theme.shape, size: size, scale: dots, color: pickColor(looks[i], theme), cable: theme.cable,
          angle: 0, cordAngle: 0, cordWidth: cordWidth }) };
      }));
    });
  }

  // Moves on to the next pattern in the season's loop once the current one has had its time.
  function advance(at) {
    if (playing && at - playing.since < playing.seconds) return;
    const list = playlist();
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

  // Returns true while a fade is still easing, so a steady string keeps drawing until it settles.
  function draw(now) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cord, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const seconds = now / 1000;
    const step = reduceMotion.matches ? 1 : Math.min(0.1, lastDraw === null ? 0 : seconds - lastDraw) / EASE_S;
    lastDraw = seconds;
    motion = paused ? Math.max(0, motion - step) : Math.min(1, motion + step);
    if (!paused) advance(seconds);
    const swing = motion * motion * (3 - 2 * motion);
    const easing = reduceMotion.matches ? 1 : 0.25;
    let settling = paused && motion > 0;
    bulbs.forEach(function (bulb) {
      const target = targetPresence(bulb);
      bulb.presence += (target - bulb.presence) * easing;
      if (Math.abs(target - bulb.presence) > 0.01) settling = true; else bulb.presence = target;
      bulb.level = !playing || motion === 0 ? 1 : 1 + (levelOf(bulb, seconds) - 1) * swing;
    });
    window.MirabulbBulbs.drawBulbs(ctx, bulbs);
    if (outgoing) {
      const left = 1 - (seconds - outgoing.since) / LOOK_FADE_S;
      if (left > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = Math.min(1, left);
        ctx.drawImage(outgoing.picture, 0, 0);
        ctx.globalAlpha = 1;
        settling = true;
      } else outgoing = null;
    }
    return settling;
  }

  function frame(now) {
    if (!running) return;
    if (now - lastFrame >= FRAME_MS - EARLY_MS) {
      const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      draw(now);
      if (shufflesItself) countTurn(elapsed);
    }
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

  function setLook(name) {
    if (cord && name !== look && !reduceMotion.matches) {
      const picture = document.createElement("canvas");
      picture.width = canvas.width;
      picture.height = canvas.height;
      picture.getContext("2d").drawImage(canvas, 0, 0);
      outgoing = { picture: picture, since: performance.now() / 1000 };
    }
    look = name;
    picks.querySelectorAll("input").forEach(function (input) { input.checked = input.value === name; });
    // The looks further down the page describe themselves in the page's language; a page without them gives the name.
    const described = document.querySelector("canvas.still[data-theme='" + name + "']");
    if (label && (described || cord)) label.setAttribute("aria-label", described ? described.getAttribute("aria-label") : LOOK_NAMES[name]);
    hangString();
    playing = null;
    showPattern();
    redraw();
  }

  // Hangs a look not seen yet, on one of its patterns. Paused stays paused: only Play starts the lights again.
  function shuffle() {
    if (!deck.length) deck = looks.slice();
    deck = deck.filter(function (name) { return name !== look; });
    setLook(deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    const list = playlist(), entry = list[Math.floor(Math.random() * list.length)];
    if (!paused) play(entry[0], entry[1], performance.now() / 1000);
    showTurn(0);
  }

  // The ring around Pause fills until the lights shuffle by themselves; Pause stops both.
  function showTurn(seconds) {
    turn = seconds;
    pauseButton.classList.toggle("counting", shufflesItself);
    pauseButton.style.setProperty("--turn", (turn / TURN_S).toFixed(3));
  }
  function countTurn(elapsed) {
    // Someone moving through the looks by keyboard isn't interrupted.
    if (picks.contains(document.activeElement)) return;
    if (turn + elapsed < TURN_S) showTurn(turn + elapsed); else shuffle();
  }

  // Pause and Play share one button, as on Apple's pages: two bars while the lights move, a triangle while they're still.
  function setPaused(value) {
    paused = value;
    pauseButton.textContent = paused ? controls.dataset.labelPlay : controls.dataset.labelPause;
    pauseButton.title = pauseButton.textContent;
    pauseButton.classList.toggle("paused", paused);
    showPattern();
    // The looks further down the page hold still with the string (stills.js).
    document.documentElement.classList.toggle("lights-steady", paused);
    document.dispatchEvent(new Event("lightschange"));
    if (paused) { stop(); redraw(); } else start();
  }

  hero.addEventListener("pointermove", function (event) {
    if (!finePointer.matches) return;
    const rect = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    redraw();
  });
  hero.addEventListener("pointerleave", function () { pointer = null; redraw(); });
  picks.addEventListener("change", function (event) {
    shufflesItself = false;
    showTurn(0);
    setLook(event.target.value);
  });
  pauseButton.addEventListener("click", function () { setPaused(!paused); });
  shuffleButton.title = shuffleButton.textContent;
  shuffleButton.addEventListener("click", function () {
    shufflesItself = !reduceMotion.matches;
    shuffle();
    // Only a pressed Shuffle is announced: a look that changes by itself would interrupt a screen reader.
    shuffled.textContent = LOOK_NAMES[look];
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

  // The first button gives way to two, so the keyboard and VoiceOver go to the first of them.
  const firstButton = hero.querySelector(".start");
  if (firstButton) firstButton.addEventListener("toggle", function () { if (firstButton.open) firstButton.querySelector("a").focus(); });

  buildPicks();
  setLook(look);
  setPaused(paused);
  showTurn(0);
})();
