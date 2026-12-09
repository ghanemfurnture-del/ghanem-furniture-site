const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ARTIFACT_DIR = 'C:\\Users\\Techno Shop\\.gemini\\antigravity\\brain\\6833f57d-6644-409d-8284-808701a13ae1';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const PHASE = process.argv[2] || 'after';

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
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    }).on('error', reject);
  });
}

async function run() {
  const { server, port } = await startServer();
  const userDataDir = path.join(ROOT_DIR, 'node_modules', `.chrome-diag-${Date.now()}`);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    userDataDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });

  const viewports = [
    { width: 1920, height: 1080, isMobile: false },
    { width: 1440, height: 900, isMobile: false },
    { width: 1024, height: 768, isMobile: false },
    { width: 768, height: 1024, isMobile: false },
    { width: 390, height: 844, isMobile: true }
  ];
  const dirs = ['rtl', 'ltr'];
  const scrollFractions = [0, 0.25, 0.5, 0.75, 1.0];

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
          deviceScaleFactor: vp.isMobile ? 2 : 1,
          isMobile: vp.isMobile
        });

        const consoleErrors = [];
        page.on('console', msg => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('pageerror', err => consoleErrors.push(err.message));

        await page.evaluateOnNewDocument((targetDir) => {
          localStorage.setItem('site_lang', targetDir === 'ltr' ? 'en' : 'ar');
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
        await new Promise(r => setTimeout(r, 1000));

        const heroMeta = await page.evaluate(() => {
          const hero = document.querySelector('#heroMotionSection');
          const stage = document.querySelector('#heroStage, #heroPinnedContainer');
          const canvas = document.querySelector('#heroCanvas');
          const heroRect = hero ? hero.getBoundingClientRect() : null;
          const isFallback = hero ? hero.classList.contains('motion-fallback-active') : false;
          const scrollSpan = isFallback
            ? Math.max(400, hero ? hero.offsetHeight : 600)
            : Math.max(0, (hero ? hero.offsetHeight : 0) - (stage ? stage.offsetHeight : 0));

          const wa = document.getElementById('floatingWhatsapp');
          const header = document.querySelector('.site-header');
          return {
            docDir: document.documentElement.dir,
            docLang: document.documentElement.lang,
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            docScrollWidth: document.documentElement.scrollWidth,
            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
            clsScore: Number((window.__clsScore || 0).toFixed(4)),
            isFallback,
            heroHeight: hero ? hero.offsetHeight : 0,
            stageHeight: stage ? stage.offsetHeight : 0,
            maxHeroScroll: scrollSpan,
            heroTopDoc: heroRect ? Math.round(heroRect.top + window.scrollY) : 0,
            canvasAttr: canvas ? { width: canvas.width, height: canvas.height } : null,
            waClickable: wa ? getComputedStyle(wa).pointerEvents !== 'none' && wa.getBoundingClientRect().width > 0 : false,
            headerVisible: header ? header.getBoundingClientRect().height > 0 && header.getBoundingClientRect().top >= 0 : false
          };
        });

        const stops = [];
        for (const frac of scrollFractions) {
          const targetScroll = Math.round(heroMeta.heroTopDoc + heroMeta.maxHeroScroll * frac);
          await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), targetScroll);
          await new Promise(r => setTimeout(r, 320));

          const state = await page.evaluate(() => {
            const stage = document.querySelector('#heroStage, #heroPinnedContainer');
            const canvas = document.querySelector('#heroCanvas');
            const header = document.querySelector('.site-header');
            const headerWrap = document.querySelector('#siteHeaderWrap');
            const s1 = document.getElementById('heroStage1');
            const s2 = document.getElementById('heroStage2');
            const s3 = document.getElementById('heroStage3');

            const box = (el) => {
              if (!el) return null;
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return {
                left: Math.round(r.left),
                top: Math.round(r.top),
                right: Math.round(r.right),
                bottom: Math.round(r.bottom),
                width: Math.round(r.width),
                height: Math.round(r.height),
                position: cs.position,
                opacity: Number(parseFloat(cs.opacity).toFixed(2)),
                visibility: cs.visibility
              };
            };

            return {
              scrollY: Math.round(window.scrollY),
              horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
              header: box(header),
              headerWrap: box(headerWrap),
              stage: box(stage),
              canvas: box(canvas),
              stage1: box(s1),
              stage2: box(s2),
              stage3: box(s3)
            };
          });

          const pct = Math.round(frac * 100);
          if (vp.width === 1440 || vp.width === 390) {
            const fname = `${PHASE}-${dir}-${vp.width}-p${pct}.png`;
            await page.screenshot({ path: path.join(ARTIFACT_DIR, fname), fullPage: false });
          }

          stops.push({ pct, targetScroll, state });
        }

        // Test interactive language switcher on 1440 RTL page
        let langSwitchCheck = null;
        if (dir === 'rtl' && vp.width === 1440) {
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await new Promise(r => setTimeout(r, 150));
          await page.click('#langSwitcherDesktop .lang-switcher-btn');
          await page.click('#langSwitcherDesktop .lang-option[data-lang="en"]');
          await new Promise(r => setTimeout(r, 400));
          langSwitchCheck = await page.evaluate(() => ({
            dirAfterSwitch: document.documentElement.dir,
            langAfterSwitch: document.documentElement.lang,
            titleAfterSwitch: document.getElementById('heroTitle').textContent.trim(),
            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
          }));
        }

        report[dir][key] = { heroMeta, consoleErrors, langSwitchCheck, stops };
        await page.close();
      }
    }

    const outFile = path.join(ARTIFACT_DIR, `diag-${PHASE}.json`);
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
    console.log(`Diagnostic written to ${outFile}`);

    for (const dir of dirs) {
      console.log(`\n=== ${PHASE.toUpperCase()} REPORT (${dir.toUpperCase()}) ===`);
      for (const vp of viewports) {
        const key = `${vp.width}x${vp.height}`;
        const d = report[dir][key];
        console.log(`[${key}] fallback=${d.heroMeta.isFallback} overflow=${d.heroMeta.horizontalOverflow} CLS=${d.heroMeta.clsScore} headerOK=${d.heroMeta.headerVisible} waOK=${d.heroMeta.waClickable} errs=${d.consoleErrors.length}`);
        d.stops.forEach(s => {
          console.log(`  p${s.pct}% (y=${s.state.scrollY}): hdrTop=${s.state.header && s.state.header.top} stageTop=${s.state.stage && s.state.stage.top} stageH=${s.state.stage && s.state.stage.height} canvasW=${s.state.canvas && s.state.canvas.width} op=[${s.state.stage1 && s.state.stage1.opacity}, ${s.state.stage2 && s.state.stage2.opacity}, ${s.state.stage3 && s.state.stage3.opacity}]`);
        });
        if (d.langSwitchCheck) {
          console.log('  Interactive Lang Switch AR->EN:', JSON.stringify(d.langSwitchCheck));
        }
      }
    }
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
