const express = require('express');
const http = require('http');
const path = require('path');
const { randomUUID } = require('crypto');
const { Server } = require('socket.io');
const { setupGame, setupBoard } = require('./gameLogic');

const RECONNECT_GRACE = 2 * 60 * 1000; // keep a game alive for 2 minutes after the last human leaves
const BOT_DELAY = 1500; // ms between bot presentations, so humans can follow
const BOT_ACCUSE_CHANCE = 0.25; // chance a bot makes an accusation on its turn

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, '..', 'public')));

// All rooms, kept in memory
const rooms = Object.create(null); // no built-in properties, so a code like "constructor" can't match

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// Check if a name is already used in the room (ignores upper/lower case and extra spaces)
function nameTaken(room, name) {
  const wanted = name.trim().toLowerCase();
  return room.players.some(p => p.name.trim().toLowerCase() === wanted);
}

// Clean a player name: plain text, no spaces around it, max 15 characters
function cleanName(value) {
  return String(value ?? '').trim().slice(0, 15);
}

// True only for whole numbers from 0 up to (but not including) max
function isIndex(value, max) {
  return Number.isInteger(value) && value >= 0 && value < max;
}

// Only the information the lobby screen needs. Never send hands or the solution.
function lobbyView(room) {
  return {
    host: room.host,
    phase: room.phase,
    players: room.players.map(p => ({ id: p.id, name: p.name, isBot: !!p.isBot }))
  };
}

// Find a card in a player's hand, or null if it doesn't exist
function findCard(room, ownerId, type, index) {
  if (!Object.prototype.hasOwnProperty.call(room.hands, ownerId)) return null;
  return room.hands[ownerId][type][Number(index)] ?? null;
}

// Which role a player has, as a text name
function roleOf(room, id) {
  if (id === room.forensicId) return 'Forensic Scientist';
  if (id === room.murdererId) return 'Murderer';
  if (id === room.accompliceId) return 'Accomplice';
  if (room.witnessIds.includes(id)) return 'Witness';
  return 'Investigator';
}

// Who had which role, by name (shown on the results screen)
function rolesByName(room) {
  return Object.fromEntries(room.players.map(p => [p.name, roleOf(room, p.id)]));
}

// Swap Scene tiles (not Location or Cause) for new ones from the reserve pool
function replaceSceneTiles(room, count) {
  for (let n = 0; n < count; n++) {
    const eligible = room.board
      .map((tile, i) => (tile.id !== 'location' && tile.id !== 'cause' ? i : -1))
      .filter(i => i !== -1);
    if (eligible.length === 0 || room.scenePool.length === 0) return;
    const pick = eligible[Math.floor(Math.random() * eligible.length)];
    room.board[pick] = room.scenePool.pop();
  }
}

// Start round 2 or 3
function startNextRound(room, code) {
  room.round++;
    replaceSceneTiles(room, 4);
  io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });
  io.to(code).emit('roundUpdate', { round: room.round });
    io.to(code).emit('chatMessage', { name: 'Game', text: `Round ${room.round} begins! 4 new scene tiles appeared.` });
  placeBotMarkers(room, code);
}

// End the game and reveal everything
function endGame(room, code, winner) {
  room.phase = 'results';
  room.lastResult = {
    winner,
    solution: room.solution || { clue: '(none chosen)', means: '(none chosen)' },
    roles: rolesByName(room)
  };
  io.to(code).emit('gameOver', room.lastResult);
}

// True when every tile has a marker
function allMarked(room) {
  return room.board.every(tile => tile.marker !== null);
}

// Move the presentation turn forward. Used by humans and bots alike.
function advanceTurn(room, code) {
  room.turnIndex = (room.turnIndex + 1) % room.players.length;

  // turnIndex back at 0 means everyone has presented this round
  if (room.turnIndex === 0) {
    if (room.round < 3) {
      startNextRound(room, code);
    } else {
      endGame(room, code, 'Murderer'); // nobody solved it in time
      return;
    }
  }

  const next = room.players[room.turnIndex];
  io.to(code).emit('turnUpdate', { presenterId: next.id, presenter: next.name });
}

// If the Forensic Scientist is a bot, it marks any empty tiles automatically
function placeBotMarkers(room, code) {
  const forensic = room.players.find(p => p.id === room.forensicId);
  if (!forensic || !forensic.isBot) return;

  let changed = false;
  room.board.forEach(tile => {
    if (tile.marker === null) {
      tile.marker = Math.floor(Math.random() * tile.options.length);
      changed = true;
    }
  });
  if (changed) io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });
}

// Shared accusation rules for humans and bots. Returns { ok, correct } or { ok: false, error }.
// clue and means look like "ownerId|cardIndex".
function attemptAccusation(room, code, accuserId, clue, means) {
  if (room.phase === 'final') return { ok: false, error: "Waiting for the Murderer's final guess" };
  if (room.phase !== 'investigation') return { ok: false, error: 'Game is over' };
  if (accuserId === room.forensicId) return { ok: false, error: 'The Forensic Scientist cannot accuse' };
  if (accuserId === room.murdererId) return { ok: false, error: 'The Murderer cannot accuse' };
  if (room.attempted[accuserId]) return { ok: false, error: 'You already used your accusation' };
  if (!room.solution) return { ok: false, error: 'The Murderer has not locked in yet' };

  const [clueOwner, clueIndex] = String(clue).split('|');
  const [meansOwner, meansIndex] = String(means).split('|');
  const clueCard = findCard(room, clueOwner, 'clues', clueIndex);
  const meansCard = findCard(room, meansOwner, 'means', meansIndex);
  if (!clueCard || !meansCard) return { ok: false, error: 'Invalid card' };

  room.attempted[accuserId] = true;
  const correct = clueCard === room.solution.clue && meansCard === room.solution.means;

  if (correct) {
    if (room.witnessIds.length === 0) {
      // No Witness, so the Investigators win right away
      endGame(room, code, 'Investigators');
    } else {
      // The Murderer gets one final guess at the Witness
      room.phase = 'final';
      io.to(code).emit('finalPhase');
      io.to(room.murdererId).emit('finalGuess');

      // Bot Murderer guesses after a short pause
      const murderer = room.players.find(p => p.id === room.murdererId);
      if (murderer && murderer.isBot) {
        setTimeout(() => {
          if (!rooms[code] || room.phase !== 'final') return;
          const pick = room.witnessIds[Math.floor(Math.random() * room.witnessIds.length)];
          resolveWitnessGuess(room, code, pick);
        }, BOT_DELAY * 2);
      }
    }
  }

  return { ok: true, correct };
}

// A bot Investigator, Witness or Accomplice sometimes guesses a random pair of cards on its turn.
// Bots guess at random, so they rarely win, but they make the table feel alive.
function botMaybeAccuse(room, code, bot) {
  if (bot.id === room.forensicId || bot.id === room.murdererId) return;
  if (room.attempted[bot.id]) return;
  if (Math.random() > BOT_ACCUSE_CHANCE) return;

  // Cards can come from any non-Forensic player except the bot itself
  const owners = room.players.filter(p => room.hands[p.id] && p.id !== bot.id);
  if (owners.length === 0) return;

  const randomCard = (type) => {
    const owner = owners[Math.floor(Math.random() * owners.length)];
    const index = Math.floor(Math.random() * room.hands[owner.id][type].length);
    return owner.id + '|' + index;
  };

  io.to(code).emit('chatMessage', { name: 'Game', text: bot.name + ' made an accusation.' });
  attemptAccusation(room, code, bot.id, randomCard('clues'), randomCard('means'));
}

// Bots take presentation turns one at a time, with a short pause.
// It waits whenever a human has the turn or markers are still missing.
function scheduleBotTurn(room, code) {
  if (room.botTimer) return; // already waiting

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (!rooms[code] || room.phase !== 'investigation') return;

    const presenter = room.players[room.turnIndex];
    if (!presenter.isBot) return;   // a human's turn: wait for them
    if (!allMarked(room)) return;   // Forensic Scientist must mark first

    botMaybeAccuse(room, code, presenter);
    if (room.phase !== 'investigation') return; // an accusation may have ended the game

    advanceTurn(room, code);
    scheduleBotTurn(room, code);    // keep going if the next presenter is a bot too
  }, BOT_DELAY);
}

// A reconnected player gets a new socket ID. Move every reference from the old ID to the new one.
function swapPlayerId(room, oldId, newId) {
  room.players.forEach(p => { if (p.id === oldId) p.id = newId; });
  if (room.host === oldId) room.host = newId;
  if (room.forensicId === oldId) room.forensicId = newId;
  if (room.murdererId === oldId) room.murdererId = newId;
  if (room.accompliceId === oldId) room.accompliceId = newId;
  if (room.witnessIds) room.witnessIds = room.witnessIds.map(id => (id === oldId ? newId : id));
  if (room.hands && room.hands[oldId]) {
    room.hands[newId] = room.hands[oldId];
    delete room.hands[oldId];
  }
  if (room.attempted && room.attempted[oldId]) {
    room.attempted[newId] = true;
    delete room.attempted[oldId];
  }
}

// The same public card list that startGame sends
function publicCardsPayload(room) {
  return {
    forensicId: room.forensicId,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      clues: room.hands[p.id] ? room.hands[p.id].clues : [],
      means: room.hands[p.id] ? room.hands[p.id].means : []
    }))
  };
}

// One player's private role info (same fields as the yourRole message)
function roleView(room, id) {
  const role = roleOf(room, id);
  const murderer = room.players.find(p => p.id === room.murdererId);
  const accomplice = room.players.find(p => p.id === room.accompliceId);
  return {
    role,
    hand: room.hands[id] || null,
    murdererName: (role === 'Witness' || role === 'Accomplice') && murderer ? murderer.name : null,
    accompliceId: role === 'Murderer' && accomplice ? accomplice.id : null,
    accompliceName: role === 'Murderer' && accomplice ? accomplice.name : null,
    hasWitness: room.witnessIds.length > 0,
    solutionLocked: !!room.solution
  };
}

// Send a reconnected player everything they need to get back to where they were
function sendFullState(socket, room) {
  socket.emit('lobbyUpdate', lobbyView(room));
  if (room.phase === 'lobby') return;
    // Results screen: send the saved result and stop here
  if (room.phase === 'results') {
    socket.emit('gameOver', room.lastResult);
    return;
  }

  socket.emit('roundUpdate', { round: room.round });
  socket.emit('publicCards', publicCardsPayload(room));
  socket.emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });

  const current = room.players[room.turnIndex];
  socket.emit('turnUpdate', { presenterId: current.id, presenter: current.name });

  socket.emit('yourRole', roleView(room, socket.id));
  if (socket.id === room.forensicId && room.solution) {
    socket.emit('solutionUpdate', room.solution);
  }

  if (room.phase === 'final') {
    socket.emit('finalPhase');
    if (socket.id === room.murdererId) socket.emit('finalGuess');
  }
}

// Final guess result: a right guess means the Murderer wins, a wrong one means the Investigators win
function resolveWitnessGuess(room, code, targetId) {
  room.witnessGuessed = true;
  const correct = room.witnessIds.includes(String(targetId));
  endGame(room, code, correct ? 'Murderer' : 'Investigators');
  return correct;
}

// Put the room back in the lobby for a rematch. Same room code, same players.
function resetRoomForRematch(room, code) {
  clearTimeout(room.botTimer);
  clearTimeout(room.cleanupTimer);
  room.botTimer = null;

  // Humans who disconnected during the game are dropped. Bots stay.
  room.players = room.players.filter(p => p.isBot || p.connected !== false);

  // Make sure someone is still host
  if (!room.players.find(p => p.id === room.host)) {
    const firstHuman = room.players.find(p => !p.isBot);
    if (firstHuman) room.host = firstHuman.id;
  }

  room.phase = 'lobby';
  room.hands = {};
  room.board = [];
  room.scenePool = [];
  room.solution = null;
  room.murdererId = null;
  room.accompliceId = null;
  room.forensicId = null;
  room.witnessIds = [];
  room.witnessGuessed = false;
  room.attempted = {};
  room.turnIndex = 0;
  room.round = 1;

  io.to(code).emit('backToLobby');
  io.to(code).emit('lobbyUpdate', lobbyView(room));
}

io.on('connection', (socket) => {

  socket.on('createRoom', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const name = cleanName(payload);
    if (!name) return callback({ ok: false, error: 'Please enter a name' });

    let code;
    do { code = makeCode(); } while (rooms[code]);

    const token = randomUUID(); // secret: lets this player come back after a disconnect
    rooms[code] = {
      host: socket.id,
      phase: 'lobby',
      players: [{ id: socket.id, name, ready: false, token }]
    };
    socket.join(code);
    socket.data.code = code;

    callback({ ok: true, code, token });
    io.to(code).emit('lobbyUpdate', lobbyView(rooms[code]));
  });

  socket.on('joinRoom', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { code, name: rawName } = payload || {};
    const name = cleanName(rawName);
    if (!name) return callback({ ok: false, error: 'Please enter a name' });

    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'Game already started' });
    if (room.players.length >= 12) return callback({ ok: false, error: 'Room is full (max 12)' });
    if (nameTaken(room, name)) return callback({ ok: false, error: 'That name is already taken in this room' });

    const token = randomUUID();
    room.players.push({ id: socket.id, name, ready: false, token });
    socket.join(code);
    socket.data.code = code;

    callback({ ok: true, token });
    io.to(code).emit('lobbyUpdate', lobbyView(room));
  });

  // A player comes back after a disconnect or page reload
  socket.on('rejoin', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { code, token } = payload || {};
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (!token) return callback({ ok: false, error: 'Missing token' }); // bots have no token

    const player = room.players.find(p => p.token === token);
    if (!player) return callback({ ok: false, error: 'Player not found in this room' });

    swapPlayerId(room, player.id, socket.id);
    player.connected = true;
    clearTimeout(room.cleanupTimer);
    socket.join(code);
    socket.data.code = code;

    sendFullState(socket, room);
    scheduleBotTurn(room, code); // a bot may have been waiting on this player
    callback({ ok: true, phase: room.phase });
  });

  // Host adds a bot: a fake player the server controls
  socket.on('addBot', (callback) => {
    if (typeof callback !== 'function') return;
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.host !== socket.id) return callback({ ok: false, error: 'Only the host can add bots' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'Game already started' });
    if (room.players.length >= 12) return callback({ ok: false, error: 'Room is full (max 12)' });

    const number = room.players.filter(p => p.isBot).length + 1;
    room.players.push({
      id: 'bot-' + Math.random().toString(36).slice(2, 10),
      name: 'Bot ' + number,
      ready: true,
      isBot: true
    });

    callback({ ok: true });
    io.to(code).emit('lobbyUpdate', lobbyView(room));
  });

    // Host removes a bot or a player from the lobby
  socket.on('kickPlayer', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { id } = payload || {};
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.host !== socket.id) return callback({ ok: false, error: 'Only the host can remove players' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'Game already started' });
    if (id === socket.id) return callback({ ok: false, error: "You can't remove yourself" });

    const target = room.players.find(p => p.id === id);
    if (!target) return callback({ ok: false, error: 'Player not found' });

    room.players = room.players.filter(p => p.id !== id);

    // Tell a removed human, and take them out of the room
    if (!target.isBot) {
      const targetSocket = io.sockets.sockets.get(id);
      io.to(id).emit('kicked');
      if (targetSocket) {
        targetSocket.leave(code);
        targetSocket.data.code = null;
      }
    }

    callback({ ok: true });
    io.to(code).emit('lobbyUpdate', lobbyView(room));
  });

  // A player in the lobby leaves on their own
  socket.on('leaveRoom', (callback) => {
    if (typeof callback !== 'function') return;
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'You cannot leave during a game' });

    room.players = room.players.filter(p => p.id !== socket.id);
    socket.leave(code);
    socket.data.code = null;

    if (room.players.every(p => p.isBot)) {
      delete rooms[code];
      return callback({ ok: true });
    }

    // If the host leaves, the next real player becomes host
    if (room.host === socket.id) room.host = room.players.find(p => !p.isBot).id;

    callback({ ok: true });
    io.to(code).emit('lobbyUpdate', lobbyView(room));
  });

  // Host starts the game: assign roles and send each player their private info
  socket.on('startGame', (callback) => {
    if (typeof callback !== 'function') return;
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.host !== socket.id) return callback({ ok: false, error: 'Only the host can start' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'Game already started' });
    if (room.players.length < 4) return callback({ ok: false, error: 'Need at least 4 players' });

    room.phase = 'investigation';
    const { roles, hands } = setupGame(room.players);
    room.hands = hands;
    room.murdererId = Object.keys(roles).find(id => roles[id] === 'Murderer');
    room.accompliceId = Object.keys(roles).find(id => roles[id] === 'Accomplice') || null;
    room.witnessIds = Object.keys(roles).filter(id => roles[id] === 'Witness');
    room.witnessGuessed = false;
    room.forensicId = Object.keys(roles).find(id => roles[id] === 'Forensic Scientist');
    room.turnIndex = 0;   // whose presentation turn it is
    room.attempted = {};  // who has used their one accusation
    room.round = 1;
    const { board, pool } = setupBoard();
    room.board = board;
    room.scenePool = pool;

    // Look these up once and reuse them below
    const murderer = room.players.find(p => p.id === room.murdererId);
    const accomplice = room.players.find(p => p.id === room.accompliceId);

    // A bot Murderer picks its answer right away
    room.solution = null;
    if (murderer.isBot) {
      const hand = hands[room.murdererId];
      const clue = Math.floor(Math.random() * hand.clues.length);
      const means = Math.floor(Math.random() * hand.means.length);
      room.solution = { clue: hand.clues[clue], means: hand.means[means] };
      io.to(room.forensicId).emit('solutionUpdate', room.solution);
      io.to(code).emit('chatMessage', { name: 'Game', text: 'The Murderer has locked in the answer.' });
    }

    io.to(code).emit('roundUpdate', { round: 1 });

    // Cards are public (as in the board game), so everyone can see them
    io.to(code).emit('publicCards', publicCardsPayload(room));
    io.to(code).emit('turnUpdate', { presenterId: room.players[0].id, presenter: room.players[0].name });

    // Private: each player gets only what their role is allowed to know
    room.players.forEach((player) => {
      io.to(player.id).emit('yourRole', roleView(room, player.id));
    });

    // Public: the board is the same for everyone
    io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });

    placeBotMarkers(room, code);
    scheduleBotTurn(room, code);

    callback({ ok: true });
  });

  // Only the Forensic Scientist can place a marker, and only one per tile
  socket.on('placeMarker', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { tileId, option } = payload || {};
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (socket.id !== room.forensicId) return callback({ ok: false, error: 'Only the Forensic Scientist can place markers' });
    if (!room.solution) return callback({ ok: false, error: 'The Murderer must lock in their answer first' });

    const tile = room.board.find(t => t.id === tileId);
    if (!tile) return callback({ ok: false, error: 'Unknown tile' });
    if (tile.marker !== null) return callback({ ok: false, error: 'This tile already has a marker' });
    if (!isIndex(option, tile.options.length)) return callback({ ok: false, error: 'Invalid option' });

    tile.marker = option;
    callback({ ok: true });
    io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });
    scheduleBotTurn(room, code); // presentations may now continue
  });

  // Only the Murderer can choose the solution, and only from their own cards
  socket.on('chooseSolution', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { clue, means } = payload || {};
    const room = rooms[socket.data.code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (socket.id !== room.murdererId) return callback({ ok: false, error: 'Only the Murderer can choose' });
    if (room.solution) return callback({ ok: false, error: 'You already chose' });

    const hand = room.hands[socket.id];
    if (!hand || !isIndex(clue, hand.clues.length) || !isIndex(means, hand.means.length)) {
      return callback({ ok: false, error: 'Invalid card choice' });
    }

    room.solution = { clue: hand.clues[clue], means: hand.means[means] };

    // Private: only the Forensic Scientist learns the answer
    io.to(room.forensicId).emit('solutionUpdate', room.solution);
    // Public: everyone knows the choice is made, but not what it is
    io.to(socket.data.code).emit('chatMessage', { name: 'Game', text: 'The Murderer has locked in the answer.' });

    callback({ ok: true });
  });

  // Discussion chat. The Forensic Scientist is blocked from chatting.
  socket.on('chat', (text, callback) => {
    if (typeof callback !== 'function') return;
    const room = rooms[socket.data.code];
    if (!room) return callback({ ok: false, error: 'Room not found' });

    // Allow one message every half second per player
    const now = Date.now();
    if (socket.data.lastChat && now - socket.data.lastChat < 500) {
      return callback({ ok: false, error: 'Slow down!' });
    }
    socket.data.lastChat = now;

    if (socket.id === room.forensicId) {
      return callback({ ok: false, error: 'The Forensic Scientist cannot use chat for hints' });
    }

    const player = room.players.find(p => p.id === socket.id);
    const clean = String(text ?? '').trim().slice(0, 200);
    if (!clean) return callback({ ok: false, error: 'Empty message' });

    io.to(socket.data.code).emit('chatMessage', { name: player.name, text: clean });
    callback({ ok: true });
  });

  // Only the player whose turn it is can pass the turn
  socket.on('nextTurn', (callback) => {
    if (typeof callback !== 'function') return;
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase === 'final') return callback({ ok: false, error: "Waiting for the Murderer's final guess" });
    if (room.phase !== 'investigation') return callback({ ok: false, error: 'Game is over' });
    if (!room.solution) return callback({ ok: false, error: 'The Murderer must lock in their answer first' });
    if (!allMarked(room)) return callback({ ok: false, error: 'The Forensic Scientist must place a marker on every tile first' });
    if (room.players[room.turnIndex].id !== socket.id) {
      return callback({ ok: false, error: 'It is not your turn' });
    }

    advanceTurn(room, code);
    scheduleBotTurn(room, code);
    callback({ ok: true });
  });

  // Witness, Accomplice and Investigators can accuse. The Murderer and Forensic Scientist cannot.
  socket.on('accuse', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { clue, means } = payload || {};
    const room = rooms[socket.data.code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    callback(attemptAccusation(room, socket.data.code, socket.id, clue, means));
  });

  // The Murderer's one final guess. Only allowed after a correct accusation, and only if there is a Witness.
  socket.on('guessWitness', (payload, callback) => {
    if (typeof callback !== 'function') return;
    const { targetId } = payload || {};
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'final') return callback({ ok: false, error: 'The Murderer can only guess after a correct accusation' });
    if (socket.id !== room.murdererId) return callback({ ok: false, error: 'Only the Murderer can guess' });
    if (room.witnessGuessed) return callback({ ok: false, error: 'You already used your guess' });

    const correct = resolveWitnessGuess(room, code, targetId);
    callback({ ok: true, correct });
  });

    // The host starts a rematch in the same room
  socket.on('playAgain', (callback) => {
    if (typeof callback !== 'function') return;
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'results') return callback({ ok: false, error: 'The game is not over yet' });
    if (room.host !== socket.id) return callback({ ok: false, error: 'Only the host can start a new game' });

    resetRoomForRematch(room, code);
    callback({ ok: true });
  });

  socket.on('disconnect', () => {
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return;

    // In the lobby, a player who leaves is simply removed
    if (room.phase === 'lobby') {
      room.players = room.players.filter(p => p.id !== socket.id);
      if (room.players.every(p => p.isBot)) {
        delete rooms[code];
        return;
      }
      if (room.host === socket.id) room.host = room.players.find(p => !p.isBot).id;
      io.to(code).emit('lobbyUpdate', lobbyView(room));
      return;
    }

    // During a game, keep the seat so the player can come back
    const player = room.players.find(p => p.id === socket.id);
    if (player) player.connected = false;

    // Only delete the game if no human is online for the whole grace period
    const anyHumanOnline = room.players.some(p => !p.isBot && p.connected !== false);
    if (!anyHumanOnline) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = setTimeout(() => {
        clearTimeout(room.botTimer);
        delete rooms[code];
      }, RECONNECT_GRACE);
    }
  });
});

// If something unexpected happens, log it instead of crashing every room
process.on('uncaughtException', (err) => {
  console.error('Unexpected error:', err);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});