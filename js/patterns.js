// The app's light patterns (LightPatterns.swift and AnimationBuilder.swift) at their default speed, for the
// site's strings of lights. Each returns a bulb's level from 0 to 1 on a shared clock in seconds.
(function () {
  "use strict";

  function smoothstep(p) { return p * p * (3 - 2 * p); }

  // The same value from 0 to 1 for the same inputs, so a string looks the same on every visit.
  function unit(a, b, c) {
    let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x632BE5AB, 0xC2B2AE35) ^ Math.imul(c + 0x27D4EB2F, 0x165667B1);
    h = Math.imul(h ^ (h >>> 16), 0x7FEB352D);
    h = Math.imul(h ^ (h >>> 15), 0x846CA68B);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function fade(duration, floor, offset) {
    return function (t) {
      const period = duration * 2;
      let cycle = (t - offset) % period;
      if (cycle < 0) cycle += period;
      const progress = cycle < duration ? cycle / duration : 2 - cycle / duration;
      return floor + (1 - floor) * smoothstep(progress);
    };
  }

  function turns(channel, channels, step, floor, edge) {
    return function (t) {
      let place = (t / step - channel) % channels;
      if (place < 0) place += channels;
      let lit = 0;
      if (place < edge) lit = smoothstep(place / edge);
      else if (place < 1) lit = 1;
      else if (place < 1 + edge) lit = 1 - smoothstep((place - 1) / edge);
      return floor + (1 - floor) * lit;
    };
  }

  function dip(depth, down, hold, up) {
    return function (into) {
      if (into <= 0 || into >= down + hold + up) return 0;
      if (into < down) return depth * smoothstep(into / down);
      if (into < down + hold) return depth;
      return depth * (1 - smoothstep((into - down - hold) / up));
    };
  }
  const STUTTER = dip(0.65, 0.16, 0.06, 0.16);
  const BROWN_OUT = dip(0.55, 0.9, 0.4, 0.25);
  const LAST_DIP = dip(0.4, 0.12, 0.05, 0.14);

  // Neighbours never both get the odd behaviour, as in the app's Flicker and Haunted.
  function everyOther(count, seed, chance) {
    const picked = [];
    let previous = false;
    for (let i = 0; i < count; i++) {
      previous = !previous && unit(seed, i, 0) < chance;
      picked.push(previous);
    }
    if (!picked.includes(true) && count) picked[0] = true;
    return picked;
  }

  // Each builder takes the string's bulbs ({ index, x }) and a length scale for the page's width, and returns
  // one level function per bulb.
  const BUILDERS = {
    steady: function (bulbs) { return bulbs.map(function () { return function () { return 1; }; }); },

    glow: function (bulbs) { return bulbs.map(function () { return fade(3.65, 0.7, 0); }); },

    fade: function (bulbs) { return bulbs.map(function () { return fade(3.65, 0.12, 0); }); },

    twinkle: function (bulbs) {
      const duration = 1.11, count = bulbs.length;
      const places = bulbs.map(function (_, i) { return i; });
      for (let last = count - 1; last > 0; last--) {
        const pick = Math.min(last, Math.floor(unit(7, last, 1) * (last + 1)));
        const held = places[last]; places[last] = places[pick]; places[pick] = held;
      }
      return places.map(function (place) { return fade(duration, 0, place / Math.max(count, 1) * duration * 2); });
    },

    flicker: function (bulbs) {
      const seed = 11, ramp = 0.2, floor = 0.15, margin = 0.25;
      const dips = everyOther(bulbs.length, seed, 0.6);
      return bulbs.map(function (bulb, i) {
        if (!dips[i]) return function () { return 1; };
        const period = 3.5 * (0.6 + 0.8 * unit(seed, i, 2));
        return function (t) {
          const cycle = Math.floor(t / period);
          const off = period * (0.08 + 0.12 * unit(seed, i, cycle * 3 + 1));
          const length = 2 * ramp + off;
          const start = margin + Math.max(0, period - length - 2 * margin) * unit(seed, i, cycle * 3 + 2);
          const into = t - cycle * period - start;
          let dark = 0;
          if (into > 0 && into < length) {
            dark = into < ramp ? smoothstep(into / ramp) : into > length - ramp ? smoothstep((length - into) / ramp) : 1;
          }
          return 1 - (1 - floor) * dark;
        };
      });
    },

    sparkle: function (bulbs) {
      const seed = 13, slot = 2, base = 0.65, attack = 0.1, decay = 0.6;
      return bulbs.map(function (bulb, i) {
        return function (t) {
          const index = Math.floor(t / slot);
          if (unit(seed, i, index * 4 + 1) >= 0.4) return base;
          const length = attack + decay;
          const start = Math.max(0, slot - length) * unit(seed, i, index * 4 + 2);
          const into = t - index * slot - start;
          let sparkle = 0;
          if (into > 0 && into < length) sparkle = into < attack ? smoothstep(into / attack) : 1 - smoothstep((into - attack) / decay);
          return base + (1 - base) * sparkle;
        };
      });
    },

    alternate: function (bulbs) { return bulbs.map(function (bulb) { return turns(bulb.index % 2, 2, 2, 0.15, 0.35); }); },

    chase: function (bulbs) { return bulbs.map(function (bulb) { return turns(bulb.index % 4, 4, 0.4, 0.12, 0.2); }); },

    wave: function (bulbs, lengthScale) {
      const wavelength = 600 * lengthScale, period = 3, floor = 0.12;
      return bulbs.map(function (bulb) {
        return function (t) { return floor + (1 - floor) * (0.5 + 0.5 * Math.sin(2 * Math.PI * (bulb.x / wavelength - t / period))); };
      });
    },

    drift: function (bulbs, lengthScale) {
      const floor = 0.3, gain = 0.6;
      const swells = [[900, 60, 0.5, 0], [1700, -35, 0.3, 1.7], [2900, 20, 0.2, 4.1]];
      return bulbs.map(function (bulb) {
        return function (t) {
          let sum = 0;
          swells.forEach(function (s) {
            sum += s[2] * Math.sin(2 * Math.PI * (bulb.x - s[1] * lengthScale * t) / (s[0] * lengthScale) + s[3]);
          });
          return floor + (1 - floor) * Math.min(Math.max(0.5 + gain * sum, 0), 1);
        };
      });
    },

    haunted: function (bulbs) {
      const seed = 17, slot = 6, base = 0.85, quietStart = 0.3, longest = 2.2;
      const faulty = everyOther(bulbs.length, seed, 0.15);
      return bulbs.map(function (bulb, i) {
        if (!faulty[i]) return function () { return base; };
        return function (t) {
          const index = Math.floor(t / slot);
          if (unit(seed, i, index * 4 + 1) >= 0.6) return base;
          const start = quietStart + Math.max(0, slot - quietStart - longest) * unit(seed, i, index * 4 + 2);
          const into = t - index * slot - start;
          const drop = unit(seed, i, index * 4 + 3) < 0.65
            ? Math.max(STUTTER(into), STUTTER(into - 0.5))
            : Math.max(BROWN_OUT(into), LAST_DIP(into - 1.7));
          return base - drop;
        };
      });
    }
  };

  window.MirabulbPatterns = { builders: BUILDERS };
})();
