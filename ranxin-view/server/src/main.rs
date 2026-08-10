use actix_cors::Cors;
use actix_web::{web, App, HttpResponse, HttpServer};

use ranxinview_server::{auth, config, db, routes, services};

async fn health() -> HttpResponse {
    HttpResponse::Ok().json(serde_json::json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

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
        match services::doc_service::migrate_from_filesystem(&pool, &config.docs_dir).await {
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
    let rate_limiter_data = web::Data::new(auth::RateLimiter::new(5, 15));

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
            // Health
            .route("/api/health", web::get().to(health))
            // Auth
            .service(
                web::scope("/api/auth")
                    .route("/login", web::post().to(routes::auth::login)),
            )
            // Files (静态资源：图片、附件；markdown 正文已迁入 DB)
            .service(
                web::scope("/api/files")
                    .route("/{tail:.*}", web::get().to(routes::files::serve_file))
                    .route("/{tail:.*}", web::head().to(routes::files::head_file)),
            )
            // Docs
            .service(
                web::scope("/api/docs")
                    .route("", web::get().to(routes::docs::list_docs))
                    .route("", web::post().to(routes::docs::create_doc))
                    .route("/{slug:.*}/raw", web::get().to(routes::docs::get_doc_raw))
                    .route("/{slug:.*}", web::get().to(routes::docs::get_doc))
                    .route("/{slug:.*}", web::put().to(routes::docs::update_doc))
                    .route("/{slug:.*}", web::delete().to(routes::docs::delete_doc)),
            )
            // Categories
            .service(
                web::scope("/api/categories")
                    .route("", web::get().to(routes::categories::list_categories))
                    .route("", web::post().to(routes::categories::create_category)),
            )
            // Upload (auth required; 上传到 assets/ 目录)
            .service(
                web::scope("/api/upload")
                    .route("", web::post().to(routes::upload::upload_file)),
            )
            // Export
            .service(
                web::scope("/api/export")
                    .route("/docs", web::get().to(routes::export::export_docs_zip)),
            )
    })
    .bind(&addr)?
    .run()
    .await
}
