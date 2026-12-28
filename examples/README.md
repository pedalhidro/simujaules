# examples/

The two files behind the welcome card's **São Paulo** button (`app/examples.js`).
They are committed, and `deploy.sh` ships them to `gs://simujaules/examples/`.

| File | What it is |
| --- | --- |
| `sampa-30m.tif` | "Sampa Sítio Urbano" (`dem/sampa_geral.tif`, 5 m) averaged to 30 m: 2449 × 1459 cells, EPSG:4326, Float32 metres, not smoothed |
| `sampa-30m-setup.zip` | An ordinary app bundle **without results**, on that terrain's grid: all the streets (`network.tif`) and the cycling ones among them (`network_cycling.tif`: without the main roads that have no cycling infrastructure), water (`impassable.tif`), bridges and tunnels (`bridges.geojson`), 100 reference points placed by the 2022 census, and the settings of the comparison (round trip, 150 kJ each way; free terrain × all streets × cycling streets) |

The comparison itself is not stored: it runs in the browser when the example
opens, with the visitor's own weight and power.

**Why files and not live pulls:** the same streets and bridges read live cost
about 67 MB each from the collective's storage (paid with the public credits);
the setup file is 0.6 MB.

## Rebuilding

```sh
python3 examples/build-terrain.py sampa_geral.tif examples/sampa-30m.tif   # only if the terrain changes
(cd e2e && npm ci) && node examples/build-setup.mjs                         # refresh streets/water/bridges/points
node examples/build-setup.mjs --streets-only                                # refresh the streets only
```

The setup is tied to the terrain's exact grid: rebuild it whenever the `.tif`
changes. A new setup places 100 other points (the census draw is random).

## Credits

Streets, water and bridges © OpenStreetMap contributors, ODbL 1.0. Population:
IBGE, Censo 2022.
