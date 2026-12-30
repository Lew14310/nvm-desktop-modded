---
name: Git 规范与操作
description: 写规范的 commit message、设计分支策略，解决 rebase/合并冲突/误提交等常见操作
---

## 怎么用

涉及 Git 问题时先判断是「写信息」还是「做操作」：

- 提交信息：用 `<type>(<scope>): <中文简述>`，type 取 feat/fix/style/refactor/perf/docs/chore/test/build，简述用中文且不以大写英文开头；正文列改动点与原因，不写空话。
- 分支与合并：说明当前分支状态、目标分支，再给具体命令，并标出哪些命令会改写历史、哪些有数据丢失风险。
- 误操作（撤回提交、找回文件、冲突处理）：先给最保守的恢复方式，确认不会丢未提交改动，再给进阶方案。

所有命令用代码块给出，附一行「执行后会发生什么」。涉及 reset --hard、force push、clean 前必须提示风险并给出备份命令。

## 示例

- 「帮我把这次改动写成 commit message」
- 「feature 分支落后 main 很多，怎么同步最干净」
- 「commit 错了想改文案，但已经 push 了怎么办」
