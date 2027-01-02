# Changelog

Versions track the service-worker `VERSION` in `sw.js` (bumped on every
deploy that changes app behaviour). This file is the single source of the
release history: the help modal's collapsed Changelog section fetches it at
runtime (`lib/changelog.js`) and shows the blockquote directly under each
heading — that blockquote is the short user-facing summary; everything after
it is technical detail. Every entry needs one. The newest heading must equal
`sw.js`'s `VERSION` (`node test-changelog.mjs` checks both).

Backfill note: v1–v11 entries were reconstructed from the `sw.js` version
history and git log on 2026-06-12; v4–v10 shipped between 2026-05-08 and
2026-05-13 without individually recorded dates.

## v123 — 2027-01-02

> **Créditos públicos: preços refeitos.** Com as contas reais de dezembro, R$ 10
> agora pagam uns 80 usos do Simujaules.

- `lib/creditos.js`: copy of `client/` in `pedalhidro/atencao`, re-synced.

## v122 — 2026-12-30

> **Em inglês, "segment" no lugar de "stretch".** Na versão em inglês, os trechos
> agora se chamam "segments". Em português nada muda.

- `app/i18n.js`: every English string that said "stretch" says "segment": the 3C.c
  search, the ready-made flow, the 1B street counts and the help. The title of the
  help topic drops its repeated "segment" ("maximum density").
- Words only: no key, control id, saved setting, link or exported file changed.

## v121 — 2026-12-28

> **Exemplo de São Paulo em ida e volta.** O cálculo agora é de ida e volta, com
> 150 kJ em cada perna, em vez de só a ida.

- `app/examples.js`: `SAMPA_CONTROLS.mode` is `round`; the setup file's restore
  takes the mode from there, so a cached older setup (`from`) cannot undo it.
- `examples/build-setup.mjs` writes `round`; the next rebuild of the setup carries it.

## v120 — 2026-12-26

> **Créditos públicos: cameratopo mais barata.** R$ 10 agora pagam uns 8 usos da
> Câmera Topográfica, em vez de 4.

- `lib/creditos.js`: copy of `client/` in `pedalhidro/atencao`, re-synced.

## v119 — 2026-12-25

> **O *Fluxo padrão* conhece a água.** Os dois fluxos do grupo 0 que usam a parte do
> mapa à vista agora buscam também os rios, os lagos e o mar. Sem isso, o *terreno
> livre* atravessava a água como se fosse chão plano, e as cores cobriam o mar. As
> pontes continuam abertas.

- `app/examples.js` `standard()`: `loadFgbWater()` after the streets and before the
  points, with "apply", "rivers" and "streets open passages" of 1C lent on. The flow
  stops, with the loader's own message, when the water or the sea cannot be read.
- `loadFgbWater()` (`app/water.js`) answers true when all the terrain's water is in
  place, also when there is none.
- Help: where nobody lives the points are spread evenly; it still said "outside
  Brazil", untrue since v118.

## v118 — 2026-12-25

> **O mundo inteiro.** Ruas, pontes, rios e lagos agora vêm da nuvem para qualquer
> lugar, não só para a América do Sul, e os pontos de referência caem onde as
> pessoas moram em qualquer país: Censo 2022 no Brasil, Kontur no resto do mundo.
> Num terreno de fronteira valem os dois, sem contar ninguém duas vezes. O *Fluxo
> padrão* (grupo 0) funciona em Copenhague como em São Paulo.

- `lib/cloud-files.js` (new): the table of the cloud's parts and `cloudFiles(what,
  rect)`. South America stays one file of each kind; the rest of the world is 13
  parts (amora's `scripts/build-mundo.py`, monthly, on R2 only).
  The boxes follow the extracts' outlines, so a place asks only for the files that
  hold its streets.
- `fgbStreamArea()` (`app/network.js`) reads every file that holds an area as if
  they were one, for 1B, 1C and 1D; what crosses a cut is in both files and is
  handed over once (`featureKey`).
- `placeCensusRefPoints()`: `peopleOf()` reads the census where the terrain may
  touch Brazil and Kontur Population (~400 m hexagons, CC BY 4.0) where the census
  does not cover the terrain; `cellsOutside()` keeps the hexagons that touch no
  census sector. `state.refPopFrom` says whose count it is (3B's label, the status
  line, the share image's credits, `refPopFrom` in a bundle).
- On Brazil's side a broken world file leaves the census alone, and says so.

## v117 — 2026-12-25

> **Créditos públicos também com cartão.** Além do Pix, a recarga aceita cartão,
> até R$ 500, na página do Mercado Pago, que pede o CPF do titular.

- `lib/creditos.js` and `lib/creditos.css`: copies of `client/` in
  `pedalhidro/atencao`, re-synced.

## v116 — 2026-12-25

> **Busca de trechos com menos texto.** Depois da busca (3C.c), o painel mostra uma
> linha só: quantos trechos estão no mapa e de que tamanho. Os números de cada um
> ficam guardados em *Os números de cada trecho*, ou num toque no trecho.

- `app/maxseg.js` `showFound()`: summary, then what the search had to change (a
  fixed point moved off water, for example), then a `details.tech` with the same
  lines as before. It stays open or closed from one search to the next.

## v115 — 2026-12-25

> **Fluxos prontos em áreas grandes: você decide.** Quando a parte do mapa é
> grande, o fluxo padrão agora diz o tamanho e pergunta se é para calcular mesmo
> assim, em vez de recusar. Se a memória do aparelho talvez não baste, ele avisa.

- `app/examples.js`: `viewAccepted()` runs before anything moves. Up to
  `FLOW_ASK_DEG2` (0.5 square degree, the old limit) there is no question; up to
  `FGB_PULL_MAX_DEG2` (10, what the terrain and street loaders take) the person
  answers; above it the flow is still refused, because the loaders would refuse.
  `ask()` is a modal `<dialog>`: Escape is "no", and the map cannot move under it.
- The warning about memory shows when not even one density worker fits the budget
  (`densityWorkerBytes()`, taken out of `densityPoolSize()`, which never goes under
  one worker): about 9 million cells on an iPhone, 35 million where the browser
  reports 8 GB. Measured with stand-in data on a 16 GB machine: 123 million cells
  ended the page. `threeFieldsFit()` (taken out of `comparePlan()`) says whether
  the comparison will be of two.

## v114 — 2026-12-25

> **Terreno, todas as vias e vias cicláveis, lado a lado.** A opção de comparar, em
> 1B, agora faz três cálculos: pelo terreno livre, por todas as vias e só pelas
> vias cicláveis (todas menos as vias expressas e avenidas principais sem
> cicloinfra). Em *diferença*, no mapa, escolha o que comparar: os três juntos,
> *terreno × todas*, *terreno × cicláveis* ou *todas × cicláveis*. Cada um tem a
> sua cor, e a legenda diz o que cada cor é. O exemplo de São Paulo já vem assim.

- `lib/scenarios.js` (new) holds the scenarios, their colours, the four difference
  views and the mixing rule; the raster and the street-graph painter share it. With
  two scenarios the picture is as before; with three, each pair has a colour of
  its own. `lib/dual-scale.js` balances two or three colours.
- 1B always loads every way and keeps two masks (`state.streetKinds`): all of them,
  and those left once the main roads without cycling infrastructure are out. The
  option to leave those out chooses which of the two a run keeps to, and the
  comparison uses both. `comparePlan()` (`app/network-view.js`) is the one answer
  to how many scenarios there will be, for the runner, the points, the estimate
  and the note under the option. It stays at two, and says why, along the exact
  street lines, with streets that do not tell the type of road, where both kinds
  are the same, and on terrains too large for three.
- In a comparison of three the points snap to cycling streets, so that the three
  start from the same places. A bridge that belongs to a main road left out is no
  way across for the cycling streets.
- 3B adds the cycling streets' figures; a run with a destination draws the three
  routes; the key on the map, the colours panel (one set of fields per colour) and
  the shared picture name the colours.
- The bundle holds the third scenario (`network_cycling.tif` or `network_all.tif`,
  `energy_cycling.tif`, `energy_difference_cycling.tif`,
  `energy_difference_streets.tif`, `passes_cycling.tif`, `reach_cycling.tif`,
  their interpolated files, `path_cycling.geojson`). Older bundles open as before.
- Several fields to interpolate go whole to one worker each instead of in bands:
  ten fields take about 6 s on the São Paulo example, against 10 s, with the same
  values.
- `examples/build-setup.mjs --streets-only` renews the example's streets and keeps
  its water, bridges and points.
- Tests: e2e group `w`; `test-dual-scale.mjs` covers three colours and the mixing.

## v113 — 2026-12-25

> **Ruas do terreno inteiro, e a escolha do cenário sempre no mapa.** As buscas de
> ruas em 1B trazem as ruas de todo o terreno, onde quer que o mapa esteja; antes,
> só as da parte à vista. E os botões *ruas* / *livre* / *diferença* continuam no
> mapa quando só as passagens estão ligadas, e também quando o cálculo segue o
> traçado exato das ruas.

- `streetsArea()` (`app/network.js`) is the one answer to where the streets are
  searched, for Overpass and for the cloud file: the terrain's extent. A terrain
  over the reader's limit (`FGB_PULL_MAX_DEG2`, 10 square degrees) still gets the
  part in view, and 1B now says that it is only a part. The button reads *Buscar
  as ruas deste terreno*.
- The key on the map was hidden whenever neither the energy nor the reach was
  drawn, and the scenario buttons with it. It now stays while a result has
  passes to show or a scenario to choose. For the passes alone it says in words
  what the picture shows (they have no unit to put on a scale); in the difference
  view, which colour is which.
- After a comparison along the exact street lines the buttons never showed, as
  they looked at the grid's result only (`canSwitchScenario()` in
  `app/legend.js`). They are not offered where they would change nothing: a trips
  channel of 3C alone on the map.
- Tests: `m.net-` and `n.graph-scenarios-of-the-passes-alone`,
  `s.streets-of-the-whole-terrain`.

## v112 — 2026-12-25

> **Ruas sem as vias expressas, agora também na busca rápida.** A opção de 1B
> *Deixar de fora vias expressas e avenidas principais sem cicloinfra* passa a
> valer para *Buscar as ruas desta área* e para os fluxos prontos: o arquivo de
> ruas da América do Sul foi refeito e já diz o tipo das vias. O mapa de ruas
> também ficou mais novo.

- amora's `build-viario.py` publishes `south-america-viario.fgb` with the columns
  `highway`, `bicycle`, `cycleway`, `cycleway_left`, `cycleway_right` and
  `cycleway_both`, beside `bridge`, `tunnel` and `layer`. The app needed no
  change to read them (see v111).
- The cloud files (streets, water areas, rivers, sea) are replaced under the same
  address, and the browser keeps the pieces it read for a day. For that day a
  returning visitor mixed two files in one read. `fgbStream` now asks for the
  file's ETag first (one byte, never from the cache) and puts it in the address.
- `CHANGELOG.md` is served with `no-cache`: whoever updated in the hour after a
  release kept the previous changelog.
- Test: `s.fgb-file-replaced`.

## v111 — 2026-12-25

> **Ruas sem as vias expressas.** Em 1B há uma opção nova: *Deixar de fora vias
> expressas e avenidas principais sem cicloinfra*. Ela tira as vias que o
> OpenStreetMap marca como motorway, trunk ou primary, com os seus acessos, e
> deixa as que têm ciclovia, ciclofaixa, faixa compartilhada com bicicletas ou
> sinalização de rota ciclável. Por enquanto vale para a busca no OpenStreetMap
> (Overpass) e para arquivos de ruas; a busca rápida ainda não sabe o tipo das
> vias, e avisa.

- `#net-skip-main` (off by default; remembered, in the configuration and in the
  bundle as `network.skipMainRoads`). The rule is `isMainRoadWithoutCycling`
  (`lib/road-filter.js`): highway = motorway / trunk / primary and their `_link`,
  unless `cycleway`, `cycleway:left`, `:right` or `:both` holds a lane, a track, a
  shared lane or a bus lane shared with bicycles (the values of amora's
  "Cicloinfra OSM"), or `bicycle=designated`. `bicycle=yes`, a shoulder and
  `cycleway=separate` do not count; a cycleway mapped apart stays by itself.
- Applied while the source is read, so the bridges taken from the loaded streets
  (1D) follow it. The line under 1B says how many stretches were left out. Free
  terrain and the bridge pulls of 1D do not change.
- The cloud streets file has the columns bridge, tunnel and layer only. With the
  option on, the pull is refused from the file's header, before any street is
  read. It starts working when the file is published with `highway`, `bicycle`
  and the four cycleway columns; nothing changes in the app then.
- A street file without the road type and the cycling tags is loaded whole, and
  1B says so.
- On São Paulo's street file (443,872 stretches): 28,406 left out, 1,572 main
  ones kept; street cells of the 30 m example terrain from 31.3% to 30.0%.
- "No mapped streets in this area" and the like are shown as they are, instead of
  "check the connection".
- Tests: `test-road-filter.mjs`; `s.osm-`, `s.fgb-` and `s.file-main-roads-out`.

## v110 — 2026-12-25

> **Fluxos prontos.** O painel começa por um grupo novo, *0. Fluxos prontos*: os
> dois exemplos (São Paulo e Ariquemes) saíram da lista de terrenos e ganharam
> companhia. O *Fluxo padrão* faz tudo na parte do mapa que está à vista: relevo
> FABDEM, ruas, 200 pontos onde as pessoas moram, 200 kJ, com e sem as ruas. O
> outro faz o mesmo e ainda acha os 10 trechos de 5 km que mais rotas
> compartilham. Nas cores, a vista *diferença* agora deixa ajustar ruas e
> terreno em separado, e um valor como 1e-7 fica escrito como você digitou.

- Group 0 (`#group-0`): `#ex-sampa30` and `#ex-ariquemes` moved there from 1A,
  which now lists terrains only; new `#flow-standard` and `#flow-segments`
  (`app/examples.js`, `standard()` and `segments()`). The flows press the
  ordinary buttons with the ordinary controls set, and lend their settings like
  the examples do.
- The streets are pulled for the whole terrain (`loadFgbNetwork(area)`). Views
  over 0.5 square degrees (about 80 × 70 km) are refused before anything is
  read. Outside the census the points are placed by Sobol along the streets. A
  flow stops when another terrain, or another flow, is chosen meanwhile.
- São Paulo at the default view, measured on 4 cores: 68 MB read, 54 s from the
  tap to the ten stretches.
- `placeCensusRefPoints()` reports how it went, and drops its answer when the
  terrain changed during the query (it used to place the points on the new one).
- Public credits: both flows go off with the balance at zero; group 0 has one
  note for its three buttons.
- Colours over the map: in the difference view of the passes, *ruas* / *terreno
  livre* choose whose min, max, gamma and mean filter the fields show (3C.a or
  3C.b). *Voltar ao automático* also clears 3C.b's ends.
- The passes' min and max are text fields that take numbers: some browsers
  rewrote 1e-7 as 0.0000001. A decimal comma is accepted. On phones they open the
  keyboard that has "e" and "-".
- A minimum typed above the automatic maximum no longer empties the layer: the
  maximum becomes the largest value there is, instead of the minimum + 1.
- Tests: `u.flow-*` (five steps), `m.net-difference-colours-apart`, two checks in
  `test-dual-scale.mjs`.

## v109 — 2026-12-25

> **Ruas e terreno com a mesma força.** Na vista *diferença*, o azul do terreno
> livre encobria o laranja das ruas nas passagens. No automático, cada cor agora
> tem a sua escala, ajustada para que as duas apareçam igualmente no mapa. Para
> comparar os números numa escala só, digite o mesmo mín. e máx. na 3C.a e na
> 3C.b.

- Until v108 both colours shared one automatic range (p10 … p90 of the two
  fields together). Over free terrain the routes gather in stronger corridors
  and cover more cells, and the mean filter spreads a one-cell street thin, so
  the blue won: in the São Paulo example, 9.7 times the orange (3.3 without the
  mean filter, 94 with N = 15), weighed as the eye does. Now 1.0 in all three.
- `lib/dual-scale.js`: each scenario starts from its own p10 … p90; the one that
  would stand out has its maximum raised, to its p99 at the most, until the
  orange and the blue left on the map (what both share is white) weigh the same.
  The specks the mean filter's running sums leave no longer count as cells.
- A min or max typed in 3C.a changes the terrain's in the same proportion; one
  typed in 3C.b is used as it is. The empty fields of 3C.b show the terrain's
  values in every mode (before, only on street-graph results).
- Street-graph results drawn as lines (mean filter off) use the same ranges, and
  the terrain under them no longer has a floor of 30 % opacity, which turned the
  whole map blue.
- The "sum of the data" blend and the single-scenario views are as before.
- Tests: `test-dual-scale.mjs`, `m.net-difference-commensurate`,
  `n.graph-difference-commensurate`.

## v108 — 2026-12-25

> **O olho: só o mapa.** Um botão com um olho, no canto do mapa, esconde todos
> os controles, como na cameratopo. Toque de novo (ou *Esc*) e tudo volta como
> estava. Enquanto os controles estão escondidos, tocar no mapa não muda os
> pontos.

- New module `app/immersive.js` (`#eye-btn`, `body.immersive`), between
  `palette` and `share`. The stylesheet hides everything but the map's own
  panes and the eye, so whatever was open comes back as it was; the eye does
  not move and turns into the inverse of what is under it
  (`mix-blend-mode: difference`), as in cameratopo.
- Beside the sidebar the map takes its column too.
- With it on, points cannot be added, moved or dragged, popups do not open,
  and an armed drawing is cancelled (`cancelDraw()`, taken out of the Esc
  listener in `app/draw.js`). A computation under way goes on.
- Room for the fourth button: the layers dialog opens lower; on a phone held
  sideways it and the key sit beside the buttons, and so does the key on an
  upright phone with the sheet half open, the public credits bar showing or a
  short screen.
- Browser tests: `g.eye-only-the-map`, `v.phone-eye-only-the-map`.

## v107 — 2026-12-25

> **As cores, à mão no mapa.** A legenda ganhou o botão *Ajustar cores*, e a
> lista de camadas, um botão *cores* em cada camada do resultado. Os dois abrem
> um painel sobre o mapa com o que muda cada uma: paleta e faixa da energia e
> do alcance; faixa, gama, média e mistura das passagens. A mudança aparece na
> hora, sem *Aplicar*.

- New module `app/palette.js` (`#map-colors`), between `legend` and `share`.
  Its fields are stand-ins for the controls of 3C and 3D, which stay where they
  were and keep persisting, exporting and importing as before.
- One tab per layer drawn on the map; "auto" clears the range of the tab in
  view only. Works on street-graph results too.
- Energy and reach still share one palette, and the panel says so; the passes
  have none of their own.
- While open it takes the key's place; on a phone the public credits bar steps
  aside too, so the result stays in sight.
- The key on the map now follows a language switch at once.

## v106 — 2026-12-25

> **O alcance preenche o mapa e usa todas as cores.** Num cálculo pelas ruas,
> a camada *Alcance* agora é interpolada fora delas junto com a energia, pela
> mesma opção em 1B. As cores vão da menor à maior porcentagem que aparece no
> mapa, em vez de sempre 0 a 100%; para comparar dois resultados com as mesmas
> cores, fixe a faixa em 3D.

- The fill is the energy's own worker job (`kind: "interp"`, same distance and
  smoothing) over the reach count of the open street cells; a street no point
  reaches is a 0, not a gap. The compare run's difference is filled the same
  way. No engine changed.
- The counts are untouched: `reach.tif` is byte-identical with the option on
  or off. The fill is a second array (`fill` / `differenceFill`, 2 bytes per
  cell, whole points exact), saved as `reach_interpolated.tif` and
  `reach_difference_interpolated.tif`. A bundle from an older version shows
  the count alone, as before.
- Off the streets the value under the pointer reads "≈ … estimado pelas ruas
  em volta".
- The key marks an end ≤ / ≥ only when something shown lies beyond it.
- The time estimate counts the second fill.
- The key's first-result sentence, which is about the energy colours, goes
  away when the reach layer is the one on top.

## v105 — 2026-12-24

> Cada valor sugerido na janela do Pix diz para que serve, e o menor já soma
> a dívida.

## v104 — 2026-12-24

> O saldo dos créditos tem duas casas e pode ficar negativo. A janela do Pix
> sugere novos valores, e todo Pix aparece nos agradecimentos.

`lib/creditos.js` re-synced from `pedalhidro/atencao`. The balance is shown in
cents, rounded down; in debt the badge says "saldo" and the dialog how much
brings the pool back.

## v103 — 2026-12-24

> No celular, com o aviso dos créditos na tela, o terreno aparece inteiro acima
> dele, e a legenda e os botões do mapa não se cobrem mais.

`fitAboveSheet` (`app/guide.js`) counts the alert bar's height besides the
sheet's, and the key drops its explanatory line while the bar shows
(`body.credits-bar-on`). New e2e step `v.phone-example-with-credits-empty`.

## v102 — 2026-12-24

> A ajuda dos créditos públicos diz que, com o saldo esgotado, o exemplo de
> Ariquemes também fica desligado. Os outros exemplos continuam. O link nesse
> aviso ficou legível.

Corrige o passo `v.phone-typing-stays-above-keyboard` do `e2e`, que falhava de
vez em quando e segurou a publicação da v100 e da v101: com movimento
reduzido, a folha ainda conta como escondida por um quadro depois de abrir, e o
`focus()` do teste caía nesse quadro. O site não mudou por causa disso.

## v101 — 2026-12-24

> O aviso e a janela dos créditos públicos dizem o que um Pix paga em cada
> site, e a janela mostra os agradecimentos a quem contribuiu.

`lib/creditos.js` and `lib/creditos.css` re-synced from pedalhidro/atencao
(client/). "Abirutolândia" links to its page wherever it is mentioned, so
`credits.empty` is HTML now (`data-i18n-html`).

## v100 — 2026-12-24

> **Dois exemplos prontos e um Simujaules melhor no iPhone.** O cartão de
> boas-vindas agora abre São Paulo inteira a 30 m, com ruas, água, pontes e 100
> pontos sorteados onde as pessoas moram, comparando com e sem as ruas até
> 150 kJ; ou Ariquemes, em Rondônia, a partir do centro. Depois de uma
> comparação, a legenda no mapa troca entre *ruas*, *livre* e *diferença*. No
> celular: o painel acompanha o deslize do dedo, o campo em que se digita não
> some atrás do teclado, a tela não apaga no meio do cálculo e, com o aparelho
> deitado, o painel vai para o lado do mapa.

**Exemplos** (`app/examples.js`, novo módulo entre `bundle` e `guide`). São
Paulo são dois arquivos do próprio site: `examples/sampa-30m.tif` (4,1 MB; o
terreno de 5 m em médias de 6 × 6, 2449 × 1459 células) e
`examples/sampa-30m-setup.zip` (0,6 MB), um pacote comum sem resultado: ruas,
água, pontes, os 100 pontos do censo e os ajustes. As mesmas ruas lidas ao vivo
custam cerca de 67 MB dos créditos públicos, e as pontes outro tanto. A conta
roda no aparelho, com o peso e a potência da pessoa. Como os arquivos são
feitos: `examples/README.md`. Ariquemes é o FABDEM lido ao vivo (cerca de
7 MB): caminho pago, recusado e desligado com a caixa vazia como os outros
quatro. Os dois também estão em 1A.

Os ajustes de um exemplo são *emprestados* (`lendControls` /
`giveBackControls`, `app/panel.js`): não são gravados por cima dos salvos e
voltam ao que eram quando outro terreno é aberto, menos os que a pessoa mudou.

O pacote passa a guardar `params.refPopM`, a população por trás de um sorteio
do censo: antes, um pacote reaberto perdia os alvos de 3B em pessoas. O texto
de ruas vindas de um pacote sai no idioma da página. Baixar um terreno mostra
o progresso.

**Celular e tablet** (`app/touch.js`, novo; o resto é estilo):

- Todo campo tem 16 px ou mais ao toque: a busca de endereço e as frases de 3B
  tinham 14 e o Safari dava zoom na página. Os tamanhos de toque valem também
  no iPad e no aparelho deitado, não só abaixo de 860 px.
- Aparelho deitado (até 500 px de altura e 640 px ou mais de largura): barra
  lateral em vez da folha. A condição está em três lugares, que mudam juntos:
  as folhas de estilo, o controle da folha no `index.html` e `PHONE_LAYOUT` em
  `app/dom.js`.
- As áreas reservadas da tela (relógio, entalhe, barra de baixo) entram em tudo
  que fica preso a uma borda. Aberto pela Tela de Início, o topo do site ficava
  embaixo do relógio.
- Digitar num campo abre a folha inteira e traz o campo para a parte de cima.
  Teclado numérico nos campos de número, com vírgula onde cabe.
- Um deslize rápido leva a folha à próxima parada.
- A tela fica acesa enquanto algo calcula ou baixa (Wake Lock).
- No iOS o orçamento de memória do cálculo é fixo em 0,9 GB
  (`memBudgetBytes`): o Safari não informa a memória do aparelho e recarrega a
  página que passa do limite.
- Muitos pontos de referência num mapa pequeno viram bolinhas sem número; o
  número volta ao aproximar.
- Os seletores de arquivo que não são de terreno deixam de filtrar por
  extensão: o iOS não conhece `.gpkg`, `.gpx` nem `.jsonld` e os mostrava
  apagados. Os arquivos exportados ficam disponíveis por 60 s, porque o Safari
  só os lê depois da confirmação.

Verificado em Chromium com medidas de iPhone e iPad; não foi testado num Safari
de verdade.

O `test-app-shell.mjs` passa a conferir os hashes da CSP contra os scripts do
`index.html` (o do bloco JSON-LD estava velho) e os arquivos de `examples/`. O
`e2e` ganha os passos dos exemplos (grupo `u`) e o grupo `v`, das telas de
toque. O `deploy.sh` publica `examples/`.

## v99 — 2026-12-23

> **Créditos públicos.** O Simujaules passa a mostrar o saldo da caixa comum
> que paga a nuvem destes sites (🪙, embaixo de **Calcular**), a avisar quando
> ele está acabando e a oferecer a recarga por Pix. Com o saldo esgotado, só o
> que gasta nuvem fica desligado até alguém recarregar: as buscas de relevo,
> ruas, água e pontes desta área e o cálculo na nuvem do coletivo. Calcular
> neste aparelho, abrir arquivos, os exemplos, ver e exportar resultados
> continuam. Detalhes na ajuda (**?**) → *Créditos públicos*.

`lib/creditos.js` e `lib/creditos.css` são cópias byte a byte de
`client/creditos.js` e `client/creditos.css` do repositório pedalhidro/atencao
(mudar lá e copiar). O script é clássico (define `window.Creditos`), carregado
pelo `index.html` antes dos módulos; `app/credits.js`, novo último módulo da
cadeia, liga o componente e guarda em `state.creditsEmpty` se a caixa está
vazia. Os textos do componente (aviso, selo do saldo, janela do Pix) existem só
em português.

Com a caixa vazia (`creditsRefuse()`): `loadFabdemForView`, `loadFgbNetwork`,
`loadFgbWater` e `loadFgbBridges` (o que lê `fabdem.pedalhidrografi.co`) e o
ramo do `Calcular` que ligaria a VM recusam, com o motivo na linha de status;
os quatro botões e a opção *Na nuvem do coletivo* ficam desabilitados, com o
motivo e um atalho para a recarga embaixo de cada um. Um cálculo que rodaria
neste aparelho mesmo com a nuvem escolhida (rotas, grafo) segue. A escolha *Na
nuvem do coletivo* lembrada não é trocada: o cálculo recusa dizendo para
escolher *Neste aparelho* em 2C. Desligar a VM continua funcionando. Quando o nível deixa de ser "vazio" (um Pix confirmado),
tudo volta na hora, sem recarregar a página. Sem leitura do saldo, nada é
desligado.

O selo do saldo fica no rodapé fixo da barra lateral e, no celular, na cabeça
da folha (visível com ela recolhida). O aviso fica acima da linha de status,
centrado na parte do mapa que a legenda não usa; no celular, logo acima da
folha, com a legenda e o cartão de boas-vindas acima dele.

Entrega: o `deploy.sh` copia o `lib/creditos.css` e carimba com `?v=NN` as duas
URLs no `index.html` e a entrada `.css` do precache; o `test-app-shell.mjs`
passa a cobrir scripts clássicos e folhas de estilo do `index.html`. O service
worker deixa de responder por `atencao.pedalhidrografi.co` (o cache-first
congelaria o saldo e a confirmação do Pix).

## v98 — 2026-12-16

> **Contagem de uso.** O Simujaules passa a somar quanto tempo cada parte é
> usada, em totais por dia, sem cookie nem identificador. O terreno, os pontos
> e o resultado não são enviados. Para não participar, abra a ajuda (**?**) →
> *Contagem de uso*.

`app/attention.js` (fim da cadeia, só lê o estado) diz o que a pessoa está
fazendo; `lib/atencao.js` soma e envia para `atencao.pedalhidrografi.co`
(liberado no `connect-src`). `lib/atencao.js` é cópia de `client/atencao.js` do
repositório pedalhidro/atencao, mais uma linha de `export`: mudar lá e copiar. Só conta em
`simujaules.pedalhidrografi.co`. O cálculo não muda.

Os links da ajuda ganham a cor de destaque (eram azul-escuro sobre fundo escuro).

## v97 — 2026-12-12

> **Trecho com ponto final — e circuitos.** Em *3C.c — Trecho que mais gente
> usaria*, depois de marcar o ponto de partida aparece **E terminando em**:
> *qualquer lugar* (como antes), *no mesmo ponto (um circuito)* — o trecho sai
> do ponto e volta para ele sem passar duas vezes pelo mesmo lugar — ou
> *outro ponto no mapa*: toque onde o trecho deve terminar, e a busca procura
> o trecho de X km que liga os dois pontos e que mais gente usaria. O ponto
> final é um losango preto que dá para arrastar, e a busca na tela se refaz
> sozinha. A garantia de cada trecho passa a ser *do máximo possível entre os
> dois pontos* (ou *num circuito*). Pontos longe demais para o comprimento
> pedido, ou um circuito sem espaço para voltar, dão um aviso em vez de uma
> linha.

Sem ponto final, nada muda: a busca livre e a busca só com ponto de partida
devolvem os mesmos trechos que na v96, bit a bit (160 de 160 buscas conferidas
lado a lado, e a seção 12 do `test-maxseg.mjs`).

**Motor (`energy-worker.js`, `maxDensitySegment`).** Novo campo opcional
`anchorEnd` na mensagem `maxseg` (célula da grade de busca, só junto com
`anchor`); igual a `anchor` = circuito. A busca cresce duas pernas, uma de cada
ponto (no circuito, as duas do mesmo ponto), e só dá um passo se a linha ainda
puder fechar dentro do comprimento (comprimento + passo + distância pelas
células livres até a outra ponta ≤ o teto). As pontas são unidas por um A*
pelas células que nenhuma perna usou, com o custo do passo abatido pelo calor
(entre os caminhos quase mais curtos, ganha o mais quente); se a união não
cabe, a perna mais longa recua 1, 2, 4… células e tenta de novo. Candidatos:
o crescimento simples, os 8 primeiros passos de cada ponta, as travessias das
árvores de menor resistência a partir dos dois pontos e as sementes. Cada nível
de esforço guarda os seus 4 melhores, refaz a união deles com quatro pesos de
calor (`MAXSEG_JOIN_KAPPAS`) e pole o melhor com trocas locais — trocar uma
célula, desviar de um passo, cortar uma curva — sem passar do teto
(`polishClosed`): é o que gasta a folga entre o comprimento pedido e o teto
nas células quentes ao lado da linha. Como cada nível só acrescenta, mais
esforço continua nunca pior pelo critério da própria busca.

**Garantia.** Um teto próprio (`closedCeiling`), também uma prova (nota FIXED
END no worker): uma célula a distâncias D_S e D_E dos pontos só cabe na linha
entre as posições D_S e comprimento − D_E; vale o menor de três limites
"quanto peso cabe a partir de d" (de cada ponta e das duas ao mesmo tempo),
cada um resolvido exatamente pelo guloso dos mais quentes. Ele não sabe que um
circuito precisa voltar por outro caminho, então num circuito ao longo de um
corredor só o piso fica folgado — é garantia, não estimativa.

**Qualidade, contra a enumeração exata** (grades 6×6, 24 campos por caso):
entre dois pontos, pior caso 0,887 (células quadradas) e 0,842
(retangulares), média 0,98; circuitos, pior 0,906 e 0,889, média 0,98 — antes
do polimento e das uniões refeitas o pior caso entre dois pontos era 0,52.
Tempo numa grade de 400×400 células de 30 m, esforço 1: 40–150 ms para 3 km,
120–420 ms para 6 km; esforço 8, até ~1,6 s.

**Erros** (cada um com a sua frase no painel, nunca uma volta silenciosa à
busca sem ponto final): `anchor_end_alone`, `anchor_end_blocked`,
`ends_too_far (X m)` (mostra as duas distâncias em km), `end_unreachable`,
`no_circuit`.

**Painel (`app/maxseg.js`, `index.html`, `app/i18n.js`).** A linha *E
terminando em* só aparece com o ponto de partida marcado; o rótulo do
ponto de partida vira *Começando em*. Escolher *outro ponto no mapa* espera o
toque (no celular a folha sai da frente); Esc ou cancelar sem ter tocado volta
ao que estava. O ponto final é levado à célula livre mais próxima como o de
partida (o resultado avisa), segue o ponto de partida (sai junto com ele) e
não entra em pacotes, arquivos de configuração nem links. Estado:
`state.maxsegEndMode` (`free` | `loop` | `point`), `state.maxsegEnd`. A
ajuda de 3C.c ganhou um parágrafo sobre o ponto final.

**Testes.** `test-maxseg.mjs` seção 12: qualidade e teto contra a enumeração
exata (entre pontos e circuitos, células quadradas e retangulares), os ajustes
de forma ligados, dois corredores unidos, vários trechos com o tubo e a
diversidade, esforço nunca pior (64 buscas) e teto que não depende do esforço,
`anchorEnd` nulo igual à busca só com partida, todos os erros e comprimentos
absurdos (1e7, Infinity). e2e: passo novo `i.maxseg-ends` (circuito, Esc
voltando ao circuito, ponto final tocado, volta a "qualquer lugar", e o ponto
final saindo junto com o de partida).

## v96 — 2026-12-12

> **Mapas minimalistas de volta.** Os dois mapas de fundo da CARTO (*OSM
> minimalista preto* e *OSM minimalista branco*) passaram a mostrar só um
> aviso "API KEY REQUIRED" no lugar das ruas: desde 25 de setembro de 2026 a
> CARTO só serve esses mapas com uma chave. O simujaules agora manda a chave
> e as ruas voltam.

- `app/map.js`: `CARTO_KEY` (uma chave do plano gratuito) vai como `?key=` nas
  URLs de `carto-dark` e `carto-light`. Sem ela a CARTO responde 200 com um
  PNG de aviso — nada falha, por isso o problema não aparecia em erro nenhum.
  Conferido nos dois estilos, em tile normal e `@2x`: com a chave vem o mapa,
  e o `Access-Control-Allow-Origin: *` continua lá (a imagem de compartilhar
  recarrega cada tile pela própria URL, chave inclusa).
- A chave é pública por natureza (vai em toda requisição de tile, como em
  qualquer mapa no navegador). Os outros mapas de fundo (OSM, Esri) não
  mudam; a CSP já permitia `*.basemaps.cartocdn.com`.
- Tiles antigos com o aviso que estejam no cache do navegador não voltam: a
  URL nova (com `?key=`) é outra.

## v95 — 2026-12-12

> **Faixa de cores do alcance em 3D.** Com a camada *Alcance (% dos
> pontos)* ligada, *3D. Cores e legenda* mostra dois campos novos,
> **alcance mín. (%)** e **alcance máx. (%)**. Com máx. 30, por exemplo,
> todas as cores vão de 0% a 30% e o que passa disso fica com a cor do topo
> — bom para ver diferenças entre lugares que poucos pontos alcançam. A
> legenda sobre o mapa diz "≥ 30%". Como a faixa da energia, vale depois de
> **Aplicar**, e **Voltar ao automático** volta a 0–100%.

Só exibição: nenhum cálculo é refeito e nenhum número muda — o valor sob o
ponteiro continua sendo a parcela que o cálculo contou.

- `reachRangePct()` (`app/render.js`) lê os dois campos: valores presos a
  0…100, vazio = a ponta da escala inteira, e uma faixa que não sobe (máx. ≤
  mín.) é ignorada inteira — o mapa e a legenda voltam a 0–100%. A faixa vira
  pontos (× K / 100) para o `userMin`/`userMax` do pintor de campos. Um lugar
  que nenhum ponto alcança continua transparente com qualquer faixa; os que
  passam de uma ponta fixada ficam com a cor dessa ponta, e a legenda marca a
  ponta com "≤" ou "≥".
- A legenda sobre o mapa (e a da imagem de compartilhar) lê a faixa com que a
  imagem foi PINTADA (`state.reachRange`), não os campos — o que está escrito
  é o que está desenhado, mesmo antes de Aplicar.
- Os campos ficam em `#reach-range-row`, que só aparece com a camada ligada e
  com o que mostrar; com a camada desligada a linha some e os valores ficam
  guardados. Entram na configuração salva, no resumo "escala fixa" de 3D e no
  pacote (`metadata.jsonld` → `viz.reach = {min, max}`).

**Testes.** `e2e/smoke.mjs` `g.reach-layer` agora confere, pixel a pixel na
imagem do mapa: com máx. 30% todo lugar a partir de 30% tem a cor do topo;
com 20–60% as duas pontas têm uma cor cada e o meio nenhuma delas; os lugares
transparentes não mudam; a legenda e o valor sob o ponteiro; a faixa
invertida ignorada; "Voltar ao automático"; a linha escondida com a camada
desligada; e a faixa indo e voltando num pacote.

## v94 — 2026-12-12

> **Mapa de alcance, e um painel com menos texto.** Há uma camada nova no
> botão de camadas do mapa: **Alcance (% dos pontos)**. Depois de um cálculo
> de densidade com limite de energia, ela pinta em cada lugar quantos por
> cento dos pontos de referência chegam até ali dentro do limite — de 0%
> (nenhum) a 100% (todos), sempre na mesma escala. Passe o ponteiro (ou toque)
> para ler "60,0% · 18 de 30 pontos". Sem limite de energia todo lugar ligado
> aos pontos lê 100%, e o aplicativo avisa. No painel, as explicações longas
> foram para trás do **?** ou para as dobras de detalhes: os fatos do terreno
> cabem numa linha, as frases de "nada carregado ainda" somem até haver o que
> dizer, e o texto visível caiu para menos da metade.

**De onde vem o número.** A densidade por vários pontos já contava, em cada
célula, quantos pontos de referência a alcançaram dentro do limite — é o
`energyCount` que divide a energia média. A camada mostra essa contagem
dividida pelo número de pontos do cálculo (K, incluindo os que não puderam
ser usados). Nada é recalculado, e nenhum motor mudou: `energy-worker.js`, o
wasm e o servidor em Rust seguem byte a byte como na v93. No modo ida e volta
conta o ponto que faz as duas pernas dentro do limite.

**Onde mora.** `lib/reach.js` (novo; puro, no precache): `packReachCount`
(Uint8/16/32 conforme K), `reachDiffCount`, `reachPercent`,
`reachPercentRaster`, `reachCountFromPercent`. `app/run.js` guarda
`state.lastResult.reach = { refs, count, limited, unconstrained, difference }`
— `null` quando o resultado não traz a contagem. `app/render.js`
(`displayedReach`, `applyReachOverlay`, `reachNotice`) pinta a camada só
enquanto ela está ligada, com a paleta escolhida, 0% transparente, escala
fixa 0…K. Camada `reach`, pane `reachPane`, logo acima da energia na ordem
padrão; uma ordem de camadas salva por uma versão anterior ganha a camada
nova no lugar certo (`reconcileLayerOrder` em `app/map.js`), sem perder a
ordem que a pessoa escolheu. Visibilidade e opacidade entram na configuração
salva. A legenda sobre o mapa, o valor sob o ponteiro e a legenda da imagem
de compartilhar seguem o campo de cor que está POR CIMA (energia ou alcance);
a legenda do painel continua sendo a da energia.

**Comparação ruas × terreno livre.** O cálculo guarda três contagens — pelas
ruas, pelo terreno livre e a diferença (pontos que só chegam pelo terreno
livre) — e a camada acompanha o seletor "o que mostrar". Pelas ruas o alcance
NÃO é interpolado para fora delas: uma contagem interpolada deixaria de ser
um número inteiro de pontos, então fora das ruas a camada fica em 0%.

**Quando não há alcance.** Resultado de um ponto só (não há pontos de
referência), densidade seguindo o grafo das ruas, cálculo feito no servidor
de cálculo (o formato de resposta do `/density` não foi mexido) e pacote
gravado antes da v94: a camada não desenha e a linha de estado diz por quê.
Antes de qualquer resultado ela diz que o alcance vem depois de um cálculo de
densidade.

**Pacote e imagens.** O pacote ganha `reach.tif` (Float32, em porcento; e
`reach_unconstrained.tif` nas comparações) e `outputs.reach` no
`metadata.jsonld` (unidade, pontos de referência, se havia limite). Ao
reabrir, a contagem é recuperada do porcento de forma exata até K = 65 535
(conferido em todas as contagens de doze valores de K; `reachCountFromPercent`
recusa um arquivo que não seja uma contagem inteira, e acima de 65 535 pontos
o pacote reaberto fica sem a camada). A exportação das imagens renderizadas inclui
`reach_rendered` quando a camada está ligada.

**Painel mais enxuto** (só exibição — nenhum número mudou):

- 2B, pontos: a explicação de como marcar partida e chegada foi para um **?**
  ao lado das coordenadas.
- 2C, par de pontos: a linha solta sobre onde o resultado aparece entrou no
  **?** da própria opção.
- 1A, terreno: uma linha ("4,77 × 3,01 km · célula 4,9 × 5,3 m") e uma dobra
  *Detalhes do terreno* com o tamanho em células, a célula em graus e a
  origem.
- 3B, frases: a linha com os parâmetros usados foi para dentro da dobra de
  detalhes; os avisos ficaram mais curtos, e o de "os pontos mudaram desde o
  cálculo" passou a sair junto dos outros avisos.
- Títulos dos grupos de arquivos (configuração, pacote, dados de entrada) e a
  dica da janela de camadas encolheram para uma linha curta; "Maior custo
  médio" perdeu o parêntese "(média entre os pontos de referência)".
- Linhas de estado vazio ("nenhum terreno carregado", "nenhuma rua", "—"…)
  ficam escondidas enquanto não têm nada a dizer (classe `.empty-note`, posta
  por um observador em `app/guide.js`; o texto continua no HTML, para leitores
  de tela e para o teste de ponta a ponta).
- No celular todo **?** é um círculo de 28 px (era uma pílula de 28 × 44 px,
  herdada da altura mínima dos botões); a área de toque segue com 44 px.

Medido no desktop, em português, com todas as seções abertas depois de um
cálculo de densidade: de 22 blocos de explicação à vista (1 293 caracteres,
40 linhas) para 14 (605 caracteres, 21 linhas). Como a página fica depois do
cálculo, sem abrir nada: de 875 para 437 caracteres.

**Testes.** `test-pool-merge.mjs` ganhou a seção do alcance (contagem igual
com 1 ou 3 fatias e entre JS e wasm32, limites da contagem, ida e volta do
porcento). `e2e/smoke.mjs` ganhou `d.reach-says-so`, `g.reach-layer`,
`m.net-density-reach`, `n.graph-reach-says-so` e
`u.saved-layer-order-gains-reach`, e os passos de equivalência entre tamanhos
de pool agora exigem `reach.tif` idêntico. Contra a v93, os arquivos de dados
exportados que já existiam não mudaram.

## v93 — 2026-12-11

> **Trechos a partir de um ponto que você escolhe.** Em *3C.c — Trecho que
> mais gente usaria* há agora a linha *Começando ou terminando em*: toque em
> **Escolher um ponto no mapa**, toque no mapa, e a busca passa a responder
> "qual trecho de X km, saindo daqui, mais gente usaria?". Pedindo vários
> trechos, cada um sai do ponto por um caminho diferente. O ponto aparece
> como um losango branco que dá para arrastar — a busca que está na tela se
> refaz sozinha — e **Tirar o ponto** volta à busca livre. A garantia de cada
> trecho passa a ser *do máximo possível a partir do ponto*.

Uma linha não tem sentido de percurso: "sair de" e "chegar em" são a mesma
busca, por isso um controle só. Sem ponto escolhido, nada muda — a busca livre
devolve os mesmos trechos, bit a bit (conferido pelo `test-maxseg.mjs` e, no
navegador, pelo e2e contra a v92).

**Motor (`energy-worker.js`, `maxDensitySegment`).** Novo campo opcional
`anchor` na mensagem `maxseg`: o índice (linha × largura + coluna) de uma
célula da grade de busca. `undefined`/`null` = busca livre; qualquer outro
valor que não seja uma célula livre da grade devolve `anchor_blocked`. Com
âncora, o crescimento é de UMA ponta só (`path[0]` é a âncora) e os candidatos
vêm de três famílias, todas avaliadas pela mesma regra de seleção da busca
livre: os 8 primeiros passos seguidos do crescimento guloso de sempre; as
TRAVESSIAS — galhos de uma árvore de caminhos de menor "resistência" (custo
do passo = comprimento × ε ÷ (ε + densidade)) que alcançam o comprimento
pedido, ordenados pelo que recolhem e espaçados entre si; e as SEMENTES — as
células mais quentes ao alcance, abordadas pelo galho da árvore e depois
crescidas. Em mapa esparso (média geral < metade da média das células com
passagem) entra uma segunda árvore, com ε menor, que é a que encontra um
corredor distante: num teste com o único corredor a 40 células do ponto, a
busca recolhe 20.177 dos ≈ 20.000 possíveis (com uma árvore só, 89%).
`maxseg-effort` acrescenta travessias e sementes ao fim das mesmas listas —
mais esforço nunca dá resultado pior.

**A garantia continua sendo uma prova.** O teto de um trecho que sai do
ponto: cada célula ao alcance pesa no máximo uma diagonal (meia, na âncora) e,
para toda distância *d*, as células a *d* ou mais do ponto (distância pelo
terreno livre, em 8 vizinhos) somam no máximo `alvo + diagonal − d + meia
diagonal` — um caminho que foi até *d* já gastou *d* para chegar. As
restrições são encaixadas (uma família laminar), então encher as células mais
densas primeiro dá o máximo exato desse programa. É mais apertado que o teto
da busca livre porque o que está longe do ponto quase não conta. Com vários
trechos, o teto é recalculado sobre o campo que aquela busca leu (já sem os
tubos dos trechos anteriores), como na busca livre.

**Página.** `state.maxsegAnchor` guarda o ponto em latitude/longitude; a
busca o converte para a célula da grade de busca em que ele cai. Se essa
célula é água, barreira ou sem dado, vale a célula livre mais próxima
(`nearestAllowedCell`, em `lib/maxseg-coarsen.js`; até 1 km, ou 8 células
de busca se isso for mais) e uma linha a mais no resultado diz a que
distância; sem nenhuma ao alcance, a mensagem pede outro ponto. O ponto é uma escolha da pessoa: sobrevive a um
novo cálculo, some quando o terreno muda e **não** entra no pacote exportado,
no arquivo de configuração nem no link de compartilhar. Enquanto se escolhe,
o toque no mapa não mexe em A, B nem nos pontos de referência; *Esc* ou o
mesmo botão cancelam. No celular a folha desce para o toque e volta em
seguida.

**Tempo.** Numa grade de 1500 × 1500 células de 30 m (medido em Node): 5 km,
0,17 s (livre: 0,66 s); 20 km, 1,7 s (livre: 2,2 s); cinco trechos de 20 km,
6,7 s (livre: 10,5 s); esforço 8, 20 km, 3,1 s (livre: 15,9 s).

**Testes.** `test-maxseg.mjs` ganhou a seção 11 (qualidade e teto contra
enumeração exata a partir da âncora, em grade quadrada e anisotrópica; o teto
contra uma recomputação independente, cujo guloso é conferido por força
bruta; corredor distante; vários trechos com e sem diversidade; esforço;
muros; âncoras inválidas; alvo maior que o mapa) e a 10b
(`nearestAllowedCell`). O e2e ganhou o passo `i.maxseg-anchor` (escolher,
cancelar com Esc, um toque, cada trecho começa a menos de uma célula do
ponto, tirar o ponto devolve a busca livre idêntica). Não medido: aparelho
de verdade — a escolha do ponto foi conferida em Chromium, em tamanho de
celular (com toque) e de computador (clique, arrasto, ponto sobre máscara).

## v92 — 2026-12-11

> **Interface revista: do primeiro toque ao resultado, em palavras e números
> de gente.** Quem chega pela primeira vez vê um cartão com *Experimentar o
> exemplo* — um toque carrega um terreno pequeno, marca a partida e calcula.
> A partida e a chegada viraram **A** e **B**, que dá para arrastar; o botão
> de calcular diz o que falta quando está apagado. O resultado chega como
> frase (*51,7 kJ · 2,45 km até a chegada*), com uma legenda no próprio mapa
> que mostra os kJ das duas pontas da escala e o valor do lugar tocado. A
> paleta padrão agora vai do escuro ao claro. Os indicadores de 3B viraram
> duas frases que se preenchem (*Com até 200 kJ, 95% das pessoas alcançam
> pelo menos 40.000 outras*) e a busca de trechos, uma pergunta. Dá para
> **compartilhar** o resultado como imagem e, nos terrenos de exemplo, como
> link que refaz o cálculo. A ajuda abre com três frases, um desenho e o
> botão do exemplo. No celular, o painel é uma folha que mostra o resultado
> sem cobrir o mapa. Os números seguem o idioma da página (vírgula decimal em
> português) e o vocabulário ficou mais simples: terreno, ruas, partida,
> chegada, limite de energia.

Nenhum motor mudou: `energy-worker.js`, `graph-engine.js`, os módulos wasm e
o backend são os da v91, e os arquivos de dados de um pacote exportado
(campos, rotas, máscaras) saem byte a byte iguais — conferido pelo e2e contra
a v91 (só o `metadata.jsonld`, que guarda a paleta, e as imagens mudam).

**Três módulos novos no fim da cadeia de `app/`** (28–30, só exibição):
`app/guide.js` (os três passos, o resumo de uma linha de cada grupo, os
grupos abertos lembrados em `simu-groups`, as explicações "?", o cartão de
boas-vindas e o exemplo de um toque, a altura da folha no celular),
`app/legend.js` (a legenda no mapa, o valor sob o ponteiro ou do último
toque, a entrada do resultado) e `app/share.js` (imagem e link). `app.js`
passa a importar `app/share.js` primeiro.

**Primeira visita.** `#welcome-card` aparece enquanto `simu-welcomed` não
está gravado e não há terreno; some de vez com qualquer resposta ou quando um
terreno chega por outro caminho. *Experimentar o exemplo* (`runExampleTour`)
carrega o Entorno da Água Preta (~2 MB), marca a partida na célula válida
mais perto do centro e aciona o cálculo de sempre. O mesmo botão está na
abertura da ajuda.

**Pontos.** A e B são marcadores arrastáveis; um toque com os dois já
marcados move o mais próximo. Com ruas carregadas o marcador vai para a
célula de rua em que o cálculo de fato começa (antes ficava no lugar do
toque). Os campos mostram latitude e longitude (com ponto decimal em qualquer
idioma — é o que os aplicativos de mapa leem ao colar); a célula da grade
fica em `data-cell`.

**Resultado.** A linha de estado e `#result-meta` dizem o resultado em kJ e
km, na ordem em que a pessoa pergunta; os detalhes técnicos (tempo, passagens
máximas) vêm depois. `fmtNum`/`fmtKJ`/`fmtKm`/`fmtDuration`/`fmtSci` em
`app/i18n.js` são o único caminho de número para a tela. Seguem com ponto: os
CSVs, o `metadata.jsonld`, coordenadas e os `placeholder` dos campos
numéricos. Nenhum número novo de energia foi criado — tudo o que a legenda e
as frases mostram é lido do campo que o motor devolveu.

**Paleta.** Padrão `CET_L8` (era `cmo_phase`, cíclica: o mesmo tom nas duas
pontas da escala). O seletor ganhou um grupo de sugeridas; quem já tinha
escolhido uma paleta continua com ela.

**3B — Quem alcança quem.** Duas frases com os campos dentro delas
(`#kpi-ek`, `#kpi-k`, `#kpi-ej`, `#kpi-j`). O alvo da primeira frase começa em
1.000.000 ou, se o recorte tem menos de 4 milhões de pessoas, em um quarto da
população arredondado para um algarismo (`defaultReachTarget`), e acompanha
a população até alguém digitar o seu; alvo maior que a população ganha um
aviso com o botão *Usar N*. Mexer nesses campos só reavalia o que está em
memória, como antes. Explicação e ajuste fino ficam num bloco recolhido.

**3C.c — busca de trechos.** A pergunta é a frase (*Qual trecho de N km mais
gente usaria?*); as opções de busca ficam recolhidas. A linha de resultado
começa pelo número que importa e mantém `L = … km`, a célula (`~N m`) e o
piso garantido.

**Compartilhar.** *Salvar imagem* compõe um PNG do mapa como está na tela
(camadas visíveis na ordem e opacidade em que aparecem, A/B, rota, legenda,
resultado e créditos das fontes). *Copiar link* existe só para os terrenos
de exemplo: `#ex=<exemplo>&a=<lat,lng>&b=<lat,lng>&mode=…` mais os parâmetros
que diferem do padrão. Um link é entrada de fora: cada valor é conferido
contra o controle que ele ajusta, e só esses controles são tocados (nunca
URLs nem a fonte do cálculo). Só o exemplo pequeno abre sozinho; os outros
perguntam antes de baixar.

**Ajuda.** Abertura com três frases, um desenho e o botão do exemplo; os 21
tópicos viraram blocos recolhidos. Os scripts inline do `index.html` não
foram tocados (os hashes da CSP seguem valendo).

**Letra e toque.** Piso de 13 px no texto do painel, alvos de 44 px no
toque, os grupos numerados com nomes simples (os códigos 1A–3D ficam, porque
a ajuda e as mensagens se referem a eles).

**Textos.** ~270 strings revistas em PT e EN (DEM → terreno, rede → ruas,
fonte/destino → partida/chegada, orçamento → limite de energia, bundle →
pacote, backend → servidor de cálculo, segmento → trecho), com os textos de
reserva do HTML sincronizados.

**e2e.** O harness passa a simular uma visita de retorno (o cartão tem o
grupo novo `u`, 4 passos), lê a célula dos pontos em `data-cell`, usa
`CET_L4` como paleta não padrão e interpreta números no idioma da página.
79/79.

## v91 — 2026-12-06

> **Busca de segmentos: célula da busca, esforço e um piso garantido.** A
> busca de segmentos (3C.c) ganhou dois controles e um número novo no
> resultado. *Célula da busca (m)*: o tamanho dos blocos de pixels cuja média
> a busca enxerga — em branco continua automático; um valor maior suaviza o
> mapa antes de traçar a linha (pistas paralelas e ruído de um pixel viram um
> corredor só). *Esforço da busca* (1× a 8×): mais pontos de partida, nunca
> com resultado pior pelo critério da própria busca. E cada linha agora diz
> **"garante ≥ X% do máximo possível"** — um piso comprovado, não uma
> estimativa: nenhuma linha contínua daquele comprimento colhe mais que a
> soma exibida ÷ X%.

**O que já existia.** A busca sempre rodou sobre a média de blocos de pixels,
mas o tamanho do bloco era escolhido sozinho: o menor que cabe num teto de
4 M de células — ou seja, a resolução do próprio DEM em mapas pequenos. Não
havia como pedir um bloco maior, e o resultado não dizia quão perto do melhor
possível a heurística tinha chegado.

**Célula da busca.** O fator de engrossamento passa a ser o maior entre o
automático e `round(célula ÷ célula do DEM)` (`lib/maxseg-coarsen.js`
`pickMaxsegFactor`, que agora concentra essa escolha e é testada). Só
engrossa: um pedido mais fino que o automático não pode ser atendido, e a
linha de resultado diz a célula usada. Menos de 4 células ao longo do
comprimento alvo continua recusado, com a mensagem dizendo o que mudar.
Correção que veio junto: nos canais de viagens, a média por bloco dilui um
corredor pelo fator (uma rua de um pixel que leva 10% das viagens vale 10%/f
num bloco f×f), então o percentual do rótulo estava subestimado em DEMs
grandes, onde o engrossamento automático já agia. O rótulo agora multiplica
pelo fator — é a fração das viagens que cruza a célula inteira; com fator 1
nada muda.

**O piso garantido.** O problema é NP-difícil, então não há como prometer o
ótimo; dá para *certificar* o resultado contra um teto que nenhuma linha
ultrapassa. O teto (`bound`, em `maxDensitySegment`): a soma de uma linha é
Σ densidade × peso por célula, com os pesos somando o comprimento e cada um
no máximo uma diagonal; e uma linha de comprimento ≤ alvo + uma diagonal cabe
numa janela de tamanho conhecido. Logo ela nunca colhe mais do que colheria
se pudesse cobrir as células mais quentes de uma mesma janela, mesmo cortada
em pedaços (uma mochila fracionária por janela, janelas sobrepostas, o máximo
entre elas). O rótulo mostra a soma da linha ÷ teto, arredondada para baixo.
Como ler: é justo em campos de corredores (um corredor reto e uniforme dá
97%) e folgado em campos de manchas espalhadas que nenhuma linha contínua
une; os expoentes de forma o reduzem de propósito, pois trocam densidade por
retidão. Com vários segmentos, o teto de cada um é o do campo que restou
depois dos anteriores (e, com espaçamento, o do campo ponderado que aquela
busca enxergou). Num campo sintético de rede com 4 M de células os pisos
ficaram entre 63% e 88%.

**Esforço da busca.** O padrão parte de até 24 sementes; o esforço e leva a
24·e. As sementes extras vêm depois das do padrão e de uma receita única
(reserva 8× maior, metade da separação, empates por índice), então a lista de
um esforço maior começa pela de um menor — e como uma semente posterior só
substitui a melhor quando é estritamente melhor, mais esforço nunca piora o
resultado na ordem da própria busca (alcançou o comprimento alvo; depois, a
pontuação penalizada). Essa ordem não é a soma bruta: com os expoentes de
forma ligados, o piso exibido pode cair um pouco. O custo é proporcional. No
campo sintético acima, 8× melhorou a pontuação em 0,07% — ali o padrão já
estava perto do seu melhor; o caso em que o esforço decide (mais manchas
quentes isoladas que sementes, com um corredor longo ao lado) está nos
testes: o piso sobe de 13% para 85%.

**Sem custo no padrão.** Com os controles no padrão a busca é a mesma de
antes, bit a bit (mesmos caminhos e somas em quatro cenários de 1 a 100
segmentos); o teto acrescenta de 1 a 4% ao tempo (medido direto: 45 ms numa
busca de 1,1 s, 114 ms numa de 12 s com 100 segmentos), porque as janelas
são guardadas e só as tocadas por um segmento são refeitas.

**Testes.** `test-maxseg.mjs`: o teto nunca fica abaixo do ótimo exato
(enumeração), coincide com um recálculo independente no campo que cada busca
leu — depois do descascamento e do peso de espaçamento, isto é, nenhuma
janela guardada fica desatualizada —, esforço ausente ≡ 1 ≡ valores
inválidos, mais esforço nunca pior em 48 execuções, o campo-isca, e o
seletor de fator. `e2e/smoke.mjs` ganhou o passo `i.maxseg-cell-effort`.

## v90 — 2026-12-05

> **Viagens dentro do orçamento, pelo terreno livre.** Num cálculo de
> densidade com *Fluxo par-a-par* e *Comparar com cenário sem rede*, o seletor
> *Canal exibido* (3C) ganhou um canal: as viagens que cabem no orçamento
> **sem a rede**, sobre suas rotas de terreno. É a mesma contagem do canal de
> importância, feita no terreno — então a busca de segmentos (3C.c) acha os
> corredores que o próprio relevo carregaria, para comparar com os que a rede
> carrega. A linha de contagens mostra quantas viagens são.

**O que faltava.** O cálculo com comparação já tinha dois canais de viagens:
*viagens dentro do orçamento* (pela rede) e *demanda latente* (pelo terreno,
só as que a rede não atende, com a folga aplicada). Não havia como ver, no
mesmo cálculo, todas as viagens que o orçamento permite pelo terreno — a
demanda latente tira de propósito as que a rede já atende, então seus
segmentos mostram onde falta ligação, não por onde o relevo levaria as
pessoas.

**O canal.** *Viagens dentro do orçamento — pelo terreno livre* conta toda
viagem entre referências cuja energia pelo terreno é ≤ o orçamento por viagem
— o mesmo orçamento do canal de importância, sem folga e sem exclusão — e soma
a rota de terreno de cada uma. Vale a identidade: viagens pelo terreno =
viagens atendidas pela rede + demanda latente com folga 1 (o terreno nunca
custa mais que a rede). O canal só aparece depois de um cálculo com
comparação; num cálculo sem rede, *viagens dentro do orçamento* já é essa
contagem.

**Como é calculado.** O cenário de terreno já rodava uma contagem (a demanda
latente); agora roda duas na mesma passada. Os dois motores ganharam uma
segunda contagem opcional, sempre sem máscara: `pairBudget2` na mensagem do
worker (`energy-worker.js` `densityField`, opção `pair.budget2`) e
`Params.pair_budget2` no motor Rust (`Acc.pair_flow2` / `pair_count2`,
`accumulate_pair` e `accumulate_pair_round` com um alvo a mais). Cada
contagem zera o rascunho de passagens antes de semear, então as duas são
independentes e a primeira sai idêntica com ou sem a segunda. No formato do
módulo WebAssembly são mais duas saídas, sempre as últimas; `/density` do
backend nativo continua sem saída de fluxo. Custo: uma caminhada a mais sobre
as células exploradas por referência e 4 B/célula a mais por worker no
cenário de terreno — `densityPoolSize`, `wasmJobBytes` e `densityEngine`
passam a receber o **número** de contagens (0, 1 ou 2).

**Na página.** `state.lastResult.pairFlow` ganhou `terrain` (fração das
viagens por célula) e `pairsTerrain`; o seletor tem a opção nova, oferecida só
quando o campo existe; o rótulo do segmento diz "das viagens que cabem no
orçamento pelo terreno livre". Trocar de canal continua sendo só uma nova
visualização dos vetores guardados.

**Verificado.** `test-worker-pool.mjs` (seção 6): nos modos ida, volta e ida
e volta, com 8 e 16 direções, a segunda contagem é idêntica à de um cálculo
que a pede sozinha, a primeira não muda, densidade, energia e matriz ficam
iguais bit a bit, e as fatias de um pool somam o cálculo único.
`test-pair-flow.mjs` (g): contagem pelo terreno = entradas da matriz de
terreno dentro do orçamento = atendidas pela rede + latentes com folga 1.
`wasm/test-wasm.mjs`: 8 casos novos, contagens idênticas entre o módulo e o
motor JavaScript; `engine32.wasm` e `engine64.wasm` conferidos no Chromium.
O passo `m.net-density-pairflow` do teste de navegador roda a página nos dois
motores e compara os três canais e seus segmentos.

## v89 — 2026-12-05

> **Segmentos espalhados pelo mapa.** A busca de segmentos (3C.c) ganhou
> *espaçamento entre segmentos (km)*. Pedindo vários segmentos curtos, eles se
> amontoavam no mesmo bairro, lado a lado e ponta com ponta. Com o
> espaçamento ligado, depois de cada segmento encontrado a busca dá menos peso
> à densidade perto dele, e os seguintes tendem a cair em outras partes do
> mapa. É um peso, não uma zona proibida: um corredor bem mais denso ainda
> entra de perto. 0 = desligado, o comportamento de antes.

**O que acontecia.** Com *nº de segmentos* > 1 a busca zera a densidade num
tubo de ±2 células ao redor de cada segmento achado e roda de novo. Isso só
impede o segmento seguinte de repetir a mesma pista: num campo com um bairro
quente, os N primeiros segmentos curtos saem todos dali — a rua ao lado, a
continuação do mesmo corredor.

**O peso.** Com espaçamento `R` > 0, o campo que a BUSCA lê é a densidade
(já com os tubos zerados) × `w(d)`, onde `d` é a distância ao segmento já
encontrado mais próximo e `w(d) = min(1, d ÷ R)`: nada em cima de um segmento
anterior, peso cheio a partir de `R`. A distância é em linha reta no mapa
(transformada de distância *chamfer* de 8 vizinhos, a ~8% da euclidiana), não
ao longo de rota, e ignora máscaras de propósito. Duas vezes mais denso a
meio espaçamento empata com um corredor distante — por isso é um peso, não
uma exclusão.

**Só na busca.** O peso entra na escolha das sementes, na pontuação dos
passos, no *lookahead* e na escolha entre as partidas. A densidade mostrada de
cada segmento continua sendo a integral da própria linha sobre o campo sem
peso, e o segmento 1 é o mesmo com e sem a opção. Com 0 (ou um segmento só) a
busca lê o mesmo vetor de antes: resultado idêntico, bit a bit. A ordem dos
segmentos deixa de ser "do mais denso para o menos denso" — leia a densidade
média de cada um.

**Uso.** Bom ponto de partida: 2 a 5 vezes o comprimento alvo. O custo é uma
passada sobre a janela ao redor de cada segmento achado. Vale para qualquer
canal exibido em 3C (todos os trajetos, viagens dentro do orçamento, demanda
latente).

**Verificado.** `test-maxseg.mjs`: num campo com um bairro quente e um
corredor distante, sem a opção os quatro segmentos saem do bairro; com ela o
segundo vai para o corredor distante e o terceiro para a rua do bairro mais
longe do primeiro (par mais próximo entre os três primeiros: 600 m → 1800 m);
as somas conferem com a integral da linha sobre o campo sem peso; 0 ≡ ausente;
um corredor bem mais denso ainda vence de perto. O passo `i.maxseg-spacing` do
teste de navegador roda a página real.

## v88 — 2026-12-05

> **O modo grafo avisa que não tem fluxo par-a-par.** Com *Usar grafo viário*
> (1B) ligado, o cálculo ignorava a opção *Fluxo par-a-par* (2B) sem dizer
> nada, e a busca de segmentos (3C.c) respondia "calcule um campo de
> densidade/passagens primeiro" logo depois de um cálculo. Agora há um aviso
> embaixo da opção, e a busca de segmentos diz que o resultado na tela é do
> modo grafo. Para usar as duas, desligue o modo grafo e calcule de novo.

**O que acontecia.** O fluxo par-a-par e a busca de segmentos trabalham sobre
o campo em grade. No modo grafo o cálculo roda no grafo viário e o resultado é
vetorial: `readPairFlowOpts` devolve "desligado", o seletor *Canal exibido*
não aparece e não há campo de passagens em grade para a busca. Nada disso era
dito: a caixa continuava marcada, e a mensagem da busca dava a entender que
nenhum cálculo tinha sido feito.

**O que mudou.**

- **2B** — com a caixa do modo grafo marcada, um aviso aparece embaixo de
  *Fluxo par-a-par* (`#pair-graph-note`, ligado e desligado por
  `syncGraphModeUI`). A caixa mantém o estado: volta a valer quando o modo
  grafo é desligado.
- **3C.c** — com um resultado do modo grafo na tela, a busca responde com a
  causa (`maxseg.need_raster`) em vez da mensagem genérica. A condição é a
  mesma do seletor de canal (`state.lastGraphResult && graphModeActive()`).
  Antes, se um resultado em grade mais antigo ainda estivesse em cache, a
  busca rodava sobre ele — um campo que o mapa não estava mostrando. Agora
  recusa.

Nenhum cálculo muda. O passo `n.graph-pairflow-says-so` do teste de navegador
confere o aviso, a mensagem e que a busca não inicia nenhum trabalhador.

## v87 — 2026-12-05

> **Fluxo par-a-par no motor WebAssembly.** A opção *Fluxo par-a-par* (2B) da
> v86 rodava só no motor JavaScript. Agora usa o motor WebAssembly quando ele
> está ligado em 2C, como o resto da densidade: o mesmo resultado, viagem por
> viagem, em cerca de metade do tempo com 8 direções (×1,45 com 16). Nada
> muda na interface. O backend nativo (Localhost/Nuvem) continua sem essa
> saída — com a opção ligada o cálculo fica nos trabalhadores do navegador.

**O que mudou.** O acumulador do fluxo par-a-par foi portado para o motor
Rust (`backend/src/main.rs`): `Acc::accumulate_pair` (ida / volta) e
`Acc::accumulate_pair_round` (ida-e-volta) repetem o que o
`densityField` do `energy-worker.js` faz — o teste de viagem é a própria
amostra da matriz (f32; no ida-e-volta, o predicado de orçamento da densidade
e o total arredondado a f32), o peso 1 no destino sobe pela(s) mesma(s)
árvore(s), movimentos longos carimbam as células varridas, e a densidade já
foi guardada antes (o percurso reusa o `passes` de rascunho). Como o motor
WebAssembly é esse arquivo compilado, os dois módulos (`engine32.wasm`,
`engine64.wasm`) foram reconstruídos.

**Formato.** Só o caminho do WebAssembly (`compute_density_acc`) recebe a
opção: `pairBudget` e `hasPairExclude` nos parâmetros, a máscara de exclusão
como último array do corpo (`refs × células da matriz` bytes), e duas saídas
a mais no fim — as contagens `u32 × N` e o número de viagens contadas. O
`POST /density` do backend não muda em nada (mesmos bytes de entrada e de
saída), e o cálculo com *Fluxo par-a-par* continua pulando o backend nativo.

**No aplicativo.** `densityEngine` deixou de devolver "JavaScript" quando a
opção está ligada; a escolha de motor, o tamanho do pool e a estimativa de
tempo continuam lendo o mesmo `readPairFlowOpts`. `wasmJobBytes` conta os
4 B/célula das contagens. `wasm-worker.js` monta o pedido, lê as duas saídas
e, como sempre, devolve a fatia ao motor JS se o módulo falhar.

**Correção no motor JS.** Com orçamento por viagem infinito (o aplicativo
nunca envia; só chamadas diretas ao motor), um destino não alcançado passava
no teste `E <= orçamento` e recebia peso fora da área que o motor limpa entre
referências. O teste agora exige energia finita, nos dois motores.

**Medido.** Chromium 158, um trabalhador, relevo sintético de 800×800 células,
24 referências, metade das 552 viagens contadas — JS → WebAssembly: 6,1 →
3,0 s (ida, 8 direções, ×2,0), 11,3 → 7,8 s (ida, 16 direções, ×1,45), 11,4 →
6,0 s (ida-e-volta, ×1,9). O `engine64.wasm` dá os mesmos números do
`engine32.wasm` (3,3 / 7,6 / 6,6 s). A opção em si custa perto de 10% do
cálculo no WebAssembly.

**Verificado.** `wasm/test-wasm.mjs` ganhou 14 casos de densidade com fluxo
par-a-par (ida, volta, ida-e-volta, máscara de exclusão, 16 direções, portais
+ rede, orçamento total, referência fora da grade, fatias do pool, sem matriz,
orçamento infinito) — contagens e número de viagens idênticos aos do motor JS,
diferença zero —, um caso em modo maximize (a saída é omitida nos dois
motores) e a conferência de que uma máscara de tamanho errado cai no motor JS
com o erro dele. `test-worker-pool.mjs` (seção 6) cobre o orçamento infinito.
O Node 22 do repositório não compila o `engine64.wasm`, então a suíte só roda
o `engine32.wasm`; os dois módulos foram conferidos à parte no Chromium, em
sete casos (ida, volta e ida-e-volta, com e sem máscara, 8 e 16 direções,
orçamento infinito, grade 300×211): diferença zero nas contagens e na matriz.
No teste de navegador, o passo `m.net-density-pairflow` agora roda a página
nos dois motores e exige as mesmas imagens e as mesmas contagens.
`backend/test-backend.mjs` segue em paridade: o `/density` não mudou.

## v86 — 2026-12-05

> **Segmentos de importância e intervenções.** O cálculo de densidade ganhou a
> opção *Fluxo par-a-par* (2B): conta as viagens entre pontos de referência que
> cabem num orçamento de energia e soma a rota de cada uma. O mapa passa a
> mostrar quais trechos carregam as viagens que as pessoas conseguem fazer, e
> a busca de segmentos (3C.c) aponta o trecho mais importante. Com *Comparar
> com cenário sem rede* aparece também a **demanda latente** — as viagens que
> a rede não atende e o relevo permitiria — e o bloco de acessibilidade (3B)
> diz quanto do alcance que o terreno permite a rede entrega. Roda no
> navegador, com o motor JavaScript.

**A pergunta.** A densidade comum soma as rotas de cada referência até *todas
as células* alcançáveis: pesa área, não gente, e não tem orçamento de viagem.
Para "quais trechos importam" a métrica útil é quanta gente alcança quanta
gente com um orçamento fixo de energia. Com a amostragem do censo cada
referência representa a mesma população, então contar pares de referências é
contar pares de pessoas a menos de uma constante.

**O que é contado.** Uma *viagem* é um par ordenado origem → destino de
referências em células diferentes. Ela conta quando a sua energia — o valor da
matriz de acessibilidade no modo do cálculo; no modo ida-e-volta, o total do
circuito — é ≤ o orçamento por viagem. Cada viagem contada deposita peso 1 na
célula de destino, e o peso sobe pela mesma árvore de caminhos mínimos que a
densidade usa (as duas árvores, no ida-e-volta; movimentos longos carimbam as
células que varrem, como nos passes). O campo final é o número de viagens
contadas que cruzam cada célula, exibido como fração das viagens contadas.

**Demanda latente** (cálculo com comparação). O cenário de terreno livre agora
também devolve a matriz, e conta só as viagens que cabem em *orçamento ÷
folga* pelo terreno **e** passam do orçamento pela rede — as que a rede já
atende entram numa máscara de exclusão. A folga (padrão 1,2) existe porque a
rota pelo terreno é um ideal físico: uma ligação real custa mais. Folga 1 é o
teto físico.

**Na interface.**

- **2B** — *Fluxo par-a-par*, com *orçamento por viagem (kJ)* e *folga do
  terreno ×*.
- **3C** — seletor *Canal exibido*: todos os trajetos (a densidade de sempre),
  viagens dentro do orçamento (importância), demanda latente. Trocar de canal
  só redesenha o que está em cache; nunca recalcula. A linha abaixo dá as
  contagens e avisa quando o orçamento por viagem passa do orçamento do
  cálculo (as árvores são cortadas antes: a contagem vira piso).
- **3C.c** — a busca de segmentos roda sobre o canal exibido, e o resultado
  lê-se direto: "em média x% das viagens dentro do orçamento passam por cada
  trecho".
- **3B** (cálculo com comparação) — os mesmos KPIs no terreno livre, o alcance
  médio na rede e no terreno com a fração que a rede entrega, e quantas
  viagens só o terreno permite: o teto do que qualquer ligação nova pode
  acrescentar. O CSV por referência ganha `terrain_count_E1`,
  `terrain_acc_pop_E1` e `terrain_count_E2` — referência com contagem baixa
  na rede e alta no terreno é limitada pela rede; com as duas baixas, pelo
  relevo.

**Onde roda.** No motor JavaScript, no navegador, qualquer que seja a fonte de
computação escolhida: o backend nativo e o motor WebAssembly (que é o mesmo
código) não têm essa saída. `readPairFlowOpts` é lido pelo cálculo, pela
estimativa de tempo e pela escolha de motor, para os três concordarem. As
fatias do pool devolvem contagens `Uint32` — inteiros exatos, somados no
mesmo `createSlotMerger` dos outros acumuladores — e cada trabalhador reserva
4 B/célula a mais (`densityPoolSize`). A mensagem do motor ganhou
`pairBudget` e `pairExclude`, pelo construtor único (`lib/run-message.js`).
Com a opção ligada, densidade, energia e matriz saem bit a bit iguais às de
um cálculo sem ela.

**O que não faz.**

- O canal de importância mede *uso*, não *perda*: um trecho muito usado com
  uma alternativa barata ao lado importa menos do que parece. O uso é o
  limite superior; para confirmar, desenhe uma barreira sobre o trecho (1C),
  recalcule e compare os KPIs. A confirmação automática fica para depois.
- Todas as referências pesam o mesmo. Isso só é "pessoas" com a amostragem do
  censo; com pontos postos à mão é contagem de pares de pontos.
- A demanda latente diz por onde as viagens recuperáveis passariam no terreno
  livre, não quanto custa construir ali. Para testar uma ligação, desenhe-a
  (portal ou rede) e recalcule.
- Não entra no pacote exportado, não roda em modo grafo e não existe no
  backend nativo.

**Medido.** No motor JS, 600×600 células e 32 referências com todas as 992
viagens contadas, a opção custa +2% (ida, 8 direções), +7% (ida, 16 direções)
e +5% (ida-e-volta) no tempo do cálculo; o custo maior é ficar fora do motor
WebAssembly. `test-worker-pool.mjs` (seção 6) compara o campo com o traçado
de rota viagem a viagem nos três modos, com máscara de exclusão, em fatias e
com 16 direções; `test-pair-flow.mjs` refaz o cálculo com comparação no motor
e confere que os campos e as matrizes contam as mesmas viagens; o passo
`m.net-density-pairflow` do teste de navegador roda a página real (na grade
de ruas de teste, com folga 1,1: 5 das 30 viagens cabem em 40 kJ pela rede,
4 são demanda latente). Com o roteiro anterior do teste de navegador rodado nas duas
árvores, todas as imagens, camadas vetoriais e GeoTIFFs dos 71 passos saem
iguais; mudam só os textos do painel e da ajuda e a lista de parâmetros
gravada nos pacotes (quatro controles novos).

## v85 — 2026-11-21

> **O mar do FGB não depende mais do Overpass.** Na v84 o botão *Puxar água do
> FGB* buscava o litoral no Overpass para barrar o mar, e essa consulta falhava
> com frequência — a máscara entrava sem o mar, só com o aviso em laranja.
> Agora o mar vem de um terceiro arquivo do projeto (os oceanos do mundo
> inteiro como polígonos, derivados do litoral do OSM), lido como os outros
> dois: só os bytes da janela, sem Overpass. O botão *Puxar água do OSM* não
> muda.

**De onde vem.** `world-sea.fgb` é o produto "water polygons" do
osmdata.openstreetmap.de (FOSSGIS): o `osmcoastline` fecha o
`natural=coastline` do OSM em polígonos de oceano, resolve a orientação e
recorta em ladrilhos que se sobrepõem 0,001°. São 53.330 polígonos, 1,28 GB em
FlatGeobuf com índice espacial. O `build-viario.py --sea` do amora baixa o zip
(909 MB) e converte com um `ogr2ogr` (86 s); o job semanal de lá publica no
bucket e espelha no R2, como os outros FGBs. É mundial porque o produto já é:
recortar a América do Sul só economizaria armazenamento — o navegador lê
apenas os bytes da janela.

**No app.** `loadFgbWater` abre um terceiro stream (`WATER_SEA_FGB_URL`) em
paralelo com áreas e rios, e cada polígono de mar entra como mais um corpo
d'água, preenchido pelo mesmo par-ímpar de um lago. Sai a consulta de litoral
ao Overpass (`fetchOsmCoastlines`) e, com ela, a varredura no caminho do FGB —
a varredura continua sendo o que o pull do OSM usa.

- **Cada feição é um corpo próprio.** Os ladrilhos se sobrepõem de propósito;
  um par-ímpar único sobre dois polígonos sobrepostos cancelaria a faixa de
  sobreposição de volta para terra.
- **Só quando pode haver mar** (regra da v84, mantida): DEM sem célula válida
  a 100 m ou menos não consulta a camada de mar.
- **Falha não derruba o pull** (idem): se a camada de mar não puder ser lida,
  a máscara entra sem o mar e avisa na linha de status e na linha de resumo
  ("sem o mar: o mar (se houver) NÃO está barrado"). Um stream que morre no
  meio não deixa meio oceano: só entra o que veio de um stream completo.

**Diferença para o pull do OSM.** Fora das células da própria linha de costa
as duas máscaras são iguais. Nelas diferem por construção: a varredura do OSM
barra toda célula que a costa toca; o polígono barra a célula cujo CENTRO está
no mar (a regra de qualquer lago). Na janela larga de Fortaleza são 1.384
células, todas sobre a linha.

**Medido** com o arquivo convertido aqui, lido por faixa de bytes (HTTP Range)
como o navegador faz:

- Fortaleza, contra o gabarito da v84 (polígono de terra do litoral do OSM):
  janela larga e 300 janelas aleatórias, todas idênticas célula a célula fora
  da linha de costa — 0 células de mar abertas, 0 de terra barradas.
- Emendas entre ladrilhos: 336 janelas de 300 × 300 células (a 1″ e a 1/9″)
  centradas em cantos de ladrilho em mar aberto, nenhuma célula sem marcar.
- Custo por janela: Fortaleza inteira (0,35° × 0,30°) é 1 feição, 4
  requisições, 40 kB; Rio 485 kB, Salvador 926 kB (58 mil vértices).
- Mar + áreas d'água do FGB, contra o nível do mar do FABDEM (h = 0):
  Fortaleza 99,6%, Belém 99,3% (lá é tudo área d'água: a baía fica rio acima
  do litoral do OSM), Rio 98,7%, Santos 90,6% (o resto é mangue, que o FABDEM
  achata a 0 e o OSM mapeia como terra — igual ao pull do OSM).

- Página real, biblioteca flatgeobuf real, áreas e rios do R2 de verdade e o
  `world-sea.fgb` servido na URL que o app pede, num DEM FABDEM de Fortaleza
  (1260 × 1080): 641.682 células barradas, nenhuma de mar aberta, 4
  requisições (40 kB) à camada de mar, nenhuma ao Overpass, 3,4 s.

Harness de navegador, grupo **t** refeito (5 passos, 71 no total): o pull do
FGB barra o mar inteiro a partir de dois polígonos SOBREPOSTOS, sem nenhuma
consulta ao Overpass; bate com o pull do OSM fora da linha de costa; sobrevive
à camada de mar ilegível avisando (e descarta o polígono que chegou antes da
falha); e nem pede a camada de mar num DEM de planalto.

**Ordem de publicação.** O arquivo precisa estar no ar antes desta versão:
sem ele, quem está no litoral recebe a máscara sem o mar e o aviso. Quando
isto foi escrito ele ainda não estava publicado — tudo acima usou uma cópia
local servida por HTTP Range, não o arquivo hospedado.

## v84 — 2026-11-19

> **O mar entra na máscara de água.** Em DEM de litoral — o caso que acusou
> foi Fortaleza — a máscara de água deixava o oceano transitável. Eram dois
> defeitos. O botão **Puxar água do FGB** não trazia litoral nenhum: o mar
> inteiro ficava aberto. E o **Puxar água do OSM** deixava um canto do mar sem
> barrar sempre que a costa faz uma ponta (em Fortaleza, o canto nordeste).
> Agora os dois botões barram o mar inteiro e produzem a mesma máscara. No FGB
> o litoral vem de uma consulta leve ao OSM; se ela falhar, a máscara entra
> sem o mar e avisa em laranja. Em DEM longe do mar nada muda.

**Por que o mar importa.** O FABDEM guarda o mar como terreno VÁLIDO a
exatamente 0 m (não como nodata): sem máscara, o oceano é uma planície
transitável. Numa janela de 0,35° × 0,30° em volta de Fortaleza são 616.123
células de 1.360.800 (45%).

**1. Varredura do litoral (pull do OSM): o canto que nenhuma linha vê.** O mar
não é polígono no OSM — é o lado direito das linhas `natural=coastline` — e a
máscara o preenche com duas varreduras (por linha e por coluna), em que cada
cruzamento com a costa define mar/terra dali em diante. Uma célula cuja linha
**e** cuja coluna não cruzam a costa em lugar nenhum não era classificada por
nenhuma das duas. Numa costa convexa isso é um canto inteiro da grade: em
Fortaleza, ao norte do ponto mais ao norte da costa × a leste do ponto mais a
leste (a ponta do Mucuripe). Medido com o litoral real do OSM (123 ways, 1.597
nós) em grade de 1″: num enquadramento típico da cidade (810 × 443 células)
ficavam abertas 36.260 de 254.420 células de mar (14%); em 400 janelas
aleatórias, 67 das 318 que contêm costa saíam erradas, com 2.167.403 células
de mar abertas no total. Agora essas células tomam o estado das linhas
cruzadas vizinhas (a linha de cima/baixo e a coluna da esquerda/direita, por
maioria, empate vira mar) — célula a célula, de modo que além do fim de um
litoral interrompido a costa segue reta em vez de alagar ou secar o bloco.

**2. Só cruzamentos dentro da grade.** A consulta por bbox devolve cada way
de costa que toca o DEM com a geometria INTEIRA, então fora da grade o litoral
são pontas soltas: o way que traz o próximo cruzamento de uma coluna pode não
ter vindo. A varredura confiava nesses cruzamentos de fora, e um deles (a
perna de volta de um espigão na borda norte, com o trecho de praia seguinte
num way não devolvido) pintava uma coluna inteira como "mar" — uma parede de
1 célula cortando a terra de cima a baixo (275 células numa grade de 802 ×
275; 1 das 318 janelas). Cruzamentos fora da grade agora são ignorados; as
linhas que ficam sem cruzamento caem na regra 1, que só usa dado completo.

Validação das duas regras contra um gabarito independente (polígono de terra
fechado pelo interior, preenchimento par-ímpar; coincide com o FABDEM em
99,99% das células de mar): 2.000 janelas aleatórias, 1.569 com costa, todas
idênticas célula a célula fora da linha de costa. Repetido com o litoral
girado e espelhado nas 8 orientações (mar ao norte, sul, leste, oeste…): 1.807
janelas, todas exatas; a varredura antiga errava 318 delas (18%).

**3. Pull do FGB: faltava o litoral.** Os FlatGeobufs de água trazem áreas e
rios, mas não a linha de costa — lacuna documentada desde a v66 ("em DEM
costeiro use o OSM"), só que silenciosa: em Fortaleza o pull marcava 32.321
células de lagoas e rios e deixava abertas as cerca de 610 mil de mar. Agora o pull
pede ao Overpass só as linhas `natural=coastline` da extensão do DEM (a
consulta mais leve que existe — o litoral de uma cidade são algumas centenas
de nós), em paralelo com os dois FGBs, e passa pela mesma varredura do pull do
OSM. Duas regras preservam a razão de ser do FGB (não depender do Overpass):

- **Só quando pode haver mar:** um DEM sem nenhuma célula válida a 100 m ou
  menos não tem costa, e o Overpass nem é consultado (o planalto de São Paulo
  segue sem tocar nele). Os 100 m são folgados de propósito: cobrem a
  ondulação do geoide de qualquer litoral sul-americano, então até um DEM em
  altitude elipsoidal que chega ao mar passa.
- **Falha não derruba o pull:** se a consulta falhar ou estourar o tempo
  (15 s no servidor, 20 s no cliente), a máscara entra assim mesmo, sem o
  mar, com aviso em laranja na linha de status e — permanente — na linha de
  resumo da máscara ("sem litoral: o mar (se houver) NÃO está barrado").

Um FlatGeobuf de litoral ao lado dos de água (no `build-viario.py` do amora)
tiraria essa dependência: trocaria `fetchOsmCoastlines` por um terceiro
`fgbStream`.

**Uma implementação só da varredura.** `app/water.js` mantinha uma segunda
cópia assíncrona da varredura do mar (para não travar a aba), sem teste e
sincronizada à mão com `lib/water-raster.js`. Agora a varredura é um gerador
(`seaSweepSteps`) que pausa entre linhas: `fillSeaFromCoastlines` o esgota de
uma vez e o app o esgota em fatias de tempo — o código testado é o que roda
na página. (O `fillRingsEvenOddChunked` das áreas continua espelhado à mão.)

Miudeza: a linha de status dos dois pulls dizia "Água do OSM: N células
barradas" também para o FGB; agora diz "Máscara de água: N células barradas".

Testes: `test-water-raster.mjs` passa de 20 para 50 verificações (cabo com
canto cego nas 4 rotações, ilha e lago com os 4 cantos, litoral interrompido,
parede por cruzamento de fora, máscara pré-marcada, gerador ≡ função); o
mesmo arquivo contra a `lib/` da v83 falha em 15. O harness de navegador
ganha o grupo **t** (5 passos, 71 no total): um DEM de litoral em que os dois
pulls têm de barrar o mar inteiro e gerar a mesma máscara byte a byte, o FGB
tem de sobreviver à falha do litoral avisando, e não pode consultar o
Overpass num DEM de planalto. Na árvore da v83 o grupo falha como esperado
(OSM: 1.710 de 21.465 células de mar abertas; FGB: todas as 21.465). Os 66
passos anteriores dão relatório idêntico antes e depois, salvo o hash dos
textos de dica (a dica do botão do FGB mudou) e o resumo do próprio changelog.

Não verificado contra o serviço real: o Overpass não é alcançável do ambiente
onde isto foi feito, então a consulta de litoral foi exercitada só com
respostas enlatadas; o litoral real de Fortaleza usado nas medições veio da
API do OSM (mesmos ways, mesma geometria).

## v83 — 2026-11-10

> **Densidade reprodutível.** A densidade com 3 ou mais workers e o motor
> WebAssembly agora dá sempre o mesmo resultado, bit a bit — antes os últimos
> dígitos das passagens podiam variar entre duas rodadas idênticas. Sai também
> o encanamento do antigo modo "maximizar energia", que já não tinha controle
> na tela. Duas correções pequenas: o **número de direções** e o **string
> pulling** agora são lembrados entre sessões e entram no arquivo de
> configuração exportado (antes, importar uma configuração podia calcular com
> outra vizinhança), e mudar o número de direções atualiza na hora a
> estimativa de tempo. Fora isso, nada muda nos cálculos.

**Densidade em pool reprodutível bit a bit.** Cada worker do pool devolve os
acumuladores crus da sua fatia de referências e a página os somava **na
ordem em que as fatias chegavam**. Soma em ponto flutuante não é associativa:
com 3 ou mais fatias o total dependia de qual worker terminava primeiro. No
motor WebAssembly (densidade acumulada em f64) o `passes.tif` exportado saía
com 2–3 hashes diferentes em 20 rodadas idênticas (3 workers, 8 e 16
direções); o motor JS não variava nesses tamanhos (suas fatias somam sem
arredondamento) e o `energy.tif` nunca variou. Agora a soma é sempre na
ordem das fatias (`lib/pool-merge.js`): a fatia que chega adiantada espera
as anteriores, e só os seus três vetores ficam retidos — o worker dela já foi
encerrado, então a memória retida é parte do que o `densityPoolSize` já
orçava para aquele worker (16 B/célula no JS, 20 no wasm, contra 38 e 69
orçados); nenhum pool mudou de tamanho. Depois da correção: um único hash por
configuração em todas as rodadas. Com 1 ou 2 workers o resultado é o de
antes. Novo `test-pool-merge.mjs`: todas as permutações de chegada de 3 e 4
fatias reais (JS e wasm32) dão os mesmos bits, e a soma antiga na ordem de
chegada difere em 4 de 6 e 22 de 24 permutações nos dados do wasm.

**Configuração completa: direções e string pulling.** Os dois controles da
v57 que mudam o que uma rodada calcula e mostra — `#n-dirs` (4–128
direções) e `#string-pull` — iam para o `metadata.jsonld` dos bundles, mas
não estavam em `PERSIST_IDS`: não eram lembrados entre recargas nem entravam
em "Exportar configuração" (grupo 0). Exportar com 32 direções, zerar e
importar de volta deixava o app no padrão, e a rodada seguinte calculava
números diferentes dos que o arquivo descrevia. Agora os dois são
persistidos e exportados como os demais parâmetros (e a configuração
embutida nos bundles os leva também). O `#use-wasm` continua fora, de
propósito: é uma escolha por dispositivo. No mesmo caminho, `maxWorkers`
passa a ser lido do próprio campo — um "0" nunca alterado voltava como
campo vazio depois de exportar e importar. E `#n-dirs` entra na lista de
controles que recalculam a estimativa de tempo: ela já dependia das
direções (custo, memória por worker, motor e tamanho do pool), mas só era
refeita quando outro campo mudava. Achados pelo novo harness de navegador
(`e2e/`), que agora falha se um controle alterado não voltar pela
importação da configuração, e se trocar as direções não atualizar a
estimativa.

**Sai o encanamento dormente do "maximizar".** O modo de maximizar energia
(custos invertidos, mais o caminho de custo máximo por DP em camadas) não
tem controle na interface desde ~v36, mas o app ainda lia
`document.getElementById("maximize")?.checked` em sete módulos — sempre
`false`, com todo o código por trás inalcançável. Removidos: as leituras de
`#maximize`/`#maximize-length`, os ramos mortos no despacho do cálculo, na
estimativa de tempo e na escolha de motor, a sincronização do painel, o
tratamento na importação de bundle (um `maximize: true` importado é
ignorado, como já era na prática) e três textos (`param.maximize`,
`param.max_length`, `param.budget.maximize_title`). Ficam, de propósito: os
motores (`energy-worker.js`, `graph-engine.js`, backend e wasm) continuam
implementando o modo, com seus testes; as mensagens e requisições seguem
levando `maximize: false, maximizeLength: 0` como constantes; e o
`metadata.jsonld` do bundle mantém o campo `maximize: false` (esquema
inalterado). O README e o `llms.txt` deixam de anunciar o modo.

**Mensagem de execução com um só construtor.** O `energy-worker.js` assume
um valor padrão, em silêncio, para qualquer chave que falte na mensagem
`kind: "run"` — um remetente que esquece um campo não falha, calcula outra
coisa. A mensagem era escrita à mão em três lugares (o app, o servidor MCP e
o harness do censo), e o `CLAUDE.md` admitia que nenhum teste pegava a
divergência entre eles. Agora os três chamam `lib/run-message.js`
(`buildRunMessage` e `densitySliceMessage`), que é estrito: toda entrada tem
de ser dada (`null` para "nenhum") e entradas desconhecidas são erro. Novo
`test-run-message.mjs`: as chaves que o construtor envia têm de ser
exatamente as que o worker lê, nos dois sentidos, e nenhum remetente pode
escrever o literal à mão. As mensagens do MCP saem idênticas; a do censo
ganha as chaves que antes ficavam no padrão do worker (resultado da densidade
idêntico bit a bit em quatro configurações).

## v82 — 2026-11-10

> **Arrumação por dentro.** A seção "Histórico de versões" da Ajuda agora é
> lida do `CHANGELOG.md` na hora em que você a abre, em vez de vir embutida
> na página (a página encolhe ~30% e o service worker ~85%). E o código do
> app, que era um arquivo único de 13 mil linhas, foi dividido em módulos por
> assunto. Nada muda nos cálculos nem nos resultados — conferido de ponta a
> ponta, byte a byte, contra a versão anterior.

**Changelog em fonte única.** O histórico vivia em três lugares mantidos à
mão — este arquivo, a seção recolhida da Ajuda (`index.html`, 748 linhas) e
o comentário de histórico do `sw.js` (714 linhas, baixadas por todo
cliente). Agora só existe aqui: o resumo curto que a Ajuda mostra é a
citação (`>`) logo abaixo de cada título, e o texto técnico vem depois. Os
71 resumos que estavam no `index.html` foram trazidos para cá por script e
conferidos um a um contra o original (texto e marcação). A Ajuda busca
`./CHANGELOG.md` na primeira vez que a seção é aberta e o renderiza com
`lib/changelog.js` (módulo puro: escapa o HTML antes de aplicar negrito,
itálico e código — as únicas marcações aceitas); sem rede, o arquivo vem do
precache do service worker, e se a leitura falhar aparece um link para o
arquivo. `index.html` 190 → 131 kB, `sw.js` 64 → 11 kB. Novo
`test-changelog.mjs`: o título mais recente tem de ser o `VERSION` do
`sw.js`, toda versão precisa do resumo, e nenhuma marcação além das três
passa.

**Módulos compartilhados (`lib/`) no lugar das cópias à mão.** O `app.js` não
pode ser importado pelo Node, então os testes e as ferramentas headless
carregavam cópias manuais das funções puras dele, mantidas em sincronia por
disciplina — a gravidade local (`G_SP`) estava escrita em dez arquivos. Essas
funções agora moram em módulos ES puros (sem DOM, sem `state`) que o app, os
testes, o `census/`, o `mcp/` e os harnesses de `docs/` importam: `cost.js`
(`G_SP`, `flatEqSpeed`, `deriveCost` — o `readCost()` do app só lê os campos
e chama `deriveCost`), `ref-energy.js` (`refEnergyKJ`, `deadband`),
`dem-smoothing.js` (`smoothHeightsInPlace`), `water-raster.js`,
`census-sampler.js` e `maxseg-coarsen.js`. Os corpos das funções foram
movidos literalmente; nos dois casos em que uma função misturava leitura de
campos com conta (`readCost`, `refEnergyKJ`), o antigo e o novo foram
comparados bit a bit (1 002 conjuntos de parâmetros e 2 000 trajetos
aleatórios, zero diferenças). Seguem como cópias, por o `energy-worker.js`
ser um script clássico: `v2Edge` (`test-worker-pool.mjs`), `epsEstimate`
(`test-energy-v2.mjs`) e a tabela de curvas (`test-maxseg.mjs`). O
`lib/package.json` só diz ao Node que são módulos ES e não é publicado.

**`app.js` dividido em 27 módulos (`app/`).** O `app.js` (13 006 linhas, 302
funções de topo) vira só o ponto de entrada; o código passa a morar em
`app/`, um módulo ES por assunto, na ordem em que já estava: `i18n`, `panel`,
`boot`, `map`, `state`, `compute-source`, `dom`, `dem`, `network`, `bridges`,
`draw`, `water`, `network-view`, `graph-mode`, `points`, `run`, `kpi`,
`maxseg`, `render`, `refgeom`, `engines`, `cloud`, `estimate`, `colormaps`,
`geotiff`, `grid`, `bundle`. Continua sem build: o navegador importa os
módulos nativamente. A divisão foi mecânica — cada módulo é uma fatia
contígua do arquivo antigo, literal; as únicas edições são as linhas de
`import` geradas, o prefixo `export` nas declarações usadas por outro
módulo, quatro *setters* (uma ligação importada é somente leitura:
`setActiveColormap`, `setLayerOrder` e os dois ganchos de idioma) e o
reposicionamento de um bloco de quatro funções e dois comentários. A ordem
de execução do código de topo (mapa, painéis, `state`, os
`addEventListener`) é a mesma de antes, garantida por uma corrente: o
primeiro `import` de cada módulo é o seu antecessor, e o `app.js` importa o
último. Verificado de três formas: (1) reparse independente — os 413
comandos de topo e os 3 313 comentários dos módulos, concatenados, são os do
arquivo original, na mesma ordem; (2) um roteiro de 24 passos no Chromium
(campo de/para/ida-e-volta, caminho, top-N, densidade com e sem WebAssembly
em 8 e 16 direções, KPIs, segmento de densidade máxima, estilo, exportar e
reimportar o bundle), com hash de cada imagem, rota e GeoTIFF exportado —
relatório idêntico byte a byte antes e depois da divisão, e a única
diferença para a v81 é o próprio histórico de versões; (3) o mesmo roteiro
sobre a saída carimbada do `deploy.sh`, mais a instalação do service worker
(49 de 49 URLs no precache) e a partida offline. O `sw.js` precacheia os 27
módulos, o `deploy.sh` publica `app/*.js` e carimba todo `import` com a
versão, e o `test-app-shell.mjs` confere a corrente, os nomes
importados/exportados e que tudo que a página carrega está no precache e no
deploy.

## v81 — 2026-09-25

> **Viário e água sem custo de download.** Os arquivos do viário e das águas
> passam a vir do Cloudflare R2 (o mesmo servidor do FABDEM), que não cobra
> por download — antes, cada leitura saía paga do Google Cloud. A velocidade é
> a mesma.

**Viário e água servidos do R2 (sem custo de download).** Os FlatGeobuf do
viário e das águas (`south-america-*.fgb`, 0,4–4,5 GB) passam a ser lidos de
`fabdem.pedalhidrografi.co/viario/` (Cloudflare R2, o mesmo bucket do FABDEM)
em vez do GCS: o R2 não cobra egress, e cada byte que o navegador lia do GCS
era pago. Sem mudança de velocidade perceptível (range de 20 MB: 0,7–1,4 s pelo
R2 vs 0,5–0,85 s direto do GCS). Os arquivos acima de 500 MB estão com
`Cache-Control: private`, pra Cloudflare repassar o Range (senão, a cada chave
fria, ela devolvia o arquivo inteiro).

## v80 — 2026-09-22

> **Motor WebAssembly.** A densidade e o campo de fonte única (sem
> destino/top-N) rodam, por padrão, no motor do backend nativo compilado para
> WebAssembly — os mesmos números do Localhost/Nuvem, ~2× mais rápido na
> densidade (8 direções), ~1,5× com 16 e ~1,3–1,5× na fonte única. Qualquer
> falha refaz o cálculo no motor JS. Liga/desliga em 2C; acima de 4 GiB por
> worker, Chrome ≥ 133 e Firefox ≥ 143 usam a versão de 64 bits.

**Motor WebAssembly nos workers do navegador.** A densidade multi-referência
e o campo de energia de fonte única (de/para/ida-e-volta, sem destino nem
top-N) agora rodam, por padrão, no **mesmo motor do backend nativo**
compilado para WebAssembly: `wasm/` inclui `backend/src/main.rs` literalmente
(`include!`), então os números são os do Localhost/Nuvem, sem um terceiro
motor para manter em paridade (a razão por que o motor Wasm antigo, uma
reimplementação separada, saiu na v11). Medido em Chrome 151 e Firefox 155
sobre os DTMs de SP (0,55–8,5 M células): densidade ~2× mais rápida com 8
direções e ~1,5× com 16; fonte única ~1,3–1,5×. O `wasm-worker.js` é um
superconjunto do `energy-worker.js` — rotas, caminho até o destino,
maximizar, modo grafo e interpolação seguem no motor JS, e qualquer falha
do WebAssembly (carregamento, erro de validação, falta de memória) refaz o
mesmo cálculo no JS. Controle em 2C (**Motor WebAssembly nos workers**,
lembrado por dispositivo). Como o worker Wasm usa mais memória por worker,
o pool é dimensionado para o motor escolhido e o app só troca de motor
quando o ganho (workers × velocidade) compensa; acima do orçamento de
memória do navegador fica o motor JS, salvo com "Máx. de workers"
definido. Até 4 GiB por worker (`engine32.wasm`); além disso, Chrome ≥ 133
e Firefox ≥ 143 usam a versão de 64 bits (`engine64.wasm`, Memory64, até
16 GiB — construída com o máximo declarado, sem o qual o Firefox copia a
memória inteira a cada crescimento). A estimativa de tempo modela o motor
Wasm (fator de velocidade + correção online própria) e a barra de progresso
anda pela previsão (o Wasm não reporta progresso durante a chamada). Os
passes podem diferir do motor JS só em empates exatos de custo e a
densidade no 7º dígito (acumulação f64 × f32) — exatamente como o backend
nativo. Backend: `compute_density_acc` (acumuladores crus, para os
parciais do pool), `parse_grid_body` (validação compartilhada) e o
parâmetro opcional `matrixCells` — sem mudança no protocolo HTTP
(`test-backend.mjs` 100/100) —, e as tabelas de arestas longas (≥ 16
direções) passam a seguir a regra do JS: só com ≥ 3 referências por
requisição (fatias do pool com 1–2 referências integram sob demanda;
valores idênticos). Novo `wasm/test-wasm.mjs`: 214 casos, bit a bit
iguais ao worker JS nas duas versões. No app de ponta a ponta (Chrome,
Sampa Centro, 8,5 M células, 6 referências em 3 workers): densidade
61 → 39 s com 16 direções e 33 → 19 s com 8; fonte única 29 → 22 s
(ida) e 53 → 34 s (ida-e-volta).

## v79 — 2026-09-20

> **Celular: folha inferior no lugar da sidebar.** Em telas ≤ 860 px o painel
> vira uma folha ancorada embaixo, com três posições (mínima / meia / cheia) —
> arraste pela alça ou toque nela para alternar. O botão Calcular fica sempre
> visível na cabeça da folha; um toque no mapa recolhe a folha. Pílula de
> status no topo, botões e campos com alvos de toque maiores (≥ 40 px; campos
> com 16 px para o iOS não dar zoom).

**Celular: painel vira folha inferior (bottom sheet).** Em telas ≤ 860 px o
painel lateral deslizante (uma sidebar — impraticável no celular) foi
substituído por uma folha ancorada na borda de baixo, com três posições:
**mínima** (só a alça + o botão Calcular), **meia** (52% da tela, padrão ao
abrir) e **cheia** (deixa uma faixa de 56 px no topo para a pílula de
status; os botões flutuantes do mapa se escondem). Arrasta-se pela alça ou
pela cabeça da folha (encaixa na posição mais próxima ao soltar) e um toque
na alça alterna mínima → meia → cheia. O botão **Calcular** (com a
estimativa de tempo) é movido para a cabeça da folha no celular, então fica
sempre à mão sem abrir o painel — e volta ao lugar de origem no desktop. Um
toque no mapa (marcar origem/destino/referência) recolhe a folha para a
mínima, como antes fechava a gaveta. O hambúrguer ☰ e o pano de fundo somem
no celular (a folha está sempre presente); a pilha de botões da direita fica
localizar (8) / camadas (56) e o popover de camadas abre em 104. A pílula de
status/progresso sai da borda inferior (agora da folha) para o topo,
centralizada, estreita o bastante para não cobrir 🔍 nem localizar.

**Celular: alvos de toque.** Botões e linhas de exemplo com ≥ 40 px de
altura, campos numéricos/selects com 16 px (abaixo disso o Safari iOS dá
zoom na página ao focar), cabeçalhos dos grupos com 40 px, checkboxes de 20
px, botão dos popups de marcador com 40 px; `overscroll-behavior: none`
para não disparar pull-to-refresh arrastando mapa/folha; em retrato o
subtítulo da marca sai para a linha caber. O hash CSP do script inline da
gaveta/folha foi recalculado (o corpo mudou).

## v78 — 2026-09-20

> **Referências editáveis.** Clicar num marcador de referência abre um popup
> com o botão "Remover esta referência"; as sobreviventes são renumeradas. E
> um par desfazer/refazer (↶ ↷, logo abaixo do 🔍 — também Ctrl+Z /
> Ctrl+Shift+Z) percorre o histórico do conjunto de referências: clique no
> mapa, remoção, "Distribuir aleatórias"/censo (o lote inteiro é um passo),
> "Limpar", GeoJSON e importação de bundle. Zera ao carregar outro DEM.

**Referências editáveis.** Clicar num marcador de referência abre um popup
com o rótulo (`ref N · r, c`) e o botão "Remover esta referência" — a
referência sai do conjunto, as sobreviventes são renumeradas e a matriz de
acessibilidade em cache é invalidada (como em qualquer mudança do conjunto).
O clique no marcador não atravessa para o mapa, então inspecionar uma
referência nunca deixa cair outra embaixo dela.

**Desfazer / refazer do conjunto de referências.** Barra ↶ ↷ estilo zoom
estacionada logo abaixo do botão 🔍 (Ctrl+Z / Ctrl+Shift+Z ou Ctrl+Y fora
de campos de texto). Cada operação do usuário sobre o conjunto vira um passo
— clique no mapa, remoção pelo popup, "Distribuir aleatórias" e censo (o
lote inteiro é um único passo), "Limpar referências", carga de GeoJSON e
importação de bundle. A snapshot leva junto o índice QMC, o proxy de
população do censo (`refPopM`) e o campo "N referências" (a carga de GeoJSON
o eleva; desfazer o devolve), e a restauração reconstrói os marcadores
diretamente — um limite reduzido depois da snapshot não corta o que o
desfazer traz de volta. Operações sem efeito (limpar um conjunto vazio) não
entram no histórico; ele zera ao carregar outro DEM (as snapshots indexam
células da grade antiga). O re-snap à rede feito na hora do cálculo segue
fora do histórico de propósito (não é ação do usuário e se reaplica ao que
for restaurado).

## v77 — 2026-08-28

> **Cores dos segmentos viram dado (3C.c).** Cada segmento é colorido pela sua
> densidade média relativa à média do campo, proporcional ao melhor da rodada,
> numa paleta CET selecionável (padrão CET-R1). Trocar a paleta recolore na
> hora, sem recalcular; os ×N exatos seguem nos tooltips. O empilhamento no
> mapa também segue a densidade — o segmento mais denso pinta por cima nos
> cruzamentos.

**Cores dos segmentos viram dado (3C.c).** Em vez de cores arbitrárias por
posto, cada segmento agora é colorido pela sua densidade média relativa à
média do campo, proporcional ao melhor segmento da rodada
(t = razão ÷ razão máxima — o melhor fica no topo da paleta), amostrada de
uma paleta CET selecionável no painel (padrão **CET-R1**, arco-íris
perceptualmente uniforme). Trocar a paleta recolore as linhas na hora
(camada de estilo apenas — sem recomputar, mesma regra do colormap das
rotas); os números exatos (×N da média do campo) seguem no tooltip e na
linha de resultado. A ordem de empilhamento no mapa também segue a
densidade: os segmentos são adicionados em ordem crescente de razão, então
o mais denso pinta por cima nos cruzamentos (a lista de resultado continua
em ordem de posto).

**Infra de deploy (cache-busting).** O deploy do v77 saiu invisível: purges
por URL e até o purge total da zona não alcançavam uma cópia velha do
app.js num tier superior do cache da Cloudflare (edge dava MISS e
re-primava o conteúdo antigo do parent, age 1336 s — medido). O
`deploy.sh` agora carimba as URLs dos assets JS com a VERSION do sw.js na
hora do staging (index.html → `app.js?v=NN` → `energy-worker.js?v=NN` →
`graph-engine.js?v=NN`, precache do SW idem): cada release ganha chave de
cache nova e nenhum purge volta a ser condição de sucesso do deploy. O
sw.js continua sem versão na URL de propósito (o navegador precisa de URL
estável pra detectar updates; já é no-cache). Os fontes no repo mantêm as
URLs limpas — só as cópias staged são reescritas.

## v76 — 2026-08-28

> **Dois consertos.** O knob "nº de segmentos" ficava limitado a 10 por um
> clamp esquecido no app.js (o worker e o input já diziam 100). E os limites
> automáticos por percentil (p90 das passagens, p80 da energia…) agora são
> determinísticos: a amostragem-reservatório usava `Math.random` e cada
> re-render dava um "auto" ligeiramente diferente — agora primeiro render,
> "Atualizar estilo" e "Reset" mostram exatamente o mesmo número.

**Dois consertos.** (1) O knob "nº de segmentos" ficava silenciosamente
limitado a 10: o aumento do teto no v75 atualizou o worker (100) e o `max`
do input, mas esqueceu o clamp do sanitizador em `runMaxseg` — o worker
nunca recebia mais que 10. (2) Os limites automáticos por percentil
("auto = p90" das passagens, p80 da energia, p10…) agora são
**determinísticos**: os três amostradores-reservatório (campo,
passagens-duplas, relevo) sorteavam as 100 mil células com `Math.random`,
então cada re-render calculava um p90 ligeiramente diferente — o primeiro
render, o "Atualizar estilo" e o "Reset" da faixa mostravam números
diferentes para o mesmo campo. RNG de semente fixa: mesmo campo + mesmas
opções → limites bit-idênticos (estatisticamente equivalente).

## v75 — 2026-08-28

> **Segmentos consecutivos não-sobrepostos (3C.c).** Novo knob "nº de
> segmentos" (1–100): a cada segmento encontrado, a densidade é zerada num
> tubo de ±2 células ao redor dele e a busca roda de novo no que sobrou
> (sementes re-sorteadas). Um segmento posterior pode cruzar um anterior
> perpendicular (as células seguem transitáveis, só não rendem nada), mas não
> repassa o mesmo corredor nem a pista vizinha. Cores por posto, estatísticas
> por segmento no resultado e nos tooltips; custo ~linear no nº de segmentos,
> com parada antecipada em campo exaurido.

**Segmentos consecutivos não-sobrepostos (3C.c).** Novo knob "nº de
segmentos" (1–100): depois de encontrar cada segmento, o worker zera a
densidade num tubo de ±2 células ao redor dele e roda a busca de novo no que
sobrou (pool de sementes re-sorteado por segmento — o "topo de densidade"
muda depois de cada descasque). As células continuam transitáveis: um
segmento posterior pode CRUZAR um anterior perpendicular (só não coleta nada
ali), mas não pode repassar o mesmo corredor nem a pista vizinha — teste de
regressão com dois corredores paralelos exige zero células compartilhadas e
distância > 2 células do tubo. Cores por posto (fúcsia → violeta → índigo →
…), estatísticas por segmento na linha de resultado e nos tooltips,
enquadramento do mapa na união. Formato de mensagem ganha `segments`
(campos de topo continuam espelhando o 1º segmento — compatível). Custo
~linear no nº de segmentos (~1,3 s/segmento no pior caso de 4 M células —
o scratch por partida virou carimbo de geração em vez de dois fills O(N),
senão 100 segmentos pagariam ~20 GB de escrita só limpando arrays); num
campo exaurido a busca para antes e retorna menos segmentos.

## v74 — 2026-08-27

> **Segmento de densidade máxima (3C.c).** Depois de um cálculo de
> densidade/passagens, um novo painel encontra um caminho contínuo *simples*
> (que não se cruza) de ~L km (padrão 20) maximizando a soma de densidade (∑
> densidade·metro). É o problema de *orienteering* (NP-difícil), então a busca
> é heurística: partidas múltiplas em células quentes bem espaçadas,
> crescimento auto-evitante pelas duas pontas, lookahead guloso e penalizações
> de forma com knobs no painel — suavidade de curvas (sem ela o objetivo bruto
> premia serpentear em corredores largos) e retidão/anti-ida-e-volta
> (referência global na outra ponta + âncora local + halo de proximidade, que
> impede sair e voltar pela pista vizinha; retidão ρ = corda/comprimento = 1 −
> variância circular dos rumos, exibida no resultado). As penalizações guiam
> só a busca — a soma exibida continua sendo a integral bruta da linha. Busca
> com lookahead limitado ao orçamento restante, escolha gulosa por recompensa
> por metro e seleção com rateio no alvo exato (correções medidas contra
> ótimos enumeráveis; mais sementes/ lookahead que o padrão mediu ≤ 0,7% de
> efeito — não viraram knobs). Campo engrossado automaticamente (média por
> bloco, ≤ 4 M células); uma DP exata sobre *passeios* foi testada e
> descartada (degenerava em vaivém sobre o trecho mais quente). Linha fúcsia
> com contorno escuro, mapa enquadra o resultado; tooltip com comprimento,
> densidade média (×N da média do campo) e célula efetiva. Só
> análise/exibição, DEMs geográficos: nunca recalcula o campo, e some quando o
> resultado é invalidado. Novo `kind: "maxseg"` no worker + `test-maxseg.mjs`
> (qualidade pinada contra enumeração exata de caminhos simples); motores e
> paridade com o backend intocados.

**Segmento de densidade máxima (3C.c).** Depois de um cálculo de
densidade/passagens, o novo painel 3C.c encontra o trajeto contínuo de ~L km
(padrão 20 km) que maximiza a soma de densidade (∑ densidade·metro) sobre o
campo já calculado — a resposta pós-cálculo pra "qual corredor de 20 km
concentra mais passagens?".

- Novo `kind: "maxseg"` no `energy-worker.js`: o resultado é um caminho
  **simples** (nunca repassa célula) por construção — busca gulosa
  auto-evitante com partidas múltiplas (células de alta densidade bem
  espaçadas), crescimento pelas duas pontas e lookahead guloso de 12 passos
  por candidato. É o problema de *orienteering* (NP-difícil), então é uma
  heurística honesta, sem garantia de ótimo global; `test-maxseg.mjs` pina a
  qualidade contra enumeração exata de caminhos simples em grades pequenas
  (≥ 90% do ótimo do próprio objetivo em campo aleatório — o pior caso; em
  campos de corredor, o caso de uso, segue o cume por inteiro).
- A busca pontua cada passo com penalizações de FORMA multiplicativas, todas
  com **knobs no painel 3C.c** (expoentes 0 = desliga) e todas guiando só a
  BUSCA — a soma exibida continua sendo a integral bruta da própria linha:
  - **Suavidade de curvas** (`((1+cos Δθ)/2)^exp` contra a direção anterior
    da perna, dobra na semente acoplada entre as pernas): sem ela o objetivo
    bruto premia serpentear dentro de corredores largos (medido: sinuosidade
    1,41 com 100% de curvas ≥ 90° num corredor de 3 células — o
    "ziggy-zaggy"; com ela: 1,04 e 0%).
  - **Retidão / anti-ida-e-volta** (um expoente, três termos): (a) global —
    variação da distância à outra ponta do trajeto; (b) local — variação da
    distância a uma âncora `janela` metros atrás no trajeto (knob próprio,
    vazio = L/8); (c) **halo de proximidade** — passo que cai a ≤ 2 células
    de um trecho do próprio trajeto mais antigo que ~3 células recebe
    ×0,02^exp (auto-evitação alargada: o segmento não se abraça; carimbos em
    coordenada de arco COM SINAL, senão as duas pernas em passo trocado se
    isentavam mutuamente). Sem os termos locais, um espigão quente sem saída
    virava ida-e-volta pela pista vizinha (medido: 23 células de espigão,
    ρ 0,42); com eles, o espigão é atravessado UMA vez (12 células, ρ 0,72).
  - Na seleção entre sementes vence recompensa × ρ^exp, onde **ρ =
    corda/comprimento = comprimento médio resultante circular dos rumos**
    (= 1 − variância circular; o vetor resultante ponderado por comprimento
    É a corda) — num corredor em U, ρ sobe 0,44 → 0,63 → 0,76 com o knob
    0 → 0,5 → 2. ρ ("retidão") aparece no resultado e no tooltip.
- Três correções de qualidade da busca, todas medidas em campos com ótimo
  enumerável: (a) o lookahead é **limitado ao orçamento restante** (sem o
  teto, perto do fim os candidatos eram ranqueados por recompensa que nunca
  seria percorrida — profundidade 12 pontuava PIOR que 6); (b) a escolha
  gulosa maximiza **recompensa por metro**, não por passo (por passo, a
  diagonal rende 41% mais d̄·len e a busca fazia slalom em qualquer corredor
  com ≥ 2 células de largura — o corredor-teste de 3 células saiu de
  sinuosidade 1,74 para 1,00 exata); (c) a seleção entre sementes **rateia o
  passo final no alvo exato** (parar no primeiro passo que cruza o alvo dava
  até +4,6% de recompensa extra a caminhos ricos em diagonais). Aumentar
  sementes (8→96) ou lookahead (6→48) além dos padrões: efeito medido ≤ 0,7%
  com custo ~linear (1 s → 16 s em 4 M células) — por isso não viraram knobs.
- Uma DP **exata** em camadas sobre *passeios* (só o vaivém imediato
  proibido) foi implementada primeiro e descartada: medido num campo de
  corredores realista, o "segmento de 20 km" dela colapsava em 4 km do
  trecho mais quente percorridos 5× (78% de células repassadas) — invisível
  no mapa. O teste de regressão desse cenário agora exige caminho simples
  espalhado no alvo inteiro.
- O campo é **engrossado automaticamente** (média por bloco, células
  mascaradas/não-finitas fora) até ≤ 4 M células — sem a tabela de pais da
  DP, a resolução ficou muito mais fina (ex.: DTM-SP de 135 M células roda
  a ~30 m em vez de ~175 m). DEMs pequenos rodam na resolução cheia.
- Linha fúcsia **com contorno escuro** (o segmento passa exatamente pelas
  células mais quentes do colormap, onde uma linha fina sumia) e o mapa
  enquadra o resultado ao terminar (`fitBounds`). Tooltip/popup com
  comprimento, densidade média e o ×N sobre a média do campo, tamanho da
  célula engrossada; botão "Remover segmento"; comprimento-alvo persistido.
- A análise usa o canal de passagens exibido (cenário sem restrição incluso,
  após um compare) e a máscara de terreno (nodata + água + barreiras) —
  deliberadamente NÃO a restrição de rede: fora da rede a densidade é zero,
  então cruzar ali custa comprimento sem recompensa e a busca evita sozinha.
  Como as demais rotas, só desenha em DEMs geográficos (lat/long) — num DEM
  projetado a busca recusa com mensagem em vez de desenhar em lugar nenhum.
- Camada de exibição/análise apenas: nunca recalcula o campo, não entra em
  bundles, e é limpa por `cancelActiveCompute()` junto com tudo que deriva do
  resultado/grade atuais. Motores de energia, paridade JS↔Rust e bundles
  intocados (`test-worker-pool.mjs` + `test-backend.mjs` verdes).

## v73 — 2026-08-25

> **Pulls FGB ~25× mais rápidos.** Os FlatGeobufs (viário, água, pontes) agora
> vêm direto do GCS em vez do proxy da Cloudflare, que estrangula ranges
> grandes de objetos não-cacheáveis (medido: 92 s vs 0,6 s no mesmo range de
> 20 MB; um pull de 0,2°×0,2° caiu de 57 s pra 2,3 s). Áreas e rios da água
> baixam em paralelo, e o service worker não intercepta mais `.fgb`.

**Pulls FGB ~25× mais rápidos.** Os três FlatGeobufs (viário 1B, água 1C,
pontes 1D) agora são baixados **direto do GCS** (`storage.googleapis.com`)
em vez do host `telhas.pedalhidrografi.co`: o proxy da Cloudflare não
cacheia objetos acima de 512 MB (o viário tem 4,5 GB) e estrangula ranges
grandes não-cacheáveis — medido: o mesmo range de 20 MB levou **92 s via
telhas e 0,6 s direto** (~150×); um pull de viário de 0,2°×0,2° em SP caiu
de **57 s para 2,3 s** (mesmos 21 requests, mesmos 23,6 MB). CSP e CORS já
permitiam — o census `.fgb` sempre foi servido assim; o telhas segue
servindo os tiles XYZ, onde a Cloudflare ajuda. Bônus: áreas e rios do pull
d'água baixam em **paralelo** (arquivos independentes) e o service worker
deixou de interceptar `.fgb` (cada range pagava lookup + clone de 206 à
toa). Paralelismo por sub-janelas foi medido e **descartado**: sai ~2,5×
mais lento que o stream único (cada fatia re-anda a R-tree e re-baixa lotes
da fronteira; o leitor já baixa os lotes concorrentemente) — o gargalo era
o caminho de serving, não a falta de paralelismo no cliente.

## v72 — 2026-08-24

> **Teto FABDEM 10× maior.** O limite da janela do "Carregar FABDEM" subiu de
> 50 MB (≈ 1°²) para **10°²** (≈ 494 MiB de Float32, ~129,6 M células — na
> casa do teto honesto de RAM do app; use com máquina folgada). Os tetos dos
> pulls FGB derivam dele (v71), então viário, água e pontes sobem pra 10°²
> junto.

**Teto FABDEM 10× maior.** O limite da janela do "Carregar FABDEM" subiu de
50 MB (≈ 1°²) para **10°²** (`FABDEM_MAX_DEG2`; ≈ 494 MiB de Float32,
~129,6 M células — na casa do teto honesto de RAM do app: um DEM de 135 M
células roda a densidade com 1 worker em 16 GB, use com máquina folgada).
Como os tetos dos pulls FGB derivam do teto FABDEM (v71), viário, água e
pontes sobem pra 10°² junto. Botão, ajuda e mensagens atualizados
(≤ ~500 MB / teto ~10°²).

## v71 — 2026-08-24

> **Pulls FGB com o mesmo teto do FABDEM.** Os três pulls de FlatGeobuf
> (viário 1B, água 1C, pontes 1D) agora compartilham um único teto de janela,
> derivado do cap de 50 MB do loader FABDEM (≈ 1°×1°, ~100×110 km em SP) —
> qualquer janela que o "Carregar FABDEM" aceita, os pulls FGB aceitam também.
> O viário/pontes usava um teto 4× mais restritivo (0,25°²).

**Pulls FGB com o mesmo teto do FABDEM.** Os três pulls de FlatGeobuf
(viário 1B, água 1C, pontes 1D) agora compartilham UM teto de janela,
**derivado das constantes do loader FABDEM** (50 MB ÷ 4 B/célula × (1″)²
≈ 1,01°² ≈ ~100×110 km em SP) — qualquer janela que o "Carregar FABDEM"
aceita, os pulls FGB aceitam também, e mudar o cap do FABDEM move o dos
FGBs junto. Antes eram dois tetos à mão que já tinham divergido: 0,25°²
pro viário/pontes (4× mais restritivo que agora) e 1,0°² pra água. A
mensagem de recusa agora diz o teto ("~1°×1°, o mesmo do FABDEM").

## v70 — 2026-08-24

> **Busca de endereços (🔍).** Botão de busca na coluna de controles do mapa,
> abaixo do zoom — typeahead via Photon (komoot), com viés pro que está na
> tela e navegação por ↑/↓/Enter/Esc. Escolher um resultado APENAS centraliza
> o mapa no lugar — sem pino, sem estado (versão reduzida da busca da amora).
> CSP e service worker ajustados pro novo host (`photon.komoot.io`, isento do
> runtime-cache).

**Busca de endereços (🔍).** Botão de busca estacionado na coluna de
controles do mapa, abaixo do zoom — typeahead via
[Photon](https://photon.komoot.io/) (komoot), com viés pro que está na tela,
navegação por ↑/↓/Enter/Esc e atribuição OpenStreetMap. Mesma implementação
da amora, **reduzida de propósito**: escolher um resultado APENAS voa até o
lugar (`flyTo`) — sem pino, sem waypoint, sem estado. Infra: o CSP
(`connect-src`) ganha `photon.komoot.io` e o service worker isenta esse host
do runtime-cache (o cache-first congelaria os resultados de cada consulta).
O `applyTranslations()` ganhou suporte a `data-i18n-placeholder`.

## v69 — 2026-08-24

> **FABDEM mudou de casa.** Os tiles FABDEM agora vêm de
> `fabdem.pedalhidrografi.co` (Cloudflare R2, na raiz — sem o segmento
> `/fabdem/` do host antigo). Mesmos nomes, mesmos COGs — sem mudança de
> comportamento. O `telhas` segue servindo os tiles rmsampa e os FGBs do
> viário.

**FABDEM mudou de casa.** Os tiles FABDEM agora vêm de
`fabdem.pedalhidrografi.co` (Cloudflare R2, na raiz — sem o segmento
`/fabdem/` do host antigo `telhas`). Mesmos nomes de Bristol, mesmos COGs,
mesmo carregador por HTTP Range — **sem mudança de comportamento**. O
`telhas` segue servindo os tiles rmsampa e os FGBs do viário.

## v68 — 2026-08-23

> **Painéis mais enxutos.** O checkbox *Calcular contagem de passagens* foi
> removido — a contagem agora é sempre calculada (igual a deixá-lo sempre
> marcado; bundles antigos ganham passes ao recarregar). Renomes em 1B:
> *Interpolar campo de energia* e *Usar grafo viário ao invés de rasterizado*.
> Os parâmetros numéricos da rede (1B) viraram uma grade 2×3 e os campos do 2A
> (Modo → orçamento) foram compactados em duas colunas. Só UI — motores
> intocados.

**2A e 1B mais enxutos.** O checkbox **"Calcular contagem de passagens"** foi
removido — a contagem agora é **sempre** calculada (comportamento idêntico a
deixá-lo permanentemente marcado; bundles antigos com `wantPasses: false`
passam a exibir passes ao recarregar). Dois renomes em 1B: "Interpolar entre
células fora da rede" → **"Interpolar campo de energia"**, e "Calcular sobre
o grafo da rede (seguir os vetores)" → **"Usar grafo viário ao invés de
rasterizado"**. Os seis parâmetros numéricos da rede (larguras, snap,
junções, distância máx, suavizações) viraram uma grade 2×3, e os campos do
2A (Modo → "Orçamento aplica-se a") foram compactados em duas colunas
(rótulo sobre o campo); os coeficientes derivados α_r/α_a/β seguem abaixo.
Só UI — motores intocados.

## v67 — 2026-08-09

> **"Soma" que soma de verdade.** Novo modo de mistura das passagens — *soma
> de dados (A+B numa paleta)*: na vista de diferença, os dois cenários são
> somados célula a célula e pintados numa paleta só, em composição normal —
> escala honesta, sem o basemap entrar na conta. O modo antigo virou *soma de
> cores (plus-lighter)*, que é o que ele sempre foi: soma as cores pintadas
> contra todo o fundo, escalada pela opacidade (por isso satura pro branco
> sobre mapa claro). No modo grafo a soma de dados não se aplica (um canal é
> vetorial).

**"Soma" que soma de verdade.** Novo modo de mistura das passagens — **"soma
de dados (A+B numa paleta)"**: na vista de diferença (com rede × sem rede),
os dois campos de passagens são somados **célula a célula** e a soma é
pintada pelo pipeline de campo único (percentis/γ/janela do canal A) em
composição normal — escala honesta e independente do basemap. O modo antigo
foi renomeado **"soma de cores (plus-lighter)"** para dizer o que ele
realmente faz: soma as CORES já pintadas contra tudo que está por baixo
(basemap incluso), escalada pela opacidade — por isso satura pro branco
sobre mapa claro e não se comporta como soma de dados. No modo grafo (um
canal é vetorial) a soma de dados não é computável — o modo compõe normal.
Puro re-render (regra dos botões de estilo: nunca dispara recompute).

## v66 — 2026-08-09

> **A família FGB agora alimenta a água e as pontes também.** Dois botões
> novos, irmãos do pull de viário do v65: em 1C, *Puxar água do FGB* monta a
> máscara d'água (áreas + rios) dos FlatGeobufs do projeto — mesmo cache e
> mesma rasterização do pull do OSM, então o toggle de rios segue funcionando;
> **sem litoral** (em DEM costeiro use o OSM) e sem filtro de rios em túnel.
> Em 1D, *Puxar do FGB* traz pontes/túneis de vias do FGB do viário — mesmos
> apoios/tabuleiros do Overpass, sem `ele` mapeado (os apoios caem no DEM) e
> sem ferrovias. Tudo por HTTP Range, sem depender do servidor do OSM.

**A família FGB agora alimenta a água (1C) e as pontes (1D) também.** Dois
botões novos, irmãos do pull de viário do v65 — tudo servido por HTTP Range
dos FlatGeobufs do projeto no `gs://telhas`, sem Overpass:

- **1C · "Puxar água do FGB (América do Sul · nuvem)"** — as mesmas classes
  d'água do pull do OSM (áreas `natural=water` / `landuse=reservoir` /
  `waterway=riverbank` + linhas `waterway=river`), preenchendo o MESMO cache
  (`osmWaterGeom`) e a mesma rasterização — o toggle "rios intransponíveis"
  segue re-aplicando sem re-consultar. Duas lacunas documentadas (tooltip do
  botão): **sem litoral** (o mar não é preenchido — em DEM costeiro use o
  pull do OSM) e sem filtro de rios em túnel (o FGB não traz a tag).
- **1D · "Puxar do FGB (América do Sul · nuvem)"** — pontes/túneis de VIAS
  do FGB do viário (o `osmium` preserva o recorte das ways nos apoios, então
  a semântica de tabuleiro é a mesma do Overpass; `bridge`/`tunnel`/`layer`
  em colunas). Sem `ele` mapeado (os apoios caem no DEM, o fallback já
  documentado) e sem estruturas ferroviárias (o FGB é highway-only). Mesmo
  checkbox de túneis, mesma cauda `installBridgesFromWays`.

Helper `fgbStream` compartilhado pelos três pulls; nenhuma mudança de engine.

## v65 — 2026-08-08

> **Viário do FGB, sem Overpass.** Novo botão em 1B — *Puxar viário do FGB
> (América do Sul · nuvem)* — carrega a mesma malha `highway=*` do botão
> Overpass, mas do FlatGeobuf da América do Sul hospedado na nuvem do projeto:
> só os bytes da janela viajam (HTTP Range contra o índice espacial), sem
> depender do servidor do OSM, e pontes/túneis/layer já vêm em colunas,
> normalizadas como no pull do Overpass. Também re-emite o v64: aquele deploy
> saiu sem purge da Cloudflare e a edge serviu o app.js antigo por algumas
> horas — quem pegou o v64 nessa janela re-precacheia agora o app certo.

**Viário do FGB, sem Overpass.** Novo botão em 1B — **"Puxar viário do FGB
(América do Sul · nuvem)"** — que carrega a mesma malha `highway=*` do botão
Overpass, mas servida do FlatGeobuf da América do Sul (gerado pelo
`build-viario.py` do amora, hospedado no `gs://telhas`): o índice Hilbert
R-tree do FGB permite baixar **só os bytes da janela** via HTTP Range — sem
depender do servidor do OSM (e dos timeouts dele), e com `bridge`/`tunnel`/
`layer` já em colunas, normalizadas exatamente como no pull do Overpass (as
duas fontes são intercambiáveis rio abaixo: raster, grafo, pontes 1D via
"Extract from loaded network"). Janela limitada a ~0,25°² (aproxime o zoom);
reusa o flatgeobuf 3.36.0 que a amostragem censitária já carrega.

**E uma re-emissão:** o deploy do v64 saiu **sem o purge da Cloudflare** e a
edge serviu o `app.js` do v63 por até 4 h — clientes que instalaram o SW v64
nessa janela precachearam o app antigo (`cache: "reload"` fura o cache do
navegador, não a edge). O v65 força o re-precache; `deploy.sh` agora carrega o
`.env` (CF_API_TOKEN/CF_ZONE_ID) sozinho, então o purge roda em todo deploy.

## v64 — 2026-08-08

> **Padrões de roteamento na prática recomendada** (journal do
> bicycling-energy-model, Entry 74). Dois padrões de configuração mudam —
> nenhuma mudança de engine: a suavização do MDT em "auto" passa a aplicar **σ =
> 30 m em todas as fontes** (era σ = 10 m só em MDTs finos; agora o FABDEM
> também é tratado — no relevo cru, o ruído fabrica micro-descidas íngremes
> que a recuperação ε grade-local se recusa a creditar, e a energia sai alta),
> e as **direções de movimento sobem de 8 para 16** por padrão — o ótimo do
> levantamento local, a 0,20 pp do ótimo n=32 do FABDEM (8 segue como escolha
> rápida; ganhos além de 32 são marginais frente a ≥2× o tempo). Pontes/túneis
> já eram padrão — junto do σ30 fecha o pacote recomendado: ε grade-local em
> mapa σ30-tratado, 16 direções, portais ligados. A guarda contra re-suavizar
> um dem.tif exportado continua valendo.

**Routing defaults follow the recommended practice** (`bicycling-energy-model`
journal Entry 74 / paper 3 §3.2(d)). Two config defaults move — no engine
change, no parity implications:

- **DEM smoothing "auto" is now σ = 30 m on every source** (was σ = 10 m on
  fine DTMs only). Coarse sources — FABDEM included — are now treated too: the
  Entry-74 ε-policy contest showed the deployed grade-local ε wins every cell
  on σ30-treated chains on both DTMs, while on raw chains the ordering inverts
  (terrain noise manufactures steep micro-descents a grade-local policy
  refuses to credit). The already-smoothed `ImageDescription` tag guard stays,
  so re-imported exports are not double-smoothed; an explicit σ choice still
  overrides.
- **Move directions default 8 → 16** — the med|Δ%| optimum on the local
  survey, 0.20 pp from FABDEM's n = 32 optimum. 8 remains the "fast" choice
  and the Rust-parity anchor; gains beyond n = 32 are marginal (≤ 0.6 pp)
  against ≥ 2× runtime per rung (and old bundles reload with the nDirs they
  saved).

Bridge/tunnel portals were already on by default and the grade-local descent ε
is unchanged — with σ30 this completes the recommended bundle: **grade-local ε
on a σ30-treated map, 16 directions, portals on**.

## v63 — 2026-07-25

> **A gravidade de São Paulo, não a do livro-texto.** O `g` do modelo passa de
> 9,81 para **9,7864 m/s²** — o valor *local*, medido por gravimetria absoluta
> no IAG-USP. Os 9,81 são ≈0,24% altos aqui, e todo MDT que o app carrega e
> todo passeio contra o qual o modelo foi calibrado ficam na região
> metropolitana de São Paulo. Resultado: `β = m·g/k_eff` cai de 0,7585 para
> **0,7567 kJ/m** (veja o leitor de coeficientes em Parâmetros) e **toda
> energia cai ≈0,24%** em terreno de subida (≈0,2% em terreno misto). As rotas
> ótimas quase não mudam — o custo inteiro reescala por um fator praticamente
> comum; um bundle antigo, recarregado, recalcula com o `g` novo e lê ≈0,2%
> abaixo do raster que guardou. A mudança re-sincroniza o app com o modelo do
> repositório irmão (*bicycling-energy-model*, Entry 27): enquanto os dois
> discordavam, o applet de lá lia exatamente essa diferença. É mudança só de
> constante — nenhum motor mudou, e a paridade bit a bit com o backend Rust
> segue exata.

**São Paulo's gravity, not the textbook's.** The model's `g` moves from 9.81 to
**9.7864 m/s²** — the **local** value from IAG-USP absolute gravimetry. 9.81 is
≈0.24% high here, and every DEM this app ships plus every ride the model was
calibrated against sits in the São Paulo metropolitan region, so the local value
is the physical one. Direct consequence: `β = m·g/k_eff` falls 0.7585 →
**0.7567 kJ/m** (visible in the Parameters panel's derived-coefficient readout),
and with it **every energy drops ≈0.24%** on climb-dominated terrain (≈0.2%
mixed — `a_roll` falls 0.24%, but `v_f` rises a hair, so `a_aero` rises 0.10%).
Optimal routes barely move: the whole cost bundle rescales by very nearly a
common factor. An old bundle reloaded recomputes at the new `g`, so it reads
≈0.2% below the raster it stored.

This **re-syncs the app with `bicycling-energy-model`** (that repo's journal
Entry 27), which moved first: while the two disagreed, the sibling applet's
`v2Edge` readout differed from what this app deploys by exactly that ratio.

**Constants only** — no model, engine or wire-format change. `g` is hand-copied
across the `readCost` mirror chain (`app.js` is the origin;
`census/census-density.mjs`, `test-energy-v2.mjs` and every `docs/grid-*.mjs`
harness — `grep 9.7864`), and the Rust backend carries **no copy**: it receives
the already-derived cost bundle over the wire, so JS↔Rust bit-parity is
unaffected (97 cases, max|Δ| = 0, revalidated). Dated research notes keep the
numbers they were published with; the grid-connectivity note gained a gravity
note saying so.

## v62 — 2026-07-12

> **Direções ≠ 8 no backend nativo/nuvem.** O backend Rust (0.2.0) agora serve
> o recurso completo de direções de movimento (4–128): conjuntos de Farey,
> arestas longas integradas ao perfil e carimbo de passagens nas células
> varridas, em *paridade bit a bit* com o motor JS (21 casos novos de
> paridade, todos com delta zero). O app confere a versão do backend (≥ 0.2.0)
> antes de despachar — um binário antigo ignoraria o campo silenciosamente — e
> diz o motivo quando o backend é velho demais. A estimativa de tempo modela
> os termos de memória das direções extras.

**Directions ≠ 8 on the cloud/native backend.** The Rust backend (0.2.0)
now serves the full v57 move-direction feature — Farey move sets (4–128),
profile-integrated long edges, swept-cell passes stamping — in **bit-parity**
with the JS worker (the port required V8-exact `Math.hypot`/`Math.round`
mirrors: libm differs by 1 ulp, enough to flip passes on tied costs; 21 new
parity cases in `backend/test-backend.mjs`, all exact-zero delta). Unlike the
JS workers' per-worker tables, Rust builds the long-edge cost tables once per
request and shares them read-only across all rayon slices. The app
version-gates nDirs ≠ 8 dispatch on `/health` version ≥ 0.2.0 — an older
binary silently ignores the field — and reports a clear reason (respecting
"Falhar em vez de cair pro navegador") when the deployed binary is too old.
The time estimate models the nDirs memory terms (38/57 B per cell per slice +
shared tables).

## v61 — 2026-07-12

> **Fallback silencioso agora é opcional.** Nova opção *Falhar em vez de cair
> pro navegador* no painel da nuvem: marcada, uma falha na nuvem (boot da VM,
> senha, ou o próprio cálculo) aborta o run com o erro na linha de status, em
> vez de recomputar silenciosamente nos workers do navegador — o fallback é
> amigável pra runs casuais, mas mascara problemas da nuvem e gasta o laptop
> num cálculo dimensionado pra 128 vCPUs.

**Opt out of the silent browser fallback.** New "Falhar em vez de cair pro
navegador" checkbox in the cloud panel (persisted per device): when ticked, a
cloud failure — VM boot, auth, or a failed `/density`/`/single` dispatch —
aborts the run with the error in the status line instead of silently
recomputing on the in-browser worker pool. The fallback is friendly for
casual runs but masks cloud problems and quietly burns laptop CPU on
computes sized for a 128-vCPU VM.

## v60 — 2026-07-12

> **Ergonomia da troca de máquina na nuvem.** Timeout do `/cloud/start` 15→45
> s (o redimensionamento roda dentro dessa chamada — ~11 s medidos — e o
> aborto do cliente virava um falso "orquestrador inacessível"); o religamento
> no meio do boot leva o `machineType` selecionado; um aviso de estado indica
> quando a VM ligada (keep-warm) difere do tamanho selecionado (a seleção só
> vale no próximo boot); e o novo botão *Desligar VM agora* força esse próximo
> boot — trocar de máquina vira desligar → selecionar → calcular.

**Cloud machine-switch ergonomics.** The `/cloud/start` timeout goes 15 → 45 s
(the orchestrator resizes the stopped VM *inside* that call — ~11 s measured,
easily past 15 for bigger shapes — and a client-side abort caused a bogus
"orchestrator unreachable" fallback); the mid-boot restart now carries the
selected `machineType`; a status hint flags a running keep-warm VM whose size
differs from the dropdown (the selection only applies on the next boot); and a
new **"Desligar VM agora"** button in the cloud panel forces that next boot —
switching sizes becomes stop → select → compute, no keep-warm toggling.

## v59 — 2026-07-12

> **Nuvem funcionando de verdade — e com escolha de máquina.** A CSP agora
> permite o host real do orquestrador (o modo Nuvem estava silenciosamente
> bloqueado pela própria CSP desde que foi lançado), a URL padrão aponta pro
> serviço vivo, e uma URL colada sem esquema ganha `https://` automático. Novo
> seletor *Máquina da nuvem* (8/32/128 vCPUs, com preço de referência por hora
> — a VM roda em modo spot, tipicamente 60–90% mais barato): o tamanho é
> aplicado ao criar/religar a VM e a estimativa de tempo modela o tamanho
> selecionado (curva de contenção de banda agora sublinear — 128 vCPUs não
> estimam mais um absurdo 1,4× sobre 8). Cálculos na nuvem dizem *"Calculando
> na nuvem…"*, e qualquer retorno aos workers do navegador agora diz o motivo
> na linha de status.

**Cloud compute actually works — and you pick the machine.** The CSP now
allowlists the orchestrator's real `*.run.app` host (cloud mode had been
silently CSP-blocked from the deployed site since it shipped), the default
orchestrator URL points at the live service, and a pasted URL without a
scheme gets `https://` assumed instead of resolving against the page. New
**"Máquina da nuvem"** selector (8/32/128 vCPUs, with per-hour reference
prices; the VM runs as spot, typically 60–90% cheaper): the orchestrator
validates the choice and applies it when creating/restarting the VM, along
with a matching backend memory budget; the time estimate models the selected
size (and its bandwidth-contention curve is now sub-linear — 128 vCPUs no
longer estimate a nonsensical 1.4× over 8). Cloud runs now say
**"Calculando na nuvem…"** (not "backend nativo"), and any fallback to
browser workers states its reason in the status line. Orchestrator-side
(no app deploy needed): DNS stop-placeholder moved to `127.0.0.1` so a
stale-DNS browser fails fast instead of hanging 8 s per poll; CORS allowlists
localhost origins on both planes (local development against the real cloud is
a supported flow); the VM startup script `restart`s its services on reboot
(an already-running Caddy used to keep serving the previous boot's config);
and the VM is pinned to Ice Lake (the cached backend binary is
`target-cpu=native` — a smaller machine on an older CPU SIGILLed mid-compute).

## v58 — 2026-07-11

> **Recortar e reduzir resolução do DEM (1A).** *Recortar à janela atual*
> recorta o DEM carregado para a janela visível do mapa — aproxime de um
> bairro num raster enorme (ex. o Sítio Urbano de 135 M células) e fique só
> com aquela extensão, com cálculos mais rápidos e menos memória (só DEMs
> geográficos, como os pulls OSM). *Reduzir resolução* (fator 2/3/4/6×) faz
> média de blocos N×N ciente da máscara — a mesma transformação do `gdalwarp -r
> average`: 6× num raster IGC de 5 m cai em ~30 m, o regime onde o modelo v2 é
> mais preciso (journal, Entries 19/21); funciona também em DEMs projetados.
> Ambos passam pelo caminho padrão de carregamento (exportação→reimportação em
> memória), então herdam tudo: cancelamento de cálculo, máscara nodata, CRS,
> invalidação de rede/grafo/sonda e a marca de suavização (uma derivação de
> MDT já suavizado NÃO é re-suavizada), e removem a URL de origem dos
> metadados de bundle (são derivações locais).

**Crop DEM to the current view.** New "Recortar DEM à janela atual" button in
1A: crops the loaded DEM to the visible map window — zoom into a
neighbourhood of a huge raster (e.g. the 135 M-cell Sampa Sítio Urbano) and
carve out just that extent for faster computes and less memory. Implemented
as an in-memory export→reimport of the cropped window through the standard
DEM load path, so everything a real load does is inherited: compute
cancellation, mask rebuild (GDAL_NODATA round-trip), CRS GeoKeys, network/
graph/probe invalidation, and the smoothing-tag guard (a crop of an
already-smoothed DEM is NOT re-smoothed — the cumulative σ tag travels with
it; a crop of an unsmoothed DEM follows the current 1A smoothing setting,
like any load). Geographic (lon/lat) DEMs only — same guard as the OSM
pulls. Clear status messages for no-overlap / whole-DEM / too-small (< 2×2
cells) views. Alongside it, **"Reduzir resolução"** (factor 2/3/4/6×)
downsamples the loaded DEM by mask-aware N×N block averaging — the same
transform as `gdalwarp -r average`, so 6× on a 5 m IGC raster lands at
~30 m, the regime where the v2 model is most accurate (journal Entries
19/21). Same export→reimport path, and it works on projected DEMs too (no
viewport involved). Both derivations drop the source URL from bundle
metadata (they are local derivations, like a file-picker load).

## v57 — 2026-07-11

> **Direções de movimento, string pulling e correção de grade** — a nota de
> pesquisa de conectividade da grade virou opção. Novo seletor **"Direções de
> movimento"** (4/8/16/32/64/128; padrão 8 = motor clássico, bit-idêntico):
> mais direções (escada de Farey, com movimentos longos integrados ao perfil
> do terreno) reduzem a sobre-estimativa de energia ótima causada pelo
> serrilhado das rotas (≈⅔ a menos com 16 direções, medido no MDT de SP), a
> custo de cálculo proporcional. Cálculos de densidade amortizam tabelas de
> custo pré-computadas por worker; as passagens são carimbadas nas células que
> os movimentos longos atravessam (corredores contínuos). Valores ≠ 8 calculam
> no navegador — o backend nativo segue servindo o motor de 8 movimentos. Nova
> opção **"string pulling"**: encurta pós-cálculo a rota exibida e as top-N
> (ida-e-volta e maximizar ficam de fora) — a energia mostrada é a soma
> integrada da própria linha exibida. Novo campo **"correção de grade ×c"** no
> bloco de acessibilidade: infla os limiares E₁/E₂ (equivale a deflacionar as
> energias sobre-estimadas da grade; c\* ≈ 1,09–1,12 medido em 8 direções),
> com aviso explícito de que a garantia de piso conservador deixa de valer;
> desnecessária com ≥ 16 direções. As três opções persistem nos bundles; a
> estimativa de tempo acompanha o número de direções.

**Move directions, string pulling, KPI grid correction** — the
grid-connectivity research note
(`docs/grid-connectivity-sensitivity-2026-07-11.md`) shipped as options.
New **"Direções de movimento"** select (4/8/16/32/64/128; default 8 = the
classic engine, bit-identical): richer Farey heading ladders with
profile-integrated long moves cut the route-jaggedness optimal-energy
overestimate (measured ≈⅔ less at 16 directions on the SP DTM) at
proportional compute cost. Density runs amortize precomputed long-edge cost
tables per worker (bit-identical to on-demand integration; memory budgeted
by the pool sizer), and passes are stamped over the cells long moves sweep,
so corridors stay continuous. Non-8 values compute in-browser — the native
backend keeps serving the classic 8-move engine (same pattern as
top-N/maximize). New **"string pulling"** checkbox post-hoc shortens the
displayed route and top-N alternatives (windowed DP over the path's own
nodes, profile-integrated straight segments; round/maximize excluded;
recovers ~44 % of the median route-energy overestimate at ~tens of ms) —
the energy shown for a pulled line is that polyline's own integrated sum,
so viewing ≡ routing holds. New KPI **"correção de grade ×c"** input
inflates the two accessibility thresholds (≡ deflating the grid's
overestimated energies; measured c* ≈ 1.09–1.12 at 8 directions) with an
explicit "centered estimate — floor guarantee lost" warning; unnecessary at
≥ 16 directions. All three options persist in bundles; the time estimate
scales with the chosen direction count. New worker-suite sections pin the
nesting (E16 ≤ E8 ≤ E4), a flat-grid analytic heading check, pooled ≡
single at 16 directions (tables ≡ on-demand), maximize forcing 8, and the
string-pulling contract.

## v56 — 2026-07-11

> **KPIs de acessibilidade — iniciativa "cidade 300 kJ"**. Cálculos de
> densidade agora também amostram o campo de energia de cada referência na
> célula de todas as outras — uma matriz K×K par-a-par sem custo extra de
> Dijkstra. Novo bloco **"3B. Acessibilidade"** nos resultados avalia os dois
> KPIs ao vivo a partir da matriz em cache: fração da população que alcança ≥
> K pessoas com ≤ E₁ kJ (padrão 1 milhão / 200 kJ) e fração que alcança ≥ J%
> da população com ≤ E₂ kJ (padrão 80% / 600 kJ). A amostragem censitária
> (IBGE 2022) agora registra a população total M da extensão — cada referência
> representa M/K pessoas; outras estratégias aceitam um M digitado (o KPI 2
> dispensa M). Editar os limiares reavalia na hora, sem recalcular; os
> marcadores das referências são recoloridos vermelho→amarelo→verde pelo
> acesso atingido; exportações CSV por referência e da matriz completa. O
> backend Rust ganha `want_matrix` no `/density` (f32×K² anexado, `"matrix":K`
> no meta; paridade bit-a-bit com o worker JS, garantida por novos casos
> `+matrix` no `test-backend.mjs`, incluindo regressão de índice com
> referência descartada — um binário antigo degrada para "KPI indisponível",
> nunca uma matriz errada). O bloco avisa quando um limiar excede o orçamento
> de energia do cálculo — ali a matriz é truncada e os KPIs viram um piso.

**Accessibility KPIs — "300 kJ city" initiative.** Density runs now also
sample each reference's energy field at every other reference's cell,
producing a pairwise K×K ref↔ref energy matrix at zero extra Dijkstra cost
(the per-ref field already existed transiently inside `densityField`). A new
**"3B. Acessibilidade"** results block evaluates the initiative's two KPIs
live from the cached matrix: the share of the population that can access at
least K people within E₁ kJ (defaults: 1 000 000 people / 200 kJ), and the
share that can access at least J% of the population within E₂ kJ (defaults:
80% / 600 kJ). Census sampling ("IBGE 2022") now records the in-extent
population total M — each reference proxies M/K people, so "% of references"
reads as "% of population"; other sampling strategies take a hand-entered M
(KPI 2 needs none). Threshold edits re-evaluate instantly without a
recompute (style-knob rule); reference markers recolor red→yellow→green by
attained access with per-ref tooltips; per-reference and full-matrix CSV
exports. The Rust backend gains `want_matrix` on `/density` (f32×K² appended
after the energy field, announced by `"matrix":K` in the response meta) in
bit-parity with the JS worker — enforced by new `+matrix` cases in
`backend/test-backend.mjs`, including a dropped-ref index regression (both
engines key matrix rows by the ORIGINAL ref index; an older backend binary
degrades to "KPI unavailable", never a wrong matrix). The block warns when a
threshold exceeds the run's energy budget — the matrix is truncated there,
so the KPIs become lower bounds. New matrix section in
`test-worker-pool.mjs` (brute-force vs single-source, pooled ≡ single,
budget bounds, maximize suppression).


## v55 — 2026-07-07

> **Suavização do MDT + meta de precisão validada** (`bicycling-energy-model`
> journal Entry 20). MDTs finos (pixel ≤ 10 m, como os rasters IGC-SP de 5 m)
> agora recebem uma suavização gaussiana estática (σ = 10 m, normalizada por
> máscara) aplicada uma vez ao carregar — a mitigação da sobrecarga de
> resolução do Entry 19, na configuração validada. Novo controle "Suavização
> do MDT" em 1A (auto / desligada / 10 / 20 / 30 m; o auto pula fontes grossas
> como FABDEM e re-importações já suavizadas, que o `dem.tif` exportado agora
> marca via tag). As alturas são suavizadas no app antes de irem aos motores —
> paridade JS/Rust intocada; mudar o controle vale no próximo carregamento de
> MDT. Com esse σ + parâmetros calibrados por ciclista (CdA, Crr, k_s
> ajustados no próprio histórico — procedimento no journal), o erro validado
> em passeios não vistos ficou em mediana |Δ%| 3.7 / 2.7 / 4.9 com viés < ±1%
> em três ciclistas independentes — atingindo a meta de ±5% / ±2%. Nota
> honesta: a calibração é a alavanca maior; a suavização é o padrão validado
> que também ameniza o viés sem calibração. Novo `test-dem-smoothing.mjs`
> trava a transformação.

**DEM pre-smoothing + validated accuracy goal** (`bicycling-energy-model`
journal Entry 20). Fine DTMs (pixel ≤ 10 m, e.g. the IGC-SP 5 m rasters) now
get a static, mask-normalized Gaussian pre-smoothing (σ = 10 m) applied once
at DEM load — the Entry-19 "resolution over-charge" mitigation, in its
journal-validated configuration. New "Suavização do MDT" control in 1A
(auto / off / 10 / 20 / 30 m; auto skips coarse sources like FABDEM and
already-smoothed re-imports, which exported `dem.tif` files now flag via an
`ImageDescription` tag). Heights are smoothed app-side before shipping to the
engines, so JS worker / graph / Rust bit-parity is untouched; changing the
knob takes effect on the next DEM load. With this σ plus per-rider calibrated
parameters (CdA, Crr, k_s fitted on each rider's own ride history — procedure
in the journal), held-out prediction error validated at med |Δ%| 3.7 / 2.7 /
4.9 with bias < ±1% across three independent riders — meeting the ±5% / ±2%
product goal. Honest note: the calibration is the bigger lever; the smoothing
is the validated default that also softens the uncalibrated fine-DEM bias.
New `test-dem-smoothing.mjs` locks the transform (byte-identical mirror of
the app.js copy).

## v54 — 2026-07-07

> **Energy-model journal alignment** (`bicycling-energy-model` journal Entries
> 18/19). Reference-geometry (imported/drawn track) energy readout only —
> routed-path/field energy is untouched. `refEnergyKJ`'s descent-recovery ε
> now ports the champion harness's `epsGeom` estimator exactly: drop-weighted
> over 30 m-resampled cells, replacing a lumped mean-descent-grade
> approximation its own comment had claimed but never implemented. Also
> clarified (comments only, no behaviour change): the v2 engine's trailing
> descent-cost clamp is provably dead code — a 1.78 M-combo sweep plus 1 402
> real rides never triggered it — kept only for JS/Rust bit-parity. New
> disclosures: the v2 model is tuned for ~30 m DEM sampling, so on the
> deployed 5 m IGC-SP DTM energies read conservatively high on hilly terrain;
> and FABDEM is not recommended for energy work on flat/urban terrain, since
> its per-pixel noise inflates measured ascent.

**Energy-model journal alignment** (`bicycling-energy-model` journal Entries
18/19; `docs/energy-journal-2026-07-06-workorder.md`). Reference-geometry
(imported/drawn track) energy readout only — routed-path/field energy is
untouched. `refEnergyKJ`'s descent-recovery ε now ports the champion
harness's `epsGeom` estimator exactly: drop-weighted over 30 m-resampled
cells, replacing a lumped mean-descent-grade approximation its own comment
had claimed but never implemented. Also clarified (code comments +
`CLAUDE.md`, no behaviour change): the v2 engine's trailing descent-cost
clamp is provably dead code — a 1.78 M-combo parameter sweep plus 1 402 real
rides never once triggered it — and is kept only for JS/Rust bit-parity. New
disclosures: the v2 model is tuned for ~30 m DEM sampling, so on the deployed
5 m IGC-SP DTM energies read conservatively high on hilly terrain (help
modal, PT/EN); and FABDEM is not recommended for energy work on flat/urban
terrain, since its per-pixel noise inflates measured ascent.

## v53 — 2026-07-03

> **Icon cache-bust fix.** v50's icon redesign kept every filename identical,
> colliding with the 30-day cache `deploy.sh` sets on `icons/` — a browser or
> CDN edge that had cached the old bytes wouldn't see the new icon for up to
> 30 days regardless of redeploys. Every shipped icon file now carries a `-v2`
> suffix, bypassing every existing cache outright. `favicon.ico` can't be
> renamed (fixed well-known path), so its cache lifetime is cut from 30 days
> to 1 instead.

**Icon cache-bust fix.** v50's icon redesign kept every filename identical to
minimize the diff — but `deploy.sh` sets a 30-day `Cache-Control` on `icons/`,
and its own comment already warned about exactly this: a browser or
Cloudflare edge that had cached the old icon bytes under that header wouldn't
see the new one for up to 30 days, no matter how many times the site got
redeployed. Every shipped icon file (`icon.svg`, `icon-192`/`512`, the
maskable `192`/`512` variants, `apple-touch-icon`) is renamed with a `-v2`
suffix — a new URL bypasses every existing cache outright, old or new.
`favicon.ico` is the one exception (browsers fetch it at a fixed well-known
path, so it can't be renamed); its cache lifetime is cut from 30 days to 1 so
this specific failure mode doesn't recur for it. Next icon redesign: bump
every filename to `-v3` (see the comment above the icon `gcloud storage
objects update` call in `deploy.sh`).

## v52 — 2026-07-03

> **Cross-repo energy-model audit fixes.** An audit against
> `bicycling-energy-model` (the energy law's spec repo) confirmed `v2Edge` is
> correct everywhere it's called, but found graph-mode **maximize** ignoring
> mode "to" (always scored forward, unlike top-N and the raster path) and
> **round-mode** path energy reporting only the outbound leg instead of the
> round-trip total. Both fixed, with new regression tests. Removed the legacy
> QGIS plugins this app was ported from.

**Cross-repo energy-model audit fixes.** An adversarial audit against
`bicycling-energy-model` (the energy law's spec repo) confirmed `v2Edge` is
correctly implemented everywhere it's called — zero computational bugs in the
core cost function — but surfaced two engine-vs-engine inconsistencies:
graph-mode **maximize** now respects mode `"to"` (it previously always scored
the walk forward from `srcNode`, unlike top-N and the raster
`maxCostPathOfLength`, which already handle this); **round-mode path energy**
now reports the round-trip total (forward + backward) instead of silently
recomputing just the outbound leg. Two new regression tests
(`test-graph-engine.mjs`) confirm both bite on the unfixed code. Also fixed a
stale code comment (`abRatio` was documented as smoothed; it's deliberately
not) and removed the legacy QGIS plugins (`qgis/`) this app was originally
ported from — long superseded by `energy-worker.js`'s v2 engine and never
part of the deployed file set.

## v51 — 2026-07-03

> **Second full-repo review fix batch** (see
> `docs/review-2026-07-02-round2-workorder.md`). Top-N and
> length-constrained-DP correctness fixes (true route energy, "até"-mode
> direction, repulsion clamp); graph-mode spatial-hash rewrite and a
> T-junction merge fix; bundle geotransform check and a zip-bomb cap; DEM-load
> and OSM-loader identity guards; worker-pool teardown; export georeferencing
> fixes; cloud VM lease + boot-order + spoofing hardening; a
> Content-Security-Policy and help-dialog focus trap; remaining i18n gaps and
> doc corrections. An adversarial re-review of the batch's own diff caught two
> more races it had introduced: a water-mask rebuild's staleness check and a
> DEM load's generation guard could each be fooled by unrelated concurrent
> activity — both now check the right thing.

**Second full-repo review fix batch** (`docs/review-2026-07-02-round2-workorder.md`),
covering rendering/export, bundle round-trip, data loaders, cloud-ops, i18n
completeness, the DP/interp worker paths, memory at scale, and a fresh-eyes
pass on v49 itself:

- **Correctness.** Top-N alternative routes now report their true (un-penalised)
  energy instead of the A\*'s internal penalised search cost; the length-constrained
  DP now respects **"até"** mode's travel direction and soft-masks the start cell
  like every other search mode; per-cell top-N repulsion can no longer go
  negative. The graph-mode spatial hash is now a packed-integer CSR structure
  (was string-keyed) — faster and bounded, with a safe fallback for
  out-of-bounds geometry. Graph T-junctions merge correctly regardless of which
  side of a snap-tolerance boundary the touching vertex falls on. Bundle
  binary-replay now checks the DEM's full geotransform, not just its
  dimensions — a same-size DEM at a different location can no longer silently
  render a bundle's rasters/routes at the wrong place. A rapid double-click
  across two DEM-loading buttons can no longer let the slower load's parse
  silently overwrite a faster, more-recent one.
- **Cloud.** The in-VM cost backstops (idle watchdog, uptime cap) now install
  *before* any network-dependent boot step, so a transient failure can't leave
  a VM running with zero safety net. The orchestrator now tracks a short-lived
  per-tab lease (`X-Simu-Client`) so a second browser's "stop after run" can't
  kill a VM mid-compute for someone else, and reads the X-Forwarded-For chain's
  *last* (Cloud-Run-appended, unforgeable) entry instead of the first
  (client-spoofable) one for its firewall rule.
- **Robustness.** DEM/OSM/vector loaders gained DEM-identity guards (a DEM swap
  mid-load can no longer install a stale-sized layer), Overpass timeout/partial
  responses are now detected and rejected instead of silently installing
  incomplete data, multi-band GeoTIFFs and GDAL_NODATA comparisons are read
  correctly, and worker pools/interp workers are properly torn down instead of
  accumulating. Exported GeoTIFFs and PNG world files are now correctly
  georeferenced (including the stride-downsampled huge-DEM case and
  FABDEM-derived CRS tags), and a crafted zip bundle can no longer OOM the tab
  before its size is checked.
- **Security & i18n.** Added a Content-Security-Policy meta tag; the help
  dialog now traps focus while open. Filled in the last hardcoded-English UI
  strings (DEM metadata, colormap group labels, OSM/DP status and warning
  messages) and rewrote the help modal's stale sections (compute-source radio,
  graph mode, compare view, dormant "maximizar" wording removed).
- **Docs.** README/CLAUDE.md/orchestrator+vm READMEs corrected to match shipped
  behaviour (compute-source radio, deploy bucket, lease semantics, the
  `--dry-run` token requirement); the "Viário RMSampa" example network gained
  a provenance doc and its OSM/ODbL attribution.

See the work order for the full 78-finding list and disposition; one item
(a linear-taper fix for the climb-threshold cost discontinuity) is deliberately
deferred to its own release, and the OSM `ele`-tag pull-through for graph-mode
decks is deferred pending a live-tested Overpass query change.

An adversarial re-review of this batch's own diff (hunting specifically for
damage from the lane agents' unintended concurrent editing of `app.js`) found
none, but caught two genuine new races the batch introduced: the OSM
water-mask rebuild's staleness check reused a generation counter that also
bumps on unrelated bridge/impassable toggles (now checks DEM identity
instead, like every sibling loader), and a DEM load's generation guard only
covered its fetch stage — a slow parse could still silently finish after and
overwrite a faster, more recent load (now re-checked right before the DEM is
installed).

## v50 — 2026-07-02

> **New app icon** — a yellow ascent arrow crossing a blue topographic contour
> field, replacing the old bicycle glyph. Regenerated every size (favicon,
> 192/512, apple-touch, maskable 192/512) from the new design source; same
> file names throughout, so no manifest changes were needed. Also placed
> beside the **"Simujaules"** title in the panel header, which was text-only
> before.

**New app icon.** Replaced the old bicycle glyph with a yellow ascent arrow
crossing a blue topographic contour field — closer to what the app actually
computes (climbing effort over terrain relief). Regenerated every size
(`favicon.ico`, `icon-192.png`/`icon-512.png`, `apple-touch-icon.png`, and the
maskable `192`/`512` variants, safe-zone-padded the same way the previous
design was) from the new design source (`simujaules-v2.png`, kept at the repo
root). `icon.svg`/`icon-maskable.svg` now wrap that raster in an SVG shell
instead of hand-authored vector paths — the contour texture isn't practical
to hand-vectorise. Same file names/paths throughout, so `manifest.webmanifest`
and `deploy.sh` needed no changes. The same icon now also sits beside the
**"Simujaules"** title in the panel header (`icons/icon-192.png`, 28×28,
decorative/`alt=""`) — previously the header had text only.

## v49 — 2026-07-02

> **Full-repo review fix batch** (see `docs/review-2026-07-01.md`). Top-N: an
> admissible A\* heuristic (the old one overcharged gentle descents, so route #1
> could cost more than the field's own optimum) and correct route direction in
> "até" mode. "Maximizar" no longer silently empties under an energy budget.
> Graph mode: fixed a half-cell terrain/rasterisation/snapping registration
> error, T-junctions now join the network, chained bridge/tunnel decks flatten
> as one continuous span, and node snap tolerance is capped at 15 m on coarse
> DEMs. Native backend: maximize now matches the browser engine under a
> network constraint, and `/single` passes are exact on very large DEMs.
> Hardened a crafted-.gpkg XSS, bundle import now cancels an in-flight compute
> first, and the compute-time estimate no longer sticks on "estimating…" if
> calibration fails. Deploy no longer deletes the cloud VM startup script; the
> service worker installs past the HTTP cache and stops caching large
> DEM/GeoPackage files. i18n and v1→v2 cost-model doc fixes; the offline
> census pipeline works again.

**Correctness fixes from a full-repo review** (`docs/review-2026-07-01.md`), spanning
the browser engine, the graph engine, the Rust backend, and app.js:

- **Top-N routes.** The A\* heuristic overcharged gentle descents under the v2 model
  (up to 3.3×), so route #1 could cost more than the energy field's own optimum —
  replaced with a heuristic derived from the model's true per-metre cost floors
  (admissible **and** consistent; proof is in the code comment). Routes in **"até"**
  mode now score the real travel direction (destination → reference), matching the
  field and best path, instead of always scoring reference → destination.
- **Maximizar energia** (dormant since v36 — no UI toggle, but the engine and native
  backend still implement it) ignored the kJ energy budget while inverting costs,
  silently pruning the whole field on any realistic budget. The budget is now forced
  to 0 under maximize on every path (browser, native backend, graph), with the `#e-max`
  input greyed out (and re-enabled) the moment the toggle exists again.
- **Graph mode ("seguir os vetores")** sampled terrain **half a cell off** the raster
  engine's grid convention — every node height, edge profile and deck ground-endpoint
  was displaced and low-pass filtered. Fixed at the source (`sampleHeight`); also
  fixed the matching half-cell shift in energy/passes rasterisation and in
  source/destination/reference node snapping. A street ending on another street's
  interior (a **T-junction**) now correctly joins the network in *cruzamentos* mode
  instead of silently splitting into disconnected components. A bridge/tunnel mapped
  as several consecutive OSM ways now flattens as **one continuous deck** instead of
  dipping to the valley floor at each joint. Node snap tolerance is now capped at
  **15 m** on coarse DEMs (was a flat 0.5 cells → 45 m on COP90 90 m).
- **Native backend.** "Maximizar" density runs under a network constraint now derive
  their height range from the full DEM, matching the browser engine (previously
  diverged wholesale whenever the network excluded the DEM's height extremes).
  `/single` passes counts are now exact on very large DEMs (shipped as 64-bit floats,
  matching the browser engine above 2²⁴ counts); `/single` now rejects
  `maximize` with a clear error instead of silently returning a degenerate field.

**Hardening.** A crafted `.gpkg` file with a non-numeric `srs_id` could inject HTML
on load — the value is now coerced at the source. Importing a bundle mid-compute now
cancels the running job before swapping the grid underneath it. The compute-time
estimate no longer sticks on "estimating…" forever if the calibration probe fails —
it retries on the next run.

**PWA & deploy.** Every site deploy was silently deleting the cloud orchestrator's
VM startup script (`vm/` was missing from the deploy exclude list) — fixed; the
service worker now fetches the precached app shell past the browser's HTTP cache, so
a version bump can no longer install a stale or mixed-version app; and large data
files (GeoTIFF DEMs, `.gpkg` networks — e.g. the 145 MB *Viário RMSampa* example) are
no longer pulled into the offline cache or silently re-downloaded in the background.

**i18n.** The OSM bridge/tunnel pull's status messages are now translated (PT/EN),
and round-trip runs with top-N routes note that alternative-route energies cover the
outbound leg only.

**Docs & offline tooling.** The README, in-app help modal, `llms.txt` and JSON-LD
metadata described the **retired v1 α/β/η cost model** — rewritten to the v2 physics
model that's actually shipped (mass/Crr/CdA/ρ/k\_eff/climb-threshold). Density docs
now correctly say passes are **summed** (not averaged) across reference points. The
offline census-density pipeline (`census/census-density.mjs`), broken since v44's
physics-model change, sends the v2 cost bundle again; its README now points at the
live `gs://simujaules` bucket instead of the retired `telhas` one.

## v48 — 2026-06-29

> **Comparação de rotas origem→destino.** Com *“Comparar com cenário sem
> rede”* ligado, o seletor *“Cenário exibido”* passa a alternar também a
> melhor *rota*, não só o campo: rota no *terreno* (sem restrição) em azul,
> rota na *rede* (restrita) em laranja, as duas juntas na vista de diferença —
> as mesmas cores da diferença de densidade. Uma melhor rota por cenário. Vale
> no modo raster (máscara de rede) e no modo grafo (“seguir os vetores”).
> Passe o mouse ou toque em qualquer uma das rotas para ver a energia e o
> comprimento das *duas* de uma vez (mais o Δ — o custo de ficar na rede);
> funciona com hover no desktop e com toque no celular.

**Source→destination route comparison.** With *"Comparar com cenário sem
rede"* on, the *"Cenário exibido"* picker now switches the best **route** too,
not just the energy/passes field:

- **`sem restrição`** → the unconstrained best **terrain route**, in **blue**.
- **`restrito à rede`** → the network-constrained best **route**, in **orange**.
- **`diferença`** → **both** routes together (terrain blue + network orange).

The colours match the density difference view exactly (`TERR_BLUE` /
`NET_ORANGE`, additive complements). One best route per scenario — top-N
collapses to the optimum here.

**Hover / tap a route to compare.** Pointing at *either* line shows BOTH
routes' energy + length at once (network in orange, terrain in blue) plus the
Δ (the energy cost of staying on the network), with the line you're on
emphasised. Bound as a hover tooltip *and* a click/tap popup, so it works on
desktop and touch.

Implementation: the compare run's unconstrained partner — previously fired
energy/passes-only (`goalR/goalC = -1`) — now keeps the destination so it also
traces the terrain route (`pathAlt`). Works in both raster network-mask mode
(`startComparePair`) and graph "seguir os vetores" mode
(`computeUnconstrainedEnergy`). The route renderers (`rerenderCachedResult`,
`renderGraphOverlay`) honour the scenario picker, and in raster mode the
terrain route round-trips through bundles (`path_alt.geojson`; graph-mode
compare routes don't round-trip — graph results never do). Render/dispatch
only — no change to the energy engine or the Rust backend.

## v47 — 2026-06-29

> Reverted the MTPI basemaps added in v46 — they were meant for amora, not
> Simujaules.

Reverted the MTPI basemaps added in v46 — they were meant for amora, not
Simujaules.

## v46 — 2026-06-29

> Two *MTPI* (multi-scale topographic position index) basemaps in the basemap
> dropdown — Pindorama 90 m (COP90, South America, native z10) and Bacia do
> Paraná 30 m (native z12), XYZ tiles from telhas.pedalhidrografi.co.

Two **MTPI** (multi-scale topographic position index) basemaps in the basemap
dropdown — **Pindorama 90 m** (COP90, South-America-wide, native zoom 10) and
**Bacia do Paraná 30 m** (native zoom 12) — served as XYZ tiles from
`telhas.pedalhidrografi.co`. `maxNativeZoom` over-scales past native instead of
404ing.

## v45 — 2026-06-29

> Bridge/tunnel *deck passes* read as a continuous line again. A deck is a
> 1-cell line over water (unreached by the compute), so its stamped density
> was faint and dropped by the passes-overlay downsample on big DEMs — a gap
> along the bridge. The stamp is now dilated by the render stride.
> Render-only.

Bridge/tunnel **deck passes** read as a continuous line again. A bridge deck is a
1-cell-wide line over water (`mask=0`, unreached by the compute), so its stamped
density was faint and got dropped by the passes-overlay downsample on large DEMs
— a **gap along the bridge** in the density layer. The deck stamp is now dilated
by the render stride so it always lands on a sampled cell. Render-only; the
engine/routing is unchanged.

## v44 — 2026-06-29

> **v2 energy model.** The cost is now physics-based — mass, Crr, CdA, air
> density, drivetrain efficiency, power on the flat and a climb threshold
> replace the α/β/η knobs. Per edge it splits rolling from aero (aero charged
> only off the climbs) with a per-grade descent recovery ε = clamp(min(1,
> (α/β)/s) − 0.13). Worker, graph engine and the Rust backend move together
> (bit-parity); reference-geometry energy uses the closed form with a 2 m
> elevation deadband. Defaults are São Paulo-context (ρ=1.1, Crr=0.008, 75 kg,
> ~80 W flat); the panel shows the derived α_r / α_a / β coefficients (kJ/m)
> and a k_smooth knob. See bicycling-energy-model/notas.md.

The **v2 energy model**. The cost is now **physics-parameterised** — *mass, Crr
(rolling), CdA (drag), ρ (air density), drivetrain efficiency, power on the flat*
and a *climb threshold* replace the old α/β/η knobs. Per edge the model splits rolling
from aero and charges **aero only off the climbs**, with a **per-grade descent
recovery** ε = clamp(min(1, (α/β)/s) − 0.13). The JS worker, the graph engine and
the **Rust backend** all move together and stay bit-parity (`test-backend.mjs`);
a new `test-energy-v2.mjs` locks the closed form to the canonical model. The
*Geometria de referência* energy now uses the v2 closed form with a **2 m
elevation deadband**. Reference: `bicycling-energy-model/notas.md` (v2).

Defaults are São Paulo-context (ρ=1.1, Crr=0.008, mass 75 kg, ~80 W flat power).
The Parameters panel shows the derived per-edge coefficients **α_r** (rolling),
**α_a** (flat aero) and **β** (climb) in kJ/m, plus a **k_smooth** knob (1 = no
smoothing, as a per-edge engine needs; ≈0.74 is the FABDEM closed-form value) and
an adjustable **elevation deadband** for the reference-geometry energy (default
2 m; 0 = off). The UI font is now **IBM Plex Mono**.

## v43 — 2026-06-26

> New *Geometria de referência* layer: its layer-control row has an ↑ upload
> button (instead of opacity) that loads a GPX track, drawn as a magenta
> overlay. Hover or click the track to see its metrics — distance, total
> energy (the app's α·dist+β·dh model with the current parameters), total
> ascent and total descent; elevation comes from the GPX or is sampled from
> the loaded DEM. Also: energy now reads as a plain decimal (e.g. “3357 kJ”)
> instead of scientific notation. JS/UI only.

A reference-geometry GPX layer + plain-decimal energy. **JS/UI only — engine
untouched.**

- **New "Geometria de referência" layer.** Its row in the layer-control panel
  carries an **↑ upload button** (in place of the opacity slider) that loads a
  **GPX track**, drawn as a magenta overlay on its own reorderable pane (with a
  visibility checkbox). **Hover or click** the track for its metrics: **distance,
  total energy, total ascent, total descent**. Energy uses the app's asymmetric
  `α·dist + β·dh` model with the *current* parameters (recomputed on each open).
  Elevation comes from the GPX `<ele>` if present, else sampled from the loaded
  DEM; without either, only distance is shown.
- **Energy is now shown as a plain decimal** (e.g. `3357 kJ`) instead of
  scientific notation (`3.3e+3 kJ`), in the legend, the energy min/max
  placeholders and the reference-geometry metrics. Passes/density keep scientific
  notation (they span ~1e-9…1e-3).

## v42 — 2026-06-26

> Removed the on-map Leaflet attribution strip; the same credits (Leaflet,
> Leaflet-Geoman, OpenStreetMap, CARTO, Esri, and the pedalhidrografi.co
> hydrography overlay) now live in the *Atribuições / Attributions* section
> above. JS/UI only.

Moved the map attribution into the help modal. **JS/UI only — engine untouched.**

- Removed the on-map Leaflet attribution strip (`attributionControl: false`). The
  same credits — Leaflet, Leaflet-Geoman, © OpenStreetMap contributors, © CARTO,
  © Esri (Maxar, Earthstar Geographics), and the `pedalhidrografi.co` buried-
  hydrography overlay — now live in an **"Atribuições / Attributions"** section of
  the help modal, with links.

## v41 — 2026-06-26

> Mobile layout fix (JS/UI only). On phones the locate, hamburger and
> layer-control buttons now mirror the desktop top-right stack instead of
> being scattered to the bottom corners, and the layer-control modal opens
> *below* them — before, the tall modal covered the bottom-corner buttons so
> you couldn't tap the layer button to close its own modal. The modal also
> scrolls vertically when space is tight (its 2-column flow moved into a
> height:auto child) instead of spilling sideways. Sized for an iPhone SE.

Mobile layout fix for the on-map buttons + the layer-control panel. **JS/UI
only — engine untouched.**

- On phones the **locate / hamburger / layer-control buttons** now mirror the
  desktop top-right stack (8 / 56 / 104) instead of being scattered to the bottom
  corners. The **layer-control modal opens below them**, so it no longer covers
  the buttons — previously the tall modal extended down over the bottom-corner
  buttons and you couldn't tap the layer button to close its own modal.
- The layer-control modal now **scrolls vertically** when space is tight: its
  2-column flow moved into a `height:auto` child, so overflow scrolls the panel
  down instead of spilling sideways into extra columns (no more horizontal
  scrollbar).
- Sized for an iPhone SE; covered by a new headless test (`check-mobile-layout`).

## v40 — 2026-06-25

> Passes are now always shown as a *normalized density* rather than raw counts
> (JS/UI only; display-only and colour-invariant). A single run's passes are
> subtree-size counts, while the multi-reference density already normalizes by
> H·W twice — so the two read on very different scales (a 3C channel showing
> *12* instead of the density's *~1e-10*). Count-based passes are scaled by
> *1/(H·W)²* into the same units as the density at every render point;
> already-normalized fields are left untouched. The colour/pattern is
> unchanged (a constant scale) — only the numbers and placeholders move to
> density units. The GeoTIFF export stays counts.

Passes are always visualized as a **normalized density**, never raw counts.
**JS/UI only — display-only and colour-invariant; the engine, export and
bit-parity are untouched.**

- A single run's passes are subtree-size *counts*, while the multi-reference
  density path already normalizes by `H·W` twice — so the two read on wildly
  different scales (a 3C channel showing `12` instead of the density's `~1e-10`).
  Count-based passes are now scaled by `1/(H·W)²` into the **same units as the
  density**, at every passes render point (graph vectors, graph/raster rasters,
  the difference view) — never energy. Fields already normalized (max < 1) are
  left untouched, so density runs aren't double-divided. Because it's a constant
  scale, the percentile-normalized colour/pattern is unchanged — only the
  displayed numbers and auto-bound placeholders move to density units. The
  GeoTIFF export stays counts.

## v39 — 2026-06-25

> Density-display polish, dataset export/import, and map fixes (JS/UI only;
> engine untouched). Graph-mode passes: network vectors keep a true orange
> (terrain a true azure) — intensity is now opacity, not a multiply that
> muddied mid-values into yellow-brown — and the *filtro média N* filter
> applies to the network channel (precise vectors when empty, a rasterised +
> mean-smoothed field when set; the difference view composites both channels
> into one orange/azure raster). The 3C.a passes and 3B energy min/max inputs
> now show the resolved auto numbers instead of the static *p10/p90/auto*. The
> sidebar balances its columns evenly once they overflow (was column-1-heavy).
> The rmsampa-v2 hydrography is crisp on HiDPI displays and no longer vanishes
> past z17. New in Group 0: *export/import* of the four inputs in matching
> formats — DEM and mask as GeoTIFF, network and bridges as GeoPackage. The
> layer-control panel is resizable to two columns.

Density-display polish, dataset export/import, and map fixes. **JS/UI only —
the compute engine, Web Worker and Rust backend are untouched and stay
bit-parity.**

- **Graph-mode passes (3C):** the network-passes vectors keep a true orange
  (and the terrain channel a true azure) — intensity is now encoded as opacity
  instead of a multiply that darkened mid-values into a muddy yellow-brown, so
  min/max edits read clearly. The **"filtro média N"** filter now applies to the
  network channel: precise vectors when empty, a rasterised + mean-smoothed field
  when set (and the difference view composites network + terrain into a single
  orange/azure raster, like raster mode). The **3C.a passes** and **3B energy**
  min/max inputs now show the resolved auto numbers as their placeholders (they
  were stuck on the static `p10`/`p90`/`auto`).
- **Sidebar:** once the groups overflow one column, they balance evenly across
  the columns (minimum height variance) instead of overloading column 1.
- **Map:** the rmsampa-v2 hydrography overlay renders crisp on HiDPI / retina
  displays and no longer disappears when you zoom past ~z17 — `detectRetina` with
  a DPR-aware native-zoom cap, so it never requests the non-existent z17 tiles.
- **Group 0 — export/import** of the four input datasets, same format both ways:
  1A DEM and 1C mask as GeoTIFF, 1B network and 1D bridges as GeoPackage (a new
  in-browser `.gpkg` writer, QGIS-readable).
- **Layer-control panel** is now resizable to two columns by dragging its left
  edge, matching the sidebar.

## v38 — 2026-06-25

> A UI/UX review pass (JS/UI only; engine untouched). Units: the budget stays
> in kJ, so α/β are labelled *kJ/m* again (reverting v37's J/m); downhill
> recovery is now a 0–100 % input (default 10), mapped to the engine's 0–1
> fraction. The collapse/expand group cue is a quiet grey bar now (was a loud
> near-white border that out-shouted the status colours); *Baixar bundle* is
> secondary so *Calcular* is the only primary. Drawing shows an *armed* button
> state and Esc cancels; the “Concluído em…” pill auto-dismisses; the disabled
> *Calcular* button explains what it needs; enabling density auto-opens the
> points/references group. Accessibility: bilingual accessible names on the
> icon buttons, file pickers and layer-panel rows, accent-color on native
> controls, ≥24px touch targets, reduced-motion support. Plus i18n/copy fixes,
> shorter (non-clipping) select options, and mobile button placement fixes.
> New cloud example datasets: *Viário RMSampa* (road network, 1B) and *Águas
> RMSampa* (water mask, 1C), covering the full RMSampa region.

A UI/UX review pass. **JS/UI only — the compute engine, Web Worker and Rust
backend are untouched and stay bit-parity.**

### Units

- The **energy budget stays in kJ**, so the cost coefficients α/β are labelled
  **kJ/m** again (reverting v37's J/m). No engine change — only the nomenclature.
- **Downhill recovery (η) is now a 0–100 percent** input (default 10), divided by
  100 at the compute reads; bundles keep the 0–1 fraction and a one-time
  persistence migration scales an existing `0.1` up to `10`.

### Visual & interaction

- The **collapse/expand group cue is a quiet grey bar** now, not a loud near-white
  border that out-shouted the green/orange/yellow/red **status** colours.
- **"Baixar bundle" is a secondary button** so **"Calcular"** is the only primary.
- **Drawing**: the active draw button shows an **armed** state and **Esc cancels**
  a draw; the **"Concluído em…" pill auto-dismisses**; the disabled **"Calcular"**
  button now **explains what it needs**; enabling density **auto-opens** the
  points/references group.

### Accessibility

- Icon buttons, file pickers and the layer-panel rows now have **bilingual
  accessible names**; native checkboxes/radios/sliders get `accent-color`;
  reorder/help/lang **touch targets ≥24px**; **reduced-motion** respected; the
  floating layer panel is `role="region"` (not a fake modal).

### i18n / copy / mobile

- Fixed PT/EN leaks (calibration text, budget tooltip); **shortened two over-long
  select options** so they no longer clip; PT Twitter description; the help-modal
  title; the "Cláudio" credit typo.
- **Mobile**: the locate button hides while the drawer is open and the layer
  button moves to the bottom stack; the drawer gains bottom padding.

### Example datasets

- **1B** gains a one-click **"Viário RMSampa"** loader (the ~145 MB RMSampa road
  network `.gpkg`) and **1C** an **"Águas RMSampa"** water-mask loader (a ~2.4 MB
  `.tif` covering the full RMSampa region), both fetched from the bucket. `deploy.sh` now excludes the `vector/` and `mask/`
  prefixes from the bucket prune (same out-of-band pattern as `census/`).

## v37 — 2026-06-25

> UI refinements on top of v36 (JS/UI only; engine untouched). Sidebar groups
> reordered/renamed (1B–1D, 2A–2C; "maximizar energia" and "origem das
> referências" removed); the multi-column sidebar fills each column
> top-to-bottom before the next and scrolls vertically only. The 1B network
> params and 2A parameters are now 2-col label|input tables (cost coefficients
> in *J/m*, budget in kJ). The energy-field / density / legend controls moved
> into the *Controle de camadas* panel (its × removed — the layer button
> toggles it, Esc closes it); Statistics stay in the sidebar. Collapsed groups
> read grey, expanded white (under the green/orange/yellow/red status
> colours); 1C/1D go green on drawn geometry alone. The app is now titled
> *Simujaules* with a tagline. Fixes: collapsing the sidebar no longer blanks
> the map; the rmsampa-v2 overlay no longer 404s tiles past zoom 16.

UI refinements on top of v36. **JS/UI only — the compute engine, Web Worker and
Rust backend are untouched and stay bit-parity.**

### Changes

- **Sidebar groups reordered & trimmed.** 1B–1D and 2A–2C controls were
  regrouped/renamed; "maximizar energia" and the "origem das referências"
  dropdown were removed.
- **Multi-column sidebar.** Each column now fills top-to-bottom before content
  spills into the next, and the panel scrolls **vertically only** — no
  horizontal scrollbar when content is tall.
- **Label tables.** The 1B network parameters and the 2A parameters are now
  2-column **label | input** tables. Cost coefficients are labelled **J/m**
  (α ≈ 0.008 J/m, β ≈ 1 J/m) and the budget in **kJ**; "recuperação na descida"
  stays a 0–1 fraction (shown as %).
- **Results styling moved to the layer panel.** The energy-field, trajectory-
  density and legend controls (former 3B–3D) now live at the bottom of the
  on-map **Controle de camadas** panel; its × button was removed (the layer
  button toggles it and Esc closes it). Statistics (3A) stay in the sidebar.
- **Group highlight.** Collapsed groups read grey, expanded groups white — the
  same border + left-bar treatment as the green/orange/yellow/red status
  colours, which still take priority. 1C/1D now turn **green** when you've drawn
  barriers/corridors/portals, even with nothing else loaded.
- **Branding.** The app title is now **Simujaules** with the tagline
  *"Imaginador de caminhos fáceis para o encontro."*

### Fixes

- Collapsing the sidebar no longer blanks the map (the map cell now fills the
  viewport and Leaflet re-fits).
- The rmsampa-v2 hydrography overlay no longer requests (404) tiles past zoom 16
  — it upscales the z16 tiles instead.
- **Deploy:** `deploy.sh` now excludes the `census/` prefix from its
  `--delete-unmatched-destination-objects` prune, so the out-of-band population
  FlatGeobuf survives deploys.

## v36 — 2026-06-24

> Big UI overhaul (JS/UI only — engine, worker and backend untouched,
> bit-parity preserved). The sidebar is reorganised into nested, collapsible
> numbered groups (*0* Import/Export · *1* Inputs [1A–1D] · *2* Compute setup
> [2A–2C] · *3* Results [3A–3D]) with per-group status colours, auto-expand,
> and a draggable 1–4-column resizer. Layer visibility/opacity/order + basemap
> (now with an *Esri satellite* option) + reference markers moved into a
> non-blocking on-map *Controle de camadas* panel (floating button, unified
> per-layer rows). Compute progress/log float in a dismissable bottom pill.
> Full config persistence + Export/Import/Reset (Group 0), and bundles embed
> the entire UI state. On-map drawing (Leaflet-Geoman): *barrier* + *passable
> corridor* polygons (1C) and *portal* lines (1D) feed the compute and
> round-trip through config/bundles. Smaller: density tweaks follow the
> displayed channel (terrain vs network), passes auto-max = p90 above
> auto-min, scientific-notation density bounds, desktop sidebar collapse,
> locate marker + accuracy circle, credit moved here. Sampling order is now
> Censo / Sobol / Uniforme (Halton dropped).

A large UI/UX overhaul. **JS/UI only — the compute engine, Web Worker and Rust
backend are untouched and stay bit-parity; the no-op invariant holds (with no
drawings/overrides the compute grid is byte-identical).**

### Features

- **Nested collapsible groups.** The sidebar is reorganised into numbered,
  collapsible `<details>` groups: **0** Import/Export · **1** Inputs
  (1A DEM · 1B network · 1C barrier mask · 1D bridges) · **2** Compute setup
  (2A Parameters · 2B Points & references · 2C Execution) · **3** Results
  (3A Statistics · 3B Energy field · 3C Trajectory density [3C.a network /
  3C.b terrain] · 3D Legend). Everything starts collapsed except 1A; groups
  auto-expand as you load a DEM / network / mask / run / bundle. Each group
  shows a **status colour** (green/orange/yellow/red) reflecting its state.
- **Layer control panel.** All layer visibility/opacity/stacking-order +
  basemap (now including an **Esri satellite** option) + reference-marker
  toggle moved into a **non-blocking, top-right on-map panel** ("Controle de
  camadas"), opened from a floating map button that highlights while open.
  Each layer is one row: reorder arrows, visibility, name, opacity.
- **Floating compute feedback.** The progress bar + status/log messages now
  float in a dismissable pill at the bottom of the map, so they stay visible
  regardless of the sidebar layout.
- **Draggable multi-column sidebar.** Drag the sidebar's right border to snap
  it to 1–4 fixed-width columns (desktop/landscape); the hamburger also
  collapses/expands the docked sidebar on desktop. Both are remembered.
- **Full config persistence + portability.** Every toggle/value now persists
  across sessions; Group 0 gains **Export / Import / Reset** config buttons,
  and bundles embed the entire UI state (not just the parameter subset).
- **On-map drawing tools (Leaflet-Geoman).** Draw **barrier** and **passable
  corridor** polygons (1C) and **portal** lines (1D) directly on the map; they
  feed the compute (barriers block, corridors reopen, portals are bridge
  shortcuts) and round-trip through config + bundles.
- **Smaller touches:** density tweaks follow the displayed channel (terrain vs
  network); passes auto-max uses p90 of cells above auto-min; density bounds
  show in scientific notation; locate drops a marker + accuracy circle; the
  credit line moved into the help modal.

### Notes

- Adds the **leaflet-geoman** CDN library (SRI-pinned, runtime-cached offline
  like the other libs). Sampling-strategy order is now Censo (default) / Sobol
  / Uniforme (Halton dropped).

## v35 — 2026-06-24

> App moved to its own domain: now served from the root of
> `simujaules.pedalhidrografi.co` (dedicated bucket) instead of
> `telhas.pedalhidrografi.co/simujoules/`, and branded *Simujaules* (an
> affective typo of *joules*); absolute URLs repoint to the new root (the RDF
> vocabulary namespace stays on telhas as a stable identifier, resolved via
> redirect). And cloud compute (*Nuvem — VM orquestrada*) now works when the
> app is accessed remotely: a public, password-gated Cloud Run orchestrator
> creates/starts/ stops/deletes the GCP VM on demand, and the browser sends
> the big compute payloads directly to the VM over HTTPS — fill in the
> Orchestrator URL and the new Cloud password to use it. The VM uses an
> ephemeral IP and is deleted after 30 days idle (cost → 0). No engine
> changes.

Two changes ship together, numbered **v35** to avoid a version clash with the
in-flight `feature/ui-overhaul` branch (which already uses v33).

### Changed

- **App moved to its own domain.** The simulator now lives at the root of
  **https://simujaules.pedalhidrografi.co/** (a dedicated `gs://simujaules`
  bucket) instead of `telhas.pedalhidrografi.co/simujoules/`. The brand is
  spelled **Simujaules** — a deliberate, affective typo of *joules*.
  - Absolute URLs (canonical / Open Graph / schema.org, the bundled example
    DEMs, the census FlatGeobuf, `sitemap.xml`, `llms.txt`) repoint to the new
    root.
  - The RDF `@vocab` namespace IRI deliberately **stays** on
    `telhas.pedalhidrografi.co/simujoules/vocab/…` (a stable linked-data
    identifier) and resolves to the new domain via a redirect, so previously
    exported bundles keep validating.
  - Shared raster assets (the `rmsampa-v2` overlay and FABDEM tiles) stay on
    `telhas`.

### Features

- **Cloud compute now works when the app is accessed remotely**, not just from
  localhost. The "Nuvem (VM orquestrada)" option is available from
  `simujaules.pedalhidrografi.co`; fill in the **Orchestrator URL** and the new
  **Cloud password** to use it.
  - The orchestrator is now a public, **password-gated Cloud Run** service. It
    creates / starts / stops / **deletes** the GCP spot VM on demand. The
    browser sends the large compute payloads **directly to the VM over HTTPS**
    (Caddy on the VM, TLS via Cloudflare DNS-01) — they don't fit through Cloud
    Run, so only the lifecycle calls go to the orchestrator.
  - The same password gates both the control plane (orchestrator) and the data
    plane (the VM). On a wrong password / unreachable orchestrator / boot
    failure, the run falls back to the in-browser worker pool.
  - The VM uses an **ephemeral IP** (no idle-billed static address); the
    orchestrator rewrites the `compute.simujaules.pedalhidrografi.co` DNS record
    to it on each start. After **30 days idle** the VM is **deleted** (rebuilt
    on demand on next use), so long-term idle cost is ~0.
- No engine / numeric changes; all compute output is identical.

## v32 — 2026-06-24

> New *IBGE 2022 census (population density)* reference-sampling strategy.
> Instead of spreading references uniformly, it samples them by where people
> actually live: a live, in-browser port of `census/sample_census.py` that
> fetches the census setores inside the DEM from a cloud FlatGeobuf over HTTP
> Range requests (only the bbox slice transfers, not the ~450 MB national
> file), weights each setor by population × (area inside the DEM / full area),
> picks setores by a 1-D Sobol inverse-CDF and drops points inside them with a
> 2-D Sobol rejection draw. Brazil-only and online-only (like the OSM and
> cloud features); replaces the current reference set.

### Features

- **New "IBGE 2022 census (population density)" reference-sampling strategy.** A
  fourth option in the density panel's *Sampling strategy* selector. Instead of
  spreading reference points uniformly (pseudo-random / Sobol / Halton), it
  samples them by **where people actually live** — a live, in-browser port of
  `census/sample_census.py`:
  - Fetches the census **setores** intersecting the current DEM's bounding box
    from a cloud-hosted **FlatGeobuf** over **HTTP Range requests** — only the
    bbox slice transfers (a few hundred KB for a city), never the ~450 MB
    national file. The dataset is the IBGE 2022 *malha de setores* joined to the
    *básico* population (`v0001`), built by the new `census/build_fgb.py` and
    served from `gs://telhas/simujoules/census/setores_br_pop.fgb`.
  - Weights each setor by `pop · (area clipped to the DEM / full area)`, picks
    setores by a **1-D Sobol inverse-CDF**, and places each point inside its
    setor with a **2-D Sobol** bbox draw + point-in-polygon rejection (structural
    parity with the Python; bit-parity is not required).
  - **Brazil-only** and **online-only** (consistent with the Overpass/FABDEM/
    cloud features) — clear messages when the DEM is projected, outside Brazil,
    has no populated setores, or the network/library is unavailable. Replaces the
    current reference set (like the GeoJSON file loader); JS-only, backend
    untouched. Adds the `flatgeobuf` CDN library (runtime-cached like the others).

## v30 — 2026-06-23

> Bundles now round-trip the "Comparar com cenário sem rede" (compare) view:
> the unconstrained energy/passes and the saved difference field are written
> to the bundle, the compare toggle + e-max-mode are recorded, and load
> rebuilds the scenario picker and difference view — no recompute. (Graph-mode
> compare restore is still a follow-up.)

### Fixes

- **Bundles now round-trip the "Comparar com cenário sem rede" (compare) view.**
  Export/import was unaware of the compare scenario: it saved only the constrained
  `energy`/`passes`, and metadata never recorded the `#vec-compare` toggle — so a
  reloaded compare bundle lost the displayed-scenario picker and the difference /
  unconstrained views entirely. Now `downloadBundle` writes the unconstrained
  energy + passes and the saved (network-masked, interp-filled) difference field
  (`energy_unconstrained.tif`, `energy_difference.tif`, `passes_unconstrained.tif`),
  `buildMetadata` records `compare` plus the previously-missing `e-max-mode`, and
  load restores the toggle and rebuilds `energyAlt`/`passesAlt` so the scenario
  picker and the orange/blue difference view come back without recomputing.
  (Graph-mode "follow the vectors" compare restore remains a known follow-up —
  graph results aren't cached in the bundle yet.)

## v29 — 2026-06-23

> Difference (network-cost) passes view recoloured from red/green to *orange*
> (network) + *azure-blue* (terrain) — additive complements that sum to white
> (max brightness on overlap) and stay distinguishable under red–green
> colour-blindness. The two passes control groups now have colour-chip labels
> (Network / Terrain).

### Features

- **Difference (network-cost) passes view: colourblind-safe recolour.** The
  two-scenario overlay went from light **red/green** (invisible to red–green
  colour-blindness; overlap only a soft yellow) to an **orange (network,
  constrained) / azure-blue (terrain, unconstrained)** additive-complement pair
  that sums to **white** — so where both scenarios route together brightness is
  maximal, while each colour alone sits on the blue–yellow opponent axis and
  stays discriminable under the common red–green CVD. The two passes control
  groups now carry colour-chip labels (**Network** / **Terrain**) so it's clear
  which channel each drives.

## v28 — 2026-06-23

> Faster network interpolation on large DEMs: the post-compute IDW fill now
> sizes its worker pool by `deviceMemory` instead of a fixed budget that
> pinned big DEMs to a single worker. Output unchanged.

### Internal

- **Network interpolation pool budgeted by `deviceMemory`.** The post-compute IDW
  network fill sized its worker pool against a fixed 1.5 GB budget, which pinned
  large DEMs (e.g. the 135 M-cell `sampa_geral`) to a single interp worker. It now
  budgets against `navigator.deviceMemory` (like `densityPoolSize`) plus the
  `#max-workers` override, so the interp parallelises across cores when the RAM is
  free (it runs after the Dijkstra workers are released; in Cloud mode the browser
  never ran them). Output unchanged.

## v27 — 2026-06-23

> Cloud *keep VM warm between runs* toggle: when ticked, a run leaves the VM
> up to reuse on the next run (only the first run pays the boot); the
> orchestrator lease + in-VM idle-watchdog stop it after ~15 min idle.
> Tab-hide no longer stops the VM in keep-warm mode. Default stays
> stop-after-each-run.

### Features

- **Cloud "keep VM warm between runs" toggle.** With it ticked, a run no longer
  stops the cloud VM when it finishes — the VM stays up so the next run reuses it
  instantly (only the first run of a session pays the ~1–2 min boot). The
  orchestrator lease + the in-VM idle-watchdog stop it after ~15 min idle (hard
  cap 2 h). In keep-warm mode, hiding/switching the tab no longer stops the VM;
  only a real page unload does. Default stays "stop after each run" (cost-safe).

## v26 — 2026-06-23

> Cloud compute source. The "Use native backend (Rust)" checkbox is now a
> three-way *Compute source* selector: *Browser* (in-page worker pool, the
> default), *Localhost* (the native Rust backend, with its URL field), and
> *Cloud*. Cloud drives a small local orchestrator (`http://127.0.0.1:8079`)
> that boots a pre-baked VM on demand, waits for it to be healthy, runs the
> compute through it, then stops the VM after the run (and on tab hide). A
> transfer-size estimate (upload / download / wire time) shows beforehand.
> Cloud is only available when the applet is served locally (the orchestrator
> listens on loopback). On any orchestrator or boot failure the run falls back
> to the in-browser worker pool. Browser/Localhost behaviour and engine
> bit-parity are unchanged.

### Features

- **Cloud compute source.** The single "Use native backend (Rust)" checkbox is
  now a three-way **Compute source** selector: **Browser** (in-page worker pool,
  the default), **Localhost** (the native Rust backend, with its URL field), and
  **Cloud**. Cloud drives a small local orchestrator (default
  `http://127.0.0.1:8079`) that boots a pre-baked VM on demand, waits for it to
  report healthy, proxies the existing `POST /density` and `POST /single`
  compute requests through it byte-for-byte, then stops the VM after each run
  (and on tab hide via a `sendBeacon` to `/cloud/stop`). While a compute is in
  flight the app extends the VM lease with a periodic `/cloud/keepalive`.
- **Transfer-size estimate.** With Cloud selected, a line shows the estimated
  upload / download bytes and the wire time at an assumed uplink/downlink, so
  the network cost of a remote run is visible before pressing Compute.
- **Cloud is local-only.** The Cloud option is offered only when the applet is
  served from `localhost`/`127.0.0.1`/`[::1]` or `file:` (the orchestrator
  binds loopback); otherwise it's disabled with an explanatory note.
- **Graceful fallback.** On any orchestrator-unreachable or VM-boot failure the
  run falls back to the in-browser worker pool, with a cloud-aware status
  message. Browser/Localhost behaviour and engine bit-parity are unchanged — the
  compute path is untouched; Cloud just sends the same bytes to a proxy URL.

## v25 — 2026-06-22

> Graph mode now RUNS the comparison instead of disabling it. "Constrain to
> network" is forced on + locked while "Compute on network graph (follow the
> vectors)" is on (graph mode is inherently network-constrained), but "Compare
> with unconstrained" stays togglable: graph mode then computes a full-DEM
> unconstrained *raster* scenario alongside the graph compute and exposes the
> energy difference (the cost of being restricted to the network) through the
> "Displayed scenario" picker (graph / unconstrained / difference). Native
> backend: "Use native backend (Rust)" moved out of the density panel (always
> visible) and now also accelerates single-source from/to/round ENERGY fields
> via a new `POST /single` endpoint — top-N routes, the destination path and
> "maximize" stay browser-only (the backend produces no routes), auto-fallback
> unchanged. energy-worker.js + backend/src/main.rs kept bit-parity
> (test-backend.mjs `+single` cases).

### Fixes

- **Graph mode locked out the comparison toggles instead of honouring them.**
  v24 greyed out both "Constrain to network" and "Compare with unconstrained"
  while "Compute on network graph (follow the vectors)" was on. Now graph mode
  *runs* the comparison: "Constrain to network" is forced on and locked (graph
  mode is inherently network-constrained), while "Compare with unconstrained"
  stays togglable. With it on, graph mode computes a full-DEM **unconstrained
  raster** scenario alongside the graph compute and exposes the energy
  difference (the cost of being restricted to the network) through the
  "Displayed scenario" picker — graph / unconstrained / difference.
- **The native backend was unusable with multi-reference density off.** "Use
  native backend (Rust)" lived inside the density panel, so it disappeared
  whenever density was unchecked. It's now a top-level compute option (always
  visible).

### Features

- **Native backend single-source energy fields.** The backend previously only
  computed multi-reference density. A new `POST /single` endpoint accelerates
  single-source `from`/`to`/`round` energy-field runs (energy + optional passes)
  on the native server too, with the same auto-fallback to browser workers.
  Top-N routes, the destination path, and "maximize" stay browser-only (the
  backend produces no routes). `energy-worker.js` and `backend/src/main.rs` are
  kept bit-parity — `test-backend.mjs` gained `+single` cases (from/to/round ×
  budget × portals × network × passes), all matching to 0 ULP.

## v24 — 2026-06-21

> Fix: "Calcular sobre o grafo da rede (seguir os vetores)" takes precedence
> over the raster "Restringir cálculo à rede" / "Comparar com cenário sem
> rede" toggles, so with graph mode on (it's remembered between sessions) the
> comparison never ran and its "Cenário exibido" dropdown never appeared.
> Graph mode now greys out and disables those two toggles (with a tooltip)
> while it's on, so the precedence is visible.

### Fixes

- **Graph mode silently suppressed the constrained-vs-unconstrained compare.**
  "Compute on network graph (follow the vectors)" wins the run dispatch over the
  raster "Constrain to network" / "Compare with unconstrained" toggles, so with
  graph mode on — and it's persisted in localStorage, so it can be on from a
  prior session — the compare never ran and its "Displayed scenario" dropdown
  (constrained / unconstrained / difference) never appeared. Graph mode now
  **greys out and disables** those two toggles (with an explanatory tooltip)
  while it's on, both on toggle and on load, so the precedence is visible.

## v23 — 2026-06-21

> OSM `ele` on bridge/tunnel decks (group 1d): "Pull bridges & tunnels from
> OSM" now also reads node `ele` tags and uses the mapped deck elevation for
> the raster portal endpoint heights (per-abutment, with way-`ele` /
> nearest-node fallback) instead of guessing from the bare-earth DEM. Unmapped
> ends fall back to the DEM, so a pull without `ele` is identical to v22.
> Persisted in the bundle; engine/backend kept bit-parity. Graph mode stays
> DEM-based.

### Features

- **OSM `ele` on bridge/tunnel decks (group 1d).** "Pull bridges & tunnels from
  OSM" now also fetches node `ele` tags and uses the mapped deck elevation for the
  raster **portal** endpoint heights, instead of guessing from the bare-earth DEM
  at the abutments. Per-abutment: the way-end node's `ele` if mapped, else a
  way-level `ele`, else the nearest mapped node from that end. Unmapped ends fall
  back to the DEM (NaN sentinel), so a pull **without** `ele` is byte-identical to
  v22. The mapped elevations are persisted in the bundle (`bridges.geojson`).

### Internal

- Portal endpoint heights (`hu`/`hv`) are threaded through the worker pool and the
  native backend Blob (now 32 B/portal: i32 u, i32 v, f64 lenM, f64 hu, f64 hv).
  `energy-worker.js buildPortalAdj` and `backend/src/main.rs build_portals` apply
  the identical NaN→DEM fallback and stay bit-parity (`test-backend.mjs` `+portals`
  cases now mix NaN and explicit `ele`). Graph mode ("follow the vectors") is
  unchanged (still DEM-based). A* top-N / maximise still ignore portals.

## v22 — 2026-06-21

> New 1c source: "Pull water from OSM" builds the impassable mask straight
> from Overpass — water areas (natural=water / riverbank / reservoir, incl.
> multipolygon relations), the open sea/ocean (from natural=coastline, with
> land-left/water-right orientation), and non-tunnelled waterway=river lines
> (with a "Rivers (lines) impassable" toggle). Streams and tunnelled waterways
> stay passable. It reuses the uploaded-mask pipeline (Invert, corridors,
> overlay, bundle). Needs a geographic DEM.

### Features

- **Pull water from OSM (group 1c).** A new button queries Overpass over the DEM
  extent and builds the impassable mask directly — no GeoTIFF upload needed.
  Impassable =
  - water **areas** (`natural=water` / `waterway=riverbank` / `landuse=reservoir`,
    ways **and** multipolygon relations) — even-odd polygon-filled, islands become
    holes;
  - the open **sea/ocean** (from `natural=coastline`, which OSM stores as a
    directed line with land-left/water-right) — filled by a horizontal **and**
    vertical orientation sweep that sets each span's side locally, so coastline
    gaps/open-ends never cascade into a leak (and islands/bays resolve correctly);
  - **non-tunnelled** `waterway=river` **lines** — supercover-rasterised so an
    8-connected route can't slip across; a **"Rivers (lines) impassable"** toggle
    turns this layer off without re-querying.

  Streams and tunnelled/culverted waterways stay passable. The result feeds the
  existing uploaded-mask pipeline, so Invert, bridge corridors, the overlay, the
  "Apply to compute" toggle, and bundle export all work unchanged. Geographic
  (lon/lat) DEM only.

## v21 — 2026-06-21

> Fix: "Load FABDEM for current viewport" crashed with "TypeError: t is not a
> function" — the tile-mosaic loop variable shadowed the i18n t() function
> after status strings were migrated to it. Renamed the loop variable; the
> button works again.

### Fixes

- **"Load FABDEM for current viewport" crashed** with `TypeError: t is not a
  function`. The tile-mosaic loop variable (`const t = opened[i]`, a tile)
  shadowed the i18n `t()` function, and the v19/v20 status-string migration
  added a `t("status.fabdem_mosaic", …)` call inside that loop — so it called
  the tile object instead of translating. Renamed the loop variable to `tile`
  (both tile loops in `loadFabdemForView`). App-only; engine/backend unchanged.

## v20 — 2026-06-20

> Bridge follow-ups. Deck passes/density now show up: a bridge portal jumps
> abutment→abutment, so deck cells previously rendered no passes even when the
> bridge carried heavy traffic — they're now painted with the crossing flow.
> Groups 1c (impassable mask) and 1d (bridges) light up when their data is
> loaded. And a new 1d "Extract from loaded network" button derives
> bridge/tunnel decks from the network already loaded in 1b (gpkg tags / OSM
> other_tags) — offline, no Overpass. Both 1c and 1d now have an "Apply to
> compute" toggle to enable/disable their effect without clearing the data.

### Fixes & improvements

- **Bridge deck passes/density now show up.** A bridge portal jumps
  abutment→abutment, so the deck's interior cells weren't in the path tree and
  rendered no passes/density even when the bridge carried heavy traffic. Deck
  cells are now painted with the flow crossing the bridge
  (`min(passes[endA], passes[endB])` — the portal's tree-edge flow), so a deck
  reads commensurate with its ends.
- **Groups 1c/1d highlight when loaded.** The impassable-mask (1c) and bridges
  (1d) groups now light up (accent border) once their data is loaded, matching
  1a/1b.
- **Extract bridges from the loaded vector network (1d).** A new
  "Extract from loaded network" button derives bridge/tunnel decks from the
  network already loaded in 1b — offline, no Overpass. Bridge tags are read from
  dedicated `bridge`/`tunnel`/`layer` columns when present, else parsed from an
  OSM-export `other_tags` hstore; reprojection is reused from the network load
  (no re-parse).
- **Toggle 1c/1d on/off.** The impassable-mask (1c) and bridges (1d) groups each
  get an "Apply to compute" checkbox to enable/disable their effect on the
  compute without clearing the loaded data (and it round-trips in bundles).

## v19 — 2026-06-19

> Optional OSM bridges & tunnels (group 1d). A dedicated "Pull bridges &
> tunnels from OSM" control queries Overpass for bridge (and optionally
> tunnel) ways over the DEM extent and models each as a level deck between its
> two ground abutments — useful for inland viaducts over valleys/saddles, not
> just water (a bare-earth DEM omits the deck, so routing over a bridge
> otherwise dives into the gap below). Each deck becomes a portal edge between
> its end cells at the flat-deck cost, relaxed alongside the grid edges, so
> the route over a bridge and the route under it (a cross-street beneath a
> viaduct) both stay correct — true multi-level routing on a 2.5-D grid. Graph
> mode ("follow the vectors") also goes multi-level: the OSM streets pull
> captures bridge/tunnel/layer tags, so a deck crossing a road at a different
> layer doesn't connect and deck edges read ~flat. Decks render on the map and
> persist in bundles as bridges.geojson. The native backend gained matching
> portal support (bit-for-bit parity). With no bridges loaded, results are
> unchanged.

### New features

- **OSM bridges & tunnels (group 1d).** A dedicated "Pull bridges & tunnels
  from OSM" control queries Overpass for `way[bridge]` (and optionally
  `tunnel=yes`) over the DEM extent and models each structure as a level deck
  between its two ground abutments. Decks render on the map and persist in
  bundles as `bridges.geojson`. Useful for inland viaducts over valleys/saddles,
  not just water — a bare-earth DEM omits the deck, so routing over a bridge
  otherwise dives into the gap below.
- **Multi-level routing via hybrid portal edges (raster modes).** Each deck
  becomes a portal edge between its end cells at the flat-deck cost, relaxed
  alongside the 8-connected grid edges. The cells **under** the deck keep their
  ground elevation, so the route **over** a bridge and the route **under** it
  (e.g. a cross-street beneath a viaduct) both stay correct — the true
  multi-level case a single-elevation cell-override cannot represent.
- **Graph mode ("follow the vectors") multi-level.** The OSM streets pull now
  captures each way's bridge/tunnel/layer tags; in graph mode a deck crossing a
  way at a different layer no longer forms a junction (overpass), and deck edges
  are flattened to a straight profile between their ground endpoints — so a
  viaduct reads ~flat and routes independently of the road beneath it.

### Internal

- Engine change: `dijkstra`/`densityField` (energy-worker.js) and
  `dijkstra_tree` (backend/src/main.rs) gain portal relaxation; portal costs are
  derived from the deck length + endpoint heights with the same asymmetric model
  in both, so they match bit-for-bit (`backend/test-backend.mjs` gains `+portals`
  parity cases; `test-worker-pool.mjs` gains portal regression cases). With no
  bridges loaded the path is inert — results are byte-identical. A* top-N and the
  max-cost DP path don't use portals yet (an admissible A* heuristic would break).

## v18 — 2026-06-19

> Optional impassable mask (group 1c). Upload a binary GeoTIFF (1 =
> impassable, e.g. water bodies); it's resampled onto the DEM grid by
> area-coverage majority (≥50% of a cell's footprint impassable ⇒ blocked;
> outside the mask's extent = passable), so it can have a different extent /
> resolution / CRS than the DEM. Masked cells block routing. With a vector
> network loaded (1b), an optional toggle carves narrow passable "bridge"
> corridors across the mask, each levelled to a smooth profile (land elevation
> at the shores, ramping to a ±offset at the bridge centre, clamped −5…+15 m).
> A "show on map" toggle paints blocked water (red) and corridors (green), and
> bundles gain impassable.tif. Engines unchanged — a run with no mask
> reproduces prior results exactly.

### New features

- **Impassable mask (group 1c).** Upload a binary GeoTIFF (1 = impassable,
  e.g. water bodies). It's resampled onto the DEM grid by area-coverage
  majority (a DEM cell is impassable iff ≥50% of its footprint is impassable
  in the source; outside the mask's extent cells are passable), so the mask
  can have a different extent / resolution / CRS than the DEM. Masked cells
  block all routing.
- **Network-carved bridge corridors.** With a vector network loaded (1b), an
  optional toggle lets the network carve narrow passable corridors across the
  mask. Each corridor is levelled to a smooth bridge profile — land elevation
  at each shore, a linear ramp up to a `±` offset at the bridge centre
  (clamped −5…+15 m), then back down — so routing crosses cleanly even where
  the DEM has no-data over water.
- **Verification overlay + bundle round-trip.** A "show on map" toggle paints
  the blocked water (red) and reopened corridors (green). Bundles now include
  `impassable.tif` and restore the mask, corridors and settings on reload.

### Internal

- The impassable mask, corridors and bridge offset are composed entirely
  app-side (`buildComputeGrid()`), so `energy-worker.js` and the Rust backend
  are unchanged — engine bit-parity is preserved. A run with no mask (or an
  all-zero mask) reproduces prior results exactly.

## v17 — 2026-06-19

> UI / accessibility pass. The "Load DEM" and "vector network" groups now
> light up once their data is loaded. Parameter & visualization choices
> persist across reloads (localStorage; session data like the DEM and points
> isn't saved — that's what bundles are for). The clear-points / place-random
> / clear-refs buttons are clustered together, and only the src/dst picker
> fades in density mode. The sidebar hint paragraphs were removed and their
> content moved into this Help modal (now also covering maximize, the OSM
> pull, the native backend, worker sizing and QMC sampling). Accessibility:
> the status line is an aria-live region, field labels are associated with
> their inputs, opacity sliders have labels, there's a keyboard focus ring,
> and the example loaders are buttons.

### Improvements

- **Loaded-state highlight.** The "Load DEM" (1) and "vector network" (1b)
  groups now light up (accent border + left bar) once their data is loaded,
  so it's obvious at a glance what's in play.
- **Choices persist across reloads.** Parameter and visualization settings
  (mode, α/β/η, budget, toggles, N refs, sampling, colormaps, opacities,
  ranges, network params, basemap, …) are saved to `localStorage` and
  restored on the next visit. Session data (the loaded DEM, src/dst, reference
  points) is deliberately not persisted — that's what bundles are for.
- **Point/reference buttons clustered.** "Clear points", "Place random" and
  "Clear refs" now sit together in the Pick-points group with "Clear points"
  on top. In density mode only the src/dst picker fades out (it's replaced by
  references) instead of the whole group, so the reference actions stay live.

### Accessibility

- The status line is now an `aria-live` region, so loads / computes / errors /
  point-picking are announced to assistive tech.
- Every field label is programmatically associated with its input; the layer
  opacity sliders got `aria-label`s; a keyboard `:focus-visible` ring was
  added (there was none); and the example-DEM loaders are real `<button>`s
  instead of `<a href="#">`.

### Sidebar declutter

- The explanatory hint paragraphs were removed from the sidebar and their
  content migrated into the Help modal (`?`), which now also documents the
  maximize/length-DP mode, the OSM/Overpass pull, the native backend,
  worker-pool sizing, QMC sampling, GeoJSON reference loading, the round-trip
  budget modes, and the energy/passes range & blend controls. Nothing was
  lost — just rehomed.

## v16 — 2026-06-19

> Time estimate fixed for network/graph runs. Graph mode ("follow the
> vectors") was estimated with the raster model (~1000× too high — a graph
> search is ∝ edges, not 135 M cells); it now uses a graph-size model. The IDW
> interpolation fill is now a separate phase (often the larger one) that
> scales with the max ray distance, and it's corrected independently of the
> compute. Toggling interpolate / compute-on-graph / constrain-to-network now
> updates the estimate. Native backend log line now echoes Emax / mode / type.

### Fixes

- Compute-time estimate is now correct for **network-graph and interpolation**
  runs (it was badly off for both):
  - **Graph mode** ("follow the vectors") was estimated with the *raster*
    model — cost ∝ 135 M grid cells — when a graph Dijkstra is ∝ the network's
    **edges**, orders of magnitude fewer. The estimate over-shot by ~1000×. It
    now uses a graph-size model (edges × refs), learned per-network via a new
    online correction.
  - **The IDW interpolation fill is now a separate phase**, not a fixed
    fudge bolted onto the compute. It frequently *dominates* a
    network-constrained run (it fills the whole grid while the compute touches
    only network cells/edges), and it scales with the **max ray distance**,
    which the old term ignored entirely. Graph-mode interp (single-worker) and
    raster-constrained interp (banded across the pool) are sized accordingly.
  - Compute and interpolation are corrected **independently** now — previously
    a slow interpolation inflated the compute correction (and a recompute would
    then over-estimate plain runs).
  - Toggling **Interpolate / Compute-on-graph / Constrain-to-network** (and the
    max-distance and smoothing inputs) now updates the estimate — those
    controls weren't wired to it before.
- Native backend log line is now self-describing: it echoes the request shape
  — `Emax=…, mode=…, type=vector|raster` — alongside the grid/slice info.

## v15 — 2026-06-19

> Reloading a bundle now restores all saved layers, not just the energy/passes
> fields. Top-N routes and the maximize path were already in the exported zip
> (routes.geojson / path.geojson) but the loader never read them back — it
> redrew the fields and asked you to recompute. They now come back and recolor
> exactly like a fresh compute, no recompute needed. (Graph-mode edges aren't
> restored yet.)

### Improvements

- Reloading an exported bundle now restores **all** saved layers, not just
  the energy and passes rasters. Top-N routes and the maximize path were
  already written to the zip (`routes.geojson` / `path.geojson`), but the
  loader never read them back — it redrew the fields and told you to
  recompute the lines. The GeoJSON is now parsed on reload and its
  coordinates converted back to cell indices (the exact inverse of the
  export mapping, gated on the same strict DEM-dimension match that guards
  the raster replay), so the routes/path come back and recolor exactly like
  a fresh compute, with no recompute needed. Any subset works — a maximize
  bundle restores its path, a top-N bundle its routes, a density bundle just
  its field. (Graph-mode `graph_edges.geojson` is still not restored — it
  needs the full graph object, not just edge geometry.)

## v14 — 2026-06-19 (unreleased)

> Compute-time estimate accuracy fix (was up to ~3× low, now ~±20% with no
> bias). Backend density on a large DEM was the main culprit: the estimate
> assumed all cores parallelise, ignoring that the server caps concurrent
> slices to a memory budget (1-2 fit on a 135 M-cell DEM, not cores-many) — it
> now replicates that cap (`/health` reports the memory budget). The
> calibration probe is now cell-capped (≤~1.5 s on any DEM, anchored on an
> unsaturated point — fixes a separate up-to-3.8× error on small DEMs), and an
> online correction learns actual/predicted per engine so the estimate
> converges to your machine within a run or two.

### Fixes

- Compute-time estimate is now accurate to ~±20% with no systematic bias
  (was up to ~3× low). Two independent errors were found by benchmarking
  estimate-vs-actual across DEMs (sampa_geral/centro/aguapreta), budgets,
  modes, and engines:
  - **Backend density on a large DEM under-estimated ~3×.** The estimate
    assumed parallelism scaled with cores (`min(refs, cores, 8)`), but the
    backend caps concurrent rayon slices to a *memory* budget — each slice
    holds full-grid scratch (~5 GB on the 135 M-cell DEM), so only 1-2 fit
    regardless of core count. It also used a native-speedup constant ~2× too
    low. The backend estimate now replicates the slice cap
    (`min(refs, cores, mem_budget / per_slice)`) — `GET /health` reports
    `mem_budget_bytes` — plus a bandwidth-contention term and a corrected
    nominal speedup.
  - **Small DEMs under-estimated up to ~3.8× at low budgets.** The probe ran
    at a fixed energy budget that *saturated* small grids (explored = the
    whole DEM), so the budget→explored extrapolation was anchored at a
    meaningless point. The calibration probe now caps by settled-cell count
    instead — bounding its wall time to ≤~1.5 s on any DEM (the responsiveness
    target) while always anchoring at an unsaturated point, with the explored
    and per-ref laws scaled from there.
  - An **online correction** now learns actual/predicted per engine from each
    completed compute (EMA), so the estimate converges to this machine and
    server's reality within a run or two — covering the residual the
    inherently server-dependent backend factor can't be predicted a priori.

## v13 — 2026-06-18 (unreleased)

> "Follow the vectors" network-graph mode (new graph-engine.js): with a vector
> network loaded, an optional toggle routes on the real polyline graph
> (planarised — junctions at crossings or only at shared endpoints) instead of
> the rasterised mask, so passes/paths trace the vectors with no staircase;
> all compute modes; colored-vector overlay; JS-only.

### Features

- "Follow the vectors" network-graph mode (new `graph-engine.js`). When a
  vector network is loaded, the optional *Compute on network graph* toggle
  routes on the real polyline graph instead of the rasterised mask, so
  passes/paths trace the vectors with no staircase, corner-cutting, or
  width-fattening. The network is planarised with a selectable junction mode
  — *also at crossings* (splits segments at intersections so at-grade
  crossings route) or *only shared endpoints* (connects solely where lines
  share a vertex, preserving bridges/overpasses). Edge costs reuse the exact
  asymmetric energy model, sampled along the true geometry over the DEM
  (bit-parity with the grid step asserted in `test-graph-engine.mjs`). All
  compute modes are supported (from/to, round, top-N routes, maximize,
  multi-reference density), results render as a colored-vector overlay, and
  style-knob changes recolor without recomputing. JS-only — the Rust backend
  is untouched.

## v12 — 2026-06-12 (unreleased)

> Density worker pool (multi-core) + Dijkstra heap optimisations (~10× density
> runs). Optional native Rust backend (off by default, density only,
> auto-fallback). QMC (Sobol/Halton) sampling option for random reference
> placement. Round-trip budget mode: cap each leg or the round-trip total;
> round-mode passes count only completable (in-budget) trajectories. "Energy
> color" passes blend (hue from energy, opacity from passes). Optional
> vector-network rendering (black lines, configurable ground width + opacity;
> passes overlay stacks above the network; stacking reorderable via a modal)
> and a "constrain compute to network" toggle. Basemap selector (OSM / Carto
> minimal / solid colours). Export of rendered energy/passes PNGs with world
> files. OSM (Overpass) street-network pull. Constrained-vs-unconstrained
> comparison: interpolated energy difference + additive red/green passes
> overlay with per-channel controls (regular and density modes). Interpolation
> prefilter + worker-pool banding. Density radix-heap engine (in-browser
> density within ~20% of the native backend on huge DEMs). Compute-time
> estimate is now budget- and engine-aware (per-DEM calibration probe at
> load): changing the energy budget, alpha, worker count, or backend now moves
> the estimate (it previously ignored the budget entirely). Density scales to
> large workloads: leaner f32 workers + deviceMemory-budgeted pool + opt-in
> "max compute workers" override; the native backend caps parallel slices to a
> memory budget (SIMU_MAX_MEM_GB) so it no longer OOM-crashes at high ref
> counts. Backend liveness/progress fixes. SEO/LLM metadata (description,
> canonical, Open Graph, JSON-LD, llms.txt, sitemap). Fixes: PWA manifest
> restored, service-worker install bug, offline caching of CDN libs (SRI +
> crossorigin), 3-D GeoPackage (Z/M) parsing, stale-result race on DEM/network
> swap mid-compute, worker-crash handling, XSS hardening of Bundle-before-DEM
> loading order now restores correctly (pending-bundle re-apply).
> Density+network Compute no longer aborts silently (null-src re-snap bug);
> network clicks snap grid-wide (no more snap-radius dead-end); .gpkg geometry
> column name read from metadata; empty-on-DEM networks rejected loudly.

### Performance

- Multi-reference density runs split across a worker pool
  (`min(cores − 1, K, memory cap)`) — near-linear speedup, merged on the
  main thread. Combined with Dijkstra heap optimisations (hole-sifting,
  zero-allocation pops, flat-index neighbour deltas): ~10× on typical
  8-core density runs, bit-identical outputs.
- Optional native Rust backend (`backend/`, **off by default**): density
  runs on all cores via rayon, radix-heap Dijkstra, scratch-buffer reuse,
  ~7× over the sequential JS path; automatic fallback to browser workers.
- Compute-time estimate is now budget- and engine-aware. It was assuming a
  full-grid Dijkstra at a fixed rate, so changing the energy budget didn't
  move it at all (off by ~3-18× on huge DEMs). A one-shot calibration probe
  at DEM load now learns this terrain's real per-cell rate and
  budget→explored relationship; the live estimate scales with the budget
  (explored ∝ (eMax/alpha)²), divides by the density worker-pool size, and
  reflects the native backend when enabled. Shows "estimating…" until the
  probe lands.
- Density compute engine rewritten (`densityField` in `energy-worker.js`):
  one reused scratch set with targeted reset/accumulate over only the
  explored cells (an energy budget makes that a small fraction of the
  grid), and an exact monotone **radix heap** matching the native
  backend's queue. On the 135 M-cell `sampa_geral` DEM (5 refs, budget
  150) this brings the in-browser density run to within ~15-20% of the
  native Rust backend's compute time — both are memory-bandwidth-bound at
  that size, so the residual is the JS-vs-native floor. Like the backend,
  the radix heap settles in exact cost order except on genuine f64 cost
  ties (either equal-cost parent is a valid optimum); the browser density
  field now matches the backend's tie behaviour rather than the old binary
  heap's.
- Density scales to large workloads without crashing. Browser: density
  workers are leaner (passes + density f32, energySum stays f64), and the
  pool memory cap now budgets against `navigator.deviceMemory` with an
  accurate per-worker estimate — so medium DEMs parallelise where they
  couldn't before. A 135 M-cell DEM still runs single-threaded on 16 GB
  (two workers can't fit; `deviceMemory` caps at 8 GB so we can't detect
  bigger machines) — an optional "Max compute workers" override lets users
  who know they have the RAM force parallelism. Backend: it no longer
  OOM-crashes at high ref counts — concurrent rayon slices are capped to a
  memory budget (auto-detected, or `SIMU_MAX_MEM_GB` / `--max-mem-gb` /
  `RAYON_NUM_THREADS`); fewer slices just run more refs serially. Scratch
  `passes` is f32 (parity-safe).

### Features

- Quasi-Monte-Carlo sampling option (Sobol / Halton) for "Place random"
  reference placement; sequences continue across clicks.
- Round-trip budget mode: energy budget can cap each leg (old behaviour,
  default) or the round-trip total ("Budget applies to" select).
- Round-mode passes are filtered: only completable (in-budget, displayed)
  destinations count as trajectory endpoints.
- "Energy color" passes blend mode: corridor hue from the energy field's
  colormap, opacity from the passes intensity (min/max/γ shape the alpha).
- Optional vector-network rendering: black lines at a configurable ground
  width (default 4 m, zoom-compensated) with an opacity slider,
  canvas-rendered, 2 M-vertex safety cap. Layers stack deterministically
  via dedicated panes (default relief < energy < network < passes <
  routes), user-reorderable via the "Layer stacking order" modal
  (persisted per device).
- "Constrain compute to network" toggle — keep a network loaded (and
  drawn) without restricting the search graph.
- Basemap selector: OSM, Carto minimalist dark/light (no labels), or
  solid black / white / gray with no tiles.
- "Export rendered images": zips the displayed energy/passes PNGs with
  world files (.pgw/.prj) — styled layers drop into QGIS georeferenced.
- "Pull streets from OSM": queries Overpass for highway=* over the
  current map view ∩ DEM extent and rasterises the ways as the network —
  no .gpkg needed.
- "Compare with unconstrained": with a constraining network, Compute runs
  both scenarios in parallel and a selector switches the energy layer
  between constrained / unconstrained / difference (the energy cost of
  the network).
- Changelog section in the help modal (collapsed by default).
- SEO/LLM metadata: meta description, canonical URL, Open Graph/Twitter
  cards, schema.org WebApplication JSON-LD, noscript summary, llms.txt,
  sitemap.xml; lang attribute fixed to pt-BR (matches default content).
  deploy.sh ships llms.txt, sitemap.xml and CHANGELOG.md.

- Network interpolation is much faster: an integer chamfer prefilter
  skips cells provably beyond any ray's reach (~4× on networks smaller
  than the DEM), and the fill runs banded across the worker pool
  (~×cores). Outputs stay bit-identical. Smoothing runs as a single
  post-merge pass.
- Scenario comparison extended: passes are computed for both scenarios
  (signed difference shows corridors the network creates), and the
  comparison also works in multi-reference density mode (two sequential
  runs splitting the progress bar, browser pool or native backend). The
  selector now switches energy AND passes together. In "difference" mode
  the passes layer overlays both scenarios — constrained light red,
  unconstrained light green, additively blended (overlap sums to a soft
  yellow, coincident corridors brighten). The channels share one scale by
  default; a green-channel sub-panel (min/max/γ/mean filter, blank =
  inherit red) lets each be tuned independently. The energy difference is analysed on network cells and then
  interpolated across the grid like the constrained field (when interp is
  on).

### Fixes

- PWA manifest restored (deleted in the v11 commit; broke deploys, blocked
  every future service-worker install, and PWA install).
- Service worker: synchronous `Response.clone()` (intermittent cache-write
  failures), `event.waitUntil` on background cache writes, 5xx navigation
  fallback to the cached shell, maskable icons precached.
- CDN libraries get SRI hashes + `crossorigin` — also makes them
  runtime-cacheable, fixing offline mode.
- GeoPackage parser handles ISO Z/M geometry types (1002 etc.) — 3-D
  .gpkg files no longer rasterise to an empty network.
- Stale-result race fixed: loading a DEM/network mid-compute cancels
  in-flight workers (generation counter) instead of rendering old arrays
  onto the new grid.
- Worker crash/load failure now surfaces an error instead of leaving the
  UI stuck on "Computing…".
- User-derived strings escaped before status-bar HTML interpolation.
- Native-backend runs: liveness ticker (elapsed time) while the server
  computes; errors after a successful response surface instead of
  silently recomputing in the browser; response parsed zero-copy (the
  backend 8-byte-aligns its payload); the post-merge network
  interpolation phase shows status + progress (it previously looked like
  a hang on large DEMs).
- Density mode + constraining network: Compute used to abort silently —
  the compute-time network re-snap treated the (always-null in density
  mode) src point as a snap failure and returned before dispatching any
  work. src/dst are now only re-snapped when set; density reference
  points get their own re-snap onto the network (markers follow), and
  "Place random" samples are snapped to the network at placement time.
- Network snap no longer dead-ends: clicks snap to the nearest network
  cell grid-wide (expanding-ring search) instead of being rejected beyond
  the snap-radius input — on sparse networks every click used to fail,
  leaving Compute permanently disabled. Networks that rasterise to 0 cells
  (CRS/geometry mismatch) are rejected loudly instead of silently bricking
  clicks; the GeoPackage geometry column name is now read from
  gpkg_geometry_columns instead of being hardcoded to "geom".
- Bundle-before-DEM order now works: a bundle loaded without (or against
  the wrong) DEM is held as pending — rasters included — and re-applied
  automatically when a DEM with matching dimensions is loaded. Previously
  the DEM load wiped the restored src/dst/ref points and the bundle's
  rasters were lost.
- Density-mode map clicks no longer silently set src/dst when placement
  is "random"; "Refresh style" button no longer loses its PT translation;
  deploy.sh staging-dir leak and GNU-cp portability fixed.

## v11 — 2026-05-13

> Wasm engine removed (JS worker only). Fix layered-DP backtrack direction bug
> (spurious "backtrack_fail"); fix ReferenceError in result metadata.

- Wasm engine removed — JS worker is the only compute engine.
- Fix layered-DP backtrack direction bug (spurious `backtrack_fail`).
- Fix ReferenceError on `autoMax`/`passesMax` in result metadata.

## v8–v10 — 2026-05

> Reverse-optimisation (maximize energy) toggle; length-constrained max-cost
> path via layered DP; DP failures surfaced in the UI instead of the console.

- Reverse-optimisation toggle (maximize energy): edge costs inverted
  against a precomputed `MAX_EDGE_COST`.
- Length-constrained max-cost path via layered DP (exactly L edges,
  memory-capped).
- DP failures (unreachable, memory cap) surfaced in the UI via warning
  messages.

## v4–v7 — 2026-05

> DEM relief layer (cmocean.phase + slope); locate-me button; OOM fixes for
> huge DEMs (reservoir-sampled percentiles, stride-capped canvas);
> drawer/z-index and iOS private-browsing fixes.

- DEM relief layer: cmocean.phase elevation × slope hillshade.
- Locate-me button; mobile drawer refinements.
- OOM fixes for 100 M-cell DEMs: reservoir-sampled percentiles,
  stride-downsampled relief canvas, slope buffer dropped after render.
- Same OOM fix applied to the energy/passes renderer; skip relief on
  non-geographic DEMs; harden localStorage for iOS private browsing.

## v1–v3 — 2026-05-08

> First public shell: GeoTIFF DEM loading, asymmetric-cost Dijkstra energy
> fields, passes count, top-N routes, multi-reference density, vector-network
> constraint, bundle export (GeoTIFF + JSON-LD), PT/EN, FABDEM viewport
> loader, PWA shell.

- First public shell: GeoTIFF DEM loading (geotiff.js 3.x), asymmetric-cost
  8-connected Dijkstra energy fields (α/β/η model), passes count, top-N
  routes with repulsion modes, multi-reference density, vector-network
  constraint (.gpkg via sql.js), GDAL-style IDW fill, bundle export
  (georeferenced GeoTIFFs + JSON-LD metadata), PT/EN i18n, FABDEM viewport
  loader, PWA shell with offline precache.
