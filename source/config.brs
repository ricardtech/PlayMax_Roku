' Play Max Roku - configuracao central do canal
function PMConfig() as Object
    cfg = {
        appName: "Play Max",
        version: "1.1.0",
        build: 1,
        apiBase: "https://painel.ricardtv.top/api/v2",
        painelUrl: "https://painel.ricardtv.top",
        backendBase: "https://pmtv.top",
        packageName: "top.ricardtv.roku",
        registrySection: "PlayMaxRoku",
        proxyPath: "/proxy/stream"
    }
    reg = CreateObject("roRegistrySection", cfg.registrySection)
    if reg.Exists("api_base") then
        saved = reg.Read("api_base")
        if saved <> "" then cfg.apiBase = saved
    end if
    if reg.Exists("backend_base") then
        saved = reg.Read("backend_base")
        if saved <> "" then cfg.backendBase = saved
    end if
    return cfg
end function
