---
status: accepted
supersedes: ['0002']
---

# 为 XSOverlay Exodus 独立发布 BepInEx 6 CoreCLR 插件加载器

XSOverlay Exodus 把宿主从 Unity Mono 换成裁剪后的自包含 .NET 10。输入法仍需在 XSOverlay 进程内捕获键盘事件并操作键盘页。旧版 BepInEx 5 的入口随 Unity 消失，Beta 724 的运行时也禁用了常规 .NET startup hook。隔离探针补齐运行时 API 后，已执行 BepInEx 6 CoreCLR 插件的 `BasePlugin.Load()` 和 HarmonyX 补丁。

单独维护并发布 BepInEx 6 CoreCLR 的小型分支。保留标准插件声明、依赖与生命周期，将 XSOverlay 启动和运行时兼容集中在宿主适配层。所有插件共用一次进程入口和一份由加载器管理的 HarmonyX。IME 依赖加载器的公开发行包，其他作者可以独立构建和分发标准 CoreCLR 插件。

发布包直接覆盖 Steam 安装目录，先备份会被替换的文件。覆盖包包含从源安装生成的应用清单，应与目标安装的构建匹配。加载器检查安装组件和清单是否一致，并检查配套的 .NET 运行时。Beta 724 是首个验证目标，真实 SteamVR 会话仍需验收启动、加载和退出。

直接给 IME 配一个 Harmony 启动入口会把同样的启动适配留给其他插件。自建框架需要定义并维护新接口。沿用 BepInEx 6 CoreCLR 保留现有的插件开发方式，将新增维护集中到 Exodus 宿主。
