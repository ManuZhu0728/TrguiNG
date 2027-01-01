# TrguiNG EE 开发路线图

以 [WebUI Beta1](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta1) 为起点，采用方案 A 分批发布。第二阶段的四项功能进入 Beta2，第三阶段的三项进入 Beta3，第四阶段的功能进入 Beta4。Beta5 集中修复试用和审阅中发现的问题。Beta6 将关联任务移到主列表，站点和错误统一从侧栏筛选。Beta7 将关联筛选移到列表上方，调整 Tracker 速度显示，优化大列表性能。正式版 `1.5.1-r2` 沿用 Beta7 的功能，同时提供 WebUI 和桌面安装包。版本号与发版格式见[设计与发布约定](EE_DESIGN.md)。

## 优先级和分期

排序先看用户反馈、能省下多少重复操作、误操作的后果。收益相近时，优先做能复用已有组件的功能。按使用场景划分阶段，方便把同一套测试数据用在相关功能上。每项可独立合并，一个阶段可以发多个测试版。

| 编号 | 功能 | 优先理由 | 阶段 |
| --- | --- | --- | --- |
| 1 | 仅删除无其他任务引用的数据 | [#10](https://github.com/ManuZhu0728/TrguiNG/issues/10) 的主要诉求，误删后果最大，需要单独验证 | 二 |
| 7 | 辅种关系展示 | 复用第 1 项的文件匹配结果，清理前可查看哪些任务共用数据 | 二 |
| 2 | 复制名称、保存目录和完整路径 | WebUI 整理文件时常用，已有多选和剪贴板逻辑 | 二 |
| 3 | 已暂停下细分已完成、未完成 | 批量恢复做种时避免启动未完成的下载，沿用现有筛选 | 二 |
| 4 | 复用已有下载目录并显示目标空间 | 添加和移动都能受益，减少手输路径和选错盘 | 三 |
| 5 | 拖入多个种子只确认一次 | 大批量导入时节省最多点击，可复用文件选择器 | 三 |
| 6 | 批量追加、移除标签 | 避免把不同任务的原有分类混在一起 | 三 |
| 9 | 按主 Tracker 筛选和汇总上传速度 | 看清当前分类下各站点的任务数与上传速度 | 四 |
| 10 | 批量替换 Tracker 域名 | 站点迁移时保留每个任务自己的路径、密钥和分层 | 四 |
| 11 | 多链接添加间隔 | 允许按需放慢连续添加，默认不等待 | 四 |

保留原功能编号。第 1、7 项一起验收文件路径判断，第 2、3 项可并行开发。第 4、5 项共用添加窗口，第 6 项可独立开发。第 8 项在 Beta5 试用后移除，站点和错误统一从侧栏筛选。第 9 项检查分组统计，第 10 项单独检查实际写入的 Tracker 列表，第 11 项独立检查请求间隔。

## 开发基线

[WebUI Beta2](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta2)、[Beta3](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta3)、[Beta4](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta4)、[Beta5](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta5)、[Beta6](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta6)、[Beta7](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta7) 和正式版 `1.5.1-r2` 均基于上游 [125698f](https://github.com/openscopeproject/TrguiNG/commit/125698f7bd05efd7f9522f518b36d26a2d797690)。

每次同步先核对 `upstream/master` 的增量，尤其是同一组件的改动。在 [ee-version.json](../ee-version.json) 记录合入的上游提交。保持 WebUI 优先，复用现有交互和[翻译机制](../src/i18n/README.md)。

## 第二阶段 · 种子管理与清理（Beta2）

### 1. 仅删除无其他任务引用的数据

在[删除确认框](../src/components/modals/remove.tsx)中提供三个互斥选择。保留前两项现有入口和偏好，新选项由用户主动选择。

| 选择 | 确认后的行为 |
| --- | --- |
| 仅移除任务 | 保留所有文件 |
| 同时删除数据 | 按现有行为删除所选任务及数据，`Shift+Delete` 预选此项 |
| 仅删除无其他任务引用的数据 | 移除全部所选任务。若某个任务的文件仍被其他任务使用，保留该任务的全部文件 |

**只检查当前 Transmission 实例**。选中范围来自当前列表，引用范围包括暂停任务和被搜索、标签、站点筛选隐藏的任务。站点数量、外部做种人数和其他下载器均不参与判断。

**实现方式**

1. 从 [ServerContext](../src/components/server.tsx) 读取本次选中的 ID。选择第三项时，通过 [RPC 客户端](../src/rpc/client.ts) 重新批量查询当前实例的 `id`、`name`、`status`、`downloadDir`、`files`。不把文件清单加入常规轮询。
2. 用 `downloadDir` 和 `files[].name` 组合服务端文件路径，排除整批选中 ID 后检查其余任务的引用。仅凭种子同名或保存目录相同无法判断共享。任一文件仍被引用时保留该任务的整份数据。无法核实时，在确认框说明并保留数据。
3. 确认前显示两组数量，例如「移除 8 个任务，其中 3 个保留数据，5 个同时删除数据」。确认后复用 [useRemoveTorrents](../src/queries.ts)，分别对非空分组发送 `delete-local-data=false` 和 `true`。Transmission 按任务删除，不能在一次请求中只删除某个任务的部分文件。

**验收方法**

先用模拟 RPC 核对实际请求中的 ID 和删除标志。文件级验证使用独立样例数据。

| 测试场景 | 选择第三项后的预期 |
| --- | --- |
| A、B 共用文件，只选 A，B 暂停或被筛选隐藏 | 移除 A，保留文件 |
| 同时选 A、B，已无其他引用 | 两个任务均可连数据删除 |
| 同名不同目录，或同目录但文件完全不同 | 不互相保护 |
| 多文件任务只有一个文件与未选中任务重叠 | 保留整个任务的数据 |
| A 包含 x、y，B 包含 y，C 包含 x，只选 A、B | C 仍引用 x，保留 A 的全部文件。为保留 y，也保留 B 的数据 |
| 检查完成前取消，新增同路径任务后再次勾选 | 重新查询，按新的共享关系保留数据 |
| 同批选中共享任务和独占任务 | 两组 ID 互不重复，动作与确认摘要一致 |
| RPC 缺少文件清单或保存目录，无法排除其他引用 | 提示无法核实，整批保留数据 |
| 尚未取得元数据的磁力任务返回空清单 | 保留该任务的数据，其他任务照常检查 |
| 所选任务均保留数据 | 按钮显示「移除」，只发送 `delete-local-data=false` |
| 取消确认框或未选中任务 | 不发删除请求。切换选项后取消不改变原偏好 |
| 启用「记住选择」后按 `Shift+Delete` | 快捷键预选不改变偏好。明确取消勾选并确认后，普通删除默认保留数据 |

参考 [jayzcoder 的删除选项](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/modals/remove.tsx#L63-L129)、[Transmission 删除接口](https://github.com/transmission/transmission/blob/4.0.6/docs/rpc-spec.md#L474-L479)及[特殊字符路径问题](https://github.com/openscopeproject/TrguiNG/pull/358)。老版按目录和种子名称计数，EE 要覆盖部分文件重合的情况。

### 7. 辅种关系展示

生产环境抽查和 Beta6 交互说明见 [Beta5 实测记录](EE_BETA5_TESTING.md)。5,000 和 10,000 个模拟任务的刷新、排序及全选耗时见[大列表性能测试](EE_PERFORMANCE.md)。

右键任务表头开启「关联任务数」，右键侧栏开启「辅种状态」。两项默认关闭。计数包含当前任务，独占为 1。依据是当前实例的文件路径，计数与站点数、在线做种数无关。

侧栏的「共用数据」「独占数据」始终按当前实例的全部任务统计。独占任务显示普通数字 1。点击大于 1 的关联任务数，或在常规详情中查看关联任务，主列表只列出与来源直接共用文件的其他任务。

表头上方显示来源、主 Tracker 和「返回」。可以在「全部」「完全重合」「部分重合」之间切换。只有一种重合情况时，直接显示类型和数量。列表保留已有列的相对顺序和宽度，临时加入重合情况和共用文件数。搜索和 Tracker 分布可进一步筛选关联结果，点击其他侧栏分类直接切回全局。点击「返回」恢复最初的搜索、筛选、表格设置和滚动位置。

列表和侧栏共用[文件匹配逻辑](../src/torrentRelations.ts)。同一任务内的重复路径只计一次。部分任务缺少字段时，已知共享数量显示为下限（如 `≥3`），无法确认独占的任务显示 `—`，不计入独占筛选。隐藏侧栏后，仅在「关联任务数」列可见、辅种筛选仍生效或关联详情打开时更新展示数据。选择保护性删除时单独刷新。

**验收** A、B 的路径完全相同，C 只与它们共用一个文件，D 独占。前三项都显示 3，D 显示 1。点击 A 的 3，只列出 B（完全重合）和 C（部分重合），侧栏仍显示共用 3、独占 1。筛选部分重合后全选，只选中 C。点击 C 的 3，只显示「部分重合 (2)」。返回后重新定位到 A。未取得文件清单的任务不标为独占。参考[旧版用户需求 #66](https://github.com/jayzcoder/TrguiNG/issues/66)。

### 2. 批量复制

将[任务右键菜单](../src/components/tables/torrenttable.tsx)的复制操作收进一个子菜单。保留 `Ctrl+C` 复制磁力链接，新增名称、保存目录、完整路径。多选时每行一项，相同值去重。完整路径由服务端保存目录和任务名称拼接。[目录树](../src/components/filters.tsx)在悬停时显示复制路径按钮。复制 Hash 可等后续需求明确再加。

**验收** 选中三个任务，其中两个在同一目录。复制保存目录得到两行，复制不同的完整路径得到三行。目录树和右键菜单复制同一目录时结果一致，根目录保留末尾的斜杠。单击目录复制按钮不改变筛选。参考[旧版复制逻辑](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/tables/torrenttable.tsx#L540-L575)和[上游 #333](https://github.com/openscopeproject/TrguiNG/issues/333)。

### 3. 暂停状态细分

在[状态筛选](../src/components/filters.tsx)的「已暂停」下增加「已完成」「未完成」，与现有完成判定保持一致。复用双击全选和开始按钮，暂不新增全局启停按钮。

**验收** 同时存在已完成暂停、未完成暂停和正在做种的任务。右键侧栏开启「双击分组全选筛选结果」，叠加搜索后，双击「已暂停 → 已完成」再按 F3，仅启动命中的已完成暂停任务。参考[旧版子分组](https://github.com/jayzcoder/TrguiNG/commit/ba89cc30a99c20fd121c86e7732b37e2d9171d0a)和[旧版批量启停](https://github.com/jayzcoder/TrguiNG/commit/90c9407625ef6fd0934cad4122137bceebeae67c)。

## 第三阶段 · 导入和整理（Beta3）

### 4. 目录选择与剩余空间

添加种子、添加磁力和移动数据共用 [TorrentLocation](../src/components/modals/common.tsx)。按预设、历史、当前服务器所有任务的 `downloadDir` 分组去重，可输入关键词查找或直接填写新路径。添加时留空使用服务器默认目录。

点选目录时立即查询[目标目录剩余空间](../src/queries.ts)，手动输入时等待 300 毫秒。切回查过的目录也要在等待时隐藏旧读数。仅当查询默认目录时，才允许回退到会话中的默认目录容量。F6 移动时，列表或辅种请求返回后仍应提交用户选定的目标目录。

**验收** 新浏览器没有历史记录，仍能选到已有任务的目录。切换到另一块盘时空间随之更新。目录不存在时提示检查路径，查不到显示「未知」，真实零值显示 `0 B`。Unraid 上曾复现默认目录不存在返回 `-1`，群晖 [#11](https://github.com/ManuZhu0728/TrguiNG/issues/11) 的原因仍待确认。参考 [jayzcoder #64](https://github.com/jayzcoder/TrguiNG/issues/64)、[上游 #227](https://github.com/openscopeproject/TrguiNG/issues/227) 和[上游方案 #127](https://github.com/openscopeproject/TrguiNG/pull/127)。

### 5. 批量拖入种子

[拖拽队列](../src/components/modals/servermodals.tsx)将一次拖入的文件作为一个批次。拖入与文件选择器多选共用[添加窗口](../src/components/modals/add.tsx)，统一设置目录、标签、优先级和是否开始。批量窗口取消会跳过整批，选择「逐个设置」后取消只跳过当前文件。连续两次拖入分别确认。

**验收** 拖入 10 个不同的 `.torrent` 只弹一个窗口。选择暂停后，10 个任务都暂停且各自名称不变。取消不提交，单文件流程不变。参考[旧版拖拽](https://github.com/jayzcoder/TrguiNG/commit/13cecc105e5b0eb26e261a3273d9972560be633b)、[上游 #325](https://github.com/openscopeproject/TrguiNG/issues/325) 和[批量重命名问题 #335](https://github.com/openscopeproject/TrguiNG/issues/335)。

### 6. 批量修改标签

[F7 弹窗](../src/components/modals/editlabels.tsx)多选默认「追加」，也可「移除」指定标签。明确选择「覆盖」后统一替换，留空会清空所选任务的标签。分别计算目标标签，跳过未变化项，相同结果合并提交。单选沿用原交互。

**验收** 给「电影」和「剧集」两项追加「保种」，各自保留原分类。移除「保种」后恢复原样。只有明确选择覆盖时才统一标签。列表或辅种请求在编辑期间返回时，保留 F7 的模式和已输入的标签。若筛选后只剩一项，继续显示批量操作模式。没有选中任务时禁用保存。

## 第四阶段 · Tracker 管理与多链接添加（Beta4）

### 9. 按主 Tracker 筛选和汇总上传速度

[Tracker 分布](../src/components/filters.tsx)按当前搜索和其他侧栏条件统计。每个站点只占一行，平时按「显示分组体积」设置显示体积，选中「活动中」时同一位置显示上传速度。点击站点进一步筛选，切换站点时保留其他条件，点击分组标题旁的 × 清除站点条件。每个任务只归入一个主 Tracker，速度为这些任务的 `rateUpload` 总和，无法据此判断流量来自哪个 Tracker 的用户。参考[旧版统计](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/server.tsx#L235-L247)。

**验收** 选中「活动中」，两个同站任务分别上传 2 和 3 KB/s，统计为 5 KB/s。多 Tracker 不重复计数，切换搜索条件后速度和数量跟随更新。窄侧栏在切换筛选或上传速度变化时保持相同行高。即使当前站点没有匹配项，也能清除站点条件。

### 10. 批量替换 Tracker 域名

RPC 17 及以上支持多选后从右键菜单进入 [Tracker 编辑器](../src/components/modals/edittrackers.tsx)。默认进入「替换域名」，按需读取选中任务的 `trackerList`，预览命中的任务数与地址数，保存时仅更新匹配的任务。原「编辑列表」模式会把同一份列表写给所选任务。旧版 RPC 保留单选编辑。参考[旧版批量编辑](https://github.com/jayzcoder/TrguiNG/commit/09c82754a4940ba83083324771ae03e68ed59ec7)。

按原主机名精确匹配，支持单段主机名、带下划线的内网主机和方括号 IPv6 地址。仅当替换后的完整 `trackerList` 相同时才合并写入。一组失败后继续提交其他组，完成后按任务数报告结果。

**验收** 将 `old.example` 换为 `new.example`，逐项比对原协议、端口、路径、密钥、查询参数和分层。保留子域名、近似域名和未选任务。原域名与新域名相同、无效输入、零命中、取消均不提交。

### 11. 多链接添加间隔

[磁力链接或 URL 添加窗口](../src/components/modals/add.tsx)在输入多行链接时显示「添加间隔（秒）」，每次打开默认 0。第一条立即提交，前一条处理结束后等待指定秒数，通知里显示倒计时。参考[旧版实现](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/modals/add.tsx#L259-L296)。

**验收** 输入三条链接并设置 2 秒间隔，仅等待两次。中间一条失败仍处理最后一条。等待期间再次打开窗口，旧批次不会清除新输入。
