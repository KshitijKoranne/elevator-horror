// Every voice line in the game: [file, voice, text, speed]. Run: node tools/voice/lines.mjs
import { BUILDINGS, STAGE_LINES } from '../../src/levels.js';
const N = 'bm_george';
const L = [
  ['v-m1', 'bm_lewis', 'Wait! Hold the lift!', 1.15], ['v-m2', 'bm_daniel', "Don't close it! Please!", 1.15], ['v-m3', 'bm_george', 'Wait for me!', 1.1],
  ['v-f1', 'bf_emma', 'Wait! Please, wait!', 1.15], ['v-f2', 'bf_isabella', 'Hold the door!', 1.15], ['v-f3', 'bf_alice', "Don't leave us here!", 1.1],
  ['v-c1', 'af_sky', 'Uncle, wait!', 1.1], ['v-c2', 'af_sky', "Please don't go!", 1.1],
  ['v-tm', 'bm_lewis', 'Thank you. Thank you.', 1], ['v-tf', 'bf_emma', 'Oh god. Thank you.', 1],
  ['v-mimic', 'bm_daniel', 'Wait... hold the lift... please...', 0.8],
];
BUILDINGS.forEach((B, b) => {
  L.push([`story-${b}-0`, N, B.story.join(' '), 0.95]);
  STAGE_LINES[b].forEach((t, s) => L.push([`story-${b}-${s + 1}`, N, `${t} ${B.story[B.story.length - 1]}`, 0.95]));
});
L.push(['story-end', N, 'The last lift is down. Your shift is over. For tonight.', 0.9]);
console.log(JSON.stringify(L));
