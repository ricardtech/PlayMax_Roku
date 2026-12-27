/* Play Max - Roku — dados demo com os mesmos contratos do backend dedicado Play Max - Roku API */
window.PM_CONFIG = {
  appName: "Play Max",
  version: "8.0.2",
  versionCode: 80002,
  build: 0,
  apiBase: "https://painel.ricardtv.top/api/v2",
  backendBase: "https://roku-api.ricardtv.top",
  painelUrl: "https://painel.ricardtv.top",
  packageName: "top.ricardtv.roku",
  proxyPath: "/proxy/stream",
  userAgent: "Roku/DVP-11.0 (Play Max - Roku 8.0.2)",
  deviceType: "Smart TV",
  osFamily: "RokuOS"
};

window.PM_DATA = {
  account: { authenticated: true, username: "Cliente Play Max", status: "Ativo", expires_at: "2027-01-31" },
  activation: { status: "Aguardando Liberação", is_pending: true },
  live_categories: [
    { id: "abertos", name: "Canais Abertos" },
    { id: "esportes", name: "Esportes" },
    { id: "filmes", name: "Filmes & Séries" },
    { id: "noticias", name: "Notícias" },
    { id: "infantil", name: "Infantil" },
    { id: "variedades", name: "Variedades" }
  ],
  channels: [
    { id: "101", name: "Globo SP", category_id: "abertos", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/101.m3u8", backup_urls: ["http://backup.exemplo/live/user/pass/101.m3u8"], variants: [
      { id: "101", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/101.m3u8", backup_urls: [] },
      { id: "102", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/102.m3u8", backup_urls: [] },
      { id: "103", quality: "SD", primary_url: "http://cdn.exemplo/live/user/pass/103.m3u8", backup_urls: [] }
    ]},
    { id: "102", name: "Globo RJ", category_id: "abertos", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/102.m3u8", backup_urls: [], variants: [] },
    { id: "110", name: "SBT", category_id: "abertos", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/110.m3u8", backup_urls: [], variants: [] },
    { id: "111", name: "Record TV", category_id: "abertos", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/111.m3u8", backup_urls: [], variants: [] },
    { id: "112", name: "Band", category_id: "abertos", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/112.m3u8", backup_urls: [], variants: [] },
    { id: "120", name: "ESPN Brasil", category_id: "esportes", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/120.m3u8", backup_urls: [], variants: [] },
    { id: "121", name: "SporTV", category_id: "esportes", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/121.m3u8", backup_urls: [], variants: [] },
    { id: "122", name: "CazéTV", category_id: "esportes", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/122.m3u8", backup_urls: [], variants: [] },
    { id: "123", name: "Premiere FC", category_id: "esportes", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/123.m3u8", backup_urls: [], variants: [] },
    { id: "124", name: "ESPN 2", category_id: "esportes", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/124.m3u8", backup_urls: [], variants: [] },
    { id: "130", name: "Telecine Premium", category_id: "filmes", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/130.m3u8", backup_urls: [], variants: [] },
    { id: "131", name: "HBO", category_id: "filmes", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/131.m3u8", backup_urls: [], variants: [] },
    { id: "132", name: "TNT", category_id: "filmes", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/132.m3u8", backup_urls: [], variants: [] },
    { id: "140", name: "Globo News", category_id: "noticias", quality: "FHD", primary_url: "http://cdn.exemplo/live/user/pass/140.m3u8", backup_urls: [], variants: [] },
    { id: "141", name: "CNN Brasil", category_id: "noticias", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/141.m3u8", backup_urls: [], variants: [] },
    { id: "150", name: "Cartoon Network", category_id: "infantil", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/150.m3u8", backup_urls: [], variants: [] },
    { id: "151", name: "Discovery Kids", category_id: "infantil", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/151.m3u8", backup_urls: [], variants: [] },
    { id: "160", name: "Multishow", category_id: "variedades", quality: "HD", primary_url: "http://cdn.exemplo/live/user/pass/160.m3u8", backup_urls: [], variants: [] }
  ],
  vod_categories: [
    { id: "acao", name: "Ação" },
    { id: "comedia", name: "Comédia" },
    { id: "drama", name: "Drama" },
    { id: "terror", name: "Terror" },
    { id: "animacao", name: "Animação" },
    { id: "nacional", name: "Nacional" }
  ],
  vods: [
    { id: "5001", title: "Operação Relâmpago", category_id: "acao", quality: "FHD", year: "2025", plot: "Um grupo de elite corre contra o tempo para impedir um ataque coordenado em três capitais. Ação de alto impacto com perseguições práticas e trilha eletrônica.", stream_url: "http://cdn.exemplo/movie/user/pass/5001.mp4", backup_urls: ["http://backup.exemplo/movie/user/pass/5001.mp4"] },
    { id: "5002", title: "Rindo à Toa", category_id: "comedia", quality: "HD", year: "2024", plot: "Dois amigos desastrados herdam um food truck e decidem atravessar o país em busca do festival perfeito.", stream_url: "http://cdn.exemplo/movie/user/pass/5002.mp4", backup_urls: [] },
    { id: "5003", title: "A Última Estação", category_id: "drama", quality: "FHD", year: "2025", plot: "Uma engenheira ferroviária descobre um segredo antigo escondido nos trilhos de uma cidadezinha do interior.", stream_url: "http://cdn.exemplo/movie/user/pass/5003.mp4", backup_urls: [] },
    { id: "5004", title: "Sussurros da Casa Alta", category_id: "terror", quality: "FHD", year: "2024", plot: "Uma família se muda para uma mansão isolada e começa a ouvir vozes que conhecem seus nomes.", stream_url: "http://cdn.exemplo/movie/user/pass/5004.mp4", backup_urls: [] },
    { id: "5005", title: "Guardiões do Vale", category_id: "animacao", quality: "FHD", year: "2025", plot: "Uma jovem inventora e seu lobo mecânico protegem uma vila mágica de uma tempestade de cristais.", stream_url: "http://cdn.exemplo/movie/user/pass/5005.mp4", backup_urls: [] },
    { id: "5006", title: "O Rei da Praça", category_id: "nacional", quality: "HD", year: "2023", plot: "Comédia dramática sobre um malandro de bairro que tenta salvar o bloco de carnaval da sua rua.", stream_url: "http://cdn.exemplo/movie/user/pass/5006.mp4", backup_urls: [] },
    { id: "5007", title: "Linha de Fuga", category_id: "acao", quality: "HD", year: "2024", plot: "Um piloto aposentado é forçado a fazer um último voo noturno sobre a Amazônia.", stream_url: "http://cdn.exemplo/movie/user/pass/5007.mp4", backup_urls: [] },
    { id: "5008", title: "Café com Destino", category_id: "comedia", quality: "HD", year: "2025", plot: "Uma barista descobre que cada café que prepara muda o dia de um cliente diferente.", stream_url: "http://cdn.exemplo/movie/user/pass/5008.mp4", backup_urls: [] },
    { id: "5009", title: "Cidade Submersa", category_id: "drama", quality: "FHD", year: "2025", plot: "Após uma enchente histórica, moradores de uma cidade litorânea reconstroem suas vidas sobre as ruínas.", stream_url: "http://cdn.exemplo/movie/user/pass/5009.mp4", backup_urls: [] },
    { id: "5010", title: "Noite Sem Fim", category_id: "terror", quality: "HD", year: "2025", plot: "Um plantão noturno em um hospital de beira de estrada vira um pesadelo quando as luzes começam a piscar.", stream_url: "http://cdn.exemplo/movie/user/pass/5010.mp4", backup_urls: [] },
    { id: "5011", title: "Robôs de Papel", category_id: "animacao", quality: "HD", year: "2024", plot: "Um garoto constrói autômatos de papelão que ganham vida durante a madrugada.", stream_url: "http://cdn.exemplo/movie/user/pass/5011.mp4", backup_urls: [] },
    { id: "5012", title: "Futebol de Várzea", category_id: "nacional", quality: "HD", year: "2025", plot: "O time mais bagunceiro do bairro aposta todas as fichas em um campeonato regional.", stream_url: "http://cdn.exemplo/movie/user/pass/5012.mp4", backup_urls: [] }
  ],
  series_categories: [
    { id: "serie_drama", name: "Drama" },
    { id: "serie_acao", name: "Ação" },
    { id: "serie_comedia", name: "Comédia" },
    { id: "serie_doc", name: "Documentário" }
  ],
  series: [
    { id: "7001", title: "Distrito 9", category_id: "serie_acao", quality: "FHD", plot: "Uma delegacia na periferia de São Paulo enfrenta o crime organizado com equipes reduzidas e tecnologia improvisada.", seasons: ["1", "2"], episodes: [
      { id: "7101", season: "1", episode_num: "1", title: "Linha Cruzada", duration: "48 min", stream_url: "http://cdn.exemplo/series/user/pass/7101.mp4", backup_urls: [] },
      { id: "7102", season: "1", episode_num: "2", title: "Sinal Fechado", duration: "46 min", stream_url: "http://cdn.exemplo/series/user/pass/7102.mp4", backup_urls: [] },
      { id: "7103", season: "2", episode_num: "1", title: "Novo Turno", duration: "50 min", stream_url: "http://cdn.exemplo/series/user/pass/7103.mp4", backup_urls: [] },
      { id: "7104", season: "2", episode_num: "2", title: "Testemunha", duration: "47 min", stream_url: "http://cdn.exemplo/series/user/pass/7104.mp4", backup_urls: [] }
    ]},
    { id: "7002", title: "Família em Obra", category_id: "serie_comedia", quality: "HD", plot: "Reforma de casa, brigas de herança e muito café: a rotina de três irmãos que herdam um sobrado caindo aos pedaços.", seasons: ["1"], episodes: [
      { id: "7201", season: "1", episode_num: "1", title: "A Chave Perdida", duration: "32 min", stream_url: "http://cdn.exemplo/series/user/pass/7201.mp4", backup_urls: [] },
      { id: "7202", season: "1", episode_num: "2", title: "Parede Mestra", duration: "30 min", stream_url: "http://cdn.exemplo/series/user/pass/7202.mp4", backup_urls: [] },
      { id: "7203", season: "1", episode_num: "3", title: "Vazamento", duration: "31 min", stream_url: "http://cdn.exemplo/series/user/pass/7203.mp4", backup_urls: [] }
    ]},
    { id: "7003", title: "Horizonte Selvagem", category_id: "serie_doc", quality: "FHD", plot: "Série documental sobre os ecossistemas brasileiros e as pessoas que vivem deles.", seasons: ["1"], episodes: [
      { id: "7301", season: "1", episode_num: "1", title: "Cerrado", duration: "44 min", stream_url: "http://cdn.exemplo/series/user/pass/7301.mp4", backup_urls: [] },
      { id: "7302", season: "1", episode_num: "2", title: "Pantanal", duration: "45 min", stream_url: "http://cdn.exemplo/series/user/pass/7302.mp4", backup_urls: [] }
    ]},
    { id: "7004", title: "Código Vermelho", category_id: "serie_drama", quality: "FHD", plot: "Médicos de um hospital público lidam com escolhas impossíveis durante uma crise de abastecimento.", seasons: ["1"], episodes: [
      { id: "7401", season: "1", episode_num: "1", title: "Primeiro Plantão", duration: "52 min", stream_url: "http://cdn.exemplo/series/user/pass/7401.mp4", backup_urls: [] },
      { id: "7402", season: "1", episode_num: "2", title: "Sem Leito", duration: "49 min", stream_url: "http://cdn.exemplo/series/user/pass/7402.mp4", backup_urls: [] }
    ]}
  ],
  games: [
    { id: "g1", time1: "Palmeiras", time2: "Flamengo", competicao: "Brasileirão · Rodada 34", horario: "16:00", status: "AO VIVO", placar_time1: "1", placar_time2: "0", canais: [{ nome: "ESPN Brasil", img_url: "" }] },
    { id: "g2", time1: "Corinthians", time2: "São Paulo", competicao: "Brasileirão · Rodada 34", horario: "18:30", status: "HOJE", placar_time1: "", placar_time2: "", canais: [{ nome: "Premiere FC", img_url: "" }] },
    { id: "g3", time1: "Real Madrid", time2: "Barcelona", competicao: "La Liga", horario: "21:00", status: "HOJE", placar_time1: "", placar_time2: "", canais: [{ nome: "SporTV", img_url: "" }] },
    { id: "g4", time1: "Brasil", time2: "Argentina", competicao: "Eliminatórias", horario: "21:30", status: "HOJE", placar_time1: "", placar_time2: "", canais: [{ nome: "CazéTV", img_url: "" }] }
  ],
  /* Itens assistidos em outro aparelho da mesma conta (simula GET /progress do Painel v2). */
  cross_device_progress: [
    { stream_type: "movie", stream_id: "5003", title: "A Última Estação", current_time: 1320, duration: 5400, completed: false, updated_at: "2026-12-24T21:40:00Z" },
    { stream_type: "series", series_id: "7001", stream_id: "7102", season_num: 1, episode_num: 2, title: "Sinal Fechado", current_time: 1640, duration: 2760, completed: false, updated_at: "2026-12-24T22:10:00Z" }
  ],
  epg: {
    "101": [
      { title: "Jornal da Manhã", time: "07:00 - 09:00", now: false },
      { title: "Bom Dia Brasil", time: "09:00 - 11:30", now: true },
      { title: "Globo Esporte", time: "11:30 - 12:45", now: false },
      { title: "Jornal Hoje", time: "12:45 - 13:45", now: false }
    ],
    "120": [
      { title: "ESPN FC", time: "10:00 - 12:00", now: false },
      { title: "Palmeiras x Flamengo", time: "16:00 - 18:00", now: true },
      { title: "Bate-Bola", time: "18:00 - 20:00", now: false }
    ],
    "122": [
      { title: "Pré-jogo CazéTV", time: "15:30 - 16:00", now: true },
      { title: "Brasil x Argentina", time: "21:30 - 23:30", now: false }
    ],
    default: [
      { title: "Programação Local", time: "08:00 - 10:00", now: false },
      { title: "Atração do Dia", time: "10:00 - 12:00", now: true },
      { title: "Sessão da Tarde", time: "12:00 - 14:00", now: false }
    ]
  }
};
