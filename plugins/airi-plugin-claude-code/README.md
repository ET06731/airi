# AIRI Claude Code Plugin

> 官方 Claude Code 双向集成插件，支持 AIRI 与 Claude Code 之间的双向通信。

## 功能特性

### 1. 单向监听（原有功能）

通过 Claude Code Hooks 将用户输入的 prompt 转发给 AIRI：

```
Claude Code → (UserPromptSubmit Hook) → Plugin → AIRI Channel Server
```

### 2. 双向通信（新功能）

支持 AIRI 向 Claude Code 发送 prompt 并接收执行结果：

```
AIRI Channel Server ←→ Plugin ←→ Claude Agent SDK ←→ Claude Code
```

## 安装

```bash
cd plugins/airi-plugin-claude-code
pnpm install
pnpm build
```

## 使用方法

### 方式一：单向监听模式（send 命令）

配置 Claude Code Hooks，将用户输入转发给 AIRI。

1. 编辑 `~/.claude/settings.json` 或项目的 `.claude/settings.json`：

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node /path/to/airi/plugins/airi-plugin-claude-code/dist/run.js send"
          }
        ]
      }
    ]
  }
}
```

2. 确保 AIRI Channel Server 正在运行：

```bash
pnpm dev
```

### 方式二：双向通信模式（bridge 命令）

启动一个持久运行的桥接器，允许 AIRI 向 Claude Code 发送 prompt 并接收结果。

```bash
# 基本用法
node dist/run.js bridge

# 指定工作目录
node dist/run.js bridge --cwd /path/to/project

# 指定权限模式
node dist/run.js bridge --permission-mode acceptEdits

# 限制可用工具
node dist/run.js bridge --allowed-tools "Read,Edit,Bash,Glob"

# 启用调试日志
node dist/run.js bridge --debug
```

#### 可用选项

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `--cwd <directory>` | Claude Code 执行的默认工作目录 | `process.cwd()` |
| `--permission-mode <mode>` | 权限模式：default, acceptEdits, bypassPermissions, plan, dontAsk | `default` |
| `--allowed-tools <tools>` | 逗号分隔的允许工具列表 | 所有工具 |
| `--debug [feat]` | 显示调试日志 | - |
| `--logLevel <level>` | 日志级别：info, warn, error | `info` |
| `--quiet` | 静默模式 | - |

## AIRI 事件 API

### 发送给插件的事件（从 AIRI 发出）

#### `claude-code:execute`

请求 Claude Code 执行一个 prompt。

```typescript
{
  type: 'claude-code:execute',
  data: {
    prompt: string       // 要执行的 prompt
    cwd?: string         // 工作目录（可选）
    allowedTools?: string[]  // 允许的工具列表（可选）
    maxTurns?: number    // 最大轮次（可选）
    requestId?: string   // 请求 ID，用于跟踪响应（可选）
  }
}
```

#### `claude-code:abort`

中止正在执行的 Claude Code 任务。

```typescript
{
  type: 'claude-code:abort',
  data: {
    requestId?: string   // 要中止的请求 ID（可选，不提供则中止所有）
  }
}
```

### 插件发送的事件（发送给 AIRI）

#### `claude-code:started`

Claude Code 执行已开始。

```typescript
{
  type: 'claude-code:started',
  data: {
    requestId: string
    sessionId: string
  }
}
```

#### `claude-code:message`

Claude Code 执行过程中的消息（流式）。

```typescript
{
  type: 'claude-code:message',
  data: {
    requestId: string
    message: SDKMessage  // 来自 Claude Agent SDK 的消息
  }
}
```

#### `claude-code:completed`

Claude Code 执行已完成。

```typescript
{
  type: 'claude-code:completed',
  data: {
    requestId: string
    sessionId: string
    result: 'success' | 'error' | 'aborted'
    summary?: string
  }
}
```

#### `input:text`（单向模式）

用户在 Claude Code 中输入的 prompt（send 命令使用）。

```typescript
{
  type: 'input:text',
  data: {
    text: string  // 用户输入的 prompt
  }
}
```

## 开发

```bash
# 监听模式构建
pnpm dev

# 类型检查
pnpm typecheck

# 构建
pnpm build
```

## 依赖

- `@anthropic-ai/claude-agent-sdk` - Claude Agent SDK，用于程序化执行 Claude Code
- `@proj-airi/server-sdk` - AIRI Channel Server 客户端

## 许可证

MIT
