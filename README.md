# Play Max Roku

[![Versão](https://img.shields.io/badge/versão-8.0.0-e5a00d)](VERSION)
[![Roku OS](https://img.shields.io/badge/Roku%20OS-9.4%2B-000000)](manifest)
[![Canal](https://img.shields.io/badge/distribuição-Channel%20Store%20Público-e5a00d)](#publicação-na-roku-channel-store)
[![Preview](https://img.shields.io/badge/preview-testar%20no%20navegador-4db8ff)](https://ricardtech.github.io/PlayMax_Roku/preview/)
[![Métricas](https://img.shields.io/badge/ricardtech--metrics-acompanhar-2ea44f)](https://github.com/alaxricardsilva/ricardtech-metrics)

Canal nativo **Roku (BrightScript + SceneGraph)** do **Play Max**, com paridade completa de
telas em relação ao PlayMax_v7/TVMSX, tema visual preto/dourado, player HLS/MP4 com
controles reais e HUD compacto (qualidade + tráfego), ativação limpa pelo Painel v2,
MAC fixo, favoritos/histórico por usuário e telemetria PT-BR via backend.

- **Preview navegável (sem Roku):** https://ricardtech.github.io/PlayMax_Roku/preview/
- **Versão:** `8.0.0` (Roku OS 9.4+, UI 1280×720 `ui_resolutions=hd`, HD/FHD)
- **Painel v2 (auth/favoritos/progresso/versão):** `https://painel.ricardtv.top/api/v2` (override `api_base`)
- **Backend (catálogos/EPG/proxy/telemetria):** `https://pmtv.top` (override `backend_base`) — sem domínio próprio obrigatório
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

### 3. Há indicador de qualidade e tráfego no player (canal, filme, série)?
**Sim.** O `PlayerView` lê `streamInfo.measuredBitrate`, `streamInfo.streamBitrate`,
`bufferingStatus`, `position/duration` do nó nativo `Video` e exibe um **HUD compacto**
no canto superior com apenas a qualidade (`FHD`/`HD`/`SD`) e o tráfego em tempo real
(`9.9 Mbps`), atualizado a cada 1 s. Em **VOD** (filmes e episódios) a barra inferior
exibe Pausar/Iniciar (primeiro, com sprites PNG arredondados), ⏪ 10s, ⏩ 10s,
Temporadas/Episódios, Áudio, Legenda e `↩ Voltar` (último). Em **canais ao vivo** somente
`↩ Voltar` é exibido e as teclas de pausa/±10s/áudio/legenda ficam bloqueadas (apenas
Cima/Baixo/Info alternam o HUD e OK/Voltar saem do canal). As métricas continuam indo
para a telemetria (`Qualidade de Streaming`, a cada 15 s).

### 4. Precisa de domínio próprio? Quais são as URLs padrão?
**Não precisa de domínio próprio.** O padrão é:
- **Painel v2** (`apiBase`): `https://painel.ricardtv.top/api/v2` — versão do app
  (`GET /version?app_id=playmax`), autenticação (`POST /auth`), favoritos
  (`GET/POST /favorites`) e progresso (`GET/POST /progress`).
- **Backend** (`backendBase`): `https://pmtv.top` — catálogos, EPG, series-info,
  telemetria (`/api/telemetry/device`) e proxy de mídia (`/proxy/stream`).

Os dois podem ser sobrescritos sem recompilar gravando `api_base` e `backend_base` no
`roRegistrySection("PlayMaxRoku")` (ou ajustando `source/config.brs`).

### 5. Favoritos e histórico funcionam por usuário e entre aparelhos?
**Sim.** Favoritos usam `POST /favorites?profile_id=<username>` no Painel v2 com
`{profile_id, stream_id, stream_type: "live"|"movie"|"series", is_favorite}` e
`GET /favorites?profile_id=...` (envelope `data.all_ids/items/live/movie/series`); o
histórico/progresso usa `POST /progress?profile_id=...` (1 s após abrir, a cada 15 s, ao
pausar, ao buscar e ao sair) e `GET /progress?profile_id=...` (envelope `data`). O merge
considera `updated_at`/recência, então itens assistidos em **outro aparelho/app da mesma
conta** aparecem em **Histórico** e nas categorias **Continuar assistindo** de Filmes e
Séries, abrindo no minuto/ponto exato salvo (filme ou episódio). O progresso também é
persistido localmente em `roRegistrySection.progress` como resiliência offline. Pressione
`*` no controle para favoritar/desfavoritar.

### 6. Ao abrir, mostra o MAC e o envia automaticamente ao Painel v2?
**Sim.** O MAC aparece na sidebar (`MAC: ...`), na tela de ativação e em Configurações.
Na primeira abertura o app consulta `GET /version?app_id=playmax` e envia
`POST /auth` com payload Roku (`device_type="Smart TV"`, `os_family="RokuOS"`,
`device_brand="Roku"`, `platform="Roku"`, `package_name="top.ricardtv.roku"`, MAC como
`device_code`/`device_id`). O MAC também vai em `device_id` no bootstrap, catálogos, EPG,
favoritos, progresso, proxy e telemetria (`X-Device-Id`). Se o aparelho estiver pendente,
a tela limpa exibe o MAC e orienta o cliente a enviar uma foto do MAC ao suporte pelo
WhatsApp (sem número, QR ou código visíveis).

### 7. Aptabase configurado para detectar o Roku e enviar bloqueio/expirado?
**Sim.** `source/api.brs` monta o payload `8.0.0` com `Dispositivo: Smart TV/Roku`,
`Marca: Roku`, `Sistema: RokuOS`, `Pacote: top.ricardtv.roku`, `Navegador: BrightScript`,
`Versão App: 8.0.0` (`app_version`, `platform=Roku`, `device_brand=Roku`, `os_name=RokuOS`,
`device_type=Smart TV`), `device_model`, `os_version`, locale, país, conexão, SSID, IP,
UA `Roku/DVP-... (PlayMax Roku 8.0.0)`, mídia, bitrate, buffer, erros e `extra`. Eventos em PT-BR com
primeira letra maiúscula: `Abriu Aplicativo`, `Reproduziu Canal`, `Reproduziu Filme`,
`Reproduziu Série`, `Qualidade de Streaming`, `Instabilidade no Canal`,
`Erro de Reprodução`, `Acesso Bloqueado pelo Gestor de Clientes`,
`Assinatura Expirada no Gestor de Clientes` e `Acesso Bloqueado pelo CDN Proxy` (motivo
detalhado em PT-BR via `PMTrackCdnBlock` para 401/404/423/451/408/504). O
`backend_patch` amplia `telemetry.rs` para mapear esses eventos, rotular `PlayMax Roku` /
`top.ricardtv.roku` (inclusive em `report_error`) e enviar ao Aptabase.
**Depende de aplicar o patch e republicar o backend** para o enriquecimento completo.

### 8. Funciona só em HLS? Como funciona o DNS Anti-Bloqueio?
TV ao vivo é forçada para HLS (`.m3u8`) no player e passada pelo `/proxy/stream` do
`backendBase`; VOD usa HLS quando a URL é `.m3u8` e aceita MP4 quando disponível, com
failover para backups. Todos os streams passam pelo proxy HTTPS do backend, que resolve
os hosts via **DoH dual-stack IPv4 + IPv6** (`backend_patch/src/services/doh.rs`):
consulta `AAAA` e `A` em paralelo, retorna IPv6 e IPv4, usa cache Moka 10 min, failover
entre provedores e fallback ao sistema; perfis `0` Cloudflare (padrão), `1` Google,
`2` OpenDNS e `3` provedor/sistema. Em **Configurações → DNS Anti-Bloqueio** o cliente vê
o perfil/provedor atual e pode **Mudar DNS** (0→1→2→3); a escolha é persistida no
registry (`dns_profile`) e sincronizada em `POST /api/dns/preference`; diagnóstico em
`GET /api/dns/resolve`. Requisições diretas ao Painel v2 usam HTTPS.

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
navegável com dados demo, remote simulado, fluxo de ativação limpo, Home, TV ao Vivo,
Filmes, Séries, Favoritos, Histórico, player com controles reais/HUD compacto e
simulador externo de MAC real (consulta `/version` e `/auth` do Painel v2). Ele não
substitui o teste de playback real em hardware Roku.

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
| Build do pacote Roku (`./scripts/build.sh` → `dist/PlayMax_Roku.zip`) | **OK** |
| `git apply --check` do patch de backend contra `PlayMax_TVMSX` | **Aplica limpo** (nenhuma alteração feita no projeto original) |
| `cargo check` + `cargo test` do backend patchado em cópia `/tmp/opencode/tvmsx_check` | **OK** — `cargo check` sem erros e **20/20 testes passaram** (inclui Roku, DoH dual-stack IPv4/IPv6, wire/JSON/cache/perfis) |
| Preview web 8.0.0 no navegador (Chrome headless/CDP 1600×900) | Fluxos validados: Home com trilhos, sidebar auto-recolhida em TV ao Vivo/Filmes/Séries, player ao vivo somente Voltar, Esportes abrindo direto o canal transmissor, Histórico cross-device com retomada exata, Configurações DNS (ciclo + persistência), telemetria Roku 8.0.0 e logo transparente |
| Patch de backend (11 arquivos) | `git apply --check` OK; `roku_backend.patch` regenerado (913 inserções / 30 remoções) |
| Roku físico / emulador | **Não testado** (sem aparelho disponível) |
| Simulação de MAC real no preview | `GET /version` e `POST /auth` v2 com payload Roku testados; MAC de teste retornou `is_pending` (aguardando liberação no Painel) |
| Publicação na Channel Store | Depende da conta Roku Developer, assets/screenshots e revisão Roku |

O patch de backend **não tem efeito em produção até ser aplicado e o backend recompilado
e publicado** pelo responsável do `PlayMax_TVMSX`. O canal continua funcionando com o
backend atual (bootstrap parcial), mas a ativação Roku só será liberada corretamente
depois do patch (por causa do `device_type`).

---

## Estrutura do projeto

```text
PlayMax_Roku/
├── manifest                      # Roku manifest (8.0.0, ui_resolutions=hd, splash, ícones)
├── VERSION                       # 8.0.0
├── CHANGELOG.md                  # Keep a Changelog + métricas de código
├── DOCUMENTACAO_COMPLETA.md      # Documentação técnica integral
├── source/
│   ├── main.brs                  # Entrypoint roSGScreen / MainScene
│   ├── config.brs                # Configuração central + overrides api_base/backend_base
│   ├── utils.brs                 # Helpers (JSON, URL, listas, datas BR, formatação)
│   ├── device.brs                # ChannelClientId → MAC determinístico + perfil Roku
│   ├── api.brs                   # Fila de ApiTask, headers, telemetria PT-BR e bloqueio CDN
│   └── theme.brs                 # Paleta oficial Play Max v7
├── components/
│   ├── ApiTask.xml/.brs          # Task HTTP assíncrona (GET/POST, TLS, timeout)
│   ├── MainScene.xml/.brs        # Cenas limpas, navegação, catálogos, ativação, favoritos
│   └── PlayerView.xml/.brs       # Player Video + HUD compacto + controles + progresso
├── preview/                      # Preview web navegável (GitHub Pages)
├── backend_patch/                # Patch isolado do PlayMax_TVMSX (inclui DoH) + README + .patch
├── images/                       # Ícones, splash e logos oficiais da store
├── scripts/validate.sh           # Validação BrighterScript
└── scripts/build.sh              # Gera dist/PlayMax_Roku.zip
```

## Aplicando o patch de backend

O patch inclui detecção Roku, `activation`, telemetria PT-BR reforçada para Roku 8.0.0, DoH dual-stack IPv4+IPv6 e preferência de DNS em runtime (`DOH_PROFILE=0..3`, padrão `0` Cloudflare; `GET/POST /api/dns/preference`).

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
