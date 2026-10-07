import { CARD_NAMES, CARD_TYPES } from './cards.js';

const SUB_BY_NAME = Object.fromEntries(Object.entries(CARD_NAMES).map(([sub, name]) => [name, sub]));

// Translate public engine events into sounds. Keep presentation duplicates out of
// the player so different, legitimate actions can still play the same sound.
export function createAudioCues(play) {
  const judged = new Set();
  const responses = new Set();
  const dead = new Set();
  const soundedShan = new Set();
  let lastTurn = null;

  function action(event) {
    if (!event) return;
    switch (event.type) {
      case 'use': {
        // 丈八 and delegated responses can expose several physical cards for one
        // effective response. responseId deliberately does not replace UI cards.
        if (event.responseId != null) {
          if (responses.has(event.responseId)) return;
          responses.add(event.responseId);
        }
        // Response events retain the physical cardSub (e.g. 龙胆杀当闪).
        const sub = SUB_BY_NAME[event.cardName] || event.cardSub;
        if (!event.response || sub === 'sha') soundedShan.clear();
        if (sub === 'sha') return play('slash');
        if (sub === 'shan') {
          const responder = event.responseForSeat ?? event.sourceSeat;
          if (responder != null) soundedShan.add(responder);
          return play('dodge');
        }
        // 桃 is announced by the actual healing, not by an attempted use.
        if (sub === 'tao') return;
        if (sub === 'jiu') return play('drink');
        const type = CARD_TYPES[sub];
        if (type === 'equip') return play('equip');
        if (type === 'trick' || type === 'delay') return play('trick');
        return;
      }
      case 'dodge':
        // A physical/converted 闪 was already audible; 八卦 without a card was not.
        if (soundedShan.delete(event.sourceSeat)) return;
        return play('dodge');
      case 'judge':
        if (event.presentationId != null) {
          if (judged.has(event.presentationId)) return;
          judged.add(event.presentationId);
        }
        return play('judge');
      case 'damage':
        return play(event.cardSub === 'shandian' ? 'thunder' : 'damage');
      case 'heal':
        return play('heal');
      case 'death':
        if (event.targetSeat != null) {
          if (dead.has(event.targetSeat)) return;
          dead.add(event.targetSeat);
        }
        return play('death');
      case 'skill':
        return play('trick');
      case 'reveal':
        return play('judge');
      // 五谷's reveal and dying are follow-up visuals, not a second effect.
      default:
        return;
    }
  }

  return {
    action,
    turn(turnCount, seat) {
      const key = `${turnCount}:${seat}`;
      if (key === lastTurn) return;
      lastTurn = key;
      return play('turn');
    },
    reset() {
      judged.clear();
      responses.clear();
      dead.clear();
      soundedShan.clear();
      lastTurn = null;
    }
  };
}
