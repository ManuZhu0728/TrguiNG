# TrguiNG EE 设计与发布约定

TrguiNG EE 面向 PT 和 NAS 用户，优先维护 WebUI，桌面端跟随上游兼容构建。第一阶段已发布 [Web 测试版 `1.5.1-r2-beta1`](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta1)。后续功能的优先级、实现建议与验收场景见[开发路线图](EE_ROADMAP.md)。

## 第一阶段范围

从 `upstream/master` 创建 `ee-next`，保留旧 `master` 和历史标签。沿用上游的国际化框架、错误分组和分组体积展示，只迁移仍有差异的 EE 功能。

| 工作项 | 验收标准 |
| --- | --- |
| 升级兼容 | 全新安装、旧 EE 和 jayzcoder 老汉化版均可打开 WebUI。迁移老汉化版的中文分组标识，保留旧 EE 的语言、布局和分组体积偏好。 |
| EE 功能 | 保留繁体中文、Web 字号调整、`sidebar` 布局和可选的双击分组全选。 |
| 选中数量（[#16](https://github.com/ManuZhu0728/TrguiNG/issues/16)、[#10](https://github.com/ManuZhu0728/TrguiNG/issues/10) 评论） | 分组有 100 个任务，搜索后只剩 3 个。双击全选后，状态栏的数量和体积、确认框及实际操作都对应这 3 个任务。 |
| 剩余空间（[#11](https://github.com/ManuZhu0728/TrguiNG/issues/11)） | 用 `free-space` 查询默认下载目录，取不到有效值时再读旧字段。两者均无有效值时显示“未知”，真实的零显示 `0 B`。 |

第一阶段保持现有删除行为。第二阶段（Beta2）在同一 Transmission 实例内加入共享数据删除保护和辅种关系展示，同时支持批量复制及暂停状态细分。第三阶段（Beta3）处理目录选择、批量拖入和标签整理。第四阶段（Beta4）加入域名和错误搜索、主 Tracker 分组统计、按域名替换 Tracker 及多链接添加间隔。登录表单改造暂缓。

## 版本号

对外使用 `上游正式版本-r修订号`。旧版 `v1.5.1-ee` 视为该基线的第一次发行，沿用原标签。下一版从 `r2` 开始。同一基线每次正式发布递增修订号，实际同步到新的上游正式版后从 `r1` 开始。

采用上游正式版之后的开发代码时，保留最近已合入的上游正式版本号，在关于页面和发行说明中另列实际采用的上游提交。例如 `1.5.1-r2` 可标注“上游 v1.5.1 之后的 [ba7faa5](https://github.com/openscopeproject/TrguiNG/commit/ba7faa553cc688a22a0b4f56dc1d547cfcd392f2)”。旧 fork 也用过 `v1.5.2` 至 `v1.5.6`，不能用本地最近的标签推断上游版本。

桌面安装包保留上游版本的前两段，第三段按 `上游补丁号 × 100 + EE 修订号` 换算。修订号范围为 `1–99`。安装升级比较内部数字版本，避免把 `r10` 排在 `r9` 前面。

| 场景 | 对外版本 | 桌面内部版本 |
| --- | --- | --- |
| 首次 Web 测试 | `1.5.1-r2-beta1` | 不发布桌面安装包 |
| 正式发布 | `1.5.1-r2` | `1.5.102` |
| 同基线修复 | `1.5.1-r3` | `1.5.103` |
| 同步上游补丁版示例 | `1.5.2-r1` | `1.5.201` |
| 同步上游次版本示例 | `1.6.0-r1` | `1.6.1` |

`1.5.102` 高于旧安装包的 `1.5.1` 和 `1.5.6`。这一规则只解决 EE 自身的升级顺序。桌面版仍与官方共用安装标识，切回官方版可能收到降级提示。

## 构建与发布

发布时只维护 [ee-version.json](../ee-version.json)。以下为正式版示例，测试时将 `channel` 改为 `beta1`、`beta2` 等，沿用目标正式版的修订号。

```json
{
  "upstreamVersion": "1.5.1",
  "upstreamCommit": "ba7faa553cc688a22a0b4f56dc1d547cfcd392f2",
  "revision": 2,
  "channel": "stable"
}
```

1. 修改版本配置后运行 [`./update_version.sh`](../update_version.sh)，同步 npm、Tauri、Cargo 和两个锁文件中的内部版本。
2. 在仓库根目录运行 `npm ci` 和 `npm run build-web`，得到 `dist/trguing-web-<展示版本>.zip`。[Webpack](../webpack.common.mjs) 生成的展示版本供关于页面和 ZIP 共用，本地可用 `TRGUING_VERSION` 覆盖。
3. [构建流程](../.github/workflows/build.yml) 手动运行时只生成构建产物。推送匹配展示版本的标签后创建发布草稿。测试标签（如 `v1.5.1-r2-beta1`）只打 Web 包并标记为 Pre-release。正式标签（如 `v1.5.1-r2`）同时构建桌面包，发布前用旧 EE 安装包验证升级。
4. 要在 Web 测试包上传成功后直接公开预发布版，使用附注标签，标题单独写 `[publish-beta]`，空一行后写发行说明。其他标签仍保留草稿，正式版始终手动发布。

## GitHub 发行说明

标题只用完整标签名，如 `v1.5.1-r2-beta1`。沿用 [首个 r2 测试版](https://github.com/ManuZhu0728/TrguiNG/releases/tag/v1.5.1-r2-beta1) 的格式，正文按顺序只写三项。

1. 用一个 `[!IMPORTANT]` 提示框，先英文、后中文，各用一两句说明版本关系、上游基线和发布范围。使用上游开发代码时附实际提交的短哈希和链接。
2. 单独一行放一个 [GitHub Compare 链接](https://github.com/ManuZhu0728/TrguiNG/compare/v1.5.1-ee...v1.5.1-r2-beta1)，从上一版 EE 标签对比到本次标签。
3. 每条 EE 提交占一行，保留原提交标题、短哈希和 `@作者`。只列本次新增的 EE 提交，上游提交留在对比页。安装和回退说明放在 README。

直接发布 Web 测试版时，将这三项写入附注标签正文。通过草稿发布时，发布前按同一格式编辑并预览。

## 修改原则

每次改动只解决一个明确问题，复用已有组件、配置和构建步骤。配置迁移只处理已确认的旧字段，例如将 `showFilterGroupSize` 映射到 `showSizesInFilters` 时保留用户明确设置的 `false`。围绕实际场景验证结果，避免无关重构、整仓格式化和针对假设情况的额外分支。
