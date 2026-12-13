# 🕵️ Deception – Murder Mystery

A browser-based multiplayer detective deduction game inspired by *Deception: Murder in Hong Kong*.

Investigate a fictional crime, examine evidence, interpret forensic clues, and figure out who is hiding the truth!

🎮 **Play online:** https://deception-game-3ekd.onrender.com/

📦 **GitHub Repository:** https://github.com/lukecyan1/deception-game

---

## 🎯 About This Project

This project started as a personal hobby. I wanted to build a multiplayer detective game while having fun experimenting with programming, networking, and cybersecurity.

It is an independent project that combines:

- Social deduction and mystery gameplay.
- Real-time multiplayer communication.
- Server-side game logic.
- Web application development.
- Cybersecurity learning and security testing.

This isn't a commercial product or a professional game studio project. It's something I'm building for fun, learning, and experimentation.

I hope other people can enjoy playing it too!

## 🎭 Game Overview

Players receive secret roles and work together (or against each other) to solve a fictional murder case.

The game supports **4–12 players**.

### Roles

| Role | Responsibility |
|---|---|
| Forensic Scientist | Knows the actual solution and provides clues using scene markers. |
| Murderer | Secretly selects the Clue and Means cards used as the crime's answer. |
| Investigator | Studies the evidence, discusses theories, and attempts to solve the case. |
| Witness | Knows the Murderer's identity but not their selected cards. |
| Accomplice | Knows the Murderer's identity and tries to help them avoid detection. |

The Witness and Accomplice are included in games with 7 or more players.

### 🎴 Card System

**Clue Cards**

Represent the weapon or object the Murderer used.

Examples: Knife, Rope, Hammer and Poison Bottle.

**Means Cards**

Represent an item the victim had with them when they died.

Examples: Wristwatch, Phone, Wallet and Car Keys.

### 🔍 Investigation Board

The Forensic Scientist uses scene categories to communicate information through markers.

Some categories include:

- Cause of Death
- Location
- Time
- Relationship
- Circumstances
- Weather
- Activity
- Transport

Cause of Death and Location are always present. Other scene categories can change between investigation rounds.

---

## 🎮 How to Play

### 1. Create or Join a Room

- One player creates a room.
- Share the room code with friends.
- Other players join using that code.
- The host can add bots to fill available seats.
- A minimum of 4 players is required.

### 2. Receive Your Secret Role

The game assigns roles automatically.

Everyone except the Forensic Scientist receives:
- 4 Clue Cards.
- 4 Means Cards.

The Forensic Scientist receives the secret crime solution instead of a hand of cards.

### 3. The Murderer Chooses the Answer

The Murderer secretly selects:
- One Clue Card.
- One Means Card.

These become the correct answer for the investigation.

### 4. The Forensic Scientist Provides Clues

The Forensic Scientist examines the secret answer and places one marker on every available scene tile.

Other players can see the markers but cannot directly ask the Forensic Scientist for hints through chat.

### 5. Investigate and Discuss

Players examine:
- The scene board.
- The Forensic Scientist's markers.
- Other players' available cards.
- Discussions and presentations.

Everyone gets a turn to present their theories.

There are 3 investigation rounds. After the first and second rounds, one non-essential scene category is replaced.

### 6. Make an Accusation

Players select:
- One Clue Card.
- One Means Card.

Each eligible player gets only one accusation attempt.

The Murderer and Forensic Scientist cannot accuse.

### 7. The Final Guess

If someone makes a correct accusation and a Witness exists, the Murderer gets one final opportunity to identify the Witness.

- If the Murderer identifies the Witness correctly, the Murderer wins.
- Otherwise, the Investigators win.

If nobody correctly identifies the solution by the end of the third round, the Murderer wins.

---

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js |
| Web Server | Express |
| Real-time Communication | Socket.IO |
| Deployment | Render |

The project currently uses in-memory room storage. Active games are not permanently saved and may be lost when the server restarts.

---

## 🔐 Cybersecurity & Security Testing Focus

This project is also a personal cybersecurity learning playground.

One of my main goals is to understand how multiplayer web applications can be tested and secured.

Areas I want to explore include:

- Server-side input validation.
- Socket.IO event security.
- Authentication and session management.
- Reconnection token handling.
- Authorization and role-based permissions.
- Information disclosure and secret game-state protection.
- Rate limiting and abuse prevention.
- Room and game-state integrity.
- Handling unexpected player actions.
- Disconnect and reconnect behaviour.

I want to test whether players can perform actions they shouldn't be allowed to perform, access information they shouldn't see, or manipulate the game state through unexpected requests.

**Security note:** This project is still under development and has not undergone a formal security audit. It should be treated as an experimental project, not a production-ready secure application.

Please only perform security testing against your own instance or systems where you have explicit permission.

---

## 💻 Run Locally

Want to try the project or experiment with the code?

### Requirements

- Node.js
- npm
- Git

### Installation

Clone the repository:

```bash
git clone https://github.com/lukecyan1/deception-game.git
```

Enter the project directory:

```bash
cd deception-game
```

Install dependencies:

```bash
npm install
```

Start the server:

```bash
npm start
```

Open your browser:

```text
http://localhost:3000
```

You can now create a room and test the game locally.

---

## 🤝 Use It, Learn From It, Have Fun!

This is a hobby project, and I would be happy if someone found it useful or interesting.

Feel free to:
- Explore the source code.
- Fork the repository.
- Learn from its implementation.
- Experiment with the game mechanics.
- Use it as a starting point for your own project.
- Suggest improvements or report bugs.

If you build something using this project, I'd appreciate a little credit or a mention of the original repository.

And hey, if you really like it, you can always pay me!

**Just kidding. Unless...?** 😂

Most importantly, I hope this project gives people something fun to play, something interesting to learn from, or simply a reason to experiment with programming and cybersecurity.

Contributions, feedback, and ideas are welcome!

---

## ⚠️ Disclaimer

This is an independent hobby project inspired by *Deception: Murder in Hong Kong*.

It is not affiliated with, endorsed by, or officially connected to the original game's creators.

All game content and implementation in this repository are provided for personal learning and experimentation.

**Have fun investigating! 🔍**
