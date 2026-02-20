const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const ngrok = require('@ngrok/ngrok');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: { 
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ['websocket', 'polling'],
  allowEIO3: true
});

app.use(cors());
app.use((req, res, next) => {
  res.setHeader('ngrok-skip-browser-warning', 'true');
  next();
});
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static('public'));

const DB_PATH = path.join(__dirname, 'db');
if (!fs.existsSync(DB_PATH)) fs.mkdirSync(DB_PATH);

const loadDB = (file) => {
  const filePath = path.join(DB_PATH, file);
  if (!fs.existsSync(filePath)) return file === 'users.json' ? [] : {};
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
};

const saveDB = (file, data) => {
  fs.writeFileSync(path.join(DB_PATH, file), JSON.stringify(data, null, 2));
};

let users = loadDB('users.json');
let rooms = loadDB('rooms.json');
let messages = loadDB('messages.json');
let onlineUsers = new Set();

if (!users.find(u => u.username === 'mosbambi')) {
  users.push({
    id: uuidv4(),
    username: 'mosbambi',
    password: bcrypt.hashSync('PokerPuff1488', 10),
    isAdmin: true,
    createdAt: new Date().toISOString()
  });
  saveDB('users.json', users);
}

app.get('/api/online-users', (req, res) => {
  res.json(Array.from(onlineUsers));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/join/:inviteLink', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/check-username', (req, res) => {
  const { username } = req.query;
  if (!username || username.length < 3) {
    return res.json({ available: false });
  }
  const exists = users.find(u => u.username.toLowerCase() === username.toLowerCase());
  res.json({ available: !exists });
});

app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Заполните все поля' });
  if (users.find(u => u.username === username)) return res.status(400).json({ error: 'Пользователь существует' });
  
  const user = {
    id: uuidv4(),
    username,
    password: bcrypt.hashSync(password, 10),
    isAdmin: false,
    createdAt: new Date().toISOString()
  };
  users.push(user);
  saveDB('users.json', users);
  res.json({ id: user.id, username: user.username, isAdmin: user.isAdmin });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = users.find(u => u.username === username);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Неверный логин или пароль' });
  }
  res.json({ id: user.id, username: user.username, isAdmin: user.isAdmin });
});

app.post('/api/rooms', (req, res) => {
  const { userId, name, directUserId } = req.body;
  const user = users.find(u => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Не авторизован' });
  
  const roomId = uuidv4();
  const inviteLink = uuidv4();
  const members = directUserId ? [userId, directUserId] : [userId];
  
  rooms[roomId] = {
    id: roomId,
    name,
    createdBy: userId,
    inviteLink,
    members,
    createdAt: new Date().toISOString()
  };
  saveDB('rooms.json', rooms);
  res.json({ roomId, inviteLink });
});

app.post('/api/rooms/join', (req, res) => {
  const { userId, inviteLink } = req.body;
  const user = users.find(u => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Не авторизован' });
  
  const room = Object.values(rooms).find(r => r.inviteLink === inviteLink);
  if (!room) return res.status(404).json({ error: 'Комната не найдена' });
  
  if (!room.members.includes(userId)) {
    room.members.push(userId);
    saveDB('rooms.json', rooms);
  }
  res.json({ roomId: room.id });
});

app.delete('/api/rooms/:roomId', (req, res) => {
  const { roomId } = req.params;
  const { userId } = req.body;
  
  const room = rooms[roomId];
  if (!room) return res.status(404).json({ error: 'Комната не найдена' });
  
  if (room.createdBy !== userId) {
    return res.status(403).json({ error: 'Только создатель может удалить чат' });
  }
  
  delete rooms[roomId];
  delete messages[roomId];
  saveDB('rooms.json', rooms);
  saveDB('messages.json', messages);
  
  // Уведомляем всех об удалении
  io.emit('room-deleted', { roomId });
  
  res.json({ success: true });
});

app.get('/api/rooms/:userId', (req, res) => {
  const { userId } = req.params;
  const user = users.find(u => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Не авторизован' });
  
  if (!user.isAdmin) {
    const now = new Date();
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    
    Object.keys(rooms).forEach(roomId => {
      const room = rooms[roomId];
      const lastActivity = room.lastMessageTime ? new Date(room.lastMessageTime) : new Date(room.createdAt);
      
      if (lastActivity < weekAgo) {
        if (room.members.includes(userId)) {
          room.members = room.members.filter(m => m !== userId);
          if (room.members.length === 0) {
            delete rooms[roomId];
            delete messages[roomId];
          }
        }
      }
    });
    
    saveDB('rooms.json', rooms);
    saveDB('messages.json', messages);
  }
  
  const userRooms = user.isAdmin 
    ? Object.values(rooms)
    : Object.values(rooms).filter(r => r.members.includes(userId));
  res.json(userRooms);
});

app.get('/api/messages/:roomId', (req, res) => {
  const { roomId } = req.params;
  res.json(messages[roomId] || []);
});

app.get('/api/users/search', (req, res) => {
  const { q } = req.query;
  if (!q || q.length < 2) {
    return res.json([]);
  }
  const filtered = users
    .filter(u => u.username.toLowerCase().includes(q.toLowerCase()))
    .map(u => ({ id: u.id, username: u.username }));
  res.json(filtered);
});

app.get('/api/unread/:userId', (req, res) => {
  const { userId } = req.params;
  const user = users.find(u => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Не авторизован' });
  
  const unreadCounts = {};
  Object.keys(messages).forEach(roomId => {
    const room = rooms[roomId];
    if (room && room.members.includes(userId)) {
      const unreadCount = messages[roomId].filter(m => 
        m.userId !== userId && !m.read
      ).length;
      if (unreadCount > 0) {
        unreadCounts[roomId] = unreadCount;
      }
    }
  });
  
  res.json(unreadCounts);
});

app.get('/api/admin/users', (req, res) => {
  const { adminId } = req.query;
  const admin = users.find(u => u.id === adminId && u.isAdmin);
  if (!admin) return res.status(403).json({ error: 'Доступ запрещен' });
  res.json(users.map(u => ({ id: u.id, username: u.username, createdAt: u.createdAt })));
});

app.get('/api/admin/messages', (req, res) => {
  const { adminId } = req.query;
  const admin = users.find(u => u.id === adminId && u.isAdmin);
  if (!admin) return res.status(403).json({ error: 'Доступ запрещен' });
  res.json(messages);
});

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  let currentUserId = null;

  socket.on('user-online', (userId) => {
    console.log('User online:', userId);
    currentUserId = userId;
    onlineUsers.add(userId);
    io.emit('user-status', { userId, online: true });
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    if (currentUserId) {
      onlineUsers.delete(currentUserId);
      io.emit('user-status', { userId: currentUserId, online: false });
    }
  });

  socket.on('typing', (data) => {
    socket.to(data.roomId).emit('user-typing', { userId: data.userId, username: data.username });
  });

  socket.on('stop-typing', (data) => {
    socket.to(data.roomId).emit('user-stop-typing', { userId: data.userId });
  });

  socket.on('join-room', (roomId) => {
    socket.join(roomId);
  });

  socket.on('notify-user-added', (data) => {
    io.emit('room-joined', data);
  });

  socket.on('send-message', (data) => {
    const { roomId, userId, text, type, content, replyTo } = data;
    const user = users.find(u => u.id === userId);
    if (!user) return;

    const message = {
      id: uuidv4(),
      roomId,
      userId,
      username: user.username,
      text: text || '',
      type: type || 'text',
      content: content || '',
      replyTo,
      timestamp: new Date().toISOString(),
      read: false
    };

    if (!messages[roomId]) messages[roomId] = [];
    messages[roomId].push(message);
    saveDB('messages.json', messages);

    const previewText = type === 'image' ? '📷 Фото' : type === 'voice' ? '🎤 Голосовое' : (text || 'Новое сообщение');
    if (rooms[roomId]) {
      rooms[roomId].lastMessage = previewText;
      rooms[roomId].lastMessageTime = message.timestamp;
      saveDB('rooms.json', rooms);
    }

    io.to(roomId).emit('new-message', message);
  });

  socket.on('delete-message', (data) => {
    const { roomId, messageId, userId } = data;
    if (messages[roomId]) {
      const msgIndex = messages[roomId].findIndex(m => m.id === messageId && m.userId === userId);
      if (msgIndex !== -1) {
        messages[roomId][msgIndex].deleted = true;
        messages[roomId][msgIndex].text = 'Сообщение удалено';
        saveDB('messages.json', messages);
        io.to(roomId).emit('message-deleted', { messageId });
      }
    }
  });

  socket.on('mark-read', (data) => {
    const { roomId, userId } = data;
    if (messages[roomId]) {
      let hasChanges = false;
      messages[roomId].forEach(m => {
        if (m.userId !== userId && !m.read) {
          m.read = true;
          hasChanges = true;
        }
      });
      if (hasChanges) {
        saveDB('messages.json', messages);
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
  console.log(`Сервер запущен на порту ${PORT}`);
  
  // Ngrok только для локальной разработки
  if (process.env.NODE_ENV !== 'production') {
    try {
      const listener = await ngrok.connect({
        addr: PORT,
        authtoken: '38cxlHhJJGFDPwOurlrXehp1Vv4_3gYbnai7CEQN32Cp9wDKj',
        domain: 'wilton-nonexhibitive-danny.ngrok-free.dev'
      });
      const publicUrl = listener.url();
      console.log(`\n🌐 Публичный URL: ${publicUrl}`);
      console.log(`\n✅ Мессенджер доступен по ссылке выше!\n`);
    } catch (err) {
      console.error('Ошибка ngrok:', err.message);
    }
  } else {
    console.log('\n✅ Мессенджер запущен в production режиме\n');
  }
});
