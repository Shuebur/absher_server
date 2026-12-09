// Writes the fixed member-card background (assets/card-bg.png, 1112x666).
// The image holds the colours, the DEMO / SAMPLE watermarks (diagonal mark, header,
// bottom strip) and the photo frame. The server draws the photo, the Arabic labels
// and the values on top (see card.js).
// Run after changing drawBackground() in card.js:  node tools/generate-card-bg.js
const fs = require('fs');
const path = require('path');
const { renderBackground, BG_FILE } = require('../card');

fs.mkdirSync(path.dirname(BG_FILE), { recursive: true });
fs.writeFileSync(BG_FILE, renderBackground());
console.log('wrote', path.relative(process.cwd(), BG_FILE));
