use actix_cors::Cors;
use actix_web::{web, App, HttpResponse, HttpServer};
use std::sync::Mutex;

use ranxinview_server::{config, db, routes, services};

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
    log::info!("Docs directory: {}", config.docs_dir);

    // Init database
    let conn = db::init_db(&config.database_url).expect("Failed to init database");
    db::ensure_admin(&conn, &config.admin_user, &config.admin_pass)
        .expect("Failed to create admin user");
    let db_conn = web::Data::new(Mutex::new(conn));

    // Initial sync of docs to DB
    {
        let (cats, docs) = services::doc_service::sync_to_db(&db_conn, &config.docs_dir)
            .expect("Failed to sync docs");
        log::info!("Synced {} categories, {} docs", cats.len(), docs.len());
    }

    let config_data = web::Data::new(config);

    HttpServer::new(move || {
        let cors = Cors::default()
            .allow_any_origin()
            .allow_any_method()
            .allow_any_header()
            .max_age(3600);

        App::new()
            .wrap(cors)
            .wrap(actix_web::middleware::Logger::default())
            .app_data(db_conn.clone())
            .app_data(config_data.clone())
            // Health
            .route("/api/health", web::get().to(health))
            // Auth
            .service(
                web::scope("/api/auth")
                    .route("/login", web::post().to(routes::auth::login)),
            )
            // Files (static file serving from docs directory)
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
            // Upload
            .service(
                web::scope("/api/upload")
                    .route("", web::post().to(routes::upload::upload_file)),
            )
    })
    .bind(&addr)?
    .run()
    .await
}
