<!-- markdownlint-disable MD033 MD036 -->

# XSOverlay Keyboard IME

[简体中文](README.md) | [繁體中文](README.zh-TW.md) | **日本語** | [한국어](README.ko.md) | [English](README.en.md)

> [!NOTE]
> この文書は LLM が中国語版から翻訳しました。誤訳や、原文と語調が異なる表現が含まれている可能性があります。

XSOverlay の VR キーボードをシステムの IME に接続します。キーボードページの入力欄で未確定の文字列を入力し、その文字列と候補をキーボード上に表示します。候補はキー操作やクリックで選び、確定したテキストを入力欄へ書き戻します。

VRC ChatBox の機能も強化します。有効にして入力欄にフォーカスすると、本文を毎秒 1 回、頭上の吹き出しへ反映します。IME の未確定文字列は含みません。入力欄を空にするかフォーカスを外しても、吹き出しは残ります。送信に成功すると入力欄を空にします。文字数制限を超えた場合、全文を入力欄に保持し、吹き出しには短縮したプレビューを表示して、エラーを出します。

## 免責

本プロジェクトは、C# エコシステムに詳しくない開発者が AI を使って作りました。実装は粗く、すっきりしたコードを好む開発者には不親切かもしれません。申し訳ありません。整理する案や PR があれば歓迎します。よろしくお願いします。

## このプラグインを作った理由

VRChat での中国語入力について、プロジェクトの立ち上げ時に検討した 2 つの方法は、どちらも私の用途には不十分でした。

- [OVR Input Method Bridge](https://store.steampowered.com/app/3448100/OVR_Input_Method_Bridge/) は Microsoft 拼音と搜狗入力法にしか対応しておらず、どちらも普段あまり使いません。UI も使いにくく、ぎりぎり使える程度でした。
- [Tapi](https://booth.pm/zh-cn/items/7047187) は確かに入力しやすいのですが、Rime をベースにした独自の入力方式を内蔵し、システムの IME とは連携しません。普段から育ててきた辞書の移行も手軽ではありません。

また [OVR Toolkit](https://store.steampowered.com/app/1068820/OVR_Toolkit/) は仮想キーボードを内蔵していますが、パフォーマンスの問題が知られているため検討対象から外しました。中国語入力を扱えるか、コミュニティに既存の方法があるかは、私も検証していません。

ちょうどその頃、XSOverlay のキーボードに VRC ChatBox 機能があることに気づきました。そのキーボードをそのまま使い、システムの IME と連携させれば、育ててきた辞書も使い慣れた入力方法も引き継げると考えました。このプラグインはそこから始まりました。

### 追記

このプラグインを作ったあと、[OVR Overlay Translator](https://store.steampowered.com/app/4304620) にも IME 対応のキーボードがあることを知りました。もともと買ったのは翻訳機能を使うためです。バージョン 2.5.1 のキーボードを少し試してみました。内蔵 IME とシステムの IME の両方に対応していて、全体的によくできていると感じました。ただ、私の環境でシステムの IME を使うと、変換候補がリアルタイムで正常に表示されませんでした。ベータ版でも同じ問題が起きるかはわかりません。別のオーバーレイを使いたい方は、試してみてください。

その後、[FoxPanel](https://github.com/konkon-lab/FoxPanel) も見つけました。Cordis フレームワークを使った VR オーバーレイアプリで、中国語・日本語・韓国語を入力できるキーボードパネルが付いています。ざっと見たところ、現時点では Tapi と同じように内蔵の Rime 入力方式を使っているようです（中国語入力は Tapi と同じ「四葉草」を使っているようです）。このプロジェクトとは目指すところが違います。興味がある方はのぞいてみてください。私は Cordis がわりと好きですし（昔からなじみのある Koishi.js から生まれたフレームワークですから）、このプロジェクトにも期待しています。いつか私がプラグインを書いて、これもシステムの IME につなぐかもしれませんね〜（いろいろ理由をつけてたぶんやらないと思いますが、主に面倒くさがりなので）（そのうち作者自身がシステムの IME との連携を実装するかもしれませんね）。

### 開発者より

AI エージェントと最後の難しい不具合を直す中で、システムの IME を汎用的に接続するには、こんなにも多くの奇妙な事情を考慮する必要があるのだと気づきました。初期から妥協を迫られた問題もあれば、終盤に現れた複雑な境界条件もあります。汎用性を保ち、実装を複雑にしすぎないために、使い勝手をいくらか犠牲にせざるを得ませんでした。詳しくは、この README の「設計上のトレードオフ」と本リポジトリの ADR を参照してください。読むのが大変なら、AI に説明してもらってもかまいません。

このプラグインが最高の VR 入力ソリューションだとは言えません。すでに使いやすいものがあるのに、なぜこんな中途半端なものを作ったのかと、自分でも少し疑問に思い始めています。それでも、もう形にはなりました。困っていることを解決できそうで、これらの妥協による不便も受け入れられるなら、ぜひインストールして試してみてください。興味を持っていただけるだけでも、本当にありがたく、大きな支えと励みになります。

## 展示

<table>
  <tr>
    <td width="50%"><img width="100%" src="docs/assets/showcase-zh-weasel.png" alt="小狼毫が変換中"></td>
    <td width="50%"><img width="100%" src="docs/assets/showcase-jp-ms.png" alt="日本語 Microsoft IME が変換中"></td>
  </tr>
  <tr>
    <td align="center">小狼毫</td>
    <td align="center">日本語 Microsoft IME</td>
  </tr>
</table>

## 動作環境

### システム / ソフトウェアのバージョン

- Windows 10 または Windows 11、64 ビット。対応バージョンは [.NET 10 の対応 OS 一覧](https://github.com/dotnet/core/blob/main/release-notes/10.0/supported-os.md)を参照してください。
- 以下の XSOverlay バージョンに対応します。ほかのバージョンでも動作する可能性はありますが、未検証です。
  - **正式版**の [Build 728](https://steamcommunity.com/games/1173510/announcements/detail/712294570355853437) ～ [Build 734](https://steamcommunity.com/games/1173510/announcements/detail/680770007290872373) では、最新の v1.x を使用してください。テスト版に切り替える必要はありません。Build 734 でプラグインの読み込みを確認しました。この範囲のほかのバージョンでも動作する見込みです。
    v1.x は XSOverlay Exodus に対応した BepInEx 6 のフォーク、[BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay) を使用します。クイックインストールのアーカイブに含まれています。
  - 最新の v1.x はテスト版の Beta 724、Beta 726、[Beta 736](https://steamcommunity.com/games/1173510/announcements/detail/233787838991173228) にも対応します。Beta 725 でも動作する見込みですが、実機では未検証です。
  - テスト版の Beta 695 ～ Beta 702 と**正式版**の Build 702 では、[v0.1.2](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/tag/v0.1.2) を使用します。この旧バージョンのメンテナンスは行いません。  
    **インストール方法が最新版と異なります。** このバージョンのリリースノートに従ってインストールします。  
    このバージョンは BepInEx 5.4.23.6 x64 で動作を確認しました。ほかのバージョンも動作する可能性は高いですが、未検証です。クイックインストールのアーカイブには BepInEx 5.4.23.6 x64 が含まれています。
  - 正式版から Beta テスト版に切り替えるには、Steam ライブラリで XSOverlay を右クリックします。**プロパティ → ゲームバージョンとベータ**を開き、`beta` ブランチを選択します。Steam のアップデートが完了するまで待ちます。
- このプラグインはキーボードページに侵襲的な変更を加えます。他のプラグインとの互換性は未検証です。

### IME

- TSF を実装した IME のみ対応します。本リポジトリでは小狼毫（Rime Windows 版）、Microsoft 拼音、日本語 Microsoft IME で検証しています。ほとんどの IME はこのプロトコルに対応しているはずなので、不明な場合はプラグインをインストールして試してください。
- IME でインライン入力（inline preedit）を有効にする必要がある場合があります。無効だと候補しか表示されず、入力中のコードは見えません。
  - 検証では小狼毫で必須でした。小狼毫では `weasel.custom.yaml` に `style/inline_preedit: true` を設定します。

## インストール

### A. クイックインストール（プラグインローダーも一緒に入ります）

1. [最新リリース](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest)から `XSOverlayKeyboardIme-<バージョン>+BepInEx.zip` をダウンロードします。
2. XSOverlay を終了します。
3. アーカイブを展開します。
4. `Install-XSOverlayLoader.bat` をダブルクリックします。選択画面が表示された場合は、XSOverlay のインストール先を選びます。
5. XSOverlay を起動すれば使えます。

このアーカイブにはプラグイン、BepInEx-XSOverlay x64、対応する .NET ランタイムのコンポーネントが入っています。XSOverlay のインストール先に直接展開できます。インストーラーは置き換えるファイルをバックアップします。現行のインストーラーは Beta 724 を検証基準とし、それ以外のバージョンでは `unverified` と表示します。

### B. 手動インストール（BepInEx-XSOverlay を入れている場合）

1. [BepInEx-XSOverlay](https://github.com/lgc2333/BepInEx-XSOverlay) がインストールされていることを確認します。
2. [最新リリース](https://github.com/lgc2333/XSOverlay-Keyboard-IME/releases/latest)から `XSOverlayKeyboardIme-<バージョン>.zip` をダウンロードします。
3. XSOverlay を終了します。
4. `Modules\ApplicationCore\` に展開します。または展開したプラグインのフォルダを `Modules\ApplicationCore\BepInEx\plugins\` にコピーします。
5. XSOverlay を起動すれば使えます。

### インストール後

#### ファイルとログ

プラグインのファイルは `Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\` にあります。ログは `Modules\ApplicationCore\BepInEx\LogOutput.log` で、本プラグインの行は `[ime]` で始まります。

フォーカスが外れる場合やキー入力が消える場合は、同じ `BepInEx` フォルダ内の `config/BepInEx.cfg` を開きます。`[Logging.Disk]` の `LogLevels` に `Debug` を追加し、XSOverlay を再起動します。再現後、`[ime] [focus]` で始まるログを確認します。

#### XSOverlay の更新後

Steam で XSOverlay を更新したり、ゲームファイルの整合性を確認したりすると、ローダーが起動しなくなることがあります。インストールに成功すると、インストーラーと展開した一時フォルダが自動で削除されます。プラグインが動作しない場合は、ZIP を再度展開してからインストーラーを実行します。

#### アンインストール

アンインストールするには、XSOverlay を終了します。`Modules\ApplicationCore\BepInEx\plugins\XSOverlayKeyboardIme\` フォルダを削除します。ほかのプラグインがローダーを使用していない場合は、[ローダーの復元手順](https://github.com/lgc2333/BepInEx-XSOverlay#install)に従います。

#### 設定

変換中の文字列は既定で候補バーの左側に表示されます。入力欄の上に表示するには、XSOverlay の「キーボード → レイアウト」で `Preedit position` を `Above the text box` に設定してください。

## 設計上のトレードオフ

<!-- ユーザーの意外度が高い順 -->

この節の挙動は不具合に見えますが、意図したものです。

### 候補をクリックして選ぶには

変換中は先頭の 9 件に番号が付きます。現在の IME プロファイルでクリックが有効なら、3 番目の候補をクリックすると数字キーの 3 が送られます。10 件目以降には番号が付かず、クリックしてもキーは送られません。物理キーボードやキーボードページでも、普段の IME のキー割り当てで候補を選んだりページを送ったりできます。

#### 番号が付いていてもクリックできないのはなぜですか？

入力方式によっては数字がそのまま本文に入ります。誤入力を防ぐため、既定では[許可リスト](XSOverlayKeyboardIme/Takeover/CandidateAllowList.cs)にある IME プロファイルだけがクリックに対応します。リストにあってもキー割り当てを変更している場合は結果が変わります。まず数字キーで候補を選べるか確認してください。

プラグインを一度起動してから XSOverlay を終了します。`Modules/ApplicationCore/BepInEx/config/cc.lgck.xsoverlay.keyboardime.cfg` の `[CandidateClick]` を編集し、XSOverlay を再起動してください。

- `Enabled = true` でクリックを有効にします。`false` で完全に無効にできます。
- `OnlyAllowListed = true` では組み込みのプロファイルと自分で追加したプロファイルだけを許可します。`false` にすると識別できるすべての TSF テキストサービスを許可します。通常のキーボードレイアウトと識別できないプロファイルでは引き続きクリックできません。
- `ExtraAllowedInputMethods` は既定で空です。追加する IME に切り替え、`BepInEx/LogOutput.log` の同じ行にある `language`、`service`、`profile` の値を `言語ID:サービスGUID:プロファイルGUID` の順に入力します。言語 ID は `0x0804` のように 16 進数で指定します。`サービスGUID:プロファイルGUID` ならすべての言語に一致します。複数の項目はコンマかセミコロンで区切ります。

#### ページを送るには

IME が報告するページ番号は必ずしも正確ではないため、候補バーにはページ番号もページ送りのボタンもありません。横スクロールで見られるのは現在のリスト内だけです。ページを送るには IME のページ送りキーを使ってください。

私が使っている rime-frost（白霜拼音）の既定キーを例に挙げます：

- 数字キー、スペース：候補を選ぶ；`-`、`=`：ページ送り
- `↑`、`↓`：候補を移動；`←`、`→`：未確定文字列内でカーソルを移動；`[`、`]`：詞単位で選ぶ；など……

### キーの結果は IME とシステムの応答にそのまま従い、物理キーボードとほぼ同じになる

プラグインは通常のキーをシステムと入力方式へ渡し、結果はそれらが決めます。

組字中に入力方式を切り替えたとき、コードの破棄や元のコードの確定は入力方式が決めます。プラグインは追加のキーを送りません。名前とアイコンは通知や次のキーで更新するため、次の入力まで表示が変わらない場合があります。

Shift、Ctrl、Alt の押下と解放はすぐに Windows へ届きます。粘着、保持、解除の規則は XSOverlay に従います。キーボードを閉じるとこれらのキーを解放し、Caps Lock の状態は保持します。

キーボードページの Win は Win+Space だけに使います。単独ではスタートメニューを開かず、ほかの Win 組み合わせも実行しません。VR での入力中にデスクトップのウィンドウを誤って開くのを防ぎます。

代償として、入力方式自身の不具合もそのままキーボードに現れます。小狼毫（Weasel）を例にします。組字中に中英切り替えキーを押すと（Shift ではなく、システムの言語バーのアイコンをクリックするのと同じ操作）、組字は終わらないまま候補だけが消え、中国語モードに戻すとまた組字を続けられます。一方、Microsoft 拼音は切り替えると元のコードをそのまま確定します。非常に戸惑う挙動ですが、それは入力方式側の話で、プラグインが後始末をするものではありません。

### 入力方式と入力モードの切り替え

バーの右側に入力方式の名前とドロップダウンを表示します。中英切り替えキーは左 Alt の右隣に表示します。表示中はスペースキーの幅を狭め、非表示にすると元に戻します。キー列の幅は変わりません。

ドロップダウンには、すべての言語で有効になっている IME と通常のキーボード配列が並びます。項目の選択、または Win+Space で切り替えます。Windows の入力方式の共有設定により、デスクトップのウィンドウも一緒に切り替わる場合があります。現在の入力方式を取得できない場合は、薄暗い「未知输入法」と表示し、古いアイコンと選択マークを消します。一覧を取得できていれば、ドロップダウンから選択できます。

入力モード切り替えボタンは、入力方式の言語バーにある追加アイコンを 1 回クリックする操作を再現します。最終的な動作は各入力方式が決めるため、予期しない動作が起きる場合があります。たとえば、小狼毫は切り替えても組字を終了しません。物理キーボードでの実測でも同じ問題が起きたため、プラグインの対応範囲外です。

Microsoft 拼音と日本語 Microsoft IME は元のモード字形を表示します。ボタンをクリックするか、キーボードで入力方式の切り替えショートカットを使うと入力モードを切り替えられます（たとえば Shift を素早く 3 回タップします。最初の 2 回で押下の保持を有効にし、3 回目で解放することで、物理キーボードでの 1 回の Shift の押下と解放を再現します）。一部の古いシステムでは互換性の問題が生じる場合があります。過去の互換性テストは[アーカイブ](docs/archived/notes/input-mode-shell.md#支持范围)を参照してください。

### 入力欄がフォーカスを持たない間、入力方式の名前と中英切り替えキーが隠れる理由

入力欄がフォーカスを失うと、入力方式の情報には安定した出どころがなくなります。常に正しい値を取れないため、表示した内容はいつ実際と食い違ってもおかしくありません。当てにならない名前を出すより、隠したほうがましです。

名前は「次のキーを受け取る入力方式」を示し、入力欄にフォーカスがある間だけ表示します。中英切り替えキーは言語バーに追加のモードアイコンがある場合に表示します。元の画像を取得できない場合は固定表示を使い、US 配列では隠します。

### キーボードページの入力欄でしか効かない理由

組字には前面への移動とキーの代行が必要で、範囲を広げるとほかのウィンドウにも及びます。リスクが利点を上回るので、プラグインが奪うのはキーボードページ備え付けの入力欄のキーだけです。XSOverlay 内のほかの入力欄、デスクトップ、ほかのアプリは対象外で、今後も対応しません。

### 組字中に一時的に前面を奪う理由

組字ではキーを IME に渡す必要があり、その方法はグローバルなキー入力の模擬しかありません。模擬したキーは前面のウィンドウにしか届きません。

キーを送る前に、プラグインは隠しウィンドウを前面に出す操作を一度試し、終了後に前面を返します。失敗したキーは送らず、失敗を記録します。再試行はしません。

### 候補バーが空でも残る理由

候補がないときもバーは消えません。キーボードウィンドウの高さが変わらないので、入力中にキーボードが上下しません。

組字は入力のたびに始まり、終わります。バーが内容に合わせて出たり消えたりすると、そのたびに高さが変わり、VR では負担になります。

### 組字中に送信キーが灰色になる理由

組字中の文字列は一時的に入力欄に入ります。キーボードページは入力欄が空でないと送信キーを押せるようにするので、断りもなくピンインが送られてしまいます。そこでプラグインは組字中は送信キーを押せない状態へ戻します。確定または取り消しで元に戻ります。

## ビルド

.NET SDK 10 以降、PowerShell 7、Node.js、pnpm、CMake、Visual Studio の C++ ビルドツールが必要です。

先に上流のソースを取得し、ネイティブライブラリをビルドします：

```powershell
git submodule update --init
pwsh native/build.ps1
```

次にキーボードページのスクリプトをビルドします。

```powershell
pnpm --dir web install --frozen-lockfile
pnpm --dir web build
```

BepInEx-XSOverlay をビルドします。

```powershell
dotnet build BepInEx-XSOverlay/Runtimes/NET/BepInEx.NET.CoreCLR -c Release `
  -p:XSOverlayCoreCLR=true -p:GeneratePackageOnBuild=false `
  "-p:BuildDir=$PWD/BepInEx-XSOverlay/bin"
```

次にプラグインをビルドします：

```powershell
dotnet build -c Release
```

BepInEx-XSOverlay を導入済みの XSOverlay に、プラグインとネイティブライブラリを入れます。先に XSOverlay を終了します。

```powershell
dotnet build -c Release -p:DeployToGame=true
```

リポジトリで設定済みの XSOverlay のパスは `D:\SteamLibrary\steamapps\common\XSOverlay_Beta` です。XSOverlay が別の場所にある場合は、`GameDir` プロパティでパスを指定します：

```powershell
dotnet build -c Release -p:DeployToGame=true -p:GameDir="D:\Steam\steamapps\common\XSOverlay_Beta"
```

配布用のアーカイブをビルドします：

```powershell
pwsh scripts/pack.ps1
```

`dist/XSOverlayKeyboardIme-<バージョン>.zip`（プラグインのみ）と `dist/XSOverlayKeyboardIme-<バージョン>+BepInEx.zip`（プラグインと BepInEx）を書き出します。スクリプトはリポジトリの `GameDir` を使います。別のフォルダでビルドするには `-GameDir` を渡します。

既定では、サブモジュールからローダー単体のアーカイブをビルドします。ローカルの .NET ランタイム ZIP は `-RuntimeArchive` で指定できます。既存のローダー ZIP は `-LoaderArchive` で指定し、`-LoaderSha256` で検証します。

## 謝辞

- [Windmill-City/IngameIME-Common](https://github.com/Windmill-City/IngameIME-Common)、[Windmill-City/IngameIME_Win32](https://github.com/Windmill-City/IngameIME_Win32)：TSF の入力コンテキストとコンポジションのコールバック。この依存は本リポジトリの C シムと一緒に `IngameIME.dll` へ組み込まれ、全体を LGPL 2.1 で配布します。[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) を参照してください。
- DeepSeek V4.1 Flash & DeepSeek Harness、GPT 6.1 Sol & GPT 6.2 Sol & Codex：本プロジェクト全体をぽっちゃりクジラママと小さなドラゴン娘が構築しました。

## スポンサー

**[スポンサーになる](https://lgck.cc/sponsor)**

支援してくださる皆様に感謝します！皆様の支援が、創作を続ける力になります！

## 連絡先

- QQ：3076823485
- QQ グループ：[168603371](https://qm.qq.com/q/EikuZ5sP4G)
- Telegram：[@lgc2333](https://t.me/lgc2333)
- メール：<lgc2333@126.com>

## ライセンス

プラグインのコードは MIT ライセンスで配布します。全文は [LICENSE](LICENSE) にあります。

プラグインは `IngameIME.dll` を同梱します。これには IngameIME と `native/shim/` の C レイヤーが含まれ、ファイル全体を GNU LGPL 2.1 で配布します。全文は [native/LICENSE-LGPL-2.1.txt](native/LICENSE-LGPL-2.1.txt) にあります。`IngameIME.dll` はプラグインの隣にある独立したファイルなので、ビルドし直して差し替えられます。方法は [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) を参照してください。

---

_Made with ♥️ by LgCuwukii_
