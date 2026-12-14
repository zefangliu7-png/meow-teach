# 喵讲堂大陆直连与同步部署

只使用国内模型时，无需部署同步后端。用 HTTPS 打开网页，注册本机直连账号，在设置中填写所选供应商的 API Key。DeepSeek 适合文字讲解，通义千问的 `qwen-vl-max` 和硅基流动的 `Qwen/Qwen2.5-VL-72B-Instruct` 支持拍照批改和图片识题。浏览器会把请求及所选图片直接发给对应官方接口。

本机账号在原浏览器登录。清除站点数据会丢失本机账号、题库和密钥。换机前导出 `.meow` 加密备份，恢复后重新填写密钥。跨设备自动同步仅覆盖题库，可按下面两种方式之一部署。

## 方案一 · 为现有 Cloudflare Worker 绑定自有域名

沿用现有 Worker 和 D1 的改动最少，无需新增大陆服务器。使用境外节点通常无需办理大陆服务器接入备案，实际要求请向服务商确认。自定义域名不会改变节点位置，请在目标网络实测可达性。

1. 在 Cloudflare 托管域名，进入已部署的 Worker，在域和路由设置中添加自定义域名，例如 `sync.example.com`。等待 DNS 和 HTTPS 证书生效。
2. 如需新建服务，以 `cloud/worker.mjs` 为入口，自建 D1 并绑定为 `DB`，用 `cloud/schema.sql` 建表。请使用自己的数据库 ID。沿用现有 D1 时无需迁移账号。
3. 在 Worker 环境变量中设置 `ALLOWED_ORIGINS=https://learn.example.com,https://app.example.com` 并部署。只填写实际前端 Origin，不带路径、末尾斜杠或通配符。默认仍允许 `https://zefangliu7-png.github.io` 和 `http://localhost:5173`。
4. 按下文配置前端。可通过 `OPTIONS /decks` 验证跨域设置。

## 方案二 · 国内轻量服务器运行 Node.js 和 SQLite

使用支持内置 `node:sqlite` 的 Node.js 22.13+ 或更高版本。按接入商要求准备域名、备案和 HTTPS 证书。将项目中的 `cloud/{node-sync.mjs,worker.mjs,models.mjs,schema.sql}` 和 `server/limits.mjs` 按原目录结构复制到服务器。同步服务本身不需安装 npm 依赖。

以独立服务用户从项目根目录启动。提前创建仅该用户可读写的持久化目录 `/var/lib/meowteach`。

```sh
export SYNC_DB=/var/lib/meowteach/decks.sqlite
export ALLOWED_ORIGINS=https://learn.example.com
export PORT=8787
node cloud/node-sync.mjs
```

进程仅监听 `127.0.0.1`。生产环境可用 systemd 托管并自动重启。定期使用 SQLite 在线备份功能保存快照，运行时不要单独复制主数据库文件，最新数据可能仍在 WAL 中。

将以下配置放入 Nginx 的 `http` 区块，替换域名与证书路径。仅向公网开放 HTTPS 同步入口。按实际用户量调整注册限速。

```nginx
limit_req_zone $binary_remote_addr zone=meow_register:10m rate=5r/m;
server {
    listen 443 ssl;
    server_name sync.example.com;
    ssl_certificate /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;

    client_max_body_size 16m;
    proxy_read_timeout 130s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;

    location = /register {
        limit_req zone=meow_register burst=10 nodelay;
        proxy_pass http://127.0.0.1:8787;
    }
    location / {
        proxy_pass http://127.0.0.1:8787;
    }
}
```

验证 Nginx 配置并重载后，访问 `https://sync.example.com/healthz` 应返回 `{"ok":true}`。此健康检查仅由 Node 版提供。不要额外添加通配 CORS 头，也不要记录认证头或请求体。

## 配置前端并验收

在构建环境设置公开变量后重新构建并部署 `dist/`。只配置受信任的同步服务。默认地址来自 `cloud/location.json`，无效配置会回退到该地址。只接受 HTTPS 或本地调试用的 `http://localhost`，不要附带用户名、密码、查询参数或片段。

```sh
MEOW_PUBLIC_SYNC_ENDPOINT=https://sync.example.com npm run build
curl -i -X OPTIONS https://sync.example.com/decks -H 'Origin: https://learn.example.com' -H 'Access-Control-Request-Method: GET'
```

- 预检应返回 204，且 `Access-Control-Allow-Origin` 与前端 Origin 完全一致。
- 在首页启用云同步，设置 12 至 128 位密码。使用第二个浏览器登录，确认新增题目和修改密码后仍可同步。更换到全新数据库不会自动迁移旧账号，切换前先备份并安排数据迁移。
- Gemini 和 OpenAI 网页请求由同步服务转发。节点需能访问相应官方 API，转发期间能读到该次请求的密钥和内容。国内三家网页直连不经过此节点。服务只在数据库中保存账号标识、认证校验值、版本号和加密题库。
- 如需支持 Mac 桌面端开通同步，在服务端设置与桌面端原有配置一致的私密 `ENROLL`。启动桌面代理时也要传入与构建时一致的 `MEOW_PUBLIC_SYNC_ENDPOINT`。切勿把 `ENROLL` 或 API Key 写入任何 `MEOW_PUBLIC_` 变量。
