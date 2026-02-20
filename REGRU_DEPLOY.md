# 🚀 Установка мессенджера на REG.RU

## Вариант 1: Виртуальный хостинг (Node.js)

### Требования:
- Тариф с поддержкой Node.js (например, "Хостинг Node.js")
- SSH доступ

### Шаги установки:

#### 1. Подключитесь по SSH
```bash
ssh username@your-domain.ru
```

#### 2. Перейдите в директорию сайта
```bash
cd ~/your-domain.ru
```

#### 3. Загрузите файлы
Вариант А - через Git:
```bash
git clone https://github.com/your-repo/messenger.git .
```

Вариант Б - через FTP:
- Загрузите все файлы через FileZilla/WinSCP в папку `~/your-domain.ru`

#### 4. Установите зависимости
```bash
npm install --production
```

#### 5. Создайте файл запуска
```bash
nano start.sh
```

Содержимое:
```bash
#!/bin/bash
export NODE_ENV=production
export PORT=3000
node server.js
```

Сделайте исполняемым:
```bash
chmod +x start.sh
```

#### 6. Настройте автозапуск через PM2
```bash
npm install -g pm2
pm2 start server.js --name messenger
pm2 save
pm2 startup
```

#### 7. Настройте .htaccess (если нужен проксирование)
Создайте файл `.htaccess` в корне:
```apache
RewriteEngine On
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^(.*)$ http://localhost:3000/$1 [P,L]
```

---

## Вариант 2: VPS/VDS на REG.RU (Рекомендуется!)

### Шаги установки:

#### 1. Подключитесь к VPS
```bash
ssh root@your-vps-ip
```

#### 2. Обновите систему
```bash
apt update && apt upgrade -y
```

#### 3. Установите Node.js
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt install -y nodejs
```

#### 4. Установите PM2
```bash
npm install -g pm2
```

#### 5. Создайте пользователя для приложения
```bash
adduser messenger
su - messenger
```

#### 6. Загрузите код
```bash
cd ~
git clone https://github.com/your-repo/messenger.git
cd messenger
npm install --production
```

#### 7. Запустите приложение
```bash
pm2 start server.js --name messenger
pm2 save
pm2 startup
```

#### 8. Установите Nginx
Выйдите из пользователя messenger:
```bash
exit
```

Установите Nginx:
```bash
apt install -y nginx
```

#### 9. Настройте Nginx
```bash
nano /etc/nginx/sites-available/messenger
```

Содержимое:
```nginx
server {
    listen 80;
    server_name your-domain.ru www.your-domain.ru;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }

    # WebSocket поддержка для Socket.io
    location /socket.io/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Активируйте конфиг:
```bash
ln -s /etc/nginx/sites-available/messenger /etc/nginx/sites-enabled/
nginx -t
systemctl restart nginx
```

#### 10. Установите SSL (Let's Encrypt)
```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d your-domain.ru -d www.your-domain.ru
```

#### 11. Настройте автообновление SSL
```bash
certbot renew --dry-run
```

---

## 🔧 Настройка домена на REG.RU

1. Зайдите в панель управления REG.RU
2. Перейдите в "Домены" → Ваш домен → "Управление DNS"
3. Добавьте A-запись:
   - Тип: A
   - Имя: @
   - Значение: IP вашего VPS
4. Добавьте A-запись для www:
   - Тип: A
   - Имя: www
   - Значение: IP вашего VPS
5. Сохраните изменения (применяется до 24 часов)

---

## 📋 Проверка работы

```bash
# Проверить статус приложения
pm2 status

# Посмотреть логи
pm2 logs messenger

# Перезапустить
pm2 restart messenger

# Остановить
pm2 stop messenger
```

---

## 🔥 Быстрая установка (скрипт)

Создайте файл `install.sh`:
```bash
#!/bin/bash

# Обновление системы
apt update && apt upgrade -y

# Установка Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt install -y nodejs

# Установка PM2
npm install -g pm2

# Установка Nginx
apt install -y nginx

# Клонирование репозитория
cd /var/www
git clone https://github.com/your-repo/messenger.git
cd messenger

# Установка зависимостей
npm install --production

# Запуск приложения
pm2 start server.js --name messenger
pm2 save
pm2 startup

echo "✅ Установка завершена!"
echo "Настройте Nginx конфиг в /etc/nginx/sites-available/messenger"
```

Запустите:
```bash
chmod +x install.sh
./install.sh
```

---

## ⚠️ Важно!

1. **Порт 3000** должен быть открыт в файрволе
2. **Node.js версия 18+** обязательна
3. **PM2** для автозапуска при перезагрузке
4. **Nginx** для проксирования и SSL
5. **Бэкапы** базы данных (папка `db/`)

---

## 💡 Рекомендации

- Используйте **VPS/VDS** вместо обычного хостинга
- Минимальные требования: 1GB RAM, 1 CPU
- Настройте автоматические бэкапы
- Используйте SSL сертификат (Let's Encrypt бесплатно)

---

## 📞 Поддержка REG.RU

Если возникли проблемы:
- Техподдержка: https://www.reg.ru/support/
- Телефон: 8 (800) 505-42-85
- Email: support@reg.ru
