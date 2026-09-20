//! COS HEAD 复核冒烟：对已存在的对象执行 head_cos_object，打印真实错误
//! （需本地 .env 含 COS_* 配置；对象为部署冒烟时上传、软删但 COS 保留的文件）

#[tokio::test]
async fn head_cos_object_smoke() {
    env_logger::init();
    dotenvy::from_filename("../.env").ok();
    dotenvy::dotenv().ok();
    let config = ranxinview_server::config::Config::from_env();
    assert!(config.cos_enabled(), "COS 未配置");

    let key = "ranxin-view/cyberpunk/2026-09-20_122525-1785.png";
    match ranxinview_server::cos::head_cos_object(&config, key).await {
        Ok(size) => println!("HEAD OK, size={size}"),
        Err(e) => println!("HEAD FAILED: {e:?}"),
    }
}
