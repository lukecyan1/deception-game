// Connect this browser to the server
const socket = io();

// Shows one screen and hides the others
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.remove('active');
  });
  document.getElementById(id).classList.add('active');
}

// Ask the server to create a room
function createRoom() {
  const name = document.getElementById('hostName').value.trim();
  if (!name) {
    document.getElementById('roomInfo').textContent = 'Please enter a name first.';
    return;
  }

  // emit sends the request, and the function at the end gets the server's answer
  socket.emit('createRoom', name, (response) => {
    if (response.ok) {
      document.getElementById('roomInfo').textContent = 'Room code: ' + response.code;
    }
  });
}

// The server sends this whenever the room changes
socket.on('lobbyUpdate', (room) => {
  console.log('Lobby update:', room);
});

// Ask the server to put this player into an existing room
function joinRoom() {
  const name = document.getElementById('joinName').value.trim();
  const code = document.getElementById('joinCode').value.trim().toUpperCase();
  const info = document.getElementById('joinInfo');

  if (!name || !code) {
    info.textContent = 'Please enter your name and the room code.';
    return;
  }

  socket.emit('joinRoom', { code, name }, (response) => {
    if (response.ok) {
      info.textContent = 'Joined room ' + code + '!';
    } else {
      info.textContent = response.error;
    }
  });
}