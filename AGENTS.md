# XSOverlay-Keyboard-IME AGENTS.md

## 项目结构

```text
XSOverlayKeyboardIme/              XSOverlay Exodus 的 BepInEx 6 CoreCLR 插件
  KeyboardImePlugin.cs             入口；绑定配置、给 XSOverlay 打补丁、把宿主接到页面上
  MainThreadDispatcher.cs          输入法线程 → XSOverlay 主线程
  Game/                            宿主按键入口；Patches/ 里是 Harmony 补丁
  Chatbox/                         实时 OSC 广播状态与限频，不含 XSOverlay 类型
  Takeover/                        判定键盘页的按键归谁；纯数据，不含 XSOverlay 类型
  Ime/                             组字宿主：STA 线程、隐藏窗口、输入法上下文、喂键、输入法的语言栏按钮
  Page/                            CEF 键盘页桥接与状态写回
  Input/                           虚拟键码
  Interop/                         原始声明：Win32、GDI、TSF 接口（输入法名字、语言栏）、shim 的 P/Invoke
  Diagnostics/                     日志
XSOverlayKeyboardIme.Tests/        单元测试；直接编译不依赖 XSOverlay 的源码
native/                            IngameIME.dll 的 CMake 构建
  IngameIME_Win32/                 子模块；上游的 TSF 实现
  IngameIME-Common/                子模块；上游的公共头文件
  shim/shim.cpp                    插件调用的 C ABI；LGPL，编进那个库
web/                               键盘页脚本；TypeScript 加一份样式表，打包后注入
BepInEx-XSOverlay/                    Exodus 插件加载器的 fork 子模块
scripts/pack.ps1                   把插件打包到 dist/
Directory.Build.props              共享编译设置
Directory.Build.targets            可选的部署目标
docs/                              公开文档目录
  adr/                             一个决定一个文件，按编号
  assets/                          展示截图，README 引用
  archived/                        历史资料
    handoffs/                      历史交接
    notes/                         已结束的主题调查
  ROADMAP.md                       临时的路线图笔记，v1 完成后删除
CONTEXT.md                         领域词汇表
temp/                              本地草稿与探针工程；已被 git 忽略
```

## 命令

```bash
# 取一次上游源码，然后构建原生库
git submodule update --init native/IngameIME_Win32 native/IngameIME-Common
pwsh native/build.ps1

# 构建插件（先构建加载器和页面脚本）
dotnet build -c Release

# 构建，并把插件与原生库复制进装好加载器的 XSOverlay
dotnet build -c Release -p:DeployToGame=true

# 出插件发布包
pwsh scripts/pack.ps1

# 跑单元测试
dotnet test XSOverlayKeyboardIme.Tests

# 格式化 C# 与 msbuild XML
dotnet csharpier format .

# 校验 C# 与 msbuild XML 的格式，不写文件
dotnet csharpier check .

# 校验 markdown 与结构化数据的格式，不写文件
node web/node_modules/prettier/bin/prettier.cjs --check "**/*.{md,json,yaml,yml,toml,css}"

# 对解决方案跑 C# 分析器，不写文件
dotnet format analyzers --verify-no-changes --severity info

# 页面脚本的类型检查、lint、打包
pnpm --dir web typecheck
pnpm --dir web lint
pnpm --dir web build

# 页面浏览器回归；首次运行前安装 Chromium
pnpm --dir web exec playwright install chromium
pnpm --dir web test
```

- 先构建页面脚本，再构建插件。保留原生 `api.js` 的外部导入，让两个页面脚本复用各自的 `Client.Socket`。组字位置和设置页接入见 [0065](docs/adr/0065-configure-preedit-placement-in-keyboard-settings.md)。
- 先构建原生库，再部署：插件从自己所在目录加载 `IngameIME.dll`，缺了它就不给 XSOverlay 打补丁。
- 不要递归子模块：`IngameIME_Win32` 经 SSH 地址取它自己那份 `IngameIME-Common`，而 `native/CMakeLists.txt` 用的是同级子模块。
- CSharpier 是锁版本的本地工具。克隆后跑一次 `dotnet tool restore`，改动 `.config/dotnet-tools.json` 之后也要再跑一次。
- `GameDir` 指向 Exodus 的 Steam 安装目录。需要向另一个已安装加载器的目录部署时用 `DeployDir` 覆盖。正式打包以 `-LoaderArchive` 和 `-LoaderSha256` 锁定独立加载器 ZIP，编译和合包共用该 ZIP。
- 浏览器回归加载生产页面包，在 WebSocket 边界提供宿主答复。按键归属与前台恢复由 C# 测试验证。
- 页面模块的 HTTP 路径以 `/apps/UserInterface/` 开头。用 `XSOVERLAY_GAME_DIR` 指定 Exodus 安装路径。缺少原生模块时跳过依赖其实际行为的用例。
- 日志落到安装目录的 `Modules/ApplicationCore/BepInEx/LogOutput.log`。插件单包解压到 `Modules/ApplicationCore`。加载器包和合包共用安装脚本，从解压目录执行并合并当前安装的启动配置。
- CI 只编译无游戏依赖的测试与原生库。插件构建需要本地 Exodus 程序集。

## 运行时约束

- [加载器 README](BepInEx-XSOverlay/README.md) 说明未验证构建的警告、配套 .NET 运行时要求和恢复步骤。手动运行 `dotnet build` 时，可用 `-p:LoaderDir=<path>` 指向解压后的 `BepInEx/core`。
- 主线程工作在 `HostCommands.Update` 的补丁中执行。CEF 桥接通过键盘页自己的 WebSocket 传送消息。
- 输入法的中英状态归用户：绝不从代码切它，也绝不读模式。按输入法是否组字来分流按键。见 ADR 0026。
- 修改 ChatBox 广播或正式发送衔接前读 [0052](docs/adr/0052-broadcast-chatbox-previews-and-keep-native-submission.md) 和 [0062](docs/adr/0062-end-chatbox-editing-after-successful-send.md)。Beta 724 的 composer 没有原生错误条，插件在提示节点显示正式发送、超限和前台恢复的失败原因。
- 排查 ChatBox 预览和正在输入状态时，开启磁盘 Debug 日志，查看 `[ime] [chatbox]`。对照宿主 `refresh` 和页面 `PreviewStatus` 的版本号，`sent` 只表示本机已发出 UDP 包。
- 修改前台租约、composer 失焦或撤销后重开的路径前读 [0050](docs/adr/0050-hold-the-host-focus-for-the-composer.md) 和 [0060](docs/adr/0060-create-refocus-requests-when-page-input-arrives.md)。
- 修改原生编辑键与写回的排序、送达确认或清理前读 [0054](docs/adr/0054-write-ordinary-text-through-host-results.md)、[0057](docs/adr/0057-apply-ime-results-to-the-current-composer.md) 和 [0066](docs/adr/0066-acknowledge-native-keys-after-browser-events.md)。
- 从 Steam 库页面退出 XSOverlay 后再部署，运行中的进程会锁定 `IngameIME.dll`。

## 规则

### 推荐 Skill

「规则」一节引入了几个 Skill。缺哪个，就请用户从 GitHub 仓库 `mattpocock/skills` 安装。推荐用 npm 上的 `skills` 工具。

### 文档规则

- `CONTEXT.md` 是领域词汇表：规范术语加一句话定义，别的都不放。
- `docs/adr/` 一个决定一个文件，按编号；决定难反转、缺了理由会显得随意时，就添一个。
- 每个决定都掂量一下值不值得写 ADR，并且动手前问用户：说清选择、备选方案和你的 ADR 判断，然后等回答。没有东西可以悄悄定下。
- 两者都遵循 `domain-modeling` Skill。

- `AGENTS.md` 只承载约束与指针；ADR 已经记下的论证留在 ADR 里。
- 当前实现以源码、测试、已接受的 ADR 和 `docs/ROADMAP.md` 为准。
- `docs/archived/` 保存历史交接与调查，仅在追查旧证据时读取；其中的方案、状态和待办可能已失效。

- 除非用户明确要求，不要改旧的 ADR（front-matter 除外）。
- 每个 ADR 最顶上、标题之上先写 YAML front-matter：`status`（例如 `accepted` | `proposed` | `deprecated` | `superseded`），再加可选的关系键 `supersedes` / `superseded_by` 与 `amends` / `amended_by`，每个键都放带引号的 id（`['0001']`，绝不裸写 `0001`，YAML 会把它读成八进制）。
- 关系是双向的：一条关系是一对互相镜像的键。只是提到另一个 ADR 不配拥有键；只有文件自己就是建立关系的那一方时，ADR 才记这个键。

- 同步 `README.zh-TW.md` 时，仅以 `README.md` 的简中原文为底稿。保留原文的句式、语气和细节，只做简繁转换和必要的台湾惯用语替换。保留文首 `[!NOTE]` 的简繁转换提示原文。

### 代码风格规则

- 通用能力先查标准 API、现有依赖与运行时自带库，再选成熟库；已有可用实现时，不手写序列化、转义、编码等通用逻辑。

- 一种文件类型只配一个格式化器。`CSharpier` 管 C# 与 msbuild XML（`*.cs`、`*.csproj`、`*.props`、`*.targets`、`*.slnx`）；`prettier` 管 markdown、结构化数据与页面样式表（`*.{md,json,yaml,toml,css}`）。
- 绝不裸跑 `dotnet format`，它会回退 CSharpier 的改动。它在这里的唯一角色是 `dotnet format analyzers`。
- Prettier 与某条 ESLint 规则冲突时，关掉那条规则，保留 Prettier 的改动。

- 文档字符串保持简短：只讲要点，别的没有。ADR 已经论证过的东西不在代码里重复——改为链接 ADR。
- `Takeover/` 保持不含 XSOverlay 类型：测试工程直接编译它，混进一个 XSOverlay 或 Unity 类型就毁掉整个测试构建。

### 放行规则

输入法说了算。键盘做它没有插件时也会做的事：键进去，输入法拿它怎么处理，就是用户看到的答案。只用公共 API（例如 TSF，IME），不按输入法改变按键语义。候选点选资格按档案白名单判断，见 [0070](docs/adr/0070-limit-candidate-clicks-by-profile.md)。实际送键遵循 [0071](docs/adr/0071-pick-a-candidate-by-its-digit.md)。

修改模式项来源前读 [0042](docs/adr/0042-hide-the-switch-without-an-icon.md) 与 [0051](docs/adr/0051-use-taskbar-uia-for-shell-mode-clicks.md)：公开 TSF 优先，缺项时允许 InputSwitch 原图与任务栏 UIA 点击。Shell ABI 的历史适配证据见[归档记录](docs/archived/notes/input-mode-shell.md)。

[Shell 适配表](native/shim/shell-mode-button.cpp)按 `InputSwitch.dll` 的 SHA-256 选择函数地址，同一个文件版本号可以对应不同构建。新增条目前，用匹配的 PDB 核对虚表、结构和缓存归属，并验证模式项通知。

- 先按来源给缺陷分类：插件、XSOverlay、输入法，还是系统。说出来源，以及把它归到那里的证据。
- 由输入法或系统产生的结果是预期行为：切换时被丢下的组字、组字结束后才到的提交、布局打不出的字符、把编码当原文提交。记为基线，别去动它。
- 只改插件自己造成的缺陷。先确认来源；没有来源的报告还只是个问题。
- 兜底只覆盖插件自己造成的失败，而且注释里要点名那个失败。说不出名字的兜底就是缺陷本身。
- 只有在直路被证明走不通之后，才动用等待、重试、定时器或合成按键；要求它的 ADR 记录那份证明。
- 删掉机制，而不是给它加条件：为了一个情况而添的第二个分支，就是删掉这个机制的信号。

## Matt Pocock Skills

如果某个 Skill 提到了 Issue Tracker (`docs/agents/issue-tracker.md`) 或 `/setup-matt-pocock-skills`，请参考 `docs/agents/matt-pocock-skills.md`。

## Commit

Use English conventional commit messages:

```text
type(optional scope): description

- List of change descriptions, focus one point per row

Optional footer(s)
```
