// Verifies that every country has a usable flag and shape, and nothing extra.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = import.meta.dirname;
const countries = JSON.parse(fs.readFileSync(path.join(root, 'countries.json'), 'utf8'));
const expected = countries.map((c) => `${c.code}.svg`).sort();

assert.equal(new Set(expected).size, 250);
assert.equal(countries.filter((c) => c.unMember).length, 193);
for (const c of countries) assert.ok(c.name && c.officialName && c.alpha3, c.code);
for (const c of countries) assert.ok(c.nameJa && c.officialNameJa, `${c.code}: Japanese name`);
// Hiragana, katakana, the long vowel mark and the middle dot only.
for (const c of countries) assert.match(c.nameKana, /^[ぁ-ゖァ-ヺー・]+$/, c.code);
assert.equal(new Set(countries.map((c) => c.nameKana)).size, 250);
for (const dir of ['flags', 'shapes']) {
  assert.deepEqual(fs.readdirSync(path.join(root, dir)).sort(), expected);
  for (const file of expected) {
    const svg = fs.readFileSync(path.join(root, dir, file), 'utf8');
    assert.match(svg, /^<svg[\s\S]*<\/svg>\s*$/, `${dir}/${file}`);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/, `${dir}/${file}`);
  }
}
const world = fs.readFileSync(path.join(root, 'world.svg'), 'utf8');
const ids = [...world.matchAll(/<path id="([a-z]{2})" d="M[^"]+"/g)].map((m) => `${m[1]}.svg`);
assert.deepEqual(ids.sort(), expected, 'world.svg');
assert.doesNotMatch(world, /NaN|Infinity|undefined/, 'world.svg');
console.log(`OK: ${countries.length} countries, flags, shapes and world map`);
