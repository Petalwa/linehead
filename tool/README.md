# 线头 · 交付说明

给「vibe 编程、不用 IDE 的人」用的项目工具，有两面：人打开本地只读查看器看现状；下一个 AI 会话读同一份账本做可信回顾，不用通读全文。AI 把项目现状写进 `.thread/`，两面读的是同一份账本。

查看器界面为英文，品牌名 **Linehead**（line + head，非拼音）；账本里你自己写的内容（节点标题、决定、功能名等）保持原样不翻译，状态/类型等固定状态在界面上显示成英文。

## 目录

```
schema/              节点、决定卡、建议卡、流程、功能、config 的 JSON Schema
scripts/thread.mjs   install / init / add / set / checkpoint / export / validate / brief / refs / impact / commit（零依赖）
scripts/lib/         ledger.mjs（读写校验账本）· brief.mjs（生成简报）· refs.mjs（反查与影响）· json-schema.mjs（Schema 校验器）
.thread/             虚构账本「随手记」，仅作测试夹具（不作对外展示样例；对外样例见 examples/nuxt-todo）
skill/SKILL.md       Claude Code skill：写入、读回、建议状态、场景图规则
skill/hooks/         Stop hook：本轮改了项目但没写卡时提醒一次
skill/settings.example.json
viewer/              React + TypeScript + Vite 只读查看器
tests/               自动化测试
T4-验收报告.md       验收结论（含未实测项）
```

## 怎么跑

在项目根目录（`.thread/` 的上一级）执行：

```bash
node scripts/thread.mjs init       # 建目录、写 config、幂等追加外层 exclude（不建 git）
node scripts/thread.mjs validate   # 校验整个账本
node scripts/thread.mjs brief      # 重算 .thread/brief.md（≤30 行）
```

写入统一走命令，脚本负责编号、时间、校验、挂链接：

```bash
# 节点 / 决定卡 / 建议卡 / 流程 / 功能（JSON 从标准输入读）
echo '{"title":"…","type":"实验","granularity":"事项","status":"完成","files":["a.js"]}' \
  | node scripts/thread.mjs add node

# 改状态（拒绝必须给理由，放弃必须给重启条件）
node scripts/thread.mjs set suggestion S-04 --status 已拒绝 --reason "不符合当前焦点"
node scripts/thread.mjs set node 17 --status 放弃 --restart "等条件成熟"

# 功能：可挂父子（最多两层），来源指向发布/里程碑事件
echo '{"name":"记一笔","parentId":"FT-01","sinceNode":5}' \
  | node scripts/thread.mjs add feature
node scripts/thread.mjs set node 12 --features FT-02      # 事件挂到功能上
node scripts/thread.mjs flow F-01 --feature FT-02          # 流程挂到功能上
node scripts/thread.mjs set project --pitch "一句话说明项目是什么"

# 流程只改一步，不重写整条
node scripts/thread.mjs flow F-01 --step 2 --status 能走通 --as-of 16
node scripts/thread.mjs flow F-01 --add-step "导出本月账单" --status 未验证 --as-of 18

# 查牵连：谁直接引用了它 / 它牵涉到哪些卡片和文件
node scripts/thread.mjs refs FT-02
node scripts/thread.mjs impact #18 --depth 2

# 校验 + 重算简报 + 刷新项目根快照（账本不存历史）
node scripts/thread.mjs checkpoint

# 导出给别人看：单个 HTML，双击就能开
node scripts/thread.mjs export --out thread-snapshot.html
```

所有命令都支持 `--root <项目目录>`。`init` 可重复执行：不覆盖已有卡片和配置，不重复追加 exclude。账本不建内置 git、不存历史；`commit` / `undo` 命令保留仅为兼容旧调用，会明确告知无法操作，记错直接用 `set` 改回。

样例账本就在当前目录，可以直接：

```bash
node scripts/thread.mjs validate   # ✓ 18 个节点（含 2 个分支）、5 张决定卡、6 张建议卡、2 条流程、5 个功能
```

## 怎么看

```bash
cd viewer
npm install
npm run build
npm start                          # 只绑 127.0.0.1，随机端口，启动后打印地址
```

打开打印出来的 `http://127.0.0.1:<端口>`。刷新页面即可看到 `.thread/` 的最新内容。服务只读：没有写接口，`POST` 等请求返回 405。

开发模式：另开一个终端 `node viewer/server.mjs --port 8787`，再在 `viewer/` 里 `npm run dev`。

## 多个项目

`init` 会把项目自动登记到 `~/.xiantou/projects.json`（可用 `THREAD_REGISTRY` 环境变量改位置）。查看器右上角的「项目」下拉列出所有登记过的项目，选中的项目记在浏览器本地，下次打开还是它。

服务只允许访问两种项目：启动时 `--root` 指定的那个，和登记表里的项目；其他路径返回 403。项目目录被删掉时下拉里显示「没有账本」，不会让页面崩。

项目列表也能带走：

```bash
node scripts/thread.mjs projects                    # 列出已登记项目（✓ 有账本 / × 目录不在）
node scripts/thread.mjs projects --export backup.json
node scripts/thread.mjs projects --import backup.json   # 合并且去重，不删已有项目
```

换机器或重装时把 `backup.json` 带过去导入。注意里面存的是绝对路径，项目目录位置要一致。

## 怎么看现状

**最简单**：每次 `checkpoint` 会自动把最新账本写成项目根的两份快照——`thread-snapshot.html`（中文版）和 `thread-snapshot-en.html`（英文版）。双击对应语言那份就能看现状，可点、可切页、可下钻，**不用跑服务、不用复制地址**。两份都自动加进外层 `.git/info/exclude`，不会随项目提交。想手动重导用 `node scripts/thread.mjs export --root "<项目根>"`。

**两份快照各自锁死语言**：中文版界面和内容全中文，英文版界面和内容全英文（节点标题、决定、建议、流程、简报、图都翻好），双击哪份就是哪一版，没有切换按钮。英文翻译来自账本里的可选文件 `.thread/i18n.en.json`——AI 写卡时顺手写一份即可；没有这份文件时只导出中文版，绝不出现英文界面配中文内容的情况。在线查看器（跑服务那种）仍可在顶栏切中英，只切界面不切内容。

快照是自包含 HTML（约 460KB）：JS、CSS、账本数据全在里面，发给别人也能看。它只是导出那一刻的数据——不过因为每次写完卡都会重新导出，你双击的永远是最新那份。

只有确实要实时看磁盘上刚改的东西时才启动查看器服务：`node viewer/server.mjs --root "<项目根>"`（只绑 127.0.0.1，打印地址）。平时不必。

模板来自 `viewer/dist-snapshot/index.html`。改了界面后重新生成一次：`cd viewer && npm install && npm run build:snapshot`。

## 怎么装 skill 和 hook（Claude Code）

```bash
node scripts/thread.mjs install --root "<项目根>"   # 项目级（默认）
node scripts/thread.mjs install --scope user        # 个人级
```

一条命令搞定：skill 写进 `.claude/skills/thread-ledger/`，里面的 `<THREAD_HOME>` 换成真实路径；hook 写进 `.claude/hooks/`；Stop hook 合并进 `.claude/settings.json`，不改已有配置，重复执行不会加第二份。

hook 只做检查：同一会话里改过项目文件、之后没写卡片，最多提醒 2 次；不生成总结，不写卡。

### WorkBuddy（试用包走这条）

```bash
node scripts/thread.mjs install --ai workbuddy --root "<项目根>"          # 项目级（默认，只当前项目生效）
node scripts/thread.mjs install --ai workbuddy --scope user --root "<项目根>"  # 用户级（所有项目共用）
```

默认装**项目级** `<项目根>/.workbuddy/skills/thread-ledger/`——只在当前项目生效、别的项目不挂；只有明确加 `--scope user` 才装用户级 `~/.workbuddy/skills/thread-ledger/`。含 `SKILL.md`（WorkBuddy 版规则，frontmatter 带 `agent_created: true`）和 `references/thread-rules.md`（完整规则手册）；`<THREAD_HOME>`（工具目录占位符）自动替换成真实路径。项目级安装会往外层 `.git/info/exclude` 追加一行忽略技能目录（不改项目文件）。**不装 Stop hook**：WorkBuddy 桌面技能没有可靠的会话结束事件，收尾写卡由技能里的硬规则保证。测试隔离可用 `THREAD_WORKBUDDY_HOME` 指定用户级安装目录。

英文用户用 `--lang en` 装英文规则（默认中文）：`node scripts/thread.mjs install --lang en --root "<项目根>"`（WorkBuddy 版再加 `--ai workbuddy`）。写进账本的取值（如 `决定` / `能走通`）两种语言下都保持中文，命令行按这些中文字面值校验。

## 怎么验证

```bash
node --test tests/*.test.mjs    # T1 坏数据/幂等/树/写入/流程/功能层/安装（含 WorkBuddy 项目级/用户级、中英语言）/导出/登记/焦点/简报 35 项、T2 hook 5 项、T3 只读服务与多项目 4 项、T5 反查/影响 4 项（共 48）
node tests/t4.mjs     # 不建内置 git、外层忽略、只写不删、坏卡校验、快照刷新、护栏，6 项
```

## 实现里自己定的细节

- **过期步骤**：某步骤的 `asOfNode` 之后，若有节点在 `links.flows` 里关联了这条流程，则该步骤标灰「待复核」。
- **brief 上限**：产品身份 2 行、最近 5 个节点、悬着建议最多 5 条、已拒绝 2 条、未定决定 4 条、已定决定 2 条、流程 3 条、断点 4 条，硬上限 30 行。超长时依次砍流程摘要、已拒绝、已定决定、断点、未定决定、悬着建议。
- **brief 的「这个项目」**：取最早那个 `里程碑` 节点的标题，不额外维护产品描述字段；没有里程碑就不出这一节。
- **待定的决定**：只要求 `want` 和 `chose`，`rejected` / `restartCondition` 可以空着；标 `已定` 之后这两个字段必填，schema 用 `if/then` 区分。
- **写入命令**：`add` 自动分配编号（节点取最大 id + 1，卡片按前缀补零）、补 `time`、把新卡挂进节点的 `links`、写完即校验；校验不过回滚文件并报错。`set` 只改状态和必要理由，不动其他字段。`checkpoint` = validate + brief + 刷新快照，并给检查点计数 +1；`--no-commit` 已无实际作用（账本不存历史）。
- **焦点**：只有 `里程碑` 节点、`focus: true`、以及"还没有焦点时的第一个节点"会移动焦点；细节节点不抢焦点。手动切用 `set node <id> --focus`。焦点停在非「进行中」的节点上、之后又记了 ≥2 个节点时，brief 会加一行「焦点可能过期」。
- **`默认采用` 护栏**：`add suggestion` 不许直接写这个状态；`set` 时脚本比对「建议提出时的检查点次数」和当前次数，没变就拒绝，报「先 checkpoint，下次会话再判断」。
- **流程增量更新**：`flow` 命令按步骤编号只改一步（`--status` / `--as-of` / `--text` / 证据），或 `--add-step` 追加；其余步骤原样不动，写完即校验。
- **步骤证据（可选）**：想记「怎么验的」就带 `evidence`（`command` / `expect` / `files` / `result` / `hash`）；不写也能标 `能走通`。证据指纹 = 命令 + 涉及文件内容；`checkpoint` 时重算，文件变了就把这一步标 `stale`，brief 写「N 步待复核」，查看器标灰。没写证据的步骤不会触发待复核。
- **记错就改**：账本不存历史，`undo` 已取消（命令保留兼容但会明确拒绝）。用 `set` 改回状态或手动编辑 `.thread/` 里那张卡的 JSON；不改项目文件。
- **项目登记**：`init` 和 `commit`（兼容调用）都会把项目写进登记表（同一路径只保留一条，更新时间）。查看器据此列出项目并校验访问权限。
- **建议排序**：`默认采用` 排最前，避免被忽略。
- **校验器**：零依赖实现 JSON Schema 子集；未支持的关键字会被忽略，schema 里只用了已支持的部分。
- **账本只在本机**：`init` 只建普通目录（不建 git），并往外层 `.git/info/exclude` 追加一行，所以项目提交、推送都带不上它。账本没有版本历史，`undo` 已取消；若用户对项目跑 `git clean -fdx` 会删掉账本，这是已知且接受的取舍（README 已提前说明）。
- **时间线溢出**：节点超出容器宽度时，缩放栏出现「节点较多，左右拖动画面查看」，横向滚动条常显。
- **树（分支 / 合并）**：节点可选 `lane`（`main` / `branch`）、`parentId`（从哪个节点接出来）、`mergedFrom`（合并时收回哪些分支）。时间线只画主线，分叉点显示「＋N 次尝试」，顶部还有常显的「分叉在 #14 · 2 次尝试」入口；新增「分支图」页用泳道看全貌，打开时自动滚到第一处分叉。校验会拦：`parentId` 指向自己或不存在的节点、`mergedFrom` 收了非分支节点。
- **分支不算主线**：`lane: "branch"` 的节点不进时间线主轴，也不占「显示 x / y 个主线节点」的分子。
- **反查与影响**：`refs` 只列直接引用；`impact` 按账本里登记的关系做无向 BFS（默认 1 跳，最多 3 跳），并汇总涉及文件和待复核步骤。两者都从卡片字段现算，不落盘；只表示账本登记过的关系，不替代实际代码依赖分析。
- **自上次打开以来**：查看器首屏用浏览器本地时间戳（按项目路径分开存），只列上次打开之后新增的节点和卡片；快照模式不显示这一块。

## 已知没做的

- **T2 的 1 小时真实会话、T4 的连续一周使用没有实测**，报告里单列了需要填的指标和「该改哪条规则」的触发条件。
- 查看器只支持本机 `127.0.0.1`，外部访问不到；没有部署方案。
- 不做截图标注、不做全自动流程图生成；「回顾模式」只做到首屏列上次打开以来的变化，没有独立的回顾页。
- 账本不再有内置 git、也没有版本历史；外层 `git clean -fdx` 会删掉 `.thread/`。这是明确接受的取舍，README 已提前写明；不要给用户项目做隐蔽的 git 操作。
- 查看器用远程浏览器无法访问沙箱端口，只验证了构建、接口和代码里没有写路径；没有做真机截图比对。
