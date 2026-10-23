const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('./app-harness.cjs');
const atlasPath = process.argv[2];
const clientPath = process.argv[3];
if (!atlasPath || !clientPath) throw new Error('Usage: node tests/verify-atlas.cjs <countries-50m.json> <topojson-client.cjs>');
const atlas = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));
const topojson = require(path.resolve(clientPath));
const a = app();
a.context.features = topojson.feature(atlas, atlas.objects.countries).features;
a.run('topojson = window.topojson = {feature: () => ({features})}');
let state = 25871;
a.context.rng = () => ((state = (Math.imul(state,1664525) + 1013904223) >>> 0) / 4294967296);
const cases = [
  ['europe', [[48.86,2.35],[55.75,37.62],[43.12,131.88],[42.66,21.16]], [[4.94,-52.33],[-20.88,55.45],[12.15,-68.28],[35.68,139.69]]],
  ['africa', [[30.04,31.24],[5.60,-.19],[-1.29,36.82],[-33.92,18.42],[-20.88,55.45]], [[48.86,2.35],[4.94,-52.33]]],
  ['asia', [[35.68,139.69],[28.61,77.21],[39.93,32.86],[25.03,121.56]], [[55.75,37.62],[-33.87,151.21]]],
  ['southern-hemisphere', [[-33.87,151.21],[-33.45,-70.66],[-.01,30],[-20,179.99],[-20,-179.99]], [[.01,30],[0,30],[35.68,139.69]]],
  ['latin-america', [[19.43,-99.13],[-34.60,-58.38],[4.94,-52.33],[12.15,-68.28]], [[30.04,31.24],[48.86,2.35],[33.51,36.29]]],
  ['central-eastern-europe', [[52.52,13.41],[52.23,21.01],[47.38,8.54],[42.66,21.16],[55.75,37.62]], [[48.86,2.35],[35.68,139.69]]]
];
(async () => {
  let candidateCount = 0;
  for (const [id, inside, outside] of cases) {
    a.context.shape = await a.run(`loadRegionGeometry('${id}')`);
    for (const [lat,lng] of inside) {
      a.context.point = {lat,lng};
      assert.equal(a.run('pointInRegion(point, shape)'), true, `${id}: inside ${lat},${lng}`);
    }
    for (const [lat,lng] of outside) {
      a.context.point = {lat,lng};
      assert.equal(a.run('pointInRegion(point, shape)'), false, `${id}: outside ${lat},${lng}`);
    }
    for (let i = 0; i < 100; i++) {
      a.context.point = a.run('randomRegionPoint(shape, rng)');
      assert.equal(a.run('pointInRegion(point, shape)'), true, id);
      candidateCount++;
    }
    console.log(`${id}: known locations and 100 candidates verified; size ${a.run('shape.mapSizeKm').toFixed(1)} km`);
  }
  console.log(`Verified ${cases.length} groups, ${candidateCount} candidates using the real atlas.`);
})().catch(error => { console.error(error); process.exitCode = 1; });

