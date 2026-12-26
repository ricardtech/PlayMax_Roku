use axum::extract::Query;
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::services::doh;

#[derive(Debug, Deserialize)]
pub struct DnsResolveQuery {
    pub host: String,
    pub profile: Option<u8>,
    pub record_type: Option<String>,
}

/// Resolve um host via DoH para fins de diagnóstico/cache do canal Roku.
/// Perfis: 0 Cloudflare (padrão), 1 Google, 2 OpenDNS, 3 provedor (sistema).
pub async fn resolve_dns(Query(q): Query<DnsResolveQuery>) -> Json<Value> {
    let profile = doh::normalize_profile(q.profile.unwrap_or(0));
    let host = q.host.trim().to_ascii_lowercase();
    if host.is_empty() {
        return Json(json!({ "ok": false, "error": "host obrigatório" }));
    }
    let grouped = doh::diagnose(&host, profile).await;
    let rtype = q.record_type.unwrap_or_default().to_ascii_uppercase();
    let addresses: Vec<String> = match rtype.as_str() {
        "AAAA" => grouped.get("AAAA").cloned().unwrap_or_default(),
        "A" => grouped.get("A").cloned().unwrap_or_default(),
        _ => {
            let mut all = grouped.get("AAAA").cloned().unwrap_or_default();
            all.extend(grouped.get("A").cloned().unwrap_or_default());
            all
        }
    };
    Json(json!({
        "ok": !addresses.is_empty(),
        "host": host,
        "profile": profile,
        "provider": provider_name(profile),
        "addresses": addresses,
        "ipv6": grouped.get("AAAA").cloned().unwrap_or_default(),
        "ipv4": grouped.get("A").cloned().unwrap_or_default()
    }))
}

fn provider_name(profile: u8) -> &'static str {
    match profile {
        1 => "Google DoH",
        2 => "OpenDNS DoH",
        3 => "Provedor (sistema)",
        _ => "Cloudflare DoH",
    }
}
