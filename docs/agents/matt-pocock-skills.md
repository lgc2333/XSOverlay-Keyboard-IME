# Matt Pocock Skills 工作流相关指引

## Issue Tracker

本工作区不使用 Matt 的 Issue Tracker 配置。请按以下 Skill 与目录映射存放 Issues：

- `to-spec`：使用 `temp/specs/<YY>-<mm>-<dd>-<2-digit serial>_<topic>/` 作为基址，存放于 `spec.md`。
- `to-tickets`：使用对应 Spec 的目录作为基址（没有则参考 `to-spec` 的基址新建一个），各 Ticket 存放于 `tickets/<2-digit serial>-<ticket-topic>.md`。
- `wayfinder`：使用 `temp/wayfinder/<YY>-<mm>-<dd>-<2-digit serial>_<topic>/` 作为基址，Map 存放于 `map.md`，各 Ticket 存放于 `tickets/<2-digit serial>-<ticket-topic>.md`。
- 其他 Skills 则随便挑一个 `temp/` 下的目录即可。

本列表仅涉及 Issue Tracker 相关路径，其他不使用 Issue Tracker 的 Skill（如 `handoff`），遵循其自身指引即可。

## `implement-spec` 约束

- 除非用户明确要求，不要遵循 Skill 中使用 Git Worktree 与新建分支的指引，换成所有更改同时在同个工作区和当前分支中完成。你可能需要告诉每个子任务 Agent 尊重其他 Agent 的修改。
- `code-review` 按相关性与改动量把 Tickets 分组、分批执行，每组完成即审即修，避免把全部改动堆到最后一次性审查，也避免单个小 Ticket 逐个触发审查浪费额度。
