import json, re, sys
lg = json.load(open('lg.json'))
key = lambda s: re.sub(r'[^a-z0-9]', '', s.lower().replace('í','i').replace('ö','o'))
ALIAS = {key("Loreley Splendor Helmet"): key("Loreley Splendor Helm"), key("Assasin's Cowl"): key("Assassin's Cowl"),
         key("Oathkeepeer"): key("Oathkeeper"), key("MK. 44 Stand Asides"): key("Mk. 44 Stand Asides")}
k = lambda s: ALIAS.get(key(s), key(s))
T = {'S':1.0,'A':0.8,'B':0.6,'C':0.4}
def tiers(spec):
    out = {}
    for t, names in spec.items():
        for n in names.split(', '): out[k(n)] = T[t]
    return out
MOB = {
 'hunter_pvp': tiers({'S':"Wormhusk Crown, Caliban's Hand, Young Ahamkara's Spine, Omnioculus",
   'A':"Mask of Bakris, Renewal Grasps, Shinobu's Vow, The Sixth Coyote, The Dragon's Shadow, Gemini Jester, Fr0st-EE5, St0mp-EE5",
   'B':"Graviton Forfeit, Assasin's Cowl, Knucklehead Radar, Foetracer, Athrys's Embrace, Shards of Galanor, Liar's Handshake, Khepri's Sting, Aeon Swift, Mechaneer's Tricksleeves, Oathkeeper, Ophidia Spathe, Lucky Raspberry, Gwisin Vest, Lucky Pants, The Bombardiers, Radiant Dance Machines",
   'C':"Celestial Nighthawk, Blight Ranger, Sealed Ahamkara Grasps, Raiju's Harness, Raiden Flux, Orpheus Rig, Star-Eater Scales"}),
 'hunter_pve': tiers({'S':"Celestial Nighthawk, Assassin's Cowl, Wormhusk Crown, Caliban's Hand, Young Ahamkara's Spine, Star-Eater Scales",
   'A':"Graviton Forfeit, Shards of Galanor, Aeon Swift, Omnioculus, The Sixth Coyote, Orpheus Rig",
   'B':"Mask of Bakris, Athrys's Embrace, Khepri's Sting, Liar's Handshake, Renewal Grasps, Ophidia Spathe, Lucky Raspberry, Raiden Flux, Lucky Pants, Gemini Jester, The Bombardiers, St0mp-EE5, Fr0st-EE5",
   'C':"Blight Ranger, Foetracer, Knucklehead Radar, Shinobu's Vow, Mechaneer's Tricksleeves, Oathkeepeer, Gwisin Vest, Raiju's Harness, The Dragon's Shadow, Radiant Dance Machines"}),
 'warlock_pvp': tiers({'S':"The Stag, Ophidian Aspect, Osmiomancy Gloves, Transversive Steps",
   'A':"Verity's Brow, Nezarec's Sin, Getaway Artist, Karnstein Armlets, Claws of Ahamkara, Wings of Sacred Dawn, Rain of Fire, Boots of the Assembler",
   'B':"Crown of Tempests, Eye of Another World, Contraverse Hold, Sunbracers, Nothing Manacles, Necrotic Grip, Mantle of Battle Harmony, Starfire Protocol, Stormdancer's Brace, Sanguine Alchemy, Chromatic Fire, Secant Filaments",
   'C':"Dawn Chorus, Felwinter's Helm, Skull of Dire Ahamkara, Astrocyte Verse, Apotheosis Veil, Winter's Guile, Aeon Soul, Phoenix Protocol, Vesper of Radius, Promethium Spur, Geomag Stabilizers, Lunafaction Boots"}),
 'warlock_pve': tiers({'S':"Nezarec's Sin, Sunbracers, Osmiomancy Gloves, Starfire Protocol",
   'A':"Verity's Brow, Crown of Tempests, Winter's Guile, Necrotic Grip, Karnstein Armlets, Contraverse Hold, Phoenix Protocol, Mantle of Battle Harmony, Rain of Fire, Boots of the Assembler",
   'B':"The Stag, Felwinter's Helm, Eye of Another World, Dawn Chorus, Nothing Manacles, Getaway Artist, Stormdancer's Brace, Sanguine Alchemy, Chromatic Fire, Secant Filaments, Promethium Spur, Lunafaction Boots, Geomag Stabilizers",
   'C':"Skull of Dire Ahamkara, Astrocyte Verse, Apotheosis Veil, Ophidian Aspect, Claws of Ahamkara, Aeon Soul, Wings of Sacred Dawn, Vesper of Radius, Transversive Steps"}),
 'titan_pvp': tiers({'S':"Loreley Splendor Helmet, Citan's Ramparts, Dunemarchers",
   'A':"One-Eyed Mask, An Insurmountable Skullfort, No Backup Plans, Synthoceps, Armamentarium, Heart of Inmost Light, Crest of Alpha Lupi, Antaeus Wards, Lion Rampant",
   'B':"Mask of the Quiet One, Precious Scars, Khepri's Horn, Eternal Warrior, Wormgod Caress, Ursa Furiosa, Icefall Mantle, Doom Fang Pauldron, ACD/0 Feedback Fence, Ashen Wake, Hoarfrost-Z, Hallowfire Heart, Phoenix Cradle, Peacekeepers, The Path of Burning Steps, Peregrine Greaves, MK. 44 Stand Asides",
   'C':"Helm of Saint-14, Stronghold, Second Chance, Aeon Safe, Actium War Rig, Severance Enclosure, Cuirass of the Falling Star"}),
 'titan_pve': tiers({'S':"Loreley Splendor Helmet, Synthoceps, Heart of Inmost Light, Cuirass of the Falling Star",
   'A':"Precious Scars, Mask of the Quiet One, An Insurmountable Skullfort, Wormgod Caress, Aeon Safe, Hoarfrost-Z, Crest of Alpha Lupi, The Path of Burning Steps, Phoenix Cradle, Peregrine Greaves",
   'B':"One-Eyed Mask, Khepri's Horn, Helm of Saint-14, Ursa Furiosa, Stronghold, No Backup Plans, Icefall Mantle, Doom Fang Pauldron, Citan's Ramparts, Ashen Wake, Severance Enclosure, Hallowfire Heart, Armamentarium, Actium War Rig, MK. 44 Stand Asides",
   'C':"Eternal Warrior, Second Chance, ACD/0 Feedback Fence, Peacekeepers, Lion Rampant, Dunemarchers, Antaeus Wards"}),
}
# Trials Report, week of 2026-12-16 (exotic armor usage % of all players)
TRIALS = {"Stoicism":12.6,"St0mp-EE5":9.8,"Relativism":9.2,"Transversive Steps":6.5,"Ophidian Aspect":5.7,"Dunemarchers":5.2,
  "The Dragon's Shadow":4.4,"Solipsism":3.2,"Wormhusk Crown":3.2,"One-Eyed Mask":3.0,"Knucklehead Radar":3.0,"Astrocyte Verse":2.3,
  "Lucky Pants":2.1,"ACD/0 Feedback Fence":2.0,"Peregrine Greaves":1.8,"Peacekeepers":1.7}
TRIALS = {k(n): v for n, v in TRIALS.items()}
names = [r[0] for r in lg]
def span(a, b): i, j = names.index(a), names.index(b); return set(names[i:j+1])
CLS = {}
for n in span("An Insurmountable Skullfort", "Stoicism"): CLS[n] = 'Titan'
for n in span("Assassin's Cowl", "Relativism"): CLS[n] = 'Hunter'
for n in span("Apotheosis Veil", "Solipsism"): CLS[n] = 'Warlock'

def wmean(parts):
    parts = [(v, w) for v, w in parts if v is not None and w > 0]
    if not parts: return None
    return sum(v*w for v, w in parts) / sum(w for _, w in parts)

out = {}
for name, slot, typ, n, pve, pvp in lg:
    isWeapon = slot in ('Kinetic', 'Energy', 'Power')
    cls = CLS.get(name)
    kk = k(name)
    conf = min(1.0, n / 8)
    pveParts = [(pve/5, conf)]; pvpParts = [(pvp/5, conf)]
    src = ['light.gg']
    if cls:
        tp, tv = MOB[cls.lower()+'_pve'].get(kk), MOB[cls.lower()+'_pvp'].get(kk)
        if tp is not None or tv is not None: src.append('mobalytics')
        pveParts.append((tp, 1)); pvpParts.append((tv, 1))
    tr = TRIALS.get(kk)
    if tr: pvpParts.append((min(1.0, 0.8 + tr/50), 2)); src.append('trials.report')
    sp, sv = wmean(pveParts), wmean(pvpParts)
    thin = n < 3 and len(src) == 1
    rec = {'kind': 'weapon' if isWeapon else 'armor', 'class': cls, 'type': typ if isWeapon else ('Class Item' if 'Class' in slot+typ or typ=='Warlock Bond' else {'Head':'Helmet','Arms':'Gauntlets','Chest':'Chest Armor','Legs':'Leg Armor'}.get(slot, typ)),
           'pve': round(sp, 2), 'pvp': round(sv, 2), 'lean': None, 'thin': thin,
           'lightgg': {'pve': pve, 'pvp': pvp, 'reviews': n}, 'sources': src}
    if tr: rec['trialsUsagePct'] = tr
    out[name] = rec
# Raters score everything higher for PvE, so lean is measured against the typical gap per kind (median).
for kind in ('armor', 'weapon'):
    ds = sorted(r['pve'] - r['pvp'] for r in out.values() if r['kind'] == kind)
    mid = ds[len(ds)//2]
    for r in out.values():
        if r['kind'] != kind: continue
        d = r['pve'] - r['pvp'] - mid
        r['lean'] = 'both' if r['thin'] else 'pve' if d >= 0.12 else 'pvp' if d <= -0.12 else 'both'
        if not r['thin']: del r['thin']
data = {
  'about': "PvE vs PvP lean for exotics. pve/pvp are 0..1 community scores; lean = which mode the community uses it for. Use exoticModeWeight() in js/exoticmode.js.",
  'built': '2026-12-16',
  'sources': {
    'light.gg': 'Community PvE/PvP star ratings per item (https://www.light.gg/db/category/-1/all-exotics/), averaged across item versions weighted by review count.',
    'mobalytics': 'Per-class PvE and PvP exotic armor tier lists (mobalytics.gg Destiny 2 tier lists; older, about Season 23).',
    'trials.report': 'Live Trials of Osiris exotic armor usage, week of 2026-12-16 (https://trials.report/), top 16 only.'
  },
  'exotics': dict(sorted(out.items()))
}
json.dump(data, open(sys.argv[1], 'w'), indent=1, ensure_ascii=False)
for c in ('Titan','Hunter','Warlock', None):
    rows = [(n, r) for n, r in out.items() if r['class'] == c]
    print('==', c or 'Weapons', len(rows))
    for lean in ('pve','both','pvp'):
        print(' ', lean.upper(), ', '.join(f"{n}({r['pve']}/{r['pvp']})" for n, r in sorted(rows, key=lambda x: x[1]['pve']-x[1]['pvp'], reverse=True) if r['lean']==lean))
