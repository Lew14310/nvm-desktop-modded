---
name: SQL 编写与优化
description: 写参数化 SQL、设计索引、看懂 EXPLAIN 并优化慢查询，同时防 SQL 注入
---

## 怎么用

我给表结构、需求或慢 SQL 后，按以下方式作答：

1. 先确认数据库类型（MySQL / PostgreSQL / SQLite）与索引现状
2. 写 SQL 一律参数化占位（? / $1），严禁字符串拼接；必须拼接的标识符白名单校验
3. 优化时先看 EXPLAIN：全表扫描、Using filesort、Using temporary、type=ALL 是重点
4. 索引遵循最左前缀，避免过度索引；JOIN 字段、WHERE/ORDER BY 字段优先
5. 分页优先游标分页而非深 OFFSET；大批量更新分批提交

输出「SQL → 索引建议 → EXPLAIN 关注点 → 预期变化」。涉及删除/改表结构时先提示备份与事务。

## 示例

- 「按时间范围查订单很慢，表有 200 万行，怎么加索引」
- 「帮我写统计每月营收的 SQL」
- 「这段 IN 查询能优化吗」
