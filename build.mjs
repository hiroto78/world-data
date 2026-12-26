// Regenerates countries.json, flags/, shapes/ and LICENSES/ from the pinned
// npm packages. Put manual corrections in this file: outputs are overwritten.
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';

const root = import.meta.dirname;
const pkg = (...p) => path.join(root, 'node_modules', ...p);
const out = (...p) => path.join(root, ...p);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const SIZE = 1000; // longest side of a shape, in SVG units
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

const naturalEarth = readJson(pkg('world-atlas', 'countries-10m.json'));
const kosovo = feature(naturalEarth, naturalEarth.objects.countries).features.find(
  (f) => f.properties.name === 'Kosovo',
);

function geometryFor(country) {
  // world-countries ships an empty outline for Kosovo.
  if (country.cca2 === 'XK') return kosovo.geometry;
  const file = `${country.cca3.toLowerCase()}.geo.json`;
  return readJson(pkg('world-countries', 'data', file)).features[0].geometry;
}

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
    capital: c.capital ?? [],
    region: c.region,
    subregion: c.subregion,
    latlng: c.latlng,
    area: c.area,
    borders: c.borders,
    landlocked: c.landlocked,
    independent: c.independent ?? null,
    unMember: c.unMember,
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
for (const name of ['world-countries', 'flag-icons', 'world-atlas']) {
  fs.copyFileSync(pkg(name, 'LICENSE'), out('LICENSES', `${name}.txt`));
}
console.log(`Built ${countries.length} countries`);
