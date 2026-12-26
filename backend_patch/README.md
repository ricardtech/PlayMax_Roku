# Patch de backend para o Play Max Roku

Este diretório contém as alterações necessárias no **PlayMax_TVMSX** para que o canal
Roku seja reconhecido como Smart TV (Roku OS), receba o objeto `activation` no bootstrap,
envie telemetria PT-BR rica ao Aptabase e resolva hosts via **DoH (DNS Anti-Bloqueio)**.
**Nada em `PlayMax_TVMSX` foi modificado**: os arquivos abaixo são cópias editadas e o
patch unificado está em `roku_backend.patch` (12 arquivos, 1443 linhas / 1044 inserções e 47 remoções).

## Arquivos alterados

| Arquivo | Alteração |
| :--- | :--- |
| `src/services/device_detector.rs` | Detecta `Roku/DVP-...` como `brand=Roku`, `os_family=RokuOS`, `device_type=Smart TV`, `browser_engine=BrightScript`; testes `detects_roku_tv` e `detects_roku_os_94_legacy_ua`. |
| `src/services/painel_client.rs` | `PainelAuthSession` ganha `is_pending`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`, com parse defensivo e fallback. |
| `src/routes/proxy.rs` | `ProxyStreamQuery` aceita `client`, `app_version` e `os_version`; `build_roku_ua` monta `Roku/DVP-{os} (PlayMax Roku {versão})` para o CDN Proxy; `sanitize_version_token` impede injeção de cabeçalho; `rewrite_m3u8` preserva `device_id`, `title`, `client=roku`, `app_version` e `os_version` nos segmentos; 3 testes novos (UA Roku, sanitização e rewrite HLS). |
| `src/routes/msx.rs` | Bootstrap não autenticado retorna o objeto `activation` (`status`, `is_pending`, `blocked`, `expired`, `error`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`); teste de UA Roku em `is_automated_bot`. |
| `src/routes/telemetry.rs` | Payload ampliado (aparelho, mídia, bitrate, buffer, erro, extra); identidade Roku reforçada (`Dispositivo: Smart TV/Roku`, `Marca: Roku`, `Sistema: RokuOS`, `Pacote: top.ricardtv.roku`, `Navegador: BrightScript`, `Versão App` = `app_version` do payload, default `APP_VERSION` (8.0.1 no build atual)), `report_device`/`report_error` detectam Roku por UA ou `platform`/`app_id` com `roku`; `map_event_name` com eventos PT-BR capitalizados (`Abriu Aplicativo`, `Reproduziu Canal`, `Reproduziu Filme`, `Reproduziu Série`, `Qualidade de Streaming`, `Instabilidade no Canal`, `Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de Clientes`, `Assinatura Expirada no Gestor de Clientes`, `Acesso Bloqueado pelo CDN Proxy`, etc.). |
| `src/services/doh.rs` *(novo)* | Resolvedor DoH **dual-stack IPv4 + IPv6**: perfis `0` Cloudflare (padrão), `1` Google, `2` OpenDNS (wireformat `application/dns-message`), `3` provedor/sistema; consulta paralela `AAAA` e `A` (`tokio::join!`), retorno IPv6 + IPv4 (`merge_ip_lists`), cache Moka (TTL 600 s), failover entre provedores, fallback final para o sistema; `DohResolver` para `reqwest::dns::Resolve` com perfil em runtime (`Arc<AtomicU8>`); UA `PlayMax-Roku-DoH/{versão}`; 5 testes unitários. |
| `src/routes/dns_resolve.rs` *(novo)* | `GET /api/dns/resolve?host=&profile=&record_type=` → `{ ok, host, profile, provider, dual_stack, addresses, ipv6, ipv4 }`; `GET /api/dns/preference` lê o perfil atual e `POST /api/dns/preference` (`{ device_id, profile: 0..3 }`) altera o perfil DoH em runtime (`Arc<AtomicU8>`), persistindo a preferência do aparelho. |
| `src/services/mod.rs` | Exporta `pub mod doh;`. |
| `src/routes/mod.rs` | Exporta `pub mod dns_resolve;`. |
| `src/config.rs` | Campo `doh_profile` lido de `DOH_PROFILE` (`0..3`, padrão `0`). |
| `src/state.rs` | `AppState.http` usa `.dns_resolver(DohResolver::from_shared(config.doh_profile))` com `Arc<AtomicU8>` e cliente UA `PlayMax-Roku/{versão}` — DoH em todas as conexões do backend (Xtream, proxy, Painel, telemetria). |
| `src/main.rs` | Registra as rotas `/api/dns/resolve` e `/api/dns/preference` (GET/POST). |

## DoH / DNS Anti-Bloqueio

- **Perfis:** `DOH_PROFILE=0` Cloudflare DoH (`https://cloudflare-dns.com/dns-query`, JSON),
  `1` Google (`https://dns.google/resolve`), `2` OpenDNS (`https://doh.opendns.com/dns-query`,
  wireformat), `3` provedor/sistema. Valor inválido cai para `0`.
- **Dual-stack IPv4 + IPv6:** consulta `AAAA` (28) e `A` (1) **em paralelo**
  (`tokio::join!`), retornando IPv6 e IPv4 juntos (`merge_ip_lists`); se uma família
  falhar, usa a outra; o cliente Roku escolhe o perfil em Configurações e envia
  `POST /api/dns/preference` (o backend atualiza `Arc<AtomicU8>` sem reiniciar).
- **Identidade:** User-Agent `PlayMax-Roku-DoH/{APP_VERSION}` nas consultas DoH e
  `PlayMax-Roku/{APP_VERSION}` no cliente HTTP do backend.
- **Cache:** `moka` global, capacidade 4096, TTL 600 s por `perfil:host`.
- **Failover:** ordem por perfil (`0 → 0,1,2`; `1 → 1,0,2`; `2 → 2,0,1`) e fallback final
  para o resolvedor do sistema operacional.
- **Por que no backend:** o nó `Video` do Roku OS não permite DNS customizado; o backend
  centraliza o DoH para proxy/Xtream/Painel/telemetria e expõe diagnóstico via
  `/api/dns/resolve`.

## Como aplicar (sem editar o diretório original por engano)

```bash
cd /caminho/PlayMax_TVMSX
git apply --check /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
git apply /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
cargo test
cargo check
# recompilar e publicar o backend normalmente (Docker/CI do PlayMax_TVMSX)
```

Ou copiar os arquivos de `backend_patch/src/` sobre `PlayMax_TVMSX/src/` com revisão de diff.
Opcionalmente definir `DOH_PROFILE=0..3` no ambiente do backend (padrão `0` Cloudflare).

## Por que é obrigatório

Com User-Agent Roku porém `device_type: "Desktop / Browser"`, o Painel Unificado
responde `blocked: true`, `status: "blocked_bot"` e `reason: "desktop_browser_crawler"`.
Com `device_type: "Smart TV"` o mesmo pedido retorna `200` com `is_pending: true`,
`device_code`, `device_key`, `qr_code_url` e `support_whatsapp` — permitindo a ativação
do aparelho pelo Painel.

## Validação

- `git apply --check` contra `PlayMax_TVMSX`: aplica limpo (nenhum arquivo do projeto original alterado); 12 arquivos, 1443 linhas.
- `cargo check` em cópia temporária `/tmp/opencode/tvmsx_check`: **sem erros**.
- `cargo test`: **23 passed; 0 failed** (inclui testes de Roku, detecção de UA legado Roku OS 9.4, 5 testes de DoH dual-stack IPv4/IPv6 e 3 testes do proxy/UA Roku).
- Ver relatório completo em `DOCUMENTACAO_COMPLETA.md` §13.
