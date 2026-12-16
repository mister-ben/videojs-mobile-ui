/* eslint-disable no-console */
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(__dirname, '..');
const files = new Set([
  '/index.html', '/demo-qr.svg', '/test/index.html', '/test/browser-results.js',
  '/test/dist/bundle.js', '/node_modules/qunit/qunit/qunit.js',
  '/node_modules/qunit/qunit/qunit.css', '/node_modules/sinon/pkg/sinon.js',
  '/node_modules/video.js/dist/video.js', '/node_modules/video.js/dist/video-js.css',
  '/dist/videojs-mobile-ui.css', '/dist/videojs-mobile-ui.js', '/dist/videojs-mobile-ui.min.js'
]);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject'
};

const serve = (request, response) => {
  let pathname;

  try {
    pathname = new URL(request.url, 'http://localhost').pathname;
  } catch (error) {
    response.writeHead(400).end();
    return;
  }
  const file = new Map([['/', '/index.html'], ['/test/', '/test/index.html']]).get(pathname) || pathname;
  const allowed = files.has(file) ||
    /^\/node_modules\/video\.js\/dist\/font\/[\w.-]+\.(?:woff2?|ttf|eot|svg)$/.test(file) ||
    /^\/dist\/lang\/[\w-]+\.js$/.test(file);

  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, {Allow: 'GET, HEAD'}).end();
    return;
  }
  if (!allowed) {
    response.writeHead(404).end();
    return;
  }
  const asset = path.join(root, file);
  const stream = fs.createReadStream(asset);

  stream.once('error', error => {
    if (response.headersSent) {
      response.destroy(error);
    } else {
      response.writeHead(404).end();
    }
  });
  stream.once('open', () => {
    response.setHeader('Content-Type', types[path.extname(asset)]);
    if (request.method === 'HEAD') {
      stream.destroy();
      response.end();
    } else {
      stream.pipe(response);
    }
  });
  response.once('close', () => stream.destroy());
};

const startServer = (port = 0, host = '127.0.0.1') => new Promise((resolve, reject) => {
  const server = http.createServer(serve);

  server.once('error', reject);
  server.listen(port, host, () => {
    server.removeListener('error', reject);
    resolve(server);
  });
});

const stopServer = server => new Promise((resolve, reject) => {
  server.close(error => error ? reject(error) : resolve());
});

module.exports = {serve, startServer, stopServer};

if (require.main === module) {
  const host = process.env.MOBILE_UI_HOST || '127.0.0.1';
  const port = Number(process.env.MOBILE_UI_PORT || 9999);

  startServer(port, host).then(server => {
    console.log(`Demo: http://${host}:${server.address().port}/`);
    console.log(`Tests: http://${host}:${server.address().port}/test/`);
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
