# Control App（规划中）

> 本文档描述的 Control App 尚未实现，属于未来规划。

## 1. 生命周期管理模型

Ranxin 计划引入统一控制面（Control Plane）：

### Control App 职责：

* 项目上线（register）
* 项目下线（unregister）
* 生成 Gateway 配置
* 控制 Entry 启停
* 管理项目状态

### 控制流：

```text
Control App
    ↓
Project Registry
    ↓
Config Generator
    ↓
Gateway (read-only)
```

---

## 2. 配置管理原则

* Gateway 配置必须由系统生成
* 禁止人工直接修改 Gateway 配置文件
* 所有变更必须通过 Control App

配置文件策略：

* 按项目拆分 `.conf`
* Gateway 仅加载生成目录
* 支持插拔式启停
