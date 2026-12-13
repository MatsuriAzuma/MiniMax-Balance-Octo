# 素材说明

本仓库**包含**桌宠形象与音效，克隆下来即可开箱使用。素材的授权与代码分开：代码走 MIT，素材走 CC BY-NC-SA 4.0（见 [assets/LICENSE](../assets/LICENSE)）。

## 1. 桌宠形象（必需）

放到 `assets/art/`，四张 PNG，**512×512**、透明背景，角色位置在四帧之间保持完全一致，只有气泡部分逐级增加：

<table align="center">
<tr>
<th width="200" align="center">文件</th>
<th width="680" align="center">内容</th>
</tr>
<tr>
<td align="center"><code>1.png</code></td>
<td align="center">只有角色，没有气泡</td>
</tr>
<tr>
<td align="center"><code>2.png</code></td>
<td align="center">角色 + 一个思考小点</td>
</tr>
<tr>
<td align="center"><code>3.png</code></td>
<td align="center">角色 + 两个思考小点</td>
</tr>
<tr>
<td align="center"><code>4.png</code></td>
<td align="center">角色 + 完整思考泡（文字显示在气泡内）</td>
</tr>
</table>

仓库已内置这四帧；如果你想换成自己的形象，直接替换同名文件即可。文件缺失时桌宠不可见，但 Agent 工具与设置面板仍然可用。

<table align="center">
<tr>
<th width="200" align="center">项</th>
<th width="680" align="center">内容</th>
</tr>
<tr>
<td align="center">形象设定</td>
<td align="center">bilibili <strong>@ZipZipPipe</strong></td>
</tr>
<tr>
<td align="center">形象底图</td>
<td align="center">bilibili <strong>@Y悠嗖O</strong></td>
</tr>
<tr>
<td align="center">形象生成</td>
<td align="center"><strong>AI 生成</strong>（基于上述设定与底图）</td>
</tr>
<tr>
<td align="center">授权</td>
<td align="center">CC BY-NC-SA 4.0（署名 · 非商用 · 相同方式共享）</td>
</tr>
<tr>
<td align="center">权利归属</td>
<td align="center">角色设定与底图归原作者；异议时移除</td>
</tr>
</table>

### 皮肤包（可选）

除了内置形象，还可以放多套皮肤让用户在设置里切换。每套皮肤一个子文件夹：

```
assets/packs/<名字>/1.png
assets/packs/<名字>/2.png
assets/packs/<名字>/3.png
assets/packs/<名字>/4.png
```

规格与第 1 节相同：512×512、透明背景、四帧角色位置一致，只有气泡逐级增加。放好后重启 DSH 或刷新页面，在「皮肤」里点重新扫描就能选中。缺少任意一帧的文件夹不会出现在列表里。

## 2. 音效（可选）

放到 `assets/sfx/`：

<table align="center">
<tr>
<th width="200" align="center">文件</th>
<th width="680" align="center">用途</th>
</tr>
<tr>
<td align="center"><code>press.wav</code></td>
<td align="center">按下桌宠时的音效</td>
</tr>
<tr>
<td align="center"><code>release.wav</code></td>
<td align="center">松开时的音效</td>
</tr>
</table>

仓库已内置这两个音效；也可以在设置面板里为它们分别选择本地音频文件，或清空以退回内置的合成音。

<table align="center">
<tr>
<th width="200" align="center">项</th>
<th width="680" align="center">内容</th>
</tr>
<tr>
<td align="center">来源</td>
<td align="center">项目作者通过 <strong>AI 生成</strong></td>
</tr>
<tr>
<td align="center">授权</td>
<td align="center">CC BY-NC-SA 4.0</td>
</tr>
</table>

## 3. 替换方式

按第 1、2 节的规格准备文件，覆盖 `assets/art/` 或 `assets/sfx/` 下的同名文件，重启 DSH 或刷新页面生效。

## 4. 缺失时的表现

缺少四帧图时桌宠不可见，Agent 工具与设置面板仍可用；缺少音效时自动退回内置合成音。

## 5. 许可证

<table align="center">
<tr>
<th width="220" align="center">范围</th>
<th width="140" align="center">条款</th>
<th width="520" align="center">要求</th>
</tr>
<tr>
<td align="center">代码与文档</td>
<td align="center">MIT</td>
<td align="center">保留版权声明</td>
</tr>
<tr>
<td align="center">形象与音效</td>
<td align="center">CC BY-NC-SA 4.0</td>
<td align="center">署名 · 非商业 · 相同方式共享</td>
</tr>
</table>

详见 [NOTICE.md](../NOTICE.md) 与 [assets/LICENSE](../assets/LICENSE)。
