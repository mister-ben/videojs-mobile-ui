/* global QUnit, window */

// Install before the test bundle so even a very fast run cannot be missed.
QUnit.config.reorder = false;
QUnit.config.testTimeout = 5000;
QUnit.config.failOnZeroTests = true;

const failures = [];

QUnit.on('testEnd', test => {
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
});
