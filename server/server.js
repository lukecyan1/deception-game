const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const { setupGame, makeBoard, makeScenePool } = require('./gameLogic');

app.use(express.static(path.join(__dirname, '..', 'public')));

// All rooms, kept in memory
const rooms = {};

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

// Find a card in a player's hand, or null if it doesn't exist
function findCard(room, ownerId, type, index) {
  if (!Object.prototype.hasOwnProperty.call(room.hands, ownerId)) return null;
  return room.hands[ownerId][type][Number(index)] ?? null;
}

// Who had which role, by name (shown on the results screen)
function rolesByName(room) {
  return Object.fromEntries(room.players.map(p => [
    p.name,
    p.id === room.forensicId ? 'Forensic Scientist'
      : p.id === room.murdererId ? 'Murderer'
      : 'Investigator'
  ]));
}

// Swap one eligible Scene tile (not Location or Cause) for a new one
function replaceSceneTile(room) {
  const eligible = room.board
    .map((tile, i) => (tile.id !== 'location' && tile.id !== 'cause' ? i : -1))
    .filter(i => i !== -1);
  const pick = eligible[Math.floor(Math.random() * eligible.length)];
  const newTile = room.scenePool.pop();
  if (newTile) room.board[pick] = newTile;
}

// Start round 2 or 3
function startNextRound(room, code) {
  room.round++;
  replaceSceneTile(room);
  io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });
  io.to(code).emit('roundUpdate', { round: room.round });
  io.to(code).emit('chatMessage', { name: 'Game', text: `Round ${room.round} begins! A new scene tile appeared.` });
}

// End the game and reveal everything
function endGame(room, code, winner) {
  room.phase = 'results';
  io.to(code).emit('gameOver', {
    winner,
    solution: room.solution || { clue: '(none chosen)', means: '(none chosen)' },
    roles: rolesByName(room)
  });
}

io.on('connection', (socket) => {
  socket.on('createRoom', (name, callback) => {
    let code;
    do { code = makeCode(); } while (rooms[code]);

    rooms[code] = {
      host: socket.id,
      phase: 'lobby',
      players: [{ id: socket.id, name, ready: false }]
    };
    socket.join(code);
    socket.data.code = code; // remember which room this player is in

    callback({ ok: true, code });
    io.to(code).emit('lobbyUpdate', rooms[code]);
  });

    socket.on('joinRoom', ({ code, name }, callback) => {
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'Game already started' });
    if (room.players.length >= 12) return callback({ ok: false, error: 'Room is full (max 12)' });
    if (nameTaken(room, name)) return callback({ ok: false, error: 'That name is already taken in this room' });

    room.players.push({ id: socket.id, name, ready: false });
    socket.join(code);
    socket.data.code = code;

    callback({ ok: true });
    io.to(code).emit('lobbyUpdate', room);
  });

  // Host starts the game: assign roles and send each player their private info
    socket.on('startGame', (callback) => {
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
    room.solution = null; // filled in when the Murderer chooses

    // Remember who the Forensic Scientist is (the only one allowed to place markers)
    room.forensicId = Object.keys(roles).find(id => roles[id] === 'Forensic Scientist');
    room.board = makeBoard();

    room.turnIndex = 0;   // whose presentation turn it is
    room.attempted = {};  // who has used their one accusation
        room.round = 1;
    room.scenePool = makeScenePool();
    io.to(code).emit('roundUpdate', { round: 1 });

    // Cards are public (as in the board game), so everyone can see them
    io.to(code).emit('publicCards', {
      forensicId: room.forensicId,
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        clues: hands[p.id] ? hands[p.id].clues : [],
        means: hands[p.id] ? hands[p.id].means : []
      }))
    });
    io.to(code).emit('turnUpdate', { presenterId: room.players[0].id, presenter: room.players[0].name });

    // Private: each player gets only their own role and hand
    room.players.forEach((player) => {
      io.to(player.id).emit('yourRole', {
        role: roles[player.id],
        hand: hands[player.id] || null
      });
    });

    // Public: the board is the same for everyone
    io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });

    callback({ ok: true });
  });

    // Only the Forensic Scientist can place a marker, and only one per tile
  socket.on('placeMarker', ({ tileId, option }, callback) => {
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (socket.id !== room.forensicId) return callback({ ok: false, error: 'Only the Forensic Scientist can place markers' });

    const tile = room.board.find(t => t.id === tileId);
    if (!tile) return callback({ ok: false, error: 'Unknown tile' });
    if (tile.marker !== null) return callback({ ok: false, error: 'This tile already has a marker' });
    if (option < 0 || option >= tile.options.length) return callback({ ok: false, error: 'Invalid option' });

    tile.marker = option;
    callback({ ok: true });
    io.to(code).emit('boardUpdate', { forensicId: room.forensicId, tiles: room.board });
  });

    // Only the Murderer can choose the solution, and only from their own cards
  socket.on('chooseSolution', ({ clue, means }, callback) => {
    const room = rooms[socket.data.code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (socket.id !== room.murdererId) return callback({ ok: false, error: 'Only the Murderer can choose' });
    if (room.solution) return callback({ ok: false, error: 'You already chose' });

    const hand = room.hands[socket.id];
    if (!hand || !hand.clues[clue] || !hand.means[means]) {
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
    const room = rooms[socket.data.code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (socket.id === room.forensicId) {
      return callback({ ok: false, error: 'The Forensic Scientist cannot use chat for hints' });
    }

    const player = room.players.find(p => p.id === socket.id);
    const clean = String(text).trim().slice(0, 200);
    if (!clean) return callback({ ok: false, error: 'Empty message' });

    io.to(socket.data.code).emit('chatMessage', { name: player.name, text: clean });
    callback({ ok: true });
  });

    // Only the player whose turn it is can pass the turn
  socket.on('nextTurn', (callback) => {
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'investigation') return callback({ ok: false, error: 'Game is over' });
        // Every tile needs a marker before presentations continue
    if (room.board.some(tile => tile.marker === null)) {
      return callback({ ok: false, error: 'The Forensic Scientist must place a marker on every tile first' });
    }
    if (room.players[room.turnIndex].id !== socket.id) {
      return callback({ ok: false, error: 'It is not your turn' });
    }

    room.turnIndex = (room.turnIndex + 1) % room.players.length;

    // turnIndex back at 0 means everyone has presented this round
    if (room.turnIndex === 0) {
      if (room.round < 3) {
        startNextRound(room, code);
      } else {
        endGame(room, code, 'Murderer'); // nobody solved it in time
        return callback({ ok: true });
      }
    }

    const next = room.players[room.turnIndex];
    io.to(code).emit('turnUpdate', { presenterId: next.id, presenter: next.name });
    callback({ ok: true });
  });

  // One accusation per player (not the Forensic Scientist). Both cards must match.
  socket.on('accuse', ({ clue, means }, callback) => {
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });
    if (room.phase !== 'investigation') return callback({ ok: false, error: 'Game is over' });
    if (socket.id === room.forensicId) return callback({ ok: false, error: 'The Forensic Scientist cannot accuse' });
    if (room.attempted[socket.id]) return callback({ ok: false, error: 'You already used your accusation' });
    if (!room.solution) return callback({ ok: false, error: 'The Murderer has not locked in yet' });

    // clue and means look like "ownerId|cardIndex"
    const [clueOwner, clueIndex] = String(clue).split('|');
    const [meansOwner, meansIndex] = String(means).split('|');
    const clueCard = findCard(room, clueOwner, 'clues', clueIndex);
    const meansCard = findCard(room, meansOwner, 'means', meansIndex);
    if (!clueCard || !meansCard) return callback({ ok: false, error: 'Invalid card' });

    room.attempted[socket.id] = true;
    const correct = clueCard === room.solution.clue && meansCard === room.solution.means;

    if (correct) endGame(room, code, 'Investigators');

    callback({ ok: true, correct });
  });

     socket.on('disconnect', () => {
    const code = socket.data.code;
    const room = rooms[code];
    if (!room) return;

    room.players = room.players.filter(p => p.id !== socket.id);

    if (room.players.length === 0) {
      delete rooms[code];
      return;
    }

    // If the host leaves, the next player becomes host
    if (room.host === socket.id) room.host = room.players[0].id;

    // Keep the turn pointer valid
    if (room.turnIndex >= room.players.length) room.turnIndex = 0;

    io.to(code).emit('lobbyUpdate', room);

    if (room.phase === 'investigation') {
      const current = room.players[room.turnIndex];
      io.to(code).emit('turnUpdate', { presenterId: current.id, presenter: current.name });
    }
  });
});  // <-- this closes io.on('connection', ...)

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});