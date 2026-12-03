const { existsSync } = require('node:fs');
const { join } = require('node:path');
const envFile = join(__dirname, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

module.exports = {
  apps: [{
    name: process.env.PM2_NAME || 'webctr',
    cwd: __dirname,
    script: './server.mjs',
    interpreter: process.execPath,
    instances: 1,
    exec_mode: 'fork',
    wait_ready: true,
    listen_timeout: 5000,
    time: true,
    restart_delay: 1000,
    max_restarts: 10,
    env: {
      NODE_ENV: 'production',
      HOST: process.env.HOST || '0.0.0.0',
      PORT: process.env.PORT || '3000',
      ...(process.env.INPUT_URL !== undefined ? { INPUT_URL: process.env.INPUT_URL } : {}),
      POB_URL: process.env.POB_URL || '',
      PICO_HID_URL: process.env.PICO_HID_URL || '',
      INPUT_BACKEND: process.env.INPUT_BACKEND || '',
      HA_URL: process.env.HA_URL || '',
      HA_TOKEN: process.env.HA_TOKEN || '',
    },
  }],
};
