# 🚀 Запуск мессенджера на виртуальном хостинге REG.RU

## ⚠️ ВАЖНО!

На виртуальном хостинге REG.RU **НЕ ПОЛУЧИТСЯ** запустить Node.js мессенджер, потому что:
- ❌ Нет прав sudo
- ❌ Нельзя установить Node.js
- ❌ Нельзя запустить Socket.io
- ❌ Нет доступа к портам

## ✅ РЕШЕНИЕ: Нужен VPS или специальный Node.js хостинг

### Вариант 1: Заказать VPS на REG.RU

1. Зайдите на https://www.reg.ru/vps/
2. Выберите тариф (минимум "Start" - 300₽/мес)
3. Закажите VPS с Ubuntu
4. Получите доступ root
5. Используйте инструкцию из REGRU_DEPLOY.md

### Вариант 2: Использовать бесплатные хостинги для Node.js

#### Railway (Рекомендую!)
1. https://railway.app
2. Регистрация через GitHub
3. Deploy from GitHub
4. Бесплатно: 500 часов/месяц

#### Render
1. https://render.com
2. Бесплатный тариф
3. Deploy from GitHub

#### Glitch
1. https://glitch.com
2. Самый простой
3. Import from GitHub

### Вариант 3: Другие VPS хостинги (дешевле)

- **Timeweb VPS** - от 199₽/мес - https://timeweb.com/ru/services/vps/
- **Beget VPS** - от 150₽/мес - https://beget.com/ru/vps
- **DigitalOcean** - от $4/мес - https://digitalocean.com

## 📋 Что делать СЕЙЧАС:

### Если хотите остаться на REG.RU:

1. **Закажите VPS на REG.RU:**
   ```
   https://www.reg.ru/vps/
   Тариф "Start" - 300₽/мес
   ```

2. **После получения VPS выполните:**
   ```bash
   # Подключитесь по SSH (будут права root)
   ssh root@ваш-vps-ip
   
   # Перейдите в директорию
   cd /var/www
   
   # Установите Node.js
   curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
   apt install -y nodejs
   
   # Установите PM2
   npm install -g pm2
   
   # Перейдите в папку с файлами
   cd /var/www/mosbambi.ru
   
   # Установите зависимости
   npm install --production
   
   # Запустите мессенджер
   NODE_ENV=production pm2 start server.js --name messenger
   pm2 save
   pm2 startup
   ```

### Если хотите бесплатно:

Используйте **Railway**:
1. Загрузите код на GitHub
2. Зайдите на https://railway.app
3. "New Project" → "Deploy from GitHub"
4. Выберите репозиторий
5. Готово! Получите ссылку типа: `your-app.railway.app`

## 🎯 Итог:

**Виртуальный хостинг REG.RU НЕ ПОДХОДИТ для Node.js приложений!**

Выберите:
- ✅ VPS на REG.RU (300₽/мес)
- ✅ Railway (бесплатно)
- ✅ Render (бесплатно)
- ✅ Другой VPS хостинг (от 150₽/мес)
