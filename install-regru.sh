#!/bin/bash

echo "🚀 Установка мессенджера на REG.RU VPS"
echo "========================================"

# Проверка прав root
if [ "$EUID" -ne 0 ]; then 
  echo "❌ Запустите скрипт с правами root: sudo bash install-regru.sh"
  exit
fi

# Обновление системы
echo "📦 Обновление системы..."
apt update && apt upgrade -y

# Установка Node.js 18
echo "📦 Установка Node.js..."
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt install -y nodejs

# Проверка версии
echo "✅ Node.js версия: $(node -v)"
echo "✅ NPM версия: $(npm -v)"

# Установка PM2
echo "📦 Установка PM2..."
npm install -g pm2

# Установка Nginx
echo "📦 Установка Nginx..."
apt install -y nginx

# Установка Git
echo "📦 Установка Git..."
apt install -y git

# Создание директории для приложения
echo "📁 Создание директории..."
mkdir -p /var/www/messenger
cd /var/www/messenger

# Запрос URL репозитория
echo ""
read -p "Введите URL вашего Git репозитория (или нажмите Enter для пропуска): " REPO_URL

if [ ! -z "$REPO_URL" ]; then
  echo "📥 Клонирование репозитория..."
  git clone $REPO_URL .
  
  echo "📦 Установка зависимостей..."
  npm install --production
  
  echo "🚀 Запуск приложения..."
  NODE_ENV=production pm2 start server.js --name messenger
  pm2 save
  pm2 startup
else
  echo "⚠️  Загрузите файлы вручную в /var/www/messenger"
  echo "   Затем выполните: cd /var/www/messenger && npm install --production"
  echo "   И запустите: pm2 start server.js --name messenger"
fi

# Настройка Nginx
echo "⚙️  Настройка Nginx..."
read -p "Введите ваш домен (например: messenger.ru): " DOMAIN

cat > /etc/nginx/sites-available/messenger << EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_cache_bypass \$http_upgrade;
    }

    location /socket.io/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF

ln -sf /etc/nginx/sites-available/messenger /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default

nginx -t && systemctl restart nginx

# Установка SSL
echo ""
read -p "Установить SSL сертификат? (y/n): " INSTALL_SSL

if [ "$INSTALL_SSL" = "y" ]; then
  echo "📦 Установка Certbot..."
  apt install -y certbot python3-certbot-nginx
  
  echo "🔒 Получение SSL сертификата..."
  certbot --nginx -d $DOMAIN -d www.$DOMAIN --non-interactive --agree-tos --register-unsafely-without-email
  
  echo "✅ SSL сертификат установлен!"
fi

# Настройка файрвола
echo "🔥 Настройка файрвола..."
apt install -y ufw
ufw allow 22
ufw allow 80
ufw allow 443
ufw --force enable

echo ""
echo "✅ Установка завершена!"
echo "========================================"
echo "📱 Мессенджер доступен по адресу: http://$DOMAIN"
echo ""
echo "📋 Полезные команды:"
echo "  pm2 status          - статус приложения"
echo "  pm2 logs messenger  - логи приложения"
echo "  pm2 restart messenger - перезапуск"
echo "  pm2 stop messenger  - остановка"
echo ""
echo "📁 Файлы приложения: /var/www/messenger"
echo "📁 База данных: /var/www/messenger/db"
echo ""
echo "🔧 Настройте DNS на REG.RU:"
echo "  A-запись: @ -> IP вашего VPS"
echo "  A-запись: www -> IP вашего VPS"
echo ""
