const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ARTIFACT_DIR = 'C:\\Users\\Techno Shop\\.gemini\\antigravity\\brain\\6833f57d-6644-409d-8284-808701a13ae1';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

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
  const userDataDir = path.join(ROOT_DIR, 'node_modules', `.chrome-mob-${Date.now()}`);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    userDataDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });

  const viewports = [
    { width: 390, height: 844, dpr: 3 },
    { width: 360, height: 800, dpr: 2 },
    { width: 768, height: 1024, dpr: 2 }
  ];
  const dirs = ['rtl', 'ltr'];
  const fracs = [0, 0.25, 0.5, 0.75, 1.0];
  const report = {};

  try {
    for (const dir of dirs) {
      report[dir] = {};
      for (const vp of viewports) {
        const key = `${vp.width}x${vp.height}`;
        const page = await browser.newPage();
        await page.setViewport({
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: vp.dpr,
          isMobile: true,
          hasTouch: true
        });

        const errors = [];
        page.on('pageerror', err => errors.push(err.message));

        await page.evaluateOnNewDocument((targetDir) => {
          localStorage.setItem('site_lang', targetDir === 'ltr' ? 'en' : 'ar');
          // Dismiss cookie banner to verify clean mobile hero & buttons without first-visit banner covering bottom
          localStorage.setItem('ghanem_cookie_consent', 'accepted');
          window.__clsScore = 0;
          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (!entry.hadRecentInput) window.__clsScore += entry.value;
              }
            }).observe({ type: 'layout-shift', buffered: true });
          } catch (e) {}
        }, dir);

        await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle2', timeout: 20000 });
        await new Promise(r => setTimeout(r, 1200));

        const meta = await page.evaluate(() => {
          const hero = document.getElementById('heroMotionSection');
          const stage = document.getElementById('heroStage');
          const canvas = document.getElementById('heroCanvas');
          const btns = Array.from(document.querySelectorAll('#heroStage1 .hero-cta-group .btn'));
          const minBtnHeight = btns.length ? Math.min(...btns.map(b => Math.round(b.getBoundingClientRect().height))) : 0;
          const scrollSpan = Math.max(0, (hero ? hero.offsetHeight : 0) - (stage ? stage.offsetHeight : 0));

          return {
            docDir: document.documentElement.dir,
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            dprReported: window.devicePixelRatio,
            canvasWidth: canvas ? canvas.width : 0,
            canvasHeight: canvas ? canvas.height : 0,
            isFallback: hero ? hero.classList.contains('motion-fallback-active') : false,
            heroHeight: hero ? hero.offsetHeight : 0,
            stageHeight: stage ? stage.offsetHeight : 0,
            scrollSpan,
            minBtnHeight,
            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
            clsScore: Number((window.__clsScore || 0).toFixed(4))
          };
        });

        const stops = [];
        for (const frac of fracs) {
          const targetY = Math.round(meta.scrollSpan * frac);
          await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), targetY);
          await new Promise(r => setTimeout(r, 320));

          const st = await page.evaluate(() => {
            const stage = document.getElementById('heroStage');
            const s1 = document.getElementById('heroStage1');
            const s2 = document.getElementById('heroStage2');
            const s3 = document.getElementById('heroStage3');
            return {
              scrollY: Math.round(window.scrollY),
              stageTop: stage ? Math.round(stage.getBoundingClientRect().top) : null,
              stagePos: stage ? getComputedStyle(stage).position : null,
              op1: s1 ? Number(parseFloat(getComputedStyle(s1).opacity).toFixed(2)) : null,
              op2: s2 ? Number(parseFloat(getComputedStyle(s2).opacity).toFixed(2)) : null,
              op3: s3 ? Number(parseFloat(getComputedStyle(s3).opacity).toFixed(2)) : null,
              horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
            };
          });

          const pct = Math.round(frac * 100);
          const fname = `mobile-${dir}-${vp.width}-p${pct}.png`;
          await page.screenshot({ path: path.join(ARTIFACT_DIR, fname), fullPage: false });
          stops.push({ pct, st });
        }

        report[dir][key] = { meta, errors, stops };
        await page.close();
      }
    }

    // Test Reduced Motion Fallback on 390x844
    const rmPage = await browser.newPage();
    await rmPage.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
    await rmPage.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await rmPage.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));
    const rmFallback = await rmPage.evaluate(() => document.getElementById('heroMotionSection').classList.contains('motion-fallback-active'));
    await rmPage.close();

    console.log('\n=== MOBILE MOTION REPORT ===');
    for (const dir of dirs) {
      console.log(`\n--- ${dir.toUpperCase()} ---`);
      for (const vp of viewports) {
        const key = `${vp.width}x${vp.height}`;
        const r = report[dir][key];
        console.log(`[${key}] fallback=${r.meta.isFallback} dpr=${r.meta.dprReported} canvas=${r.meta.canvasWidth}x${r.meta.canvasHeight} minBtnH=${r.meta.minBtnHeight}px overflow=${r.meta.horizontalOverflow} CLS=${r.meta.clsScore}`);
        r.stops.forEach(s => {
          console.log(`  p${s.pct}% (y=${s.st.scrollY}): stageTop=${s.st.stageTop} (${s.st.stagePos}) op=[${s.st.op1}, ${s.st.op2}, ${s.st.op3}]`);
        });
      }
    }
    console.log(`\nReduced Motion Fallback Verified (390x844): ${rmFallback}`);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'mobile-motion-report.json'), JSON.stringify({ report, rmFallback }, null, 2));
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
