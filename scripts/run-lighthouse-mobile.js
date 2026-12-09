const lighthouse = require('lighthouse').default || require('lighthouse');
const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ARTIFACT_DIR = 'C:\\Users\\Techno Shop\\.gemini\\antigravity\\brain\\6833f57d-6644-409d-8284-808701a13ae1';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const PHASE = process.argv[2] || 'before';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let reqPath = decodeURI(req.url.split('?')[0]);
      if (reqPath === '/') reqPath = '/index.html';
      const filePath = path.join(ROOT_DIR, reqPath);
      if (!filePath.startsWith(ROOT_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
          res.writeHead(404);
          return res.end('Not Found');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        fs.createReadStream(filePath).pipe(res);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })).on('error', reject);
  });
}

async function run() {
  const { server, port } = await startServer();
  const userDataDir = path.join(ROOT_DIR, 'node_modules', `.chrome-lh-${Date.now()}`);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    userDataDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });

  try {
    const wsEndpoint = browser.wsEndpoint();
    const lhPort = Number(new URL(wsEndpoint).port);
    const url = `http://127.0.0.1:${port}/index.html`;

    const runnerResult = await lighthouse(url, {
      port: lhPort,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance'],
      formFactor: 'mobile',
      screenEmulation: {
        mobile: true,
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        disabled: false
      }
    });

    const lhr = runnerResult.lhr;
    const summary = {
      phase: PHASE,
      performanceScore: Math.round((lhr.categories.performance.score || 0) * 100),
      lcp: lhr.audits['largest-contentful-paint']?.displayValue,
      lcpMs: Math.round(lhr.audits['largest-contentful-paint']?.numericValue || 0),
      tbt: lhr.audits['total-blocking-time']?.displayValue,
      tbtMs: Math.round(lhr.audits['total-blocking-time']?.numericValue || 0),
      cls: lhr.audits['cumulative-layout-shift']?.displayValue,
      clsVal: Number((lhr.audits['cumulative-layout-shift']?.numericValue || 0).toFixed(4)),
      fcp: lhr.audits['first-contentful-paint']?.displayValue,
      speedIndex: lhr.audits['speed-index']?.displayValue
    };

    const outPath = path.join(ARTIFACT_DIR, `lighthouse-mobile-${PHASE}.json`);
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
    console.log(`Lighthouse Mobile (${PHASE.toUpperCase()}) Result:`, JSON.stringify(summary, null, 2));
  } finally {
    await browser.close();
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
