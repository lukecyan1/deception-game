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
// 20 categories, each with exactly 6 fixed options
const CATEGORY_POOL = {
  // 1. Incident information
  cause: ['Drowning', 'Poisoning', 'Strangulation', 'Blunt-force Injury', 'Sharp-force Injury', 'Suffocation'],
  location: ['Office', 'Garden', 'Bedroom', 'Kitchen', 'Parking Lot', 'Swimming Pool'],
  incidentType: ['Accident', 'Suspicious Death', 'Reported Disturbance', 'Sudden Incident', 'Unexplained Incident', 'Unknown'],

  // 2. Victim details
  facialExpression: ['Fearful', 'Calm', 'Surprised', 'Confused', 'Angry', 'Unclear'],
  bodyPosition: ['Sitting', 'Standing', 'Lying Down', 'Leaning', 'Curled Up', 'Unusual Position'],
  clothing: ['Formal', 'Casual', 'Uniform', 'Sportswear', 'Sleepwear', 'Damaged Clothing'],
  ageGroup: ['Child', 'Teenager', 'Young Adult', 'Middle-aged Adult', 'Elderly', 'Unknown'],
  victimStatus: ['Resident', 'Employee', 'Guest', 'Customer', 'Visitor', 'Passerby'],

  // 3. People and relationships
  relationship: ['Friend', 'Colleague', 'Family Member', 'Neighbour', 'Stranger', 'Ex-Partner'],
  occupation: ['Student', 'Office Worker', 'Shopkeeper', 'Healthcare Worker', 'Security Staff', 'Visitor'],
  discovery: ['Found by Friend', 'Found by Family', 'Found by Colleague', 'Found by Neighbour', 'Found by Security', 'Found by Stranger'],
  witnessSituation: ['No Witness', 'One Witness', 'Multiple Witnesses', 'Anonymous Report', 'Conflicting Accounts', 'Unknown'],

  // 4. Timeline and environment
  time: ['Early Morning', 'Morning', 'Afternoon', 'Evening', 'Night', 'Midnight'],
  weather: ['Clear', 'Cloudy', 'Rainy', 'Stormy', 'Foggy', 'Windy'],
  season: ['Spring', 'Summer', 'Autumn', 'Winter', 'Dry Season', 'Rainy Season'],
  event: ['Birthday Party', 'Meeting', 'Celebration', 'Work Shift', 'Family Gathering', 'Ordinary Day'],
  lastActivity: ['Working', 'Travelling', 'Meeting Someone', 'Shopping', 'Attending an Event', 'Unknown'],

  // 5. Scene information
  sceneCondition: ['Tidy', 'Messy', 'Disrupted', 'Damaged', 'Wet', 'Unusual'],
  evidence: ['Footprints', 'Fingerprints', 'Broken Object', 'Personal Item', 'Unusual Mark', 'No Obvious Evidence'],
  surroundings: ['Near a Window', 'Near a Door', 'Near Furniture', 'Near a Staircase', 'Near a Vehicle', 'Open Area']
};

// The title shown on each board tile
const TITLES = {
  cause: 'Cause of Death',
  location: 'Location of Crime',
  incidentType: 'Incident Type',
  facialExpression: 'Facial Expression',
  bodyPosition: 'Body Position',
  clothing: 'Clothing',
  ageGroup: 'Age Group',
  victimStatus: "Victim's Status",
  relationship: 'Relationship',
  occupation: 'Occupation',
  discovery: 'Discovery',
  witnessSituation: 'Witness Situation',
  time: 'Time',
  weather: 'Weather',
  season: 'Season',
  event: 'Event',
  lastActivity: 'Last Known Activity',
  sceneCondition: 'Scene Condition',
  evidence: 'Evidence',
  surroundings: 'Surroundings'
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