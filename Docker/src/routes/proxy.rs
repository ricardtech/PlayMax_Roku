use axum::{
    body::Body,
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;
use std::net::IpAddr;
use std::sync::Arc;
use tracing::warn;

use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct ProxyStreamQuery {
    pub url: String,
    pub backups: Option<String>,
    pub title: Option<String>,
    pub device_id: Option<String>,
    /// Cliente solicitante: `roku` (padrão neste backend dedicado).
    pub client: Option<String>,
    /// Versão do app Roku (ex.: `8.0.1`) usada no User-Agent enviado ao CDN Proxy.
    pub app_version: Option<String>,
    /// Versão do Roku OS (ex.: `11.0`) usada no User-Agent enviado ao CDN Proxy.
    pub os_version: Option<String>,
}

/// Mantém apenas caracteres seguros em tokens de versão (evita injeção de cabeçalho HTTP).
fn sanitize_version_token(raw: Option<&str>, fallback: &str) -> String {
    let cleaned: String = raw
        .unwrap_or("")
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_' || *c == '-')
        .take(24)
        .collect();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned
    }
}

/// User-Agent Roku encaminhado ao CDN Proxy: `Roku/DVP-{osVersion} (Play Max - Roku {appVersion})`.
pub fn build_roku_ua(app_version: &str, os_version: &str) -> String {
    format!("Roku/DVP-{os_version} (Play Max - Roku {app_version})")
}

struct ActiveStreamGuard {
    state: Arc<AppState>,
}

impl Drop for ActiveStreamGuard {
    fn drop(&mut self) {
        self.state.traffic.dec_active_stream();
    }
}

/// Proxy de streaming com failover automático entre origem primária e URLs backup,
/// reescrita de playlists HLS (.m3u8), suporte a Range (MP4/MKV), proteção SSRF e contagem de tráfego.
pub async fn stream_proxy(
    State(state): State<Arc<AppState>>,
    req_headers: HeaderMap,
    Query(q): Query<ProxyStreamQuery>,
) -> impl IntoResponse {
    let mut candidates = vec![q.url.trim().to_string()];
    if let Some(backups) = &q.backups {
        for b in backups.split('|') {
            let trimmed = b.trim();
            if !trimmed.is_empty() {
                candidates.push(trimmed.to_string());
            }
        }
    }

    candidates.retain(|u| is_safe_public_url(u));
    if candidates.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "URL de stream inválida ou bloqueada" })),
        )
            .into_response();
    }

    let max_attempts = state.config.stream_failover_retries.max(1) + 1;
    let device_tag = q.device_id.as_deref().unwrap_or("SMART-TV");
    let raw_ua = req_headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let detected = crate::services::device_detector::detect_device(None, raw_ua);

    // Backend dedicado ao Roku: usa UA Roku por padrão, preservando versão do app e do Roku OS
    // enviadas pelo canal (query `client=roku&app_version=..&os_version=..` e playlists reescritas).
    let client_lower = q.client.as_deref().unwrap_or("roku").trim().to_ascii_lowercase();
    let is_roku = client_lower.is_empty()
        || client_lower == "roku"
        || detected.os_family.eq_ignore_ascii_case("RokuOS");
    let roku_app_version = sanitize_version_token(q.app_version.as_deref(), crate::config::APP_VERSION);
    let roku_os_version = sanitize_version_token(
        q.os_version.as_deref().or(detected.os_version.as_deref()),
        "11.0",
    );

    let iptv_ua = if is_roku {
        build_roku_ua(&roku_app_version, &roku_os_version)
    } else {
        let prefix = if detected.device_type.eq_ignore_ascii_case("Mobile") {
            "PlayMax-Mobile"
        } else {
            "PlayMax-SmartTV"
        };
        let model = detected
            .model_hint
            .clone()
            .unwrap_or_else(|| format!("{} {}", detected.brand, detected.os_family));
        let os_label = detected
            .os_version
            .as_deref()
            .map(|v| format!("{} {}", detected.os_family, v))
            .unwrap_or_else(|| detected.os_family.clone());
        format!("{prefix}/{} (MSX; {os_label}; {model})", crate::config::APP_VERSION)
    };
    let range_hdr = req_headers.get(header::RANGE).and_then(|v| v.to_str().ok());
    let client_ip = crate::services::aptabase::extract_client_ip(&req_headers);


    for (idx, candidate) in candidates.iter().take(max_attempts).enumerate() {
        let lower_cand = candidate.to_ascii_lowercase();
        let is_vod_or_series = lower_cand.contains("/series/")
            || lower_cand.contains("/movie/")
            || lower_cand.ends_with(".mp4")
            || lower_cand.ends_with(".mkv")
            || lower_cand.ends_with(".avi");
        // VOD/Séries: sem Origin primeiro (igual ao ExoPlayer Android — evita 403 do Cloudflare WAF em ?_upstream=http://...).
        // Canais ao Vivo (HLS/TS): com Origin primeiro (mantém roteamento WARP no CDNProxy) com fallback sem Origin em 403.
        let origin_modes: [bool; 2] = if is_vod_or_series { [false, true] } else { [true, false] };

        for send_origin in origin_modes {
            let mut req = state
                .http
                .get(candidate)
                .header(header::USER_AGENT, &iptv_ua);
            if send_origin {
                req = req.header(header::ORIGIN, &state.config.public_roku_url);
            }
            if !client_ip.is_empty() {
                req = req
                    .header("X-Forwarded-For", &client_ip)
                    .header("X-Real-IP", &client_ip)
                    .header("X-Client-IP", &client_ip);
            }
            if let Some(r) = range_hdr {
                req = req.header(header::RANGE, r);
            }

            match req.send().await {
                Ok(resp) if resp.status().is_success() || resp.status() == StatusCode::PARTIAL_CONTENT => {
                    if idx == 0 && !device_tag.is_empty() && device_tag != "SMART-TV" {
                        let hb_title = q.title.clone().unwrap_or_default();
                        let hb_model = detected
                            .model_hint
                            .clone()
                            .unwrap_or_else(|| format!("{} {}", detected.brand, detected.os_family));
                        crate::services::painel_client::send_heartbeat_async(
                            state.http.clone(),
                            state.config.clone(),
                            device_tag.to_string(),
                            hb_model,
                            detected.device_type.clone(),
                            iptv_ua.clone(),
                            client_ip.clone(),
                            String::new(),
                            hb_title,
                            true,
                        );
                    }
                    if idx > 0 {
                        state.traffic.inc_failover();
                        warn!(
                            "Failover automático acionado para '{}' [MAC={device_tag}] (origem backup #{idx})",
                            q.title.as_deref().unwrap_or("stream")
                        );
                    }

                    let status = resp.status();
                    let final_url = resp.url().clone();
                    let content_type = resp
                        .headers()
                        .get(header::CONTENT_TYPE)
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("application/octet-stream")
                        .to_string();

                    let is_m3u8 = final_url.path().to_ascii_lowercase().ends_with(".m3u8")
                        || content_type.to_ascii_lowercase().contains("mpegurl");

                    if is_m3u8 {
                        if let Ok(playlist_text) = resp.text().await {
                            let rewritten = rewrite_m3u8(
                                &playlist_text,
                                &final_url,
                                device_tag,
                                q.title.as_deref(),
                                &roku_app_version,
                                &roku_os_version,
                                is_roku,
                            );
                            state.traffic.add_bytes(rewritten.len() as u64);
                            let mut out_headers = HeaderMap::new();
                            out_headers.insert(
                                header::CONTENT_TYPE,
                                "application/vnd.apple.mpegurl".parse().unwrap(),
                            );
                            out_headers.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
                            out_headers.insert("X-PlayMax-Failover-Index", idx.to_string().parse().unwrap());
                            return (StatusCode::OK, out_headers, rewritten).into_response();
                        }
                        break;
                    }

                    let mut out_headers = HeaderMap::new();
                    if let Ok(ct) = content_type.parse() {
                        out_headers.insert(header::CONTENT_TYPE, ct);
                    }
                    for h_name in [header::CONTENT_LENGTH, header::CONTENT_RANGE, header::ACCEPT_RANGES] {
                        if let Some(val) = resp.headers().get(&h_name) {
                            out_headers.insert(h_name, val.clone());
                        }
                    }
                    out_headers.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
                    out_headers.insert("X-PlayMax-Failover-Index", idx.to_string().parse().unwrap());

                    state.traffic.inc_active_stream();
                    let guard = Arc::new(ActiveStreamGuard {
                        state: Arc::clone(&state),
                    });
                    let state_for_bytes = Arc::clone(&state);
                    let stream = resp.bytes_stream();
                    let mapped_stream = StreamMeter {
                        inner: stream,
                        state: state_for_bytes,
                        _guard: guard,
                    };

                    return (status, out_headers, Body::from_stream(mapped_stream)).into_response();
                }
                Ok(resp) => {
                    let st = resp.status();
                    warn!("Origem #{idx} (origin={send_origin}) retornou HTTP {st} para {candidate} (final: {})", resp.url());
                    if st != StatusCode::FORBIDDEN && st != StatusCode::NOT_FOUND {
                        break;
                    }
                }
                Err(err) => {
                    warn!("Falha de conexão na origem #{idx} (origin={send_origin}) ({candidate}): {err}");
                    break;
                }
            }
        }
    }

    state.traffic.inc_failover();
    let detected = crate::services::device_detector::detect_device(None, raw_ua);
    let client_ip = crate::services::aptabase::extract_client_ip(&req_headers);
    if !crate::routes::msx::is_automated_bot(raw_ua) {
        crate::services::aptabase::track_error_async(
            state.http.clone(),
            device_tag.to_string(),
            "StreamProxyError".to_string(),
            format!("Todas as origens de stream falharam para '{}'", q.title.as_deref().unwrap_or("stream")),
            format!("URLs testadas: {}", candidates.join(" | ")),
            detected.os_family.clone(),
            detected.os_version.unwrap_or_default(),
            json!({
                "Código do Dispositivo": device_tag,
                "Marca": detected.brand,
                "Mídia": q.title,
                "Tentativas": candidates.len(),
                "IP": client_ip,
                "Versão App": crate::config::app_version_label()
            }),
        );
    }
    (
        StatusCode::BAD_GATEWAY,
        Json(json!({ "error": "Todas as origens de stream falharam" })),
    )
        .into_response()
}

/// Reescreve URLs relativas e absolutas dentro de um manifesto `.m3u8` para passarem pelo `/proxy/stream`
/// preservando `device_id`, `title`, `client=roku`, `app_version` e `os_version` (UA Roku em cada segmento).
fn rewrite_m3u8(
    body: &str,
    base_url: &reqwest::Url,
    device_id: &str,
    title: Option<&str>,
    app_version: &str,
    os_version: &str,
    is_roku: bool,
) -> String {
    let mut out = String::with_capacity(body.len() + 256);
    let did_q = urlencoding::encode(device_id);
    let title_q = title
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(|t| format!("&title={}", urlencoding::encode(t)))
        .unwrap_or_default();
    let roku_q = if is_roku {
        format!(
            "&client=roku&app_version={}&os_version={}",
            urlencoding::encode(app_version),
            urlencoding::encode(os_version)
        )
    } else {
        String::new()
    };

    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            out.push_str(line);
            out.push('\n');
            continue;
        }

        if let Ok(resolved) = base_url.join(trimmed) {
            out.push_str("/proxy/stream?url=");
            out.push_str(&urlencoding::encode(resolved.as_str()));
            out.push_str("&device_id=");
            out.push_str(&did_q);
            out.push_str(&title_q);
            out.push_str(&roku_q);
            out.push('\n');
        } else {
            out.push_str(line);
            out.push('\n');
        }
    }

    out
}

struct StreamMeter<S> {
    inner: S,
    state: Arc<AppState>,
    _guard: Arc<ActiveStreamGuard>,
}

impl<S> futures_core::Stream for StreamMeter<S>
where
    S: futures_core::Stream<Item = Result<axum::body::Bytes, reqwest::Error>> + Unpin,
{
    type Item = Result<axum::body::Bytes, std::io::Error>;

    fn poll_next(
        mut self: std::pin::Pin<&mut Self>,
        cx: &mut std::task::Context<'_>,
    ) -> std::task::Poll<Option<Self::Item>> {
        match std::pin::Pin::new(&mut self.inner).poll_next(cx) {
            std::task::Poll::Ready(Some(Ok(bytes))) => {
                self.state.traffic.add_bytes(bytes.len() as u64);
                std::task::Poll::Ready(Some(Ok(bytes)))
            }
            std::task::Poll::Ready(Some(Err(err))) => {
                std::task::Poll::Ready(Some(Err(std::io::Error::new(std::io::ErrorKind::Other, err))))
            }
            std::task::Poll::Ready(None) => std::task::Poll::Ready(None),
            std::task::Poll::Pending => std::task::Poll::Pending,
        }
    }
}

/// Bloqueia endereços internos/privados para prevenir SSRF no proxy.
pub fn is_safe_public_url(raw: &str) -> bool {
    let lower = raw.to_ascii_lowercase();
    if !lower.starts_with("https://") && !lower.starts_with("http://") {
        return false;
    }
    let without_scheme = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
        .unwrap_or("");
    let host_port = without_scheme.split('/').next().unwrap_or("");
    let host = host_port.split(':').next().unwrap_or("");

    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return false;
    }

    if let Ok(ip) = host.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                !(v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified())
            }
            IpAddr::V6(v6) => !(v6.is_loopback() || v6.is_unspecified()),
        };
    }

    true
}


#[derive(Debug, Deserialize)]
pub struct ImageProxyQuery {
    pub url: String,
}

/// Proxy leve para capas/logos HTTP em previews HTTPS (com proteção SSRF).
pub async fn image_proxy(
    State(state): State<Arc<AppState>>,
    Query(q): Query<ImageProxyQuery>,
) -> impl IntoResponse {
    let target = q.url.trim();
    if !is_safe_public_url(target) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    match state.http.get(target).send().await {
        Ok(resp) if resp.status().is_success() => {
            let ct = resp
                .headers()
                .get(header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("image/jpeg")
                .to_string();
            if !ct.to_ascii_lowercase().starts_with("image/") {
                return StatusCode::BAD_GATEWAY.into_response();
            }
            if let Ok(bytes) = resp.bytes().await {
                return (
                    StatusCode::OK,
                    [
                        (header::CONTENT_TYPE, ct),
                        (header::CACHE_CONTROL, "public, max-age=86400".to_string()),
                    ],
                    bytes,
                )
                    .into_response();
            }
            StatusCode::BAD_GATEWAY.into_response()
        }
        _ => StatusCode::BAD_GATEWAY.into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_ssrf_targets() {
        assert!(!is_safe_public_url("http://127.0.0.1:8080/secret"));
        assert!(!is_safe_public_url("http://169.254.169.254/latest/meta-data/"));
        assert!(!is_safe_public_url("http://192.168.1.1/admin"));
        assert!(!is_safe_public_url("http://localhost:3081/api/traffic"));
        assert!(is_safe_public_url("https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"));
    }

    #[test]
    fn builds_roku_user_agent_for_cdn_proxy() {
        assert_eq!(
            build_roku_ua("8.0.2", "11.0"),
            "Roku/DVP-11.0 (Play Max - Roku 8.0.2)"
        );
    }

    #[test]
    fn sanitizes_version_tokens_against_header_injection() {
        assert_eq!(sanitize_version_token(Some("8.0.1"), "fallback"), "8.0.1");
        assert_eq!(sanitize_version_token(Some("11.0\r\nX-Evil: 1"), "11.0"), "11.0X-Evil1");
        assert_eq!(sanitize_version_token(Some("   "), "11.0"), "11.0");
        assert_eq!(sanitize_version_token(None, "8.0.1"), "8.0.1");
    }

    #[test]
    fn rewrite_m3u8_preserves_roku_params() {
        let base = reqwest::Url::parse("https://cdn.example/live/master.m3u8").unwrap();
        let body = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n480p/index.m3u8\n";
        let out = rewrite_m3u8(
            body,
            &base,
            "02:41:24:DD:FF:EF",
            Some("Globo SP"),
            "8.0.1",
            "11.0",
            true,
        );
        assert!(out.contains("/proxy/stream?url="));
        assert!(out.contains("device_id=02%3A41%3A24%3ADD%3AFF%3AEF"));
        assert!(out.contains("client=roku"));
        assert!(out.contains("app_version=8.0.1"));
        assert!(out.contains("os_version=11.0"));
        assert!(out.contains("title=Globo%20SP"));
    }
}
