use axum::{
    extract::{Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use std::sync::Arc;

use crate::services::doh;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct DnsResolveQuery {
    pub host: String,
    pub profile: Option<u8>,
    pub record_type: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DnsPreferenceQuery {
    pub device_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DnsPreferencePayload {
    pub device_id: Option<String>,
    pub profile: u8,
}

fn dns_profiles_json() -> Value {
    json!([
        { "id": 0, "name": "Cloudflare DoH", "description": "DNS Anti-Bloqueio (padrão)" },
        { "id": 1, "name": "Google DoH", "description": "DNS Anti-Bloqueio" },
        { "id": 2, "name": "OpenDNS DoH", "description": "DNS Anti-Bloqueio" },
        { "id": 3, "name": "Provedor (Sistema)", "description": "DNS padrão da conexão" }
    ])
}

/// Resolve um host via DoH (IPv4 + IPv6) para diagnóstico/cache do canal Roku.
/// Perfis: 0 Cloudflare (padrão), 1 Google, 2 OpenDNS, 3 provedor (sistema).
/// Quando `profile` não é informado usa o perfil ativo configurado no backend.
pub async fn resolve_dns(
    State(state): State<Arc<AppState>>,
    Query(q): Query<DnsResolveQuery>,
) -> Json<Value> {
    let profile = match q.profile {
        Some(p) => doh::normalize_profile(p),
        None => doh::normalize_profile(state.doh_profile.load(Ordering::Relaxed)),
    };
    let host = q.host.trim().to_ascii_lowercase();
    if host.is_empty() {
        return Json(json!({ "ok": false, "error": "host obrigatório" }));
    }
    let grouped = doh::diagnose(&host, profile).await;
    let ipv6 = grouped.get("AAAA").cloned().unwrap_or_default();
    let ipv4 = grouped.get("A").cloned().unwrap_or_default();
    let rtype = q.record_type.unwrap_or_default().to_ascii_uppercase();
    let addresses: Vec<String> = match rtype.as_str() {
        "AAAA" => ipv6.clone(),
        "A" => ipv4.clone(),
        _ => {
            let mut all = ipv6.clone();
            all.extend(ipv4.clone());
            all
        }
    };
    Json(json!({
        "ok": !addresses.is_empty(),
        "host": host,
        "profile": profile,
        "provider": doh::provider_name(profile),
        "addresses": addresses,
        "ipv6": ipv6,
        "ipv4": ipv4,
        "dual_stack": !ipv6.is_empty() && !ipv4.is_empty()
    }))
}

/// Consulta o perfil DNS ativo no backend (usado pela tela Configurações do Roku).
pub async fn get_dns_preference(
    State(state): State<Arc<AppState>>,
    Query(q): Query<DnsPreferenceQuery>,
) -> Json<Value> {
    let profile = doh::normalize_profile(state.doh_profile.load(Ordering::Relaxed));
    Json(json!({
        "ok": true,
        "device_id": q.device_id,
        "profile": profile,
        "provider": doh::provider_name(profile),
        "ipv4_ipv6": true,
        "profiles": dns_profiles_json()
    }))
}

/// Altera o perfil DNS ativo (0..=3) — Configurações → Mudar DNS no app Roku.
pub async fn set_dns_preference(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<DnsPreferencePayload>,
) -> Json<Value> {
    let profile = doh::normalize_profile(payload.profile);
    state.doh_profile.store(profile, Ordering::Relaxed);
    Json(json!({
        "ok": true,
        "device_id": payload.device_id,
        "profile": profile,
        "provider": doh::provider_name(profile),
        "ipv4_ipv6": true,
        "dual_stack": true,
        "profiles": dns_profiles_json()
    }))
}
