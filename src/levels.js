// Buildings, stages and the floor-by-floor plan for each run.

export const BUILDINGS = [
  {
    id: 'mumbai', diff: 'Easy', name: 'Sagar Darshan Tower', city: 'Mumbai',
    blurb: 'A tired housing tower in the middle of a monsoon. Power cuts, wet floors and neighbours who did not get out.',
    doorTime: 1.0, speed: 0.85, rideSec: 1.0,
    monsters: [['shambler'], ['shambler', 'runner'], ['shambler', 'runner', 'chudail'], ['runner', 'chudail', 'shambler'], ['shambler', 'runner', 'chudail']],
    story: [
      'Mumbai. 11:52 at night. The rain has not stopped for three days.',
      'You are Raghav, night liftman at Sagar Darshan, fifty floors of damp concrete and old families. At midnight the grid went down and the generator kicked in. Then the screaming started on the upper floors.',
      'One lift still works. Yours. There are fifteen people up there who need to get down.',
      'The doors open on their own at every stop. Shutting them is your job. Do not wait too long.',
    ],
  },
  {
    id: 'kolkata', diff: 'Medium', name: 'Hooghly General, Old Wing', city: 'Kolkata',
    blurb: 'A government hospital wing that should have been shut years ago. The night staff never left.',
    doorTime: 1.1, speed: 1.05, rideSec: 1.05,
    monsters: [['shambler', 'runner'], ['nurse', 'shambler'], ['bloater', 'runner', 'nurse'], ['crawler', 'shambler', 'bloater'], ['nurse', 'crawler', 'bloater', 'runner']],
    story: [
      'Kolkata. 2:10 in the morning. The old wing of Hooghly General is fifty floors of peeling green paint and broken lights.',
      'Someone called you here to fix the service lift. You fixed it. Now you are the only way out for the patients and staff still upstairs.',
      'Watch the lights. Some things in this building only move when the dark comes.',
    ],
  },
  {
    id: 'gurugram', diff: 'Hard', name: 'Cyber Spire, Tower B', city: 'Gurugram',
    blurb: 'Glass, steel and a night shift that went very wrong. Fast, quiet and clever things in the corridors.',
    doorTime: 1.15, speed: 1.3, rideSec: 1.1,
    monsters: [['runner', 'crawler'], ['vetal', 'runner'], ['mimic', 'runner', 'vetal'], ['crawler', 'mimic', 'nurse'], ['vetal', 'mimic', 'crawler', 'runner', 'chudail']],
    story: [
      'Gurugram. 3:33 in the morning. Tower B of Cyber Spire is still lit, floor after floor, but nobody is answering their phone.',
      'You run the express lift for the night shift. Tonight the night shift is running from something.',
      'Not everyone who waves at you is a person. Look before you let them in.',
    ],
  },
];

export const STAGE_LINES = [
  ['The second night. The rain is worse and the power is gone below floor 20.', 'Three nights now. You have stopped counting the screams.', 'Someone has been knocking on the lift doors between floors.', 'Last night at Sagar Darshan. After this, the building is theirs.'],
  ['The ward lights are failing faster tonight.', 'You found a nurse\'s cap in the lift this morning. You did not leave it there.', 'Floor 31 smells of formalin and something worse.', 'The old wing ends tonight, one way or another.'],
  ['The badge readers are still beeping. Nobody is swiping in.', 'Something is hanging in the lobbies now. It was not there yesterday.', 'You heard your own voice calling from floor 40.', 'Tower B. Final shift. Bring them down.'],
];

export const MONSTER_INFO = {
  shambler: 'Shambler', runner: 'Runner', chudail: 'Chudail', nurse: 'Pale Nurse',
  bloater: 'Bloater', crawler: 'Ceiling Crawler', vetal: 'Vetal', mimic: 'Mimic',
};

export const TOTAL_SURVIVORS = 15;

// Small seeded random so a stage is the same every time you play it.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296);
}

// Build the list of stops for one run.
export function makeRun(bIndex, stage) {
  const b = BUILDINGS[bIndex];
  const r = rng(1000 + bIndex * 97 + stage * 13);
  const pick = a => a[Math.floor(r() * a.length)];
  const types = b.monsters[stage];
  const lvl = bIndex * 5 + stage; // 0..14, overall difficulty
  const stops = [];
  const nStops = 11 + Math.floor(lvl / 4);
  // spread the stops from floor 49 down to floor 2
  const floors = new Set();
  while (floors.size < nStops) floors.add(2 + Math.floor(r() * 48));
  const list = [...floors].sort((a, b) => b - a);

  // share 15 survivors across the stops: some empty floors, groups of 1-3
  const counts = list.map(() => 0);
  let left = TOTAL_SURVIVORS;
  while (left > 0) {
    const i = Math.floor(r() * counts.length);
    if (counts[i] < 3) { counts[i]++; left--; }
  }

  list.forEach((floor, i) => {
    const late = i / list.length; // gets harder as you go down
    const n = counts[i];
    const survivors = [];
    for (let k = 0; k < n; k++) {
      const kind = r() < 0.12 ? 'child' : r() < 0.1 ? 'elder' : r() < 0.08 + (k === 0 ? 0.05 : 0) ? 'doctor' : 'adult';
      survivors.push({ kind, delay: 0.3 + k * (0.5 + r() * 0.9) + r() * 0.6, z: -9 - r() * 13, x: (r() - 0.5) * 2 });
    }
    const monsters = [];
    const type = n === 0 && types.includes('mimic') && r() < 0.6 ? 'mimic' : pick(types);
    const lastSurv = survivors.length ? Math.max(...survivors.map(s => s.delay - s.z / 3)) : 0;
    const gap = Math.max(0.9, (2.6 - lvl * 0.11 - late * 0.6) * (0.7 + r() * 0.6));
    const base = { type, arrive: lastSurv + gap, speed: b.speed * (0.9 + late * 0.25 + r() * 0.15) };
    monsters.push(base);
    if (type === 'shambler') { // they come in groups
      const extra = 1 + Math.floor(r() * (1 + lvl / 5));
      for (let k = 0; k < extra; k++) monsters.push({ ...base, arrive: base.arrive + 0.8 + k * 1.1 + r(), x: (r() - 0.5) * 2 });
    }
    if (lvl >= 3 && r() < 0.15 + late * 0.25 && type !== 'vetal' && types.length > 1) {
      monsters.push({ type: pick(types.filter(t => t !== 'vetal')), arrive: base.arrive + 1.5 + r() * 2, speed: base.speed });
    }
    const dark = (stage >= 3 && r() < 0.35) || types.includes('nurse') && monsters.some(m => m.type === 'nurse') || monsters.some(m => m.type === 'chudail');
    stops.push({ floor, survivors, monsters, dark });
  });
  return { building: b, bIndex, stage, stops, final: stage === 4 };
}
