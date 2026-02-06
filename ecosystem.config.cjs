module.exports = {
  apps: [{
    name: 'bossm-assistant',
    script: 'bot.js',
    cwd: '/srv/apps/bossm-assistant',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '256M',
    env: {
      NODE_ENV: 'production',
      // Set these in your environment or .env file
      // TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN
      // VAULT_ADDR: process.env.VAULT_ADDR
      // VAULT_TOKEN: process.env.VAULT_TOKEN
      OLLAMA_URL: 'http://127.0.0.1:11434',
      OLLAMA_MODEL: 'qwen2.5:14b'
    },
    error_file: '/root/.pm2/logs/bossm-assistant-error.log',
    out_file: '/root/.pm2/logs/bossm-assistant-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
