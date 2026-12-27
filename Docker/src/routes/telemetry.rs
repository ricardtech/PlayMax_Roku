use axum::{
    extract::State,
    http::HeaderMap,
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;

use crate::services::{aptabase, device_detector};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct DeviceTelemetryPayload {
    pub device_id: Option<String>,
    pub platform: Option<String>,
    pub user_agent: Option<String>,
    pub app_version: Option<String>,
    pub app_id: Option<String>,
    pub event: Option<String>,
    pub current_channel: Option<String>,
    pub username: Option<String>,
    pub media_type: Option<String>,
    pub category: Option<String>,
    pub series_name: Option<String>,
    pub episode_name: Option<String>,
    pub connection_type: Option<String>,
    pub speed_mbps: Option<f64>,
    pub ping_ms: Option<u64>,
    /// Informações detalhadas do Roku OS / Play Max - Roku (ou outra plataforma).
    pub device_model: Option<String>,
    pub device_brand: Option<String>,
    pub os_name: Option<String>,
    pub os_version: Option<String>,
    pub device_type: Option<String>,
    pub locale: Option<String>,
    pub country: Option<String>,
    pub device_key: Option<String>,
    pub media_id: Option<String>,
    pub media_title: Option<String>,
    pub stream_format: Option<String>,
    pub player_state: Option<String>,
    pub bitrate_kbps: Option<f64>,
    pub measured_bitrate_kbps: Option<f64>,
    pub buffer_ms: Option<u64>,
    pub playback_ms: Option<u64>,
    pub duration_ms: Option<u64>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    /// Propriedades extras específicas da plataforma (ex.: resolução, versão do Roku OS, mac, etc.).
    pub extra: Option<Value>,
}

fn non_empty(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

/// Normaliza nomes de eventos vindos do Play Max - Roku / WebApp / MSX para os nomes oficiais do Aptabase.
fn map_event_name(raw: Option<&str>) -> &'static str {
    let normalized = raw.map(|s| s.trim().to_ascii_lowercase());
    match normalized.as_deref() {
        Some("app_open")
        | Some("abertura do aplicativo")
        | Some("aplicativo iniciado")
        | Some("abriu aplicativo") => "Abriu Aplicativo",
        Some("play_channel") | Some("reproduzir canal") | Some("reproduziu canal") => {
            "Reproduziu Canal"
        }
        Some("play_movie") | Some("reproduzir filme") | Some("reproduziu filme") => {
            "Reproduziu Filme"
        }
        Some("play_series")
        | Some("reproduzir série")
        | Some("reproduzir serie")
        | Some("reproduziu série")
        | Some("reproduziu serie") => "Reproduziu Série",
        Some("speedtest_completed") | Some("teste de velocidade") => "Teste de Velocidade",
        Some("login_error") | Some("erro de login") => "Erro de Login",
        Some("device_blocked") | Some("acesso bloqueado pelo gestor de clientes") => {
            "Acesso Bloqueado pelo Gestor de Clientes"
        }
        Some("device_expired") | Some("assinatura expirada no gestor de clientes") => {
            "Assinatura Expirada no Gestor de Clientes"
        }
        Some("cdn_proxy_blocked") | Some("acesso bloqueado pelo cdn proxy") => {
            "Acesso Bloqueado pelo CDN Proxy"
        }
        Some("playback_error") | Some("erro de reprodução") | Some("erro de reproducao") => {
            "Erro de Reprodução"
        }
        Some("buffer_stall") | Some("instabilidade no canal") => "Instabilidade no Canal",
        Some("player_quality")
        | Some("qualidade de streaming")
        | Some("qualidade do streaming") => "Qualidade de Streaming",
        Some("profile_select") | Some("seleção de perfil") | Some("selecao de perfil") => {
            "Seleção de Perfil"
        }
        Some("traffic") | Some("tráfego") | Some("trafego") | Some("tráfego de dados") => {
            "Tráfego de Dados"
        }
        _ => "Abriu Aplicativo",
    }
}

/// Recebe telemetria do Play Max - Roku / Interaction Plugin do MSX / WebApp, identifica a plataforma e envia ao Aptabase.
pub async fn report_device(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<DeviceTelemetryPayload>,
) -> Json<Value> {
    state.traffic.inc_request();

    let header_ua = headers
        .get("user-agent")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let ua = payload.user_agent.as_deref().unwrap_or(header_ua);

    // Bloqueia robôs/crawlers/CLIs (no header HTTP ou no payload): não polui o Aptabase nem a lista de dispositivos.
    if (!header_ua.trim().is_empty() && crate::routes::msx::is_automated_bot(header_ua))
        || crate::routes::msx::is_automated_bot(ua)
    {
        return Json(json!({
            "ok": true,
            "blocked": true,
            "device_id": payload.device_id.unwrap_or_else(|| "SMART-TV".to_string()),
            "platform": "roku"
        }));
    }

    let mut detected = device_detector::detect_device(payload.platform.as_deref(), ua);
    let ua_lower = ua.to_ascii_lowercase();
    let is_web_browser = ua_lower.contains("mozilla/")
        && (ua_lower.contains("chrome")
            || ua_lower.contains("firefox")
            || ua_lower.contains("safari")
            || ua_lower.contains("edg/"))
        && !ua_lower.contains("roku");
    let is_roku = !is_web_browser
        && (detected.os_family.eq_ignore_ascii_case("RokuOS")
            || ua_lower.contains("roku")
            || payload
                .platform
                .as_deref()
                .map(|p| p.to_ascii_lowercase().contains("roku"))
                .unwrap_or(false)
            || payload
                .app_id
                .as_deref()
                .map(|a| a.to_ascii_lowercase().contains("roku"))
                .unwrap_or(false));
    // O canal nativo Play Max - Roku sempre é identificado como Roku/RokuOS/BrightScript,
    // mesmo que o User-Agent venha vazio ou personalizado.
    if is_roku {
        detected.brand = "Roku".to_string();
        detected.os_family = "RokuOS".to_string();
        detected.device_type = "Smart TV".to_string();
        detected.browser_engine = "BrightScript".to_string();
        detected.is_smart_tv = true;
    }

    let device_id = payload
        .device_id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "SMART-TV".to_string());

    let brand = if is_roku {
        "Roku".to_string()
    } else {
        non_empty(payload.device_brand.as_deref()).unwrap_or_else(|| detected.brand.clone())
    };
    let os_family = if is_roku {
        "RokuOS".to_string()
    } else {
        non_empty(payload.os_name.as_deref()).unwrap_or_else(|| detected.os_family.clone())
    };
    let os_version = non_empty(payload.os_version.as_deref()).or_else(|| detected.os_version.clone());
    let device_type = if is_roku {
        "Smart TV".to_string()
    } else {
        non_empty(payload.device_type.as_deref()).unwrap_or_else(|| detected.device_type.clone())
    };
    let device_model = non_empty(payload.device_model.as_deref())
        .or_else(|| detected.model_hint.clone())
        .unwrap_or_else(|| format!("{brand} {os_family}"));

    state
        .traffic
        .upsert_device(
            device_id.clone(),
            &detected,
            payload.current_channel.clone(),
            payload.speed_mbps,
            payload.ping_ms,
        )
        .await;

    let event_name = map_event_name(payload.event.as_deref());

    let auth_session = state.auth_cache.get(&device_id).await;
    let resolved_user = payload
        .username
        .clone()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            auth_session
                .as_ref()
                .map(|a| a.username.clone())
                .filter(|s| !s.trim().is_empty())
        });
    let resolved_dns = auth_session
        .as_ref()
        .map(|a| a.primary_dns.clone())
        .filter(|s| !s.trim().is_empty());

    let app_ver = payload.app_version.as_deref().unwrap_or(crate::config::APP_VERSION);
    let client_ip = aptabase::extract_client_ip(&headers);
    // Backend dedicado ao canal Roku: identidade sempre Play Max - Roku.
    let app_label = "Play Max - Roku";
    let package_name = "top.ricardtv.roku";
    let version_label = if is_roku {
        app_ver.to_string()
    } else {
        format!("{app_ver} ({})", crate::config::APP_VERSION_CODE_STR)
    };

    let mut props = json!({
        "Código do Dispositivo": device_id,
        "ID de Instalação": device_id,
        "Aplicativo": app_label,
        "Tipo de Aparelho": device_type,
        "Dispositivo": if is_roku { "Smart TV/Roku".to_string() } else { format!("{brand} {os_family}") },
        "Marca": brand,
        "Modelo": device_model,
        "Sistema": os_family,
        "Navegador": if is_roku { "BrightScript".to_string() } else { detected.browser_engine.clone() },
        "Pacote": package_name,
        "Conexão": payload.connection_type.as_deref().unwrap_or("Web / Smart TV"),
        "IP": client_ip,
        "Versão App": version_label
    });
    if let Some(extra) = payload.extra.as_ref().and_then(|v| v.as_object()) {
        if let Some(map) = props.as_object_mut() {
            for (key, value) in extra {
                if !key.trim().is_empty() && !value.is_null() {
                    map.insert(key.clone(), value.clone());
                }
            }
        }
    }
    if let Some(u) = &resolved_user {
        props["Usuário"] = json!(u);
    }
    if let Some(dns) = &resolved_dns {
        props["Servidor DNS"] = json!(dns);
    }
    if let Some(ver) = os_version {
        props["Versão SO"] = json!(ver);
    }
    if let Some(locale) = non_empty(payload.locale.as_deref()) {
        props["Idioma"] = json!(locale);
    }
    if let Some(country) = non_empty(payload.country.as_deref()) {
        props["País"] = json!(country);
    }
    if let Some(key) = non_empty(payload.device_key.as_deref()) {
        props["Chave do Aparelho"] = json!(key);
    }
    if let Some(app_id) = non_empty(payload.app_id.as_deref()) {
        props["ID do App"] = json!(app_id);
    }
    if let Some(mt) = &payload.media_type {
        props["Tipo"] = json!(mt);
    }
    if let Some(cat) = &payload.category {
        props["Categoria"] = json!(cat);
    }
    if let Some(sr) = &payload.series_name {
        props["Série"] = json!(sr);
    }
    if let Some(ep) = &payload.episode_name {
        props["Episódio"] = json!(ep);
    }
    if let Some(ch) = payload.current_channel.as_ref().or(payload.media_title.as_ref()) {
        props["Mídia"] = json!(ch);
    } else if !props.get("Mídia").and_then(|v| v.as_str()).map(|s| !s.trim().is_empty()).unwrap_or(false) {
        let fallback_media = props
            .get("Canal")
            .or_else(|| props.get("Filme"))
            .or_else(|| props.get("Série"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty());
        if let Some(m) = fallback_media {
            props["Mídia"] = json!(m);
        }
    }
    if let Some(id) = &payload.media_id {
        props["ID da Mídia"] = json!(id);
    }
    if let Some(fmt) = &payload.stream_format {
        props["Formato"] = json!(fmt);
    }
    if let Some(st) = &payload.player_state {
        props["Estado do Player"] = json!(st);
    }
    if let Some(spd) = payload.speed_mbps {
        props["Velocidade (Mbps)"] = json!(spd);
    }
    if let Some(png) = payload.ping_ms {
        props["Ping (ms)"] = json!(png);
    }
    if let Some(bps) = payload.bitrate_kbps {
        props["Bitrate (kbps)"] = json!(bps);
    }
    if let Some(bps) = payload.measured_bitrate_kbps {
        props["Bitrate Medido (kbps)"] = json!(bps);
    }
    if let Some(ms) = payload.buffer_ms {
        props["Buffer (ms)"] = json!(ms);
    }
    if let Some(ms) = payload.playback_ms {
        props["Tempo de Reprodução (ms)"] = json!(ms);
    }
    if let Some(ms) = payload.duration_ms {
        props["Duração (ms)"] = json!(ms);
    }
    if let Some(code) = &payload.error_code {
        props["Código do Erro"] = json!(code);
    }
    if let Some(msg) = &payload.error_message {
        props["Mensagem do Erro"] = json!(msg);
    }

    let hb_now_playing = props
        .get("Mídia")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let hb_user = props
        .get("Usuário")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let hb_offline = event_name == "Fechou Aplicativo" || event_name == "Sessão Encerrada";
    crate::services::painel_client::send_heartbeat_async(
        state.http.clone(),
        state.config.clone(),
        device_id.clone(),
        device_model.clone(),
        device_type.clone(),
        ua.to_string(),
        client_ip.clone(),
        hb_user,
        hb_now_playing,
        !hb_offline,
    );

    aptabase::track_event_async(state.http.clone(), event_name, device_id.clone(), props);

    Json(json!({
        "ok": true,
        "device_id": device_id,
        "event": event_name,
        "platform": "roku",
        "detected": detected
    }))
}

#[derive(Debug, Deserialize)]
pub struct ErrorTelemetryPayload {
    pub device_id: Option<String>,
    pub error_type: Option<String>,
    pub error_message: Option<String>,
    pub stack_trace: Option<String>,
    pub channel_or_title: Option<String>,
    pub stream_url: Option<String>,
    pub platform: Option<String>,
    pub app_version: Option<String>,
    pub device_brand: Option<String>,
    pub os_name: Option<String>,
    pub device_type: Option<String>,
}

/// Recebe erros detalhados do WebApp/Player e envia para a página "Erros e Falhas" do Aptabase (`/api/v0/error`).
pub async fn report_error(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<ErrorTelemetryPayload>,
) -> Json<Value> {
    let ua = headers
        .get("user-agent")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    // Bloqueia robôs/crawlers/CLIs: não envia erro falso ao Aptabase.
    if crate::routes::msx::is_automated_bot(ua) {
        return Json(json!({ "ok": true, "blocked": true }));
    }
    let mut detected = device_detector::detect_device(payload.platform.as_deref(), ua);
    let is_roku = detected.os_family.eq_ignore_ascii_case("RokuOS")
        || payload
            .platform
            .as_deref()
            .map(|p| p.to_ascii_lowercase().contains("roku"))
            .unwrap_or(false)
        || ua.to_ascii_lowercase().contains("roku");
    if is_roku {
        detected.brand = "Roku".to_string();
        detected.os_family = "RokuOS".to_string();
        detected.device_type = "Smart TV".to_string();
        detected.browser_engine = "BrightScript".to_string();
        detected.is_smart_tv = true;
    }
    let device_id = payload
        .device_id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "SMART-TV".to_string());
    let model = detected
        .model_hint
        .clone()
        .unwrap_or_else(|| format!("{} {}", detected.brand, detected.os_family));

    let auth_session = state.auth_cache.get(&device_id).await;
    let client_ip = aptabase::extract_client_ip(&headers);
    let err_brand = if is_roku {
        "Roku".to_string()
    } else {
        non_empty(payload.device_brand.as_deref()).unwrap_or_else(|| detected.brand.clone())
    };
    let err_os = if is_roku {
        "RokuOS".to_string()
    } else {
        non_empty(payload.os_name.as_deref()).unwrap_or_else(|| detected.os_family.clone())
    };
    let err_device_type = if is_roku {
        "Smart TV".to_string()
    } else {
        non_empty(payload.device_type.as_deref()).unwrap_or_else(|| detected.device_type.clone())
    };
    let err_version = if is_roku {
        non_empty(payload.app_version.as_deref())
            .unwrap_or_else(|| crate::config::APP_VERSION.to_string())
    } else {
        crate::config::app_version_label()
    };
    let mut err_props = json!({
        "Código do Dispositivo": device_id,
        "ID de Instalação": device_id,
        "Tipo de Aparelho": err_device_type,
        "Dispositivo": if is_roku { "Smart TV/Roku".to_string() } else { format!("{err_brand} {err_os}") },
        "Marca": err_brand,
        "Modelo": model,
        "Sistema": err_os,
        "Navegador": if is_roku { "BrightScript".to_string() } else { detected.browser_engine.clone() },
        "Aplicativo": "Play Max - Roku",
        "Pacote": "top.ricardtv.roku",
        "Mídia": payload.channel_or_title,
        "URL": payload.stream_url,
        "IP": client_ip,
        "Versão App": err_version
    });
    if let Some(auth) = &auth_session {
        if !auth.username.trim().is_empty() {
            err_props["Usuário"] = json!(auth.username);
        }
        if !auth.primary_dns.trim().is_empty() {
            err_props["Servidor DNS"] = json!(auth.primary_dns);
        }
    }

    aptabase::track_error_async(
        state.http.clone(),
        device_id.clone(),
        payload.error_type.unwrap_or_else(|| "ErroDeReproducao".to_string()),
        payload.error_message.unwrap_or_else(|| "Falha ao reproduzir mídia".to_string()),
        payload.stack_trace.unwrap_or_default(),
        detected.os_family.clone(),
        detected.os_version.clone().unwrap_or_else(|| "1.0".to_string()),
        err_props,
    );

    Json(json!({ "ok": true }))
}

/// Lista os dispositivos conectados e a distribuição por marca/OS para consumo do Painel Unificado.
pub async fn list_devices(State(state): State<Arc<AppState>>) -> Json<Value> {
    let snap = state.traffic.snapshot().await;
    Json(json!({
        "connected_devices_count": snap.connected_devices_count,
        "brand_breakdown": snap.brand_breakdown,
        "devices": snap.active_sessions
    }))
}
