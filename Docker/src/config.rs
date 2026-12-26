use std::env;

/// Versão única do aplicativo lida em tempo de compilação a partir do arquivo raiz `VERSION` via `build.rs`.
pub const APP_VERSION: &str = env!("APP_VERSION");
pub const APP_VERSION_CODE_STR: &str = env!("APP_VERSION_CODE");

/// Porta interna padrão do backend dedicado do Roku (sem exposição no host).
pub const DEFAULT_PORT: u16 = 3081;

pub fn app_version_code() -> u32 {
    APP_VERSION_CODE_STR.parse::<u32>().unwrap_or(80001)
}

pub fn app_version_label() -> String {
    format!("{APP_VERSION} ({APP_VERSION_CODE_STR})")
}

/// Configuração de runtime do servidor.
/// Credenciais IPTV (DNS principal/backup, usuário e senha) são obtidas dinamicamente via Painel Unificado (`/api/v2/auth`).
/// A chave do Aptabase é embutida diretamente no código-fonte.
#[derive(Debug, Clone)]
pub struct AppConfig {
    pub port: u16,
    pub public_roku_url: String,
    pub painel_url: String,
    pub painel_internal_url: Option<String>,
    pub admin_api_token: String,
    pub shortener_storage_path: String,
    pub stream_connect_timeout_ms: u64,
    pub stream_failover_retries: usize,
    /// Perfil DoH do backend: 0 Cloudflare (padrão), 1 Google, 2 OpenDNS, 3 provedor.
    pub doh_profile: u8,
}

impl AppConfig {
    /// Carrega configurações essenciais do ambiente.
    pub fn from_env() -> Self {
        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(DEFAULT_PORT);

        let public_roku_url = env::var("PUBLIC_ROKU_URL")
            .unwrap_or_else(|_| "https://roku-api.ricardtv.top".to_string())
            .trim_end_matches('/')
            .to_string();

        let painel_url = env::var("PAINEL_URL")
            .unwrap_or_else(|_| "https://painel.ricardtv.top".to_string())
            .trim_end_matches('/')
            .to_string();

        let painel_internal_url = env::var("PAINEL_INTERNAL_URL")
            .ok()
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty());

        let admin_api_token = env::var("ADMIN_API_TOKEN")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "playmax-roku-api-dev-token".to_string());

        let shortener_storage_path = env::var("SHORTENER_STORAGE_PATH")
            .unwrap_or_else(|_| "./data/shortlinks.json".to_string());

        let stream_connect_timeout_ms = env::var("STREAM_CONNECT_TIMEOUT_MS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(4000);

        let stream_failover_retries = env::var("STREAM_FAILOVER_RETRIES")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(2);

        let doh_profile = env::var("DOH_PROFILE")
            .ok()
            .and_then(|v| v.trim().parse::<u8>().ok())
            .filter(|p| *p <= 3)
            .unwrap_or(0);

        Self {
            port,
            public_roku_url,
            painel_url,
            painel_internal_url,
            admin_api_token,
            shortener_storage_path,
            stream_connect_timeout_ms,
            stream_failover_retries,
            doh_profile,
        }
    }
}
