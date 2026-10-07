// Deterministic end-to-end games through the real audio event router (no speaker output).
// Usage: node scripts/smoke-sanguosha-audio.mjs [games=1000] [firstSeed=7100700]
import { createState } from '../src/sanguosha/state.js';
import { runGame } from '../src/sanguosha/actions.js';
import { createAudioCues } from '../src/sanguosha/audio-cues.js';
import { SOUND_MANIFEST } from '../src/sanguosha/audio.js';

const games = Number(process.argv[2] || 1000), firstSeed = Number(process.argv[3] || 7100700);
if (!Number.isInteger(games) || games < 2 || !Number.isSafeInteger(firstSeed)) throw new Error('Invalid game count or seed');
const report = { games:0, firstSeed, counts:{5:0,8:0}, events:0, wuguUses:0, sounds:{}, winners:{}, errors:[] };
for (let i=0; i<games; i++) {
  const playerCount = i < Math.floor(games/2) ? 5 : 8;
  const state = createState({seed:firstSeed+i,playerCount});
  state.players.forEach(p=>p.isHuman=false);
  const cues = createAudioCues(key=>{
    // Engine callbacks deliberately swallow presentation exceptions; record failures explicitly.
    if (!SOUND_MANIFEST[key]) report.errors.push({seed:firstSeed+i,error:`Unknown sound ${key}`});
    report.sounds[key]=(report.sounds[key]||0)+1;
  });
  try {
    const result = await runGame(state,{
      log(){},onState(){},wait:async()=>{},isAborted:()=>false,
      askHuman:async()=>{report.errors.push({seed:firstSeed+i,error:'Unexpected human question'});return null;},
      onAction(event){report.events++;if(event.type==='use'&&event.cardSub==='wugu')report.wuguUses++;cues.action(event);}
    });
    if (!['lord','rebel','spy'].includes(result?.winner)) throw new Error(`Incomplete match: ${result?.winner}`);
    report.winners[result.winner]=(report.winners[result.winner]||0)+1;
    report.games++;report.counts[playerCount]++;
  } catch(error) { report.errors.push({seed:firstSeed+i,playerCount,error:String(error.stack||error)}); }
}
if (!report.wuguUses) report.errors.push({error:'No Wugu was played; check its real play entry'});
console.log(JSON.stringify(report,null,2));
process.exitCode = report.errors.length ? 1 : 0;
