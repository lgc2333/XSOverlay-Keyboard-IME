<!-- markdownlint-disable MD033 MD036 -->

# XSOverlay Keyboard IME

[简体中文](README.md) | **繁體中文** | [日本語](README.ja.md) | [한국어](README.ko.md) | [English](README.en.md)

> [!NOTE]
> 本文的簡繁轉換由 LLM 完成。您可能會遇到部分詞語表述不同的情況。

給 XSOverlay 的 VR 鍵盤接上系統輸入法：在鍵盤頁的輸入框裡組字，組字串與候選顯示在鍵盤上，用按鍵或點選來選詞，提交後寫回輸入框。

以及 VRC ChatBox 功能增強：開啟它並聚焦輸入框後，正文每秒更新一次頭頂氣泡（不包括預編輯），清空或失焦保留氣泡，傳送成功後清空輸入框。正文超限時保留本機全文，氣泡顯示截短預覽並報錯。

## 聲明

本專案由一個不了解 C# 生態的開發者全程使用 AI 建構。程式碼實作可能會有些髒，可能對有潔癖的開發者非常不友善，在這裡我說一聲抱歉。如果你有清理程式碼中這類問題的想法，也歡迎提出方案或 PR，感謝。

## 為什麼做這個插件

VRChat 裡的中文輸入，專案立案時探索過的兩個方案都不夠用。

- [OVR Input Method Bridge](https://store.steampowered.com/app/3448100/OVR_Input_Method_Bridge/)：只支援微軟拼音和搜狗輸入法，兩個我都不常用，介面也太不順手，所以只算勉強湊合能用。
- [Tapi](https://booth.pm/zh-cn/items/7047187)：雖然輸入體驗確實不錯，但是它內建一套以 Rime 為基礎的輸入方案，不與系統輸入法打通，依習慣養出來的詞庫要帶過去也不太方便。

另有 [OVR Toolkit](https://store.steampowered.com/app/1068820/OVR_Toolkit/)，內建虛擬鍵盤，但已知有效能問題，因此未納入考慮；它能否輸入中文、社群有無現成方案，我未實測。

正巧我注意到 XSOverlay 的鍵盤有個 VRC ChatBox 的功能，於是我就順勢有了這個想法：可以直接借用它的鍵盤，然後把它接上系統輸入法，養好的詞庫、熟悉的輸入習慣就能直接搬過來用。這個插件由此開始。

### 後記

在做這個插件之後，我發現 [OVR Overlay Translator](https://store.steampowered.com/app/4304620) 也有輸入法鍵盤可用，雖然我買來只是用它的本職功能，也就是翻譯。簡單試用了一下（版本 2.5.1），它同時支援使用內建輸入法與呼叫系統輸入法，整體感覺做得滿完善的。但是它在我的裝置上呼叫系統輸入法時，無法正常即時顯示候選。不清楚 Beta 版本是否有這個問題。如果你有興趣，可以去試試看，如果你不想用 XSOverlay 的話。

另外之後我發現了 [FoxPanel](https://github.com/konkon-lab/FoxPanel)，是一個以 Cordis 框架為基礎的 VR Overlay 應用程式，其中內建可以打 CJK 的鍵盤面板。不過粗略看了一下，目前它的輸入也是使用內建 Rime 的方案，類似 Tapi（好像中文部分和 Tapi 一樣用的是四葉草方案），和本專案定位不同。有興趣的朋友可以去看看。我對 Cordis 還是挺有好感的（畢竟是出自 Koishi.js 的框架，老朋友），也很看好這個專案，說不定哪天我會寫一個插件把它也接上系統輸入法呢~（雖然很可能因為各種原因不會去做，主要是懶）（說不定哪天專案作者也有可能自己去寫一個接上系統輸入法的實作呢）

### 開發者註

在和 AI Agent 修最後幾個疑難 Bug 的時候我才意識到，做出一個依賴公用 API 接上系統輸入法的通用方案原來要考慮這麼多奇奇怪怪的事情——不管是專案初期就冒出來需要向它妥協的問題（例如候選與翻頁），還是最後出現的一系列複雜競態與邊界情況……沒辦法，為了通用性與工程實作上的複雜度，只能犧牲使用者體驗來換取它們了：具體可以看 README 下的設計取捨一節，以及本儲存庫的 ADR（懶得看可以讓 AI 講給你聽）。

我不敢說本插件是最好的 VR 輸入法解決方案，我也有點開始懷疑，明明已經有很好用的東西了，我為什麼還要做這麼個不倫不類的東西。但既然做都做出來了，如果它看起來能解決你的痛點，你也能接受因這些妥協而帶來的不便，不妨裝上試試看。如果你對這個插件有興趣，我會非常感謝你，你的喜歡是對我莫大的支持和鼓勵。

## 展示

<table>
  <tr>
    <td width="50%"><img width="100%" src="docs/assets/showcase-zh-weasel.png" alt="小狼毫組字中"></td>
    <td width="50%"><img width="100%" src="docs/assets/showcase-jp-ms.png" alt="微軟日文輸入法組字中"></td>
  </tr>
  <tr>
    <td align="center">小狼毫</td>
    <td align="center">微軟日文</td>
  </tr>
</table>

## 執行需求

### 系統 / 軟體版本

- Windows 10 或 Windows 11，64 位元。具體版本見 [.NET 10 支援清單](https://github.com/dotnet/core/blob/main/release-notes/10.0/supported-os.md)。
- 適用於下列版本的 XSOverlay，其他版本可能可以使用但未經驗證。
  - **正式版** [Build 728](https://steamcommunity.com/games/1173510/announcements/detail/712294570355853437) 至 [Build 734](https://steamcommunity.com/games/1173510/announcements/detail/680770007290872373) 請使用最新 v1.x 版本，無需切換到測試版。已確認 Build 734 可以載入插件，此範圍內的其他版本預計可用。
    v1.x 使用適配 XSOverlay Exodus 的 BepInEx 6 分支 [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay)。（快速安裝的壓縮檔已包含它）
  - 最新 v1.x 版本也適用於測試版 Beta 724、Beta 726 和 [Beta 736](https://steamcommunity.com/games/1173510/announcements/detail/233787838991173228)。Beta 725 預計可用，尚未實測。
  - 測試版 Beta 695 ~ Beta 702 與**正式版** Build 702 請使用 [v0.1.2](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/tag/v0.1.2)。此歷史版本將不會被維護。  
    **請注意，其安裝方式與最新版不同！** 請依該版本的發布說明安裝。  
    此版本實測時使用 BepInEx 5.4.23.6 x64 版本，其他版本很可能可用但未經驗證。（快速安裝的壓縮檔已包含它）
  - （註）如果你想從正式版切換到 Beta 測試版，在 Steam 收藏庫中按滑鼠右鍵點選 XSOverlay，開啟 **內容… → 遊戲版本與測試版**，選擇 `beta` 分支，等待 Steam 更新完成。
- 本插件對鍵盤頁做了一些侵入性修改，與其他插件的相容性尚未驗證。

### 輸入法

- 僅支援實作了 TSF 的輸入法。本儲存庫使用小狼毫（Rime Windows 版）、微軟拼音與微軟日文輸入法驗證。（大部分輸入法理應都支援這個協定，如果不確定可以裝上插件親自試試）
- 輸入法可能需要開啟行內預編輯，否則只看得到候選，看不到正在輸入的編碼。
  - 實測小狼毫必需，須在 `weasel.custom.yaml` 中設定 `style/inline_preedit: true`。

## 安裝

### A. 快速安裝（連同插件載入器一起安裝）

1. 從 [最新 Release](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest) 下載 `XSOverlayKeyboardIme-<版本>+BepInEx.zip`。
2. 結束 XSOverlay。
3. 解壓縮壓縮檔。
4. 按兩下 `Install-XSOverlayLoader.bat`。如果跳出目錄選擇視窗，請選擇 XSOverlay 安裝目錄。
5. 啟動 XSOverlay 即可開始使用。

這個壓縮檔裡是插件加 BepInEx-XSOverlay x64，以及配套的 .NET 執行階段元件。可以直接解壓縮到 XSOverlay 安裝目錄。安裝指令碼會備份要取代的檔案。目前的指令碼以 Beta 724 為驗證基準，在其他版本上會顯示 `unverified` 提示。

### B. 手動安裝（如果你安裝過 BepInEx-XSOverlay）

1. 確認已安裝 [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay)。
2. 從 [最新 Release](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest) 下載 `XSOverlayKeyboardIme-<版本>.zip`。
3. 結束 XSOverlay。
4. 把插件包解壓縮進 `Modules\ApplicationCore\`，或把解壓縮出的插件資料夾複製到 `Modules\ApplicationCore\BepInEx\plugins\`。
5. 啟動 XSOverlay 即可開始使用。

### 裝好之後

#### 檔案與日誌

插件檔案在 `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\`。日誌在 `Modules\ApplicationCore\BepInEx\LogOutput.log`，本插件寫入的行以 `[ime]` 開頭。

排查失去焦點或按鍵遺失時，在同一 `BepInEx` 目錄的 `config/BepInEx.cfg` 中給 `[Logging.Disk]` 的 `LogLevels` 加上 `Debug`，再重啟 XSOverlay。重現後查看以 `[ime] [focus]` 開頭的日誌。

#### 本體更新之後

Steam 更新 XSOverlay 或驗證遊戲檔案完整性後，載入器可能失效。安裝成功後，安裝程式和解壓縮出的暫存目錄會自動刪除。如果插件沒有生效，請重新解壓縮 ZIP，再執行安裝程式。

#### 解除安裝

要解除安裝插件，先結束 XSOverlay。刪除 `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\` 資料夾。若沒有其他插件使用載入器，可以依[載入器的還原說明](https://github.com/lgc2333/BepInEx-XSOverlay#install)移除載入器。

#### 設定

組字串預設顯示在候選列左側。要移到輸入框上方，在 XSOverlay 的「鍵盤 → 版面配置」中將 `Preedit position` 設為 `Above the text box`。

## 設計取捨

<!-- 依使用者的意外程度由高到低排序 -->

本節的行為看起來像故障，其實是有意為之。

### 怎麼點選候選

組字時，候選列給前九項標上數字。目前的輸入法允許點選時，點第 3 項就相當於按數字鍵 3。第十項起沒有數字，點了也不會送出按鍵。選詞和翻頁始終可以用實體鍵盤或鍵盤頁上的按鍵，具體鍵位由輸入法決定。

#### 有數字，為什麼點了沒反應？

有些輸入方案會把數字寫進正文。為了避免誤輸入，預設只對[白名單](XSOverlayKeyboardIme/Takeover/CandidateAllowList.cs)裡的輸入法設定檔開放點選。即使在名單裡，改過選詞鍵也可能得到不同的結果。先用鍵盤試一下數字鍵能否選詞。

要調整設定，先執行一次插件，再退出 XSOverlay。開啟 `Modules/ApplicationCore/BepInEx/config/cc.lgck.xsoverlay.keyboardime.cfg`，修改 `[CandidateClick]` 後重新啟動。

- `Enabled = true` 開啟點選。改成 `false` 可完全關閉。
- `OnlyAllowListed = true` 只允許內建和自行新增的設定檔。改成 `false` 可放行所有能辨識的 TSF 文字服務。一般鍵盤配置和無法讀取的設定檔仍不能點選。
- `ExtraAllowedInputMethods` 預設留空。切換到要新增的輸入法，在 `BepInEx/LogOutput.log` 裡找到同一行的 `language`、`service` 和 `profile`，按 `語言ID:服務GUID:設定檔GUID` 填入這三個值。語言 ID 用十六進位，如 `0x0804`。寫成 `服務GUID:設定檔GUID` 會符合所有語言。多筆用逗號或分號隔開。

#### 怎麼翻頁

輸入法回報的頁碼並不總是可靠，候選列不顯示頁碼，也沒有翻頁按鈕。橫向捲動只瀏覽目前的清單。要翻頁，請按輸入法的翻頁鍵。

以我正在使用的 rime-frost（白霜拼音）方案的預設鍵位為例：

- 數字鍵、空格：選候選；`-`、`=`：翻頁
- `↑`、`↓`：換候選；`←`、`→`：移動組字串裡的游標；`[`、`]`：以詞定字；等等……

### 按鍵結果誠實遵守輸入法和系統回應，和使用實體鍵盤盡量一致

插件把普通按鍵交給系統以及輸入法，結果由它們決定。

組字中換輸入法，丟棄編碼或提交原始碼都由輸入法決定，插件不補按鍵。名字與圖示隨通知或後續按鍵更新，可能到下一次按鍵才更新。

Shift、Ctrl、Alt 的按下與放開即時送到系統，黏滯、保持和解除規則跟隨 XSOverlay。關閉鍵盤時放開這些鍵，Caps 鎖定狀態不變。

鍵盤頁的 Win 只用於 Win+空格，單按不會開啟開始功能表，其他 Win 組合鍵不會執行，避免 VR 打字時誤開桌面視窗。

代價是輸入法自己的毛病也會原樣落到鍵盤上。以小狼毫為例：組字中按中英切換鍵（相當於點選系統語言列圖示來切換中英，非使用 Shift），小狼毫會不結束組字，但是候選消失，切回中文模式又能繼續組字。但是微軟拼音切換後就會原樣提交原始碼。這個行為非常令人困惑，但那是它自己的事情，插件不替它收尾。

### 輸入法與輸入模式切換

候選列右側顯示輸入法名字和下拉框，中英切換鍵位於左 Alt 右側，顯示時空格縮短，隱藏時恢復，鍵盤列寬不變。

VR 鍵盤使用系統輸入法，下拉框列出所有語言中已啟用的輸入法和一般鍵盤配置，選取即可切換，也可使用 Win+空格。Windows 的共用輸入設定可能讓桌面視窗的輸入法一起變化。無法讀取目前輸入法時顯示較暗的「未知输入法」，清除舊圖示和選取標記，清單可用時仍可下拉選擇。

輸入模式切換按鈕的原理是模擬點選一次輸入法的語言列附加圖示。最終行為以各輸入法自己的行為為準，所以可能會出現一些奇怪的問題：例如小狼毫點選切換之後不會結束組字，實測使用實體鍵盤仍然有這個問題，所以不在本插件需要管的範圍內。

微軟拼音和微軟日文輸入法顯示原始模式字形，點選按鈕即可切換輸入模式，也可以直接在鍵盤上按輸入法對應的切換快速鍵（例如快速按三下 Shift，按三下是因為需要連按兩下啟用保持按住的狀態，然後解除按下狀態，來模擬實體鍵盤上一次 Shift 的按下與放開）。部分舊系統可能不相容，歷史相容性測試見[歸檔記錄](docs/archived/notes/input-mode-shell.md#支持范围)。

### 為什麼輸入法名字和中英切換鍵在輸入框非焦點狀態下隱藏

輸入框失去焦點後，輸入法資訊就沒有穩定的來源。插件拿不到一個能一直作準的值，顯示出來隨時可能對不上實際，所以乾脆隱藏。

名字說的是「此刻按下的鍵會送進哪個輸入法」，有焦點時才顯示。中英切換鍵依語言列附加圖示的有無顯示，無法讀取原圖時使用固定佔位，美式配置隱藏。

### 為什麼只在鍵盤頁的輸入框裡生效

組字要搶前景、替你按鍵，範圍一放寬就會管到別的視窗，風險比收益大。所以插件只接管鍵盤頁內建輸入框裡的按鍵，XSOverlay 裡的其他輸入框、桌面、別的應用程式都不接管，以後也不打算支援。

### 為什麼組字時會短暫搶走前景

組字要把按鍵送進輸入法，只有一條路：模擬全域按鍵。而模擬按鍵只會送到前景視窗。

送鍵前，插件嘗試把自己的隱藏視窗提到前景，結束後歸還前景。切換失敗時，本次按鍵不會送出，插件會記錄失敗，不會重試。

### 為什麼候選列空著也在

候選列不顯示候選時也不消失。鍵盤視窗的高度因此不變，打字時鍵盤不會上下跳。

組字會在每次按鍵後開始或結束。候選列如果隨內容出現和消失，鍵盤就會反覆改變高度，VR 裡很難受。

### 為什麼組字時傳送鍵是灰的

組字串暫時放在輸入框裡，鍵盤頁見輸入框非空就會讓傳送鍵可點，不打一聲招呼就能把拼音送出去。所以插件在組字期間把它壓回停用。提交或取消後恢復正常。

## 建置

需要 .NET SDK 10 或以上版本、PowerShell 7、Node.js、pnpm、CMake，以及 Visual Studio 的 C++ 建置工具。

先取得上游原始碼，再編譯原生函式庫：

```powershell
git submodule update --init
pwsh native/build.ps1
```

接著建置鍵盤頁指令碼。

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web build
```

建置 BepInEx-XSOverlay。

```powershell
dotnet build BepInEx-XSOverlay/Runtimes/NET/BepInEx.NET.CoreCLR -c Release `
  -p:XSOverlayCoreCLR=true -p:GeneratePackageOnBuild=false `
  "-p:BuildDir=$PWD/BepInEx-XSOverlay/bin"
```

然後編譯插件：

```powershell
dotnet build -c Release
```

把插件與原生函式庫一起安裝進已安裝 BepInEx-XSOverlay 的 XSOverlay。先結束 XSOverlay。

```powershell
dotnet build -c Release -p:DeployToGame=true
```

儲存庫設定的 XSOverlay 位置為 `D:\SteamLibrary\steamapps\common\XSOverlay_Beta`。XSOverlay 不在該位置時，用 `GameDir` 屬性指定路徑：

```powershell
dotnet build -c Release -p:DeployToGame=true -p:GameDir="D:\Steam\steamapps\common\XSOverlay_Beta"
```

產出發布壓縮檔：

```powershell
pwsh scripts/pack.ps1
```

它在 `dist/` 寫出 `XSOverlayKeyboardIme-<版本>.zip`（只有插件）與 `XSOverlayKeyboardIme-<版本>+BepInEx.zip`（插件加 BepInEx）。腳本用 csproj 裡的 `GameDir`，要換路徑就傳 `-GameDir`。

預設從子模組建置獨立載入器套件。用 `-RuntimeArchive` 可以提供本機 .NET 執行階段 ZIP。已有載入器套件時，用 `-LoaderArchive` 指定 ZIP，用 `-LoaderSha256` 驗證它。

## 致謝

- [Windmill-City/IngameIME-Common](https://github.com/Windmill-City/IngameIME-Common)，[Windmill-City/IngameIME_Win32](https://github.com/Windmill-City/IngameIME_Win32)：TSF 輸入上下文與組字回呼。此相依項目與本儲存庫的上層 C 薄殼一起編進 `IngameIME.dll`，整份依 LGPL 2.1 散布，見 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
- DeepSeek V4.1 Flash & DeepSeek Harness，GPT 6.1 Sol & GPT 6.2 Sol & Codex：本專案全程由大肥魚媽媽與小龍娘建構。

## 贊助

**[贊助我](https://lgck.cc/sponsor)**

感謝大家的贊助！你們的贊助將是我繼續創作的動力！

## 聯絡

- QQ：3076823485
- QQ 群：[168603371](https://qm.qq.com/q/EikuZ5sP4G)
- Telegram：[@lgc2333](https://t.me/lgc2333)
- 電子郵件：<lgc2333@126.com>

## 許可

插件程式碼依 MIT 許可證散布，全文見 [LICENSE](LICENSE)。

插件隨套件散布 `IngameIME.dll`。它包含 IngameIME 與 `native/shim/` 的 C 薄殼，整份依 GNU LGPL 2.1 散布，全文見 [native/LICENSE-LGPL-2.1.txt](native/LICENSE-LGPL-2.1.txt)。`IngameIME.dll` 是插件旁邊的獨立檔案，可以自行重新編譯並替換，做法見 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

_Made with ♥️ by LgCuwukii_
