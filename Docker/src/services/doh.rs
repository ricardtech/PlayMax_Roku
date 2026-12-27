//! Resolvedor DNS Anti-Bloqueio (DoH / DNS-over-HTTPS) para o Play Max - Roku.
//!
//! Perfis (mesma numeração do app Android / Roku):
//! - `0`: Cloudflare DoH (padrão) — `https://cloudflare-dns.com/dns-query?name=...&type=...`
//! - `1`: Google DoH — `https://dns.google/resolve?name=...&type=...`
//! - `2`: OpenDNS DoH (wireformat `application/dns-message`) — `https://doh.opendns.com/dns-query`
//! - `3`: DNS padrão do provedor (resolução do sistema)
//!
//! Comportamento: consulta `AAAA` (IPv6) e `A` (IPv4) em paralelo para cada provedor,
//! retornando ambos os endereços (IPv6 primeiro), com cache em memória (10 min),
//! failover entre provedores DoH e, por último, fallback para o resolvedor padrão
//! do sistema operacional. O perfil ativo pode ser alterado em runtime pelo app
//! (Configurações → Mudar DNS) via `/api/dns/preference`.

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use serde_json::Value;
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

const DOH_TIMEOUT: Duration = Duration::from_secs(4);
const CACHE_TTL: Duration = Duration::from_secs(600);

const CLOUDFLARE_JSON: &str = "https://cloudflare-dns.com/dns-query";
const GOOGLE_JSON: &str = "https://dns.google/resolve";
const OPENDNS_WIRE: &str = "https://doh.opendns.com/dns-query";

type DohCache = moka::future::Cache<String, Vec<IpAddr>>;

fn cache() -> &'static DohCache {
    static CACHE: OnceLock<DohCache> = OnceLock::new();
    CACHE.get_or_init(|| {
        DohCache::builder()
            .max_capacity(4_096)
            .time_to_live(CACHE_TTL)
            .build()
    })
}

fn bootstrap_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(DOH_TIMEOUT)
            .timeout(DOH_TIMEOUT)
            .user_agent(format!("PlayMax-Roku-DoH/{}", crate::config::APP_VERSION))
            .build()
            .expect("Falha ao inicializar cliente bootstrap DoH")
    })
}

/// Perfil DoH selecionado (0..=3).
pub fn normalize_profile(profile: u8) -> u8 {
    if profile > 3 { 0 } else { profile }
}

/// Nome amigável do perfil/provedor DNS.
pub fn provider_name(profile: u8) -> &'static str {
    match normalize_profile(profile) {
        1 => "Google DoH",
        2 => "OpenDNS DoH",
        3 => "Provedor (Sistema)",
        _ => "Cloudflare DoH",
    }
}

/// Resolve `host` usando o perfil DoH informado.
/// Retorna IPv6 (`AAAA`) primeiro e IPv4 (`A`) em seguida; em falha usa o sistema.
pub async fn resolve_host(host: &str, profile: u8) -> Vec<IpAddr> {
    let host = host.trim().trim_end_matches('.').to_ascii_lowercase();
    if host.is_empty() {
        return Vec::new();
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        return vec![ip];
    }
    let profile = normalize_profile(profile);
    if profile == 3 {
        return system_lookup(&host).await;
    }
    let key = format!("{profile}:{host}");
    if let Some(cached) = cache().get(&key).await {
        return cached;
    }

    let mut out = query_profile(&host, profile).await;
    if out.is_empty() {
        // Failover final: resolvedor padrão do provedor/SO.
        out = system_lookup(&host).await;
    }
    if !out.is_empty() {
        cache().insert(key, out.clone()).await;
    }
    out
}

async fn query_profile(host: &str, profile: u8) -> Vec<IpAddr> {
    // Ordem de provedores com failover conforme o perfil escolhido.
    let order: &[u8] = match normalize_profile(profile) {
        1 => &[1, 0, 2],
        2 => &[2, 0, 1],
        _ => &[0, 1, 2],
    };
    for provider in order {
        let addrs = query_provider(host, *provider).await;
        if !addrs.is_empty() {
            return addrs;
        }
    }
    Vec::new()
}

async fn query_provider(host: &str, provider: u8) -> Vec<IpAddr> {
    // Consulta AAAA (IPv6) e A (IPv4) em paralelo para não atrasar o IPv4
    // quando o host não possui registro IPv6 (ou vice-versa).
    let (v6, v4) = match provider {
        0 => tokio::join!(
            query_json(CLOUDFLARE_JSON, host, 28),
            query_json(CLOUDFLARE_JSON, host, 1)
        ),
        1 => tokio::join!(
            query_json(GOOGLE_JSON, host, 28),
            query_json(GOOGLE_JSON, host, 1)
        ),
        2 => tokio::join!(query_wire(host, 28), query_wire(host, 1)),
        _ => (Vec::new(), Vec::new()),
    };
    merge_ip_lists(v6, v4)
}

/// Junta IPv6 + IPv4 preservando ordem e sem duplicatas.
fn merge_ip_lists(v6: Vec<IpAddr>, v4: Vec<IpAddr>) -> Vec<IpAddr> {
    let mut merged = Vec::with_capacity(v6.len() + v4.len());
    for ip in v6.into_iter().chain(v4.into_iter()) {
        if is_valid_ip(ip) && !merged.contains(&ip) {
            merged.push(ip);
        }
    }
    merged
}

async fn query_json(endpoint: &str, host: &str, record_type: u16) -> Vec<IpAddr> {
    let rtype = if record_type == 28 { "AAAA" } else { "A" };
    let url = format!(
        "{endpoint}?name={}&type={rtype}",
        urlencoding::encode(host)
    );
    let resp = match bootstrap_client()
        .get(&url)
        .header("Accept", "application/dns-json")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return Vec::new(),
    };
    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    parse_json_answers(&body, record_type)
}

fn parse_json_answers(body: &Value, record_type: u16) -> Vec<IpAddr> {
    let mut out = Vec::new();
    let Some(answers) = body.get("Answer").and_then(|a| a.as_array()) else {
        return out;
    };
    for ans in answers {
        let typ = ans.get("type").and_then(|t| t.as_u64()).unwrap_or(0) as u16;
        if typ != record_type {
            continue;
        }
        if let Some(data) = ans.get("data").and_then(|d| d.as_str()) {
            if let Ok(ip) = data.trim().parse::<IpAddr>() {
                if is_valid_ip(ip) && !out.contains(&ip) {
                    out.push(ip);
                }
            }
        }
    }
    out
}

async fn query_wire(host: &str, record_type: u16) -> Vec<IpAddr> {
    let packet = build_dns_query(host, record_type);
    let resp = match bootstrap_client()
        .post(OPENDNS_WIRE)
        .header("Content-Type", "application/dns-message")
        .header("Accept", "application/dns-message")
        .body(packet)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r,
        _ => return Vec::new(),
    };
    let bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(_) => return Vec::new(),
    };
    parse_dns_response(&bytes, record_type)
}

fn is_valid_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => !v4.is_unspecified(),
        IpAddr::V6(v6) => !v6.is_unspecified(),
    }
}

async fn system_lookup(host: &str) -> Vec<IpAddr> {
    match tokio::net::lookup_host((host, 0)).await {
        Ok(iter) => {
            let mut v6 = Vec::new();
            let mut v4 = Vec::new();
            for addr in iter {
                let ip = addr.ip();
                if ip.is_ipv6() {
                    if !v6.contains(&ip) {
                        v6.push(ip);
                    }
                } else if !v4.contains(&ip) {
                    v4.push(ip);
                }
            }
            merge_ip_lists(v6, v4)
        }
        Err(_) => Vec::new(),
    }
}

/// Monta uma consulta DNS (wireformat) para o tipo informado (1=A, 28=AAAA).
fn build_dns_query(host: &str, record_type: u16) -> Vec<u8> {
    let mut buf = Vec::with_capacity(64);
    let id: u16 = 0x1a2b;
    buf.extend_from_slice(&id.to_be_bytes());
    buf.extend_from_slice(&0x0100u16.to_be_bytes()); // RD
    buf.extend_from_slice(&1u16.to_be_bytes()); // QDCOUNT
    buf.extend_from_slice(&0u16.to_be_bytes()); // ANCOUNT
    buf.extend_from_slice(&0u16.to_be_bytes()); // NSCOUNT
    buf.extend_from_slice(&0u16.to_be_bytes()); // ARCOUNT
    for label in host.split('.') {
        if label.is_empty() {
            continue;
        }
        let bytes = label.as_bytes();
        let len = bytes.len().min(63);
        buf.push(len as u8);
        buf.extend_from_slice(&bytes[..len]);
    }
    buf.push(0);
    buf.extend_from_slice(&record_type.to_be_bytes());
    buf.extend_from_slice(&1u16.to_be_bytes()); // IN
    buf
}

fn skip_dns_name(buf: &[u8], mut pos: usize) -> usize {
    while pos < buf.len() {
        let len = buf[pos];
        if len == 0 {
            return pos + 1;
        }
        if (len & 0xc0) == 0xc0 {
            return pos + 2;
        }
        pos += 1 + len as usize;
    }
    pos
}

/// Extrai endereços do tipo solicitado de uma resposta DNS wireformat (com suporte a compressão).
fn parse_dns_response(buf: &[u8], record_type: u16) -> Vec<IpAddr> {
    let mut out = Vec::new();
    if buf.len() < 12 {
        return out;
    }
    let qdcount = u16::from_be_bytes([buf[4], buf[5]]);
    let ancount = u16::from_be_bytes([buf[6], buf[7]]);
    let mut pos = 12usize;
    for _ in 0..qdcount {
        pos = skip_dns_name(buf, pos);
        pos = pos.saturating_add(4);
        if pos > buf.len() {
            return out;
        }
    }
    for _ in 0..ancount {
        if pos >= buf.len() {
            break;
        }
        pos = skip_dns_name(buf, pos);
        if pos + 10 > buf.len() {
            break;
        }
        let typ = u16::from_be_bytes([buf[pos], buf[pos + 1]]);
        let rdlen = u16::from_be_bytes([buf[pos + 8], buf[pos + 9]]) as usize;
        let rdata_start = pos + 10;
        let rdata_end = rdata_start + rdlen;
        if rdata_end > buf.len() {
            break;
        }
        if typ == record_type {
            let data = &buf[rdata_start..rdata_end];
            match (typ, data.len()) {
                (1, 4) => {
                    let ip = IpAddr::from([data[0], data[1], data[2], data[3]]);
                    if is_valid_ip(ip) && !out.contains(&ip) {
                        out.push(ip);
                    }
                }
                (28, 16) => {
                    let mut octets = [0u8; 16];
                    octets.copy_from_slice(data);
                    let ip = IpAddr::from(octets);
                    if is_valid_ip(ip) && !out.contains(&ip) {
                        out.push(ip);
                    }
                }
                _ => {}
            }
        }
        pos = rdata_end;
    }
    out
}

/// Resolvedor customizado para o cliente `reqwest` do backend (anti-bloqueio DNS).
/// O perfil é compartilhado e pode ser alterado em runtime (Configurações → Mudar DNS).
#[derive(Clone)]
pub struct DohResolver {
    profile: Arc<AtomicU8>,
}

impl DohResolver {
    #[allow(dead_code)]
    pub fn new(profile: u8) -> Arc<Self> {
        Self::from_shared(Arc::new(AtomicU8::new(normalize_profile(profile))))
    }

    pub fn from_shared(profile: Arc<AtomicU8>) -> Arc<Self> {
        Arc::new(Self { profile })
    }
}

impl Resolve for DohResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_string();
        let profile = normalize_profile(self.profile.load(Ordering::Relaxed));
        Box::pin(async move {
            let ips = resolve_host(&host, profile).await;
            if ips.is_empty() {
                return Err(format!("DoH não resolveu o host '{host}'").into());
            }
            let addrs: Vec<SocketAddr> = ips
                .into_iter()
                .map(|ip| SocketAddr::new(ip, 0))
                .collect();
            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

/// Helper de diagnóstico: retorna mapa tipo → endereços resolvidos para um host.
pub async fn diagnose(host: &str, profile: u8) -> HashMap<String, Vec<String>> {
    let mut map = HashMap::new();
    let addrs = resolve_host(host, profile).await;
    let v6: Vec<String> = addrs
        .iter()
        .filter(|ip| ip.is_ipv6())
        .map(|ip| ip.to_string())
        .collect();
    let v4: Vec<String> = addrs
        .iter()
        .filter(|ip| ip.is_ipv4())
        .map(|ip| ip.to_string())
        .collect();
    map.insert("AAAA".to_string(), v6);
    map.insert("A".to_string(), v4);
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_dns_query() {
        let q = build_dns_query("example.com", 1);
        assert_eq!(&q[0..2], &[0x1a, 0x2b]);
        assert!(q.ends_with(&[0, 1, 0, 1]));
        assert!(q.contains(&7u8));
    }

    #[test]
    fn parses_wire_a_answer() {
        // Header: id, flags, qd=1, an=1; pergunta example.com A IN; resposta A 1.2.3.4
        let mut buf = vec![0x1a, 0x2b, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0];
        buf.extend_from_slice(&[7]);
        buf.extend_from_slice(b"example");
        buf.extend_from_slice(&[3]);
        buf.extend_from_slice(b"com");
        buf.push(0);
        buf.extend_from_slice(&[0, 1, 0, 1]);
        buf.extend_from_slice(&[0xc0, 0x0c, 0, 1, 0, 1]);
        buf.extend_from_slice(&[0, 0, 0, 60, 0, 4, 1, 2, 3, 4]);
        let ips = parse_dns_response(&buf, 1);
        assert_eq!(ips, vec![IpAddr::from([1, 2, 3, 4])]);
    }

    #[test]
    fn parses_json_answers() {
        let v: Value = serde_json::from_str(r#"{"Answer":[{"name":"x","type":1,"data":"9.9.9.9"}]}"#).unwrap();
        assert_eq!(parse_json_answers(&v, 1), vec![IpAddr::from([9, 9, 9, 9])]);
        assert!(parse_json_answers(&v, 28).is_empty());
    }

    #[test]
    fn normalizes_profile() {
        assert_eq!(normalize_profile(0), 0);
        assert_eq!(normalize_profile(3), 3);
        assert_eq!(normalize_profile(9), 0);
    }

    #[test]
    fn merges_ipv6_and_ipv4_without_duplicates() {
        let v6 = vec![
            "2800:3f0:4001:80c::200e".parse::<IpAddr>().unwrap(),
            "2800:3f0:4001:80c::200e".parse::<IpAddr>().unwrap(),
            "::".parse::<IpAddr>().unwrap(),
        ];
        let v4 = vec![
            "142.250.79.110".parse::<IpAddr>().unwrap(),
            "0.0.0.0".parse::<IpAddr>().unwrap(),
        ];
        let merged = merge_ip_lists(v6, v4);
        assert_eq!(merged.len(), 2);
        assert!(merged[0].is_ipv6());
        assert!(merged[1].is_ipv4());
    }

    #[test]
    fn provider_names_match_profiles() {
        assert_eq!(provider_name(0), "Cloudflare DoH");
        assert_eq!(provider_name(1), "Google DoH");
        assert_eq!(provider_name(2), "OpenDNS DoH");
        assert_eq!(provider_name(3), "Provedor (Sistema)");
        assert_eq!(provider_name(99), "Cloudflare DoH");
    }
}
