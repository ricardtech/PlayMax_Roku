# Documentação Técnica Completa — Play Max Roku

> Versão **1.0.0** · Roku OS **9.4+** · BrightScript + SceneGraph · Backend **PlayMax_TVMSX**
> Atualizado em **25/12/2026**.

Este documento é autossuficiente e descreve integralmente o projeto: arquitetura, arquivos,
funções, contratos de API, persistência, fluxos de negócio, telemetria, debug de causa raiz,
testes executados, limitações e processo de publicação/versionamento. Nada do diretório
`PlayMax_TVMSX` foi alterado; correções de backend vivem isoladas em `backend_patch/`.

---

## 1. Visão geral e objetivos

O **Play Max Roku** é um canal nativo da Roku Channel Store (distribuição pública) que
conecta o aparelho ao backend existente **PlayMax_TVMSX** (`https://pmtv.top` por padrão),
reutilizando o Painel Unificado (`painel.ricardtv.top`) como fonte de autenticação,
assinatura, favoritos, progresso e telemetria.

Requisitos funcionais entregues:

- Paridade completa de telas: **Início, TV ao Vivo, Filmes, Séries, Esportes, Favoritos,
  Histórico/Continuar assistindo, Buscar, Configurações, Ativação e Player**.
- Tema visual Play Max v7: `#000000` (fundo), `#0c0c0c` (sidebar), `#212121` (cards),
  `#2a2a2a` (divisores), `#e5a00d` / `#c48800` (dourado), `#ffffff` / `#aaaaaa` (textos),
  `#55555` (perigo), `#4db8ff` (tráfego).
- MAC fixo derivado de `GetChannelClientId()`; exibido e enviado automaticamente.
- Agrupamento de canais por categoria + Jogos do Dia + Assistidos + Favoritos.
- Último canal marcado (`ATUAL ·`), movido ao topo e aberto com um OK.
- Gráficos em tempo real de qualidade do stream e tráfego para canal, filme e série.
- Favoritos e histórico/progresso por usuário + DNS via Painel Unificado.
- TV ao vivo sempre em HLS (`.m3u8`) via proxy; VOD em HLS ou MP4 com failover.
- Progresso salvo ao abrir (~1 s), a cada 15 s, ao pausar, ao buscar e ao sair.
- Telemetria Aptabase via backend com detecção do Roku e eventos de bloqueio/expirado.
- Funciona sem domínio próprio, apontando para `pmtv.top` ou com override de API.
- Preview web navegável para testes antes de hardware Roku.
- Versionamento `1.0.0` (`manifest`, `VERSION`, `CHANGELOG.md`) e releases triplas.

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
│   ├─ PlayerView.xml/.brs (Video + HUD + gráficos + progresso)                            │
│   └─ pollTimer (8 s: relógio + polling de ativação)                                      │
│                                                                                          │
│  source/: config, utils, device, api, theme                                              │
│  components/ApiTask.xml/.brs  (roUrlTransfer assíncrono + timeout + TLS)                 │
└───────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            │ HTTPS (JSON) + proxy de stream
                                            ▼
┌──────────────────────────── PlayMax_TVMSX (backend existente) ───────────────────────────┐
│ /api/app/bootstrap · catalogs live/vod/series/sports · epg · vod-info · series-info      │
│ /api/app/favorites (GET/POST/DELETE) · /api/app/progress (GET/POST)                      │
│ /api/telemetry/device · /api/telemetry/error · /proxy/stream · /api/traffic              │
│ device_detector → RokuOS/Smart TV (patch) · painel_client → Painel v2 (patch)            │
│ telemetry.rs → Aptabase (patch)                                                          │
└───────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            ▼
                            Painel Unificado (painel.ricardtv.top)
                            /api/v2/auth, favorites, progress, device activation
```

### Decisões arquiteturais

| Decisão | Justificativa |
| :--- | :--- |
| SceneGraph nativo em vez de WebView/HTML | Roku não reutiliza HTML/MSX/Android; SceneGraph oferece foco por controle remoto, `Video` nativo e desempenho em Roku OS 9.4. |
| Backend como cérebro | Autenticação, DNS, Xtream, cache, proxy e telemetria já existem no PlayMax_TVMSX; o canal apenas consome contratos. |
| Patch isolado de backend | Restrição do usuário: não alterar `PlayMax_TVMSX`; as mudanças estão em `backend_patch/` + `.patch`. |
| MAC sintético determinístico | Roku não expõe MAC real e `GetChannelClientId` é estável entre reinstalações; hash com bit locally-administered gera identificador válido e único. |
| Proxy de stream | Força HTTPS no cliente Roku, evita CORS/mixed content e permite failover/observabilidade no backend. |
| Gráficos com nós `Rectangle` | Não depende de `roScreen`/canvas 2D; funciona em Roku OS 9.4 com o nó `Video`. |
| Dados demo no preview | Permite testar UX e fluxos sem backend nem Roku físico; os contratos espelham o backend real. |

---

## 3. Estrutura de arquivos

```text
PlayMax_Roku/
├── manifest                         # Manifesto Roku
├── VERSION                          # 1.0.0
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
│   └── Logo_Com_Fundo.png           # 1344×736 RGB opaco (#09101a)
├── preview/
│   ├── index.html · styles.css · data.js · core.js · app.js
│   └── assets/ (logo.png, logo_square.png, channel_icon_focus_fhd.png)
├── backend_patch/
│   ├── README.md
│   ├── roku_backend.patch           # diff unificado aplicável com git apply
│   └── src/{services,routes}/...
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
| `major_version` / `minor_version` / `build_version` | `1` / `0` / `0` | `build_version` deve crescer a cada upload |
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

---

## 5. Módulos BrightScript (`source/`)

### 5.1 `source/main.brs`

- `Main(args)` → chama `showChannelSGScreen()`.
- `showChannelSGScreen()`: cria `roSGScreen`, `roMessagePort`, `CreateScene("MainScene")`,
  `screen.Show()`, `scene.setFocus(true)` e loop de mensagens até `IsScreenClosed()`.
  Eventos de controle são tratados pelo `onKeyEvent` do SceneGraph.

### 5.2 `source/config.brs`

- `PMConfig()` retorna a configuração central:
  - `appName="Play Max"`, `version="1.0.0"`, `build=0`
  - `apiBase="https://pmtv.top"` (sobrescrito por `registry.Read("api_base")` se existir)
  - `painelUrl="https://painel.ricardtv.top"`
  - `aptabaseApp="PlayMax_v7"`, `packageName="top.ricardtv.roku"`
  - `registrySection="PlayMaxRoku"`, `proxyPath="/proxy/stream"`

### 5.3 `source/utils.brs`

| Função | Responsabilidade |
| :--- | :--- |
| `PMIsAA(v)` / `PMIsArray(v)` | Checagem de tipo segura |
| `PMGetAA(obj, key, fallback)` | Acesso defensivo a campo de AA |
| `PMToStr(v)` | Conversão segura para String (inclui inteiros/float/boolean) |
| `PMInt(v, fallback)` / `PMFloat(v, fallback)` | Conversão numérica tolerante |
| `PMUrlEncode(s)` | Percent-encoding via `roUrlTransfer.Escape` |
| `PMBuildUrl(base, path, params)` | Monta URL com query string (ignora `invalid`) |
| `PMTwo(n)` / `PMNowLabel()` / `PMFormatTime(sec)` | Formatação de hora e duração (`H:MM:SS` / `MM:SS`) |
| `PMClamp(v, lo, hi)` | Limite numérico |
| `PMContains(h, n)` | Busca case-insensitive |
| `PMListHas(list, v)` / `PMListAddUnique(list, v)` | Utilitários de lista |
| `PMMakeContentNode()` | Cria `ContentNode` |
| `PMSetListItems(listNode, labels, ids)` | Popula `LabelList` com `ContentNode.title` |
| `PMMbpsFromStreamInfo(streamInfo, fallback)` | Extrai `measuredBitrate`/`streamBitrate` (fallback) e converte para kbps |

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
  e monta User-Agent `Roku/DVP-<osVersion> (PlayMax Roku 1.0.0)`.
- `PMDeviceSummary(device)`: texto `Modelo · RokuOS x.y.z · Tipo`.

**Persistência da identidade:** o MAC não depende de IP, SSID ou User-Agent; sobrevive a
troca de Wi-Fi, reboot e reinstalação do canal. Só muda em *factory reset* do Roku ou troca
de aparelho.

### 5.5 `source/api.brs`

- `PMApiHeaders(cfg, device)`: `Accept`, `Content-Type`, `User-Agent` Roku, `X-Client:
  PlayMax-Roku/1.0.0`, `X-Platform: Roku`, `X-Device-Type: Smart TV`, `X-Device-Id: <mac>`,
  `X-Device-Code: <mac>`.
- `PMQueueApi(owner, callback, request)`: cria nó `ApiTask`, anexa ao `owner`, registra
  `observeField("response", callback)` e inicia `control = "RUN"`.
- `PMApiGet` / `PMApiPost`: enfileiram `{method, url, headers, body, timeout:25000, context}`.
- `PMTelemetryProps(device, cfg, eventName, eventProps, profileId)`: monta o payload de
  telemetria (ver §8).
- `PMSendTelemetry(...)`: `POST /api/telemetry/device` com o payload JSON e retorno via
  callback.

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

**Árvore visual:** fundo preto, `Video` 1280×720, logo `pkg:/images/logo.png` 260×142
(`scaleToFit`), texto de carregamento, OSD superior (título, estado, pílula de qualidade,
indicador `● AO VIVO`) e HUD inferior (dois gráficos de 24 barras, métricas de bitrate,
buffer, underruns, formato, conexão, barra e tempo de progresso).

**Funções:**

| Função | Responsabilidade |
| :--- | :--- |
| `init()` | Localiza nós, observa `playItem` e timer de 1 s; cria barras dos gráficos |
| `buildChartBars(group, bars, color)` | Cria 24 `Rectangle` (largura 12, passo 15.5 px) |
| `onPlayItem()` | Reseta estado, lê config/device/profile, monta fontes, define `streamFormat` inicial (live ⇒ HLS), reseta gráficos, inicia timer, envia telemetria de play e chama `playSource(0)` |
| `buildSources(item)` | Deduplica `item.sources`; fallback `rawUrl` |
| `qualityToMbps(q)` | Mapeia 4K≈18.0, FHD≈9.5, HD≈4.8, SD≈1.9 Mbps (base para fallback de gráfico) |
| `proxyUrlFor(raw)` | URLs `http(s)` → `/proxy/stream?url=&title=&device_id=`; caminhos `/` → `apiBase + raw` |
| `playSource(idx)` | Define HLS (live ou URL `.m3u8`) ou MP4, cria `ContentNode` (`url`, `streamFormat`, `title`, `live`), executa `Video.control = "play"` |
| `onTick()` | Loop de 1 s: erros/failover, estado, buffer/underrun, leitura de `streamInfo`/`bufferingStatus`, gráficos, HUD, progresso e telemetria |
| `liveLabelTextFor(state)` | `AO VIVO`/`VOD` |
| `drawChart(group, bars, samples)` | Escala automática (máximo × 1.18), barras mínimas 2 px, alinhamento à direita |
| `handleFinished()` | Salva progresso 100%/completed e fecha ~1 s depois |
| `failPlayback(msg)` | Exibe erro, envia telemetria `playback_error` e fecha em 3 s |
| `closePlayer(reason)` | Salva progresso (VOD), para e limpa `Video`, define `exitReason` e `closed=true` |
| `progressKey()` | `vod:<id>` ou `ep:<series_id>:<season>:<episode_num>` |
| `mediaId()` | ID da mídia atual |
| `saveLocalProgress(pos, dur)` | Persiste mapa JSON em `roRegistrySection.progress` (máx. 24 entradas; `completed` se ≥92% ou dur−2) |
| `sendProgress(force, pos, dur, completed)` | `POST /api/app/progress?profile_id=...` (contrato do Painel) |
| `streamIdValue(v)` | Converte ID numérico para Integer; mantém string se não numérico |
| `sendPlayTelemetry()` | Eventos `play_channel`, `play_movie` ou `play_series` |
| `sendQualityTelemetry(...)` | Evento `player_quality` (bitrate, medido, buffer, playback, duração, underruns) |
| `sendErrorTelemetry(code, msg)` | Evento `playback_error` |
| `sendTelemetry(name, props)` | Delega para `PMSendTelemetry` |
| `onPlayerApiResponse(ev)` | Remove task; libera `m.saving` quando era progresso |
| `handleKey(key)` | OK/Play/Pause; ←/→ seek ±10 s (VOD); ↑/↓/Info alterna HUD; Back/Home fecha |
| `seekRelative(delta)` | Ajusta posição (VOD), salva progresso local e remoto |
| `saveProgress(force, reason)` | Salva posição ao pausar/sair |

**Regras do player:**

- **TV ao vivo** sempre usa `streamFormat="hls"` (`.m3u8`) via proxy.
- **VOD** usa HLS se a URL contém `.m3u8`; caso contrário MP4. Backups e variantes de canal
  são tentados em sequência (`playSource(idx+1)`) quando `Video.errorCode <> 0` ou estado
  `error`; telemetria de erro é enviada a cada tentativa.
- **Gráfico de qualidade:** `streamInfo.streamBitrate` (declarado); fallback base por
  qualidade. **Gráfico de tráfego:** `streamInfo.measuredBitrate`; fallback declarado.
- **Underruns:** incrementa quando o estado entra em `buffering`; envia `buffer_stall`.
- **Resume:** ao entrar em `playing`, se VOD e `startPos > 2`, define `Video.seek`.
- **Progresso:** primeira gravação no primeiro tick em `playing` (~1 s); depois a cada 15 s;
  também ao pausar, buscar, encerrar e sair. Episódios enviam `stream_id = series_id`,
  `series_id`, `stream_type="series"`, `season_num`, `episode_num`.
- **Fallback defensivo:** campos de `streamInfo`/`bufferingStatus` ausentes em Roku OS 9.4
  usam valores base; `videoFormat` só é exibido se disponível.

### 6.3 `MainScene` (`components/MainScene.xml` / `.brs`)

**Camadas:** sidebar (230 px), topbar (56 px), `homeGroup`, `catalogGroup` (`catList`,
`itemList`, `posterGrid` oculto, `detailLabel`), `activationGroup`, `searchGroup`
(`TextEditBox` + resultados), `settingsGroup`, `playerView`, `pollTimer` (8 s).

**Estado principal (`m`):** `cfg`, `identity`, `device`, `profileId`, `authenticated`,
`activationPending`, `bootstrap`, `page`, `focusArea`, categorias/seleções (`liveCat`,
`vodCat`, `seriesCat`), listas (`channels`, `vodCats/vods`, `seriesCats/series`, `games`),
`favorites`, `progressMap`, `epgCache`, `lastChannelId`, `watchedLive`, `telemetrySent`,
`sources`/listas de página, `searchQuery`, `seriesDetail/seriesEpisodes/seriesView`.

**Ciclo de vida e rede:**

| Função | Responsabilidade |
| :--- | :--- |
| `init()` | Carrega config/identidade/device, monta sidebar, registra observadores, lê registry, inicia `requestBootstrap()` |
| `loadLocalState()` / `reloadLocalProgress()` | Lê `last_channel`, `watched_live`, `progress` do registry |
| `progressEntry/Percent` | Acesso e percentual do progresso local |
| `rememberChannel(id)` | Atualiza último canal e lista de 20 assistidos no registry |
| `updateClock()` / `onPoll()` | Relógio; a cada 8 s repete bootstrap enquanto ativação pendente |
| `requestBootstrap()` | `GET /api/app/bootstrap?device_id=<mac>` (ignora concorrência com `bootLoading`) |
| `onBootstrapResponse(ev)` | Trata erro de rede (`showOfflineState`) ou chama `handleBootstrap` |
| `handleBootstrap(data)` | Se autenticado: popula catálogos, pede catálogos lazy ausentes, favoritos e progresso, envia `app_open` e abre Home na primeira autenticação; se não: exibe ativação |
| `showActivation(act, account, data)` | Renderiza MAC, `device_key/device_code`, status, passos, QR, renovação, WhatsApp; envia `device_blocked`/`device_expired` uma vez por sessão |
| `showOfflineState(msg)` | Tela de ativação com aviso de conexão e MAC |
| `mergeCategoryList/mergeCatalogList` | Normalização defensiva de arrays |
| `requestLiveCatalog/Vod/Series` | `GET /api/app/catalog/live|vod|series` (bootstrap parcial) |
| `onLive/Vod/SeriesCatalogResponse` | Atualiza catálogos e re-renderiza página relevante |
| `requestFavorites()` / `onFavoritesResponse` / `applyFavorites` | `GET /api/app/favorites?profile_id=` → mapa normalizado (`live:`, `vod:`/`movie:`, `series:`) |
| `requestProgress()` / `onProgressResponse` / `mergeServerProgress` | Merge defensivo do progresso remoto (ms→s quando >86400; séries por episódio) |
| `addFavoriteKey/isFav/isFavLive/isFavVod/isFavSeries` | Consulta de favoritos (live considera variantes) |

**Navegação e foco:**

- `sidebarPages()`: ordem `home, live, vod, series, sports, favorites, history, search,
  settings`.
- `showPage(page, focusMainFlag)`: bloqueia páginas de catálogo quando não autenticado
  (exceto `settings`), ajusta visibilidade dos grupos, título, renderiza dados e foca.
- `renderCurrentPage()` / `renderPageData()`: re-render sem roubar foco quando necessário.
- `restoreFocus()`, `focusSidebar()`, `focusCat()`, `focusMain()`: gerenciam os três níveis
  (sidebar ↔ categorias ↔ lista principal).
- `onSidebarSelected`, `selectSidebar(page)`, `onCatSelected`.

**Renderizadores:**

| Página | Função | Conteúdo |
| :--- | :--- | :--- |
| Início | `renderHome` | Último canal, até 6 filmes em andamento, atalhos (TV, Filmes, Séries, Esportes, Favoritos, Histórico, Config) e detalhe com MAC |
| TV ao Vivo | `renderLive` | Categorias: Todos, Jogos do Dia, Assistidos, Favoritos + `live_categories`; ordena último canal primeiro; rótulo `ATUAL ·`, qualidade, `FAV`; EPG sob demanda |
| Filmes | `renderVod` | Todos/Favoritos + `vod_categories`; título, ano, qualidade, `%`, `FAV`; sinopse |
| Séries | `renderSeries` + `renderEpisodes` | Lista de séries por categoria; OK carrega `series-info` e mostra episódios (`T<season>E<num>`, duração, progresso) |
| Esportes | `renderSports` | Jogos do Dia (`time1 x time2`, competição, horário, placar); OK busca canal pelo nome do time |
| Favoritos | `renderFavorites` | Canais, filmes e séries favoritos combinados |
| Histórico | `renderHistory` | Último canal + filmes/episódios/séries com progresso local (Merge remoto) |
| Buscar | `renderSearch` / `renderSearchResults` | `TextEditBox` filtra canais, filmes e séries (até 40 resultados) |
| Configurações | `renderSettings` | MAC, ChannelClientId, modelo, RokuOS, tela, locale, conexão, IP, gateway, UA, API, painel, versão, backend, Aptabase, contadores e 4 ações |

**Detalhes e abertura:**

- `onItemFocused`: atualiza detalhe conforme página/índice.
- `showChannelDetail` + `epgText` + `onEpgResponse`: sinopse, variantes, backups, favorito e
  EPG (`/api/app/epg?id=&device_id=`, cache em memória por sessão).
- `showVodDetail`, `showSeriesDetail`, `seriesInfoText`, `showEpisodeDetail`,
  `showSportDetail`, `showHistoryDetail`.
- `openChannel`/`buildLiveItem`: monta `sources` com primária + backups + todas as variantes,
  registra último canal, chama `launchPlayer`.
- `openVod`: fontes `stream_url` + backups; `startPos` do progresso local não concluído.
- `openSeries` → `onSeriesInfoResponse` (`series_open`): carrega `detail`, entra em
  `seriesView="episodes"`; (`history_episode`): localiza temporada/episódio e reproduz.
- `openEpisode`: item `type="episode"` com `series_id`, `season`, `episode_num`,
  `series_title`; título combinado.
- `openSport`, `openHistoryEntry`, `openEntry`, `onHomeSelected`, `onSearchSelected`.
- `onSettingsSelected`: recarrega tudo, envia telemetria de diagnóstico
  (`speedtest_completed`), limpa histórico local (`progress`, `watched_live`) ou repete
  ativação.
- `launchPlayer(item)` / `onPlayerClosed`: abre `PlayerView` (config + playItem) focando a
  Scene; ao fechar recarrega registry, página, favoritos e foco.

**Favoritos:**

- `toggleFavoriteForCurrent()` cobre TV, Filmes, Séries (inclusive tela de episódios),
  Favoritos e Buscar (tecla `*`/`info`/`options`).
- `toggleFavorite(streamType, streamId, makeFav)`: atualização otimista do mapa e
  `POST /api/app/favorites?profile_id=` com `{profile_id, stream_id, stream_type,
  is_favorite}`; `stream_id` vira número quando puramente numérico.
- `onFavoriteToggleResponse`: remove task e informa falha/sucesso em `catSub`.

**Teclado (`onKeyEvent`):**

- Com player visível: encaminha `back/home/ok/play/pause/left/right/rewind/fastforward/up/
  down/info` para `PlayerView.handleKey` via `callFunc`.
- Back: em episódios volta à lista de séries; em foco interno volta à sidebar; na sidebar
  volta à Home; na Home retorna `false` (sai do canal).
- ←/→: alterna sidebar ↔ categorias ↔ lista principal.
- `info`/`options`/`*`: favorita/desfavorita o item focado.

**Telemetria:** `sendTelemetry` incrementa contador e usa `PMSendTelemetry`; callback
`onTelemetryResponse` remove a task.

---

## 7. Contratos de API consumidos

Base: `cfg.apiBase` (`https://pmtv.top`). Todas as chamadas levam `device_id=<mac>` (query
ou body) e headers `X-Device-Id`, `X-Device-Type: Smart TV`, UA Roku.

| Método | Rota | Uso no canal | Resposta esperada |
| :--- | :--- | :--- | :--- |
| GET | `/api/app/bootstrap?device_id=` | Abertura e polling de ativação (8 s) | `{ mac, base_url, painel_url, version, authenticated, partial, account{authenticated,username,status,expires_at}, activation{status,is_pending,blocked,expired,error,device_key,qr_code_url,renewal_link,support_whatsapp,package_name}, live_categories, channels, vod_categories, vods, series_categories, series, games }` |
| GET | `/api/app/catalog/live?device_id=` | Carga lazy de TV ao Vivo | `{ live_categories:[{id,name}], channels:[ChannelItem] }` |
| GET | `/api/app/catalog/vod?device_id=` | Carga lazy de Filmes | `{ vod_categories, vods:[VodItem] }` |
| GET | `/api/app/catalog/series?device_id=` | Carga lazy de Séries | `{ series_categories, series:[SeriesItem] }` |
| GET | `/api/app/catalog/sports` | Jogos do Dia | `{ games:[ApiFutJogo] }` (canal usa `games` do bootstrap) |
| GET | `/api/app/epg?id=&device_id=` | EPG curto do canal focado | `{ items:[{title,description,start_time,end_time}] }` |
| GET | `/api/app/vod-info?id=&device_id=` | Detalhes de filme (disponível no backend) | `{ detail: ... }` |
| GET | `/api/app/series-info?id=&device_id=` | Temporadas e episódios | `{ detail:{id,title,cover,backdrop,plot,genre,rating,seasons,episodes:[{id,season,episode_num,title,duration,thumb,stream_url,backup_urls}]} }` |
| GET | `/api/app/favorites?profile_id=` | Sincronizar favoritos | `{ items, movie, series, live }` |
| POST | `/api/app/favorites?profile_id=` | Adicionar/remover favorito | body `{ profile_id, stream_id, stream_type:"live"|"movie"|"series", is_favorite }` |
| GET | `/api/app/progress?profile_id=` | Sincronizar histórico remoto | `{ items:[{stream_type, stream_id, series_id, season_num, episode_num, current_time, duration, completed}] }` (ou mapa) |
| POST | `/api/app/progress?profile_id=` | Salvar progresso | body `{ profile_id, stream_id, series_id, stream_type:"movie"|"series"|"live", season_num, episode_num, current_time, duration, completed, device:"Play Max Roku" }` |
| POST | `/api/telemetry/device` | Telemetria Aptabase | Payload em §8 |
| GET | `/proxy/stream?url=&title=&device_id=` | Streaming HTTPS com failover | Stream HLS/MP4 |

**Estruturas do backend (`xtream.rs`):**

- `ChannelItem { id, name, category_id, logo, quality, primary_url, backup_urls, variants:
  [{quality, primary_url, backup_urls}] }`
- `VodItem { id, title, category_id, poster, backdrop, quality, stream_url, backup_urls,
  added_ts, year, plot }`
- `SeriesItem { id, title, category_id, cover, quality, added_ts, plot }`
- `EpisodeItem { id, season, episode_num, title, duration, thumb, stream_url,
  backup_urls }`
- `SeriesDetail { id, title, cover, backdrop, plot, genre, rating, seasons, episodes }`
- `EpgProgramItem { title, description, start_time, end_time }`
- `ApiFutJogo { canais[], competicao, horario, placar_time1, placar_time2, status, time1,
  time2, img_competicao_url }`

**Categorias pseudo do canal (TV ao Vivo):** `all` (Todos), `jogos` (canais cujo nome contém
`time1`/`time2` dos jogos de hoje), `watched` (20 últimos canais assistidos), `favorites`
(favoritos `live`).

**Regras de seleção em listas:** o último canal é sempre o primeiro em `all` (e marcado com
`ATUAL ·`); o índice 0 é pré-focado, permitindo abrir com um OK. Em episódios, o progresso
é por `ep:<series_id>:<season>:<episode_num>`. Favoritos são atualizados de forma otimista
e reconciliados no próximo GET.

---

## 8. Telemetria Aptabase

- **Fluxo:** app → `POST {apiBase}/api/telemetry/device` → `telemetry.rs` → Aptabase.
- **Identificação do app:** `app_id="playmax-roku"`, `app_version="1.0.0"`, `platform="Roku"`,
  `device_id=<MAC>`, `username=<profile_id>`.
- **Detecção do aparelho:** `device_model`, `device_brand="Roku"`, `os_name="RokuOS"`,
  `os_version`, `device_type="Smart TV"`, `locale`, `country`, `connection_type`
  (`tipo · ssid`), `user_agent="Roku/DVP-..."`, e `extra` com tela, bitrate formatado,
  underruns, SSID, IP, versão do app, modelo, sistema e pacote (`top.ricardtv.roku`).
- **Campos de mídia/player:** `event`, `media_type`, `media_id`, `media_title`,
  `current_channel`, `category`, `series_name`, `episode_name`, `stream_format`,
  `player_state`, `bitrate_kbps`, `measured_bitrate_kbps`, `buffer_ms`, `playback_ms`,
  `duration_ms`, `error_code`, `error_message`, `device_key`, `current_channel`.

| Evento | Quando |
| :--- | :--- |
| `app_open` | Primeira autenticação bem-sucedida na sessão |
| `play_channel` / `play_movie` / `play_series` | Ao iniciar o player |
| `player_quality` | A cada 15 s em reprodução |
| `buffer_stall` | Entrada em estado `buffering` |
| `playback_error` | Erro do `Video` ou falha de todas as fontes |
| `device_blocked` / `device_expired` | Tela de ativação com bloqueio/expiração (1× por sessão) |
| `speedtest_completed` | Diagnóstico manual em Configurações |
| `login_error`, `profile_select`, `traffic` | Mapeados no backend para uso futuro |

**Backend (`backend_patch/src/routes/telemetry.rs`):** `DeviceTelemetryPayload` recebe
todos os campos acima; `map_event_name` normaliza nomes; `report_device` detecta Roku,
define labels `PlayMax Roku`/`top.ricardtv.roku`, adiciona props extras e envia ao
Aptabase. Eventos de bloqueio/expirado também são persistidos para diagnóstico do Gestor
de Clientes.

---

## 9. Persistência local (`roRegistrySection("PlayMaxRoku")`)

| Chave | Conteúdo | Gravada por |
| :--- | :--- | :--- |
| `client_id` | `ChannelClientId` (ou fallback seed) | `device.brs` |
| `mac` | MAC determinístico `XX:XX:XX:XX:XX:XX` | `device.brs` |
| `fallback_seed` | UUID apenas se `ChannelClientId` vier vazio | `device.brs` |
| `last_channel` | ID do último canal aberto | `MainScene.rememberChannel` |
| `watched_live` | JSON array até 20 IDs de canais assistidos | `MainScene.rememberChannel` |
| `progress` | JSON `{ "<key>": { time, duration, completed } }` (até 24 chaves) | `PlayerView.saveLocalProgress` |
| `api_base` | Override opcional da URL da API | Externo / diagnóstico |

O progresso remoto também é salvo no Painel Unificado (`/api/app/progress`). O histórico
local é complementar (resiliência offline); o GET remoto é mesclado por `mergeServerProgress`.

---

## 10. Preview web navegável (`preview/`)

- **Stack:** HTML5 + CSS + JavaScript puro (sem dependências/build), tema Play Max v7,
  remote simulado com D-pad/OK/Back/Play/Pause, foco espelhando a TV.
- **Arquivos:** `index.html` (shell TV, sidebar, overlay de ativação, player/HUD, remote),
  `styles.css` (tema, responsivo, logo do player sem distorção), `data.js`
  (`window.PM_CONFIG` e `window.PM_DATA` com canais, VODs, séries, episódios, EPG, jogos,
  contas demo), `core.js` (estado, persistência, identidade MAC demo, favoritos,
  progresso, telemetria, helpers), `app.js` (telas, foco, player simulado com gráficos em
  canvas, ativação, modais, player tick de 1 s).
- **Fluxos cobertos:** ativação (código, QR simulado, atalho "Simular liberação"),
  Home, TV ao Vivo com categorias/último canal/EPG, Filmes com detalhes e progresso,
  Séries com temporadas/episódios, Esportes, Favoritos, Histórico, Buscar, Configurações,
  Player com HUD/gráficos/seek/pausa/rotação de qualidade e failover simulado.
- **Persistência demo:** `localStorage` (`pm_*`), incluindo progresso por `vod:`/`ep:`.
- **Validação:** carregado via `file://` no navegador durante o desenvolvimento, sem erros
  de console; fluxo ativação → Home → TV ao Vivo → Player validado e progresso de
  `vod:5001` salvo após ~1 s. Publicado em GitHub Pages.
- **Segurança:** não contém tokens nem credenciais; dados são fictícios.

---

## 11. Patch de backend (`backend_patch/`)

### 11.1 Causa raiz do bloqueio Roku

Teste real com UA `Roku/DVP-11.0` contra `https://pmtv.top/api/app/bootstrap`:

1. Backend atual enviava `device_type: "Desktop / Browser"` ao Painel (detector sem regra
   Roku). O Painel respondia `blocked: true`, `status: "blocked_bot"`,
   `reason: "desktop_browser_crawler"`.
2. Forçando `device_type: "Smart TV"`, o Painel respondia `200` com
   `authenticated: false`, `is_pending: true`, `app_id: "playmax"`,
   `app_name: "Play Max"`, `package_name: "com.ricardtech.playmax"`, `device_code`,
   `device_key: "508477"`, `qr_code_url`, `renewal_link` e
   `support_whatsapp: "558197061943"`.
3. O bootstrap atual não expunha `activation`, impedindo a tela de ativação nativa.

### 11.2 Alterações por arquivo

| Arquivo | Alteração |
| :--- | :--- |
| `src/services/device_detector.rs` | Bloco 8 (antes de navegadores desktop): UA Roku / `plat_lower` `roku`/`rokuos` → `brand="Roku"`, `os_family="RokuOS"`, `device_type="Smart TV"`, `browser_engine="BrightScript"`, `model_hint="Roku DVP-<versão>"`; testes `detects_roku_tv` e `detects_roku_os_94_legacy_ua`. |
| `src/services/painel_client.rs` | `PainelAuthSession` ganhou `is_pending`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`; parse e fallback atualizados (campos desconhecidos não quebram). |
| `src/routes/msx.rs` | Bootstrap não autenticado inclui objeto `activation` com status, flags, device_code/key, QR, renovação, WhatsApp e package; teste `is_automated_bot` cobre UA Roku (não é bot). |
| `src/routes/telemetry.rs` | Payload ampliado; `map_event_name` inclui eventos do Roku; `report_device` detecta Roku, usa labels `PlayMax Roku`/`top.ricardtv.roku`, injeta props extras e envia ao Aptabase. |

### 11.3 Aplicação

```bash
cd /caminho/PlayMax_TVMSX
git apply --check /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
git apply /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
cargo test && cargo check
# recompilar/publicar o backend
```

O patch unificado tem 420 linhas e foi validado com `git apply --check` sem alterar
`PlayMax_TVMSX` (que permanece limpo). A verificação de compilação foi feita em cópia
temporária em `/tmp/opencode/tvmsx_check` (resultado em §13).

---

## 12. Cloudflare e infraestrutura

- Zonas auditadas: `cdnproxy.top`, `pmtv.top`, `ricardtech.top`, `ricardtv.top`,
  `ricpro.top` (conta `3834f7127444399d300cfd0504a99ad8`).
- **Anti-bot:** o Cloudflare não bloqueou o User-Agent Roku nos testes HTTP; a causa do
  bloqueio era o `device_type` enviado pelo backend ao Painel (ver §11.1).
- **Comportamento esperado:** Cloudflare bloqueia fora de BR/PT e ASNs de datacenter; os
  testes foram executados a partir do ambiente local do usuário.
- **Deploy do preview:** tentativa de Cloudflare Pages retornou erro de autenticação
  (`10000`, token sem permissão `Pages`). Alternativa adotada: **GitHub Pages** no
  repositório público `ricardtech/PlayMax_Roku` → `/preview/`.
- **Segredos:** nenhum token é armazenado no repositório; tokens de Cloudflare/release
  permanecem apenas nas configurações locais protegidas do usuário.

---

## 13. Testes e validações executadas

| # | Teste | Comando / método | Resultado |
| :--- | :--- | :--- | :--- |
| 1 | Validação BrightScript/SceneGraph/XML (versão atual) | `bunx --bun brighterscript --create-package false` | **Sem erros** |
| 2 | Build do pacote | `./scripts/build.sh` | **OK** — `dist/PlayMax_Roku.zip`, 24 arquivos, ~2,8 MB (inclui `source/bslib.brs` gerado pelo BrighterScript) |
| 3 | Integridade das artes | `identify -format '%wx%h %[channels] opaque=%[opaque]' images/*.png` | Ícones 540×405/290×218/459×259/246×140 **opacos**; `Logo_Com_Fundo.png` 1344×736 opaco; splash 1920×1080/1280×720/720×480 **RGBA transparente**; logos RGBA |
| 4 | Patch de backend | `git apply --check backend_patch/roku_backend.patch` em `PlayMax_TVMSX` | **Aplica limpo**; `git status` do TVMSX vazio |
| 5 | Compilação e testes do backend patchado | `cargo check` e `cargo test --bins` em cópia `/tmp/opencode/tvmsx_check` (4 arquivos do patch aplicados) | **OK** — `cargo check` concluído em 3m05s; `cargo test --bins` em 4m47s com **14 passed; 0 failed**, incluindo `detects_roku_tv` e `detects_roku_os_94_legacy_ua` |
| 6 | HTTP com UA Roku + `device_type` | `curl` em `https://pmtv.top/api/app/bootstrap` | Retorno 200 com ativação pendente quando `device_type=Smart TV`; bloqueio bot com `Desktop / Browser` |
| 7 | Preview web | Navegador em `preview/index.html` | Sem erros de console; ativação → Home → TV ao Vivo → Player OK; progresso `vod:5001` salvo (~1 s) |
| 8 | Preview após correção de CSS | Revisão visual/estrutural | Logo do player em proporção original (`height:74px;width:auto`) |
| 9 | Roku físico/emulador | — | **Não executado** (sem aparelho) |
| 10 | Publicação Channel Store | — | **Pendente** de conta Roku Developer, screenshots e revisão Roku |

> **Nota sobre o teste #5:** o `cargo check` e o `cargo test --bins` foram executados em
> cópia temporária isolada (`/tmp/opencode/tvmsx_check`) com os quatro arquivos do patch
> aplicados. Resultado: `cargo check` OK em 3m05s; `cargo test --bins` OK em 4m47s com
> **14 testes aprovados, 0 falhas** (`routes::msx`, `routes::proxy`, `services::apifut`,
> `services::device_detector` incluindo `detects_roku_tv`/`detects_roku_os_94_legacy_ua`,
> `services::mac`, `services::quality`, `services::xtream`). O pacote é binário, por isso
> `cargo test --lib` não se aplica. O diretório original `PlayMax_TVMSX` permaneceu sem
> alterações (`git status --short` vazio).

### Limitações conhecidas

- Sem Roku físico/emulador não é possível validar reprodução real, codecs, desempenho de
  memória em modelos antigos e comportamento do `Video` em Roku OS 9.4 real.
- O preview usa dados demo e player simulado (canvas), não um stream real.
- A ativação real depende do patch de backend aplicado e do Painel Unificado liberar o MAC.
- Ferramentas de QA (SonarQube/CodeRabbit) não foram executadas nesta entrega; a validação
  estática foi feita com BrighterScript e revisão manual.

---

## 14. Publicação na Roku Channel Store

### 14.1 Preparação

1. Conta em https://developer.roku.com (Developer Dashboard).
2. `./scripts/build.sh` gera `dist/PlayMax_Roku.zip` com `manifest` 1.0.0.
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

- `manifest` (`1.0.0`, build 0), `VERSION` (`1.0.0`) e `CHANGELOG.md` são a fonte de
  versão. A cada release:
  1. Atualizar `CHANGELOG.md` (Keep a Changelog + `### 📊 Métricas de Código`).
  2. Atualizar `README.md` (badges/versão) e `manifest`.
  3. Gerar zip (`scripts/build.sh`).
  4. Garantir as três URLs de push no `origin`:
     - GitHub: `https://github.com/ricardtech/PlayMax_Roku.git`
     - GitLab: `https://gitlab.com/ricard-tech/PlayMax_Roku.git`
     - Forgejo: `https://git.ricardtech.top/RicardTech/PlayMax_Roku.git`
  5. Executar `ricard-release.sh` para commit em PT-BR, triplo-push, tag e releases nos três
     provedores (anexando `PlayMax_Roku.zip`).
- O script oficial cria repositórios ausentes automaticamente e nunca deve ter tokens
  copiados para o repositório.
- Métricas de código da versão 1.0.0: **4832 linhas** em **20 arquivos-fonte**
  (3048 `.brs` · 125 `.xml` · 1294 `.js` · 186 `.css` · 147 `.html` · 24 `.sh` · 8 `.json`).

---

## 16. Inventário de alterações desta entrega

| Arquivo | Ação | Detalhe |
| :--- | :--- | :--- |
| `manifest` | Criado | Metadados Roku, ícones, splash, `ui_resolutions=hd`, `rsg_version=1.2` |
| `source/main.brs`, `config.brs`, `utils.brs`, `device.brs`, `api.brs`, `theme.brs` | Criados | Núcleo BrightScript |
| `components/ApiTask.xml/.brs` | Criados | Task HTTP assíncrona com TLS/timeout |
| `components/MainScene.xml/.brs` | Criados | Cenas, navegação, catálogos, ativação, favoritos, busca, settings |
| `components/PlayerView.xml/.brs` | Criados | Player, HUD, gráficos, failover, progresso, telemetria |
| `backend_patch/src/**` + `README.md` + `roku_backend.patch` | Criados | Correções isoladas de backend (detecção Roku, `activation`, telemetria) |
| `preview/**` | Criados/ajustados | Preview navegável; CSS do logo corrigido; assets atualizados |
| `images/**` | Regerados | Ícones opacos, splash transparente, logo/quadrado |
| `scripts/validate.sh`, `scripts/build.sh` | Criados | Validação e build do zip |
| `VERSION`, `CHANGELOG.md`, `README.md`, `DOCUMENTACAO_COMPLETA.md` | Criados/atualizados | Versionamento e documentação |
| `bsconfig.json`, `.gitignore` | Criados | Toolchain e higiene Git |
| `PlayMax_TVMSX` | **Não alterado** | Patch apenas em `backend_patch/` |
