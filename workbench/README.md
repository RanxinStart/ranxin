# Ranxin 本地工作台

用于日常创作：生成图片、做独立 HTML、保存附件，再通过任务找到它们。首次使用或清单有变后，在仓库根目录运行 `npm run workbench:render`，打开 [工作台](index.html)。浏览页是本地只读页面，可搜索、按状态筛选并打开文件；不执行清单写入，也不会自动生成图片。

## 开始使用

日常只需对 AI 说：**“保存到工作台”**。AI 根据当前作品自动选择任务和文件夹、保存配套资源并登记，最后告诉你放在哪里。也可以说“这版作为废稿保存到工作台”或“保存并归档”；普通“保存”默认保留草稿或已有状态。无需你提供目录或运行下面的命令。

以下命令供手动管理或排查时使用：

```powershell
npm run workbench -- new personal-home --title "个人主页探索"
# 将生成工具返回的实际本地文件路径填入 --source
npm run workbench -- add personal-home images/cover-v1.png --source "D:\实际输出目录\cover.png" --title "主页背景" --note "用途、生成提示及版本关系"
# HTML 直接写入 projects/personal-home/html/v1/index.html 后登记
npm run workbench -- add personal-home html/v1/index.html --title "主页方案一"
npm run workbench -- list
# 用 list 或浏览页中显示的真实产物 ID 替换 a-...
npm run workbench -- status personal-home a-... selected
npm run workbench -- status personal-home project archived
npm run workbench:check
```

new、add、status 成功后自动更新 index.html；浏览器重新加载即可。所有命令也可在任意目录通过 node 加脚本绝对路径运行；源文件相对路径按当前终端目录解释。

`status` 的四种状态：draft 草稿、selected 已选用、archived 已归档、discarded 废稿。任务和产物分别管理；归档任务不会隐藏或改写其中产物的状态。归档和废稿保留原路径，需要时恢复 draft。CLI 不提供删除命令。

## 文件结构与版本

projects/<任务ID>/ 下有 brief.md、manifest.json、images/、html/、attachments/。任务说明记录需求和当前选择；manifest 是产物索引，含状态、SHA-256 文件指纹和事件。不要直接覆盖已经确认的旧方案，使用 v1、v2 等明确命名。

HTML 建议保存为 html/v1/index.html，并把该版 CSS、JS 和小型配套图片一起放在 v1/；使用相对路径，逐个 add 登记。直接打开普通静态 HTML 即可预览，需要开发服务器或后端的页面仍须其独立运行环境。浏览页仅打开你主动点击的 HTML，不内嵌执行草稿。

`add` 不加 --source 时登记现有文件；加 --source 时复制一个普通本地文件，目标存在即拒绝。同一路径再次 add 会刷新草稿指纹、保留 ID 和状态；已确认内容变更应另存新版本。`check` 检查登记遗漏、文件缺失和内容变动，不代替人工打开 HTML 检查布局、功能和引用。

## 只有预览时

```powershell
npm run workbench -- add personal-home images/cover-v2.png --pending --note "工具仅返回预览，等待实际文件"
```

此时清单有记录，页面标为待落盘，不提供虚假文件链接。取得文件后向同一路径 add --source 即可更新为已保存。工具是否能自动落盘取决于它是否提供实际文件；工作台命令本身不调用图片生成服务。

## 暂存与复用

inbox/ 保存尚未明确归属的文件，目前不在浏览页建立索引，需主动归类。library/ 保存已确认可复用的素材包，连同来源说明一起复制进去；保留任务原件，包内使用相对引用。第一期没有自动提升或素材库检索命令，入口页提供目录链接。

## Git 与备份

任务说明、清单及 HTML 默认可进入 Git。images/、attachments/、inbox/ 和 library/ 下的原始素材默认忽略；HTML 自带的小型资源可随页面入库，超大素材应改用独立存储策略。忽略不代表已备份，Git 克隆不会恢复这些文件。

指定工作区之外的全新目录，手动运行：

```powershell
npm run workbench -- backup --to "E:\RanxinBackups\workbench-2026-10-29"
```

该命令复制完整 workbench（含 Git 忽略素材），拒绝覆盖已有备份目录、工作区内部目标、符号链接、目录联接及 .env 类文件。请替换为实际存在的磁盘或挂载位置；当前仓库未预设备份目的地，也未配置自动备份。

恢复时将备份中的 workbench 放回一个完整仓库的同名目录，先保护已有文件，再运行 workbench:check、workbench:render 并实际打开代表性 HTML。规则展示、CLI 和业务代码由仓库另行恢复；本备份不是整个仓库备份。复制过程中失败会保留不完整目标目录，排查后使用一个新目录重新备份，不把失败目录当作有效备份。

## 工具验证

```powershell
npm run workbench:test
npm run workbench:check
npm run workbench:render
```

管理工具仅依赖 Node.js 内置模块，不启动 Docker、不接触生产数据库或凭证。自动落盘规则见 [AGENTS.md](AGENTS.md)，流程图见 [规则展示](../docs/rules/html/workbench-local.html)。
