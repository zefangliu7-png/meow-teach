# Client-Side E2EE & Dual-Runtime Sync Protocol

基于零知识密文快照与乐观并发锁的跨设备同步协议规范。

## 1. 密钥派生、盐值规范与数据封装

| 阶段 | 算法与参数 | 目的与安全要点 |
| :--- | :--- | :--- |
| 账号标识 | `owner = hex(SHA-256("app:v1:" + normalizedUsername))` | 隐藏原始用户名，防大小写与首尾空格分叉 |
| KDF 盐值 | 域分离每账号盐 `salt = utf8("app:kdf:v1:" + normalizedUsername)`（或在预登录协议中采用服务端下发并持久化的每账号随机盐） | 避免全局硬编码常量盐导致多账号共享彩虹表，同时保证多设备无状态可复现登录 |
| 密钥派生 | `PBKDF2-HMAC-SHA256`（600,000 次迭代，`deriveBits(512)`） | 提高离线暴力破解成本；高安全服务端登录应叠加账号/IP 级速率限制 |
| 密钥切分与清零 | 将 512 bit 切为前 256 bit（`importKey(..., 'AES-GCM', extractable: false)`）与后 256 bit（`importKey(..., 'HMAC', extractable: false)`），随后立即对中间 `Uint8Array` 执行 `.fill(0)` 清零 | 加密与身份认证密钥域严格分离，最小化明文密钥材料在内存中的驻留窗口 |
| 认证证明 | `proof = hex(HMAC(authKey, "sync-v1"))`；服务端只存 `SHA-256(proof)` 并使用常数时间比较（如 `timingSafeEqual` 或参数化数据库主键/索引精确匹配后校验） | 服务端不掌握明文密码，也无法反推加密密钥 |
| 密文封装 | 剔除敏感键 → `gzip` 压缩 → 12 字节随机 IV + `AES-GCM-256`（`AAD = owner`） | 减小体积并绑定属主，防跨账号密文替换攻击 |

## 2. HTTP 同步协议契约

所有请求头均须包含 `X-Owner`（64 位小写 hex）与 `Authorization: Bearer <64-hex-proof>`；响应头始终返回 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`Vary: Origin`，并在变更后暴露 `X-Revision`。

| 路由 | 方法 | 行为与并发语义 |
| :--- | :--- | :--- |
| `/register` | `POST` | `INSERT OR IGNORE` 写入 `revision = 1`；重名直接返回 `409`（绝不覆盖或探测旧账号） |
| `/decks`（或 `/snapshot`） | `GET` | 带 `X-Revision`；若远端未变返回 `204` 省流量，否则返回 `200` + 二进制密文 + 新 `X-Revision` |
| `/decks`（或 `/snapshot`） | `POST` | 原子执行 `UPDATE ... SET revision=revision+1 WHERE owner=? AND verifier=? AND revision=?`；行数为 0 返回 `409`，客户端拉取合并后最多有界重试（如 3 次）防无限自旋 |
| `/rotate` | `POST` | 额外携带 `X-New-Proof` 与新密码重加密的密文块，在单条 `UPDATE` 中原子替换 `verifier`、`sealed` 与 `revision+1` |

## 3. 本机非导出密钥库与升级迁移

- 为未开启云同步的本机账号在 `IndexedDB` 中保存不可导出的随机 `AES-GCM-256` `CryptoKey`。
- 读取和首次创建放入**同一个 `readwrite` 事务**，避免多标签页同时打开时生成两把不同的密钥。
- 记录密文时附带明确前缀（如 `local:`）区分本机密钥库与云同步密钥派生库：
  - 账号改密重包（rewrap）时跳过本机前缀记录，互不破坏；
  - 读取异常的旧密文直接丢弃并引导重新填写，不阻塞登录流程。

## 4. 单实现双运行时适配器模式

- **边缘运行时（如 Cloudflare Workers + D1）**：直接运行 `worker.fetch(request, env)`。
- **自托管 Node.js 运行时**：
  - 使用内置 `node:sqlite`（`DatabaseSync`）实现与 D1 相同的 `prepare(sql).bind(...).first() / run()` 极简包装器；
  - 启用 `PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;` 与 `process.umask(0o077)` 保护本地数据库权限；
  - 将 `IncomingMessage` 转为标准 `Request`（同时对 chunked 流强制做字节上限截断），再统一交由 `worker.fetch` 返回含完整 CORS 头的 `413` / `401` / `204` 响应。
