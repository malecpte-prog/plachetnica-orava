import * as THREE from 'three';

/** mapa lesa pre terén a stromy: hustota stromov v bunke 10 m (trees.ts), vzdialenosť plného lesa */
export const FOREST = {
  tex: { value: new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat) as THREE.Texture },
  near: { value: 0 },
};

/**
 * Mapa korún okolo kamery (trees.ts → Trees.canopy): pohľad zhora na koruny stromov,
 * R = pokrytie korunou, G = výška stromu / 40 m. Terén z nej kreslí tiene stromov podľa slnka
 * a zatienenie pod korunami. b = (x0, z0, veľkosť [m], zapnuté).
 */
export const CANOPY = {
  tex: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat) as THREE.Texture },
  b: { value: new THREE.Vector4(0, 0, 1, 0) },
};
