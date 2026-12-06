const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const SECRET = "dildogram_super_secret_key_2026";
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Встроенная база данных SQLite в Node.js 24
const db = new DatabaseSync('./dildogram.db');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT,
    receiver TEXT,
    text TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Регистрация
app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Заполни все поля' });
  try {
    const hash = bcrypt.hashSync(password, 8);
    const stmt = db.prepare(`INSERT INTO users (username, password) VALUES (?, ?)`);
    const info = stmt.run(username.trim(), hash);
    const token = jwt.sign({ id: Number(info.lastInsertRowid), username: username.trim() }, SECRET);
    res.json({ token, username: username.trim() });
  } catch (err) {
    res.status(400).json({ error: 'Этот ник уже занят' });
  }
});

// Вход
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare(`SELECT * FROM users WHERE username = ?`).get(username.trim());
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Неверный логин или пароль' });
  }
  const token = jwt.sign({ id: user.id, username: user.username }, SECRET);
  res.json({ token, username: user.username });
});

// Список контактов
app.get('/api/users', (req, res) => {
  const rows = db.prepare(`SELECT id, username FROM users`).all();
  res.json(rows || []);
});

// История переписки
app.get('/api/messages/:user1/:user2', (req, res) => {
  const { user1, user2 } = req.params;
  if (user2 === 'Общий чат') {
    const rows = db.prepare(`SELECT * FROM messages WHERE receiver = 'Общий чат' ORDER BY id ASC`).all();
    res.json(rows || []);
  } else {
    const rows = db.prepare(
      `SELECT * FROM messages WHERE (sender = ? AND receiver = ?) OR (sender = ? AND receiver = ?) ORDER BY id ASC`
    ).all(user1, user2, user2, user1);
    res.json(rows || []);
  }
});

// Мгновенные сообщения
io.on('connection', (socket) => {
  socket.on('send_message', (data) => {
    const { sender, receiver, text } = data;
    if (!text || !text.trim()) return;
    const stmt = db.prepare(`INSERT INTO messages (sender, receiver, text) VALUES (?, ?, ?)`);
    const info = stmt.run(sender, receiver, text.trim());
    io.emit('receive_message', {
      id: Number(info.lastInsertRowid),
      sender,
      receiver,
      text: text.trim(),
      timestamp: new Date().toISOString()
    });
  });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Dildogram сервер запущен на http://localhost:${PORT}`);
});
