// Vercel entry point: every request is rewritten here (see vercel.json).
// The database connects lazily on the first request and is reused while the function stays warm.
module.exports = require('../app');
