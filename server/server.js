const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { setupGame, makeBoard } = require('./gameLogic');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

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

    // Remember who the Forensic Scientist is (the only one allowed to place markers)
    room.forensicId = Object.keys(roles).find(id => roles[id] === 'Forensic Scientist');
    room.board = makeBoard();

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

  socket.on('disconnect', () => {
    for (const code in rooms) {
      const room = rooms[code];
      room.players = room.players.filter(p => p.id !== socket.id);

      if (room.players.length === 0) {
        delete rooms[code];
      } else {
        io.to(code).emit('lobbyUpdate', room);
      }
    }
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});