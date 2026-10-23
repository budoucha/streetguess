const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
const square = (x, y, size) => [[x,y],[x+size,y],[x+size,y+size],[x,y+size],[x,y]];
const geometry = { type: 'MultiPolygon', coordinates: [[square(0, 0, 10), square(3, 3, 2)], [square(20, 20, 2)]] };

function app(saved = null, script = source) {
  const storage = new Map(saved ? [['streetguess_free_play_settings', JSON.stringify(saved)]] : []);
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const el = { value: id === 'perQuestionTimeLimitInput' ? '120' : id === 'questionCountLimitInput' ? '5' : '', checked: id === 'movementAllowed',
        textContent: '', disabled: false, style: {}, dataset: {},
        attributes: {}, listeners: {},
        classList: (() => { const values = new Set(); return {
          add: (...names) => names.forEach(name => values.add(name)),
          remove: (...names) => names.forEach(name => values.delete(name)),
          contains: name => values.has(name),
          toggle(name, force = !values.has(name)) { if (force) values.add(name); else values.delete(name); }
        }; })(),
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(name, handler) { this.listeners[name] = handler; } };
      Object.defineProperty(el, 'innerHTML', { get() { return this.markup || ''; }, set(markup) {
        this.markup = markup;
        this.options = [...markup.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)]
          .map((m) => ({ value: m[1], textContent: m[2] }));
        if (this.options.length) this.value = this.options[0].value;
      }});
      Object.defineProperty(el, 'selectedOptions', { get() {
        return (this.options || []).filter(option => option.value === this.value);
      }});
      elements.set(id, el);
    }
    return elements.get(id);
  }
  let fetchCount = 0;
  const context = vm.createContext({ console, Math, setTimeout: () => 1, clearTimeout,
    setInterval: handler => { context.tickTimer = handler; return 1; }, clearInterval,
    Date: class extends Date { static now() { return context.now || 1000000; } },
    document: { getElementById: element, querySelector: element, querySelectorAll: () => [] },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    window: { innerWidth: 1280 },
    google: { maps: { StreetViewSource: { GOOGLE: 'google', DEFAULT: 'default' },
      StreetViewStatus: { OK: 'OK' }, StreetViewPreference: { NEAREST: 'nearest' } } },
    fetch: async () => { fetchCount++; return { ok: true, json: async () => ({ objects: { countries: {} } }) }; }
  });
  const run = code => vm.runInContext(code, context);
  element('startGameBtn').disabled = true;
  run(script);
  run(`topojson = window.topojson = { feature: () => ({ features: PLAY_REGIONS.map(region =>
    ({ id: region.boundary.featureId, geometry: ${JSON.stringify(geometry)} })) }) };`);
  return { run, context, element, storage, fire: (id, event) => element(id).listeners[event]?.(), fetchCount: () => fetchCount };
}

module.exports = { app, source, geometry };
