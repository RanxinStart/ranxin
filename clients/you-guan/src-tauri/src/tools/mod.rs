// 外部工具统一入口
// 后续添加其他工具（如翻译工具）在此处声明子模块即可
pub mod cirno_mod;
// 引擎插件宿主：通过外部可执行插件扩展非 MV/MZ 引擎的支持
pub mod engine_plugin;
// VX Ace 文件桥的本地 HTTP 代理（让 cirno_* 命令无需改动就能读到 RGSS 数据）
pub mod vxace_bridge;
// 游戏启动生命周期：detect → prepare → attach → detach（插件按能力参与）
pub mod game_session;
// 网络活动：启动前拦截、会话记录、归因标签
pub mod net_activity;
