const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve the files in the public folder (index.html, css, js)
app.use(express.static(path.join(__dirname, '..', 'public')));

// All rooms, kept in memory: { "ABCD": { host, players: [...] } }
const rooms = {};

// Make a random 4-letter room code (no confusing letters like I, O, 0, 1)
function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

io.on('connection', (socket) => {
  // A player creates a room and becomes the host
  socket.on('createRoom', (name, callback) => {
    let code;
    do { code = makeCode(); } while (rooms[code]);

    rooms[code] = {
      host: socket.id,
      players: [{ id: socket.id, name, ready: false }]
    };
    socket.join(code);

    callback({ ok: true, code });
    io.to(code).emit('lobbyUpdate', rooms[code]);
  });

  // A player joins with a room code
  socket.on('joinRoom', ({ code, name }, callback) => {
    const room = rooms[code];
    if (!room) return callback({ ok: false, error: 'Room not found' });

    room.players.push({ id: socket.id, name, ready: false });
    socket.join(code);

    callback({ ok: true });
    io.to(code).emit('lobbyUpdate', room);
  });

  // Remove a player who disconnects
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