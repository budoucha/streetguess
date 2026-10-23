const assert = require('node:assert/strict');
const { test } = require('node:test');
const { app } = require('./app-harness.cjs');

function gameplay(saved) {
  const a = app(saved);
  a.run(`mapsLoaded = true; map = {}; pano = {}; searches = 0;
    findRandomPano = () => { searches++; };
    setMapExpanded = setPCMapExpanded = () => {};
    updatePlonkGuideLink = () => {};`);
  return a;
}
function answer(a, score) {
  a.context.testScore = score;
  a.run(`isSearching = false; isReviewing = false; truePos = { lat: 1, lng: 1 };
    guessPos = { lat: 1, lng: 1 }; calculateScore = () => testScore; submitGuess();`);
}

test('count defaults off at five, validates enabled input, and restores raw settings only', async () => {
  const a = gameplay();
  assert.equal(a.element('questionCountLimitEnabled').checked, false);
  assert.equal(a.element('questionCountLimitInput').value, '5');
  assert.equal(a.element('questionCountLimitInput').disabled, true);
  a.element('questionCountLimitEnabled').checked = true;
  a.fire('questionCountLimitEnabled', 'change');
  for (const invalid of ['', '0', '-2', '1.5', 'abc', 'Infinity', '9007199254740992']) {
    a.element('questionCountLimitInput').value = invalid;
    a.fire('questionCountLimitInput', 'input');
    assert.equal(a.element('startGameBtn').disabled, true);
    assert.match(a.element('questionCountError').textContent, /1以上の整数/);
    await a.run('startSelectedGame()');
    assert.equal(a.run('searches'), 0);
  }
  a.element('questionCountLimitInput').value = '5';
  a.fire('questionCountLimitInput', 'input');
  assert.equal(a.element('startGameBtn').disabled, false);
  await a.run('startSelectedGame()');
  answer(a, 5000);
  const saved = JSON.parse(a.storage.get('streetguess_free_play_settings'));
  const restored = app(saved);
  assert.equal(restored.element('questionCountLimitInput').value, '5');
  assert.equal(restored.element('questionCountLimitEnabled').checked, true);
  assert.equal(restored.run('roundHistory.length'), 0);
  assert.equal(restored.run('gameActive'), false);
  assert.equal(restored.run('gameConfig'), null);
});

test('statistics remove just one best and worst, round decimals, and show changes', () => {
  const a = app();
  a.run('roundHistory = [5000, 5000, 1000, 1000].map(score => ({ score }))');
  assert.equal(a.run('sessionStatistics(roundHistory).average'), 3000);
  assert.equal(a.run('sessionStatistics(roundHistory).trimmedAverage'), 3000);
  assert.match(a.run('sessionStatsMarkup([{score: 1}, {score: 1}, {score: 2}])'), /1.33/);
  assert.match(a.run('sessionStatsMarkup([{score: 100}, {score: 200}], true)'), /up[^>]*>\(\+50.00\)/);
  assert.match(a.run('sessionStatsMarkup([{score: 100}, {score: 60}], true)'), /down[^>]*>\(−20.00\)/);
  assert.match(a.run('sessionStatsMarkup([{score: 100}], true)'), /pending/);
  assert.doesNotMatch(a.run('sessionStatsMarkup([{score: 100}], true)'), /score-change/);
  assert.equal(a.run('sessionStatistics([{score: 10}, {score: 10}, {score: 10}]).trimmedAverage'), 10);
});

test('five answered questions finish once, reveal final averages, and retry resets history', async () => {
  const a = gameplay({ questionCountLimitEnabled: true, questionCountLimit: '5' });
  await a.run('startSelectedGame()');
  for (const [index, score] of [1000, 2000, 3000, 4000, 5000].entries()) {
    answer(a, score);
    a.run('submitGuess()');
    assert.equal(a.run('roundHistory.length'), index + 1);
    assert.equal(a.element('guessBtn').dataset.mode, index === 4 ? 'summary' : 'again');
    if (index < 4) a.run('playAgain()');
  }
  a.run('playAgain()');
  assert.equal(a.run('gameActive'), false);
  assert.equal(a.run('searches'), 5);
  assert.match(a.element('summaryStats').innerHTML, /3,000.00/);
  assert.equal(a.element('summaryTitle').textContent, '5ラウンド完了');
  a.fire('retryChallengeBtn', 'click');
  assert.equal(a.run('gameConfig.mode'), 'free');
  assert.equal(a.run('roundHistory.length'), 0);
  assert.equal(a.run('gameConfig.questionCountLimit'), 5);
});

test('unlimited play ignores invalid disabled count and challenge bypasses it', async () => {
  const a = gameplay({ questionCountLimitEnabled: false, questionCountLimit: '' });
  await a.run('startSelectedGame()');
  for (let i = 0; i < 6; i++) { answer(a, 10); assert.equal(a.element('guessBtn').dataset.mode, 'again'); a.run('playAgain()'); }
  a.element('questionCountLimitEnabled').checked = true;
  a.fire('questionCountLimitEnabled', 'change');
  a.run("selectMenuMode('challenge')");
  assert.equal(a.element('startGameBtn').disabled, false);
  await a.run('startSelectedGame()');
  assert.equal(a.run('sessionQuestionLimit()'), 5);
  for (let i = 0; i < 5; i++) { answer(a, 5000); if (i < 4) a.run('playAgain()'); }
  a.run('showSessionSummary()');
  assert.equal(a.element('summaryTotal').textContent, '25,000 / 25,000');
});

test('per-question timer migration coexists with count limit and no-pin timeout counts as zero', async () => {
  const a = gameplay({ timerEnabled: true, timeLimitSeconds: 30, questionCountLimitEnabled: true, questionCountLimit: '1' });
  await a.run('startSelectedGame()');
  assert.equal(a.run('gameConfig.perQuestionTimeLimitSeconds'), 30);
  const saved = JSON.parse(a.storage.get('streetguess_free_play_settings'));
  assert.equal(saved.perQuestionTimeLimitEnabled, true);
  assert.equal(saved.timerEnabled, undefined);
  assert.equal(saved.timeLimitSeconds, undefined);
  a.run('isSearching = false; isReviewing = false; truePos = {lat: 0, lng: 0}; guessPos = null; startRoundTimer()');
  a.context.now = 1030000;
  a.context.tickTimer();
  assert.equal(a.run('roundHistory.length'), 1);
  assert.equal(a.run('roundHistory[0].score'), 0);
  assert.equal(a.element('guessBtn').dataset.mode, 'summary');
  a.run('showSessionSummary()');
  assert.match(a.element('summaryStats').innerHTML, /0.00/);
  assert.match(a.element('summaryStats').innerHTML, /pending/);
});

test('searching cannot submit the previous location or count a skipped question', async () => {
  const a = gameplay({ questionCountLimitEnabled: true, questionCountLimit: '2' });
  await a.run('startSelectedGame()');
  answer(a, 5000);
  a.run('playAgain(); placeGuessAtLatLng({ lat: () => 1, lng: () => 1 }); submitGuess(true)');
  assert.equal(a.run('roundHistory.length'), 1);
  assert.equal(a.run('guessPos'), null);
  a.run('beginRoundSearch()');
  assert.equal(a.run('roundHistory.length'), 1);
});

test('a delayed panorama search from an abandoned round cannot start a later session', () => {
  const a = app();
  const pending = [], started = [];
  a.context.service = {getPanorama: (request, callback) => pending.push(callback)};
  a.context.started = started;
  a.run(`svService = service; gameActive = true; gameConfig = {mode:'free'};
    startRound = data => started.push(data.location.pano); beginRoundSearch(); beginRoundSearch();`);
  const response = pano => ({location:{pano, latLng:{lat:()=>1,lng:()=>1}}});
  pending[0](response('abandoned'), 'OK');
  pending[1](response('latest'), 'OK');
  assert.deepEqual(started, ['latest']);
});
