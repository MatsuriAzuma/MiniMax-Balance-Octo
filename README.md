# 余额章鱼啵啵

DSH（DeepSeek Harness）的 MiniMax 余额桌宠：一个 Agent 工具 + 一个住在界面角落的思考泡宠物。

仓库：<https://github.com/MatsuriAzuma/MiniMax-Balance-Octo>

捏一下啵啵，气泡里就会冒出当前钱包余额；每轮对话结束，它还会把这一轮花了多少钱报给你。

![余额章鱼啵啵](./docs/poster.jpg)

> 仓库自带形象与音效，克隆下来即可使用。素材授权为 CC BY-NC-SA 4.0，细则与替换方式见 [docs/RESOURCES.md](./docs/RESOURCES.md) 与 [NOTICE.md](./NOTICE.md)。

## ✨ 功能

| 功能 | 说明 |
|---|---|
| 💬 余额气泡 | 点击桌宠，思考泡逐级展开并显示余额 |
| 🧾 本轮花费 | 每轮对话结束自动结算 token 与金额，替换气泡内容 |
| 📅 今日消耗 | 按天累计 MiniMax 模型的轮次与花费，跨天归零 |
| 🧽 按压手感 | 按下纵向压扁、松开回弹，音效与按住时长同步 |
| 📌 收纳到侧边 | 贴边收起为 26px 提示条，悬停滑出、移开收回 |
| 🫧 毛玻璃面板 | 设置面板 0–100% 磨砂可调，0 为全透 |
| 🧲 吸附与镜像 | 靠近边缘自动吸附；左半区整体镜像，气泡朝屏幕中间 |
| 🛠️ Agent 工具 | 对话中可直接调用 `minimax_balance` |

## 📦 安装

1. 在插件管理里以本地目录方式安装本仓库
2. 在 DSH 凭据中保存 MiniMax 按量付费 API Key（默认名 `MINIMAX_CN_API_KEY`）
3. 重启或刷新页面，桌宠出现在界面角落

> Key 只在 Host 侧用于请求余额接口，不会进入浏览器，也不会写入插件配置。

## ⚙️ 配置

插件行配置（`cordis.patch.yml` 或插件设置）：

| 字段 | 默认 | 说明 |
|---|---|---|
| `credential` | `MINIMAX_CN_API_KEY` | DSH 凭据名 |
| `region` | `auto` | `auto` / `cn` / `global` |
| `cacheSeconds` | `60` | 余额缓存秒数 |
| `alertBelow` | `10` | 低于该余额时气泡附提醒 |

桌面端设置（面板内调整，存 localStorage）：

| 项目 | 默认 | 说明 |
|---|---|---|
| 吸附距离 | 100px | 离边缘多近会吸附，0 为关闭 |
| 桌宠大小 | 250px | 160–420 |
| 毛玻璃 | 100% | 设置面板的磨砂程度 |
| 气泡停留 | 5s | 气泡自动收回时间 |
| 收纳到侧边 | 关 | 贴边收起模式 |
| 点击音效 | 开 | 按下/松开双音效总开关 |

## 🔌 数据来源

| 项 | 说明 |
|---|---|
| 国内站接口 | `GET https://api.minimaxi.com/account/query_balance` |
| 国际站接口 | `GET https://api.minimax.io/account/query_balance` |
| 覆盖范围 | 仅按量付费钱包，不含资源包与 Token Plan 额度 |
| 今日消耗 | 本地会话日志统计，只计 MiniMax 模型 |

## 📁 目录

| 路径 | 作用 |
|---|---|
| `src/client.js` | 桌宠前端，零依赖 |
| `src/index.js` | Host：Agent 工具、状态路由、素材路由 |
| `assets/art/` | 桌宠四帧（1–4.png） |
| `assets/sfx/` | 按下 / 松开音效 |
| `assets/LICENSE` | 素材授权（CC BY-NC-SA 4.0） |
| `docs/RESOURCES.md` | 素材规格、署名、替换方式 |
| `docs/poster.jpg` | README 海报 |
| `locale/` | 插件页文案（中/英） |
| `cordis.patch.yml` | 插件行配置 |
| `NOTICE.md` | 授权说明 |
| `LICENSE` | 代码授权（MIT） |

## 📄 许可证

分两层，完整说明见 [NOTICE.md](./NOTICE.md)：

| 范围 | 条款 |
|---|---|
| 代码与文档（`src/`、`*.yml`、`*.json`、`*.md`） | [MIT](./LICENSE) |
| 素材（`assets/` 下的图片与音频） | [CC BY-NC-SA 4.0](./assets/LICENSE) |

素材可用于非商业用途，再分发或修改时须**署名并以相同协议共享**；商用需另行获得许可。替换为自己的素材同样允许。

