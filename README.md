# 余额章鱼啵啵

DSH（DeepSeek Harness）的 MiniMax 余额桌宠：一个 Agent 工具 + 一个住在界面角落的思考泡宠物。

仓库：<https://github.com/MatsuriAzuma/MiniMax-Balance-Octo>

捏一下啵啵，气泡里就会冒出当前钱包余额；每轮对话结束，它还会把这一轮花了多少钱报给你。

![余额章鱼啵啵](./docs/poster.jpg)

> 仓库自带形象与音效，克隆下来即可使用。素材授权为 CC BY-NC-SA 4.0，细则与替换方式见 [docs/RESOURCES.md](./docs/RESOURCES.md) 与 [NOTICE.md](./NOTICE.md)。

## ✨ 功能

<table align="center">
<tr>
<th width="160" align="center">功能</th>
<th width="720" align="center">说明</th>
</tr>
<tr>
<td align="center">💬 余额气泡</td>
<td align="center">点击桌宠，思考泡逐级展开并显示余额</td>
</tr>
<tr>
<td align="center">🧾 本轮花费</td>
<td align="center">每轮对话结束自动结算 token 与金额，替换气泡内容</td>
</tr>
<tr>
<td align="center">📅 今日消耗</td>
<td align="center">按天累计 MiniMax 模型的轮次与花费，跨天归零</td>
</tr>
<tr>
<td align="center">🧽 按压手感</td>
<td align="center">按下纵向压扁、松开回弹，音效与按住时长同步</td>
</tr>
<tr>
<td align="center">📌 收纳到侧边</td>
<td align="center">贴边收起为 26px 提示条，悬停滑出、移开收回</td>
</tr>
<tr>
<td align="center">🫧 毛玻璃面板</td>
<td align="center">设置面板 0–100% 磨砂可调，0 为全透</td>
</tr>
<tr>
<td align="center">🧲 吸附与镜像</td>
<td align="center">靠近边缘自动吸附；左半区整体镜像，气泡朝屏幕中间</td>
</tr>
<tr>
<td align="center">🛠️ Agent 工具</td>
<td align="center">对话中可直接调用 <code>minimax_balance</code></td>
</tr>
<tr>
<td align="center">🖱️ 右键菜单</td>
<td align="center">右键桌宠开关设置面板，可在「交互」里关闭</td>
</tr>
<tr>
<td align="center">🎡 滚轮调节</td>
<td align="center">在桌宠上滚动直接改大小，可在「交互」里关闭</td>
</tr>
<tr>
<td align="center">🚀 拖动惯性</td>
<td align="center">甩出去会滑行一段再停下，可在「交互」里关闭</td>
</tr>
<tr>
<td align="center">🎨 皮肤包</td>
<td align="center">往 <code>assets/packs/&lt;名字&gt;/</code> 放四帧 PNG，设置里切换</td>
</tr>
</table>

## 📦 安装

**方式一：下载 Release（推荐）**

1. 到 [Releases](https://github.com/MatsuriAzuma/MiniMax-Balance-Octo/releases) 下载 `MiniMax-Balance-Octo-v0.11.0.zip`
2. 解压，得到一个 `MiniMax-Balance-Octo/` 文件夹（里面有 `package.json`）
3. 在 DSH 插件管理里选择「安装本地目录」，指向这个文件夹
4. 在 DSH 凭据中保存 MiniMax 按量付费 API Key（默认名 `MINIMAX_CN_API_KEY`）
5. 重启 DSH 或刷新页面，桌宠出现在界面角落

**方式二：从源码安装**

```bash
git clone https://github.com/MatsuriAzuma/MiniMax-Balance-Octo.git
```

然后在插件管理里安装该目录，后续步骤同上。

> Release 包已包含形象与音效，解压即可用；从源码 clone 也一样完整。
>
> Key 只在 Host 侧用于请求余额接口，不会进入浏览器，也不会写入插件配置。

## ⚙️ 配置

插件行配置（`cordis.patch.yml` 或插件设置）：

<table align="center">
<tr>
<th width="150" align="center">字段</th>
<th width="120" align="center">默认</th>
<th width="610" align="center">说明</th>
</tr>
<tr>
<td align="center"><code>credential</code></td>
<td align="center"><code>MINIMAX_CN_API_KEY</code></td>
<td align="center">DSH 凭据名</td>
</tr>
<tr>
<td align="center"><code>region</code></td>
<td align="center"><code>auto</code></td>
<td align="center"><code>auto</code> / <code>cn</code> / <code>global</code></td>
</tr>
<tr>
<td align="center"><code>cacheSeconds</code></td>
<td align="center"><code>60</code></td>
<td align="center">余额缓存秒数</td>
</tr>
<tr>
<td align="center"><code>alertBelow</code></td>
<td align="center"><code>10</code></td>
<td align="center">低于该余额时，Agent 工具输出末尾附提醒</td>
</tr>
<tr>
<td align="center"><code>prices</code></td>
<td align="center">内置 M4 / deepseek-flash</td>
<td align="center">按百万 token 的单价表，键为模型名子串，可按需覆盖</td>
</tr>
</table>

桌面端设置（面板内调整，存 localStorage）：

<table align="center">
<tr>
<th width="150" align="center">项目</th>
<th width="120" align="center">默认</th>
<th width="610" align="center">说明</th>
</tr>
<tr>
<td align="center">吸附距离</td>
<td align="center">100px</td>
<td align="center">离边缘多近会吸附，0 为关闭</td>
</tr>
<tr>
<td align="center">桌宠大小</td>
<td align="center">250px</td>
<td align="center">160–420</td>
</tr>
<tr>
<td align="center">毛玻璃</td>
<td align="center">100%</td>
<td align="center">设置面板的磨砂程度</td>
</tr>
<tr>
<td align="center">气泡停留</td>
<td align="center">5s</td>
<td align="center">气泡自动收回时间</td>
</tr>
<tr>
<td align="center">收纳到侧边</td>
<td align="center">关</td>
<td align="center">贴边收起模式</td>
</tr>
<tr>
<td align="center">点击音效</td>
<td align="center">开</td>
<td align="center">按下/松开双音效总开关</td>
</tr>
<tr>
<td align="center">右键打开菜单</td>
<td align="center">开</td>
<td align="center">右键桌宠弹出设置面板</td>
</tr>
<tr>
<td align="center">滚轮调大小</td>
<td align="center">开</td>
<td align="center">在桌宠上滚动改尺寸</td>
</tr>
<tr>
<td align="center">拖动惯性</td>
<td align="center">开</td>
<td align="center">松手后带阻尼滑行一段</td>
</tr>
<tr>
<td align="center">皮肤</td>
<td align="center">内置</td>
<td align="center">从 <code>assets/packs/</code> 里发现的皮肤包</td>
</tr>
</table>

## 🔌 数据来源

<table align="center">
<tr>
<th width="160" align="center">项</th>
<th width="720" align="center">说明</th>
</tr>
<tr>
<td align="center">国内站接口</td>
<td align="center"><code>GET https://api.minimaxi.com/account/query_balance</code></td>
</tr>
<tr>
<td align="center">国际站接口</td>
<td align="center"><code>GET https://api.minimax.io/account/query_balance</code></td>
</tr>
<tr>
<td align="center">覆盖范围</td>
<td align="center">仅按量付费钱包，不含资源包与 Token Plan 额度</td>
</tr>
<tr>
<td align="center">今日消耗</td>
<td align="center">本地会话日志统计，只计 MiniMax 模型</td>
</tr>
</table>

## 📁 目录

<table align="center">
<tr>
<th width="160" align="center">路径</th>
<th width="720" align="center">作用</th>
</tr>
<tr>
<td align="center"><code>src/client.js</code></td>
<td align="center">桌宠前端，零依赖</td>
</tr>
<tr>
<td align="center"><code>src/index.js</code></td>
<td align="center">Host：Agent 工具、状态路由、素材路由</td>
</tr>
<tr>
<td align="center"><code>assets/art/</code></td>
<td align="center">桌宠四帧（1–4.png）</td>
</tr>
<tr>
<td align="center"><code>assets/sfx/</code></td>
<td align="center">按下 / 松开音效</td>
</tr>
<tr>
<td align="center"><code>assets/packs/</code></td>
<td align="center">自定义皮肤包，每套一个子文件夹</td>
</tr>
<tr>
<td align="center"><code>assets/LICENSE</code></td>
<td align="center">素材授权（CC BY-NC-SA 4.0）</td>
</tr>
<tr>
<td align="center"><code>docs/RESOURCES.md</code></td>
<td align="center">素材规格、署名、替换方式</td>
</tr>
<tr>
<td align="center"><code>docs/poster.jpg</code></td>
<td align="center">README 海报</td>
</tr>
<tr>
<td align="center"><code>locale/</code></td>
<td align="center">插件页文案（中/英）</td>
</tr>
<tr>
<td align="center"><code>cordis.patch.yml</code></td>
<td align="center">插件行配置</td>
</tr>
<tr>
<td align="center"><code>NOTICE.md</code></td>
<td align="center">授权说明</td>
</tr>
<tr>
<td align="center"><code>LICENSE</code></td>
<td align="center">代码授权（MIT）</td>
</tr>
</table>

## 📄 许可证

分两层，完整说明见 [NOTICE.md](./NOTICE.md)：

<table align="center">
<tr>
<th width="160" align="center">范围</th>
<th width="720" align="center">条款</th>
</tr>
<tr>
<td align="center">代码与文档（<code>src/</code>、<code>*.yml</code>、<code>*.json</code>、<code>*.md</code>）</td>
<td align="center"><a href="./LICENSE">MIT</a></td>
</tr>
<tr>
<td align="center">素材（<code>assets/</code> 下的图片与音频）</td>
<td align="center"><a href="./assets/LICENSE">CC BY-NC-SA 4.0</a></td>
</tr>
</table>

素材可用于非商业用途，再分发或修改时须**署名并以相同协议共享**；商用需另行获得许可。替换为自己的素材同样允许。

## 🔗 参考插件

- **余额小鲸鱼**（`dsh-whale-widget`）——DSH 右下角的 DeepSeek 余额小鲸鱼挂件，作者 MeteorNOX。本项目在桌宠形态、气泡交互与余额展示方式上参考了它；代码与素材均为独立实现，未复用其代码。
  - 仓库：https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget
  - npm：https://www.npmjs.com/package/dsh-whale-widget
