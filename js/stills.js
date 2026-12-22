// The chapter stills play their look's pattern while on screen, unless the visitor picks Steady; under Reduce Motion they stay as bulbs.js painted them.
(function () {
  "use strict";
  const B = window.MirabulbBulbs, P = window.MirabulbPatterns;
  if (!B || !P || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const PATTERN = { "classic-warm": "twinkle", "holly": "alternate", "candy-cane": "chase", "icy-blue": "sparkle",
    "gold-and-silver": "sparkle", "pumpkin-patch": "haunted", "bats": "flicker", "ghosts": "glow" };
  const tiles = new Map();

  // Lays the string out as bulbs.js's still does, then keeps the cord on its own canvas so a frame only redraws bulbs.
  function build(canvas) {
    const theme = B.THEMES[canvas.dataset.theme], rect = canvas.getBoundingClientRect();
    if (!theme || !rect.width) return null;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * scale);
    canvas.height = Math.round(rect.height * scale);
    const size = Math.min(rect.height * 0.3, rect.width / 6.5), cordWidth = size / 7;
    const swags = Math.max(1, Math.round(rect.width / (size * 6.8)));
    const string = B.layout({ width: rect.width, swagWidth: rect.width / swags, sag: 0.13, top: rect.height * 0.14, perSwag: 3, seed: 7 });
    const cord = document.createElement("canvas");
    cord.width = canvas.width;
    cord.height = canvas.height;
    const cordContext = cord.getContext("2d");
    cordContext.setTransform(scale, 0, 0, scale, 0, 0);
    B.drawCord(cordContext, string.path, cordWidth, theme.cable, scale);
    const bulbs = string.points.map(function (p, i) {
      return { x: p.x, y: p.y, level: 1, presence: 1, sprite: B.prepare({ shape: theme.shape, size: size, scale: scale,
        color: theme.colors[i % theme.colors.length], cable: theme.cable, angle: p.angle, cordAngle: p.cordAngle, cordWidth: cordWidth }) };
    });
    const builder = P.builders[PATTERN[canvas.dataset.theme] || "twinkle"];
    const curves = builder(bulbs.map(function (b, i) { return { index: i, x: b.x }; }), Math.max(0.4, rect.width / 1440));
    return { scale: scale, cord: cord, bulbs: bulbs, curves: curves, width: rect.width };
  }

  function draw(canvas, tile, t) {
    const context = canvas.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(tile.cord, 0, 0);
    context.setTransform(tile.scale, 0, 0, tile.scale, 0, 0);
    tile.bulbs.forEach(function (b, i) { b.level = steady() ? 1 : Math.max(0, Math.min(1, tile.curves[i](t))); });
    B.drawBulbs(context, tile.bulbs);
  }

  const onScreen = new Set();
  const steady = function () { return document.documentElement.classList.contains("lights-steady"); };
  let running = false;
  function drawAll(now) {
    onScreen.forEach(function (canvas) {
      let tile = tiles.get(canvas);
      if (!tile || tile.width !== canvas.getBoundingClientRect().width) {
        tile = build(canvas);
        if (!tile) return;
        tiles.set(canvas, tile);
      }
      draw(canvas, tile, now / 1000);
    });
  }
  // Runs only while a look is on screen, and stops after one last frame with every bulb lit when the visitor picks Steady.
  function frame(now) {
    drawAll(now);
    running = onScreen.size > 0 && !steady();
    if (running) requestAnimationFrame(frame);
  }
  function start() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }

  const watcher = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) onScreen.add(entry.target); else onScreen.delete(entry.target);
    });
    start();
  });
  document.querySelectorAll("canvas[data-theme]").forEach(function (canvas) { watcher.observe(canvas); });
  document.addEventListener("lightschange", start);
})();
