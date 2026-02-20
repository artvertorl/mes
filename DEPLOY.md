# 🚀 Деплой мессенджера на хостинг

## Вариант 1: Heroku (Бесплатно/Платно)

### Шаги:
1. Зарегистрируйтесь на https://heroku.com
2. Установите Heroku CLI: https://devcenter.heroku.com/articles/heroku-cli
3. В терминале:
```bash
heroku login
heroku create your-messenger-app
git init
git add .
git commit -m "Initial commit"
git push heroku main
```

## Вариант 2: Railway (Рекомендуется)

### Шаги:
1. Зарегистрируйтесь на https://railway.app
2. Нажмите "New Project" → "Deploy from GitHub repo"
3. Выберите ваш репозиторий
4. Railway автоматически определит Node.js и запустит
5. Получите URL вашего приложения

## Вариант 3: Render (Бесплатно)

### Шаги:
1. Зарегистрируйтесь на https://render.com
2. Нажмите "New" → "Web Service"
3. Подключите GitHub репозиторий
4. Настройки:
   - Build Command: `npm install`
   - Start Command: `npm start`
5. Нажмите "Create Web Service"

## Вариант 4: VPS (DigitalOcean, AWS, etc)

### Шаги:
1. Подключитесь к серверу по SSH
2. Установите Node.js:
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

3. Установите PM2:
```bash
sudo npm install -g pm2
```

4. Загрузите код:
```bash
git clone your-repo-url
cd месседжер
npm install
```

5. Запустите с PM2:
```bash
pm2 start server.js --name messenger
pm2 save
pm2 startup
```

6. Настройте Nginx (опционально):
```bash
sudo apt install nginx
sudo nano /etc/nginx/sites-available/messenger
```

Конфиг Nginx:
```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/messenger /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

## Вариант 5: Glitch (Самый простой)

### Шаги:
1. Зайдите на https://glitch.com
2. Нажмите "New Project" → "Import from GitHub"
3. Вставьте ссылку на репозиторий
4. Glitch автоматически запустит приложение
5. Получите URL: your-project.glitch.me

## ⚙️ Переменные окружения

Для всех хостингов добавьте:
```
PORT=3000
NODE_ENV=production
```

## 🔧 Важно!

После деплоя:
1. Удалите ngrok из server.js (или закомментируйте)
2. Используйте URL хостинга вместо localhost
3. Убедитесь что порт берется из process.env.PORT

## 📝 Рекомендация

**Railway** - самый простой и быстрый вариант для начала!
