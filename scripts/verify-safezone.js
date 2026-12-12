/**
 * Safe-Zone Verification Script
 * Draws vertical boundary lines at 22% and 78% on Frame 1 (16:9 desktop frame)
 * to visually verify the centered safe zone / mobile crop boundaries.
 */

const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const FFMPEG = path.join(ROOT, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe');
const FRAME_1 = path.join(ROOT, 'images', 'hero-frames', 'desktop', 'frame-001.webp');
const OUT_DEFAULT = 'C:/Users/Techno Shop/.gemini/antigravity/brain/6833f57d-6644-409d-8284-808701a13ae1/safezone-frame-001.jpg';
const OUT_PATH = process.argv[2] ? path.resolve(process.argv[2]) : OUT_DEFAULT;

if (!fs.existsSync(FRAME_1)) {
  console.error('Frame 1 not found:', FRAME_1);
  process.exit(1);
}

const bin = fs.existsSync(FFMPEG) ? FFMPEG : 'ffmpeg';
const vf = [
  'drawbox=x=iw*0.22-2:y=0:w=4:h=ih:color=#D4AF37@0.95:t=fill',
  'drawbox=x=iw*0.78-2:y=0:w=4:h=ih:color=#D4AF37@0.95:t=fill',
  'drawbox=x=0:y=0:w=iw*0.22:h=ih:color=black@0.28:t=fill',
  'drawbox=x=iw*0.78:y=0:w=iw*0.22:h=ih:color=black@0.28:t=fill'
].join(',');

execFileSync(bin, ['-y', '-i', FRAME_1, '-vf', vf, '-q:v', '2', OUT_PATH], { stdio: 'inherit' });
console.log('Safe-zone verification image saved to:', OUT_PATH);
