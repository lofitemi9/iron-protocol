// Empty shim for Node.js built-ins that browser-side ML libraries reference
// but never actually call in a browser context (e.g. speech-commands → fs).
module.exports = {};
