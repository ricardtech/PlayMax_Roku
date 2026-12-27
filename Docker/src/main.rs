mod config;
mod routes;
mod services;
mod state;

use axum::{
    extract::State,
    http::HeaderMap,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use std::net::SocketAddr;
use std::sync::Arc;
use tower_http::{
    compression::CompressionLayer,
    cors::{Any, CorsLayer},
    services::ServeDir,
};
use tracing::info;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::config::AppConfig;
use crate::state::AppState;

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "playmax_roku_api=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let cfg = AppConfig::from_env();
    let port = cfg.port;
    let state = AppState::new(cfg).await;

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/", get(root_handler))
        .route("/robots.txt", get(robots_handler))
        .route("/version.json", get(version_handler))
        // MSX JSON endpoints (suporta /start.json e /msx/start.json)
        .route("/start.json", get(routes::msx::get_start_json))
        .route("/msx/start.json", get(routes::msx::get_start_json))
        .route("/msx/entry.json", get(routes::msx::get_entry_json))
        .route("/msx/menu.json", get(routes::msx::get_menu_json))
        .route("/msx/home.json", get(routes::msx::get_home_json))
        .route("/msx/live.json", get(routes::msx::get_live_json))
        .route("/msx/vod.json", get(routes::msx::get_vod_json))
        .route("/msx/series.json", get(routes::msx::get_series_json))
        .route("/msx/sports.json", get(routes::msx::get_sports_json))
        .route("/msx/account.json", get(routes::msx::get_account_json))
        .route("/api/app/bootstrap", get(routes::msx::get_app_bootstrap))
        .route("/api/app/catalog/live", get(routes::msx::get_catalog_live))
        .route("/api/app/catalog/vod", get(routes::msx::get_catalog_vod))
        .route("/api/app/catalog/series", get(routes::msx::get_catalog_series))
        .route("/api/app/catalog/sports", get(routes::msx::get_catalog_sports))
        .route("/api/app/epg", get(routes::msx::get_channel_epg))
        .route("/api/app/vod-info", get(routes::msx::get_vod_info))
        .route("/api/app/series-info", get(routes::msx::get_series_info))
        .route(
            "/api/app/favorites",
            get(routes::msx::proxy_painel_sync)
                .post(routes::msx::proxy_painel_sync)
                .delete(routes::msx::proxy_painel_sync),
        )
        .route(
            "/api/app/progress",
            get(routes::msx::proxy_painel_sync).post(routes::msx::proxy_painel_sync),
        )
        // Encurtador de links & redirector
        .route("/s/{code}", get(routes::shortener::resolve_short_link))
        .route(
            "/api/shortener",
            get(routes::shortener::list_short_links).post(routes::shortener::create_short_link),
        )
        // Teste de velocidade HTML5 real
        .route("/api/speedtest/ping", get(routes::speedtest::ping))
        .route("/api/speedtest/download", get(routes::speedtest::download))
        .route("/api/speedtest/upload", post(routes::speedtest::upload))
        // Telemetria Smart TV + Aptabase
        .route("/api/telemetry/device", post(routes::telemetry::report_device))
        .route("/api/telemetry/error", post(routes::telemetry::report_error))
        .route("/api/telemetry/devices", get(routes::telemetry::list_devices))
        // Resolução DNS Anti-Bloqueio (DoH) para canais/player Roku
        .route("/api/dns/resolve", get(routes::dns_resolve::resolve_dns))
        .route(
            "/api/dns/preference",
            get(routes::dns_resolve::get_dns_preference)
                .post(routes::dns_resolve::set_dns_preference),
        )
        // Proxy com Auto-Failover & Tráfego
        .route("/proxy/stream", get(routes::proxy::stream_proxy))
        .route("/proxy/image", get(routes::proxy::image_proxy))
        .route("/api/traffic", get(routes::traffic::get_traffic))
        .route("/health", get(routes::traffic::health))
        // Logos oficiais usados pela página raiz de diagnóstico
        .nest_service("/assets", ServeDir::new("public/assets"))
        .layer(CompressionLayer::new())
        .layer(cors)
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    info!("Play Max - Roku API (Rust/Axum) rodando em http://{addr}");

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Falha ao vincular porta TCP");

    axum::serve(listener, app)
        .await
        .expect("Erro no servidor HTTP");
}

async fn version_handler() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "name": "Play Max - Roku API",
        "app": "Play Max - Roku",
        "version": crate::config::APP_VERSION,
        "versionCode": crate::config::app_version_code()
    }))
}

async fn robots_handler() -> impl IntoResponse {
    (
        [(axum::http::header::CONTENT_TYPE, "text/plain; charset=utf-8")],
        "User-agent: *\nDisallow: /\n",
    )
}

async fn root_handler(State(state): State<Arc<AppState>>, headers: HeaderMap) -> impl IntoResponse {
    // Sem página HTML de diagnóstico: a raiz devolve apenas o start.json do MSX.
    // Robôs/crawlers recebem 404 para não indexarem nem consumirem telemetria.
    let ua = headers
        .get(axum::http::header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if routes::msx::is_automated_bot(ua) {
        return (axum::http::StatusCode::NOT_FOUND, "Not Found").into_response();
    }
    let mac_address = services::mac::resolve_persistent_mac(&headers, None);
    let base = routes::msx::resolve_base_url(&headers, &state.config);
    Json(services::msx_builder::build_start_json(&base, &mac_address)).into_response()
}
