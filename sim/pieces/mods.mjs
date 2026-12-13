// Armor mods every simulated build carries (the roller picks real mods separately).
// Values from Clarity (1 mod each).
export const MODS = {
  _always: {
    on: {
      kill(ctx, ev) {
        // Harmonic Siphon: 2 kills with weapons matching Super element -> Orb (2.5% Super). Window '?' in Clarity: 3s GUESS
        if (ev.source === 'weapon' && ev.element === ctx.build.superElement) {
          const k = (ctx.counters.siphon = (ctx.counters.siphon || []).filter((x) => ctx.t - x <= 3)); k.push(ctx.t);
          if (k.length >= 2 && ctx.ready('siphon', 1)) { ctx.counters.siphon = []; ctx.orb(0.025, 'Harmonic Siphon'); }
        }
        // Firepower: grenade kills -> Orb (0.8% Super), 10s cooldown
        if (ev.source === 'grenade' && ctx.ready('firepower', 10)) ctx.orb(0.008, 'Firepower');
      },
    },
  },
};
