// PT/EN STRINGS table, t(), applyTranslations(), setLang().
import { map } from "./map.js";
import { state } from "./state.js";
import { updateBridgeMeta } from "./bridges.js";
import { updateImpassableMeta } from "./water.js";
import { syncPointDisplays, syncRefDisplay, updateRunButtonState } from "./points.js";
import { estimateRunTime } from "./estimate.js";
import { syncMaxsegAnchor } from "./maxseg.js";

// ============================================================================
// i18n
// ============================================================================
// Tiny translation layer: a single STRINGS dict, plus three hooks:
//   t(key, ...args)     — look up the current-language string, optional
//                          {0}/{1} placeholder substitution.
//   applyTranslations() — walks the DOM and substitutes textContent /
//                          innerHTML / title for every [data-i18n*] element.
//   setLang(lang)       — flips the active language (persists in localStorage)
//                          and re-applies.
//
// HTML elements opt in via:
//   data-i18n="key"       → textContent
//   data-i18n-html="key"  → innerHTML  (use for strings with markup)
//   data-i18n-title="key" → title attribute
//   data-i18n-aria="key"  → aria-label (controls with no visible label)
//
// JS-set strings (status messages, computed labels) call t("key") directly.

const STRINGS = {
  // ---- Header / chrome --------------------------------------------------
  "title":               { pt: "Simujaules",       en: "Simujaules" },
  "subtitle":            { pt: "Imaginador de caminhos fáceis para o encontro", en: "Imagining easy paths to the gathering" },
  "lang.toggle.title":   { pt: "Idioma — clique para alternar PT/EN", en: "Language — click to switch PT/EN" },
  // (engine.* strings removed along with the engine-tag pill.)
  "locate.title":        { pt: "Centralizar na minha localização",     en: "Center on my location" },
  "map.zoom_in":         { pt: "Aproximar",                             en: "Zoom in" },
  "map.zoom_out":        { pt: "Afastar",                               en: "Zoom out" },
  "locate.requesting":   { pt: "Buscando localização…",                 en: "Locating…" },
  "locate.centered":     { pt: "Centralizado em {0}, {1}.",             en: "Centred at {0}, {1}." },
  "locate.denied":       { pt: "Acesso à localização negado.",          en: "Location access denied." },
  // Busca de endereços (🔍 geocoding via Photon; ver o bloco geo-search).
  "eye.title":             { pt: "Esconder os controles (só o mapa)", en: "Hide the controls (map only)" },
  "geosearch.title":       { pt: "Buscar endereço ou lugar",  en: "Search address or place" },
  "geosearch.placeholder": { pt: "Buscar endereço ou lugar…", en: "Search an address or place…" },
  "geosearch.results":     { pt: "Resultados da busca",       en: "Search results" },
  "geosearch.searching":   { pt: "Buscando…",                 en: "Searching…" },
  "geosearch.none":        { pt: "Nenhum resultado — tente incluir bairro ou cidade", en: "No results — try adding a neighbourhood or city" },
  "geosearch.net_error":   { pt: "Erro de rede na busca",     en: "Search network error" },
  "geosearch.attrib":      { pt: "busca <a href=\"https://photon.komoot.io/\" target=\"_blank\" rel=\"noopener\">Photon</a> · dados © colaboradores do <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a>", en: "search <a href=\"https://photon.komoot.io/\" target=\"_blank\" rel=\"noopener\">Photon</a> · data © <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a> contributors" },
  // ---- Status / feedback line (#status) ---------------------------------
  // High-frequency lifecycle + validation messages and the FABDEM loader
  // (which was written in PT, so EN users saw stray Portuguese). {0}-style
  // placeholders are filled by t(); user-derived text is escaped by callers.
  "status.loading_dem": { pt: "Carregando o terreno…", en: "Loading the terrain…" },
  "status.computing":        { pt: "Calculando…",                                      en: "Computing…" },
  "status.done_ms":          { pt: "Concluído em {0} ms.",                             en: "Done in {0} ms." },
  "status.engine_wasm":      { pt: " (motor WebAssembly)",                             en: " (WebAssembly engine)" },
  "status.network_loaded": { pt: "Ruas carregadas.", en: "Streets loaded." },
  "status.load_dem_first": { pt: "Escolha um terreno primeiro (passo 1).", en: "Choose a terrain first (step 1)." },
  "status.src_set": { pt: "Partida marcada. Toque em Calcular — ou marque antes a chegada.", en: "Start set. Tap Compute — or set the end point first." },
  "status.both_set": { pt: "Partida e chegada marcadas. Toque em Calcular.", en: "Start and end set. Tap Compute." },
  "status.src_replaced": { pt: "Partida trocada. Toque para marcar a chegada, ou calcule.", en: "Start replaced. Tap to set the end, or compute." },
  "status.density_needs_ref": { pt: "A densidade precisa de ao menos um ponto de referência — toque no mapa ou use “Distribuir aleatórios”.", en: "Density needs at least one reference point — tap the map or use “Place random”." },
  "status.topn_needs_dst": { pt: "Marque a chegada para comparar rotas.", en: "Set the end point to compare routes." },
  "status.fabdem_too_large": { pt: "Área grande demais (~{0} MB, {1}×{2} células; o limite é {3} MB). Aproxime o mapa.", en: "Area too large (~{0} MB, {1}×{2} cells; the limit is {3} MB). Zoom in." },
  "status.fabdem_none": { pt: "Não há terreno FABDEM nesta área (mar aberto, ou fora de ±60° de latitude).", en: "No FABDEM terrain in this area (open sea, or beyond ±60° latitude)." },
  "status.fabdem_fetching": { pt: "Baixando o terreno desta área ({0} parte(s))…", en: "Downloading the terrain for this area ({0} part(s))…" },
  "status.fabdem_mosaic": { pt: "Montando o terreno: parte {0} de {1}…", en: "Assembling the terrain: part {0} of {1}…" },
  "status.fabdem_all_failed": { pt: "Não deu para baixar o terreno desta área. Confira a conexão.", en: "Could not download the terrain for this area. Check the connection." },
  "status.fabdem_partial": { pt: "Atenção: {0} de {1} partes do terreno não baixaram — o terreno ficou com buracos. Carregue de novo para tentar outra vez.", en: "Note: {0} of {1} terrain parts did not download — the terrain has holes. Load again to retry." },
  "status.fabdem_failed": { pt: "Não deu para baixar o terreno desta área. Confira a conexão.", en: "Could not download the terrain for this area. Check the connection." },
  // DEM loading
  "status.fetching":         { pt: "Buscando {0}…",                                  en: "Fetching {0}…" },
  "status.loading_label":    { pt: "Carregando {0}…",                                en: "Loading {0}…" },
  "status.error_generic":    { pt: "Erro: {0}",                                      en: "Error: {0}" },
  "status.dem_lonlat":       { pt: "Terreno em latitude/longitude — distâncias aproximadas pela latitude (boas a ~0,3% em áreas com menos de ~50 km).", en: "Terrain in latitude/longitude — distances approximated from latitude (good to ~0.3% for areas under ~50 km)." },
  "status.dem_no_geotransform":{ pt: "O GeoTIFF não tem metadados de georreferenciamento (ModelPixelScale/tie points). Use um GeoTIFF georreferenciado.", en: "The GeoTIFF lacks geotransform metadata (ModelPixelScale/tie points). Use a properly georeferenced GeoTIFF." },
  "status.mask_no_geotransform":{ pt: "O GeoTIFF de máscara não tem metadados de georreferenciamento (ModelPixelScale/tie points).", en: "Mask GeoTIFF lacks geotransform metadata (ModelPixelScale / tie points)." },
  "status.dem_loaded": { pt: "{0} carregado. Toque no mapa para marcar a partida.", en: "{0} loaded. Tap the map to set the start." },
  "status.dem_projected":    { pt: "{0} carregado, mas usa um sistema de coordenadas que o mapa não lê (o mapa só entende latitude/longitude, EPSG:4326) — toques no mapa e camadas não estão disponíveis. Reprojete o terreno para EPSG:4326 para usar o mapa.", en: "{0} loaded, but it uses a coordinate system the map can't read (the map only understands latitude/longitude, EPSG:4326) — map taps and layers are unavailable. Reproject the terrain to EPSG:4326 to use the map." },
  "status.map_not_ready":    { pt: "Mapa não está pronto.",                          en: "Map not ready." },
  "status.map_bounds_failed":{ pt: "Não foi possível ler os limites do mapa.",       en: "Couldn't read map bounds." },
  "status.compute_failed":   { pt: "O cálculo falhou — {0}. Tente de novo (se foi falta de memória, use um terreno menor ou um limite de energia menor).", en: "The calculation failed — {0}. Try again (if it ran out of memory, use a smaller terrain or a lower energy limit)." },
  // Network (.gpkg / OSM)
  "status.gpkg_failed":      { pt: "Falha ao carregar .gpkg: {0}",                   en: ".gpkg load failed: {0}" },
  "status.net_zero_cells":   { pt: "As ruas não caíram em nenhuma célula deste terreno — não foram aplicadas. Verifique o sistema de coordenadas (CRS) do .gpkg e se ele tem linhas (LineString) dentro da área do terreno.", en: "The streets did not land on any cell of this terrain — not applied. Check the .gpkg's coordinate system (CRS) and that it has lines (LineString) inside the terrain's area." },
  "status.net_zero_cells_src":{ pt: "{0}: não caiu em nenhuma célula deste terreno — não aplicado.", en: "{0}: landed on no cell of this terrain — not applied." },
  "status.net_too_large": { pt: "Ruas demais para desenhar como linhas — elas continuam valendo no cálculo.", en: "Too many streets to draw as lines — they still count in the calculation." },
  "status.osm_no_intersect": { pt: "O mapa não está mostrando o terreno carregado — vá até ele primeiro.", en: "The map is not showing the loaded terrain — go to it first." },
  "status.osm_net_geographic":{ pt: "Buscar ruas no OpenStreetMap precisa de um terreno em latitude/longitude (EPSG:4326) — o terreno atual usa outro sistema de coordenadas.", en: "Getting streets from OpenStreetMap needs a terrain in latitude/longitude (EPSG:4326) — the current terrain uses another coordinate system." },
  "status.osm_querying": { pt: "Buscando as ruas no OpenStreetMap…", en: "Getting the streets from OpenStreetMap…" },
  "status.osm_parsing": { pt: "Lendo as ruas…", en: "Reading the streets…" },
  "status.osm_rasterising": { pt: "Desenhando {0} ruas no terreno…", en: "Drawing {0} streets onto the terrain…" },
  "status.osm_failed": { pt: "Não deu para buscar as ruas no OpenStreetMap. Tente de novo em um minuto.", en: "Could not get the streets from OpenStreetMap. Try again in a minute." },
  "status.osm_no_ways": { pt: "Não há ruas mapeadas nesta área.", en: "No mapped streets in this area." },
  "status.water_geographic": { pt: "Buscar a água no OpenStreetMap precisa de um terreno em latitude/longitude.", en: "Getting the water from OpenStreetMap needs a terrain in latitude/longitude." },
  "status.water_querying": { pt: "Buscando rios e lagos…", en: "Getting rivers and lakes…" },
  "status.water_parsing": { pt: "Lendo rios e lagos…", en: "Reading rivers and lakes…" },
  "status.water_rasterising": { pt: "Desenhando {0} áreas de água no terreno…", en: "Drawing {0} water areas onto the terrain…" },
  "status.water_none": { pt: "Não há água mapeada nesta área.", en: "No mapped water in this area." },
  "status.water_done": { pt: "Água carregada: {0} células viraram barreira.", en: "Water loaded: {0} cells became barriers." },
  "status.water_no_sea":     { pt: "Mar não carregado ({0}): se este terreno chega ao mar, o mar ficou ABERTO — tente de novo ou use “Buscar a água no OpenStreetMap (Overpass)”.", en: "Sea not loaded ({0}): if this terrain reaches the sea, the sea was left OPEN — try again or use “Get the water from OpenStreetMap (Overpass)”." },
  "status.water_failed": { pt: "Não deu para buscar a água no OpenStreetMap. Tente de novo em um minuto.", en: "Could not get the water from OpenStreetMap. Try again in a minute." },
  "status.overpass_http":    { pt: "Overpass HTTP {0} (ocupado? tente de novo em um minuto)", en: "Overpass HTTP {0} (busy? try again in a minute)" },
  "status.vec_reading":      { pt: "Lendo {0} ({1} MB)…",                            en: "Reading {0} ({1} MB)…" },
  "status.vec_init_sql":     { pt: "Inicializando sql.js…",                          en: "Initializing sql.js…" },
  "status.sqljs_unavailable":{ pt: "sql.js não carregou (CDN bloqueado, ou offline antes do primeiro uso?)", en: "sql.js didn't load (CDN blocked, or offline before it was ever fetched?)" },
  "status.vec_rasterising_of":   { pt: "Rasterizando… <span class=\"v\">{0}</span>/{1} ({2} desenhadas)", en: "Rasterising… <span class=\"v\">{0}</span>/{1} ({2} drawn)" },
  "status.vec_rasterising_scan": { pt: "Rasterizando… <span class=\"v\">{0}</span> varridas, {1} desenhadas", en: "Rasterising… <span class=\"v\">{0}</span> scanned, {1} drawn" },
  "status.net_meta_drawn": { pt: "<span class=\"v\">{0}</span> trechos de rua carregados<br/><span class=\"v\">{1}</span> células de rua ({2}% do terreno)", en: "<span class=\"v\">{0}</span> street stretches loaded<br/><span class=\"v\">{1}</span> street cells ({2}% of the terrain)" },
  "status.net_meta_zero":    { pt: "EPSG:{0} · varridas <span class=\"v\">{1}</span> feições, desenhadas {2} — <span style=\"color:#ff6b6b\">0 células neste terreno</span>", en: "EPSG:{0} · scanned <span class=\"v\">{1}</span> features, drew {2} — <span style=\"color:#ff6b6b\">0 cells on this terrain</span>" },
  "status.load_superseded":  { pt: "Carregamento cancelado — o terreno mudou durante a operação.", en: "Load cancelled — the terrain changed during the operation." },
  // Point picking / snapping
  "status.click_outside": { pt: "Toque dentro do retângulo tracejado.", en: "Tap inside the dashed rectangle." },
  "status.click_nodata": { pt: "Este ponto não tem dado de terreno — escolha outro.", en: "No terrain data at this point — choose another." },
  "status.net_no_snap_click":{ pt: "As ruas carregadas não ocupam nenhuma célula útil deste terreno (verifique o sistema de coordenadas e a geometria) — não dá para levar o toque até uma rua. Desmarque “Calcular só pelas ruas” ou remova as ruas para continuar.", en: "The loaded streets cover no usable cell of this terrain (check their coordinate system and geometry) — a tap can't be moved onto a street. Untick “Compute along the streets only” or remove the streets to continue." },
  "status.snap_failed_label":{ pt: "{0}: não dá para levar este ponto até uma rua — as ruas carregadas não ocupam nenhuma célula útil deste terreno (verifique o sistema de coordenadas e a geometria). Outra saída: desmarque “Calcular só pelas ruas”.", en: "{0}: this point can't be moved onto a street — the loaded streets cover no usable cell of this terrain (check their coordinate system and geometry). Or untick “Compute along the streets only”." },
  "status.refs_no_snap":     { pt: "Não dá para levar os pontos de referência até as ruas — as ruas carregadas não ocupam nenhuma célula útil deste terreno. Outra saída: desmarque “Calcular só pelas ruas”.", en: "The reference points can't be moved onto the streets — the loaded streets cover no usable cell of this terrain. Or untick “Compute along the streets only”." },
  // Compute progress / backend / interp / graph
  "status.worker_error":     { pt: "Erro no worker: {0}",                            en: "Worker error: {0}" },
  "status.density_progress": { pt: "Calculando densidade: ref {0}/{1} ({2}%)",       en: "Computing density: ref {0}/{1} ({2}%)" },
  "status.computing_pct":    { pt: "Calculando… {0}%",                               en: "Computing… {0}%" },
  "status.time_left":        { pt: "{0} — faltam {1}",                               en: "{0} — {1} left" },
  "status.interpolating_net": { pt: "Interpolando a partir das ruas…", en: "Interpolating from the streets…" },
  "status.interpolating_energy":{ pt: "Interpolando o campo de energia…",            en: "Interpolating energy field…" },
  "status.backend_computing":   { pt: "Calculando no servidor de cálculo…", en: "Computing on the compute server…" },
  "status.backend_computing_elapsed":{ pt: "Calculando no servidor de cálculo… {0} decorridos", en: "Computing on the compute server… {0} elapsed" },
  "cloud.machine":         { pt: "Máquina da nuvem", en: "Cloud machine" },
  // Preços de referência ON-DEMAND em southamerica-east1 (jul/2026, ~R$5,50/US$;
  // N vCPUs ≈ N·US$0,068/h). A VM roda SPOT (60–90% mais barato, flutua) — os
  // rótulos são teto aproximado, não fatura. Recalcule se mover de região.
  "cloud.m8":              { pt: "8 vCPUs · 32 GB — ~R$ 3/h",    en: "8 vCPUs · 32 GB — ~R$3/h (~US$0.55)" },
  "cloud.m32":             { pt: "32 vCPUs · 128 GB — ~R$ 12/h", en: "32 vCPUs · 128 GB — ~R$12/h (~US$2.20)" },
  "cloud.m128":            { pt: "128 vCPUs · 512 GB — ~R$ 48/h", en: "128 vCPUs · 512 GB — ~R$48/h (~US$8.70)" },
  "status.cloud_computing":     { pt: "Calculando na nuvem…",                        en: "Computing in the cloud…" },
  "status.cloud_computing_elapsed":{ pt: "Calculando na nuvem… {0} decorridos",      en: "Computing in the cloud… {0} elapsed" },
  "status.backend_fallback": { pt: "Servidor de cálculo indisponível — calculando neste aparelho… (motivo: {0})", en: "Compute server unavailable — computing on this device… (reason: {0})" },
  "status.building_graph": { pt: "Montando o grafo das ruas…", en: "Building the street graph…" },
  "status.graph_done": { pt: "Pronto em {0} (grafo: {1} nós, {2} arestas){3}.", en: "Done in {0} (graph: {1} nodes, {2} edges){3}." },
  "status.graph_route_note": { pt: " · {0} rota(s)",                                 en: " · {0} route(s)" },
  // Bundle / export
  "status.nothing_rendered": { pt: "Nada renderizado ainda — rode um cálculo primeiro.", en: "Nothing rendered yet — run a compute first." },
  "status.no_layers_export": { pt: "Nenhuma camada renderizada para exportar.",      en: "No rendered layers to export." },
  "status.exported_layers":  { pt: "Exportadas {0} camada(s) renderizada(s) ({1} MB).", en: "Exported {0} rendered layer(s) ({1} MB)." },
  "status.export_failed":    { pt: "Falha ao exportar: {0}",                         en: "Export failed: {0}" },
  "status.download_need_dem":{ pt: "Carregue um terreno, clique em Calcular e depois baixe.", en: "Load a terrain, press Compute, then download." },
  "status.download_need_compute":{ pt: "Nada para baixar ainda — clique em Calcular primeiro.", en: "Nothing to download yet — press Compute first." },
  "status.jszip_failed":     { pt: "JSZip não carregou — verifique a rede/console.", en: "JSZip didn't load — check the network/console." },
  "status.building_bundle":  { pt: "Montando o pacote…", en: "Building bundle…" },
  "status.bundle_saved":     { pt: "Pacote salvo ({0} MB).", en: "Saved bundle ({0} MB)." },
  "status.download_failed":  { pt: "Falha ao baixar: {0}",                           en: "Download failed: {0}" },
  "status.reload_failed":    { pt: "Falha ao recarregar: {0}",                       en: "Reload failed: {0}" },
  "status.bundle_restored":  { pt: "Pacote restaurado do cache — todas as camadas salvas re-renderizadas. Sem recálculo.", en: "Bundle restored from cache — all saved layers re-rendered. No recompute needed." },
  "status.bundle_dem_mismatch":{ pt: "Tamanho do terreno não bate — o pacote era para {0}×{1}, o terreno carregado é {2}×{3}. Parâmetros aplicados; saídas binárias ignoradas. Carregue o terreno correspondente para restaurar as camadas.", en: "Terrain size mismatch — bundle was for {0}×{1}, loaded terrain is {2}×{3}. Parameters applied; binary outputs skipped. Load the matching terrain to restore overlays." },
  "status.bundle_dem_mismatch_pending":{ pt: "Terreno carregado ({0}×{1}) não corresponde ao pacote pendente ({2}×{3}) — carregue o terreno correspondente para restaurá-lo.", en: "Terrain loaded ({0}×{1}) doesn't match the pending bundle ({2}×{3}) — load the matching terrain to restore it." },
  "status.bundle_dem_extent_mismatch":{ pt: "Terreno tem o mesmo tamanho ({0}×{1}) do pacote, mas é de outra área — provavelmente outro recorte. Parâmetros aplicados; saídas binárias ignoradas. Carregue o terreno correto para restaurar as camadas.", en: "Terrain matches the bundle's size ({0}×{1}) but covers a different area — likely a different tile. Parameters applied; binary outputs skipped. Load the correct terrain to restore overlays." },
  "status.bundle_params_loaded":{ pt: "Parâmetros do pacote carregados. Clique em Calcular para reproduzir.", en: "Bundle parameters loaded. Press Compute to reproduce." },
  "status.bundle_need_dem":  { pt: "Pacote carregado. Agora carregue o terreno correspondente{0} e clique em Calcular.", en: "Bundle loaded. Now load the matching terrain{0} and press Compute." },
  "status.bundle_loaded":    { pt: "Pacote carregado. Toque no mapa para marcar a partida.", en: "Bundle loaded. Tap the map to set the start." },
  "status.bundle_graph_not_restored":{ pt: "Este pacote é de um cálculo pelo traçado exato das ruas (grafo): o resultado (graph_edges.geojson) não pode ser restaurado e as ruas não viajam no pacote — carregue as ruas de novo (.gpkg ou OpenStreetMap) antes de recalcular, senão o cálculo usa a grade.", en: "This bundle comes from a run along the exact street lines (graph): its result (graph_edges.geojson) can't be restored and the streets don't travel with the bundle — load the streets again (.gpkg or OpenStreetMap) before recomputing, otherwise the run falls back to the grid." },
  "locate.unavailable":  { pt: "Localização indisponível.",             en: "Location unavailable." },
  "locate.timeout":      { pt: "Tempo esgotado ao buscar localização.", en: "Location lookup timed out." },
  "locate.error":        { pt: "Erro ao buscar localização.",           en: "Location lookup failed." },
  "locate.unsupported":  { pt: "Geolocalização não suportada.",         en: "Geolocation not supported." },
  "help.title":          { pt: "Como funciona", en: "How it works" },

  // ---- Group: Load DEM --------------------------------------------------
  "group.io": { pt: "Arquivos: importar e exportar", en: "Files: import and export" },
  "group.inputs": { pt: "1. Terreno e mapa", en: "1. Terrain and map" },
  "group.compute": { pt: "2. Pontos e opções", en: "2. Points and options" },
  "group.execution": { pt: "2C. Onde calcular", en: "2C. Where to compute" },
  "config.hint":         { pt: "Configuração", en: "Settings" },
  "config.export":       { pt: "Exportar config", en: "Export config" },
  "config.import":       { pt: "Importar config", en: "Import config" },
  "config.reset":        { pt: "Restaurar padrões", en: "Reset to defaults" },
  "config.imported":     { pt: "Configuração importada.", en: "Config imported." },
  "config.import_error": { pt: "Falha ao importar a configuração", en: "Failed to import config" },
  "config.reset_confirm":{ pt: "Restaurar todas as configurações para os padrões? A página será recarregada.", en: "Reset all settings to defaults? The page will reload." },
  "group.flows": { pt: "0. Fluxos prontos", en: "0. Ready-made flows" },
  "group.load_dem": { pt: "1A. Terreno", en: "1A. Terrain" },
  "examples.heading": { pt: "Escolha um terreno:", en: "Choose a terrain:" },
  "ex.sampa30": { pt: "Exemplo 1: Sítio Urbano de São Paulo", en: "Example 1: São Paulo urban site" },
  "ex.ariquemes": { pt: "Exemplo 2: Ariquemes, Rondônia", en: "Example 2: Ariquemes, Rondônia" },
  "ex.tag.sampa30": { pt: "100 pontos onde as pessoas moram, ida e volta com 150 kJ por perna, no terreno, em todas as vias e nas cicláveis · ~5 MB", en: "100 points where people live, round trip with 150 kJ each way, over the terrain, all streets and cycling streets · ~5 MB" },
  "ex.tag.ariquemes": { pt: "do centro para todo lado · ~7 MB", en: "from the centre outwards · ~7 MB" },
  "flow.standard": { pt: "Fluxo padrão, nesta parte do mapa", en: "Standard flow, on this part of the map" },
  "flow.tag.standard": { pt: "relevo FABDEM, ruas, água e 200 pontos onde as pessoas moram, 200 kJ, no terreno, em todas as vias e nas cicláveis", en: "FABDEM relief, streets, water and 200 points where people live, 200 kJ, over the terrain, all streets and cycling streets" },
  "flow.segments": { pt: "Fluxo padrão + 10 trechos de 5 km", en: "Standard flow + 10 stretches of 5 km" },
  "flow.tag.segments": { pt: "o mesmo, e os trechos que mais rotas compartilham", en: "the same, and the stretches most routes share" },
  "flow.big_title": { pt: "Esta área é grande", en: "This area is large" },
  "flow.big_lead": { pt: "São cerca de {0} × {1} km, {2} milhões de células. Vai demorar bem mais e ler bem mais dados da nuvem, pagos pelos créditos públicos.", en: "It is about {0} × {1} km, {2} million cells. It will take much longer and read much more data from the cloud, paid by the public credits." },
  "flow.big_memory": { pt: "Talvez a memória deste aparelho não baste: a página pode fechar ou recarregar no meio.", en: "This device's memory may not be enough: the page may close or reload midway." },
  "flow.big_two": { pt: "A comparação fica só entre o terreno livre e as ruas.", en: "Only the free terrain and the streets are compared." },
  "flow.big_yes": { pt: "Calcular mesmo assim", en: "Compute anyway" },
  "flow.big_no": { pt: "Voltar ao mapa", en: "Back to the map" },
  "flow.too_big": { pt: "Área grande demais para o fluxo padrão (~{0}×{1} km): aproxime o mapa.", en: "Area too large for the standard flow (~{0}×{1} km): zoom in." },
  "flow.nobody": { pt: "Ninguém mora aqui, pelos dados de população: {0} pontos espalhados por igual pelas ruas.", en: "Nobody lives here, by the population data: {0} points spread evenly along the streets." },
  "flow.searching": { pt: "Procurando os trechos que mais rotas compartilham…", en: "Finding the stretches most routes share…" },
  "flow.found": { pt: "{0} trechos de {1} km no mapa. Os números de cada um estão em 3C.c.", en: "{0} stretches of {1} km on the map. Each one's figures are in 3C.c." },
  "ex.aguapreta":        { pt: "Entorno da Água Preta", en: "Água Preta surroundings" },
  "ex.centro":           { pt: "Sampa Centro Expandido", en: "São Paulo central area" },
  "ex.geral":            { pt: "Sampa Sítio Urbano",    en: "São Paulo urban site" },
  "ex.fabdem": { pt: "Usar o relevo desta parte do mapa (FABDEM, ~30 m)", en: "Use the relief of this part of the map (FABDEM, ~30 m)" },
  "ex.tag.aguapreta": { pt: "~2 MB · na hora", en: "~2 MB · instant" },
  "ex.tag.centro":       { pt: "~34 MB · rápido",       en: "~34 MB · fast" },
  "ex.tag.geral":        { pt: "~540 MB · lento",       en: "~540 MB · slow" },
  "ex.tag.fabdem":       { pt: "≤ ~500 MB",              en: "≤ ~500 MB" },
  "dem.no_dem": { pt: "Nenhum terreno carregado.", en: "No terrain loaded." },
  "dem.meta_line":       { pt: "{0} · célula {1}", en: "{0} · cell {1}" },
  "dem.meta_more":       { pt: "Detalhes do terreno", en: "Terrain details" },
  "dem.meta_size":       { pt: "<span class=\"v\">{0} × {1}</span> células", en: "<span class=\"v\">{0} × {1}</span> cells" },
  "dem.meta_deg":        { pt: "célula em graus: <span class=\"v\">{0}</span>", en: "cell in degrees: <span class=\"v\">{0}</span>" },
  "dem.meta_origin":     { pt: "origem <span class=\"v\">{0}</span>", en: "origin <span class=\"v\">{0}</span>" },
  "bundle.reload_hint":  { pt: "Pacote (.zip ou .jsonld)", en: "Bundle (.zip or .jsonld)" },

  // ---- Group: Vector network -------------------------------------------
  "group.network": { pt: "1B. Ruas (opcional)", en: "1B. Streets (optional)" },
  "net.line_width":      { pt: "largura da linha (células)", en: "line width (cells)" },
  "net.snap_radius": { pt: "raio para levar o ponto até a rua (células)", en: "radius for moving a point onto a street (cells)" },
  "net.clear": { pt: "Remover as ruas", en: "Remove the streets" },
  "net.render_width":    { pt: "largura da linha (m)", en: "line width (m)" },
  "net.constrain": { pt: "Calcular só pelas ruas", en: "Compute along the streets only" },
  "net.graph_mode":      { pt: "Seguir o traçado exato das ruas (grafo)", en: "Follow the exact street lines (graph)" },
  "net.junctions":       { pt: "junções", en: "junctions" },
  "net.junctions_crossings": { pt: "nos cruzamentos", en: "at crossings" },
  "net.junctions_shared":    { pt: "extremos comuns", en: "shared endpoints" },
  "net.skip_main": { pt: "Deixar de fora vias expressas e avenidas principais sem cicloinfra", en: "Leave out motorways and main roads without cycling infrastructure" },
  "net.skip_main_tip": { pt: "Tira as vias que o OpenStreetMap marca como motorway, trunk ou primary, e os seus acessos. Ficam as que têm ciclovia, ciclofaixa, faixa compartilhada com bicicletas ou sinalização de rota ciclável. Vale para a próxima busca ou arquivo de ruas. Um lugar aonde só se chega por essas vias fica fora do alcance.", en: "Leaves out the roads OpenStreetMap marks as motorway, trunk or primary, and their ramps. Those with a cycle track, a cycle lane, a lane shared with bicycles or cycle-route signs stay. It applies to the next streets you get or open. A place that only these roads lead to is out of reach." },
  "net.skip_main_next": { pt: "Vale para a próxima busca: as ruas carregadas continuam como estão.", en: "It applies to the next streets you get: the loaded ones stay as they are." },
  "net.skip_main_done": { pt: "<span class=\"v\">{0}</span> trechos de vias principais sem cicloinfra ficaram de fora", en: "<span class=\"v\">{0}</span> stretches of main roads without cycling infrastructure left out" },
  "net.skip_main_file": { pt: "Este arquivo não diz o tipo das vias ou a cicloinfra: nenhuma ficou de fora.", en: "This file does not tell the road type or the cycling infrastructure: none was left out." },
  "net.skip_main_all": { pt: "Aqui só há vias principais sem cicloinfra, e a opção em 1B deixa todas de fora.", en: "There are only main roads without cycling infrastructure here, and the option in 1B leaves them all out." },
  "net.skip_main_cloud": { pt: "Esta busca ainda não sabe o tipo das vias. Para deixar de fora as vias principais, use “Buscar as ruas no OpenStreetMap (Overpass)”, em 1B; ou desmarque a opção.", en: "This source does not know the road types yet. To leave out the main roads, use “Get the streets from OpenStreetMap (Overpass)”, in 1B; or untick the option." },
  "net.osm": { pt: "Buscar as ruas no OpenStreetMap (Overpass)", en: "Get the streets from OpenStreetMap (Overpass)" },
  "net.fgb": { pt: "Buscar as ruas deste terreno", en: "Get the streets for this terrain" },
  "net.part_only": { pt: "O terreno é grande demais para buscar as ruas de uma vez: só entraram as da parte que estava à vista.", en: "The terrain is too large to get its streets at once: only those of the part in view came in." },
  "status.fgb_querying": { pt: "Buscando os dados na nuvem…", en: "Getting the data from the cloud…" },
  "status.fgb_progress": { pt: "Buscando as ruas: {0} trechos lidos…", en: "Getting the streets: {0} stretches read…" },
  "status.fgb_no_ways": { pt: "Não há ruas mapeadas nesta área.", en: "No mapped streets in this area." },
  "status.fgb_failed": { pt: "Não deu para buscar as ruas. Confira a conexão e tente de novo.", en: "Could not get the streets. Check the connection and try again." },
  "status.fgb_too_big": { pt: "Área grande demais para buscar as ruas (~{0}×{1} km) — aproxime o mapa.", en: "Area too large to get the streets (~{0}×{1} km) — zoom in." },
  "imp.fgb": { pt: "Buscar rios, lagos e mar desta área", en: "Get rivers, lakes and sea for this area" },
  "imp.fgb.title":       { pt: "As mesmas áreas d'água (natural=water / reservoir / riverbank) e rios (waterway=river) da busca no OpenStreetMap, mais o mar (polígonos de oceano derivados do litoral do OSM), tudo servido de FlatGeobufs do projeto via HTTP Range — sem Overpass. O mar só é consultado num terreno que desce até perto do nível do mar; se esse arquivo falhar, a máscara entra sem o mar e avisa. Rios em túnel não são filtrados (o FGB não traz a tag tunnel).", en: "The same water areas (natural=water / reservoir / riverbank) and rivers (waterway=river) as the OSM fetch, plus the sea (ocean polygons derived from the OSM coastline), all served from the project's FlatGeobufs via HTTP Range — no Overpass. The sea is only asked for on a terrain that comes down near sea level; if that file fails, the mask is installed without the sea and says so. Tunnelled rivers are not filtered out (the FGB carries no tunnel tag)." },
  "bridge.fgb": { pt: "Buscar pontes e túneis desta área", en: "Get bridges and tunnels for this area" },
  "bridge.fgb.title":    { pt: "As mesmas pontes/túneis de VIAS (highway=* com bridge/tunnel) da busca no OpenStreetMap, servidas do FlatGeobuf via HTTP Range — sem Overpass. Sem elevações `ele` mapeadas (os apoios caem no terreno); estruturas ferroviárias não entram (o FGB só tem vias).", en: "The same ROAD bridges/tunnels (highway=* with bridge/tunnel) as the OSM fetch, served from the FlatGeobuf via HTTP Range — no Overpass. No mapped `ele` elevations (abutments fall back to the terrain); railway structures are absent (the FGB is highway-only)." },
  "bridges.none_fgb": { pt: "Não há pontes nem túneis de rua mapeados nesta área.", en: "No mapped street bridges or tunnels in this area." },
  "net.example_viario":  { pt: "Viário RMSampa", en: "RMSampa road network" },
  "net.example_viario_tag": { pt: "~145 MB · nuvem · dados © OpenStreetMap, ODbL", en: "~145 MB · cloud · data © OpenStreetMap, ODbL" },
  "help.p.network_osm":  { pt: "As duas buscas trazem as ruas do terreno inteiro, onde quer que o mapa esteja. A do OpenStreetMap (Overpass) pode demorar ou estourar o limite do servidor num terreno grande: prefira então <em>Buscar as ruas deste terreno</em>.", en: "Both searches bring the streets of the whole terrain, wherever the map is. The OpenStreetMap (Overpass) one can take a while or hit the server's limit on a large terrain: use <em>Get the streets for this terrain</em> then." },
  "net.compare": { pt: "Comparar terreno, todas vias, e vias cicláveis", en: "Compare terrain, all streets and cycling streets" },
  "net.compare_tip": { pt: "Faz o mesmo cálculo três vezes: pelo terreno livre, por todas as vias e só pelas vias cicláveis. Vias cicláveis são todas menos as vias expressas e avenidas principais (motorway, trunk e primary no OpenStreetMap, e os seus acessos) sem ciclovia, ciclofaixa, faixa compartilhada ou sinalização de rota ciclável. Depois, em “diferença”, no mapa, escolha as três juntas ou duas delas. Os pontos ficam sobre vias cicláveis, para os três cálculos partirem dos mesmos lugares.", en: "Runs the same calculation three times: over the free terrain, along all the streets, and along the cycling streets only. The cycling streets are all of them minus the motorways and main roads (motorway, trunk and primary in OpenStreetMap, and their ramps) without a cycle track, a cycle lane, a shared lane or cycle-route signs. Then, under “difference” on the map, choose all three together or two of them. The points are placed on cycling streets, so that the three calculations start from the same places." },
  "net.cycling_meta": { pt: "vias cicláveis: <span class=\"v\">{0}</span> células, sem os <span class=\"v\">{1}</span> trechos de vias principais sem cicloinfra", en: "cycling streets: <span class=\"v\">{0}</span> cells, without the <span class=\"v\">{1}</span> stretches of main roads without cycling infrastructure" },
  "net.compare_two_graph": { pt: "Vai comparar só o terreno livre com as ruas: seguindo o traçado exato, as vias cicláveis ainda não são separadas.", en: "It will compare only the free terrain and the streets: following the exact lines, the cycling streets are not told apart yet." },
  "net.compare_two_unknown": { pt: "Vai comparar só o terreno livre com as ruas: as ruas carregadas não dizem quais são cicláveis. “Buscar as ruas deste terreno” traz essa informação.", en: "It will compare only the free terrain and the streets: the loaded streets do not say which ones are for cycling. “Get the streets for this terrain” brings that." },
  "net.compare_two_same": { pt: "Vai comparar só o terreno livre com as ruas: aqui todas as vias são cicláveis.", en: "It will compare only the free terrain and the streets: all the streets here are cycling streets." },
  "net.compare_two_none": { pt: "Vai comparar só o terreno livre com as ruas: aqui só há vias principais sem cicloinfra.", en: "It will compare only the free terrain and the streets: there are only main roads without cycling infrastructure here." },
  "net.compare_two_big": { pt: "Vai comparar só o terreno livre com as ruas: três cálculos deste terreno não cabem na memória deste aparelho.", en: "It will compare only the free terrain and the streets: three calculations of this terrain do not fit in this device's memory." },
  "esrc.all": { pt: "todas as vias", en: "all streets" },
  "esrc.cycling": { pt: "vias cicláveis", en: "cycling streets" },
  "esrc.d_three": { pt: "diferença: terreno, todas as vias e vias cicláveis", en: "difference: terrain, all streets and cycling streets" },
  "esrc.d_all": { pt: "diferença: terreno e todas as vias", en: "difference: terrain and all streets" },
  "esrc.d_cycling": { pt: "diferença: terreno e vias cicláveis", en: "difference: terrain and cycling streets" },
  "esrc.d_streets": { pt: "diferença: todas as vias e vias cicláveis", en: "difference: all streets and cycling streets" },
  "esrc.pick": { pt: "O que comparar", en: "What to compare" },
  "esrc.p_three": { pt: "terreno × todas × cicláveis", en: "terrain × all × cycling" },
  "esrc.p_all": { pt: "terreno × todas", en: "terrain × all" },
  "esrc.p_cycling": { pt: "terreno × cicláveis", en: "terrain × cycling" },
  "esrc.p_streets": { pt: "todas × cicláveis", en: "all × cycling" },
  "net.graph_constrain_locked": { pt: "Seguindo o traçado exato das ruas, o cálculo é sempre pelas ruas — “Calcular só pelas ruas” fica ligado. A opção de comparar, em 1B, continua disponível: compara com o cálculo em grade, sem as ruas.", en: "When following the exact street lines the run is always along the streets — “Compute along the streets only” stays on. The compare option in 1B is still available: it compares against the grid run without the streets." },
  "layer.energy_source": { pt: "Cenário exibido (energia e passagens)", en: "Displayed scenario (energy & passes)" },
  "esrc.constrained":    { pt: "só pelas ruas", en: "streets only" },
  "esrc.unconstrained":  { pt: "terreno livre", en: "free terrain" },
  "esrc.short_constrained":   { pt: "ruas", en: "streets" },
  "esrc.short_unconstrained": { pt: "livre", en: "free" },
  "esrc.short_difference":    { pt: "diferença", en: "difference" },
  "esrc.difference":     { pt: "diferença (quanto as ruas custam a mais)", en: "difference (what the streets cost extra)" },
  "route.network": { pt: "rota pelas ruas", en: "street route" },
  "route.terrain": { pt: "rota pelo terreno livre", en: "free-terrain route" },
  "route.delta": { pt: "diferença (ruas − terreno)", en: "difference (streets − terrain)" },
  "route.terrain_meta": { pt: "rota pelo terreno livre: <span class=\"v\">{0}</span> · <span class=\"v\">{1}</span>", en: "free-terrain route: <span class=\"v\">{0}</span> · <span class=\"v\">{1}</span>" },
  "route.streets": { pt: "rota por todas as vias", en: "route on all streets" },
  "route.cycling": { pt: "rota pelas vias cicláveis", en: "route on cycling streets" },
  "route.delta_streets": { pt: "todas as vias − terreno", en: "all streets − terrain" },
  "route.delta_cycling": { pt: "vias cicláveis − todas as vias", en: "cycling streets − all streets" },
  "route.cycling_meta": { pt: "rota pelas vias cicláveis: <span class=\"v\">{0}</span> · <span class=\"v\">{1}</span>", en: "route on cycling streets: <span class=\"v\">{0}</span> · <span class=\"v\">{1}</span>" },
  "route.round_note": { pt: "energia das rotas alternativas: só o trecho de ida", en: "alternative-route energies: outbound leg only" },
  "warn.dp_skipped": { pt: "O caminho de comprimento fixo não foi calculado ({0}). Mostrando o caminho mais barato no lugar — tente um L maior (no mínimo perto da distância em células entre a partida e a chegada).", en: "The fixed-length path was not computed ({0}). Showing the cheapest path instead — try a larger L (at least about the distance in cells between the start and the end)." },
  "route.compare_metric_note": { pt: "Nota: a rota pelo terreno segue a grade de 8 direções (comprimento até ~8% acima do geométrico) e a altura de cada célula; a rota pelas ruas usa o comprimento real das linhas — diferenças (Δ) pequenas ficam dentro dessa diferença de método.", en: "Note: the terrain route follows the 8-direction grid (length up to ~8% above the geometric path) and cell heights; the street route uses the true line lengths — small differences (Δ) sit within that difference of method." },
  // ---- ColorCET colormap dropdown optgroup labels ------------------------
  "cmap.grp.linear":       { pt: "Linear", en: "Linear" },
  "cmap.grp.diverging":    { pt: "Divergente", en: "Diverging" },
  "cmap.grp.rainbow":      { pt: "Arco-íris", en: "Rainbow" },
  "cmap.grp.isoluminant":  { pt: "Isoluminante", en: "Isoluminant" },
  "cmap.grp.cyclic":       { pt: "Cíclico", en: "Cyclic" },
  "cmap.grp.cb_linear":    { pt: "Segura p/ daltonismo, linear", en: "Colour-blind safe linear" },
  "cmap.grp.cb_diverging": { pt: "Segura p/ daltonismo, divergente", en: "Colour-blind safe diverging" },
  "cmap.grp.cb_cyclic":    { pt: "Segura p/ daltonismo, cíclica", en: "Colour-blind safe cyclic" },
  "cmap.grp.tritan_linear":    { pt: "Segura p/ tritanopia, linear", en: "Tritan-safe linear" },
  "cmap.grp.tritan_diverging": { pt: "Segura p/ tritanopia, divergente", en: "Tritan-safe diverging" },
  "cmap.grp.tritan_cyclic":    { pt: "Segura p/ tritanopia, cíclica", en: "Tritan-safe cyclic" },
  // ---- Stats panel (renderResult) + route/marker tooltips ---------------
  "stats.max_e": { pt: "Ponto mais custoso alcançado: <span class=\"v\">{0}</span>", en: "Costliest point reached: <span class=\"v\">{0}</span>" },
  "stats.time": { pt: "Calculado em <span class=\"v\">{0}</span>", en: "Computed in <span class=\"v\">{0}</span>" },
  "stats.max_passes": { pt: "passagens, topo da escala: <span class=\"v\">{0}</span>", en: "passes, top of the scale: <span class=\"v\">{0}</span>" },
  "stats.routes_count": { pt: "<span class=\"v\">{0}</span> rota(s), da mais fácil à mais custosa:", en: "<span class=\"v\">{0}</span> route(s), easiest first:" },
  "stats.shared": { pt: " · <span class=\"v\">{0}</span> células em comum com as anteriores", en: " · <span class=\"v\">{0}</span> cells shared with the earlier ones" },
  "stats.path_e":        { pt: "E da rota: <span class=\"v\">{0}</span>", en: "path E: <span class=\"v\">{0}</span>" },
  "stats.length":        { pt: "distância: <span class=\"v\">{0} km</span>", en: "length: <span class=\"v\">{0} km</span>" },
  "stats.route_tooltip": { pt: "rota {0} · {1} · {2}", en: "route {0} · {1} · {2}" },
  "marker.src": { pt: "Partida", en: "Start" },
  "marker.dst": { pt: "Chegada", en: "End" },
  // ---- Accessibility KPIs (pairwise ref↔ref matrix, density runs) --------
  "group.kpi": { pt: "3B. Quem alcança quem", en: "3B. Who can reach whom" },
  "kpi.intro":           { pt: "Cada ponto de referência representa uma parte igual das pessoas da área. As frases acima leem a tabela de energia entre todos os pares de pontos do último cálculo de densidade — mudar os números refaz a conta na hora, sem calcular de novo.", en: "Each reference point stands for an equal share of the people in the area. The sentences above read the table of energy between every pair of points from the last density run — changing the numbers redoes the count instantly, with no new run." },
  "kpi.ek":              { pt: "energia da primeira frase (kJ)", en: "energy in the first sentence (kJ)" },
  "kpi.k":               { pt: "quantas pessoas alcançar", en: "how many people to reach" },
  "kpi.ej":              { pt: "energia da segunda frase (kJ)", en: "energy in the second sentence (kJ)" },
  "kpi.j":               { pt: "porcentagem das pessoas a alcançar", en: "share of people to reach (%)" },
  "kpi.pop":             { pt: "Pessoas neste recorte", en: "People in this area" },
  "kpi.pop_census":      { pt: "Pessoas neste recorte (Censo 2022)", en: "People in this area (2022 census)" },
  "kpi.pop_kontur":      { pt: "Pessoas neste recorte (Kontur)", en: "People in this area (Kontur)" },
  "kpi.pop_both":        { pt: "Pessoas neste recorte (Censo 2022 e Kontur)", en: "People in this area (2022 census and Kontur)" },
  "kpi.out1_need_pop":   { pt: "Para a primeira frase, informe quantas pessoas vivem neste recorte.", en: "For the first sentence, enter how many people live in this area." },
  "kpi.meta":            { pt: "{0} pontos de referência · {1} · {2}", en: "{0} reference points · {1} · {2}" },
  "kpi.meta_no_budget":  { pt: "sem limite de energia", en: "no energy limit" },
  "kpi.warn_budget":     { pt: "Uma das frases pede mais energia que o limite do cálculo ({0} kJ): as porcentagens são um piso. Para o valor exato, calcule de novo com um limite maior.", en: "One of the sentences asks for more energy than the run's limit ({0} kJ): the percentages are a floor. For the exact value, run again with a higher limit." },
  "kpi.backend_no_matrix": { pt: "O servidor de cálculo está desatualizado e não mandou a tabela de energia entre os pontos. Atualize o servidor ou calcule neste aparelho.", en: "The compute server is out of date and did not send the table of energy between points. Update the server or compute on this device." },
  "kpi.refs_changed":    { pt: "Os pontos de referência mudaram desde o cálculo: as frases valem para os pontos de antes e as cores dos pontos não foram atualizadas.", en: "The reference points changed since the run: the sentences refer to the earlier points and the point colours were not updated." },
  "kpi.marker_tooltip":  { pt: "Ponto {0}: alcança {1} pessoas com até {2} kJ", en: "Point {0}: reaches {1} people within {2} kJ" },
  "kpi.marker_tooltip_frac": { pt: "Ponto {0}: alcança {1}% dos pontos de referência com até {2} kJ", en: "Point {0}: reaches {1}% of the reference points within {2} kJ" },
  "btn.kpi_csv":         { pt: "Exportar uma linha por ponto (CSV)", en: "Export one row per point (CSV)" },
  "btn.kpi_matrix_csv":  { pt: "Exportar a tabela de energia (CSV)", en: "Export the energy table (CSV)" },
  "kpi.corr":            { pt: "correção da grade ×", en: "grid correction ×" },
  "kpi.corr.title":      { pt: "Aumenta as energias das duas frases por este fator, para compensar o quanto a grade de 8 direções superestima a energia (medido: ≈1,09–1,12). 1,00 = desligada (piso conservador). Desnecessária com 16 direções ou mais.", en: "Raises the energies in both sentences by this factor, to offset how much the 8-direction grid overestimates energy (measured: ≈1.09–1.12). 1.00 = off (conservative floor). Unnecessary with 16 directions or more." },
  "kpi.corr_note":       { pt: "Correção da grade ×{0} aplicada às energias das frases — a estimativa fica centrada e deixa de ser um piso garantido.", en: "Grid correction ×{0} applied to the sentence energies — the estimate becomes centred and is no longer a guaranteed floor." },
  "kpi.all_streets": { pt: "As frases acima são para todas as vias.", en: "The sentences above are for all the streets." },
  "kpi.cycling_kpis": { pt: "Só pelas vias cicláveis: primeira frase <span class=\"v\">{0}%</span> · segunda frase <span class=\"v\">{1}%</span>", en: "Along the cycling streets only: first sentence <span class=\"v\">{0}%</span> · second sentence <span class=\"v\">{1}%</span>" },
  "kpi.cycling_kpi2": { pt: "Só pelas vias cicláveis: segunda frase <span class=\"v\">{0}%</span>", en: "Along the cycling streets only: second sentence <span class=\"v\">{0}%</span>" },
  "kpi.cycling_gap": { pt: "Com até {0} kJ, cada pessoa alcança em média <span class=\"v\">{1}</span> pessoas pelas vias cicláveis — <span class=\"v\">{2}%</span> do que alcança por todas", en: "Within {0} kJ, each person reaches on average <span class=\"v\">{1}</span> people along the cycling streets — <span class=\"v\">{2}%</span> of what they reach along all of them" },
  "kpi.cycling_gap_frac": { pt: "Com até {0} kJ, cada ponto alcança em média <span class=\"v\">{1}</span> dos pontos de referência pelas vias cicláveis — <span class=\"v\">{2}%</span> do que alcança por todas", en: "Within {0} kJ, each point reaches on average <span class=\"v\">{1}</span> of the reference points along the cycling streets — <span class=\"v\">{2}%</span> of what it reaches along all of them" },
  "kpi.terrain_kpis":    { pt: "Pelo terreno livre (o máximo que o relevo permite): primeira frase <span class=\"v\">{0}%</span> · segunda frase <span class=\"v\">{1}%</span>", en: "Over free terrain (the most the relief allows): first sentence <span class=\"v\">{0}%</span> · second sentence <span class=\"v\">{1}%</span>" },
  "kpi.terrain_kpi2":    { pt: "Pelo terreno livre (o máximo que o relevo permite): segunda frase <span class=\"v\">{0}%</span>", en: "Over free terrain (the most the relief allows): second sentence <span class=\"v\">{0}%</span>" },
  "kpi.terrain_gap":     { pt: "Com até {0} kJ, cada pessoa alcança em média <span class=\"v\">{1}</span> pessoas pelas ruas e <span class=\"v\">{2}</span> pelo terreno livre — as ruas entregam <span class=\"v\">{3}%</span> do que o relevo permite", en: "Within {0} kJ, each person reaches on average <span class=\"v\">{1}</span> people along the streets and <span class=\"v\">{2}</span> over free terrain — the streets deliver <span class=\"v\">{3}%</span> of what the relief allows" },
  "kpi.terrain_gap_frac": { pt: "Com até {0} kJ, cada ponto alcança em média <span class=\"v\">{1}</span> dos pontos de referência pelas ruas e <span class=\"v\">{2}</span> pelo terreno livre — as ruas entregam <span class=\"v\">{3}%</span> do que o relevo permite", en: "Within {0} kJ, each point reaches on average <span class=\"v\">{1}</span> of the reference points along the streets and <span class=\"v\">{2}</span> over free terrain — the streets deliver <span class=\"v\">{3}%</span> of what the relief allows" },
  "kpi.terrain_recoverable": { pt: "Viagens que cabem em {1} kJ pelo terreno livre mas não pelas ruas: <span class=\"v\">{0}</span> ({2}% dos pares) — o máximo que qualquer ligação nova pode acrescentar", en: "Trips that fit {1} kJ over free terrain but not along the streets: <span class=\"v\">{0}</span> ({2}% of the pairs) — the most any new link could add" },
  // Pair flow (v86): the option in 2B, the 3C channel picker and its counts line.
  "pair.want":           { pt: "Viagens entre os pontos (fluxo par-a-par)", en: "Trips between the points (pair flow)" },
  "pair.want.title":     { pt: "Para cada viagem entre dois pontos de referência que cabe no limite de energia, soma a melhor rota célula a célula: o resultado mostra quais trechos carregam as viagens que as pessoas conseguem fazer. Com a comparação (1B) ligada, calcula também as mesmas viagens pelo terreno livre e a demanda latente: as viagens que as ruas não atendem e o terreno permitiria. Roda sempre neste aparelho, onde quer que o resto seja calculado: o servidor de cálculo não tem essa saída. O resultado aparece em 3C (o que mostrar) e 3C.c (trechos).", en: "For every trip between two reference points that fits the energy limit, adds up its best route cell by cell: the result shows which stretches carry the trips people can actually make. With the comparison (1B) on, it also computes the same trips over free terrain and the latent demand: the trips the streets do not serve and the terrain would allow. It always runs on this device, wherever the rest is computed: the compute server has no such output. The result shows in 3C (what to show) and 3C.c (stretches)." },
  "pair.budget":         { pt: "limite de energia por viagem (kJ)", en: "energy limit per trip (kJ)" },
  "pair.budget.title":   { pt: "Uma viagem entre dois pontos de referência conta quando sua energia (no modo do cálculo) é menor ou igual a este valor. Deve ser menor ou igual ao limite de energia do cálculo, senão a contagem fica incompleta.", en: "A trip between two reference points counts when its energy (in the run's mode) is at most this value. It should be no higher than the run's energy limit, otherwise the count is incomplete." },
  "pair.slack":          { pt: "folga do terreno ×", en: "terrain slack ×" },
  "pair.slack.title":    { pt: "Só para a demanda latente (cálculo com comparação). A rota pelo terreno livre é um ideal físico; uma ligação de verdade custa mais. Uma viagem conta como recuperável quando cabe em (limite de energia ÷ folga) pelo terreno e passa do limite pelas ruas. 1 = sem folga (o máximo físico); 1,2 é um bom começo.", en: "Latent demand only (a compare run). The free-terrain route is a physical ideal; a real link costs more. A trip counts as recoverable when it fits (energy limit ÷ slack) over the terrain and exceeds the limit along the streets. 1 = no slack (the physical maximum); 1.2 is a good start." },
  "pair.graph_off":      { pt: "Com “Seguir o traçado exato das ruas (grafo)” (1B) ligado e ruas carregadas, o cálculo segue o grafo e não soma as viagens entre os pontos. Desligue essa opção para usá-las.", en: "With “Follow the exact street lines (graph)” (1B) on and streets loaded, the run follows the graph and does not add up the trips between points. Turn that option off to use them." },
  "psrc.label":          { pt: "O que mostrar (densidade e busca de trechos)", en: "What to show (density and stretch search)" },
  "psrc.all":            { pt: "todos os trajetos (densidade)", en: "all routes (density)" },
  "psrc.pairs":          { pt: "viagens dentro do limite de energia (importância)", en: "trips within the energy limit (importance)" },
  "psrc.terrain":        { pt: "viagens dentro do limite de energia — pelo terreno livre", en: "trips within the energy limit — over free terrain" },
  "psrc.latent":         { pt: "demanda latente (só o terreno permite)", en: "latent demand (only the terrain allows)" },
  "pair.meta_net":       { pt: "Viagens que cabem em {1} kJ pelas ruas: <span class=\"v\">{0}</span> ({2}% dos pares de {3} pontos de referência)", en: "Trips that fit {1} kJ along the streets: <span class=\"v\">{0}</span> ({2}% of the pairs of {3} reference points)" },
  "pair.meta_terrain":   { pt: "Viagens que cabem em {1} kJ pelo terreno: <span class=\"v\">{0}</span> ({2}% dos pares de {3} pontos de referência)", en: "Trips that fit {1} kJ over the terrain: <span class=\"v\">{0}</span> ({2}% of the pairs of {3} reference points)" },
  "pair.meta_terrain_too": { pt: "Pelo terreno livre, com o mesmo limite de energia: <span class=\"v\">{0}</span> viagens ({1}%)", en: "Over free terrain, same energy limit: <span class=\"v\">{0}</span> trips ({1}%)" },
  "pair.meta_latent":    { pt: "Demanda latente: <span class=\"v\">{0}</span> viagens ({3}%) cabem em {1} kJ pelo terreno e passam de {2} kJ pelas ruas", en: "Latent demand: <span class=\"v\">{0}</span> trips ({3}%) fit {1} kJ over the terrain and exceed {2} kJ along the streets" },
  "pair.meta_people":    { pt: "Cada ponto de referência ≈ {0} pessoas; uma viagem é um par ordenado partida → chegada.", en: "Each reference point ≈ {0} people; a trip is an ordered start → end pair." },
  "pair.meta_truncated": { pt: "Atenção: o limite de energia por viagem está acima do limite de energia do cálculo ({0} kJ) — a busca para antes, então a contagem é um piso. Calcule de novo com um limite de energia igual ou maior que o da viagem.", en: "Careful: the energy limit per trip is above the run's energy limit ({0} kJ) — the search stops earlier, so the count is a floor. Run again with an energy limit at least as high as the trip's." },
  // ---- Move directions + string pulling ----------------------------------
  "param.ndirs":         { pt: "Direções de movimento", en: "Move directions" },
  "param.ndirs.title":   { pt: "8 = grade clássica (padrão). Mais direções reduzem a sobre-estimativa de energia por serrilhado das rotas (≈⅔ a menos com 16), a custo de cálculo proporcional. Servido também pelo servidor de cálculo (local ou na nuvem) a partir da versão 0.2.0 (servidores de cálculo antigos calculam no navegador).", en: "8 = the classic grid (default). More directions shrink the route-jaggedness energy overestimate (≈⅔ less at 16) at proportional compute cost. Also served by the compute server (local or cloud) from version 0.2.0 (older compute servers compute in-browser)." },
  "param.string_pull": { pt: "Suavizar o desenho das rotas", en: "Smooth the drawing of routes" },
  "param.string_pull.title": { pt: "Encurta pós-cálculo a rota exibida (e as top-N) ligando vértices por segmentos retos custeados pelo mesmo modelo — a energia mostrada é a soma integrada da própria linha. Ida-e-volta fica de fora.", en: "Post-hoc shortens the displayed route (and top-N) by joining vertices with straight segments costed by the same model — the shown energy is the line's own integrated sum. Round-trip is excluded." },
  "stats.pulled": { pt: "rota com desenho suavizado — a energia é a soma ao longo da linha exibida", en: "route drawn smoothed — the energy is the sum along the displayed line" },
  "net.interp":          { pt: "Interpolar energia e alcance fora das ruas", en: "Interpolate energy and reach off the streets" },
  "net.max_distance":    { pt: "distância máx (células)", en: "max distance (cells)" },
  "net.smoothing":       { pt: "suavizações", en: "smoothing iters" },
  "net.no_network": { pt: "Nenhuma rua carregada.", en: "No streets loaded." },

  // ---- Group: Impassable mask ------------------------------------------
  "group.impassable": { pt: "1C. Água e barreiras (opcional)", en: "1C. Water and barriers (optional)" },
  "imp.enabled":         { pt: "Aplicar ao cálculo", en: "Apply to compute" },
  "imp.invert": { pt: "Inverter (o arquivo marca as células por onde se passa)", en: "Invert (the file marks the passable cells)" },
  "imp.osm": { pt: "Buscar a água no OpenStreetMap (Overpass)", en: "Get the water from OpenStreetMap (Overpass)" },
  "imp.example_water":   { pt: "Águas RMSampa", en: "RMSampa water mask" },
  "imp.example_water_tag": { pt: "~2,4 MB · nuvem", en: "~2.4 MB · cloud" },
  "imp.rivers":          { pt: "Rios (linhas) intransponíveis", en: "Rivers (lines) impassable" },
  "imp.corridor": { pt: "As ruas abrem passagens sobre a água e as barreiras", en: "Streets open passages across water and barriers" },
  "imp.offset":          { pt: "deslocamento no centro da ponte (m, −5…+15)", en: "bridge centre offset (m, −5…+15)" },
  "imp.none": { pt: "Nenhuma água ou barreira carregada.", en: "No water or barrier loaded." },
  "imp.meta.cells":      { pt: "{0} células barradas ({1}% da grade)", en: "{0} impassable cells ({1}% of grid)" },
  "imp.meta.no_sea":     { pt: "sem o mar: o mar (se houver) NÃO está barrado", en: "no sea layer: the sea (if any) is NOT blocked" },
  "imp.meta.corridor":   { pt: "{0} células de corredor (pontes)", en: "{0} bridge-corridor cells" },
  "imp.cell_blocked": { pt: "Aqui é água ou barreira — escolha outro ponto.", en: "This is water or a barrier — choose another point." },
  "help.h.impassable":   { pt: "Água e barreiras", en: "Water and barriers" },

  // ---- Group: Bridges & tunnels ----------------------------------------
  "group.bridges": { pt: "1D. Pontes e túneis (opcional)", en: "1D. Bridges and tunnels (optional)" },
  "bridge.enabled":      { pt: "Aplicar ao cálculo", en: "Apply to compute" },
  "bridge.osm": { pt: "Buscar pontes e túneis no OpenStreetMap (Overpass)", en: "Get bridges and tunnels from OpenStreetMap (Overpass)" },
  "bridge.from_network": { pt: "Extrair das ruas carregadas", en: "Extract from the loaded streets" },
  "bridge.no_candidates":{ pt: "As ruas carregadas não têm pontes nem túneis marcados (tags bridge/tunnel).", en: "The loaded streets have no bridges or tunnels marked (bridge/tunnel tags)." },
  "bridge.tunnels":      { pt: "Incluir túneis (tunnel=yes)", en: "Include tunnels (tunnel=yes)" },
  "bridge.clear":        { pt: "Limpar portais", en: "Clear portals" },
  "draw.barrier":        { pt: "Desenhar barreira", en: "Draw barrier" },
  "draw.corridor":       { pt: "Desenhar corredor", en: "Draw corridor" },
  "draw.portal":         { pt: "Desenhar portal", en: "Draw portal" },
  "imp.erase_all":       { pt: "Apagar máscara e desenhos", en: "Erase mask & drawings" },
  "draw.erase_portal":   { pt: "Apagar portais desenhados", en: "Erase drawn portals" },
  "draw.need_dem":       { pt: "Carregue um terreno em latitude/longitude antes de desenhar.", en: "Load a terrain in latitude/longitude before drawing." },
  "draw.drawing":        { pt: "Desenhando… clique para adicionar vértices, duplo-clique para concluir.", en: "Drawing… click to add vertices, double-click to finish." },
  "draw.barrier_added":  { pt: "Barreira adicionada ({0} no total).", en: "Barrier added ({0} total)." },
  "draw.corridor_added": { pt: "Corredor passável adicionado ({0} no total).", en: "Passable corridor added ({0} total)." },
  "draw.portal_added":   { pt: "Portal adicionado ({0} no total).", en: "Portal added ({0} total)." },
  "draw.portal_invalid": { pt: "Portal inválido (extremos fora do terreno, sobre nodata ou coincidentes).", en: "Invalid portal (endpoints off-terrain, on nodata, or coincident)." },
  "draw.cleared":        { pt: "Desenhos apagados.", en: "Drawings erased." },
  "draw.imp_meta":       { pt: "{0} barreira(s), {1} corredor(es) desenhado(s)", en: "{0} barrier(s), {1} corridor(s) drawn" },
  "draw.portal_meta":    { pt: "{0} portal(is) desenhado(s)", en: "{0} portal(s) drawn" },
  "draw.delete_this":    { pt: "Apagar este desenho", en: "Delete this drawing" },
  "bridge.none": { pt: "Nenhuma ponte carregada.", en: "No bridges loaded." },
  "bridge.meta.count":   { pt: "{0} tabuleiros de ponte/túnel", en: "{0} bridge/tunnel decks" },
  "bridge.meta.skipped": { pt: "{0} ignorados (fora do terreno ou apoio sem dado)", en: "{0} skipped (off-terrain or nodata abutment)" },
  "help.h.bridges":      { pt: "Pontes e túneis", en: "Bridges & tunnels" },
  "help.p.bridges":      { pt: "Busca pontes (bridge=*) e, opcionalmente, túneis (tunnel=yes) do OpenStreetMap sobre a extensão do terreno, ou extrai-os das ruas já carregadas (1B) que tenha tags bridge/tunnel (coluna ou other_tags). Cada estrutura é modelada como um tabuleiro plano entre seus dois apoios no solo: no cálculo em raster ela vira uma \"aresta-portal\" entre as células das pontas, com o custo do tabuleiro plano, sem alterar as células por baixo — então tanto a rota POR CIMA da ponte quanto a rota POR BAIXO ficam corretas. Pressupõe um terreno de solo nu (sem o tabuleiro da ponte). Com “Seguir o traçado exato das ruas (grafo)” ligado, as pontes e túneis das próprias ruas (vindas do OpenStreetMap) são achatadas e os cruzamentos em níveis diferentes não se conectam.", en: "Fetches bridges (bridge=*) and, optionally, tunnels (tunnel=yes) from OpenStreetMap over the terrain extent, or extracts them from the already-loaded streets (1B) when it carries bridge/tunnel tags (a column or other_tags). Each structure is modelled as a level deck between its two ground abutments: in the raster compute it becomes a \"portal edge\" between the end cells at the flat-deck cost, without altering the cells underneath — so both the route OVER the bridge and the route UNDER it stay correct. Assumes a bare-earth terrain (deck not in the terrain). With “Follow the exact street lines (graph)” on, the streets' own bridges/tunnels (from OpenStreetMap) are flattened and crossings at different layers don't connect." },
  "help.p.impassable":   { pt: "Suba um GeoTIFF binário (1=intransponível, p.ex. corpos d'água). É reamostrado para a grade do terreno por maioria de área (≥50% intransponível ⇒ célula barrada); fora da extensão da máscara assume-se passável. Pode estar em extensão/resolução/CRS diferentes do terreno. Opcionalmente, as ruas carregadas (1B) abrem corredores passáveis (pontes) sobre a máscara, com um deslocamento suave de elevação que sobe linearmente das margens até o centro da ponte.", en: "Upload a binary GeoTIFF (1=impassable, e.g. water bodies). It is resampled onto the terrain grid by area-coverage majority (≥50% impassable ⇒ blocked cell); outside the mask extent cells are assumed passable. It may have a different extent/resolution/CRS than the terrain. Optionally the loaded streets (1B) carve passable corridors (bridges) across the mask, with a smooth elevation offset that ramps linearly from the shores up to the bridge centre." },

  // ---- Group: Pick points ----------------------------------------------
  "group.pick_points": { pt: "2B. Partida e chegada", en: "2B. Start and end" },
  "pts.click_map": { pt: "toque no mapa", en: "tap the map" },
  "pts.optional": { pt: "opcional", en: "optional" },
  "pts.click_again": { pt: "toque de novo no mapa", en: "tap the map again" },
  "pts.density": { pt: "não usada na densidade", en: "not used for density" },
  "pts.clear": { pt: "Limpar partida e chegada", en: "Clear start and end" },

  // ---- Group: Parameters -----------------------------------------------
  "group.parameters": { pt: "2A. Ciclista e cálculo", en: "2A. Rider and calculation" },
  "param.mode": { pt: "Sentido", en: "Direction" },
  "mode.from": { pt: "Saindo da partida", en: "Leaving the start" },
  "mode.to": { pt: "Chegando à partida", en: "Arriving at the start" },
  "mode.round": { pt: "Ida e volta", en: "Round trip" },
  "param.mass":          { pt: "Massa (kg)", en: "Mass (kg)" },
  "param.crr":           { pt: "Resistência ao rolamento (Crr)", en: "Rolling resistance (Crr)" },
  "param.cda":           { pt: "Área de arrasto (CdA, m²)", en: "Drag area (CdA, m²)" },
  "param.rho":           { pt: "Densidade do ar (ρ, kg/m³)", en: "Air density (ρ, kg/m³)" },
  "param.keff":          { pt: "Eficiência da transmissão", en: "Drivetrain efficiency" },
  "param.pflat":         { pt: "Potência no plano (W)", en: "Power on the flat (W)" },
  "param.climbthr":      { pt: "Limiar de subida (%)", en: "Climb threshold (%)" },
  "param.ksmooth":       { pt: "Suavização k_s", en: "Smoothing k_s" },
  "param.deadband": { pt: "Ignorar desníveis menores que (m)", en: "Ignore height steps smaller than (m)" },
  "param.alphar":        { pt: "α_r rolamento (kJ/m)", en: "α_r rolling (kJ/m)" },
  "param.alphaa":        { pt: "α_a arrasto, plano (kJ/m)", en: "α_a aero, flat (kJ/m)" },
  "param.betaro":        { pt: "β subida (kJ/m)", en: "β climb (kJ/m)" },
  "param.budget": { pt: "Limite de energia (kJ)", en: "Energy limit (kJ)" },
  "param.budget_mode": { pt: "O limite vale", en: "The limit applies" },
  "budget.leg":          { pt: "por perna", en: "each leg" },
  "budget.total":        { pt: "ida e volta", en: "round trip" },
  "help.p.budget_mode":  { pt: "Só no modo ida-e-volta. \"Cada perna\": célula visível se ida ≤ limite de energia E volta ≤ limite de energia (total pode chegar a 2×). \"Total\": ida + volta ≤ limite de energia. A contagem de passagens conta apenas trajetos até células exibidas (dentro do limite de energia); células-corredor ainda acumulam os trajetos que passam por elas. Perto da fronteira do limite de energia as subárvores ficam truncadas e a contagem fica sistematicamente mais baixa ali; células cuja alcançabilidade é cortada pela borda do terreno sofrem o mesmo viés — compare corredores só bem dentro do limite de energia e longe das bordas.", en: "Round-trip mode only. \"Each leg\": a cell is shown if out ≤ energy limit AND back ≤ energy limit (totals can reach 2×). \"Total\": out + back ≤ energy limit. The passes count only counts trajectories to displayed (within the energy limit) cells; corridor cells still accumulate the trajectories passing through them. Near the energy limit frontier subtrees are truncated and the count is systematically lower there; cells whose reachability is clipped by the terrain border carry the same bias — compare corridors only well inside the energy limit and away from the edges." },
  "param.want_topn": { pt: "Comparar rotas alternativas (top-N)", en: "Compare alternative routes (top-N)" },
  "param.want_density": { pt: "Densidade: sair de vários pontos de referência", en: "Density: start from several reference points" },
  "param.backend_url":   { pt: "URL do servidor de cálculo", en: "Compute server URL" },
  // ---- Compute source (three-way: navegador / localhost / nuvem) --------
  "param.compute_source": { pt: "Onde calcular", en: "Where to compute" },
  "cs.browser": { pt: "Neste aparelho", en: "On this device" },
  "cs.localhost": { pt: "Num servidor no meu computador", en: "On a server on my computer" },
  "cs.cloud": { pt: "Na nuvem do coletivo", en: "In the collective's cloud" },
  "param.orchestrator_url":{ pt: "URL do orquestrador", en: "Orchestrator URL" },
  "param.cloud_token":     { pt: "Senha da nuvem", en: "Cloud password" },
  "cloud.idle":            { pt: "VM da nuvem parada.", en: "Cloud VM stopped." },
  "cloud.starting":        { pt: "Iniciando a VM da nuvem… (~{0})", en: "Starting cloud VM… (~{0})" },
  "cloud.ready":           { pt: "VM da nuvem pronta ({0} núcleos).", en: "Cloud VM ready ({0} cores)." },
  "cloud.stopping":        { pt: "Parando a VM da nuvem…", en: "Stopping cloud VM…" },
  "cloud.stopped_after":   { pt: "VM da nuvem parada após o cálculo.", en: "Cloud VM stopped after the run." },
  "cloud.stop_skipped":    { pt: "VM da nuvem mantida ligada — outra sessão está usando.", en: "Cloud VM kept running — another session is using it." },
  "cloud.orch_unreachable":{ pt: "Orquestrador inacessível — usando workers do navegador…", en: "Orchestrator unreachable — using browser workers…" },
  "cloud.boot_failed":     { pt: "Falha ao iniciar a VM da nuvem — usando workers do navegador…", en: "Cloud VM failed to start — using browser workers…" },
  "cloud.preempted":       { pt: "Nuvem indisponível — recalculando no navegador… (motivo: {0})", en: "Cloud unavailable — recomputing in the browser… (reason: {0})" },
  "cloud.transfer":        { pt: "Transferência: ↑ {0} · ↓ {1} · ~{2}", en: "Transfer: ↑ {0} up · ↓ {1} down · ~{2}" },
  "cloud.need_orch_url":   { pt: "Informe a URL do orquestrador para usar a nuvem.", en: "Enter the orchestrator URL to use Cloud." },
  "cloud.need_password":   { pt: "Informe a senha da nuvem para usar a nuvem.", en: "Enter the cloud password to use Cloud." },
  "cloud.auth_failed":     { pt: "Senha da nuvem incorreta — usando workers do navegador…", en: "Wrong cloud password — using browser workers…" },
  "cloud.creating":        { pt: "Criando a VM da nuvem… (~{0})", en: "Creating cloud VM… (~{0})" },
  "cloud.keep_warm":       { pt: "Manter VM ligada entre cálculos", en: "Keep VM warm between runs" },
  "cloud.warm":            { pt: "VM ligada — esfria após ~15 min de ócio (watchdog na VM).", en: "VM kept warm — auto-stops after ~15 min idle (in-VM watchdog)." },
  "cloud.size_mismatch":   { pt: "VM pronta com {0} vCPUs — a seleção de {1} vCPUs só vale no próximo boot (desligue a VM pra aplicar já).", en: "VM ready with {0} vCPUs — the {1}-vCPU selection only applies on the next boot (stop the VM to apply it now)." },
  "cloud.stop_now":        { pt: "Desligar VM agora", en: "Stop VM now" },
  "cloud.no_fallback":     { pt: "Falhar em vez de cair pro navegador", en: "Fail instead of falling back to browser" },
  "cloud.backend_old_ndirs": { pt: "servidor de cálculo {0} não serve direções ≠ 8 (precisa ≥ 0.2.0; pedido: {1})", en: "compute server {0} doesn't serve directions ≠ 8 (needs ≥ 0.2.0; requested: {1})" },
  "cloud.failed_hard":     { pt: "cálculo na nuvem falhou (fallback desligado): {0}", en: "cloud compute failed (fallback disabled): {0}" },
  "cloud.stopping_manual": { pt: "Desligando a VM… o próximo cálculo religa no tamanho selecionado.", en: "Stopping the VM… the next compute boots the selected size." },
  "help.p.backend":      { pt: "Fonte de cálculo: três opções (2C). <em>Navegador</em> (padrão) roda em Web Workers na própria aba. <em>Localhost</em> fala com um servidor Rust opcional (backend/ no repositório, cargo run --release) na máquina do usuário. <em>Nuvem</em> aciona sob demanda uma VM no orquestrador — um serviço Cloud Run público, alcançável de qualquer origem —, protegida pela \"senha da nuvem\" compartilhada; \"Manter VM ligada entre cálculos\" evita religá-la a cada cálculo, mas ela desliga sozinha após ~15 min de ócio (watchdog dentro da própria VM), e cada cálculo com ela ligada é cobrado na conta do mantenedor. O seletor <em>\"Máquina da nuvem\"</em> escolhe o tamanho da VM (8/32/128 vCPUs, com preço de referência por hora — a VM roda em modo spot, tipicamente 60–90% mais barato que o valor mostrado); o tamanho é aplicado ao criar/religar a VM (uma VM já ligada mantém o tamanho até o próximo desligamento — o aviso de estado indica quando a seleção difere da VM ligada, e <em>\"Desligar VM agora\"</em> força a troca no próximo cálculo) e a estimativa de tempo modela o tamanho selecionado. Localhost e Nuvem aceleram tanto a densidade multi-referência (uma Dijkstra por referência, em todos os núcleos) quanto o campo de energia de fonte única (de/para/ida-e-volta); rotas (top-N), caminho até o destino e o modo grafo continuam sempre no navegador (nenhum servidor de cálculo produz rotas). Se o servidor ou a VM ficarem inacessíveis, o app volta para os workers do navegador, dizendo o motivo na linha de status — a menos que <em>\"Falhar em vez de cair pro navegador\"</em> esteja marcado, caso em que o cálculo aborta com o erro (útil pra não mascarar problemas da nuvem nem recomputar um terreno enorme no laptop sem querer).", en: "Compute source: three options (2C). <em>Browser</em> (default) runs in in-page Web Workers. <em>Localhost</em> talks to an optional Rust server (backend/ in the repo, cargo run --release) on the user's own machine. <em>Cloud</em> boots a VM on demand via the orchestrator — a public Cloud Run service, reachable from any origin — gated by the shared \"cloud password\"; \"Keep VM warm between runs\" avoids rebooting it on every run, but it still auto-stops after ~15 min idle (a watchdog inside the VM), and every run while it's up is billed to the maintainer's account. The <em>\"Cloud machine\"</em> selector picks the VM size (8/32/128 vCPUs, with a per-hour reference price — the VM runs as spot, typically 60–90% cheaper than shown); the size applies when the VM is created/restarted (a running VM keeps its size until the next stop — the status hint flags when the selection differs from the running VM, and <em>\"Stop VM now\"</em> forces the switch on the next compute) and the time estimate models the selected size. Localhost and Cloud both accelerate multi-reference density (one Dijkstra per reference, across all cores) AND the single-source energy field (from/to/round). Top-N routes, the destination path, and graph mode always stay in the browser (no compute server produces routes). If the server or VM is unreachable, the app falls back to the in-browser workers, stating the reason in the status line — unless <em>\"Fail instead of falling back to browser\"</em> is ticked, in which case the run aborts with the error (useful to not mask cloud problems or accidentally recompute a huge terrain on the laptop)." },
  "param.max_workers":   { pt: "Máx. de workers de cálculo (0 = auto)", en: "Max compute workers (0 = auto)" },
  "param.use_wasm":      { pt: "Motor WebAssembly nos workers (mais rápido)", en: "WebAssembly engine in the workers (faster)" },
  "help.p.wasm":         { pt: "<em>Motor WebAssembly</em> (2C, ligado por padrão): os workers do navegador rodam a densidade multi-referência e o campo de energia de fonte única (de/para/ida-e-volta, sem destino/top-N) no <strong>mesmo motor do servidor de cálculo</strong>, compilado para WebAssembly — o código de <code>backend/src/main.rs</code>, então os números são os do Localhost/Nuvem. Medido: ~2× mais rápido que o motor JS na densidade com 8 direções, ~1,5× com 16, e ~1,3–1,5× na fonte única. Usa mais memória por worker (o pool pode ficar menor num terreno grande — o app só troca de motor quando o ganho compensa) e fica com o motor JS em terrenos acima do limite de energia de memória do navegador, a menos que \"Máx. de workers\" esteja definido. Até 4 GiB por worker (wasm32); acima disso, Chrome ≥ 133 e Firefox ≥ 143 usam a versão de 64 bits (até 16 GiB). Rotas, caminho até o destino e o modo grafo seguem no motor JS; qualquer falha do WebAssembly refaz o mesmo cálculo no JS. A passagem (<em>passes</em>) pode diferir do motor JS só em empates exatos de custo — mesmo comportamento do servidor de cálculo.", en: "<em>WebAssembly engine</em> (2C, on by default): the browser workers run multi-reference density and the single-source energy field (from/to/round, no destination/top-N) on the <strong>compute server's own engine</strong>, compiled to WebAssembly — the code in <code>backend/src/main.rs</code>, so the numbers are Localhost/Cloud's. Measured: ~2× faster than the JS engine for density with 8 directions, ~1.5× with 16, and ~1.3–1.5× for single source. It uses more memory per worker (the pool can shrink on a big terrain — the app only switches engine when it pays off) and keeps the JS engine on terrains above the browser's memory energy limit unless \"Max workers\" is set. Up to 4 GiB per worker (wasm32); beyond that, Chrome ≥ 133 and Firefox ≥ 143 use the 64-bit build (up to 16 GiB). Routes, the destination path and graph mode stay on the JS engine; any WebAssembly failure reruns the same compute on JS. Passes may differ from the JS engine only on exact cost ties — the same as the compute server." },
  "help.p.workers":      { pt: "Avançado: paraleliza a densidade entre este número de Web Workers. 0 = auto (dimensionado pelos núcleos e memória disponível). Só aumente se sua máquina tiver mais RAM do que o navegador reporta — cada worker usa cerca de 5 GB em um terreno grande, então exceder pode travar a aba.", en: "Advanced: parallelise density across this many Web Workers. 0 = auto (sized to cores and available memory). Only raise it if your machine has more RAM than the browser reports — each worker needs roughly 5 GB on a large terrain, so over-committing can crash the tab." },
  "param.n_refs": { pt: "Quantos pontos de referência", en: "How many reference points" },
  "help.p.ref_direction": { pt: "A direção segue o Modo acima.", en: "Direction follows the Mode above." },
  "ref.place_random": { pt: "Distribuir aleatórios", en: "Place random" },
  "param.sampling":      { pt: "Estratégia de amostragem", en: "Sampling strategy" },
  "sampling.uniform":    { pt: "uniforme (pseudoaleatória)", en: "uniform (pseudo-random)" },
  "sampling.sobol":      { pt: "Sobol (quase-aleatória)", en: "Sobol (quasi-random)" },
  "sampling.census":     { pt: "População (Censo 2022 no Brasil, Kontur no mundo)", en: "Population (2022 census in Brazil, Kontur elsewhere)" },
  "help.p.sampling":     { pt: "Sequências quase-aleatórias (QMC) cobrem a área uniformemente sem aglomerados nem vazios — melhor convergência da densidade com menos referências. Cliques sucessivos continuam a sequência em vez de repeti-la. <strong>População</strong> amostra as referências onde as pessoas moram: busca na nuvem os setores do Censo 2022 (IBGE), no Brasil, ou os hexágonos de ~400 m do Kontur, no resto do mundo, e sorteia pontos ponderados pela população. O Kontur é uma estimativa (os censos de cada país repartidos por imagens de satélite), menos exata que os setores de um censo. Exige internet.", en: "Quasi-random (QMC) sequences cover the area evenly, without the clumps and gaps of pseudo-random — the density converges with fewer references. Successive clicks continue the sequence rather than repeat it. <strong>Population</strong> samples references where people live: it gets the sectors of the 2022 census (IBGE) in Brazil, or Kontur's ~400 m hexagons in the rest of the world, from the cloud and draws population-weighted points. Kontur is an estimate (each country's census spread out by satellite images), less exact than a census's own sectors. Needs internet." },
  "census.fetching":     { pt: "Buscando onde as pessoas moram…", en: "Finding where people live…" },
  "census.placed":       { pt: "{0} pontos de referência distribuídos conforme a população ({1}).", en: "{0} reference points placed by population ({1})." },
  "census.placed.skipped": { pt: "{0} pontos de referência distribuídos conforme a população ({2}); {1} ignorados, fora do terreno.", en: "{0} reference points placed by population ({2}); {1} skipped, outside the terrain." },
  "census.from_census":  { pt: "Censo 2022", en: "2022 census" },
  "census.from_kontur":  { pt: "Kontur", en: "Kontur" },
  "census.from_both":    { pt: "Censo 2022 e Kontur", en: "2022 census and Kontur" },
  "census.no_world":     { pt: "Se este terreno passa da fronteira, a população do outro lado não entrou: não deu para lê-la agora.", en: "If this terrain crosses the border, the people on the other side were left out: they could not be read now." },
  "census.no_dem":       { pt: "Carregue um terreno antes de distribuir pontos pela população.", en: "Load a terrain before placing points by population." },
  "census.geographic":   { pt: "Distribuir pontos pela população precisa de um terreno em latitude/longitude.", en: "Placing points by population needs a terrain in latitude/longitude." },
  "census.nobody":       { pt: "Ninguém mora na área deste terreno, pelos dados de população.", en: "Nobody lives in this terrain's area, by the population data." },
  "census.no_points":    { pt: "Os pontos da população caíram fora do terreno ou em células sem dado.", en: "The population's points fell outside the terrain or on nodata cells." },
  "census.fetch_failed": { pt: "Não deu para buscar a população: {0}", en: "Could not get the population: {0}" },
  "census.lib_missing":  { pt: "Biblioteca FlatGeobuf indisponível (offline?). Reconecte e recarregue.", en: "FlatGeobuf library unavailable (offline?). Reconnect and reload." },
  "ref.clear": { pt: "Limpar pontos de referência", en: "Clear reference points" },
  // Per-marker popup (click a reference on the map) + undo/redo of the set.
  "ref.delete_this": { pt: "Remover este ponto", en: "Remove this point" },
  "ref.deleted": { pt: "Ponto de referência {0} removido.", en: "Reference point {0} removed." },
  "ref.undo.title": { pt: "Desfazer (pontos) — Ctrl+Z", en: "Undo (points) — Ctrl+Z" },
  "ref.redo.title": { pt: "Refazer (pontos) — Ctrl+Shift+Z", en: "Redo (points) — Ctrl+Shift+Z" },
  "ref.undo.done": { pt: "Pontos: desfeito.", en: "Points: undone." },
  "ref.redo.done": { pt: "Pontos: refeito.", en: "Points: redone." },
  "ref.none": { pt: "nenhum ponto de referência marcado", en: "no reference points set" },
  "ref.count": { pt: "{0} ponto(s) de referência marcado(s)", en: "{0} reference point(s) set" },
  "ref.show_markers": { pt: "Mostrar os pontos de referência no mapa", en: "Show the reference points on the map" },
  "ref.load_file": { pt: "Carregar pontos de referência (GeoJSON)", en: "Load reference points (GeoJSON)" },
  "help.p.ref_file":     { pt: "Carregue um GeoJSON de pontos (Point), ex.: census/points.geojson. Cada ponto vira uma referência; pontos fora do terreno são ignorados. Substitui as referências atuais; limite de 2000.", en: "Load a GeoJSON of Point features (e.g. census/points.geojson). Each point becomes a reference; points outside the terrain are skipped. Replaces the current references; capped at 2000." },
  "ref.loaded":          { pt: "{0} pontos de referência carregados de {1}.", en: "Loaded {0} reference points from {1}." },
  "ref.loaded.skipped":  { pt: "{0} pontos de referência carregados de {1} ({2} ignorados, fora do terreno).", en: "Loaded {0} reference points from {1} ({2} skipped, outside the terrain)." },
  "ref.load.no_dem":     { pt: "Carregue um terreno antes de carregar pontos de referência.", en: "Load a terrain before loading reference points." },
  "ref.load.geographic": { pt: "Carregar pontos de referência de um arquivo precisa de um terreno em latitude/longitude.", en: "Loading reference points from a file needs a terrain in latitude/longitude." },
  "ref.load.no_points":  { pt: "Nenhum ponto válido dentro do terreno em {0}.", en: "No valid points inside the terrain in {0}." },
  "ref.load.parse_error":{ pt: "Falha ao ler o GeoJSON: {0}", en: "Could not read the GeoJSON: {0}" },
  "param.n_routes":      { pt: "N (1–20)", en: "N (1–20)" },
  "param.penalty":       { pt: "penalidade / força", en: "penalty / strength" },
  "param.repulsion":     { pt: "Modo de repulsão", en: "Repulsion mode" },
  // Screen-reader names for the opacity sliders (no visible label of their
  // own — they sit beside the layer checkbox). Applied via data-i18n-aria.
  "rep.per_cell":        { pt: "por célula (penalidade^usadas)", en: "per-cell (penalty^used)" },
  "rep.linear":          { pt: "linear 1/(d+1)", en: "linear 1/(d+1)" },
  "rep.square":          { pt: "quadrática 1/(d²+1)", en: "square 1/(d²+1)" },
  "param.routes_cmap":   { pt: "Colormap das rotas", en: "Routes colormap" },
  "param.field_cmap":    { pt: "Colormap do campo", en: "Field colormap" },

  // ---- Compute -----------------------------------------------------------
  "btn.compute":         { pt: "Calcular", en: "Compute" },

  // ---- Group: Result ----------------------------------------------------
  "group.result": { pt: "3. Resultado", en: "3. Result" },
  "group.result_stats": { pt: "3A. Resumo", en: "3A. Summary" },
  "group.result_energy": { pt: "Cores da energia", en: "Energy colours" },
  "group.result_density": { pt: "3C. Densidade de trajetos", en: "3C. Trajectory density" },
  "group.result_density_net": { pt: "3C.a. Densidade nas ruas", en: "3C.a. Density on the streets" },
  "group.result_density_terrain": { pt: "3C.b. Densidade no terreno livre", en: "3C.b. Density on free terrain" },
  "group.result_maxseg":         { pt: "3C.c. Trecho que mais gente usaria", en: "3C.c. The stretch most people would ride" },
  "group.result_legend": { pt: "3D. Cores e legenda", en: "3D. Colours and legend" },
  // ---- Max-density segment (3C.c) ----------------------------------------
  "maxseg.hint":         { pt: "Procura uma linha contínua, que não cruza a si mesma, com cerca do comprimento pedido e que junte a maior soma de densidade do último cálculo. É uma busca por tentativas (várias partidas, cada uma avançando para onde há mais densidade), numa grade de médias por bloco — a “célula da busca”, automática ou do tamanho que você pedir. O melhor trecho possível não é garantido, mas cada linha traz um piso comprovado (“garante ≥ X% do máximo possível”). Se você marcar um ponto em “Começando ou terminando em”, todos os trechos saem dele (ou chegam nele: a linha não tem sentido de percurso), e o piso passa a valer para as linhas que saem dali. A busca usa o que está escolhido em “O que mostrar” (3C): com as viagens entre os pontos, escolha “viagens dentro do limite de energia” para os trechos mais importantes ou “demanda latente” para onde uma ligação nova serviria mais viagens.", en: "Looks for one continuous line that does not cross itself, about the length you asked for, gathering the largest sum of density from the last run. It is a trial search (many starts, each moving towards where density is highest) on a grid of block averages — the “search cell”, automatic or the size you ask for. The best possible stretch is not guaranteed, but each line comes with a proven floor (“guaranteed ≥ X% of the best possible”). If you set a point under “Starting or ending at”, every stretch leaves from it (or arrives at it: the line has no direction of travel), and the floor then holds for lines from that point. The search uses what is picked under “What to show” (3C): with trips between points, pick “trips within the energy limit” for the most important stretches or “latent demand” for where a new link would serve the most trips." },
  "maxseg.need_geo":     { pt: "o trecho só é desenhado em terrenos em latitude/longitude — como as demais rotas", en: "the stretch is only drawn on terrains in latitude/longitude — like the other routes" },
  "maxseg.len":          { pt: "comprimento do trecho (km)", en: "stretch length (km)" },
  "btn.maxseg_run":      { pt: "Buscar o trecho", en: "Find the stretch" },
  "btn.maxseg_clear":    { pt: "Remover os trechos", en: "Remove the stretches" },
  "maxseg.need_raster":  { pt: "a busca de trechos lê o resultado em grade, e o resultado na tela seguiu o traçado exato das ruas — desligue “Seguir o traçado exato das ruas (grafo)” (1B) e calcule de novo", en: "the stretch search reads the grid result, and the result on screen followed the exact street lines — turn off “Follow the exact street lines (graph)” (1B) and run again" },
  "maxseg.need_passes":  { pt: "calcule uma densidade de trajetos primeiro", en: "run a trajectory density first" },
  "maxseg.too_short":    { pt: "trecho curto demais para a célula da busca (menos de 4 células) — aumente o comprimento ou, se você definiu a célula, diminua-a", en: "stretch too short for the search cell (under 4 cells) — make it longer or, if you set the cell, make the cell smaller" },
  "maxseg.progress":     { pt: "buscando o trecho… {0}%", en: "finding the stretch… {0}%" },
  "maxseg.found": { pt: "{0} trechos de até {1} km no mapa. Toque num deles para ver os números.", en: "{0} stretches of up to {1} km on the map. Tap one to see its figures." },
  "maxseg.found_one": { pt: "Trecho de {0} km no mapa. Toque nele para ver os números.", en: "A stretch of {0} km on the map. Tap it to see its figures." },
  "maxseg.figures": { pt: "Os números de cada trecho", en: "Each stretch's figures" },
  "maxseg.figures_one": { pt: "Os números do trecho", en: "The stretch's figures" },
  "maxseg.result": { pt: "{2}× a média do mapa em passagens · L = {0} km · {4} · células de ~{3} m · densidade média {1}", en: "{2}× the map's average in passes · L = {0} km · {4} · ~{3} m cells · mean density {1}" },
  "maxseg.result_pairs":  { pt: "Em média {1}% das viagens dentro do limite de energia passam por cada ponto do trecho ({2}× a média do mapa) · L = {0} km · {4} · células de ~{3} m", en: "On average {1}% of the trips within the energy limit pass each point of the stretch ({2}× the map's average) · L = {0} km · {4} · ~{3} m cells" },
  "maxseg.result_terrain": { pt: "Em média {1}% das viagens que cabem no limite de energia pelo terreno livre passariam por cada ponto do trecho ({2}× a média do mapa) · L = {0} km · {4} · células de ~{3} m", en: "On average {1}% of the trips that fit the energy limit over free terrain would pass each point of the stretch ({2}× the map's average) · L = {0} km · {4} · ~{3} m cells" },
  "maxseg.result_latent": { pt: "Em média {1}% das viagens recuperáveis passariam por cada ponto do trecho ({2}× a média do mapa) · L = {0} km · {4} · células de ~{3} m", en: "On average {1}% of the recoverable trips would pass each point of the stretch ({2}× the map's average) · L = {0} km · {4} · ~{3} m cells" },
  "maxseg.turn":         { pt: "suavidade de curvas (expoente)", en: "turn smoothness (exponent)" },
  "maxseg.turn.title":   { pt: "Penaliza mudanças de direção passo a passo: cada passo é pontuado × ((1+cos Δθ)/2)^expoente contra a direção anterior. 0 desliga; maior = trajeto mais suave. Só guia a busca — a soma exibida é sempre a integral bruta da linha.", en: "Penalises step-by-step direction changes: each step is scored × ((1+cos Δθ)/2)^exponent against the previous direction. 0 disables; higher = smoother path. Steers the search only — the displayed sum is always the line's raw integral." },
  "maxseg.elong":        { pt: "retidão / anti-ida-e-volta (expoente)", en: "straightness / anti-round-trip (exponent)" },
  "maxseg.elong.title":  { pt: "Penaliza formas de ida-e-volta e incentiva trechos alongados: cada passo é pontuado pela variação da distância às duas referências (a outra ponta do trajeto e uma âncora na janela local), e entre as sementes vence a corrida com maior recompensa × retidão^expoente (retidão = corda/comprimento = 1 − variância circular dos rumos). 0 desliga.", en: "Penalises round-trip shapes and rewards elongated stretches: each step is scored by its change of distance to two references (the path's other end and a trailing anchor within the local window), and across seeds the run with the highest reward × straightness^exponent wins (straightness = chord/length = 1 − circular variance of the headings). 0 disables." },
  "maxseg.cmap":         { pt: "paleta (densidade relativa ao campo)", en: "palette (density relative to the field)" },
  "maxseg.cmap.title":   { pt: "Cor de cada trecho pela sua densidade média relativa à média do campo, proporcional ao melhor trecho da rodada (t = razão ÷ razão máxima; o melhor fica no topo da paleta). Trocar a paleta recolore na hora, sem recalcular. Os números exatos (×N da média) ficam no tooltip e na linha de resultado.", en: "Each stretch coloured by its mean density relative to the field mean, proportional to the run's best stretch (t = ratio ÷ max ratio; the best sits at the palette top). Changing the palette recolours instantly, no recompute. The exact numbers (×N of the mean) are in the tooltip and the result line." },
  "maxseg.nseg":         { pt: "quantos trechos", en: "how many stretches" },
  "maxseg.nseg.title":   { pt: "Trechos consecutivos não-sobrepostos (até 100): depois de cada trecho encontrado, a densidade é zerada num tubo de ~2 células ao redor dele e a busca roda de novo no que sobrou. As células continuam transitáveis — um trecho posterior pode CRUZAR um anterior perpendicular (só não coleta nada ali), mas não pode repassar o mesmo corredor nem a pista vizinha. O custo é ~linear no número de trechos; num campo sem densidade restante a busca para antes (retorna menos trechos). Os últimos trechos de uma lista longa tendem a caçar ruído — leia a densidade média de cada um. Com um ponto fixo marcado, todos os trechos saem dele.", en: "Consecutive non-overlapping stretches (up to 100): after each found stretch, the density is zeroed in a ~2-cell tube around it and the search re-runs on what is left. Cells stay traversable — a later stretch may CROSS an earlier one perpendicular (it just collects nothing there), but cannot re-harvest the same corridor or its adjacent lane. Cost is ~linear in the stretch count; on an exhausted field the search stops early (returns fewer stretches). The last stretches of a long list tend to chase noise — read each one's mean density. With a fixed point set, every stretch leaves from it." },
  "maxseg.spacing":      { pt: "espaçamento entre os trechos (km)", en: "spacing between stretches (km)" },
  "maxseg.spacing.title": { pt: "Diversidade geográfica (com nº de trechos > 1): depois de cada trecho encontrado, a densidade que a BUSCA enxerga é multiplicada por (distância ao trecho já encontrado mais próximo ÷ este valor), até 1 — nada em cima de um trecho anterior, peso cheio a partir desta distância. Os próximos trechos tendem a cair em outras partes do mapa em vez de se amontoar no mesmo bairro. É um peso, não uma zona proibida: um corredor bem mais denso ainda vence de perto (duas vezes mais denso a meio espaçamento empata com um distante). Só orienta a busca — a densidade mostrada de cada trecho continua sendo a da própria linha, e o trecho 1 não muda. 0 = desligado. Bom ponto de partida: 2 a 5 vezes o comprimento do trecho.", en: "Geographic diversity (with number of stretches > 1): after each found stretch, the density the SEARCH sees is multiplied by (distance to the nearest stretch already found ÷ this value), capped at 1 — nothing on top of an earlier stretch, full weight from this distance on. Later stretches tend to land in other parts of the map instead of piling up in one district. It is a weight, not an exclusion zone: a much denser corridor still wins close by (twice as dense at half the spacing ties with a far one). It only steers the search — each stretch's displayed density is still its own line's, and stretch 1 does not change. 0 = off. A good starting point: 2 to 5 times the stretch length." },
  "maxseg.cell":         { pt: "célula da busca (m)", en: "search cell (m)" },
  "maxseg.cell.title":   { pt: "A \"largura da corda\": antes da busca o campo é reduzido à média de blocos de pixels deste tamanho, e a linha é traçada nessa grade. Em branco = automático (a grade mais fina que cabe no teto de células — a própria resolução do terreno em mapas pequenos). Um valor maior suaviza: pistas paralelas e ruído de um pixel viram um corredor só, e a busca fica mais rápida; em troca a linha fica mais grosseira. Nunca fica mais fino que o automático — a linha de resultado diz a célula usada. Nos canais de viagens, o percentual exibido é o das viagens que cruzam a célula inteira (a largura da corda).", en: "The \"rope width\": before the search the field is reduced to the mean of pixel blocks of this size, and the line is laid on that grid. Blank = automatic (the finest grid that fits the cell cap — the terrain's own resolution on small maps). A larger value smooths: parallel lanes and one-pixel noise merge into one corridor, and the search gets faster; in exchange the line is coarser. It never goes finer than automatic — the result line states the cell used. On the trip channels, the percentage shown is that of the trips crossing the whole cell (the rope's width)." },
  "maxseg.effort":       { pt: "esforço da busca", en: "search effort" },
  "maxseg.effort.1":     { pt: "1× (padrão)", en: "1× (default)" },
  "maxseg.effort.title": { pt: "Multiplica o número de pontos de partida da busca (24 no padrão). As partidas extras se somam às do padrão, então mais esforço nunca dá um resultado pior pelo critério da própria busca — só demora proporcionalmente mais. Cada linha traz \"garante ≥ X% do máximo possível\": um piso comprovado, não uma estimativa — nenhuma linha contínua desse comprimento coleta mais que a soma desta ÷ X%. Piso baixo? Tente mais esforço, ou reduza os expoentes de forma (eles trocam densidade por uma linha mais reta, de propósito). Em campos de manchas espalhadas, que nenhuma linha contínua consegue unir, o piso é baixo porque o teto é folgado, não porque a linha seja ruim.", en: "Multiplies the number of starting points of the search (24 by default). The extra starts are added to the default ones, so more effort never gives a worse result by the search's own criterion — it only takes proportionally longer. Each line carries \"guaranteed ≥ X% of the best possible\": a proven floor, not an estimate — no continuous line of that length collects more than this one's sum ÷ X%. Low floor? Try more effort, or lower the shape exponents (they trade density for a straighter line, on purpose). On fields of scattered spots that no continuous line can join, the floor is low because the ceiling is loose, not because the line is bad." },
  "maxseg.floor":        { pt: "garante ≥ {0}% do máximo possível", en: "guaranteed ≥ {0}% of the best possible" },
  "maxseg.floor_anchor": { pt: "garante ≥ {0}% do máximo possível a partir do ponto", en: "guaranteed ≥ {0}% of the best possible from the point" },
  "maxseg.anchor.label": { pt: "Começando ou terminando em", en: "Starting or ending at" },
  "maxseg.anchor.any":   { pt: "qualquer lugar", en: "anywhere" },
  "btn.maxseg_anchor_pick":   { pt: "Escolher um ponto no mapa", en: "Choose a point on the map" },
  "btn.maxseg_anchor_change": { pt: "Mudar o ponto", en: "Move the point" },
  "btn.maxseg_anchor_cancel": { pt: "Cancelar a escolha", en: "Cancel choosing" },
  "btn.maxseg_anchor_clear":  { pt: "Tirar o ponto", en: "Remove the point" },
  "maxseg.anchor.tap":   { pt: "Toque no mapa onde o trecho deve começar ou terminar.", en: "Tap the map where the stretch should start or end." },
  "maxseg.anchor.set":   { pt: "Ponto marcado — arraste para ajustar. Agora busque o trecho.", en: "Point set — drag it to adjust. Now find the stretch." },
  "maxseg.anchor.redo":  { pt: "Ponto marcado — arraste para ajustar. Refazendo a busca a partir dele.", en: "Point set — drag it to adjust. Searching again from it." },
  "maxseg.anchor.marker": { pt: "Ponto fixo do trecho", en: "Fixed point of the stretch" },
  "maxseg.anchor.outside": { pt: "O ponto fixo está fora do terreno — escolha outro ou tire o ponto.", en: "The fixed point is outside the terrain — choose another or remove it." },
  "maxseg.anchor.blocked": { pt: "O ponto fixo está em água, barreira ou sem dado, e não há lugar livre por perto — escolha outro.", en: "The fixed point is on water, a barrier or no data, with no open ground nearby — choose another." },
  "maxseg.anchor.stuck": { pt: "Não há por onde sair do ponto fixo — escolha outro.", en: "There is no way out of the fixed point — choose another." },
  "maxseg.anchor.snapped": { pt: "O ponto estava em água, barreira ou sem dado: a busca saiu do lugar livre mais próximo, a ~{0} m.", en: "The point was on water, a barrier or no data: the search left from the nearest open ground, ~{0} m away." },
  "maxseg.anchor.label_start": { pt: "Começando em", en: "Starting at" },
  // v97: where the stretch ends, once the start is set.
  "maxseg.end.label":    { pt: "E terminando em", en: "And ending at" },
  "maxseg.end.title":    { pt: "Com o ponto de partida marcado, onde o trecho termina: em qualquer lugar; no mesmo ponto — um circuito, que sai e volta por ele sem passar duas vezes pelo mesmo lugar —; ou num segundo ponto, e o trecho liga os dois.", en: "With the starting point set, where the stretch ends: anywhere; at the same point — a circuit, leaving and coming back through it without passing the same place twice —; or at a second point, and the stretch joins the two." },
  "maxseg.end.free":     { pt: "qualquer lugar", en: "anywhere" },
  "maxseg.end.loop":     { pt: "no mesmo ponto (um circuito)", en: "the same point (a circuit)" },
  "maxseg.end.point":    { pt: "outro ponto no mapa", en: "another point on the map" },
  "maxseg.end.point_label": { pt: "Ponto final", en: "End point" },
  "maxseg.end.unset":    { pt: "toque no mapa", en: "tap the map" },
  "btn.maxseg_end_pick":   { pt: "Escolher o ponto final no mapa", en: "Choose the end point on the map" },
  "btn.maxseg_end_change": { pt: "Mudar o ponto final", en: "Move the end point" },
  "maxseg.end.tap":      { pt: "Toque no mapa onde o trecho deve terminar.", en: "Tap the map where the stretch should end." },
  "maxseg.end.set":      { pt: "Ponto final marcado — arraste para ajustar. Agora busque o trecho.", en: "End point set — drag it to adjust. Now find the stretch." },
  "maxseg.end.redo":     { pt: "Ponto final marcado — arraste para ajustar. Refazendo a busca.", en: "End point set — drag it to adjust. Searching again." },
  "maxseg.end.marker":   { pt: "Ponto final do trecho", en: "End point of the stretch" },
  "maxseg.end.need_point": { pt: "Escolha o ponto final no mapa — ou outra opção em “E terminando em”.", en: "Choose the end point on the map — or another option under “And ending at”." },
  "maxseg.end.outside":  { pt: "O ponto final está fora do terreno — escolha outro.", en: "The end point is outside the terrain — choose another." },
  "maxseg.end.blocked":  { pt: "O ponto final está em água, barreira ou sem dado, e não há lugar livre por perto — escolha outro.", en: "The end point is on water, a barrier or no data, with no open ground nearby — choose another." },
  "maxseg.end.snapped":  { pt: "O ponto final estava em água, barreira ou sem dado: o trecho termina no lugar livre mais próximo, a ~{0} m.", en: "The end point was on water, a barrier or no data: the stretch ends at the nearest open ground, ~{0} m away." },
  "maxseg.end.too_far":  { pt: "Os dois pontos estão a {0} km um do outro pelo caminho mais curto — mais que o comprimento pedido ({1} km). Aumente o comprimento ou aproxime os pontos.", en: "The two points are {0} km apart by the shortest way — more than the length asked for ({1} km). Raise the length or bring the points closer." },
  "maxseg.end.unreachable": { pt: "Não há caminho entre os dois pontos — água, barreira ou falta de dado no meio. Escolha outro ponto final.", en: "There is no way between the two points — water, a barrier or missing data in between. Choose another end point." },
  "maxseg.end.no_circuit": { pt: "Não há circuito por esse ponto que caiba no comprimento pedido — ele pode estar num beco sem saída. Escolha outro ponto ou aumente o comprimento.", en: "No circuit through this point fits the length asked for — it may be in a dead end. Choose another point or raise the length." },
  "maxseg.straight":     { pt: "retidão {0}", en: "straightness {0}" },
  "maxseg.shape.loop":   { pt: "circuito pelo ponto", en: "a circuit through the point" },
  "maxseg.shape.between": { pt: "liga os dois pontos", en: "joins the two points" },
  "maxseg.floor_loop":   { pt: "garante ≥ {0}% do máximo possível num circuito", en: "guaranteed ≥ {0}% of the best possible circuit" },
  "maxseg.floor_between": { pt: "garante ≥ {0}% do máximo possível entre os dois pontos", en: "guaranteed ≥ {0}% of the best possible between the two points" },
  "maxseg.lookback":     { pt: "janela anti-ida-e-volta local (km)", en: "local anti-round-trip window (km)" },
  "maxseg.lookback.title": { pt: "Distância da âncora local: passos que voltam em direção a onde o trajeto estava há essa distância são penalizados — mata idas-e-voltas locais (sair e voltar pela pista vizinha) que a referência global (outra ponta) não enxerga. Vazio = automático (L/8); 0 = desliga o termo local.", en: "Trailing-anchor distance: steps moving back toward where the path was this far back get penalised — kills local out-and-backs (out one lane, back the adjacent one) that the global (other-end) reference can't see. Blank = auto (L/8); 0 = disable the local term." },
  "maxseg.failed":       { pt: "busca falhou: {0}", en: "search failed: {0}" },
  "btn.refresh_style": { pt: "Aplicar", en: "Apply" },
  "result.empty":        { pt: "—", en: "—" },
  "layer.tiles": { pt: "Relevo colorido (Grande São Paulo)", en: "Coloured relief (Greater São Paulo)" },
  "layer.bridges":       { pt: "Pontes e túneis", en: "Bridges & tunnels" },
  "help.p.tiles":        { pt: '<a href="https://telhas.pedalhidrografi.co/rmsampa-v2/" target="_blank" rel="noopener" style="color: var(--accent-2);">Tiles XYZ</a> de pedalhidrografi.co.', en: '<a href="https://telhas.pedalhidrografi.co/rmsampa-v2/" target="_blank" rel="noopener" style="color: var(--accent-2);">XYZ tiles</a> from pedalhidrografi.co.' },
  "help.p.relief":       { pt: "Camada de relevo do terreno: cmocean.phase, p5–p80 · declividade 0–p80 (γ=1.2) multiplicada.", en: "Terrain relief layer: cmocean.phase, p5–p80 · slope 0–p80 (γ=1.2) multiplied." },
  "vmin.label":          { pt: "min (auto = p1)", en: "min (auto = p1)" },
  "vmax.label":          { pt: "max (auto = p80)", en: "max (auto = p80)" },
  "vmin.passes":         { pt: "min (auto = p10)", en: "min (auto = p10)" },
  "vmax.passes":         { pt: "max (auto = p90)", en: "max (auto = p90)" },
  "help.p.energy_range": { pt: "Faixa da energia: Auto = recorte por percentil (p1–p80) mapeado linearmente para as cores. Fixar min e/ou max substitui o limite automático correspondente (clamping) — o mapeamento continua linear, só muda onde ele recorta.", en: "Energy range: Auto = percentile clip (p1–p80) mapped linearly to colour. Pinning min and/or max replaces the corresponding automatic bound (clamping) — the mapping stays linear, only the clip point changes." },
  "layer.basemap":       { pt: "Mapa base", en: "Basemap" },
  "basemap.osm":         { pt: "OSM (padrão)", en: "OSM (default)" },
  "basemap.dark":        { pt: "OSM minimalista preto", en: "OSM minimalist black" },
  "basemap.light":       { pt: "OSM minimalista branco", en: "OSM minimalist white" },
  "basemap.black":       { pt: "sem mapa base (tudo preto)", en: "no basemap (all black)" },
  "basemap.white":       { pt: "sem mapa base (tudo branco)", en: "no basemap (all white)" },
  "basemap.gray":        { pt: "sem mapa base (tudo cinza)", en: "no basemap (all gray)" },
  "basemap.satellite":   { pt: "Satélite (Esri)", en: "Satellite (Esri)" },
  "order.title": { pt: "Camadas do mapa", en: "Map layers" },
  "layer.ctrl_open": { pt: "Camadas do mapa", en: "Map layers" },
  "resizer.title":       { pt: "Arraste para 1–4 colunas (duplo-clique alterna)", en: "Drag to set 1–4 columns (double-click cycles)" },
  "status.dismiss":      { pt: "Dispensar", en: "Dismiss" },
  // Accessible names / tooltips (icon buttons, file pickers, layer rows) + a few
  // strings that used to be hardcoded (calibration, gate reasons, budget hint).
  "drawer.toggle":       { pt: "Mostrar/ocultar painel", en: "Show/hide panel" },
  "sheet.handle":        { pt: "Expandir/recolher painel", en: "Expand/collapse panel" },
  "lang.toggle.aria":    { pt: "Mudar idioma", en: "Switch language" },
  "modal.close":         { pt: "Fechar", en: "Close" },
  "aria.dem_file":       { pt: "Carregar terreno", en: "Load terrain" },
  "aria.vector_file":    { pt: "Carregar arquivo de ruas", en: "Load a streets file" },
  "aria.mask_file":      { pt: "Carregar máscara de barreira", en: "Load barrier mask" },
  "aria.bundle_file":    { pt: "Importar pacote", en: "Import bundle" },
  "layer.opacity":       { pt: "opacidade", en: "opacity" },
  "order.move_up":       { pt: "Mover para cima", en: "Move up" },
  "order.move_down":     { pt: "Mover para baixo", en: "Move down" },
  "estimate.calibrating":{ pt: "≈ estimando…", en: "≈ estimating…" },
  "param.budget.title": { pt: "Zero ou vazio = sem limite", en: "Zero or empty = no limit" },
  "compute.need_dem": { pt: "Escolha um terreno (passo 1)", en: "Choose a terrain (step 1)" },
  "compute.need_src": { pt: "Marque a partida no mapa", en: "Set the start on the map" },
  "compute.need_ref": { pt: "Marque ao menos 1 ponto de referência", en: "Place at least 1 reference point" },
  "help.modal_title":    { pt: "Simulador bici-geo-energético", en: "Bike-geo-energy simulator" },
  "order.hint":          { pt: "O topo da lista é desenhado por cima.", en: "The top of the list is drawn on top." },
  "order.reset":         { pt: "Restaurar padrão", en: "Reset to default" },
  "order.relief": { pt: "Terreno carregado", en: "Loaded terrain" },
  "order.impassable": { pt: "Água e barreiras", en: "Water and barriers" },
  "order.energy": { pt: "Energia", en: "Energy" },
  "order.reach": { pt: "Alcance (% dos pontos)", en: "Reach (% of points)" },
  "order.network": { pt: "Ruas", en: "Streets" },
  "order.passes": { pt: "Passagens (caminhos mais usados)", en: "Passes (most-used paths)" },
  "order.refgeom": { pt: "Trilha de referência (GPX)", en: "Reference track (GPX)" },
  "order.routes": { pt: "Rotas", en: "Routes" },
  "layer.refgeom": { pt: "Trilha de referência (GPX)", en: "Reference track (GPX)" },
  "refgeom.upload": { pt: "Escolher arquivo GPX…", en: "Choose a GPX file…" },
  "refgeom.distance":    { pt: "Distância", en: "Distance" },
  "refgeom.energy":      { pt: "Energia total", en: "Total energy" },
  "refgeom.ascent":      { pt: "Subida total", en: "Total ascent" },
  "refgeom.descent":     { pt: "Descida total", en: "Total descent" },
  "refgeom.no_elevation":{ pt: "Sem dados de elevação (a trilha não traz elevação e não há terreno sob ela).", en: "No elevation data (the track carries no elevation and there's no terrain under it)." },
  "refgeom.loading":     { pt: "Lendo trilha GPX…", en: "Reading GPX track…" },
  "refgeom.loaded":      { pt: "Geometria de referência: {0} ({1} km).", en: "Reference geometry: {0} ({1} km)." },
  "refgeom.parse_error": { pt: "Arquivo GPX inválido.", en: "Invalid GPX file." },
  "refgeom.too_short":   { pt: "A trilha GPX precisa de ao menos 2 pontos.", en: "The GPX track needs at least 2 points." },
  "passes.gamma":        { pt: "γ gama (1 = sem mudança)", en: "γ gamma (1 = no change)" },
  "passes.mean_window":  { pt: "filtro média N", en: "mean filter N" },
  "passes.primary_name": { pt: "Todas as vias", en: "All streets" },
  "passes.cycling_name": { pt: "Vias cicláveis", en: "Cycling streets" },
  "passes.blend":        { pt: "Blend", en: "Blend" },
  "blend.add":           { pt: "soma de cores (plus-lighter)", en: "add colors (plus-lighter)" },
  "blend.sum_data":      { pt: "soma de dados (A+B numa paleta)", en: "data sum (A+B, one palette)" },
  "blend.normal":        { pt: "normal", en: "normal" },
  "blend.screen":        { pt: "screen", en: "screen" },
  "blend.multiply":      { pt: "multiply", en: "multiply" },
  "blend.overlay":       { pt: "overlay", en: "overlay" },
  "blend.energy":        { pt: "cor da energia (passagens = opacidade)", en: "energy color (passes = opacity)" },
  "help.p.compare": { pt: "<em>Comparar terreno, todas vias, e vias cicláveis</em> (1B) faz o mesmo cálculo três vezes: livre pelo terreno, por todas as vias e só pelas vias cicláveis — todas menos as vias expressas e avenidas principais (motorway, trunk e primary no OpenStreetMap, e os seus acessos) sem cicloinfra. Os botões na legenda do mapa, ou <em>Cenário exibido</em> (em 3D. Cores e legenda), escolhem qual aparece. Em <em>diferença</em>, a lista logo abaixo escolhe o que comparar: <em>terreno × todas × cicláveis</em>, <em>terreno × todas</em>, <em>terreno × cicláveis</em> ou <em>todas × cicláveis</em>. As passagens dos cenários aparecem juntas, cada um na sua cor (ver abaixo); a energia mostra quanto se gasta a mais de um para o outro — com os três, das vias cicláveis para o terreno livre. Os pontos ficam sobre vias cicláveis, para os três cálculos partirem dos mesmos lugares, e as pontes e túneis de uma via principal sem cicloinfra não valem para as vias cicláveis. As vias cicláveis só são separadas quando as ruas carregadas dizem o tipo de cada via, como as de <em>Buscar as ruas deste terreno</em>; sem isso, e também seguindo o traçado exato (grafo), a comparação é só entre as ruas e o terreno livre. A rota e a energia pelo terreno seguem a grade de 8 direções (comprimento até ~8% acima do geométrico) — diferenças pequenas ficam dentro dessa diferença de método, e não são necessariamente um custo real de ficar nas ruas.", en: "<em>Compare terrain, all streets and cycling streets</em> (1B) runs the same calculation three times: free over the terrain, along all the streets, and along the cycling streets only — all of them minus the motorways and main roads (motorway, trunk and primary in OpenStreetMap, and their ramps) without cycling infrastructure. The buttons on the map's key, or <em>Displayed scenario</em> (under 3D. Colours and legend), choose which one is shown. Under <em>difference</em>, the list right below chooses what to compare: <em>terrain × all × cycling</em>, <em>terrain × all</em>, <em>terrain × cycling</em> or <em>all × cycling</em>. The scenarios' passes are shown together, each in its own colour (see below); the energy shows how much more one costs than the other — with all three, the cycling streets against the free terrain. The points are placed on cycling streets, so that the three calculations start from the same places, and the bridges and tunnels of a main road without cycling infrastructure do not count for the cycling streets. The cycling streets are told apart only when the loaded streets say the type of each road, like those from <em>Get the streets for this terrain</em>; without that, and also when following the exact lines (graph), the comparison is only between the streets and the free terrain. The terrain route and energy follow the 8-direction grid (length up to ~8% above the geometric path) — small differences sit within that difference of method, not necessarily a real cost of staying on the streets." },
  "help.p.passes_dual": { pt: "Vista de diferença: cada cenário numa cor — todas as vias (ou as ruas) em LARANJA, as vias cicláveis em VERDE, o terreno livre em AZUL. Onde todos os que estão no mapa passam juntos, a cor é branca. Com os três: amarelo-claro onde passam as duas vias, rosa onde passam o terreno e uma via principal sem cicloinfra, azul-claro onde passam o terreno e as vias cicláveis; a legenda do mapa mostra essas cores. No automático cada cor tem a sua escala, ajustada para que nenhuma apague a outra; por isso o mesmo brilho não é o mesmo número em duas cores. Os campos vazios do terreno (3C.b) e das vias cicláveis (3C.a) mostram os valores usados; um mín. ou máx. digitado para a primeira cor muda também o das outras, na mesma proporção. Sobre o mapa, em <em>Ajustar cores</em>, aba <em>Passagens</em>, escolha o cenário para ajustar cada cor. Para comparar os números numa escala só, digite o mesmo mín. e o mesmo máx. em todas. As cores foram escolhidas para se distinguirem mesmo com daltonismo vermelho-verde.", en: "Difference view: each scenario in one colour — all the streets (or the streets) in ORANGE, the cycling streets in GREEN, the free terrain in BLUE. Where all of those on the map pass together, the colour is white. With all three: light yellow where both kinds of streets pass, pink where the terrain and a main road without cycling infrastructure do, light blue where the terrain and the cycling streets do; the map's key shows these colours. On automatic each colour has its own scale, set so that none drowns another; so the same brightness is not the same number in two colours. The empty fields of the terrain (3C.b) and of the cycling streets (3C.a) show the values in use; a min or max typed for the first colour also changes the others', in the same proportion. Over the map, under <em>Adjust colours</em>, tab <em>Passes</em>, choose the scenario to adjust each colour. To compare the numbers on one scale, type the same min and the same max in all. The colours were chosen to be told apart even with red–green colour-blindness." },
  "help.p.passes_blend": { pt: "Mistura das passagens: rampa cinza; com \"soma de cores\" (plus-lighter), células de alta passagem clareiam o que está pintado abaixo — é uma soma de CORES contra todo o fundo (basemap incluso), escalada pela opacidade, então satura pro branco sobre mapa claro. \"Soma de dados\" soma os CAMPOS célula a célula (na vista de diferença: os dois ou três cenários) e pinta a soma numa paleta só, em composição normal — escala honesta, independente do basemap (indisponível no modo grafo, onde um canal é vetorial). \"Cor da energia\" pinta os corredores com o colormap do campo de energia e usa as passagens como opacidade — min/max/γ moldam a rampa de alfa. Mesmo comportamento auto/pinado da Energia.", en: 'Greyscale ramp; with "add colors" (plus-lighter) high-pass cells brighten whatever is painted beneath — it adds COLORS against the whole backdrop (basemap included), scaled by opacity, so it saturates to white over a light basemap. "Data sum" adds the FIELDS cell by cell (in the difference view: the two or three scenarios) and paints the sum on one palette with normal compositing — honest scale, basemap-independent (unavailable in graph mode, where one channel is vector). "Energy color" paints corridors with the energy field\'s colormap and uses passes for opacity — min/max/γ shape the alpha ramp. Same auto / pinned-range behaviour as Energy.' },
  "btn.range_reset": { pt: "Voltar ao automático", en: "Back to automatic" },
  "btn.download_bundle": { pt: "Baixar pacote (.zip)", en: "Download bundle (.zip)" },
  "btn.export_rendered": { pt: "Exportar imagens renderizadas (.zip)", en: "Export rendered images (.zip)" },
  "btn.export_refs":     { pt: "Exportar pontos de referência (GeoJSON)", en: "Export reference points (GeoJSON)" },
  "ref.export_empty":    { pt: "Nenhum ponto de referência para exportar.", en: "No reference points to export." },
  "io.inputs_hint":      { pt: "Dados de entrada (1A a 1D)", en: "Input data (1A to 1D)" },
  "io.export_dem":       { pt: "Exportar terreno (.tif)", en: "Export terrain (.tif)" },
  "io.import_dem":       { pt: "Importar terreno (.tif)", en: "Import terrain (.tif)" },
  "io.export_network":   { pt: "Exportar ruas (.gpkg)", en: "Export streets (.gpkg)" },
  "io.import_network":   { pt: "Importar ruas (.gpkg)", en: "Import streets (.gpkg)" },
  "io.export_mask":      { pt: "Exportar máscara (.tif)", en: "Export mask (.tif)" },
  "io.import_mask":      { pt: "Importar máscara (.tif)", en: "Import mask (.tif)" },
  "io.export_bridges":   { pt: "Exportar pontes (.gpkg)", en: "Export bridges (.gpkg)" },
  "io.import_bridges":   { pt: "Importar pontes (.gpkg)", en: "Import bridges (.gpkg)" },
  "io.exported":         { pt: "{0} exportado.", en: "{0} exported." },
  "io.no_dem":           { pt: "Nenhum terreno carregado para exportar.", en: "No terrain loaded to export." },
  "io.no_mask":          { pt: "Nenhuma máscara carregada para exportar.", en: "No mask loaded to export." },
  "io.no_network":       { pt: "Nenhuma rua carregada para exportar.", en: "No streets loaded to export." },
  "io.no_bridges":       { pt: "Nenhuma ponte carregada para exportar.", en: "No bridges loaded to export." },
  "io.no_dem_first":     { pt: "Carregue um terreno antes de importar pontes.", en: "Load a terrain before importing bridges." },
  "io.gpkg_invalid":     { pt: "Arquivo .gpkg inválido (sem gpkg_geometry_columns).", en: "Invalid .gpkg (no gpkg_geometry_columns)." },
  "io.gpkg_no_lines":    { pt: "Nenhuma linha encontrada no .gpkg.", en: "No line features found in the .gpkg." },
  "bridges.need_geographic": { pt: "As pontes precisam de um terreno em latitude/longitude.", en: "Bridges need a terrain in latitude/longitude." },
  "bridges.osm_need_geographic": { pt: "Buscar pontes no OpenStreetMap precisa de um terreno em latitude/longitude.", en: "Getting bridges from OpenStreetMap needs a terrain in latitude/longitude." },
  "bridges.pull_failed": { pt: "Não deu para buscar pontes e túneis. Tente de novo.", en: "Could not get bridges and tunnels. Try again." },
  "bridges.none_overpass":   { pt: "O Overpass não retornou pontes/túneis nesta extensão.", en: "Overpass returned no bridges/tunnels in this extent." },
  "bridges.none_usable":     { pt: "{0}: nenhuma ponte/túnel utilizável neste terreno.", en: "{0}: no usable bridges/tunnels on this terrain." },
  "bridges.loaded":          { pt: "{0} tabuleiro(s) de ponte/túnel carregado(s).", en: "{0} bridge/tunnel deck(s) loaded." },
  "ref.export_done":     { pt: "{0} ponto(s) de referência exportado(s).", en: "Exported {0} reference point(s)." },
  "credit":              { pt: "feito por Cláudio e dirigido pelos neogeógrafos geomorfológicos", en: "made by Cláudio, directed by the geomorphological neo-geographers" },

  // ---- Help modal -------------------------------------------------------
  "help.usage_heading": { pt: "Passo a passo", en: "Step by step" },
  "help.theory_heading": { pt: "Como o cálculo funciona", en: "How the calculation works" },
  "help.h.flows":        { pt: "Fluxos prontos", en: "Ready-made flows" },
  "help.p.flows":        { pt: "O grupo <em>0. Fluxos prontos</em> faz um cálculo inteiro com um toque. Os dois exemplos têm lugar certo: o Sítio Urbano de São Paulo e Ariquemes. O <em>Fluxo padrão</em> usa a parte do mapa que está à vista: baixa o relevo FABDEM, as ruas e a água (rios, lagos e mar, que ninguém atravessa fora das pontes), sorteia 200 pontos onde as pessoas moram (Censo 2022 no Brasil, Kontur no resto do mundo) e calcula até 200 kJ, no terreno, em todas as vias e nas cicláveis. Onde ninguém mora, os pontos são espalhados por igual pelas ruas. O outro fluxo faz o mesmo e depois procura, em <em>3C.c</em>, os 10 trechos de 5 km que mais rotas compartilham. Cada fluxo troca o terreno carregado. As opções que ele muda valem só para ele: voltam ao que eram quando você carrega outro terreno. O seu peso, a sua potência e as cores ficam como estão.", en: "The group <em>0. Ready-made flows</em> runs a whole computation at one tap. The two examples have a place of their own: São Paulo's urban site and Ariquemes. The <em>Standard flow</em> uses the part of the map in view: it downloads the FABDEM relief, the streets and the water (rivers, lakes and sea, which nobody crosses off the bridges), draws 200 points where people live (2022 census in Brazil, Kontur in the rest of the world) and computes up to 200 kJ, over the terrain, all streets and cycling streets. Where nobody lives, the points are spread evenly along the streets. The other flow does the same and then finds, in <em>3C.c</em>, the 10 stretches of 5 km that most routes share. Each flow replaces the loaded terrain. The options it changes are its own: they go back to what they were when you load another terrain. Your weight, your power and the colours stay as they are." },
  "help.h.load_dem":     { pt: "Carregar um terreno", en: "Load a terrain" },
  "help.p.load_dem":     { pt: "Escolha um dos terrenos de exemplo, abra um GeoTIFF seu, ou aperte <em>Usar o relevo desta parte do mapa (FABDEM, ~30 m)</em> (baixa o relevo FABDEM da área visível, em blocos de 1°×1°; limite de ~500 MB ≈ 10°²). O terreno aparece como um retângulo tracejado e o mapa se enquadra nele. Com um terreno carregado, <em>Recortar o terreno na área visível do mapa</em> fica só com o que está à vista (menos memória, cálculo mais rápido) e <em>Reduzir resolução</em> faz a média de blocos N×N — num terreno de 5 m, 6× ≈ 30 m, a faixa em que o modelo é mais preciso. Os dois passam pelo mesmo caminho de carga de um terreno novo (barreiras, suavização, estimativa de tempo).", en: "Pick one of the example terrains, open a GeoTIFF of your own, or press <em>Use the relief of this part of the map (FABDEM, ~30 m)</em> (downloads the FABDEM relief for the visible area in 1°×1° blocks; ~500 MB ≈ 10°² cap). The terrain is shown as a dashed rectangle and the map frames it. With a terrain loaded, <em>Crop the terrain to the visible map area</em> keeps only what is in view (less memory, faster runs) and <em>Downsample</em> averages N×N blocks — on a 5 m terrain, 6× ≈ 30 m, the range where the model is most accurate. Both go through the same load path as a fresh terrain (barriers, smoothing, time estimate)." },
  "help.h.points":       { pt: "Marcar a partida e a chegada", en: "Set the start and the end" },
  "help.p.points":       { pt: "Toque no mapa para marcar a <strong>partida</strong> (marcador <strong>A</strong>). Um segundo toque marca a <strong>chegada</strong> (marcador <strong>B</strong>): ela é opcional para ver a energia “Saindo da partida”, e necessária para traçar a rota e para comparar rotas alternativas. Para corrigir, arraste o marcador — ou toque de novo: com os dois pontos marcados, o toque move o que estiver mais perto. Desfazer (Ctrl+Z) volta um passo. Com ruas carregadas e “Calcular só pelas ruas” ligado, cada ponto é levado até a rua mais próxima.", en: "Tap the map to set the <strong>start</strong> (marker <strong>A</strong>). A second tap sets the <strong>end</strong> (marker <strong>B</strong>): it is optional to see the energy “Leaving the start”, and needed to trace the route and to compare alternative routes. To correct, drag the marker — or tap again: with both points set, the tap moves whichever is nearer. Undo (Ctrl+Z) steps back. With streets loaded and “Compute along the streets only” on, each point is moved onto the nearest street." },
  "help.p.density_pts":  { pt: "<strong>Densidade:</strong> ligue <em>Densidade: sair de vários pontos de referência</em>. Os toques passam a acrescentar pontos numerados. Use “Distribuir aleatórios” ou ajuste <em>Quantos pontos de referência</em>. Ao passar desse número, o ponto mais antigo sai.", en: "<strong>Density:</strong> turn on <em>Density: start from several reference points</em>. Taps now add numbered points. Use “Place random” or adjust <em>How many reference points</em>. Above that number, the oldest point is dropped." },
  "help.h.params":       { pt: "Parâmetros", en: "Parameters" },
  "help.p.params":       { pt: "Modelo de energia v2: <em>massa</em>, <em>Crr</em> (rolamento), <em>CdA</em> (arrasto), <em>ρ</em> (densidade do ar), <em>eficiência da transmissão</em> e <em>potência no plano</em> (que fixa a velocidade de plano) definem o custo por metro; o <em>limiar de subida</em> separa onde o arrasto deixa de ser cobrado. <em>Limite de energia</em> poda caminhos acima de um limiar (≤0 = sem limite de energia).", en: "v2 energy model: <em>mass</em>, <em>Crr</em> (rolling), <em>CdA</em> (drag), <em>ρ</em> (air density), <em>drivetrain efficiency</em> and <em>power on the flat</em> (which sets the flat speed) define the cost per metre; the <em>climb threshold</em> marks where aero stops being charged. <em>Energy limit</em> prunes paths above a threshold (≤0 = no energy limit)." },
  "help.h.compute":      { pt: "Calcular", en: "Compute" },
  "help.p.compute":      { pt: "Aperte <em>Calcular</em>. O botão fica disponível quando há uma partida (ou, na densidade, pelo menos um ponto de referência) — quando falta algo, a linha logo abaixo dele diz o quê. A estimativa de tempo aparece antes; durante o cálculo, a barra mostra o tempo que falta.", en: "Press <em>Compute</em>. The button is available once there is a start (or, in density, at least one reference point) — when something is missing, the line right under it says what. A time estimate appears beforehand; during the run, the bar shows the time remaining." },
  "help.h.viz":          { pt: "Visualização", en: "Visualisation" },
  "help.p.viz":          { pt: "Para mudar as cores, toque em <em>Ajustar cores</em>, na legenda do mapa, ou em <em>cores</em>, na lista de camadas: paleta e faixa da energia e do alcance, faixa, gama e mistura das passagens, aplicadas na hora. As mesmas opções ficam em <em>3C</em> e <em>3D. Cores e legenda</em>; a ordem, a visibilidade e a transparência das camadas, no botão de camadas do mapa. As camadas <em>Energia</em> e <em>Passagens</em> têm visibilidade, opacidade e mistura independentes. Mudanças feitas no painel (paleta, faixa, gama, filtro de média e mistura) ficam pendentes até <em>Aplicar</em> — evita redesenhar a cada tecla em terrenos grandes. O <em>olho</em>, no canto do mapa, esconde todos os controles e deixa só o mapa; toque de novo para trazer tudo de volta.", en: "To change the colours, tap <em>Adjust colours</em> on the map's key, or <em>colours</em> in the layers list: palette and range for energy and reach; range, gamma and blend for the passes, applied at once. The same options live under <em>3C</em> and <em>3D. Colours and legend</em>; the order, visibility and transparency of the layers, under the map's layers button. The <em>Energy</em> and <em>Passes</em> layers have independent visibility, opacity and blend. Changes made in the panel (palette, range, gamma, mean filter and blend) stay pending until you press <em>Apply</em> — it avoids redrawing on every keystroke for large terrains. The <em>eye</em>, in the corner of the map, hides every control and leaves only the map; tap it again to bring everything back." },
  "help.h.bundle":       { pt: "Salvar / restaurar", en: "Save / reload" },
  "help.p.bundle":       { pt: "<em>Baixar pacote (.zip)</em> empacota um <code>metadata.jsonld</code> com todos os parâmetros, mais GeoTIFFs georeferenciados (energy.tif, passes.tif, network.tif, impassable.tif) que abrem direto no QGIS. Para reproduzir: carregue o mesmo terreno, depois leia o JSON-LD ou ZIP. No modo “Chegando à partida”, as rotas/caminho exportados (routes.geojson, path.geojson) têm coordenadas escritas partida→chegada, mas a energia foi pontuada destino→referência — cada feição traz uma propriedade <code>direction</code> explicando isso.", en: "<em>Download bundle (.zip)</em> packs a <code>metadata.jsonld</code> with every parameter, plus georeferenced GeoTIFFs (energy.tif, passes.tif, network.tif, impassable.tif) that open directly in QGIS. To reproduce: load the same terrain, then read the JSON-LD or ZIP back. In “Arriving at the start” mode, the exported routes/path (routes.geojson, path.geojson) have coordinates written start→end, but the energy was scored destination→reference — each feature carries a <code>direction</code> property spelling this out." },
  "help.p.io_group":     { pt: "O grupo <em>Arquivos: importar e exportar</em> guarda três coisas separadas do pacote acima: <em>Exportar config</em> e <em>Importar config</em> trocam um JSON só com os parâmetros e as opções (sem dados geográficos) — útil para repetir a mesma configuração em outro terreno; <em>Restaurar padrões</em> descarta esses ajustes; e, para cada dado de entrada, exportar e importar o terreno (.tif), as ruas (.gpkg), a máscara de barreira (.tif) e as pontes (.gpkg) — o mesmo formato usado para carregar cada um em 1A a 1D, então o que sai daqui volta direto para lá.", en: "The <em>Files: import and export</em> group holds three things separate from the bundle above: <em>Export config</em> and <em>Import config</em> swap a JSON with just the parameters and options (no geographic data) — handy for repeating the same setup on another terrain; <em>Reset to defaults</em> discards those tweaks; and, for each input, export and import the terrain (.tif), streets (.gpkg), barrier mask (.tif) and bridges (.gpkg) — the same format used to load each one in 1A to 1D, so what comes out here goes straight back in there." },
  "help.h.cost":         { pt: "Modelo de custo assimétrico", en: "Asymmetric cost model" },
  "help.p.cost":         { pt: "Cada movimento entre células adjacentes (4 cardeais + 4 diagonais) custa em kJ, pelo modelo v2: os parâmetros físicos (massa total <em>m</em>, <em>Crr</em>, <em>CdA</em>, <em>ρ</em>, eficiência <em>k_eff</em>, potência de cruzeiro no plano, limiar de subida, suavização) são reduzidos uma vez ao pacote <code>{a_rol, a_aero, β, limiar, α/β, ε_offset}</code> (kJ/m e kJ). Com <code>Δh = h_v − h_u</code> e <code>d</code> a distância no chão:", en: 'Each move between adjacent cells (4 cardinal + 4 diagonal) costs kJ, per the v2 model: the physical parameters (total mass <em>m</em>, <em>Crr</em>, <em>CdA</em>, <em>ρ</em>, efficiency <em>k_eff</em>, cruise power on the flat, climb threshold, smoothing) are folded once into the bundle <code>{a_roll, a_aero, β, threshold, α/β, ε_offset}</code> (kJ/m and kJ). With <code>Δh = h_v − h_u</code> and <code>d</code> the ground distance:' },
  "help.formula":        { pt: "subida (Δh ≥ 0):  a_rol·d + (a_aero·d se rampa < limiar) + β·Δh\ndescida (Δh < 0): max(0, a_rol·d + a_aero·d − ε·β·|Δh|)\nε = clamp₀₁(min(1, (α/β)·d/|Δh|) − 0.13)",
                           en: "uphill (Δh ≥ 0):   a_roll·d + (a_aero·d if grade < threshold) + β·Δh\ndownhill (Δh < 0): max(0, a_roll·d + a_aero·d − ε·β·|Δh|)\nε = clamp₀₁(min(1, (α/β)·d/|Δh|) − 0.13)" },
  "help.p.cost_extra":   { pt: "Nos padrões (75 kg, Crr 0.008, CdA 0.45, ρ 1.1, k_eff 0.97, 80 W no plano), <code>β = m·g/k_eff ≈ 0.76 kJ/m</code> de subida — com <code>g = 9,7864 m/s²</code>, a gravidade <em>local</em> de São Paulo (gravimetria absoluta do IAG-USP), não os 9,81 de livro-texto; o arrasto (<code>a_aero</code>) só é cobrado abaixo do <em>limiar de subida</em> (2%) — subindo forte a velocidade cai e o arrasto some. Na descida a recuperação <code>ε</code> depende da rampa: descidas suaves devolvem quase todo o custo de resistência, descidas íngremes não devolvem nada (nunca abaixo de zero).", en: 'At the defaults (75 kg, Crr 0.008, CdA 0.45, ρ 1.1, k_eff 0.97, 80 W on the flat), <code>β = m·g/k_eff ≈ 0.76 kJ/m</code> of climb — with <code>g = 9.7864 m/s²</code>, São Paulo\'s <em>local</em> gravity (IAG-USP absolute gravimetry), not the textbook 9.81; aero (<code>a_aero</code>) is only charged below the <em>climb threshold</em> (2%) — on a steep climb speed drops and drag vanishes. Downhill the recovery <code>ε</code> depends on grade: gentle descents refund most of the resistance cost, steep ones refund nothing (never below zero).' },
  "help.p.cost_resolution": { pt: "O modelo v2 funciona melhor sobre relevo <em>tratado</em>. Em MDTs crus a energia lida sai conservadoramente ALTA e rotas com muita descida acabam relativamente mais penalizadas, porque a recuperação <code>ε</code> é calculada por rampa local e o ruído do relevo fabrica micro-descidas íngremes que a política grade-local se recusa a creditar. Desde a v64 o app aplica, ao carregar <em>qualquer</em> terreno (fino ou grosso, FABDEM incluso), uma <em>suavização</em> gaussiana estática (σ = 30 m, controlável em 1A) — a prática recomendada validada no journal do bicycling-energy-model (Entry 74: nos mapas σ30-tratados o ε grade-local vence toda célula do contraste de políticas; era σ = 10 m só em MDTs finos desde a v55/Entry 20). A precisão fina vem de <em>calibrar os parâmetros</em> (CdA, Crr, k_s) nos seus próprios percursos: com calibração, o erro validado fica abaixo de ±5% com viés < ±2% (procedimento no journal).", en: "The v2 model behaves best on <em>treated</em> terrain. On raw DTMs energies read conservatively HIGH, and descent-heavy routes end up relatively over-charged, because the <code>ε</code> recovery is computed per local grade and terrain noise manufactures steep micro-descents the grade-local policy refuses to credit. Since v64 the app applies, when loading <em>any</em> terrain (fine or coarse, FABDEM included), a static Gaussian <em>smoothing</em> (σ = 30 m, controllable in 1A) — the recommended practice validated in the bicycling-energy-model journal (Entry 74: on σ30-treated maps the grade-local ε wins every cell of the policy contest; it was σ = 10 m on fine DTMs only since v55/Entry 20). Fine accuracy comes from <em>calibrating the parameters</em> (CdA, Crr, k_s) on your own rides: calibrated, the validated error is under ±5% with bias < ±2% (procedure in the journal)." },
  "param.dem_smooth":    { pt: "Suavização do terreno", en: "Terrain smoothing" },
  "demsmooth.auto":      { pt: "auto (σ = 30 m em todas as fontes)", en: "auto (σ = 30 m on all sources)" },
  "demsmooth.off":       { pt: "desligada", en: "off" },
  "status.dem_smoothing": { pt: "Suavizando o terreno (σ = {0} m)…", en: "Smoothing the terrain (σ = {0} m)…" },
  "dem.crop":            { pt: "Recortar o terreno na área visível do mapa", en: "Crop the terrain to the visible map area" },
  "dem.crop_label":      { pt: "{0} · recorte {1}×{2}", en: "{0} · crop {1}×{2}" },
  "status.crop_need_geo": { pt: "O recorte só funciona em terrenos em latitude/longitude — este usa outro sistema de coordenadas.", en: "Cropping only works on terrains in latitude/longitude — this one uses another coordinate system." },
  "status.crop_no_overlap": { pt: "A área visível do mapa não encosta no terreno.", en: "The visible map area doesn't touch the terrain." },
  "status.crop_noop":    { pt: "A área visível cobre o terreno inteiro — nada a recortar.", en: "The visible area covers the whole terrain — nothing to crop." },
  "status.crop_too_small": { pt: "Recorte pequeno demais (mínimo 2×2 células) — aproxime menos.", en: "Crop too small (minimum 2×2 cells) — zoom out a little." },
  "dem.downsample":      { pt: "Reduzir resolução", en: "Downsample" },
  "dem.downsample_label": { pt: "{0} · média {1}× {2}×{3}", en: "{0} · {1}× avg {2}×{3}" },
  "aria.downsample_factor": { pt: "Fator de redução de resolução", en: "Downsample factor" },
  "status.downsampling": { pt: "Reduzindo resolução (média {0}×)…", en: "Downsampling ({0}× block average)…" },
  "status.downsample_too_small": { pt: "Resultado pequeno demais ({0}×{1} células) — use um fator menor.", en: "Result too small ({0}×{1} cells) — use a smaller factor." },
  "help.h.field":        { pt: "Campo de energia", en: "Energy field" },
  "help.p.field":        { pt: "Dijkstra sobre todas as células passáveis a partir do ponto-fonte (ou para o ponto-destino, com arestas reversas) dá o custo mínimo de chegar a cada célula. É isso que a camada <em>Energia</em> renderiza.", en: 'Dijkstra over all passable cells starting from the source (or terminating at the destination, with reversed edges) gives the minimum cost to reach each cell. That\'s what the <em>Energy</em> layer renders.' },
  "help.h.modes":        { pt: "Modos", en: "Modes" },
  "help.p.modes":        { pt: "<em>Saindo da fonte</em>: campo direto a partir de <code>src</code>. <em>Vindo até a fonte</em>: campo reverso para <code>dst</code> — útil em terreno assimétrico (subir é mais caro que descer). <em>Ida e volta</em>: soma ida + volta, custo total de \"ir e voltar\" passando por cada célula.", en: '<em>From source</em>: forward field from <code>src</code>. <em>To source point</em>: reverse field arriving at <code>dst</code> — useful on asymmetric terrain (climbing costs more than descending). <em>Round trip</em>: forward + reverse summed, the total cost of going there and back through each cell.' },
  "help.h.passes":       { pt: "Contagem de passagens", en: "Passes count" },
  "help.p.passes":       { pt: "Para cada célula <code>c</code>, quantos caminhos ótimos passam por <code>c</code> — o tamanho da subárvore enraizada em <code>c</code> na árvore de caminhos mínimos. Destaca corredores naturais (\"autoestradas\") da paisagem energética. Em empates exatos de custo, qual dos caminhos empatados é creditado é um artefato da ordem de busca — a densidade e o servidor de cálculo desempatam de forma idêntica, mas os modos de ponto único podem escolher diferente; em terreno plano e simétrico, corredores podem mudar entre execuções/motores sem que isso signifique nada sobre a topografia.", en: "For each cell <code>c</code>, how many optimal paths pass through it — the size of the subtree rooted at <code>c</code> in the shortest-path tree. Highlights the natural corridors (\"highways\") of the energy landscape. On exactly-tied optimal costs, which of the tied paths gets credited is a search-order artefact — density and the compute server break ties identically, but the single-point modes may pick differently; on flat, symmetric terrain corridors can shift between runs/engines without meaning anything about the topography." },
  "help.h.topn":         { pt: "Top-N rotas", en: "Top-N routes" },
  "help.p.topn":         { pt: "A* com penalização iterativa: encontra a rota ótima, multiplica o componente de custo por distância (<code>a_rol·d + a_aero·d</code>) das células reusadas por uma penalidade, repete N vezes. Modos de repulsão: <em>por célula</em> (penaliza só células reusadas, bordas duras), <em>linear</em> (1/(d+1), suave e ampla), <em>quadrática</em> (1/(d²+1), suave e local).", en: 'A* with iterative penalisation: find the optimal route, multiply the distance-cost component (<code>a_roll·d + a_aero·d</code>) of its cells by a penalty, repeat N times. Repulsion modes: <em>per-cell</em> (only re-used cells get penalised, sharp), <em>linear</em> (1/(d+1), soft and wide), <em>square</em> (1/(d²+1), soft and local).' },
  "help.h.density":      { pt: "Densidade a partir de vários pontos de referência", en: "Density from several reference points" },
  "help.h.maxseg":       { pt: "Trecho que mais gente usaria (segmento de densidade máxima)", en: "The stretch most people would ride (max-density segment)" },
  "help.p.maxseg":       { pt: "Análise pós-cálculo (3C.c): encontra um caminho contínuo <em>simples</em> (sem repassar células) de ~L km que maximiza a soma de densidade (<code>∑ densidade·metro</code>) sobre o campo de passagens/densidade já calculado. É o problema de <em>orienteering</em> (NP-difícil), então a busca é heurística: partidas múltiplas em células de alta densidade bem espaçadas, crescimento auto-evitante pelas duas pontas, lookahead guloso por candidato e penalizações de forma com knobs no painel — suavidade de curvas (sem ela o objetivo bruto premia serpentear dentro de corredores largos) e retidão/anti-ida-e-volta (referência na outra ponta + âncora local + halo de proximidade, que impede sair e voltar pela pista vizinha; a retidão ρ = corda/comprimento = 1 − variância circular dos rumos aparece no resultado). As penalizações guiam só a busca — a soma exibida é sempre a integral bruta da própria linha desenhada — sem garantia de ótimo global, mas com o caminho sempre simples por construção (uma DP exata sobre <em>passeios</em> foi testada e descartada: ela degenerava em vaivém sobre o trecho mais quente). A busca roda sobre a média de blocos de pixels (<em>célula da busca</em>): em branco, o bloco é o menor que cabe num teto fixo de células (a própria resolução do terreno em mapas pequenos); um valor maior suaviza o campo antes de traçar a linha — pistas paralelas e ruído de um pixel viram um corredor só. <em>Esforço da busca</em> multiplica as partidas; as extras se somam às do padrão, então mais esforço nunca piora o resultado pelo critério da própria busca. Cada linha traz um <em>piso comprovado</em> — \"garante ≥ X% do máximo possível\": a soma da linha dividida por um teto que nenhuma linha contínua desse comprimento ultrapassa (o que ela colheria se pudesse cobrir as células mais quentes de uma mesma vizinhança, mesmo cortada em pedaços). É garantia, não estimativa: justo em campos de corredores, folgado em campos de manchas espalhadas que nenhuma linha contínua consegue unir; e os expoentes de forma o reduzem de propósito (trocam densidade por retidão). Com <em>quantos trechos</em> &gt; 1, os próximos trechos são buscados com a densidade zerada num tubo de ±2 células ao redor dos anteriores — não-sobrepostos por construção (cruzamentos perpendiculares continuam possíveis; as células seguem transitáveis, só não rendem nada). <em>Espaçamento entre os trechos</em> &gt; 0 acrescenta diversidade geográfica: a busca dos trechos seguintes pesa a densidade pela distância ao trecho já encontrado mais próximo ÷ o espaçamento (até 1), então eles se espalham pelo mapa em vez de se amontoar no trecho mais quente — um peso, não uma zona proibida, e só na busca. <em>Começando ou terminando em</em>: com um ponto fixo marcado no mapa, todo trecho é um caminho simples que <em>começa</em> naquele ponto (sair dele e chegar nele dão a mesma linha — a densidade não tem sentido de percurso). A busca cresce por uma ponta só e, como um avanço guloso a partir de um lugar frio não enxerga um corredor distante, testa também os ramos de uma árvore de caminhos mínimos que privilegia as células quentes: vai até o corredor pelo caminho mais curto e segue por ele. O piso troca de teto: passa a ser o máximo que uma linha saindo daquele ponto poderia colher — uma célula a distância D do ponto só entra depois de D metros de linha —, mais justo que o teto geral. Com vários trechos, todos saem do ponto, cada um por um caminho. Um ponto sobre água, barreira ou sem dado é levado ao lugar livre mais próximo (o resultado avisa); o ponto não entra em pacotes nem em links compartilhados, e some quando o terreno muda. <em>E terminando em</em>: com o ponto de partida marcado, o trecho pode ter também o fim fixo — <em>no mesmo ponto</em> (um circuito: sai e volta por ele sem repassar nenhuma célula) ou <em>noutro ponto do mapa</em> (o losango invertido; arraste para ajustar). A busca cresce duas pernas, uma de cada ponto (no circuito, as duas saem do mesmo), sempre guardando comprimento para a volta, e as une pelo caminho mais curto que evita o que já foi usado e prefere células quentes; os melhores candidatos são refeitos com uniões de pesos diferentes e polidos por trocas locais (desvios e atalhos) que respeitam o comprimento. O piso passa a valer para linhas entre os dois pontos: uma célula só conta se cabe na ida e na volta dentro do comprimento — folgado em circuitos, que não podem voltar pelo corredor por onde saíram. O fim acompanha o ponto de partida: não entra em pacotes nem em links e some junto com ele. Pontos mais distantes entre si que o comprimento pedido, ou um circuito sem espaço para a volta (um corredor de uma célula só), dão um aviso em vez de uma linha. Camada de exibição/análise apenas: nunca recalcula o campo, só desenha em terrenos geográficos (como as demais rotas), e as linhas somem quando o resultado que as originou é invalidado.", en: "Post-compute analysis (3C.c): finds a continuous <em>simple</em> path (no cell revisited) of ~L km that maximises the density sum (<code>∑ density·metre</code>) over the already-computed passes/density field. This is the <em>orienteering</em> problem (NP-hard), so the search is heuristic: multiple starts at well-separated high-density cells, two-ended self-avoiding growth, a greedy lookahead per candidate, and shape penalties with panel knobs — turn smoothness (without it the raw objective rewards snaking inside wide corridors) and straightness/anti-round-trip (other-end reference + local trailing anchor + a proximity halo that stops going out one lane and back the next; straightness ρ = chord/length = 1 − circular variance of the headings, shown in the result). The penalties steer the search only — the displayed sum is always the drawn line's own raw integral — no global-optimum guarantee, but the path is always simple by construction (an exact DP over <em>walks</em> was tried and dropped: it degenerated into shuttling over the single hottest stretch). The search runs on the mean of pixel blocks (the <em>search cell</em>): left blank, the block is the smallest that fits a fixed cell cap (the terrain's own resolution on small maps); a larger value smooths the field before the line is laid — parallel lanes and one-pixel noise merge into one corridor. <em>Search effort</em> multiplies the starts; the extra ones are added to the default ones, so more effort never worsens the result by the search's own criterion. Each line carries a <em>proven floor</em> — \"guaranteed ≥ X% of the best possible\": the line's sum divided by a ceiling no continuous line of that length can exceed (what it would collect if it could cover the hottest cells of one neighbourhood, even cut into pieces). It is a guarantee, not an estimate: tight on corridor fields, loose on fields of scattered spots no continuous line can join; and the shape exponents lower it on purpose (they trade density for straightness). With <em>how many stretches</em> &gt; 1, later stretches are searched with the density zeroed in a ±2-cell tube around the earlier ones — non-overlapping by construction (perpendicular crossings remain possible; cells stay traversable, they just yield nothing). <em>Spacing between stretches</em> &gt; 0 adds geographic diversity: the search for the following stretches weighs the density by the distance to the nearest stretch already found ÷ the spacing (capped at 1), so they spread over the map instead of piling up on the hottest stretch — a weight, not an exclusion zone, and in the search only. <em>Starting or ending at</em>: with a fixed point set on the map, every stretch is a simple path that <em>starts</em> at that point (leaving from it and arriving at it give the same line — density has no direction of travel). The search grows from one end only and, since a greedy advance from a cold spot cannot see a distant corridor, it also tries the branches of a shortest-path tree that favours hot cells: it reaches the corridor by the shortest way and follows it. The floor changes ceiling: it becomes the most a line leaving that point could collect — a cell at distance D from the point can only come in after D metres of line —, tighter than the general ceiling. With several stretches, all leave from the point, each by its own way. A point on water, a barrier or no data is moved to the nearest open ground (the result says so); the point is not saved in bundles or shared links, and goes away when the terrain changes. <em>And ending at</em>: with the starting point set, the stretch can also have a fixed end — <em>at the same point</em> (a circuit: it leaves and comes back through it without revisiting any cell) or <em>at another point on the map</em> (the inverted diamond; drag to adjust). The search grows two legs, one from each point (for a circuit, both leave from the same one), always keeping enough length to get back, and joins them by the shortest way that avoids what is already used and prefers hot cells; the best candidates are redone with joins weighted differently and polished by local swaps (detours and shortcuts) that respect the length. The floor then holds for lines between the two points: a cell counts only if it fits on the way there and back within the length — loose for circuits, which cannot come back along the corridor they went out on. The end follows the starting point: it is not saved in bundles or links and goes away with it. Points farther apart than the requested length, or a circuit with no room to come back (a corridor one cell wide), give a warning instead of a line. Display/analysis layer only: it never recomputes the field, draws only on geographic terrains (like the other routes), and the lines are cleared when the result they derive from is invalidated." },
  "help.h.pairflow":     { pt: "Viagens entre os pontos: trechos importantes e ligações que faltam (fluxo par-a-par)", en: "Trips between the points: important stretches and missing links (pair flow)" },
  "help.p.pairflow":     { pt: "A densidade comum soma as rotas de cada ponto de referência até <em>todas as células</em> alcançáveis — pesa área, não gente. A opção <em>Viagens entre os pontos (fluxo par-a-par)</em> (2B) conta só as <em>viagens entre pontos de referência</em> que cabem num limite de energia e soma a rota ótima de cada uma; como a amostragem do censo dá a cada ponto a mesma população, o campo lê-se como “que fração das viagens que as pessoas conseguem fazer passa aqui”. Em 3C, em “O que mostrar”, escolha <em>viagens dentro do limite de energia</em> e use a busca de trechos (3C.c) para achar os trechos mais carregados. Uso alto é um <em>teto</em> da importância: retirar um trecho só prejudica quem passa por ele, mas uma rua paralela pode absorver o tráfego. Para confirmar, desenhe uma barreira sobre o trecho (1C), recalcule e compare as frases de “Quem alcança quem” (3B) — a queda no alcance é a importância.", en: "The usual density sums each reference point's routes to <em>every reachable cell</em> — it weighs area, not people. The <em>Trips between the points (pair flow)</em> option (2B) counts only the <em>trips between reference points</em> that fit an energy limit and sums each one's optimal route; since census sampling gives every point the same population, the field reads as “what share of the trips people can make passes here”. In 3C, under “What to show”, pick <em>trips within the energy limit</em> and use the stretch search (3C.c) to find the most loaded stretches. High use is a <em>ceiling</em> on importance: removing a stretch only hurts those who ride it, but a parallel street may absorb the traffic. To confirm, draw a barrier over the stretch (1C), re-run and compare the sentences under “Who can reach whom” (3B) — the drop in reach is the importance." },
  "help.p.pairflow_latent": { pt: "Com <em>Comparar terreno, todas vias, e vias cicláveis</em>, o cálculo roda também no terreno livre e o grupo 3B passa a mostrar o que o relevo sozinho permitiria: as mesmas frases sem as ruas, quanto desse alcance as ruas entregam, e quantas viagens só o terreno permite — o teto do que qualquer ligação nova pode acrescentar. A opção <em>viagens dentro do limite de energia — pelo terreno livre</em> é a mesma contagem da opção de importância, feita sem as ruas: todas as viagens que o limite de energia permite pelo relevo, sobre suas rotas de terreno — os corredores que o próprio terreno carregaria, para comparar com os que as ruas carregam. A opção <em>demanda latente</em> desenha só as viagens que faltam (cabem em limite de energia ÷ folga pelo terreno e não cabem no limite de energia pelas ruas) sobre suas rotas de terreno: os feixes mostram onde falta ligação, e a busca de trechos acha o corredor que serviria mais viagens. O terreno livre é um limite físico, não um projeto — atravessa quadras e terrenos privados; a <em>folga</em> desconta isso. Com a máscara de água ligada, rios são intransponíveis também no terreno: para ver a demanda por uma travessia, calcule sem a máscara ou desenhe a ponte (1D) e meça o ganho nas frases de 3B.", en: "With <em>Compare terrain, all streets and cycling streets</em>, the run also computes on free terrain and group 3B shows what the relief alone would allow: the same sentences without the streets, how much of that reach the streets deliver, and how many trips only the terrain allows — the ceiling on what any new link can add. The <em>trips within the energy limit — over free terrain</em> option is the importance option's own count made without the streets: every trip the energy limit allows over the relief, along its terrain route — the corridors the terrain itself would load, to set against the ones the streets load. The <em>latent demand</em> option draws only the missing trips (they fit energy limit ÷ slack over the terrain and do not fit the energy limit along the streets) along their terrain routes: the bundles show where a link is missing, and the stretch search finds the corridor that would serve the most trips. Free terrain is a physical bound, not a design — it crosses blocks and private land; the <em>slack</em> discounts for that. With the water mask on, rivers are impassable on the terrain too: to see the demand for a crossing, run without the mask, or draw the bridge (1D) and measure the gain in the 3B sentences." },
  "help.p.density":      { pt: "Para K pontos de referência: para cada um, computa as passagens, normaliza por <code>H·W</code>, soma; depois divide por <code>H·W</code> de novo. O resultado destaca corredores comuns entre múltiplas origens — útil para mapear \"onde a topografia força a passagem\". A camada de energia neste modo é a média por célula sobre as referências que conseguem alcançá-la. Perto da fronteira do limite de energia (quando houver) ou da borda do terreno, o alcance de cada referência é cortado e as passagens ficam sistematicamente mais baixas ali; quando o limite de energia (ou a borda) satura a maioria das referências, a densidade tende à uniformidade e as diferenças se achatam.", en: "For K reference points: for each one, compute passes, normalise by <code>H·W</code>, sum; then divide by <code>H·W</code> again. The output highlights corridors common across multiple sources — useful for mapping \"where topography forces traffic to converge\". The energy layer in this mode is the per-cell mean across the references that can reach it. Near the energy limit frontier (when set) or the terrain border, each reference's reach is clipped and passes are systematically lower there; when the energy limit (or the border) saturates most references, density flattens toward uniform and differences wash out." },
  "help.p.reach":        { pt: "<strong>Alcance.</strong> A camada <em>Alcance (% dos pontos)</em>, no botão de camadas do mapa, mostra em cada lugar a parcela dos pontos de referência que chegam até ele dentro do limite de energia — de 0% (nenhum) a 100% (todos). As cores vão da menor à maior porcentagem que aparece no mapa, e a legenda diz quais são. Para comparar dois resultados com as mesmas cores, fixe a faixa em <em>3D. Cores e legenda</em> (por exemplo, <em>alcance mín.</em> 0 e <em>alcance máx.</em> 100); se algo passa de uma ponta fixada, fica com a cor dela, e a legenda diz ≤ ou ≥. Os campos só aparecem com a camada ligada. É a mesma contagem que divide a energia média; nada é recalculado ao ligar a camada. Sem limite de energia, todo lugar ligado aos pontos lê 100%. Depois de uma comparação (1B), o seletor de cenário troca também esta camada: por todas as vias, pelas vias cicláveis, pelo terreno livre, ou os pontos que só chegam por um deles. Nas ruas o valor é sempre o do cálculo; fora delas, com a interpolação ligada (1B), é uma estimativa a partir das ruas em volta, como a energia (a legenda mostra ≈ ao passar por ali), e com ela desligada fica 0%. A camada existe quando a densidade é calculada neste aparelho; um cálculo feito no servidor, ou seguindo o grafo das ruas, não traz essa contagem. No pacote (.zip) ela vai como <code>reach.tif</code>, em porcentagem, e a versão interpolada, como <code>reach_interpolated.tif</code>.", en: "<strong>Reach.</strong> The <em>Reach (% of points)</em> layer, under the map's layers button, shows at each place the share of the reference points that can get there within the energy limit — from 0% (none) to 100% (all). The colours go from the smallest to the largest percentage on the map, and the key says which they are. To compare two results in the same colours, fix the range in <em>3D. Colours and legend</em> (for example, <em>reach min</em> 0 and <em>reach max</em> 100); anything beyond a fixed end takes its colour, and the key reads ≤ or ≥. The fields show only while the layer is on. It is the same count that divides the mean energy; nothing is recomputed when the layer is switched on. With no energy limit, every connected place reads 100%. After a comparison (1B), the scenario picker switches this layer too: along all the streets, along the cycling streets, over free terrain, or the points that arrive only by one of them. On the streets the value is always the run's own; off them, with the interpolation on (1B), it is an estimate from the streets around, like the energy (the key shows ≈ there), and with it off it stays 0%. The layer exists when the density is computed on this device; a run done on the server, or following the street graph, carries no such count. In the bundle (.zip) it travels as <code>reach.tif</code>, in percent, and the interpolated version as <code>reach_interpolated.tif</code>." },
  "help.h.network":      { pt: "Calcular só pelas ruas (arquivo .gpkg ou OpenStreetMap)", en: "Computing along the streets only (.gpkg file or OpenStreetMap)" },
  "help.p.network":      { pt: "Quando um arquivo de linhas vetoriais é carregado, toda a análise fica restrita às células tocadas por essas linhas — Dijkstra ignora qualquer célula fora da rede, e cliques no mapa \"agarram\" para a célula de rede mais próxima dentro do raio de snap configurado. A opção <em>Deixar de fora vias expressas e avenidas principais sem cicloinfra</em> tira as vias motorway, trunk e primary do OpenStreetMap, com os seus acessos, a não ser que tenham ciclovia, ciclofaixa, faixa compartilhada ou <code>bicycle=designated</code>. O terreno livre não muda. O exemplo \"Viário RMSampa\" é dado © OpenStreetMap, licença ODbL.", en: 'When a vector-line file is loaded, the analysis is constrained to cells touched by those lines — Dijkstra ignores any cell outside the network, and map clicks "snap" to the nearest network cell within the configured snap radius. The option <em>Leave out motorways and main roads without cycling infrastructure</em> drops OpenStreetMap motorway, trunk and primary roads, with their ramps, unless they have a cycle track, a cycle lane, a shared lane or <code>bicycle=designated</code>. Free terrain does not change. The "Viário RMSampa" example is data © OpenStreetMap, ODbL licence.' },
  "help.p.network_extra":{ pt: "<strong>Largura da linha</strong> (em células) controla a espessura do carimbo durante a rasterização. <strong>Raio de snap</strong> é a distância máxima (em células) que o clique procura uma célula de rede antes de desistir. As coordenadas das linhas são reprojetadas via <code>proj4js</code> para o CRS do terreno antes da rasterização.", en: "<strong>Line width</strong> (in cells) controls the stamp thickness during rasterisation. <strong>Snap radius</strong> is the maximum distance (in cells) a click searches for a network cell before giving up. Line coordinates are reprojected via <code>proj4js</code> to the terrain CRS before rasterising." },
  "help.h.graph":        { pt: "Seguir o traçado exato das ruas (grafo)", en: "Following the exact street lines (graph)" },
  "help.p.graph":        { pt: "Com <em>Seguir o traçado exato das ruas (grafo)</em> (1B) ligado, o cálculo troca de motor: em vez do raster 8-conectado, roda sobre o grafo das próprias linhas vetoriais — nós nos vértices e nas junções, arestas custadas pelo mesmo modelo assimétrico ao longo de cada segmento. “Calcular só pelas ruas” fica sempre ligado e travado (o cálculo já é só pelas ruas); a comparação com o terreno livre continua disponível (ainda sem separar as vias cicláveis). <strong>Junções</strong> controla como cruzamentos viram nós: <em>nos cruzamentos</em> também conecta interseções geométricas calculadas (viadutos coplanares se conectam, cruzamentos em nível diferente não); <em>extremos comuns</em> só conecta onde as linhas já compartilham um vértice coincidente. Pontes e túneis das próprias ruas (vindos do OpenStreetMap) são achatados a um tabuleiro reto entre seus apoios — mesmos dados do 1D, mas sem aresta-portal. O snap de clique no grafo usa um raio fixo de 15 m, independente do raio para levar o ponto até a rua (em células) do 1B, que só vale no modo raster.", en: "With <em>Follow the exact street lines (graph)</em> (1B) on, the compute switches engines: instead of the 8-connected raster, it runs over the graph of the vector lines themselves — nodes at vertices and junctions, edges costed by the same asymmetric model along each segment. “Compute along the streets only” is forced on and locked (the run is already streets-only); the comparison with free terrain is still available (without telling the cycling streets apart yet). <strong>Junctions</strong> controls how crossings become nodes: <em>at crossings</em> also connects computed geometric intersections (co-planar overpasses connect, different-level crossings don't); <em>shared endpoints</em> only connects where lines already share a coincident vertex. The streets' own bridges/tunnels (from OpenStreetMap) are flattened to a straight deck between their abutments — same 1D data, but no portal edge. Click-snapping on the graph uses a fixed 15 m radius, independent of 1B's radius for moving a point onto a street (in cells), which only applies to the raster mode." },
  "help.h.interp":       { pt: "Interpolação fora das ruas", en: "Interpolation off the streets" },
  "help.p.interp":       { pt: "Visualização opcional: preenche células fora da rede com a média dos valores da rede em redor, usando o mesmo algoritmo do GDAL <code>fillnodata</code>. Para cada célula vazia, busca em 8 direções até achar uma célula de rede dentro de <strong>distância máx</strong> (em células); calcula a média ponderada por <code>1/d²</code> dos acertos. Em seguida, aplica <strong>suavizações</strong> passes de média 3×3 sobre o preenchimento — preservando os valores originais da rede.", en: 'Optional visualisation: fills off-network cells with a weighted mean of nearby on-network values, using the same algorithm as GDAL <code>fillnodata</code>. For each empty cell, scan 8 directions for a network cell within <strong>max distance</strong> (cells); compute a <code>1/d²</code>-weighted mean of the hits. Then apply <strong>smoothing iters</strong> 3×3 mean passes over the fill, preserving the original network values.' },
  "help.p.interp_only":  { pt: "Apenas para visualização; a análise (Dijkstra, top-N, densidade) continua estritamente sobre a rede.", en: 'For visualisation only; the analysis (Dijkstra, top-N, density) stays strictly on the network.' },
  "help.h.phone":        { pt: "No celular e no tablet", en: "On a phone or tablet" },
  "help.p.phone":        { pt: "No iPhone e no iPad, abra o menu <strong>Compartilhar</strong> do Safari e escolha <strong>Adicionar à Tela de Início</strong>: o Simujaules passa a abrir em tela cheia, como um aplicativo. O painel de baixo sobe e desce com um deslize na alça. Durante um cálculo a tela fica acesa, porque o aparelho bloqueado interrompe a conta. Se um terreno grande fechar a página, reduza a resolução em 1A.", en: "On an iPhone or iPad, open Safari's <strong>Share</strong> menu and choose <strong>Add to Home Screen</strong>: Simujaules then opens full screen, like an app. The bottom panel goes up and down with a swipe on its handle. The screen stays on during a computation, because a locked device stops it. If a large terrain makes the page reload, lower the resolution in 1A." },
  "help.h.usage":        { pt: "Contagem de uso", en: "Usage counting" },
  "help.p.usage":        { pt: "O Simujaules soma quanto tempo cada parte é usada (navegar, ajuda, preparar, calcular, resultado, visualização), em <a href=\"https://atencao.pedalhidrografi.co/?site=SIMUJAULES\" target=\"_blank\" rel=\"noopener\">totais por dia</a>. Não vai junto quem usou, nem o terreno, os pontos ou o resultado.", en: "Simujaules adds up how long each part is used (browsing, help, setting up, computing, result, display) as <a href=\"https://atencao.pedalhidrografi.co/?site=SIMUJAULES\" target=\"_blank\" rel=\"noopener\">daily totals</a>. Who used it, the terrain, the points and the result are never sent." },
  "help.usage.switch":   { pt: "Contar meu uso neste aparelho", en: "Count my use on this device" },
  // ---- Public credits (app/credits.js). The widget's own texts (the alert
  // bar, the badge, the recharge dialog — lib/creditos.js) are Portuguese only.
  "credits.empty":       { pt: "Créditos da <a href='https://abiru.to/landia' target='_blank' rel='noopener'>Abirutolândia</a> esgotados: volta quando alguém recarregar.", en: "<a href='https://abiru.to/landia' target='_blank' rel='noopener'>Abirutolândia</a>'s credits have run out: this comes back when someone recharges." },
  "credits.recharge":    { pt: "Recarregar com Pix", en: "Recharge with Pix" },
  "credits.run_here":    { pt: "Para calcular agora, escolha “Neste aparelho” em 2C.", en: "To compute now, choose “On this device” in 2C." },
  "help.h.credits":      { pt: "Créditos públicos", en: "Public credits" },
  "help.p.credits":      { pt: "Quatro buscas leem dados guardados na nuvem — <em>Usar o relevo desta parte do mapa</em> (1A), <em>Buscar as ruas deste terreno</em> (1B), <em>Buscar rios, lagos e mar desta área</em> (1C) e <em>Buscar pontes e túneis desta área</em> (1D) — e o cálculo <em>Na nuvem do coletivo</em> (2C) liga uma máquina alugada. Isso custa dinheiro, pago por uma caixa comum: os créditos públicos da <a href='https://abiru.to/landia' target='_blank' rel='noopener'>Abirutolândia</a>. Quem pode recarrega com Pix, todo mundo usa, ninguém tem saldo próprio. O Simujaules lê o saldo em <code>atencao.pedalhidrografi.co</code> e mostra quanto resta (🪙, embaixo de <em>Calcular</em>); com o saldo baixo aparece um aviso. Com o saldo esgotado, só essas quatro buscas, o exemplo de Ariquemes e os fluxos padrão (que leem o mesmo relevo) e o cálculo na nuvem ficam desligados até alguém recarregar: calcular neste aparelho ou num servidor seu, abrir arquivos, o exemplo de São Paulo, ver e exportar resultados continuam. Se o saldo não puder ser lido, nada é desligado. Para recarregar, o formulário do Pix envia a esse mesmo endereço o valor, um nome e uma mensagem de agradecimento (opcionais; ficam públicos, ao lado do valor) e um e-mail, que é repassado ao Mercado Pago, que processa o pagamento, e não fica guardado.", en: "Four pulls read data kept in the cloud — <em>Use the relief of this part of the map</em> (1A), <em>Get the streets for this terrain</em> (1B), <em>Get rivers, lakes and sea for this area</em> (1C) and <em>Get bridges and tunnels for this area</em> (1D) — and computing <em>In the collective's cloud</em> (2C) starts a rented machine. That costs money, paid from a shared pool: <a href='https://abiru.to/landia' target='_blank' rel='noopener'>Abirutolândia</a>'s public credits. Whoever can recharges it with Pix, everyone uses it, nobody has a balance of their own. Simujaules reads the balance from <code>atencao.pedalhidrografi.co</code> and shows what is left (🪙, under <em>Compute</em>); a notice appears when it runs low. With the balance at zero, only those four pulls, the Ariquemes example and the standard flows (which read the same relief) and the cloud compute are switched off until someone recharges: computing on this device or on a server of yours, opening files, the São Paulo example, viewing and exporting results keep working. If the balance cannot be read, nothing is switched off. To recharge, the Pix form (in Portuguese) sends to that same address the amount, an optional thank-you name and message (shown publicly, beside the amount) and an e-mail, which is passed on to Mercado Pago, the payment processor, and is not stored." },
  "help.h.changelog":    { pt: "Histórico de versões (changelog)", en: "Changelog" },
  "help.changelog.loading": { pt: "Carregando o histórico…", en: "Loading the changelog…" },
  "help.changelog.error":   { pt: "Não foi possível carregar o histórico. Veja o <a href='./CHANGELOG.md' target='_blank' rel='noopener'>CHANGELOG.md</a>.", en: "Could not load the changelog. See <a href='./CHANGELOG.md' target='_blank' rel='noopener'>CHANGELOG.md</a>." },
  "help.changelog.full":    { pt: "<a href='./CHANGELOG.md' target='_blank' rel='noopener'>Changelog técnico completo</a>", en: "<a href='./CHANGELOG.md' target='_blank' rel='noopener'>Full technical changelog</a>" },
  "help.h.impl":         { pt: "Implementação", en: "Implementation" },
  "help.p.impl":         { pt: "JS puro, em Web Worker: Dijkstra 8-conectada com heap binária sobre arrays tipados (<code>Float64Array</code> de prioridades + <code>Int32Array</code> de payloads). Tudo o que precisa de Δh assimétrico, passes count, top-N e densidade roda no mesmo motor.", en: 'Pure JS in a Web Worker: 8-connected Dijkstra on a binary heap over typed arrays (<code>Float64Array</code> for priorities + <code>Int32Array</code> for payloads). Everything — asymmetric Δh, passes count, top-N, density — runs on the same engine.' },
  "help.h.attribution":  { pt: "Atribuições", en: "Attributions" },
  "help.p.attribution":  { pt: "Mapa com <a href='https://leafletjs.com' target='_blank' rel='noopener'>Leaflet</a> e <a href='https://github.com/geoman-io/leaflet-geoman' target='_blank' rel='noopener'>Leaflet-Geoman</a>. Camadas base: © <a href='https://www.openstreetmap.org/copyright' target='_blank' rel='noopener'>OpenStreetMap</a> contribuidores, © <a href='https://carto.com/attributions' target='_blank' rel='noopener'>CARTO</a>, © Esri — Maxar, Earthstar Geographics. Hidrografia soterrada (rmsampa-v2): <a href='https://pedalhidrografi.co' target='_blank' rel='noopener'>pedalhidrografi.co</a>. População: Censo 2022 (IBGE) no Brasil; no resto do mundo, © <a href='https://data.humdata.org/dataset/kontur-population-dataset' target='_blank' rel='noopener'>Kontur</a> (<a href='https://creativecommons.org/licenses/by/4.0/' target='_blank' rel='noopener'>CC BY 4.0</a>).", en: "Map with <a href='https://leafletjs.com' target='_blank' rel='noopener'>Leaflet</a> and <a href='https://github.com/geoman-io/leaflet-geoman' target='_blank' rel='noopener'>Leaflet-Geoman</a>. Base layers: © <a href='https://www.openstreetmap.org/copyright' target='_blank' rel='noopener'>OpenStreetMap</a> contributors, © <a href='https://carto.com/attributions' target='_blank' rel='noopener'>CARTO</a>, © Esri — Maxar, Earthstar Geographics. Buried hydrography (rmsampa-v2): <a href='https://pedalhidrografi.co' target='_blank' rel='noopener'>pedalhidrografi.co</a>. Population: 2022 census (IBGE) in Brazil; in the rest of the world, © <a href='https://data.humdata.org/dataset/kontur-population-dataset' target='_blank' rel='noopener'>Kontur</a> (<a href='https://creativecommons.org/licenses/by/4.0/' target='_blank' rel='noopener'>CC BY 4.0</a>)." },
  // ---- v92: first-run path, plain wording, readable numbers ----------
  "stats.max_e_density": { pt: "Maior custo médio: <span class=\"v\">{0}</span>", en: "Highest mean cost: <span class=\"v\">{0}</span>" },
  "stats.time_ms": { pt: "tempo de cálculo: <span class=\"v\">{0} ms</span>", en: "compute time: <span class=\"v\">{0} ms</span>" },
  "stats.scale": { pt: "escala de cores: de <span class=\"v\">{0}</span> a <span class=\"v\">{1}</span>", en: "colour scale: <span class=\"v\">{0}</span> to <span class=\"v\">{1}</span>" },
  "stats.engine": { pt: "motor: {0}", en: "engine: {0}" },
  "stats.engine_wasm": { pt: "WebAssembly neste aparelho", en: "WebAssembly on this device" },
  "stats.engine_other": { pt: "JavaScript neste aparelho, ou servidor", en: "JavaScript on this device, or a server" },
  "stats.tech": { pt: "Detalhes técnicos", en: "Technical details" },
  "result.lead_route": { pt: "da partida até a chegada", en: "from start to end" },
  "result.lead_best": { pt: "a rota mais fácil até a chegada", en: "the easiest route to the end point" },
  "result.empty_hint": { pt: "Ainda não há resultado. Marque a partida no mapa e toque em Calcular.", en: "No result yet. Set the start on the map and tap Compute." },
  "result.example_tip": { pt: "A cor é a energia média, só pelas ruas, a partir de 100 pontos sorteados onde as pessoas moram. As linhas claras são os caminhos que mais rotas fáceis compartilham.", en: "The colour is the mean energy, streets only, from 100 points drawn where people live. The bright lines are the paths most easy routes share." },
  "result.first_tip": { pt: "As linhas claras são os caminhos que mais rotas fáceis compartilham.", en: "The bright lines are the paths most easy routes share." },
  "status.done": { pt: "Pronto em {0}.", en: "Done in {0}." },
  "status.done_pick_dst": { pt: "Pronto em {0}. Toque no mapa para escolher a chegada.", en: "Done in {0}. Tap the map to choose the end point." },
  "status.done_route": { pt: "{0} até a chegada.", en: "{0} to the end point." },
  "status.dst_set_trace": { pt: "Chegada marcada. Toque em “Traçar rota até a chegada”.", en: "End point set. Tap “Trace route to the end point”." },
  "status.pt_moved_src": { pt: "Partida movida. Toque em Calcular para atualizar.", en: "Start moved. Tap Compute to update." },
  "status.pt_moved_dst": { pt: "Chegada movida. Toque em Calcular para atualizar.", en: "End point moved. Tap Compute to update." },
  "status.click_projected": { pt: "Este terreno não está em latitude/longitude, então não dá para marcar pontos no mapa. Use um GeoTIFF em EPSG:4326.", en: "This terrain is not in latitude/longitude, so points cannot be set on the map. Use a GeoTIFF in EPSG:4326." },
  "compute.need_dst": { pt: "Marque a chegada para comparar rotas", en: "Set the end point to compare routes" },
  "btn.trace_route": { pt: "Traçar rota até a chegada", en: "Trace route to the end point" },
  "marker.drag": { pt: "{0} — arraste para ajustar", en: "{0} — drag to adjust" },
  "pts.label_src": { pt: "A · Partida", en: "A · Start" },
  "pts.label_dst": { pt: "B · Chegada", en: "B · End" },
  "pts.cell": { pt: "célula do terreno: linha {0}, coluna {1}", en: "terrain cell: row {0}, column {1}" },
  "pts.hint": { pt: "Toque no mapa para marcar. Arraste A ou B para ajustar; um novo toque move o ponto mais próximo.", en: "Tap the map to set them. Drag A or B to adjust; another tap moves the nearer point." },
  "ref.tooltip": { pt: "ponto {0} · {1}", en: "point {0} · {1}" },
  "status.water_fgb_failed": { pt: "Não deu para buscar rios e lagos. Tente de novo.", en: "Could not get rivers and lakes. Try again." },
  "dem.own_file": { pt: "ou abra um arquivo de relevo seu (GeoTIFF):", en: "or open a relief file of your own (GeoTIFF):" },
  "net.src_bundle": { pt: "Ruas do pacote", en: "Streets from the bundle" },
  "net.src_osm": { pt: "Ruas do OpenStreetMap", en: "OpenStreetMap streets" },
  "net.own_file": { pt: "ou um arquivo de linhas seu (.gpkg):", en: "or a line file of your own (.gpkg):" },
  "imp.own_file": { pt: "ou uma máscara sua (GeoTIFF):", en: "or a mask of your own (GeoTIFF):" },
  "steps.aria": { pt: "Passos", en: "Steps" },
  "step.terrain": { pt: "Terreno", en: "Terrain" },
  "step.points": { pt: "Partida", en: "Start" },
  "step.points_refs": { pt: "Pontos", en: "Points" },
  "step.run": { pt: "Calcular", en: "Compute" },
  "step.done": { pt: "{0}: feito", en: "{0}: done" },
  "step.todo": { pt: "{0}: a fazer", en: "{0}: to do" },
  "sum.terrain": { pt: "{0} × {1} km", en: "{0} × {1} km" },
  "sum.loaded_on": { pt: "em uso", en: "in use" },
  "sum.loaded_off": { pt: "carregado, sem uso", en: "loaded, not in use" },
  "sum.drawn": { pt: "desenhado no mapa", en: "drawn on the map" },
  "sum.bridges": { pt: "{0} em uso", en: "{0} in use" },
  "sum.params": { pt: "{0} kg · {1} W no plano", en: "{0} kg · {1} W on the flat" },
  "sum.points_none": { pt: "toque no mapa", en: "tap the map" },
  "sum.points_a": { pt: "A marcado", en: "A set" },
  "sum.points_ab": { pt: "A e B marcados", en: "A and B set" },
  "sum.points_refs": { pt: "{0} pontos de referência", en: "{0} reference points" },
  "sum.exec_browser": { pt: "neste aparelho", en: "on this device" },
  "sum.exec_localhost": { pt: "servidor neste computador", en: "server on this computer" },
  "sum.exec_cloud": { pt: "na nuvem", en: "in the cloud" },
  "sum.scale_auto": { pt: "escala automática", en: "automatic scale" },
  "sum.scale_fixed": { pt: "escala fixa", en: "fixed scale" },
  "tip.open": { pt: "Explicar esta opção", en: "Explain this option" },
  "legend.cap_from": { pt: "kJ para ir de A até cada lugar", en: "kJ to ride from A to each place" },
  "legend.cap_to": { pt: "kJ para vir de cada lugar até A", en: "kJ to ride from each place to A" },
  "legend.cap_round": { pt: "kJ para ir de A até cada lugar e voltar", en: "kJ to ride from A to each place and back" },
  "legend.cap_density": { pt: "kJ, em média, até os pontos de referência", en: "kJ, on average, to the reference points" },
  "legend.cap_diff": { pt: "kJ de diferença: ruas menos terreno livre", en: "kJ of difference: streets minus open terrain" },
  // Reach layer (v94): the share of the run's reference points per cell.
  "legend.cap_passes": { pt: "Quanto mais forte o traço, mais rotas passam ali", en: "The stronger the line, the more routes go there" },
  "legend.cap_passes_diff": { pt: "Por onde passam as rotas de cada cenário", en: "Where each scenario's routes go" },
  "legend.cap_diff-all": { pt: "kJ a mais por todas as vias do que pelo terreno livre", en: "extra kJ along all the streets, against free terrain" },
  "legend.cap_diff-cycling": { pt: "kJ a mais pelas vias cicláveis do que pelo terreno livre", en: "extra kJ along the cycling streets, against free terrain" },
  "legend.cap_diff-streets": { pt: "kJ a mais pelas vias cicláveis do que por todas as vias", en: "extra kJ along the cycling streets, against all the streets" },
  "legend.cap_reach_diff-all": { pt: "% dos pontos de referência que só chegam pelo terreno livre, não pelas vias", en: "% of the reference points that arrive only over free terrain, not along the streets" },
  "legend.cap_reach_diff-cycling": { pt: "% dos pontos de referência que só chegam pelo terreno livre, não pelas vias cicláveis", en: "% of the reference points that arrive only over free terrain, not along the cycling streets" },
  "legend.cap_reach_diff-streets": { pt: "% dos pontos de referência que só chegam pelas vias principais sem cicloinfra", en: "% of the reference points that arrive only along main roads without cycling infrastructure" },
  "legend.mix_two": { pt: "os dois juntos", en: "both together" },
  "legend.mix_three": { pt: "os três juntos", en: "all three together" },
  "legend.mix_streets": { pt: "as duas vias", en: "both streets" },
  "legend.mix_all_terrain": { pt: "terreno e todas", en: "terrain and all" },
  "legend.mix_cycling_terrain": { pt: "terreno e cicláveis", en: "terrain and cycling" },
  "legend.cap_reach_from": { pt: "% dos pontos de referência que chegam a cada lugar", en: "% of the reference points that can reach each place" },
  "legend.cap_reach_to": { pt: "% dos pontos de referência alcançados de cada lugar", en: "% of the reference points reachable from each place" },
  "legend.cap_reach_round": { pt: "% dos pontos de referência que vão a cada lugar e voltam", en: "% of the reference points that can reach each place and get back" },
  "legend.cap_reach_diff": { pt: "% dos pontos de referência que só chegam pelo terreno livre", en: "% of the reference points that arrive only over free terrain" },
  "legend.read_reach": { pt: "{0} · {1} de {2} pontos", en: "{0} · {1} of {2} points" },
  "legend.read_reach_fill": { pt: "≈ {0} · estimado pelas ruas em volta", en: "≈ {0} · estimated from the streets around" },
  "legend.read_reach_none": { pt: "0% · nenhum ponto de referência", en: "0% · no reference point" },
  "reach.min_label": { pt: "alcance mín. (%)", en: "reach min (%)" },
  "reach.max_label": { pt: "alcance máx. (%)", en: "reach max (%)" },
  "reach.none_yet": { pt: "O alcance aparece depois de um cálculo de densidade (2A).", en: "Reach shows after a density run (2A)." },
  "reach.unavailable": { pt: "Este resultado não traz o alcance: ele é contado quando a densidade é calculada neste aparelho, sem seguir o grafo das ruas.", en: "This result carries no reach: it is counted when the density is computed on this device, without following the street graph." },
  "reach.no_limit": { pt: "Sem limite de energia, todo lugar ligado aos pontos lê 100%. Para ver diferenças, defina um limite de energia (2A) e calcule de novo.", en: "With no energy limit every connected place reads 100%. To see differences, set an energy limit (2A) and compute again." },
  "legend.read": { pt: "≈ {0} até aqui", en: "≈ {0} to here" },
  "legend.read_from": { pt: "≈ {0} de A até aqui", en: "≈ {0} from A to here" },
  "legend.read_to": { pt: "≈ {0} daqui até A", en: "≈ {0} from here to A" },
  "legend.read_round": { pt: "≈ {0} de ida e volta", en: "≈ {0} there and back" },
  "legend.read_density": { pt: "≈ {0} em média até aqui", en: "≈ {0} on average to here" },
  "legend.read_diff": { pt: "{0} de diferença aqui", en: "{0} of difference here" },
  "legend.read_none": { pt: "sem caminho até aqui", en: "no way to here" },
  "colors.short":    { pt: "cores", en: "colours" },
  "colors.open":     { pt: "Ajustar cores", en: "Adjust colours" },
  "colors.title":    { pt: "Cores do resultado", en: "Colours of the result" },
  "colors.close":    { pt: "Fechar as cores", en: "Close the colours" },
  "colors.energy":   { pt: "Energia", en: "Energy" },
  "colors.reach":    { pt: "Alcance", en: "Reach" },
  "colors.passes":   { pt: "Passagens", en: "Passes" },
  "colors.palette":  { pt: "Paleta (energia e alcance)", en: "Palette (energy and reach)" },
  "colors.all":      { pt: "Todas as paletas", en: "All palettes" },
  "colors.min":      { pt: "mín.", en: "min" },
  "colors.max":      { pt: "máx.", en: "max" },
  "colors.auto":     { pt: "auto", en: "auto" },
  "colors.auto.title": { pt: "Faixa automática", en: "Automatic range" },
  "colors.side": { pt: "Qual das cores ajustar", en: "Which of the colours to adjust" },
  "colors.gamma":    { pt: "gama γ", en: "gamma γ" },
  "colors.window":   { pt: "média N", en: "mean N" },
  "colors.blend":    { pt: "mistura", en: "blend" },
  "legend.aria": { pt: "Legenda das cores do mapa", en: "Key to the map colours" },
  "welcome.title": { pt: "Quanta energia custa pedalar até lá?", en: "How much energy does it take to ride there?" },
  "welcome.lead": { pt: "O Simujaules pinta o mapa com o esforço, em quilojoules (kJ), de pedalar de um ponto a todos os outros. Subir custa; descer devolve um pouco.", en: "Simujaules paints the map with the effort, in kilojoules (kJ), of riding from one point to every other. Climbing costs; descending gives a little back." },
  "welcome.try": { pt: "Ver São Paulo", en: "See São Paulo" },
  "welcome.try_tag": { pt: "de 100 pontos onde as pessoas moram, pelo terreno, por todas as vias e pelas cicláveis · ~5 MB", en: "from 100 points where people live, over the terrain, along all the streets and along the cycling streets · ~5 MB" },
  "welcome.ariquemes": { pt: "Ver Ariquemes, Rondônia", en: "See Ariquemes, Rondônia" },
  "welcome.ariquemes_tag": { pt: "do centro para todo lado · ~7 MB", en: "from the centre outwards · ~7 MB" },
  "welcome.own": { pt: "Começar com o meu terreno", en: "Start with my own terrain" },
  "welcome.foot": { pt: "O cálculo roda no seu aparelho.", en: "The computation runs on your device." },
  "welcome.loading": { pt: "Carregando o exemplo…", en: "Loading the example…" },
  "welcome.failed": { pt: "Não deu para carregar o exemplo. Confira a conexão e tente de novo.", en: "Couldn't load the example. Check the connection and try again." },
  "welcome.shared_title": { pt: "Alguém te mandou um cálculo", en: "Someone sent you a computation" },
  "welcome.shared_lead": { pt: "O link abre o terreno {0} ({1}), marca os pontos e calcula.", en: "The link opens the terrain {0} ({1}), sets the points and computes." },
  "welcome.shared_open": { pt: "Abrir o cálculo", en: "Open the computation" },
  "welcome.shared_skip": { pt: "Agora não", en: "Not now" },
  "cmap.grp.suggested": { pt: "Sugeridas", en: "Suggested" },
  "cmap.grp.all": { pt: "Todas as paletas", en: "All palettes" },
  "cmap.sug.CET_L8": { pt: "Azul → rosa → amarelo (padrão)", en: "Blue → pink → yellow (default)" },
  "cmap.sug.CET_L20": { pt: "Cinza → azul → verde → amarelo", en: "Grey → blue → green → yellow" },
  "cmap.sug.CET_L4": { pt: "Fogo: preto → vermelho → amarelo", en: "Fire: black → red → yellow" },
  "cmap.sug.CET_L17": { pt: "Claro → laranja → roxo → azul", en: "Light → orange → purple → blue" },
  "cmap.sug.CET_CBL2": { pt: "Para daltonismo: azul → amarelo", en: "Colour-blind safe: blue → yellow" },
  "cmap.sug.CET_R2": { pt: "Arco-íris: azul → verde → vermelho", en: "Rainbow: blue → green → red" },
  "cmap.sug.cmo_phase": { pt: "Cíclica (a mesma do relevo)", en: "Cyclic (the relief's own)" },
  "share.image": { pt: "Compartilhar imagem", en: "Share image" },
  "share.link": { pt: "Copiar link", en: "Copy link" },
  "share.link.title": { pt: "Um link que reabre este cálculo: o terreno de exemplo, os pontos e os parâmetros", en: "A link that reopens this computation: the example terrain, the points and the parameters" },
  "share.link_copied": { pt: "Link copiado.", en: "Link copied." },
  "share.link_shown": { pt: "Copie o link: {0}", en: "Copy the link: {0}" },
  "share.link_only_examples": { pt: "O link só existe para os terrenos de exemplo, sem ruas, água ou pontes carregadas. Para o resto, use Arquivos: exportar.", en: "The link only exists for the example terrains, with no streets, water or bridges loaded. For everything else use Files: export." },
  "share.preparing": { pt: "Preparando a imagem…", en: "Preparing the image…" },
  "share.image_done": { pt: "Imagem pronta.", en: "Image ready." },
  "share.image_saved": { pt: "Imagem salva: {0}", en: "Image saved: {0}" },
  "share.image_failed": { pt: "Não deu para montar a imagem.", en: "Couldn't build the image." },
  "share.image_partial": { pt: "Imagem pronta, sem o mapa de fundo: o servidor dele não permite a cópia.", en: "Image ready, without the background map: its server doesn't allow copying." },
  "share.title": { pt: "Simujaules", en: "Simujaules" },
  "share.caption_route": { pt: "{0} de A até B", en: "{0} from A to B" },
  "share.caption_field": { pt: "Energia para pedalar a partir de A", en: "Energy to ride from A" },
  "share.caption_density": { pt: "Caminhos fáceis entre {0} pontos", en: "Easy paths between {0} points" },
  "share.credit": { pt: "simujaules.pedalhidrografi.co · {0}", en: "simujaules.pedalhidrografi.co · {0}" },
  "share.opening": { pt: "Abrindo o cálculo do link…", en: "Opening the computation from the link…" },
  "share.open_failed": { pt: "O link não pôde ser aberto: {0}", en: "The link couldn't be opened: {0}" },
  "share.bad_link": { pt: "este link está incompleto", en: "this link is incomplete" },
  "share.outside": { pt: "um dos pontos fica fora do terreno", en: "one of the points is outside the terrain" },
  "stats.graph_size": { pt: "Grafo das ruas: {0} nós, {1} arestas", en: "Street graph: {0} nodes, {1} edges" },
  "kpi.s.within": { pt: "Com até", en: "Within" },
  "kpi.s.kj": { pt: "kJ,", en: "kJ," },
  "kpi.s.reach": { pt: "das pessoas alcançam pelo menos", en: "of people can reach at least" },
  "kpi.s1.others": { pt: "outras.", en: "others." },
  "kpi.s2.others": { pt: "% das outras.", en: "% of the others." },
  "kpi.pop_note": { pt: "Só há {0} pessoas neste recorte — ninguém alcança {1}.", en: "Only {0} people live in this area — nobody can reach {1}." },
  "kpi.pop_use": { pt: "Usar {0}", en: "Use {0}" },
  "kpi.more": { pt: "Como funciona e ajuste fino", en: "How it works and fine tuning" },
  "kpi.mode.from": { pt: "saindo de cada ponto", en: "leaving each point" },
  "kpi.mode.to": { pt: "chegando a cada ponto", en: "arriving at each point" },
  "kpi.mode.round": { pt: "ida e volta", en: "round trip" },
  "kpi.meta_budget": { pt: "limite de energia: {0} kJ", en: "energy limit: {0} kJ" },
  "maxseg.q.a": { pt: "Qual trecho de", en: "Which stretch of" },
  "maxseg.q.b": { pt: "km mais gente usaria?", en: "km would the most people ride?" },
  "maxseg.options": { pt: "Ajustes da busca", en: "Search settings" },
  "maxseg.how": { pt: "Como funciona", en: "How it works" },
  "help.intro.1": { pt: "O Simujaules calcula quanta energia (em kJ) uma pessoa de bicicleta gasta para ir de um ponto a outro, contando as subidas e as descidas do terreno.", en: "Simujaules works out how much energy (in kJ) a person on a bicycle spends to get from one point to another, counting the terrain's climbs and descents." },
  "help.intro.2": { pt: "Marque uma partida no mapa e veja até onde cada quantidade de energia leva; marque também a chegada para ver a rota que gasta menos.", en: "Set a start on the map and see how far each amount of energy takes you; set an end too to see the route that costs the least." },
  "help.intro.3": { pt: "Com vários pontos de partida, o mapa mostra por onde passaria mais gente — os corredores que o relevo favorece.", en: "With many starting points, the map shows where most people would ride — the corridors the relief favours." },
  "help.try_example": { pt: "Experimentar o exemplo", en: "Try the example" },
  "help.pic.alt": { pt: "Desenho: faixas de energia em volta da partida A e uma rota até a chegada B", en: "Drawing: energy bands around start A and a route to end B" },
  "help.ref_lead": { pt: "Abaixo, a referência completa — abra o assunto que interessa.", en: "Below, the full reference — open the topic you need." },
};

// localStorage access can throw in iOS Safari Private Browsing — feature
// detection via `typeof` isn't enough, since the object exists but the
// getter throws SecurityError.
export let currentLang = "pt";
try {
  const saved = localStorage.getItem("simu-lang");
  if (saved === "pt" || saved === "en") currentLang = saved;
} catch {}

// Hook the language toggle uses to rebuild the layer-order panel's rows in
// place when it's open — the panel is a non-blocking corner panel that
// commonly stays open (it hosts the 3B-3D styling controls) across a
// language switch. Assigned inside the DOMContentLoaded closure (the panel's
// renderOrderList is a closure-scoped const, not a top-level function).
let refreshLayerOrderList = null;
export function setRefreshLayerOrderList(fn) { refreshLayerOrderList = fn; }

// Same idea for the two colormap <select>s' optgroup labels — assigned once
// both exist (DOMContentLoaded), called from applyTranslations().
let refreshColormapLabels = null;
export function setRefreshColormapLabels(fn) { refreshColormapLabels = fn; }

export function t(key, ...args) {
  const entry = STRINGS[key];
  if (!entry) return key;            // unknown keys surface verbatim — easy to spot
  let s = entry[currentLang] ?? entry.en ?? key;
  if (args.length) {
    s = s.replace(/\{(\d+)\}/g, (_, i) => args[+i] ?? "");
  }
  return s;
}

// Every language's version of a string — to recognise text that was written
// before a language switch (see the empty-state lines in guide.js).
export function tAll(key, ...args) {
  const entry = STRINGS[key];
  if (!entry) return [key];
  return Object.values(entry).map((s) => (args.length ? s.replace(/\{(\d+)\}/g, (_, i) => args[+i] ?? "") : s));
}

// ---- Numbers as people read them ------------------------------------------
// Display only: decimal mark by page language, a unit on every energy, and no
// more digits than a person can use. Exports (GeoTIFF, CSV, bundle metadata)
// keep full precision — nothing here feeds a computation.
const numLocale = () => (currentLang === "pt" ? "pt-BR" : "en-US");
export function fmtNum(x, digits = 0) {
  if (!Number.isFinite(x)) return "—";
  return x.toLocaleString(numLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
// Energy in kJ: one decimal below 100 kJ, none from there up.
export function fmtKJ(x) {
  if (!Number.isFinite(x)) return "—";
  return fmtNum(x, Math.abs(x) < 100 ? 1 : 0) + " kJ";
}
// The same number without the unit (legend ticks sit beside a "kJ" caption).
export function fmtKJBare(x) {
  if (!Number.isFinite(x)) return "—";
  return fmtNum(x, Math.abs(x) < 100 ? 1 : 0);
}
// A share in percent, with the language's decimal mark: "73,3%".
export function fmtPct(x, digits = 1) {
  if (!Number.isFinite(x)) return "—";
  return fmtNum(x, digits) + "%";
}
export function fmtKm(metres) {
  if (!Number.isFinite(metres)) return "—";
  const km = metres / 1000;
  return fmtNum(km, km < 100 ? 2 : 0) + " km";
}
// A duration given in milliseconds: "0,7 s", "12 s", "3 min".
export function fmtDuration(ms) {
  if (!Number.isFinite(ms)) return "—";
  const sec = ms / 1000;
  if (sec < 10) return fmtNum(Math.max(sec, 0.1), 1) + " s";
  if (sec < 90) return fmtNum(sec, 0) + " s";
  return fmtNum(sec / 60, sec < 600 ? 1 : 0) + " min";
}
// A point on the map as a person would read it back: "−23,5321, −46,6712".
// Coordinates keep the decimal POINT in every language: people paste them
// into map apps, which read "-23.5496, -46.6460" and nothing else.
export function fmtLatLng(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "—";
  return lat.toFixed(4) + ", " + lng.toFixed(4);
}
// Scientific notation with the language's decimal mark ("3,35e-6").
export function fmtSci(x, digits = 2) {
  if (!Number.isFinite(x)) return "—";
  return x.toExponential(digits).replace(".", fmtNum(0.5, 1).charAt(1));
}

// Structured worker warnings ({kind:"warning", key, args, message}) route
// through STRINGS/t() when a key is present; `message` (plain English) is the
// fallback for node harnesses / a cached pre-i18n worker that has no key.
export function workerWarningText(m) {
  return m.key ? t(m.key, ...(m.args || [])) : m.message;
}

export function applyTranslations() {
  document.documentElement.lang = currentLang === "pt" ? "pt-BR" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
    // #refresh-style also carries data-i18n="btn.refresh_style", so the
    // generic textContent set above would silently erase markStyleDirty()'s
    // " ●" pending-style cue (dataset.dirty stays "1" — only the visible
    // marker was lost) on every language toggle.
    if (el.id === "refresh-style" && el.dataset.dirty === "1") el.textContent += " ●";
  });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  // placeholder dos inputs de texto (hoje só a busca de endereços).
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  // aria-label for controls with no visible label of their own (e.g. the
  // layer opacity sliders) — kept in sync with the language toggle.
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  });
  // The lang pill displays the OTHER language (the one a click would switch to)
  // — clearer affordance than showing the current language.
  const pill = document.getElementById("lang-tag");
  if (pill) pill.textContent = currentLang === "pt" ? "EN" : "PT";
  // Update <title> on the document so the OS / tab bar reflects the choice.
  document.title = t("title");
  // Leaflet's default zoom control renders its own hardcoded English
  // title/aria-label — retitle its buttons here so the toggle keeps them
  // in sync too (simpler than replacing the control with a custom one).
  const zoomIn  = document.querySelector(".leaflet-control-zoom-in");
  const zoomOut = document.querySelector(".leaflet-control-zoom-out");
  if (zoomIn)  { zoomIn.title  = t("map.zoom_in");  zoomIn.setAttribute("aria-label", t("map.zoom_in")); }
  if (zoomOut) { zoomOut.title = t("map.zoom_out"); zoomOut.setAttribute("aria-label", t("map.zoom_out")); }
}

export function setLang(lang) {
  if (lang !== "pt" && lang !== "en") return;
  currentLang = lang;
  try { localStorage.setItem("simu-lang", lang); } catch {}
  // setLang is defined before `map` (const, further down the file) but only
  // ever CALLED after the whole script — and so `map` — has finished
  // initialising, so this is safe; the guard just documents that ordering.
  if (typeof map !== "undefined" && map.pm) map.pm.setLang(currentLang === "pt" ? "pt_br" : "en");
  applyTranslations();
  // applyTranslations() blindly re-applies each [data-i18n] element's EMPTY-state
  // string, which clobbers any live dynamic content. Re-render the dynamic metas
  // from state in the new language so loaded data / counts / picked points
  // survive a language toggle. (dem/vec/result metas drop their data-i18n on
  // write, so applyTranslations already leaves those alone.)
  if (typeof updateBridgeMeta === "function") updateBridgeMeta();
  if (typeof updateImpassableMeta === "function") updateImpassableMeta();
  if (typeof syncRefDisplay === "function") syncRefDisplay();
  if (typeof syncPointDisplays === "function") syncPointDisplays();
  if (typeof syncMaxsegAnchor === "function") syncMaxsegAnchor(); // 3C.c's fixed-point row and buttons
  // The button label can be "Traçar rota até a chegada"; applyTranslations reset it.
  if (typeof updateRunButtonState === "function") updateRunButtonState();
  // The cloud transfer line is set imperatively via t() (no data-i18n), so
  // re-render it after a language switch.
  if (typeof estimateRunTime === "function") estimateRunTime();
  // The layer-order panel builds its rows imperatively via t() only when
  // (re)opened — if it's currently open, rebuild it now so row labels,
  // aria-labels, and the GPX-upload tooltip follow the toggle without
  // requiring a close/reopen.
  if (refreshLayerOrderList && document.getElementById("layer-order-modal")?.classList.contains("active")) {
    refreshLayerOrderList();
  }
  if (refreshColormapLabels) refreshColormapLabels();
}
