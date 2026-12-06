# ===== 大肥鱼 QQ 机器人 =====

> 一个接入 QQ 的 AI 聊天机器人，带 Electron 桌面控制台。
> 人格设定、记忆系统与日常互动逻辑均在本仓库中，运行时数据全部本地保存，不上传。

## ⚠️ 隐私说明（重要）

本仓库**只包含源码与配置模板**，以下内容已被 `.gitignore` 永久排除：

| 排除内容 | 原因 |
|---|---|
| `bot/data/` 全部 | 聊天记录、长期记忆、人设数据、语义记忆数据库 |
| `bot/config/local.env` | 含 NapCat 访问令牌等真实凭据 |
| `bot/runtime/`、`bot/logs/` | 运行日志，可能含聊天内容 |
| `media/`、`diary.json` | 媒体文件与个人日记 |
| `node_modules/` | 依赖包，体积大且可重新安装 |

首次使用请把 `bot/config/local.env.example` 复制为 `local.env`，填入你自己的令牌。

## 目录结构

```
dafeiyu/
├── bot/                    # 机器人核心（Node.js）
│   ├── src/                # 主逻辑
│   ├── modules/            # 功能模块
│   ├── config/
│   │   └── local.env.example   # 配置模板（复制为 local.env 使用）
│   ├── data/               # 运行时数据（本地生成，不上传）
│   └── package.json
├── desktop-app/            # Electron 桌面控制台
│   ├── main.js
│   ├── preload.js
│   └── package.json
├── 管家.ps1                # 启动管理脚本
├── console.js              # 控制台逻辑
├── console-ui.js           # 控制台界面
└── 一键启动大肥鱼.bat       # 一键启动入口
```

## 需要的前置组件

机器人本身不含 QQ 协议实现，需要通过 **NapCat** 等 OneBot 实现对接
（NapCat 为第三方程序，不包含在本仓库中，需自行下载安装）。

## 部署步骤

1. 安装 Node.js 18 以上版本
2. 安装并登录 NapCat，让它以 OneBot v11 方式监听本地端口
3. 安装依赖：

```bash
cd bot
npm install
cd ../desktop-app
npm install
```

4. 配置凭据：

```bash
cd bot/config
copy local.env.example local.env
```

然后编辑 `local.env`，至少填这几项：

```ini
ONEBOT_API_BASE=http://127.0.0.1:3000
ONEBOT_ACCESS_TOKEN=你的 NapCat 访问令牌
CODEX_CLI_PATH=你的 Codex CLI 路径
```

5. 启动：双击根目录的 `一键启动大肥鱼.bat`，或手动运行

```bash
cd bot
npm start
```

## 环境变量（首次运行必填）

出于隐私考虑，源码中的 QQ 号、本机路径已全部替换为环境变量读取，需要你自己设置：

| 变量名 | 说明 | 示例 |
|---|---|---|
| `BOT_QQ` | 机器人 QQ 号 | `123456789` |
| `OWNER_QQ` | 主人 QQ 号（用于权限判断） | `987654321` |
| `NODE_DIR` | Node.js 安装目录（桌面端用） | `C:\Program Files\nodejs` |
| `CODEX_BIN` | Codex CLI 可执行文件路径（控制台用） | `C:\Users\你\AppData\Roaming\npm\codex.cmd` |

Windows 下可在 PowerShell 里临时设置：

```powershell
$env:BOT_QQ="你的机器人QQ"
$env:OWNER_QQ="你的QQ"
```

想永久生效，用「系统属性 → 环境变量」添加，或写进启动脚本。

## 主要能力

- 基于大模型的自然对话，支持人设与语气风格
- 长期记忆：把对话要点沉淀成本地记忆库
- 主动互动：按设定频率主动发起话题
- 桌面控制台：查看运行状态、日志与对话
- 表情包与知识库管理

## 技术栈

- Node.js（机器人核心）
- Electron（桌面控制台）
- OneBot v11（QQ 协议对接）
- SQLite（语义记忆存储）

## 说明

本项目用于个人学习与研究。请遵守 QQ 平台规则，不要用于群发广告、骚扰或其他违规用途。
