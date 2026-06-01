# Ranxin Universe Agents (宇宙子系统清单)

这里记录了整个微服务宇宙中规划的所有子项目/智能体（Agents）。

## 已规划系统 (Agents)

### 1. **ranxinView (视觉展示舱)**
* **定位**：全宇宙的“门面”，用于公开展示博客文章、图片、Live2D 看板娘。
* **技术栈**：Rust (后端) + Vite/React (前端)。
* **挂载域名**：`blog.ranxin.cc`

### 2. **ranxin-agent-memory (记忆中枢)**
* **定位**：负责收集、整理、归档日常的所有碎片化输入。
* **技术栈**：Python (含大模型 MCP 接口) + Vite/React (前端)。
* **挂载域名**：`memory.ranxin.cc`

### 3. **ranxin-vault (密钥存储室 - 规划中)**
* **定位**：私有化极高的自用后台，存储 CLI 工具凭证、账号密码、私密信息。
* **挂载域名**：`vault.ranxin.cc` (暂定)

### 4. **ranxin-tools (工具百宝箱 - 规划中)**
* **定位**：各种提升效率的网页端小工具合集。
* **挂载域名**：`tools.ranxin.cc` (暂定)

---
> 提示：本清单作为宇宙拓展蓝图，新增任何子系统后，请在此处补充说明并在 Nginx 总网关添加相应的路由配置文件。
