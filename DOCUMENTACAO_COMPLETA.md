# Documentação Técnica Completa — Play Max - Roku

> Versão **8.0.1** · Roku OS **9.4+** · BrightScript + SceneGraph · Backend **Play Max - Roku API** (`Docker/`, porta interna 3081)
> Atualizado em **25/12/2026**.

Este documento é autossuficiente e descreve integralmente o projeto: arquitetura, arquivos,
funções, contratos de API, persistência, fluxos de negócio, telemetria, debug de causa raiz,
testes executados, limitações e processo de publicação/versionamento. Nada do diretório
`PlayMax_TVMSX` foi alterado. O backend do canal é exclusivo e isolado em `Docker/` (Rust/Axum, `playmax-roku-api`); o patch de compatibilidade com o `PlayMax_TVMSX` continua em `backend_patch/`.

---

## 1. Visão geral e objetivos

O **Play Max - Roku** é um canal nativo da Roku Channel Store (distribuição pública) que
conecta o aparelho ao **backend dedicado Play Max - Roku API** (`https://roku-api.ricardtv.top`,
serviço Rust/Axum em `Docker/`, porta interna 3081 sem exposição pública direta) para
catálogos, EPG, proxy de mídia, DoH e telemetria, e fala diretamente com o **Painel
Unificado v2** (`https://painel.ricardtv.top/api/v2`) para versão do app, autenticação,
assinatura, favoritos e progresso.

Requisitos funcionais entregues:

- Paridade completa de telas: **Início, TV ao Vivo, Filmes, Séries, Esportes, Favoritos,
  Histórico/Continuar assistindo, Buscar, Configurações, Ativação e Player**.
- Tema visual Play Max v7: `#000000` (fundo), `#0c0c0c` (sidebar), `#212121` (cards),
  `#2a2a2a` (divisores), `#e5a00d` / `#c48800` (dourado), `#ffffff` / `#aaaaaa` (textos),
  `#55555` (perigo), `#4db8ff` (tráfego).
- MAC fixo derivado de `GetChannelClientId()`; exibido e enviado automaticamente.
- Agrupamento de canais por categoria + Jogos do Dia + Assistidos + Favoritos.
- Último canal marcado (`ATUAL ·`), movido ao topo e aberto com um OK.
- HUD compacto no player com qualidade (`FHD`/`HD`/`SD`) e tráfego (`Mbps`) em tempo real,
  sem gráficos técnicos ou vazamentos visuais ao cliente.
- Controles reais no player (VOD): Pausar/Iniciar primeiro (sprites PNG arredondados),
  ±10 s, Temporadas/Episódios, Áudio, Legenda e `↩ Voltar` por último. Em TV ao vivo
  somente `↩ Voltar` é exibido e as teclas de pausa/seek/áudio/legenda ficam bloqueadas.
- Experiência de cliente final limpa (sem endpoints, telemetria, proxy, backend, logs,
  versões técnicas, status de sync ou código de dispositivo em nenhuma tela).
- Ativação limpa com MAC e orientação de foto do MAC via WhatsApp (sem número, QR ou código).
- Datas em padrão brasileiro `DD/MM/AAAA`; usuário real da credencial sem `@`.
- Favoritos e histórico/progresso por usuário diretamente no Painel Unificado v2.
- TV ao vivo sempre em HLS (`.m3u8`) via proxy; VOD em HLS ou MP4 com failover.
- Progresso salvo ao abrir (~1 s), a cada 15 s, ao pausar, ao buscar e ao sair.
- Telemetria Aptabase via backend com detecção do Roku, eventos PT-BR capitalizados e
  diagnóstico de bloqueio CDN/Cloudflare em PT-BR.
- DoH/DNS Anti-Bloqueio no backend **dual-stack IPv4 + IPv6** (consulta `AAAA` e `A` em
  paralelo; perfis `0` Cloudflare, `1` Google, `2` OpenDNS, `3` provedor/sistema),
  configurável em Configurações → **Mudar DNS** e sincronizado em
  `POST /api/dns/preference`; identidade `PlayMax-Roku` (UA/telemetria).
- Home com trilhos **Continuar assistindo**, **Filmes recentes**, **Séries recentes** e
  **Esportes hoje**; sidebar auto-recolhida em TV ao Vivo, Filmes e Séries (Voltar reexibe).
- Histórico cross-device unificado: itens assistidos em outro aparelho/app da mesma conta
  aparecem em Histórico e em **Continuar assistindo** (Filmes/Séries), retomando no ponto
  exato salvo.
- Esportes: clicar em um jogo abre diretamente o canal transmissor (mapeamento de
  `canais[].nome` da API `apifut.ricardtv.top`, fallback por `channel_id`/times).
- Telemetria Aptabase com identidade Roku 8.0.1 (`Dispositivo: Smart TV/Roku`,
  `Marca: Roku`, `Sistema: RokuOS`, `Pacote: top.ricardtv.roku`, `Navegador: BrightScript`).
- Backend dedicado Roku em **Docker** (`Docker/`): `playmax-roku-api` 8.0.1, `expose: 3081`
  sem `ports`, `.env` via `${VAR}`, Traefik/Dokploy/Tunnel para `roku-api.ricardtv.top`.
- User-Agent Roku real no CDN Proxy (`Roku/DVP-{os} (PlayMax Roku {versão})`) montado no
  backend a partir da query `client=roku&app_version&os_version` (o nó `Video` não envia
  headers customizados); playlists `.m3u8` reescritas preservam esses parâmetros.
- Funciona com overrides `api_base` (Painel v2) e `backend_base`.
- Preview web navegável para testes antes de hardware Roku, com CORS simples no `/auth`,
  polling de 8 s e entrada automática na Home ao liberar o MAC.
- Versionamento `8.0.1` (`manifest`, `VERSION`, `CHANGELOG.md`) e releases triplas.

Requisitos de plataforma:

- **Roku OS mínimo:** 9.4 (SceneGraph/RSG 1.x, `Video` node, `roUrlTransfer` async).
- **UI:** canvas 1280×720 com `ui_resolutions=hd`; ícones HD e FHD; splash SD/HD/FHD.
- **Nome na loja:** Play Max. Logos oficiais: `PlayMax_SmartTV_v6/logos_proposta/horizontal`.

---

## 2. Arquitetura

```text
┌──────────────────────────── Roku (BrightScript + SceneGraph) ───────────────────────────┐
│  main.brs → roSGScreen("MainScene")                                                      │
│                                                                                          │
│  MainScene.xml/.brs                                                                      │
│   ├─ sidebar (LabelList) + topbar + relógio                                              │
│   ├─ homeGroup / catalogGroup (catList + itemList + detailLabel) / searchGroup           │
│   ├─ settingsGroup / activationGroup                                                     │
│   ├─ PlayerView.xml/.brs (Video + HUD compacto + controles + drawer + progresso)         │
│   └─ pollTimer (8 s: relógio + polling de ativação)                                      │
│                                                                                          │
│  source/: config, utils, device, api, theme                                              │
│  components/ApiTask.xml/.brs  (roUrlTransfer assíncrono + timeout + TLS)                 │
└───────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            │ HTTPS (JSON) + proxy de stream
                                            ▼
┌──────────────── Play Max - Roku API (Docker/, interno :3081) ─────────────────────────────┐
│ /api/app/bootstrap · catalogs live/vod/series/sports · epg · vod-info · series-info      │
│ /api/telemetry/device · /api/telemetry/error · /proxy/stream · /api/traffic · /health    │
│ /api/dns/resolve · /api/dns/preference · reqwest com DohResolver (perfis 0..3, runtime)   │
│ device_detector → RokuOS/Smart TV · painel_client (app_name "Play Max - Roku")             │
│ proxy.rs → UA Roku/DVP-{os} (PlayMax Roku {app}) no CDN Proxy · telemetry.rs → Aptabase   │
└───────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            ▼
                            Painel Unificado v2 (painel.ricardtv.top/api/v2)
                            version · auth · favorites · progress
```

### Decisões arquiteturais

| Decisão | Justificativa |
| :--- | :--- |
| SceneGraph nativo em vez de WebView/HTML | Roku não reutiliza HTML/MSX/Android; SceneGraph oferece foco por controle remoto, `Video` nativo e desempenho em Roku OS 9.4. |
| Backend dedicado Roku | O canal consome um backend Rust/Axum exclusivo (`Docker/playmax-roku-api`), separado do `PlayMax_TVMSX`: autenticação, DNS, Xtream, cache, proxy, UA Roku e telemetria vivem no backend. |
| Patch de compatibilidade | Restrição do usuário: não alterar `PlayMax_TVMSX`; o `backend_patch/` + `.patch` espelha as mudanças Roku/DoH/proxy para quem optar por aplicar no TVMSX. |
| Container isolado sem porta pública | O Compose usa apenas `expose: 3081`; Traefik/Dokploy/Tunnel roteia `roku-api.ricardtv.top` pela rede Docker, reduzindo superfície exposta. |
| Preview com CORS simples e auto-Home | O Painel v2 não permite headers `x-*`/User-Agent no preflight; o preview envia só `Accept`/`Content-Type` e consulta o MAC a cada 8 s, entrando sozinho na Home ao liberar. |
| MAC sintético determinístico | Roku não expõe MAC real e `GetChannelClientId` é estável entre reinstalações; hash com bit locally-administered gera identificador válido e único. |
| Proxy de stream | Força HTTPS no cliente Roku, evita CORS/mixed content e permite failover/observabilidade no backend. |
| HUD compacto com `Label` | Qualidade + Mbps sem poluir a tela; métricas detalhadas vão para telemetria. |
| DoH no backend | Roku OS não permite DNS customizado no nó `Video`; o backend resolve hosts via DoH e centraliza cache/failover. |
| Dados demo no preview | Permite testar UX e fluxos sem backend nem Roku físico; os contratos espelham o backend real. |

---

## 3. Estrutura de arquivos

```text
PlayMax_Roku/
├── manifest                         # Manifesto Roku
├── VERSION                          # 8.0.1
├── CHANGELOG.md                     # Keep a Changelog + métricas de código
├── README.md                        # Guia rápido + respostas técnicas + publicação
├── DOCUMENTACAO_COMPLETA.md         # Este documento
├── bsconfig.json                    # Configuração BrighterScript
├── .gitignore
├── source/
│   ├── main.brs
│   ├── config.brs
│   ├── utils.brs
│   ├── device.brs
│   ├── api.brs
│   └── theme.brs
├── components/
│   ├── ApiTask.xml / ApiTask.brs
│   ├── MainScene.xml / MainScene.brs
│   └── PlayerView.xml / PlayerView.brs
├── images/
│   ├── channel_icon_focus_fhd.png   # 540×405 opaco
│   ├── channel_icon_focus_hd.png    # 290×218 opaco
│   ├── channel_icon_side_fhd.png    # 459×259 opaco
│   ├── channel_icon_side_hd.png     # 246×140 opaco
│   ├── splash_fhd.png               # 1920×1080 RGBA transparente
│   ├── splash_hd.png                # 1280×720 RGBA transparente
│   ├── splash_sd.png                # 720×480 RGBA transparente
│   ├── logo.png                     # 1173×640 RGBA (logo horizontal)
│   ├── logo_square.png              # 512×512 RGBA
│   ├── btn_<w>_{n,f}.png            # sprites arredondados dos botões (100/136/150/190/216 px)
│   └── Logo_Com_Fundo.png           # 1344×736 RGB opaco (#09101a)
├── preview/
│   ├── index.html · styles.css · data.js · core.js · app.js
│   └── assets/ (logo.png, logo_square.png, channel_icon_focus_fhd.png)
├── Docker/                          # Backend dedicado Roku (Rust/Axum + Docker)
│   ├── Dockerfile                   # multi-stage rust:1-bookworm → debian:bookworm-slim
│   ├── docker-compose.yml           # expõe só internamente 3081 (sem ports)
│   ├── docker-compose.traefik.yml   # labels Traefik/Dokploy (Host roku-api.ricardtv.top)
│   ├── .env.example                 # variáveis via ${VAR}, sem credenciais reais
│   ├── README.md                    # deploy, UA Roku, DoH, checklist pós-deploy
│   ├── Cargo.toml / Cargo.lock      # playmax-roku-api 8.0.1
│   ├── build.rs / VERSION           # APP_VERSION=8.0.1 / APP_VERSION_CODE=80001
│   ├── public/assets/               # logo/bg da página raiz de diagnóstico
│   └── src/{main.rs,config.rs,state.rs,routes/*,services/*}
├── backend_patch/
│   ├── README.md
│   ├── roku_backend.patch           # diff unificado aplicável com git apply (12 arquivos)
│   └── src/{config.rs,state.rs,main.rs,services/*,routes/*}
├── scripts/
│   ├── validate.sh
│   └── build.sh
└── dist/PlayMax_Roku.zip            # gerado pelo build (não versionado)
```

---

## 4. Manifesto e artes

### 4.1 `manifest`

| Campo | Valor | Observação |
| :--- | :--- | :--- |
| `title` | `Play Max` | Nome exibido na TV e na loja |
| `major_version` / `minor_version` / `build_version` | `8` / `0` / `0` | `build_version` deve crescer a cada upload |
| `mm_icon_focus_fhd` / `hd` | `pkg:/images/channel_icon_focus_*.png` | 540×405 / 290×218, opacos |
| `mm_icon_side_fhd` / `hd` | `pkg:/images/channel_icon_side_*.png` | 459×259 / 246×140, opacos |
| `splash_screen_fhd` / `hd` / `sd` | `pkg:/images/splash_*.png` | PNG RGBA transparente |
| `splash_color` | `#000000` | Fundo preto atrás do splash transparente |
| `splash_min_time` | `1000` | ms |
| `splash_rsg_optimization` | `1` | Otimização SceneGraph |
| `ui_resolutions` | `hd` | Layout 1280×720; TVs FHD fazem upscale |
| `rsg_version` | `1.2` | Compatível com Roku OS 9.4+ |
| `supports_etc_seek` / `next` | `1` | Seek/next no player |
| `supports_input_launch` | `1` | Entrada de TV |
| `run_as_process` | `1` | Processo isolado |

### 4.2 Artes e correções

- **Splash:** gerado a partir de `Logo_Splash_Transparente.png` em 1920×1080, 1280×720 e
  720×480, mantendo **RGBA transparente** (`opaque=False`). O `splash_color=#000000` do
  manifesto fornece o fundo, evitando fundo preto opaco duplicado.
- **Ícones de foco e laterais:** gerados a partir de `Logo_Com_Fundo.png` (logo completo
  colorido), achatados em fundo opaco `#09101a` (`opaque=True`) — exigência da Channel
  Store. Dimensões conferidas com `identify`.
- **Logo horizontal e quadrado:** `logo.png` (1173×640, RGBA) e `logo_square.png`
  (512×512, RGBA) para UI e ícones.
- **Bug corrigido no preview:** a regra `.player .stage img` forçava `82px × 82px`,
  esticando o logo. Agora usa `height:74px; width:auto; max-width:240px; object-fit:contain`.
- **Botões do player (8.0.0):** os fundos dos 7 controles deixaram de ser `Rectangle` e
  passaram a ser `Poster` com PNGs arredondados `images/btn_<largura>_{n,f}.png`
  (larguras 100, 136, 150, 190, 216 px; altura 42 px; raio 10 px; estado normal e foco),
  gerados com Pillow, garantindo o mesmo arredondamento em Pausar/Continuar e nos demais.

---

## 5. Módulos BrightScript (`source/`)

### 5.1 `source/main.brs`

- `Main(args)` → chama `showChannelSGScreen()`.
- `showChannelSGScreen()`: cria `roSGScreen`, `roMessagePort`, `CreateScene("MainScene")`,
  `screen.Show()`, `scene.setFocus(true)` e loop de mensagens até `IsScreenClosed()`.
  Eventos de controle são tratados pelo `onKeyEvent` do SceneGraph.

### 5.2 `source/config.brs`

- `PMConfig()` retorna a configuração central:
  - `appName="Play Max"`, `version="8.0.1"`, `versionCode=80001`, `build=0`
  - `apiBase="https://painel.ricardtv.top/api/v2"` (sobrescrito por `registry.Read("api_base")`)
  - `painelUrl="https://painel.ricardtv.top"`
  - `backendBase="https://roku-api.ricardtv.top"` (backend dedicado; sobrescrito por `registry.Read("backend_base")`)
  - `packageName="top.ricardtv.roku"`, `registrySection="PlayMaxRoku"`, `proxyPath="/proxy/stream"`
  - `dnsProfile="0"` (lido/validado pelo registry via `PMDnsNormalize`)
  - `aptabaseApp` foi removido do app (chave/telemetria ficam no backend).
- Helpers de DNS no mesmo arquivo:
  - `PMDnsProfiles()` → `[{id:"0",name:"Cloudflare DoH",...},{id:"1",name:"Google DoH"},{id:"2",name:"OpenDNS DoH"},{id:"3",name:"Provedor (Sistema)"}]`;
  - `PMDnsNormalize(v)` → normaliza para `"0".."3"` (inválido ⇒ `"0"`);
  - `PMDnsProfileName(id)` → nome amigável do provedor;
  - `PMDnsProfileLabel(id)` → `"<provedor> (perfil <id>)"`.

### 5.3 `source/utils.brs`

| Função | Responsabilidade |
| :--- | :--- |
| `PMIsAA(v)` / `PMIsArray(v)` | Checagem de tipo segura |
| `PMGetAA(obj, key, fallback)` | Acesso defensivo a campo de AA |
| `PMToStr(v)` | Conversão segura para String (inclui inteiros/float/boolean) |
| `PMInt(v, fallback)` / `PMFloat(v, fallback)` | Conversão numérica tolerante |
| `PMUrlEncode(s)` | Percent-encoding via `roUrlTransfer.Escape` |
| `PMBuildUrl(base, path, params)` | Monta URL com query string (ignora `invalid`) |
| `PMVersionCode(v)` | Converte versão semântica em inteiro (`"8.0.1"` → `80001`: major×10000 + minor×100 + patch) para comparar versões |
| `PMTwo(n)` / `PMNowLabel()` / `PMFormatTime(sec)` | Formatação de hora e duração (`H:MM:SS` / `MM:SS`) |
| `PMFormatDateBR(v)` | Converte ISO `yyyy-mm-dd` (ou prefixo) para `dd/mm/aaaa`; vazio/`--` retornam `""` |
| `PMClamp(v, lo, hi)` | Limite numérico |
| `PMContains(h, n)` | Busca case-insensitive |
| `PMListHas(list, v)` / `PMListAddUnique(list, v)` | Utilitários de lista |
| `PMMakeContentNode()` | Cria `ContentNode` |
| `PMSetListItems(listNode, labels, ids)` | Popula `LabelList` com `ContentNode.title` |
| `PMMbpsFromStreamInfo(streamInfo, fallback)` | Extrai `measuredBitrate`/`streamBitrate` (fallback) e converte para kbps |
| `PMNowEpoch()` | Retorna o instante atual em segundos epoch via `roDateTime.AsSeconds()` (0 em falha) |
| `PMParseTimestamp(v)` | Converte epoch numérico/ISO-8601 em segundos epoch (usado no merge de progresso cross-device) |

### 5.4 `source/device.brs`

- `PMHexByte(n)`: byte → dois dígitos hexadecimais maiúsculos.
- `PMDeriveMac(seed)`: hash determinístico de 3 acumuladores (inicializados com 5381,
  52711, 131; multiplicadores 33/37/41; mods 65521/65519/65501) sobre o seed
  (`ChannelClientId`). Gera 6 bytes: `[0x02, a0, a1, b0, b1', c']`. O primeiro byte `0x02`
  garante endereço *locally-administered* e unicast. Mesmo seed ⇒ mesmo MAC em qualquer
  aparelho/reinstalação; seeds diferentes ⇒ colisão improvável (~2⁻⁴⁰).
- `PMGetIdentity(cfg)`:
  1. `roDeviceInfo.GetChannelClientId()`;
  2. fallback: `registry.fallback_seed` persistido (ou `GetRandomUUID()` na primeira vez);
  3. deriva MAC, grava `client_id` e `mac` em `roRegistrySection("PlayMaxRoku")`, `Flush()`.
  Retorna `{ mac, clientId }`.
- `PMGetDeviceProfile(cfg, identity)`: coleta `GetVersion()` (major/minor/build),
  `GetModel()`, `GetModelDisplayName()`, `GetDisplayType()`, `GetCurrentLocale()`,
  `GetConnectionInfo()` (`type`, `ssid`/`name`, `ip`, `gateway`), país derivado do locale,
  e monta User-Agent `Roku/DVP-<osVersion> (PlayMax Roku 8.0.1)`.
- `PMDeviceSummary(device)`: texto `Modelo · RokuOS x.y.z · Tipo`.

**Persistência da identidade:** o MAC não depende de IP, SSID ou User-Agent; sobrevive a
troca de Wi-Fi, reboot e reinstalação do canal. Só muda em *factory reset* do Roku ou troca
de aparelho.

### 5.5 `source/api.brs`

- `PMApiHeaders(cfg, device)`: `Accept`, `Content-Type`, `User-Agent` Roku, `X-Client:
  PlayMax-Roku/8.0.1`, `X-App-Version: 8.0.1`, `X-OS-Version: <Roku OS>`, `X-Platform: Roku`,
  `X-Device-Type: Smart TV`, `X-Device-Id: <mac>`, `X-Device-Code: <mac>`.
- `PMQueueApi(owner, callback, request)`: cria nó `ApiTask`, anexa ao `owner`, registra
  `observeField("response", callback)` e inicia `control = "RUN"`.
- `PMApiGet` / `PMApiPost`: enfileiram `{method, url, headers, body, timeout:25000, context}`.
- `PMTelemetryEventName(name)`: normaliza o nome do evento para PT-BR com primeira letra
  maiúscula (`Abriu Aplicativo`, `Reproduziu Canal`, `Reproduziu Filme`,
  `Reproduziu Série`, `Qualidade de Streaming`, `Instabilidade no Canal`,
  `Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de Clientes`,
  `Assinatura Expirada no Gestor de Clientes`, `Acesso Bloqueado pelo CDN Proxy`, etc.).
- `PMTrackCdnBlock(owner, callback, cfg, device, profileId, code, mediaTitle, mediaType)`:
  diagnóstico PT-BR de bloqueio CDN/Cloudflare para códigos 401/404/423/451/408/504
  (`Assinatura Expirada no Gestor de Clientes`, `Usuário Não Encontrado no Gestor de
  Clientes`, `Cliente Bloqueado/Inativo no Gestor de Clientes`, `Timeout no CDN Proxy`,
  `Bloqueado pelo CDN Proxy (403)`) e envio do evento `Acesso Bloqueado pelo CDN Proxy`.
- `PMTelemetryProps(device, cfg, eventName, eventProps, profileId)`: monta o payload de
  telemetria com identidade Roku 8.0.1 (`platform="Roku"`, `app_id="playmax-roku"`,
  `app_version=cfg.version`, `device_brand="Roku"`, `os_name="RokuOS"`,
  `device_type="Smart TV"`, `package_name="top.ricardtv.roku"`) (ver §8).
- `PMSendTelemetry(...)`: `POST {backendBase}/api/telemetry/device` com o payload JSON e
  retorno via callback.

### 5.6 `source/theme.brs`

- `PMTheme()` retorna a paleta oficial Play Max v7 para reutilização em componentes.

---

## 6. Componentes SceneGraph

### 6.1 `ApiTask` (`components/ApiTask.xml` / `.brs`)

Task assíncrona com campos `request` (AA) e `response` (AA). `runRequest()`:

1. Valida URL; prepara `roMessagePort` e `roUrlTransfer`.
2. Aplica headers (`AddHeader`), porta, `SetCertificatesFile("common:/certs/ca-bundle.crt")`,
   `InitClientCertificates()`, `EnableHostVerification(true)`, `RetainBodyOnError(true)`.
3. `AsyncPostFromString(body)` para POST ou `AsyncGetToString()` para GET.
4. `wait(timeoutMs, port)`; em timeout chama `AsyncCancel()`.
5. Lê `GetResponseCode()` e `GetString()`; `ok = 200..299`; erro = `HTTP <code> <reason>`.
6. Se a resposta começa com `{` ou `[`, faz `ParseJson` em `parsed`.
7. Publica `response = { ok, code, body, error, parsed, context }`.

Assim todo callback recebe status, corpo bruto, JSON parseado e o `context` da requisição.

### 6.2 `PlayerView` (`components/PlayerView.xml` / `.brs`)

**Interface:** `config` (AA com `cfg`, `device`, `profileId`), `playItem` (AA), `closed`
(Boolean), `exitReason` (String).

**Árvore visual 8.0.1:** fundo preto; `Video` 1280×720; logo `pkg:/images/logo.png` 260×142;
`loadingText`; OSD com:
- `topBar`: título (`videoTitle`), estado (`videoState`), pílula `● AO VIVO` (`liveLabel`)
  e **HUD compacto** `miniHud` (`qNow` = `FHD`/`HD`/`SD`; `tNow` = ex. `9.9 Mbps`);
- `bottomBar`: tempo (`progressLabel`), dica contextual (`hintLabel`), barra de progresso
  (`progressFill`) e 7 botões `ctrl0..ctrl6` na ordem **Pausar/Iniciar, ⏪ 10s, ⏩ 10s,
  Temporadas/Episódios, Áudio, Legenda, ↩ Voltar**. Cada botão é um `Group` com fundo
  `Poster` `ctrlBg0..ctrlBg6` (`uri` PNG arredondado `btn_<largura>_{n,f}.png`, 42 px de
  altura, raio 10) e `Label` `ctrlLbl0..ctrlLbl6`; o foco troca o PNG `_n` → `_f`;
- `episodesPanel`: drawer modal com `episodesTitle` (`Temporadas e episódios · X de Y`),
  `episodesHint` e `episodesText` com 8 episódios visíveis e marcador `▶`;
- `tickTimer` 1 s.

**Funções:**

| Função | Responsabilidade |
| :--- | :--- |
| `init()` | Localiza nós (incluindo `ctrl*`, `ctrlBg*` como `Poster`, `ctrlLbl*`), observa `playItem`/`tickTimer`, estado inicial (HUD visível, foco no controle 0 em VOD ou 6 em live) |
| `onPlayItem()` | Lê config/device/profile, monta fontes, define `streamFormat` (live⇒HLS; VOD `.m3u8`⇒HLS senão MP4), zera contadores, atualiza título/HUD, inicia timer, envia telemetria de play/progresso inicial e chama `playSource(0)`; em live fixa `controlIndex = 6` |
| `buildSources(item)` | Deduplica `item.sources`; fallback `rawUrl` |
| `qualityToMbps(q)` | 4K≈18.0, FHD≈9.5, HD≈4.8, SD≈1.9 Mbps (fallback do tráfego) |
| `qualityShort(q)` | Normaliza rótulo para `FHD`/`HD`/`SD` |
| `proxyUrlFor(raw)` | URLs `http(s)` → `{backendBase}/proxy/stream?url=&title=&device_id=&client=roku&app_version=<cfg.version>&os_version=<device.osVersion>` (fallback `11.0`); caminhos `/` → `backendBase + raw`. A query compensa o nó `Video` não enviar headers customizados: o backend monta o UA Roku ao falar com o CDN Proxy. |
| `playSource(idx)` | Define HLS (live ou `.m3u8`) ou MP4, cria `ContentNode` e executa `Video.control = "play"` |
| `onTick()` | Loop 1 s: erros/failover, estado, buffer/underrun, `streamInfo`/`bufferingStatus` → HUD compacto, barra/tempo, progresso (~1 s, 15 s) e telemetria de qualidade (15 s) |
| `formatMbps(v)` | Formata `X.X Mbps` |
| `detectCdnCode(errCode, errMsg)` | Extrai 401/403/404/423/451/408/504 para `PMTrackCdnBlock` |
| `refreshTrackLists()` | Lê `availableAudioTracks`/`availableSubtitleTracks` com fallback amigável (`Português`, `Original`; legenda `Desligada`) |
| `refreshControls()` | Atualiza rótulos (Pausar↔Iniciar), oculta Temporadas se não houver episódios, aplica `controlBgAsset(idx, focused)` (PNG `_f`/`_n`) via `Poster.uri`, oculta `ctrlGroups[0..5]` em live (somente Voltar visível) |
| `controlBgAsset(idx, focused)` | Retorna `pkg:/images/btn_<largura>_{f|n}.png` conforme o controle e o foco |
| `trackLabel/controlVisible/moveControl` | Navegação circular pelos controles visíveis; `controlVisible(idx)` retorna `idx = 6` apenas em live |
| `activateCurrent()` | Executa OK no controle focado: play/pause, ±10 s, drawer de episódios, áudio, legenda, fechar (guards impedem ações fora de VOD) |
| `togglePlay()` | Alterna pausa/início e salva progresso ao pausar; retorna imediatamente em live |
| `cycleAudio()/cycleSubtitle()` | Alterna faixas visualmente e tenta aplicar `video.audioTrack`/`subtitleTrack` com `try/catch` |
| `findCurrentEpisodeIndex/openEpisodesPanel/closeEpisodesPanel/renderEpisodesPanel` | Gerencia lista de temporadas/episódios vinda de `series-info` |
| `moveEpisode/selectEpisode` | Navega e reproduz episódio escolhido com progresso salvo ao trocar |
| `handleFinished()` | Salva 100%/completed e fecha após ~1 s |
| `failPlayback(msg)` | Mensagem amigável, telemetria `Erro de Reprodução` e fechamento em ~4 s |
| `closePlayer(reason)` | Salva progresso (VOD), para/limpa `Video`, define `exitReason` e `closed=true` |
| `progressKey()` | `vod:<id>` ou `ep:<series_id>:<season>:<episode_num>` |
| `saveLocalProgress(pos, dur)` | Persiste JSON no registry (máx. 24 chaves; `completed` se ≥92% ou dur−2; grava `updated` epoch para desempate de recência no merge cross-device) |
| `sendProgress(force, pos, dur, completed)` | `POST {apiBase}/progress?profile_id=...` no Painel v2 (ms; episódio envia `stream_id=series_id`, `stream_type="series"`, `season_num`, `episode_num`) |
| `sendPlayTelemetry()` | Eventos PT-BR `Reproduziu Canal`/`Reproduziu Filme`/`Reproduziu Série` |
| `sendQualityTelemetry(...)` | Evento `Qualidade de Streaming` (bitrate, medido, buffer, playback, duração, underruns) |
| `sendErrorTelemetry(code, msg)` | Evento `Erro de Reprodução` |
| `sendTelemetry(name, props)` | Delega para `PMSendTelemetry` (`backendBase/api/telemetry/device`) |
| `onPlayerApiResponse(ev)` | Remove task; libera `m.saving` |
| `handleKey(key)` | Drawer: ↑/↓/OK/Back. Player VOD: OK ativa controle; Play/Pause alterna; ←/→ movem foco; Rewind/FastForward ±10 s; ↑/↓/Info alternam OSD; Back/Home fecham. Player live: OK/Back/Home fecham; ↑/↓/Info alternam OSD; Play/Pause, ←/→, Rewind/FastForward bloqueados |
| `seekRelative(delta)/saveProgress(...)` | Seek de ±10 s (VOD), salva progresso local e remoto |

**Regras do player:**

- **TV ao vivo** sempre `streamFormat="hls"` via `/proxy/stream` (com `client=roku`, `app_version` e `os_version` na query; o backend envia `Roku/DVP-{os} (PlayMax Roku {versão})` ao CDN Proxy e preserva os parâmetros nos segmentos `.m3u8`); **VOD** HLS se `.m3u8`,
  senão MP4; backups/variantes tentados em sequência quando `Video.errorCode <> 0` ou
  `state = "error"` (failover de até 4 tentativas antes de exibir erro).
- **HUD:** somente qualidade + Mbps; nenhum gráfico/painel técnico é exibido ao cliente.
- **Controles VOD:** foco inicial no botão Pausar/Iniciar (índice 0), que alterna
  `⏸ Pausar` ↔ `▶ Iniciar`; `↩ Voltar` é sempre o último e fecha o player. Todos os botões
  usam sprites PNG arredondados (`Poster`), inclusive Pausar/Iniciar.
- **Controles live:** somente `↩ Voltar` é exibido e focado; pausa, ±10 s, áudio, legenda e
  Temporadas/Episódios ficam ocultos e bloqueados em `handleKey`/`togglePlay`/`seekRelative`/
  `cycleAudio`/`cycleSubtitle`/`openEpisodesPanel`; `↑/↓/Info` alternam o HUD; `OK`/`Voltar`/
  `Home` encerram o canal.
- **Underruns:** incrementa ao entrar em `buffering` e envia `Instabilidade no Canal`.
- **Bloqueio CDN:** ao detectar 401/403/404/423/451/408/504, envia
  `Acesso Bloqueado pelo CDN Proxy` via `PMTrackCdnBlock` (motivo PT-BR); se houver backup,
  tenta a próxima fonte.
- **Resume:** ao entrar em `playing`, VOD com `startPos > 2` aplica `Video.seek`.
- **Progresso:** primeiro salvamento no 1º tick em reprodução; a cada 15 s; ao pausar,
  buscar, trocar episódio, encerrar e sair; também persistido localmente.
- **Roku OS 9.4:** campos ausentes de `streamInfo`/`bufferingStatus`/faixas usam fallback
  defensivo.

### 6.3 `MainScene` (`components/MainScene.xml` / `.brs`)

**Camadas:** sidebar (230 px, exibe logo, menu, e no rodapé apenas versão + MAC),
topbar (`topBarBg`, `topBarLine`, `topTitle`, `topClock`), `homeGroup` (saudação/validade +
trilhos), `catalogGroup` (`catTitle`, `catSub`, `catList`, `itemList`, `posterGrid`,
`detailLabel`), `activationGroup` (`actLogo`, `actTitle`, `actMac`, `actStatus`, `actSteps`),
`searchGroup` (`TextEditBox` + resultados), `settingsGroup` (`settingsLeft`,
`settingsRight`, `settingsList` com 5 linhas), `playerView`, `pollTimer` (8 s).

**Estado principal:** `cfg`, `identity`, `device`, `profileId`, `expiresAt`,
`accountStatus`, `authenticated`, `activationPending`, `appVersion`, `appVersionCode`,
`prefs`, `bootstrap`, `page`, `focusArea`, `sidebarCollapsed`, catálogos/listas,
`favorites`, `progressMap`, `epgCache`, `lastChannelId`, `watchedLive`, `telemetrySent`,
`seriesDetail`, `seriesEpisodes`, `seriesView`.

**Estado principal 8.0.1:** `sidebarCollapsed` (auto-recolhimento), `cfg.dnsProfile`
(perfil DNS persistido no registry) e versão local derivada da configuração.
`init()` define `m.appVersion = m.cfg.version` (`8.0.1`) e `m.appVersionCode = m.cfg.versionCode`
(`80001`) e carrega `dns_profile` via `PMConfig()`.

**Bootstrap e autenticação (8.0.1):**

| Função | Responsabilidade |
| :--- | :--- |
| `init()` | Carrega config/identidade/device/perfil, aplica sidebar limpa (`sideVer`, `sideMac`), observa campos, lê registry (progresso e preferências `prefs`) e chama `requestBootstrap()` |
| `requestBootstrap()` → `requestVersion()` | `GET {apiBase}/version?app_id=playmax` para consultar a versão publicada (fallback `7.3.1`/`70301`) |
| `onVersionResponse(ev)` | Calcula `version_code` via `PMVersionCode(v)` quando ausente e **só adota a versão remota se for maior que a local** (`8.0.1/80001`), evitando que `7.3.1/70301` rebaixe o app; depois chama `requestAuth()` |
| `requestAuth()` | `POST {apiBase}/auth` com payload Roku completo: `mac`, `device_code`, `device_id`, `device_type="Smart TV"`, `device_model`, `device_brand="Roku"`, `os_family="RokuOS"`, `app_name="Play Max - Roku"`, `app_version`, `version_code`, `platform="Roku"`, `package_name="top.ricardtv.roku"` + header `X-OS-Family` |
| `onAuthResponse(ev)` | Falha/rede → `showOfflineState()`; sucesso → `handleAuth(d)` |
| `handleAuth(d)` | Extrai usuário (`username`/`user`/`profile_id`, remove `@`) e validade (`expires_at`/`expiredDate`/`expire_date`/`exp_date`…) de raiz ou `urls[0]`/`result[0]`/`profiles[0]`; detecta `blocked`/`expired`/status; se não autenticado chama `showActivation(blocked, expired)`; se autenticado mostra sidebar, pede `requestCatalogs()` (bootstrap), favoritos e progresso, envia `Abriu Aplicativo` (1×) e abre Home |
| `showActivation(blocked, expired)` | Tela limpa: logo, título, MAC, status e orientação “entre em contato com o suporte pelo WhatsApp e envie uma foto do MAC”; sem número, QR ou código; telemetria de bloqueio/expirado (1× por sessão) |
| `showOfflineState()` | Mensagem neutra de conexão + MAC; nova tentativa pelo timer de 8 s |
| `onPoll()` | Atualiza relógio e repete `requestBootstrap()` enquanto pendente/não autenticado |

**Catálogos, favoritos e progresso:**

- `requestCatalogs()`: `GET {backendBase}/api/app/bootstrap?device_id=<mac>`.
- `requestLiveCatalog/VodCatalog/SeriesCatalog`: `GET {backendBase}/api/app/catalog/live|vod|series`.
- `requestFavorites()` / `onFavoritesResponse` / `applyFavorites`: `GET {apiBase}/favorites?profile_id=`
  (envelope `data.all_ids`/`items`/`live`/`movie`/`series`). `toggleFavorite` faz
  `POST {apiBase}/favorites?profile_id=` com `{profile_id, stream_id, stream_type,
  is_favorite}` e mensagens neutras (“Favorito atualizado.” / “Não foi possível atualizar
  o favorito agora.”).
- `requestProgress()` / `onProgressResponse` / `mergeServerProgress`: `GET {apiBase}/progress?profile_id=`
  (envelope `data`; ms→s quando necessário; séries por episódio).
- `rememberChannel(id)`: último canal + até 20 assistidos no registry.
- `loadLocalState()`: lê `progress`, `watched_live`, `last_channel`, `prefs`, `dns_profile`; bug de atribuição encadeada corrigido (não força `groupChannels`/`autoFallback` para `true`).
- `reloadLocalProgress()`: recarrega `progress` do registry e chama `persistProgressMap()` para reconciliar memória local.
- `persistProgressMap()`: grava `progressMap` no registry mantendo até 24 chaves mais recentes (`updated`).
- `mergeServerProgress(d)`: mescla `GET /progress` com o local usando recência (`progressUpdatedRaw`/`updated_at`/`updated`), preservando o item mais novo entre aparelhos.
- `savePrefs()`: persiste `prefs` (`groupChannels`, `preferredQuality`, `autoFallback`) no registry.

**Renderizadores (limpos, sem vazamentos técnicos):**

| Página | Função | Conteúdo exibido ao cliente |
| :--- | :--- | :--- |
| Início | `renderHome` | “Olá, <usuário>” e “Plano <status> · válido até DD/MM/AAAA”; trilhos **Continuar assistindo** (retomada por `progressMap`, inclusive itens cross-device), **Filmes recentes** (`recentCatalogList`/`homeVodLabel`), **Séries recentes** (`homeSeriesLabel` com último episódio assistido) e **Esportes hoje**. Os 8 cards de atalho foram removidos (o menu lateral cobre a navegação). OK em um card abre filme/série/episódio/canal esportivo direto |
| TV ao Vivo | `renderLive` | Categorias Todos/Jogos do Dia/Assistidos/Favoritos + categorias Xtream; último canal no topo com `ATUAL ·`; qualidade/`FAV`; EPG sob demanda; sidebar auto-recolhida (Voltar reexibe) |
| Filmes | `renderVod` | Todos/**Continuar assistindo**/Favoritos + categorias; ano, qualidade, `%` de progresso, `FAV`; sinopse; sidebar auto-recolhida |
| Séries | `renderSeries`/`renderEpisodes` | Todos/**Continuar assistindo**/Favoritos + categorias; OK carrega `series-info` e mostra episódios; na categoria histórico abre direto o último episódio no ponto salvo; sidebar auto-recolhida |
| Esportes | `renderSports` | Jogos do dia com transmissoras (`canais[].nome`); OK abre **diretamente o canal transmissor** (`findChannelByName` → `channel_id` → times) |
| Favoritos | `renderFavorites` | Canais, filmes e séries favoritos; “Seus favoritos ficam salvos na sua conta.” |
| Histórico | `renderHistory` | Construído por `buildHistoryEntries` a partir de `progressMap` (local + `GET /progress` remoto, cross-device): último canal + filmes/episódios/séries com barra e tempo (`MM:SS / MM:SS`, `%`); itens vistos em outro app sem correspondência local aparecem como indisponíveis neste aparelho; OK retoma no ponto exato |
| Buscar | `renderSearch`/`renderSearchResults` | Filtra canais, filmes e séries (até 40) |
| Configurações | `renderSettings` | **Conta** (Usuário, Status, Válido até em DD/MM/AAAA); **Preferências** (agrupamento, qualidade preferida, troca automática, contadores); **DNS Anti-Bloqueio** (perfil atual `PMDnsProfileLabel`, provedor `PMDnsProfileName`, resolução `IPv4 + IPv6 (dual-stack)` e botão **Mudar DNS**); **Aplicativo** (versão `v8.0.1`, MAC); ações em `onSettingsSelected` (5 itens em `settingsList`): alternar preferências, `cycleDnsProfile`, limpar dados. Sem diagnóstico/endpoints/UA/IP/gateway/Aptabase |

**Detalhes e abertura:**

- `onItemFocused`/`updateDetailForFocused`, `showChannelDetail` + `epgText`/`onEpgResponse`
  (`backendBase/api/app/epg`), `showVodDetail`, `showSeriesDetail`,
  `seriesInfoText`, `showEpisodeDetail`, `showSportDetail` (exibe transmissoras),
  `showHistoryDetail`.
- Textos sem “variantes/backups”, sem “HLS forçado via /proxy/stream”, sem “Painel/DNS”;
  VOD apenas “Pressione OK para assistir.”.
- `openChannel`/`buildLiveItem`, `openVod`, `openSeries` → `onSeriesInfoResponse`
  (`backendBase/api/app/series-info`), `openEpisode`, `openSport` (resolve `canais`/`channel_id`/
  times via `gameBroadcasterNames`/`findChannelByName`/`normChannelName`), `openHistoryEntry`
  (`vod_missing` quando o título remoto não existe no catálogo local), `openEntry`,
  `onHomeSelected`, `onSearchSelected`.
- `findChannel`/`findVod`/`findSeries` (busca por id), `latestEpisodeEntryForSeries`,
  `progressUpdatedRaw` (normaliza `updated_at`/`updated` epoch/ISO via `PMParseTimestamp`).
- `launchPlayer(item)` / `onPlayerClosed`: abre `PlayerView`, recarrega registry, favoritos,
  `requestProgress()` (merge cross-device) e página ao fechar.
- `onSettingsSelected`: alterna `groupChannels`/`preferredQuality` (FHD→SD→HD)/`autoFallback`
  (salvos em `prefs`), executa `cycleDnsProfile` no item “Mudar DNS” ou limpa
  `progress`/`watched_live`. Sem telemetria de diagnóstico técnico e sem acesso a campos
  removidos.
- `cycleDnsProfile()` / `syncDnsPreference()` / `onDnsPreferenceResponse`: alterna
  `0→1→2→3→0`, grava `dns_profile` no registry, atualiza `cfg.dnsProfile` e envia
  `POST {backendBase}/api/dns/preference` com `{ device_id: mac, profile }`.

**Sidebar auto-recolhida (8.0.0+, mantida na 8.0.1):**

- `showPage(page, focusMainFlag)` define `sidebarCollapsed = true` para `live`, `vod` e
  `series`; `setSidebarCollapsed(collapsed)` oculta `sideBg`/`sideLine`/`sideLogo`/`sidebar`/
  `sideVer`/`sideMac` e desloca `topBarBg`/`topBarLine`/`topTitle`/`topClock`/`catTitle`/
  `catSub`/`catList`/`itemList`/`posterGrid`/`detailLabel` para ocupar a largura total.
- `focusSidebar()` expande a sidebar antes de focar; `goBack`/`Back` em tela recolhida
  reexibe o menu e foca o item ativo. Em `home`, `sports`, `history`, `favorites`,
  `search`, `settings` a sidebar permanece visível.

**Foco e teclado:** `onKeyEvent` encaminha ao player quando visível; `*`/`info`/`options`
favorita/desfavorita; Back navega episódios → sidebar → Home; D-pad gerencia
sidebar ↔ categorias ↔ lista. `onCatSelected` e `onItemSelected` abrem itens com OK.

---

## 7. Contratos de API consumidos

O app usa **duas bases** configuráveis (overrides no registry `api_base` e `backend_base`):

- **Painel Unificado v2** — `cfg.apiBase` = `https://painel.ricardtv.top/api/v2`:
  versão do app, autenticação, favoritos e progresso.
- **Backend dedicado Play Max - Roku API** — `cfg.backendBase` = `https://roku-api.ricardtv.top`
  (`Docker/`, porta interna 3081): bootstrap de catálogos, catálogos, EPG, series-info,
  telemetria, proxy de mídia com UA Roku e DoH dual-stack.

Todas as chamadas levam headers `X-Device-Id` (MAC), `X-App-Version: 8.0.1`,
`X-OS-Version: <Roku OS>`, `X-Device-Type: Smart TV`, `User-Agent: Roku/DVP-...` e
`X-Client: PlayMax-Roku/8.0.1`.

### 7.1 Painel Unificado v2

| Método | Rota | Uso no canal | Corpo / Resposta |
| :--- | :--- | :--- | :--- |
| GET | `/version?app_id=playmax` | Obtém versão/código atuais | `{ version:"7.3.1", version_code:70301, ... }` |
| POST | `/auth` | Autentica o Roku pelo MAC | Body `{ mac, device_code, device_id, device_type:"Smart TV", device_model, device_brand:"Roku", os_family:"RokuOS", app_name:"Play Max - Roku", app_version, version_code, platform:"Roku", package_name:"top.ricardtv.roku" }`. Pending: `{ authenticated:false, is_pending:true, status:"pending", device_key, package_name, error, support_whatsapp, qr_code_url, renewal_link }`. Autenticado: `authenticated:true`, usuário em `username`/`user`/`urls[0]`, validade em `expires_at`/`expire_date`/… |
| GET | `/favorites?profile_id=` | Sincroniza favoritos | `{ data:{ all_ids:[], items:[], live:[], movie:[], series:[] }, status:"success" }` |
| POST | `/favorites?profile_id=` | Favoritar/desfavoritar | `{ profile_id, stream_id, stream_type:"live"|"movie"|"series", is_favorite:true|false }` |
| GET | `/progress?profile_id=` | Sincroniza histórico/progresso (inclusive de outros aparelhos/apps da conta) | `{ data:[{ stream_type, stream_id, series_id, season_num, episode_num, current_time, duration, completed, updated_at }], status:"success" }`; o app mescla por recência (`progressUpdatedRaw`) |
| POST | `/progress?profile_id=` | Salva progresso (ms) | `{ profile_id, stream_id, series_id, stream_type:"movie"|"series"|"live", season_num, episode_num, current_time, duration, completed, device:"Play Max - Roku" }`; no app 8.0.0 inclui versão/timestamp quando disponível |

### 7.2 Backend dedicado Play Max - Roku API (`Docker/`)

| Método | Rota | Uso no canal | Resposta esperada |
| :--- | :--- | :--- | :--- |
| GET | `/api/app/bootstrap?device_id=` | Catálogos completos após autenticação | `{ live_categories, channels, vod_categories, vods, series_categories, series, games:[{ id, time1, time2, competicao, horario, canais:[{nome,img_url}], ... }], activation{...} }` |
| GET | `/api/app/catalog/live?device_id=` | Carga lazy TV ao Vivo | `{ live_categories:[{id,name}], channels:[ChannelItem] }` |
| GET | `/api/app/catalog/vod?device_id=` | Carga lazy Filmes | `{ vod_categories, vods:[VodItem] }` |
| GET | `/api/app/catalog/series?device_id=` | Carga lazy Séries | `{ series_categories, series:[SeriesItem] }` |
| GET | `/api/app/catalog/sports` | Jogos do Dia | `{ games:[ApiFutJogo] }` |
| GET | `/api/app/epg?id=&device_id=` | EPG curto do canal focado | `{ items:[{title,description,start_time,end_time}] }` |
| GET | `/api/app/series-info?id=&device_id=` | Temporadas e episódios | `{ detail:{ id,title,cover,backdrop,plot,genre,rating,seasons,episodes:[{id,season,episode_num,title,duration,thumb,stream_url,backup_urls}] } }` |
| POST | `/api/telemetry/device` | Telemetria PT-BR ao Aptabase | Payload em §8 |
| GET | `/proxy/stream?url=&title=&device_id=&client=roku&app_version=&os_version=` | Streaming HTTPS com failover e UA Roku | Stream HLS/MP4 (com DoH no backend; UA de saída `Roku/DVP-{os_version} (PlayMax Roku {app_version})`; parâmetros preservados nos segmentos `.m3u8`) |
| GET | `/health` · `/version.json` | Saúde e versão do backend | `{"status":"ok","service":"playmax-roku-api","app":"Play Max - Roku","version":"8.0.1","versionCode":80001,"runtime":"rust-axum"}` |
| GET | `/api/dns/resolve?host=&profile=&record_type=` | Diagnóstico/DoH dual-stack (patch) | `{ ok, host, profile, provider, dual_stack, addresses, ipv6, ipv4 }` |
| GET | `/api/dns/preference` | Lê perfil DoH ativo do backend | `{ ok, profile, provider }` |
| POST | `/api/dns/preference` | Aplica perfil DoH em runtime (`{ device_id, profile: 0..3 }`) | `{ ok, profile, provider }` |
| GET | `/api/app/favorites` · `/api/app/progress` | Compatibilidade legada (não usada pelo app 8.0.0) | Proxy para `/api/v2/*` |

**Estruturas do backend (`xtream.rs`):**

- `ChannelItem { id, name, category_id, logo, quality, primary_url, backup_urls, variants:
  [{quality, primary_url, backup_urls}] }`
- `VodItem { id, title, category_id, poster, backdrop, quality, stream_url, backup_urls,
  added_ts, year, plot }`
- `SeriesItem { id, title, category_id, cover, quality, added_ts, plot }`
- `EpisodeItem { id, season, episode_num, title, duration, thumb, stream_url, backup_urls }`
- `SeriesDetail { id, title, cover, backdrop, plot, genre, rating, seasons, episodes }`
- `EpgProgramItem { title, description, start_time, end_time }`
- `ApiFutJogo { canais:[{ nome, img_url }], competicao, horario, placar_time1, placar_time2, status, time1, time2, img_competicao_url }` — origem `https://apifut.ricardtv.top/api/games?day=hoje`; o app Roku mapeia `canais[].nome` → canal da grade (`normChannelName`/`findChannelByName`), com fallback por `channel_id` e pelos times.

**Categorias pseudo do canal (TV ao Vivo):** `all` (Todos), `jogos` (canais cujo nome contém
`time1`/`time2` dos jogos de hoje), `watched` (20 últimos canais assistidos), `favorites`
(favoritos `live`).

**Regras de seleção em listas:** último canal primeiro em `all` e marcado `ATUAL ·`, índice
0 pré-focado (abre com um OK). Episódios usam progresso `ep:<series_id>:<season>:<episode>`.
Favoritos atualizados de forma otimista e reconciliados no próximo GET.

---

## 8. Telemetria Aptabase

- **Fluxo:** app → `POST {backendBase}/api/telemetry/device` → `telemetry.rs` → Aptabase.
- **Identificação do app 8.0.1:** `platform="Roku"`, `app_id="playmax-roku"`,
  `app_version="8.0.1"`, `package_name="top.ricardtv.roku"`, `device_id=<MAC>`,
  `username=<profile_id>`.
- **Detecção do aparelho (labels Aptabase):** `Dispositivo: Smart TV/Roku`,
  `Marca: Roku`, `Sistema: RokuOS`, `Pacote: top.ricardtv.roku`,
  `Navegador: BrightScript`, `Versão App: 8.0.1`; campos `device_model`, `device_brand="Roku"`,
  `os_name="RokuOS"`, `os_version`, `device_type="Smart TV"`, `locale`, `country`,
  `connection_type` (`tipo · ssid`), `user_agent="Roku/DVP-... (PlayMax Roku 8.0.1)"`, e
  `extra` com tela, bitrate formatado, underruns, SSID, IP, versão do app, modelo, sistema
  e pacote (`top.ricardtv.roku`).
- **Campos de mídia/player:** `event`, `media_type`, `media_id`, `media_title`,
  `current_channel`, `category`, `series_name`, `episode_name`, `stream_format`,
  `player_state`, `bitrate_kbps`, `measured_bitrate_kbps`, `buffer_ms`, `playback_ms`,
  `duration_ms`, `error_code`, `error_message`, `device_key`.
- **Nada de telemetria é visível ao cliente final.**

| Evento PT-BR (primeira letra maiúscula) | Quando |
| :--- | :--- |
| `Abriu Aplicativo` | Primeira autenticação bem-sucedida na sessão |
| `Reproduziu Canal` / `Reproduziu Filme` / `Reproduziu Série` | Ao iniciar o player |
| `Qualidade de Streaming` | A cada 15 s em reprodução (bitrate declarado/medido, buffer, posição, duração, underruns) |
| `Instabilidade no Canal` | Entrada em estado `buffering` |
| `Erro de Reprodução` | Erro do `Video` ou falha de todas as fontes |
| `Acesso Bloqueado pelo Gestor de Clientes` | Autenticação bloqueada (1× por sessão) |
| `Assinatura Expirada no Gestor de Clientes` | Assinatura expirada (1× por sessão) |
| `Acesso Bloqueado pelo CDN Proxy` | Erro 401/403/404/423/451/408/504 no player, com motivo PT-BR em `cdn_reason`/`error_message` (`Bloqueado pelo CDN Proxy (403)`, `Assinatura Expirada no Gestor de Clientes`, `Usuário Não Encontrado no Gestor de Clientes`, `Cliente Bloqueado/Inativo no Gestor de Clientes`, `Timeout no CDN Proxy`) |
| `Teste de Velocidade` | Mapeado no backend (uso futuro) |
| `Erro de Login`, `Seleção de Perfil`, `Tráfego de Dados` | Mapeados no backend (uso futuro) |

**Normalização:** `source/api.brs` (`PMTelemetryEventName`) converte aliases legados
(`app_open`, `play_channel`, `player_quality`, `cdn_proxy_blocked`, etc.) para os nomes
oficiais PT-BR capitalizados. O backend (`map_event_name`) aceita tanto os nomes novos
quanto os legados e devolve o nome oficial em `event`.

**Backend (`Docker/src/routes/telemetry.rs`; paridade em `backend_patch/src/routes/telemetry.rs`):** `DeviceTelemetryPayload` recebe
todos os campos acima (`platform`, `app_version`, `device_brand`, `os_name`, `device_type`,
`package_name`, ...); `report_device` detecta Roku por UA contendo `roku` ou `platform`/
`app_id` contendo `roku`, força `Dispositivo="Smart TV/Roku"`, `Marca="Roku"`,
`Sistema="RokuOS"`, `Pacote="top.ricardtv.roku"`, `Navegador="BrightScript"`,
`Aplicativo="PlayMax Roku"` e `Versão App` = `payload.app_version` (default
`APP_VERSION`), injeta props extras e envia ao Aptabase; `report_error` também identifica
Roku (UA/OS family) e envia `platform`/`app_version`/`device_brand`/`os_name`/`device_type`,
usando pacote `top.ricardtv.roku` e `Navegador: BrightScript/SceneGraph`. Diagnósticos de
bloqueio CDN/Cloudflare são enviados em PT-BR ao Aptabase sem nunca aparecerem na UI do
cliente. Isso elimina o registro Android/TVMSX (`Pacote: top.ricardtv.msx`,
`Marca: Android`, `Sistema: Android 16`, `Navegador: Chromium`) visto em `image-7`.

---

## 9. Persistência local (`roRegistrySection("PlayMaxRoku")`)

| Chave | Conteúdo | Gravada por |
| :--- | :--- | :--- |
| `client_id` | `ChannelClientId` (ou fallback seed) | `device.brs` |
| `mac` | MAC determinístico `XX:XX:XX:XX:XX:XX` | `device.brs` |
| `fallback_seed` | UUID apenas se `ChannelClientId` vier vazio | `device.brs` |
| `last_channel` | ID do último canal aberto | `MainScene.rememberChannel` |
| `watched_live` | JSON array até 20 IDs de canais assistidos | `MainScene.rememberChannel` |
| `progress` | JSON `{ "<key>": { time, duration, completed, updated } }` (até 24 chaves; `updated` = epoch para merge por recência) | `PlayerView.saveLocalProgress` / `MainScene.persistProgressMap` |
| `prefs` | JSON `{ groupChannels, preferredQuality, autoFallback }` | `MainScene.savePrefs` |
| `dns_profile` | `"0"` Cloudflare · `"1"` Google · `"2"` OpenDNS · `"3"` Provedor | `MainScene.cycleDnsProfile` |
| `api_base` | Override opcional do Painel v2 (`https://painel.ricardtv.top/api/v2`) | Externo / suporte |
| `backend_base` | Override opcional do backend (`https://roku-api.ricardtv.top`) | Externo / suporte |

O progresso remoto também é salvo no Painel v2 (`POST /progress`). O histórico local é
complementar (resiliência offline) e o GET remoto é mesclado por `mergeServerProgress` com
recência (`updated`/`updated_at`), exibindo também itens assistidos em **outro aparelho/app
da mesma conta**. “Limpar dados locais” em Configurações remove `progress` e `watched_live`.

---

## 10. Preview web navegável (`preview/`)

- **Stack:** HTML5 + CSS + JavaScript puro (sem dependências/build), tema Play Max v7,
  remote simulado com D-pad/OK/Back/Play/Pause, foco espelhando a TV. Versão exibida
  `v8.0.1`.
- **Arquivos:** `index.html` (shell TV, sidebar só com versão/MAC, ativação limpa, player
  com HUD compacto e controles reordenados, simulador externo de MAC), `styles.css` (tema,
  responsivo, logos transparentes sem caixa/moldura, `.pbtn` arredondado, `.compact`
  oculta a sidebar, `.live-mode` oculta controles não aplicáveis), `data.js`
  (`window.PM_CONFIG`/`window.PM_DATA` 8.0.1 com `backendBase` `https://roku-api.ricardtv.top`, `games` no formato real da
  APIFut com `canais` e `cross_device_progress`), `core.js` (estado, persistência,
  identidade, favoritos, progresso, sincronização v2, DNS, merge cross-device, helpers),
  `app.js` (telas, foco, player simulado, ativação, modais, drawer de episódios, tick 1 s).
- **Fluxos 8.0.1:**
  - **Ativação:** logo transparente, MAC e orientação de envio de foto do MAC ao suporte
    via WhatsApp; **sem** número, QR, código, `device_key`, endpoint ou `@usuário`.
    Exibe o status real (aguardando/bloqueado/expirado/mensagem), botão/OK **Consultar
    liberação** e texto de última verificação. O preview consulta `POST /auth` a cada 8 s
    (mais ao recuperar foco/visibilidade) e **entra sozinho na Home** quando o Painel
    responde `authenticated: true`.
  - **Home:** saudação com usuário real da credencial (sem `@`), plano e validade em
    `DD/MM/AAAA` (ex.: `31/01/2027`) e trilhos **Continuar assistindo**, **Filmes
    recentes**, **Séries recentes** e **Esportes hoje**. Os 8 cards de atalho foram
    removidos (o menu lateral cobre a navegação).
  - **Sidebar:** apenas versão `v8.0.1` e `MAC: ...` no rodapé; **auto-recolhida** em TV
    ao Vivo, Filmes e Séries (conteúdo em largura total); `Backspace`/Voltar reexibe o menu
    e foca o item ativo.
  - **TV ao Vivo/Filmes/Séries/Esportes/Favoritos/Histórico/Busca:** agrupamento de canais,
    último canal no topo, EPG, categorias **Continuar assistindo** (Filmes/Séries),
    modal de série, drawer de temporadas/episódios, retomada no ponto salvo. Em Esportes,
    o card mostra a emissora (`canais[].nome`) e o clique abre diretamente o canal
    transmissor.
  - **Player:** em VOD, controles **⏸ Pausar/▶ Iniciar | ⏪ 10s | ⏩ 10s |
    Temporadas/Episódios | Áudio | Legenda | ↩ Voltar** com `.pbtn` arredondado; HUD
    compacto com qualidade + Mbps (ex.: `FHD 9.8 Mbps`). Em **TV ao vivo** (`.live-mode`)
    apenas `↩ Voltar` é exibido; Play/Pause, ←/→, Rewind/FastForward são ignorados;
    ↑/↓/Info alternam o HUD; OK/Voltar saem do canal. Progresso salvo em `localStorage`
    (`vod:5001` etc.) com `updated`.
  - **Histórico cross-device:** itens de `S.progress` (local + `GET /api/v2/progress` +
    demo `cross_device_progress`) com barra, tempo, `%` e rótulo `▶ Continuar`/`OUTRO APP`;
    OK retoma filme/episódio no minuto exato salvo (`PM.S.player.position`).
  - **Configurações:** Conta (Usuário, Status, Válido até), Preferências (Agrupamento,
    Qualidade preferida, Troca automática), **DNS Anti-Bloqueio** (perfil atual, provedor,
    resolução `IPv4 + IPv6 (dual-stack)` e botão **Mudar DNS** que cicla 0→1→2→3 via
    `PM.setDnsProfile` + `POST /api/dns/preference`), **Aplicativo** (Versão `v8.0.1`, MAC,
    Dispositivo `Smart TV/Roku · BrightScript`, Limpar dados locais).
  - **Simulador de MAC real:** campo permite informar MAC liberado no Painel v2; o preview
    chama `POST /api/v2/auth` em **CORS simples** (`Accept` + `Content-Type`, sem headers
    `x-*`/User-Agent) com payload Roku completo (`app_name: "Play Max - Roku"`, versão local
    `8.0.1/80001`); trata resposta pendente/bloqueada/expirada/HTML WAF com mensagens limpas
    (`Resposta indisponível no momento.`) e, quando autenticado, exibe usuário, validade,
    catálogos, favoritos, histórico/retomada e IPTV. O OK do controle virtual/teclado e o
    botão “Consultar liberação” disparam a verificação quando ainda não autenticado.
  - **Sincronização real (`core.js`):** `syncAll`/`fetchFavorites`/`toggleFavorite`/
    `fetchProgress`/`syncProgress` chamam `GET/POST /api/v2/favorites` e `GET/POST
    /api/v2/progress`; `mergeServerProgressItems` mescla por recência (`updated`/
    `updated_at`); `seedCrossDeviceDemo` popula itens de outro aparelho quando o
    progresso está vazio.
  - **Telemetria local (`track`):** inclui identidade Roku 8.0.1 (`Dispositivo:
    Smart TV/Roku`, `Navegador: BrightScript`, `Versão App: 8.0.1`).
- **Causa raiz do OK quebrado no preview (8.0.1):** a versão 8.0.0 enviava `POST /auth` com
  `x-device-code`, `x-device-type`, `x-platform`, `x-os-family` e `User-Agent`; o preflight
  do Painel (`Access-Control-Allow-Headers: content-type,authorization,x-requested-with,x-mcp-token`)
  rejeitava os headers customizados e o navegador bloqueava a chamada. A 8.0.1 usa somente
  `Accept`/`Content-Type: application/json`, com MAC/versão/plataforma no corpo JSON.
- **Segurança:** `checkPanelAuth`/`applyPanelAuth` higienizam mensagens (`cleanMessage()`
  remove HTML/tags e limita 160 chars), extraem usuário/validade de `urls[0]`/`result[0]`/
  `profiles[0]`, sem tokens/credenciais; dados demo fictícios; nenhum segredo no bundle.
- **Publicação:** GitHub Pages em `https://ricardtech.github.io/PlayMax_Roku/preview/`.

---

## 11. Patch de backend (`backend_patch/`) e backend dedicado (`Docker/`)

### 11.1 Causa raiz do bloqueio Roku

Teste real com UA `Roku/DVP-11.0` contra `https://pmtv.top/api/app/bootstrap`:

1. Backend original enviava `device_type: "Desktop / Browser"` ao Painel (detector sem
   regra Roku). O Painel respondia `blocked: true`, `status: "blocked_bot"`,
   `reason: "desktop_browser_crawler"`.
2. Forçando `device_type: "Smart TV"`, o Painel respondia `200` com
   `authenticated: false`, `is_pending: true`, `app_id: "playmax"`,
   `package_name: "com.ricardtech.playmax"`, `device_key: "508477"`, `qr_code_url`,
   `renewal_link` e `support_whatsapp`.
3. O bootstrap original não expunha `activation`, impedindo a tela de ativação nativa.

### 11.2 Alterações por arquivo do patch (12 arquivos, 1443 linhas)

| Arquivo | Alteração |
| :--- | :--- |
| `src/services/device_detector.rs` | Bloco 8 (antes de navegadores desktop): UA Roku / `plat_lower` `roku`/`rokuos` → `brand="Roku"`, `os_family="RokuOS"`, `device_type="Smart TV"`, `browser_engine="BrightScript"`, `model_hint="Roku DVP-<versão>"`; também detecta Roku quando `platform`/`app_id` contém `roku`; testes `detects_roku_tv` e `detects_roku_os_94_legacy_ua`. |
| `src/services/painel_client.rs` | `PainelAuthSession` ganhou `is_pending`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`; parse e fallback atualizados. |
| `src/routes/msx.rs` | Bootstrap não autenticado inclui objeto `activation`; teste `is_automated_bot` cobre UA Roku. |
| `src/routes/proxy.rs` | Query aceita `client`, `app_version` e `os_version`; `build_roku_ua` monta `Roku/DVP-{os} (PlayMax Roku {versão})`; `sanitize_version_token` impede injeção de cabeçalho; `rewrite_m3u8` preserva `device_id`, `title`, `client=roku`, `app_version` e `os_version`; 3 testes novos. |
| `src/routes/telemetry.rs` | Payload ampliado (aparelho, mídia, bitrate, buffer, erro, `extra`); identidade Roku reforçada (`Dispositivo: Smart TV/Roku`, `Marca: Roku`, `Sistema: RokuOS`, `Pacote: top.ricardtv.roku`, `Navegador: BrightScript`, `Versão App` = `app_version` do payload, default do `APP_VERSION`); `report_device`/`report_error` detectam Roku por UA ou `platform`/`app_id` com `roku` e recebem `platform`/`app_version`/`device_brand`/`os_name`/`device_type`; `map_event_name` com eventos PT-BR capitalizados (`Abriu Aplicativo`, `Reproduziu Canal`, `Reproduziu Filme`, `Reproduziu Série`, `Qualidade de Streaming`, `Instabilidade no Canal`, `Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de Clientes`, `Assinatura Expirada no Gestor de Clientes`, `Acesso Bloqueado pelo CDN Proxy`, etc.). |
| `src/services/doh.rs` *(novo)* | Resolvedor DoH **dual-stack IPv4 + IPv6**: perfis `0` Cloudflare (padrão), `1` Google, `2` OpenDNS (wireformat `application/dns-message`), `3` provedor/sistema; consulta paralela `AAAA` e `A` (`tokio::join!`), retorno IPv6 primeiro + IPv4 (`merge_ip_lists`), cache Moka (TTL 600 s), failover entre provedores e fallback ao sistema; `DohResolver::from_shared(Arc<AtomicU8>)` para troca de perfil em runtime; UA `PlayMax-Roku-DoH/{APP_VERSION}`; `diagnose()`; 5 testes unitários (query wire, parse A, parse JSON, normalização de perfil, merge IPv6+IPv4). |
| `src/routes/dns_resolve.rs` *(novo)* | `GET /api/dns/resolve?host=&profile=&record_type=` → `{ ok, host, profile, provider, dual_stack, addresses, ipv6, ipv4 }`; `GET /api/dns/preference` retorna o perfil ativo e `POST /api/dns/preference` (`{ device_id, profile: 0..3 }`) altera `state.doh_profile` (`Arc<AtomicU8>`) sem reiniciar. |
| `src/services/mod.rs` | Exporta `pub mod doh;`. |
| `src/routes/mod.rs` | Exporta `pub mod dns_resolve;`. |
| `src/config.rs` | Novo campo `doh_profile` lido de `DOH_PROFILE` (`0..3`, padrão `0`). |
| `src/state.rs` | Cliente `reqwest` do `AppState` passa a usar `.dns_resolver(DohResolver::from_shared(config.doh_profile))` com `Arc<AtomicU8>` e UA `PlayMax-Roku/{APP_VERSION}`, aplicando DoH a todas as conexões do backend (Xtream, proxy, Painel, telemetria). |
| `src/main.rs` | Registra as rotas `/api/dns/resolve` e `/api/dns/preference` (GET/POST). |

### 11.3 DoH / DNS Anti-Bloqueio

- **Perfis configuráveis:** `DOH_PROFILE=0` Cloudflare DoH (`https://cloudflare-dns.com/dns-query`,
  JSON `application/dns-json`), `1` Google DoH (`https://dns.google/resolve`), `2` OpenDNS
  DoH (`https://doh.opendns.com/dns-query`, wireformat), `3` DNS do provedor/sistema
  (`tokio::net::lookup_host`). Valor inválido cai para `0`. O app pode alterar o perfil em
  runtime via `POST /api/dns/preference`.
- **Dual-stack IPv4 + IPv6:** para cada host consulta `AAAA` (tipo 28) e `A` (tipo 1) **em
  paralelo** (`tokio::join!`) e retorna as duas famílias (`merge_ip_lists`, IPv6 primeiro);
  se uma falhar, usa a outra — não há mais fallback apenas para IPv4.
- **Cache:** `moka::future::Cache` global com capacidade 4096 e TTL de 600 s por
  `perfil:host`.
- **Failover:** ordem por perfil (`0 → 0,1,2`; `1 → 1,0,2`; `2 → 2,0,1`); se todos os
  provedores DoH falharem, resolve pelo sistema operacional.
- **Identidade:** as consultas DoH usam um `reqwest::Client` próprio com timeout de 4 s e
  UA `PlayMax-Roku-DoH/{versão}`; o cliente HTTP principal usa `PlayMax-Roku/{versão}`,
  sem recursão no resolvedor customizado.
- **Uso:** o `AppState` injeta o `DohResolver` no cliente HTTP principal; logo proxy de
  stream, Xtream, encurtador, Painel e telemetria herdam o DoH. A rota `/api/dns/resolve`
  permite ao app/suporte diagnosticar a resolução (ex.: `host=pmtv.top&profile=0`).
- **Por que no backend:** o nó `Video` do Roku OS usa o DNS do sistema e não expõe API de
  DNS customizado; centralizar no backend garante o mesmo comportamento anti-bloqueio do
  PlayMax_v7 sem depender de firmware.

### 11.4 Aplicação

```bash
cd /caminho/PlayMax_TVMSX
git apply --check /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
git apply /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
cargo test && cargo check
# recompilar/publicar o backend
```

O patch unificado tem **1443 linhas em 12 arquivos** (1044 inserções / 47 remoções) e foi
validado com `git apply --check` sem alterar `PlayMax_TVMSX` (que permanece limpo). A
verificação de compilação/testes foi feita em cópia temporária em
`/tmp/opencode/tvmsx_check` (resultado em §13).

### 11.5 Backend dedicado Play Max - Roku (`Docker/`)

O `PlayMax_TVMSX` **não é usado** pelo canal 8.0.1. O backend exclusivo vive em `Docker/`
e é derivado do mesmo código Rust/Axum, com identidade, porta e configuração próprias:

| Item | Valor / comportamento |
| :--- | :--- |
| Pacote / binário | `playmax-roku-api` versão `8.0.1` (`VERSION`, `APP_VERSION_CODE=80001`) |
| Porta | `PORT=3081` (padrão), apenas `expose` no Compose — **sem `ports` no host** |
| Domínio público | `https://roku-api.ricardtv.top` (Traefik/Dokploy/Tunnel → container:3081) |
| Saúde | `GET /health` → `{"status":"ok","service":"playmax-roku-api","app":"Play Max - Roku","version":"8.0.1","versionCode":80001,"runtime":"rust-axum"}` |
| Versão | `GET /version.json` → `{"name":"Play Max - Roku API","app":"Play Max - Roku","version":"8.0.1","versionCode":80001}` |
| Identidade Painel | `painel_client.rs` envia `app_name: "Play Max - Roku"` (o Painel mapeia para `app_id: playmax`) |
| UA CDN Proxy | `proxy.rs` envia `Roku/DVP-{os_version} (PlayMax Roku {app_version})` via query `client=roku&app_version&os_version` (default `roku`/build/`11.0`); tokens sanitizados `[A-Za-z0-9._-]` (máx. 24); `rewrite_m3u8` preserva os parâmetros |
| DoH | `services/doh.rs` dual-stack IPv4+IPv6, perfis 0..3 em runtime, UA `PlayMax-Roku-DoH/{versão}`; `/api/dns/resolve` e `/api/dns/preference` |
| Telemetria | `routes/telemetry.rs` rotula `PlayMax Roku`/`top.ricardtv.roku`/`platform=roku`; `aptabase.rs` SDK `playmax-roku-rust@8.0.1` |
| Dockerfile | Multi-stage `rust:1-bookworm` → `debian:bookworm-slim`; usuário `playmax` UID 10001; `curl` no healthcheck; `EXPOSE 3081` |
| Compose | `docker-compose.yml` com `${VAR}`, volume `${ROKU_DATA_PATH:-./data}:/app/data`, limite `128M`, rede `playmax-roku-net`; override `docker-compose.traefik.yml` com labels `Host(roku-api.ricardtv.top)` no entrypoint `web` (mesmo padrão de `painel.ricardtv.top`) |
| Segredos | `.env` local protegido no `.gitignore`; `.env.example` apenas placeholders; `ADMIN_API_TOKEN` obrigatório no `.env` |
| Build/publicação | Imagem construída e publicada via `ssh srv01br` (servidor com mais CPU), pasta `/opt/playmax-roku-api`, `docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --build` |

**Checklist de deploy:** `GET https://roku-api.ricardtv.top/health` com `service=playmax-roku-api` e
`version=8.0.1`; `/api/dns/preference` respondendo; `docker compose ps` sem `0.0.0.0:3081->`;
`POST /api/v2/auth` do Painel mantendo MAC liberado; nenhuma rota conflitante no Tunnel/Traefik.

**Deploy realizado em 25/12/2026 no `srv01br`:** fonte sincronizada em `/opt/playmax-roku-api`,
`.env` criado no servidor com `ADMIN_API_TOKEN` aleatório (permissão `600`, fora do Git), imagem
`playmax-roku-api:8.0.1` construída (multi-stage) e validada (`23 passed; 0 failed`), container
subido com o override Traefik (`entrypoint web`) e sem `ports`. Resultado: container `healthy`,
rede `dokploy-network` conectada, porta `3081/tcp` apenas interna; `https://roku-api.ricardtv.top/health`,
`/version.json` e `/api/dns/preference` respondem 200; bootstrap autenticado e proxy HLS com
parâmetros Roku preservados.

---

## 12. Cloudflare e infraestrutura

- Zonas auditadas: `cdnproxy.top`, `pmtv.top`, `ricardtech.top`, `ricardtv.top`,
  `ricpro.top` (conta `3834f7127444399d300cfd0504a99ad8`).
- **`roku-api.ricardtv.top`:** DNS na Cloudflare (proxy ativado, IPs `2606:4700:*`),
  encaminhado para `srv01br` (`82.38.28.209`); o Traefik do servidor roteia
  `Host(roku-api.ricardtv.top)` no entrypoint `web` (:80, mesmo padrão de
  `painel.ricardtv.top` e `pmtv.top`) para o container `playmax-roku-api:3081` na rede
  `dokploy-network`. Antes da 8.0.1 o domínio respondia 404 porque o container/rota não
  existiam.
- **Anti-bot:** o Cloudflare não bloqueou o User-Agent Roku nos testes HTTP; a causa do
  bloqueio era o `device_type` enviado pelo backend ao Painel (ver §11.1). O IP local sofreu
  desafio Cloudflare 403 em uma das tentativas de autenticação real, tratado no app/preview
  como indisponibilidade temporária.
- **Comportamento esperado:** Cloudflare bloqueia fora de BR/PT e ASNs de datacenter; os
  testes foram executados a partir do ambiente local do usuário.
- **Deploy do preview:** Cloudflare Pages retornou erro de autenticação (`10000`, token sem
  permissão `Pages`). Alternativa adotada: **GitHub Pages** no repositório público
  `ricardtech/PlayMax_Roku` → `/preview/`.
- **Segredos:** nenhum token é armazenado no repositório; tokens de Cloudflare/release
  permanecem apenas nas configurações locais protegidas do usuário.

---

## 13. Testes e validações executadas

| # | Teste | Comando / método | Resultado |
| :--- | :--- | :--- | :--- |
| 1 | Validação BrightScript/SceneGraph/XML (8.0.1) | `./scripts/validate.sh` (`bunx --bun brighterscript --create-package false`) | **Sem erros** |
| 2 | Build do pacote | `./scripts/build.sh` | **OK** — `dist/PlayMax_Roku.zip` gerado (≈2,8 MB), `manifest` 8/0/1 confirmado no zip |
| 3 | Integridade das artes | `identify` em `images/*.png` e sprites `btn_*_{n,f}.png` | Ícones 540×405/290×218/459×259/246×140 **opacos**; `Logo_Com_Fundo.png` opaco; splash 1920×1080/1280×720/720×480 **RGBA transparente**; logos RGBA; 10 PNGs de botões arredondados (42 px de altura) |
| 4 | Patch de backend | `git apply --check backend_patch/roku_backend.patch` em `PlayMax_TVMSX` | **Aplica limpo** (12 arquivos, 1443 linhas); `git status` do TVMSX vazio |
| 5 | Testes do backend dedicado Roku | `cargo test --locked --release` em container builder no `srv01br` + `docker build` de `playmax-roku-api:8.0.1` | **OK** — **23 passed; 0 failed** (20 herdados + 3 do proxy Roku: UA, sanitização e rewrite HLS); imagem `playmax-roku-api:8.0.1` construída |
| 6 | HTTP real Painel v2 | `POST /api/v2/auth` com payload Roku 8.0.1 | MAC `02:41:24:DD:FF:EF` retornou `authenticated:true` (usuário `AlaxRicard`, validade `2030-12-31`); MAC `02:99:88:77:66:55` retornou `is_pending:true` (aguardando ativação) |
| 7 | Preview 8.0.1 no Chrome headless/CDP 1600×900 | `bun /tmp/opencode/cdp81b.mjs` | CORS real do Painel OK (`OPTIONS /api/v2/auth` e POST simples); MAC pendente exibe ativação, status real e botão/OK **Consultar liberação**; MAC liberado entra **automaticamente na Home** (overlay oculto, 16 cards, `AlaxRicard`, validade `31/12/2030`, versão `v8.0.1`); sem erros de runtime/console |
| 8 | CORS e HTML de erro no preview | `OPTIONS` real no Painel + CDP | Preflight permite `content-type,authorization,x-requested-with,x-mcp-token` com origem `http://127.0.0.1:8765`; o preview usa apenas `Accept`/`Content-Type`; respostas HTML/403 de WAF são tratadas como indisponíveis sem vazar HTML |
| 9 | Deploy do backend dedicado no `srv01br` | `docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --no-build` em `/opt/playmax-roku-api` | **OK** — container `playmax-roku-api` `healthy`, usuário `playmax`, memória limitada a 128 MB (134217728 bytes), `PORTS` apenas `3081/tcp` (sem publicação no host), redes `playmax-roku-net` + `dokploy-network`, rota Traefik ativa no entrypoint `web` |
| 10 | Validação pública `https://roku-api.ricardtv.top` | `curl` em `/health`, `/version.json`, `/api/dns/preference`, `/api/app/bootstrap` e `/proxy/stream`; checagem direta no Traefik (`Host`) | **OK** — `/health` retorna `service=playmax-roku-api`, `app=PlayMax Roku`, `version=8.0.1`, `versionCode=80001`, `runtime=rust-axum`; `/version.json` e `/api/dns/preference` 200; bootstrap do MAC `02:41:24:DD:FF:EF` retorna `authenticated:true`, `account.username=AlaxRicard`, `version=8.0.1` e catálogos; `/proxy/stream` com HLS de teste retorna 200 e reescreve segmentos preservando `client=roku`, `app_version=8.0.1`, `os_version=11.0`, `device_id` e `title` |
| 11 | Roku físico/emulador | — | **Não executado** (sem aparelho) |
| 12 | Publicação Channel Store | — | **Pendente** de conta Roku Developer, screenshots e revisão Roku |

> **Nota sobre o teste #5:** executado no `srv01br` (container builder `rust:1-bookworm`),
> com a fonte em `/opt/playmax-roku-api`; o diretório original `PlayMax_TVMSX` permaneceu
> sem alterações (`git status --short` vazio).

### Limitações conhecidas

- Sem Roku físico/emulador não é possível validar reprodução real, codecs, desempenho de
  memória em modelos antigos e comportamento do `Video` em Roku OS 9.4 real.
- O preview usa dados demo e player simulado (canvas), não um stream real.
- A ativação real depende do backend dedicado publicado (`roku-api.ricardtv.top`) e do Painel Unificado liberar o MAC.
- Ferramentas de QA (SonarQube/CodeRabbit) não foram executadas nesta entrega; a validação
  estática foi feita com BrighterScript e revisão manual.

---

## 14. Publicação na Roku Channel Store

### 14.1 Preparação

1. Conta em https://developer.roku.com (Developer Dashboard).
2. `./scripts/build.sh` gera `dist/PlayMax_Roku.zip` com `manifest` `8.0.1` (8/0/1).
3. Capturas de tela 1280×720 (5–8) do preview/canal; ícones e splash em `images/`.
4. Política de privacidade pública (o app envia telemetria de diagnóstico; descrever dados
   coletados: MAC sintético, modelo, RokuOS, rede, eventos de reprodução/erro) e termos.
5. Descrição da loja, categoria, classificação de conteúdo e contato.

### 14.2 Envio e certificação

1. Dashboard → **Channels → Add Channel**: nome **Play Max**.
2. Upload do pacote em **Channel → Package**.
3. Preencher **Store Properties** (título, descrição, idioma PT-BR, países, gêneros,
   screenshots, ícones, splash).
4. Preencher questionários (conteúdo, privacidade, deep linking, Roku Search feed quando
   aplicável) e checklist de pré-certificação.
5. Submeter à **certificação Roku**. Após aprovação, publicar na Channel Store.
6. Atualizações: incrementar `build_version` (e `major/minor` quando semântico) em
   `manifest`, `VERSION` e `CHANGELOG.md`; nova tag/release; upload do novo zip.

### 14.3 Beta / privado é obrigatório?

- **Não.** A publicação pública exige certificação Roku, não beta.
- **Canal beta/privado (opcional):** homologação rápida com até 20 testadores, validade de
  até 120 dias, sem certificação, deploy imediato e código de acesso; não aparece na loja
  pública e não substitui a revisão pública.
- **Sideload (opcional):** requer Roku físico em modo desenvolvedor na mesma rede;
  upload via `http://<IP-do-Roku>` ou deploy via BrighterScript.

---

## 15. Versionamento, Git e releases

- `manifest` (`8.0.1`, build 1), `VERSION` (`8.0.1`) e `CHANGELOG.md` são a fonte de versão.
  A cada release:
  1. Atualizar `CHANGELOG.md` (Keep a Changelog + `### 📊 Métricas de Código`).
  2. Atualizar `README.md` (badges/versão), `manifest` e `VERSION`.
  3. Gerar zip (`scripts/build.sh`).
  4. Garantir as três URLs de push no `origin`:
     - GitHub: `https://github.com/ricardtech/PlayMax_Roku.git`
     - GitLab: `https://gitlab.com/ricard-tech/PlayMax_Roku.git`
     - Forgejo: `https://git.ricardtech.top/RicardTech/PlayMax_Roku.git`
  5. Executar `ricard-release.sh` para commit em PT-BR, triplo-push, tag e releases nos três
     provedores (anexando `PlayMax_Roku.zip`).
- O script oficial cria repositórios ausentes automaticamente e nunca deve ter tokens
  copiados para o repositório.
- Métricas de código da versão 8.0.1: **6709 linhas** em **20 arquivos-fonte**
  (4050 `.brs` · 144 `.xml` · 2060 `.js` · 279 `.css` · 144 `.html` · 24 `.sh` · 8 `.json`).

---

## 16. Inventários de alterações

### 16.1 Entrega 8.0.1

| Arquivo | Ação | Detalhe |
| :--- | :--- | :--- |
| `VERSION` / `manifest` | Atualizados | Versão `8.0.1`; `manifest` `major=8`, `minor=0`, `build=1` (8/0/1) |
| `source/config.brs` | Alterado | `version="8.0.1"`, `versionCode=80001`, `backendBase="https://roku-api.ricardtv.top"` (backend dedicado Roku) |
| `source/utils.brs` | Alterado | Novo helper `PMVersionCode(v)` (major×10000 + minor×100 + patch) para comparação semântica de versões |
| `source/api.brs` | Alterado | `PMApiHeaders` passa a enviar `X-App-Version: 8.0.1` e `X-OS-Version: <Roku OS>` (além de `X-Client: PlayMax-Roku/8.0.1`) |
| `source/device.brs` | Já dinâmico (sem alteração) | UA montado com `cfg.version`, passando a resultar em `Roku/DVP-<osVersion> (PlayMax Roku 8.0.1)` |
| `components/MainScene.brs` | Alterado | `m.appVersion = m.cfg.version` / `m.appVersionCode = m.cfg.versionCode`; `requestAuth` envia `app_name: "Play Max - Roku"`; `onVersionResponse` só adota a versão remota quando é **maior** que a local (evita downgrade para `7.3.1/70301`) |
| `components/MainScene.xml` | Alterado | `sideVer` exibe `v8.0.1` |
| `components/PlayerView.brs` | Alterado | `proxyUrlFor(raw)` acrescenta `client=roku&app_version=<cfg.version>&os_version=<device.osVersion\|11.0>` ao `/proxy/stream` e usa `https://roku-api.ricardtv.top` como fallback de `backendBase`; o backend monta o UA Roku de saída |
| `preview/core.js` | Alterado | Causa raiz do CORS: removidos headers customizados `x-device-code`/`x-device-type`/`x-platform`/`x-os-family`/`User-Agent` do `POST /auth`; chamada em CORS simples (`Accept` + `Content-Type: application/json`); removido `GET /version` prévio; `versionCodeOf(version)` local; payload `app_name: "Play Max - Roku"`, `app_version: P.version`, `version_code` |
| `preview/app.js` | Alterado | `doPanelCheck` silencioso com lock; `startActivationPolling` (8 s + `visibilitychange`/`focus`); `enterHomeAfterAuth` aplica perfil e entra na Home sozinho; botão/OK `actCheck` (“Consultar liberação”); `simApprove` reutiliza o fluxo da Home; atualização de status real e horário da última verificação |
| `preview/index.html` / `preview/styles.css` | Alterados | `sideVer v8.0.1`; estilos `.act-btn` e `.act-check-info` para o botão/status de ativação |
| `preview/data.js` | Alterado | Versão `8.0.1`/`versionCode: 80001`, `backendBase: https://roku-api.ricardtv.top`, UA `Roku/DVP-11.0 (PlayMax Roku 8.0.1)` |
| `Docker/**` | Adicionado | Backend dedicado `playmax-roku-api` 8.0.1 (Rust/Axum + Tokio) standalone, isolado do `PlayMax_TVMSX`: `Dockerfile` multi-stage (rust:1-bookworm → debian:bookworm-slim, usuário `playmax` UID 10001), `docker-compose.yml` com `expose: 3081` e **sem `ports`**, `docker-compose.traefik.yml` (labels `Host(roku-api.ricardtv.top)`, entrypoint `web`, rede `dokploy-network`), `.env.example` somente `${VAR}`, `.dockerignore`, `README.md`, `public/assets/`, `src/` (22 arquivos), `Cargo.toml`/`Cargo.lock`, `build.rs` (fallback `80001`), `VERSION` 8.0.1 |
| `Docker/src/config.rs` · `main.rs` · `state.rs` | Adaptados | `DEFAULT_PORT=3081`; `PUBLIC_ROKU_URL` padrão `https://roku-api.ricardtv.top`; token de dev próprio do backend Roku; log `playmax_roku_api`; título/página “PlayMax Roku API”; `/version.json` com `name=PlayMax Roku API`, `app=PlayMax Roku`; fallback de versão `80001` |
| `Docker/src/routes/traffic.rs` | Adaptado | `/health` retorna `service=playmax-roku-api`, `app=PlayMax Roku`, `version=8.0.1`, `versionCode=80001`, `runtime=rust-axum` |
| `Docker/src/services/painel_client.rs` · `aptabase.rs` | Adaptados | Chamadas ao Painel com `app_name: "Play Max - Roku"`; SDK de telemetria `playmax-roku-rust@...` |
| `Docker/src/routes/telemetry.rs` | Adaptado | Identidade do app fixada em `PlayMax Roku` / `top.ricardtv.roku` / `platform=roku` nos payloads Aptabase (inclusive `report_error`) |
| `Docker/src/routes/proxy.rs` | Adaptado | Query `client`, `app_version`, `os_version`; `sanitize_version_token` (limita a `[A-Za-z0-9._-]` e 24 chars); `build_roku_ua` monta `Roku/DVP-{os_version} (PlayMax Roku {app_version})` (default `roku`/versão do build/`11.0`); `rewrite_m3u8` preserva `client`, `app_version`, `os_version`, `device_id` e `title`; 3 testes novos (`builds_roku_user_agent_for_cdn_proxy`, `sanitizes_version_tokens_against_header_injection`, `rewrite_m3u8_preserves_roku_params`) e ajuste do teste SSRF para a porta 3081 |
| `backend_patch/src/**` + `backend_patch/roku_backend.patch` | Atualizados | Incluído `src/routes/proxy.rs` (UA Roku) e regenerado o patch unificado: **12 arquivos**, 1443 linhas (**1044 inserções / 47 remoções**); `git apply --check` OK contra `PlayMax_TVMSX`, que permanece intocado |
| `backend_patch/README.md` | Atualizado | 12 arquivos/1443 linhas, descrição de `proxy.rs`, UA/query Roku, 23 testes |
| `CHANGELOG.md` · `README.md` · `DOCUMENTACAO_COMPLETA.md` | Atualizados | Seção `[8.0.1]` com causa raiz CORS, backend dedicado, UA Roku, segurança e métricas **6709 linhas / 20 arquivos-fonte**; documentação técnica integral do backend `Docker/`, deploy no `srv01br`, validações e inventário 8.0.1 |
| `PlayMax_TVMSX` | **Não alterado** | Backend dedicado em `Docker/`; patch de compatibilidade mantido apenas em `backend_patch/` |

### 16.2 Entrega 8.0.0 (histórico)

| Arquivo | Ação | Detalhe |
| :--- | :--- | :--- |
| `VERSION` | Atualizado | `8.0.0` |
| `manifest` | Atualizado | `major_version=8`, `minor_version=0`, `build_version=0` |
| `source/config.brs` | Alterado | Versão 8.0.0 (`versionCode=80000`), `dnsProfile` via registry e helpers `PMDnsProfiles`/`PMDnsNormalize`/`PMDnsProfileName`/`PMDnsProfileLabel` |
| `source/utils.brs` | Alterado | `PMNowEpoch` e `PMParseTimestamp` para recência do progresso cross-device |
| `source/device.brs` | Alterado | UA `Roku/DVP-<os> (PlayMax Roku 8.0.0)` |
| `source/api.brs` | Alterado | `X-Client: PlayMax-Roku/8.0.0`; `PMTelemetryProps` com identidade Roku 8.0.0 (`platform`, `app_version`, `device_brand`, `os_name`, `device_type`, `package_name`) |
| `components/MainScene.xml` | Alterado | `sideVer v8.0.0`; ids `topBarBg`/`topBarLine`/`topBarTitle`; `settingsList` com 5 itens; nós reposicionáveis para sidebar recolhida |
| `components/MainScene.brs` | Alterado | Home com trilhos e sem os 8 atalhos; sidebar auto-recolhida (`setSidebarCollapsed`) com Voltar reexpandindo; Configurações DNS (5 itens, `cycleDnsProfile`, `syncDnsPreference`); Histórico cross-device (`progressUpdatedRaw`, `buildHistoryEntries`, `latestEpisodeEntryForSeries`, `openHistoryEntry`/`vod_missing`, categorias “Continuar assistindo”); Esportes via `canais`/`findChannelByName`; correções `loadLocalState`/`renderFavorites`/`mergeServerProgress`/`onPlayerClosed`/`findVod`/`findSeries` |
| `components/PlayerView.xml` | Alterado | `ctrlBg0..6` como `Poster` com PNGs arredondados (`btn_<w>_n.png`) |
| `components/PlayerView.brs` | Alterado | Live somente `↩ Voltar` (`controlVisible`/`refreshControls`, foco em 6, bloqueio de Play/Pause/±10s/áudio/legenda/Temporadas); `controlBgAsset` para PNGs `_n`/`_f`; live-mode sem atualizar rótulo de pausa; `saveLocalProgress` com `updated` |
| `images/btn_{100,136,150,190,216}_{n,f}.png` | Adicionados | 10 sprites arredondados dos botões do player (altura 42, raio 10) |
| `backend_patch/src/**` | Alterado/Adicionado | DoH dual-stack (IPv4+IPv6) com perfil em runtime, UA `PlayMax-Roku-DoH/{versão}`/`PlayMax-Roku/{versão}`; rotas `/api/dns/resolve` e `/api/dns/preference`; detecção Roku reforçada; telemetria Roku 8.0.0; 11 arquivos |
| `backend_patch/roku_backend.patch` | Regerado | 1245 linhas (913 inserções / 30 remoções); `git apply --check` OK |
| `backend_patch/README.md` | Atualizado | DoH dual-stack, `/api/dns/preference`, UA/identidade, 20 testes |
| `preview/data.js` | Atualizado | Versão 8.0.0, `backendBase`, `games` no formato real com `canais`, `cross_device_progress` |
| `preview/core.js` | Atualizado | Perfis DNS + `setDnsProfile`/`POST /api/dns/preference`; `syncAll`/`fetchFavorites`/`toggleFavorite`/`fetchProgress`/`syncProgress` reais; `mergeServerProgressItems` por recência; `seedCrossDeviceDemo`; telemetria Roku 8.0.0 |
| `preview/app.js` | Atualizado | Home com trilhos sem os 8 atalhos; sidebar `.compact` + Voltar; player `.live-mode` somente Voltar e teclas bloqueadas; Esportes direto por `canais`; Histórico e categorias “Continuar assistindo” cross-device com retomada no ponto; Configurações com box DNS e “Mudar DNS”; `.pbtn` arredondado |
| `preview/index.html` / `styles.css` | Atualizados | `sideVer v8.0.0`, estilos `.compact`, `.home-row`, `.live-mode`, `.game-bc`, `.pbtn` |
| `CHANGELOG.md` | Atualizado | Seção `[8.0.0]` (Adicionado/Alterado/Corrigido/Segurança/Métricas 6631 linhas) |
| `README.md` | Atualizado | Badge/versão 8.0.0, respostas técnicas (DNS dual-stack, live, esportes, histórico cross-device, telemetria Roku, controles player), testes e estrutura |
| `DOCUMENTACAO_COMPLETA.md` | Atualizado | Arquitetura, módulos, componentes, contratos v2/backend/DoH, telemetria, registry, preview, patch, testes, versionamento e inventário 8.0.0 |
| `PlayMax_TVMSX` | **Não alterado** | Patch isolado apenas em `backend_patch/` |

### 16.3 Proteção Anti-Bot no Backend Roku (`Docker/`)

- **Causa raiz**: Crawlers, scanners, ferramentas CLI (`curl`, `wget`, `python-requests`, `go-http-client`, `playwright`, `puppeteer`, `uptime`, etc.) e robôs de servidores acessavam endpoints públicos do backend Roku, disparando chamadas ao Painel Unificado e enviando eventos/erros falsos ao Aptabase.
- **Arquivos e métodos alterados**:
  - `Docker/src/routes/msx.rs`: `is_automated_bot` expandido com tokens de monitoramento/CLI (`uptime`, `monitoring`, `check_http`, `httpx`, `aiohttp`), `resolve_auth` e `track_app_open_if_human` bloqueando robôs, e `proxy_painel_sync` (`/api/app/favorites`, `/api/app/progress`) agora inspeciona `HeaderMap` e bloqueia robôs antes de encaminhar ao Painel Unificado.
  - `Docker/src/routes/telemetry.rs`: `report_device` (`/api/telemetry/device`) e `report_error` (`/api/telemetry/error`) validam tanto o header HTTP `User-Agent` quanto `payload.user_agent` via `is_automated_bot`, retornando `{ "ok": true, "blocked": true }` sem gravar no Aptabase nem na lista de dispositivos.
  - `Docker/src/routes/proxy.rs`: `stream_proxy` (`/proxy/stream`) corrigido e protegido para não enviar `StreamProxyError` ao Aptabase quando `is_automated_bot(raw_ua)` for verdadeiro.
- **Validação**: `cargo test` executado em `Docker/` com **23/23 testes aprovados**.

### 16.4 Correção do Preview (`preview/`), Player Real e Navegação Voltar/Menu Lateral

- **Causa raiz**:
  1. O `preview/` (`core.js` / `app.js`) consultava apenas `/api/v2/auth`, `/progress` e `/favorites`, mantendo `window.PM_DATA` (catálogo demo) mesmo após liberação do MAC, sem buscar `/api/app/bootstrap`, `/api/app/catalog/*`, `/api/app/series-info` e `/api/app/epg` no backend dedicado (`https://roku-api.ricardtv.top`). Com isso, canais, filmes, séries, favoritos e histórico reais não apareciam.
  2. O player do preview (`index.html` / `app.js`) não possuía elemento `<video>` nem integração `hls.js`, exibindo apenas a tela estática do logo.
  3. O botão **Voltar** (`goBack` em `preview/app.js` e `onKeyEvent` em `components/MainScene.brs`) expandia a sidebar sobre a tela atual e percorria `screenHistory` (`Séries -> Filmes -> Canais -> Início`), além de manter o menu lateral visível em telas secundárias (`Esportes`, `Favoritos`, `Histórico`, `Buscar`, `Configurações`).
- **Arquivos e métodos alterados**:
  - `preview/core.js`: adicionados `fetchBootstrapAndCatalogs`, `applyBootstrapPayload`, `normalizeSeriesItem`, `fetchSeriesInfo` e `fetchChannelEpg` consumindo `P.backendBase` (`https://roku-api.ricardtv.top`).
  - `preview/index.html` e `preview/styles.css`: adicionados `<video id="pVideo" class="player-video">` e `hls.js@1.5.18`, ocultando `.stage` durante reprodução real.
  - `preview/app.js`: `isCollapsibleScreen` agora oculta o menu lateral em todas as telas fora de `home`; `goBack` retorna diretamente para `home` (`Início`); `openPlayer` / `attachRealVideo` reproduzem streams reais via `/proxy/stream` com seek inicial para **Continuar assistindo**; `openSeries` e `resumeByKey` carregam episódios via `fetchSeriesInfo` sob demanda.
  - `components/MainScene.brs`: `setSidebarCollapsed(page <> "home" and page <> "activation")` e `onKeyEvent` (`key = "back"`) retornando direto para `home` (preservando apenas o retorno de episódios para lista de séries).
- **Validação**: `bun build` em `preview/core.js` e `preview/app.js` OK; `./scripts/validate.sh` (BrighterScript) e `./scripts/build.sh` (`dist/PlayMax_Roku.zip`) aprovados sem erros.

### 16.5 Correções de Capas, Painel Fixo, Episódios, Sinopse, Player VOD/OSD, Paginação, Aptabase e IP Real

- **Causa raiz**:
  1. `preview/app.js` não renderizava `<img src="...">` nos cards/listas (`poster`, `cover`, `logo`), exibindo apenas iniciais.
  2. `.view` rolava o grid inteiro, fazendo `.panel` encolher conforme a altura da lista de categorias.
  3. `/api/app/series-info` e `/api/app/vod-info` retornam `{ "detail": { ... } }`, mas `fetchSeriesInfo` esperava `episodes` na raiz e `openVod` não buscava `/api/app/vod-info`.
  4. `.player .stage` havia recebido `position: relative` no override CSS (ocupando os 25% superiores do player), a barra de progresso não auto-ocultava (`info-off` após 4s) e erros de codec/container MP4/MKV no navegador não eram reportados em `#pState`.
  5. `renderLive`/`renderVod`/`renderSeries` injetavam milhares de nós DOM de uma vez, causando lentidão no navegador.
  6. `preview/core.js` (`track`) gravava apenas em `localStorage` sem enviar para `/api/telemetry/device` (Aptabase), e `Docker/src/routes/proxy.rs` não encaminhava `X-Forwarded-For`/`X-Real-IP` do cliente para o CDN Proxy.
- **Arquivos alterados**: `preview/core.js`, `preview/app.js`, `preview/styles.css`, `Docker/src/routes/proxy.rs`.
- **Validação**: `cargo test` (23/23), `bun build` (`preview/core.js` e `preview/app.js`), `./scripts/validate.sh` e `./scripts/build.sh` aprovados.

### 16.6 Correção Definitiva de Capas, Histórico por Série, Player OSD/Clique, Busca/Favoritos, Aptabase e IP Real

- **Causa raiz e correções**:
  1. **Capas e `"null"`:** adicionada rota `/proxy/image` em `Docker/src/routes/proxy.rs` e `main.rs` para servir capas `http://` no preview HTTPS; `renderFavorites`, `renderSearchResults` e `renderHome` passaram a incluir `img`, e `cleanYear()` remove `"null"`.
  2. **Player VOD (`stream_url`) e Duração:** `VodItem` e `EpisodeItem` em `xtream.rs` expõem `stream_url` (e não `primary_url`), o que impedia Filmes/Séries de iniciar vídeo real; `playVod`, `episodeMeta` e `mediaMetaFromKey` agora usam `primary_url || stream_url`, e `openVod` exibe `v.duration` vinda de `fetchVodInfo`.
  3. **OSD e Clique no Player:** clicar na tela ou pressionar OK/setas com o OSD oculto (`info-off`) agora reexibe a barra de progresso e o badge de qualidade/tráfego (`.mini-hud` também oculta junto com `info-off`), sem fechar o player; removido `primary` de `#pPlayBtn` para uniformidade visual.
  4. **Histórico/Continuar Assistindo por Série e Ordem:** `updated` normalizado para segundos Unix (`normSec`) e episódios agrupados por `series_id` em `progressEntries()`.
  5. **Busca, Canais em Cards e Favoritos:** `.search-box` ampliada; canais em Busca e Favoritos renderizados como cards em `.row`; `fetchFavorites` normaliza `channel`/`tv` para `live`.
  6. **Aptabase e IP Real:** `preview/core.js` envia `Mídia` e `navigator.userAgent` real (sem mascarar navegador como Roku), `telemetry.rs` diferencia navegador de Roku real, e `proxy.rs` encaminha `X-Forwarded-For`, `X-Real-IP` e `X-Client-IP`.
- **Validação**: `cargo test` (23/23), `bun build`, `./scripts/validate.sh` e `./scripts/build.sh` aprovados.

### 16.7 Heartbeat Painel Unificado, Categoria do Último Canal, Capas Filmes Recentes e IP Direto HTTPS

- **Causa raiz e correções**:
  1. **Dispositivos Online no Painel Unificado:** o Painel Unificado v2 exige chamadas a `POST /api/v2/heartbeat` (`mac`, `is_online`, `now_playing`, `client_ip`). Adicionado `send_heartbeat_async` em `Docker/src/services/painel_client.rs`, acionado por `telemetry.rs` (`report_device`) e `proxy.rs` (`stream_proxy`).
  2. **IP real no CDN Proxy:** quando o preview acessa URLs `https://`, `attachRealVideo` em `preview/app.js` reproduz diretamente no navegador (permitindo à Cloudflare enxergar o IP real do cliente em `cf-connecting-ip`), mantendo `/proxy/stream` (com `device_id`) para origens `http://` ou fallback.
  3. **Categoria do último canal:** `navigate("live")` em `preview/app.js` e `showPage("live")` em `components/MainScene.brs` agora selecionam automaticamente a categoria do último canal assistido (`S.lastChannel.category_id` / `m.lastChannelId`).
  4. **Capas em Filmes recentes:** `cardForVod` em `preview/app.js` passou a incluir `img: v.poster || v.cover || ""`.
- **Validação**: `cargo test` (23/23), `bun build`, `./scripts/validate.sh` e `./scripts/build.sh` aprovados; imagem `alaxricard/playmax-roku-api` buildada e publicada via `SRV01BR`.

### 16.8 Conexão Direta ao CDN Proxy (IP Real do Cliente em RokuOS, Preview e TVMSX)

- **Causa raiz**: `PlayerView.brs` (`buildSources`/`playSource`) e `preview/app.js` (`attachRealVideo`) envolviam todas as URLs `http://` no `/proxy/stream` do `SRV01BR`, fazendo a Cloudflare enxergar o IP `82.38.28.209` do servidor em vez do IP residencial do cliente.
- **Correção**:
  - `components/PlayerView.brs`: `buildSources` agora prioriza a URL direta (`raw`) para que a Roku TV conecte diretamente ao CDN Proxy (preservando o IP real do cliente e recebendo o `302` direto), mantendo `/proxy/stream` apenas como failover automático.
  - `preview/app.js`: `attachRealVideo` promove `http://` → `https://` na primeira tentativa direta (via Cloudflare) e só recorre a `/proxy/stream` em caso de falha.
  - `PlayMax_TVMSX/public/app/index.html`: `playStreamInElement` aplica a mesma conexão direta prioritária.
- **Validação**: `bun build` (`preview/app.js`), `./scripts/validate.sh` e `./scripts/build.sh` (`dist/PlayMax_Roku.zip`) aprovados.

### 16.9 Release 8.0.2 (26/12/2026) — Marca `Play Max - Roku`, `ricardtech-metrics` e Consolidação

- **Alterações**: padronização da marca **`Play Max - Roku`** (`"Play Max"` separado nos textos de UI/logs/UA/telemetria, preservando identificadores técnicos), inclusão do gráfico `ricardtech-metrics` (`playmax-roku.svg`) no `README.md`, atualização de versão para **`8.0.2` (`80002`)** em `VERSION`, `manifest`, `source/config.brs`, `preview/data.js`, `MainScene.xml`, `Docker/Cargo.toml` e Compose, além da consolidação do `CHANGELOG.md` e pacote `dist/PlayMax_Roku.zip`.
