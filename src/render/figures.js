// Joueurs stylisés et articulés : hanches, genoux, coudes, crosse tenue à deux mains.
// L'avant d'une figurine est +X, le haut +Y. Les membres sont posés à chaque image par cinématique inverse :
// on dit où vont les patins, les mains et la palette, les genoux et les coudes suivent.
import * as THREE from 'three';
import { RAYON } from '../sim/palet.js';

const SKIN = 0xe2b596;
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);

const THIGH = 0.46;
const SHIN = 0.46;
const ARM = 0.34;
const FOREARM = 0.32;
// Où la palette repose, devant et sur le côté du joueur (même point que le palet porté dans la logique).
const REST = [0.83, 0.03, 0.35];
const HIP_Z = 0.12;
const ANKLE = 0.13;
// Proportions d'une figurine stylisée. Un modèle 3D apporte les siennes (voir model.js) : la pose est calculée
// avec les longueurs du corps qu'elle anime, pour que les membres ne s'étirent pas.
const DIMS = { thigh: THIGH, shin: SHIN, arm: ARM, fore: FOREARM, hipZ: HIP_Z, ankle: ANKLE, k: 1, shX: 0.02, shY: 0.56, shZ: 0.27, neckY: 0.7, grip: 0.32 };

function numberTexture(num, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = '800 96px system-ui, "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stripes() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 8;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#111111' : '#f5f5f5';
    g.fillRect(i * 8, 0, 8, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const mat = (color, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough });

/** Segment de membre : cylindre de hauteur 1 qu'on étire entre deux points avec place(). */
function bone(rStart, rEnd, material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rEnd, rStart, 1, 10), material);
  m.castShadow = true;
  return m;
}
function ball(r, material) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), material);
  m.castShadow = true;
  return m;
}
const _d = V();
function place(mesh, a, b) {
  _d.subVectors(b, a);
  const len = _d.length() || 1e-4;
  mesh.position.copy(a).addScaledVector(_d, 0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP, _d.divideScalar(len));
}

const _bx = V();
const _by = V();
const _bz = V();
const _m = new THREE.Matrix4();
/** Comme place(), pour une pièce plate (jambière) : sa face avant regarde vers front. */
function placeFacing(mesh, a, b, front) {
  _by.subVectors(b, a);
  const len = _by.length() || 1e-4;
  mesh.position.copy(a).addScaledVector(_by, 0.5);
  _by.divideScalar(len);
  _bx.copy(front).addScaledVector(_by, -front.dot(_by));
  if (_bx.lengthSq() < 1e-6) _bx.set(0, 1, 0);
  _bx.normalize();
  _bz.crossVectors(_bx, _by);
  mesh.quaternion.setFromRotationMatrix(_m.makeBasis(_bx, _by, _bz));
  mesh.scale.set(1, len, 1);
}

const _dir = V();
const _perp = V();
/** Cinématique inverse à deux segments : place l'articulation (genou, coude) du côté indiqué par pole. */
function solve(a, target, l1, l2, pole, joint, end) {
  _dir.subVectors(target, a);
  const dist = _dir.length();
  if (dist < 1e-5) _dir.set(0, -1, 0);
  else _dir.divideScalar(dist);
  const d = clamp(dist, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
  end.copy(a).addScaledVector(_dir, d);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _perp.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_perp.lengthSq() < 1e-6) _perp.set(1, 0, 0);
  _perp.normalize();
  joint.copy(a).addScaledVector(_dir, x).addScaledVector(_perp, h);
}

/**
 * kit : { maillot, epaules, numero, casque, casqueGardien (facultatif), pantalon } ; opts : { num, goalie, referee }
 */
export function makeFigure(kit, opts = {}) {
  const root = new THREE.Group();
  const g = !!opts.goalie;
  // Modèle 3D : il remplace le corps stylisé des patineurs ; la crosse, le numéro et les repères restent.
  // Le gardien garde ses jambières blanches : seuls son maillot et ses épaules prennent les couleurs.
  const model = opts.model ? opts.model.instantiate(opts.referee ? null : kit, g ? ['bas'] : [], { id: opts.id, num: opts.num, nom: opts.nom }) : null;
  const body = [];
  const jersey = opts.referee ? new THREE.MeshStandardMaterial({ map: stripes(), roughness: 0.7 }) : mat(kit.maillot);
  const pants = mat(kit.pantalon, 0.75);
  const helmet = mat(g && kit.casqueGardien ? kit.casqueGardien : kit.casque, 0.3);
  const dark = mat(0x1a1a1a, 0.5);
  const white = mat(0xf3f3f3, 0.5);
  const sock = opts.referee ? pants : mat(kit.bas ?? kit.maillot, 0.7);

  // Haut du corps : il pivote autour du bassin (buste penché du hockeyeur).
  const upper = new THREE.Group();
  root.add(upper);
  const headPivot = new THREE.Group();
  headPivot.position.set(0.02, 0.7, 0);
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), pants);
  hips.scale.set(0.9, 0.75, 1.15);
  hips.position.y = 0.02;
  hips.castShadow = true;
  upper.add(hips);
  body.push(hips);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(g ? 0.27 : 0.22, 0.34, 6, 14), jersey);
  torso.position.y = 0.33;
  torso.scale.set(0.9, 1, 1.25);
  torso.castShadow = true;
  upper.add(torso);
  body.push(torso);
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.5, 4, 10), opts.referee ? jersey : mat(kit.epaules));
  shoulders.rotation.x = Math.PI / 2;
  shoulders.position.y = 0.58;
  shoulders.castShadow = true;
  upper.add(shoulders);
  body.push(shoulders, headPivot);
  // La tête reste relevée : elle regarde le jeu même buste penché.
  upper.add(headPivot);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), mat(SKIN, 0.8));
  head.position.set(0, 0.13, 0);
  headPivot.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), helmet);
  cap.position.set(-0.02, 0.14, 0);
  cap.castShadow = true;
  headPivot.add(cap);
  if (g) {
    // Grille du masque de gardien.
    const cage = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 8, -Math.PI / 2 + 0.3, Math.PI - 0.6, Math.PI * 0.3, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: 0xd0d0d0, wireframe: true }));
    cage.rotation.y = Math.PI / 2;
    cage.position.set(-0.02, 0.14, 0);
    headPivot.add(cage);
  } else if (!opts.referee) {
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.152, 12, 8, -Math.PI / 2 + 0.5, Math.PI - 1, Math.PI * 0.42, Math.PI * 0.3), new THREE.MeshStandardMaterial({ color: 0x9ec7e8, transparent: true, opacity: 0.55, roughness: 0.1 }));
    visor.rotation.y = Math.PI / 2;
    visor.position.set(-0.02, 0.14, 0);
    headPivot.add(visor);
  }
  // Numéro dans le dos et sur la poitrine.
  if (opts.num != null && !model?.numeros) {
    const tex = numberTexture(opts.num, kit.numero);
    for (const s of [-1, 1]) {
      const n = new THREE.Mesh(new THREE.PlaneGeometry(s < 0 ? 0.4 : 0.22, s < 0 ? 0.4 : 0.22), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      n.position.set(s * (g ? 0.26 : 0.215), s < 0 ? 0.36 : 0.44, s < 0 ? 0 : 0.1);
      if (model) {
        n.scale.setScalar(0.8);
        n.position.set(s < 0 ? -model.backX : model.chestX, s < 0 ? model.numY : model.numY + 0.06, s < 0 ? 0 : 0.07);
      }
      n.rotation.y = (s * Math.PI) / 2;
      upper.add(n);
    }
  }

  // Jambes : cuisse, genou, tibia, patin en ligne. side = -1 (gauche) ou +1 (droite).
  const legs = [-1, 1].map((side) => {
    const L = { side, thigh: bone(0.105, 0.085, pants), shin: bone(0.075, 0.06, sock), knee: ball(0.085, g ? white : dark), skate: new THREE.Group(), pad: null, hip: V(), kneeP: V(), foot: V(), pole: V(), target: V() };
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.13, 0.1), dark);
    boot.position.set(0.04, -0.02, 0);
    boot.castShadow = true;
    L.skate.add(boot);
    for (let i = 0; i < 4; i++) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 10), mat(0xe8e2c8, 0.4));
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(-0.075 + i * 0.075, -0.1, 0);
      L.skate.add(wheel);
    }
    if (g) {
      // Jambière : elle couvre le tibia et remonte au-dessus du genou.
      L.pad = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1, 0.29), white);
      L.pad.castShadow = true;
      root.add(L.pad);
      body.push(L.pad);
    }
    root.add(L.thigh, L.shin, L.knee, L.skate);
    body.push(L.thigh, L.shin, L.knee, L.skate);
    return L;
  });

  // Bras : épaule, coude, main gantée.
  const sleeve = opts.referee ? jersey : mat(kit.maillot);
  const arms = [-1, 1].map((side) => {
    const A = { side, upperArm: bone(0.075, 0.06, sleeve), fore: bone(0.06, 0.05, sleeve), elbow: ball(0.062, sleeve), hand: ball(0.07, dark), sh: V(), el: V(), ha: V(), pole: V(), target: V() };
    root.add(A.upperArm, A.fore, A.elbow, A.hand);
    body.push(A.upperArm, A.fore, A.elbow, A.hand);
    return A;
  });
  let blocker = null;
  if (g) {
    arms[0].hand.geometry = new THREE.SphereGeometry(0.14, 10, 8); // mitaine
    arms[0].hand.material = white;
    blocker = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 0.22), white); // bouclier
    blocker.castShadow = true;
    root.add(blocker);
    body.push(blocker);
  }

  // Crosse : un manche étiré entre la main du haut et le talon, une palette posée à plat.
  let stick = null;
  if (!opts.referee) {
    const shaftMat = mat(g ? 0xd8d8d8 : 0x2a2a2a, 0.4);
    const bladeMat = mat(g ? 0xd8d8d8 : 0xf0f0f0, 0.5);
    stick = { shaft: bone(0.02, 0.02, shaftMat), blade: new THREE.Mesh(new THREE.BoxGeometry(0.03, g ? 0.11 : 0.07, g ? 0.36 : 0.27), bladeMat), paddle: null, len: g ? 1.2 : 1.3, tip: V().set(...REST), top: V(), heel: V() };
    stick.blade.castShadow = true;
    root.add(stick.shaft, stick.blade);
    if (opts.stickModel) {
      // Crosse en modèle 3D : elle remplace le manche et la palette simplifiés.
      stick.model = opts.stickModel;
      stick.mesh = opts.stickModel.instantiate();
      // Le gardien tient sa crosse en haut de la partie large, à mi-manche : le manche dépasse au-dessus de la main.
      stick.full = g ? 1.35 : stick.len;
      if (g) stick.len = 0.66;
      stick.shaft.visible = stick.blade.visible = false;
      root.add(stick.mesh);
    }
    if (g) {
      stick.paddle = bone(0.045, 0.045, shaftMat);
      stick.paddle.scale.z = 0.4;
      root.add(stick.paddle);
      if (stick.mesh) stick.paddle.visible = false;
    }
  }

  // Repère du joueur contrôlé par un humain.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.68, 32), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.visible = false;
  root.add(ring);
  // Flèche au-dessus de la tête : on repère son joueur même quand il est caché derrière un autre.
  // Jauge de souffle du patineur dirigé : un arc autour de son repère, qui se vide en sprintant.
  const souffle = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.84, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  souffle.rotation.x = -Math.PI / 2;
  souffle.position.y = 0.03;
  souffle.visible = false;
  root.add(souffle);
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), new THREE.MeshBasicMaterial({ color: 0xffe14d }));
  marker.rotation.x = Math.PI;
  marker.position.y = 2.15;
  marker.visible = false;
  root.add(marker);

  // Jambières du gardien en modèle 3D, posées sur les tibias.
  // Le gardien de Blender porte déjà ses jambières (model.equipe).
  const pads = model && g && opts.padModel && !model.equipe ? legs.map(() => opts.padModel.instantiate()) : null;
  if (pads) root.add(...pads);
  if (model) {
    marker.position.y = 2.0; // le modèle 3D est un peu moins grand que la figurine
    for (const m of body) m.visible = false;
    root.add(model.mesh, ...model.bones);
  }
  root.userData = { dims: model ? model.dims : DIMS, model, pads, padModel: opts.padModel, upper, headPivot, legs, arms, stick, blocker, ring, souffle, marker, goalie: g, referee: !!opts.referee, phase: Math.random() * 6, lean: 0.2, roll: 0, carve: 0, skid: 0, kneel: 0, twist: 0, stance: 1, sortie: 0, hipH: 0.84, down: 0, fall: 0, armUp: 0, first: true };
  return root;
}

const _pelvis = V();
const _t = V();
const _t2 = V();
const _want = V();
const _cond = V();
const _h = V();

/** Point exprimé dans le repère du buste → repère de la figurine. */
function fromUpper(u, x, y, z, out) {
  return out.set(x, y, z).applyMatrix4(u.upper.matrix);
}

// Animation enregistrée (tools/modele/animation.py) : positions des articulations, image par image, en
// fractions de la hauteur du bassin au repos. Elle est mélangée à la pose calculée avec un poids w.
const CLIP_JOINTS = ['bassin', 'tete', 'epauleG', 'epauleD', 'coudeG', 'coudeD', 'mainG', 'mainD', 'genouG', 'genouD', 'chevilleG', 'chevilleD'];
const _clip = Object.fromEntries(CLIP_JOINTS.map((n) => [n, new THREE.Vector3()]));
const _spine = new THREE.Vector3();

/** Remplit _clip avec la pose de l'animation à l'instant t, à la taille h (hauteur du bassin debout). */
function sampleClip(data, t, h) {
  const n = data.images.length;
  const f = clamp(t * data.ips, 0, n - 1);
  const i = Math.min(n - 2, Math.floor(f));
  const a = f - i;
  const A = data.images[i];
  const B = data.images[i + 1];
  data.articulations.forEach((name, j) => {
    const v = _clip[name];
    if (v) v.set(A[j * 3] + (B[j * 3] - A[j * 3]) * a, A[j * 3 + 1] + (B[j * 3 + 1] - A[j * 3 + 1]) * a, A[j * 3 + 2] + (B[j * 3 + 2] - A[j * 3 + 2]) * a).multiplyScalar(h);
  });
}

/**
 * Gestes officiels de l'arbitre : position des deux mains [gauche, droite] dans le repère du buste
 * (x vers l'avant, y vers le haut depuis le bassin, z vers la droite), w : battement du geste de 0 à 1.
 * Descriptions des gestes : src/data/infractions.js.
 */
const SIGNALS = {
  // Avant-bras croisés devant la poitrine.
  OBS: () => [[0.3, 0.44, 0.13], [0.3, 0.4, -0.13]],
  // Un poing frappe la paume de l'autre main devant la poitrine.
  CBA: (w) => [[0.32, 0.4, -0.02], [0.32, 0.4, 0.04 + 0.26 * w]],
  // Les poings tournent l'un autour de l'autre devant la poitrine.
  INC: (w, a) => [[0.34 + 0.09 * Math.cos(a), 0.4 + 0.09 * Math.sin(a), -0.05], [0.34 - 0.09 * Math.cos(a), 0.4 - 0.09 * Math.sin(a), 0.05]],
  // Une main ouverte à hauteur du plexus, doigts vers le haut.
  DOS: () => [[0.08, 0.02, -0.3], [0.34, 0.36, 0.06]],
  // Les deux bras tendus devant soi, puis ramenés comme pour tirer quelque chose.
  ACC: (w) => [[0.62 - 0.38 * w, 0.42, -0.14], [0.62 - 0.38 * w, 0.42, 0.14]],
  // Penché en avant, une main frappe la jambe sous le genou.
  TRE: (w) => [[0.08, 0.02, -0.3], [0.3, -0.3 - 0.12 * w, 0.2]],
  // Le tranchant d'une main frappe l'avant-bras opposé.
  CIN: (w) => [[0.36, 0.34, 0.08], [0.32, 0.4 + 0.16 * w, 0.0]],
  // Retard de jeu : une main posée sur la poitrine, puis tendue devant soi.
  JEU: (w) => [[0.08, 0.02, -0.3], [0.22 + 0.4 * w, 0.42, 0.08]],
  // Tir de pénalité : les bras croisés au-dessus de la tête.
  TP: () => [[0.05, 1.12, 0.1], [0.05, 1.12, -0.1]],
  // But : un bras tendu qui désigne la cage (la cage est donnée par bx, by).
  BUT: () => null,
  // But refusé : les deux bras écartés à l'horizontale.
  ANNULATION: () => [[0.02, 0.52, -0.72], [0.02, 0.52, 0.72]],
  // Engagement : la main gauche, avancée, lâche le palet.
  ENGAGEMENT: () => [[0.5, 0.2, -0.05], [0.08, 0.02, 0.3]],
  // Temps mort : les deux mains forment un T devant la poitrine.
  TEMPS_MORT: () => [[0.32, 0.34, 0.02], [0.32, 0.5, -0.06]],
};
export const SIGNAL_CODES = Object.keys(SIGNALS);

function refSignal(u, s, toLocal, armL, armR) {
  const g = s.signal;
  const make = SIGNALS[g.code];
  if (!make) return;
  const wIn = Math.min(1, g.k * 7, (1 - g.k) * 7);
  // Deux temps pour une pénalité : le geste de l'infraction, puis le bras vers le banc des pénalités.
  const point = g.bx != null && (g.code === 'BUT' || g.k > 0.62);
  const beat = Math.abs(Math.sin(g.k * Math.PI * 5));
  const pose = make(beat, g.k * Math.PI * 9);
  if (point || !pose) {
    if (g.bx == null) return;
    toLocal(g.bx, g.by, _t2);
    const l = _t2.length() || 1;
    // Bras tendu à l'horizontale vers le point désigné, du côté le plus naturel.
    const A = _t2.z < 0 ? armL : armR;
    _t2.multiplyScalar(0.62 / l);
    A.target.lerp(_t.set(A.sh.x + _t2.x, A.sh.y - 0.02, A.sh.z + _t2.z), wIn);
    return;
  }
  const w = g.bx != null ? Math.min(1, g.k * 7, (0.62 - g.k) * 9) : wIn;
  armL.target.lerp(fromUpper(u, pose[0][0], pose[0][1], pose[0][2], _t), Math.max(0, w));
  armR.target.lerp(fromUpper(u, pose[1][0], pose[1][1], pose[1][2], _t), Math.max(0, w));
}

/**
 * Départ, freinages, pivots et demi-tour enregistrés (avenant M2, étape 3) : choisit le geste que `drive` joue dans la
 * couche de base, à la place des cycles, et le range dans `u.base` (`geste`, `gt`, `gw`). Le haut du corps d'un tir ou
 * d'une passe se pose par-dessus, et tout geste s'interrompt par un fondu. L'orientation que ces gestes font porter
 * au bassin est retirée par `drive` : c'est le match (ou le corps mis en travers par `poseFigure`) qui tourne le joueur.
 */
function gesteDeBase(u, s, speed, dt, empeche) {
  const B = u.base;
  const D = u.model.durees;
  const G = (u.geste ??= { nom: null, t: 0, boucle: false, skid: false, back: false, face: s.face, tourne: 0, lent: 0 });
  const lance = (nom, t = 0, boucle = false) => {
    if (!D[nom]) return;
    G.nom = nom;
    G.t = t;
    G.boucle = boucle;
  };
  const pas = dt > 0 && dt <= 0.05 && !u.first;
  if (pas) {
    // Le côté du dérapage n'est connu qu'à l'image suivante (`skidSide`) : le freinage attend de le savoir.
    const skid = !!s.skid && (G.skid || !!u.skidSide || speed <= 0.3);
    const back = !!s.back;
    // Le corps se met à droite (`skidSide` positif) ou à gauche de la course : les gestes `_D` sont ceux de droite.
    const cote = (u.skidSide ?? 0) > 0 ? '_D' : '';
    if (skid && !G.skid) {
      G.cote = cote;
      G.tourne = 0;
      lance(`Freinage_Entree${cote}`);
    } else if (!skid && G.skid) {
      // La course s'est inversée pendant le freinage : la relance du demi-tour (sa seconde moitié) ; sinon la sortie.
      // La sortie finit debout, à l'arrêt : un joueur qui a seulement ralenti reprend directement sa foulée.
      if (Math.abs(G.tourne) > 1.8 && D.Demi_Tour) lance('Demi_Tour', D.Demi_Tour * 0.48);
      else if (speed < 2.2) lance(`Freinage_Sortie${G.cote ?? ''}`);
      else G.nom = null;
    } else if (back !== G.back && speed > 1 && !skid) {
      // Pivot : seulement si le corps doit vraiment se retourner (il roule vers l'avant et va reculer, ou l'inverse).
      const avance = Math.cos(Math.atan2(s.vy, s.vx) - s.face);
      // (un pivot en cours va à son terme : l'ordinateur change parfois d'avis deux fois en un quart de seconde)
      if (!/^Pivot/.test(G.nom ?? '') && (back ? avance > 0.3 : avance < -0.3)) lance(back ? 'Pivot_Avant_Arriere' : 'Pivot_Arriere_Avant');
    } else if (!skid && !back && !G.nom && G.lent > 0.25 && speed > 0.9 && (u.acc ?? 0) > 1.2) {
      // Départ : le joueur était presque arrêté depuis un quart de seconde et accélère franchement.
      lance('Depart');
    }
    if (skid) G.tourne += Math.atan2(Math.sin(s.face - G.face), Math.cos(s.face - G.face));
    G.lent = speed < 0.9 ? Math.min(0.5, G.lent + dt) : Math.max(0, G.lent - dt * 1.5);
    G.skid = skid;
    G.back = back;
    if (G.nom) {
      G.t += dt;
      const T = D[G.nom];
      if (G.t >= T) {
        if (G.boucle) G.t %= T;
        else if (/^Freinage_Entree/.test(G.nom)) lance(`Freinage_Tenue${G.cote ?? ''}`, G.t - T, true);
        else {
          // Le départ, les pivots et le demi-tour finissent sur l'image 0 d'un cycle : la foulée y est recalée.
          if (!/^Freinage/.test(G.nom)) u.phase = Math.PI / 2;
          G.nom = null;
        }
      }
      // Changement d'avis : un départ coupé par un freinage ou un arrêt, un freinage qui n'en est plus un.
      if (G.nom === 'Depart' && speed < 0.5) G.nom = null;
      if (G.nom && /^Freinage_(Entree|Tenue)/.test(G.nom) && !skid) G.nom = null;
    }
  }
  else if (!(dt > 0 && dt <= 0.05)) {
    // Mise en place (planche de contrôle, première image) : l'état est pris tel quel, sans geste.
    G.skid = !!s.skid;
    G.back = !!s.back;
    G.lent = speed < 0.9 ? 1 : 0;
  }
  G.face = s.face;
  if (empeche) G.nom = null;
  if (G.nom) {
    B.geste = G.nom;
    B.gt = Math.min(G.t, D[G.nom]);
  }
  const veut = G.nom ? 1 : 0;
  B.gw = u.first ? veut : (B.gw ?? 0) + (veut - (B.gw ?? 0)) * Math.min(1, dt * (veut ? 9 : 10));
  if (B.gw < 0.002) B.geste = null;
}

/**
 * Anime une figurine. s : { x, y, face, vx, vy, dt, fallen, charge, down, armUp, ring,
 *   puck: {x, y} si elle porte le palet (position sur la piste), conduite : { w, o, avant, cote, leve } (conduite.js),
 *   shot / pass : avancement du geste de 0 à 1, poke : { x, y, k } pointe de crosse visée et avancement,
 *   turn (rad/s, virage en cours), skid, back, check, kneel (booléens), dodge (-1, 0, 1 : côté du pas d'esquive),
 *   puckZ : hauteur du palet porté (Michigan), sit : assis (banc des pénalités),
 *   stance (gardien : 0 détendu, 1 base, 2 basse), save : { part, lat, h, k } arrêt en cours,
 *   foul : { code, x, y, k } geste de crosse fautif vers le point (x, y) : 'ACC' crochet et traction à la taille,
 *     'CIN' coup sec de haut en bas, 'TRE' balayage dans les patins,
 *   react : { kind, k, side } réaction à un contact : 'fauche' (chute en avant), 'ventre' (projeté à plat ventre),
 *     'balustrade' (écrasé contre la paroi du côté side, puis glisse au sol), 'retenu', 'cingle', 'vacille',
 *   signal : { code, k, bx, by } geste officiel de l'arbitre (code d'infraction ou BUT, ANNULATION, TEMPS_MORT, TP),
 *     puis bras vers le banc des pénalités (bx, by),
 *   clip : { data, t, w } animation enregistrée à l'instant t, mélangée avec le poids w (0 à 1) }
 */
export function poseFigure(fig, s) {
  const u = fig.userData;
  const D = u.dims;
  const dt = s.dt;
  u.dt = dt;
  const k = (rate) => (u.first ? 1 : Math.min(1, dt * rate));
  const scale = fig.scale.x || 1;
  const speed = Math.hypot(s.vx, s.vy);
  // Dérapage (avenant L2) : le corps se met en travers de la course, du côté où le joueur regardait déjà, au lieu
  // de garder les jambes dans l'axe avec les seuls patins tournés. `face` est l'orientation du corps affiché.
  let face = s.face;
  if ((u.skid ?? 0) > 0.001 && speed > 0.3) {
    const vel = Math.atan2(s.vy, s.vx);
    const d = Math.atan2(Math.sin(s.face - vel), Math.cos(s.face - vel));
    if (!u.skidSide || Math.abs(d) > 0.5) u.skidSide = d < 0 ? -1 : 1;
    const want = vel + u.skidSide * 1.35;
    face = s.face + Math.atan2(Math.sin(want - s.face), Math.cos(want - s.face)) * u.skid;
  } else u.skidSide = 0;
  const cf = Math.cos(face);
  const sf = Math.sin(face);
  fig.position.set(s.x, 0, s.y);
  fig.rotation.y = -face;
  const fwd = (s.vx * cf + s.vy * sf) / scale;
  const lat = (-s.vx * sf + s.vy * cf) / scale;
  const toLocal = (wx, wy, out) => out.set(((wx - s.x) * cf + (wy - s.y) * sf) / scale, 0, (-(wx - s.x) * sf + (wy - s.y) * cf) / scale);

  // Un tour de foulée vaut 5 m ; avec les cycles enregistrés (avenant M2), la distance pour laquelle chaque cycle a été
  // animé (sprint 5,25 m, croisé 4,5 m, arrière 4 m) : c'est ce qui empêche les patins de riper.
  let tour = 5.03;
  if (u.base && u.base.w > 0.001 && u.model?.cycles) {
    const B = u.base;
    const cr = Math.min(1, Math.abs(B.cross));
    const L = (1 - B.back) * ((1 - cr) * (5 + 0.25 * B.sprint) + cr * 4.5) + B.back * 4;
    tour += (L - tour) * B.w;
  }
  u.phase += (speed * dt * 2 * Math.PI) / tour;
  const stride = Math.min(1, speed / 5) * (u.referee ? 0.45 : 1) * (1 - (u.skid ?? 0)); // l'arbitre patine sans forcer ; en dérapage, plus de foulée
  const charge = s.charge ?? 0;
  // Animation enregistrée : on en tire la hauteur du bassin, l'inclinaison du buste, les pieds et les mains.
  const C = s.clip && s.clip.w > 0.001 ? s.clip : null;
  const cw = C ? Math.min(1, C.w) : 0;
  const hStand = D.thigh + D.shin + D.ankle;
  let ankleRest = 0;
  if (C) {
    sampleClip(C.data, C.t, hStand);
    const ia = C.data.articulations.indexOf('chevilleG');
    ankleRest = C.data.repos[ia * 3 + 1] * hStand;
    _spine.addVectors(_clip.epauleG, _clip.epauleD).multiplyScalar(0.5).sub(_clip.bassin);
  }
  // Réaction à un contact : enveloppe passagère (env) et forme de la chute.
  const R = s.react ?? null;
  const rk = R ? R.k : 0;
  const env = R ? Math.sin(Math.PI * Math.min(1, rk * 1.05)) : 0;
  const upright = R && (R.kind === 'retenu' || R.kind === 'cingle' || R.kind === 'vacille' || R.kind === 'balustrade');
  // Contre la balustrade : debout plaqué (pin), puis glissade au sol (slump).
  const pin = R && R.kind === 'balustrade' ? Math.min(1, rk * 8) * (1 - ease(clamp((rk - 0.3) / 0.25, 0, 1))) : 0;
  const slump = R && R.kind === 'balustrade' ? ease(clamp((rk - 0.3) / 0.25, 0, 1)) * (1 - ease(clamp((rk - 0.85) / 0.15, 0, 1))) : 0;
  const prone = R && R.kind === 'ventre';
  const F = s.foul ?? null;
  const fEnv = F ? Math.sin(Math.PI * Math.min(1, F.k * 1.1)) : 0;
  u.fall += ((s.fallen && !upright ? 1 : 0) - u.fall) * k(9);
  u.down += ((s.down ? 1 : 0) - u.down) * k(s.down ? 16 : 7);
  const fall = u.fall;
  u.kneel += ((s.kneel ? 1 : 0) - u.kneel) * k(9);
  const kneel = u.kneel;
  const down = u.down;

  // Bassin et buste.
  const skid = s.skid ? 1 : 0;
  // Entrée et sortie en deux temps (avenant M1) : les hanches tournent d'abord (`u.skid`, un quart de seconde),
  // les patins se mettent en travers ensuite (`skidFeet`).
  u.skid += (skid - u.skid) * k(7);
  const skidFeet = ease(clamp((u.skid - 0.2) / 0.8, 0, 1));
  // Patinage arrière (avenant L2) : assis, buste redressé, patins écartés.
  u.backK = (u.backK ?? 0) + ((s.back ? 1 : 0) - (u.backK ?? 0)) * k(5);
  const backK = u.backK;
  const lowered = Math.max(u.skid * 0.17, s.check ? 0.08 : 0, backK * 0.05);
  // Gardien : de détendu (0) à position basse (2), en passant par la position de base (1).
  u.stance += ((s.stance ?? 1) - u.stance) * k(5);
  const st1 = Math.min(1, u.stance);
  const st2 = Math.max(0, u.stance - 1);
  // Gardien qui quitte sa cage pour le banc (s.leaving) : il patine comme un joueur de champ, buste penché et
  // poussées, avec son équipement. gk vaut 1 pour la posture de gardien, 0 pour celle du patineur.
  u.sortie += ((s.leaving ? 1 : 0) - u.sortie) * k(6);
  const gk = u.goalie ? 1 - u.sortie : 0;
  // Virage en carre (avenant K) : le corps se couche vers l'intérieur de l'arc, d'autant plus que le virage est serré
  // et rapide, jusqu'à 35°. Le gardien dans sa zone garde l'inclinaison d'avant (20° au plus).
  const carve = clamp((s.turn ?? 0) * (speed / scale) * (0.018 + 0.009 * (1 - gk)), -(0.36 + 0.25 * (1 - gk)), 0.36 + 0.25 * (1 - gk));
  u.carve = (u.carve ?? 0) + (carve - (u.carve ?? 0)) * k(8);
  const tight = u.referee ? 0 : Math.min(1, Math.abs(u.carve) / 0.61);
  // Bassin : 90 % de la hauteur debout au repos, 80 % à pleine vitesse, 75 % dans un virage serré (avenant K).
  // Avenant L2 : à l'arrêt, le patineur attend en position de hockeyeur, genoux fléchis (89 %), pas debout.
  const hipSkater = (u.referee ? 0.95 : 0.95 - 0.06 * (1 - stride)) - 0.11 * stride - 0.05 * tight - 0.1 * charge - lowered;
  const leanSkater = u.referee ? 0.08 + speed * 0.02 : 0.34 + Math.min(0.28, speed * 0.04) + charge * 0.22;
  let hipH = gk * (0.93 - 0.09 * st1 - 0.1 * st2) + (1 - gk) * hipSkater;
  let lean = gk * (0.14 + 0.26 * st1 + 0.2 * st2) + (1 - gk) * leanSkater;
  if (s.poke) lean += 0.45 * Math.sin(Math.PI * s.poke.k);
  if (s.signal && s.signal.code === 'TRE' && s.signal.k < 0.62) lean += 0.55 * Math.min(1, s.signal.k * 6, (0.62 - s.signal.k) * 8); // l'arbitre se penche pour frapper sa jambe
  if (s.check) lean += 0.35; // charge : épaule en avant
  lean -= 0.16 * backK;
  if (F) lean += F.code === 'TRE' ? 0.5 * fEnv : F.code === 'CIN' ? 0.28 * ease(clamp((F.k - 0.4) / 0.2, 0, 1)) * (1 - clamp((F.k - 0.8) / 0.2, 0, 1)) : -0.14 * fEnv;
  if (R && R.kind === 'retenu') lean -= 0.55 * env; // tiré en arrière
  if (R && R.kind === 'cingle') lean += 0.32 * env; // recroquevillé
  if (R && R.kind === 'cingle') hipH -= 0.07 * env;
  lean -= 0.1 * u.skid; // dérapage : buste un peu redressé, le corps se retient vers l'arrière de la course (roulis)
  if (s.shot != null) lean += 0.38 * Math.sin(Math.PI * Math.min(1, s.shot * 1.2));
  hipH = hipH + (0.52 - hipH) * down;
  lean = lean + (0.1 - lean) * down;
  // Position de défense : un genou au sol, buste penché sur la crosse.
  hipH = hipH + (0.5 - hipH) * kneel;
  lean = lean + (0.85 - lean) * kneel;
  if (s.sit) {
    // Assis sur le banc des pénalités.
    hipH = 0.5;
    lean = 0.2;
  }
  hipH = hipH + ((prone ? 0.17 : 0.3) - hipH) * fall;
  lean = lean + ((prone ? 1.52 : 1.35) - lean) * fall;
  // Balustrade : redressé contre la paroi, puis assis au pied.
  hipH = hipH + (0.93 - hipH) * pin;
  lean = lean + (0.04 - lean) * pin;
  hipH = hipH + (0.34 - hipH) * slump;
  lean = lean + (0.3 - lean) * slump;
  // Buste vivant (avenant M1) : il s'engage vers l'avant quand le joueur accélère et se redresse quand il freine,
  // d'après l'accélération mesurée sur la vitesse affichée ; le ressort plus bas lui donne un léger dépassement.
  if (dt > 0 && !u.first) {
    const acc = clamp((speed - (u.pSpeed ?? speed)) / dt, -14, 14);
    u.acc = (u.acc ?? 0) + (acc - (u.acc ?? 0)) * Math.min(1, dt * 6);
  }
  u.pSpeed = speed;
  const vivant = u.goalie || u.referee ? 0 : (1 - down) * (1 - kneel) * (1 - fall) * (s.sit ? 0 : 1);
  lean += clamp((u.acc ?? 0) * 0.011, -0.12, 0.13) * vivant * (s.back ? -1 : 1);
  if (C) lean = lean + (Math.atan2(_spine.x, _spine.y) - lean) * cw;
  u.hipH += (hipH * D.k + (_clip.bassin.y - hipH * D.k) * cw - u.hipH) * k(C ? 30 : 14);
  if (C || u.first || dt <= 0 || dt > 0.05) {
    u.lean += (lean - u.lean) * k(C ? 30 : 10);
    u.leanV = 0;
  } else {
    // Ressort peu amorti : le buste dépasse un peu sa cible puis revient, au lieu de s'y coller.
    u.leanV = ((u.leanV ?? 0) + (lean - u.lean) * 130 * dt) * Math.max(0, 1 - 15 * dt);
    u.lean += u.leanV * dt;
  }
  // Le joueur s'incline d'un bloc, des patins à la tête : le bassin se décale vers l'intérieur et les hanches le
  // suivent, les patins restent sur la trajectoire ; les jambes ont ainsi la même inclinaison que le buste, qui n'en
  // rajoute qu'un peu.
  // Esquive, réaction et appuis latéraux gardent leur limite d'avant (±0,45) ; seul le virage en carre va plus loin.
  let rollTarget = clamp(s.back ? 0 : clamp(lat * 0.05, -0.2, 0.2) * (1 - u.skid) + (s.dodge ?? 0) * 0.35, -0.45, 0.45);
  if (R && R.kind === 'vacille') rollTarget = clamp(rollTarget + (R.side || 1) * 0.42 * Math.sin(rk * Math.PI * 2.5) * (1 - rk), -0.45, 0.45); // déporté, il se rattrape
  if (!s.back) rollTarget += carve * (1 - u.skid);
  // Dérapage : le corps, en travers, se couche à l'opposé de la course pour freiner sur les carres.
  // Côté (local) vers lequel le joueur glisse ; gardé pendant la sortie du dérapage, quand la vitesse est tombée.
  if (Math.abs(lat) > 0.2) u.skidDir = Math.sign(lat);
  else if (u.skid < 0.01) u.skidDir = 0;
  const skidDir = u.skidDir ?? 0;
  rollTarget -= skidDir * 0.34 * u.skid;
  if (pin + slump > 0) rollTarget = (R.side || 1) * (0.3 * pin + 0.12 * slump);
  if (C) rollTarget = rollTarget + (Math.atan2(_spine.z, Math.hypot(_spine.x, _spine.y)) - rollTarget) * cw;
  u.roll += (clamp(rollTarget, C ? -1.5 : -0.7, C ? 1.5 : 0.7) - u.roll) * k(C ? 30 : 8);
  _pelvis.set(-0.1 * Math.sin(u.lean) * (1 - cw) + _clip.bassin.x * cw, u.hipH * Math.cos(u.roll * (1 - cw)), u.hipH * Math.sin(u.roll) * (1 - cw) + _clip.bassin.z * cw);
  u.upper.position.copy(_pelvis);
  // Le buste tourne vers la crosse à l'armé, puis se déroule vers la cible au tir.
  let twist = 0.75 * ease(Math.min(1, charge));
  if (s.shot != null) twist = s.shot < 0.25 ? 0.75 * (1 - s.shot / 0.25) : -0.6 * Math.sin(Math.PI * Math.min(1, (s.shot - 0.25) / 0.75) * 0.5 + 0) * (s.shot < 0.8 ? 1 : (1 - s.shot) / 0.2);
  u.twist += (twist - u.twist) * k(s.shot != null ? 30 : 12);
  // Foulée : les épaules contrebalancent la poussée et le bassin passe sur la jambe d'appui (avenant M1).
  const sway = Math.sin(u.phase) * stride * vivant * (1 - u.backK * 0.5) * (1 - cw);
  u.upper.position.z += 0.035 * sway * D.k;
  u.upper.rotation.set(u.roll * 1.12 + 0.05 * sway, -u.twist - 0.1 * sway, -u.lean);
  u.upper.updateMatrix();
  u.headPivot.rotation.z = u.lean * 0.75 * (1 - fall);

  // Jambes : poussée latérale du patineur, papillon du gardien, chute.
  // Inclinaison d'un bloc (avenant K) : les hanches suivent le bassin couché vers l'intérieur du virage, les patins
  // restent sur la trajectoire. Le gardien dans sa zone et les gestes enregistrés gardent leurs hanches d'avant.
  const rr = u.roll * (1 - cw) * (1 - gk);
  const zShift = u.hipH * Math.sin(u.roll) * (1 - cw) * (1 - gk) + 0.035 * sway * D.k;
  const sIn = Math.sign(u.carve) || 1;
  // Croisé : à partir d'un virage assez penché (12°), complet à 27° ; atténué pour l'arbitre (foulée réduite).
  const cross = u.goalie ? 0 : clamp((Math.abs(u.carve) - 0.22) * 4, 0, 1) * stride;
  for (const L of u.legs) {
    const sgn = L.side;
    const ph = Math.sin(u.phase + (sgn > 0 ? Math.PI : 0));
    const push = Math.max(0, ph);
    const rec = Math.max(0, -ph);
    // Jamais plus serré que la largeur des jambières, même quand le gardien patine vers son banc. Le patineur
    // écarte les patins avec la vitesse et dans les virages serrés.
    const wide = u.goalie ? 0.25 + gk * (0.06 * st1 + 0.07 * st2) : 0.17 + 0.08 * stride + 0.04 * tight;
    // La poussée part en diagonale, vers l'extérieur et l'arrière (avenant L2), pas droit derrière.
    L.target.set(0.04 - 0.27 * stride * push + 0.12 * stride * rec, ANKLE + 0.05 * stride * rec, sgn * (wide + 0.3 * stride * push - 0.04 * stride * rec));
    L.pole.set(1, 0.1, sgn * (0.25 + 0.35 * gk)); // gardien : genoux écartés comme les patins, les jambières restent parallèles
    let yaw = -sgn * 0.5 * stride * push;
    if (backK > 0.01) {
      // Patinage arrière : les patins ne quittent pas le sol, ils dessinent des demi-cercles (talon vers l'extérieur
      // puis retour sous le corps), l'un après l'autre.
      _t.set(0.05 + 0.07 * stride * ph, ANKLE, sgn * (wide + 0.1 + 0.16 * stride * push));
      L.target.lerp(_t, backK);
      yaw = yaw * (1 - backK) + sgn * 0.38 * stride * Math.sin(Math.min(Math.PI, push * Math.PI)) * backK;
    }
    if (cross > 0.001) {
      // Croisé : le patin extérieur pousse vers l'extérieur, puis se lève et passe devant l'autre pour se poser en
      // dedans ; pendant qu'il est en l'air, le patin intérieur pousse sous le corps vers l'extérieur, puis revient.
      // Le patin qui croise reste devant celui qui pousse dessous : ils ne se touchent pas.
      const th = (((u.phase + (sgn > 0 ? Math.PI : 0)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const pushing = th < Math.PI;
      const p = pushing ? th / Math.PI : th / Math.PI - 1;
      if (sgn !== sIn) {
        const zIn = sIn * 0.1;
        const zOut = -sIn * (wide + 0.2);
        if (pushing) _t.set(0.25 - 0.57 * ease(p), ANKLE, zIn + (zOut - zIn) * ease(p));
        else _t.set(-0.32 + 0.57 * (1 - (1 - p) * (1 - p)), ANKLE + 0.07 * Math.sin(Math.PI * p), zOut + (zIn - zOut) * ease(p));
      } else {
        const zA = sIn * (wide + 0.05);
        const zB = -sIn * 0.12;
        if (pushing) _t.set(0.02 - 0.32 * p, ANKLE, zA + (zB - zA) * ease(p));
        else _t.set(-0.3 + 0.32 * p * p, ANKLE + 0.06 * Math.sin(Math.PI * p), zB + (zA - zB) * ease(p)); // repasse derrière le talon de l'autre
      }
      L.target.lerp(_t, cross);
      yaw *= 1 - 0.6 * cross;
    }
    // Les patins suivent un peu le corps vers l'intérieur.
    L.target.z += (0.25 * zShift) / D.k;
    if (skidFeet > 0.01) {
      // Dérapage : le corps est en travers ; les deux patins, parallèles, freinent du côté de la course, genoux
      // fléchis, le patin de devant (côté course) plus loin que l'autre.
      L.target.lerp(_t.set(0.03 + sgn * skidDir * 0.05, ANKLE, sgn * 0.25 + skidDir * (sgn === skidDir ? 0.13 : 0.05)), skidFeet);
      yaw *= 1 - skidFeet;
    }
    if (charge > 0.01 && !u.goalie) {
      // Armé du tir : appuis plus larges, le pied côté main du haut un peu en avant.
      const c = ease(Math.min(1, charge));
      L.target.x += -sgn * 0.07 * c;
      L.target.z += sgn * 0.07 * c;
    }
    if (down > 0.01) {
      // Papillon : les deux genoux au sol, serrés au centre ; les jambières partent droit sur les côtés, à plat,
      // face au tir, et ferment toute la largeur au ras du sol.
      // Les genoux sont écartés de la hauteur du haut des jambières, qui se rejoignent ainsi au centre, entre
      // les jambes ; le patin se pose à une longueur de tibia du genou.
      L.target.lerp(_t.set(-0.06, ANKLE - 0.03, (sgn * (0.3 + D.shin * 0.99)) / D.k), down);
      L.pole.lerp(_t.set(1, -0.6, -sgn * 0.6), down);
      yaw += -sgn * 1.2 * down;
    }
    if (kneel > 0.01) {
      // Genou gauche au sol, patin en arrière ; jambe droite pliée, patin à plat devant.
      if (sgn < 0) {
        L.target.lerp(_t.set(-0.42, ANKLE, -0.16), kneel);
        L.pole.lerp(_t.set(1, -1.6, 0), kneel);
      } else {
        L.target.lerp(_t.set(0.3, ANKLE, 0.24), kneel);
        L.pole.lerp(_t.set(1, 0.6, 0.2), kneel);
      }
      yaw *= 1 - kneel;
    }
    // Arrêt mitaine : la jambe du même côté s'étend.
    if (u.goalie && s.save && s.save.part === 'mitaine' && sgn < 0) L.target.z -= 0.22 * Math.sin(Math.PI * Math.min(1, s.save.k * 1.4));
    if (s.sit) {
      L.target.set(0.42, ANKLE, sgn * 0.16);
      L.pole.set(1, 1, 0);
      yaw = 0;
    }
    if (slump > 0.01) {
      // Assis au pied de la balustrade, jambes repliées devant.
      L.target.lerp(_t.set(0.5, ANKLE, sgn * 0.2), slump);
      L.pole.lerp(_t.set(1, 1, 0), slump);
      yaw *= 1 - slump;
    }
    if (fall > 0.01) {
      L.target.lerp(_t.set(prone ? -0.98 : -0.8, ANKLE, sgn * 0.2), fall);
      L.pole.lerp(_t.set(0.3, -1, sgn * 0.2), fall);
    }
    // Les cibles sont écrites pour la figurine stylisée ; elles sont ramenées aux proportions du corps animé.
    L.target.set(L.target.x * D.k, D.ankle + (L.target.y - ANKLE) * D.k, L.target.z * D.k);
    if (C) {
      // Pied et genou de l'animation ; la cheville est ramenée à la hauteur de celle de la figurine.
      const foot = sgn < 0 ? _clip.chevilleG : _clip.chevilleD;
      const knee = sgn < 0 ? _clip.genouG : _clip.genouD;
      L.target.lerp(_t.set(foot.x, Math.max(D.ankle, foot.y - ankleRest + D.ankle), foot.z), cw);
      _t.set(knee.x - (_clip.bassin.x + foot.x) / 2, knee.y - (_clip.bassin.y + foot.y) / 2, knee.z - (sgn * D.hipZ + foot.z) / 2);
      if (_t.lengthSq() > 1e-4) L.pole.lerp(_t.normalize(), cw);
      yaw *= 1 - cw;
    }
    L.hip.set(_pelvis.x, _pelvis.y - sgn * D.hipZ * Math.sin(rr), zShift + sgn * D.hipZ * Math.cos(rr));
    if (rr !== 0 && gk < 0.99 && !C && kneel < 0.01 && fall < 0.01 && slump < 0.01 && u.skid < 0.01 && !s.sit) {
      // Corps couché : la jambe extérieure est tendue. Si le patin est hors de portée, il se rapproche à plat de
      // la hanche au lieu de quitter la piste.
      _t.subVectors(L.target, L.hip);
      const reach = 0.98 * (D.thigh + D.shin);
      const flat = Math.hypot(_t.x, _t.z);
      if (_t.length() > reach && flat > 1e-4) {
        const f = Math.sqrt(Math.max(0, reach * reach - _t.y * _t.y)) / flat;
        L.target.x = L.hip.x + _t.x * f;
        L.target.z = L.hip.z + _t.z * f;
      }
    }
    // Inertie des patins (avenant M1) : la cible est suivie de très près (un trentième de seconde), ce qui efface
    // les à-coups d'un changement d'état sans retarder la foulée.
    if (L.suivi && !u.first) L.target.copy(L.suivi.lerp(L.target, k(30)));
    else (L.suivi ??= V()).copy(L.target);
    // Patin sur sa carre : il s'incline avec la jambe.
    L.tilt = rr * 0.7; // nul pour le gardien dans sa zone (rr y vaut 0)
    solve(L.hip, L.target, D.thigh, D.shin, L.pole, L.kneeP, L.foot);
    if (L.kneeP.y < 0.09 * D.k) L.kneeP.y = 0.09 * D.k;
    if (u.goalie && down > 0.01) {
      // Papillon : le genou se pose devant la hanche, écarté de la hauteur du haut de la jambière (les deux
      // hauts se rejoignent au centre) ; le tibia part droit sur le côté, à plat.
      const ky = D.ankle - 0.03 * D.k;
      const kz = 0.3 + D.ankle * 0.62; // la jambière est remontée d'autant sur la jambe
      L.kneeP.lerp(_t.set(_pelvis.x + 0.12, ky, sgn * kz), down);
      L.foot.lerp(_t.set(_pelvis.x + 0.02, ky, sgn * (kz + D.shin)), down);
    }
    L.yaw = yaw;
    L.flat = !(fall > 0.5 || down > 0.5 || (kneel > 0.5 && sgn < 0));
    place(L.thigh, L.hip, L.kneeP);
    place(L.shin, L.kneeP, L.foot);
    L.knee.position.copy(L.kneeP);
    L.skate.position.copy(L.foot);
    L.skate.rotation.set(L.flat ? L.tilt : 0, yaw, 0, 'YXZ');
    if (L.pad) {
      _t.subVectors(L.kneeP, L.foot).multiplyScalar(1.38).add(L.foot);
      _t2.copy(L.foot);
      _t2.y -= 0.06 * (1 - down);
      placeFacing(L.pad, _t2, _t, _h.set(1, 0.15 * down, 0));
      L.pad.position.x += 0.07;
    }
  }

  // Crosse : où va la palette ?
  const st = u.stick;
  const [armL, armR] = u.arms;
  fromUpper(u, D.shX, D.shY, -D.shZ, armL.sh);
  fromUpper(u, D.shX, D.shY, D.shZ, armR.sh);
  let oneHand = false;
  if (st) {
    _cond.set(0, 0, 0);
    if (u.goalie) {
      _want.set(0.7 - 0.1 * down, 0.03, 0.02);
      // Arrêt du bouclier : toute la crosse suit la main, la palette quitte le sol.
      if (s.save && s.save.part === 'bouclier') _want.lerp(_t.set(0.6, Math.max(0.15, s.save.h / scale - 0.45), 0.3), Math.sin(Math.PI * Math.min(1, s.save.k * 1.4)));
      if (s.puck) toLocal(s.puck.x, s.puck.y, _want).multiplyScalar(0.9).setY(0.03);
    } else {
      _want.set(REST[0], REST[1], REST[2] + Math.sin(u.phase * 0.5) * 0.05 * stride);
      if (s.puck) {
        // Le palet est sur la palette : elle se place juste derrière lui.
        toLocal(s.puck.x, s.puck.y, _want);
        const l = _want.length() || 1;
        _want.multiplyScalar((l - 0.06) / l).setY(0.03 + (s.puckZ ?? 0) / scale);
        const m = s.conduite;
        if (m && m.w > 0.001) {
          // Conduite de balle (avenant Q) : le milieu de la palette se pose contre le palet, d'un côté puis de l'autre.
          // La palette prolonge le manche vu de dessus ; `cond` est ce qui change vite, ajouté après le lissage.
          _h.subVectors(st.heel, st.top).setY(0);
          if (_h.lengthSq() < 0.01) _h.set(0.8, 0, 0.6);
          _h.normalize();
          const e = (m.cote * (RAYON + 0.02)) / scale;
          toLocal(s.puck.x, s.puck.y, _t).addScaledVector(_h, -0.13).setY(0.03);
          _t.x -= m.avant / scale;
          _t.z -= m.o / scale;
          _want.lerp(_t, m.w);
          _cond.set(-_h.z * e + m.avant / scale, m.leve / scale, _h.x * e + m.o / scale).multiplyScalar(m.w);
        }
      }
      if (charge > 0) _want.lerp(_t.set(-0.75, 1.15 + 0.35 * charge, 0.7), ease(Math.min(1, charge * 1.6)) * 0.97); // armé du tir : palette haut derrière
      if (s.shot != null) {
        // Tir : la palette revient frapper le palet puis accompagne vers la cible.
        const a = s.shot;
        if (a < 0.25) _want.set(-0.5, 0.9, 0.7).lerp(_t.set(...REST), ease(a / 0.25));
        else _want.set(...REST).lerp(_t.set(1.3, 1.05, -0.45), ease(Math.min(1, (a - 0.25) / 0.3)));
      } else if (s.pass != null) {
        _want.set(...REST).lerp(_t.set(1.15, 0.1, 0.2), Math.sin(Math.PI * Math.min(1, s.pass * 1.3)));
      }
      if (s.poke) {
        // Harponnage : la palette part vers la palette adverse, tenue d'une seule main.
        toLocal(s.poke.x, s.poke.y, _t);
        const l = _t.length() || 1;
        _t.multiplyScalar(Math.min(l, 1.62) / l).setY(0.04);
        _want.lerp(_t, Math.sin(Math.PI * Math.min(1, s.poke.k * 1.15)));
        oneHand = true;
      }
      if (F) {
        // Gestes de crosse fautifs, vers l'adversaire visé.
        toLocal(F.x, F.y, _t);
        const l = _t.length() || 1;
        _t.multiplyScalar(Math.min(l, 1.5) / l);
        const out = F.k > 0.85 ? (1 - F.k) / 0.15 : 1;
        if (F.code === 'TRE') {
          // Faire trébucher : la palette au ras du sol balaie les patins.
          _t.setY(0.04);
          _t.z += 0.4 * Math.sin(F.k * Math.PI * 2);
          _want.lerp(_t, fEnv);
          oneHand = true;
        } else if (F.code === 'CIN') {
          // Cinglage : la crosse se lève, puis s'abat sèchement sur les bras de l'adversaire.
          const up = F.k < 0.4 ? ease(F.k / 0.4) : 1 - ease(Math.min(1, (F.k - 0.4) / 0.15));
          _t.multiplyScalar(0.85).setY(0.8 + 0.95 * up);
          _want.lerp(_t, Math.min(1, F.k * 6) * out);
        } else {
          // Accrocher : la palette passe derrière la taille de l'adversaire, puis la crosse tire vers soi.
          const pull = ease(clamp((F.k - 0.35) / 0.4, 0, 1));
          _t.multiplyScalar(1.08 - 0.5 * pull).setY(0.95);
          _t.z += 0.28 * (1 - pull);
          _want.lerp(_t, Math.min(1, F.k * 5) * out);
        }
      }
      if (kneel > 0.01) _want.lerp(_t.set(0.62, 0.03, 0.85), kneel); // crosse à plat, en travers
      if (fall > 0.3 || cw > 0.3) _want.set(0.7, 0.03, 0.5); // crosse lâchée au sol
    }
    const cond = (u.cond ??= V());
    st.tip.sub(cond);
    if (s.puck && s.conduite) cond.copy(_cond);
    else cond.multiplyScalar(Math.exp(-dt * 25)); // palet parti : la palette rejoint son geste sans saut
    st.tip.lerp(_want, s.shot != null || s.poke || F ? k(40) : k(18));

    st.tip.add(cond);

    // La main du haut se place pour que le manche, de longueur fixe, arrive à la palette.
    let tenue = false;
    const top = u.goalie ? armR : armL;
    if (u.goalie) {
      // La main du bouclier tient la crosse devant les jambières, jamais au travers ; elle avance quand le
      // danger approche, et part vers le palet sur un arrêt du bouclier.
      fromUpper(u, 0.4 + 0.06 * st1 + 0.06 * st2, 0.14 + 0.06 * st1 + 0.08 * st2, 0.36 + 0.04 * st1, _t);
      if (s.save && s.save.part === 'bouclier') _t.lerp(_t2.set(0.45, Math.max(0.75, s.save.h / scale + 0.15), Math.max(0.45, Math.min(0.8, s.save.lat / scale))), Math.sin(Math.PI * Math.min(1, s.save.k * 1.4)));
    }
    else if (oneHand) _t.copy(top.sh).lerp(st.tip, 0.45).setY(Math.max(0.55, top.sh.y - 0.55)); // bras tendu vers l'avant, crosse couchée
    else {
      // Main du haut : devant la hanche. De côté, elle suit le buste (bassin et épaules), qui se couche dans un virage
      // ou un dérapage : sinon elle reste en arrière et le bras se replie contre l'épaule.
      const zc = (_pelvis.z + (armL.sh.z + armR.sh.z) / 2) / 2;
      _t.set(_pelvis.x + 0.2 + 0.1 * Math.sin(u.lean), _pelvis.y + 0.1 + 0.25 * charge, zc - 0.08);
      if (kneel > 0.01) _t.lerp(_t2.set(0.5, 0.26, -0.35), ease(kneel)); // à genou : elle descend avec le corps, sans saut
      tenue = true;
    }
    if (tenue) {
      // Le manche a une longueur fixe. La main du haut cherche, à cette distance de la palette, la place la plus
      // proche de la hanche qui laisse le bras vivre : coude plié de 65° au moins (jamais replié sur lui-même), main
      // sous l'épaule, hors du buste et devant lui. Si aucune place ne convient (palet dans les patins), c'est la
      // palette qui s'écarte : la main ne remonte plus dans l'épaule.
      const reach = (D.arm + D.fore) * 0.95;
      const dMin = Math.sqrt(D.arm * D.arm + D.fore * D.fore - 2 * D.arm * D.fore * Math.cos(1.13)) + 0.09;
      const mx = (armL.sh.x + armR.sh.x) / 2;
      const my = (armL.sh.y + armR.sh.y) / 2;
      const mz = (armL.sh.z + armR.sh.z) / 2;
      const auSol = st.tip.y < 0.2;
      _h.subVectors(_t, st.tip).normalize();
      _t.copy(st.tip).addScaledVector(_h, st.len);
      for (let it = 0; it < 8; it++) {
        // hauteur : sous l'épaule, au-dessus du haut des cuisses
        if (!(charge > 0) && s.shot == null) _t.y = Math.max(_pelvis.y - 0.12, Math.min(top.sh.y - 0.1, _t.y));
        // buste : un cylindre du bassin au milieu des épaules
        const ky = clamp((_t.y - _pelvis.y) / Math.max(0.1, my - _pelvis.y), 0, 1);
        const qx = _pelvis.x + (mx - _pelvis.x) * ky;
        const qz = _pelvis.z + (mz - _pelvis.z) * ky;
        if (_t.x < qx + 0.06) _t.x = qx + 0.06; // jamais derrière le buste
        const bx = _t.x - qx;
        const bz = _t.z - qz;
        const bd = Math.hypot(bx, bz);
        if (bd < 0.2) {
          _t.x = qx + (bd > 1e-3 ? bx / bd : 1) * 0.2;
          _t.z = qz + (bd > 1e-3 ? bz / bd : 0) * 0.2;
        }
        // épaule : ni trop près (coude replié), ni trop loin (bras tendu à bloc)
        _t2.subVectors(_t, top.sh);
        const r = _t2.length() || 1e-3;
        if (r < dMin) _t.copy(top.sh).addScaledVector(_t2, dMin / r);
        else if (r > reach) _t.copy(top.sh).addScaledVector(_t2, reach / r);
        if (it === 7) break;
        // retour à la bonne distance de la palette
        _h.subVectors(_t, st.tip);
        const l = _h.length() || 1e-3;
        _t.copy(st.tip).addScaledVector(_h, st.len / l);
      }
      // La main du haut a de l'inertie : quand une contrainte entre ou sort d'un coup (fin d'un tir, palet repris),
      // elle rejoint sa place en un dixième de seconde au lieu de sauter.
      if (u.topS && !u.first && dt > 0 && dt <= 0.05) _t.copy(u.topS.lerp(_t, k(26)));
      else (u.topS ??= V()).copy(_t);
      // La palette se replace au bout du manche (elle ne bouge que si la main n'a pas trouvé sa place).
      _h.subVectors(st.tip, _t);
      if (auSol && Math.abs(_t.y - st.tip.y) < st.len) {
        const hd = Math.hypot(_h.x, _h.z) || 1e-3;
        const h = Math.sqrt(st.len * st.len - (_t.y - st.tip.y) * (_t.y - st.tip.y));
        st.tip.x = _t.x + (_h.x / hd) * h;
        st.tip.z = _t.z + (_h.z / hd) * h;
      } else st.tip.copy(_t).addScaledVector(_h.normalize(), st.len);
      st.top.copy(_t);
    } else {
      _h.subVectors(_t, st.tip).normalize();
      st.top.copy(st.tip).addScaledVector(_h, st.len);
      // Elle ne peut pas s'éloigner de l'épaule de plus que la longueur du bras.
      _t.subVectors(st.top, top.sh);
      const reach = (D.arm + D.fore) * 0.97;
      if (_t.length() > reach) st.top.copy(top.sh).addScaledVector(_t.normalize(), reach);
      (u.topS ??= V()).copy(st.top);
    }
    _h.subVectors(st.tip, st.top).normalize();
    st.heel.copy(st.top).addScaledVector(_h, st.len);
    if (st.heel.y < 0.03) st.heel.y = 0.03;
    place(st.shaft, st.top, st.heel);
    // Palette à plat, perpendiculaire au manche vu de dessus, le talon au bout du manche.
    const hl = Math.hypot(_h.x, _h.z) || 1;
    const px = -_h.z / hl;
    const pz = _h.x / hl;
    const sideSign = u.goalie ? -1 : -1;
    st.blade.position.set(st.heel.x + px * 0.11 * sideSign, st.heel.y + 0.02, st.heel.z + pz * 0.11 * sideSign);
    st.blade.rotation.set(0, Math.atan2(px, pz), 0);
    if (st.paddle) {
      _t.copy(st.heel).addScaledVector(_h, -0.55);
      place(st.paddle, _t, st.heel);
    }
    if (st.mesh) st.model.place(st.mesh, st.top, st.heel, st.full);
    top.target.copy(st.top);
    const low = u.goalie ? armL : armR;
    if (u.goalie) {
      // Mitaine : le long du corps au repos, ouverte sur le côté en position de base, avancée et relevée en
      // position basse ; elle va chercher le palet sur un arrêt mitaine.
      fromUpper(u, 0.1 + 0.24 * st1 + 0.1 * st2, 0.04 + 0.24 * st1 + 0.12 * st2 + 0.1 * down, -0.32 - 0.1 * st1 - 0.04 * st2, low.target);
      if (s.save && s.save.part === 'mitaine') low.target.lerp(_t.set(0.35, Math.max(0.9, s.save.h / scale + 0.3), Math.min(-0.5, Math.max(-0.85, s.save.lat / scale))), Math.sin(Math.PI * Math.min(1, s.save.k * 1.4)));
    }
    else if (oneHand) fromUpper(u, 0.12, 0.05, 0.34, low.target);
    else low.target.copy(st.top).addScaledVector(_h, D.grip);
    // Réactions : les bras quittent la crosse.
    if (!u.goalie) {
      if (fall > 0.05) {
        // Chute en avant : les mains partent amortir au sol ; à plat ventre, bras tendus devant.
        armL.target.lerp(_t.set(prone ? 0.98 : 0.72, 0.05, -0.26), fall);
        armR.target.lerp(_t.set(prone ? 0.9 : 0.66, 0.05, 0.28), fall);
      }
      if (R && R.kind === 'retenu') {
        // Accroché : les bras s'ouvrent, la main du bas lâche la crosse.
        low.target.lerp(fromUpper(u, -0.05, 0.78, 0.5, _t), env);
        top.target.lerp(fromUpper(u, 0.1, 0.55, -0.5, _t), env * 0.7);
      } else if (R && R.kind === 'cingle') {
        // Cinglé : la main du bas lâche la crosse et vient se serrer contre la poitrine.
        low.target.lerp(fromUpper(u, 0.2, 0.3, 0.02, _t), env);
      } else if (R && R.kind === 'vacille') {
        // Déporté : le bras du bas s'écarte pour retrouver l'équilibre.
        low.target.lerp(fromUpper(u, 0.05, 0.45, 0.62, _t), env);
      }
      if (pin + slump > 0) {
        // Plaqué : les deux mains contre la paroi, à hauteur des épaules ; puis elles retombent.
        const sd = R.side || 1;
        armL.target.lerp(fromUpper(u, 0.2, 0.62, sd * 0.45 - 0.2, _t), pin).lerp(fromUpper(u, 0.25, 0.0, -0.3, _t), slump);
        armR.target.lerp(fromUpper(u, 0.2, 0.62, sd * 0.45 + 0.2, _t), pin).lerp(fromUpper(u, 0.25, 0.0, 0.3, _t), slump);
      }
    }
  } else {
    // Arbitre : bras le long du corps, bras levé pour signaler (avantage, coup de sifflet).
    u.armUp += ((s.armUp ? 1 : 0) - u.armUp) * k(8);
    fromUpper(u, 0.08, 0.02, -0.3, armL.target);
    fromUpper(u, 0.08, 0.02, 0.3, armR.target).lerp(fromUpper(u, 0.1, 1.2, 0.32, _t), u.armUp);
    if (s.signal) refSignal(u, s, toLocal, armL, armR);
  }
  if (st && u.model) {
    // La paume, et non le poignet, se referme sur le manche : le poignet recule d'une demi-main vers l'épaule.
    for (const A of u.arms) {
      if (A.side > 0 && oneHand) continue;
      if (u.goalie && A.side < 0) continue; // la mitaine ne tient rien
      _t.subVectors(A.sh, A.target).normalize();
      A.target.addScaledVector(_t, 0.085);
    }
  }
  for (const A of u.arms) {
    A.pole.set(-0.6, -0.8, A.side * 0.5); // coudes vers l'arrière et l'extérieur
    // Crosse en main, le patineur écarte les coudes : le haut du bras ne colle pas au buste, surtout celui du haut.
    if (st && !u.goalie) A.pole.set(-0.4, -0.5, A.side * (A.side < 0 ? 1.15 : 0.8));
    if (C) {
      const hand = A.side < 0 ? _clip.mainG : _clip.mainD;
      const elbow = A.side < 0 ? _clip.coudeG : _clip.coudeD;
      const sh = A.side < 0 ? _clip.epauleG : _clip.epauleD;
      // La main est replacée par rapport à l'épaule de la figurine, pas à celle de l'animation.
      A.target.lerp(_t.subVectors(hand, sh).add(A.sh), cw);
      _t.set(elbow.x - (sh.x + hand.x) / 2, elbow.y - (sh.y + hand.y) / 2, elbow.z - (sh.z + hand.z) / 2);
      if (_t.lengthSq() > 1e-4) A.pole.lerp(_t.normalize(), cw);
    }
    if (!st && A.side > 0 && u.armUp > 0.5) A.pole.set(-0.2, 0.2, 1);
    if (!st && s.signal) A.pole.set(-0.3, -0.5, A.side * 1.2); // coudes écartés pendant un geste officiel
    solve(A.sh, A.target, D.arm, D.fore, A.pole, A.el, A.ha);
    place(A.upperArm, A.sh, A.el);
    place(A.fore, A.el, A.ha);
    A.elbow.position.copy(A.el);
    A.hand.position.copy(A.ha);
  }
  if (u.blocker) {
    u.blocker.position.copy(armR.ha);
    u.blocker.position.x += 0.07;
  }

  u.look = s.look ?? null;
  // Tête d'aplomb (avenant L2) : dans un virage ou un dérapage, elle ne se couche pas autant que le corps.
  if (!u.goalie && !C && fall < 0.05 && Math.abs(u.roll) > 0.03) u.look = { yaw: u.look?.yaw ?? 0, pitch: u.look?.pitch ?? 0, roll: -u.roll * 0.55 };
  // gardien : regard vers le palet { yaw, pitch }, posé sur le cou et la tête
  u.anim = s.anim ?? null; // geste enregistré (modèles de Blender) : { name, t, w, full }
  // Cycles de patinage enregistrés (avenant M2, étape 2) : ce que `drive` doit jouer sous la pose calculée. Poids nul
  // à l'arrêt, en dérapage, à genou, au sol ; le porteur du palet garde ses bras calculés (la palette reste au palet).
  if (u.base && !u.model?.cycles) u.base.w = 0;
  if (!u.goalie && !u.referee && u.model?.cycles) {
    const B = (u.base ??= { w: 0, phase: 0, sprint: 0, back: 0, cross: 0, bras: 1, roll: 0 });
    // Un choc fait tomber la vitesse d'un coup : le cycle s'efface en un quart de seconde, jamais en une image.
    const veut = clamp((speed - 1.2) / 1.8, 0, 1) * (1 - (u.skid ?? 0)) * (1 - kneel) * (1 - Math.min(1, fall * 3)) * (1 - cw) * (s.sit ? 0 : 1);
    B.w = u.first ? veut : B.w + (veut - B.w) * k(12);
    B.phase = u.phase;
    B.sprint = clamp((speed - 5.5) / 2, 0, 1);
    B.back = backK;
    B.cross = cross * sIn;
    B.roll = u.roll;
    const calcules = s.puck || s.poke || F || R || oneHand ? 0 : 1;
    B.bras += (calcules - B.bras) * k(8);
    gesteDeBase(u, s, speed, dt, kneel > 0.1 || fall > 0.03 || cw > 0.5 || !!s.sit);
  }
  if (u.model) u.model.drive(u);
  if (u.pads) u.legs.forEach((L, i) => u.padModel.place(u.pads[i], L.kneeP, L.foot, D.shin + D.ankle * 0.95, D.ankle * 0.62));

  u.ring.visible = !!s.ring;
  u.marker.visible = !!s.ring;
  u.souffle.visible = !!s.ring && s.breath != null && s.breath < 0.995; // pleine, la jauge ne s'affiche pas
  if (u.souffle.visible) {
    u.souffle.geometry.setDrawRange(0, Math.round(Math.max(0, Math.min(1, s.breath)) * 32) * 6);
    u.souffle.material.color.set(s.breath < 1 / 3 ? 0xff5a4d : 0xffffff);
  }
  if (s.ring) {
    u.ring.material.color.set(s.ring);
    u.marker.material.color.set(s.ring);
  }
  u.first = false;
}
