// The home screen manifest for someone adding CUUED from a room invite on an iPhone: the icon they add opens straight into
// that room. (The icon has its own storage there, so the address is the only way to carry the code over.)
const fs = require('fs'), path = require('path');
const base = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.webmanifest'), 'utf8'));

module.exports = (req, res) => {
  const code = String((req.query && req.query.join) || '').toUpperCase();
  const manifest = { ...base, id: '/', scope: '/', start_url: /^[A-Z0-9]{4}$/.test(code) ? `/?join=${code}&home=1` : '/', icons: base.icons.map((i) => ({ ...i, src: '/' + i.src })) };
  res.setHeader('Content-Type', 'application/manifest+json');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(JSON.stringify(manifest));
};
