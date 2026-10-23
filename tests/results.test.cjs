const assert = require('node:assert/strict');
const { test } = require('node:test');
const { app } = require('./app-harness.cjs');

test('regional verdicts reflect score scale even at short distances; world keeps its distance bands', () => {
  const a = app();
  a.run("gameConfig = {mode:'free', regionId:'392'}; currentMapSizeKm = 1");
  const low = a.run('verdictText(.5)');
  assert.doesNotMatch(low, /完璧|お見事|大陸|方角|同じ地域/);
  a.run('currentMapSizeKm = 1000');
  assert.match(a.run('verdictText(.5)'), /完璧/);
  for (const score of [0, 499, 500, 1999, 2000, 3499, 3500, 4499, 4500, 4900, 5000]) {
    a.context.score = score;
    assert.doesNotMatch(a.run('verdictText(100, score)'), /大陸|方角|同じ地域/);
  }
  a.run("gameConfig.regionId = 'world'");
  assert.match(a.run('verdictText(2000, 100)'), /大陸/);
});

function reviewApp() {
  const a = app();
  const calls = [], requests = [];
  a.context.mockPano = {setPano: id => calls.push(id), setOptions() {}, setPov() {}, setZoom() {}};
  a.context.service = {getPanorama: (request, callback) => requests.push({request, callback})};
  a.run(`gameActive = true; isReviewing = true; gameConfig = {mode:'free'}; pano = mockPano; svService = service;`);
  return { ...a, calls, requests };
}

test('answer opens the exact recorded panorama; guesses search only near the pin', () => {
  const a = reviewApp();
  a.run("viewResultPanorama({lat: 1, lng: 2}, 'recorded-answer')");
  assert.deepEqual(a.calls, ['recorded-answer']);
  assert.equal(a.requests.length, 0);
  a.run('viewResultPanorama({lat: 3, lng: 4})');
  assert.equal(a.requests[0].request.radius, 50);
  assert.equal(a.requests[0].request.source, 'google');
  a.requests[0].callback({location:{pano:'near-guess'}}, 'OK');
  assert.deepEqual(a.calls, ['recorded-answer','near-guess']);
  assert.equal(a.run('roundHistory.length'), 0);
  a.run("svSource = 'all'; viewResultPanorama({lat:3,lng:4})");
  assert.equal(a.requests.at(-1).request.source, 'default');
});

test('missing coverage leaves the panorama unchanged; stale responses cannot override a new pin or round', () => {
  const a = reviewApp();
  a.run('viewResultPanorama({lat: 1, lng: 2})');
  a.requests[0].callback(null,'ZERO_RESULTS');
  assert.deepEqual(a.calls, []);
  assert.match(a.element('statusMsg').textContent,/50 m以内/);
  a.run('viewResultPanorama({lat: 1, lng: 2}); viewResultPanorama({lat:3,lng:4})');
  a.requests[2].callback({location:{pano:'latest'}},'OK');
  a.requests[1].callback({location:{pano:'stale'}},'OK');
  assert.deepEqual(a.calls, ['latest']);
  a.run('viewResultPanorama({lat:1,lng:2}); findRandomPano = () => {}; beginRoundSearch()');
  a.requests[3].callback({location:{pano:'previous-round'}},'OK');
  assert.deepEqual(a.calls, ['latest']);
  a.run('viewResultPanorama({lat:1,lng:2}, "forbidden-while-searching")');
  assert.deepEqual(a.calls, ['latest']);
});

test('past and current result pins all expose panorama clicks, including no-guess timeout answers', () => {
  const a = reviewApp();
  const markers = [], clicked = [];
  a.context.google.maps.Marker = class {
    constructor(options) { this.options = options; markers.push(this); }
    addListener(name, callback) { this[name] = callback; }
    setMap() {}
  };
  a.context.google.maps.Polyline = class {setMap() {}};
  a.context.google.maps.SymbolPath = {CIRCLE:'circle'};
  a.context.google.maps.LatLngBounds = class {extend() {}};
  a.context.google.maps.event = {trigger() {}};
  a.context.clicked = clicked;
  a.run(`map = {fitBounds() {}, setCenter() {}, setZoom() {}};
    viewResultPanorama = (position, pano) => clicked.push({position, pano});
    roundHistory = [
      {truePos:{lat:1,lng:2}, guessPos:{lat:3,lng:4}, truePano:'past'},
      {truePos:{lat:5,lng:6}, guessPos:{lat:7,lng:8}, truePano:'current'}]; drawRoundResult();`);
  assert.equal(markers.length, 4);
  markers.forEach(marker => {assert.match(marker.options.title,/ストリートビューを見る/); marker.click();});
  assert.deepEqual(clicked.map(item => item.pano), ['past',null,'current',null]);
  a.run('roundHistory = [{truePos:{lat:1,lng:2}, guessPos:null, truePano:"timed-out"}]; drawRoundResult()');
  assert.equal(markers.length, 5);
  markers.at(-1).click();
  assert.equal(clicked.at(-1).pano, 'timed-out');
});
