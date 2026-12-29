# TrguiNG EE 开发路线图

以 [WebUI Beta1](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta1) 为起点，采用方案 A 分批发布。第二阶段的四项功能一起进入 Beta2，第三阶段的三项进入 Beta3。正式版根据试用反馈确定。版本号与发版格式见[设计与发布约定](EE_DESIGN.md)。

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

保留原功能编号。第 1、7 项一起验收文件路径判断，第 2、3 项可并行开发。第 4、5 项共用添加窗口，先完成目录选择再接入拖拽。第 6 项可独立开发。第四阶段按实际反馈再选，暂不绑定版本号。

## 开发基线

已发布的 [WebUI Beta2](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta2) 基于上游 [125698f](https://github.com/openscopeproject/TrguiNG/commit/125698f7bd05efd7f9522f518b36d26a2d797690)。`Shift+Delete` 打开确认框并预勾「同时删除数据」，仍需用户确认。普通 `Delete` 和工具栏沿用删除偏好。2026-12-29 再次核对上游后，`ee-next` 沿用此基线，开发构建为 `1.5.1-r2-beta3`。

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
| 同批选中共享任务和独占任务 | 两组 ID 互不重复，动作与确认摘要一致 |
| 取消确认框或未选中任务 | 不发删除请求。取消快捷键弹窗后普通删除仍遵循原偏好 |

参考 [jayzcoder 的删除选项](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/modals/remove.tsx#L63-L129)、[Transmission 删除接口](https://github.com/transmission/transmission/blob/4.0.6/docs/rpc-spec.md#L474-L479)及[特殊字符路径问题](https://github.com/openscopeproject/TrguiNG/pull/358)。老版按目录和种子名称计数，EE 要覆盖部分文件重合的情况。

### 7. 辅种关系展示

右键任务表头开启「关联任务数」，右键侧栏开启「辅种状态」。两项默认关闭。计数包含当前任务，独占为 1。点击数字或在常规详情中查看关联任务，可以看到任务名、主 Tracker、文件完全或部分重合，并跳转到对应任务。依据是当前实例的文件路径，计数与站点数、在线做种数无关。

列表和侧栏共用[文件匹配逻辑](../src/torrentRelations.ts)。仅在使用这些入口时读取文件清单。选择保护性删除时单独刷新，避免沿用展示时的旧结果。

**验收** A、B 的路径完全相同，C 只与它们共用一个文件，D 独占。前三项都显示 3，D 显示 1。可按共用或独占筛选，能从 A 跳到 B、C，未取得文件清单的任务不标为独占。参考[旧版用户需求 #66](https://github.com/jayzcoder/TrguiNG/issues/66)。

### 2. 批量复制

将[任务右键菜单](../src/components/tables/torrenttable.tsx)的复制操作收进一个子菜单。保留 `Ctrl+C` 复制磁力链接，新增名称、保存目录、完整路径。多选时每行一项，相同值去重。完整路径由服务端保存目录和任务名称拼接。[目录树](../src/components/filters.tsx)在悬停时显示复制路径按钮。复制 Hash 可等后续需求明确再加。

**验收** 选中三个任务，其中两个在同一目录。复制保存目录得到两行，复制不同的完整路径得到三行。单击目录复制按钮不改变筛选。参考[旧版复制逻辑](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/tables/torrenttable.tsx#L540-L575)和[上游 #333](https://github.com/openscopeproject/TrguiNG/issues/333)。

### 3. 暂停状态细分

在[状态筛选](../src/components/filters.tsx)的「已暂停」下增加「已完成」「未完成」，与现有完成判定保持一致。复用双击全选和开始按钮，暂不新增全局启停按钮。

**验收** 同时存在已完成暂停、未完成暂停和正在做种的任务。右键侧栏开启「双击分组全选筛选结果」，叠加搜索后，双击「已暂停 → 已完成」再按 F3，仅启动命中的已完成暂停任务。参考[旧版子分组](https://github.com/jayzcoder/TrguiNG/commit/ba89cc30a99c20fd121c86e7732b37e2d9171d0a)和[旧版批量启停](https://github.com/jayzcoder/TrguiNG/commit/90c9407625ef6fd0934cad4122137bceebeae67c)。

## 第三阶段 · 导入和整理（Beta3）

### 4. 目录选择与剩余空间

添加种子、添加磁力和移动数据共用 [TorrentLocation](../src/components/modals/common.tsx)。按预设、历史、当前服务器所有任务的 `downloadDir` 分组去重，可输入关键词查找或直接填写新路径。添加时留空使用服务器默认目录。

选定目录或停止输入 300 毫秒后，按服务器和路径查询[目标目录剩余空间](../src/queries.ts)。等待时隐藏旧读数。仅当查询默认目录时，才允许回退到会话中的默认目录容量。

**验收** 新浏览器没有历史记录，仍能选到已有任务的目录。切换到另一块盘时空间随之更新。目录不存在时提示检查路径，查不到显示「未知」，真实零值显示 `0 B`。Unraid 上曾复现默认目录不存在返回 `-1`，群晖 [#11](https://github.com/ManuZhu0728/TrguiNG/issues/11) 的原因仍待确认。参考 [jayzcoder #64](https://github.com/jayzcoder/TrguiNG/issues/64)、[上游 #227](https://github.com/openscopeproject/TrguiNG/issues/227) 和[上游方案 #127](https://github.com/openscopeproject/TrguiNG/pull/127)。

### 5. 批量拖入种子

[拖拽队列](../src/components/modals/servermodals.tsx)将一次拖入的文件作为一个批次。拖入与文件选择器多选共用[添加窗口](../src/components/modals/add.tsx)，统一设置目录、标签、优先级和是否开始。批量窗口取消会跳过整批，选择「逐个设置」后取消只跳过当前文件。连续两次拖入分别确认。

**验收** 拖入 10 个不同的 `.torrent` 只弹一个窗口。选择暂停后，10 个任务都暂停且各自名称不变。取消不提交，单文件流程不变。参考[旧版拖拽](https://github.com/jayzcoder/TrguiNG/commit/13cecc105e5b0eb26e261a3273d9972560be633b)、[上游 #325](https://github.com/openscopeproject/TrguiNG/issues/325) 和[批量重命名问题 #335](https://github.com/openscopeproject/TrguiNG/issues/335)。

### 6. 批量修改标签

[F7 弹窗](../src/components/modals/editlabels.tsx)多选默认「追加」，也可「移除」指定标签。明确选择「覆盖」后统一替换，留空会清空所选任务的标签。分别计算目标标签，跳过未变化项，相同结果合并提交。单选沿用原交互。

**验收** 给「电影」和「剧集」两项追加「保种」，各自保留原分类。移除「保种」后恢复原样。只有明确选择覆盖时才统一标签。

## 第四阶段候选 · 按使用反馈选择

| 建议顺序 | 功能和实现入口 | 最小验收与参考 |
| --- | --- | --- |
| 8 | 扩展[搜索框](../src/components/server.tsx)，增加 `tracker:` 域名和 `error:` 错误搜索 | 与已有 `path:`、`label:` 组合，能查非首个 Tracker。复用[现有列表字段](../src/rpc/transmission.ts)，体积和分享率条件后续再评估 |
| 9 | 复用[侧栏](../src/components/filters.tsx)，对当前结果按主 Tracker 二次筛选、汇总数量和实时上传速度 | 多 Tracker 任务只计一次，清空筛选后恢复。统计只代表任务上传速度。[旧版实现](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/server.tsx#L235-L247) |
| 10 | [批量编辑 Tracker](../src/components/modals/edittrackers.tsx)时按域名查找替换，先预览命中数 | 只改匹配主机名，保留每项的路径、密钥和其他 Tracker。旧版有[批量编辑](https://github.com/jayzcoder/TrguiNG/commit/09c82754a4940ba83083324771ae03e68ed59ec7)，按域替换是 EE 的建议 |
| 11 | 给[多链接添加队列](../src/components/modals/add.tsx)增加可选间隔 | 默认零等待。三条链接只等待两次，显示下一条倒计时。[旧版实现](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/modals/add.tsx#L259-L296) |
