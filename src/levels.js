// Buildings, stages and the floor-by-floor plan for each run.

export const BUILDINGS = [
  {
    id: 'mumbai', diff: 'Easy', name: 'Sagar Darshan Tower', city: 'Mumbai',
    blurb: 'A tired housing tower in the middle of a monsoon. Power cuts, wet floors and neighbours who did not get out.',
    doorTime: 1.0, speed: 0.85, rideSec: 1.0,
    monsters: [['shambler', 'lurker'], ['shambler', 'runner', 'backwalker', 'lurker'], ['shambler', 'runner', 'chudail', 'stillone', 'lurker'], ['runner', 'chudail', 'shambler', 'double', 'hollow', 'lurker'], ['shambler', 'runner', 'chudail', 'backwalker', 'stillone', 'double', 'lurker']],
    lurk: ['saree', 'man', 'child'], reveal: [4.5, 0.7], twinGap: 1.4,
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
    monsters: [['shambler', 'runner', 'hollow', 'lurker'], ['nurse', 'shambler', 'stillone', 'lurker'], ['bloater', 'runner', 'nurse', 'shade', 'lurker'], ['crawler', 'shambler', 'bloater', 'double', 'backwalker', 'lurker'], ['nurse', 'crawler', 'bloater', 'runner', 'shade', 'hollow', 'lurker']],
    lurk: ['doctor', 'guard', 'child'], reveal: [4, 0.55], twinGap: 1.2,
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
    monsters: [['runner', 'crawler', 'double', 'lurker'], ['vetal', 'runner', 'shade', 'lurker'], ['mimic', 'runner', 'vetal', 'backwalker', 'hollow', 'lurker'], ['crawler', 'mimic', 'nurse', 'stillone', 'double', 'lurker'], ['vetal', 'mimic', 'crawler', 'runner', 'chudail', 'shade', 'backwalker', 'lurker'], ['vetal', 'mimic', 'nurse', 'crawler', 'stillone', 'hollow', 'double', 'lurker'], ['mimic', 'vetal', 'crawler', 'runner', 'bloater', 'chudail', 'shade', 'backwalker', 'double', 'lurker']],
    lurk: ['techie', 'guard', 'man'], reveal: [3.5, 0.4], twinGap: 1.0,
    story: [
      'Gurugram. 3:33 in the morning. Tower B of Cyber Spire is still lit, floor after floor, but nobody is answering their phone.',
      'You run the express lift for the night shift. Tonight the night shift is running from something.',
      'Not everyone who waves at you is a person. Look before you let them in.',
    ],
  },
  {
    id: 'shimla', diff: 'Very hard', name: 'Hotel Glenmore', city: 'Shimla',
    blurb: 'An old hill hotel lost in the fog. Wood, brass and cold air, and guests who never checked out.',
    doorTime: 1.15, speed: 1.35, rideSec: 1.1,
    monsters: [['guest', 'shambler', 'stillone', 'lurker'], ['guest', 'peri', 'runner', 'lurker'], ['tall', 'guest', 'chudail', 'backwalker', 'lurker'], ['peri', 'tall', 'nurse', 'hollow', 'double', 'lurker'], ['guest', 'peri', 'tall', 'crawler', 'shade', 'stillone', 'double', 'lurker']],
    lurk: ['man', 'elder', 'saree'], reveal: [3.5, 0.4], twinGap: 1.0,
    story: [
      'Shimla. 1:40 in the morning. The fog came up the valley at dusk and took the road with it.',
      'Hotel Glenmore was built for the British and never quite let them go. Fifty floors of wood, brass and cold air. The guests stopped coming down for dinner hours ago.',
      'Some of them still walk the corridors. Not all of them touch the floor.',
    ],
  },
  {
    id: 'hyderabad', diff: 'Nightmare', name: 'Silver Arcade Mall', city: 'Hyderabad',
    blurb: 'A mall that closed twelve years ago and turned its lights back on tonight. Something in it moves like a broken tape.',
    doorTime: 1.2, speed: 1.4, rideSec: 1.15,
    monsters: [['static', 'runner', 'mimic', 'lurker'], ['sarkata', 'static', 'crawler', 'lurker'], ['static', 'sarkata', 'vetal', 'bloater', 'hollow', 'lurker'], ['sarkata', 'peri', 'static', 'mimic', 'backwalker', 'double', 'lurker'], ['static', 'sarkata', 'guest', 'tall', 'peri', 'runner', 'vetal', 'shade', 'lurker']],
    lurk: ['techie', 'child', 'guard'], reveal: [3.2, 0.35], twinGap: 1.0,
    story: [
      'Hyderabad. 2:22 in the morning. Silver Arcade closed for good twelve years ago, but tonight its lights came back on.',
      'Fifty floors of shuttered shops, a dead cinema and a food court that still smells of oil. People are trapped inside, and the only way out is your lift.',
      'The screens are glitching, and so are some of the shoppers. Watch how they move.',
    ],
  },
];

export const STAGE_LINES = [
  ['The second night. The rain is worse and the power is gone below floor 20.', 'Three nights now. You have stopped counting the screams.', 'Someone has been knocking on the lift doors between floors.', 'Last night at Sagar Darshan. After this, the building is theirs.'],
  ['The ward lights are failing faster tonight.', 'You found a nurse\'s cap in the lift this morning. You did not leave it there.', 'Floor 31 smells of formalin and something worse.', 'The old wing ends tonight, one way or another.'],
  ['The badge readers are still beeping. Nobody is swiping in.', 'Something is hanging in the lobbies now. It was not there yesterday.', 'You heard your own voice calling from floor 40.', 'The cooling fans on the server floors have stopped. Something else is breathing up there now.', 'The guards stopped answering the radio an hour ago. The last thing they said was your name.', 'Tower B. Last shift. Everyone left up there is waiting for you. Bring them down.'],
  ['The heating has failed. Your breath shows in the lift now.', 'The bell at reception rang on its own at three. Nobody was standing there.', 'One of the rooms keeps calling the lift. That room was sealed in 1931.', 'Last night at Glenmore. The fog is inside the building now.'],
  ['The music came back on in the empty shops. The same song, again and again.', 'Someone has moved the mannequins closer to the lift.', 'The cinema is showing a film tonight. Nobody bought a ticket.', 'Silver Arcade, last shift. After this, no building needs you. Bring them down.'],
];

export const MONSTER_INFO = {
  collector: 'Rain Collector', shambler: 'Shambler', runner: 'Runner', chudail: 'Chudail', nurse: 'Pale Nurse',
  bloater: 'Bloater', crawler: 'Ceiling Crawler', vetal: 'Vetal', mimic: 'Mimic',
  stillone: 'The Still One', backwalker: 'Backwards Man', shade: 'Shade', hollow: 'The Hollow', double: 'The Double',
  peri: 'Pichal Peri', sarkata: 'Sar Kata', guest: 'The Guest', static: 'The Static', tall: 'Brahmadaitya',
};

export const TOTAL_SURVIVORS = 15;
// every stage has one number, counted through the buildings in order; saved scores use it
export const FIRST = BUILDINGS.map((_, i) => BUILDINGS.slice(0, i).reduce((n, b) => n + b.monsters.length, 0));
export const LAST = FIRST.at(-1) + BUILDINGS.at(-1).monsters.length - 1;
export const levelOf = (b, s) => FIRST[b] + s;
export const fromLevel = l => { const b = FIRST.findLastIndex(f => f <= l); return [b, l - FIRST[b]]; };
// how fast each kind of survivor moves: kids run, old people shuffle
export const SPEED = { adult: 3, child: 3.8, elder: 1.6, doctor: 3.2 };

// Small seeded random so a stage is the same every time you play it.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296);
}

// Build the list of stops for one run.
export function makeRun(bIndex, stage, daily = 0) {
  const b = BUILDINGS[bIndex];
  const r = rng(daily + 1000 + bIndex * 97 + stage * 13);
  const pick = a => a[Math.floor(r() * a.length)];
  const types = b.monsters[stage];
  const lvl = levelOf(bIndex, stage); // 0..LAST, overall difficulty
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
      survivors.push({ kind, delay: 0.3 + k * (0.5 + r() * 0.9) + r() * 0.6, z: kind === 'elder' ? -5 - r() * 5 : -7 - r() * 9, x: (r() - 0.5) * 2 }); // in front of the monsters, so nobody steps out of them
    }
    const monsters = [];
    // a lurker looks like a survivor, so it only comes with real survivors, and not too often
    const kinds = n > 0 ? types : types.filter(t => t !== 'lurker' && t !== 'double'); // these two need a real person to copy
    let type = n === 0 && types.includes('mimic') && r() < 0.6 ? 'mimic' : pick(kinds);
    if ((type === 'lurker' || type === 'double') && r() < 0.4) type = pick(kinds.filter(t => t !== 'lurker'));
    // when the slowest of them could reach the door: their real path, at the low end of their speed
    const lastSurv = survivors.length ? Math.max(...survivors.map(s => s.delay + 0.05 + Math.hypot(s.x * 0.6, s.z + 0.35) / (SPEED[s.kind] * 0.92))) : 0;
    // always time to shut the doors after the last one is in: closing time plus a human reaction
    const gap = Math.max(b.doorTime * 0.63 + 0.55, (2.6 - lvl * 0.11 - late * 0.6) * (0.7 + r() * 0.6));
    const base = { type, arrive: Math.max(lastSurv, 1.1) + gap, speed: b.speed * (0.9 + late * 0.25 + r() * 0.15) };
    monsters.push(base);
    if (type === 'shambler') { // they come in groups
      const extra = 1 + Math.floor(r() * (1 + lvl / 5));
      for (let k = 0; k < extra; k++) monsters.push({ ...base, arrive: base.arrive + 0.8 + k * 1.1 + r(), x: (r() - 0.5) * 2 });
    }
    if (lvl >= 3 && r() < 0.15 + late * 0.25 && type !== 'vetal' && types.length > 1) {
      monsters.push({ type: pick(kinds.filter(t => t !== "vetal" && t !== "double" && t !== "stillone")), arrive: base.arrive + 1.5 + r() * 2, speed: base.speed });
    }
    const dark = (stage >= 3 && r() < 0.35) || types.includes('nurse') && monsters.some(m => m.type === 'nurse') || monsters.some(m => m.type === 'chudail');
    stops.push({ floor, survivors, monsters, dark });
  });
  // An apparition on the second Mumbai landing. Preserve the generated rescue window.
  if (bIndex === 0) {
    const stop = stops[1];
    stop.monsters = [{ type: 'collector', arrive: Math.max(4.6, stop.monsters[0].arrive), speed: 1 }];
    stop.dark = false;
  }
  return { building: b, bIndex, stage, stops, final: stage === b.monsters.length - 1 };
}
