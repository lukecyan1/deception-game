const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { setupGame } = require('./gameLogic');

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

    room.phase = 'roles';
    const { roles, hands } = setupGame(room.players);

    // Send each secret role ONLY to that player's own socket, never to the whole room
    room.players.forEach((player) => {
      io.to(player.id).emit('yourRole', {
        role: roles[player.id],
        hand: hands[player.id] || null
      });
    });

    callback({ ok: true });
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