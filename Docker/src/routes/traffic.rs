use axum::{extract::State, Json};
use serde_json::{json, Value};
use std::sync::Arc;

use crate::state::AppState;

pub async fn health() -> Json<Value> {
    Json(json!({
        "status": "ok",
        "service": "playmax-roku-api",
        "app": "Play Max - Roku",
        "version": crate::config::APP_VERSION,
        "versionCode": crate::config::app_version_code(),
        "runtime": "rust-axum"
    }))
}

pub async fn get_traffic(State(state): State<Arc<AppState>>) -> Json<Value> {
    let snapshot = state.traffic.snapshot().await;
    Json(json!(snapshot))
}
