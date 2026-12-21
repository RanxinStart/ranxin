pub mod scene;
pub mod pre_prompt;
pub mod player;
pub mod prompt_item;
pub mod prompt_tag;
pub mod upload;
pub mod reference_image;
pub mod gilbert_image;
pub mod config_hub;
pub mod auth;
pub mod prompt_composer;
pub mod memo;

use axum::{
    routing::get,
    Router,
};
use crate::AppState;

/// 中央路由注册中心
///
/// 所有 API 端点统一在此注册，新增模块只需：
/// 1. 在 `modules/` 下创建模块目录（含 mod.rs/handler.rs/service.rs/model.rs）
/// 2. 在上方 `pub mod` 声明
/// 3. 在此函数中 `.nest("/prefix", module::routes())` 注册
///
/// # 路由索引
///
/// ## 系统
/// | 方法   | 路径         | 说明         |
/// |--------|-------------|-------------|
/// | GET    | /api/health | 健康检查      |
///
/// ## 场景管理 (/api/scenes)
/// | 方法   | 路径                                    | 说明              |
/// |--------|----------------------------------------|-------------------|
/// | GET    | /api/scenes                             | 场景列表           |
/// | POST   | /api/scenes                             | 创建场景           |
/// | GET    | /api/scenes/{id}                        | 场景详情（含场景级图片）|
/// | PUT    | /api/scenes/{id}                        | 更新场景           |
/// | DELETE | /api/scenes/{id}                        | 删除场景           |
/// | POST   | /api/scenes/{id}/clone                  | 克隆场景           |
/// | POST   | /api/scenes/{id}/upload-url             | 生成场景图片上传URL |
/// | POST   | /api/scenes/{id}/images                 | 注册场景参考例图     |
/// | DELETE | /api/scenes/{id}/images/{img_id}        | 删除场景图片        |
/// | GET    | /api/scenes/{id}/results                | 推演结果列表        |
/// | POST   | /api/scenes/{id}/results                | 创建推演结果        |
/// | GET    | /api/scenes/{id}/results/{rid}          | 推演结果详情（含图片）|
/// | DELETE | /api/scenes/{id}/results/{rid}          | 删除推演结果        |
/// | POST   | /api/scenes/{id}/results/{rid}/upload-url | 生成结果图片上传URL |
/// | POST   | /api/scenes/{id}/results/{rid}/images   | 注册结果图片        |
///
/// ## 前置 Prompt (/api/pre-prompts)
/// | 方法   | 路径                    | 说明           |
/// |--------|------------------------|----------------|
/// | GET    | /api/pre-prompts       | 前置Prompt列表  |
/// | POST   | /api/pre-prompts       | 新增前置Prompt  |
/// | PUT    | /api/pre-prompts/{id}  | 更新前置Prompt  |
/// | DELETE | /api/pre-prompts/{id}  | 删除前置Prompt  |
///
/// ## DNF 玩家库 (/api/players)
/// | 方法   | 路径                | 说明               |
/// |--------|---------------------|--------------------|
/// | GET    | /api/players        | 玩家列表            |
/// | POST   | /api/players        | 新增玩家            |
/// | PUT    | /api/players/{id}   | 更新玩家            |
/// | DELETE | /api/players/{id}   | 删除玩家            |
///
/// ## Prompt Item (/api/prompt-items)
/// | 方法   | 路径                                             | 说明                     |
/// |--------|-------------------------------------------------|--------------------------|
/// | GET    | /api/prompt-items                               | 顶层 Prompt Item 列表     |
/// | GET    | /api/prompt-items/results                       | 全部子结果平铺（含场景名与分类）|
/// | POST   | /api/prompt-items                               | 创建顶层 Prompt Item      |
/// | GET    | /api/prompt-items/{id}                          | Prompt Item 详情（含 children + images）|
/// | PUT    | /api/prompt-items/{id}                          | 更新 Prompt Item（部分更新）|
/// | DELETE | /api/prompt-items/{id}                          | 删除 Prompt Item（级联）  |
/// | POST   | /api/prompt-items/{id}/fork                     | 基于此 Prompt 新建顶层 Item|
/// | POST   | /api/prompt-items/{id}/results                  | 创建子结果（可带图片）    |
/// | PUT    | /api/prompt-items/{id}/results/{rid}            | 更新子结果               |
/// | DELETE | /api/prompt-items/{id}/results/{rid}            | 删除子结果               |
/// | POST   | /api/prompt-items/{id}/images                   | 添加图片（input/output）  |
///
/// ## 图片标签 (/api/prompt-tags)
/// | 方法   | 路径                                    | 说明                       |
/// |--------|----------------------------------------|----------------------------|
/// | GET    | /api/prompt-tags                       | 标签列表（含使用数量）       |
/// | POST   | /api/prompt-tags                       | 新建标签                    |
/// | PUT    | /api/prompt-tags/{id}                  | 重命名标签                  |
/// | DELETE | /api/prompt-tags/{id}                  | 删除标签（级联解除图片关联）  |
/// | PUT    | /api/prompt-tags/images/{image_id}/tags | 重设单张图片的标签集合       |
///
/// ## 提示词构建台 (/api/prompt-composer)
/// | 方法   | 路径                         | 说明                         |
/// |--------|------------------------------|------------------------------|
/// | GET    | /api/prompt-composer/workspace | 读取构建台完整工作区快照       |
/// | PUT    | /api/prompt-composer/workspace | 事务保存工作区完整快照         |
///
/// ## 公共上传 (/api/uploads)
/// | 方法   | 路径                  | 说明                              |
/// |--------|----------------------|-----------------------------------|
/// | POST   | /api/uploads/image   | 生成预签名 URL（先查重，命中则复用）|
/// | POST   | /api/uploads/confirm | 确认上传成功，写入全局注册表        |
///
/// ## 参考图库 (/api/reference-images)
/// | 方法   | 路径                       | 说明                          |
/// |--------|---------------------------|-------------------------------|
/// | GET    | /api/reference-images     | 参考图列表                      |
/// | POST   | /api/reference-images     | 新增参考图（上传后注册）          |
/// | PUT    | /api/reference-images/{id}| 更新参考图（label/sort_order） |
/// | DELETE | /api/reference-images/{id}| 删除参考图                      |
///
/// ## Gilbert 图片混淆 (/api/gilbert-images)
/// | 方法   | 路径                            | 说明                                    |
/// |--------|--------------------------------|-----------------------------------------|
/// | GET    | /api/gilbert-images            | 已保存图片列表（时间倒序）                 |
/// | POST   | /api/gilbert-images/upload-url | 签发时间戳命名上传预签名 URL（仅 PNG）      |
/// | POST   | /api/gilbert-images            | 注册保存记录（HEAD COS 权威校验后幂等写入） |
/// | DELETE | /api/gilbert-images/{id}       | 删除保存记录（COS 对象保留）               |
///
/// ## 备忘录 (/api/memos)
/// | 方法   | 路径                | 说明         |
/// |--------|---------------------|--------------|
/// | GET    | /api/memos          | 备忘录列表（时间倒序）|
/// | POST   | /api/memos          | 新增备忘录    |
/// | PUT    | /api/memos/{id}     | 更新备忘录    |
/// | DELETE | /api/memos/{id}     | 删除备忘录    |
pub fn api_routes() -> Router<AppState> {
    Router::new()
        .route("/health", get(|| async { "OK" }))
        .nest("/auth", auth::routes())
        .nest("/scenes", scene::routes())
        .nest("/pre-prompts", pre_prompt::routes())
        .nest("/players", player::routes())
        .nest("/prompt-items", prompt_item::routes())
        .nest("/prompt-tags", prompt_tag::routes())
        .nest("/prompt-composer", prompt_composer::routes())
        .nest("/uploads", upload::routes())
        .nest("/reference-images", reference_image::routes())
        .nest("/gilbert-images", gilbert_image::routes())
        .nest("/memos", memo::routes())
        .nest("/cfg", config_hub::admin_routes())
}
