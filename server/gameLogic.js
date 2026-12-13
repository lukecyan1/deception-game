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

// 12 categories, each with exactly 6 fixed options
const CATEGORY_POOL = {
  cause: ['Drowning', 'Blood Loss', 'Poisoning', 'Strangulation', 'Blunt Force Trauma', 'Stab Wound'],
  location: ['Office', 'Garden', 'Bedroom', 'Kitchen', 'Parking Lot', 'Swimming Pool'],
  time: ['Early Morning', 'Afternoon', 'Evening', 'Night', 'Midnight', 'Before Dawn'],
  relationship: ['Friend', 'Colleague', 'Family Member', 'Neighbour', 'Stranger', 'Ex-Partner'],
  circumstances: ['Alone', 'Crowded', 'Isolated', 'During a Party', 'Locked Room', 'Power Cut'],
  weather: ['Sunny', 'Rainy', 'Stormy', 'Foggy', 'Snowing', 'Windy'],
  activity: ['Reading', 'Cooking', 'Jogging', 'Working Late', 'Watching TV', 'Shopping'],
  transport: ['Car', 'Bicycle', 'Bus', 'Train', 'Motorbike', 'On Foot'],
  job: ['Teacher', 'Engineer', 'Chef', 'Nurse', 'Lawyer', 'Driver'],
  season: ['Spring', 'Summer', 'Autumn', 'Winter', 'Monsoon', 'Dry Season'],
  mood: ['Calm', 'Angry', 'Scared', 'Happy', 'Anxious', 'Drunk'],
  sound: ['Scream', 'Silence', 'Argument', 'Music', 'Dog Barking', 'Glass Breaking']
};

const TITLES = {
  cause: 'Cause of Death',
  location: 'Location of Crime',
  time: 'Time',
  relationship: 'Relationship',
  circumstances: 'Circumstances',
  weather: 'Weather',
  activity: 'Last Activity',
  transport: 'Transport',
  job: 'Victim\'s Job',
  season: 'Season',
  mood: 'Victim\'s Mood',
  sound: 'Sound Heard'
};

function makeTile(key) {
  return { id: key, title: TITLES[key], options: [...CATEGORY_POOL[key]], marker: null };
}

// Pick the board: Cause and Location always, plus 4 random others.
// The other 6 categories become reserve tiles for the Round 2 and 3 swaps.
function setupBoard() {
  const keys = Object.keys(CATEGORY_POOL);
  const others = shuffle(keys.filter(k => k !== 'cause' && k !== 'location'));
  const boardKeys = ['cause', 'location', ...others.slice(0, 4)];
  const reserveKeys = others.slice(4);

  return {
    board: boardKeys.map(makeTile),
    pool: reserveKeys.map(makeTile)
  };
}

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

module.exports = { setupGame, setupBoard };