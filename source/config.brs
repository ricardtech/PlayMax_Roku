' Play Max Roku - configuracao central do canal
function PMConfig() as Object
    cfg = {
        appName: "Play Max",
        version: "1.0.0",
        build: 0,
        apiBase: "https://pmtv.top",
        painelUrl: "https://painel.ricardtv.top",
        aptabaseApp: "PlayMax_v7",
        packageName: "top.ricardtv.roku",
        registrySection: "PlayMaxRoku",
        proxyPath: "/proxy/stream"
    }
    reg = CreateObject("roRegistrySection", cfg.registrySection)
    if reg.Exists("api_base") then
        saved = reg.Read("api_base")
        if saved <> "" then cfg.apiBase = saved
    end if
    return cfg
end function
