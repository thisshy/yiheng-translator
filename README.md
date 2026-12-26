<p align="center">
  <picture>
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/workbench-compact-dark.png">
    <source media="(max-width: 600px)" srcset="docs/images/workbench-compact.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/workbench-dark.png">
    <img width="100%" src="docs/images/workbench.png" alt="译衡 Yiheng Translator 工作台。双中子星引力波示例的中英文段落同步高亮，啁啾质量公式在两栏中排版显示。">
  </picture>
</p>

<p align="center">
  <a href="#安装译衡"><strong>安装</strong></a> &nbsp;·&nbsp; <a href="#网页对照">网页对照</a> &nbsp;·&nbsp; <a href="#论文精读">论文精读</a> &nbsp;·&nbsp; <a href="#图片与文件">图片与文件</a> &nbsp;·&nbsp; <a href="#进阶设置">设置</a>
</p>

**译衡（Yiheng Translator）** 是一款开源双语翻译扩展。浏览网页时，译文紧跟在每段原文下方。遇到值得细读的段落，选中文字，右键选择「打开翻译工作台」，就能对照原文核对术语和公式。

## 网页对照

按 <kbd>Alt</kbd> + <kbd>A</kbd> 翻译当前网页。把鼠标移到页面边缘的「译」上，就能切换原文、双语和仅译文。下图用一篇天文短文演示「学术阅读」模式。

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: no-preference)" srcset="docs/images/web-reading.png">
    <img width="100%" src="docs/images/web-dual.png" alt="网页翻译示例。英文短文 Listening to the universe 的每段下方都有中文译文，右侧菜单可以切换原文、双语和仅译文。">
  </picture>
</p>

- **只翻译正文**　按 <kbd>Alt</kbd> + <kbd>M</kbd> 翻译文章主体。鼠标停在段落上，原文与译文会一起高亮，还可以复制、朗读或重新翻译这一段。若服务支持助手，还能使用「解释这段」。
- **只查一个词**　选中文字后点击「译」。可以把划词卡片固定在页面上，核对词义后将词对存入术语表。按 <kbd>Esc</kbd> 关闭卡片。
- **切换阅读样式**　可以选择沉浸、学术或极简阅读。译衡会记住各网站的偏好，切换样式无需重新翻译。点击「恢复默认」可清除本站偏好。

<details>
<summary>查看网页快捷键和划词设置</summary>

| 快捷键 | 操作 |
| --- | --- |
| `Alt+A` | 开关网页翻译 |
| `Alt+W` | 开关整页翻译 |
| `Alt+M` | 开关正文翻译 |
| `Alt+T` | 在双语和仅译文之间切换 |

在 `chrome://extensions/shortcuts` 中可以修改快捷键或为其他命令分配按键。

在「设置 → 输入框 / 划词 / 悬停」中，可以调整输入框翻译和划词触发方式。开启词典且服务支持助手时，查词会把选中的单词和同一文本节点内的当前句片段发给所选服务，前后各取最多 150 个字符。关闭词典后按普通选区翻译。

</details>

## 论文精读

点击扩展图标，在空白工作台选择「**试读论文示例**」，无需配置翻译服务就能看到首图中的效果。把鼠标移到 *chirp mass* 所在的段落，两栏会同步高亮。点击这个词，还能查看「啁啾质量」在文中的含义。

<details>
<summary>查看完整工作台与术语卡片</summary>

![深色工作台中打开的啁啾质量术语卡片，可复制或收藏词对](docs/images/terms.png)

</details>

### 从 PDF 复制一段论文

1. **整理断行**　把文字粘贴到原文栏，点击「整理断行」合并段内换行。段落之间保留空行，继续编辑前可点击「撤销整理」。
2. **翻译并对照**　按 <kbd>Ctrl</kbd> + <kbd>Enter</kbd>，macOS 使用 <kbd>⌘</kbd> + <kbd>Enter</kbd>。开启「段落对照」后，点击任意一栏的段落，另一栏会定位到对应内容。宽窗口左右排列，窄窗口上下排列。
3. **核对术语**　选中译文里的词或短语，点击「备选译法」。可以只替换这一次，也可以把确认好的词对加入术语表。
4. **复制公式和译文**　把鼠标移到独立公式上，点击「LaTeX」复制源码。「复制译文」也会保留公式源码。展开旁边的菜单，选择「复制双语」可按段复制原文和译文。

<details>
<summary>选区对照、长文续译与阅读偏好</summary>

- 翻译自己的文本后，选中一段原文或译文，工作台会尝试定位另一栏的对应内容。匹配成功后，可从复制菜单中选择「复制对应原文」或「复制对应译文」。
- 翻译服务暂时繁忙时，工作台会自动重试。原文和翻译设置保持不变时，可点击「继续翻译」从未完成的段落接着翻译。
- 点击「专注阅读」收起工具栏，按 `Esc` 退出。可以调整字号，选择豆沙绿、暖灰纸、深色等底色，或自选颜色。两栏的朗读语速可分别调整。点击两栏之间的互换按钮，可把译文带回原文栏。
- 翻译历史保存在本机，可以按原文或译文搜索，也可以只看收藏。同一浏览器窗口再次点击扩展图标，会切回已打开的工作台。

</details>

## 图片与文件

| 内容 | 从工作台打开 | 可以做什么 |
| --- | --- | --- |
| 图片 | 图片 → 粘贴图片、截取网页或选择图片 | 识别原文并翻译，可补充翻译要求。目前需要 ChatGPT 账号（OAuth） |
| PDF | 更多工具 → 翻译本地 PDF | 在阅读器中对照阅读，导出双语 PDF。阅读器也支持在线 PDF |
| 字幕 | 更多工具 → 翻译字幕文件 | 导入 SRT、WebVTT 或 ASS/SSA，导出双语字幕或仅译文字幕 |

部分视频站点的在线字幕翻译仍处于实验阶段。

## 安装译衡

### 在 Chrome 中加载

先安装 Git、Node.js 和 pnpm，再在终端运行以下命令。

```bash
git clone https://github.com/thisshy/yiheng-translator.git
cd yiheng-translator
pnpm install
pnpm build
```

1. 在地址栏打开 `chrome://extensions/`，开启右上角的「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择项目中刚生成的 **`dist/`** 目录。
3. 点击工具栏的译衡图标，选择「试读论文示例」体验双语阅读。

### 第一次翻译

在工作台打开「设置 → 全部设置 → 翻译服务」。使用默认服务时，点击「登录 ChatGPT」完成授权。也可以为文本和网页分别选择其他服务。待译内容会发送给你选择的服务。

- **翻译文本**　在工作台右上角的设置中选择服务，在译文栏选择目标语言。
- **翻译网页**　打开要阅读的网页，点击扩展图标，切换到「网页翻译」选择服务和目标语言。

## 进阶设置

<details>
<summary><strong>站点规则</strong>　自动翻译正文，跳过广告和代码</summary>

在设置页的「站点规则」中填写 JSON 数组。以下规则在访问 `example.com` 时自动翻译 `article` 中的内容。

```json
[
  {
    "id": "example-article",
    "matches": ["*://*.example.com/*"],
    "selectors": ["article"],
    "additionalExcludeSelectors": [".advertisement", "pre", "code"],
    "autoTranslate": true
  }
]
```

`matches` 接受 URL 匹配模式，`excludeMatches` 可排除特定 URL。`selectors` 限定翻译范围，`service`、`translationMode` 和 `theme` 可覆盖全局设置。「从不翻译的网站」优先于站点的自动翻译规则。

</details>

<details>
<summary><strong>术语同步</strong>　在多台电脑上共用 Google Drive 术语表</summary>

1. 在 Google Cloud 项目中启用 Google Drive API，为实际安装的扩展 ID 创建 Chrome 扩展类型的 OAuth 客户端。
2. 在仓库根目录的 `.env.local` 中设置 `YIHENG_GOOGLE_DRIVE_CLIENT_ID`，值为上一步的客户端 ID。重新运行 `pnpm build`，在扩展管理页重新加载译衡。
3. 在各台电脑的「设置 → 术语表」中点击「连接 Google Drive」，使用同一个 Google 账号授权。

首次连接会合并本机和云端已有术语，并导入旧版应用目录中的词条。同步后可从设置页的 Drive 链接，或从「我的云端硬盘 → 译衡术语同步」打开 `译衡术语表.csv`。

</details>

<details>
<summary><strong>开发与测试</strong>　检查代码、运行测试和构建其他版本</summary>

安装依赖后，在仓库根目录运行以下命令。

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

修改源码并重新构建后，在 Chrome 扩展管理页重新加载。端到端测试需要先运行 `pnpm exec playwright install chromium`，再运行 `pnpm e2e`。

Firefox 和用户脚本的构建命令分别为 `pnpm build:firefox` 和 `pnpm build:userscript`，请在支持 Bash 的环境中运行。

</details>

---

[MIT 许可证](LICENSE)　·　[反馈问题](https://github.com/thisshy/yiheng-translator/issues)
