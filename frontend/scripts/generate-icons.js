const fs = require('fs');
const path = require('path');

// Try to require sharp
let sharp;
try {
  sharp = require('sharp');
  console.log('Using sharp to generate PNG icons...\n');
} catch (e) {
  console.error('Sharp not found or failed to load:', e.message);
  console.log('\nFalling back to SVG generation...');
  console.log('Please ensure sharp is installed: npm install sharp --save-dev\n');
  
  // Fallback: Create SVG icons
  function createSVGIcon(size, outputPath) {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="grad${size}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#4361ee;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#3a56d4;stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#grad${size})" rx="${size * 0.2}"/>
  <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="${size * 0.3}" font-weight="bold" fill="white" text-anchor="middle" dominant-baseline="middle">BT</text>
</svg>`;

    fs.writeFileSync(outputPath, svg);
    console.log(`Created ${outputPath}`);
  }

  const publicDir = path.join(__dirname, '..', 'public');
  createSVGIcon(192, path.join(publicDir, 'logo192.svg'));
  createSVGIcon(512, path.join(publicDir, 'logo512.svg'));
  console.log('\nNote: SVG files created. For PWA, convert to PNG or reinstall sharp.');
  process.exit(0);
}

// Generate PNG icons using sharp
async function generateIcons() {
  const publicDir = path.join(__dirname, '..', 'public');
  
  // Create SVG buffer
  function createSVGBuffer(size) {
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="grad${size}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#4361ee;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#3a56d4;stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#grad${size})" rx="${size * 0.2}"/>
  <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="${size * 0.3}" font-weight="bold" fill="white" text-anchor="middle" dominant-baseline="middle">BT</text>
</svg>`);
  }

  try {
    // Generate 192x192 PNG
    const svg192 = createSVGBuffer(192);
    await sharp(svg192)
      .resize(192, 192)
      .png()
      .toFile(path.join(publicDir, 'logo192.png'));
    console.log('✓ Created logo192.png');

    // Generate 512x512 PNG
    const svg512 = createSVGBuffer(512);
    await sharp(svg512)
      .resize(512, 512)
      .png()
      .toFile(path.join(publicDir, 'logo512.png'));
    console.log('✓ Created logo512.png');

    console.log('\n✅ All icons generated successfully!');
  } catch (error) {
    console.error('Error generating icons:', error);
    process.exit(1);
  }
}

// Only call generateIcons if sharp is available
// If sharp failed to load, process.exit(0) was called above, so this line is unreachable in that case
if (sharp) {
  generateIcons();
}