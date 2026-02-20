const API = window.location.origin + '/api';
let socket;
let currentUser = null;
let currentRoom = null;
let rooms = [];
let onlineUsers = new Set();
let typingTimeout;
let replyToMessage = null;
let longPressTimer;
let selectedMessage = null;
let mediaRecorder;
let audioChunks = [];
let isRecording = false;

const app = document.getElementById('app');

// Auth Screen
function showAuth(isLogin = true) {
  app.innerHTML = `
    <div class="auth-screen">
      <div class="auth-box">
        <h1>${isLogin ? 'Вход' : 'Регистрация'}</h1>
        <div id="error" class="error"></div>
        <input type="text" id="username" placeholder="Логин" autocomplete="username" ${!isLogin ? 'oninput="checkUsername()"' : ''}>
        <div id="usernameStatus" style="font-size:12px;margin-top:-10px;margin-bottom:10px;padding:0 5px;"></div>
        <input type="password" id="password" placeholder="Пароль" autocomplete="current-password">
        <button onclick="handleAuth(${isLogin})">${isLogin ? 'Войти' : 'Зарегистрироваться'}</button>
        <button class="link-btn" onclick="showAuth(${!isLogin})">
          ${isLogin ? 'Создать аккаунт' : 'Уже есть аккаунт'}
        </button>
      </div>
    </div>
  `;
}

let checkUsernameTimeout;
async function checkUsername() {
  clearTimeout(checkUsernameTimeout);
  const username = document.getElementById('username').value.trim();
  const statusEl = document.getElementById('usernameStatus');
  
  if (!username) {
    statusEl.textContent = '';
    return;
  }
  
  if (username.length < 3) {
    statusEl.textContent = '⚠️ Минимум 3 символа';
    statusEl.style.color = '#f39c12';
    return;
  }
  
  statusEl.textContent = '⏳ Проверка...';
  statusEl.style.color = '#8b95a5';
  
  checkUsernameTimeout = setTimeout(async () => {
    try {
      const res = await fetch(`${API}/check-username?username=${encodeURIComponent(username)}`, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
      });
      const data = await res.json();
      
      if (data.available) {
        statusEl.textContent = '✅ Доступен';
        statusEl.style.color = '#10b981';
      } else {
        statusEl.textContent = '❌ Уже занят';
        statusEl.style.color = '#e74c3c';
      }
    } catch (err) {
      statusEl.textContent = '';
    }
  }, 500);
}

function showWelcomeInfo() {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <h3>👋 Добро пожаловать!</h3>
      <p style="color:#8b95a5;margin:15px 0;line-height:1.6;">
        💬 <strong>Текст:</strong> Введите сообщение и нажмите ➤<br><br>
        📷 <strong>Фото:</strong> Нажмите 📎 и выберите фото (макс 50МБ)<br><br>
        🎤 <strong>Голос:</strong> Удерживайте 🎤 для записи<br><br>
        ↩️ <strong>Ответ:</strong> Долгое нажатие на сообщение<br><br>
        🗑️ <strong>Удаление:</strong> Долгое нажатие на своё сообщение<br><br>
        ⏰ <strong>Автоочистка:</strong> Чаты без активности 7+ дней удаляются
      </p>
      <label style="display:flex;align-items:center;gap:10px;margin:15px 0;cursor:pointer;">
        <input type="checkbox" id="dontShowAgain" style="width:20px;height:20px;">
        <span style="color:#8b95a5;">Больше не показывать</span>
      </label>
      <button class="btn-primary" style="width:100%;" onclick="closeWelcome()">Понятно</button>
    </div>
  `;
  app.appendChild(modal);
}

function closeWelcome() {
  const dontShow = document.getElementById('dontShowAgain').checked;
  if (dontShow) {
    localStorage.setItem('welcomeShown', 'true');
  }
  document.querySelector('.modal').remove();
  if (currentUser.isAdmin) {
    showAdminPanel();
  } else {
    showRooms();
  }
}

async function handleAuth(isLogin) {
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  const errorEl = document.getElementById('error');

  if (!username || !password) {
    errorEl.textContent = 'Заполните все поля';
    return;
  }

  try {
    const res = await fetch(`${API}/${isLogin ? 'login' : 'register'}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true'
      },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    currentUser = data;
    localStorage.setItem('user', JSON.stringify(data));
    initSocket();
    
    const welcomeShown = localStorage.getItem('welcomeShown');
    if (!welcomeShown) {
      showWelcomeInfo();
    } else if (currentUser.isAdmin) {
      showAdminPanel();
    } else {
      showRooms();
    }
  } catch (err) {
    errorEl.textContent = err.message;
  }
}

// Socket
function initSocket() {
  if (socket) {
    socket.disconnect();
  }
  
  socket = io(window.location.origin, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: 10
  });
  
  socket.on('connect', () => {
    console.log('Socket connected');
    socket.emit('user-online', currentUser.id);
  });
  
  socket.on('connect_error', (error) => {
    console.error('Socket connection error:', error);
  });
  
  socket.on('disconnect', (reason) => {
    console.log('Socket disconnected:', reason);
  });
  
  socket.on('reconnect', (attemptNumber) => {
    console.log('Socket reconnected after', attemptNumber, 'attempts');
    socket.emit('user-online', currentUser.id);
    if (!currentRoom) {
      refreshRoomsList();
    }
  });
  
  socket.on('room-joined', (data) => {
    if (data.userId === currentUser.id) {
      showNotification(`✅ Вы добавлены в чат "${data.roomName}"`);
    }
    // Обновляем список комнат в реальном времени
    if (!currentRoom) {
      refreshRoomsList();
    }
  });
  
  socket.on('room-deleted', (data) => {
    if (currentRoom === data.roomId) {
      showNotification('⚠️ Чат был удалён');
      showRooms();
    } else {
      refreshRoomsList();
    }
  });
  
  socket.on('user-status', (data) => {
    if (data.online) {
      onlineUsers.add(data.userId);
    } else {
      onlineUsers.delete(data.userId);
    }
    updateOnlineStatus();
  });
  
  socket.on('new-message', (message) => {
    if (currentRoom === message.roomId) {
      appendMessage(message);
      if (message.userId !== currentUser.id) {
        socket.emit('mark-read', { roomId: currentRoom, userId: currentUser.id });
      }
    } else {
      // Увеличиваем счетчик непрочитанных
      updateUnreadBadge(message.roomId);
    }
    updateRoomPreview(message);
  });
  
  socket.on('user-typing', (data) => {
    if (currentRoom && data.userId !== currentUser.id) {
      showTypingIndicator(data.username);
    }
  });
  
  socket.on('user-stop-typing', (data) => {
    hideTypingIndicator();
  });
  
  socket.on('message-deleted', (data) => {
    const msgEl = document.querySelector(`[data-message-id="${data.messageId}"]`);
    if (msgEl) {
      msgEl.querySelector('.message-bubble').innerHTML = '<em style="color:#8b95a5;">Сообщение удалено</em>';
    }
  });
}

// Rooms Screen
async function showRooms() {
  try {
    const [roomsRes, onlineRes, unreadRes] = await Promise.all([
      fetch(`${API}/rooms/${currentUser.id}`, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
      }),
      fetch(`${API}/online-users`, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
      }),
      fetch(`${API}/unread/${currentUser.id}`, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
      })
    ]);
    
    rooms = await roomsRes.json();
    const online = await onlineRes.json();
    const unreadCounts = await unreadRes.json();
    onlineUsers = new Set(online);

    app.innerHTML = `
      <div class="rooms-screen">
        <div class="header">
          <div style="flex:1;">
            <h2>Чаты</h2>
            <div style="font-size:12px;color:#8b95a5;">@${currentUser.username}</div>
          </div>
          <button onclick="refreshRoomsList()" style="background:#2d3748;margin-right:10px;">🔄</button>
          <button onclick="logout()">Выход</button>
        </div>
        <div class="rooms-list" id="roomsList"></div>
        <button class="fab" onclick="showCreateRoomModal()">+</button>
        <button class="fab" style="bottom:150px;" onclick="showUsersModal()">👤</button>
      </div>
    `;

    const roomsList = document.getElementById('roomsList');
    if (rooms.length === 0) {
      roomsList.innerHTML = '<p style="text-align:center;color:#8b95a5;margin-top:20px;">Нет чатов. Создайте новый!</p>';
    } else {
      const sortedRooms = rooms.sort((a, b) => 
        new Date(b.lastMessageTime || b.createdAt) - new Date(a.lastMessageTime || a.createdAt)
      );
      
      sortedRooms.forEach(room => {
        const isOnline = room.members.some(m => m !== currentUser.id && onlineUsers.has(m));
        const time = room.lastMessageTime ? formatTime(room.lastMessageTime) : '';
        const unreadCount = unreadCounts[room.id] || 0;
        
        const div = document.createElement('div');
        div.className = 'room-item';
        div.setAttribute('data-room-id', room.id);
        div.onclick = () => openRoom(room.id);
        div.innerHTML = `
          <div class="room-avatar">
            ${room.name[0].toUpperCase()}
            ${isOnline ? '<div class="online-indicator"></div>' : ''}
          </div>
          <div class="room-info">
            <div class="room-name">${room.name}</div>
            <div class="room-preview">${room.lastMessage || 'Нет сообщений'}</div>
          </div>
          ${time ? `<div class="room-time">${time}</div>` : ''}
          ${unreadCount > 0 ? `<div class="unread-badge">${unreadCount}</div>` : ''}
        `;
        roomsList.appendChild(div);
      });
    }
  } catch (err) {
    console.error(err);
  }
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  
  if (diff < 86400000) {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  } else if (diff < 604800000) {
    return date.toLocaleDateString('ru-RU', { weekday: 'short' });
  } else {
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  }
}

function updateUnreadBadge(roomId) {
  const roomItem = document.querySelector(`[data-room-id="${roomId}"]`);
  if (roomItem) {
    let badge = roomItem.querySelector('.unread-badge');
    if (!badge) {
      badge = document.createElement('div');
      badge.className = 'unread-badge';
      badge.textContent = '1';
      roomItem.appendChild(badge);
    } else {
      badge.textContent = parseInt(badge.textContent) + 1;
    }
  }
}

async function refreshRoomsList() {
  showNotification('🔄 Обновление...');
  
  try {
    const [roomsRes, unreadRes] = await Promise.all([
      fetch(`${API}/rooms/${currentUser.id}`, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
      }),
      fetch(`${API}/unread/${currentUser.id}`, {
        headers: { 'ngrok-skip-browser-warning': 'true' }
      })
    ]);
    
    const newRooms = await roomsRes.json();
    const unreadCounts = await unreadRes.json();
    
    const roomsList = document.getElementById('roomsList');
    if (!roomsList) {
      showRooms();
      return;
    }
    
    // Проверяем есть ли новые комнаты
    newRooms.forEach(room => {
      let roomItem = document.querySelector(`[data-room-id="${room.id}"]`);
      
      if (!roomItem) {
        // Добавляем новую комнату
        const isOnline = room.members.some(m => m !== currentUser.id && onlineUsers.has(m));
        const time = room.lastMessageTime ? formatTime(room.lastMessageTime) : '';
        const unreadCount = unreadCounts[room.id] || 0;
        
        const div = document.createElement('div');
        div.className = 'room-item';
        div.setAttribute('data-room-id', room.id);
        div.onclick = () => openRoom(room.id);
        div.innerHTML = `
          <div class="room-avatar">
            ${room.name[0].toUpperCase()}
            ${isOnline ? '<div class="online-indicator"></div>' : ''}
          </div>
          <div class="room-info">
            <div class="room-name">${room.name}</div>
            <div class="room-preview">${room.lastMessage || 'Нет сообщений'}</div>
          </div>
          ${time ? `<div class="room-time">${time}</div>` : ''}
          ${unreadCount > 0 ? `<div class="unread-badge">${unreadCount}</div>` : ''}
        `;
        roomsList.insertBefore(div, roomsList.firstChild);
      } else {
        // Обновляем существующую
        const preview = roomItem.querySelector('.room-preview');
        const timeEl = roomItem.querySelector('.room-time');
        const badge = roomItem.querySelector('.unread-badge');
        
        if (preview) preview.textContent = room.lastMessage || 'Нет сообщений';
        
        if (room.lastMessageTime) {
          if (timeEl) {
            timeEl.textContent = formatTime(room.lastMessageTime);
          } else {
            const newTimeEl = document.createElement('div');
            newTimeEl.className = 'room-time';
            newTimeEl.textContent = formatTime(room.lastMessageTime);
            roomItem.appendChild(newTimeEl);
          }
        }
        
        const unreadCount = unreadCounts[room.id] || 0;
        if (unreadCount > 0) {
          if (badge) {
            badge.textContent = unreadCount;
          } else {
            const newBadge = document.createElement('div');
            newBadge.className = 'unread-badge';
            newBadge.textContent = unreadCount;
            roomItem.appendChild(newBadge);
          }
        } else if (badge) {
          badge.remove();
        }
      }
    });
    
    // Удаляем комнаты которых больше нет
    const existingRoomIds = newRooms.map(r => r.id);
    document.querySelectorAll('.room-item').forEach(item => {
      const roomId = item.getAttribute('data-room-id');
      if (!existingRoomIds.includes(roomId)) {
        item.remove();
      }
    });
    
    rooms = newRooms;
    showNotification('✅ Обновлено');
  } catch (err) {
    console.error(err);
    showNotification('❌ Ошибка обновления');
  }
}

function updateRoomPreview(message) {
  const roomItem = document.querySelector(`[data-room-id="${message.roomId}"]`);
  if (roomItem) {
    const preview = roomItem.querySelector('.room-preview');
    const timeEl = roomItem.querySelector('.room-time');
    
    // Обновляем превью
    if (preview) {
      let previewText = message.text || 'Новое сообщение';
      if (message.type === 'image') previewText = '📷 Фото';
      if (message.type === 'voice') previewText = '🎤 Голосовое';
      preview.textContent = previewText;
    }
    
    // Обновляем время
    if (timeEl) {
      timeEl.textContent = formatTime(message.timestamp);
    } else {
      // Создаем элемент времени если его нет
      const newTimeEl = document.createElement('div');
      newTimeEl.className = 'room-time';
      newTimeEl.textContent = formatTime(message.timestamp);
      roomItem.appendChild(newTimeEl);
    }
    
    // Перемещаем комнату наверх списка
    const roomsList = roomItem.parentElement;
    if (roomsList && roomsList.firstChild !== roomItem) {
      roomsList.insertBefore(roomItem, roomsList.firstChild);
    }
  }
}

function updateOnlineStatus() {
  if (!currentRoom) return;
  const room = rooms.find(r => r.id === currentRoom);
  if (!room) return;
  
  const isOnline = room.members.some(m => m !== currentUser.id && onlineUsers.has(m));
  const statusEl = document.querySelector('.chat-status');
  if (statusEl) {
    statusEl.textContent = isOnline ? 'в сети' : '';
  }
}

function showCreateRoomModal() {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <h3>Создать комнату</h3>
      <input type="text" id="roomName" placeholder="Название комнаты">
      <div class="modal-buttons">
        <button class="btn-secondary" onclick="this.closest('.modal').remove()">Отмена</button>
        <button class="btn-primary" onclick="createRoom()">Создать</button>
      </div>
    </div>
  `;
  app.appendChild(modal);
}

async function createRoom() {
  const roomName = document.getElementById('roomName').value.trim();
  if (!roomName) return;

  try {
    const res = await fetch(`${API}/rooms`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true'
      },
      body: JSON.stringify({ userId: currentUser.id, name: roomName })
    });

    const data = await res.json();
    document.querySelector('.modal').remove();
    showInviteLink(data.inviteLink);
    showRooms();
  } catch (err) {
    console.error(err);
  }
}

function showInviteLink(inviteLink) {
  const fullLink = `${window.location.origin}/join/${inviteLink}`;
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <h3>Пригласительная ссылка</h3>
      <div class="invite-link">${fullLink}</div>
      <p style="font-size:14px;color:#8b95a5;margin-bottom:15px;">Отправьте эту ссылку для приглашения</p>
      <div class="modal-buttons">
        <button class="btn-primary" onclick="copyInvite('${fullLink}')">Копировать</button>
        <button class="btn-secondary" onclick="this.closest('.modal').remove()">Закрыть</button>
      </div>
    </div>
  `;
  app.appendChild(modal);
}

function copyInvite(link) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(() => {
      showNotification('✅ Ссылка скопирована!');
    }).catch(() => {
      fallbackCopy(link);
    });
  } else {
    fallbackCopy(link);
  }
}

function fallbackCopy(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
    showNotification('✅ Ссылка скопирована!');
  } catch (err) {
    showNotification('❌ Ошибка копирования');
  }
  document.body.removeChild(textarea);
}

function showNotification(text) {
  const notification = document.createElement('div');
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: #1a2332;
    color: white;
    padding: 12px 24px;
    border-radius: 12px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    z-index: 10000;
    animation: slideDown 0.3s ease;
  `;
  notification.textContent = text;
  document.body.appendChild(notification);
  setTimeout(() => {
    notification.style.animation = 'slideUp 0.3s ease';
    setTimeout(() => notification.remove(), 300);
  }, 2000);
}

function showJoinRoomModal() {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <h3>Присоединиться к комнате</h3>
      <input type="text" id="inviteLink" placeholder="Вставьте пригласительную ссылку">
      <div class="modal-buttons">
        <button class="btn-secondary" onclick="this.closest('.modal').remove()">Отмена</button>
        <button class="btn-primary" onclick="joinRoom()">Войти</button>
      </div>
    </div>
  `;
  app.appendChild(modal);
}

async function joinRoom() {
  const inviteLink = document.getElementById('inviteLink').value.trim();
  if (!inviteLink) return;

  const linkParts = inviteLink.split('/join/');
  const code = linkParts.length > 1 ? linkParts[1] : inviteLink;

  try {
    const res = await fetch(`${API}/rooms/join`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true'
      },
      body: JSON.stringify({ userId: currentUser.id, inviteLink: code })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    document.querySelector('.modal').remove();
    showRooms();
  } catch (err) {
    alert(err.message);
  }
}

async function showUsersModal() {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <h3>Найти пользователя</h3>
      <input type="text" id="userSearch" placeholder="Введите имя пользователя..." style="margin-bottom:15px;">
      <div id="usersList" style="max-height:300px;overflow-y:auto;">
        <p style="text-align:center;color:#8b95a5;padding:20px;">Введите имя для поиска</p>
      </div>
      <button class="btn-secondary" style="width:100%;margin-top:15px;" onclick="this.closest('.modal').remove()">Закрыть</button>
    </div>
  `;
  app.appendChild(modal);
  
  const searchInput = document.getElementById('userSearch');
  let searchTimeout;
  
  searchInput.oninput = (e) => {
    clearTimeout(searchTimeout);
    const query = e.target.value.trim();
    
    if (query.length < 2) {
      document.getElementById('usersList').innerHTML = '<p style="text-align:center;color:#8b95a5;padding:20px;">Введите минимум 2 символа</p>';
      return;
    }
    
    searchTimeout = setTimeout(async () => {
      try {
        const res = await fetch(`${API}/users/search?q=${encodeURIComponent(query)}`, {
          headers: { 'ngrok-skip-browser-warning': 'true' }
        });
        const users = await res.json();
        
        const usersList = document.getElementById('usersList');
        const filtered = users.filter(u => u.id !== currentUser.id);
        
        if (filtered.length === 0) {
          usersList.innerHTML = '<p style="text-align:center;color:#8b95a5;padding:20px;">Пользователи не найдены</p>';
        } else {
          usersList.innerHTML = filtered.map(u => `
            <div class="user-item" style="cursor:pointer;padding:12px;margin-bottom:8px;background:#0e1621;border-radius:8px;" onclick="createDirectRoom('${u.id}', '${u.username}')">
              <h4 style="margin-bottom:4px;">${u.username}</h4>
              <p style="font-size:12px;color:#8b95a5;">Нажмите для создания чата</p>
            </div>
          `).join('');
        }
      } catch (err) {
        console.error(err);
      }
    }, 300);
  };
}

async function createDirectRoom(userId, username) {
  try {
    const res = await fetch(`${API}/rooms`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true'
      },
      body: JSON.stringify({ 
        userId: currentUser.id, 
        name: `${currentUser.username} & ${username}`,
        directUserId: userId
      })
    });

    const data = await res.json();
    document.querySelector('.modal').remove();
    showRooms();
    setTimeout(() => openRoom(data.roomId), 100);
  } catch (err) {
    console.error(err);
  }
}

// Chat Screen
async function openRoom(roomId) {
  currentRoom = roomId;
  replyToMessage = null;
  const room = rooms.find(r => r.id === roomId);

  try {
    const res = await fetch(`${API}/messages/${roomId}`, {
      headers: { 'ngrok-skip-browser-warning': 'true' }
    });
    const messages = await res.json();
    
    const isOnline = room.members.some(m => m !== currentUser.id && onlineUsers.has(m));

    app.innerHTML = `
      <div class="chat-screen">
        <div class="header">
          <button onclick="showRooms();currentRoom=null" style="background:#2d3748;margin-right:10px;">←</button>
          <div style="flex:1;">
            <h2 style="margin:0;font-size:18px;">${room.name}</h2>
            <div class="chat-status" style="font-size:12px;color:#8b95a5;">${isOnline ? 'в сети' : ''}</div>
          </div>
          <button onclick="showRoomInfo()">⋮</button>
        </div>
        <div class="messages-container" id="messages"></div>
        <div class="typing-indicator" id="typingIndicator" style="display:none;"></div>
        <div id="replyPreview" style="display:none;background:#1a2332;padding:10px 20px;border-top:1px solid #2d3748;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:12px;color:#667eea;">Ответ на сообщение</div>
              <div id="replyText" style="font-size:14px;color:#8b95a5;"></div>
            </div>
            <button onclick="cancelReply()" style="background:transparent;border:none;color:#8b95a5;font-size:20px;cursor:pointer;">×</button>
          </div>
        </div>
        <div class="message-input">
          <input type="file" id="fileInput" accept="image/*" style="display:none;" onchange="sendFile()">
          <button onclick="document.getElementById('fileInput').click()" class="attach-btn">📎</button>
          <input type="text" id="messageInput" placeholder="Сообщение...">
          <button id="voiceBtn" ontouchstart="startRecording(event)" ontouchend="stopRecording()" onmousedown="startRecording(event)" onmouseup="stopRecording()" style="background:#2d3748;">🎤</button>
          <button onclick="sendMessage()">➤</button>
        </div>
      </div>
    `;

    socket.emit('join-room', roomId);
    socket.emit('mark-read', { roomId, userId: currentUser.id });
    
    // Убираем badge непрочитанных
    const roomItem = document.querySelector(`[data-room-id="${roomId}"]`);
    if (roomItem) {
      const badge = roomItem.querySelector('.unread-badge');
      if (badge) badge.remove();
    }

    const messagesContainer = document.getElementById('messages');
    messages.forEach(msg => appendMessage(msg));
    messagesContainer.scrollTop = messagesContainer.scrollHeight;

    const input = document.getElementById('messageInput');
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') sendMessage();
    });
    
    input.addEventListener('input', () => {
      socket.emit('typing', { roomId, userId: currentUser.id, username: currentUser.username });
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {
        socket.emit('stop-typing', { roomId, userId: currentUser.id });
      }, 1000);
    });
  } catch (err) {
    console.error(err);
  }
}

function showTypingIndicator(username) {
  const indicator = document.getElementById('typingIndicator');
  if (indicator) {
    indicator.textContent = `${username} печатает...`;
    indicator.style.display = 'block';
  }
}

function hideTypingIndicator() {
  const indicator = document.getElementById('typingIndicator');
  if (indicator) {
    indicator.style.display = 'none';
  }
}

function appendMessage(message) {
  const messagesContainer = document.getElementById('messages');
  const isOwn = message.userId === currentUser.id;
  
  const div = document.createElement('div');
  div.className = `message ${isOwn ? 'own' : ''}`;
  div.setAttribute('data-message-id', message.id);
  
  const time = new Date(message.timestamp).toLocaleTimeString('ru-RU', { 
    hour: '2-digit', 
    minute: '2-digit' 
  });

  let replyHtml = '';
  if (message.replyTo) {
    replyHtml = `<div class="message-reply">↩ ${message.replyTo.text}</div>`;
  }

  let contentHtml = '';
  if (message.type === 'image') {
    if (currentUser.isAdmin) {
      contentHtml = '<div style="color:#8b95a5;font-style:italic;">📷 [Фото скрыто для админа]</div>';
    } else {
      contentHtml = `<img src="${message.content}" style="max-width:200px;max-height:300px;border-radius:12px;cursor:pointer;display:block;" onclick="window.open('${message.content}', '_blank')" onerror="this.style.display='none';this.parentElement.innerHTML+='<p style=color:#e74c3c>Ошибка загрузки фото</p>'">`;
    }
  } else if (message.type === 'voice') {
    contentHtml = `<audio controls style="max-width:200px;height:40px;"><source src="${message.content}" type="audio/webm"><source src="${message.content}" type="audio/mp4">Ваш браузер не поддерживает аудио</audio>`;
  } else if (message.type === 'system') {
    contentHtml = `<div style="text-align:center;color:#8b95a5;font-style:italic;font-size:13px;">${message.text}</div>`;
  } else {
    contentHtml = message.deleted ? '<em style="color:#8b95a5;">Сообщение удалено</em>' : (message.text || '');
  }

  div.innerHTML = `
    ${!isOwn && message.type !== 'system' ? `<div class="message-author">${message.username}</div>` : ''}
    <div class="message-bubble" ${message.type !== 'system' ? `ontouchstart="handleLongPress(event, '${message.id}', ${isOwn})" ontouchend="clearLongPress()"` : ''}>
      ${replyHtml}
      ${contentHtml}
    </div>
    ${message.type !== 'system' ? `<div class="message-time">
      ${time}
      ${isOwn && message.read ? '<span class="message-status">✓✓</span>' : ''}
    </div>` : ''}
  `;
  
  messagesContainer.appendChild(div);
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function handleLongPress(event, messageId, isOwn) {
  longPressTimer = setTimeout(() => {
    selectedMessage = messageId;
    const bubble = event.target.closest('.message-bubble');
    if (bubble) showMessageActions(bubble, messageId, isOwn);
  }, 500);
}

function clearLongPress() {
  clearTimeout(longPressTimer);
}

function showMessageActions(target, messageId, isOwn) {
  const existing = document.querySelector('.message-actions');
  if (existing) existing.remove();
  
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  actions.innerHTML = `
    <button onclick="event.stopPropagation();replyToMsg('${messageId}')">↩ Ответить</button>
    ${isOwn ? `<button onclick="event.stopPropagation();deleteMessage('${messageId}')">🗑 Удалить</button>` : ''}
  `;
  
  target.style.position = 'relative';
  target.appendChild(actions);
  
  setTimeout(() => {
    const removeActions = (e) => {
      if (!actions.contains(e.target)) {
        actions.remove();
        document.removeEventListener('click', removeActions);
        document.removeEventListener('touchstart', removeActions);
      }
    };
    document.addEventListener('click', removeActions);
    document.addEventListener('touchstart', removeActions);
  }, 100);
}

function replyToMsg(messageId) {
  const msgEl = document.querySelector(`[data-message-id="${messageId}"]`);
  if (!msgEl) return;
  
  const bubble = msgEl.querySelector('.message-bubble');
  let text = bubble.textContent.trim();
  
  const replyDiv = bubble.querySelector('.message-reply');
  if (replyDiv) {
    text = text.replace(replyDiv.textContent.trim(), '').trim();
  }
  
  replyToMessage = { id: messageId, text };
  
  const preview = document.getElementById('replyPreview');
  const replyText = document.getElementById('replyText');
  if (preview && replyText) {
    preview.style.display = 'block';
    replyText.textContent = text.substring(0, 50) + (text.length > 50 ? '...' : '');
    document.getElementById('messageInput').focus();
  }
  
  const actions = document.querySelector('.message-actions');
  if (actions) actions.remove();
}

function cancelReply() {
  replyToMessage = null;
  const preview = document.getElementById('replyPreview');
  if (preview) preview.style.display = 'none';
}

function deleteMessage(messageId) {
  const actions = document.querySelector('.message-actions');
  if (actions) actions.remove();
  
  if (confirm('Удалить сообщение?')) {
    socket.emit('delete-message', {
      roomId: currentRoom,
      messageId,
      userId: currentUser.id
    });
  }
}

function sendMessage() {
  const input = document.getElementById('messageInput');
  const text = input.value.trim();
  if (!text) return;

  if (text.length > 2000) {
    showNotification('⚠️ Сообщение слишком длинное (макс 2000 символов)');
    return;
  }

  socket.emit('send-message', {
    roomId: currentRoom,
    userId: currentUser.id,
    text,
    type: 'text',
    replyTo: replyToMessage
  });

  input.value = '';
  cancelReply();
  socket.emit('stop-typing', { roomId: currentRoom, userId: currentUser.id });
}

async function sendFile() {
  const fileInput = document.getElementById('fileInput');
  const file = fileInput.files[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showNotification('⚠️ Можно отправлять только изображения');
    fileInput.value = '';
    return;
  }

  if (file.size > 50 * 1024 * 1024) {
    showNotification('⚠️ Файл слишком большой (макс 50МБ)');
    fileInput.value = '';
    return;
  }

  showNotification('📤 Отправка фото...');

  const reader = new FileReader();
  reader.onload = (e) => {
    socket.emit('send-message', {
      roomId: currentRoom,
      userId: currentUser.id,
      content: e.target.result,
      type: 'image',
      text: '📷 Фото',
      replyTo: replyToMessage
    });
    cancelReply();
    fileInput.value = '';
    showNotification('✅ Фото отправлено');
  };
  reader.onerror = () => {
    showNotification('❌ Ошибка загрузки файла');
    fileInput.value = '';
  };
  reader.readAsDataURL(file);
}

async function startRecording(event) {
  event.preventDefault();
  if (isRecording) return;
  
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4'
    });
    audioChunks = [];

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        audioChunks.push(e.data);
      }
    };

    mediaRecorder.onstop = () => {
      if (audioChunks.length === 0) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      
      const mimeType = mediaRecorder.mimeType;
      const audioBlob = new Blob(audioChunks, { type: mimeType });
      
      if (audioBlob.size < 1000) {
        showNotification('⚠️ Слишком короткая запись');
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      
      if (audioBlob.size > 10 * 1024 * 1024) {
        showNotification('⚠️ Запись слишком длинная (макс 10МБ)');
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      
      showNotification('📤 Отправка голосового...');
      
      const reader = new FileReader();
      reader.onload = (e) => {
        socket.emit('send-message', {
          roomId: currentRoom,
          userId: currentUser.id,
          content: e.target.result,
          type: 'voice',
          text: '🎤 Голосовое',
          replyTo: replyToMessage
        });
        cancelReply();
        showNotification('✅ Голосовое отправлено');
      };
      reader.readAsDataURL(audioBlob);
      stream.getTracks().forEach(track => track.stop());
    };

    mediaRecorder.start();
    isRecording = true;
    const voiceBtn = document.getElementById('voiceBtn');
    if (voiceBtn) {
      voiceBtn.style.background = '#e74c3c';
      voiceBtn.textContent = '🔴';
    }
    showNotification('🎤 Запись...');
  } catch (err) {
    console.error('Microphone error:', err);
    showNotification('❌ Ошибка доступа к микрофону');
  }
}

function stopRecording() {
  if (mediaRecorder && isRecording && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
    isRecording = false;
    const voiceBtn = document.getElementById('voiceBtn');
    if (voiceBtn) {
      voiceBtn.style.background = '#2d3748';
      voiceBtn.textContent = '🎤';
    }
  }
}

function showRoomInfo() {
  const room = rooms.find(r => r.id === currentRoom);
  const fullLink = `${window.location.origin}/join/${room.inviteLink}`;
  const isCreator = room.createdBy === currentUser.id;
  
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal-content">
      <h3>${room.name}</h3>
      <p style="color:#8b95a5;margin-bottom:15px;">Участников: ${room.members.length}</p>
      ${isCreator ? `
        <button class="btn-primary" style="width:100%;margin-bottom:10px;" onclick="showInviteLink('${room.inviteLink}');document.querySelector('.modal').remove();">
          Пригласительная ссылка
        </button>
        <button class="btn-secondary" style="width:100%;margin-bottom:10px;background:#e74c3c;" onclick="deleteRoom('${room.id}')">
          🗑️ Удалить чат
        </button>
      ` : ''}
      <button class="btn-secondary" style="width:100%;" onclick="this.closest('.modal').remove()">Закрыть</button>
    </div>
  `;
  app.appendChild(modal);
}

async function deleteRoom(roomId) {
  const room = rooms.find(r => r.id === roomId);
  if (!room || room.createdBy !== currentUser.id) return;
  
  if (room.members.length > 1) {
    const confirmed = confirm(`В чате ${room.members.length} участников. Удалить чат для всех?`);
    if (!confirmed) return;
  } else {
    const confirmed = confirm('Удалить этот чат?');
    if (!confirmed) return;
  }
  
  try {
    const res = await fetch(`${API}/rooms/${roomId}`, {
      method: 'DELETE',
      headers: { 
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true'
      },
      body: JSON.stringify({ userId: currentUser.id })
    });
    
    if (res.ok) {
      document.querySelector('.modal').remove();
      showNotification('✅ Чат удалён');
      showRooms();
    } else {
      showNotification('❌ Ошибка удаления');
    }
  } catch (err) {
    showNotification('❌ Ошибка удаления');
  }
}

// Admin Panel
async function showAdminPanel() {
  app.innerHTML = `
    <div class="rooms-screen">
      <div class="header">
        <h2>Админ-панель</h2>
        <button onclick="logout()">Выход</button>
      </div>
      <div class="admin-tabs">
        <button class="active" onclick="showAdminTab('users')">Пользователи</button>
        <button onclick="showAdminTab('rooms')">Комнаты</button>
        <button onclick="showAdminTab('messages')">Сообщения</button>
      </div>
      <div class="admin-content" id="adminContent"></div>
    </div>
  `;
  showAdminTab('users');
}

async function showAdminTab(tab) {
  document.querySelectorAll('.admin-tabs button').forEach(btn => {
    btn.classList.remove('active');
  });
  event.target.classList.add('active');

  const content = document.getElementById('adminContent');

  if (tab === 'users') {
    const res = await fetch(`${API}/admin/users?adminId=${currentUser.id}`, {
      headers: { 'ngrok-skip-browser-warning': 'true' }
    });
    const users = await res.json();
    
    content.innerHTML = users.map(u => `
      <div class="user-item">
        <h4>${u.username}</h4>
        <p>ID: ${u.id}</p>
        <p>Создан: ${new Date(u.createdAt).toLocaleString('ru-RU')}</p>
      </div>
    `).join('');
  } else if (tab === 'rooms') {
    const res = await fetch(`${API}/rooms/${currentUser.id}`, {
      headers: { 'ngrok-skip-browser-warning': 'true' }
    });
    const rooms = await res.json();
    
    content.innerHTML = rooms.map(r => `
      <div class="room-item-admin">
        <h4>${r.name}</h4>
        <p>ID: ${r.id}</p>
        <p>Участников: ${r.members.length}</p>
        <p>Создана: ${new Date(r.createdAt).toLocaleString('ru-RU')}</p>
      </div>
    `).join('');
  } else if (tab === 'messages') {
    const res = await fetch(`${API}/admin/messages?adminId=${currentUser.id}`, {
      headers: { 'ngrok-skip-browser-warning': 'true' }
    });
    const allMessages = await res.json();
    
    content.innerHTML = Object.entries(allMessages).map(([roomId, messages]) => `
      <div class="messages-admin">
        <h4>Комната: ${roomId}</h4>
        ${messages.map(m => {
          let displayText = m.text;
          if (m.type === 'image') displayText = '📷 [Фото скрыто]';
          if (m.type === 'voice') displayText = '🎤 [Голосовое]';
          return `
            <div class="admin-message">
              <strong>${m.username}</strong>: ${displayText}
              <br><span style="font-size:12px;color:#8b95a5;">${new Date(m.timestamp).toLocaleString('ru-RU')}</span>
            </div>
          `;
        }).join('')}
      </div>
    `).join('') || '<p style="text-align:center;color:#8b95a5;">Нет сообщений</p>';
  }
}

function logout() {
  localStorage.removeItem('user');
  currentUser = null;
  currentRoom = null;
  if (socket) socket.disconnect();
  showAuth();
}

// Init
const savedUser = localStorage.getItem('user');
const urlPath = window.location.pathname;

if (urlPath.startsWith('/join/')) {
  const inviteCode = urlPath.split('/join/')[1];
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    initSocket();
    joinRoomByCode(inviteCode);
  } else {
    localStorage.setItem('pendingInvite', inviteCode);
    showAuth();
  }
} else if (savedUser) {
  currentUser = JSON.parse(savedUser);
  initSocket();
  
  const pendingInvite = localStorage.getItem('pendingInvite');
  if (pendingInvite) {
    localStorage.removeItem('pendingInvite');
    joinRoomByCode(pendingInvite);
  } else if (currentUser.isAdmin) {
    showAdminPanel();
  } else {
    showRooms();
  }
} else {
  showAuth();
}

async function joinRoomByCode(code) {
  try {
    const res = await fetch(`${API}/rooms/join`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true'
      },
      body: JSON.stringify({ userId: currentUser.id, inviteLink: code })
    });
    const data = await res.json();
    if (res.ok) {
      showRooms();
      setTimeout(() => openRoom(data.roomId), 100);
    } else {
      showRooms();
    }
  } catch (err) {
    showRooms();
  }
}
