' Play Max Roku - controle principal da cena (Home, TV ao Vivo, Filmes, Series, Esportes, Favoritos, Historico, Busca, Config)
sub init()
    m.cfg = PMConfig()
    m.identity = PMGetIdentity(m.cfg)
    m.device = PMGetDeviceProfile(m.cfg, m.identity)
    m.profileId = ""
    m.authenticated = false
    m.activationPending = false
    m.bootLoading = false
    m.pendingRequests = 0
    m.appOpenedTracked = false
    m.telemetryCount = 0

    m.page = "home"
    m.focusArea = "sidebar"
    m.liveCat = "all"
    m.vodCat = "all"
    m.seriesCat = "all"
    m.seriesView = "list"
    m.seriesDetail = invalid
    m.seriesEpisodes = []
    m.searchQuery = ""
    m.searchItems = []
    m.homeItems = []
    m.liveItems = []
    m.vodItems = []
    m.seriesItems = []
    m.favItems = []
    m.historyItems = []
    m.sportItems = []
    m.favorites = {}
    m.progressMap = {}
    m.epgCache = {}
    m.liveCats = []
    m.channels = []
    m.vodCats = []
    m.vods = []
    m.seriesCats = []
    m.series = []
    m.games = []
    m.lastChannelId = ""
    m.watchedLive = []
    m.telemetrySent = {}
    m.failMessage = ""

    m.sidebar = m.top.findNode("sidebar")
    m.sideMac = m.top.findNode("sideMac")
    m.sideApi = m.top.findNode("sideApi")
    m.sideUser = m.top.findNode("sideUser")
    m.sideHint = m.top.findNode("sideHint")
    m.topTitle = m.top.findNode("topTitle")
    m.topUser = m.top.findNode("topUser")
    m.topClock = m.top.findNode("topClock")
    m.homeGroup = m.top.findNode("homeGroup")
    m.homeTitle = m.top.findNode("homeTitle")
    m.homeSub = m.top.findNode("homeSub")
    m.homeStats = m.top.findNode("homeStats")
    m.homeList = m.top.findNode("homeList")
    m.homeDetail = m.top.findNode("homeDetail")
    m.catalogGroup = m.top.findNode("catalogGroup")
    m.catTitle = m.top.findNode("catTitle")
    m.catSub = m.top.findNode("catSub")
    m.catList = m.top.findNode("catList")
    m.itemList = m.top.findNode("itemList")
    m.posterGrid = m.top.findNode("posterGrid")
    m.detailLabel = m.top.findNode("detailLabel")
    m.activationGroup = m.top.findNode("activationGroup")
    m.actTitle = m.top.findNode("actTitle")
    m.actMac = m.top.findNode("actMac")
    m.actKey = m.top.findNode("actKey")
    m.actStatus = m.top.findNode("actStatus")
    m.actSteps = m.top.findNode("actSteps")
    m.qrPoster = m.top.findNode("qrPoster")
    m.qrCaption = m.top.findNode("qrCaption")
    m.searchGroup = m.top.findNode("searchGroup")
    m.searchHint = m.top.findNode("searchHint")
    m.searchBox = m.top.findNode("searchBox")
    m.searchResults = m.top.findNode("searchResults")
    m.settingsGroup = m.top.findNode("settingsGroup")
    m.settingsLeft = m.top.findNode("settingsLeft")
    m.settingsRight = m.top.findNode("settingsRight")
    m.settingsList = m.top.findNode("settingsList")
    m.playerView = m.top.findNode("playerView")
    m.pollTimer = m.top.findNode("pollTimer")

    PMSetListItems(m.sidebar, ["Início", "TV ao Vivo", "Filmes", "Séries", "Esportes", "Favoritos", "Histórico", "Buscar", "Configurações"], invalid)
    m.sidebar.jumpToItem = 0
    m.sidebar.observeField("itemSelected", "onSidebarSelected")
    m.homeList.observeField("itemSelected", "onHomeSelected")
    m.catList.observeField("itemSelected", "onCatSelected")
    m.itemList.observeField("itemSelected", "onItemSelected")
    m.itemList.observeField("itemFocused", "onItemFocused")
    m.searchBox.observeField("text", "onSearchText")
    m.searchResults.observeField("itemSelected", "onSearchSelected")
    m.settingsList.observeField("itemSelected", "onSettingsSelected")
    m.playerView.observeField("closed", "onPlayerClosed")
    m.pollTimer.observeField("fire", "onPoll")

    m.sideMac.text = "MAC: " + m.device.mac
    m.sideApi.text = m.cfg.apiBase
    m.sideUser.text = "Convidado"
    m.homeTitle.text = "Bem-vindo ao Play Max"
    m.homeSub.text = "Roku Edition · " + PMDeviceSummary(m.device)
    m.actTitle.text = "Ative seu Play Max"

    loadLocalState()
    updateClock()
    m.homeDetail.text = "Pressione OK ou para a direita para navegar."
    m.sidebar.setFocus(true)
    m.focusArea = "sidebar"
    requestBootstrap()
end sub

' ---------- Estado local ----------
sub loadLocalState()
    reg = CreateObject("roRegistrySection", m.cfg.registrySection)
    if reg.Exists("last_channel") then m.lastChannelId = reg.Read("last_channel")
    if reg.Exists("watched_live") then
        raw = reg.Read("watched_live")
        if raw <> "" then
            parsed = ParseJson(raw)
            if PMIsArray(parsed) then m.watchedLive = parsed
        end if
    end if
    reloadLocalProgress()
end sub

sub reloadLocalProgress()
    map = {}
    reg = CreateObject("roRegistrySection", m.cfg.registrySection)
    if reg.Exists("progress") then
        raw = reg.Read("progress")
        if raw <> "" then
            parsed = ParseJson(raw)
            if PMIsAA(parsed) then map = parsed
        end if
    end if
    m.progressMap = map
end sub

function progressEntry(key as String) as Dynamic
    if PMIsAA(m.progressMap) and m.progressMap.DoesExist(key) then
        e = m.progressMap[key]
        if PMIsAA(e) then return e
    end if
    return invalid
end function

function progressPercent(key as String) as Integer
    e = progressEntry(key)
    if e = invalid then return 0
    t = PMFloat(PMGetAA(e, "time", 0), 0)
    d = PMFloat(PMGetAA(e, "duration", 0), 0)
    if d <= 0 then return 0
    return Int(PMClamp((t / d) * 100, 0, 100))
end function

sub rememberChannel(id as String)
    if id = "" then return
    m.lastChannelId = id
    reg = CreateObject("roRegistrySection", m.cfg.registrySection)
    reg.Write("last_channel", id)
    nextList = [id]
    for each it in m.watchedLive
        sid = PMToStr(it)
        if sid <> id and nextList.Count() < 20 then nextList.Push(sid)
    end for
    m.watchedLive = nextList
    reg.Write("watched_live", FormatJson(m.watchedLive))
    reg.Flush()
end sub

' ---------- Relogio e polling ----------
sub updateClock()
    m.topClock.text = PMNowLabel()
    if m.authenticated then
        m.sideUser.text = m.profileId
        status = PMToStr(PMGetAA(PMGetAA(m.bootstrap, "account", {}), "status", "Ativo"))
        m.topUser.text = m.profileId + " · " + status + " · v" + m.cfg.version
    end if
end sub

sub onPoll()
    updateClock()
    if m.activationPending and not m.bootLoading then
        requestBootstrap()
    end if
end sub

' ---------- Bootstrap / ativacao ----------
sub requestBootstrap()
    if m.bootLoading then return
    m.bootLoading = true
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/bootstrap", { device_id: m.device.mac })
    PMApiGet(m.top, "onBootstrapResponse", url, PMApiHeaders(m.cfg, m.device), { type: "bootstrap" })
end sub

function popTask(ev as Object) as Dynamic
    task = ev.GetRoSGNode()
    if task = invalid then return invalid
    resp = task.response
    try
        m.top.removeChild(task)
    catch e
        print "removeChild bootstrap: "; e
    end try
    return resp
end function

sub onBootstrapResponse(ev as Object)
    m.bootLoading = false
    task = ev.GetRoSGNode()
    if task = invalid then return
    resp = task.response
    m.top.removeChild(task)
    if not PMIsAA(resp) then return
    if not PMGetAA(resp, "ok", false) then
        m.topUser.text = "Sem conexão com a API · nova tentativa em 8s"
        if not m.authenticated then showOfflineState(PMToStr(PMGetAA(resp, "error", "Erro de rede")))
        return
    end if
    data = PMGetAA(resp, "parsed", invalid)
    if not PMIsAA(data) then return
    handleBootstrap(data)
end sub

sub showOfflineState(msg as String)
    m.page = "activation"
    m.activationGroup.visible = true
    m.homeGroup.visible = false
    m.catalogGroup.visible = false
    m.searchGroup.visible = false
    m.settingsGroup.visible = false
    m.actMac.text = "MAC: " + m.device.mac
    m.actKey.text = "Código: aguardando servidor"
    m.actStatus.text = "Sem conexão com o servidor"
    m.actSteps.text = "Não foi possível falar com " + m.cfg.apiBase + " (" + msg + ")." + Chr(10) + Chr(10) + "Verifique a internet da TV. O app tenta novamente a cada 8 segundos." + Chr(10) + Chr(10) + "MAC enviado: " + m.device.mac
    m.qrPoster.uri = ""
    m.qrCaption.text = ""
end sub

sub handleBootstrap(data as Object)
    m.bootstrap = data
    account = PMGetAA(data, "account", {})
    username = PMToStr(PMGetAA(account, "username", ""))
    isAuth = PMGetAA(data, "authenticated", false)
    wasAuth = m.authenticated
    m.profileId = username

    if not isAuth then
        m.authenticated = false
        m.activationPending = true
        act = PMGetAA(data, "activation", invalid)
        if not PMIsAA(act) then act = {}
        m.activation = act
        showActivation(act, account, data)
        return
    end if

    m.authenticated = true
    m.activationPending = false
    m.liveCats = mergeCategoryList(PMGetAA(data, "live_categories", []))
    m.channels = mergeCatalogList(PMGetAA(data, "channels", []))
    m.vodCats = mergeCategoryList(PMGetAA(data, "vod_categories", []))
    m.vods = mergeCatalogList(PMGetAA(data, "vods", []))
    m.seriesCats = mergeCategoryList(PMGetAA(data, "series_categories", []))
    m.series = mergeCatalogList(PMGetAA(data, "series", []))
    m.games = mergeCatalogList(PMGetAA(data, "games", []))

    m.sideUser.text = m.profileId
    m.topUser.text = m.profileId + " · " + PMToStr(PMGetAA(account, "status", "Ativo")) + " · v" + m.cfg.version

    if m.channels.Count() = 0 then requestLiveCatalog()
    if m.vods.Count() = 0 then requestVodCatalog()
    if m.series.Count() = 0 then requestSeriesCatalog()
    requestFavorites()
    requestProgress()

    if not m.appOpenedTracked then
        m.appOpenedTracked = true
        sendTelemetry("app_open", { screen: "Home", media_type: "app", player_state: "open" })
    end if

    if not wasAuth then
        m.page = "home"
        m.seriesView = "list"
        showPage("home", true)
    else
        renderCurrentPage()
    end if
end sub

sub showActivation(act as Object, account as Object, data as Object)
    m.page = "activation"
    m.activationGroup.visible = true
    m.homeGroup.visible = false
    m.catalogGroup.visible = false
    m.searchGroup.visible = false
    m.settingsGroup.visible = false
    m.topTitle.text = "Ativação do Roku"
    m.topUser.text = "Aguardando liberação no Painel Unificado"
    m.actTitle.text = "Ative seu Play Max"
    m.actMac.text = "MAC: " + m.device.mac
    deviceKey = PMToStr(PMGetAA(act, "device_key", PMGetAA(act, "device_code", "")))
    deviceCode = PMToStr(PMGetAA(act, "device_code", deviceKey))
    key = deviceKey
    if key = "" then key = deviceCode
    if key = "" then key = m.device.mac
    m.actKey.text = "Código: " + key
    status = PMToStr(PMGetAA(account, "status", ""))
    blocked = PMGetAA(act, "blocked", false)
    expired = PMGetAA(act, "expired", false)
    sl = LCase(status)
    if Instr(1, sl, "bloq") > 0 then blocked = true
    if Instr(1, sl, "expir") > 0 then expired = true
    if blocked then
        m.actStatus.text = "Dispositivo BLOQUEADO pelo Gestor de Clientes"
    else if expired then
        m.actStatus.text = "Assinatura EXPIRADA"
    else
        m.actStatus.text = "Aguardando liberação no Painel Unificado"
    end if
    painel = PMToStr(PMGetAA(data, "painel_url", PMGetAA(m.cfg, "painelUrl", "")))
    if painel = "" then painel = PMToStr(m.cfg.painelUrl)
    renewal = PMToStr(PMGetAA(act, "renewal_link", ""))
    whats = PMToStr(PMGetAA(act, "support_whatsapp", ""))
    steps = "1. Abra o Painel Unificado: " + painel + Chr(10)
    steps = steps + "2. Informe o código " + key + " ou o MAC " + m.device.mac + Chr(10)
    steps = steps + "3. Escaneie o QR Code ao lado (quando disponível)" + Chr(10)
    if renewal <> "" then steps = steps + "4. Renovação: " + renewal + Chr(10)
    if whats <> "" then steps = steps + "5. Suporte WhatsApp: " + whats + Chr(10)
    steps = steps + Chr(10) + "O aparelho é identificado de forma permanente pelo MAC derivado do ChannelClientId. Esta tela atualiza automaticamente a cada 8 segundos."
    m.actSteps.text = steps
    qr = PMToStr(PMGetAA(act, "qr_code_url", ""))
    if Left(qr, 4) = "http" then
        m.qrPoster.uri = qr
        m.qrCaption.text = "Escaneie para liberar este aparelho"
    else
        m.qrPoster.uri = ""
        m.qrCaption.text = "QR Code disponível no Painel Unificado"
    end if

    evt = ""
    if blocked then
        evt = "device_blocked"
    else if expired then
        evt = "device_expired"
    end if
    if evt <> "" and not m.telemetrySent.DoesExist(evt) then
        m.telemetrySent[evt] = true
        sendTelemetry(evt, { screen: "Ativacao", device_key: key, player_state: evt, error_code: UCase(evt), error_message: status })
    end if
    m.top.setFocus(true)
    m.focusArea = "sidebar"
end sub

function mergeCategoryList(v as Dynamic) as Object
    out = []
    if not PMIsArray(v) then return out
    for each it in v
        if PMIsAA(it) then
            id = PMToStr(PMGetAA(it, "id", PMGetAA(it, "category_id", "")))
            nm = PMToStr(PMGetAA(it, "name", PMGetAA(it, "title", id)))
            if id <> "" then out.Push({ id: id, name: nm })
        else if PMToStr(it) <> "" then
            out.Push({ id: PMToStr(it), name: PMToStr(it) })
        end if
    end for
    return out
end function

function mergeCatalogList(v as Dynamic) as Object
    out = []
    if PMIsArray(v) then
        for each it in v
            if PMIsAA(it) then out.Push(it)
        end for
    end if
    return out
end function

' ---------- Requisicoes de catalogo / favoritos / progresso ----------
sub requestLiveCatalog()
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/catalog/live", { device_id: m.device.mac })
    PMApiGet(m.top, "onLiveCatalogResponse", url, PMApiHeaders(m.cfg, m.device), { type: "live_catalog" })
end sub

sub requestVodCatalog()
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/catalog/vod", { device_id: m.device.mac })
    PMApiGet(m.top, "onVodCatalogResponse", url, PMApiHeaders(m.cfg, m.device), { type: "vod_catalog" })
end sub

sub requestSeriesCatalog()
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/catalog/series", { device_id: m.device.mac })
    PMApiGet(m.top, "onSeriesCatalogResponse", url, PMApiHeaders(m.cfg, m.device), { type: "series_catalog" })
end sub

sub requestFavorites()
    if m.profileId = "" then return
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/favorites", { profile_id: m.profileId })
    PMApiGet(m.top, "onFavoritesResponse", url, PMApiHeaders(m.cfg, m.device), { type: "favorites_get" })
end sub

sub requestProgress()
    if m.profileId = "" then return
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/progress", { profile_id: m.profileId })
    PMApiGet(m.top, "onProgressResponse", url, PMApiHeaders(m.cfg, m.device), { type: "progress_get" })
end sub

sub onLiveCatalogResponse(ev as Object)
    resp = popTask(ev)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then return
    d = PMGetAA(resp, "parsed", invalid)
    if not PMIsAA(d) then return
    m.liveCats = mergeCategoryList(PMGetAA(d, "live_categories", []))
    m.channels = mergeCatalogList(PMGetAA(d, "channels", []))
    if m.page = "live" or m.page = "home" then renderCurrentPage()
end sub

sub onVodCatalogResponse(ev as Object)
    resp = popTask(ev)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then return
    d = PMGetAA(resp, "parsed", invalid)
    if not PMIsAA(d) then return
    m.vodCats = mergeCategoryList(PMGetAA(d, "vod_categories", []))
    m.vods = mergeCatalogList(PMGetAA(d, "vods", []))
    if m.page = "vod" or m.page = "home" then renderCurrentPage()
end sub

sub onSeriesCatalogResponse(ev as Object)
    resp = popTask(ev)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then return
    d = PMGetAA(resp, "parsed", invalid)
    if not PMIsAA(d) then return
    m.seriesCats = mergeCategoryList(PMGetAA(d, "series_categories", []))
    m.series = mergeCatalogList(PMGetAA(d, "series", []))
    if m.page = "series" or m.page = "home" then renderCurrentPage()
end sub

sub onFavoritesResponse(ev as Object)
    resp = popTask(ev)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then return
    d = PMGetAA(resp, "parsed", invalid)
    if not PMIsAA(d) then return
    applyFavorites(d)
    if m.page = "favorites" then renderCurrentPage()
    if m.page = "live" or m.page = "vod" or m.page = "series" then updateDetailForFocused()
end sub

sub applyFavorites(d as Object)
    m.favorites = {}
    items = PMGetAA(d, "items", invalid)
    if PMIsArray(items) then
        for each it in items
            if PMIsAA(it) then addFavoriteKey(PMToStr(PMGetAA(it, "item_type", PMGetAA(it, "stream_type", ""))), PMToStr(PMGetAA(it, "item_id", PMGetAA(it, "stream_id", ""))))
        end for
    end if
    groups = [[ "live", "live" ], [ "movie", "movie" ], [ "vod", "vod" ], [ "series", "series" ]]
    for each g in groups
        arr = PMGetAA(d, g[0], invalid)
        if PMIsArray(arr) then
            for each it in arr
                if PMIsAA(it) then
                    addFavoriteKey(g[1], PMToStr(PMGetAA(it, "item_id", PMGetAA(it, "id", PMGetAA(it, "stream_id", "")))))
                else if PMToStr(it) <> "" then
                    addFavoriteKey(g[1], PMToStr(it))
                end if
            end for
        end if
    end for
end sub

sub addFavoriteKey(tp as String, id as String)
    if tp = "" or id = "" then return
    t = LCase(tp)
    if t = "movie" or t = "vod" then t = "vod"
    if t = "serie" then t = "series"
    m.favorites[t + ":" + id] = true
end sub

function isFav(typeKey as String, id as String) as Boolean
    if id = "" then return false
    if m.favorites.DoesExist(typeKey + ":" + id) then return true
    if typeKey = "vod" and m.favorites.DoesExist("movie:" + id) then return true
    if typeKey = "movie" and m.favorites.DoesExist("vod:" + id) then return true
    return false
end function

function isFavLive(ch as Object) as Boolean
    if isFav("live", PMToStr(PMGetAA(ch, "id", ""))) then return true
    vs = PMGetAA(ch, "variants", invalid)
    if PMIsArray(vs) then
        for each v in vs
            if PMIsAA(v) then
                if isFav("live", PMToStr(PMGetAA(v, "id", ""))) then return true
            end if
        end for
    end if
    return false
end function

function isFavVod(v as Object) as Boolean
    return isFav("vod", PMToStr(PMGetAA(v, "id", "")))
end function

function isFavSeries(s as Object) as Boolean
    return isFav("series", PMToStr(PMGetAA(s, "id", "")))
end function

sub onProgressResponse(ev as Object)
    resp = popTask(ev)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then return
    d = PMGetAA(resp, "parsed", invalid)
    if PMIsAA(d) then mergeServerProgress(d)
    if m.page = "history" or m.page = "vod" or m.page = "series" then renderCurrentPage()
end sub

sub mergeServerProgress(d as Object)
    items = PMGetAA(d, "items", invalid)
    if not PMIsArray(items) then
        if PMIsAA(d) then
            seed = []
            for each k in d
                v = d[k]
                if PMIsAA(v) then
                    if v.DoesExist("current_time") or v.DoesExist("time") then
                        nv = cloneAA(v)
                        if not nv.DoesExist("key") then nv["key"] = PMToStr(k)
                        seed.Push(nv)
                    end if
                end if
            end for
            items = seed
        end if
    end if
    if not PMIsArray(items) then return
    for each it in items
        if not PMIsAA(it) then continue for
        tp = LCase(PMToStr(PMGetAA(it, "stream_type", PMGetAA(it, "item_type", ""))))
        t = PMFloat(PMGetAA(it, "current_time", PMGetAA(it, "time", 0)), 0)
        dur = PMFloat(PMGetAA(it, "duration", 0), 0)
        if t > 86400 then t = t / 1000.0
        if dur > 86400 then dur = dur / 1000.0
        if t < 1 then continue for
        sid = PMToStr(PMGetAA(it, "series_id", PMGetAA(it, "stream_id", PMGetAA(it, "item_id", ""))))
        if sid = "0" then sid = PMToStr(PMGetAA(it, "stream_id", PMGetAA(it, "item_id", "")))
        season = PMToStr(PMGetAA(it, "season_num", PMGetAA(it, "season", "")))
        epnum = PMToStr(PMGetAA(it, "episode_num", PMGetAA(it, "episode", "")))
        key = ""
        if tp = "movie" or tp = "vod" then
            key = "vod:" + PMToStr(PMGetAA(it, "stream_id", PMGetAA(it, "item_id", "")))
        else if tp = "live" then
            continue for
        else if tp = "series" or tp = "episode" then
            if season <> "" and epnum <> "" and season <> "0" and epnum <> "0" then
                key = "ep:" + sid + ":" + season + ":" + epnum
            else
                key = "series:" + sid
            end if
        end if
        if key <> "" then
            completed = PMGetAA(it, "completed", false)
            cur = m.progressMap[key]
            if not PMIsAA(cur) or t > PMFloat(PMGetAA(cur, "time", 0), 0) then
                m.progressMap[key] = { time: Int(t), duration: Int(dur), completed: completed }
            end if
        end if
    end for
end sub

function cloneAA(src as Object) as Object
    out = {}
    if PMIsAA(src) then
        for each k in src
            out[k] = src[k]
        end for
    end if
    return out
end function

' ---------- Navegacao / foco ----------
function sidebarPages() as Object
    return ["home", "live", "vod", "series", "sports", "favorites", "history", "search", "settings"]
end function

sub onSidebarSelected(ev as Object)
    idx = m.sidebar.itemSelected
    pages = sidebarPages()
    if idx < 0 or idx >= pages.Count() then return
    page = pages[idx]
    if page = "series" then
        m.seriesView = "list"
        m.seriesDetail = invalid
    end if
    showPage(page, true)
end sub

sub showPage(page as String, focusMainFlag as Boolean)
    if not m.authenticated and page <> "settings" then
        if m.authenticated = false and m.page = "activation" then return
        return
    end if
    m.page = page
    m.homeGroup.visible = (page = "home")
    m.catalogGroup.visible = (page = "live" or page = "vod" or page = "series" or page = "sports" or page = "favorites" or page = "history")
    m.activationGroup.visible = false
    m.searchGroup.visible = (page = "search")
    m.settingsGroup.visible = (page = "settings")
    if page = "home" then m.topTitle.text = "Início"
    if page = "live" then m.topTitle.text = "TV ao Vivo"
    if page = "vod" then m.topTitle.text = "Filmes"
    if page = "series" then m.topTitle.text = "Séries"
    if page = "sports" then m.topTitle.text = "Esportes"
    if page = "favorites" then m.topTitle.text = "Favoritos"
    if page = "history" then m.topTitle.text = "Histórico & Continuar"
    if page = "search" then m.topTitle.text = "Buscar"
    if page = "settings" then m.topTitle.text = "Configurações"
    renderPageData()
    if focusMainFlag then
        if page = "search" then
            m.searchBox.setFocus(true)
            m.focusArea = "main"
        else if page = "settings" then
            m.settingsList.setFocus(true)
            m.focusArea = "main"
        else if page = "home" then
            m.homeList.setFocus(true)
            m.focusArea = "main"
        else
            m.itemList.setFocus(true)
            m.focusArea = "main"
        end if
    end if
end sub

sub renderCurrentPage()
    if not m.authenticated then return
    renderPageData()
    restoreFocus()
end sub

sub renderPageData()
    if m.page = "home" then renderHome()
    if m.page = "live" then renderLive()
    if m.page = "vod" then renderVod()
    if m.page = "series" then renderSeries()
    if m.page = "sports" then renderSports()
    if m.page = "favorites" then renderFavorites()
    if m.page = "history" then renderHistory()
    if m.page = "search" then renderSearch()
    if m.page = "settings" then renderSettings()
end sub

sub restoreFocus()
    if m.page = "search" then
        if m.focusArea <> "main" then m.searchBox.setFocus(true)
        return
    end if
    if m.page = "settings" then
        m.settingsList.setFocus(true)
        return
    end if
    if m.page = "home" then
        if m.focusArea = "sidebar" then m.sidebar.setFocus(true) else m.homeList.setFocus(true)
        return
    end if
    if m.focusArea = "cat" and m.catList.visible then
        m.catList.setFocus(true)
    else
        m.focusArea = "main"
        m.itemList.setFocus(true)
    end if
end sub

sub focusSidebar()
    m.focusArea = "sidebar"
    m.sidebar.setFocus(true)
end sub

sub focusCat()
    if not m.catList.visible then
        focusSidebar()
        return
    end if
    m.focusArea = "cat"
    m.catList.setFocus(true)
end sub

sub focusMain()
    if m.page = "search" then
        m.searchBox.setFocus(true)
    else if m.page = "settings" then
        m.settingsList.setFocus(true)
    else if m.page = "home" then
        m.homeList.setFocus(true)
    else if m.page = "activation" then
        m.top.setFocus(true)
        return
    else
        m.itemList.setFocus(true)
    end if
    m.focusArea = "main"
end sub

' ---------- Renderizadores ----------
sub renderHome()
    entries = []
    labels = []
    m.homeTitle.text = "Bem-vindo, " + m.profileId
    m.homeSub.text = "Roku Edition · " + PMDeviceSummary(m.device) + " · " + m.cfg.apiBase
    m.homeStats.text = m.channels.Count().ToStr() + " canais · " + m.vods.Count().ToStr() + " filmes · " + m.series.Count().ToStr() + " séries · " + m.games.Count().ToStr() + " jogos hoje · " + m.favorites.Count().ToStr() + " favoritos"
    m.catList.visible = false

    lastCh = findChannel(m.lastChannelId)
    if lastCh <> invalid then
        entries.Push({ kind: "live", item: lastCh })
        labels.Push("Assistir agora · " + PMToStr(PMGetAA(lastCh, "name", "Canal")) + " (último canal)")
    end if

    count = 0
    for each v in m.vods
        key = "vod:" + PMToStr(PMGetAA(v, "id", ""))
        e = progressEntry(key)
        if e <> invalid and not PMGetAA(e, "completed", false) and PMGetAA(e, "time", 0) >= 10 then
            entries.Push({ kind: "vod", item: v })
            labels.Push("Continuar filme · " + PMToStr(PMGetAA(v, "title", "")) + " · " + progressPercent(key).ToStr() + "%")
            count = count + 1
            if count >= 6 then exit for
        end if
    end for

    entries.Push({ kind: "nav", page: "live", title: "TV ao Vivo" })
    labels.Push("TV ao Vivo · " + m.channels.Count().ToStr() + " canais")
    entries.Push({ kind: "nav", page: "vod", title: "Filmes" })
    labels.Push("Filmes · " + m.vods.Count().ToStr() + " títulos")
    entries.Push({ kind: "nav", page: "series", title: "Séries" })
    labels.Push("Séries · " + m.series.Count().ToStr() + " títulos")
    entries.Push({ kind: "nav", page: "sports", title: "Esportes" })
    labels.Push("Esportes · Jogos do Dia")
    entries.Push({ kind: "nav", page: "favorites", title: "Favoritos" })
    labels.Push("Favoritos · " + m.favorites.Count().ToStr() + " itens")
    entries.Push({ kind: "nav", page: "history", title: "Histórico" })
    labels.Push("Histórico & Continuar assistindo")
    entries.Push({ kind: "nav", page: "settings", title: "Configurações" })
    labels.Push("Configurações & Diagnóstico")

    m.homeItems = entries
    PMSetListItems(m.homeList, labels, invalid)
    m.homeList.jumpToItem = 0
    ch = lastCh
    if ch <> invalid then
        m.homeDetail.text = "Último canal: " + PMToStr(PMGetAA(ch, "name", "")) + Chr(10) + "MAC enviado ao Painel: " + m.device.mac + Chr(10) + Chr(10) + "Use as setas para navegar e OK para abrir. Pressione * em canais, filmes ou séries para favoritar."
    else
        m.homeDetail.text = "MAC deste aparelho: " + m.device.mac + Chr(10) + "Plataforma: " + m.device.userAgent + Chr(10) + Chr(10) + "Escolha TV ao Vivo, Filmes ou Séries. Pressione * para favoritar e BACK para voltar à barra lateral."
    end if
end sub

sub renderLive()
    m.catTitle.text = "TV ao Vivo"
    m.seriesView = "list"
    cats = []
    labels = []
    cats.Push({ id: "all", name: "Todos" })
    cats.Push({ id: "jogos", name: "Jogos do Dia" })
    cats.Push({ id: "watched", name: "Assistidos" })
    cats.Push({ id: "favorites", name: "Favoritos" })
    for each c in m.liveCats
        cats.Push({ id: PMToStr(PMGetAA(c, "id", "")), name: PMToStr(PMGetAA(c, "name", PMToStr(PMGetAA(c, "id", "")))) })
    end for
    selIdx = 0
    for i = 0 to cats.Count() - 1
        labels.Push(PMToStr(cats[i].name))
        if PMToStr(cats[i].id) = m.liveCat then selIdx = i
    end for
    m.catList.visible = true
    PMSetListItems(m.catList, labels, invalid)
    m.catList.jumpToItem = selIdx

    items = []
    for each ch in m.channels
        cid = PMToStr(PMGetAA(ch, "category_id", ""))
        keep = false
        if m.liveCat = "all" then
            keep = true
        else if m.liveCat = "favorites" then
            keep = isFavLive(ch)
        else if m.liveCat = "watched" then
            keep = PMListHas(m.watchedLive, PMToStr(PMGetAA(ch, "id", "")))
        else if m.liveCat = "jogos" then
            keep = channelPlaysToday(ch)
        else
            keep = (cid = m.liveCat)
        end if
        if keep then items.Push(ch)
    end for

    if m.liveCat = "all" and m.lastChannelId <> "" then
        sorted = []
        for each ch in items
            if PMToStr(PMGetAA(ch, "id", "")) = m.lastChannelId then sorted.Push(ch)
        end for
        for each ch in items
            if PMToStr(PMGetAA(ch, "id", "")) <> m.lastChannelId then sorted.Push(ch)
        end for
        items = sorted
    end if

    m.liveItems = items
    itemLabels = []
    for each ch in items
        prefix = ""
        if PMToStr(PMGetAA(ch, "id", "")) = m.lastChannelId then prefix = "ATUAL · "
        st = prefix + PMToStr(PMGetAA(ch, "name", "Canal"))
        q = PMToStr(PMGetAA(ch, "quality", ""))
        if q <> "" then st = st + " · " + q
        if isFavLive(ch) then st = st + " · FAV"
        itemLabels.Push(st)
    end for
    if itemLabels.Count() = 0 then itemLabels.Push("Nenhum canal nesta categoria")
    m.catSub.text = items.Count().ToStr() + " canais · categoria " + liveCatName(cats)
    PMSetListItems(m.itemList, itemLabels, invalid)
    m.itemList.jumpToItem = 0
    if items.Count() > 0 then
        showChannelDetail(items[0])
    else
        m.detailLabel.text = "Nenhum canal encontrado nesta categoria."
    end if
end sub

function liveCatName(cats as Object) as String
    if PMIsArray(cats) then
        for each c in cats
            if PMToStr(c.id) = m.liveCat then return PMToStr(c.name)
        end for
    end if
    return m.liveCat
end function

function channelPlaysToday(ch as Object) as Boolean
    if not PMIsArray(m.games) then return false
    nm = LCase(PMToStr(PMGetAA(ch, "name", "")))
    for each g in m.games
        t1 = LCase(PMToStr(PMGetAA(g, "time1", "")))
        t2 = LCase(PMToStr(PMGetAA(g, "time2", "")))
        if t1 <> "" and Instr(1, nm, t1) > 0 then return true
        if t2 <> "" and Instr(1, nm, t2) > 0 then return true
    end for
    return false
end function

sub renderVod()
    m.catTitle.text = "Filmes"
    m.seriesView = "list"
    cats = []
    labels = []
    cats.Push({ id: "all", name: "Todos" })
    cats.Push({ id: "favorites", name: "Favoritos" })
    for each c in m.vodCats
        cats.Push({ id: PMToStr(PMGetAA(c, "id", "")), name: PMToStr(PMGetAA(c, "name", PMToStr(PMGetAA(c, "id", "")))) })
    end for
    selIdx = 0
    for i = 0 to cats.Count() - 1
        labels.Push(PMToStr(cats[i].name))
        if PMToStr(cats[i].id) = m.vodCat then selIdx = i
    end for
    m.catList.visible = true
    PMSetListItems(m.catList, labels, invalid)
    m.catList.jumpToItem = selIdx

    items = []
    for each v in m.vods
        keep = false
        if m.vodCat = "all" then
            keep = true
        else if m.vodCat = "favorites" then
            keep = isFavVod(v)
        else
            keep = (PMToStr(PMGetAA(v, "category_id", "")) = m.vodCat)
        end if
        if keep then items.Push(v)
    end for
    m.vodItems = items
    itemLabels = []
    for each v in items
        st = PMToStr(PMGetAA(v, "title", "Filme"))
        yr = PMToStr(PMGetAA(v, "year", ""))
        if yr <> "" then st = st + " · " + yr
        q = PMToStr(PMGetAA(v, "quality", ""))
        if q <> "" then st = st + " · " + q
        pct = progressPercent("vod:" + PMToStr(PMGetAA(v, "id", "")))
        if pct > 0 and pct < 100 then st = st + " · " + pct.ToStr() + "%"
        if isFavVod(v) then st = st + " · FAV"
        itemLabels.Push(st)
    end for
    if itemLabels.Count() = 0 then itemLabels.Push("Nenhum filme nesta categoria")
    m.catSub.text = items.Count().ToStr() + " filmes · categoria " + catName(cats, m.vodCat)
    PMSetListItems(m.itemList, itemLabels, invalid)
    m.itemList.jumpToItem = 0
    if items.Count() > 0 then showVodDetail(items[0]) else m.detailLabel.text = "Nenhum filme encontrado."
end sub

function catName(cats as Object, id as String) as String
    if PMIsArray(cats) then
        for each c in cats
            if PMToStr(c.id) = id then return PMToStr(c.name)
        end for
    end if
    return id
end function

sub renderSeries()
    if m.seriesView = "episodes" and PMIsAA(m.seriesDetail) then
        renderEpisodes()
        return
    end if
    m.catTitle.text = "Séries"
    cats = []
    labels = []
    cats.Push({ id: "all", name: "Todos" })
    cats.Push({ id: "favorites", name: "Favoritos" })
    for each c in m.seriesCats
        cats.Push({ id: PMToStr(PMGetAA(c, "id", "")), name: PMToStr(PMGetAA(c, "name", PMToStr(PMGetAA(c, "id", "")))) })
    end for
    selIdx = 0
    for i = 0 to cats.Count() - 1
        labels.Push(PMToStr(cats[i].name))
        if PMToStr(cats[i].id) = m.seriesCat then selIdx = i
    end for
    m.catList.visible = true
    PMSetListItems(m.catList, labels, invalid)
    m.catList.jumpToItem = selIdx

    items = []
    for each s in m.series
        keep = false
        if m.seriesCat = "all" then
            keep = true
        else if m.seriesCat = "favorites" then
            keep = isFavSeries(s)
        else
            keep = (PMToStr(PMGetAA(s, "category_id", "")) = m.seriesCat)
        end if
        if keep then items.Push(s)
    end for
    m.seriesItems = items
    itemLabels = []
    for each s in items
        st = PMToStr(PMGetAA(s, "title", "Série"))
        pct = progressPercent("series:" + PMToStr(PMGetAA(s, "id", "")))
        if pct > 0 and pct < 100 then st = st + " · " + pct.ToStr() + "%"
        if isFavSeries(s) then st = st + " · FAV"
        itemLabels.Push(st)
    end for
    if itemLabels.Count() = 0 then itemLabels.Push("Nenhuma série nesta categoria")
    m.catSub.text = items.Count().ToStr() + " séries · categoria " + catName(cats, m.seriesCat)
    PMSetListItems(m.itemList, itemLabels, invalid)
    m.itemList.jumpToItem = 0
    if items.Count() > 0 then showSeriesDetail(items[0]) else m.detailLabel.text = "Nenhuma série encontrada."
end sub

sub renderEpisodes()
    sd = m.seriesDetail
    m.catTitle.text = "Séries"
    m.catList.visible = false
    m.catSub.text = "Temporadas: " + joinArray(PMGetAA(sd, "seasons", []), ", ") + " · OK abre o episódio · BACK volta"
    eps = m.seriesEpisodes
    labels = []
    for each ep in eps
        st = "T" + PMToStr(PMGetAA(ep, "season", "1")) + "E" + PMToStr(PMGetAA(ep, "episode_num", "1")) + " · " + PMToStr(PMGetAA(ep, "title", "Episódio"))
        dur = PMToStr(PMGetAA(ep, "duration", ""))
        if dur <> "" then st = st + " · " + dur
        key = "ep:" + PMToStr(PMGetAA(sd, "id", "")) + ":" + PMToStr(PMGetAA(ep, "season", "1")) + ":" + PMToStr(PMGetAA(ep, "episode_num", "1"))
        pct = progressPercent(key)
        if pct > 0 and pct < 100 then st = st + " · " + pct.ToStr() + "%"
        labels.Push(st)
    end for
    if labels.Count() = 0 then labels.Push("Nenhum episódio disponível")
    PMSetListItems(m.itemList, labels, invalid)
    m.itemList.jumpToItem = 0
    m.detailLabel.text = seriesInfoText(sd) + Chr(10) + Chr(10) + "Selecione um episódio e pressione OK. Pressione * para favoritar a série."
    if eps.Count() > 0 then showEpisodeDetail(eps[0])
end sub

function joinArray(arr as Dynamic, sep as String) as String
    out = ""
    if PMIsArray(arr) then
        for each it in arr
            if out <> "" then out = out + sep
            out = out + PMToStr(it)
        end for
    end if
    return out
end function

sub renderSports()
    m.catTitle.text = "Esportes · Jogos do Dia"
    m.catList.visible = false
    items = m.games
    m.sportItems = items
    labels = []
    for each g in items
        t1 = PMToStr(PMGetAA(g, "time1", "Casa"))
        t2 = PMToStr(PMGetAA(g, "time2", "Fora"))
        comp = PMToStr(PMGetAA(g, "competicao", ""))
        hr = PMToStr(PMGetAA(g, "horario", ""))
        st = t1 + " x " + t2
        if comp <> "" then st = st + " · " + comp
        if hr <> "" then st = st + " · " + hr
        sc1 = PMToStr(PMGetAA(g, "placar_time1", ""))
        sc2 = PMToStr(PMGetAA(g, "placar_time2", ""))
        if sc1 <> "" or sc2 <> "" then st = st + " · " + sc1 + " x " + sc2
        labels.Push(st)
    end for
    if labels.Count() = 0 then labels.Push("Nenhum jogo encontrado para hoje")
    m.catSub.text = items.Count().ToStr() + " jogos · OK tenta abrir o canal do time"
    PMSetListItems(m.itemList, labels, invalid)
    m.itemList.jumpToItem = 0
    if items.Count() > 0 then showSportDetail(items[0]) else m.detailLabel.text = "Sem jogos hoje."
end sub

sub renderFavorites()
    m.catTitle.text = "Favoritos"
    m.catTitle.text = "Favoritos"
    m.catList.visible = false
    entries = []
    labels = []
    for each ch in m.channels
        if isFavLive(ch) then
            entries.Push({ kind: "live", item: ch })
            labels.Push("TV · " + PMToStr(PMGetAA(ch, "name", "Canal")))
        end if
    end for
    for each v in m.vods
        if isFavVod(v) then
            entries.Push({ kind: "vod", item: v })
            labels.Push("Filme · " + PMToStr(PMGetAA(v, "title", "Filme")))
        end if
    end for
    for each s in m.series
        if isFavSeries(s) then
            entries.Push({ kind: "series", item: s })
            labels.Push("Série · " + PMToStr(PMGetAA(s, "title", "Série")))
        end if
    end for
    m.favItems = entries
    if labels.Count() = 0 then labels.Push("Nenhum favorito ainda · use * sobre um item")
    m.catSub.text = entries.Count().ToStr() + " favoritos sincronizados por usuário + DNS via /api/app/favorites"
    PMSetListItems(m.itemList, labels, invalid)
    m.itemList.jumpToItem = 0
    m.detailLabel.text = "Favoritos são salvos no Painel Unificado com profile_id, stream_type e stream_id e sincronizados ao abrir o app." + Chr(10) + Chr(10) + "Pressione OK para abrir ou * para remover."
end sub

sub renderHistory()
    m.catTitle.text = "Histórico & Continuar"
    m.catList.visible = false
    reloadLocalProgress()
    entries = []
    labels = []
    lastCh = findChannel(m.lastChannelId)
    if lastCh <> invalid then
        entries.Push({ kind: "live", item: lastCh })
        labels.Push("TV · " + PMToStr(PMGetAA(lastCh, "name", "Canal")) + " · último canal")
    end if
    for each v in m.vods
        key = "vod:" + PMToStr(PMGetAA(v, "id", ""))
        e = progressEntry(key)
        if e <> invalid and PMFloat(PMGetAA(e, "time", 0), 0) >= 1 then
            entries.Push({ kind: "vod", item: v })
            labels.Push("Filme · " + PMToStr(PMGetAA(v, "title", "Filme")) + " · " + PMFloat(PMGetAA(e, "time", 0), 0).ToStr() + "s/" + PMFloat(PMGetAA(e, "duration", 0), 0).ToStr() + "s · " + progressPercent(key).ToStr() + "%")
        end if
    end for
    for each s in m.series
        sid = PMToStr(PMGetAA(s, "id", ""))
        found = false
        for each k in m.progressMap
            ks = PMToStr(k)
            if Left(ks, 3) = "ep:" then
                parts = ks.Split(":")
                if parts.Count() >= 4 and PMToStr(parts[1]) = sid then
                    e = m.progressMap[k]
                    if PMIsAA(e) and PMFloat(PMGetAA(e, "time", 0), 0) >= 1 then
                        entries.Push({ kind: "episode", series: s, series_id: sid, season: PMToStr(parts[2]), episode_num: PMToStr(parts[3]), time: PMGetAA(e, "time", 0), duration: PMGetAA(e, "duration", 0) })
                        labels.Push("Série · " + PMToStr(PMGetAA(s, "title", "")) + " T" + PMToStr(parts[2]) + "E" + PMToStr(parts[3]) + " · " + progressPercent(ks).ToStr() + "%")
                        found = true
                    end if
                end if
            end if
        end for
        if not found then
            e = progressEntry("series:" + sid)
            if e <> invalid and PMFloat(PMGetAA(e, "time", 0), 0) >= 1 then
                entries.Push({ kind: "series", item: s })
                labels.Push("Série · " + PMToStr(PMGetAA(s, "title", "")) + " · " + progressPercent("series:" + sid).ToStr() + "%")
            end if
        end if
    end for
    m.historyItems = entries
    if labels.Count() = 0 then labels.Push("Nenhum histórico ainda")
    m.catSub.text = "Histórico local + progresso salvo no Painel Unificado (ao abrir em ~1s, a cada 15s, ao pausar e ao sair)"
    PMSetListItems(m.itemList, labels, invalid)
    m.itemList.jumpToItem = 0
    m.detailLabel.text = "Selecione um item para continuar de onde parou." + Chr(10) + Chr(10) + "Progresso salvo: " + m.progressMap.Count().ToStr() + " títulos." + Chr(10) + "Último canal: " + m.lastChannelId
end sub

sub renderSearch()
    m.catList.visible = false
    renderSearchResults()
end sub

sub renderSearchResults()
    q = m.searchQuery
    entries = []
    labels = []
    if q <> "" then
        for each ch in m.channels
            if PMContains(PMToStr(PMGetAA(ch, "name", "")), q) then
                entries.Push({ kind: "live", item: ch })
                labels.Push("TV · " + PMToStr(PMGetAA(ch, "name", "")))
                if entries.Count() >= 40 then exit for
            end if
        end for
        for each v in m.vods
            if entries.Count() >= 40 then exit for
            if PMContains(PMToStr(PMGetAA(v, "title", "")), q) then
                entries.Push({ kind: "vod", item: v })
                labels.Push("Filme · " + PMToStr(PMGetAA(v, "title", "")))
            end if
        end for
        for each s in m.series
            if entries.Count() >= 40 then exit for
            if PMContains(PMToStr(PMGetAA(s, "title", "")), q) then
                entries.Push({ kind: "series", item: s })
                labels.Push("Série · " + PMToStr(PMGetAA(s, "title", "")))
            end if
        end for
    end if
    m.searchItems = entries
    if entries.Count() = 0 then
        if q = "" then labels.Push("Digite para buscar canais, filmes e séries")
        else labels.Push("Nada encontrado para '" + q + "'")
    end if
    m.searchHint.text = q + " · " + entries.Count().ToStr() + " resultados (OK no resultado abre)"
    PMSetListItems(m.searchResults, labels, invalid)
    m.searchResults.jumpToItem = 0
end sub

sub onSearchText(ev as Object)
    m.searchQuery = PMToStr(m.searchBox.text).Trim()
    renderSearchResults()
end sub

sub renderSettings()
    m.catList.visible = false
    left = "IDENTIDADE DO APARELHO" + Chr(10)
    left = left + "MAC fixo: " + m.device.mac + Chr(10)
    left = left + "ChannelClientId: " + m.identity.clientId + Chr(10)
    left = left + "Modelo: " + m.device.model + " (" + m.device.modelCode + ")" + Chr(10)
    left = left + "Sistema: RokuOS " + m.device.osVersion + Chr(10)
    left = left + "Tela: " + m.device.display + Chr(10)
    left = left + "Locale: " + m.device.locale + " · " + m.device.country + Chr(10)
    left = left + "Conexão: " + m.device.connectionLabel + Chr(10)
    left = left + "IP: " + m.device.ip + " · GW: " + m.device.gateway + Chr(10)
    left = left + "User-Agent: " + m.device.userAgent + Chr(10) + Chr(10)
    left = left + "O MAC é derivado do ChannelClientId e persistido em registry. Não muda ao trocar de Wi-Fi nem ao reinstalar o canal."
    m.settingsLeft.text = left

    status = PMToStr(PMGetAA(PMGetAA(m.bootstrap, "account", {}), "status", "—"))
    right = "CONTA E TELEMETRIA" + Chr(10)
    right = right + "Perfil: " + m.profileId + Chr(10)
    right = right + "Status: " + status + Chr(10)
    right = right + "API: " + m.cfg.apiBase + Chr(10)
    right = right + "Painel: " + m.cfg.painelUrl + Chr(10)
    right = right + "Versão do app: " + m.cfg.version + " (build " + m.cfg.build.ToStr() + ")" + Chr(10)
    right = right + "Versão do backend: " + m.serverVersion + Chr(10)
    right = right + "Aptabase: " + m.cfg.aptabaseApp + " via backend" + Chr(10)
    right = right + "Eventos enviados: " + m.telemetryCount.ToStr() + Chr(10)
    right = right + "Favoritos: " + m.favorites.Count().ToStr() + Chr(10)
    right = right + "Progresso salvo: " + m.progressMap.Count().ToStr() + Chr(10)
    right = right + "Canais/Filmes/Séries: " + m.channels.Count().ToStr() + "/" + m.vods.Count().ToStr() + "/" + m.series.Count().ToStr() + Chr(10) + Chr(10)
    right = right + "MAC enviado em todas as chamadas (X-Device-Id + device_id + telemetria)."
    m.settingsRight.text = right

    PMSetListItems(m.settingsList, ["Recarregar catálogos do servidor", "Enviar telemetria de diagnóstico", "Limpar histórico local", "Repetir ativação / consultar painel"], invalid)
    m.settingsList.jumpToItem = 0
end sub

sub onSettingsSelected(ev as Object)
    idx = m.settingsList.itemSelected
    if idx = 0 then
        requestBootstrap()
        requestLiveCatalog()
        requestVodCatalog()
        requestSeriesCatalog()
        requestFavorites()
        requestProgress()
        m.settingsLeft.text = "Recarregando catálogos..."
    else if idx = 1 then
        sendTelemetry("speedtest_completed", { screen: "Configuracoes", player_state: "diagnostic", media_type: "app", bitrate_kbps: 0 })
        m.settingsRight.text = "Telemetria de diagnóstico enviada para " + m.cfg.apiBase + " (evento speedtest_completed)." + Chr(10) + Chr(10) + m.settingsRight.text
    else if idx = 2 then
        reg = CreateObject("roRegistrySection", m.cfg.registrySection)
        if reg.Exists("progress") then reg.Delete("progress")
        if reg.Exists("watched_live") then reg.Delete("watched_live")
        reg.Flush()
        m.progressMap = {}
        m.watchedLive = []
        m.settingsLeft.text = "Histórico local apagado. O histórico do Painel Unificado permanece associado ao usuário."
    else if idx = 3 then
        requestBootstrap()
    end if
end sub

' ---------- Detalhes / foco em itens ----------
sub onItemFocused(ev as Object)
    if m.page = "activation" or m.focusArea = "sidebar" then
        ' ainda atualiza detalhe abaixo
    end if
    idx = m.itemList.itemFocused
    if idx < 0 then return
    if m.page = "live" and idx < m.liveItems.Count() then
        showChannelDetail(m.liveItems[idx])
    else if m.page = "vod" and idx < m.vodItems.Count() then
        showVodDetail(m.vodItems[idx])
    else if m.page = "series" then
        if m.seriesView = "episodes" and idx < m.seriesEpisodes.Count() then
            showEpisodeDetail(m.seriesEpisodes[idx])
        else if m.seriesView = "list" and idx < m.seriesItems.Count() then
            showSeriesDetail(m.seriesItems[idx])
        end if
    else if m.page = "sports" and idx < m.sportItems.Count() then
        showSportDetail(m.sportItems[idx])
    else if m.page = "history" and idx < m.historyItems.Count() then
        showHistoryDetail(m.historyItems[idx])
    end if
end sub

sub updateDetailForFocused()
    if m.page = "live" and m.liveItems.Count() > 0 then showChannelDetail(m.liveItems[0])
    if m.page = "vod" and m.vodItems.Count() > 0 then showVodDetail(m.vodItems[0])
    if m.page = "series" and m.seriesView = "episodes" and PMIsAA(m.seriesDetail) then
        m.detailLabel.text = seriesInfoText(m.seriesDetail) + Chr(10) + Chr(10) + "Pressione * para favoritar a série."
    end if
end sub

sub showChannelDetail(ch as Object)
    cid = PMToStr(PMGetAA(ch, "id", ""))
    name = PMToStr(PMGetAA(ch, "name", "Canal"))
    txt = name
    if cid = m.lastChannelId then txt = txt + "  ·  ÚLTIMO CANAL"
    txt = txt + Chr(10)
    txt = txt + "Qualidade: " + PMToStr(PMGetAA(ch, "quality", "—")) + " · Categoria: " + PMToStr(PMGetAA(ch, "category_id", "—")) + Chr(10)
    vs = PMGetAA(ch, "variants", invalid)
    backups = PMGetAA(ch, "backup_urls", invalid)
    nv = 0
    if PMIsArray(vs) then nv = vs.Count()
    nb = 0
    if PMIsArray(backups) then nb = backups.Count()
    txt = txt + "Variantes: " + nv.ToStr() + " · Backups: " + nb.ToStr() + Chr(10)
    if isFavLive(ch) then txt = txt + "Favorito: SIM (pressione * para remover)" else txt = txt + "Favorito: não (pressione * para adicionar)"
    txt = txt + Chr(10) + "Stream forçado em HLS (.m3u8) via /proxy/stream." + Chr(10) + Chr(10)
    txt = txt + epgText(cid)
    m.detailLabel.text = txt
end sub

function epgText(cid as String) as String
    if cid = "" then return "Programação indisponível."
    if m.epgCache.DoesExist(cid) then
        return PMToStr(m.epgCache[cid])
    end if
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/epg", { id: cid, device_id: m.device.mac })
    PMApiGet(m.top, "onEpgResponse", url, PMApiHeaders(m.cfg, m.device), { type: "epg", channel_id: cid })
    return "Carregando programação (EPG)..."
end function

sub onEpgResponse(ev as Object)
    task = ev.GetRoSGNode()
    if task = invalid then return
    resp = task.response
    ctx = PMGetAA(PMGetAA(task, "request", {}), "context", {})
    m.top.removeChild(task)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then return
    d = PMGetAA(resp, "parsed", invalid)
    if not PMIsAA(d) then return
    items = PMGetAA(d, "items", [])
    cid = PMToStr(PMGetAA(ctx, "channel_id", ""))
    txt = ""
    if PMIsArray(items) and items.Count() > 0 then
        idx = 0
        for each it in items
            if idx >= 4 then exit for
            st = PMToStr(PMGetAA(it, "start_time", ""))
            et = PMToStr(PMGetAA(it, "end_time", ""))
            if idx = 0 then txt = "AGORA · " else txt = txt + Chr(10) + "A SEGUIR · "
            txt = txt + PMToStr(PMGetAA(it, "title", ""))
            if st <> "" or et <> "" then txt = txt + "  [" + Right(st, 5) + " - " + Right(et, 5) + "]"
            idx = idx + 1
        end for
    else
        txt = "Programação (EPG) indisponível para este canal."
    end if
    m.epgCache[cid] = txt
    if m.page = "live" then
        idx = m.itemList.itemFocused
        if idx >= 0 and idx < m.liveItems.Count() then
            if PMToStr(PMGetAA(m.liveItems[idx], "id", "")) = cid then showChannelDetail(m.liveItems[idx])
        end if
    end if
end sub

sub showVodDetail(v as Object)
    vid = PMToStr(PMGetAA(v, "id", ""))
    txt = PMToStr(PMGetAA(v, "title", "Filme")) + Chr(10)
    yr = PMToStr(PMGetAA(v, "year", ""))
    if yr <> "" then txt = txt + "Ano: " + yr + " · "
    txt = txt + "Qualidade: " + PMToStr(PMGetAA(v, "quality", "—")) + Chr(10)
    txt = txt + "Categoria: " + PMToStr(PMGetAA(v, "category_id", "—")) + Chr(10)
    if isFavVod(v) then txt = txt + "Favorito: SIM (* remove)" else txt = txt + "Favorito: não (* adiciona)"
    pct = progressPercent("vod:" + vid)
    if pct > 0 then txt = txt + Chr(10) + "Progresso salvo: " + pct.ToStr() + "%"
    plot = PMToStr(PMGetAA(v, "plot", ""))
    if plot = "" then plot = "Sinopse disponível após carregar detalhes."
    txt = txt + Chr(10) + Chr(10) + plot + Chr(10) + Chr(10)
    txt = txt + "OK reproduz (HLS ou MP4 via proxy, com failover de backups)."
    m.detailLabel.text = txt
end sub

sub showSeriesDetail(s as Object)
    m.detailLabel.text = seriesInfoText(s) + Chr(10) + Chr(10) + "Pressione OK para carregar temporadas e episódios."
end sub

function seriesInfoText(s as Object) as String
    txt = PMToStr(PMGetAA(s, "title", "Série")) + Chr(10)
    txt = txt + "Qualidade: " + PMToStr(PMGetAA(s, "quality", "—")) + Chr(10)
    txt = txt + "Categoria: " + PMToStr(PMGetAA(s, "category_id", "—")) + Chr(10)
    if isFavSeries(s) then txt = txt + "Favorito: SIM (* remove)" else txt = txt + "Favorito: não (* adiciona)"
    plot = PMToStr(PMGetAA(s, "plot", ""))
    if plot <> "" then txt = txt + Chr(10) + Chr(10) + plot
    return txt
end function

sub showEpisodeDetail(ep as Object)
    if not PMIsAA(m.seriesDetail) then return
    sd = m.seriesDetail
    txt = PMToStr(PMGetAA(sd, "title", "Série")) + Chr(10)
    txt = txt + "T" + PMToStr(PMGetAA(ep, "season", "1")) + "E" + PMToStr(PMGetAA(ep, "episode_num", "1")) + " · " + PMToStr(PMGetAA(ep, "title", "Episódio")) + Chr(10)
    dur = PMToStr(PMGetAA(ep, "duration", ""))
    if dur <> "" then txt = txt + "Duração: " + dur + Chr(10)
    plot = PMToStr(PMGetAA(ep, "plot", PMGetAA(sd, "plot", "")))
    if plot <> "" then txt = txt + Chr(10) + plot + Chr(10)
    txt = txt + Chr(10) + "OK reproduz o episódio. * favorita a série."
    m.detailLabel.text = txt
end sub

sub showSportDetail(g as Object)
    txt = PMToStr(PMGetAA(g, "time1", "Casa")) + " x " + PMToStr(PMGetAA(g, "time2", "Fora")) + Chr(10)
    txt = txt + "Competição: " + PMToStr(PMGetAA(g, "competicao", "—")) + Chr(10)
    txt = txt + "Horário: " + PMToStr(PMGetAA(g, "horario", "—")) + " · Status: " + PMToStr(PMGetAA(g, "status", "—")) + Chr(10)
    txt = txt + "Placar: " + PMToStr(PMGetAA(g, "placar_time1", "-")) + " x " + PMToStr(PMGetAA(g, "placar_time2", "-")) + Chr(10) + Chr(10)
    txt = txt + "Pressione OK para abrir o canal correspondente ao time, quando disponível na grade."
    m.detailLabel.text = txt
end sub

sub showHistoryDetail(entry as Object)
    tp = PMToStr(PMGetAA(entry, "kind", ""))
    if tp = "live" then
        showChannelDetail(entry.item)
    else if tp = "vod" then
        showVodDetail(entry.item)
    else if tp = "series" then
        showSeriesDetail(entry.item)
    else if tp = "episode" then
        s = PMGetAA(entry, "series", {})
        txt = PMToStr(PMGetAA(s, "title", "Série")) + " · T" + PMToStr(PMGetAA(entry, "season", "1")) + "E" + PMToStr(PMGetAA(entry, "episode_num", "1")) + Chr(10)
        txt = txt + "Parou em " + PMFloat(PMGetAA(entry, "time", 0), 0).ToStr() + "s de " + PMFloat(PMGetAA(entry, "duration", 0), 0).ToStr() + "s." + Chr(10) + Chr(10) + "Pressione OK para retomar este episódio."
        m.detailLabel.text = txt
    end if
end sub

' ---------- Abertura de itens ----------
sub onItemSelected(ev as Object)
    idx = m.itemList.itemSelected
    if idx < 0 then return
    if m.page = "live" then
        if idx < m.liveItems.Count() then openChannel(m.liveItems[idx])
    else if m.page = "vod" then
        if idx < m.vodItems.Count() then openVod(m.vodItems[idx])
    else if m.page = "series" then
        if m.seriesView = "episodes" then
            if idx < m.seriesEpisodes.Count() then openEpisode(m.seriesDetail, m.seriesEpisodes[idx])
        else
            if idx < m.seriesItems.Count() then openSeries(m.seriesItems[idx])
        end if
    else if m.page = "sports" then
        if idx < m.sportItems.Count() then openSport(m.sportItems[idx])
    else if m.page = "favorites" then
        if idx < m.favItems.Count() then openEntry(m.favItems[idx])
    else if m.page = "history" then
        if idx < m.historyItems.Count() then openHistoryEntry(m.historyItems[idx])
    end if
end sub

sub onHomeSelected(ev as Object)
    idx = m.homeList.itemSelected
    if idx < 0 or idx >= m.homeItems.Count() then return
    e = m.homeItems[idx]
    kind = PMToStr(PMGetAA(e, "kind", ""))
    if kind = "live" then
        openChannel(PMGetAA(e, "item", invalid))
    else if kind = "vod" then
        openVod(PMGetAA(e, "item", invalid))
    else if kind = "nav" then
        page = PMToStr(PMGetAA(e, "page", ""))
        selectSidebar(page)
        showPage(page, true)
    end if
end sub

sub selectSidebar(page as String)
    pages = sidebarPages()
    for i = 0 to pages.Count() - 1
        if pages[i] = page then
            m.sidebar.jumpToItem = i
            exit for
        end if
    end for
end sub

sub onSearchSelected(ev as Object)
    idx = m.searchResults.itemSelected
    if idx < 0 or idx >= m.searchItems.Count() then return
    openEntry(m.searchItems[idx])
end sub

sub openEntry(entry as Object)
    kind = PMToStr(PMGetAA(entry, "kind", ""))
    item = PMGetAA(entry, "item", invalid)
    if kind = "live" then openChannel(item)
    if kind = "vod" then openVod(item)
    if kind = "series" then openSeries(item)
    if kind = "episode" then openEpisode(PMGetAA(entry, "series", invalid), entry)
end sub

sub openChannel(ch as Dynamic)
    if not PMIsAA(ch) then return
    cid = PMToStr(PMGetAA(ch, "id", ""))
    cname = PMToStr(PMGetAA(ch, "name", "Canal"))
    rememberChannel(cid)
    item = buildLiveItem(ch)
    launchPlayer(item)
end sub

function buildLiveItem(ch as Object) as Object
    sources = []
    addSource(sources, PMGetAA(ch, "primary_url", ""))
    backs = PMGetAA(ch, "backup_urls", invalid)
    if PMIsArray(backs) then
        for each b in backs
            addSource(sources, b)
        end for
    end if
    vs = PMGetAA(ch, "variants", invalid)
    if PMIsArray(vs) then
        for each v in vs
            if PMIsAA(v) then
                addSource(sources, PMGetAA(v, "primary_url", ""))
                vb = PMGetAA(v, "backup_urls", invalid)
                if PMIsArray(vb) then
                    for each b in vb
                        addSource(sources, b)
                    end for
                end if
            end if
        end for
    end if
    return {
        type: "live",
        id: PMToStr(PMGetAA(ch, "id", "")),
        title: PMToStr(PMGetAA(ch, "name", "Canal")),
        quality: PMToStr(PMGetAA(ch, "quality", "HD")),
        category: PMToStr(PMGetAA(ch, "category_id", "TV")),
        sources: sources,
        rawUrl: PMToStr(PMGetAA(ch, "primary_url", "")),
        startPos: 0,
        duration: 0
    }
end function

sub addSource(list as Object, url as Dynamic)
    u = PMToStr(url)
    if u <> "" and not PMListHas(list, u) then list.Push(u)
end sub

sub openVod(v as Dynamic)
    if not PMIsAA(v) then return
    vid = PMToStr(PMGetAA(v, "id", ""))
    sources = []
    addSource(sources, PMGetAA(v, "stream_url", ""))
    backs = PMGetAA(v, "backup_urls", invalid)
    if PMIsArray(backs) then
        for each b in backs
            addSource(sources, b)
        end for
    end if
    startPos = 0
    e = progressEntry("vod:" + vid)
    if e <> invalid and not PMGetAA(e, "completed", false) then startPos = PMFloat(PMGetAA(e, "time", 0), 0)
    item = {
        type: "vod",
        id: vid,
        title: PMToStr(PMGetAA(v, "title", "Filme")),
        quality: PMToStr(PMGetAA(v, "quality", "HD")),
        category: PMToStr(PMGetAA(v, "category_id", "Filme")),
        sources: sources,
        rawUrl: PMToStr(PMGetAA(v, "stream_url", "")),
        startPos: startPos,
        duration: 0
    }
    launchPlayer(item)
end sub

sub openSeries(s as Dynamic)
    if not PMIsAA(s) then return
    sid = PMToStr(PMGetAA(s, "id", ""))
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/series-info", { id: sid, device_id: m.device.mac })
    PMApiGet(m.top, "onSeriesInfoResponse", url, PMApiHeaders(m.cfg, m.device), { type: "series_open", series_id: sid, series: s })
end sub

sub onSeriesInfoResponse(ev as Object)
    task = ev.GetRoSGNode()
    if task = invalid then return
    resp = task.response
    ctx = PMGetAA(PMGetAA(task, "request", {}), "context", {})
    m.top.RemoveChild(task)
    if not PMIsAA(resp) or not PMGetAA(resp, "ok", false) then
        m.detailLabel.text = "Falha ao carregar detalhes da série."
        return
    end if
    d = PMGetAA(resp, "parsed", invalid)
    detail = PMGetAA(d, "detail", invalid)
    if not PMIsAA(detail) then
        m.detailLabel.text = "Série sem detalhes disponíveis."
        return
    end if
    ctype = PMToStr(PMGetAA(ctx, "type", ""))
    if ctype = "series_open" then
        src = PMGetAA(ctx, "series", {})
        if PMGetAA(detail, "id", "") = "" then detail.id = PMToStr(PMGetAA(src, "id", ""))
        if PMGetAA(detail, "title", "") = "" then detail.title = PMToStr(PMGetAA(src, "title", "Série"))
        m.seriesDetail = detail
        eps = PMGetAA(detail, "episodes", [])
        if PMIsArray(eps) then m.seriesEpisodes = eps else m.seriesEpisodes = []
        m.seriesView = "episodes"
        if m.page <> "series" then
            m.page = "series"
            m.catalogGroup.visible = true
            m.homeGroup.visible = false
            m.topTitle.text = "Séries"
        end if
        renderSeries()
        m.itemList.setFocus(true)
        m.focusArea = "main"
        return
    end if
    if ctype = "history_episode" then
        wantSeason = PMToStr(PMGetAA(ctx, "season", "1"))
        wantEp = PMToStr(PMGetAA(ctx, "episode_num", "1"))
        eps = PMGetAA(detail, "episodes", [])
        if PMIsArray(eps) then
            for each ep in eps
                if PMIsAA(ep) and PMToStr(PMGetAA(ep, "season", "")) = wantSeason and PMToStr(PMGetAA(ep, "episode_num", "")) = wantEp then
                    openEpisode(detail, ep)
                    return
                end if
            end for
        end if
        m.detailLabel.text = "Episódio não encontrado na série."
    end if
end sub

sub openEpisode(sd as Dynamic, ep as Dynamic)
    if not PMIsAA(sd) or not PMIsAA(ep) then return
    sid = PMToStr(PMGetAA(sd, "id", ""))
    season = PMToStr(PMGetAA(ep, "season", "1"))
    epnum = PMToStr(PMGetAA(ep, "episode_num", "1"))
    sources = []
    addSource(sources, PMGetAA(ep, "stream_url", ""))
    backs = PMGetAA(ep, "backup_urls", invalid)
    if PMIsArray(backs) then
        for each b in backs
            addSource(sources, b)
        end for
    end if
    startPos = 0
    e = progressEntry("ep:" + sid + ":" + season + ":" + epnum)
    if e <> invalid and not PMGetAA(e, "completed", false) then startPos = PMFloat(PMGetAA(e, "time", 0), 0)
    stitle = PMToStr(PMGetAA(sd, "title", "Série"))
    epTitle = PMToStr(PMGetAA(ep, "title", "Episódio"))
    item = {
        type: "episode",
        id: PMToStr(PMGetAA(ep, "id", "")),
        series_id: sid,
        series_title: stitle,
        season: season,
        episode_num: epnum,
        title: stitle + " · T" + season + "E" + epnum + " · " + epTitle,
        quality: "HD",
        category: "Série",
        sources: sources,
        rawUrl: PMToStr(PMGetAA(ep, "stream_url", "")),
        startPos: startPos,
        duration: 0
    }
    launchPlayer(item)
end sub

sub openSport(g as Object)
    target = PMToStr(PMGetAA(g, "time1", ""))
    if target = "" then target = PMToStr(PMGetAA(g, "time2", ""))
    if target = "" then
        m.catSub.text = "Jogo sem times informados."
        return
    end if
    for each ch in m.channels
        if PMContains(PMToStr(PMGetAA(ch, "name", "")), target) then
            openChannel(ch)
            return
        end if
    end for
    for each ch in m.channels
        t2 = PMToStr(PMGetAA(g, "time2", ""))
        if t2 <> "" and PMContains(PMToStr(PMGetAA(ch, "name", "")), t2) then
            openChannel(ch)
            return
        end if
    end for
    m.detailLabel.text = "Nenhum canal da grade atual corresponde a " + target + ". Verifique a categoria Esportes em TV ao Vivo."
end sub

sub openHistoryEntry(entry as Object)
    kind = PMToStr(PMGetAA(entry, "kind", ""))
    if kind = "live" then
        openChannel(PMGetAA(entry, "item", invalid))
    else if kind = "vod" then
        openVod(PMGetAA(entry, "item", invalid))
    else if kind = "series" then
        openSeries(PMGetAA(entry, "item", invalid))
    else if kind = "episode" then
        sid = PMToStr(PMGetAA(entry, "series_id", ""))
        s = PMGetAA(entry, "series", {})
        url = PMBuildUrl(m.cfg.apiBase, "/api/app/series-info", { id: sid, device_id: m.device.mac })
        PMApiGet(m.top, "onSeriesInfoResponse", url, PMApiHeaders(m.cfg, m.device), {
            type: "history_episode",
            series_id: sid,
            season: PMToStr(PMGetAA(entry, "season", "1")),
            episode_num: PMToStr(PMGetAA(entry, "episode_num", "1")),
            series: s
        })
    end if
end sub

function findChannel(id as String) as Dynamic
    if id = "" then return invalid
    for each ch in m.channels
        if PMToStr(PMGetAA(ch, "id", "")) = id then return ch
    end for
    return invalid
end function

' ---------- Player ----------
sub launchPlayer(item as Object)
    if not PMIsAA(item) then return
    m.playerView.visible = true
    m.playerView.config = { cfg: m.cfg, device: m.device, profileId: m.profileId }
    m.playerView.playItem = item
    m.top.setFocus(true)
end sub

sub onPlayerClosed(ev as Object)
    m.playerView.visible = false
    loadLocalState()
    if m.authenticated then
        showPage(m.page, true)
        requestFavorites()
    else
        showActivationFallback()
    end if
end sub

sub showActivationFallback()
    if m.authenticated then return
    m.activationGroup.visible = true
    m.homeGroup.visible = false
    m.catalogGroup.visible = false
    m.searchGroup.visible = false
    m.settingsGroup.visible = false
    m.focusArea = "sidebar"
    m.sidebar.setFocus(true)
end sub

' ---------- Favoritos ----------
sub toggleFavoriteForCurrent()
    if not m.authenticated then return
    idx = m.itemList.itemFocused
    if m.page = "live" then
        if idx >= 0 and idx < m.liveItems.Count() then toggleFavorite("live", PMToStr(PMGetAA(m.liveItems[idx], "id", "")), not isFav("live", PMToStr(PMGetAA(m.liveItems[idx], "id", ""))))
    else if m.page = "vod" then
        if idx >= 0 and idx < m.vodItems.Count() then toggleFavorite("movie", PMToStr(PMGetAA(m.vodItems[idx], "id", "")), not isFavVod(m.vodItems[idx]))
    else if m.page = "series" then
        if m.seriesView = "episodes" and PMIsAA(m.seriesDetail) then
            sd = m.seriesDetail
            toggleFavorite("series", PMToStr(PMGetAA(sd, "id", "")), not isFav("series", PMToStr(PMGetAA(sd, "id", ""))))
        else if idx >= 0 and idx < m.seriesItems.Count() then
            toggleFavorite("series", PMToStr(PMGetAA(m.seriesItems[idx], "id", "")), not isFavSeries(m.seriesItems[idx]))
        end if
    else if m.page = "favorites" then
        if idx >= 0 and idx < m.favItems.Count() then
            e = m.favItems[idx]
            kind = PMToStr(PMGetAA(e, "kind", ""))
            it = PMGetAA(e, "item", invalid)
            if kind = "live" then toggleFavorite("live", PMToStr(PMGetAA(it, "id", "")), false)
            if kind = "vod" then toggleFavorite("movie", PMToStr(PMGetAA(it, "id", "")), false)
            if kind = "series" then toggleFavorite("series", PMToStr(PMGetAA(it, "id", "")), false)
        end if
    else if m.page = "search" then
        idx = m.searchResults.itemFocused
        if idx >= 0 and idx < m.searchItems.Count() then
            e = m.searchItems[idx]
            kind = PMToStr(PMGetAA(e, "kind", ""))
            it = PMGetAA(e, "item", invalid)
            if kind = "live" then toggleFavorite("live", PMToStr(PMGetAA(it, "id", "")), not isFavLive(it))
            if kind = "vod" then toggleFavorite("movie", PMToStr(PMGetAA(it, "id", "")), not isFavVod(it))
            if kind = "series" then toggleFavorite("series", PMToStr(PMGetAA(it, "id", "")), not isFavSeries(it))
        end if
    end if
end sub

sub toggleFavorite(streamType as String, streamId as String, makeFav as Boolean)
    if m.profileId = "" or streamId = "" then return
    key = streamType + ":" + streamId
    if streamType = "movie" then
        if makeFav then
            m.favorites["vod:" + streamId] = true
            m.favorites["movie:" + streamId] = true
        else
            m.favorites.Delete("vod:" + streamId)
            m.favorites.Delete("movie:" + streamId)
        end if
    else
        if makeFav then
            m.favorites[key] = true
        else
            m.favorites.Delete(key)
        end if
    end if
    body = {
        profile_id: m.profileId,
        stream_id: streamIdNumber(streamId),
        stream_type: streamType,
        is_favorite: makeFav
    }
    url = PMBuildUrl(m.cfg.apiBase, "/api/app/favorites", { profile_id: m.profileId })
    PMApiPost(m.top, "onFavoriteToggleResponse", url, PMApiHeaders(m.cfg, m.device), FormatJson(body), { type: "favorite_toggle", stream_type: streamType, stream_id: streamId, make_fav: makeFav })
    renderPageData()
    restoreFocus()
end sub

function streamIdNumber(v as Dynamic) as Dynamic
    s = PMToStr(v)
    n = PMInt(s, -1)
    if n >= 0 and n.ToStr() = s then return n
    return s
end function

sub onFavoriteToggleResponse(ev as Object)
    resp = popTask(ev)
    if not PMIsAA(resp) then return
    if not PMGetAA(resp, "ok", false) then
        m.catSub.text = "Falha ao sincronizar favorito com o Painel (" + PMToStr(PMGetAA(resp, "error", "erro")) + ")."
    else
        m.catSub.text = "Favorito sincronizado com o Painel Unificado por usuário + DNS."
    end if
end sub

' ---------- Telemetria ----------
sub sendTelemetry(eventName as String, props as Object)
    m.telemetryCount = m.telemetryCount + 1
    PMSendTelemetry(m.top, "onTelemetryResponse", m.cfg, m.device, m.identity, m.profileId, eventName, props)
end sub

sub onTelemetryResponse(ev as Object)
    task = ev.GetRoSGNode()
    if task <> invalid then
        try
            m.top.removeChild(task)
        catch e
            print "removeChild telemetria: "; e
        end try
    end if
end sub

' ---------- Teclas ----------
function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if m.playerView.visible then
        if key = "back" or key = "home" or key = "ok" or key = "play" or key = "pause" or key = "left" or key = "right" or key = "rewind" or key = "fastforward" or key = "up" or key = "down" or key = "info" then
            return m.playerView.callFunc("handleKey", key)
        end if
        return false
    end if
    if key = "back" then
        if m.page = "activation" then return true
        if m.page = "series" and m.seriesView = "episodes" then
            m.seriesView = "list"
            m.seriesDetail = invalid
            showPage("series", true)
            return true
        end if
        if m.focusArea <> "sidebar" then
            if m.page = "search" then
                focusSidebar()
            else
                focusSidebar()
            end if
            return true
        end if
        if m.page <> "home" and m.authenticated then
            selectSidebar("home")
            showPage("home", true)
            return true
        end if
        return false
    end if
    if key = "left" then
        if m.focusArea = "sidebar" then return false
        if m.focusArea = "main" then
            if m.page = "home" or m.page = "search" or m.page = "settings" then
                focusSidebar()
            else if m.catList.visible then
                focusCat()
            else
                focusSidebar()
            end if
            return true
        end if
        if m.focusArea = "cat" then
            focusSidebar()
            return true
        end if
        return false
    end if
    if key = "right" then
        if m.focusArea = "sidebar" then
            if m.page = "activation" then return true
            if m.page = "search" then
                m.searchBox.setFocus(true)
                m.focusArea = "main"
                return true
            end if
            if m.page = "settings" then
                m.settingsList.setFocus(true)
                m.focusArea = "main"
                return true
            end if
            if m.page = "home" then
                m.homeList.setFocus(true)
                m.focusArea = "main"
                return true
            end if
            if m.catList.visible then
                focusCat()
            else
                focusMain()
            end if
            return true
        end if
        if m.focusArea = "cat" and m.catList.visible then
            focusMain()
            return true
        end if
        return false
    end if
    if key = "info" or key = "options" or key = "*" then
        toggleFavoriteForCurrent()
        return true
    end if
    return false
end function

sub onCatSelected(ev as Object)
    idx = m.catList.itemSelected
    if idx < 0 then return
    if m.page = "live" then
        cats = []
        cats.Push({ id: "all", name: "Todos" })
        cats.Push({ id: "jogos", name: "Jogos do Dia" })
        cats.Push({ id: "watched", name: "Assistidos" })
        cats.Push({ id: "favorites", name: "Favoritos" })
        for each c in m.liveCats
            cats.Push(c)
        end for
        if idx < cats.Count() then m.liveCat = PMToStr(PMGetAA(cats[idx], "id", "all"))
        renderLive()
        focusCat()
    else if m.page = "vod" then
        cats = []
        cats.Push({ id: "all", name: "Todos" })
        cats.Push({ id: "favorites", name: "Favoritos" })
        for each c in m.vodCats
            cats.Push(c)
        end for
        if idx < cats.Count() then m.vodCat = PMToStr(PMGetAA(cats[idx], "id", "all"))
        renderVod()
        focusCat()
    else if m.page = "series" then
        cats = []
        cats.Push({ id: "all", name: "Todos" })
        cats.Push({ id: "favorites", name: "Favoritos" })
        for each c in m.seriesCats
            cats.Push(c)
        end for
        if idx < cats.Count() then m.seriesCat = PMToStr(PMGetAA(cats[idx], "id", "all"))
        renderSeries()
        focusCat()
    end if
end sub
