// Clue cards: the weapon or object used. Each game uses unique cards from this pool.
const CLUE_POOL = [
  'Knife', 'Rope', 'Handgun', 'Revolver', 'Baseball Bat', 'Candlestick',
  'Hammer', 'Crowbar', 'Wrench', 'Frying Pan', 'Scissors', 'Letter Opener',
  'Axe', 'Syringe', 'Poison Bottle', 'Pillow', 'Belt', 'Electric Cable',
  'Glass Bottle', 'Ice Pick', 'Scarf', 'Fire Poker', 'Shovel', 'Heavy Book',
  'Bread Knife', 'Brick', 'Wine Bottle', 'Golf Club', 'Dumbbell', 'Tennis Racket',
  'Stapler', 'Clothes Iron', 'Hair Dryer', 'Kettle', 'Fire Extinguisher', 'Garden Hose',
  'Pesticide Can', 'Meat Cleaver', 'Chainsaw', 'Glass Shard', 'Ceramic Vase', 'Marble Ashtray',
  'Paperweight', 'Table Lamp', 'Bicycle Chain', 'Ski Pole', 'Steel Pipe', 'Heavy Stone'
];

// Means cards: an item the victim had with them when they died
const MEANS_POOL = [
  'Wristwatch', 'Phone', 'Wallet', 'Car Keys', 'Glasses', 'Umbrella',
  'Pen', 'Coffee Mug', 'Notebook', 'Earbuds', 'Lighter', 'Lipstick',
  'House Keys', 'Sunglasses', 'Handbag', 'Backpack', 'Hat', 'Gloves',
  'Tablet', 'Camera', 'Bottle of Water', 'Pocket Knife', 'Cigarettes', 'Medicine Bottle',
  'Keychain', 'Passport', 'Ring', 'Necklace', 'Earrings', 'Bracelet',
  'Reading Glasses', 'Laptop', 'Calculator', 'Tea Cup', 'Sandwich', 'Chocolate Bar',
  'Newspaper', 'Playing Cards', 'Chess Piece', 'Toy Car', 'Hairbrush', 'Comb',
  'Perfume Bottle', 'Money Clip', 'Business Card', 'Ticket Stub', 'Cufflinks', 'Walking Stick'
];

// Shuffle an array (Fisher-Yates): returns a new, mixed-up copy
function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Make placeholder names for board options: ["Place 1", "Place 2", ...]
function makeDeck(prefix, count) {
  return Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`);
}

// Assign roles and deal cards. Returns { roles, hands } keyed by socket id.
// Each game draws unique names from the pools, so no two players hold the same card.
function setupGame(players) {
  const shuffled = shuffle(players);
  const roles = {};

  // 7+ players: one Accomplice and one Witness join the Investigators
  const bigGame = players.length >= 7;

  shuffled.forEach((player, i) => {
    if (i === 0) roles[player.id] = 'Forensic Scientist';
    else if (i === 1) roles[player.id] = 'Murderer';
    else if (i === 2 && bigGame) roles[player.id] = 'Accomplice';
    else if (i === 3 && bigGame) roles[player.id] = 'Witness';
    else roles[player.id] = 'Investigator';
  });

  // Everyone except the Forensic Scientist gets 4 Clue and 4 Means cards
  const nonForensic = players.filter(p => roles[p.id] !== 'Forensic Scientist');
  const clueDeck = shuffle(CLUE_POOL);
  const meansDeck = shuffle(MEANS_POOL);

  const hands = {};
  nonForensic.forEach((player, i) => {
    hands[player.id] = {
      clues: clueDeck.slice(i * 4, i * 4 + 4),
      means: meansDeck.slice(i * 4, i * 4 + 4)
    };
  });

  return { roles, hands };
}

// Build the board: Location of Crime, Cause of Death, and 4 Scene tiles
// Each tile has 6 options. marker is the chosen option index, or null.
function makeBoard() {
  const tiles = [
    { id: 'location', title: 'Location of Crime', options: makeDeck('Place', 6), marker: null },
    { id: 'cause', title: 'Cause of Death', options: makeDeck('Cause', 6), marker: null }
  ];

  for (let i = 1; i <= 4; i++) {
    tiles.push({ id: 'scene' + i, title: 'Scene Tile ' + i, options: makeDeck('Detail', 6), marker: null });
  }

  return tiles;
}

// Extra Scene tiles that replace old ones in rounds 2 and 3
function makeScenePool() {
  const tiles = Array.from({ length: 8 }, (_, i) => ({
    id: 'extra' + (i + 1),
    title: 'Extra Scene ' + (i + 1),
    options: makeDeck('Extra ' + (i + 1), 6),
    marker: null
  }));
  return shuffle(tiles);
}

module.exports = { setupGame, makeBoard, makeScenePool };