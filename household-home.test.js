import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const config = readFileSync(new URL('./household-meal-config.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const configured = url => {
  const calls = [];
  vm.runInNewContext(config, {location: new URL(url), HouseholdFoodSource: {configure: value => calls.push(value)}});
  return calls;
};
for (const path of ['/Time-audit/', '/Time-audit/?household=1']) {
  test(`production Meal Prep configuration works at ${path}`, () => {
    const calls = configured('https://shinyamadasan.github.io' + path);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].firebase.projectId, 'meal-prep-f8907');
    assert.ok(calls[0].appCheckSiteKey);
    assert.equal(calls[0].emulator, undefined);
  });
}
for (const origin of ['http://localhost:8000', 'http://127.0.0.1:8000', 'https://preview.example', 'http://shinyamadasan.github.io']) {
  test(`production configuration stays inactive on ${origin}`, () => assert.equal(configured(origin + '/Time-audit/').length, 0));
}
test('Meal Prep configuration loads after its adapter and before the home renderer', () => {
  const scripts = [...html.matchAll(/<script[^>]+src="([^"?]+)/g)].map(match => match[1]);
  assert.equal(scripts.filter(src => src === 'household-meal-config.js').length, 1);
  assert.ok(scripts.indexOf('household-food-source.js') < scripts.indexOf('household-meal-config.js'));
  assert.ok(scripts.indexOf('household-meal-config.js') < scripts.indexOf('household-my-day.js'));
});
