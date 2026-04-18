# @proj-airi/airi-plugin-opencode

AIRI 与 [OpenCode](https://opencode.ai) 的双向通信插件。

## 功能

- **监听 OpenCode 输出**：订阅 OpenCode 事件流，将 AI 助手的回复转发给 AIRI 服务器
- **调用 OpenCode 功能**：监听 AIRI 服务器的输入事件，转发给 OpenCode 执行
- **事件过滤**：只转发关键事件（message.created, message.updated, message.completed）

## 安装

```bash
pnpm install
```

## 使用方式

### 启动桥接服务

启动后会持续运行，实现 AIRI 与 OpenCode 的双向通信：

```bash
# 使用默认配置
pnpm dev start

# 自定义 OpenCode 和 AIRI 服务器地址
pnpm dev start --opencode-url http://localhost:4096 --airi-url ws://localhost:6121/ws

# 指定 OpenCode 会话 ID
pnpm dev start --session <session-id>
```

### 发送单次提示

向 OpenCode 发送单次提示：

```bash
# 发送提示
pnpm dev send "帮我分析这段代码"

# 指定会话
pnpm dev send "帮我分析这段代码" --session <session-id>

# 不等待 AI 回复（注入上下文模式）
pnpm dev send "这是一些背景信息" --no-reply
```

## 命令选项

### `start` 命令

| 选项                    | 描述                    | 默认值                      |
| ----------------------- | ----------------------- | --------------------------- |
| `--opencode-url <url>`  | OpenCode 服务器地址     | `http://localhost:4096`     |
| `--airi-url <url>`      | AIRI 服务器 WebSocket   | `ws://localhost:6121/ws`    |
| `--session <id>`        | OpenCode 会话 ID        | 自动获取/创建               |
| `--debug [feat]`        | 启用调试日志            | -                           |
| `--logLevel <level>`    | 日志级别                | `log`                       |
| `--quiet`               | 静默模式                | -                           |

### `send` 命令

| 选项                    | 描述                    | 默认值                      |
| ----------------------- | ----------------------- | --------------------------- |
| `--opencode-url <url>`  | OpenCode 服务器地址     | `http://localhost:4096`     |
| `--session <id>`        | OpenCode 会话 ID        | 自动获取/创建               |
| `--no-reply`            | 不等待 AI 回复          | `false`                     |

## 架构

```
┌─────────────────────────────────────────────────────────────────┐
│                          AIRI 生态系统                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌────────────────────┐         ┌────────────────────┐          │
│  │   AIRI 服务器       │◄───────►│ airi-plugin-opencode│         │
│  │  (server-runtime)  │ WebSocket│     (本插件)        │         │
│  └────────────────────┘         └──────────┬─────────┘          │
│                                            │                    │
│                                            │ @opencode-ai/sdk   │
│                                            ▼                    │
│                                 ┌────────────────────┐          │
│                                 │   OpenCode Server  │          │
│                                 │  (localhost:4096)  │          │
│                                 └────────────────────┘          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## 事件流

### OpenCode → AIRI

| OpenCode 事件           | AIRI 事件                        | 说明                    |
| ----------------------- | -------------------------------- | ----------------------- |
| `message.created` (user)| `input:text`                     | 用户输入消息            |
| `message.created` (assistant)| `output:gen-ai:chat:message` | AI 回复消息           |
| `message.completed`     | `output:gen-ai:chat:message`     | AI 回复完成             |

### AIRI → OpenCode

| AIRI 事件               | OpenCode 操作                    | 说明                    |
| ----------------------- | -------------------------------- | ----------------------- |
| `input:text`            | `session.prompt()`               | 发送提示给 OpenCode     |

## 前置条件

1. OpenCode 服务器需要在本地运行（默认 `http://localhost:4096`）
2. AIRI 服务器需要在本地运行（默认 `ws://localhost:6121/ws`）

## 开发

```bash
# 类型检查
pnpm typecheck

# 构建
pnpm build
```

## License

MIT
