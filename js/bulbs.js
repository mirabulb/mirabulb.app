// The app's bulbs, drawn in the browser: shapes from BulbPathBuilder.swift, glass and glow from
// BulbImageRenderer.swift, sockets and cord from CableShading.swift and SocketMount.swift. Each bulb is
// pre-rendered once into a few small canvases, as the app pre-renders its layers, so a frame only composes them.
// This is version 1.11's drawing: a filament in clear glass, a brass thread under the socket, a twisted cord that turns
// once round a brass pin at every hook (HookLoop.swift). It takes the
// place of _shared/js/bulbs.js, which draws the lights of the versions before it.
// Coordinates are y-down, in CSS pixels, from the point the bulb hangs from.
(function () {
  "use strict";

  // Each theme as Presets.swift defines it.
  const THEMES = {
    "classic-warm": { shape: "candle", colors: ["#F5C389"], cable: "#1F4D2B" },
    "classic-multicolor": { shape: "candle", colors: ["#FF2E2E", "#2FD15B", "#2F6BFF", "#FF8A1F", "#FFD43B"], cable: "#1F4D2B" },
    "holly": { shape: "candle", colors: ["#FF2119", "#3FE06A"], cable: "#1F4D2B" },
    "candy-cane": { shape: "globe", colors: ["#F21E26", "#FFFFFF"], cable: "#FFFFFF" },
    "icy-blue": { shape: "candle", colors: ["#CCE5FF", "#59A5FF"], cable: "#FFFFFF" },
    "gold-and-silver": { shape: "globe", colors: ["#FFC64C", "#DBE0EF"], cable: "#000000" },
    "pumpkin-patch": { shape: "pumpkin", colors: ["#FF7A1A"], cable: "#1F4D2B" },
    "bats": { shape: "bat", colors: ["#9B59FF", "#FF7A1A"], cable: "#000000" },
    "ghosts": { shape: "ghost", colors: ["#B39DFF", "#8CFF66"], cable: "#000000" },
    // Places, each with the lights that come with its picture (PlaceLooks.swift).
    "prague": { shape: "candle", colors: ["#FFC24A", "#FFEBC0", "#FFC24A", "#D8323A"], cable: "#C99A3E" },
    "new-york": { shape: "globe", colors: ["#F4F8FF", "#F4F8FF", "#F0B25E", "#F4F8FF", "#6FA0E8"], cable: "#C9CCD9" },
    "tokyo": { shape: "lantern", colors: ["#FF3A2E", "#FF3A2E", "#FFF0DA"], cable: "#000000" },
    "paris": { shape: "globe", colors: ["#FFE0A6", "#FFF3DC", "#FFE0A6", "#F6BFC2"], cable: "#C9CCD9" },
    "venice": { shape: "globe", colors: ["#27CFE0", "#FFB02E", "#E2284A", "#4F68F2"], cable: "#C99A3E" },
    "london": { shape: "globe", colors: ["#FFD592", "#FFD592", "#E5352F", "#9DB7DA"], cable: "#000000" }
  };

  const SOCKET_OVERLAP = 0.02;
  const BLOOM = 0.12;
  const GLOW_STRENGTH = { candle: 0.95, pumpkin: 1.05, bat: 1.35, lantern: 1.1 };
  const HAS_FILAMENT = { globe: true, candle: true };
  // Of the socket's height: the brass thread, as BulbPathBuilder.threadShare.
  const THREAD = 0.55, RINGS = 3;
  const TWIST_STEPS = 8;
  // The turn round a hook's pin, by its radius: how far the pin is above the crossing, and how much of that runs straight.
  const LOOP_RISE = 1.72, LOOP_SIDES = 0.55;
  const PIN_SHADE = "rgba(0,0,0,0.34)";
  const BRASS = { edge: "#5E4319", tones: ["#F6DC9A", "#C99A3E", "#7A5520"] };
  const SOCKET_SIZE = {
    globe: [0.25, 0.25], candle: [0.25, 0.25], pumpkin: [0.1, 0.16], bat: [0.09, 0.12], ghost: [0.12, 0.12], lantern: [0.12, 0.12]
  };
  const PUMPKIN_CARVED = "rgba(255,232,115,0.95)";
  const GHOST_EYES = "rgba(26,26,38,0.85)";

  // Colours as [r, g, b] from 0 to 255.
  function rgb(hex) { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function mix(a, b, t) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * t; }); }
  function css(c, alpha) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (alpha === undefined ? 1 : alpha) + ")"; }
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
  // The same hue, richer and a little darker (BulbImageRenderer.deepened).
  function deepened(c) {
    const high = Math.max.apply(null, c), low = Math.min.apply(null, c);
    if (!high) return c;
    const saturation = (high - low) / high, share = Math.min(1, Math.max(0, (saturation - 0.08) / 0.08));
    const hue = saturation > 0.08 ? c.map(function (v) { return (high - v) / (high - low); }) : [1, 0.6, 0];
    const deep = Math.max(saturation, 0.14 + 0.66 * share), bright = high * (saturation < 0.5 ? 0.66 + 0.24 * share : 0.78);
    return hue.map(function (v) { return bright * (1 - deep * v); });
  }
  function luminance(c) {
    const lin = c.map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  // The cord's and socket's colours, as CableShading.init derives them.
  function cordColours(hex) {
    const body = rgb(hex), l = luminance(body), nearBlack = l < 0.05, light = l > 0.7;
    const rim = light ? WHITE : mix(body, WHITE, nearBlack ? 0.45 : 0.6);
    return {
      body: body, light: light,
      lit: light ? body : mix(body, rim, nearBlack ? 0.55 : 0.42),
      dark: mix(body, BLACK, light ? 0.16 : 0.38),
      shade: mix(body, BLACK, 0.5)
    };
  }

  // MARK: Shapes, in the straight bulb's frame, `s` pixels big.

  function ellipse(p, cx, cy, rx, ry) { p.moveTo(cx + rx, cy); p.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); }

  function socketBox(shape, s) {
    const size = SOCKET_SIZE[shape];
    return { w: size[0] * s, h: size[1] * s };
  }

  // The glass outline and its bounding box, with an optional painted detail.
  function glass(shape, s) {
    const sock = socketBox(shape, s), top = sock.h - SOCKET_OVERLAP * s;
    const p = new Path2D();
    if (shape === "globe") {
      ellipse(p, 0, top + s / 2, s / 2, s / 2);
      return { path: p, box: [-s / 2, top, s, s], highlight: [0.31, 0.27] };
    }
    if (shape === "candle") {
      const w = 0.728 * s, h = s, x0 = -w / 2;
      p.moveTo(x0 + 0.675 * w, top);
      p.bezierCurveTo(x0 + w, top + 0.275 * h, x0 + 0.725 * w, top + h, 0, top + h);
      p.bezierCurveTo(x0 + 0.275 * w, top + h, x0, top + 0.275 * h, x0 + 0.325 * w, top);
      p.closePath();
      return { path: p, box: [x0, top, w, h], highlight: [0.31, 0.27] };
    }
    // The outlines below are in units of the bulb's size, y down from the hanging point, socket on.
    const u = function (v) { return v * s; };
    if (shape === "pumpkin") {
      ellipse(p, 0, u(0.5), u(0.24), u(0.36));
      ellipse(p, u(-0.21), u(0.52), u(0.26), u(0.32));
      ellipse(p, u(0.21), u(0.52), u(0.26), u(0.32));
      const face = new Path2D();
      [[-0.19, 0.48, -0.06, 0.48, -0.125, 0.36], [0.06, 0.48, 0.19, 0.48, 0.125, 0.36], [-0.04, 0.565, 0.04, 0.565, 0, 0.505]].forEach(function (t) {
        face.moveTo(u(t[0]), u(t[1])); face.lineTo(u(t[2]), u(t[3])); face.lineTo(u(t[4]), u(t[5])); face.closePath();
      });
      const mouth = new Path2D();
      mouth.moveTo(u(-0.23), u(0.6));
      mouth.quadraticCurveTo(0, u(0.72), u(0.23), u(0.6));
      mouth.quadraticCurveTo(0, u(0.88), u(-0.23), u(0.6));
      mouth.closePath();
      mouth.rect(u(-0.085), u(0.6), u(0.055), u(0.075));
      mouth.rect(u(0.03), u(0.6), u(0.055), u(0.075));
      return { path: p, box: [u(-0.47), u(0.14), u(0.94), u(0.72)], highlight: null, detail: [face, mouth], carved: true };
    }
    if (shape === "bat") {
      [1, -1].forEach(function (m) {
        const x = function (v) { return u(v) * m; };
        p.moveTo(x(0.05), u(0.25));
        p.bezierCurveTo(x(0.15), u(0.17), x(0.25), u(0.11), x(0.35), u(0.13));
        p.bezierCurveTo(x(0.45), u(0.15), x(0.55), u(0.15), x(0.6), u(0.22));
        p.quadraticCurveTo(x(0.5), u(0.28), x(0.47), u(0.42));
        p.quadraticCurveTo(x(0.4), u(0.31), x(0.31), u(0.4));
        p.quadraticCurveTo(x(0.24), u(0.33), x(0.16), u(0.44));
        p.quadraticCurveTo(x(0.1), u(0.36), x(0.05), u(0.42));
        p.closePath();
        p.moveTo(x(0.02), u(0.18)); p.lineTo(x(0.085), u(0.07)); p.lineTo(x(0.085), u(0.21)); p.closePath();
      });
      ellipse(p, 0, u(0.34), u(0.09), u(0.16));
      ellipse(p, 0, u(0.22), u(0.085), u(0.085));
      p.rect(u(-0.05), u(0.1), u(0.1), u(0.14));
      return { path: p, box: [u(-0.6), u(0.07), u(1.2), u(0.43)], highlight: null };
    }
    if (shape === "lantern") {
      const w = 0.165;
      [1, -1].forEach(function (m) {
        const x = function (v) { return u(v) * m; };
        p.moveTo(0, u(0.1)); p.lineTo(x(w), u(0.1)); p.lineTo(x(w), u(0.155));
        p.bezierCurveTo(x(0.33), u(0.17), x(0.42), u(0.275), x(0.42), u(0.405));
        p.bezierCurveTo(x(0.42), u(0.535), x(0.33), u(0.64), x(w), u(0.655));
        p.lineTo(x(w), u(0.71)); p.lineTo(x(0.035), u(0.71)); p.lineTo(x(0.035), u(0.765)); p.lineTo(x(0.085), u(1)); p.lineTo(0, u(1)); p.closePath();
      });
      const trim = new Path2D(), ribs = new Path2D();
      trim.rect(u(-w), u(0.1), u(2 * w), u(0.055)); trim.rect(u(-w), u(0.655), u(2 * w), u(0.055)); trim.rect(u(-0.035), u(0.71), u(0.07), u(0.055));
      [[0.05, 0.16], [0.11, 0.35]].forEach(function (rib) {
        [1, -1].forEach(function (m) {
          ribs.moveTo(u(m * rib[0]), u(0.155));
          ribs.bezierCurveTo(u(m * rib[1]), u(0.25), u(m * rib[1]), u(0.56), u(m * rib[0]), u(0.655));
        });
      });
      [-0.7, 0, 0.7].forEach(function (x) { ribs.moveTo(u(0.035 * x), u(0.765)); ribs.lineTo(u(0.09 * x), u(1)); });
      return { path: p, box: [u(-0.42), u(0.1), u(0.84), u(0.9)], highlight: null, detail: [trim], ribs: ribs, middle: 0.35, trim: true };
    }
    // Ghost: a domed sheet with a three-lobed hem.
    const r = 0.34, k = 0.5523 * r;
    const half = [
      ["c", k, 0.1, r, 0.1 + r - k, r, 0.1 + r],
      ["l", 0.36, 0.88],
      ["c", 0.36, 1.013, 0.12, 1.013, 0.12, 0.88],
      ["c", 0.12, 0.95, 0.066, 0.98, 0, 0.98]
    ];
    p.moveTo(0, u(0.1));
    half.forEach(function (seg) {
      if (seg[0] === "l") p.lineTo(u(seg[1]), u(seg[2]));
      else p.bezierCurveTo(u(seg[1]), u(seg[2]), u(seg[3]), u(seg[4]), u(seg[5]), u(seg[6]));
    });
    const ends = [[0, 0.1], [r, 0.1 + r], [0.36, 0.88], [0.12, 0.88]];
    for (let i = half.length - 1; i >= 0; i--) {
      const seg = half[i], end = ends[i];
      if (seg[0] === "l") p.lineTo(u(-end[0]), u(end[1]));
      else p.bezierCurveTo(u(-seg[3]), u(seg[4]), u(-seg[1]), u(seg[2]), u(-end[0]), u(end[1]));
    }
    p.closePath();
    const eyes = new Path2D();
    ellipse(eyes, u(-0.11), u(0.44), u(0.05), u(0.075));
    ellipse(eyes, u(0.11), u(0.44), u(0.05), u(0.075));
    ellipse(eyes, 0, u(0.62), u(0.045), u(0.06));
    return { path: p, box: [u(-0.36), u(0.1), u(0.72), u(0.89)], highlight: null, detail: [eyes], painted: true };
  }

  // MARK: Pre-rendering

  function layer(half, scale) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.ceil(2 * half * scale);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, half * scale, half * scale);
    return { canvas: canvas, ctx: ctx, half: half };
  }

  function radial(ctx, x, y, r0, r1, c0, c1) {
    const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.fillRect(x - r1 * 3, y - r1 * 3, r1 * 6, r1 * 6);
  }

  // Lit glass: pale in the middle and deeper toward the edge. Round a filament the middle is darker, so the wire stands out.
  function shadeLit(ctx, g, s, on, cx, cy) {
    const deep = deepened(on), high = Math.max.apply(null, on), fog = 0.12 * (high - Math.min.apply(null, on)) / high;
    const pale = function (t) { return mix(on, WHITE, t); };
    const y = cy + (g.filament ? 0.1 : 0.05) * s, light = ctx.createRadialGradient(cx, y, 0, cx, y, 0.6 * s);
    (g.filament
      ? [[0, pale(0.42)], [0.35, pale(0.08)], [0.62, mix(on, deep, 0.6)], [1, mix(deep, BLACK, 0.25)]]
      : [[0, pale(0.95 - fog)], [0.11, pale(0.88 - fog)], [0.34, pale(0.32 - fog)], [0.57, mix(on, deep, 0.35)], [0.9, deep]]
    ).forEach(function (tone) { light.addColorStop(tone[0], css(tone[1])); });
    ctx.fillStyle = light;
    ctx.fill(g.path);
    if (g.filament) drawFilament(ctx, g.box, on, deep);
  }

  // Two faint wires down from the socket and the glowing one between them, drawn for a 28 pt candle.
  function drawFilament(ctx, box, on, deep) {
    const unit = Math.min(box[3] / 28, box[2] / 14), cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
    const at = function (x, up) { return [cx + x * unit, cy - up * unit]; };
    ctx.lineCap = ctx.lineJoin = "round";
    const leads = new Path2D(), wire = new Path2D();
    [-1, 1].forEach(function (side) {
      leads.moveTo(cx + 1.2 * side * unit, box[1]);
      leads.lineTo.apply(leads, at(1.5 * side, 4.4));
    });
    ctx.strokeStyle = css(mix(deep, BLACK, 0.4), 0.4);
    ctx.lineWidth = 0.45 * unit;
    ctx.stroke(leads);
    wire.moveTo.apply(wire, at(-1.5, 4.4));
    [[[-2.6, -2.8], [-1.2, -4.2], [-0.7, 0.2]], [[-0.55, -4.6], [0.55, -4.6], [0.7, 0.2]], [[1.2, -4.2], [2.6, -2.8], [1.5, 4.4]]].forEach(function (c) {
      wire.bezierCurveTo.apply(wire, at(c[0][0], c[0][1]).concat(at(c[1][0], c[1][1]), at(c[2][0], c[2][1])));
    });
    [[5.6, 0.12], [4.6, 0.16], [3.6, 0.22], [2.6, 0.28], [1.4, 0.5], [0.8, 1]].forEach(function (line) {
      ctx.strokeStyle = css(mix(WHITE, on, 0.12), line[1]);
      ctx.lineWidth = line[0] * unit;
      ctx.stroke(wire);
    });
  }

  // The glass's shading in the straight frame: lit or unlit, as BulbImageRenderer.drawLit and unlitImage do.
  function shadeGlass(ctx, g, s, on, off, lit, scale) {
    const b = g.box, cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2;
    ctx.save();
    ctx.fillStyle = css(lit ? on : off);
    ctx.fill(g.path);
    ctx.clip(g.path);
    const middle = b[1] + (g.middle || 0.5) * b[3];
    if (lit) shadeLit(ctx, g, s, on, cx, middle);
    else radial(ctx, cx, middle, 0, 0.6 * s, css(mix(off, on, 0.35)), css(mix(off, BLACK, 0.3)));
    if (g.detail) {
      const trim = luminance(on) > 0.3 ? "rgba(178,24,24,0.95)" : "rgba(255,208,96,0.95)";
      ctx.fillStyle = g.painted ? GHOST_EYES : !lit ? css(mix(off, BLACK, 0.5)) : g.trim ? trim : PUMPKIN_CARVED;
      g.detail.forEach(function (d) { ctx.fill(d, "evenodd"); });
      if (g.ribs) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.022 * s; ctx.stroke(g.ribs); }
    }
    if (g.underSocket) {
      const shade = ctx.createLinearGradient(0, b[1], 0, b[1] + 0.15 * s);
      shade.addColorStop(0, "rgba(0,0,0," + (lit ? 0.15 : 0.2) + ")");
      shade.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = shade;
      ctx.fillRect(b[0], b[1], b[2], 0.15 * s);
    }
    if (g.highlight) {
      const opacity = lit ? 0.32 : 0.28;
      const hx = b[0] + g.highlight[0] * b[2], hy = b[1] + g.highlight[1] * b[3];
      ctx.shadowColor = "rgba(255,255,255," + Math.min(1, opacity * 1.5) + ")";
      ctx.shadowBlur = 0.06 * s * scale;
      ctx.fillStyle = "rgba(255,255,255," + opacity + ")";
      ctx.beginPath();
      ctx.ellipse(hx, hy, 0.13 * b[2], 0.11 * b[3], 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // A socket-coloured part with its lit band on the left (or dark band on the right of a light cord).
  function fillPart(ctx, path, box, cord) {
    ctx.save();
    ctx.fillStyle = css(cord.body);
    ctx.fill(path);
    ctx.clip(path);
    if (cord.light) { ctx.fillStyle = css(cord.dark); ctx.fillRect(box[0] + 0.6 * box[2], box[1] - 1, 0.4 * box[2], box[3] + 2); }
    else { ctx.fillStyle = css(cord.lit); ctx.fillRect(box[0], box[1] - 1, 0.4 * box[2], box[3] + 2); }
    ctx.restore();
  }

  function roundedTop(x, y, w, h, r) {
    const p = new Path2D();
    p.moveTo(x, y + h); p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r);
    p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r); p.lineTo(x + w, y + h); p.closePath();
    return p;
  }

  // One bulb, pre-rendered: { glow, unlit, lit, socket }, each a canvas centred on the hanging point.
  // `angle` and `cordAngle` are in radians, clockwise.
  function prepare(spec) {
    const s = spec.size, scale = spec.scale, shape = spec.shape;
    const on = rgb(spec.color), off = mix(on, BLACK, 0.6), cord = cordColours(spec.cable);
    const g = glass(shape, s);
    g.underSocket = true;
    g.filament = HAS_FILAMENT[shape];
    const glowRadius = s / 2, strength = GLOW_STRENGTH[shape] || 1;
    const half = 1.4 * s, glowHalf = half + 2 * glowRadius;

    function straight(target, draw) { target.ctx.save(); target.ctx.rotate(spec.angle); draw(target.ctx); target.ctx.restore(); return target; }

    const glow = straight(layer(glowHalf, scale), function (ctx) {
      const shift = glowHalf * 4;
      [[1, 0.6], [1.2, 0.6], [1.4, 0.6]].forEach(function (halo) {
        ctx.save();
        ctx.shadowColor = css(mix(on, deepened(on), 0.3), Math.min(1, halo[1] * strength));
        ctx.shadowBlur = glowRadius * halo[0] * scale;
        ctx.shadowOffsetX = shift * scale * Math.cos(spec.angle);
        ctx.shadowOffsetY = shift * scale * Math.sin(spec.angle);
        ctx.translate(-shift, 0);
        ctx.fillStyle = css(on);
        ctx.fill(g.path);
        ctx.restore();
      });
    });
    const unlit = straight(layer(half, scale), function (ctx) { shadeGlass(ctx, g, s, on, off, false, scale); });
    const lit = straight(layer(half, scale), function (ctx) { shadeGlass(ctx, g, s, on, off, true, scale); });

    const sock = socketBox(shape, s);
    const socket = layer(half, scale);
    const wall = Math.max(0.7, 0.1 * sock.w);
    const sctx = socket.ctx;
    sctx.save();
    // The lifted style's soft shadow under the socket and its saddle.
    sctx.shadowColor = "rgba(0,0,0,0.42)";
    sctx.shadowBlur = 2.2 * scale;
    sctx.shadowOffsetY = (0.2 * sock.w + 1) * scale;
    sctx.save();
    sctx.rotate(spec.angle);
    const outline = roundedTop(-sock.w / 2, 0, sock.w, sock.h, 0.12 * sock.w);
    fillPart(sctx, outline, [-sock.w / 2, 0, sock.w, sock.h], cord);
    sctx.restore();
    sctx.save();
    sctx.rotate(spec.cordAngle);
    const sw = Math.max(1.2 * sock.w, 1.1 * spec.cordWidth), sh = spec.cordWidth + 2 * wall;
    const saddle = new Path2D();
    saddle.roundRect ? saddle.roundRect(-sw / 2, -sh / 2, sw, sh, 0.85 * Math.min(sw, sh) / 2) : saddle.rect(-sw / 2, -sh / 2, sw, sh);
    fillPart(sctx, saddle, [-sw / 2, -sh / 2, sw, sh], cord);
    sctx.restore();
    sctx.restore();
    // The brass thread the glass sits in.
    if (sock.w >= 6) {
      sctx.save();
      sctx.rotate(spec.angle);
      const threadTop = (1 - THREAD) * sock.h, ring = THREAD * sock.h / RINGS;
      const brass = sctx.createLinearGradient(-sock.w / 2, 0, sock.w / 2, 0);
      BRASS.tones.forEach(function (tone, i) { brass.addColorStop([0.15, 0.55, 1][i], tone); });
      sctx.fillStyle = BRASS.edge;
      sctx.fillRect(-0.4 * sock.w, threadTop, 0.8 * sock.w, THREAD * sock.h);
      sctx.fillStyle = brass;
      for (let i = 0; i < RINGS; i++) sctx.fillRect(-0.44 * sock.w, threadTop + (i + 0.18) * ring, 0.88 * sock.w, 0.82 * ring);
      sctx.restore();
    }

    return { glow: glow, unlit: unlit, lit: lit, socket: socket };
  }

  function blit(ctx, target, bulb, alpha) {
    if (alpha <= 0) return;
    ctx.globalAlpha = Math.min(1, alpha);
    if (!bulb.swing) {
      ctx.drawImage(target.canvas, bulb.x - target.half, bulb.y - target.half, target.half * 2, target.half * 2);
      return;
    }
    ctx.save();
    ctx.translate(bulb.x, bulb.y);
    ctx.rotate(bulb.swing);
    ctx.drawImage(target.canvas, -target.half, -target.half, target.half * 2, target.half * 2);
    ctx.restore();
  }

  // Draws prepared bulbs at their levels (0 to 1) and presence (See through), turned by their `swing` if any, in the app's layer order: every
  // glow first, so no glow tints a neighbour's glass, then each bulb's unlit glass, lit glass and socket.
  function drawBulbs(ctx, bulbs) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    bulbs.forEach(function (b) { blit(ctx, b.sprite.glow, b, b.level * b.presence); });
    ctx.globalCompositeOperation = "source-over";
    bulbs.forEach(function (b) {
      blit(ctx, b.sprite.unlit, b, b.presence);
      blit(ctx, b.sprite.lit, b, b.level * b.presence);
      // A touch of bloom, as the app's promo stills have: the lit glass again, added.
      ctx.globalCompositeOperation = "lighter";
      blit(ctx, b.sprite.lit, b, BLOOM * b.level * b.presence);
      ctx.globalCompositeOperation = "source-over";
      blit(ctx, b.sprite.socket, b, b.presence);
    });
    ctx.restore();
  }

  // The cord: its shadow, its dark edge, its body, and the turns of its two strands as slanting lights along it.
  // `cord` is what `cordOf` returns.
  function drawCord(ctx, cord, width, hex, scale) {
    strokeCord(ctx, cord.path, width, cordColours(hex), scale, true);
    cord.loops.forEach(function (loop) {
      ctx.strokeStyle = PIN_SHADE;
      ctx.lineWidth = width + 1.8;
      ctx.stroke(loop.over);
      strokeCord(ctx, loop.front, width, cordColours(hex), scale, false);
      drawPin(ctx, loop.pin, width);
    });
  }

  function disc(ctx, x, y, radius, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPin(ctx, pin, cordWidth) {
    const radius = pinRadius(cordWidth), shine = ctx.createLinearGradient(pin.x - radius, pin.y - radius, pin.x + radius, pin.y + radius);
    ["#A87A2A", "#F1DBA4", "#B8892E", "#6B4A14"].forEach(function (color, i) { shine.addColorStop([0, 0.28, 0.6, 1][i], color); });
    disc(ctx, pin.x + 0.3, pin.y + 0.7, radius + 0.2, PIN_SHADE);
    disc(ctx, pin.x, pin.y, radius, "#6B4A14");
    disc(ctx, pin.x, pin.y, radius - 0.35, shine);
    disc(ctx, pin.x - 0.35 * radius, pin.y - 0.35 * radius, 0.28 * radius, "#FFF6D8");
  }

  function pinRadius(cordWidth) { return Math.max(2.5, cordWidth / 4); }
  function loopRadius(cordWidth) { return cordWidth / 2 + 0.1 + pinRadius(cordWidth); }
  // From the top of a loop down to the hook, where the cord crosses itself.
  function loopHeight(cordWidth) { return (1 + LOOP_RISE) * loopRadius(cordWidth) + cordWidth / 2; }

  function towards(from, to) {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  }

  // The cord along `bellies`, the points that bend each swag from hook to hook, `step` wide, with a turn round a pin at every hook.
  function cordOf(bellies, step, top, cordWidth) {
    const path = new Path2D(), loops = [], radius = loopRadius(cordWidth), rise = LOOP_RISE * radius;
    for (let i = 0; i <= bellies.length; i++) {
      const hook = { x: i * step, y: top }, pin = { x: hook.x, y: top - rise };
      const before = bellies[i - 1], after = bellies[i];
      let into = before && towards(before, hook), out = after && towards(hook, after);
      into = into || { x: out.x, y: -out.y };
      out = out || { x: into.x, y: -into.y };
      if (before) path.quadraticCurveTo(before.x, before.y, hook.x, hook.y);
      else path.moveTo(hook.x, hook.y);
      path.bezierCurveTo(hook.x + into.x * radius, hook.y + into.y * radius, pin.x + radius, pin.y + LOOP_SIDES * rise, pin.x + radius, pin.y);
      path.arc(pin.x, pin.y, radius, 0, Math.PI, true);
      const over = new Path2D(), front = new Path2D();
      [path, over, front].forEach(function (line) {
        if (line !== path) line.moveTo(pin.x - radius, pin.y);
        line.bezierCurveTo(pin.x - radius, pin.y + LOOP_SIDES * rise, hook.x - out.x * radius, hook.y - out.y * radius, hook.x, hook.y);
      });
      if (after) front.lineTo(hook.x + out.x * cordWidth, hook.y + out.y * cordWidth);
      loops.push({ pin: pin, over: over, front: front });
    }
    return { path: path, loops: loops };
  }

  function strokeCord(ctx, path, width, cord, scale, castsShadow) {
    const strand = mix(cord.body, WHITE, 0.34);
    const stroke = function (color, wide, rise) {
      ctx.save();
      ctx.translate(0, -rise * width);
      ctx.strokeStyle = css(color);
      ctx.lineWidth = wide * width;
      ctx.stroke(path);
      ctx.restore();
    };
    ctx.save();
    ctx.save();
    ctx.shadowColor = castsShadow ? "rgba(0,0,0,0.42)" : "transparent";
    ctx.shadowBlur = 2.2 * scale;
    ctx.shadowOffsetY = (0.35 * width + 1) * scale;
    stroke(mix(cord.body, BLACK, 0.55), 1, 0);
    ctx.restore();
    stroke(mix(cord.body, BLACK, 0.25), 0.72, 0.03);
    // Each strand comes to the front once a turn: thin strokes, each a little higher and further on, which read as one
    // slanting light. The strand is brightest along its middle.
    ctx.setLineDash([0.8 * width, 0.8 * width]);
    for (let i = 0; i < TWIST_STEPS; i++) {
      const share = i / (TWIST_STEPS - 1), shine = 1 - Math.abs(2 * share - 1.25);
      ctx.lineDashOffset = -0.8 * share * width;
      stroke(mix(mix(cord.body, BLACK, 0.1), strand, shine), 0.7 / TWIST_STEPS + 0.03, 0.62 * share - 0.31);
    }
    ctx.restore();
  }

  // A string across `width`: swags `swagWidth` wide sagging `sag` of it, hooks `top` from the top, `perSwag` bulbs on
  // each, placed evenly along the swag's width and leaning partly with the cord, as BulbTilt does. `seed` varies the lean.
  function layout(o) {
    const count = Math.max(1, Math.round(o.width / o.swagWidth)), step = o.width / count;
    const cordWidth = o.cordWidth || o.swagWidth / 50, top = Math.max(o.top, loopHeight(cordWidth) + 1);
    const depth = 2 * o.sag * step, bellies = [], points = [];
    let random = o.seed || 1;
    function next() { random = (random * 16807) % 2147483647; return random / 2147483647; }
    // Clear of the hooks, as the app keeps bulbs off the swag's steep ends.
    const margin = 0.5 / o.perSwag + 0.03;
    for (let i = 0; i < count; i++) {
      const a = i * step;
      bellies.push({ x: a + step / 2, y: top + depth });
      for (let j = 0; j < o.perSwag; j++) {
        const t = o.perSwag === 1 ? 0.5 : margin + (1 - 2 * margin) * j / (o.perSwag - 1);
        const x = a + t * step, y = top + 2 * t * (1 - t) * depth;
        const cordAngle = Math.atan2(2 * (1 - 2 * t) * depth, step);
        points.push({ x: x, y: y, cordAngle: cordAngle, angle: 0.85 * cordAngle + (next() - 0.5) * 0.2 });
      }
    }
    const cord = cordOf(bellies, step, top, cordWidth);
    // The shared scripts call the cord path.
    return { cord: cord, path: cord, points: points };
  }

  // How version 1.11 hangs a string: how deep a swag is and how wide, by its own width and in bulb sizes, and its bulbs.
  const HANG = { sag: 0.1, swagBulbs: 7.4, perSwag: 5 };

  window.MirabulbBulbs = { THEMES: THEMES, prepare: prepare, drawBulbs: drawBulbs, drawCord: drawCord, layout: layout, cordOf: cordOf, loopHeight: loopHeight, HANG: HANG };
})();

// Still pictures of a look, for the pages' chapters: every <canvas data-theme> gets a lit string across its width.
(function () {
  "use strict";
  const B = window.MirabulbBulbs;
  function paint(canvas) {
    const theme = B.THEMES[canvas.dataset.theme];
    const rect = canvas.getBoundingClientRect();
    if (!theme || !rect.width) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * scale);
    canvas.height = Math.round(rect.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    // Sized from the canvas's height, so a short strip and a tall tile both frame the bulbs the same way.
    const size = Math.min(rect.height * 0.3, rect.width / 6.5), cordWidth = size / 7;
    const swags = Math.max(1, Math.round(rect.width / (size * 6.8)));
    const string = B.layout({ width: rect.width, swagWidth: rect.width / swags, sag: B.HANG.sag, top: B.loopHeight(cordWidth) + 1, perSwag: 3, cordWidth: cordWidth, seed: 7 });
    B.drawCord(ctx, string.cord, cordWidth, theme.cable, scale);
    B.drawBulbs(ctx, string.points.map(function (p, i) {
      return {
        x: p.x, y: p.y, level: 1, presence: 1,
        sprite: B.prepare({ shape: theme.shape, size: size, scale: scale, color: theme.colors[i % theme.colors.length], cable: theme.cable, angle: p.angle, cordAngle: p.cordAngle, cordWidth: cordWidth })
      };
    }));
  }
  const stills = document.querySelectorAll("canvas[data-theme]");
  stills.forEach(paint);
  if ("ResizeObserver" in window) {
    let width = new WeakMap();
    const observer = new ResizeObserver(function (entries) {
      entries.forEach(function (entry) {
        if (width.get(entry.target) !== entry.contentRect.width) { width.set(entry.target, entry.contentRect.width); paint(entry.target); }
      });
    });
    stills.forEach(function (canvas) { observer.observe(canvas); });
  }
})();
