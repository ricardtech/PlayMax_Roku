# Patch de backend para o Play Max Roku

Este diretório contém as alterações necessárias no **PlayMax_TVMSX** para que o canal
Roku seja reconhecido como Smart TV (Roku OS), receba o objeto `activation` no bootstrap,
envie telemetria PT-BR rica ao Aptabase e resolva hosts via **DoH (DNS Anti-Bloqueio)**.
**Nada em `PlayMax_TVMSX` foi modificado**: os arquivos abaixo são cópias editadas e o
patch unificado está em `roku_backend.patch` (11 arquivos, 1002 linhas).

## Arquivos alterados

| Arquivo | Alteração |
| :--- | :--- |
| `src/services/device_detector.rs` | Detecta `Roku/DVP-...` como `brand=Roku`, `os_family=RokuOS`, `device_type=Smart TV`, `browser_engine=BrightScript`; testes `detects_roku_tv` e `detects_roku_os_94_legacy_ua`. |
| `src/services/painel_client.rs` | `PainelAuthSession` ganha `is_pending`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`, com parse defensivo e fallback. |
| `src/routes/msx.rs` | Bootstrap não autenticado retorna o objeto `activation` (`status`, `is_pending`, `blocked`, `expired`, `error`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`); teste de UA Roku em `is_automated_bot`. |
| `src/routes/telemetry.rs` | Payload ampliado (aparelho, mídia, bitrate, buffer, erro, extra); `map_event_name` com eventos PT-BR capitalizados (`Abriu Aplicativo`, `Reproduziu Canal`, `Reproduziu Filme`, `Reproduziu Série`, `Qualidade de Streaming`, `Instabilidade no Canal`, `Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de Clientes`, `Assinatura Expirada no Gestor de Clientes`, `Acesso Bloqueado pelo CDN Proxy`, etc.); `report_device` usa `PlayMax Roku`/`top.ricardtv.roku`; `report_error` identifica Roku e pacote `top.ricardtv.roku`. |
| `src/services/doh.rs` *(novo)* | Resolvedor DoH portado do PlayMax_v7: perfis `0` Cloudflare (padrão), `1` Google, `2` OpenDNS (wireformat `application/dns-message`), `3` provedor/sistema; prioridade IPv6 (`AAAA`) com fallback `A`; cache Moka (TTL 600 s); failover entre provedores; fallback final para o sistema; `DohResolver` para `reqwest::dns::Resolve`; 4 testes unitários. |
| `src/routes/dns_resolve.rs` *(novo)* | Rota `GET /api/dns/resolve?host=&profile=&record_type=` → `{ ok, host, profile, provider, addresses, ipv6, ipv4 }`. |
| `src/services/mod.rs` | Exporta `pub mod doh;`. |
| `src/routes/mod.rs` | Exporta `pub mod dns_resolve;`. |
| `src/config.rs` | Campo `doh_profile` lido de `DOH_PROFILE` (`0..3`, padrão `0`). |
| `src/state.rs` | `AppState.http` usa `.dns_resolver(DohResolver::new(config.doh_profile))` — DoH em todas as conexões do backend (Xtream, proxy, Painel, telemetria). |
| `src/main.rs` | Registra a rota `/api/dns/resolve`. |

## DoH / DNS Anti-Bloqueio

- **Perfis:** `DOH_PROFILE=0` Cloudflare DoH (`https://cloudflare-dns.com/dns-query`, JSON),
  `1` Google (`https://dns.google/resolve`), `2` OpenDNS (`https://doh.opendns.com/dns-query`,
  wireformat), `3` provedor/sistema. Valor inválido cai para `0`.
- **Prioridade IPv6:** consulta `AAAA` (28) e depois `A` (1), retornando IPv6 primeiro e
  IPv4 em seguida; se `AAAA` falhar, usa `A`.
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

- `git apply --check` contra `PlayMax_TVMSX`: aplica limpo (nenhum arquivo do projeto original alterado).
- `cargo check` em cópia temporária `/tmp/opencode/tvmsx_check`: **sem erros**.
- `cargo test`: **18 passed; 0 failed** (inclui testes de Roku e DoH).
- Ver relatório completo em `DOCUMENTACAO_COMPLETA.md` §13.
