// The app's light patterns (LightPatterns.swift and AnimationBuilder.swift) at their default speed, for the
// site's strings of lights. Each returns a bulb's level from 0 to 1 on a shared clock in seconds.
// WebsitePatternTests runs this file against the app's own patterns, so change both together.
(function () {
  "use strict";

  function smoothstep(p) { return p * p * (3 - 2 * p); }

  // The app's own random numbers, on 64-bit integers: SplitMix64 for a value that depends only on its inputs, and
  // the seeded generator. A string looks the same on every visit.
  const SEED = 1;
  function u64(value) { return BigInt.asUintN(64, value); }
  function fraction(bits) { return Number(bits >> 11n) / 9007199254740992; }

  function splitMix64(value) {
    let mixed = u64(value + 0x9E3779B97F4A7C15n);
    mixed = u64((mixed ^ (mixed >> 30n)) * 0xBF58476D1CE4E5B9n);
    mixed = u64((mixed ^ (mixed >> 27n)) * 0x94D049BB133111EBn);
    return mixed ^ (mixed >> 31n);
  }

  function unit(seed, bulb, key) {
    return fraction(splitMix64(splitMix64(splitMix64(seed) ^ BigInt(bulb)) ^ BigInt(key)));
  }

  function generator(seed) {
    let state = BigInt(seed);
    return function () { return (state = u64(2862933555777941757n * state + 3037000493n)); };
  }

  // 64-bit integers are slow in JavaScript, so each bulb draws its numbers once a slot, not once a frame.
  function perSlot(draw) {
    let slot = null, drawn = null;
    return function (index) {
      if (index !== slot) { slot = index; drawn = draw(index); }
      return drawn;
    };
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
  function neverNeighbours(picks, chance) {
    let previous = false;
    return picks.map(function (pick) { return (previous = !previous && pick < chance); });
  }

  // Each builder takes the string's bulbs ({ index, x }), a length scale for the page's width and, for the patterns
  // with random numbers, a seed. It returns one level function per bulb.
  const BUILDERS = {
    steady: function (bulbs) { return bulbs.map(function () { return function () { return 1; }; }); },

    glow: function (bulbs) { return bulbs.map(function () { return fade(3.65, 0.7, 0); }); },

    fade: function (bulbs) { return bulbs.map(function () { return fade(3.65, 0.12, 0); }); },

    twinkle: function (bulbs, lengthScale, seed = SEED) {
      const duration = 1.11, count = bulbs.length, next = generator(seed);
      const places = bulbs.map(function (_, i) { return i; });
      for (let last = count - 1; last > 0; last--) {
        const pick = Math.min(last, Math.floor(fraction(next()) * (last + 1)));
        const held = places[last]; places[last] = places[pick]; places[pick] = held;
      }
      return places.map(function (place) { return fade(duration, 0, place / Math.max(count, 1) * duration * 2); });
    },

    flicker: function (bulbs, lengthScale, seed = SEED) {
      const key = generator(seed)(), ramp = 0.2, floor = 0.15, margin = 0.25;
      const dips = neverNeighbours(bulbs.map(function (bulb) { return unit(key, bulb.index, 1); }), 0.6);
      return bulbs.map(function (bulb, i) {
        if (!dips[i]) return function () { return 1; };
        const period = 3.5 * (0.6 + 0.8 * unit(key, bulb.index, 2));
        const dipIn = perSlot(function (cycle) {
          const length = 2 * ramp + period * (0.08 + 0.12 * unit(key, bulb.index, cycle));
          return { length: length, start: margin + Math.max(0, period - length - 2 * margin) * unit(key, bulb.index + 0x5EED, cycle) };
        });
        return function (t) {
          const cycle = Math.floor(t / period);
          const length = dipIn(cycle).length;
          const into = t - cycle * period - dipIn(cycle).start;
          let dark = 0;
          if (into > 0 && into < length) {
            dark = into < ramp ? smoothstep(into / ramp) : into > length - ramp ? smoothstep((length - into) / ramp) : 1;
          }
          return 1 - (1 - floor) * dark;
        };
      });
    },

    sparkle: function (bulbs, lengthScale, seed = SEED) {
      const key = generator(seed)(), slot = 2, base = 0.65, attack = 0.1, decay = 0.6, length = attack + decay;
      return bulbs.map(function (bulb) {
        const startIn = perSlot(function (index) {
          if (unit(key, bulb.index, index * 4 + 1) >= 0.4) return null;
          return (slot - length) * unit(key, bulb.index, index * 4 + 2);
        });
        return function (t) {
          const index = Math.floor(t / slot);
          if (startIn(index) === null) return base;
          const into = t - index * slot - startIn(index);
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

    haunted: function (bulbs, lengthScale, seed = SEED) {
      const key = generator(seed)(), slot = 6, base = 0.85, quietStart = 0.3, longest = 2.2;
      const picks = bulbs.map(function (bulb) { return unit(key, bulb.index, 0); });
      const faulty = neverNeighbours(picks, 0.15);
      if (!faulty.includes(true) && picks.length) faulty[picks.indexOf(Math.min.apply(null, picks))] = true;
      return bulbs.map(function (bulb, i) {
        if (!faulty[i]) return function () { return base; };
        const eventIn = perSlot(function (index) {
          if (unit(key, bulb.index, index * 4 + 1) >= 0.6) return null;
          return {
            start: quietStart + (slot - quietStart - longest) * unit(key, bulb.index, index * 4 + 2),
            stutters: unit(key, bulb.index, index * 4 + 3) < 0.65
          };
        });
        return function (t) {
          const index = Math.floor(t / slot), event = eventIn(index);
          if (!event) return base;
          const into = t - index * slot - event.start;
          const drop = event.stutters
            ? Math.max(STUTTER(into), STUTTER(into - 0.5))
            : Math.max(BROWN_OUT(into), LAST_DIP(into - 1.7));
          return base - drop;
        };
      });
    }
  };

  window.MirabulbPatterns = { builders: BUILDERS };
})();
