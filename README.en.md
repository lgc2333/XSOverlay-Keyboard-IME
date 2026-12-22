<!-- markdownlint-disable MD033 MD036 -->

# XSOverlay Keyboard IME

[简体中文](README.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | **English**

> [!NOTE]
> This document was translated from the Chinese version by an LLM. It may contain mistranslations, or tones that differ from the original.

This plugin connects XSOverlay's VR keyboard to the system IME. Compose text in the input box on the keyboard page. The composing string and the candidates show on the keyboard. Select a candidate with the keyboard or click a supported candidate. The committed text goes back into the input box.

The plugin also enhances VRC ChatBox. Enable it and focus the input box to update your chat bubble once per second. Updates exclude IME preedit. Clearing the input or removing focus preserves the bubble. A successful send clears the input. An overlong draft stays in the input box. The bubble shows a shortened preview and an error appears.

## Disclaimer

This project was built end to end with AI by a developer who does not know the C# ecosystem. The code may be rough, and it may annoy developers who care about such things. I am sorry about that. If you want to clean it up, I welcome your proposal or pull request. Thank you.

## Why this plugin

When I started this project, I looked into two ways to type Chinese in VRChat. Neither met my needs.

- [OVR Input Method Bridge](https://store.steampowered.com/app/3448100/OVR_Input_Method_Bridge/) supports only Microsoft Pinyin and Sogou IME. I rarely use either. The UI also feels too awkward, so it is barely usable.
- [Tapi](https://booth.pm/zh-cn/items/7047187) offers a good typing experience. However, it bundles its own Rime-based input method and does not integrate with the system IME. Moving the dictionary you have built up is inconvenient.

[OVR Toolkit](https://store.steampowered.com/app/1068820/OVR_Toolkit/) also bundles a virtual keyboard, but it is known to have performance problems, so I did not consider it. I have not tested whether it supports Chinese input, or whether the community has a working setup for it.

I noticed that the XSOverlay keyboard had a VRC ChatBox feature. That gave me the idea to use its keyboard and connect it to the system IME. This lets you keep the dictionary you have built up and type the way you are used to. That is how this plugin started.

### Afterword

After I made this plugin, I found that [OVR Overlay Translator](https://store.steampowered.com/app/4304620) also has a keyboard with IME support. I bought it for its translation feature. I briefly tried the keyboard in version 2.5.1. It supports both a built-in IME and the system IME, and it felt polished overall. When I used the system IME on my device, the keyboard had trouble displaying candidates in real time. I do not know whether the Beta version has the same issue. If you prefer to use another overlay, you can give it a try.

Later I found [FoxPanel](https://github.com/konkon-lab/FoxPanel), a VR overlay app built on Cordis that comes with a keyboard panel for typing Chinese, Japanese, and Korean. From a quick look, it currently uses a built-in Rime scheme, much like Tapi (the Chinese input seems to use the same 四叶草 scheme as Tapi). It serves a different purpose from this project. If you are curious, give it a look. I am fond of Cordis (it comes from Koishi.js, an old friend of mine), and I think this project has a lot of promise. Maybe one day I will write a plugin to connect it to the system IME too (I probably will never get around to it for various reasons, mostly because I am lazy). (Maybe the author will add system IME support someday.)

### Developer note

While fixing the last difficult bugs with an AI agent, I realized how complicated general system IME integration can be. Some problems required compromises from the start; others emerged as complex edge cases near the end. Supporting many IMEs while keeping the implementation manageable meant sacrificing some user experience. See the Design trade-offs section and this repository's ADRs for details. An AI can explain them if you prefer.

I cannot claim this is the best VR IME solution. With good tools already available, I sometimes wonder why I made this awkward alternative. Still, it exists. If it addresses your needs and you accept the inconvenience of these compromises, give it a try. Your interest in this plugin means a lot to me. It gives me support and encouragement.

## Showcase

<table>
  <tr>
    <td width="50%"><img width="100%" src="docs/assets/showcase-zh-weasel.png" alt="Weasel composing"></td>
    <td width="50%"><img width="100%" src="docs/assets/showcase-jp-ms.png" alt="Japanese Microsoft IME composing"></td>
  </tr>
  <tr>
    <td align="center">Weasel</td>
    <td align="center">Japanese Microsoft IME</td>
  </tr>
</table>

## Requirements

### System and software versions

- Windows 10 or Windows 11, 64-bit. See the [.NET 10 supported versions](https://github.com/dotnet/core/blob/main/release-notes/10.0/supported-os.md).
- The plugin supports the XSOverlay versions below. Other versions may work, but we have not tested them.
  - For **stable** [Build 728](https://steamcommunity.com/games/1173510/announcements/detail/712294570355853437) through [Build 734](https://steamcommunity.com/games/1173510/announcements/detail/680770007290872373), use the latest v1.x release. You can stay on the stable branch. We confirmed that Build 734 loads the plugin. We expect the other builds in this range to work.
    Version 1.x uses [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay), the BepInEx 6 fork for XSOverlay Exodus. The quick install archive includes it.
  - The latest v1.x release also supports Beta 724, Beta 726, and [Beta 736](https://steamcommunity.com/games/1173510/announcements/detail/233787838991173228). We expect Beta 725 to work but have yet to test it.
  - For XSOverlay Beta 695 through Beta 702 or **stable** Build 702, use [v0.1.2](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/tag/v0.1.2). We will no longer maintain this release.  
    **This release uses a different installation procedure from v1.x.** Follow the instructions in its release notes.  
    We tested this release with BepInEx 5.4.23.6 x64. Other BepInEx versions will likely work, but we have not tested them. The quick install archive includes BepInEx 5.4.23.6 x64.
  - To switch from the stable release to Beta, right-click XSOverlay in your Steam Library. Open **Properties → Game Versions & Betas**. Select the `beta` branch. Wait for Steam to finish the update.
- This plugin makes invasive changes to the keyboard page. Compatibility with other plugins is untested.

### IME

- The plugin supports only IMEs that implement TSF. Verified with Weasel (Rime for Windows), Microsoft Pinyin, and Japanese Microsoft IME. Most IMEs should support TSF. Install the plugin and try yours if you are unsure.
- The IME may need inline preedit on. Otherwise you see only the candidates, not the code you are typing.
  - In testing, Weasel required it. In Weasel, set `style/inline_preedit: true` in `weasel.custom.yaml`.

## Installation

### A. Quick install (the plugin loader comes with the plugin)

1. Download `XSOverlayKeyboardIme-<version>+BepInEx.zip` from the [latest release](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest).
2. Quit XSOverlay.
3. Extract the archive.
4. Double-click `Install-XSOverlayLoader.bat`. If asked, select the XSOverlay installation folder.
5. Start XSOverlay.

The archive holds the plugin, BepInEx-XSOverlay x64, and the matching .NET runtime components. You can extract it into the XSOverlay installation folder. The installer backs up the files it replaces. The installer uses Beta 724 as its verification baseline. It shows the `unverified` warning on all other builds.

### B. Manual install (for users who already have BepInEx-XSOverlay)

1. Check that you have [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay).
2. Download `XSOverlayKeyboardIme-<version>.zip` from the [latest release](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest).
3. Quit XSOverlay.
4. Extract the archive into `Modules\ApplicationCore\`, or copy the extracted plugin folder into `Modules\ApplicationCore\BepInEx\plugins\`.
5. Start XSOverlay.

### After the install

#### Files and logs

The plugin files are in `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\`. The log is `Modules\ApplicationCore\BepInEx\LogOutput.log`, and each plugin line starts with `[ime]`.

For focus loss or missed keys, open `config/BepInEx.cfg` in the same `BepInEx` folder. Add `Debug` to `LogLevels` under `[Logging.Disk]`. Restart XSOverlay. After reproducing the issue, look for log lines that start with `[ime] [focus]`.

#### After an XSOverlay update

Steam updates and game file verification can stop the loader from starting. After a successful installation, the installer removes its scripts and staging folder. If the plugin does not load, extract the ZIP again and run the installer.

#### Uninstall

To uninstall, quit XSOverlay. Delete the `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\` folder. If no other plugins use the loader, follow the [loader restore instructions](https://github.com/lgc2333/BepInEx-XSOverlay#install) to remove it.

#### Configuration

Preedit appears to the left of the candidates by default. To move it above the text box, set `Preedit position` to `Above the text box` under Keyboard → Layout in XSOverlay.

## Design trade-offs

<!-- ordered from the most surprising behaviour to the least -->

The behaviours in this section look like faults. They are deliberate.

### How to click a candidate

During composition, the bar numbers the first nine candidates. If the current IME profile allows clicks, clicking the third candidate sends the 3 key. Candidates from the tenth onward have no number and send no key. You can always use your IME’s own shortcuts on a physical keyboard or the keyboard page.

#### Why does a numbered candidate ignore clicks?

Some input schemes insert the digit into your text. To avoid this, the plugin enables clicks by default only for profiles on the [allowlist](XSOverlayKeyboardIme/Takeover/CandidateAllowList.cs). Custom key bindings can change the result even for a listed profile. Try selecting a candidate with a number key first.

Run the plugin once, then exit XSOverlay. Edit `[CandidateClick]` in `Modules/ApplicationCore/BepInEx/config/cc.lgck.xsoverlay.keyboardime.cfg` and restart XSOverlay.

- `Enabled = true` enables clicks. Set it to `false` to disable them entirely.
- `OnlyAllowListed = true` allows built-in and user-added profiles. Set it to `false` to allow all identifiable TSF text services. Plain keyboard layouts and unidentified profiles still ignore clicks.
- `ExtraAllowedInputMethods` starts empty. Switch to your IME and find `language`, `service` and `profile` on the same line in `BepInEx/LogOutput.log`. Enter their values as `languageID:serviceGUID:profileGUID`. The language ID is hexadecimal, for example `0x0804`. Use `serviceGUID:profileGUID` to match any language. Separate entries with commas or semicolons.

#### How to change pages

IME page numbers can be unreliable, so the bar has no page numbers or paging buttons. Horizontal scrolling browses the current list. Use your IME’s keys to change pages.

For example, the default keys of rime-frost, the scheme I use:

- Number keys, Space: pick a candidate; `-`, `=`: page
- `↑`, `↓`: move between candidates; `←`, `→`: move the caret in the composing string; `[`, `]`: pick by word; and so on.

### Key results follow the IME and the system, as on a physical keyboard

The plugin forwards ordinary keys to the system and the IME. They decide the result.

When you switch IMEs during composition, the IME decides whether to discard or commit the raw code. The plugin sends no extra keys. Notifications or later keys refresh the name and icon, so updates can wait until your next key.

Shift, Ctrl, and Alt presses and releases reach Windows immediately. Sticky, held, and release rules follow XSOverlay. Closing the keyboard releases these keys and preserves Caps Lock.

The keyboard page uses Win only for Win+Space. Pressing Win alone does not open Start. Other Win combinations do nothing, which prevents accidental desktop windows while typing in VR.

The cost is that the IME's own faults land on the keyboard unchanged. Take Weasel: pressing the 中/英 switch during a composition (the same as clicking the language bar icon, not pressing Shift) leaves the composition open but drops the candidates; switching back to Chinese lets you compose again. Microsoft Pinyin, on the other hand, commits the raw code as it is. This is confusing, but it is the IME's own business, and the plugin does not clean up after it.

### Switching IMEs and input modes

The bar shows the name and dropdown on the right. The switch sits to the right of left Alt. Space becomes narrower while the switch is visible. Hiding the switch restores Space's full width. The keyboard row keeps the same width.

The dropdown lists enabled IMEs and ordinary keyboard layouts across all languages. Select an entry to switch, or use Win+Space. Windows shared input settings can also change the IME in desktop windows. An unreadable current IME shows a dimmed “未知输入法” label, with no old icon or selection mark. You can still open the dropdown when its list is available.

The input mode button simulates one click on the IME's additional language bar icon. Each IME determines the result, which can cause unexpected behavior. For example, switching Weasel does not end the composition. Physical keyboard testing showed the same issue, so this behavior falls outside the plugin's scope.

Microsoft Pinyin and Japanese Microsoft IME show their original mode glyphs. Click the button to switch input modes, or use the IME's switching shortcut on the keyboard (for example, tap Shift three times quickly: two taps enable its held state, then the third releases it to simulate one physical Shift press and release). Some older systems may have compatibility issues. See the [archived compatibility tests](docs/archived/notes/input-mode-shell.md#支持范围).

### Why the IME name and the 中/英 switch are hidden while the input box has no focus

Once the input box loses the focus, the IME information has no stable source. The plugin cannot get a value that stays true, so whatever it showed could stop matching reality at any moment. Hiding it is better than showing an unreliable name.

The name identifies the IME that receives your next key. It appears while the input box has focus. The 中/英 switch appears when the language bar has an additional mode icon. An unreadable image uses a fixed placeholder. The US layout hides the switch.

### Why it only works in the input box on the keyboard page

Composing means taking the foreground and pressing keys for you. Widen the scope and it reaches into other windows, which costs more than it gains. So the plugin takes the keys of the keyboard page's own input box only. Other input boxes in XSOverlay, the desktop and other applications are out of scope, and will stay out of scope.

### Why composing briefly takes the foreground

There is only one way to deliver keys to the IME: inject global key input. Injected keys reach the foreground window only.

Before sending keys, the plugin tries to bring its hidden window to the foreground. It restores the foreground afterward. If the switch fails, the plugin logs the failure and stops that key. It does not retry.

### Why the bar stays when it is empty

The bar does not go away when it shows no candidates. The keyboard window keeps its height, so the keyboard does not jump while you type.

A composition starts and ends as you type. A bar that came and went with the content would change the height again and again, which is unpleasant in VR.

### Why the send button is grey while composing

The composing string sits in the input box for a moment. The keyboard page enables send whenever the box is not empty, so the pinyin can go out without warning. The plugin therefore keeps send disabled while composing. It returns to normal once the text is committed or cancelled.

## Build

You need .NET SDK 10 or later, PowerShell 7, Node.js, pnpm, CMake, and the C++ build tools of Visual Studio.

Fetch the upstream sources, then build the native library:

```powershell
git submodule update --init
pwsh native/build.ps1
```

Then build the keyboard page script.

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web build
```

Build BepInEx-XSOverlay.

```powershell
dotnet build BepInEx-XSOverlay/Runtimes/NET/BepInEx.NET.CoreCLR -c Release `
  -p:XSOverlayCoreCLR=true -p:GeneratePackageOnBuild=false `
  "-p:BuildDir=$PWD/BepInEx-XSOverlay/bin"
```

Then build the plugin:

```powershell
dotnet build -c Release
```

Install the plugin and native library into XSOverlay after installing BepInEx-XSOverlay. Exit XSOverlay first.

```powershell
dotnet build -c Release -p:DeployToGame=true
```

The repository sets the XSOverlay path to `D:\SteamLibrary\steamapps\common\XSOverlay_Beta`. If XSOverlay is elsewhere, set the path with the `GameDir` property:

```powershell
dotnet build -c Release -p:DeployToGame=true -p:GameDir="D:\Steam\steamapps\common\XSOverlay_Beta"
```

Build the release archives:

```powershell
pwsh scripts/pack.ps1
```

It writes `dist/XSOverlayKeyboardIme-<version>.zip` (plugin only) and `dist/XSOverlayKeyboardIme-<version>+BepInEx.zip` (plugin with BepInEx). The script reads `GameDir` from the project; pass `-GameDir` to build against another folder.

By default the script builds the standalone loader archive from the submodule. Use `-RuntimeArchive` to supply a local .NET runtime ZIP. To use an existing loader archive, pass `-LoaderArchive` and verify it with `-LoaderSha256`.

## Credits

- [Windmill-City/IngameIME-Common](https://github.com/Windmill-City/IngameIME-Common), [Windmill-City/IngameIME_Win32](https://github.com/Windmill-City/IngameIME_Win32): TSF input context and composition callbacks. This dependency is compiled into `IngameIME.dll` together with this repository's C shim. The whole library ships under LGPL 2.1; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- DeepSeek V4.1 Flash & DeepSeek Harness, GPT 6.1 Sol & GPT 6.2 Sol & Codex: The Fat Whale Mom and the Little Dragon Girl built the entire project.

## Sponsor

**[Sponsor me](https://lgck.cc/sponsor)**

Thank you all for your support! Your sponsorship keeps me creating.

## Contact

- QQ: 3076823485
- QQ group: [168603371](https://qm.qq.com/q/EikuZ5sP4G)
- Telegram: [@lgc2333](https://t.me/lgc2333)
- Email: <lgc2333@126.com>

## License

The plugin code is distributed under the MIT licence. The full text is in [LICENSE](LICENSE).

The plugin ships `IngameIME.dll`. It contains IngameIME and the C layer under `native/shim/`, and the whole file is distributed under the GNU LGPL 2.1. The full text is in [native/LICENSE-LGPL-2.1.txt](native/LICENSE-LGPL-2.1.txt). `IngameIME.dll` is a separate file beside the plugin, so you may rebuild and replace it; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

---

_Made with ♥️ by LgCuwukii_
