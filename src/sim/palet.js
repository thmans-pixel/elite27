// Le palet comme solide (avenant Q) : un disque qui tourne, bascule, rebondit et roule sur sa tranche.
// À plat, il glisse comme avant (updatePuck, physics.js). Dès qu'il quitte le sol ou s'incline (`k.libre`), ce module
// calcule sa chute, ses appuis au sol et sa rotation, jusqu'à ce qu'il se repose sur une face.
// Repère : x, y sur la piste, z vers le haut. k.z est la hauteur du palet au-dessus de sa place à plat (0 : posé).
import { DT } from './geometry.js';
import { rnd } from './state.js';

export const RAYON = 0.091; // taille du palet affiché (2,4 fois le vrai, pour rester lisible) : il roule sans patiner
export const DEMI = 0.0264; // demi-épaisseur
const SOUS_PAS = 8;
const G = 9.8;
const MU = 4 / G; // même frottement que le palet qui glisse à plat (TUNE.puckFriction)
const REBOND = 0.35;
const FREIN_AIR = 0.25; // amortissement de la rotation, par seconde
const FREIN_SOL = 0.9;
const FREIN_FIN = 5; // presque à plat, le tournoiement final s'éteint vite
const CHANT = 0.4; // la tranche est arrondie : debout, le palet ne s'appuie que sur cette part de son épaisseur
const FREIN_CHANT = 1.6; // m/s² : ce que les joints des dalles prennent au palet qui roule
const CHUTE_V = 3; // m/s : en dessous, il ne tient plus sur la tranche et se couche
const VRILLE = 2.2; // ralentissement de la rotation à plat, par seconde
// Inertie d'un disque épais de masse 1 : autour de son axe, et autour d'un diamètre.
const I3 = (RAYON * RAYON) / 2;
const I1 = (RAYON * RAYON) / 4 + (DEMI * DEMI) / 3;

/** Orientation et rotation du palet au repos, à plat. */
export const A_PLAT = { libre: false, qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 0 };

/** Inclinaison du palet : 1 à plat (sur une face ou l'autre), 0 sur la tranche. */
export const aplomb = (k) => Math.abs(1 - 2 * (k.qx * k.qx + k.qy * k.qy));

/** Tourne l'orientation de k du vecteur rotation (rx, ry, rz), dans le repère de la piste. */
function tourner(k, rx, ry, rz) {
  const a = Math.hypot(rx, ry, rz);
  if (a < 1e-9) return;
  const s = Math.sin(a / 2) / a;
  const x = rx * s;
  const y = ry * s;
  const z = rz * s;
  const w = Math.cos(a / 2);
  const { qx, qy, qz, qw } = k;
  k.qx = w * qx + x * qw + y * qz - z * qy;
  k.qy = w * qy - x * qz + y * qw + z * qx;
  k.qz = w * qz + x * qy - y * qx + z * qw;
  k.qw = w * qw - x * qx - y * qy - z * qz;
  const l = Math.hypot(k.qx, k.qy, k.qz, k.qw) || 1;
  k.qx /= l;
  k.qy /= l;
  k.qz /= l;
  k.qw /= l;
}

/** Repose le palet à plat, sur la face vers laquelle il penche ; il garde sa rotation sur lui-même. */
export function poser(k) {
  if (1 - 2 * (k.qx * k.qx + k.qy * k.qy) >= 0) k.qx = k.qy = 0;
  else k.qz = k.qw = 0;
  const l = Math.hypot(k.qx, k.qy, k.qz, k.qw);
  if (l < 1e-6) k.qw = 1;
  else {
    k.qx /= l;
    k.qy /= l;
    k.qz /= l;
    k.qw /= l;
  }
  k.libre = false;
  k.wx = k.wy = 0;
  k.z = 0;
  k.vz = 0;
}

/** Palet à plat : il tourne sur lui-même, de moins en moins vite. */
export function vriller(k) {
  if (!k.wz) return;
  tourner(k, 0, 0, k.wz * DT);
  k.wz *= 1 - VRILLE * DT;
  if (Math.abs(k.wz) < 0.05) k.wz = 0;
}

/**
 * Choc qui déséquilibre le palet (bande, poteau, jambières, patin, crosse) : il saute, bascule et tourne.
 * force : de 0 à 1. Plus d'une fois sur deux, le choc le redresse dans l'axe de sa course : il part sur la tranche.
 */
export function basculer(state, k, force) {
  const f = Math.max(0, Math.min(1, force));
  const v = Math.hypot(k.vx, k.vy);
  const ux = v > 0.1 ? k.vx / v : 1;
  const uy = v > 0.1 ? k.vy / v : 0;
  const cote = rnd(state) < 0.5 ? -1 : 1;
  const tranche = rnd(state) < 0.6;
  k.libre = true;
  k.vz = Math.max(k.vz, tranche ? 0.9 + 0.5 * f : 0.4 + 1.1 * f);
  k.wz += (rnd(state) - 0.5) * 30 * f;
  if (tranche) {
    // Un quart de tour autour de sa course pendant le saut : il retombe droit, et roule.
    const w = (cote * (Math.PI / 2) * G) / (2 * k.vz);
    k.wx = ux * w;
    k.wy = uy * w;
    k.wz *= 0.15;
  } else {
    const a = rnd(state) * 2 * Math.PI;
    const w = 4 + 14 * f * rnd(state);
    k.wx = Math.cos(a) * w;
    k.wy = Math.sin(a) * w;
  }
}

/** Avance d'un pas (1/60 s) le palet en l'air ou incliné : chute, appuis, rotation et déplacement. */
export function avancer(k) {
  const dt = DT / SOUS_PAS;
  let auSol = false;
  for (let i = 0; i < SOUS_PAS; i++) {
    k.vz -= G * dt;
    // Axe du palet (sa verticale à plat) dans le repère de la piste.
    const nx = 2 * (k.qx * k.qz + k.qw * k.qy);
    const ny = 2 * (k.qy * k.qz - k.qw * k.qx);
    const nz = 1 - 2 * (k.qx * k.qx + k.qy * k.qy);
    const t = Math.hypot(nx, ny);
    // Direction du disque la plus basse, et sa perpendiculaire dans le plan du disque.
    let dx = 1;
    let dy = 0;
    let dz = 0;
    if (t > 1e-4) {
      dx = (nx * nz) / t;
      dy = (ny * nz) / t;
      dz = -t;
    }
    const ex = ny * dz - nz * dy;
    const ey = nz * dx - nx * dz;
    const ez = nx * dy - ny * dx;
    const bas = nz > 0 ? -1 : 1; // face du dessous
    const h = k.z + DEMI; // hauteur du centre
    const chant = DEMI * (CHANT + (1 - CHANT) * Math.min(1, Math.abs(nz) * 2.5));
    // Appuis possibles : le point bas de chaque face, et deux autres pour la face du dessous (palet presque à plat).
    let creux = 0;
    auSol = false;
    for (let tour = 0; tour < 3; tour++) {
      for (let c = 0; c < 4; c++) {
        const f = c === 1 ? -bas : bas;
        const cs = c < 2 ? RAYON : -RAYON / 2;
        const sn = c < 2 ? 0 : (c === 2 ? 0.866 : -0.866) * RAYON;
        const e = f * (c < 2 ? chant : DEMI);
        const px = nx * e + dx * cs + ex * sn;
        const py = ny * e + dy * cs + ey * sn;
        const pz = nz * e + dz * cs + ez * sn;
        const sous = -(h + pz);
        if (sous < 0) continue;
        auSol = true;
        creux = Math.max(creux, sous);
        // Vitesse du point d'appui.
        const vz = k.vz + k.wx * py - k.wy * px;
        if (vz >= 0) continue;
        const rebond = tour === 0 && vz < -0.5 ? REBOND : 0;
        const jz = (-(1 + rebond) * vz) / masse(px, py, pz, 0, 0, 1, nx, ny, nz);
        pousser(k, px, py, pz, 0, 0, jz, nx, ny, nz);
        // Frottement (Coulomb) : il freine la glisse du point d'appui, et fait rouler le palet.
        const vx = k.vx + k.wy * pz - k.wz * py;
        const vy = k.vy + k.wz * px - k.wx * pz;
        const s = Math.hypot(vx, vy);
        if (s < 1e-6) continue;
        const jt = Math.min(MU * jz, s / masse(px, py, pz, vx / s, vy / s, 0, nx, ny, nz));
        pousser(k, px, py, pz, (-vx / s) * jt, (-vy / s) * jt, 0, nx, ny, nz);
      }
    }
    if (auSol && Math.abs(nz) < 0.5) {
      // Sur la tranche : il ralentit, et penche de plus en plus quand il n'a plus assez d'élan.
      const v = Math.hypot(k.vx, k.vy);
      const r = Math.max(0, 1 - (FREIN_CHANT * dt) / (v || 1));
      k.vx *= r;
      k.vy *= r;
      if (v < CHUTE_V) {
        const c = (nz > 0 ? 1 : -1) * 90 * (1 - v / CHUTE_V) * dt;
        k.wx -= ex * c;
        k.wy -= ey * c;
      }
    }
    k.z += creux + k.vz * dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    // Rotation libre : le moment cinétique se conserve pendant que l'axe tourne (effet gyroscopique).
    const wn = k.wx * nx + k.wy * ny + k.wz * nz;
    const Lx = I1 * k.wx + (I3 - I1) * wn * nx;
    const Ly = I1 * k.wy + (I3 - I1) * wn * ny;
    const Lz = I1 * k.wz + (I3 - I1) * wn * nz;
    tourner(k, k.wx * dt, k.wy * dt, k.wz * dt);
    const mx = 2 * (k.qx * k.qz + k.qw * k.qy);
    const my = 2 * (k.qy * k.qz - k.qw * k.qx);
    const mz = 1 - 2 * (k.qx * k.qx + k.qy * k.qy);
    const Ln = (Lx * mx + Ly * my + Lz * mz) * (1 / I3 - 1 / I1);
    const a = 1 - (!auSol ? FREIN_AIR : Math.abs(mz) > 0.93 ? FREIN_FIN : FREIN_SOL) * dt;
    k.wx = (Lx / I1 + mx * Ln) * a;
    k.wy = (Ly / I1 + my * Ln) * a;
    k.wz = (Lz / I1 + mz * Ln) * a;
  }
  // Presque à plat et calme : il se pose.
  if (auSol && aplomb(k) > 0.985 && Math.hypot(k.wx, k.wy) < 2.5 && Math.abs(k.vz) < 0.3) poser(k);
}

/** Inverse de la masse ressentie au point p dans la direction u. */
function masse(px, py, pz, ux, uy, uz, nx, ny, nz) {
  const cx = py * uz - pz * uy;
  const cy = pz * ux - px * uz;
  const cz = px * uy - py * ux;
  const cn = cx * nx + cy * ny + cz * nz;
  return 1 + (cx * cx + cy * cy + cz * cz) / I1 + cn * cn * (1 / I3 - 1 / I1);
}

/** Impulsion j au point p : elle change la vitesse et la rotation. */
function pousser(k, px, py, pz, jx, jy, jz, nx, ny, nz) {
  k.vx += jx;
  k.vy += jy;
  k.vz += jz;
  const cx = py * jz - pz * jy;
  const cy = pz * jx - px * jz;
  const cz = px * jy - py * jx;
  const cn = (cx * nx + cy * ny + cz * nz) * (1 / I3 - 1 / I1);
  k.wx += cx / I1 + nx * cn;
  k.wy += cy / I1 + ny * cn;
  k.wz += cz / I1 + nz * cn;
}

/** Jeu arrêté : le palet finit de tomber et se couche sur place, au lieu de rester suspendu. */
export function retomber(k) {
  if (!k.libre && !(k.z > 0)) return;
  const { x, y } = k;
  k.libre = true;
  avancer(k);
  k.x = x;
  k.y = y;
  k.vx = k.vy = 0;
}
