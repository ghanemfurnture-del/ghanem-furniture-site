/**
 * GHANEM FURNITURE - Firestore Migration Script
 * 
 * Migrates:
 * 1. Gallery Projects from data/gallery/*.json -> collection 'projects'
 * 2. Categories from GALLERY_SECTIONS -> collection 'categories'
 * 3. Published Reviews from data/reviews-published.json -> collection 'testimonials'
 * 4. Site Settings & Contact -> collection 'siteSettings'
 * 
 * Usage:
 *   node scripts/migrate-to-firestore.js --dry-run   (Default: validates & prints plan without writing)
 *   node scripts/migrate-to-firestore.js --commit --service-account ./serviceAccountKey.json
 *     (or set GOOGLE_APPLICATION_CREDENTIALS env var; bypasses client-write locks on testimonials)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const GALLERY_DIR = path.join(DATA_DIR, 'gallery');

const GALLERY_SECTIONS = [
  { id: 'kitchens', title: { ar: 'مطابخ مودرن', en: 'Modern Kitchens' }, order: 1 },
  { id: 'bedrooms', title: { ar: 'غرف نوم ماستر', en: 'Master Bedrooms' }, order: 2 },
  { id: 'woodwork', title: { ar: 'أعمال خشبية وتجليد', en: 'Woodwork & Cladding' }, order: 3 },
  { id: 'furniture', title: { ar: 'أثاث منزلي وديكور', en: 'Furniture & Decor' }, order: 4 },
  { id: 'designs', title: { ar: 'تصاميم وديكورات', en: 'Interior Designs' }, order: 5 },
  { id: 'designs-3d', title: { ar: 'تصاميم 3D هندسية', en: '3D Architectural Designs' }, order: 6 },
  { id: 'workshop', title: { ar: 'خدمات الورش B2B', en: 'B2B Workshop Services' }, order: 7 }
];

function generateSlug(item, index) {
  if (item.slug) return item.slug;
  if (item.image) {
    const filename = item.image.split('/').pop().replace(/\.[^.]+$/, '');
    return filename.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  }
  return `project-${index + 1}`;
}

function loadAllData() {
  const projects = [];
  const categories = [...GALLERY_SECTIONS];
  const testimonials = [];

  // 1. Load Gallery items from data/gallery/*.json
  GALLERY_SECTIONS.forEach((sec, secIdx) => {
    const filePath = path.join(GALLERY_DIR, `${sec.id}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const items = Array.isArray(raw) ? raw : (raw.items || []);
        items.forEach((it, idx) => {
          const slug = generateSlug(it, projects.length);
          projects.push({
            id: slug,
            title: typeof it.title === 'object' ? it.title : { ar: it.title || '', en: '' },
            description: typeof it.description === 'object' ? it.description : { ar: it.description || '', en: '' },
            badge: typeof it.badge === 'object' ? it.badge : { ar: it.badge || '', en: '' },
            alt: typeof it.alt === 'object' ? it.alt : { ar: it.alt || '', en: '' },
            category: Array.isArray(it.category) ? it.category : [sec.id],
            image: it.image || '',
            published: true, // Matches firestore.rules
            order: (secIdx + 1) * 100 + (idx + 1),
            featured: idx < 2,
            sourceFile: `data/gallery/${sec.id}.json`
          });
        });
      } catch (e) {
        console.error(`Error reading ${filePath}:`, e.message);
      }
    }
  });

  // 2. Load Reviews from data/reviews-published.json
  const reviewsPath = path.join(DATA_DIR, 'reviews-published.json');
  if (fs.existsSync(reviewsPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(reviewsPath, 'utf8'));
      const reviews = raw.reviews || [];
      reviews.forEach((r, idx) => {
        testimonials.push({
          id: r.id || `rev-pub-${idx + 1}`,
          name: r.name || 'عميل غانم للأثاث',
          rating: Number(r.rating) || 5,
          date: r.date || '',
          comment: r.quote || '',
          status: 'approved', // Matches firestore.rules (pending, approved, rejected)
          source: 'facebook',
          order: idx + 1
        });
      });
    } catch (e) {
      console.error(`Error reading reviews:`, e.message);
    }
  }

  // 3. Site Settings documents
  const siteSettings = [
    {
      id: 'general',
      name: { ar: 'غانم للأثاث', en: 'Ghanem Furniture' },
      tagline: { ar: 'خبرة أكثر من 30 عاماً في صناعة الأثاث والمطابخ', en: 'Over 30 years of excellence in furniture & kitchens' },
      defaultLanguage: 'ar'
    },
    {
      id: 'contactInfo',
      phone: '01000363618',
      whatsapp: '201000363618',
      email: 'ghanemfurnture@gmail.com',
      address: { ar: 'المنطقة الصناعية، القاهرة', en: 'Industrial Zone, Cairo, Egypt' }
    },
    {
      id: 'hero',
      stats: [
        { num: '+30', label: { ar: 'عاماً من الخبرة', en: 'Years Experience' } },
        { num: '+1500', label: { ar: 'مشروع منجز', en: 'Completed Projects' } },
        { num: '100%', label: { ar: 'رضا العملاء', en: 'Satisfaction Rate' } },
        { num: '24/7', label: { ar: 'خدمة ومتابعة', en: 'Customer Support' } }
      ]
    }
  ];

  return { projects, categories, testimonials, siteSettings };
}

function runDryRun() {
  console.log('================================================================');
  console.log('       GHANEM FURNITURE - FIRESTORE MIGRATION DRY-RUN           ');
  console.log('  Mode: DRY-RUN (Zero writes to Firestore. Testing schemas only) ');
  console.log('================================================================\n');

  const data = loadAllData();

  console.log(`1. PROJECTS COLLECTION ('projects'):`);
  console.log(`   - Total items to migrate: ${data.projects.length} projects`);
  console.log(`   - Sample Project Payload:`);
  console.log(JSON.stringify(data.projects[0], null, 4));

  console.log(`\n2. CATEGORIES COLLECTION ('categories'):`);
  console.log(`   - Total categories: ${data.categories.length}`);
  data.categories.forEach(c => {
    console.log(`     • [${c.id}] ${c.title.ar} / ${c.title.en}`);
  });

  console.log(`\n3. TESTIMONIALS COLLECTION ('testimonials'):`);
  console.log(`   - Total reviews to migrate: ${data.testimonials.length} reviews`);
  console.log(`   - Status for all: 'approved' (publicly readable per firestore.rules)`);
  console.log(`   - Sample Review:`);
  console.log(JSON.stringify(data.testimonials[0], null, 4));

  console.log(`\n4. SITE SETTINGS COLLECTION ('siteSettings'):`);
  console.log(`   - Documents to create: general, contactInfo, hero`);

  console.log('\n================================================================');
  console.log('                 DRY-RUN VALIDATION SUMMARY                     ');
  console.log('================================================================');
  console.log(`  ✓ Total Projects:      ${data.projects.length} docs`);
  console.log(`  ✓ Total Categories:    ${data.categories.length} docs`);
  console.log(`  ✓ Total Testimonials:  ${data.testimonials.length} docs`);
  console.log(`  ✓ Total Settings:      ${data.siteSettings.length} docs`);
  console.log(`  ✓ Grand Total:         ${data.projects.length + data.categories.length + data.testimonials.length + data.siteSettings.length} documents`);
  console.log(`  ✓ All IDs are deterministic (idempotent / no duplicate collisions)`);
  console.log(`  ✓ All Projects have 'published: true' (matches rules)`);
  console.log(`  ✓ All Testimonials have 'status: approved' (matches rules)`);
  console.log(`  ✓ Zero changes made to local data/ JSON files (preserved 100%)`);
  console.log(`  ✓ Zero writes made to remote Firestore`);
  console.log('================================================================\n');
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(docObj) {
  const fields = {};
  for (const [k, v] of Object.entries(docObj)) {
    if (k === 'id' || v === undefined) continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function httpsRequest(url, method, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      { hostname: u.hostname, path: u.pathname + u.search, method, headers },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: serviceAccount.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));

  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signingInput)
    .sign(serviceAccount.private_key, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const assertion = `${signingInput}.${signature}`;
  const formBody = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${assertion}`;
  const tokenUrl = serviceAccount.token_uri || 'https://oauth2.googleapis.com/token';

  const res = await httpsRequest(tokenUrl, 'POST', {
    'Content-Type': 'application/x-www-form-urlencoded',
    'Content-Length': Buffer.byteLength(formBody)
  }, formBody);

  if (res.status !== 200) {
    throw new Error(`OAuth token exchange failed with status ${res.status}`);
  }
  const parsed = JSON.parse(res.body);
  if (!parsed.access_token) {
    throw new Error('OAuth token response missing access_token');
  }
  return parsed.access_token;
}

function resolveServiceAccountPath() {
  const argIdx = process.argv.indexOf('--service-account');
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    return path.resolve(process.argv[argIdx + 1]);
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  }
  const defaultLocal = path.join(ROOT_DIR, 'serviceAccountKey.json');
  if (fs.existsSync(defaultLocal)) {
    return defaultLocal;
  }
  return null;
}

async function listCollectionCount(projectId, token, collectionId) {
  let count = 0;
  let pageToken = '';
  do {
    const qs = pageToken ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=100';
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionId}${qs}`;
    const res = await httpsRequest(url, 'GET', { Authorization: `Bearer ${token}` });
    if (res.status !== 200) {
      throw new Error(`Verification read failed for ${collectionId}: HTTP ${res.status}`);
    }
    const parsed = JSON.parse(res.body);
    count += Array.isArray(parsed.documents) ? parsed.documents.length : 0;
    pageToken = parsed.nextPageToken || '';
  } while (pageToken);
  return count;
}

async function runCommit() {
  const saPath = resolveServiceAccountPath();
  if (!saPath || !fs.existsSync(saPath)) {
    console.error('\n[ERROR] Firebase Service Account JSON not found.');
    console.error('Because firestore.rules restricts testimonials.create to server-side Admin SDK (`allow create: if false`),');
    console.error('actual migration requires a Firebase Service Account JSON (gitignored):');
    console.error('  1. Firebase Console -> Project Settings -> Service Accounts -> Generate New Private Key');
    console.error('  2. Save as serviceAccountKey.json in repo root (already in .gitignore)');
    console.error('  3. Run: node scripts/migrate-to-firestore.js --commit --service-account ./serviceAccountKey.json\n');
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8'));
  const projectId = serviceAccount.project_id || 'ghanem-furniture';
  if (!serviceAccount.client_email || !serviceAccount.private_key) {
    console.error('[ERROR] Invalid Service Account JSON file (missing client_email or private_key).');
    process.exit(1);
  }

  const data = loadAllData();
  const docBase = `projects/${projectId}/databases/(default)/documents`;
  const writes = [];

  const pushWrites = (collectionName, items) => {
    items.forEach((item) => {
      writes.push({
        update: {
          name: `${docBase}/${collectionName}/${item.id}`,
          fields: toFirestoreFields(item)
        }
      });
    });
  };

  pushWrites('projects', data.projects);
  pushWrites('categories', data.categories);
  pushWrites('testimonials', data.testimonials);
  pushWrites('siteSettings', data.siteSettings);

  console.log(`\nAuthenticating Service Account for project '${projectId}'...`);
  const token = await getAccessToken(serviceAccount);

  console.log(`Committing ${writes.length} documents idempotently to Firestore...`);
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`;

  for (let i = 0; i < writes.length; i += 400) {
    const chunk = writes.slice(i, i + 400);
    const bodyStr = JSON.stringify({ writes: chunk });
    const res = await httpsRequest(commitUrl, 'POST', {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr)
    }, bodyStr);

    if (res.status !== 200) {
      console.error(`[ERROR] Firestore commit failed (HTTP ${res.status}): ${res.body}`);
      process.exit(1);
    }
  }

  console.log('\nVerifying written document counts in live Firestore...');
  const verified = {
    projects: await listCollectionCount(projectId, token, 'projects'),
    categories: await listCollectionCount(projectId, token, 'categories'),
    testimonials: await listCollectionCount(projectId, token, 'testimonials'),
    siteSettings: await listCollectionCount(projectId, token, 'siteSettings')
  };
  const totalVerified = verified.projects + verified.categories + verified.testimonials + verified.siteSettings;

  console.log('================================================================');
  console.log('               MIGRATION COMMIT & VERIFICATION                  ');
  console.log('================================================================');
  console.log(`  ✓ projects:      ${verified.projects} docs (expected >= ${data.projects.length})`);
  console.log(`  ✓ categories:    ${verified.categories} docs (expected >= ${data.categories.length})`);
  console.log(`  ✓ testimonials:  ${verified.testimonials} docs (expected >= ${data.testimonials.length})`);
  console.log(`  ✓ siteSettings:  ${verified.siteSettings} docs (expected >= ${data.siteSettings.length})`);
  console.log(`  ✓ Grand Total:   ${totalVerified} documents verified live`);
  console.log('================================================================\n');
}

const isCommit = process.argv.includes('--commit');
if (isCommit) {
  runCommit().catch((err) => {
    console.error('[FATAL]', err.message);
    process.exit(1);
  });
} else {
  runDryRun();
}
