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

async function measureScrollFPS(page, totalSpan, durationMs) {
  return await page.evaluate(async (span, dur) => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    await new Promise(r => setTimeout(r, 250));

    return await new Promise((resolve) => {
      const frameTimes = [];
      let lastT = performance.now();
      const startT = lastT;

      function step(now) {
        const elapsed = now - startT;
        const progress = Math.min(1, elapsed / dur);
        window.scrollTo({ top: Math.round(span * progress), behavior: 'instant' });
        frameTimes.push(now - lastT);
        lastT = now;

        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          // Drop first warmup tick
          const samples = frameTimes.slice(1).filter(dt => dt > 0);
          const avgDt = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
          const maxDt = Math.max(...samples, 0);
          const fps = Math.round((1000 / avgDt) * 10) / 10;
          const droppedFrames = samples.filter(dt => dt > 25).length;
          resolve({
            fps,
            avgFrameMs: Number(avgDt.toFixed(2)),
            maxFrameMs: Number(maxDt.toFixed(2)),
            samplesCount: samples.length,
            droppedFrames
          });
        }
      }
      requestAnimationFrame(step);
    });
  }, totalSpan, durationMs);
}

async function run() {
  const { server, port } = await startServer();
  const userDataDir = path.join(ROOT_DIR, 'node_modules', `.chrome-cinema-${Date.now()}`);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    userDataDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

  const targets = [
    { name: '1440', width: 1440, height: 900, dpr: 1, isMobile: false },
    { name: '390', width: 390, height: 844, dpr: 3, isMobile: true }
  ];
  const fracs = [0, 0.25, 0.5, 0.75, 1.0];
  const results = {};

  try {
    for (const t of targets) {
      const page = await browser.newPage();
      await page.setViewport({
        width: t.width,
        height: t.height,
        deviceScaleFactor: t.dpr,
        isMobile: t.isMobile,
        hasTouch: t.isMobile
      });

      const pageErrors = [];
      page.on('pageerror', err => pageErrors.push(err.message));

      await page.evaluateOnNewDocument(() => {
        localStorage.setItem('site_lang', 'ar');
        localStorage.setItem('ghanem_cookie_consent', 'accepted');
      });

      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle2', timeout: 25000 });
      await new Promise(r => setTimeout(r, 1400));

      const meta = await page.evaluate(() => {
        const hero = document.getElementById('heroMotionSection');
        const stage = document.getElementById('heroStage');
        const canvas = document.getElementById('heroCanvas');
        const ctxAttrs = canvas ? canvas.getContext('2d')?.getContextAttributes() : null;
        return {
          lenisLoaded: typeof Lenis !== 'undefined',
          scrollSpan: Math.max(0, (hero?.offsetHeight || 0) - (stage?.offsetHeight || 0)),
          canvasWidth: canvas?.width || 0,
          canvasHeight: canvas?.height || 0,
          alphaAttr: ctxAttrs ? ctxAttrs.alpha : null,
          overflow: document.documentElement.scrollWidth > window.innerWidth
        };
      });

      // Measure Slow Scroll FPS (~2500ms) and Fast Scroll FPS (~600ms)
      const slowScroll = await measureScrollFPS(page, meta.scrollSpan, 2400);
      const fastScroll = await measureScrollFPS(page, meta.scrollSpan, 600);

      // Capture 5 clean stage screenshots (wait 900ms for smooth lerp to settle completely)
      const stops = [];
      for (const frac of fracs) {
        const targetY = Math.round(meta.scrollSpan * frac);
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), targetY);
        await new Promise(r => setTimeout(r, 900));

        const st = await page.evaluate(() => {
          const s1 = document.getElementById('heroStage1');
          const s2 = document.getElementById('heroStage2');
          const s3 = document.getElementById('heroStage3');
          return {
            scrollY: Math.round(window.scrollY),
            op1: s1 ? Number(parseFloat(getComputedStyle(s1).opacity).toFixed(2)) : null,
            op2: s2 ? Number(parseFloat(getComputedStyle(s2).opacity).toFixed(2)) : null,
            op3: s3 ? Number(parseFloat(getComputedStyle(s3).opacity).toFixed(2)) : null
          };
        });

        const pct = Math.round(frac * 100);
        const fname = `cinema-${t.name}-p${pct}.png`;
        await page.screenshot({ path: path.join(ARTIFACT_DIR, fname), fullPage: false });
        stops.push({ pct, st });
      }

      results[t.name] = { meta, slowScroll, fastScroll, stops, pageErrors };
      await page.close();
    }

    fs.writeFileSync(path.join(ARTIFACT_DIR, 'cinema-motion-report.json'), JSON.stringify(results, null, 2));
    console.log('\n=== CINEMA HERO MOTION BENCHMARK ===');
    console.log(JSON.stringify(results, null, 2));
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
