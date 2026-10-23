const assert = require('node:assert/strict');
const { test } = require('node:test');
const { app, geometry } = require('./app-harness.cjs');
const groups = ['europe', 'africa', 'asia', 'southern-hemisphere', 'latin-america', 'central-eastern-europe'];

test('six groups are selectable alongside saved countries and disclose their scope', async () => {
  for (const id of [...groups, '392']) {
    const a = app({ regionId: id });
    assert.equal(a.element('regionSelect').value, id);
    if (id !== '392') assert.ok(a.element('regionDescription').textContent.length);
  }
  assert.equal(app().fetchCount(), 0);
});

test('hemisphere candidates and returned panoramas stay strictly south of the equator', async () => {
  const a = app();
  a.context.shape = await a.run("loadRegionGeometry('southern-hemisphere')");
  for (const lng of [-179.9, -90, -0.1, 0, 90, 179.9]) {
    a.context.lng = lng;
    assert.equal(a.run('pointInRegion({lat: -1, lng}, shape)'), true);
    assert.equal(a.run('pointInRegion({lat: 0, lng}, shape)'), false);
    assert.equal(a.run('pointInRegion({lat: 1, lng}, shape)'), false);
  }
  let seed = 4321;
  a.context.rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 500; i++) {
    const point = a.run('randomRegionPoint(shape, rng)');
    assert.ok(point.lat < 0 && point.lat >= -90);
    assert.ok(point.lng >= -180 && point.lng < 180);
  }
  a.context.service = { getPanorama(request, callback) {
    const lat = ++this.calls === 1 ? .01 : -.01;
    callback({ location: {latLng: {lat: () => lat, lng: () => 10}, pano: 'mock'}}, 'OK');
  }, calls: 0 };
  a.run('gameActive = true; currentRegionGeometry = shape; svService = service; started = 0; startRound = () => {started++;}; findRandomPano()');
  assert.equal(a.context.service.calls, 2);
  assert.equal(a.run('started'), 1);
  assert.equal(a.fetchCount(), 0);
});

test('grouping uses all member boundaries, including countries absent from the practice list', async () => {
  const a = app();
  a.context.features = [
    { id: '392', geometry },
    { id: '004', geometry: { type: 'Polygon', coordinates: [[[60, 30], [70, 30], [70, 40], [60, 40], [60, 30]]] } },
    { id: '076', geometry: { type: 'Polygon', coordinates: [[[-60, -20], [-50, -20], [-50, -10], [-60, -10], [-60, -20]]] } }
  ];
  a.run('topojson = window.topojson = { feature: () => ({features}) }');
  a.context.shape = await a.run("loadRegionGeometry('asia')");
  assert.equal(a.run('PLAY_REGIONS.some(region => region.id === "004")'), false);
  assert.equal(a.run('pointInRegion({lat:35, lng:65}, shape)'), true);
  assert.equal(a.run('pointInRegion({lat:-15, lng:-55}, shape)'), false);
});

test('French and Dutch overseas polygons follow their geographic group', async () => {
  const a = app();
  const square = (x, y) => [[[x,y],[x+1,y],[x+1,y+1],[x,y+1],[x,y]]];
  a.context.features = [{ id: '250', geometry: { type:'MultiPolygon', coordinates: [square(2,48), square(-53,4), square(55,-21)] } },
    { id: '528', geometry: { type:'MultiPolygon', coordinates: [square(4,52), square(-68,12)] } },
    { properties: {name:'Kosovo'}, geometry: {type:'Polygon', coordinates:square(20,42)} }];
  a.run('topojson = window.topojson = { feature: () => ({features}) }');
  for (const [id, inside, outside] of [
    ['europe', [{lat:48.5,lng:2.5},{lat:52.5,lng:4.5},{lat:42.5,lng:20.5}], [{lat:4.5,lng:-52.5},{lat:-20.5,lng:55.5}]],
    ['africa', [{lat:-20.5,lng:55.5}], [{lat:48.5,lng:2.5}]],
    ['latin-america', [{lat:4.5,lng:-52.5},{lat:12.5,lng:-67.5}], [{lat:48.5,lng:2.5}]]
  ]) {
    a.context.shape = await a.run(`loadRegionGeometry('${id}')`);
    for (const point of inside) { a.context.point = point; assert.equal(a.run('pointInRegion(point,shape)'),true); }
    for (const point of outside) { a.context.point = point; assert.equal(a.run('pointInRegion(point,shape)'),false); }
  }
});
