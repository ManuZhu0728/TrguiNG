# TrguiNG EE 设计与发布约定

TrguiNG EE 面向 PT 和 NAS 用户，优先维护 WebUI，桌面端跟随上游兼容构建。[`1.5.1-r2`](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2) 经七轮 Web 测试后正式发布。各阶段的功能与验收场景见[开发路线图](EE_ROADMAP.md)。

## 第一阶段范围

第一阶段从 `upstream/master` 创建了 `ee-next`，沿用上游的国际化框架、错误分组和分组体积展示，只迁移仍有差异的 EE 功能。`r2` 的成果已合回 `master`，旧提交和历史标签均保留。

| 工作项 | 验收标准 |
| --- | --- |
| 升级兼容 | 全新安装、旧 EE 和 jayzcoder 老汉化版均可打开 WebUI。迁移老汉化版的中文分组标识，保留旧 EE 的语言、布局和分组体积偏好。 |
| EE 功能 | 保留繁体中文、Web 字号调整、`sidebar` 布局和可选的双击分组全选。 |
| 选中数量（[#16](https://github.com/ManuZhu0728/TrguiNG/issues/16)、[#10](https://github.com/ManuZhu0728/TrguiNG/issues/10) 评论） | 分组有 100 个任务，搜索后只剩 3 个。双击全选后，状态栏的数量和体积、确认框及实际操作都对应这 3 个任务。 |
| 剩余空间（[#11](https://github.com/ManuZhu0728/TrguiNG/issues/11)） | 用 `free-space` 查询默认下载目录，取不到有效值时再读旧字段。两者均无有效值时显示“未知”，真实的零显示 `0 B`。 |

第一阶段保持现有删除行为。第二阶段（Beta2）在同一 Transmission 实例内加入共享数据删除保护和辅种关系展示，同时支持批量复制及暂停状态细分。第三阶段（Beta3）处理目录选择、批量拖入和标签整理。第四阶段（Beta4）加入主 Tracker 分组统计、按域名替换 Tracker 及多链接添加间隔。登录表单改造暂缓。

## 版本号

对外使用 `上游正式版本-r修订号`。旧版 `v1.5.1-ee` 视为该基线的第一次发行，沿用原标签。同一基线每次正式发布递增修订号，实际同步到新的上游正式版后从 `r1` 开始。

采用上游正式版之后的开发代码时，保留最近已合入的上游正式版本号，在关于页面和发行说明中另列实际采用的上游提交。例如 `1.5.1-r2` 同步到上游 v1.5.1 之后的 [125698f](https://github.com/openscopeproject/TrguiNG/commit/125698f7bd05efd7f9522f518b36d26a2d797690)。旧 fork 也用过 `v1.5.2` 至 `v1.5.6`，不能用本地最近的标签推断上游版本。

WebUI 和桌面端的“关于”及下载文件名都使用对外版本。Actions 在上传前[统一命名桌面安装包](../ci/pack-desktop.mjs)，例如 `TrguiNG_1.5.1-r2_x64-setup.exe`。文件名保留平台对应的架构和安装格式。

桌面安装包内部使用数字版本判断升级顺序，保留上游版本的前两段，第三段按 `上游补丁号 × 100 + EE 修订号` 换算。修订号范围为 `1–99`。例如 `1.5.1-r2` 的第三段为 `1 × 100 + 2 = 102`，系统中可能显示 `1.5.102`。

| 场景 | 对外版本 | 桌面内部版本 |
| --- | --- | --- |
| 首次 Web 测试 | `1.5.1-r2-beta1` | 不发布桌面安装包 |
| 正式发布 | `1.5.1-r2` | `1.5.102` |
| 同基线修复 | `1.5.1-r3` | `1.5.103` |
| 同步上游补丁版示例 | `1.5.2-r1` | `1.5.201` |
| 同步上游次版本示例 | `1.6.0-r1` | `1.6.1` |

`1.5.102` 高于旧安装包的 `1.5.1` 和 `1.5.6`。这一规则只解决 EE 自身的升级顺序。桌面版仍与官方共用安装标识，切回官方版可能收到降级提示。

## 分支与构建

### 分支管理

- **开发与 Beta** 在 `ee-next` 上集成上游更新和新功能，并从该分支打 Web Beta 标签。较大的改动可以从 `ee-next` 开短期功能分支，完成后合回。
- **正式版维护** 当前正式版的文档、构建和发版流程修正通过验证后，及时同步到默认分支 `master`，让仓库首页的 README 和手动构建结果与公开版本一致。`master` 可以比正式版标签多出这些维护提交，已发布的标签保持不变。
- **正式发布** 将验收通过的代码合入 `master` 并推送，确认远端提交后再从 `master` 打正式标签。具体步骤见[发布顺序](#发布顺序)。

同步维护改动前，先执行 `git fetch origin`，再用 `git log --oneline origin/master..origin/ee-next` 核对待合入的提交。

- 如果只有已验证的维护改动，在最新的 `master` 上执行 `git merge --ff-only origin/ee-next`，然后推送 `master`。
- 如果 `ee-next` 已包含下一版功能或 Beta 版本配置，基于最新的 `master` 单独提交维护改动，验证并推送后再将 `master` 合回 `ee-next`。

### 构建

- 普通推送触发 [Lint](../.github/workflows/lint.yml)，按文件变化执行检查。上游的[每周构建检查](../.github/workflows/weekly_check_commits.yml) 仅在上游仓库运行。
- 试用开发分支的最新代码时，在 [Actions → build](https://github.com/ManuZhu0728/TrguiNG/actions/workflows/build.yml) 选择 **Run workflow → ee-next**，从该次运行的 **Artifacts** 下载。手动构建沿用分支的版本号，`betaN` 只打 Web 包，`stable` 同时打桌面包，两者都不创建 Release。

版本号只在 [ee-version.json](../ee-version.json) 中维护。以下是 `1.5.1-r2` 的正式版配置。若下一轮仍基于上游 `1.5.1`，将 `revision` 改为 `3`，`channel` 从 `beta1` 开始。

```json
{
  "upstreamVersion": "1.5.1",
  "upstreamCommit": "125698f7bd05efd7f9522f518b36d26a2d797690",
  "revision": 2,
  "channel": "stable"
}
```

1. 修改版本配置后运行 [`./update_version.sh`](../update_version.sh)，同步 npm、Tauri、Cargo 和两个锁文件中的内部版本。
2. 在仓库根目录运行 `npm ci` 和 `npm run build-web`，得到 `dist/trguing-web-<展示版本>.zip`。[Webpack](../webpack.common.mjs) 生成的展示版本供关于页面和 ZIP 共用，本地可用 `TRGUING_VERSION` 覆盖。

## 发布顺序

1. **Beta** 在 `ee-next` 上提交测试版本配置和代码，验证后给该提交打标签，例如 `v1.5.1-r3-beta1`。同一轮继续递增 Beta 序号。[构建流程](../.github/workflows/build.yml) 只打 Web 包，默认创建预发布草稿。需要自动公开时使用附注标签，标题单独写 `[publish-beta]`，空一行后写完整发行说明。
2. **正式版** 在 `ee-next` 上将 `channel` 改为 `stable`，保留已测试的基线和修订号，提交并验证。切到最新的 `master`，执行 `git merge --ff-only ee-next` 并先推送 `master`。若两条分支已分叉，先在 `ee-next` 合入 `master`，重新验证后再合回。
3. 确认远端 `master` 指向验收过的提交，再从 `master` 打正式标签并推送。Actions 检查标签提交已进入 `master`，构建 WebUI 与桌面包，并在草稿中填入与上个正式版的对比链接。核对附件、旧版升级和下方发行说明后，手动公开正式版。

## GitHub 发行说明

标题只用完整标签名，如 `v1.5.1-r2-beta1`。沿用 [首个 r2 测试版](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta1) 的格式，正文按顺序只写三项。

1. 用一个 `[!IMPORTANT]` 提示框，先英文、后中文，各用一两句说明版本关系、上游基线和发布范围。使用上游开发代码时附实际提交的短哈希和链接。
2. 单独一行放 GitHub Compare 链接。**正式版和 Beta1 都从上一个 EE 正式版开始对比**，例如 [v1.5.1-ee → v1.5.1-r2](https://github.com/ManuZhu0728/TrguiNG/compare/v1.5.1-ee...v1.5.1-r2)。同一轮的 Beta2 起与前一个 Beta 对比，例如 [Beta6 → Beta7](https://github.com/ManuZhu0728/TrguiNG/compare/v1.5.1-r2-beta6...v1.5.1-r2-beta7)。
3. 每条 EE 提交占一行，保留原提交标题、短哈希和 `@作者`。只列本次新增的 EE 提交，上游提交留在对比页。安装和回退说明放在 README。

直接发布 Web 测试版时，将这三项写入附注标签正文。通过草稿发布时，发布前按同一格式编辑并预览。

`v1.5.1-r2` 发布后才合回 `master`。以这个标签为比较起点时，公开链接仍用该标签，整理提交清单则从文件内容相同的合并提交 [e563039](https://github.com/ManuZhu0728/TrguiNG/commit/e563039fd662ac4af9a5e89b2b3a0f7d437e425d) 开始，避免重复列出旧 `master` 的历史。

## 修改原则

每次改动只解决一个明确问题，复用已有组件、配置和构建步骤。配置迁移只处理已确认的旧字段，例如将 `showFilterGroupSize` 映射到 `showSizesInFilters` 时保留用户明确设置的 `false`。围绕实际场景验证结果，避免无关重构、整仓格式化和针对假设情况的额外分支。
