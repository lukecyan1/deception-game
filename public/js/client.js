const socket = io();
let allPlayers = []; // filled in when the game starts
let isHostNow = false; // true when this tab is the host
let myAccompliceId = null; // only the Murderer gets this
let solutionKnown = false; // true once the answer is locked, so markers can be placed

// Shows one screen and hides the others
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.remove('active');
  });
  document.getElementById(id).classList.add('active');
}

function createRoom() {
  const name = document.getElementById('hostName').value.trim();
  if (!name) {
    document.getElementById('roomInfo').textContent = 'Please enter a name first.';
    return;
  }

  socket.emit('createRoom', name, (response) => {
    if (response.ok) {
      sessionStorage.setItem('roomCode', response.code);
      sessionStorage.setItem('playerToken', response.token);
      document.getElementById('lobbyCode').textContent = response.code;
      showScreen('lobby');
    } else {
      document.getElementById('roomInfo').textContent = response.error;
    }
  });
}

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
      sessionStorage.setItem('roomCode', code);
      sessionStorage.setItem('playerToken', response.token);
      document.getElementById('lobbyCode').textContent = code;
      showScreen('lobby');
    } else {
      info.textContent = response.error;
    }
  });
}

function startGame() {
  socket.emit('startGame', (response) => {
    if (!response.ok) {
      document.getElementById('lobbyStatus').textContent = response.error;
    }
  });
}

function addBot() {
  socket.emit('addBot', (response) => {
    if (!response.ok) document.getElementById('lobbyStatus').textContent = response.error;
  });
}

// Update the player list whenever the room changes (lobby and board)
// Update the player list whenever the room changes (lobby and board)
socket.on('lobbyUpdate', (room) => {
   isHostNow = room.host === socket.id;
  const lobbyList = document.getElementById('playerList');
  const boardList = document.getElementById('boardPlayers');
  lobbyList.innerHTML = '';
  boardList.innerHTML = '';

  const isHost = room.host === socket.id;

  room.players.forEach(player => {
    const you = player.id === socket.id ? ' (you)' : '';
    const crown = player.id === room.host ? ' 👑' : '';
    const bot = player.isBot ? ' 🤖' : '';
    const text = player.name + you + crown + bot;

    // Lobby list: the host gets a remove button next to every other player
    const li1 = document.createElement('li');
    li1.textContent = text;
    if (isHost && player.id !== socket.id) {
      const kick = document.createElement('button');
      kick.className = 'kick-btn';
      kick.textContent = '✖ Remove';
      kick.onclick = () => kickPlayer(player.id);
      li1.appendChild(kick);
    }
    lobbyList.appendChild(li1);

    // Board list: names only
    const li2 = document.createElement('li');
    li2.textContent = text;
    boardList.appendChild(li2);
  });

  // Only the host sees the lobby buttons
  document.getElementById('startBtn').style.display = isHost ? 'block' : 'none';
  document.getElementById('addBotBtn').style.display = isHost ? 'block' : 'none';
  document.getElementById('lobbyStatus').textContent =
    room.players.length + ' player(s) joined (minimum 4)';
});

// Private message: this player's secret role and cards
socket.on('yourRole', ({ role, hand, murdererName, accompliceId, accompliceName, solutionLocked }) => {
  myAccompliceId = accompliceId || null;
    solutionKnown = !!solutionLocked;
  document.getElementById('roleName').textContent = role;
    const roleImage = document.getElementById('roleImage');
  roleImage.innerHTML = '';
  roleImage.appendChild(makeCardImage('roles', toFileName(role), role));

  const cardsDiv = document.getElementById('cards');
  cardsDiv.innerHTML = '';

  if (!hand) {
    cardsDiv.textContent = 'You know the solution. Guide the investigators with scene clues.';
  } else {
    showCards('Clue cards', hand.clues, 'clues');
    showCards('Means cards', hand.means, 'means');
  }

  // Witness and Accomplice both know who the Murderer is
  if (murdererName) {
    const note = document.createElement('p');
    note.style.color = '#ffb3d9';
    note.textContent = role === 'Accomplice'
      ? 'You are the Murderer\'s accomplice. The Murderer is: ' + murdererName + '. Keep it secret!'
      : 'You know the Murderer is: ' + murdererName + '. Keep it secret!';
    cardsDiv.appendChild(note);
  }

  // The Murderer knows their accomplice
  if (accompliceName) {
    const note = document.createElement('p');
    note.style.color = '#ffb3d9';
    note.textContent = 'Your accomplice is: ' + accompliceName + '. Keep it secret!';
    cardsDiv.appendChild(note);
  }

  if (role === 'Murderer' && hand) showMurdererChoice(hand);

  // The Murderer must lock in an answer before the board opens
  const mustLock = role === 'Murderer' && !solutionLocked;
  document.getElementById('boardBtn').disabled = mustLock;
  document.getElementById('lockNote').textContent = mustLock
    ? '🔒 Murderer: lock in your secret answer first. The board opens after that.'
    : '';

  // The Murderer and Forensic Scientist cannot accuse
  document.getElementById('accuseBox').style.display =
    (role === 'Murderer' || role === 'Forensic Scientist') ? 'none' : 'block';

  showScreen('role');
});

// Show a title and a row of cards, each with its image and name
function showCards(title, cards, folder) {
  const cardsDiv = document.getElementById('cards');

  const heading = document.createElement('h3');
  heading.textContent = title;
  cardsDiv.appendChild(heading);

  const row = document.createElement('div');
  row.className = 'card-row';

  cards.forEach(card => {
    const item = document.createElement('div');
    item.className = 'card-item';
    item.appendChild(makeCardImage(folder, toFileName(card), card));

    const name = document.createElement('p');
    name.className = 'card-name';
    name.textContent = card;
    item.appendChild(name);

    row.appendChild(item);
  });

  cardsDiv.appendChild(row);
}

// Draw the board whenever the server sends an update
let lastBoard = null; // remembered so the board can be redrawn

// Draw the board whenever the server sends an update
socket.on('boardUpdate', ({ forensicId, tiles }) => {
  lastBoard = { forensicId, tiles };
  drawBoard(forensicId, tiles);
});

function drawBoard(forensicId, tiles) {
  const div = document.getElementById('tiles');
  div.innerHTML = '';
  const isForensic = socket.id === forensicId;

  tiles.forEach(tile => {
    const box = document.createElement('div');
    box.className = tile.id === 'cause' ? 'tile tile-key' : 'tile';

    const title = document.createElement('h3');
    title.textContent = tile.title;
    box.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'tile-options';

    tile.options.forEach((option, i) => {
      const btn = document.createElement('button');
      const picked = tile.marker === i;
      btn.className = picked ? 'option picked' : 'option';
      btn.textContent = (picked ? '📍 ' : '') + option;
      // Clickable only for the Forensic Scientist, on unmarked tiles, after the answer is locked
      btn.disabled = !isForensic || tile.marker !== null || !solutionKnown;
      btn.onclick = () => placeMarker(tile.id, i);
      grid.appendChild(btn);
    });

    box.appendChild(grid);
    div.appendChild(box);
  });

  let status;
  if (!isForensic) {
    status = 'Watch the markers and discuss the clues.';
  } else if (!solutionKnown) {
    status = '🔒 Waiting for the Murderer to lock in their answer.';
  } else {
    status = 'You are the Forensic Scientist. Place one marker on each tile.';
  }
  document.getElementById('boardStatus').textContent = status;
}

function placeMarker(tileId, option) {
  socket.emit('placeMarker', { tileId, option }, (response) => {
    if (!response.ok) {
      document.getElementById('boardStatus').textContent = response.error;
    }
  });
}

// Dropdowns so the Murderer can pick one Clue and one Means from their hand
function showMurdererChoice(hand) {
  const box = document.createElement('div');
  box.innerHTML = `
    <h3>Choose your secret answer</h3>
    <select id="clueChoice"></select>
    <select id="meansChoice"></select>
    <button onclick="chooseSolution()">Lock in my answer</button>
    <p id="solutionStatus"></p>`;
  document.getElementById('cards').appendChild(box);

  fillSelect('clueChoice', hand.clues);
  fillSelect('meansChoice', hand.means);
}

// Fill a dropdown: the value is the card's index, the text is its name
function fillSelect(id, cards) {
  const select = document.getElementById(id);
  cards.forEach((card, i) => {
    const option = document.createElement('option');
    option.value = i;
    option.textContent = card;
    select.appendChild(option);
  });
}

function chooseSolution() {
  const clue = Number(document.getElementById('clueChoice').value);
  const means = Number(document.getElementById('meansChoice').value);

  socket.emit('chooseSolution', { clue, means }, (response) => {
    document.getElementById('solutionStatus').textContent =
      response.ok ? 'Locked in. Keep it secret! 🤫' : response.error;
    if (response.ok) {
      document.getElementById('boardBtn').disabled = false;
      document.getElementById('lockNote').textContent = '✅ Answer locked. You can open the board now.';
    }
  });
}

// Only the Forensic Scientist receives this
// Only the Forensic Scientist receives this, and it means the answer is locked
// Only the Forensic Scientist receives this: show the locked card pictures
socket.on('solutionUpdate', ({ clue, means }) => {
  solutionKnown = true;

  const box = document.getElementById('secretSolution');
  box.innerHTML = '';
  box.style.display = 'block';

  const title = document.createElement('h3');
  title.textContent = '🔒 Secret solution';
  box.appendChild(title);

  const row = document.createElement('div');
  row.className = 'card-row';
  row.appendChild(makeSolutionCard('clues', clue));
  row.appendChild(makeSolutionCard('means', means));
  box.appendChild(row);

  // Redraw the board so the marker buttons become clickable
  if (lastBoard) drawBoard(lastBoard.forensicId, lastBoard.tiles);
});

// One solution card: picture plus name
function makeSolutionCard(folder, name) {
  const item = document.createElement('div');
  item.className = 'card-item';
  item.appendChild(makeCardImage(folder, toFileName(name), name));

  const label = document.createElement('p');
  label.className = 'card-name';
  label.textContent = name;
  item.appendChild(label);

  return item;
}

function sendChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;

  socket.emit('chat', text, (response) => {
    if (response.ok) {
      input.value = '';
    } else {
      document.getElementById('boardStatus').textContent = response.error;
    }
  });
}

socket.on('chatMessage', ({ name, text }) => {
  const log = document.getElementById('chatLog');
  const line = document.createElement('p');
  // Game notices get their own look, so players spot them quickly
  line.className = name === 'Game' ? 'chat-line chat-game' : 'chat-line';
  line.textContent = name + ': ' + text;
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
});

// Send the chat when the player presses Enter
document.getElementById('chatInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') sendChat();
});

// Everyone sees all Clue and Means cards, so accusation dropdowns get filled here
// Everyone sees all Clue and Means cards, so the accuse grids get filled here
// Everyone sees all Clue and Means cards, so the accuse grid is drawn here
socket.on('publicCards', ({ forensicId, players }) => {
  allPlayers = players; // needed for the Witness guess dropdown

  // The Forensic Scientist has no cards, so they can't accuse
  document.getElementById('accuseBox').style.display = socket.id === forensicId ? 'none' : 'block';

  renderPlayerBoxes(players);
});

socket.on('turnUpdate', ({ presenterId, presenter }) => {
  const isMyTurn = socket.id === presenterId;
  const box = document.getElementById('turnBox');

  // Highlight the whole turn box when it's your turn
  box.classList.toggle('my-turn', isMyTurn);

  document.getElementById('turnStatus').textContent = isMyTurn
    ? '🎯 It\'s your turn to present!'
    : '🕐 Waiting for ' + presenter + ' to present...';

  document.getElementById('nextTurnBtn').style.display = isMyTurn ? 'inline-block' : 'none';
});

function nextTurn() {
  socket.emit('nextTurn', (response) => {
    if (!response.ok) document.getElementById('boardStatus').textContent = response.error;
  });
}

function accuse() {
  const status = document.getElementById('accuseStatus');
  if (!pickedClue || !pickedMeans) {
    status.textContent = 'Tap one Clue card and one Means card first.';
    return;
  }

  socket.emit('accuse', { clue: pickedClue, means: pickedMeans }, (response) => {
    if (!response.ok) {
      status.textContent = response.error;
    } else if (response.correct) {
      status.textContent = 'Correct! 🎉';
    } else {
      status.textContent = 'Wrong! Your accusation is used up.';
    }
  });
}

// Game over: show the winner, the solution, and every role
// Game over: show the winner, the solution, and every role with its picture
socket.on('gameOver', ({ winner, solution, roles }) => {
  document.getElementById('winner').textContent = winner + ' win!';
  document.getElementById('finalSolution').textContent =
    'The solution was: ' + solution.clue + ' + ' + solution.means;

  const rolesDiv = document.getElementById('finalRoles');
    // Show the real Clue and Means pictures for the solution
  const solutionDiv = document.getElementById('finalSolutionCards');
  solutionDiv.innerHTML = '';
  solutionDiv.appendChild(makeSolutionCard('clues', solution.clue));
  solutionDiv.appendChild(makeSolutionCard('means', solution.means));
  rolesDiv.innerHTML = '';

  Object.entries(roles).forEach(([name, role]) => {
    const row = document.createElement('div');
    row.className = 'result-row';
    row.appendChild(makeCardImage('roles', toFileName(role), role));

    const text = document.createElement('p');
    text.textContent = name + ': ' + role;
    row.appendChild(text);

    rolesDiv.appendChild(row);
  });

      const playAgainBtn = document.getElementById('playAgainBtn');
  if (playAgainBtn) playAgainBtn.style.display = isHostNow ? 'block' : 'none';
  showScreen('results');
});

socket.on('roundUpdate', ({ round }) => {
  document.getElementById('roundStatus').textContent = 'Round ' + round + ' of 3';
});

// Runs on the first connection and on every reconnect: try to get back into this tab's room
// Runs on the first connection and on every reconnect: try to get back into this tab's room
socket.on('connect', () => {
  const code = sessionStorage.getItem('roomCode');
  const token = sessionStorage.getItem('playerToken');
  if (!code || !token) return;

  socket.emit('rejoin', { code, token }, (response) => {
    if (!response.ok) {
      sessionStorage.clear(); // room is gone, so go back to the menu
      return;
    }
    document.getElementById('lobbyCode').textContent = code;
    // The results screen was already shown by the gameOver message
    if (response.phase === 'results') return;
    showScreen(response.phase === 'lobby' ? 'lobby' : 'board');
  });
});

// Leave the game for good: forget the room so the reload doesn't rejoin it
function leaveToMenu() {
  sessionStorage.clear();
  location.reload();
}

// Chat-style notice for everyone when the final guess phase starts
socket.on('finalPhase', () => {
  const log = document.getElementById('chatLog');
  const line = document.createElement('p');
    line.className = 'chat-line chat-game';
  line.textContent = 'A correct accusation! The Murderer gets one final guess at the Witness.';
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
});

// Only the Murderer receives this: show the final guess box
socket.on('finalGuess', () => {
  document.getElementById('finalGuessBox').style.display = 'block';

  const select = document.getElementById('witnessGuess');
  select.innerHTML = '';
  allPlayers
    .filter(p => p.id !== socket.id && p.id !== myAccompliceId)
    .forEach(p => select.appendChild(new Option(p.name, p.id)));
});

function guessWitness() {
  const targetId = document.getElementById('witnessGuess').value;

  socket.emit('guessWitness', { targetId }, (response) => {
    if (!response.ok) {
      document.getElementById('guessStatus').textContent = response.error;
    }
    // Right or wrong, the game ends and the results screen shows the winner
  });
}

// Build a card image with a fallback and its own retry button.
// If the image fails, the card text stays visible and only this image reloads.
function makeCardImage(folder, fileName, altText) {
  const wrap = document.createElement('div');
  wrap.className = 'card-image';

  const img = document.createElement('img');
  img.alt = altText;
  img.src = `images/${folder}/${fileName}`;

  const fallback = document.createElement('div');
  fallback.className = 'image-fallback';
  fallback.style.display = 'none';
  fallback.innerHTML = '<span>🖼️ No image yet</span>';

  const retry = document.createElement('button');
  retry.className = 'retry-btn';
  retry.textContent = '🔄 Reload image';
    retry.onclick = (e) => {
    e.stopPropagation(); // don't also select the card behind it
    fallback.style.display = 'none';
    img.style.display = 'block';
    img.src = `images/${folder}/${fileName}?retry=${Date.now()}`; // only this image
  };

  img.onerror = () => {
    img.style.display = 'none';
    fallback.style.display = 'flex';
  };

  fallback.appendChild(retry);
  wrap.appendChild(img);
  wrap.appendChild(fallback);
  return wrap;
}

// Turn a card name into a file name: "Baseball Bat" -> "baseball-bat.webp"
function toFileName(cardName) {
  return cardName.toLowerCase().replace(/\s+/g, '-') + '.webp';
}

// Host removes a bot or player from the lobby
function kickPlayer(id) {
  socket.emit('kickPlayer', { id }, (response) => {
    if (!response.ok) document.getElementById('lobbyStatus').textContent = response.error;
  });
}

// Any player in the lobby can leave the room
function leaveRoom() {
  socket.emit('leaveRoom', (response) => {
    sessionStorage.clear();
    location.reload();
  });
}

// The host removed this player: forget the room and go back to the menu
socket.on('kicked', () => {
  sessionStorage.clear();
  location.reload();
});

// The host starts a rematch in the same lobby
function playAgain() {
  socket.emit('playAgain', (response) => {
    if (!response.ok) document.getElementById('finalSolution').textContent = response.error;
  });
}

// Everyone returns to the lobby with the same players
socket.on('backToLobby', () => {
  solutionKnown = false;
  lastBoard = null;
  allPlayers = [];
  myAccompliceId = null;

  document.getElementById('tiles').innerHTML = '';
  document.getElementById('chatLog').innerHTML = '';
  document.getElementById('cards').innerHTML = '';
  document.getElementById('roleImage').innerHTML = '';
  document.getElementById('finalRoles').innerHTML = '';
  document.getElementById('finalGuessBox').style.display = 'none';
  document.getElementById('secretSolution').textContent = '';
  document.getElementById('turnStatus').textContent = '';
  document.getElementById('roundStatus').textContent = '';
  document.getElementById('boardStatus').textContent = '';
  document.getElementById('accuseStatus').textContent = '';
  document.getElementById('guessStatus').textContent = '';
  document.getElementById('winner').textContent = '';
  document.getElementById('finalSolution').textContent = '';
  document.getElementById('clueGrid').innerHTML = '';
  document.getElementById('meansGrid').innerHTML = '';
  document.getElementById('secretSolution').style.display = 'none';
    document.getElementById('finalSolutionCards').innerHTML = '';

  showScreen('lobby');
});

let pickedClue = null;  // "ownerId|index" of the tapped Clue card
let pickedMeans = null; // "ownerId|index" of the tapped Means card

// One box per player: Clue cards first, then Means cards, each with its own label
function renderPlayerBoxes(players) {
  const container = document.getElementById('clueGrid');
  container.innerHTML = '';
  document.getElementById('meansGrid').innerHTML = '';
  pickedClue = null;
  pickedMeans = null;

  players.forEach(player => {
    const box = document.createElement('div');
    box.className = 'player-box';

    const heading = document.createElement('h4');
    heading.textContent = '👤 ' + player.name;
    box.appendChild(heading);

    box.appendChild(makeKindSection(player, 'clues', 'clue'));
    box.appendChild(makeKindSection(player, 'means', 'means'));
    container.appendChild(box);
  });
}

// A labelled section (CLUE or MEANS) with its row of 2x2 cards
function makeKindSection(player, type, kind) {
  const section = document.createElement('div');
  section.className = 'kind-section kind-' + kind;

  const label = document.createElement('p');
  label.className = 'kind-label';
  label.textContent = kind === 'clue' ? '🔍 CLUE' : '🎒 MEANS';
  section.appendChild(label);

  const row = document.createElement('div');
  row.className = 'pick-row';
  player[type].forEach((card, i) => {
    row.appendChild(makePickCell(card, type, player, kind, player.id + '|' + i));
  });
  section.appendChild(row);

  return section;
}

// One tappable card with its picture, name and owner
function makePickCell(card, folder, player, kind, value) {
  const cell = document.createElement('div');
  cell.className = 'pick-cell';
  cell.dataset.kind = kind;
  cell.appendChild(makeCardImage(folder, toFileName(card), card));

  const name = document.createElement('p');
  name.className = 'card-name';
  name.textContent = card;
  cell.appendChild(name);

  const owner = document.createElement('p');
  owner.className = 'pick-owner';
  owner.textContent = 'Held by ' + player.name;
  cell.appendChild(owner);

  cell.onclick = () => selectPick(cell, kind, value);
  return cell;
}

// Highlight the tapped card within its own kind only, so Clue and Means stay separate
function selectPick(cell, kind, value) {
  document.querySelectorAll('#accuseBox .pick-cell[data-kind="' + kind + '"]')
    .forEach(c => c.classList.remove('selected'));
  cell.classList.add('selected');
  if (kind === 'clue') pickedClue = value;
  else pickedMeans = value;
}

// Fill the How to Play role pictures (each one falls back if the image is missing)
['forensic', 'murderer', 'investigator', 'witness', 'accomplice'].forEach(role => {
  const slot = document.getElementById('howtoImg' + role.charAt(0).toUpperCase() + role.slice(1));
  if (slot) slot.appendChild(makeCardImage('roles', role + '.webp', role));
});

socket.on('disconnect', () => {
  document.getElementById('boardStatus').textContent = '📡 Connection lost. Reconnecting...';
});