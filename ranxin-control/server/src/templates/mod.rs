/// Nginx 配置模板模块
///
/// 模板文件位于 src/templates/ 下，编译时通过 include_str! 嵌入二进制。
/// 运行时无需依赖文件系统，确保容器无状态。
pub struct TemplateRegistry;

impl TemplateRegistry {
    /// 单个项目 Gateway 配置模板
    pub fn project_conf() -> &'static str {
        include_str!("project.conf.j2")
    }
}
