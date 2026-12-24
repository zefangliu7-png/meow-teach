---
name: local-first-ai-gateway
description: >-
  Architect and harden zero-trust local-first AI web/desktop apps and plugins
  with client-side end-to-end encrypted sync, non-exportable browser IndexedDB
  API key vaults, China-mainland VPN-free direct LLM routing, SSRF and redirect
  defenses, LLM 429 cooldown handling, and shared Edge Worker / Node SQLite sync
  backends. Use when building or auditing client-side AI key storage, multi-device
  encrypted sync, or multi-provider LLM gateways.
---

# Local-First AI Gateway & Zero-Trust Sync

提炼自跨设备端到端加密同步与多引擎 AI 网关实战，解决浏览器直连、密钥安全、大陆无 VPN 可用性、429 限流风暴与多后端同协议部署问题。

## 5 步实施路线

### Step 1：建立客户端零知识加密与同步协议
详细密码学派生、盐值规范与 HTTP 并发契约见 [crypto-and-sync-protocol.md](./references/crypto-and-sync-protocol.md)：
- 客户端通过 PBKDF2-HMAC-SHA256（600,000 次迭代 + 域分离账号盐）派生 512 位材料并立即清零中间缓冲，拆分为非导出 `AES-GCM-256` 加密密钥与 `HMAC-SHA256` 认证密钥。
- 上传前剔除 `apiKey`/`token`/`password`/`session` 等敏感键，经 `gzip` 压缩 + 12 字节随机 IV `AES-GCM-256`（`AAD = owner`）封装；服务端仅存密文与 `SHA-256(proof)` 校验值，以 `X-Revision` 乐观并发锁（`409` 有界重试合并）防覆盖。

### Step 2：落盘本机非导出密钥库 + 大陆免 VPN 直连
- **解绑单机限制**：未开启云同步的本机账号在 `IndexedDB` 单事务内原子生成并保存**非导出 `AES-GCM-256` `CryptoKey`**，加密保存当前浏览器模型密钥，并用清晰前缀（如 `local:`）与云同步密钥域隔离，升级云同步时无缝保留。
- **双轨网络可用性**：官方允许浏览器 CORS 直连的国内模型服务商（如 DeepSeek、阿里云百炼通义千问、硅基流动）走网页端直连，绕开易受阻的海外边缘域名；本机非云账号秒登录不请求云端；云请求统一设 9 秒快速超时并在断网时保留本地数据。

### Step 3：用“单实现双运行时”统一边缘与自托管后端
- 把鉴权、精确 CORS、乐观锁与模型转发全部收口在单一 Web Standard `fetch(request, env)` 模块中。
- 自托管 Node.js 版本仅编写极薄的 `node:sqlite` + `node:http` 适配器复用同一 `worker.fetch`，开启 `WAL` 与 `busy_timeout`，并在 `POST` 流式读取阶段即强制校验字节上限（无 `Content-Length` 时同样生效）。

### Step 4：逐项加固 SSRF、重定向泄密与 429 限流风暴
完整安全与测试矩阵见 [gateway-hardening-checklist.md](./references/gateway-hardening-checklist.md)：
- 仅允许官方固定端点白名单，所有上游 `fetch` 统一声明 `redirect: 'error'`、`credentials: 'omit'`、`cache: 'no-store'` 与 `AbortSignal.timeout`。
- 精确 HTTPS `ALLOWED_ORIGINS`（禁通配符、禁带路径 Origin），校验上游响应绝不回显请求密钥。
- 收到 `429` 后**停止自动盲目重发**，分类识别余额耗尽 / 配额受限 / 临时限流 / 本机限流，按 `Retry-After`（默认 30 秒）隔离冷却并保留草稿引导切换引擎。

### Step 5：执行全链路对抗测试验收
验证下述每条门控均有自动化单元测试覆盖，不以“手工试过”代替测试。

## 验收门控

- [ ] 自动化测试覆盖：精确 Origin 放行/拒绝（`403`）、畸形凭证（`401`）、超限包体与无 `Content-Length` 分块流（`413`）、3xx 重定向中止、并发写冲突（`409`）、响应密钥回显拒收（`502`）。
- [ ] 本机账号在完全断网或云节点不可达时可秒登录无卡死；改密后支持密文重包（rewrap）与旧会话即时失效。
- [ ] 模型名正则允许官方斜杠格式（如 `Org/Model-Name`）同时阻断 `..` 路径穿越与非法字符。
- [ ] 前端构建变量前缀白名单（如 `APP_PUBLIC_`）经核对不含任何私钥或管理员令牌。
