// postava hráča (.glb z qc_build.py) → hra: bez normálových máp, vlasy s orezaním alfy, textúry WebP max 1024 px
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [inp, out] = process.argv.slice(2);
const doc = await io.read(inp);
for (const m of doc.getRoot().listMaterials()) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); if (/Hair/i.test(m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(0.5); }
await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }));
// logo MakeHuman na tričku (predné malé, zadné veľké) prekryje kúsok látky spod neho; súradnice pre textúru 1024 px
for (const t of doc.getRoot().listTextures()) {
  if (!/casualsuit06/.test(t.getName())) continue;
  const img = sharp(Buffer.from(t.getImage()));
  const { width: W } = await img.metadata(); const k = W / 1024;
  const comp = [];
  for (const [x0, y0, x1, y1] of [[200, 115, 300, 165], [455, 130, 635, 210]]) {
    const r = { left: Math.round(x0 * k), top: Math.round(y0 * k), width: Math.round((x1 - x0) * k), height: Math.round((y1 - y0) * k) };
    const patch = await sharp(Buffer.from(t.getImage())).extract({ ...r, top: r.top + r.height + Math.round(6 * k) }).toBuffer();
    comp.push({ input: patch, left: r.left, top: r.top });
  }
  t.setImage(new Uint8Array(await img.composite(comp).webp({ quality: 85 }).toBuffer())).setMimeType('image/webp');
}
await io.write(out, doc);
console.log('ok', out, fs.statSync(out).size);
