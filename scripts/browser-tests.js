/* eslint-disable no-console */
const path = require('path');
const {parseArgs} = require('util');
const {createCoverageMap} = require('istanbul-lib-coverage');
const {createSourceMapStore} = require('istanbul-lib-source-maps');
const {startServer, stopServer} = require('./test-server');
const {CoverageResults} = require('./coverage');

const root = path.resolve(__dirname, '..');
const defaults = ['chromium', 'firefox', 'webkit'];
const aliases = {ChromeHeadless: 'chromium', FirefoxHeadless: 'firefox'};

const parseBrowsers = (args = []) => {
  const {values} = parseArgs({
    args,
    options: {browsers: {type: 'string'}, headed: {type: 'boolean'}}
  });
  const selected = values.browsers === undefined ? defaults : values.browsers.split(',').map(name => aliases[name] || name);

  if (!selected.length || selected.some(name => !defaults.includes(name)) || new Set(selected).size !== selected.length) {
    throw new Error('Choose unique browsers from chromium,firefox,webkit');
  }
  return {selected, headed: Boolean(values.headed)};
};

const validateResult = ({result, coverage, errors}) => {
  if (!result || !result.counts || !result.counts.total || !result.counts.passed ||
      result.status !== 'passed' || result.counts.failed || errors.length) {
    const failures = result && result.failures || [];

    throw new Error(JSON.stringify({result: result && result.counts, failures, errors}, null, 2));
  }
  if (!coverage || !Object.keys(coverage).length) {
    throw new Error('No instrumented coverage was returned');
  }
};

const runBrowser = async (engine, name, url, headed, timeout = 60000) => {
  const browser = await engine.launch({headless: !headed});

  try {
    const page = await browser.newPage();
    const errors = [];
    let complete;
    let currentTest = 'Waiting for QUnit to start';
    let completed = 0;
    const completion = new Promise(resolve => {
      complete = resolve;
    });

    // Install the binding before navigation. Browser-side polling can be
    // stranded when a test replaces requestAnimationFrame or setTimeout.
    await page.exposeFunction('__mobileUiNotify', (event, data) => {
      if (event === 'testStart') {
        currentTest = data;
      } else if (event === 'testEnd') {
        completed++;
      } else if (event === 'runEnd') {
        complete(data);
      }
    });

    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.status() >= 400 && ['script', 'stylesheet'].includes(response.request().resourceType())) {
        errors.push(`HTTP ${response.status()} for ${response.url()}`);
      }
    });
    page.on('requestfailed', request => {
      if (['script', 'stylesheet'].includes(request.resourceType())) {
        errors.push(`Failed to load ${request.url()}`);
      }
    });
    const response = await page.goto(url);

    if (!response || !response.ok()) {
      throw new Error('Unable to load the QUnit runner');
    }
    let timer;
    const deadline = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`QUnit did not finish within ${timeout}ms; completed ${completed} tests; last test: ${currentTest}`)), timeout);
    });
    let outcome;

    try {
      outcome = await Promise.race([completion, deadline]);
    } catch (error) {
      throw new Error([error.message, ...errors].join('\n'));
    } finally {
      clearTimeout(timer);
    }
    const {result, coverage} = outcome;

    validateResult({result, coverage, errors});
    const remapped = await createSourceMapStore().transformCoverage(createCoverageMap(coverage));

    if (!remapped.files().length) {
      throw new Error('Empty remapped coverage');
    }
    console.log(`${name} ${browser.version()}: ${JSON.stringify(result.counts)}`);
    return {name: `${name} ${browser.version()}`, coverage: remapped.toJSON()};
  } finally {
    await browser.close();
  }
};

const run = async args => {
  const reporter = new CoverageResults(root);

  reporter.start();
  const {selected, headed} = parseBrowsers(args);
  const playwright = require('playwright');
  const server = await startServer();
  const url = `http://127.0.0.1:${server.address().port}/test/`;
  const browsers = [];
  let failed = false;

  try {
    for (const id of selected) {
      try {
        const {name, coverage} = await runBrowser(playwright[id], id, url, headed);
        const browser = {id, name};

        browsers.push(browser);
        reporter.record(browser, coverage);
      } catch (error) {
        failed = true;
        browsers.push({id, name: id});
        console.error(`${id}: ${error.message}`);
      }
    }
  } finally {
    reporter.finish(browsers, failed);
    await stopServer(server);
  }
  if (failed) {
    throw new Error('One or more browser test runs failed');
  }
};

module.exports = {parseBrowsers, validateResult, runBrowser};

if (require.main === module) {
  require('./process')().main(() => run(process.argv.slice(2)));
}
