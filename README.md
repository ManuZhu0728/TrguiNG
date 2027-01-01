> [!IMPORTANT]
> ### Unofficial Fork / 非官方分支声明
>
> **TrguiNG EE (Enhanced Edition)** is an unofficial fork of [TrguiNG](https://github.com/openscopeproject/TrguiNG) for NAS and private tracker users. We focus on the Web UI and maintain desktop compatibility. EE supports English, Simplified and Traditional Chinese, Russian and Spanish.
>
> **TrguiNG EE（增强版）** 是 [TrguiNG](https://github.com/openscopeproject/TrguiNG) 的非官方分支，面向 NAS 和 PT 用户，优先维护 WebUI，兼顾桌面端。支持英语、简体中文、繁体中文、俄语和西班牙语。
>
> <details>
> <summary><strong>🤖 AI Attribution & Translation Details / AI 模型与翻译说明</strong></summary>
>
> **English**
>
> * Early EE releases used **GPT-5.1** for code changes and **Gemini 3 Pro** for translation and string replacement. The initial Simplified Chinese translation was refined by hand with reference to [jayzcoder/TrguiNG](https://github.com/jayzcoder/TrguiNG). The first Traditional Chinese translation was AI-converted from Simplified Chinese.
> * [@ManuZhu0728](https://github.com/ManuZhu0728) contributed the i18n framework and Simplified Chinese to [upstream #339](https://github.com/openscopeproject/TrguiNG/pull/339). EE maintains Traditional Chinese, reusing the earlier translation and adapting new strings with OpenCC and manual edits.
> * Thanks to [@abubaca4](https://github.com/abubaca4) for the [original Russian translation](https://github.com/ManuZhu0728/TrguiNG/pull/3) and [upstream updates](https://github.com/openscopeproject/TrguiNG/pull/354), and to [@PedroFlores199](https://github.com/PedroFlores199) for [Spanish](https://github.com/openscopeproject/TrguiNG/pull/347).
>
> **中文**
>
> * 早期 EE 使用 **GPT-5.1** 辅助修改代码，使用 **Gemini 3 Pro** 翻译和替换界面文案。简体中文经 AI 初译后，参考 [jayzcoder/TrguiNG](https://github.com/jayzcoder/TrguiNG) 人工润色。最初的繁体中文由 AI 根据简体中文转换。
> * [@ManuZhu0728](https://github.com/ManuZhu0728) 将国际化框架和简体中文提交至[上游 #339](https://github.com/openscopeproject/TrguiNG/pull/339)。EE 继续维护繁体中文，沿用已有译文，并通过 OpenCC 转换和人工调整补充新词条。
> * 感谢 [@abubaca4](https://github.com/abubaca4) 贡献[早期俄语翻译](https://github.com/ManuZhu0728/TrguiNG/pull/3)并在[上游补全](https://github.com/openscopeproject/TrguiNG/pull/354)，感谢 [@PedroFlores199](https://github.com/PedroFlores199) 贡献[西班牙语翻译](https://github.com/openscopeproject/TrguiNG/pull/347)。
>
> [Translation guide / 翻译指南](src/i18n/README.md) · [Language files / 语言文件](src/i18n/locales/)
>
> </details>
>
> <details>
> <summary><strong>✨ Additional Features / 额外功能支持</strong></summary>
>
> **English**
>
> * Earlier EE releases ported five features from [jayzcoder/TrguiNG](https://github.com/jayzcoder/TrguiNG). EE retains the full-height sidebar, Web UI font size control and double-click selection. For group sizes and error groups, EE now uses the upstream implementations by [@qu1ck](https://github.com/openscopeproject/TrguiNG/commit/512b63c) and [@TotoLinDev](https://github.com/openscopeproject/TrguiNG/pull/357).
> * Right-click the filter sidebar and enable **Select all filtered torrents on double-click**. Double-clicking a group selects only its visible search results. The status bar shows the selected count and size.
> * EE migrates settings from older EE and jayzcoder builds and checks free space in the default download directory.
> * In Beta2, right-click the table header to enable **Related torrents** or the sidebar to enable **Cross-seeding**. The count includes the current torrent. Click it to see which torrents share all or some file paths.
> * In the removal dialog, choose **Delete data only if no other torrent uses it** to check for shared files on this Transmission server. **Shift+Delete** preselects unconditional data deletion.
> * Use **Copy** in the torrent menu for names, directories, full paths or magnet links. Under **Stopped**, filter by **Completed** or **Incomplete**.
> * In Beta3, search existing download directories and check free space when adding or moving torrents. Drop multiple `.torrent` files to set their options together or choose **Configure individually**.
> * Select multiple torrents and press **F7** to append or remove labels while keeping other labels. Choose **Replace** to give all selected torrents the same labels.
> * In Beta4, the sidebar groups results by primary tracker and shows each group’s torrent count and upload speed. You can narrow the results by name, path or label.
> * On RPC 17 or later, select torrents and open **Trackers** to preview a domain replacement. When adding several magnet links or URLs, you can set a delay between submissions. The default is zero.
> * In Beta5, reopening the shared-file check starts a fresh scan. If a torrent needs to keep its data, other selected torrents that share its files also keep their data. When file lists are incomplete, **≥3** means at least three related torrents and **—** means the count is unknown.
> * In Beta6, click the related torrent count to open the other torrents in the main list and sort by shared file count.
> * In Beta7, filter by **Full match** or **Partial match** above the list. Click **Back** to restore your search, filters and scroll position. Tracker rows show upload speed only under **Active**. Large lists refresh, sort and filter faster.
>
> **中文**
>
> * 早期 EE 从 [jayzcoder/TrguiNG](https://github.com/jayzcoder/TrguiNG) 移植了五项功能。EE 继续保留全高侧栏布局、网页端字号调整和双击分组全选。分组体积展示和错误分组现已分别采用 [@qu1ck](https://github.com/openscopeproject/TrguiNG/commit/512b63c) 和 [@TotoLinDev](https://github.com/openscopeproject/TrguiNG/pull/357) 的上游实现。
> * 在筛选侧栏右键菜单中开启**双击分组全选筛选结果**，双击分组即可选中组内符合当前搜索条件的任务。状态栏显示已选数量和体积。
> * EE 支持迁移旧 EE 和 jayzcoder 汉化版的设置，并按默认下载目录查询剩余空间。
> * Beta2 可右键表头开启**关联任务数**，或右键侧栏开启**辅种状态**。计数包含当前任务，点击数字可查看哪些任务的文件路径完全或部分重合。
> * 在删除框勾选**仅删除无其他任务引用的数据**，可检查当前 Transmission 实例中的共享文件。**Shift+Delete** 预选的是**同时删除数据**，会跳过共享检查。
> * 右键任务可批量**复制**名称、保存目录、完整路径或磁力链接。**已暂停**下可分别筛选**已完成**和**未完成**的任务。
> * Beta3 添加或移动种子时可搜索已有下载目录，并查看目标目录的剩余空间。一次拖入多个 `.torrent` 文件可统一设置，也可选择**逐个设置**。
> * 多选后按 **F7** 可追加或移除指定标签，保留各任务的其他标签。选择**覆盖**才会统一替换整批任务的标签。
> * Beta4 侧栏按主 Tracker 汇总当前结果的任务数和上传速度，可配合名称、路径、标签搜索使用。
> * RPC 17 及以上可多选任务，右键打开 **Tracker**，预览并替换域名。批量添加磁力链接或 URL 时可设置提交间隔，默认不等待。
> * Beta5 每次勾选保护性删除都会重新检查。若某个任务需要保留数据，同批选中且与它共享文件的任务也会保留数据。文件清单不完整时，**≥3** 表示至少有 3 个关联任务，**—** 表示数量未知。
> * Beta6 点击**关联任务数**，可在主列表查看与当前任务共用文件的其他任务，并按**共用文件数**排序。
> * Beta7 在列表上方筛选**完全重合**或**部分重合**，点击**返回**恢复之前的搜索、筛选和滚动位置。Tracker 分布仅在**活动中**显示上传速度。大量任务下刷新、排序和筛选更快。
>
> </details>
>
> **Disclaimer** — EE began as an AI-assisted proof of concept. The current revision was developed with help from Codex. Code quality may differ from upstream. Back up your settings before trying a test build.
>
> **免责声明** — EE 最初是一个由 AI 辅助开发的概念验证项目，本次修订由 Codex 协助完成。代码质量可能与上游存在差异。试用测试版前请备份设置。

# TrguiNG EE
**Remote GUI for Transmission torrent daemon**

![GitHub release](https://img.shields.io/github/v/release/ManuZhu0728/TrguiNG)
![Downloads](https://img.shields.io/github/downloads/ManuZhu0728/TrguiNG/total)
![Lint status](https://img.shields.io/github/actions/workflow/status/ManuZhu0728/TrguiNG/lint.yml?label=Lint&event=push)

![logo](https://i.imgur.com/QdgMWwW.png)

`TrguiNG` is a rewrite of [transgui](https://github.com/transmission-remote-gui/transgui)
project using [tauri](https://tauri.app).
Frontend is written in typescript with [react.js](https://react.dev/) and
[mantine](https://mantine.dev/) library. Backend for the app is written in
[rust](https://www.rust-lang.org/).

You can use this program in 2 ways: as a native Windows/Linux/Mac app and as a web gui
served by transmission itself by setting `$TRANSMISSION_WEB_HOME` environment variable
to point to TrguiNG web assets.

There are screenshots of the app available on the
[project wiki](https://github.com/openscopeproject/TrguiNG/wiki).

Some differentiating features:

* Multi tabbed interface for concurrent server connections (native app only)
* Torrent creation with fast multi threaded hashing (native app only)
* Powerful torrent filtering options
* Latest transmission features support: labels, bandwidth groups, sequential download
* Dark and white theme

Planned:

* Better bandwidth groups support when API is ready (https://github.com/transmission/transmission/issues/5455)

Transmission v2.40 or later is required.

## Downloads

[Stable releases / 正式版](https://github.com/ManuZhu0728/TrguiNG/releases/latest) · [All releases, including Web UI betas / 全部版本（含 WebUI 测试版）](https://github.com/ManuZhu0728/TrguiNG/releases)

For `1.5.1-r2`, download `trguing-web-1.5.1-r2.zip` for the Web UI or a `TrguiNG_1.5.1-r2_*` package for your desktop. Your system may show the internal installer version `1.5.102`. This is the second EE revision based on upstream `1.5.1`, following `v1.5.1-ee`.

WebUI 请下载 `trguing-web-1.5.1-r2.zip`，桌面版请选择对应平台的 `TrguiNG_1.5.1-r2_*` 安装包。系统可能显示安装包内部版本 `1.5.102`。旧版 `v1.5.1-ee` 是基于上游 `1.5.1` 的首次发行，`r2` 表示同一基线的第二次修订。详见[设计与发布约定](docs/EE_DESIGN.md)。

[Build artifacts / 构建产物](https://github.com/ManuZhu0728/TrguiNG/actions/workflows/build.yml) · [Development roadmap / 开发路线图](docs/EE_ROADMAP.md)

## Compiling

To build only the Web UI, run `npm ci` and `npm run build-web` with Node.js 24,
Bash, jq and zip. The archive is written to `dist/trguing-web-<version>.zip`.

### Desktop

Prerequisites:
- [Node.js 20](https://nodejs.org/) or later
- [rust 1.92](https://www.rust-lang.org/) or later
- Geoip lookup database in mmdb format, put it in `src-tauri`
   ```
   wget -nv -O src-tauri/dbip.mmdb "https://github.com/openscopeproject/TrguiNG/releases/latest/download/dbip.mmdb"
   ```
   You can get latest db from [db-ip.com](https://db-ip.com/db/download/ip-to-country-lite).

To compile simply run

```
$ npm install
$ npm run build
```

This will generate optimized bundle in `dist` and a release binary in `src-tauri/target/release` folder.
Also installer package will be available in `src-tauri/target/release/bundle/...`.

The binary is statically linked and embeds all necessary assets except for the geoip database.
It is completely self sufficient and can be used as a portable executable but for geoip lookup to work you
need to install the app with provided installer.

For development run in parallel

```
$ npm run webpack-serve
$ npm run tauri-dev
```

Webpack will automatically watch changes in `src/` and refresh the app view, tauri will watch changes
in `src-tauri/` and rebuild/restart the app as needed.

## How to use TrguiNG as a web interface

Transmission supports custom web interfaces, all you have to do is run the daemon with
`$TRANSMISSION_WEB_HOME` variable pointing to the web assets that transmissinon will serve
over it's `.../transmission/web/` endpoint.

Example steps for debian:
1. Download latest `trguing-web-xxxx.zip` zip from [releases](https://github.com/ManuZhu0728/TrguiNG/releases)
   page.
2. Unpack it anywhere, make sure that the user transmission runs under (by default `debian-transmission`)
   has read permissions.
3. Edit transmission daemon systemd unit file `/etc/systemd/system/multi-user.target.wants/transmission-daemon.service`
   and add following to `[Service]` section:
   ```
   Environment=TRANSMISSION_WEB_HOME=/path/to/extracted/trguing/zip
   ```
4. Reload the unit file with `sudo systemctl daemon-reload`
   and restart the service `sudo systemctl restart transmission-daemon`

> [!NOTE]
> On systems that use software such as [AppArmor](https://en.wikipedia.org/wiki/AppArmor) or [SELinux](https://en.wikipedia.org/wiki/SELinux), you may need to extend the existing `transmission-daemon` security profile or add a new one so the Transmission daemon can read the TrguiNG asset files.
>
> An example with AppArmor on Ubuntu Server is below:
> ```
> # /etc/apparmor.d/local/transmission-daemon
>
> /path/to/extracted/trguing/zip/ r,
> /path/to/extracted/trguing/zip/** r,
> ```
>
> Then reload the Transmission configuration:
> ```
> apparmor_parser -r /etc/apparmor.d/transmission
> ```

## License
Project is distributed under GNU Affero General Public License v3, see `LICENSE.txt` for details.
