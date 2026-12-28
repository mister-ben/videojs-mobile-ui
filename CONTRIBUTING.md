# CONTRIBUTING

We welcome contributions from everyone!

This project targets Video.js 8 only. Preserve its existing browser compatibility
and transpilation. Video.js 7 users should use plugin version 0.7.0 (`latest7`).
Video.js 10 has a different architecture; support for it is outside this project's scope.

## Getting Started

Make sure you have Node.js 24 (as specified in `.nvmrc`) and npm installed.

1. Fork this repository and clone your fork
1. Install dependencies: `npm install`
1. Install test browsers: `npx playwright install chromium firefox webkit`
1. Run a development server: `npm start`

### Making Changes

Refer to the [video.js plugin conventions][conventions] for more detail on best practices and tooling for video.js plugin authorship.

When you've made your changes, push your commit(s) to your fork and issue a pull request against the original repository.

### Running Tests

Testing is a crucial part of any software project. For all but the most trivial
changes (typos, etc) test cases are expected. The existing QUnit bundle runs
in real browsers using [Playwright][playwright].

- In Chromium, Firefox and WebKit: `npm test`
- In selected browsers: `npm test -- --browsers chromium,firefox`
- In a visible browser: `npm test -- --browsers chromium --headed`
- To rerun an already-built, instrumented test bundle: `npm run test:browsers`
- Build-task checks without a browser: `npm run test:tasks`.
- Test-runner checks without a browser: `npm run test:browser-runner`.
- While developing with `npm start`, navigate to [the demo][demo] or
  [the interactive QUnit runner][local]. Reload the page after a rebuild.
- To serve previously built assets without watching: `npm run server`.

The server binds to loopback by default and exposes only demo/test assets.
For manual testing on a device on your own network, explicitly set
`MOBILE_UI_HOST=0.0.0.0` (and optionally `MOBILE_UI_PORT`) before starting it.
The automated runner always uses loopback and an ephemeral port.

Playwright installs its own browser builds; WebKit is not a substitute for
testing actual Safari on macOS or iOS. The former automated BrowserStack
launchers and installed-browser auto-discovery are not carried over. The
standalone QUnit page can still be opened manually in Safari or a remote
browser with access to the development server.

[playwright]: https://playwright.dev/
[demo]: http://localhost:9999/
[local]: http://localhost:9999/test/
[conventions]: https://github.com/videojs/generator-videojs-plugin/blob/master/docs/conventions.md

### JavaScript linting

Run `npm run lint` to check JavaScript and `npm run lint -- --fix` to apply
automatic fixes. The same lint check runs as part of `npm test`.

The ESLint configuration extends `eslint-config-videojs` directly, retaining
the rules, parser settings, environments and generated-directory exclusions
previously used by videojs-standard. The ESLint and plugin versions are pinned
to their previous resolved versions to avoid changing rule behaviour (including
the legacy JSDoc rules). A separate ESLint major upgrade can migrate those rules.

The scoped flat-cache 4.0.1 override removes the lint cache's dependency on
rimraf 3 and glob 7 while retaining its existing cache API. This override only
applies to ESLint. The browser test runner no longer depends on glob or rimraf.

### Styles and build tasks

Edit `src/plugin.css` as ordinary, unnested CSS. `npm run build:css` copies it
to `dist/videojs-mobile-ui.css`; `npm run watch:css` keeps that copy up to date.
No CSS transformation or minification runs during builds.

The Node scripts under `scripts/` handle cleaning, build modes, parallel tools
and development-process cleanup. `npm run build-prod` omits the test bundle;
`npm run build-test` builds only the test JavaScript bundle, alongside CSS and
language files. The Babel configuration and browser targets are unchanged.

### Changelog tooling

`npm run update-changelog` uses the CLI supplied by `conventional-changelog`
and the local Video.js configuration and templates in `scripts/changelog*`.
It prepends the next release to `CHANGELOG.md`, preserving existing entries.
This development tool requires Node.js 22 or newer; the published plugin
retains its existing compatibility requirements and Babel browser targets.

`npm run test:changelog` checks formatting against output captured from the
previous Video.js preset and verifies that existing entries are preserved.
These checks also run as part of `npm test`.

### Coverage reports

`npm test` collects source-mapped coverage from each browser and merges it after
the browser runs finish. HTML, LCOV, JSON and text reports are generated once under
`test/dist/coverage/`; the console summary describes that combined coverage.
A statement or branch is covered if any participating browser exercises it.
Individual browser results are retained as JSON under `test/dist/coverage/browsers/`,
with browser names and unique IDs recorded for diagnosis.

Missing or empty browser coverage fails report generation. Failed tests retain
their failure status and cannot leave a stale successful report from an earlier
browser run. `npm run test:coverage` checks merging and reporting without a browser;
these checks also run in `npm test`. Running `npm run test:browsers` directly
collects the individual results; run `node scripts/coverage.js` afterwards to
generate the merged reports. Development server/watch mode does not collect
coverage (watch builds are not instrumented).

CI installs and runs Chromium, Firefox and WebKit, consistently with the
default local test browser list.

### Publishing checks

`npm run prepublishOnly` builds the production assets and verifies the actual
npm tarball without publishing anything. `npm run verify-package` runs just the
verification against an existing production build.

The checks require nonempty CommonJS, ES-module, browser and minified entry
points, the stylesheet, every generated translation, README and license. They
reject generated test bundles and API documentation in the tarball. The tarball
is installed into a temporary consumer with Video.js 8 and production dependencies
only. Smoke checks verify the plugin export, registration and release version
for CommonJS, ES-module consumption through Rollup, and both browser-global UMD
bundles. The temporary installation is removed afterwards.

Packing and installation disable lifecycle scripts to avoid recursively invoking
the publishing hook. Dependency installation may require registry access. No new
verification dependency is added. `npm run test:package` exercises missing,
empty and excluded packed assets; it also runs in `npm test`.

CI runs the complete publishing check before the browser tests, so release
artifacts are checked without deleting the coverage report before its upload.
The unused JSDoc API build and Husky hook have been removed. `docs:options`, README
option validation/generation, changelog generation and the version hooks remain
available and unchanged.

## Options documentation and types

Edit `MobileUiOptions` JSDoc in `src/plugin.js`, then run `npm run docs:options`
to update the README options section, the marked interface in `plugin.d.ts` and
the interactive controls in `index.html`. Commit all generated outputs.
Descriptions and optionality come from JSDoc; `@internal` properties are
excluded from public types and documentation, but included in the demo page.
The generator currently supports nested `Object` properties, `boolean` and
`number`, and rejects unsupported syntax. The plugin export and opt-in player
augmentation remain handwritten.

`npm run check:options` checks freshness without modifying files. Tests and builds
run this check before generating build artifacts, so stale files fail CI.
Run `npm run test:options` for generator regression tests and `npm run test:types`
for consumer compatibility checks.

The package root deliberately has no `types` field. Keep bundled declarations
behind the explicit, type-only `plugin` and `player` paths so a runtime upgrade
cannot load Video.js declarations through the plugin or replace existing
community types. Do not add runtime imports from these declaration-only paths.
Release-package verification also compiles consumers against the installed
tarball, including a consumer that bypasses broken Video.js declarations.
