# Play Max Roku

[![Versão](https://img.shields.io/badge/versão-1.0.0-e5a00d)](VERSION)
[![Roku OS](https://img.shields.io/badge/Roku%20OS-9.4%2B-000000)](manifest)
[![Canal](https://img.shields.io/badge/distribuição-Channel%20Store%20Público-e5a00d)](#publicação-na-roku-channel-store)
[![Preview](https://img.shields.io/badge/preview-testar%20no%20navegador-4db8ff)](https://ricardtech.github.io/PlayMax_Roku/preview/)
[![Métricas](https://img.shields.io/badge/ricardtech--metrics-acompanhar-2ea44f)](https://github.com/alaxricardsilva/ricardtech-metrics)

Canal nativo **Roku (BrightScript + SceneGraph)** do **Play Max**, com paridade completa de
telas em relação ao PlayMax_v7/TVMSX, tema visual preto/dourado, player HLS/MP4 com
gráficos em tempo real, ativação pelo Painel Unificado, MAC fixo, favoritos/histórico por
usuário + DNS e telemetria Aptabase via backend.

- **Preview navegável (sem Roku):** https://ricardtech.github.io/PlayMax_Roku/preview/
- **Versão:** `1.0.0` (Roku OS 9.4+, UI 1280×720 `ui_resolutions=hd`, HD/FHD)
- **Backend:** `https://pmtv.top` (padrão, configurável em `roRegistrySection`) — sem domínio próprio obrigatório
- **Nome na loja:** **Play Max**
- **Logos oficiais:** `PlayMax_SmartTV_v6/logos_proposta/horizontal`
- **Métricas do projeto:** https://github.com/alaxricardsilva/ricardtech-metrics

---

## Respostas às 10 perguntas técnicas

### 1. O MAC é fixo? Muda ao trocar de Wi-Fi ou reinstalar o app?
**Não muda.** O Roku não expõe o MAC real. O canal usa
`roDeviceInfo.GetChannelClientId()` (identificador estável do canal no aparelho), deriva
um MAC determinístico `XX:XX:XX:XX:XX:XX` com bit *locally-administered* (`0x02`) em
`source/device.brs` (`PMDeriveMac`) e persiste `client_id` e `mac` em
`roRegistrySection("PlayMaxRoku")`. O valor é o mesmo após trocar de Wi-Fi, reiniciar ou
reinstalar o canal; só muda em *factory reset* ou troca de aparelho.

### 2. Tem agrupamento de canais, último canal marcado e abertura com um clique?
**Sim.** A tela **TV ao Vivo** agrupa por categorias do backend (`all`, `jogos`,
`watched`, `favorites` + categorias Xtream). O último canal é marcado com `ATUAL ·`,
movido para o topo e pré-focado; pressionando **OK** ele abre imediatamente (um clique).
O filtro **Assistidos** mantém os 20 últimos canais.

### 3. Há gráfico de qualidade (canal, filme, série) e de tráfego em tempo real?
**Sim.** O `PlayerView` lê `streamInfo.measuredBitrate`, `streamInfo.streamBitrate`,
`bufferingStatus`, `videoFormat` e `position/duration` do nó nativo `Video`, desenha dois
gráficos de barras com nós `Rectangle` (qualidade declarada e tráfego medido, 24 amostras,
atualização de 1 s) e envia `player_quality` a cada 15 s. TV ao vivo, filmes e episódios
usam o mesmo player/HUD. Em Roku OS 9.4 os campos ausentes têm fallback defensivo.

### 4. Precisa de domínio próprio? Pode apontar para `painel.ricardtv.top` / `pmtv.top`?
**Não precisa de domínio próprio.** O padrão é `https://pmtv.top` (API pública do
PlayMax_TVMSX). O canal lê `api_base` do `roRegistrySection` para sobrescrever; o
`painel_url` exibido na ativação vem do bootstrap (ex.: `https://painel.ricardtv.top`).
Para trocar sem recompilar, grave `api_base` no registry ou ajuste `source/config.brs`.

### 5. Favoritos e histórico funcionam por usuário + DNS?
**Sim.** Favoritos usam `POST /api/app/favorites?profile_id=<username>` com
`{profile_id, stream_id, stream_type: "live"|"movie"|"series", is_favorite}` e
`GET /api/app/favorites?profile_id=...`; o histórico/progresso usa
`POST /api/app/progress?profile_id=...` (1 s após abrir, a cada 15 s, ao pausar, ao buscar
e ao sair) e `GET` ao abrir. O backend encaminha ao Painel Unificado (`/api/v2/favorites`
e `/api/v2/progress`) usando o usuário/DNS autenticado do aparelho. Pressione `*` no
controle para favoritar/desfavoritar.

### 6. Ao abrir, mostra o MAC e o envia automaticamente ao Painel Unificado?
**Sim.** O MAC aparece na sidebar (`MAC: ...`), na tela de ativação e em Configurações.
Ele vai em `device_id` no bootstrap, catálogos, EPG, favoritos, progresso, proxy de
stream e também no corpo da telemetria (`X-Device-Id` + `device_id`). O bootstrap já
dispara o auto-registro no Painel.

### 7. Aptabase configurado para detectar o Roku e enviar bloqueio/expirado?
**Sim.** `source/api.brs` monta o payload com `device_model`, `device_brand=Roku`,
`os_name=RokuOS`, `os_version`, `device_type=Smart TV`, locale, país, conexão, SSID, IP,
UA `Roku/DVP-...`, versão, mídia, bitrate, buffer, erros e `extra`. Eventos:
`app_open`, `play_channel`, `play_movie`, `play_series`, `player_quality`,
`buffer_stall`, `playback_error`, `speedtest_completed`, `device_blocked` e
`device_expired`. O `backend_patch` amplia `telemetry.rs` para mapear esses eventos e
rotulá-los como `PlayMax Roku` / `top.ricardtv.roku`, enviando ao Aptabase.
**Depende de aplicar o patch e republicar o backend** para o enriquecimento completo.

### 8. Funciona só em HLS?
TV ao vivo é forçada para HLS (`.m3u8`) no player e passada pelo `/proxy/stream`; VOD
usa HLS quando a URL é `.m3u8` e aceita MP4 quando disponível, com failover para backups.
Todos os streams passam pelo proxy HTTPS do backend (evita mixed content e CORS).

### 9. O Cloudflare está bloqueando o Roku no anti-bot?
**Auditoria realizada com UA Roku:** as regras do Cloudflare (zonas `pmtv.top`,
`ricardtv.top`, `ricardtech.top`) não bloquearam o UA `Roku/DVP-11.0`; o bloqueio real
estava no **backend/Painel**: com UA Roku porém `device_type: "Desktop / Browser"`, o
Painel responde `blocked: true`, `status: "blocked_bot"`,
`reason: "desktop_browser_crawler"`. Com `device_type: "Smart TV"` a resposta é `200` com
`authenticated: false`, `is_pending: true`, `device_code`, `device_key`, `qr_code_url` e
`support_whatsapp`. O patch em `backend_patch/src/services/device_detector.rs` corrige
isso. Observação: o Cloudflare bloqueia acessos fora de BR/PT e ASNs de datacenter
(comportamento esperado).

### 10. Dá para testar no navegador? Como publicar na Roku? Beta é obrigatório?
**Teste no navegador:** https://ricardtech.github.io/PlayMax_Roku/preview/ — preview
navegável com dados demo, remote simulado, fluxo de ativação, Home, TV ao Vivo, Filmes,
Séries, Favoritos, Histórico e player com gráficos. Ele não substitui o teste de
playback real em hardware Roku.

**Publicação na Roku Channel Store (público):**
1. Crie uma conta em https://developer.roku.com e acesse o Dashboard.
2. **Channels → Add Channel**: nome **Play Max**, idioma PT-BR, categoria, descrição,
   política de privacidade (URL pública) e contato.
3. Envie o `PlayMax_Roku.zip` (gerado por `./scripts/build.sh`) em **Channel → Package**.
4. Envie os assets em `images/` (foco 540×405 e 290×218, laterais 459×259 e 246×140,
   splash HD/FHD/SD, logo) e 5–8 screenshots 1280×720 (use o preview ou capturas do canal).
5. Preencha o questionário de conteúdo/classificação e o checklist de pré-certificação
   (inclui deep linking / Roku Search feed quando exigido).
6. Envie para **certificação Roku**; após aprovado, publique na Channel Store.
7. Para atualizar TVs já instaladas: incremente `major_version/minor_version/build_version`
   no `manifest`, atualize `VERSION`, `CHANGELOG.md`, crie uma nova tag/release e envie
   o novo zip para revisão. A Roku exige `build_version` crescente.

**Beta é obrigatório?** **Não.** Para publicar na Channel Store pública o caminho é
certificação Roku. O **canal beta/privado** é opcional, serve para homologação com até 20
testadores por até 120 dias, tem deploy imediato e não exige certificação, mas não
distribui para o público geral. Recomendação: usar o preview web para validação de fluxo,
sideload/beta em um Roku físico quando houver, e depois enviar o pacote à certificação.

**Sideload em Roku físico (opcional, requer aparelho na mesma rede):** ative
*Developer Mode* no Roku, acesse `http://<IP-do-Roku>` e faça upload de
`PlayMax_Roku.zip`, ou use `brighterscript` com `--deploy`.

---

## Estado real de testes e limitações

| Verificação | Resultado |
| :--- | :--- |
| BrighterScript 0.73.10 (`bunx --bun brighterscript`) em `source/` + `components/` + `manifest` | **Sem erros** |
| Build do pacote Roku (`./scripts/build.sh` → `dist/PlayMax_Roku.zip`, 24 arquivos, ~2,8 MB) | **OK** |
| `git apply --check` do patch de backend contra `PlayMax_TVMSX` | **Aplica limpo** (nenhuma alteração feita no projeto original) |
| `cargo check` + `cargo test --bins` do backend patchado em cópia `/tmp/opencode/tvmsx_check` | **OK** — compilou sem erros (3m05s) e **14/14 testes passaram** (inclui `detects_roku_tv` e `detects_roku_os_94_legacy_ua`) |
| Preview web no navegador | Fluxo ativação → Home → TV ao Vivo → Player validado; progresso salvo |
| Roku físico / emulador | **Não testado** (sem aparelho disponível) |
| Publicação na Channel Store | Depende da conta Roku Developer, assets/screenshots e revisão Roku |

O patch de backend **não tem efeito em produção até ser aplicado e o backend recompilado
e publicado** pelo responsável do `PlayMax_TVMSX`. O canal continua funcionando com o
backend atual (bootstrap parcial), mas a ativação Roku só será liberada corretamente
depois do patch (por causa do `device_type`).

---

## Estrutura do projeto

```text
PlayMax_Roku/
├── manifest                      # Roku manifest (1.0.0, ui_resolutions=hd, splash, ícones)
├── VERSION                       # 1.0.0
├── CHANGELOG.md                  # Keep a Changelog + métricas de código
├── DOCUMENTACAO_COMPLETA.md      # Documentação técnica integral
├── source/
│   ├── main.brs                  # Entrypoint roSGScreen / MainScene
│   ├── config.brs                # Configuração central + override de api_base
│   ├── utils.brs                 # Helpers (JSON, URL, listas, formatação)
│   ├── device.brs                # ChannelClientId → MAC determinístico + perfil Roku
│   ├── api.brs                   # Fila de ApiTask, headers e payload de telemetria
│   └── theme.brs                 # Paleta oficial Play Max v7
├── components/
│   ├── ApiTask.xml/.brs          # Task HTTP assíncrona (GET/POST, TLS, timeout)
│   ├── MainScene.xml/.brs        # Cenas, navegação, catálogos, ativação, favoritos
│   └── PlayerView.xml/.brs       # Player Video + HUD + gráficos + progresso
├── preview/                      # Preview web navegável (GitHub Pages)
├── backend_patch/                # Patch isolado do PlayMax_TVMSX + README + .patch
├── images/                       # Ícones, splash e logos oficiais da store
├── scripts/validate.sh           # Validação BrighterScript
└── scripts/build.sh              # Gera dist/PlayMax_Roku.zip
```

## Aplicando o patch de backend

```bash
cd /caminho/PlayMax_TVMSX
git apply --check /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
git apply /home/alaxricard/Documentos/APK/PlayMax_Roku/backend_patch/roku_backend.patch
cargo test && cargo check
# recompilar e publicar o backend
```

Detalhes em [`backend_patch/README.md`](backend_patch/README.md).

## Versionamento e releases

- `manifest`: `major_version`, `minor_version`, `build_version` (incrementar `build_version`
  a cada envio à Roku).
- `VERSION`: versão semântica exibida no app e nas releases.
- `CHANGELOG.md`: toda versão nova documentada com **Métricas de Código**.
- Release tripla via `ricard-release.sh` (GitHub `ricardtech`, GitLab `ricard-tech`,
  Forgejo `RicardTech`), anexando `dist/PlayMax_Roku.zip`.

## Documentação

- [`DOCUMENTACAO_COMPLETA.md`](DOCUMENTACAO_COMPLETA.md) — arquitetura, módulos, funções,
  contratos de API, fluxos, persistência, telemetria, testes e publicação.
- [`backend_patch/README.md`](backend_patch/README.md) — alterações e aplicação do patch.
- [`CHANGELOG.md`](CHANGELOG.md) — histórico de versões e métricas.
