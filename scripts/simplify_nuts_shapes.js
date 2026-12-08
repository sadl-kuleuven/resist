// Make light copies of the Eurostat NUTS region shapes (NUTS_RG_01M_2021_4326_LEVL_0..3.json)
// for shading the area chosen in the "Administrative Level" filter.
// The full-detail files are ~50 MB together; the light copies are loaded by the app only when a
// region of that level is selected.
//
// Usage (from the project root):  node scripts/simplify_nuts_shapes.js
// Output:                         src/assets/nuts_shapes/nuts_0.json .. nuts_3.json
const fs = require('fs');
const path = require('path');

const SRC = 'src/assets/NUTS_RG_01M_2021_4326_LEVL_{l}.json';
const OUT = 'src/assets/nuts_shapes/nuts_{l}.json';
// Tolerance in degrees (~1 km per 0.01): smaller areas need more detail.
const TOLERANCE = { 0: 0.02, 1: 0.015, 2: 0.01, 3: 0.006 };

// Douglas-Peucker on [lng, lat] points
function simplify(points, eps) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      let d;
      if (len2 === 0) { d = Math.hypot(px - ax, py - ay); }
      else {
        let t = ((px - ax) * dx + (py - ay) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

const round = p => [Math.round(p[0] * 1e3) / 1e3, Math.round(p[1] * 1e3) / 1e3];
fs.mkdirSync(path.dirname(OUT.replace('{l}', 0)), { recursive: true });

for (const l of [0, 1, 2, 3]) {
  const src = JSON.parse(fs.readFileSync(SRC.replace('{l}', l), 'utf8'));
  let before = 0, after = 0;
  const features = src.features.map(f => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const tol = TOLERANCE[l];
    // Size of a polygon = diagonal of its outer ring's bounding box (degrees)
    const size = poly => {
      const xs = poly[0].map(p => p[0]), ys = poly[0].map(p => p[1]);
      return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    };
    const largest = polys.reduce((best, p) => (size(p) > size(best) ? p : best), polys[0]);
    const outPolys = [];
    polys.forEach(poly => {
      poly.forEach(ring => { before += ring.length; });
      if (poly !== largest && size(poly) < 5 * tol) { return; }   // drop small islets
      const rings = [];
      poly.forEach((ring, k) => {
        const s = simplify(ring, tol).map(round);
        if (s.length >= 4) { rings.push(s); after += s.length; }
        else if (k === 0 && poly === largest) { rings.push(ring.map(round)); after += ring.length; } // tiny region: keep as is
      });
      if (rings.length) outPolys.push(rings);
    });
    return {
      type: 'Feature',
      properties: { NUTS_ID: f.properties.NUTS_ID, NAME_LATN: f.properties.NAME_LATN },
      geometry: { type: 'MultiPolygon', coordinates: outPolys }
    };
  });
  const out = OUT.replace('{l}', l);
  fs.writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features }));
  const kb = (fs.statSync(out).size / 1024).toFixed(0);
  console.log(`level ${l}: ${features.length} regions, points ${before} -> ${after}, ${kb} KB`);
}
