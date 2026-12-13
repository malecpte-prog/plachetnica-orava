/*
 * Postava hráča z Quaternius Universal Base Characters + animácie UAL1/UAL2 (všetko CC0, kostra ako UE Mannequin).
 * 1) telo .gltf + vlasy (Rigged to Head Bone) → jeden .glb: vlasy sa naviažu na kosti tela (podľa mien), textúry WebP,
 *    farba tela = textúra s oblečením z ubc_clothes.py, normálové/drsnostné mapy sa vyhodia (hra ich nepoužíva)
 * 2) vybrané animácie z UAL1/UAL2 → anim_ue.glb (len otáčanie kostí, premenované na mená klipov hry)
 * Použitie (potrebuje npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp):
 *   node ubc_pack.mjs body <telo.gltf> <vlasy.gltf> <farba.png> <out.glb>
 *   node ubc_pack.mjs anims <UAL1.glb> <UAL2.glb> <out.glb>
 *   node ubc_pack.mjs speed <UAL1_RM.glb> <UAL2_RM.glb>   (rýchlosť pohybu koreňa v klipoch)
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress, resample, mergeDocuments, unpartition } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'fs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [cmd, ...a] = process.argv.slice(2);

// klipy hry ← názov v UAL (súbor 1 alebo 2)
const CLIPS = {
  idle: [1, 'Idle_Loop'], walk: [1, 'Walk_Loop'], run: [1, 'Jog_Fwd_Loop'], sprint: [1, 'Sprint_Loop'],
  swimIdle: [1, 'Swim_Idle_Loop'], swim: [1, 'Swim_Fwd_Loop'], jumpStart: [1, 'Jump_Start'], jumpAir: [1, 'Jump_Loop'], jumpLand: [1, 'Jump_Land'],
  sit: [1, 'Sitting_Idle_Loop'], drive: [1, 'Driving_Loop'], crouch: [1, 'Crouch_Idle_Loop'], climb: [2, 'ClimbUp_1m'],
  rail: [2, 'Idle_Rail_Loop'], look: [1, 'Idle_Talking_Loop'], wave: [2, 'Idle_Rail_Call'],
};

if (cmd === 'body') {
  const [bodyF, hairF, colF, out] = a;
  const doc = await io.read(bodyF);
  const hair = await io.read(hairF);
  const root = doc.getRoot();
  // farebná textúra tela
  for (const m of root.listMaterials()) {
    m.setNormalTexture(null); m.setMetallicRoughnessTexture(null);
    if (m.getName().includes('Superhero')) m.getBaseColorTexture().setImage(fs.readFileSync(colF)).setMimeType('image/png').setURI('body.png');
  }
  const bodyJoints = new Map(root.listNodes().map((n) => [n.getName(), n]));
  const skel = root.listNodes().find((n) => n.getName() === 'Armature');
  mergeDocuments(doc, hair);
  // vlasy: kosti z druhého súboru → kosti tela
  const skins = root.listSkins();
  const hs = skins[skins.length - 1];
  const joints = hs.listJoints();
  for (const j of joints) { hs.removeJoint(j); }
  for (const j of joints) hs.addJoint(bodyJoints.get(j.getName()));
  const hm = root.listNodes().filter((n) => n.getMesh() && n.getSkin() === hs);
  for (const n of hm) { n.setSkin(hs); skel.addChild(n); }
  for (const m of root.listMaterials()) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); if (m.getName().includes('Hair')) m.setAlphaMode('MASK').setAlphaCutoff(0.5); }
  // druhá scéna a jej kostra preč
  const scenes = root.listScenes();
  for (const s of scenes.slice(1)) s.dispose();
  for (const n of joints) n.dispose();
  for (const n of root.listNodes()) if (!n.getParentNode() && !scenes[0].listChildren().includes(n)) n.dispose();
  await doc.transform(prune(), dedup(), unpartition(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }));
  // oči a vlasy stačia menšie
  for (const t of root.listTextures()) {
    const s = t.getSize();
    if (t.getURI().includes('body') || !s) continue;
    t.setImage(await sharp(Buffer.from(t.getImage())).resize(512, 512).webp({ quality: 82 }).toBuffer());
  }
  await io.write(out, doc);
  console.log('ok', out, fs.statSync(out).size);
} else if (cmd === 'anims') {
  const [f1, f2, out] = a;
  const d1 = await io.read(f1), d2 = await io.read(f2);
  const keep = (doc, k) => {
    const want = new Map(Object.entries(CLIPS).filter(([, [f]]) => f === k).map(([n, [, u]]) => [u, n]));
    for (const an of doc.getRoot().listAnimations()) {
      if (!want.has(an.getName())) { for (const s of an.listSamplers()) s.dispose(); for (const c of an.listChannels()) c.dispose(); an.dispose(); continue; }
      an.setName(want.get(an.getName()));
      for (const ch of an.listChannels()) if (ch.getTargetPath() !== 'rotation') { ch.getSampler()?.dispose(); ch.dispose(); }
    }
    for (const m of doc.getRoot().listMeshes()) m.dispose();
    for (const s of doc.getRoot().listSkins()) s.dispose();
  };
  keep(d1, 1); keep(d2, 2);
  const n1 = d1.getRoot().listNodes(), byName = new Map(n1.map((n) => [n.getName(), n]));
  mergeDocuments(d1, d2);
  const n2 = d1.getRoot().listNodes().filter((n) => !n1.includes(n));
  for (const an of d1.getRoot().listAnimations()) for (const ch of an.listChannels()) {
    const t = ch.getTargetNode();
    if (n2.includes(t)) ch.setTargetNode(byName.get(t.getName()));
  }
  const sc = d1.getRoot().listScenes();
  for (const s of sc.slice(1)) s.dispose();
  for (const n of n2) n.dispose();
  // nepoužité dáta (prune ich pri zlúčených dokumentoch nechá)
  for (const x of d1.getRoot().listAccessors()) if (x.listParents().every((p) => p.propertyType === 'Root')) x.dispose();
  await d1.transform(resample({ tolerance: 0.0005 }), prune({ keepLeaves: true }), dedup(), unpartition());
  await io.write(out, d1);
  console.log('ok', out, fs.statSync(out).size, d1.getRoot().listAnimations().map((x) => x.getName()).join(' '));
} else if (cmd === 'speed') {
  for (const f of a) {
    const d = await io.read(f);
    for (const an of d.getRoot().listAnimations()) {
      if (!/Walk|Jog|Sprint|Swim|Crouch_Fwd/.test(an.getName())) continue;
      for (const ch of an.listChannels()) {
        if (ch.getTargetPath() !== 'translation' || !['root', 'pelvis'].includes(ch.getTargetNode().getName())) continue;
        const s = ch.getSampler(), t = s.getInput().getArray(), v = s.getOutput().getArray(), n = t.length;
        const dx = v[(n - 1) * 3] - v[0], dy = v[(n - 1) * 3 + 1] - v[1], dz = v[(n - 1) * 3 + 2] - v[2];
        console.log(an.getName(), ch.getTargetNode().getName(), 'dĺžka', (t[n - 1] - t[0]).toFixed(3), 's posun', dx.toFixed(3), dy.toFixed(3), dz.toFixed(3), 'm/s', (Math.hypot(dx, dy, dz) / (t[n - 1] - t[0])).toFixed(2));
      }
    }
  }
}
