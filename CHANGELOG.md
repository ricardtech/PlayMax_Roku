# Changelog — Play Max - Roku

Todas as mudanças notáveis deste projeto são documentadas aqui.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e
[Semantic Versioning](https://semver.org/lang/pt-BR/).

## [8.0.2] - 26/12/2026

### Adicionado
- **Heartbeat de Dispositivos Online no Painel Unificado** (`Docker/src/services/painel_client.rs`, `routes/telemetry.rs`, `routes/proxy.rs`): envio assíncrono para `POST /api/v2/heartbeat` com MAC, usuário, mídia em reprodução (`now_playing`) e IP real do cliente (`X-Forwarded-For` / `X-Real-IP`).
- **Proxy leve de capas HTTP (`/proxy/image`)** (`Docker/src/routes/proxy.rs`, `main.rs`) com proteção SSRF e cache, evitando bloqueio de *mixed-content* no preview HTTPS.
- **Player HTML5/HLS real no preview (`preview/`)** com `hls.js@1.5.18`, `<video id="pVideo">`, busca de sinopse/duração via `/api/app/vod-info`, episódios via `/api/app/series-info`, paginação incremental (`60` itens) e auto-hide do OSD + `.mini-hud` após 4 s.
- **Gráfico de crescimento `ricardtech-metrics`** (`charts/playmax-roku.svg`) integrado ao `README.md`.

### Alterado
- **Conexão direta prioritária ao CDN Proxy (IP real do cliente)**: `components/PlayerView.brs` (`buildSources`/`playSource`) e `preview/app.js` (`attachRealVideo`) priorizam a URL direta do stream para preservar o IP residencial do cliente e receber o `302` direto do CDN Proxy sem passar tráfego pelo `SRV01BR`, mantendo `/proxy/stream` apenas como failover automático.
- **Identidade visual e marca `Play Max - Roku`**: padronizado `"Play Max - Roku"` / `"Play Max"` nos textos de UI, logs, telemetria, User-Agent e documentação (preservando identificadores técnicos).
- **Variável de ambiente `PUBLIC_ROKU_URL`**: substituído `PUBLIC_MSX_URL` sem fallback legado em `Docker/` (`config.rs`, rotas e Compose).
- **Navegação e UX**: menu lateral exibido apenas no Início; botão **Voltar** retorna direto para o Início; categoria do último canal assistido selecionada automaticamente em **TV ao Vivo** (`MainScene.brs` e `preview/app.js`); histórico/Continuar Assistindo agrupado por série em ordem cronológica (`normSec`); canais em cards na Busca e Favoritos.

### Segurança
- **Bloqueio anti-bot endurecido** (`Docker/src/routes/msx.rs`, `telemetry.rs`, `proxy.rs`): proteção em `proxy_painel_sync`, validação dupla de `User-Agent` (header + payload) em `report_device`/`report_error` e bloqueio de erros falsos ao Aptabase.

### 📊 Métricas de Código
- **Total**: **12.707 linhas** de código em **41 arquivos-fonte** (`22` `.rs` · `9` `.brs` · `3` `.xml` · `3` `.js` · `1` `.html` · `1` `.css` · `1` `.toml` · `1` `.yml`).

## [8.0.1] - 25/12/2026

### Adicionado
- **Backend dedicado do Roku em `Docker/`** (`playmax-roku-api` 8.0.1, Rust/Axum + Tokio):
  fonte standalone derivada do patch, **isolada do `PlayMax_TVMSX`**, com `Dockerfile`
  multi-stage, `docker-compose.yml` (apenas `expose: 3081`, **sem `ports`** no host),
  `docker-compose.traefik.yml` (router `Host(roku-api.ricardtv.top)` no entrypoint `web`),
  `.env.example` somente com `${VAR}` e `README.md` com checklist de deploy
  (Traefik/Dokploy/Cloudflare Tunnel → `playmax-roku-api:3081`).
- **Identidade própria do backend Roku**: `/health` retorna
  `{"status":"ok","service":"playmax-roku-api","app":"PlayMax Roku","version":"8.0.1","versionCode":80001,"runtime":"rust-axum"}`;
  `/version.json` traz `PlayMax Roku API`; telemetria, logs e UA do cliente HTTP usam
  `playmax-roku`/`PlayMax-Roku`; chamadas ao Painel enviam `app_name: "Play Max - Roku"`.
- **User-Agent Roku no CDN Proxy** (`routes/proxy.rs`): o nó `Video` do Roku não envia
  headers customizados, então o canal envia `client=roku&app_version={versão}&os_version={Roku OS}`
  na query do `/proxy/stream`; o backend monta o UA de saída
  `Roku/DVP-{os_version} (PlayMax Roku {app_version})` (ex.: `Roku/DVP-11.0 (PlayMax Roku 8.0.1)`),
  sanitiza os tokens de versão contra injeção de cabeçalho e preserva os parâmetros ao
  reescrever playlists `.m3u8`. Sem a query, assume `client=roku` com versão do build.
- **Preview com liberação automática e botão de consulta:** polling a cada 8 s, verificação
  inicial e ao recuperar foco/visibilidade; ao receber `authenticated: true`, aplica o
  perfil, sincroniza e **entra sozinho na Home** (como no Roku real). A tela de ativação
  ganhou botão/OK **Consultar liberação**, texto de status real e horário da última consulta.
- **Testes do proxy Roku** (`cargo test`): UA Roku, sanitização de versão e rewrite HLS
  preservando `client/app_version/os_version/title`.
- **`backend_patch` atualizado**: inclui `src/routes/proxy.rs` (UA Roku) além dos 11
  arquivos anteriores; `roku_backend.patch` regenerado com **12 arquivos** (1044 inserções,
  47 remoções, 1443 linhas).

### Alterado
- **Versão 8.0.1** em `VERSION`, `manifest` (8/0/1), `source/config.brs`
  (`version`/`versionCode=80001`), `preview/data.js`, `MainScene.xml` (`sideVer v8.0.1`),
  `preview/index.html` e identidade de telemetria/UA.
- **Backend padrão do canal migrado** de `https://pmtv.top` para o backend dedicado
  **`https://roku-api.ricardtv.top`** (`source/config.brs`, `preview/data.js` e fallback de
  `PlayerView.proxyUrlFor`), mantendo override `backend_base` no registry.
- **`PlayerView.proxyUrlFor`** passa a incluir `client=roku`, `app_version` (da versão
  local) e `os_version` (do perfil do aparelho, fallback `11.0`) na query do proxy.
- **`source/api.brs`** adiciona `X-App-Version` e `X-OS-Version` aos headers das chamadas
  do canal (não afeta o preflight CORS do preview).
- **`source/utils.brs`**: novo helper `PMVersionCode("8.0.1") → 80001` para comparação
  semântica de versões.
- **`MainScene`**: `m.appVersion`/`m.appVersionCode` passam a derivar de `m.cfg`
  (`8.0.1`/`80001`); `requestAuth` envia `app_name: "Play Max - Roku"`; a versão do backend
  `/version` só é adotada se for **mais nova** que a local.

### Corrigido
- **Causa raiz do OK quebrado no preview (CORS):** `preview/core.js` enviava `POST /api/v2/auth`
  com headers customizados `x-device-code`, `x-device-type`, `x-platform`, `x-os-family` e
  `User-Agent`. O preflight do Painel só permite
  `content-type,authorization,x-requested-with,x-mcp-token`, então o navegador bloqueava a
  requisição (o virtual remote parecia não responder). O preview agora usa **CORS simples**
  (`Accept` + `Content-Type: application/json`), mantendo MAC, versão e plataforma no corpo
  JSON; também foi removido o `GET /version` prévio, usando a versão local do app.
- **Versão rebaixada no app Roku:** `onVersionResponse` sobrescrevia `8.0.0` por
  `7.3.1/70301` retornado por `/version`; agora só atualiza se a versão remota for maior.
- **Status real da ativação no preview:** o bloco de ativação passa a refletir
  bloqueado/expirado/mensagem do Painel e falhas de rede com texto claro, sem HTML de WAF.

### Segurança
- Container do backend roda como usuário sem privilégios (`playmax`, UID 10001), sem porta
  publicada no host (`expose: 3081` apenas), volume restrito a `/app/data` e limite de 128 MB.
- Segredos somente via `.env` (protegido por `.gitignore`); `.env.example` não contém
  credenciais reais. Tokens de versão sanitizados antes do UA; proxy mantém bloqueio SSRF.
- `PlayMax_TVMSX` permanece **sem alterações**; todo o backend Roku vive em `Docker/`.

### 📊 Métricas de Código
- **Total**: **6709 linhas** de código em **20 arquivos-fonte** (`4050` `.brs` · `144` `.xml` · `2060` `.js` · `279` `.css` · `144` `.html` · `24` `.sh` · `8` `.json`).

[8.0.1]: https://github.com/ricardtech/PlayMax_Roku/releases/tag/v8.0.1

## [8.0.0] - 25/12/2026

### Adicionado
- **Home com trilhos de conteúdo** (`MainScene.brs`): removidos os 8 cards de atalho
  redundantes (o menu lateral já cobre a navegação); a Home passa a exibir
  **Continuar assistindo** (progresso/histórico), **Filmes recentes**, **Séries recentes**
  e **Esportes hoje**, com abertura direta do episódio/canal ou do detalhe do título.
- **Sidebar auto-recolhida em TV ao Vivo, Filmes e Séries**: em telas de conteúdo o menu
  lateral recolhe automaticamente (`setSidebarCollapsed`) e o conteúdo ocupa a largura
  total; `Voltar` reexibe o menu e devolve o foco à navegação. Layout de topbar, listas e
  detalhe é recalculado dinamicamente.
- **DNS Anti-Bloqueio nas Configurações**: card com perfil atual, provedor e resolução
  `IPv4 + IPv6 (dual-stack)` + ação **Mudar DNS** que alterna os perfis `0` Cloudflare DoH,
  `1` Google DoH, `2` OpenDNS DoH e `3` Provedor do sistema, persiste `dns_profile` no
  registry e sincroniza com `POST {backendBase}/api/dns/preference`.
- **Histórico cross-device**: histórico construído a partir de `progressMap` mesclado com
  `GET /api/v2/progress` (inclui itens assistidos em outro app/aparelho da mesma conta);
  categorias **Continuar assistindo** em Filmes e Séries; abrir um item retoma filme ou
  episódio no minuto/ponto exato salvo (inclusive itens sem correspondência local no
  catálogo, exibidos como indisponíveis neste aparelho).
- **Esportes com transmissoras reais**: mapeamento de `canais[].nome` (API
  `apifut.ricardtv.top`) para a grade de canais via `findChannelByName`, com fallback por
  `channel_id` e pelos times; clicar em um jogo abre **diretamente o canal transmissor**.
  Lista e detalhe exibem as emissoras (`Transmissão: ...`).
- **Backend DoH dual-stack IPv4 + IPv6** (`doh.rs`): consulta paralela de `AAAA` e `A`
  (`tokio::join!`), retorno IPv6 + IPv4 (`merge_ip_lists`), cache Moka 10 min, failover
  entre provedores e fallback para o resolver do sistema; `GET /api/dns/resolve` retorna
  `ipv6`, `ipv4`, `dual_stack`, `profile`, `provider` e `addresses`; nova rota
  `GET/POST /api/dns/preference` (`0..3`) com perfil em runtime (`Arc<AtomicU8>`).
- **Identidade PlayMax-Roku no backend**: User-Agent `PlayMax-Roku-DoH/{versão}` no
  resolvedor e `PlayMax-Roku/{versão}` no cliente HTTP; detecção Roku reforçada com UA
  contendo `roku` ou `platform`/`app_id` contendo `roku`.
- **Telemetria Roku 8.0.0**: payload Aptabase do app Roku com `Dispositivo: Smart TV/Roku`,
  `Marca: Roku`, `Sistema: RokuOS`, `Pacote: top.ricardtv.roku`, `Navegador: BrightScript`,
  `Versão App: 8.0.0` (`app_version`, `platform`, `device_brand`, `os_name`,
  `device_type`), evitando registros Android/TVMSX (`top.ricardtv.msx`).

### Alterado
- **Versão 8.0.0**: `VERSION`, `manifest` (`major_version=8`, `minor_version=0`,
  `build_version=0`), payloads `app_version`/`version_code` (`80000`), telemetria, docs e
  preview atualizados.
- **Preview 8.0.0**: sync real de progresso/favoritos (`GET/POST /progress` e `/favorites`),
  mescla cross-device com recência, DNS persistido + `POST /api/dns/preference`, Home com
  trilhos, sidebar recolhida, player ao vivo somente Voltar, esportes direto por `canais`,
  Configurações DNS e fontes de botões arredondados.
- **Configurações** ganham 5 itens (`settingsList numRows=5`, nova posição/altura) com
  “Mudar DNS” na quarta posição e “Limpar dados locais” na quinta.
- **Botões do player** substituem `Rectangle` por `Poster` com PNGs arredondados
  (`images/btn_<largura>_n.png`/`_f.png`, altura 42, raio 10) garantindo o mesmo
  arredondamento em todos os controles, inclusive Pausar/Continuar.
- **Player ao vivo**: somente `↩ Voltar` é exibido; pausa, ±10 s, áudio, legenda e
  temporadas/episódios ficam ocultos e bloqueados por teclado/remoto (Play/Pause,
  Esquerda/Direita, Retroceder/Avançar); Cima/Baixo/Info alternam o HUD e `OK`/`Voltar`
  encerram o canal.
- **Backend patch** regenerado (`roku_backend.patch`, 11 arquivos, 913 inserções / 30
  remoções) com validações `git apply --check`, `cargo check` e `cargo test` (20 testes).

### Corrigido
- **Live controls**: teclas de pausa/seek/áudio/legenda não atuam mais em canais ao vivo
  (antes alteravam estado ou mostravam toast indevido); foco inicial vai para Voltar e o
  HUD permanece compacto.
- **`loadLocalState`**: bug de atribuição encadeada (`parsedPrefs["groupChannels"] = true`
  e idem `autoFallback`) que forçava preferências ao carregar o registry.
- **`renderFavorites`**: título “Favoritos” era atribuído duas vezes.
- **Merge de progresso**: `mergeServerProgress` passa a respeitar `updated_at`/recência
  (em vez de apenas `t > cur.time`), mantendo o item mais recente entre aparelhos;
  `onPlayerClosed` solicita `requestProgress()` além de favoritos ao retornar do player.
- **Esportes**: `openSport` agora resolve `canais[].nome` e `channel_id` antes do fallback
  por times; `channelPlaysToday` considera as transmissoras do jogo.
- **Aptabase**: eventos do Roku não são mais enviados/rotulados como Android/TVMSX
  (`top.ricardtv.msx`); backend força pacote e identidade Roku no `report_device` e
  `report_error`.
- **Cantos arredondados**: botão Pausar/Continuar e demais controles do player agora usam
  sprites arredondados idênticos (antes o fundo era `Rectangle` sem borda arredondada).

### Segurança
- DoH configurável por perfil com fallback seguro ao resolver do sistema; endpoint de
  preferência aceita apenas perfis `0..3`; sem credenciais embutidas no app ou nos docs.
- `git apply --check` do patch de backend validado contra cópia limpa de `src/` do
  `PlayMax_TVMSX`; `PlayMax_TVMSX` original permanece intacto.
- Nenhum token/segredo exposto no preview, no manifesto ou na documentação.

### 📊 Métricas de Código
- **Total**: **6631 linhas** de código em **20 arquivos-fonte** (`4016` `.brs` · `144` `.xml` · `2019` `.js` · `276` `.css` · `144` `.html` · `24` `.sh` · `8` `.json`).

[8.0.0]: https://github.com/ricardtech/PlayMax_Roku/releases/tag/v8.0.0

## [1.1.0] - 25/12/2026

### Adicionado
- **DoH / DNS Anti-Bloqueio no backend** (`backend_patch/src/services/doh.rs` + rota
  `GET /api/dns/resolve`): perfis `0` Cloudflare DoH (padrão), `1` Google DoH,
  `2` OpenDNS DoH (wireformat `application/dns-message`), `3` provedor/sistema; consulta
  `AAAA` com prioridade IPv6 e fallback `A`, cache em memória (TTL 10 min), failover entre
  provedores e fallback para o resolvedor do sistema; `reqwest::dns::Resolve` customizado
  aplicado ao cliente HTTP do backend (`DOH_PROFILE`, padrão `0`).
- **Controles reais no player nativo** (`PlayerView`): barra inferior com Pausar/Iniciar
  como primeiro botão, `⏪ 10s`, `⏩ 10s`, `Temporadas/Episódios` (drawer com lista de
  episódios), `Áudio`, `Legenda` e `↩ Voltar` por último; HUD superior compacto exibindo
  apenas qualidade (`FHD`/`HD`/`SD`) e tráfego (`Mbps`); atalhos `play/pause`,
  `rewind/fastforward`, `left/right` para navegar controles, `up/down/info` alternam OSD.
- **Simulação fiel de MAC real no preview**: campo para testar MAC liberado no Painel v2,
  consulta `GET /api/v2/version` (`app_id=playmax`) e `POST /api/v2/auth` com payload Roku
  completo (`device_type="Smart TV"`, `os_family="RokuOS"`, `device_model`, `device_brand`,
  `platform="Roku"`, `package_name="top.ricardtv.roku"`), validação de resposta HTML/WAF e
  exibição de usuário, validade, favoritos, histórico, retomada e IPTV.
- **Tela de ativação limpa**: exibe somente MAC e orientação para contato com o suporte
  via WhatsApp enviando foto do MAC; sem número de WhatsApp, QR Code, link ou código.
- **Tema e identidade visual**: logos transparentes (sem caixa/moldura) em Home, Ativação e
  Sidebar; sidebar do cliente final exibe apenas versão do app e MAC; Home compacta com
  saudação/usuário real da credencial (sem prefixo `@`), status/validade em `DD/MM/AAAA` e
  atalhos de navegação (sem rails/cards não solicitados).
- **Configurações do cliente**: Conta (usuário, status, validade), Preferências
  (agrupamento, qualidade preferida, troca automática), Aplicativo (versão, MAC) e limpeza
  de dados locais; sem diagnóstico técnico, endpoints, UA, IP ou gateway.
- **Data brasileira** `PMFormatDateBR(v)` (`yyyy-mm-dd` → `dd/mm/aaaa`) em todo o canal.
- **Telemetria PT-BR**: eventos com primeira letra maiúscula (`Abriu Aplicativo`,
  `Reproduziu Canal`, `Reproduziu Filme`, `Reproduziu Série`, `Qualidade de Streaming`,
  `Instabilidade no Canal`, `Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de
  Clientes`, `Assinatura Expirada no Gestor de Clientes`, `Acesso Bloqueado pelo CDN
  Proxy`), com diagnóstico de bloqueio CDN/Cloudflare em PT-BR (`PMTrackCdnBlock`) e pacote
  Roku em `report_error`.
- **Preview 1.1.0** publicado em GitHub Pages com controles/painel revisados.

### Alterado
- **Autenticação e dados direto no Painel Unificado v2**: `apiBase` padrão passa a ser
  `https://painel.ricardtv.top/api/v2` (com override `api_base`), bootstrap de versão
  (`GET /version?app_id=playmax`), autenticação (`POST /auth`), favoritos
  (`GET/POST /favorites`) e progresso (`GET/POST /progress`) com envelope `data`;
  catálogos, EPG, series-info, proxy de mídia e telemetria continuam no `backendBase`
  (`https://pmtv.top`, override `backend_base`).
- **Player**: fontes via `backendBase` (`/proxy/stream`), progresso remoto em
  `apiBase + /progress`; gráficos grandes/HUD técnico removidos do leque visual do cliente.
- **Home** reescrita sem contadores técnicos, “Continuar filme”, MAC ou diagnóstico.
- **Favoritos/Histórico/Detalhes** sem menções a `/api/app/*`, Painel Unificado, DNS,
  proxy, variantes/backups ou HLS forçado.
- **Backend patch** ampliado para 11 arquivos (`config.rs`, `state.rs`, `main.rs`,
  `services/mod.rs`, `routes/mod.rs`, `doh.rs`, `dns_resolve.rs` e os anteriores) com
  `map_event_name` usando os nomes PT-BR capitalizados e pacote Roku em `report_error`.
- **Documentação** (`DOCUMENTACAO_COMPLETA.md`, `README.md`, `backend_patch/README.md`)
  atualizada com versão 1.1.0, DoH, novos contratos v2 e métricas.

### Corrigido
- Causa raiz dos vazamentos técnicos no app/preview: renderizadores antigos ainda exibiam
  endpoints, Aptabase, Painel, proxy, HLS, UA e diagnóstico em Configurações/Home/Detalhes;
  todos os textos foram reescritos para linguagem de cliente final.
- Ordem dos controles do player: Pausar/Iniciar em primeiro e Voltar por último (antes o
  botão Voltar ficava no topo).
- Fundo escuro indevido atrás dos logos em Home/Ativação/Sidebar causado por CSS
  (`background`, `border`, `padding`, `border-radius`).
- Validade ISO (`2027-01-31`) exibida crua; agora formatada como `31/01/2027`.
- Usuário exibido como `@alaxricard`/placeholder; agora usa o usuário da credencial do
  Painel v2 atrelada ao MAC, sem `@`.
- Requisições nativas de favoritos/progresso apontavam para `/api/app/*`; agora usam os
  contratos v2 reais (`/favorites`, `/progress`).

### Segurança
- `checkPanelAuth`/`applyPanelAuth` do preview detectam respostas HTML (WAF/Cloudflare),
  higienizam mensagens e não exibem HTML nem segredos na UI.
- Nenhum token/credencial é embutido no canal; tokens seguem apenas em configuração local
  protegida. Diagnóstico de bloqueio CDN envia motivo em PT-BR ao Aptabase sem exibir nada
  ao cliente.
- `git apply --check` validado para o patch de backend; `PlayMax_TVMSX` original intacto.

### 📊 Métricas de Código
- **Total**: **5620 linhas** de código em **20 arquivos-fonte** (`3487` `.brs` · `144` `.xml` · `1556` `.js` · `257` `.css` · `144` `.html` · `24` `.sh` · `8` `.json`).

[1.1.0]: https://github.com/ricardtech/PlayMax_Roku/releases/tag/v1.1.0

## [1.0.0] - 25/12/2026

### Adicionado
- Canal nativo Roku **BrightScript + SceneGraph** com paridade completa de telas:
  Início, TV ao Vivo (com categorias, Jogos do Dia, Assistidos, Favoritos, EPG e último
  canal marcado/priorizado), Filmes, Séries (temporadas e episódios), Esportes,
  Favoritos, Histórico/Continuar assistindo, Buscar e Configurações/Diagnóstico.
- Player nativo (`Video`) com HUD, gráficos em tempo real de qualidade do stream e de
  tráfego (barras SceneGraph), failover de fontes/backups, HLS forçado para TV ao vivo,
  MP4/HLS para VOD e salvamento de progresso ao abrir (~1 s), a cada 15 s, ao pausar,
  ao buscar e ao sair.
- Identidade fixa do aparelho: MAC determinístico derivado de
  `roDeviceInfo.GetChannelClientId()`, com bit locally-administered, persistido em
  `roRegistrySection` e enviado em todas as chamadas (`device_id`, `X-Device-Id`) e na
  telemetria.
- Tela de ativação com MAC, código do dispositivo (`device_key`), QR Code, link de
  renovação, WhatsApp de suporte e atualização automática a cada 8 s.
- Telemetria Aptabase via backend (`/api/telemetry/device`) com detecção de Roku/
  RokuOS/configurações de rede e eventos `app_open`, `play_channel`, `play_movie`,
  `play_series`, `player_quality`, `buffer_stall`, `playback_error`, `device_blocked`,
  `device_expired`, `speedtest_completed`.
- Patch isolado de backend em `backend_patch/` (detecção Roku como Smart TV, objeto
  `activation` no bootstrap e telemetria ampliada), sem alterar `PlayMax_TVMSX`.
- Preview web navegável em `preview/` (HTML/CSS/JS) com tema Play Max v7, remote
  simulado, dados demo, gráficos em tempo real e link público para testes sem Roku.
- Artes oficiais da store: ícones de foco e laterais opacos, splash transparente
  (SD/HD/FHD), logo horizontal e ícone quadrado a partir de
  `PlayMax_SmartTV_v6/logos_proposta/horizontal`.
- Documentação integral em `DOCUMENTACAO_COMPLETA.md`, README com respostas técnicas,
  scripts `scripts/validate.sh` e `scripts/build.sh` (validação BrighterScript e
  geração do `PlayMax_Roku.zip`).
- Versionamento `VERSION=1.0.0`, `manifest` Roku `1.0.0` e publicação tripla
  (GitHub, GitLab e Forgejo).

### Corrigido
- Logo do player no preview não é mais esticado (proporção original preservada).
- Ícones de foco (`channel_icon_focus_*.png`) e `Logo_Com_Fundo.png` achatados em fundo
  opaco (`#09101a`), conforme exigência da Roku Channel Store.
- Splash mantido como PNG RGBA transparente sobre `splash_color=#000000`, sem fundo
  preto opaco duplicado.
- `device_type` enviado ao Painel Unificado como `Smart TV` (com `os_family=RokuOS`),
  evitando o bloqueio `desktop_browser_crawler`.
- Progresso de episódio envia `stream_id = series_id`, `season_num` e `episode_num`
  conforme contrato do Painel Unificado.

### Segurança
- Requisições do canal via `roUrlTransfer` com CA bundle, validação de host e timeout;
  nenhuma credencial do Painel é embutida no app.
- Token do Cloudflare e tokens de release nunca são versionados nem exibidos.

### 📊 Métricas de Código
- **Total**: **4832 linhas** de código em **20 arquivos-fonte** (3048 `.brs` · 125 `.xml` · 1294 `.js` · 186 `.css` · 147 `.html` · 24 `.sh` · 8 `.json`).

[1.0.0]: https://github.com/ricardtech/PlayMax_Roku/releases/tag/v1.0.0
