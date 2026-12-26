# world-data

Country names, flags and outline shapes for 250 countries and territories,
stored locally so that nothing depends on an external service at runtime.

## Contents

| Path | Contents |
|---|---|
| `countries.json` | English and Japanese names, ISO codes, capital, region, coordinates, area, borders |
| `flags/<code>.svg` | Flag, 4:3 |
| `shapes/<code>.svg` | Country outline, longest side 1000 units, `fill="currentColor"` |
| `world.svg` | World map with one `<path id="<code>">` per country |
| `LICENSES/` | License texts shipped with the source packages |

`<code>` is the lowercase ISO 3166-1 alpha-2 code (`jp`), available as `code`
in `countries.json`. Kosovo uses the unofficial code `xk`.

English names are in `name` and `officialName`, Japanese names in `nameJa` and
`officialNameJa`. For young children, `nameKana` has the common Japanese name
without kanji: katakana, with hiragana in place of kanji (`にほん`,
`みなみアフリカ`).

Use `independent` or `unMember` to leave out territories.

## Highlight a country on the world map

Put the contents of `world.svg` inline in the page. An `<img>` tag does not
allow styling individual countries. Then use CSS:

```css
#jp { fill: #e5484d; }
```

or JavaScript:

```js
document.getElementById('jp').style.fill = '#e5484d';
```

Countries too small to see on the map are drawn as dots.

## Rebuild

The generated files are committed, so this is only needed to change the data.

```sh
npm ci
npm run build
npm run check
```

Make corrections in `build.mjs`, because the build overwrites its outputs.

## Known limitations

- The data covers present-day countries only, not former ones such as
  Yugoslavia. `countries.json` is based on a release from February 2025, with
  later corrections listed in `CORRECTIONS` in `build.mjs`.
- Each shape uses its own projection and scale. Shapes cannot be compared by
  size or joined into a world map. Use `world.svg` for that.
- Shapes include remote islands. Widely scattered countries, such as Kiribati
  (`ki`) and the U.S. Minor Outlying Islands (`um`), are almost invisible at
  small sizes.
- Very small countries have coarse outlines. Vatican City is a triangle.
- Borders follow Natural Earth's Japan point of view: for example, the Northern
  Territories are part of Japan and Crimea is part of Ukraine. The Golan
  Heights, Abyei and a few other small areas belong to no country and are left blank.
  This is a choice of data source, not a political statement.

## Sources and licenses

Retrieved on 2026-12-26. Each part of this repository has its own license.

| Data | Source | License |
|---|---|---|
| `countries.json` | [world-countries](https://github.com/mledoze/countries) 5.1.0, modified | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| `flags/` | [flag-icons](https://github.com/lipis/flag-icons) 7.10.0 | MIT |
| `shapes/`, `world.svg` | [Natural Earth](https://www.naturalearthdata.com/) 5.1.2, converted to SVG | Public domain |

`countries.json` is made available under the Open Database License. If you
publish a modified version of it, you must credit the source and use the same
license.
