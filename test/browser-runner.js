/* eslint-disable no-console */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {Writable} = require('stream');
const {EventEmitter} = require('events');
const {parseBrowsers, validateResult, runBrowser} = require('../scripts/browser-tests');
const {serve} = require('../scripts/test-server');

const request = (url, method = 'GET') => new Promise((resolve, reject) => {
  const chunks = [];
  const headers = {};
  const response = new Writable({
    write(chunk, encoding, callback) {
      chunks.push(chunk);
      callback();
    }
  });

  response.statusCode = 200;
  response.setHeader = (key, value) => {
    headers[key] = value;
  };
  response.writeHead = (code, fields = {}) => {
    response.statusCode = code;
    Object.assign(headers, fields);
    return response;
  };
  response.on('error', reject);
  response.on('finish', () => resolve({
    status: response.statusCode, headers, body: Buffer.concat(chunks).toString()
  }));
  serve({url, method}, response);
});

const source = path.resolve(__dirname, '../src/plugin.js');
const range = {start: {line: 1, column: 0}, end: {line: 1, column: 1}};
const coverage = {[source]: {
  path: source, statementMap: {0: range}, fnMap: {}, branchMap: {}, s: {0: 1}, f: {}, b: {}
}};
const result = {status: 'passed', counts: {total: 1, passed: 1, failed: 0}, failures: []};

require('../scripts/process')().main(async () => {
  assert.deepStrictEqual(parseBrowsers([]), {selected: ['chromium', 'firefox', 'webkit'], headed: false});
  assert.deepStrictEqual(
    parseBrowsers(['--browsers', 'ChromeHeadless,FirefoxHeadless', '--headed']),
    {selected: ['chromium', 'firefox'], headed: true}
  );
  ['invalid', 'chromium,chromium', ''].forEach(value => {
    assert.throws(() => parseBrowsers(['--browsers', value]), /Choose unique browsers/);
  });
  assert.throws(() => parseBrowsers(['--unknown']));
  assert.doesNotThrow(() => validateResult({result, coverage, errors: []}));
  assert.throws(() => validateResult({result, coverage: {}, errors: []}), /No instrumented coverage/);
  assert.throws(() => validateResult({result: null, coverage, errors: []}));
  assert.throws(() => validateResult({result, coverage, errors: ['uncaught error']}), /uncaught error/);
  assert.throws(() => validateResult({result: {...result, status: 'failed'}, coverage, errors: []}));
  assert.throws(() => validateResult({result: {...result, counts: {total: 0, passed: 0}}, coverage, errors: []}));

  const handlers = {};
  const context = {window: {}, QUnit: {config: {}, on: (event, callback) => {
    handlers[event] = callback;
  }}};

  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, 'browser-results.js'), 'utf8'), context);
  const notifications = [];

  context.window.__mobileUiNotify = async (event, data) => {
    notifications.push({event, data});
  };
  handlers.testStart({fullName: ['module', 'test']});
  handlers.testEnd({status: 'failed', fullName: ['module', 'test'], errors: [{message: 'failure', stack: 'stack'}]});
  handlers.runEnd({status: 'failed', testCounts: {total: 1, failed: 1}});
  assert.strictEqual(context.window.__mobileUiTestResult.failures[0].name, 'module > test');
  assert.strictEqual(context.window.__mobileUiTestResult.failures[0].errors[0].message, 'failure');
  assert.deepStrictEqual(notifications.map(notification => notification.event), ['testStart', 'testEnd', 'runEnd']);
  assert.strictEqual(notifications[0].data, 'module > test');
  assert.strictEqual(notifications[2].data.result, context.window.__mobileUiTestResult);
  delete context.window.__mobileUiNotify;
  handlers.testStart({fullName: ['manual', 'test']});

  const testPage = await request('/test/');

  assert.strictEqual(testPage.status, 200);
  assert.ok(testPage.body.includes('node_modules/qunit/qunit/qunit.js'));
  assert.ok(testPage.body.indexOf('browser-results.js') < testPage.body.indexOf('dist/bundle.js'));
  assert.strictEqual(testPage.headers['Cache-Control'], 'no-store');
  assert.strictEqual((await request('/')).status, 200);
  assert.strictEqual((await request('/test/', 'HEAD')).body, '');
  assert.strictEqual((await request('/test/', 'POST')).status, 405);
  for (const url of ['/package.json', '/.git/config', '/dist/../package.json', '/dist/%2e%2e/package.json']) {
    assert.strictEqual((await request(url)).status, 404, url);
  }

  let closed = 0;
  let launchOptions;
  const page = new EventEmitter();

  let notify;
  let outcome = {result, coverage};

  page.exposeFunction = async (name, callback) => {
    assert.strictEqual(name, '__mobileUiNotify');
    notify = callback;
  };
  // Completion may occur before navigation has resolved. No in-page
  // timer, animation frame or evaluation is required to receive it.
  page.goto = async () => {
    notify('testStart', 'module > test');
    notify('testEnd');
    notify('runEnd', outcome);
    return {ok: () => true};
  };
  const engine = {launch: async options => {
    launchOptions = options;
    return {
      newPage: async () => page,
      version: () => 'test',
      close: async () => {
        closed++;
      }
    };
  }};
  const browser = await runBrowser(engine, 'chromium', 'http://example.test/test/', false);

  assert.strictEqual(browser.name, 'chromium test');
  assert.strictEqual(browser.coverage[source].s[0], 1);
  assert.deepStrictEqual(launchOptions, {headless: true});
  outcome = {result: {...result, status: 'failed'}, coverage};
  await assert.rejects(runBrowser(engine, 'chromium', 'http://example.test/test/', true));
  assert.deepStrictEqual(launchOptions, {headless: false});
  page.goto = async () => {
    notify('testStart', 'module > completed');
    notify('testEnd');
    notify('testStart', 'module > blocked');
    page.emit('pageerror', new Error('browser error'));
    return {ok: () => true};
  };
  await assert.rejects(
    runBrowser(engine, 'chromium', 'http://example.test/test/', false, 10),
    /completed 1 tests; last test: module > blocked[\s\S]*browser error/
  );
  assert.strictEqual(closed, 3, 'browser closes on success, assertion failure and timeout');
  console.log('Browser runner checks passed: browser selection, result validation, failure details, static routes and cleanup.');
});
