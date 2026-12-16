<div align="center">

# Linehead 线头

**给 vibe 编程用的项目查看器——随时打开，一眼看清项目脉络。**

![MIT License](https://img.shields.io/badge/许可证-MIT-green.svg)
![Node.js 18+](https://img.shields.io/badge/Node.js-%3E%3D18-brightgreen.svg)
![零依赖](https://img.shields.io/badge/依赖-零-blue.svg)
![本地运行](https://img.shields.io/badge/运行-纯本地-orange.svg)

[English](README.md) · [中文](README.zh-CN.md)

**在线阅读：** [使用手册](https://petalwa.github.io/linehead/GUIDE.zh-CN.html) · [User Guide](https://petalwa.github.io/linehead/GUIDE.html) · [在线演示](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot.html) · [Live demo](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot-en.html)

</div>

Vibe 编程做得快，脑子却记不住——做过什么、为什么改、哪条路走通、哪些还没验证。线头边做边把这些记成一个随时能打开的查看器，用图和数据把项目脉络理清楚。一份账本，两面消费：你看页面，AI 读记录。

- **你**打开只读查看器（或双击一个 HTML 快照）看现状；
- **AI** 把它当**备用**：先查它自己的记忆，实在查不到才回来读这份账本，从简报起步、必要时再看单张卡，而不是靠猜。

账本放在 `<你的项目>/.thread/`，只在你本机。不上传任何东西。查看器只绑 `127.0.0.1`，没有写接口。

| **首屏** — 一眼看清现状 | **地图** — 事件与功能画成关系图 |
|---|---|
| ![首屏](examples/community-cafe/preview.png) | ![地图](examples/community-cafe/preview-map.png) |
| **功能树** — 哪些走通、哪些没通 | **流程** — 每条路径，一步步看 |
| ![功能树](examples/community-cafe/preview-features.png) | ![流程](examples/community-cafe/preview-flows.png) |

> 查看器界面可以中英切换（右上角按钮，默认英文）。切换**只影响界面**——你和 AI 写进账本的内容保持原样显示，绝不翻译。

**第一次用线头？** 打开[在线使用手册](https://petalwa.github.io/linehead/GUIDE.zh-CN.html)——写给不写代码的人看（[English](https://petalwa.github.io/linehead/GUIDE.html)）。也可以下载 `GUIDE.zh-CN.html` / `GUIDE.html` 双击离线看。

---

## 目录

| | |
|---|---|
| [为什么需要它](#为什么需要它) | [三分钟上手](#三分钟上手) |
| [用在自己的项目上](#用在自己的项目上) | [查看器](#查看器) |
| [安装 AI 技能](#安装-ai-技能) | [仓库里有什么](#仓库里有什么) |
| [示例项目](#示例项目) | [怎么验证](#怎么验证) |

---

## 用之前先知道

- **账本不进 git**。`.thread/` 只是普通目录，没有本地版本历史。Linehead 只往项目的 `.git/info/exclude` 追加一行，让账本和快照不会被提交或推送带走。
- **不要在项目里跑 `git clean -fdx`**。这条命令连被忽略的文件一起删，会把 `.thread/` 删掉。这是明确接受的取舍：账本是轻量本地记录，不是版本库资产。没有 `undo`——记错了用 `set` 改回，或直接编辑那张卡的 JSON。

## 为什么需要它

Vibe 编程让「做出来」很快，让「记得住」很难。决定会被推翻、实验会被放弃、流程会悄悄断掉。Linehead 把这些边做边记下来：

| 记录 | 记什么 |
|---|---|
| **事件** | 按顺序发生了什么，支持分叉与合并 |
| **决定卡** | 想要什么、选了什么、否了什么、什么条件下会重开 |
| **建议卡** | 还没表态的点子 |
| **流程** | 一步步怎么走，哪步验过、哪步断了 |
| **功能** | 一棵小树，把事件和流程串起来 |

护栏是内置的：否掉建议必须给理由，放弃事项必须给重启条件，任何编号都带标题显示，裸编号不会让人看不懂。

## 三分钟上手

**不用你自己敲命令——把工具交给 AI 就行。**

1. **下载。** 在这个 GitHub 页面点绿色 **Code** 按钮 → **Download ZIP** → 解压，得到一个 `linehead` 文件夹。
2. **交给 AI。** 把整个文件夹交给你的 AI，说一句：「读一下这个文件夹里的说明，把线头装到我的项目里。」AI 会自己找到工具、装好写卡规则，你不用动手。
3. **照常干活。** 跟 AI 说：「用线头记着这个项目。」它会边做边记。想看结果，双击项目里的 `thread-snapshot.html`——不用装服务、不用复制网址。

你的 AI 需要 Node.js 18+（很常见）。什么都不上传——账本只作为 `.thread/` 留在你的项目里。

> 想手动装？命令（`init`、`install`、`brief` 等）见 [`tool/README.md`](tool/README.md)。

`tool/.thread` 是虚构账本，只作自动化测试的夹具，不对外展示。唯一的展示样例是 [`examples/community-cafe/`](examples/community-cafe)——一份人人能懂的示例账本（开一家社区咖啡店），提供中英两版快照：中文版界面和内容全中文，英文版界面和内容（含节点、决定、简报）全英文，各自锁死语言、双击即用。英文翻译来自账本里的 `.thread/i18n.en.json`。在浏览器里看不用起服务、不用构建，双击对应语言的快照即可。

安装前先试试：在浏览器直接打开[在线演示（中文）](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot.html)或 [live demo（英文）](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot-en.html)——九个视图都能点，不用下载。这些在线页面只是手册和示例，你自己的账本永远不会上传。

## 用在自己的项目上

所有命令都支持 `--root <项目目录>`，可在任意目录执行。写入统一走命令行——编号、时间、链接、校验、回滚都由脚本兜住。

```bash
TOOL=/path/to/linehead/tool
PROJECT=/path/to/your/project

# 建账本（可重复执行，不覆盖已有卡片）
node "$TOOL/scripts/thread.mjs" init --root "$PROJECT"

# 记一条事件（JSON 从标准输入读）
echo '{"title":"决定用 SQLite 而不是 Postgres","type":"决定","granularity":"事项","status":"完成"}' \
  | node "$TOOL/scripts/thread.mjs" add node --root "$PROJECT"

# 重算简报 + 刷新快照
node "$TOOL/scripts/thread.mjs" checkpoint --root "$PROJECT"

# 导出单文件 HTML 快照（JS/CSS/账本全内嵌，离线可用）
node "$TOOL/scripts/thread.mjs" export --root "$PROJECT" --out thread-snapshot.html
```

完整命令参考见 [`tool/README.md`](tool/README.md)，包括决定卡、建议卡、流程、功能、`refs`/`impact`、项目清单和 AI 技能安装。

## 查看器

查看器**只读**，只绑 `127.0.0.1`、随机端口。常规用法是快照——根本不用起服务：每次 `checkpoint` 都会刷新它，双击永远是最新状态。想先感受一下？[在线演示](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot.html)在浏览器里跑的就是同一个查看器，不用安装。

确实要看磁盘实时内容时才起服务：

```bash
cd tool/viewer
npm install
npm run build
npm start          # 打印本地地址
```

九个视图：首屏、功能、流程、时间线、分支、地图、卡片、建议库、说明书。改界面后跑 `npm run build:snapshot` 重建单文件模板。

## 安装 AI 技能

AI 技能告诉下一个 AI 对话怎么写、怎么读账本。自带 Claude Code 和 WorkBuddy 两种，各有中英两版（`--lang zh|en`，默认中文）：

```bash
# Claude Code — 项目级（默认）或个人级
node scripts/thread.mjs install --root "<项目>"
node scripts/thread.mjs install --scope user --lang en

# WorkBuddy — 项目级（默认）或个人级
node scripts/thread.mjs install --ai workbuddy --root "<项目>"
node scripts/thread.mjs install --ai workbuddy --scope user --root "<项目>" --lang en
```

技能用 `<THREAD_HOME>`（工具目录占位符）指向工具本体，安装时自动换成真实路径。项目级只影响当前项目，个人级对所有项目生效。注意：写进账本的取值（如 `决定` / `能走通`）两种语言下都保持中文——命令行按这些中文字面值校验，翻了就写不进账本。

## 仓库里有什么

```
.
├── README.md              本文件（英文）
├── README.zh-CN.md        中文版
├── GUIDE.html             使用手册（英文，双击打开）
├── GUIDE.zh-CN.html       使用手册（中文，双击打开）
├── LICENSE                MIT 许可证
├── tool/                  工具本体
│   ├── scripts/           零依赖 Node 命令行（入口 thread.mjs）
│   ├── schema/            六类账本数据的 JSON Schema
│   ├── skill/             AI 技能（Claude Code + WorkBuddy，中英两版）与 stop hook
│   ├── viewer/            只读查看器（React + TypeScript + Vite）
│   ├── tests/             自动化测试
│   ├── .thread/           虚构账本，仅作测试夹具用（不作对外展示样例）
│   └── README.md          完整工具手册（中文）
└── examples/
    └── community-cafe/   一个人人能懂的示例：开一家社区咖啡店，附它的线头账本
        ├── app/、openspec/、配置文件   原项目源码
        ├── .thread/       Linehead 为它记的账本
        ├── thread-snapshot.html     交互快照 · 中文版
        └── thread-snapshot-en.html  交互快照 · 英文版
```

## 示例项目

[`examples/community-cafe`](examples/community-cafe) 是一个人人能懂的示例：开一家社区咖啡店。不需要任何技术背景——选址、否掉坏点子、找到稳定复购，这些事谁都见过。账本里有 22 个节点、7 个决定、按四个业务阶段分层的 20 个功能、15 条流程和 9 张建议——每条流程都挂在对应功能下，故意留了半成品、未验证和一处断了；还有三条放弃的支线（手冲太慢、自烘焙太折腾、外卖抽成太高）和被拒的建议。这正是线头要帮你理清的东西，而且全用大白话讲。

> 这份示例账本和展示页为 Linehead 原创，依 MIT 授权使用。

## 怎么验证

查看器测试需要先构建前端（`dist/`，故意不提交）。跑测试前先构建一次：

```bash
cd tool/viewer
npm install
npm run build
cd ..

node --test tests/*.test.mjs    # 48 tests
node tests/t4.mjs               # 6 checks
```

纯命令行测试（`t1`、`t2`、`t5`）和 `t4` 不需要构建，clone 后直接能过。`tool/.thread/` 样例账本已提交，所以 clone 后 `validate`、`brief` 和命令行测试都能立刻跑。

## 字体与品牌

界面和 "Linehead" 字样**只用系统字体**（字样用 Georgia / Times New Roman，其余用平台原生界面字体）。不打包任何字体文件、不往快照里嵌字体——查看器只引用读者电脑上已有的字体名。这是网页通用的 `font-family` 做法，不分发任何字体。毛线球商标是原创 SVG 路径。

因此把界面截图发到社交平台不涉及字体分发，可放心使用；若要用 Canva、稿定等在线工具**另做封面图**，那里的字体要认准「可商用」标注——那是设计平台的字体授权，与本项目无关。

## 许可证

MIT — 见 [LICENSE](LICENSE)。
