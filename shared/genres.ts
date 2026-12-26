export interface Genre {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  color: string;
  textColor: string;
  stylePrompt: string;
}

export const GENRES: Genre[] = [
  {
    id: 'noir',
    name: 'Film Noir',
    tagline: 'Rain-slicked alleys & hardboiled cynicism',
    emoji: '🕵️',
    color: '#2B3A67',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as a 1940s hardboiled detective film noir in gritty first-person narration: rain-streaked venetian blinds, smoky jazz, cynical similes, shadowy betrayals, and an unexpected twist.',
  },
  {
    id: 'space-opera',
    name: 'Space Opera',
    tagline: 'Hyperdrives, starships & galactic stakes',
    emoji: '🚀',
    color: '#118AB2',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as an epic cinematic space opera: gleaming starships, rebellious smugglers, holographic transmissions, cosmic stakes, and dramatic bridge commands.',
  },
  {
    id: 'gothic-horror',
    name: 'Gothic Horror',
    tagline: 'Candlelit manors & creeping dread',
    emoji: '🕯️',
    color: '#5B2C6F',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as atmospheric Victorian gothic horror: howling moor winds, flickering candelabra, ancestral curses, unsettling whispers, and a chilling final reveal (keep it fun and spooky, not gory).',
  },
  {
    id: 'rom-com',
    name: '90s Rom-Com',
    tagline: 'Meet-cutes, banter & airport sprints',
    emoji: '💘',
    color: '#EF476F',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as a charming, breezy 1990s romantic comedy: witty banter, spilled iced coffee meet-cutes, meddling best friends, a hilarious misunderstanding, and a swoon-worthy grand gesture.',
  },
  {
    id: 'high-fantasy',
    name: 'High Fantasy',
    tagline: 'Prophecies, spells & dragonfire',
    emoji: '🐉',
    color: '#06A77D',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as sweeping high fantasy: ancient runes, enchanted relics, tavern quests, noble oaths, archaic flourishes, and mythical wonder.',
  },
  {
    id: 'wild-west',
    name: 'Wild West',
    tagline: 'High-noon showdowns & dusty saloons',
    emoji: '🤠',
    color: '#D96B27',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as a classic spaghetti western: creaking saloon doors, jingling spurs, sun-baked canyons, laconic gunslingers, and a tense high-noon standoff.',
  },
  {
    id: 'nature-doc',
    name: 'Nature Doc',
    tagline: 'Hushed wildlife narration of pure chaos',
    emoji: '🦜',
    color: '#52B788',
    textColor: '#16201A',
    stylePrompt:
      'Write as a hushed, reverent prestige wildlife documentary narrator (in the spirit of David Attenborough) observing the characters and bizarre events with scientific awe as rare specimens in their natural habitat.',
  },
  {
    id: 'cyberpunk',
    name: 'Cyber Heist',
    tagline: 'Neon skylines & impossible vault jobs',
    emoji: '🕶️',
    color: '#0096C7',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as a slick neon-soaked cyberpunk heist thriller: holographic ads, rogue netrunners, chrome cyberware, pulsing synth tension, and a razor-thin escape.',
  },
  {
    id: 'pirate',
    name: 'Pirate Saga',
    tagline: 'Cursed gold, mutiny & stormy seas',
    emoji: '🏴‍☠️',
    color: '#E76F51',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as a rollicking golden-age pirate adventure: billowing sails, tattered treasure maps, salty nautical slang, double-crossing captains, and roaring ocean storms.',
  },
  {
    id: 'soap-opera',
    name: 'Soap Opera',
    tagline: 'Dramatic gasps & secret evil twins',
    emoji: '🎭',
    color: '#C9184A',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as an outrageously melodramatic daytime soap opera: dramatic close-up gasps, scandalous family secrets, long-lost twins, shattered champagne flutes, and an outrageous cliffhanger.',
  },
  {
    id: 'true-crime',
    name: 'True Crime',
    tagline: 'Gripping podcast voice & shady alibis',
    emoji: '🎙️',
    color: '#3D5A80',
    textColor: '#FFFDF7',
    stylePrompt:
      'Write as an addictive investigative true-crime podcast episode: moody piano pauses, timeline reconstructions, suspicious small-town witnesses, and a jaw-dropping plot twist.',
  },
  {
    id: 'fairy-tale',
    name: 'Fairy Tale',
    tagline: 'Talking beasts & whimsical curses',
    emoji: '✨',
    color: '#F4A261',
    textColor: '#1D1E2C',
    stylePrompt:
      'Write as a classic storybook fairy tale beginning with "Once upon a time": enchanted forests, clever talking animals, mischievous spells, rule-of-three moments, and a cheeky moral at the end.',
  },
];

export const PLAYER_AVATARS = [
  '🍿',
  '🦊',
  '🐙',
  '🐸',
  '🦄',
  '🦖',
  '🐝',
  '🐧',
  '🦁',
  '🐼',
  '🤖',
  '👻',
  '🤠',
  '🧙',
  '🐱',
  '🚀',
] as const;

export const PLAYER_COLORS = [
  '#E63956', // Cherry
  '#1D70B8', // Cobalt
  '#0D9D72', // Emerald
  '#E86A17', // Tangerine
  '#8E44AD', // Berry
  '#0B8793', // Teal
  '#C98A00', // Marigold
  '#C93B7E', // Rose
  '#2F52E0', // Royal Blue
  '#D64527', // Vermilion
  '#2E7D32', // Forest
  '#6D4C41', // Cocoa
  '#00838F', // Cyan Deep
  '#AD1457', // Magenta
  '#5E35B1', // Indigo
  '#558B2F', // Olive Lime
] as const;

export const REACTION_EMOJIS = ['🍿', '😂', '🔥', '🤯', '👏', '💀'] as const;
