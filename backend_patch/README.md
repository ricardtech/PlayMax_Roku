# Patch de backend para o Play Max Roku

Este diretório contém as alterações necessárias no **PlayMax_TVMSX** para que o canal
Roku seja reconhecido como Smart TV (Roku OS), receba o objeto `activation` no bootstrap
e envie telemetria rica ao Aptabase. **Nada em `PlayMax_TVMSX` foi modificado**: os
arquivos abaixo são cópias editadas e o patch unificado está em `roku_backend.patch`.

## Arquivos alterados

| Arquivo | Alteração |
| :--- | :--- |
| `src/services/device_detector.rs` | Detecta `Roku/DVP-...` como `brand=Roku`, `os_family=RokuOS`, `device_type=Smart TV`, `browser_engine=BrightScript`; testes `detects_roku_tv` e `detects_roku_os_94_legacy_ua`. |
| `src/services/painel_client.rs` | `PainelAuthSession` ganha `is_pending`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`, com parse defensivo e fallback. |
| `src/routes/msx.rs` | Bootstrap não autenticado retorna o objeto `activation` (`status`, `is_pending`, `blocked`, `expired`, `error`, `device_key`, `qr_code_url`, `renewal_link`, `support_whatsapp`, `package_name`); teste de UA Roku em `is_automated_bot`. |
| `src/routes/telemetry.rs` | Payload de telemetria ampliado (aparelho, mídia, bitrate, buffer, erro, extra), novos eventos mapeados (`app_open`, `play_channel`, `play_movie`, `play_series`, `speedtest_completed`, `login_error`, `device_blocked`, `device_expired`, `playback_error`, `buffer_stall`, `player_quality`, `profile_select`, `traffic`), labels `PlayMax Roku`/`top.ricardtv.roku` e envio ao Aptabase. |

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

## Por que é obrigatório

Com User-Agent Roku porém `device_type: "Desktop / Browser"`, o Painel Unificado
responde `blocked: true`, `status: "blocked_bot"` e `reason: "desktop_browser_crawler"`.
Com `device_type: "Smart TV"` o mesmo pedido retorna `200` com `is_pending: true`,
`device_code`, `device_key`, `qr_code_url` e `support_whatsapp` — permitindo a ativação
do aparelho pelo Painel.

## Validação

- `git apply --check` contra `PlayMax_TVMSX`: aplica limpo (nenhum arquivo do projeto original alterado).
- `cargo check` em cópia temporária em `/tmp/opencode/tvmsx_check` com os 4 arquivos aplicados: ver relatório no `DOCUMENTACAO_COMPLETA.md`.
