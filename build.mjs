// Regenerates countries.json, world.svg, flags/, shapes/ and LICENSES/ from
// pinned npm packages and Natural Earth files. Put manual corrections in this file: outputs are overwritten.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = import.meta.dirname;
const pkg = (...p) => path.join(root, 'node_modules', ...p);
const out = (...p) => path.join(root, ...p);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const SIZE = 1000; // longest side of a shape, in SVG units
const WORLD_WIDTH = 2000;
const TINY = 5; // world map: countries smaller than this become a dot
const DOT = 3; // radius of that dot
const RAD = Math.PI / 180;

const toVector = ([lon, lat]) => [
  Math.cos(lat * RAD) * Math.cos(lon * RAD),
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
];

function meanCenter(vectors) {
  const [x, y, z] = vectors.reduce(
    (s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]],
    [0, 0, 0],
  );
  return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
}

// Lambert azimuthal equal-area projection. Centering it on each country keeps
// distortion low and avoids a split at the antimeridian (Russia, Fiji, ...).
function projector([lon0, lat0]) {
  const sin0 = Math.sin(lat0 * RAD);
  const cos0 = Math.cos(lat0 * RAD);
  return ([lon, lat]) => {
    const d = (lon - lon0) * RAD;
    const sin = Math.sin(lat * RAD);
    const cos = Math.cos(lat * RAD);
    const k = Math.sqrt(2 / (1 + sin0 * sin + cos0 * cos * Math.cos(d)));
    return [k * cos * Math.sin(d), -k * (cos0 * sin - sin0 * cos * Math.cos(d))];
  };
}

function ringArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
}

function shapeSvg(code, geometry) {
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

  // Area-weighted center, so detailed coastlines do not skew the result.
  const center = meanCenter(
    polygons.map(([outer]) => {
      const vectors = outer.map(toVector);
      const c = meanCenter(vectors);
      const area = ringArea(outer.map(projector(c)));
      return toVector(c).map((n) => n * area);
    }),
  );

  const project = projector(center);
  const rings = polygons.flat().map((ring) => ring.map(project));
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of rings.flat()) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const scale = SIZE / Math.max(maxX - minX, maxY - minY);
  const round = (n) => Math.round(n * 10) / 10;

  let d = '';
  for (const ring of rings) {
    const points = ring
      .map(([x, y]) => `${round((x - minX) * scale)} ${round((y - minY) * scale)}`)
      .filter((p, i, all) => p !== all[i - 1]);
    if (points[0] === points.at(-1)) points.pop();
    if (points.length >= 3) d += `M${points.join('L')}Z`;
  }
  if (!d) throw new Error(`Empty shape: ${code}`);

  const width = round((maxX - minX) * scale);
  const height = round((maxY - minY) * scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><path fill="currentColor" fill-rule="evenodd" d="${d}"/></svg>\n`;
}

// Equal Earth projection (Savric, Patterson and Jenny, 2018).
function equalEarth([lon, lat]) {
  const [a1, a2, a3, a4] = [1.340264, -0.081106, 0.000893, 0.003796];
  const m = Math.sqrt(3) / 2;
  const t = Math.asin(m * Math.sin(lat * RAD));
  const t2 = t * t;
  const t6 = t2 ** 3;
  return [
    (lon * RAD * Math.cos(t)) / (m * (a1 + 3 * a2 * t2 + t6 * (7 * a3 + 9 * a4 * t2))),
    -t * (a1 + a2 * t2 + t6 * (a3 + a4 * t2)),
  ];
}

function worldSvg(items) {
  const [halfWidth] = equalEarth([180, 0]);
  const halfHeight = -equalEarth([0, 90])[1];
  const scale = WORLD_WIDTH / (2 * halfWidth);
  // Snapping to a shared grid shrinks the file and keeps borders aligned.
  const round = (n) => Math.round(n * 5) / 5;

  const areas = [];
  const dots = []; // drawn last, so that neighbors do not cover them
  for (const { code, name, geometry } of items) {
    const polygons =
      geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    let d = '';
    let largest = { extent: -1 };
    for (const polygon of polygons) {
      polygon.forEach((ring, i) => {
        const raw = ring.map(equalEarth).map(([x, y]) => [
          (x + halfWidth) * scale,
          (y + halfHeight) * scale,
        ]);
        if (i === 0) {
          const xs = raw.map((p) => p[0]);
          const ys = raw.map((p) => p[1]);
          const [x1, x2] = [Math.min(...xs), Math.max(...xs)];
          const [y1, y2] = [Math.min(...ys), Math.max(...ys)];
          const extent = Math.max(x2 - x1, y2 - y1);
          if (extent > largest.extent) {
            largest = { extent, x: round((x1 + x2) / 2), y: round((y1 + y2) / 2) };
          }
        }
        const points = raw
          .map(([x, y]) => `${round(x)} ${round(y)}`)
          .filter((p, j, all) => p !== all[j - 1]);
        if (points[0] === points.at(-1)) points.pop();
        if (points.length >= 3) d += `M${points.join('L')}Z`;
      });
    }
    // Tiny countries get a dot, so that highlighting them is visible.
    const isDot = largest.extent < TINY;
    if (isDot) {
      const { x, y } = largest;
      d = `M${round(x - DOT)} ${y}a${DOT} ${DOT} 0 1 0 ${2 * DOT} 0a${DOT} ${DOT} 0 1 0 ${-2 * DOT} 0Z`;
    }
    const title = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    (isDot ? dots : areas).push(
      `<path id="${code}" d="${d}"><title>${title}</title></path>`,
    );
  }

  const height = round(2 * halfHeight * scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORLD_WIDTH} ${height}" fill="#d5d9de" fill-rule="evenodd" stroke="#fff" stroke-width="0.5" stroke-linejoin="round">\n${[...areas, ...dots].join('\n')}\n</svg>\n`;
}

// Natural Earth is not on npm, so its files are downloaded once and verified.
const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/';
async function download(file, sha256) {
  const cached = out('.cache', path.basename(file));
  if (!fs.existsSync(cached)) {
    const response = await fetch(NATURAL_EARTH + file);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    fs.mkdirSync(out('.cache'), { recursive: true });
    fs.writeFileSync(cached, Buffer.from(await response.arrayBuffer()));
  }
  const actual = createHash('sha256').update(fs.readFileSync(cached)).digest('hex');
  if (actual !== sha256) throw new Error(`Checksum mismatch: ${cached}`);
  return cached;
}

// Several features can share a code (Brazil and Brazilian Island), so merge them.
function byCode(file) {
  const result = new Map();
  for (const { properties, geometry } of readJson(file).features) {
    const code = properties.ISO_A2_EH;
    const polygons =
      geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    if (!result.has(code)) result.set(code, { type: 'MultiPolygon', coordinates: [] });
    result.get(code).coordinates.push(...polygons);
  }
  return result;
}

const japanView = byCode(
  await download(
    'geojson/ne_10m_admin_0_countries_jpn.geojson',
    '11bc047064a5cf2db03efc2aece341e657df2dd59ad715a8221cc1575697df1b',
  ),
);
const isoView = byCode(
  await download(
    'geojson/ne_10m_admin_0_countries_iso.geojson',
    '60eb10aa951f5872507c9436937508b09be4b43dc9fa7aad7644f23ef12e1cad',
  ),
);
// Clipperton Island, off Mexico, would shrink the shape of France to a speck.
const france = isoView.get('FR');
france.coordinates = france.coordinates.filter(([outer]) => outer[0][0] > -100);

const naturalEarthLicense = await download(
  'LICENSE.md',
  '2631b5b39b6d1acc56de75235109b5af2dbb4b0ac5a127b6f06185977247fd4b',
);

// The Japan view merges overseas territories into their parent countries. The
// ISO view separates them, so use it for both sides of each split.
const ISO_VIEW_CODES = new Set([
  ...['FR', 'GF', 'GP', 'MQ', 'RE', 'YT'],
  ...['NO', 'BV', 'SJ'],
  ...['NL', 'BQ'],
  ...['NZ', 'TK'],
  ...['CC', 'CX'],
]);

function geometryFor({ cca2 }) {
  const geometry = (ISO_VIEW_CODES.has(cca2) ? isoView : japanView).get(cca2);
  if (!geometry) throw new Error(`No outline: ${cca2}`);
  return geometry;
}

// Fixes for errors or outdated values in world-countries 5.1.0.
const CORRECTIONS = {
  AE: { nameJa: 'アラブ首長国連邦' }, // was the abbreviation "UAE"
  FJ: { officialNameJa: 'フィジー共和国' }, // was the name used before 2009
  GQ: { capital: ['Ciudad de la Paz'] }, // capital moved in January 2026
  // Common and official names were swapped.
  KN: { nameJa: 'セントキッツ・ネービス', officialNameJa: 'セントキッツ・ネーヴィス連邦' },
  KP: { officialNameJa: '朝鮮民主主義人民共和国' }, // was the common name
  TW: { nameJa: '台湾', officialNameJa: '中華民国' }, // swapped, as for KN
  VA: { unMember: false }, // observer state, not a member
};

// Kana spellings of the Japanese names that contain kanji or Latin letters.
// Kanji become hiragana. All other names are already in katakana.
const KANA_NAMES = {
  AE: 'アラブしゅちょうこくれんぽう',
  AQ: 'なんきょくたいりく',
  AS: 'アメリカりょうサモア',
  BL: 'サン・バルテルミーとう',
  BQ: 'ボネール・シントユースタティウス・サバ',
  BV: 'ブーベとう',
  CC: 'ココスしょとう',
  CD: 'コンゴみんしゅきょうわこく',
  CF: 'ちゅうおうアフリカ',
  CG: 'コンゴきょうわこく',
  CK: 'クックしょとう',
  CN: 'ちゅうごく',
  CX: 'クリスマスとう',
  DM: 'ドミニカこく',
  DO: 'ドミニカきょうわこく',
  EH: 'にしサハラ',
  FK: 'フォークランドしょとう',
  FO: 'フェローしょとう',
  GF: 'フランスりょうギアナ',
  GQ: 'せきどうギニア',
  GS: 'サウスジョージア・サウスサンドウィッチしょとう',
  HK: 'ほんこん',
  HM: 'ハードとうとマクドナルドしょとう',
  IM: 'マンとう',
  IO: 'イギリスりょうインドようちいき',
  JP: 'にほん',
  KP: 'きたちょうせん',
  KR: 'かんこく',
  KY: 'ケイマンしょとう',
  MH: 'マーシャルしょとう',
  MK: 'きたマケドニア',
  MP: 'きたマリアナしょとう',
  NF: 'ノーフォークとう',
  PF: 'フランスりょうポリネシア',
  PM: 'サンピエールとうおよびミクロンとう',
  PN: 'ピトケアンしょとう',
  SB: 'ソロモンしょとう',
  SJ: 'スヴァールバルしょとうおよびヤンマイエンとう',
  SS: 'みなみスーダン',
  TC: 'タークス・カイコスしょとう',
  TF: 'フランスりょうなんぽう・なんきょくちいき',
  TL: 'ひがしティモール',
  TW: 'たいわん',
  UM: 'がっしゅうこくりょうゆうしょうりとう',
  VG: 'イギリスりょうヴァージンしょとう',
  VI: 'アメリカりょうヴァージンしょとう',
  ZA: 'みなみアフリカ',
};

for (const dir of ['flags', 'shapes', 'LICENSES']) {
  fs.rmSync(out(dir), { recursive: true, force: true });
  fs.mkdirSync(out(dir));
}

const countries = readJson(pkg('world-countries', 'countries.json'))
  .map((c) => ({
    code: c.cca2.toLowerCase(),
    alpha2: c.cca2,
    alpha3: c.cca3,
    numeric: c.ccn3,
    name: c.name.common,
    officialName: c.name.official,
    nameJa: c.translations.jpn.common,
    officialNameJa: c.translations.jpn.official,
    nameKana:
      KANA_NAMES[c.cca2] ?? CORRECTIONS[c.cca2]?.nameJa ?? c.translations.jpn.common,
    capital: c.capital ?? [],
    region: c.region,
    subregion: c.subregion,
    latlng: c.latlng,
    area: c.area,
    borders: c.borders,
    landlocked: c.landlocked,
    independent: c.independent ?? null,
    unMember: c.unMember,
    ...CORRECTIONS[c.cca2],
    _source: c,
  }))
  .sort((a, b) => (a.code < b.code ? -1 : 1));

for (const { code, _source } of countries) {
  fs.copyFileSync(
    pkg('flag-icons', 'flags', '4x3', `${code}.svg`),
    out('flags', `${code}.svg`),
  );
  fs.writeFileSync(out('shapes', `${code}.svg`), shapeSvg(code, geometryFor(_source)));
}

fs.writeFileSync(
  out('countries.json'),
  JSON.stringify(countries.map(({ _source, ...c }) => c), null, 2) + '\n',
);
fs.writeFileSync(
  out('world.svg'),
  worldSvg(
    countries.map((c) => ({ code: c.code, name: c.name, geometry: geometryFor(c._source) })),
  ),
);
fs.copyFileSync(naturalEarthLicense, out('LICENSES', 'natural-earth.txt'));
for (const name of ['world-countries', 'flag-icons']) {
  fs.copyFileSync(pkg(name, 'LICENSE'), out('LICENSES', `${name}.txt`));
}
console.log(`Built ${countries.length} countries`);
