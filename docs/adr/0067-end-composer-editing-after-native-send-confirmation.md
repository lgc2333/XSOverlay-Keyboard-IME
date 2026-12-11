---
status: accepted
amends: ['0050', '0062']
---

# 原生发送成功回执结束 composer 编辑

发送前结束前台租约，让 XSOverlay 向原窗口提交正文。租约清理只撤销旧送键资格。VRChat 搜索框的现场复现中，插件在前台切换期间提前报告失败，取消发送的同时还让 composer 输入框失焦。

保留输入框焦点和草稿，直到 XSOverlay 发出 `KeyboardTextSent` 或成功的 `VRChatChatboxTextResult`，再结束编辑并清除发送提示。恢复前台和重放发送动作都发生在回执之前。真实失焦仍立即释放页面焦点，已结束的租约只由新的明确聚焦请求恢复。
