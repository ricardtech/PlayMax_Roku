# Play Max Roku API — backend dedicado (Docker)

Backend **exclusivo do canal Play Max Roku** (`top.ricardtv.roku`), em Rust (Axum + Tokio),
totalmente separado do `PlayMax_TVMSX`. Atende autenticação via Painel Unificado v2,
catálogos Xtream (TV ao Vivo, Filmes, Séries, Esportes/EPG), proxy de streaming
HLS/MP4/MKV com failover, DoH dual-stack (IPv4 + IPv6), preferência de DNS em runtime,
encurtador e telemetria PT-BR.

> **Importante:** o `PlayMax_Roku` (canal Roku) **não roda em Docker** — o Docker desta
> pasta é apenas o **backend** que o canal consome em `https://roku-api.ricardtv.top`.
> O container **não publica porta no host** (`ports`); o Traefik/Dokploy/Cloudflare Tunnel
> roteia o domínio para a porta interna **3081** pela rede Docker.

## Estrutura

```
Docker/
├── Dockerfile                     # build multi-stage (rust:1-bookworm -> debian:bookworm-slim)
├── docker-compose.yml             # serviço sem `ports`, apenas `expose: 3081`
├── docker-compose.traefik.yml     # override opcional com labels Traefik (Dokploy)
├── .env.example                   # todas as variáveis via ${VAR} — sem segredos literais
├── .dockerignore
├── Cargo.toml / Cargo.lock        # playmax-roku-api 8.0.1
├── build.rs / VERSION             # versão do app compilada em APP_VERSION/APP_VERSION_CODE
├── public/assets/                 # logo/bg usados na página raiz de diagnóstico
└── src/
    ├── main.rs                    # rotas Axum, CORS, /health, /version.json
    ├── config.rs                  # PORT=3081, PUBLIC_ROKU_URL, PAINEL_URL, DOH_PROFILE...
    ├── state.rs                   # caches Moka/SWR, cliente HTTP com DoH, shortlinks
    ├── routes/
    │   ├── msx.rs                 # /api/app/* (bootstrap, catálogos, EPG, favoritos/progresso)
    │   ├── proxy.rs               # /proxy/stream (UA Roku, failover, rewrite .m3u8)
    │   ├── dns_resolve.rs         # /api/dns/resolve e /api/dns/preference
    │   ├── telemetry.rs           # /api/telemetry/device e /api/telemetry/error
    │   ├── traffic.rs             # /health (playmax-roku-api) e /api/traffic
    │   ├── shortener.rs           # /s/{code} e /api/shortener
    │   └── speedtest.rs           # /api/speedtest/*
    └── services/                  # painel_client, xtream, doh, proxy helpers, aptabase...
```

## Como subir

```bash
cd Docker
cp .env.example .env      # ajuste PAINEL_URL, ADMIN_API_TOKEN etc. (nunca versione o .env)
docker compose up -d --build
docker compose logs -f playmax-roku-api
```

Teste local (a porta só existe dentro do container/rede):

```bash
docker compose exec playmax-roku-api curl -fsS http://127.0.0.1:3081/health
# {"status":"ok","service":"playmax-roku-api","app":"PlayMax Roku","version":"8.0.1","versionCode":80001,"runtime":"rust-axum"}
```

## Deploy atrás do Traefik / Dokploy / Cloudflare Tunnel

O domínio público é **`https://roku-api.ricardtv.top`** e deve apontar sempre para
`playmax-roku-api:3081` na rede interna. Há três formas suportadas:

1. **Dokploy (Domains na UI):** faça deploy do Compose desta pasta, crie o domínio
   `roku-api.ricardtv.top` no serviço `playmax-roku-api`, porta do container **3081**,
   certificado Let's Encrypt. Não defina `ports` no host.
2. **Override com labels Traefik:**
   ```bash
   # no .env: TRAEFIK_NETWORK=dokploy-network, ROKU_API_HOST=roku-api.ricardtv.top
   docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --build
   ```
   O override conecta o container à rede externa do Traefik e cria o router
   `Host(roku-api.ricardtv.top)` no entrypoint `web` (:80, mesmo padrão de
   `painel.ricardtv.top` e `pmtv.top` atrás do Cloudflare) apontando para a porta `3081`.
3. **Cloudflare Tunnel (cloudflared):** aponte o public hostname
   `roku-api.ricardtv.top` para `http://playmax-roku-api:3081` (nome do serviço na rede
   Docker compartilhada com o `cloudflared`). Se o `cloudflared` estiver em outra rede,
   defina `ROKU_API_NETWORK`/`ROKU_API_NETWORK_EXTERNAL` no `.env` para compartilhar a rede.

Checklist pós-deploy:

- [ ] `GET https://roku-api.ricardtv.top/health` → `200` com `"service":"playmax-roku-api"`,
      `"version":"8.0.1"` e `"versionCode":80001`.
- [ ] `GET https://roku-api.ricardtv.top/version.json` → `{"name":"PlayMax Roku API","app":"PlayMax Roku","version":"8.0.1","versionCode":80001}`.
- [ ] `GET https://roku-api.ricardtv.top/api/dns/preference` → `{"ok":true,...,"profile":0,...}`.
- [ ] `POST https://painel.ricardtv.top/api/v2/auth` continua respondendo para o MAC do teste
      (o backend usa `app_name: "PlayMax Roku"` e `PAINEL_URL`).
- [ ] Nenhuma porta publicada no host (`docker compose ps` deve mostrar apenas `3081/tcp`,
      nunca `0.0.0.0:3081->3081/tcp`).
- [ ] O `Gateway`/Tunnel não tem rota conflitante para `roku-api.ricardtv.top` (antes
      retornava 404 em todas as rotas).

## Endpoints principais

| Método | Rota | Função |
| :--- | :--- | :--- |
| `GET` | `/health` | Saúde: `service=playmax-roku-api`, `app=PlayMax Roku`, versão 8.0.1 |
| `GET` | `/version.json` | Versão unificada do backend Roku |
| `GET` | `/api/app/bootstrap?device_id=MAC` | Autenticação no Painel v2 + catálogos + `activation` |
| `GET` | `/api/app/catalog/live\|vod\|series\|sports` | Catálogos Xtream com cache SWR |
| `GET` | `/api/app/epg`, `/api/app/vod-info`, `/api/app/series-info` | EPG curto e detalhes |
| `GET/POST/DELETE` | `/api/app/favorites`, `/api/app/progress` | Proxy de sincronização com o Painel v2 |
| `GET` | `/proxy/stream?url=...&device_id=...&client=roku&app_version=8.0.1&os_version=11.0` | Proxy HLS/MP4/MKV com failover, Range e UA Roku |
| `GET` | `/api/dns/resolve?host=...&profile=0..3&record_type=A\|AAAA` | Diagnóstico DoH dual-stack |
| `GET/POST` | `/api/dns/preference` | Lê/altera perfil DoH ativo em runtime (0..3) |
| `POST` | `/api/telemetry/device`, `/api/telemetry/error` | Telemetria PT-BR para o Aptabase |
| `GET` | `/api/traffic`, `/api/telemetry/devices` | Métricas em tempo real / dispositivos |
| `GET/POST` | `/api/shortener`, `/s/{code}` | Encurtador (exige `ADMIN_API_TOKEN`) |

### User-Agent Roku no CDN Proxy

O nó `Video` do Roku OS não permite cabeçalhos HTTP customizados. O canal envia
`client=roku&app_version={versão}&os_version={Roku OS}` na query do `/proxy/stream`
(e o backend preserva esses parâmetros ao reescrever playlists `.m3u8`); o proxy monta o
`User-Agent` de saída:

```
Roku/DVP-{os_version} (PlayMax Roku {app_version})
```

Exemplo: `Roku/DVP-11.0 (PlayMax Roku 8.0.1)`. Os tokens de versão são sanitizados
(`[A-Za-z0-9._-]`, máx. 24 caracteres) para impedir injeção de cabeçalho. Sem a query,
o backend dedicado assume `client=roku` com `app_version=8.0.1` e `os_version` detectado
(ou `11.0`).

### DoH / DNS Anti-Bloqueio

- Perfis: `0` Cloudflare DoH (padrão), `1` Google DoH, `2` OpenDNS DoH (wireformat),
  `3` provedor/sistema.
- Consulta `AAAA` (IPv6) e `A` (IPv4) em paralelo (`tokio::join!`), com failover entre
  provedores e cache Moka (TTL 600 s).
- O cliente HTTP do backend (`reqwest`) usa `DohResolver` em todas as conexões (Xtream,
  proxy, Painel, telemetria) com UA `PlayMax-Roku/{versão}` e `PlayMax-Roku-DoH/{versão}`.
- `POST /api/dns/preference` altera o perfil ativo em runtime (`Arc<AtomicU8>`), refletindo
  imediatamente nas próximas resoluções.

## Variáveis de ambiente

Todas estão documentadas em `.env.example` e consumidas via `${VAR}` no Compose:

| Variável | Padrão no compose | Descrição |
| :--- | :--- | :--- |
| `PORT` | `3081` | Porta interna do container (nunca publicada no host) |
| `RUST_LOG` | `playmax_roku_api=info,tower_http=info` | Filtro de logs |
| `PUBLIC_ROKU_URL` | obrigatório (`.env`) | URL pública do backend (`https://roku-api.ricardtv.top`), usada como `Origin` no proxy |
| `PAINEL_URL` | obrigatório (`.env`) | URL do Painel Unificado v2 |
| `PAINEL_INTERNAL_URL` | vazio | URL interna opcional do Painel na rede Docker (timeout curto + fallback) |
| `ADMIN_API_TOKEN` | obrigatório (`.env`) | Token do encurtador (`/api/shortener`) |
| `SHORTENER_STORAGE_PATH` | `/app/data/shortlinks.json` | Persistência do encurtador no volume `data` |
| `STREAM_CONNECT_TIMEOUT_MS` | `4000` | Timeout de conexão com as origens de stream |
| `STREAM_FAILOVER_RETRIES` | `2` | Tentativas extras de failover entre origens |
| `DOH_PROFILE` | `0` | Perfil DoH inicial (0..3) |
| `ROKU_API_NETWORK` / `ROKU_API_NETWORK_EXTERNAL` | `playmax-roku-net` / `false` | Nome/externalidade da rede Docker |
| `ROKU_API_HOST` / `TRAEFIK_NETWORK` / `TRAEFIK_ENTRYPOINT` | `roku-api.ricardtv.top` / `dokploy-network` / `web` | Apenas no override `docker-compose.traefik.yml` |

## Segurança

- Container roda como usuário sem privilégios (`playmax`, UID 10001).
- Proxy bloqueia SSRF: apenas `http(s)` públicos, sem `localhost`, `.local`, `.internal`,
  IPs privados/loopback/link-local (IPv4 e IPv6).
- Versões enviadas na query são sanitizadas antes de entrar no `User-Agent`.
- CORS restrito ao necessário para o preview web e o canal (`Any` origin apenas para API
  pública sem cookies/credenciais; nenhum token é exposto).
- Segredos somente via `.env` (protegido no `.gitignore`); `.env.example` contém apenas
  placeholders.
- Container sem `ports`: superfície de rede restrita à rede interna Docker.

## Testes e validação

```bash
cd Docker
cargo test          # testes unitários (Roku UA, sanitização, rewrite .m3u8, DoH, proxy SSRF...)
cargo check
```

Última validação (25/12/2026, `srv01br`): `cargo test --locked --release` no container builder
`rust:1-bookworm` com **23 passed; 0 failed** (20 herdados do patch Roku/TVMSX + 3 novos do
proxy Roku: UA, sanitização e rewrite HLS); `docker build` de `playmax-roku-api:8.0.1` concluído.

Deploy validado em `/opt/playmax-roku-api` no `srv01br`:

- container `playmax-roku-api` **healthy**, usuário `playmax` (UID 10001), limite de 128 MB;
- `docker compose ps` mostra apenas `3081/tcp` (sem `0.0.0.0:3081->`), conectado a
  `playmax-roku-net` e `dokploy-network`;
- `GET https://roku-api.ricardtv.top/health` → `200` com `service=playmax-roku-api`,
  `version=8.0.1`, `versionCode=80001`;
- `GET https://roku-api.ricardtv.top/version.json` e
  `GET https://roku-api.ricardtv.top/api/dns/preference` → `200`;
- `GET /api/app/bootstrap?device_id=02:41:24:DD:FF:EF` → `authenticated:true` e catálogos;
- `GET /proxy/stream` de HLS de teste → `200`, com segmentos `.m3u8` reescritos preservando
  `client=roku`, `app_version=8.0.1`, `os_version=11.0`, `device_id` e `title`.
