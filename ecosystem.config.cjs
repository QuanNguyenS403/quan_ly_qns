// PM2 process configuration for QuanNguyenS Dashboard & dedicated Cloudflare Tunnel
// Start with: pm2 start ecosystem.config.cjs
// IMPORTANT: qns-tunnel runs with an isolated --config file so it NEVER touches
// the existing Windows "Cloudflared" service (C:\ProgramData\cloudflared\token).

module.exports = {
  apps: [
    {
      name: 'qns-dashboard',
      script: 'server/index.js',
      cwd: __dirname,
      autorestart: true,
      watch: false,
      min_uptime: 5000,
      max_restarts: 100000,
      restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
        APP_DOMAIN: 'quannguyens.id.vn',
        APP_URL: 'https://quannguyens.id.vn',
      },
    },
    {
      name: 'qns-tunnel',
      script: 'cloudflared',
      args: 'tunnel --config cloudflared-config.yml --no-autoupdate run quan-ly-qns',
      cwd: __dirname,
      interpreter: 'none',
      autorestart: true,
      watch: false,
      min_uptime: 5000,
      max_restarts: 100000,
      restart_delay: 5000,
    },
  ],
};
