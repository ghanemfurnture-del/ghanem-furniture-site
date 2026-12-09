/**
 * Automatic Cache-Busting Asset Versioner (SHA-256 Content Hash)
 *
 * Updates all local CSS and JS references in root *.html files to `?v=<8-char-sha256>`
 * based on each file's exact content hash. This prevents stale 1-year `immutable`
 * caching defined in vercel.json (/css/* and /js/*) across deployments.
 *
 * Usage:
 *   node scripts/bump-assets-version.js          (updates *.html in place)
 *   node scripts/bump-assets-version.js --check  (verifies all refs match hashes; exits 1 if stale)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const isCheckOnly = process.argv.includes('--check');

const hashCache = new Map();

function getFileHash(relAssetPath) {
  const normalized = relAssetPath.replace(/^\/+/, '');
  if (hashCache.has(normalized)) return hashCache.get(normalized);

  const absPath = path.join(ROOT_DIR, normalized);
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    return null;
  }

  const content = fs.readFileSync(absPath);
  const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 8);
  hashCache.set(normalized, hash);
  return hash;
}

function processHtmlFiles() {
  const htmlFiles = fs.readdirSync(ROOT_DIR)
    .filter((f) => f.endsWith('.html'))
    .sort();

  // Matches href="css/..." or src="js/..." (with optional existing ?v=... query string)
  const assetAttrRegex = /((?:href|src)=["'])(\/?(?:css|js)\/[^"'?#\s]+\.(?:css|js))(?:\?[^"']*)?(["'])/gi;

  let modifiedFiles = 0;
  let staleCount = 0;
  let totalRefsUpdated = 0;

  for (const file of htmlFiles) {
    const filePath = path.join(ROOT_DIR, file);
    const original = fs.readFileSync(filePath, 'utf8');
    let fileChanged = false;

    const updated = original.replace(assetAttrRegex, (fullMatch, prefix, assetPath, quote) => {
      const hash = getFileHash(assetPath);
      if (!hash) return fullMatch;

      const replacement = `${prefix}${assetPath}?v=${hash}${quote}`;
      if (replacement !== fullMatch) {
        fileChanged = true;
        staleCount++;
        totalRefsUpdated++;
        if (isCheckOnly) {
          console.error(`[STALE] ${file}: ${fullMatch} -> expected ${replacement}`);
        }
      }
      return replacement;
    });

    if (fileChanged && !isCheckOnly) {
      fs.writeFileSync(filePath, updated, 'utf8');
      modifiedFiles++;
      console.log(`Updated asset hashes in ${file}`);
    }
  }

  if (isCheckOnly) {
    if (staleCount > 0) {
      console.error(`\nFAIL: ${staleCount} stale CSS/JS reference(s) detected. Run: node scripts/bump-assets-version.js`);
      process.exit(1);
    }
    console.log(`OK: All CSS/JS asset hashes across ${htmlFiles.length} HTML files match disk contents.`);
    return;
  }

  console.log(`\nDone: Updated ${totalRefsUpdated} asset reference(s) across ${modifiedFiles} HTML file(s).`);
}

processHtmlFiles();
