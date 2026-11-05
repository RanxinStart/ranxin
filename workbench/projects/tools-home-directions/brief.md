# Ranxin Tools 首页视觉方向样张

## 需求

- 对 ranxin-tools 做与 control 同等级的前端重构：工程基线、死代码清理、工具内页视觉统一、首页与工具外壳。
- 首页完全重构，不使用背景图、立绘与装饰性位图。
- 先提供三个视觉方向样张供选择，选定后再落到 Vue + Tailwind 实现。

## 当前方向

待用户选定：

- `direction-a-workbench.html`：现代工具工作台（浅色纸感 + 樱粉/天青点缀，卡片网格）。
- `direction-b-galgame.html`：保留 Galgame 调性（暗夜舞台 + 月白文字 + 金箔/樱粉，纵向章节式列表）。
- `direction-c-editorial.html`：极简编辑风（黑白灰 + 单一砖红强调，索引式列表）。

## 已有约束

- 四个真实工具：场景参数管理器、DNF 竞拍收益计算器、Gilbert 图片混淆器、ConfigHub 配置管理器。
- 不引入图片资源；图标使用内联 SVG 或排版符号。
- 样张只表达视觉与信息结构，不实现交互与后端。

## 存储与备份

样张以独立 HTML 存于 `html/`，不包含外部图片与远程字体依赖。交付前按工作台规则运行 check 与 render。
