# TrguiNG EE 开发路线图

以 [WebUI Beta1](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta1) 为起点。下面是建议顺序，功能范围和发版批次仍可调整。版本号与发版格式见[设计与发布约定](EE_DESIGN.md)。

## 优先级和分期

排序先看用户反馈、能省下多少重复操作、误操作的后果。收益相近时，优先做能复用已有组件的功能。按使用场景划分阶段，方便把同一套测试数据用在相关功能上。每项可独立合并，一个阶段可以发多个测试版。

| 顺序 | 功能 | 优先理由 | 建议阶段 |
| --- | --- | --- | --- |
| 1 | 仅删除无其他任务引用的数据 | [#10](https://github.com/ManuZhu0728/TrguiNG/issues/10) 的主要诉求，误删后果最大，需要单独验证 | 二 |
| 2 | 复制名称、保存目录和完整路径 | WebUI 整理文件时常用，已有多选和剪贴板逻辑 | 二 |
| 3 | 已暂停下细分已完成、未完成 | 批量恢复做种时避免启动未完成的下载，沿用现有筛选 | 二 |
| 4 | 复用已有下载目录并显示目标空间 | 添加和移动都能受益，减少手输路径和选错盘 | 三 |
| 5 | 拖入多个种子只确认一次 | 大批量导入时节省最多点击，可复用文件选择器 | 三 |
| 6 | 批量追加、移除标签 | 避免把不同任务的原有分类混在一起 | 三 |

**建议先把第 1 项做成可单独试用的版本。** 第 2、3 项与它共用筛选和选择场景，但不依赖删除逻辑，可以在等待反馈时并行开发。第 4、5 项共用添加窗口，先完成目录选择再接入拖拽。第 6 项可独立提前。第四阶段按实际反馈再选，暂不绑定版本号。

## 开发基线

2026-12-29 已在 `ee-next` 合入上游 [125698f](https://github.com/openscopeproject/TrguiNG/commit/125698f7bd05efd7f9522f518b36d26a2d797690)。`Shift+Delete` 打开确认框并预勾「同时删除数据」，仍需用户确认。普通 `Delete` 和工具栏沿用删除偏好。已发布的 Beta1 基于 `ba7faa5`，不含这次快捷键更新。当前开发构建使用 `1.5.1-r2-beta2`，发版范围待定。

每次同步先核对 `upstream/master` 的增量，尤其是同一组件的改动。在 [ee-version.json](../ee-version.json) 记录合入的上游提交。保持 WebUI 优先，复用现有交互和[翻译机制](../src/i18n/README.md)。

## 第二阶段 · 清理和恢复做种

### 1. 仅删除无其他任务引用的数据

在[删除确认框](../src/components/modals/remove.tsx)中提供三个互斥选择。保留前两项现有入口和偏好，新选项由用户主动选择。

| 选择 | 确认后的行为 |
| --- | --- |
| 仅移除任务 | 保留所有文件 |
| 同时删除数据 | 按现有行为删除所选任务及数据，`Shift+Delete` 预选此项 |
| 仅删除无其他任务引用的数据 | 移除全部所选任务。若某个任务的文件仍被其他任务使用，保留该任务的全部文件 |

**只检查当前 Transmission 实例**。选中范围来自当前列表，引用范围包括暂停任务和被搜索、标签、站点筛选隐藏的任务。站点数量、外部做种人数和其他下载器均不参与判断。

**实现建议**

1. 从 [ServerContext](../src/components/server.tsx) 读取完整任务列表和本次选中的 ID。仅在选择第三项时，通过 [RPC 客户端](../src/rpc/client.ts) 批量查询所选任务及可能共享路径的任务，读取 `id`、`name`、`status`、`downloadDir`、`files`。不把文件清单加入常规轮询。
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

### 2. 批量复制

将[任务右键菜单](../src/components/tables/torrenttable.tsx)的复制操作收进一个子菜单。保留 `Ctrl+C` 复制磁力链接，新增名称、保存目录、完整路径。多选时每行一项，相同值去重。[目录树](../src/components/filters.tsx)在悬停时显示复制路径按钮。复制 Hash 可等后续需求明确再加。

**验收** 选中三个任务，其中两个在同一目录。复制保存目录得到两行，复制不同的完整路径得到三行。单击目录复制按钮不改变筛选。参考[旧版复制逻辑](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/tables/torrenttable.tsx#L540-L575)和[上游 #333](https://github.com/openscopeproject/TrguiNG/issues/333)。

### 3. 暂停状态细分

在[状态筛选](../src/components/filters.tsx)的「已暂停」下增加「已完成」「未完成」，与现有完成判定保持一致。复用双击全选和开始按钮，暂不新增全局启停按钮。

**验收** 同时存在已完成暂停、未完成暂停和正在做种的任务。叠加搜索后，双击「已暂停 → 已完成」再按 F3，仅启动命中的已完成暂停任务。参考[旧版子分组](https://github.com/jayzcoder/TrguiNG/commit/ba89cc30a99c20fd121c86e7732b37e2d9171d0a)和[旧版批量启停](https://github.com/jayzcoder/TrguiNG/commit/90c9407625ef6fd0934cad4122137bceebeae67c)。

## 第三阶段 · 导入和整理

### 4. 目录选择与剩余空间

扩展共用的 [TorrentLocation](../src/components/modals/common.tsx)，让添加种子、添加磁力和移动数据都能搜索现有任务的 `downloadDir`。保留预设和历史目录，候选项去重。选定路径后复用 [getFreeSpace](../src/rpc/client.ts) 查询目标位置，避免使用默认目录的旧读数。

**验收** 新浏览器没有历史记录，仍能选到已有任务的目录。切换到另一块盘时空间随之更新。目录不存在时提示检查路径，查不到显示「未知」，真实零值显示 `0 B`。Unraid 上曾复现默认目录不存在返回 `-1`，群晖 [#11](https://github.com/ManuZhu0728/TrguiNG/issues/11) 的原因仍待确认。参考 [jayzcoder #64](https://github.com/jayzcoder/TrguiNG/issues/64)、[上游 #227](https://github.com/openscopeproject/TrguiNG/issues/227) 和[上游方案 #127](https://github.com/openscopeproject/TrguiNG/pull/127)。

### 5. 批量拖入种子

保留[拖拽队列](../src/components/modals/servermodals.tsx)中同一次拖入的文件集合，复用[文件选择器的多选逻辑](../src/components/modals/add.tsx)。默认一次设置目录、标签、优先级和是否开始，保留「逐个设置」入口。

**验收** 拖入 10 个不同的 `.torrent` 只弹一个窗口。选择暂停后，10 个任务都暂停且各自名称不变。取消不提交，单文件流程不变。参考[旧版拖拽](https://github.com/jayzcoder/TrguiNG/commit/13cecc105e5b0eb26e261a3273d9972560be633b)、[上游 #325](https://github.com/openscopeproject/TrguiNG/issues/325) 和[批量重命名问题 #335](https://github.com/openscopeproject/TrguiNG/issues/335)。

### 6. 批量修改标签

[现有 F7 弹窗](../src/components/modals/editlabels.tsx)将各任务的标签合并，再向整批写入同一份列表。多选时增加「追加」「移除」，保留「覆盖」。按任务分别计算目标标签，相同结果合并提交。单选沿用原交互。

**验收** 给「电影」和「剧集」两项追加「保种」，各自保留原分类。移除「保种」后恢复原样。只有明确选择覆盖时才统一标签。

## 第四阶段候选 · 按使用反馈选择

| 建议顺序 | 功能和实现入口 | 最小验收与参考 |
| --- | --- | --- |
| 7 | 在详情中按需查看关联任务，复用第 1 项的文件路径判断 | A、B 共用文件时能互相定位。区分部分重合与完全重合，不将任务数当作站点数。[旧版用户需求 #66](https://github.com/jayzcoder/TrguiNG/issues/66) |
| 8 | 扩展[搜索框](../src/components/server.tsx)，增加 `tracker:` 域名和 `error:` 错误搜索 | 与已有 `path:`、`label:` 组合，能查非首个 Tracker。复用[现有列表字段](../src/rpc/transmission.ts)，体积和分享率条件后续再评估 |
| 9 | 复用[侧栏](../src/components/filters.tsx)，对当前结果按主 Tracker 二次筛选、汇总数量和实时上传速度 | 多 Tracker 任务只计一次，清空筛选后恢复。统计只代表任务上传速度。[旧版实现](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/server.tsx#L235-L247) |
| 10 | [批量编辑 Tracker](../src/components/modals/edittrackers.tsx)时按域名查找替换，先预览命中数 | 只改匹配主机名，保留每项的路径、密钥和其他 Tracker。旧版有[批量编辑](https://github.com/jayzcoder/TrguiNG/commit/09c82754a4940ba83083324771ae03e68ed59ec7)，按域替换是 EE 的建议 |
| 11 | 给[多链接添加队列](../src/components/modals/add.tsx)增加可选间隔 | 默认零等待。三条链接只等待两次，显示下一条倒计时。[旧版实现](https://github.com/jayzcoder/TrguiNG/blob/9e0a131ef0b83da97b447d93b62121dff0310e7a/src/components/modals/add.tsx#L259-L296) |

## 待讨论

- 第二阶段首个测试版是否只包含第 1 项，还是等复制和暂停筛选一起发布？单独发布能更早验证删除行为，一起发可减少用户升级次数。
- 辅种关系是否需要常驻列表？建议先在删除框显示判断结果。若日常查找独占资源的需求较多，再加入关联列和侧栏筛选，并评估大量种子下读取文件清单的开销。
