use actix_cors::Cors;
use actix_web::{web, App, HttpServer};

use ranxinview_server::{config, db, modules};

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    env_logger::init_from_env(env_logger::Env::new().default_filter_or("info"));

    let config = config::Config::from_env();
    let addr = config.addr();

    log::info!("Starting NeonGrid server on {}", addr);
    log::info!("Docs directory (assets only): {}", config.docs_dir);

    // 初始化 PG 连接池
    let pool = db::init_pool(&config.database_url).await;

    // 确保 admin 账号存在
    db::ensure_admin(&pool, &config.admin_user, &config.admin_pass)
        .await
        .expect("Failed to ensure admin user");

    // 一次性数据迁移：若 docs 表为空且磁盘上仍有 index.md，则从文件系统导入
    let docs_count = db::docs_count(&pool).await.unwrap_or(0);
    if docs_count == 0 {
        log::info!("Docs table empty, attempting one-time migration from filesystem...");
        match modules::doc::service::migrate_from_filesystem(&pool, &config.docs_dir).await {
            Ok((cats, docs)) => {
                log::info!(
                    "One-time migration succeeded: {} categories, {} docs imported from filesystem",
                    cats,
                    docs
                );
                log::info!(
                    "You may now safely remove the index.md files from {} (assets/ directories must be kept)",
                    config.docs_dir
                );
            }
            Err(e) => {
                log::warn!(
                    "One-time migration skipped/failed (continuing with empty DB): {}",
                    e
                );
            }
        }
    } else {
        log::info!("Docs table already populated ({} rows), skipping migration", docs_count);
    }

    let pool_data = web::Data::new(pool);
    let config_data = web::Data::new(config);
    // 登录限流器：15 分钟内最多 5 次尝试（IP + 用户名双维度）
    let rate_limiter_data = web::Data::new(modules::auth::RateLimiter::new(5, 15));

    HttpServer::new(move || {
        let cors = Cors::default()
            .allow_any_origin()
            .allow_any_method()
            .allow_any_header()
            .max_age(3600);

        App::new()
            .wrap(cors)
            .wrap(actix_web::middleware::Logger::default())
            .app_data(pool_data.clone())
            .app_data(config_data.clone())
            .app_data(rate_limiter_data.clone())
            .service(modules::api_routes())
    })
    .bind(&addr)?
    .run()
    .await
}
