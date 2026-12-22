<!-- markdownlint-disable MD033 MD036 -->

# XSOverlay Keyboard IME

**简体中文** | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [English](README.en.md)

给 XSOverlay 的 VR 键盘接入系统输入法：在键盘页的输入框里组字，组字串与候选显示在键盘上，用按键或点选来选词，提交后写回输入框。

以及 VRC ChatBox 功能增强：开启它并聚焦输入框后，正文每秒更新一次头顶气泡（不包括预编辑），清空或失焦保留气泡，发送成功后清空输入框。正文超限时保留本地全文，气泡显示截短预览并报错。

## 声明

本项目由一个不了解 C# 生态的开发者全程使用 AI 构建。代码实现可能会有些脏，可能对洁癖开发者非常不友好，在这里我说一声抱歉。如果你有清理代码中这类问题的想法的话，也欢迎提出方案或 PR，感谢。

## 为什么做这个插件

VRChat 里的中文输入，立项时探索过的两个方案都不够用。

- [OVR Input Method Bridge](https://store.steampowered.com/app/3448100/OVR_Input_Method_Bridge/)：只支持微软拼音和搜狗输入法，两个我都不常用；界面也太不顺手。所以只算勉强凑合能用。
- [Tapi](https://booth.pm/zh-cn/items/7047187)：虽然输入体验确实不错，但是它是自带的一套基于 Rime 的输入方案，不和系统输入法打通，按习惯养出来的词库要带过去也不太方便。

另有 [OVR Toolkit](https://store.steampowered.com/app/1068820/OVR_Toolkit/)，自带虚拟键盘，但已知有性能问题，因此未纳入考虑；它能否输入中文、社区有无现成方案，我未实测。

正巧我注意到 XSOverlay 的键盘有个 VRC ChatBox 的功能，于是我就顺势有了这个想法：可以直接借用它的键盘，然后把它接上系统输入法，养好的词库、熟悉的输入习惯就能直接迁过来用。这个插件由此开始。

### 后记

在做这个插件之后，我发现了 [OVR Overlay Translator](https://store.steampowered.com/app/4304620) 也有输入法键盘可用，虽然我买来只是用它的本职功能，也就是翻译。简单上手了一下（版本 2.5.1），它同时支持使用内置输入法与调用系统输入法，整体感觉做的挺完善的。但是它在我的设备上调用系统输入法时，无法正常实时显示候选。不清楚 Beta 版本是否存在这个问题。如果你感兴趣的话，可以去尝试一下，如果你不想用 XSOverlay 的话。

另外之后我发现了 [FoxPanel](https://github.com/konkon-lab/FoxPanel)，是一个基于 Cordis 框架的 VR Overlay 应用，其中自带可以打 CJK 的键盘面板。不过粗略看了一下，目前它的输入也是使用内置 Rime 的方案，类似 Tapi（好像中文部分和 Tapi 一样用的是四叶草方案），和本项目定位不同。感兴趣的朋友可以去看看。我对 Cordis 还是挺有好感的（毕竟是出自 Koishi.js 的框架，老朋友），也很看好这个项目，说不定哪天我会写一个插件把它也接入系统输入法呢~（虽然大概率因为各种原因不会去，主要是懒）（说不定哪天项目作者也有可能自己去写一个接系统输入法的实现呢）

### 开发者注

在和 AI Agent 修最后几个疑难 Bug 的时候我才意识到，做出一个依赖公用 API 接入系统输入法的通用方案原来要考虑这么多奇奇怪怪的事情——不管是项目初期就冒出来需要向它妥协的问题（比如候选与翻页），还是最后出现的一系列复杂竞态与边界情况……没办法，为了通用性与工程实现上的复杂度，只能牺牲用户体验来换取它们了：具体可以看 README 下的设计取舍一节，以及本仓库的 ADR（懒得看可以让 AI 给你讲）。

我不敢说本插件是最好的 VR 输入法解决方案，我也有些开始怀疑，明明已经有很好用的东西了，我为什么还要做这么个不伦不类的东西。但既然做都做出来了，如果它看起来能解决你的痛点，你也能接受因这些妥协而带来的不便，不妨装上试试看。如果你对这个插件感兴趣，我会非常感谢你，你的喜欢是对我莫大的支持和鼓励。

## 展示

<table>
  <tr>
    <td width="50%"><img width="100%" src="docs/assets/showcase-zh-weasel.png" alt="小狼毫组字中"></td>
    <td width="50%"><img width="100%" src="docs/assets/showcase-jp-ms.png" alt="微软日语输入法组字中"></td>
  </tr>
  <tr>
    <td align="center">小狼毫</td>
    <td align="center">微软日语</td>
  </tr>
</table>

## 运行要求

### 系统 / 软件版本

- Windows 10 或 Windows 11，64 位。具体版本见 [.NET 10 支持列表](https://github.com/dotnet/core/blob/main/release-notes/10.0/supported-os.md)。
- 适用于下列版本的 XSOverlay，其他版本可能可以使用但未经验证。
  - **正式版** [Build 728](https://steamcommunity.com/games/1173510/announcements/detail/712294570355853437) 至 [Build 734](https://steamcommunity.com/games/1173510/announcements/detail/680770007290872373) 请使用最新 v1.x 版本，无需切换到测试版。已确认 Build 734 可以加载插件，此范围内的其他版本预计可用。
    v1.x 使用适配 XSOverlay Exodus 的 BepInEx 6 分支 [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay)。（快速安装的压缩包已包含它）
  - 最新 v1.x 版本也适用于测试版 Beta 724、Beta 726 和 [Beta 736](https://steamcommunity.com/games/1173510/announcements/detail/233787838991173228)。Beta 725 预计可用，尚未实测。
  - 测试版 Beta 695 ~ Beta 702 与**正式版** Build 702 请使用 [v0.1.2](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/tag/v0.1.2)。此历史版本将不会被维护。  
    **注意其安装方式与最新版不同！** 请按该版本的发布说明安装。  
    此版本实测时使用 BepInEx 5.4.23.6 x64 版本，其他版本大概率可用但未经验证。（快速安装的压缩包已包含它）
  - 注：如果你想从正式版切换到 Beta 测试版，在 Steam 库中右键点击 XSOverlay，打开 **属性… → 游戏版本及测试版**，选择 `beta` 分支，等待 Steam 更新完成。
- 本插件对键盘页做了一些侵入性修改，与其他插件的兼容性未经验证。

### 输入法

- 仅支持实现了 TSF 的输入法。本仓库使用小狼毫（Rime Windows 版）、微软拼音与微软日语输入法验证。（大部分输入法理应都支持这个协议，如果不确定可以装上插件亲自试试）
- 输入法可能需要开启行内预编辑，否则只能看到候选，看不到正在输入的编码。
  - 实测小狼毫必需，其须在 `weasel.custom.yaml` 中设置 `style/inline_preedit: true`。

## 安装

### A. 快速安装（直接连带插件加载器一同安装）

1. 从 [最新 Release](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest) 下载 `XSOverlayKeyboardIme-<版本>+BepInEx.zip`。
2. 退出 XSOverlay。
3. 解压压缩包。
4. 双击 `Install-XSOverlayLoader.bat`。如果弹出目录选择窗口，请选择 XSOverlay 安装目录。
5. 启动 XSOverlay 即可开始使用。

这个压缩包里是插件加 BepInEx-XSOverlay x64，以及配套的 .NET 运行时组件。可以直接解压到 XSOverlay 安装目录。安装脚本会备份要替换的文件。当前脚本以 Beta 724 为验证基准，在其他版本上会显示 `unverified` 提示。

### B. 手动安装（如果你安装过 BepInEx-XSOverlay）

1. 确认已安装 [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay)。
2. 从 [最新 Release](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest) 下载 `XSOverlayKeyboardIme-<版本>.zip`。
3. 退出 XSOverlay。
4. 把插件包解压进 `Modules\ApplicationCore\`，或把解压出的插件文件夹复制到 `Modules\ApplicationCore\BepInEx\plugins\`。
5. 启动 XSOverlay 即可开始使用。

### 装好之后

#### 文件与日志

插件文件在 `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\`。日志在 `Modules\ApplicationCore\BepInEx\LogOutput.log`，本插件写入的行以 `[ime]` 开头。

排查失焦或按键丢失时，在同一 `BepInEx` 目录的 `config/BepInEx.cfg` 中给 `[Logging.Disk]` 的 `LogLevels` 加上 `Debug`，再重启 XSOverlay。复现后查看以 `[ime] [focus]` 开头的日志。

#### 本体更新之后

Steam 更新 XSOverlay 或验证游戏文件完整性后，加载器可能失效。安装成功后，安装器和解压出的暂存目录会自动删除。如果插件没有生效，请重新解压 ZIP，再运行安装器。

#### 卸载

要卸载插件，先退出 XSOverlay。删除 `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\` 文件夹。若没有其他插件使用加载器，可以按[加载器的恢复说明](https://github.com/lgc2333/BepInEx-XSOverlay#install)移除加载器。

#### 配置

组字串默认显示在候选栏左侧。要移到输入框上方，在 XSOverlay 的「键盘 → 布局」中将 `Preedit position` 设为 `Above the text box`。

## 设计取舍

<!-- 按用户意外程度从高到低排序 -->

本节的行为看起来像故障，其实是有意为之。

### 怎么点选候选

组字时，候选栏给前九项标上数字。当前输入法允许点选时，点第 3 项就相当于按数字键 3。第十项起没有数字，点了也不会发键。选词和翻页始终可以用实体键盘或键盘页上的按键，具体键位由输入法决定。

#### 有数字，为什么点了没反应？

有些输入方案会把数字写进正文。为了避免误输入，默认只对[白名单](XSOverlayKeyboardIme/Takeover/CandidateAllowList.cs)里的输入法档案开放点选。即使在名单里，改过选词键也可能得到不同的结果。先用键盘试一下数字键能否选词。

要调整设置，先运行一次插件，再退出 XSOverlay。打开 `Modules/ApplicationCore/BepInEx/config/cc.lgck.xsoverlay.keyboardime.cfg`，修改 `[CandidateClick]` 后重新启动。

- `Enabled = true` 开启点选。改成 `false` 可完全关闭。
- `OnlyAllowListed = true` 只允许内置和自行添加的档案。改成 `false` 可放行所有能识别的 TSF 文本服务。普通键盘布局和无法读取的档案仍不能点选。
- `ExtraAllowedInputMethods` 默认留空。切换到要添加的输入法，在 `BepInEx/LogOutput.log` 里找到同一行的 `language`、`service` 和 `profile`，按 `语言ID:服务GUID:档案GUID` 填入这三个值。语言 ID 用十六进制，如 `0x0804`。写成 `服务GUID:档案GUID` 会匹配所有语言。多条用逗号或分号隔开。

#### 怎么翻页

输入法报告的页码并不总是可靠，候选栏不显示页码，也没有翻页按钮。横向滚动只浏览当前列表。要翻页，请按输入法的翻页键。

以我正在使用的 rime-frost（白霜拼音）方案的默认键位为例：

- 数字键、空格：选候选；`-`、`=`：翻页
- `↑`、`↓`：换候选；`←`、`→`：移动组字串里的光标；`[`、`]`：以词定字；等等……

### 按键结果诚实遵守输入法和系统响应，和使用物理键盘尽量一致

插件把普通按键交给系统以及输入法，结果由它们决定。

组字中换输入法，丢弃编码或提交原始码都由输入法决定，插件不补按键。名字与图标随通知或后续按键刷新，可能到下一次按键才更新。

Shift、Ctrl、Alt 的按下与抬起实时送到系统，粘滞、保持和解除规则跟随 XSOverlay。关闭键盘时释放这些键，Caps 锁定状态不变。

键盘页的 Win 只用于 Win+空格，单按不会打开开始菜单，其他 Win 组合键不会执行，避免 VR 打字时误开桌面窗口。

代价是输入法自己的毛病也会原样落到键盘上。以小狼毫为例：组字中按中英切换键（相当于点击系统语言栏图标来切换中英，非使用 Shift），小狼毫会不结束组字，但是候选消失，切回中文模式又能继续组字。但是微软拼音切换后就会原样上屏原始码。这个行为非常令人困惑，但那是它自己的事情，插件不替它收尾。

### 输入法与输入模式切换

候选栏右侧显示输入法名字和下拉框，中英切换键位于左 Alt 右侧，显示时空格缩短，隐藏时恢复，键盘行宽不变。

VR 键盘使用系统输入法，下拉框列出所有语言中已启用的输入法和普通键盘布局，选中即可切换，也可使用 Win+空格。Windows 的共享输入设置可能让桌面窗口的输入法一起变化。无法读取当前输入法时显示较暗的「未知输入法」，清除旧图标和选中标记，列表可用时仍可下拉选择。

输入模式切换按钮的原理是模拟点击一次输入法的语言栏附加图标。最终行为由各输入法的自己行为为准，所以可能会出现一些奇怪的问题：如小狼毫点击切换之后不会结束组字，实测使用物理键盘仍然存在此问题，所以不在本插件需要管的范围内。

微软拼音和日语微软输入法显示原始模式字形，点击按钮即可切换输入模式，也可以直接在键盘上按输入法对应的切换快捷键（如快速三击Shift，三击是因为需要双击启用保持按住状态之后解除按下状态，来模拟物理键盘上的一次 Shift 按下松开）。部分旧系统有些许可能不兼容，历史兼容性测试见[归档记录](docs/archived/notes/input-mode-shell.md#支持范围)。

### 为什么输入法名字和中英切换键在输入框非焦点状态下隐藏

输入框失去焦点后，输入法信息就没有稳定的来源。插件拿不到一个能一直作准的值，显示出来随时可能对不上实际，所以干脆隐藏。

名字说的是「此刻按下的键会送进哪个输入法」，有焦点时才显示。中英切换键按语言栏附加图标的有无显示，原图不可读时使用固定占位，美式布局隐藏。

### 为什么只在键盘页的输入框里生效

组字要抢前台、替你按键，范围一放宽就会管到别的窗口，风险比收益大。所以插件只接管键盘页自带输入框里的按键，XSOverlay 里的其他输入框、桌面、别的应用都不接管，以后也不打算支持。

### 为什么组字时会短暂抢走前台

组字要把按键送进输入法，只有一条路：模拟全局按键。而模拟按键只会送到前台窗口。

送键前，插件尝试把自己的隐藏窗口提到前台，结束后归还前台。切换失败时，本次按键不会送出，插件会记录失败，不会重试。

### 为什么候选栏空着也在

候选栏不显示候选时也不消失。键盘窗口的高度因此不变，打字时键盘不会上下跳。

组字会在每次按键后开始或结束。候选栏如果随内容出现和消失，键盘就会反复改变高度，VR 里很难受。

### 为什么组字时发送键是灰的

组字串临时放在输入框里，键盘页见输入框非空就会让发送键可点，不打一声招呼就能把拼音发出去。所以插件在组字期间把它压回禁用。上屏或取消后恢复正常。

## 构建

需要 .NET SDK 10 或更高版本、PowerShell 7、Node.js、pnpm、CMake，以及 Visual Studio 的 C++ 生成工具。

先取上游源码，再编译原生库：

```powershell
git submodule update --init
pwsh native/build.ps1
```

接着构建键盘页脚本。

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web build
```

构建 BepInEx-XSOverlay。

```powershell
dotnet build BepInEx-XSOverlay/Runtimes/NET/BepInEx.NET.CoreCLR -c Release `
  -p:XSOverlayCoreCLR=true -p:GeneratePackageOnBuild=false `
  "-p:BuildDir=$PWD/BepInEx-XSOverlay/bin"
```

然后编译插件：

```powershell
dotnet build -c Release
```

把插件与原生库一起装进已安装 BepInEx-XSOverlay 的 XSOverlay。先退出 XSOverlay。

```powershell
dotnet build -c Release -p:DeployToGame=true
```

仓库配置的 XSOverlay 位置为 `D:\SteamLibrary\steamapps\common\XSOverlay_Beta`。XSOverlay 不在该位置时，用 `GameDir` 属性指定路径：

```powershell
dotnet build -c Release -p:DeployToGame=true -p:GameDir="D:\Steam\steamapps\common\XSOverlay_Beta"
```

出发布包：

```powershell
pwsh scripts/pack.ps1
```

它在 `dist/` 写出 `XSOverlayKeyboardIme-<版本>.zip`（只有插件）与 `XSOverlayKeyboardIme-<版本>+BepInEx.zip`（插件加 BepInEx）。脚本用 csproj 里的 `GameDir`，要换路径就传 `-GameDir`。

默认从子模块构建独立加载器包。用 `-RuntimeArchive` 可以提供本地 .NET 运行时 ZIP。已有加载器包时，用 `-LoaderArchive` 指定 ZIP，用 `-LoaderSha256` 校验它。

## 鸣谢

- [Windmill-City/IngameIME-Common](https://github.com/Windmill-City/IngameIME-Common)，[Windmill-City/IngameIME_Win32](https://github.com/Windmill-City/IngameIME_Win32)：TSF 输入上下文与组字回调。此依赖与本仓库的上层 C 薄壳一起编进 `IngameIME.dll`，整份按 LGPL 2.1 分发，见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
- DeepSeek V4.1 Flash & DeepSeek Harness，GPT 6.1 Sol & GPT 6.2 Sol & Codex：本项目全程由大肥鱼妈妈与小龙娘构建。

## 赞助

**[赞助我](https://lgck.cc/sponsor)**

感谢大家的赞助！你们的赞助将是我继续创作的动力！

## 联系

- QQ：3076823485
- QQ群：[168603371](https://qm.qq.com/q/EikuZ5sP4G)
- Telegram：[@lgc2333](https://t.me/lgc2333)
- 邮箱：<lgc2333@126.com>

## 许可

插件代码按 MIT 许可分发，全文见 [LICENSE](LICENSE)。

插件随包分发 `IngameIME.dll`。它包含 IngameIME 与 `native/shim/` 的 C 薄壳，整份按 GNU LGPL 2.1 分发，全文见 [native/LICENSE-LGPL-2.1.txt](native/LICENSE-LGPL-2.1.txt)。`IngameIME.dll` 是插件旁边的一个独立文件，可以自行重新编译并替换，做法见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

_Made with ♥️ by LgCuwukii_
