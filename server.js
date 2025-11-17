const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
const server = http.createServer(app);

// Разрешаем все CORS запросы
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Хранилище данных
let users = new Map();
let leaderboard = [];

// Автоматическая генерация имени
function generateRandomName() {
  const names = ["Игрок", "Котлета", "Ваня", "Жирный", "Гость", "Новичок"];
  const randomNum = Math.floor(Math.random() * 1000);
  return `${names[Math.floor(Math.random() * names.length)]}${randomNum}`;
}

function updateLeaderboard() {
  leaderboard = Array.from(users.values())
    .filter(user => user.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

function broadcastLeaderboard() {
  io.emit('leaderboard_update', leaderboard);
}

// WebSocket соединения
io.on('connection', (socket) => {
  console.log('Новое подключение:', socket.id);

  const userId = 'user_' + Math.random().toString(36).substr(2, 9);
  const userName = generateRandomName();
  
  users.set(userId, {
    name: userName,
    score: 0,
    lastSeen: Date.now(),
    socketId: socket.id,
    userId: userId
  });

  console.log('Автоматически создан пользователь:', userName);

  socket.emit('user_created', {
    userId: userId,
    userName: userName,
    score: 0
  });

  updateLeaderboard();
  broadcastLeaderboard();

  // Обработка кликов
  socket.on('user_click', (data) => {
    const { userId, score } = data;
    
    if (users.has(userId)) {
      const user = users.get(userId);
      user.score = score;
      user.lastSeen = Date.now();
      
      console.log('Клик от пользователя:', user.name, 'Новый счет:', score);
      
      updateLeaderboard();
      broadcastLeaderboard();
      
      const onlineCount = Array.from(users.values()).filter(user => 
        Date.now() - user.lastSeen < 60000
      ).length;
      
      io.emit('online_users', { count: onlineCount });
      io.emit('user_clicked', { 
        userName: user.name, 
        score: score
      });
    }
  });

  // Смена имени
  socket.on('change_name', (data) => {
    const { userId, newName } = data;
    
    if (users.has(userId) && newName.trim()) {
      const user = users.get(userId);
      user.name = newName.trim();
      user.lastSeen = Date.now();
      
      console.log('Пользователь сменил имя на:', newName);
      
      updateLeaderboard();
      broadcastLeaderboard();
      
      socket.emit('name_changed', { userName: newName });
    }
  });

  socket.on('disconnect', () => {
    console.log('Пользователь отключился:', socket.id);
  });

  socket.emit('connected', { message: 'Подключено к серверу' });
  socket.emit('leaderboard_update', leaderboard);
  
  const onlineCount = Array.from(users.values()).filter(user => 
    Date.now() - user.lastSeen < 60000
  ).length;
  socket.emit('online_users', { count: onlineCount });
});

// REST API
app.get('/api/leaderboard', (req, res) => {
  res.json(leaderboard);
});

app.get('/api/stats', (req, res) => {
  const onlineUsers = Array.from(users.values()).filter(user => 
    Date.now() - user.lastSeen < 60000
  ).length;
  
  res.json({
    totalUsers: users.size,
    totalClicks: Array.from(users.values()).reduce((sum, user) => sum + user.score, 0),
    onlineUsers: onlineUsers
  });
});

// Главная страница - отдаем index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
  console.log(`Сервер всегда работает!`);
});