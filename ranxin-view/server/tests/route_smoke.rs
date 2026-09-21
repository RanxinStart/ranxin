//! 路由冒烟测试：验证 photo scope 是否注册进 api_routes()
//! （不需要真实 PG：路由存在时因缺 Data 会返回非 404）

use actix_web::{test, App};

#[actix_web::test]
async fn photos_routes_registered() {
    let app = test::init_service(App::new().service(ranxinview_server::modules::api_routes())).await;

    for (method, uri) in [
        ("GET", "/api/photos"),
        ("POST", "/api/photos"),
        ("POST", "/api/photos/upload"),
        ("POST", "/api/photos/upload-url"),
        ("PUT", "/api/photos/1"),
        ("DELETE", "/api/photos/1"),
    ] {
        let req = test::TestRequest::default()
            .method(actix_web::http::Method::from_bytes(method.as_bytes()).unwrap())
            .uri(uri)
            .to_request();
        let resp = test::call_service(&app, req).await;
        let status = resp.status().as_u16();
        println!("{method} {uri} -> {status}");
        assert_ne!(status, 404, "{method} {uri} 返回 404：路由未注册！");
    }
}

#[actix_web::test]
async fn categories_route_still_works() {
    let app = test::init_service(App::new().service(ranxinview_server::modules::api_routes())).await;
    let req = test::TestRequest::get().uri("/api/categories").to_request();
    let resp = test::call_service(&app, req).await;
    println!("GET /api/categories -> {}", resp.status());
    assert_ne!(resp.status().as_u16(), 404);
}
