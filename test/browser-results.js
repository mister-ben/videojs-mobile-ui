/* global QUnit, window */

// Install before the test bundle so even a very fast run cannot be missed.
QUnit.config.reorder = false;
QUnit.config.testTimeout = 5000;
QUnit.config.failOnZeroTests = true;

const failures = [];
const notify = (event, data) => {
  // The standalone HTML page also works without Playwright.
  if (typeof window.__mobileUiNotify === 'function') {
    window.__mobileUiNotify(event, data).catch(() => {});
  }
};

QUnit.on('testStart', test => notify('testStart', test.fullName.join(' > ')));

QUnit.on('testEnd', test => {
  notify('testEnd');
  if (test.status === 'failed') {
    failures.push({
      name: test.fullName.join(' > '),
      errors: test.errors.map(error => ({message: error.message, stack: error.stack}))
    });
  }
});
QUnit.on('runEnd', result => {
  window.__mobileUiTestResult = {
    status: result.status,
    counts: result.testCounts,
    failures
  };
  notify('runEnd', {result: window.__mobileUiTestResult, coverage: window.__coverage__});
});
