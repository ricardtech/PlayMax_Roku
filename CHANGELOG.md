# Changelog — Play Max Roku

Todas as mudanças notáveis deste projeto são documentadas aqui.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e
[Semantic Versioning](https://semver.org/lang/pt-BR/).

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
