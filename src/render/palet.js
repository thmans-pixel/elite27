// Le palet à l'écran : noir, dans l'orientation que lui donne la logique (src/sim/palet.js). Il ne la modifie jamais.
import * as THREE from 'three';
import { DEMI, RAYON } from '../sim/palet.js';

const NOIR = 0x0e0f11;
const SOL = 0.004; // juste au-dessus des dalles
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const ID = new THREE.Quaternion();

/** Ce que l'affichage garde du palet d'un pas de jeu (interpolation, ralenti, révision). */
export const releve = (k) => ({ x: k.x, y: k.y, z: k.z, libre: k.libre, qx: k.qx, qy: k.qy, qz: k.qz, qw: k.qw, carrier: k.carrier, lastTeam: k.lastTeam });

/** Repère du jeu (z en haut) vers celui de la scène (y en haut) : deux axes échangés, le sens de rotation s'inverse. */
const lire = (k, q) => q.set(-k.qx, -k.qz, -k.qy, k.qw).normalize();

/** Gomme noire, avec un anneau et trois repères gris sur chaque face : sans eux, on ne verrait pas le palet tourner. */
function gomme() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#121315';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#3a3d42';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(128, 128, 71, 0, 2 * Math.PI);
  g.stroke();
  g.fillStyle = '#6a6e75';
  for (let i = 0; i < 3; i++) {
    g.save();
    g.translate(128, 128);
    g.rotate((i * 2 * Math.PI) / 3);
    g.fillRect(-7, -56, 14, 30);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

export class Palet extends THREE.Group {
  /** modele : le palet de Blender (origine sous le palet), ou null : un simple cylindre. */
  constructor(modele = null) {
    super();
    this.disque = new THREE.Group(); // tourne autour du centre du palet
    this.disque.position.y = DEMI;
    this.add(this.disque);
    const map = gomme();
    if (modele) {
      const o = modele.clone(true);
      o.scale.setScalar(2.4); // grossi, pour rester lisible depuis la caméra du match
      o.position.set(0, -DEMI, 0);
      o.traverse((m) => {
        if (!m.isMesh) return;
        m.castShadow = true;
        m.material = m.material.clone();
        m.material.map = map;
        m.material.roughness = 0.5;
      });
      this.disque.add(o);
    } else {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(RAYON, RAYON, DEMI * 2, 24), new THREE.MeshStandardMaterial({ color: NOIR, roughness: 0.5 }));
      m.castShadow = true;
      this.disque.add(m);
    }
    this.ecart = new THREE.Quaternion(); // reste d'une remise à plat brusque (palet cueilli sur la tranche)
    this.haut = 0;
    this.w = 0;
    this.libre = false;
  }

  /** a, b : le palet au pas précédent et au pas courant ; (px, py) : place à l'écran, dribble compris. */
  montrer(a, b, alpha, dt, px, py) {
    lire(b, q1);
    if (a.qw != null) q1.copy(lire(a, q0).slerp(q1, a.libre && !b.libre ? 1 : alpha));
    const z = a.z + (b.z - a.z) * alpha;
    if (this.libre && !b.libre) {
      // Il vient d'être cueilli ou de se poser : il se couche en un dixième de seconde, sans saut.
      this.ecart.copy(this.disque.quaternion).multiply(qi.copy(q1).invert());
      this.haut = this.position.y - SOL + this.disque.position.y - DEMI;
      this.w = 1;
    }
    this.libre = b.libre;
    if (b.libre) this.w = 0;
    else if (this.w > 0) {
      this.w = Math.max(0, this.w - dt / 0.12);
      q1.premultiply(qi.copy(ID).slerp(this.ecart, this.w));
    }
    this.disque.quaternion.copy(q1);
    this.disque.position.y = DEMI + Math.max(0, this.haut * this.w - z);
    this.position.set(px, SOL + z, py);
  }
}
