# Documentação Técnica Completa — Play Max Roku

> Versão **1.1.0** · Roku OS **9.4+** · BrightScript + SceneGraph · Backend **PlayMax_TVMSX**
> Atualizado em **25/12/2026**.

Este documento é autossuficiente e descreve integralmente o projeto: arquitetura, arquivos,
funções, contratos de API, persistência, fluxos de negócio, telemetria, debug de causa raiz,
testes executados, limitações e processo de publicação/versionamento. Nada do diretório
`PlayMax_TVMSX` foi alterado; correções de backend vivem isoladas em `backend_patch/`.

---

## 1. Visão geral e objetivos

O **Play Max Roku** é um canal nativo da Roku Channel Store (distribuição pública) que
conecta o aparelho ao backend existente **PlayMax_TVMSX** (`https://pmtv.top` por padrão)
para catálogos, EPG, proxy de mídia e telemetria, e fala diretamente com o **Painel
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
- Controles reais no player: Pausar/Iniciar primeiro, ±10 s, Temporadas/Episódios, Áudio,
  Legenda e Voltar por último.
- Experiência de cliente final limpa (sem endpoints, telemetria, proxy, backend, logs,
  versões técnicas, status de sync ou código de dispositivo em nenhuma tela).
- Ativação limpa com MAC e orientação de foto do MAC via WhatsApp (sem número, QR ou código).
- Datas em padrão brasileiro `DD/MM/AAAA`; usuário real da credencial sem `@`.
- Favoritos e histórico/progresso por usuário diretamente no Painel Unificado v2.
- TV ao vivo sempre em HLS (`.m3u8`) via proxy; VOD em HLS ou MP4 com failover.
- Progresso salvo ao abrir (~1 s), a cada 15 s, ao pausar, ao buscar e ao sair.
- Telemetria Aptabase via backend com detecção do Roku, eventos PT-BR capitalizados e
  diagnóstico de bloqueio CDN/Cloudflare em PT-BR.
- DoH/DNS Anti-Bloqueio no backend (Cloudflare padrão, Google, OpenDNS, provedor; IPv6→IPv4).
- Funciona sem domínio próprio, com overrides `api_base` (Painel v2) e `backend_base`.
- Preview web navegável para testes antes de hardware Roku.
- Versionamento `1.1.0` (`manifest`, `VERSION`, `CHANGELOG.md`) e releases triplas.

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
┌──────────────────────────── PlayMax_TVMSX (backend existente) ───────────────────────────┐
│ /api/app/bootstrap · catalogs live/vod/series/sports · epg · vod-info · series-info      │
│ /api/telemetry/device · /api/telemetry/error · /proxy/stream · /api/traffic              │
│ /api/dns/resolve (DoH) · reqwest com DohResolver (perfis 0..3)                           │
│ device_detector → RokuOS/Smart TV (patch) · painel_client → Painel v2 (patch)            │
│ telemetry.rs → Aptabase (patch)                                                          │
└───────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            ▼
                            Painel Unificado v2 (painel.ricardtv.top/api/v2)
                            version · auth · favorites · progress
```

### Decisões arquiteturais

| Decisão | Justificativa |
| :--- | :--- |
| SceneGraph nativo em vez de WebView/HTML | Roku não reutiliza HTML/MSX/Android; SceneGraph oferece foco por controle remoto, `Video` nativo e desempenho em Roku OS 9.4. |
| Backend como cérebro | Autenticação, DNS, Xtream, cache, proxy e telemetria já existem no PlayMax_TVMSX; o canal apenas consome contratos. |
| Patch isolado de backend | Restrição do usuário: não alterar `PlayMax_TVMSX`; as mudanças estão em `backend_patch/` + `.patch`. |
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
├── VERSION                          # 1.1.0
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
| `major_version` / `minor_version` / `build_version` | `1` / `1` / `0` | `build_version` deve crescer a cada upload |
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
  - `appName="Play Max"`, `version="1.1.0"`, `build=1`
  - `apiBase="https://painel.ricardtv.top/api/v2"` (sobrescrito por `registry.Read("api_base")`)
  - `painelUrl="https://painel.ricardtv.top"`
  - `backendBase="https://pmtv.top"` (sobrescrito por `registry.Read("backend_base")`)
  - `packageName="top.ricardtv.roku"`, `registrySection="PlayMaxRoku"`, `proxyPath="/proxy/stream"`
  - `aptabaseApp` foi removido do app (chave/telemetria ficam no backend).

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
| `PMFormatDateBR(v)` | Converte ISO `yyyy-mm-dd` (ou prefixo) para `dd/mm/aaaa`; vazio/`--` retornam `""` |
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
  e monta User-Agent `Roku/DVP-<osVersion> (PlayMax Roku 1.1.0)`.
- `PMDeviceSummary(device)`: texto `Modelo · RokuOS x.y.z · Tipo`.

**Persistência da identidade:** o MAC não depende de IP, SSID ou User-Agent; sobrevive a
troca de Wi-Fi, reboot e reinstalação do canal. Só muda em *factory reset* do Roku ou troca
de aparelho.

### 5.5 `source/api.brs`

- `PMApiHeaders(cfg, device)`: `Accept`, `Content-Type`, `User-Agent` Roku, `X-Client:
  PlayMax-Roku/1.1.0`, `X-Platform: Roku`, `X-Device-Type: Smart TV`, `X-Device-Id: <mac>`,
  `X-Device-Code: <mac>`.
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
  telemetria (ver §8).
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

**Árvore visual 1.1.0:** fundo preto; `Video` 1280×720; logo `pkg:/images/logo.png` 260×142;
`loadingText`; OSD com:
- `topBar`: título (`videoTitle`), estado (`videoState`), pílula `● AO VIVO` (`liveLabel`)
  e **HUD compacto** `miniHud` (`qNow` = `FHD`/`HD`/`SD`; `tNow` = ex. `9.9 Mbps`);
- `bottomBar`: tempo (`progressLabel`), dica contextual (`hintLabel`), barra de progresso
  (`progressFill`) e 7 botões `ctrl0..ctrl6` na ordem **Pausar/Iniciar, ⏪ 10s, ⏩ 10s,
  Temporadas/Episódios, Áudio, Legenda, ↩ Voltar**;
- `episodesPanel`: drawer modal com `episodesTitle` (`Temporadas e episódios · X de Y`),
  `episodesHint` e `episodesText` com 8 episódios visíveis e marcador `▶`;
- `tickTimer` 1 s.

**Funções:**

| Função | Responsabilidade |
| :--- | :--- |
| `init()` | Localiza nós (incluindo `ctrl*`, `ctrlBg*`, `ctrlLbl*`), observa `playItem`/`tickTimer`, estado inicial (HUD visível, foco no controle 0) |
| `onPlayItem()` | Lê config/device/profile, monta fontes, define `streamFormat` (live⇒HLS; VOD `.m3u8`⇒HLS senão MP4), zera contadores, atualiza título/HUD, inicia timer, envia telemetria de play/progresso inicial e chama `playSource(0)` |
| `buildSources(item)` | Deduplica `item.sources`; fallback `rawUrl` |
| `qualityToMbps(q)` | 4K≈18.0, FHD≈9.5, HD≈4.8, SD≈1.9 Mbps (fallback do tráfego) |
| `qualityShort(q)` | Normaliza rótulo para `FHD`/`HD`/`SD` |
| `proxyUrlFor(raw)` | URLs `http(s)` → `{backendBase}/proxy/stream?url=&title=&device_id=`; caminhos `/` → `backendBase + raw` |
| `playSource(idx)` | Define HLS (live ou `.m3u8`) ou MP4, cria `ContentNode` e executa `Video.control = "play"` |
| `onTick()` | Loop 1 s: erros/failover, estado, buffer/underrun, `streamInfo`/`bufferingStatus` → HUD compacto, barra/tempo, progresso (~1 s, 15 s) e telemetria de qualidade (15 s) |
| `formatMbps(v)` | Formata `X.X Mbps` |
| `detectCdnCode(errCode, errMsg)` | Extrai 401/403/404/423/451/408/504 para `PMTrackCdnBlock` |
| `refreshTrackLists()` | Lê `availableAudioTracks`/`availableSubtitleTracks` com fallback amigável (`Português`, `Original`; legenda `Desligada`) |
| `refreshControls()` | Atualiza rótulos (Pausar↔Iniciar), oculta Temporadas se não houver episódios, destaca o controle focado em dourado |
| `trackLabel/controlVisible/moveControl` | Navegação circular pelos controles visíveis |
| `activateCurrent()` | Executa OK no controle focado: play/pause, ±10 s, drawer de episódios, áudio, legenda, fechar |
| `togglePlay()` | Alterna pausa/início e salva progresso ao pausar |
| `cycleAudio()/cycleSubtitle()` | Alterna faixas visualmente e tenta aplicar `video.audioTrack`/`subtitleTrack` com `try/catch` |
| `findCurrentEpisodeIndex/openEpisodesPanel/closeEpisodesPanel/renderEpisodesPanel` | Gerencia lista de temporadas/episódios vinda de `series-info` |
| `moveEpisode/selectEpisode` | Navega e reproduz episódio escolhido com progresso salvo ao trocar |
| `handleFinished()` | Salva 100%/completed e fecha após ~1 s |
| `failPlayback(msg)` | Mensagem amigável, telemetria `Erro de Reprodução` e fechamento em ~4 s |
| `closePlayer(reason)` | Salva progresso (VOD), para/limpa `Video`, define `exitReason` e `closed=true` |
| `progressKey()` | `vod:<id>` ou `ep:<series_id>:<season>:<episode_num>` |
| `saveLocalProgress(pos, dur)` | Persiste JSON no registry (máx. 24 chaves; `completed` se ≥92% ou dur−2) |
| `sendProgress(force, pos, dur, completed)` | `POST {apiBase}/progress?profile_id=...` no Painel v2 (ms; episódio envia `stream_id=series_id`, `stream_type="series"`, `season_num`, `episode_num`) |
| `sendPlayTelemetry()` | Eventos PT-BR `Reproduziu Canal`/`Reproduziu Filme`/`Reproduziu Série` |
| `sendQualityTelemetry(...)` | Evento `Qualidade de Streaming` (bitrate, medido, buffer, playback, duração, underruns) |
| `sendErrorTelemetry(code, msg)` | Evento `Erro de Reprodução` |
| `sendTelemetry(name, props)` | Delega para `PMSendTelemetry` (`backendBase/api/telemetry/device`) |
| `onPlayerApiResponse(ev)` | Remove task; libera `m.saving` |
| `handleKey(key)` | Drawer: ↑/↓/OK/Back. Player: OK ativa controle; Play/Pause alterna; ←/→ movem foco; Rewind/FastForward ±10 s; ↑/↓/Info alternam OSD; Back/Home fecham |
| `seekRelative(delta)/saveProgress(...)` | Seek de ±10 s (VOD), salva progresso local e remoto |

**Regras do player:**

- **TV ao vivo** sempre `streamFormat="hls"` via `/proxy/stream`; **VOD** HLS se `.m3u8`,
  senão MP4; backups/variantes tentados em sequência quando `Video.errorCode <> 0` ou
  `state = "error"` (failover de até 4 tentativas antes de exibir erro).
- **HUD:** somente qualidade + Mbps; nenhum gráfico/painel técnico é exibido ao cliente.
- **Controles:** foco inicial no botão Pausar/Iniciar (índice 0), que alterna `⏸ Pausar` ↔
  `▶ Iniciar`; `↩ Voltar` é sempre o último e fecha o player.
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
topbar (título + relógio), `homeGroup` (saudação/validade/atalhos), `catalogGroup`
(`catList`, `itemList`, `detailLabel`), `activationGroup` (`actLogo`, `actTitle`, `actMac`,
`actStatus`, `actSteps`), `searchGroup` (`TextEditBox` + resultados), `settingsGroup`
(`settingsLeft`, `settingsRight`, `settingsList`), `playerView`, `pollTimer` (8 s).

**Estado principal:** `cfg`, `identity`, `device`, `profileId`, `expiresAt`,
`accountStatus`, `authenticated`, `activationPending`, `appVersion`, `appVersionCode`,
`prefs`, `bootstrap`, `page`, `focusArea`, catálogos/listas, `favorites`, `progressMap`,
`epgCache`, `lastChannelId`, `watchedLive`, `telemetrySent`, `seriesDetail`,
`seriesEpisodes`, `seriesView`.

**Bootstrap e autenticação (1.1.0):**

| Função | Responsabilidade |
| :--- | :--- |
| `init()` | Carrega config/identidade/device/perfil, aplica sidebar limpa (`sideVer`, `sideMac`), observa campos, lê registry (progresso e preferências `prefs`) e chama `requestBootstrap()` |
| `requestBootstrap()` → `requestVersion()` | `GET {apiBase}/version?app_id=playmax` para obter `version`/`version_code` (fallback `7.3.1`/`70301`) |
| `onVersionResponse(ev)` | Guarda versão retornada e chama `requestAuth()` |
| `requestAuth()` | `POST {apiBase}/auth` com payload Roku completo: `mac`, `device_code`, `device_id`, `device_type="Smart TV"`, `device_model`, `device_brand="Roku"`, `os_family="RokuOS"`, `app_name="Play Max"`, `app_version`, `version_code`, `platform="Roku"`, `package_name="top.ricardtv.roku"` + header `X-OS-Family` |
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
- `loadLocalState()`/`reloadLocalProgress()`/`savePrefs()`: registry local.

**Renderizadores (limpos, sem vazamentos técnicos):**

| Página | Função | Conteúdo exibido ao cliente |
| :--- | :--- | :--- |
| Início | `renderHome` | “Olá, <usuário>”; “Plano <status> · válido até DD/MM/AAAA · Escolha uma opção para começar.”; 8 atalhos sem ícones problemáticos: TV ao Vivo, Filmes, Séries, Esportes, Favoritos, Histórico, Buscar, Configurações (com subtítulo curto). Sem cards/rails inventados, sem MAC, sem contadores técnicos |
| TV ao Vivo | `renderLive` | Categorias Todos/Jogos do Dia/Assistidos/Favoritos + categorias Xtream; último canal no topo com `ATUAL ·`; qualidade/`FAV`; EPG sob demanda |
| Filmes | `renderVod` | Todos/Favoritos + categorias; ano, qualidade, `%`, `FAV`; sinopse |
| Séries | `renderSeries`/`renderEpisodes` | Lista por categoria; OK carrega `series-info` e mostra episódios |
| Esportes | `renderSports` | Jogos do dia; OK busca canal pelo nome do time |
| Favoritos | `renderFavorites` | Canais, filmes e séries favoritos; “Seus favoritos ficam salvos na sua conta.” |
| Histórico | `renderHistory` | Último canal e títulos com progresso formatado (`MM:SS / MM:SS`); “Seu histórico e progresso ficam salvos automaticamente.” |
| Buscar | `renderSearch`/`renderSearchResults` | Filtra canais, filmes e séries (até 40) |
| Configurações | `renderSettings` | **Conta** (Usuário, Status, Válido até em DD/MM/AAAA); **Preferências** (agrupamento, qualidade preferida, troca automática, contadores de favoritos/histórico); **Aplicativo** (versão, MAC); ações: alternar preferências e “Limpar dados locais”. Sem diagnóstico/endpoints/UA/IP/gateway/Aptabase |

**Detalhes e abertura:**

- `onItemFocused`/`updateDetailForFocused`, `showChannelDetail` + `epgText`/`onEpgResponse`
  (`backendBase/api/app/epg`), `showVodDetail`, `showSeriesDetail`,
  `seriesInfoText`, `showEpisodeDetail`, `showSportDetail`, `showHistoryDetail`.
- Textos sem “variantes/backups”, sem “HLS forçado via /proxy/stream”, sem “Painel/DNS”;
  VOD apenas “Pressione OK para assistir.”.
- `openChannel`/`buildLiveItem`, `openVod`, `openSeries` → `onSeriesInfoResponse`
  (`backendBase/api/app/series-info`), `openEpisode`, `openSport`, `openHistoryEntry`,
  `openEntry`, `onHomeSelected`, `onSearchSelected`.
- `launchPlayer(item)` / `onPlayerClosed`: abre `PlayerView`, recarrega registry, favoritos,
  progresso e página ao fechar.
- `onSettingsSelected`: alterna `groupChannels`/`preferredQuality` (FHD→SD→HD)/`autoFallback`,
  salva `prefs` no registry ou limpa `progress`/`watched_live`. Sem telemetria de
  diagnóstico técnico e sem acesso a campos removidos.

**Foco e teclado:** `onKeyEvent` encaminha ao player quando visível; `*`/`info`/`options`
favorita/desfavorita; Back navega episódios → sidebar → Home; D-pad gerencia
sidebar ↔ categorias ↔ lista. `onCatSelected` e `onItemSelected` abrem itens com OK.

---

## 7. Contratos de API consumidos

O app usa **duas bases** configuráveis (overrides no registry `api_base` e `backend_base`):

- **Painel Unificado v2** — `cfg.apiBase` = `https://painel.ricardtv.top/api/v2`:
  versão do app, autenticação, favoritos e progresso.
- **Backend PlayMax_TVMSX** — `cfg.backendBase` = `https://pmtv.top`: bootstrap de
  catálogos, catálogos, EPG, series-info, telemetria, proxy de mídia e DoH.

Todas as chamadas levam headers `X-Device-Id` (MAC), `X-Device-Type: Smart TV`,
`User-Agent: Roku/DVP-...` e `X-Client: PlayMax-Roku/1.1.0`.

### 7.1 Painel Unificado v2

| Método | Rota | Uso no canal | Corpo / Resposta |
| :--- | :--- | :--- | :--- |
| GET | `/version?app_id=playmax` | Obtém versão/código atuais | `{ version:"7.3.1", version_code:70301, ... }` |
| POST | `/auth` | Autentica o Roku pelo MAC | Body `{ mac, device_code, device_id, device_type:"Smart TV", device_model, device_brand:"Roku", os_family:"RokuOS", app_name:"Play Max", app_version, version_code, platform:"Roku", package_name:"top.ricardtv.roku" }`. Pending: `{ authenticated:false, is_pending:true, status:"pending", device_key, package_name, error, support_whatsapp, qr_code_url, renewal_link }`. Autenticado: `authenticated:true`, usuário em `username`/`user`/`urls[0]`, validade em `expires_at`/`expire_date`/… |
| GET | `/favorites?profile_id=` | Sincroniza favoritos | `{ data:{ all_ids:[], items:[], live:[], movie:[], series:[] }, status:"success" }` |
| POST | `/favorites?profile_id=` | Favoritar/desfavoritar | `{ profile_id, stream_id, stream_type:"live"|"movie"|"series", is_favorite:true|false }` |
| GET | `/progress?profile_id=` | Sincroniza histórico/progresso | `{ data:[{ stream_type, stream_id, series_id, season_num, episode_num, current_time, duration, completed }], status:"success" }` |
| POST | `/progress?profile_id=` | Salva progresso (ms) | `{ profile_id, stream_id, series_id, stream_type:"movie"|"series"|"live", season_num, episode_num, current_time, duration, completed, device:"Play Max Roku" }` |

### 7.2 Backend PlayMax_TVMSX

| Método | Rota | Uso no canal | Resposta esperada |
| :--- | :--- | :--- | :--- |
| GET | `/api/app/bootstrap?device_id=` | Catálogos completos após autenticação | `{ live_categories, channels, vod_categories, vods, series_categories, series, games, activation{...} }` |
| GET | `/api/app/catalog/live?device_id=` | Carga lazy TV ao Vivo | `{ live_categories:[{id,name}], channels:[ChannelItem] }` |
| GET | `/api/app/catalog/vod?device_id=` | Carga lazy Filmes | `{ vod_categories, vods:[VodItem] }` |
| GET | `/api/app/catalog/series?device_id=` | Carga lazy Séries | `{ series_categories, series:[SeriesItem] }` |
| GET | `/api/app/catalog/sports` | Jogos do Dia | `{ games:[ApiFutJogo] }` |
| GET | `/api/app/epg?id=&device_id=` | EPG curto do canal focado | `{ items:[{title,description,start_time,end_time}] }` |
| GET | `/api/app/series-info?id=&device_id=` | Temporadas e episódios | `{ detail:{ id,title,cover,backdrop,plot,genre,rating,seasons,episodes:[{id,season,episode_num,title,duration,thumb,stream_url,backup_urls}] } }` |
| POST | `/api/telemetry/device` | Telemetria PT-BR ao Aptabase | Payload em §8 |
| GET | `/proxy/stream?url=&title=&device_id=` | Streaming HTTPS com failover | Stream HLS/MP4 (com DoH no backend) |
| GET | `/api/dns/resolve?host=&profile=&record_type=` | Diagnóstico/DoH (novo no patch) | `{ ok, host, profile, provider, addresses, ipv6, ipv4 }` |
| GET | `/api/app/favorites` · `/api/app/progress` | Compatibilidade legada (não usada pelo app 1.1.0) | Proxy para `/api/v2/*` |

**Estruturas do backend (`xtream.rs`):**

- `ChannelItem { id, name, category_id, logo, quality, primary_url, backup_urls, variants:
  [{quality, primary_url, backup_urls}] }`
- `VodItem { id, title, category_id, poster, backdrop, quality, stream_url, backup_urls,
  added_ts, year, plot }`
- `SeriesItem { id, title, category_id, cover, quality, added_ts, plot }`
- `EpisodeItem { id, season, episode_num, title, duration, thumb, stream_url, backup_urls }`
- `SeriesDetail { id, title, cover, backdrop, plot, genre, rating, seasons, episodes }`
- `EpgProgramItem { title, description, start_time, end_time }`
- `ApiFutJogo { canais[], competicao, horario, placar_time1, placar_time2, status, time1, time2, img_competicao_url }`

**Categorias pseudo do canal (TV ao Vivo):** `all` (Todos), `jogos` (canais cujo nome contém
`time1`/`time2` dos jogos de hoje), `watched` (20 últimos canais assistidos), `favorites`
(favoritos `live`).

**Regras de seleção em listas:** último canal primeiro em `all` e marcado `ATUAL ·`, índice
0 pré-focado (abre com um OK). Episódios usam progresso `ep:<series_id>:<season>:<episode>`.
Favoritos atualizados de forma otimista e reconciliados no próximo GET.

---

## 8. Telemetria Aptabase

- **Fluxo:** app → `POST {backendBase}/api/telemetry/device` → `telemetry.rs` → Aptabase.
- **Identificação do app:** `app_id="playmax-roku"`, `app_version="1.1.0"`, `platform="Roku"`,
  `device_id=<MAC>`, `username=<profile_id>`.
- **Detecção do aparelho:** `device_model`, `device_brand="Roku"`, `os_name="RokuOS"`,
  `os_version`, `device_type="Smart TV"`, `locale`, `country`, `connection_type`
  (`tipo · ssid`), `user_agent="Roku/DVP-..."`, e `extra` com tela, bitrate formatado,
  underruns, SSID, IP, versão do app, modelo, sistema e pacote (`top.ricardtv.roku`).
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

**Backend (`backend_patch/src/routes/telemetry.rs`):** `DeviceTelemetryPayload` recebe
todos os campos acima; `report_device` detecta Roku, define labels
`PlayMax Roku`/`top.ricardtv.roku`, injeta props extras e envia ao Aptabase;
`report_error` também identifica Roku (UA/OS family), usa pacote `top.ricardtv.roku` e
`Navegador: BrightScript/SceneGraph`. Diagnósticos de bloqueio CDN/Cloudflare são enviados
em PT-BR ao Aptabase sem nunca aparecerem na UI do cliente.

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
| `prefs` | JSON `{ groupChannels, preferredQuality, autoFallback }` | `MainScene.savePrefs` |
| `api_base` | Override opcional do Painel v2 (`https://painel.ricardtv.top/api/v2`) | Externo / suporte |
| `backend_base` | Override opcional do backend (`https://pmtv.top`) | Externo / suporte |

O progresso remoto também é salvo no Painel v2 (`POST /progress`). O histórico local é
complementar (resiliência offline) e o GET remoto é mesclado por `mergeServerProgress`.
“Limpar dados locais” em Configurações remove `progress` e `watched_live`.

---

## 10. Preview web navegável (`preview/`)

- **Stack:** HTML5 + CSS + JavaScript puro (sem dependências/build), tema Play Max v7,
  remote simulado com D-pad/OK/Back/Play/Pause, foco espelhando a TV. Versão exibida
  `v1.1.0`.
- **Arquivos:** `index.html` (shell TV, sidebar só com versão/MAC, ativação limpa, player
  com HUD compacto e controles reordenados, simulador externo de MAC), `styles.css` (tema,
  responsivo, logos transparentes sem caixa/moldura, `.pbtn.back` discreto alinhado à
  direita), `data.js` (`window.PM_CONFIG`/`window.PM_DATA`), `core.js` (estado,
  persistência, identidade, favoritos, progresso, sincronização v2, helpers),
  `app.js` (telas, foco, player simulado, ativação, modais, drawer de episódios, tick 1 s).
- **Fluxos 1.1.0:**
  - **Ativação:** logo transparente, MAC e orientação de envio de foto do MAC ao suporte
    via WhatsApp; **sem** número, QR, código, `device_key`, endpoint ou `@usuário`.
  - **Home:** saudação com usuário real da credencial (sem `@`), plano e validade em
    `DD/MM/AAAA` (ex.: `31/01/2027`), 8 atalhos; sem cards/rails não solicitados.
  - **Sidebar:** apenas versão `v1.1.0` e `MAC: ...` no rodapé.
  - **TV ao Vivo/Filmes/Séries/Esportes/Favoritos/Histórico/Busca:** agrupamento de canais,
    último canal no topo, EPG, modal de série, drawer de temporadas/episódios, retomada.
  - **Player:** controles visíveis na ordem **⏸ Pausar/▶ Iniciar | ⏪ 10s | ⏩ 10s |
    Temporadas/Episódios | Áudio | Legenda | ↩ Voltar**; HUD compacto com qualidade +
    Mbps (ex.: `FHD 9.8 Mbps`); progresso salvo em `localStorage` (`vod:5001` etc.).
  - **Configurações:** Conta (Usuário, Status, Válido até), Preferências (Agrupamento,
    Qualidade preferida, Troca automática), Aplicativo (Versão, MAC, Limpar dados locais).
  - **Simulador de MAC real:** campo permite informar MAC liberado no Painel v2; o preview
    chama `GET /api/v2/version?app_id=playmax` e `POST /api/v2/auth` com payload Roku
    completo; trata resposta pendente/bloqueada/expirada/HTML WAF com mensagens limpas
    (`Resposta indisponível no momento.`) e, quando autenticado, exibe usuário, validade,
    catálogos, favoritos, histórico/retomada e IPTV.
- **Segurança:** `checkPanelAuth`/`applyPanelAuth` higienizam mensagens (`cleanMessage()`
  remove HTML/tags e limita 160 chars), extraem usuário/validade de `urls[0]`/`result[0]`/
  `profiles[0]`, sem tokens/credenciais; dados demo fictícios.
- **Publicação:** GitHub Pages em `https://ricardtech.github.io/PlayMax_Roku/preview/`.

---

## 11. Patch de backend (`backend_patch/`)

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

### 11.2 Alterações por arquivo (11 arquivos, patch 1002 linhas)

| Arquivo | Alteração |
| :--- | :--- |
| `src/services/device_detector.rs` | Bloco 8 (antes de navegadores desktop): UA Roku / `plat_lower` `roku`/`rokuos` → `brand="Roku"`, `os_family="RokuOS"`, `device_type="Smart TV"`, `browser_engine="BrightScript"`, `model_hint="Roku DVP-<versão>"`; testes `detects_roku_tv` e `detects_roku_os_94_legacy_ua`. |
| `src/services/painel_client.rs` | `PainelAuthSession` ganhou `is_pending`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`; parse e fallback atualizados. |
| `src/routes/msx.rs` | Bootstrap não autenticado inclui objeto `activation`; teste `is_automated_bot` cobre UA Roku. |
| `src/routes/telemetry.rs` | Payload ampliado; `map_event_name` com eventos PT-BR capitalizados (`Abriu Aplicativo`, `Reproduziu Canal`, `Reproduziu Filme`, `Reproduziu Série`, `Qualidade de Streaming`, `Instabilidade no Canal`, `Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de Clientes`, `Assinatura Expirada no Gestor de Clientes`, `Acesso Bloqueado pelo CDN Proxy`); `report_device` usa `PlayMax Roku`/`top.ricardtv.roku`; `report_error` identifica Roku e pacote `top.ricardtv.roku`. |
| `src/services/doh.rs` *(novo)* | Resolvedor DoH Anti-Bloqueio portado do PlayMax_v7: perfis `0` Cloudflare (padrão), `1` Google, `2` OpenDNS (wireformat `application/dns-message`), `3` provedor/sistema; consulta `AAAA` com prioridade IPv6 e fallback `A`; cache Moka (TTL 600 s); failover entre provedores e fallback final para o resolvedor do sistema; `DohResolver` implementando `reqwest::dns::Resolve`; `diagnose()`; 4 testes unitários (query wire, parse A, parse JSON, normalização de perfil). |
| `src/routes/dns_resolve.rs` *(novo)* | Rota `GET /api/dns/resolve?host=&profile=&record_type=` com resposta `{ ok, host, profile, provider, addresses, ipv6, ipv4 }`. |
| `src/services/mod.rs` | Exporta `pub mod doh;`. |
| `src/routes/mod.rs` | Exporta `pub mod dns_resolve;`. |
| `src/config.rs` | Novo campo `doh_profile` lido de `DOH_PROFILE` (0..3, padrão `0`). |
| `src/state.rs` | Cliente `reqwest` do `AppState` passa a usar `.dns_resolver(DohResolver::new(config.doh_profile))`, aplicando DoH a todas as conexões do backend (Xtream, proxy, Painel, telemetria). |
| `src/main.rs` | Registra a rota `/api/dns/resolve`. |

### 11.3 DoH / DNS Anti-Bloqueio

- **Perfis configuráveis:** `DOH_PROFILE=0` Cloudflare DoH (`https://cloudflare-dns.com/dns-query`,
  JSON `application/dns-json`), `1` Google DoH (`https://dns.google/resolve`), `2` OpenDNS
  DoH (`https://doh.opendns.com/dns-query`, wireformat), `3` DNS do provedor/sistema
  (`tokio::net::lookup_host`). Valor inválido cai para `0`.
- **Prioridade IPv6:** para cada host consulta `AAAA` (tipo 28) e depois `A` (tipo 1),
  retornando IPv6 primeiro e IPv4 em seguida; se `AAAA` falhar, usa `A`.
- **Cache:** `moka::future::Cache` global com capacidade 4096 e TTL de 600 s por
  `perfil:host`.
- **Failover:** ordem por perfil (`0 → 0,1,2`; `1 → 1,0,2`; `2 → 2,0,1`); se todos os
  provedores DoH falharem, resolve pelo sistema operacional.
- **Cliente bootstrap:** as consultas DoH usam um `reqwest::Client` próprio com timeout de
  4 s e UA `PlayMax-TVMSX-DoH/<versão>`, sem recursão no resolvedor customizado.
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

O patch unificado tem **1002 linhas em 11 arquivos** e foi validado com `git apply --check`
sem alterar `PlayMax_TVMSX` (que permanece limpo). A verificação de compilação/testes foi
feita em cópia temporária em `/tmp/opencode/tvmsx_check` (resultado em §13).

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
| 1 | Validação BrightScript/SceneGraph/XML (1.1.0) | `./scripts/validate.sh` (`bunx --bun brighterscript --create-package false`) | **Sem erros** |
| 2 | Build do pacote | `./scripts/build.sh` | **OK** — `dist/PlayMax_Roku.zip` gerado |
| 3 | Integridade das artes | `identify` em `images/*.png` (v1.0.0) | Ícones 540×405/290×218/459×259/246×140 **opacos**; `Logo_Com_Fundo.png` opaco; splash 1920×1080/1280×720/720×480 **RGBA transparente**; logos RGBA |
| 4 | Patch de backend | `git apply --check backend_patch/roku_backend.patch` em `PlayMax_TVMSX` | **Aplica limpo** (11 arquivos); `git status` do TVMSX vazio |
| 5 | Compilação e testes do backend patchado | `cargo check` e `cargo test` em `/tmp/opencode/tvmsx_check` | **OK** — `cargo check` sem erros; **18 passed; 0 failed** (Roku, DoH wire/JSON/perfil, msx, proxy, device_detector, mac, quality, xtream, apifut) |
| 6 | HTTP real Painel v2 | `GET /api/v2/version?app_id=playmax` e `POST /api/v2/auth` com payload Roku | `version=7.3.1`, `version_code=70301`; auth do MAC de teste retornou `is_pending:true` (aguardando liberação) |
| 7 | Preview no Chrome headless/CDP 1600×900 | Scripts CDP em `/tmp/opencode/roku-test/` + screenshots | Fluxos validados: ativação limpa, Home com validade `31/01/2027`, TV ao Vivo, Filmes (play/seek/pausa), progresso salvo, Histórico/retomada, Séries + drawer, Áudio/Legenda, Favoritos, Esportes, Busca, Configurações; **sem vazamentos técnicos**; logos transparentes; player com **Pausar primeiro** e **Voltar último**; HUD `FHD 9.8 Mbps` |
| 8 | Simulação de MAC real no preview | Fetch CDP em instância `--disable-web-security` (porta 9223) | `/version` OK; `/auth` com `device_type:"Smart TV"` retornou `is_pending`; HTML 403 de WAF tratado sem vazar HTML |
| 9 | Roku físico/emulador | — | **Não executado** (sem aparelho) |
| 10 | Publicação Channel Store | — | **Pendente** de conta Roku Developer, screenshots e revisão Roku |

> **Nota sobre o teste #5:** executado em cópia temporária isolada
> (`/tmp/opencode/tvmsx_check`) com os arquivos do patch aplicados; o diretório original
> `PlayMax_TVMSX` permaneceu sem alterações (`git status --short` vazio).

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
2. `./scripts/build.sh` gera `dist/PlayMax_Roku.zip` com `manifest` 1.1.0.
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

- `manifest` (`1.1.0`, build 0), `VERSION` (`1.1.0`) e `CHANGELOG.md` são a fonte de
  versão. A cada release:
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
- Métricas de código da versão 1.1.0: **5620 linhas** em **20 arquivos-fonte**
  (3487 `.brs` · 144 `.xml` · 1556 `.js` · 257 `.css` · 144 `.html` · 24 `.sh` · 8 `.json`).

---

## 16. Inventário de alterações desta entrega

| Arquivo | Ação | Detalhe |
| :--- | :--- | :--- |
| `source/config.brs` | Alterado | `1.1.0`, `apiBase` do Painel v2, `backendBase` com overrides, remoção de `aptabaseApp` |
| `source/utils.brs` | Alterado | `PMFormatDateBR` (ISO → `DD/MM/AAAA`) |
| `source/api.brs` | Alterado | `PMTelemetryEventName` PT-BR, `PMTrackCdnBlock` (401/404/423/451/408/504), payload/envio via `backendBase` |
| `components/MainScene.xml` | Reescrito | Sidebar só versão/MAC; Home/Ativação/Configurações limpas; remoção de nós técnicos |
| `components/MainScene.brs` | Reescrito | Bootstrap `version → auth` no Painel v2; Home/Config limpas; favoritos/progresso v2 com envelope `data`; textos sem vazamentos; catálogos/EPG/series/proxy no `backendBase`; preferências persistidas |
| `components/PlayerView.xml` | Reescrito | HUD compacto (`miniHud`), bottom bar com 7 controles na ordem nova, drawer de temporadas/episódios |
| `components/PlayerView.brs` | Reescrito | Controles reais (pausa/início, ±10 s, episódios, áudio, legenda, voltar), HUD qualidade+Mbps, telemetria PT-BR/CDN, progresso v2, `backendBase` no proxy |
| `backend_patch/src/**` | Alterado/Adicionado | DoH (`doh.rs` + `dns_resolve.rs` + `config/state/main/mod`), detecção Roku, `activation`, telemetria PT-BR e pacote Roku; 11 arquivos |
| `backend_patch/roku_backend.patch` | Regerado | 1002 linhas; `git apply --check` OK |
| `backend_patch/README.md` | Atualizado | DoH, novos arquivos e validação 18 testes |
| `preview/**` | Reescrito | Preview 1.1.0 limpo: logos transparentes, controles reordenados, HUD compacto, data BR, simulador de MAC real, Configurações/Ativação/Home sem vazamentos |
| `VERSION`, `manifest` | Atualizados | `1.1.0` (`minor_version=1`) |
| `CHANGELOG.md` | Atualizado | Seção 1.1.0 (Adicionado/Alterado/Corrigido/Segurança/Métricas 5620 linhas) |
| `README.md` | Atualizado | Badges, respostas técnicas 1.1.0, URLs padrão, testes e estrutura |
| `DOCUMENTACAO_COMPLETA.md` | Atualizado | Arquitetura, módulos, contratos v2/backend, telemetria, preview, DoH, testes, versionamento e inventário |
| `PlayMax_TVMSX` | **Não alterado** | Patch isolado apenas em `backend_patch/` |
