const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const menu = require('./theme-menu.js');

const { MODES, LABELS, modeFrom, resolve, storageValue } = menu;
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

test('the menu offers matrix, system, light, dark, and amber in that order', () => {
  assert.deepEqual(MODES, ['matrix', 'system', 'light', 'dark', 'amber']);
  assert.deepEqual(LABELS, { matrix: 'Matrix', system: 'Sistema', light: 'Azul Original', dark: 'Azul Noturno', amber: 'Âmbar' });
});

test('a stored theme maps to a mode and anything else defaults to matrix', () => {
  assert.equal(modeFrom('matrix'), 'matrix');
  assert.equal(modeFrom('system'), 'system');
  assert.equal(modeFrom('light'), 'light');
  assert.equal(modeFrom('dark'), 'dark');
  assert.equal(modeFrom('amber'), 'amber');
  for (const value of [null, '', 'auto', 'DARK', undefined]) assert.equal(modeFrom(value), 'matrix');
});

test('system follows the operating system and explicit modes ignore it', () => {
  assert.equal(resolve('system', true), 'dark');
  assert.equal(resolve('system', false), 'light');
  assert.equal(resolve('light', true), 'light');
  assert.equal(resolve('dark', false), 'dark');
  assert.equal(resolve('matrix', false), 'matrix');
  assert.equal(resolve('amber', false), 'amber');
  assert.equal(resolve('bogus', true), 'matrix');
});

test('each explicit mode persists its value in storage', () => {
  assert.equal(storageValue('matrix'), 'matrix');
  assert.equal(storageValue('system'), 'system');
  assert.equal(storageValue('light'), 'light');
  assert.equal(storageValue('dark'), 'dark');
  assert.equal(storageValue('amber'), 'amber');
});

test('the shared header loads the theme menu on every page', () => {
  const header = read('header.js');
  assert.match(header, /script\.src = 'theme-menu\.js\?v=' \+ THEME_MENU_VERSION/);
  assert.match(header, /ensureThemeMenu\(\);/);
  const pages = fs.readdirSync(__dirname).filter((name) => name.endsWith('.html') && read(name).includes('id="themeToggle"'));
  assert.ok(pages.length >= 20, `found ${pages.length} pages with the theme button`);
  for (const page of pages) assert.match(read(page), /header\.js/, `${page} loads header.js`);
  for (const builder of ['build-hubs.js', 'build-practice.js', 'build-manuals.js', 'build-cheatsheets.js', 'build-skills.js']) {
    const source = read(builder);
    if (source.includes('themeToggle')) assert.match(source, /header\.js/, `${builder} pages load header.js`);
  }
});

test('the menu is an accessible popup that takes over the old toggle', () => {
  const source = read('theme-menu.js');
  assert.match(source, /'aria-haspopup', 'menu'/);
  assert.match(source, /'role', 'menuitemradio'/);
  assert.match(source, /aria-checked/);
  assert.match(source, /stopImmediatePropagation/);
  assert.match(source, /Escape/);
  assert.match(source, /ArrowDown/);
  assert.match(source, /prefers-color-scheme: dark/);
  assert.match(source, /addEventListener\('storage'/);
  assert.match(source, /prefers-reduced-motion/);
  assert.match(source, /hover:hover\) and \(pointer:fine/);
  assert.match(source, /aifs:themechange/);
  assert.doesNotMatch(source, /id="themeIcon"/, 'the old N and D glyph target is removed');
});

test('the lesson page redraws its diagrams when the theme changes from the menu', () => {
  assert.match(read('lesson.html'), /addEventListener\('aifs:themechange', function \(\) \{\s*updateMermaidThemeAndRerender\(\);/);
});

test('the menu strings are natively in Portuguese', () => {
  const source = read('theme-menu.js');
  for (const label of ['Mudar tema', 'Tema', 'Matrix', 'Sistema', 'Azul Original', 'Azul Noturno', 'Âmbar']) {
    assert.ok(source.includes(label), label);
  }
});

test('a page theme in the URL and a blocked storage both keep the visible choice', () => {
  const source = read('theme-menu.js');
  assert.doesNotMatch(source, /\n    apply\(stored\(\)\);\n    sync\(\);\n  \}/, 'load keeps the theme the page already chose');
  assert.match(source, /catch \(e\) \{\s*session = mode;/);
  assert.match(source, /var inside = panel\.contains\(doc\.activeElement\) \|\| doc\.activeElement === button;/);
});
