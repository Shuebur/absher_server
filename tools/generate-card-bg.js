// Writes the fixed member-card background (assets/card-bg.png, 1112x666).
// Everything that is the same on every card lives in this image: colours, watermark,
// header, photo frame, the Arabic labels and the bottom strip. The server only draws
// the photo and the values on top (see card.js).
// Run after changing drawBackground() in card.js:  node tools/generate-card-bg.js
const fs = require('fs');
const path = require('path');
const { renderBackground, BG_FILE } = require('../card');

fs.mkdirSync(path.dirname(BG_FILE), { recursive: true });
fs.writeFileSync(BG_FILE, renderBackground());
console.log('wrote', path.relative(process.cwd(), BG_FILE));
