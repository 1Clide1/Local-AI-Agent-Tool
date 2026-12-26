/** What never stands still in a real scene, how it moves, and the words that already say so. Models keep these like a painting unless they are told. */
const LIVING: { what: RegExp; said: RegExp; text: string }[] = [
  { what: /\b(?:flames?|fires?|campfire|bonfire|torch(?:es)?|candles?|burning)\b/i, said: /\b(?:new shape in every moment|flames? (?:leap|lick|blaze|roar)\w*)\b/i, text: 'The fire burns wildly the whole time like a real one: the flames lick upwards, leap, split and take a new shape in every moment, never the same twice. Small glowing sparks fly up from them, and their warm light wavers on everything near them.' },
  { what: /\b(?:rain(?:y|ing|s)?|drizzle|downpour)\b/i, said: /\brain\w* (?:falls|pours|keeps)|falling rain\b/i, text: 'The rain falls without a pause: drops streak down through the whole picture, splash on the ground and make rings in the puddles.' },
  { what: /\b(?:snow(?:y|ing|fall|flakes?|storm)?|blizzard)\b/i, said: /\b(?:snowflakes? (?:fall|drift)|falling snow)/i, text: 'Snow keeps falling: flakes drift down at different speeds in front of and behind the subject, and some loose snow blows over the ground.' },
  { what: /\b(?:river|stream|ocean|sea|lake|waterfall|swamp|pond|puddles?|water)\b/i, said: /\b(?:ripples? (?:spread|move)|flowing water|waves roll)/i, text: 'The water never stands still: it ripples and flows, and its reflections move with it.' },
  { what: /\b(?:smoke|steam|fog|mist|clouds?)\b/i, said: /\b(?:drifts?|swirls?|rolls)\b/i, text: 'Smoke, fog and clouds drift slowly and evenly.' },
  { what: /\b(?:trees?|forest|leaves|grass|reeds?|flowers?|meadow|jungle)\b/i, said: /\b(?:sways?|rustl\w+)\b/i, text: 'Leaves and grass sway gently in the wind.' },
];
const MOST = 3;
const MOVES_ALONG = /\b(?:walk|run|rid|driv|fly|flies|swim|jog|march|crawl|stroll|skat|ski)\w*\b/i;
const STAYS = 'The camera moves along at exactly the same speed, so the subject stays whole and in the middle of the picture from the first moment to the last, and only the surroundings pass by.';

/**
 * Adds what a description of a video does not say about fire, rain, snow and everything else that always moves. The first ones matter most.
 * Whoever moves along also stays in the picture.
 */
export function keepAlive(prompt: string, scene = ''): string {
  const missing = LIVING.filter(({ what, said }) => what.test(`${prompt} ${scene}`) && !said.test(prompt)).slice(0, MOST);
  const stays = MOVES_ALONG.test(`${prompt} ${scene}`) && !prompt.includes('in the middle of the picture from') ? [STAYS] : [];
  return [prompt.trim(), ...stays, ...missing.map(({ text }) => text)].join(' ');
}
