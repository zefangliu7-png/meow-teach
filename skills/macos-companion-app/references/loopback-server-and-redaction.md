# Loopback Companion Server & Secret Redaction Patterns

零第三方依赖本地伴生后端（Node.js 标准库）的设计不变量。

## 1. 严格回环、DNS 重绑定防护与只读边界

- **监听地址写死回环**：包装 `server.listen`，无论外部传入何种端口参数，主机位强制固定为 `'127.0.0.1'`。
- **防 DNS 重绑定（必须校验 `Host` 与跨站请求头）**：
  - 即便只监听 `127.0.0.1` 且接口只读，恶意网页仍可能通过 DNS 重绑定把攻击域名解析到 `127.0.0.1` 并读取 `GET /api/*` 中的本地会话与日志！
  - 每个请求必须校验 `req.headers.host` 精确等于 `127.0.0.1:<port>` 或 `localhost:<port>`，否则直接返回 `403`。
  - 对 `/api/*` 额外校验：若存在 `Origin` 头则必须匹配本机回环源，且当 `Sec-Fetch-Site === 'cross-site'` 时直接返回 `403`。
- **只读接口方法限制**：纯观测型面板只接受 `GET`，其余方法一律返回 `405`。
- **应用身份健康检查**：`/api/health` 返回含专属应用标识的 JSON（如 `{"ok": true, "app": "my-companion", "version": "1.0.0"}`），桌面壳通过核对该字段避免误连占用了同一端口的其他本地进程。
- **路径穿越三层校验**：
  1. `decodeURIComponent` 后拒绝含 `\`、`\0` 或 `..` 分段的路径；
  2. 对静态根目录和目标文件同时调用 `realpathSync`，防范符号链接逃逸；
  3. 确认 `resolvedFile.startsWith(resolvedBase + sep)` 且 `statSync(resolvedFile).isFile()`。
- **安全响应头**：全接口返回 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff` 与 `Content-Security-Policy`（含 `frame-ancestors 'none'`）。

## 2. 轻量指纹 + 空闲零功耗 SSE

避免高开销的递归文件监听器在大量日志目录下耗尽文件描述符：
1. `fingerprint()` 仅对目标目录及文件调用 `statSync(path, { throwIfNoEntry: false })`，记录 `[path, size, mtimeMs, ino]`。
2. 维护内存缓存 + 极短 TTL（如 1.5 秒），仅在指纹变化或缓存过期时重新解析日志文件。
3. `GET /api/stream` 返回 `Content-Type: text/event-stream`：
   - 第一个客户端连入时启动 `poll`（2.5 秒检查指纹）和 `heartbeat`（15 秒发送 `: ping`）；
   - 每个 `res.on('close')` 移除客户端，当 `clients.size === 0` 时立即 `clearInterval` 释放全部定时器。

## 3. 多源日志聚合与输出前统一脱敏

- **容错解析**：逐行读取 JSONL 时跳过空行与损坏行（正在写入的半行），不对单条脏数据崩溃；文件不存在时优雅返回空集并标记 `available: false`。
- **聚合前脱敏（Redaction）**：在所有摘要、工具参数、文件路径与导出 Markdown 生成之前，统一过滤：
  - `Authorization` / `Bearer` 凭证段；
  - 常见云厂商与平台前缀的高熵令牌格式；
  - 键值对形式的 `api_key`、`token`、`password`、`secret` 赋值。
- **安全截断**：对长文本截断时避免切碎 UTF-16 代理对（防止尾部出现乱码半字符）。
