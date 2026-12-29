// Personnages livrés par Blender (docs/3d/brief-blender.md) : lecture des .glb, tenue du club, tête, casque, crosse.
// Les fichiers sont dans assets/3d/ ; rien ici ne touche à la logique du match.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = new URL('../../assets/3d/', import.meta.url).href;
const loader = new GLTFLoader();
const textures = new THREE.TextureLoader();
const cache = new Map();

/** Charge un fichier une seule fois (les suivants reçoivent la même promesse). */
function once(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}
export const glb = (path) => once(path, () => loader.loadAsync(BASE + path));
export const json = (path) => once(path, () => fetch(BASE + path).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path} introuvable`)))));
function image(path) {
  return once(`img:${path}`, () => new Promise((ok, ko) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error(`${path} introuvable`));
    im.src = BASE + path;
  }));
}
function texture(path, srgb) {
  return once(`tex:${path}`, async () => {
    const t = await textures.loadAsync(BASE + path);
    t.flipY = false; // repère UV du glTF
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (!srgb) {
      // Masque de zones : pas de versions réduites, qui feraient baver le fond noir sur le bord des îlots.
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
    }
    return t;
  });
}

const srgb = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

/**
 * Tenue d'un joueur : la texture du club, plus le numéro et le nom écrits dans les rectangles réservés
 * (zones-uv.json). Renvoie une texture prête pour `habiller`.
 */
export async function textureTenue(club, tenue, { numero = null, nom = null, encre = null, taille = 2048, fond = [0.5, 0.5, 0.5] } = {}) {
  // Sans club (tenue de secours, équipe du barrage) : pas de motif, seulement le numéro et le nom.
  const [img, zones, clubs] = await Promise.all([club ? image(`clubs/tenues/${club}-${tenue}.png`) : null, json('joueur/textures/zones-uv.json'), json('clubs/clubs.json')]);
  const c = document.createElement('canvas');
  c.width = c.height = taille;
  const g = c.getContext('2d');
  if (img) g.drawImage(img, 0, 0, taille, taille);
  const cfg = club ? clubs.clubs[club][tenue] : { maillot: fond };
  // Encre lisible sur le maillot : celle du club si elle est donnée, sinon blanc sur foncé et noir sur clair.
  const m = cfg.maillot;
  const ink = encre ?? (cfg.numeros ? `rgb(${cfg.numeros.map((v) => Math.round(v * 255)).join(',')})` : m[0] * 0.3 + m[1] * 0.6 + m[2] * 0.1 > 0.5 ? '#14161c' : '#f4f4f0');
  const S = c.width;
  const write = (zone, text, k, font = '800', miroir = false) => {
    const z = zones.zones[zone];
    if (!z || text == null || text === '') return;
    // Rectangle en UV de Blender (v vers le haut) ; l'image a son origine en haut.
    const x = z[0] * S, y = (1 - z[3]) * S, w = (z[2] - z[0]) * S, h = (z[3] - z[1]) * S;
    g.save();
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let px = h * k;
    g.font = `${font} ${px}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    const tw = g.measureText(text).width;
    if (tw > w * 0.96) px *= (w * 0.96) / tw;
    g.font = `${font} ${px}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    // Îlot déplié en miroir (manche droite) : le texte est retourné pour se lire à l'endroit sur le joueur.
    g.translate(x + w / 2, y + h / 2 + px * 0.04);
    if (miroir) g.scale(-1, 1);
    g.fillText(text, 0, 0);
    g.restore();
  };
  write('ZONE_NUMERO_DOS', numero == null ? null : String(numero), 1.0);
  write('ZONE_NOM_DOS', nom ? nom.toUpperCase() : null, 0.78, '700');
  write('ZONE_NUMERO_MANCHE_GAUCHE', numero == null ? null : String(numero), 0.95);
  write('ZONE_NUMERO_MANCHE_DROITE', numero == null ? null : String(numero), 0.95, '800', true);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Habille une matière : le tissu neutre est teinté zone par zone d'après le masque (rouge = maillot,
 * vert = épaules et manches, bleu = pantalon, alpha = bas de jambe), puis la texture de tenue est posée dessus.
 * couleurs : { maillot, manches, pantalon, bas_de_jambe } en sRGB 0-1. tenue peut être null (casque, matériel).
 */
export function habiller(material, masque, couleurs, tenue = null) {
  const mat = material.clone();
  const u = {
    uMasque: { value: masque },
    uTenue: { value: tenue },
    uAvecTenue: { value: tenue ? 1 : 0 },
    uC: { value: [couleurs.maillot, couleurs.manches ?? couleurs.maillot, couleurs.pantalon ?? couleurs.maillot, couleurs.bas_de_jambe ?? couleurs.pantalon ?? couleurs.maillot].map(srgb) },
  };
  mat.userData.tenue = u;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMasque;\nuniform sampler2D uTenue;\nuniform float uAvecTenue;\nuniform vec3 uC[4];')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec4 zm = texture2D( uMasque, vMapUv );
          // Le tissu neutre est gris clair : sa valeur porte les ombres cuites et les coutures.
          vec3 neutre = diffuseColor.rgb;
          float ombre = clamp( dot( neutre, vec3( 0.3333 ) ) / 0.62, 0.0, 1.25 );
          vec3 teinte = neutre;
          // Le masque est durci : au bord d'une zone, la couleur du club l'emporte sur le gris neutre.
          zm = clamp( zm * 2.5, 0.0, 1.0 );
          teinte = mix( teinte, uC[0] * ombre, zm.r );
          teinte = mix( teinte, uC[1] * ombre, zm.g );
          teinte = mix( teinte, uC[2] * ombre, zm.b );
          #ifdef MASQUE_ALPHA
          teinte = mix( teinte, uC[3] * ombre, zm.a );
          #endif
          vec4 tn = texture2D( uTenue, vMapUv );
          teinte = mix( teinte, tn.rgb * ombre, tn.a * uAvecTenue );
          diffuseColor.rgb = teinte;
        }`,
      );
  };
  mat.defines = { ...(mat.defines ?? {}), ...(couleurs.bas_de_jambe ? { MASQUE_ALPHA: 1 } : {}) };
  mat.customProgramCacheKey = () => `tenue-${couleurs.bas_de_jambe ? 'a' : 'x'}`;
  return mat;
}

/** Copie indépendante d'un personnage à squelette (chaque joueur a ses propres os). */
export function cloneSkinned(source) {
  const map = new Map();
  const root = source.clone(true);
  const a = [];
  const b = [];
  source.traverse((o) => a.push(o));
  root.traverse((o) => b.push(o));
  a.forEach((o, i) => map.set(o, b[i]));
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const src = a[b.indexOf(o)];
    o.skeleton = new THREE.Skeleton(src.skeleton.bones.map((bone) => map.get(bone)), src.skeleton.boneInverses);
    o.bind(o.skeleton, src.bindMatrix);
  });
  return root;
}

/**
 * Monte un patineur : corps habillé, tête, casque teinté, crosse dans la main du haut.
 * opts : { club, tenue: 'domicile' | 'exterieur', numero, nom, tete: 'A'..'D', grille, leger }
 * Renvoie { root, os (nom → os), clips (nom → AnimationClip), mixer }.
 */
export async function patineur(opts) {
  const { club, tenue = 'domicile', tete = 'A', grille = false, leger = false } = opts;
  const [corps, tetes, casques, crosses, anims, clubs, masque, masqueCasque, tex] = await Promise.all([
    glb(leger ? 'joueur/joueur-leger.glb' : 'joueur/joueur.glb'),
    glb('tetes/tetes.glb'),
    glb('tetes/casque.glb'),
    glb('materiel/crosse.glb'),
    glb('animations/anim-joueur.glb'),
    json('clubs/clubs.json'),
    texture('joueur/textures/joueur_masque.png', false),
    texture('tetes/textures/casque_masque.png', false),
    textureTenue(club, tenue, opts),
  ]);
  const poses = leger ? (await glb('joueur/joueur.glb')).animations : corps.animations;
  const cfg = clubs.clubs[club][tenue];
  const root = cloneSkinned(corps.scene);
  const os = {};
  root.traverse((o) => {
    if (o.isBone) os[o.name] = o;
    if (o.isSkinnedMesh) {
      o.material = habiller(o.material, masque, cfg, tex);
      o.frustumCulled = false; // la boîte d'un maillage à squelette ne suit pas la pose
      o.castShadow = true;
    }
  });
  const piece = (scene, name) => {
    const src = scene.getObjectByName(name);
    if (!src) throw new Error(`Objet « ${name} » absent du fichier`);
    const o = src.clone(true);
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    o.traverse((m) => m.isMesh && (m.castShadow = true));
    return o;
  };
  const head = piece(tetes.scene, `Tete_${tete}`);
  const helmet = piece(casques.scene, grille ? 'Casque_Grille' : 'Casque');
  helmet.traverse((m) => {
    // Seule la coque est teintée : la visière transparente garde sa matière.
    if (m.isMesh && !m.material.transparent) m.material = habiller(m.material, masqueCasque, { maillot: cfg.casque ?? cfg.maillot });
  });
  os.Prop_Tete.add(head, helmet);
  // Pose_Patinage : main droite en bas, donc crosse de droitier, tenue par la main du haut (gauche).
  const stick = piece(crosses.scene, 'Crosse_Droitier');
  // La crosse a son origine au sommet du manche, qui descend le long de −Y ; l'attache de la main a son axe Y
  // du petit doigt vers l'index : la crosse est donc retournée pour partir vers la main du bas.
  stick.rotation.z = Math.PI;
  os.Prop_MainGauche.add(stick);
  const clips = {};
  for (const c of [...poses, ...anims.animations]) clips[c.name] = c;
  return { root, os, clips, mixer: new THREE.AnimationMixer(root), stick, head, helmet };
}

// ---------------------------------------------------------------- patineur dans le match

/** Nom du club dans les fichiers de Blender, d'après l'identifiant de l'équipe (data/teams.js). */
const clubDe = (id) => (id === 'pontdemetz' ? 'pont-de-metz' : id);
const hex = (h) => {
  const c = new THREE.Color(h);
  return c.toArray().map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); // linéaire → sRGB 0-1
};

// Crosse du gardien dans le repère de Prop_MainDroite (livraison du gardien) : position (−0,606 ; −0,350 ; 0) m,
// rotation XYZ de Blender (−90° ; 45,2° ; 120°) ; le manche descend de 1,35 m le long de −Y du fichier.
const G_CROSSE = new THREE.Matrix4()
  .makeRotationFromEuler(new THREE.Euler((-90 * Math.PI) / 180, (45.2 * Math.PI) / 180, (120 * Math.PI) / 180, 'ZYX'))
  .setPosition(-0.606, -0.35, 0)
  .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
// Crosse du patineur dans le repère de Prop_MainGauche : retournée, le manche part vers la main du bas.
const P_CROSSE = new THREE.Matrix4().makeRotationZ(Math.PI);
const Q_CROSSE = new THREE.Quaternion().setFromRotationMatrix(P_CROSSE);
const DOS = ['Spine', 'Spine1', 'Spine2'];
// Os mélangés par les cycles de patinage ; les doigts gardent la prise du manche.
const OS_CYCLE = ['Hips', ...DOS, 'Neck', 'Head', 'Prop_MainGauche', ...['Left', 'Right'].flatMap((c) => ['UpLeg', 'Leg', 'Foot', 'Shoulder', 'Arm', 'ForeArm', 'Hand'].map((n) => c + n))];
const BRAS = ['Left', 'Right']; // indice 0 de la figurine : son côté gauche (z négatif)

/**
 * Patineur de Blender piloté par la pose calculée de figures.js : même contrat que loadPlayerModel (model.js).
 * prepare(joueurs, kits) charge les tenues des joueurs du match (textures avec numéro et nom) ; instantiate
 * est ensuite immédiat.
 */
export async function loadSkaterModel(kind = 'joueur', leger = false) {
  const gardien = kind === 'gardien';
  const arbitre = kind === 'arbitre';
  const [corps, tetes, casques, clubs, masque, masqueCasque, materiel] = await Promise.all([
    // Version allégée (qualité basse) : même squelette, mêmes UV, quatre fois moins de triangles.
    glb(`${kind}/${kind}${leger ? '-leger' : ''}.glb`),
    glb('tetes/tetes.glb'),
    glb(gardien ? 'gardien/casque-gardien.glb' : arbitre ? 'arbitre/casque-arbitre.glb' : 'tetes/casque.glb'),
    json('clubs/clubs.json'),
    arbitre ? null : texture(`${kind}/textures/${kind}_masque.png`, false),
    arbitre ? null : texture(gardien ? 'gardien/textures/casque_gardien_masque.png' : 'tetes/textures/casque_masque.png', false),
    gardien ? Promise.all([glb('gardien/jambiere.glb'), glb('gardien/mitaine.glb'), glb('gardien/bouclier.glb'), texture('gardien/textures/gardien_materiel_masque.png', false)]) : null,
  ]);
  // Les poses de main ne sont que dans le fichier complet.
  const prise = (leger ? (await glb(`${kind}/${kind}.glb`)).animations : corps.animations).find((c) => c.name === 'Main_Prise');
  // Gestes enregistrés dans Blender (mêmes os) : par geste, la rotation de chaque os au fil du temps.
  const clips = {};
  {
    const anims = await glb(`animations/anim-${kind}.glb`);
    for (const c of anims.animations) {
      const os = new Map();
      for (const t of c.tracks) {
        const [nom, prop] = t.name.split('.');
        if (prop === 'scale') continue;
        if (!os.has(nom)) os.set(nom, {});
        os.get(nom)[prop === 'quaternion' ? 'q' : 'p'] = t;
      }
      clips[c.name] = { duration: c.duration, os };
    }
  }
  const JAMBES = /UpLeg|Leg$|Foot|ToeBase/;
  const DOIGTS = /Hand(Thumb|Index|Middle|Ring|Pinky)/;
  /** Valeur d'une piste à l'instant t (interpolation entre les deux images voisines). */
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const lire = (track, t, out, n) => {
    const T = track.times;
    let i = 0;
    while (i < T.length - 2 && T[i + 1] <= t) i++;
    const k = T.length < 2 ? 0 : Math.max(0, Math.min(1, (t - T[i]) / (T[i + 1] - T[i] || 1)));
    const j = Math.min(T.length - 1, i + 1);
    if (n === 4) out.copy(qa.fromArray(track.values, i * 4)).slerp(qb.fromArray(track.values, j * 4), k);
    else out.fromArray(track.values, i * 3).lerp(_lp.fromArray(track.values, j * 3), k);
    return out;
  };
  const _lp = new THREE.Vector3();
  /** Valeur d'une piste de cycle ; tour de 0 à 1. Les images sont régulières : pas de recherche. */
  const lireTour = (track, tour, out, n) => {
    const N = track.times.length - 1;
    const x = tour * N;
    const i = Math.min(N, Math.floor(x));
    const j = Math.min(N, i + 1);
    if (n === 4) return out.copy(qa.fromArray(track.values, i * 4)).slerp(qb.fromArray(track.values, j * 4), x - i);
    return out.fromArray(track.values, i * 3).lerp(_lp.fromArray(track.values, j * 3), x - i);
  };
  // Cycles de patinage (avenant M2) : patineurs seulement.
  const CYCLES = ['Patinage_Cycle', 'Sprint_Cycle', 'Patinage_Arriere_Cycle', 'Croise_Gauche', 'Croise_Droite'];
  const cycles = kind === 'joueur' && CYCLES.every((n) => clips[n]) ? clips : null;

  // Squelette au repos, mesuré dans le repère de la figurine (face vers +x) : le modèle regarde vers +z.
  const sonde = new THREE.Group();
  sonde.rotation.y = Math.PI / 2;
  sonde.add(cloneSkinned(corps.scene));
  sonde.updateMatrixWorld(true);
  const rest = {};
  sonde.traverse((o) => {
    if (!o.isBone) return;
    rest[o.name] = { p: o.getWorldPosition(new THREE.Vector3()), q: o.getWorldQuaternion(new THREE.Quaternion()) };
  });
  // Orientation des os au repos dans le repère du modèle lui-même (avant la rotation vers la figurine).
  const versModele = sonde.getWorldQuaternion(new THREE.Quaternion()).invert();
  const restModele = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, { q: versModele.clone().multiply(v.q) }]));
  const armature = sonde.getObjectByName('Hips').parent;
  const armQ = armature.getWorldQuaternion(new THREE.Quaternion());
  const armP = armature.getWorldPosition(new THREE.Vector3());
  const dir = (a, b) => rest[b].p.clone().sub(rest[a].p).normalize();
  const len = (a, b) => rest[a].p.distanceTo(rest[b].p);
  const hanches = rest.LeftUpLeg.p.clone().add(rest.RightUpLeg.p).multiplyScalar(0.5);
  const D0 = {};
  for (const c of BRAS) {
    D0[`${c}Arm`] = dir(`${c}Arm`, `${c}ForeArm`);
    D0[`${c}ForeArm`] = dir(`${c}ForeArm`, `${c}Hand`);
    D0[`${c}UpLeg`] = dir(`${c}UpLeg`, `${c}Leg`);
    D0[`${c}Leg`] = dir(`${c}Leg`, `${c}Foot`);
  }
  // Pli du coude au repos : l'avant-bras se plie vers l'avant du joueur (+X de la figurine). PLI ramène le repère
  // (os, axe du pli) du repos sur les axes, pour le reposer ensuite sur celui de la pose.
  const PLI = {};
  for (const c of BRAS) for (const n of [`${c}Arm`, `${c}ForeArm`]) {
    const d = D0[n];
    const ax = new THREE.Vector3().crossVectors(d, new THREE.Vector3(1, 0, 0)).normalize();
    PLI[n] = new THREE.Matrix4().makeBasis(d, ax, new THREE.Vector3().crossVectors(d, ax)).transpose();
  }
  // Prise de la crosse : dans le repère de la main, le point de la paume où passe le manche et le sens du manche
  // (du sommet vers la palette), relevés sur les attaches Prop_Main* de Blender.
  const PRISE = {};
  for (const [c, prop] of [['Left', 'Prop_MainGauche'], ['Right', 'Prop_MainDroite']]) {
    if (!rest[prop] || !rest[`${c}Hand`]) continue;
    const inv = rest[`${c}Hand`].q.clone().invert();
    PRISE[c] = {
      pt: rest[prop].p.clone().sub(rest[`${c}Hand`].p).applyQuaternion(inv),
      axe: new THREE.Vector3(0, 1, 0).applyQuaternion(rest[prop].q).applyQuaternion(inv).normalize(),
    };
  }
  const dims = {
    thigh: len('LeftUpLeg', 'LeftLeg'),
    shin: len('LeftLeg', 'LeftFoot'),
    arm: len('LeftArm', 'LeftForeArm'),
    fore: len('LeftForeArm', 'LeftHand'),
    hipZ: Math.abs(rest.LeftUpLeg.p.z - rest.RightUpLeg.p.z) / 2,
    ankle: rest.LeftFoot.p.y,
    shX: rest.LeftArm.p.x - hanches.x,
    shY: rest.LeftArm.p.y - hanches.y,
    shZ: Math.abs(rest.LeftArm.p.z - rest.RightArm.p.z) / 2,
    neckY: rest.Neck.p.y - hanches.y,
    grip: 0.4, // écart des mains sur le manche (46 cm à l'échelle du match)
  };
  dims.k = (dims.thigh + dims.shin + dims.ankle) / 1.05;

  let arbitres = 0; // chaque arbitre a sa tête
  const pretes = new Map(); // identifiant du joueur → { texture, couleurs }
  /** Charge les tenues des joueurs du match : seules celles des deux équipes sont en mémoire. */
  async function prepare(players, kits, teams) {
    for (const t of pretes.values()) t.texture.dispose();
    pretes.clear();
    await Promise.all(
      players.filter((p) => !!p.goalie === gardien).map(async (p) => {
        const kit = kits[p.team];
        const team = teams[p.team];
        const tenue = kit === team.domicile ? 'domicile' : kit === team.exterieur ? 'exterieur' : null; // sinon : tenue de secours
        const k = { club: clubDe(team.id), tenue };
        const connu = tenue && clubs.clubs[k.club];
        const couleurs = connu
          ? clubs.clubs[k.club][k.tenue]
          : { maillot: hex(kit.maillot), manches: hex(kit.epaules ?? kit.maillot), pantalon: hex(kit.pantalon), bas_de_jambe: hex(kit.bas ?? kit.pantalon), casque: hex(kit.casque) };
        const tex = await textureTenue(connu ? k.club : null, connu ? k.tenue : null, { numero: p.num, nom: p.name, taille: 1024, fond: couleurs.maillot, encre: connu ? null : kit.numero });
        pretes.set(p.id, { texture: tex, couleurs: gardien && couleurs.casque_gardien ? { ...couleurs, casque: couleurs.casque_gardien } : couleurs });
      }),
    );
  }

  const _d = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _qi = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const UPQ = new THREE.Quaternion();

  function instantiate(kit, plain, who = {}) {
    const pret = pretes.get(who.id);
    const couleurs = pret?.couleurs ?? { maillot: hex(kit?.maillot ?? '#888888') };
    if (arbitre) who = { id: ++arbitres };
    const inst = cloneSkinned(corps.scene);
    const mesh = new THREE.Group();
    mesh.rotation.y = Math.PI / 2;
    mesh.add(inst);
    const os = {};
    const local0 = {}; // position de repos de chaque os dans son parent
    const repos0 = {}; // rotation de repos de chaque os dans son parent
    inst.traverse((o) => {
      if (o.isBone) {
        os[o.name] = o;
        local0[o.name] = o.position.clone();
        repos0[o.name] = o.quaternion.clone();
      }
      if (o.isSkinnedMesh) {
        // L'arbitre a sa tenue peinte dans sa texture : rien à teinter.
        if (masque) o.material = habiller(o.material, masque, couleurs, pret?.texture ?? null);
        o.frustumCulled = false;
        o.castShadow = true;
      }
    });
    // Mains refermées sur le manche : la pose de main de Blender ne touche que les doigts. L'arbitre n'a pas de
    // crosse, et la main gauche du gardien est dans sa mitaine.
    if (prise && !arbitre) {
      for (const t of prise.tracks) {
        const [nom, prop] = t.name.split('.');
        if (gardien && nom.startsWith('Left')) continue;
        if (prop === 'quaternion' && /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(nom) && os[nom]) os[nom].quaternion.fromArray(t.values);
      }
    }
    // Doigts de base (prise ou main au repos), repris à chaque image avant un geste enregistré.
    const doigts = Object.keys(os).filter((n) => DOIGTS.test(n)).map((n) => [os[n], os[n].quaternion.clone()]);
    const piece = (scene, name) => {
      const o = scene.getObjectByName(name).clone(true);
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.traverse((m) => m.isMesh && (m.castShadow = true));
      return o;
    };
    const n = who.id ?? 0;
    const casque = piece(casques.scene, gardien ? 'Casque_Gardien' : arbitre ? 'Casque_Arbitre' : n % 3 === 2 ? 'Casque_Grille' : 'Casque');
    const teinter = (objet, m) =>
      objet.traverse((o) => {
        if (o.isMesh && !o.material.transparent) o.material = habiller(o.material, m, { maillot: couleurs.casque ?? couleurs.maillot });
      });
    if (masqueCasque) teinter(casque, masqueCasque);
    os.Prop_Tete.add(piece(tetes.scene, `Tete_${'ABCD'[n % 4]}`), casque);
    if (gardien) {
      // Jambières sur les tibias (la droite est le miroir de la gauche), mitaine à gauche, bouclier à droite.
      const [jamb, mit, bou, masqueMat] = materiel;
      const eq = { maillot: couleurs.maillot };
      for (const c of BRAS) {
        const j = piece(jamb.scene, 'Jambiere');
        j.traverse((o) => o.isMesh && (o.material = habiller(o.material, masqueMat, eq)));
        // La pièce est en repère du monde au repos (face vers +Z) : on la ramène dans le repère de l'os.
        const holder = new THREE.Group();
        holder.quaternion.copy(restModele[`${c}Leg`].q).invert();
        if (c === 'Right') j.scale.x = -1;
        holder.add(j);
        os[`${c}Leg`].add(holder);
      }
      const m = piece(mit.scene, 'Mitaine');
      const b = piece(bou.scene, 'Bouclier');
      for (const o of [m, b]) o.traverse((x) => x.isMesh && (x.material = habiller(x.material, masqueMat, eq)));
      os.Prop_MainGauche.add(m);
      os.Prop_MainDroite.add(b);
    }

    // Pose d'un os dans le repère de la figurine, connaissant celle de son parent.
    const W = {}; // nom → { q, p } de l'image en cours
    const cell = (name) => (W[name] ??= { q: new THREE.Quaternion(), p: new THREE.Vector3() });
    const put = (name, parent, q, p) => {
      const w = cell(name);
      w.q.copy(q);
      w.p.copy(p);
      _qi.copy(parent.q).invert();
      os[name].quaternion.copy(_qi).multiply(q);
      os[name].position.copy(p).sub(parent.p).applyQuaternion(_qi);
      return w;
    };
    // Os non piloté : il suit rigidement un ancêtre piloté (delta d appliqué à sa pose de repos).
    const rigid = (name, anc, ancRest) => {
      const w = cell(name);
      _q.copy(anc.q).multiply(_qi.copy(rest[ancRest].q).invert()); // rotation de l'ancêtre depuis le repos
      w.q.copy(_q).multiply(rest[name].q);
      w.p.copy(rest[name].p).sub(rest[ancRest].p).applyQuaternion(_q).add(anc.p);
      return w;
    };
    const ARM = { q: armQ, p: armP };
    const aim = (name, parent, from, to) => {
      _d.subVectors(to, from);
      const l = _d.length() || 1e-4;
      _q.setFromUnitVectors(D0[name], _d.divideScalar(l)).multiply(rest[name].q);
      return put(name, parent, _q.clone(), from);
    };
    // Comme aim, mais la face avant de l'os (jambière) reste tournée vers l'avant du joueur.
    const X0 = new THREE.Vector3(), Z0 = new THREE.Vector3(), X1 = new THREE.Vector3(), Z1 = new THREE.Vector3(), D1 = new THREE.Vector3();
    const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4();
    const aimFacing = (name, parent, from, to) => {
      const d0 = D0[name];
      D1.subVectors(to, from).normalize();
      X0.set(1, 0, 0).addScaledVector(d0, -d0.x).normalize();
      Z0.crossVectors(X0, d0);
      X1.set(1, 0, 0).addScaledVector(D1, -D1.x);
      if (X1.lengthSq() < 1e-6) X1.set(0, 1, 0);
      X1.normalize();
      Z1.crossVectors(X1, D1);
      M0.makeBasis(X0, d0, Z0).transpose();
      M1.makeBasis(X1, D1, Z1).multiply(M0);
      _q.setFromRotationMatrix(M1).multiply(rest[name].q);
      return put(name, parent, _q.clone(), from);
    };
    const tmpQ = new THREE.Quaternion();
    const tmpP = new THREE.Vector3();
    // Bras : le pli du coude reste dans le plan épaule-coude-main (l'os ne vrille pas sur lui-même), et la main
    // suit l'avant-bras. Résultat dans qBras, qAvant, qMain.
    const qBras = new THREE.Quaternion(), qAvant = new THREE.Quaternion(), qMain = new THREE.Quaternion();
    const bA = new THREE.Vector3(), bF = new THREE.Vector3(), bN = new THREE.Vector3(), bB = new THREE.Vector3();
    const bSh = new THREE.Vector3(), bEl = new THREE.Vector3(), bHa = new THREE.Vector3(), bS = new THREE.Vector3(), bT = new THREE.Vector3(), bPt = new THREE.Vector3();
    const versPli = (name, d, n, k, out) => {
      out.setFromUnitVectors(D0[name], d).multiply(rest[name].q);
      if (k <= 0) return out;
      const r = PLI[name];
      bB.crossVectors(d, n);
      M1.makeBasis(d, n, bB).multiply(r);
      _q.setFromRotationMatrix(M1).multiply(rest[name].q);
      return out.slerp(_q, k);
    };
    const bras = (c, sh, el, ha) => {
      bA.subVectors(el, sh).normalize();
      bF.subVectors(ha, el).normalize();
      bN.crossVectors(bA, bF);
      const pli = bN.length();
      const k = Math.min(1, pli / 0.25); // bras presque tendu : le plan du coude n'est plus défini, on revient au plus court
      if (pli > 1e-5) bN.divideScalar(pli);
      versPli(`${c}Arm`, bA, bN, k, qBras);
      versPli(`${c}ForeArm`, bF, bN, k, qAvant);
      qMain.copy(qAvant).multiply(_qi.copy(rest[`${c}ForeArm`].q).invert()).multiply(rest[`${c}Hand`].q);
    };
    // Coude replacé pour une main déplacée, du même côté qu'avant.
    const coude = (sh, el, ha, la, lf) => {
      bA.subVectors(ha, sh);
      let L = bA.length() || 1e-4;
      bA.divideScalar(L);
      if (L > (la + lf) * 0.995) {
        L = (la + lf) * 0.995;
        ha.copy(sh).addScaledVector(bA, L);
      }
      const a = (la * la - lf * lf + L * L) / (2 * L);
      const h = Math.sqrt(Math.max(0, la * la - a * a));
      bF.subVectors(el, sh);
      bF.addScaledVector(bA, -bF.dot(bA));
      if (bF.lengthSq() < 1e-8) bF.set(0, -1, 0).addScaledVector(bA, bA.y);
      bF.normalize();
      el.copy(sh).addScaledVector(bA, a).addScaledVector(bF, h);
    };

    /**
     * Cycles de patinage (avenant M2), couche de base sous les gestes : mélange les cycles de Blender selon `u.cycle` et
     * en tire, dans le repère de la figurine, le bassin, les jambes, les mains et la crosse (Y), plus la rotation locale
     * des os du haut du corps (Y.l). Ce n'est pas encore la pose : `drive` y replace les patins sur la piste et les
     * mains sur le manche, car le virage penche le corps et un tir tourne le bassin.
     */
    const pq = () => ({ q: new THREE.Quaternion(), p: new THREE.Vector3() });
    const Y = !cycles ? null : { l: Object.fromEntries(OS_CYCLE.map((n) => [n, new THREE.Quaternion()])), hanche: pq(), propP: new THREE.Vector3(), jambes: BRAS.map(() => ({ haut: pq(), bas: pq(), pied: pq() })), crosse: pq(), prises: BRAS.map(() => pq()), talon: 0 };
    const yq = new THREE.Quaternion(), yq2 = new THREE.Quaternion(), yp = new THREE.Vector3(), yp2 = new THREE.Vector3();
    const Ma2 = pq(), Pc = pq(), Cl = pq(), Br = pq(), Av = pq(), Ma = pq(), CR = pq(), Cc = pq();
    /** Enfant d'un os connu : q local et position de repos. */
    const suite = (par, nom, l, out, pos = local0[nom]) => {
      yp.copy(pos).applyQuaternion(par.q).add(par.p);
      out.q.copy(par.q).multiply(l);
      out.p.copy(yp);
      return out;
    };
    const melange = (nom, prop, c, tour, out, n) => {
      const lit = (clip, o) => {
        const tr = cycles[clip].os.get(nom)[prop];
        return lireTour(tr, tour, o, n);
      };
      const x = Math.abs(c.croise);
      const vers = (clip, k) => {
        if (k <= 0.001) return;
        if (n === 4) out.slerp(lit(clip, yq2), k);
        else out.lerp(lit(clip, yp2), k);
      };
      lit('Patinage_Cycle', out);
      vers('Sprint_Cycle', x > 0.999 || c.arr > 0.999 ? 0 : c.sprint);
      vers(c.croise > 0 ? 'Croise_Droite' : 'Croise_Gauche', x);
      vers('Patinage_Arriere_Cycle', c.arr);
      return out;
    };
    function cycle(u) {
      const c = u.cycle;
      // Image 0 des cycles : patin gauche au bout de sa poussée, soit un quart de tour de la foulée calculée.
      const f = u.phase / (2 * Math.PI) - 0.25;
      const tour = f - Math.floor(f);
      for (const n of OS_CYCLE) melange(n, 'q', c, tour, Y.l[n], 4);
      melange('Hips', 'p', c, tour, Y.hanche.p, 3).applyQuaternion(armQ).add(armP);
      Y.hanche.q.copy(armQ).multiply(Y.l.Hips);
      BRAS.forEach((b, i) => {
        const J = Y.jambes[i];
        suite(Y.hanche, `${b}UpLeg`, Y.l[`${b}UpLeg`], J.haut);
        suite(J.haut, `${b}Leg`, Y.l[`${b}Leg`], J.bas);
        suite(J.bas, `${b}Foot`, Y.l[`${b}Foot`], J.pied);
      });
      // Haut du corps du cycle, sans le virage : place de la crosse et des mains sur elle.
      Pc.q.copy(Y.hanche.q);
      Pc.p.copy(Y.hanche.p);
      for (const n of DOS) suite(Pc, n, Y.l[n], Pc);
      melange('Prop_MainGauche', 'p', c, tour, Y.propP, 3);
      BRAS.forEach((b, i) => {
        suite(Pc, `${b}Shoulder`, Y.l[`${b}Shoulder`], Cl);
        suite(Cl, `${b}Arm`, Y.l[`${b}Arm`], Br);
        suite(Br, `${b}ForeArm`, Y.l[`${b}ForeArm`], Av);
        suite(Av, `${b}Hand`, Y.l[`${b}Hand`], Ma);
        if (i === 0) {
          suite(Ma, 'Prop_MainGauche', Y.l.Prop_MainGauche, Y.crosse, Y.propP);
          Y.crosse.q.multiply(Q_CROSSE);
        }
        dans(Y.crosse, Ma, Y.prises[i]);
      });
    }
    /** b dans le repère de a. */
    const dans = (a, b, out) => {
      yq.copy(a.q).invert();
      out.p.copy(b.p).sub(a.p).applyQuaternion(yq);
      out.q.copy(yq).multiply(b.q);
      return out;
    };
    /** Os d'un cycle ramené, au plus court, sur la direction `d` ; `penche` : la rotation du corps déjà appliquée. */
    const redresse = (nom, qCycle, d, out) => {
      _d.copy(D0[nom]).applyQuaternion(yq.copy(rest[nom].q).invert()).applyQuaternion(qCycle);
      return out.setFromUnitVectors(_d, d).multiply(qCycle);
    };
    const hj = new THREE.Vector3(), gj = new THREE.Vector3(), cj = new THREE.Vector3(), dj = new THREE.Vector3(), qPenche = new THREE.Quaternion(), qPatin = new THREE.Quaternion(), qa1 = new THREE.Quaternion(), qa2 = new THREE.Quaternion(), qa3 = new THREE.Quaternion();
    const H = pq();
    /** Bassin : celui de la pose calculée glisse vers celui du cycle, penché avec le virage (dans tmpQ et tmpP). */
    function bassinCycle(u, w) {
      cycle(u);
      const c = u.cycle;
      qPenche.setFromAxisAngle(AXE_X, c.penche);
      H.p.copy(Y.hanche.p).applyQuaternion(qPenche);
      H.q.setFromAxisAngle(AXE_Z, -c.engage).premultiply(qPenche).multiply(Y.hanche.q);
      tmpQ.slerp(H.q, w);
      tmpP.lerp(H.p, w);
    }
    /** Jambe : patin du cycle posé sur la piste, genou du même côté que dans Blender, hanche là où est le bassin. */
    function jambeCycle(u, L, i, hips, w) {
      const b = BRAS[i];
      const J = Y.jambes[i];
      const c = u.cycle;
      hj.copy(local0[`${b}UpLeg`]).applyQuaternion(hips.q).add(hips.p).sub(L.hip).multiplyScalar(w).add(L.hip);
      cj.copy(J.pied.p);
      cj.z += 0.25 * Y.hanche.p.y * Math.sin(c.penche); // comme la pose calculée : les patins suivent un peu le corps
      cj.lerp(L.foot, 1 - w);
      gj.copy(J.bas.p).applyQuaternion(qPenche).lerp(L.kneeP, 1 - w);
      // Hors de portée : le patin se rapproche à plat, il ne quitte pas la piste.
      const max = 0.985 * (dims.thigh + dims.shin);
      const dy = hj.y - cj.y;
      const plat = Math.hypot(cj.x - hj.x, cj.z - hj.z);
      if (Math.hypot(plat, dy) > max && plat > 1e-4) {
        const f = Math.sqrt(Math.max(0, max * max - dy * dy)) / plat;
        cj.x = hj.x + (cj.x - hj.x) * f;
        cj.z = hj.z + (cj.z - hj.z) * f;
      }
      coude(hj, gj, cj, dims.thigh, dims.shin);
      const os2 = (nom, de, a, qCycle, parent) => {
        dj.subVectors(a, de).normalize();
        qa1.setFromUnitVectors(D0[nom], dj).multiply(rest[nom].q);
        redresse(nom, qa2.copy(qPenche).multiply(qCycle), dj, qa3);
        return put(nom, parent, qa1.slerp(qa3, w), de);
      };
      const cuisse = os2(`${b}UpLeg`, hj, gj, J.haut.q, hips);
      const tibia = os2(`${b}Leg`, gj, cj, J.bas.q, cuisse);
      qPatin.setFromEuler(_e.set(L.tilt ?? 0, L.yaw, 0, 'YXZ')).multiply(rest[`${b}Foot`].q);
      qa1.setFromAxisAngle(AXE_X, c.penche * 0.7).multiply(J.pied.q);
      put(`${b}Foot`, tibia, qPatin.slerp(qa1, w), cj);
    }
    /** Dos, cou et tête : rotations locales du cycle. Rend la place des clavicules dans `Pc`. */
    function dosCycle(hips, w) {
      Pc.q.copy(hips.q);
      Pc.p.copy(hips.p);
      for (const n of DOS) {
        os[n].quaternion.slerp(Y.l[n], w);
        suite(Pc, n, os[n].quaternion, Pc);
      }
      for (const n of ['Neck', 'Head', 'LeftShoulder', 'RightShoulder']) os[n].quaternion.slerp(Y.l[n], w);
    }
    /**
     * Crosse : de sa place calculée vers celle du cycle, puis inclinée pour que le talon garde sa hauteur sur la piste
     * quand le corps se penche. Les mains sont ensuite posées dessus (brasCycle).
     */
    function crosseCycle(st, w) {
      st.mesh.matrix.decompose(sp, sq, ss);
      Cc.p.copy(sp);
      Cc.q.copy(sq);
      CR.p.copy(Cc.p);
      CR.q.copy(Cc.q);
      if (w <= 0) return;
      // Le manche accompagne le bassin réel : sa place dans le repère du bassin du cycle est gardée.
      dans(Y.hanche, Y.crosse, Br);
      Av.p.copy(Br.p).applyQuaternion(W.Hips.q).add(W.Hips.p);
      Av.q.copy(W.Hips.q).multiply(Br.q);
      CR.p.lerp(Av.p, w);
      CR.q.slerp(Av.q, w);
      // Point le plus bas de la palette ramené sur la piste (deux passes suffisent), en pivotant autour de la main.
      for (let n = 0; n < 2 && st.model.lame; n++) {
        let bas = null;
        for (const pt of st.model.lame) {
          yp.copy(pt).multiply(ss).applyQuaternion(CR.q);
          if (!bas || yp.y < bas.y) bas = yp2.copy(yp);
        }
        const plat = Math.hypot(bas.x, bas.z) || 1e-4;
        const long = Math.hypot(plat, bas.y);
        const vy = Math.max(-0.999, Math.min(0.999, (0.012 - CR.p.y) / long));
        const h = Math.sqrt(1 - vy * vy) / plat;
        dj.copy(bas).divideScalar(long);
        yp.set(bas.x * h, vy, bas.z * h);
        CR.q.premultiply(yq2.copy(ID).slerp(yq.setFromUnitVectors(dj, yp), w));
      }
      st.mesh.matrix.compose(CR.p, CR.q, ss);
    }

    /** Pose les os d'après les articulations calculées par poseFigure (u = userData de la figurine). */
    function drive(u) {
      UPQ.copy(u.upper.quaternion);
      const an = u.anim && clips[u.anim.name] ? u.anim : null;
      const clip = an && clips[an.name];
      // Tous les os repartent de leur repos : ceux que ni la pose calculée ni le geste ne posent (dos, épaules, cou)
      // gardaient sinon la fin du dernier geste joué, et un geste en fondu s'y ajoutait image après image.
      for (const nom in os) {
        os[nom].quaternion.copy(repos0[nom]);
        os[nom].position.copy(local0[nom]);
      }
      for (const [b, q] of doigts) b.quaternion.copy(q);
      // Bassin : le milieu des hanches du modèle vient sur le bassin de la figurine.
      tmpQ.copy(UPQ).multiply(rest.Hips.q);
      tmpP.copy(rest.Hips.p).sub(hanches).applyQuaternion(UPQ).add(u.upper.position);
      const cw = cycles && u.cycle ? u.cycle.w : 0; // poids du cycle de patinage (avenant M2)
      const cb = cw > 0 ? cw * (1 - u.cycle.port) : 0; // celui de ses bras
      if (cw > 0) bassinCycle(u, cw);
      if (clip?.os.get('Hips')) {
        // Geste enregistré : le bassin prend son inclinaison ; pour un geste du corps entier (chute), sa hauteur aussi.
        // Le déplacement horizontal de l'animation est laissé de côté : c'est le match qui place le joueur.
        const h = clip.os.get('Hips');
        lire(h.q, an.t, cq, 4).premultiply(armQ);
        // Geste du haut du corps (tir, passe, vol) : le bassin garde l'inclinaison du virage en cours (avenant M1).
        if (!an.full && u.roll) cq.premultiply(inQ.setFromAxisAngle(AXE_X, u.roll * 1.12));
        tmpQ.slerp(cq, an.w);
        if (an.full && h.p) {
          lire(h.p, an.t, cp, 3);
          // Le déplacement horizontal n'est repris que si le geste le demande (`depl` : garde d'un poteau, passage,
          // extension, gel du palet) ; ailleurs c'est le match qui place le joueur.
          if (!an.depl) {
            cp.x = h.p.values[0];
            cp.z = h.p.values[2];
          }
          tmpP.lerp(cp.applyQuaternion(armQ).add(armP), an.w);
        }
      }
      const hips = put('Hips', ARM, tmpQ, tmpP);
      // Tête : elle suit le buste, plus le hochement de la figurine.
      const neck = rigid('Neck', hips, 'Hips');
      tmpQ.copy(UPQ).multiply(_q.setFromEuler(_e.set(0, 0, u.headPivot.rotation.z))).multiply(rest.Head.q);
      const hw = rigid('Head', hips, 'Hips');
      put('Head', neck, tmpQ, tmpP.copy(hw.p));
      if (cw > 0) {
        dosCycle(hips, cw);
        if (u.stick?.mesh) crosseCycle(u.stick, cb);
      }
      u.legs.forEach((L, i) => {
        if (cw > 0) return jambeCycle(u, L, i, hips, cw);
        const c = BRAS[i];
        const thigh = aim(`${c}UpLeg`, hips, L.hip, L.kneeP);
        const shin = (gardien ? aimFacing : aim)(`${c}Leg`, thigh, L.kneeP, L.foot);
        // Patin à plat sur la piste, tourné comme la foulée ; au sol (chute, genou) il suit le tibia.
        if (L.flat) tmpQ.setFromEuler(_e.set(L.tilt ?? 0, L.yaw, 0, 'YXZ')).multiply(rest[`${c}Foot`].q); // sur sa carre (avenant K)
        else tmpQ.copy(shin.q).multiply(_qi.copy(rest[`${c}Leg`].q).invert()).multiply(rest[`${c}Foot`].q);
        put(`${c}Foot`, shin, tmpQ, L.foot);
      });
      u.arms.forEach((A, i) => {
        const c = BRAS[i];
        let clav;
        const sh = bSh.copy(A.sh);
        bEl.copy(A.el);
        bHa.copy(A.ha);
        if (cw > 0) {
          // L'épaule est là où le dos du cycle la porte ; le coude suit, la main reste où la pose calculée la veut.
          clav = suite(Pc, `${c}Shoulder`, os[`${c}Shoulder`].quaternion, cell(`${c}Shoulder`));
          sh.copy(local0[`${c}Arm`]).applyQuaternion(clav.q).add(clav.p);
          bEl.add(sh).sub(A.sh);
          coude(sh, bEl, bHa, dims.arm, dims.fore);
        } else clav = rigid(`${c}Shoulder`, hips, 'Hips');
        bras(c, sh, bEl, bHa);
        // Main sur le manche : elle le serre (paume sur le manche, comme dans Blender), le poignet se décale
        // d'autant et le coude suit.
        const st = u.stick;
        const pr = PRISE[c];
        let serre = false;
        if (pr && !gardien && st?.mesh && st.mesh.visible !== false) {
          bS.subVectors(st.heel, st.top);
          const l = bS.length() || 1;
          bS.divideScalar(l);
          const t = Math.min(l, Math.max(0, bT.subVectors(A.ha, st.top).dot(bS)));
          bPt.copy(st.top).addScaledVector(bS, t);
          serre = bPt.distanceTo(A.ha) < 0.13; // la cible du poignet est déjà reculée de 8,5 cm vers l'épaule
          for (let k = 0; serre && k < 3; k++) {
            // La main tourne pour que le manche passe dans la paume ; le poignet ne se casse pas (60 degrés au plus).
            bT.copy(pr.axe).applyQuaternion(qMain);
            _q.setFromUnitVectors(bT, bS);
            const a = 2 * Math.acos(Math.min(1, Math.abs(_q.w)));
            if (a > 1.05) _q.slerp(ID, 1 - 1.05 / a);
            qMain.premultiply(_q);
            if (k === 2) break;
            bHa.copy(bPt).sub(bT.copy(pr.pt).applyQuaternion(qMain));
            coude(sh, bEl, bHa, dims.arm, dims.fore);
            tmpQ.copy(qMain);
            bras(c, sh, bEl, bHa);
          }
        }
        if (cb > 0) {
          // Vers les bras du cycle : la main garde sa prise sur le manche, là où il est maintenant ; le bras la rejoint.
          Ma.p.copy(bHa);
          Ma.q.copy(qMain);
          dans(Cc, Ma, Ma2);
          Ma2.p.lerp(Y.prises[i].p, cb);
          Ma2.q.slerp(Y.prises[i].q, cb);
          bHa.copy(Ma2.p).applyQuaternion(CR.q).add(CR.p);
          qMain.copy(CR.q).multiply(Ma2.q);
          suite(clav, `${c}Arm`, Y.l[`${c}Arm`], Br);
          suite(Br, `${c}ForeArm`, Y.l[`${c}ForeArm`], Av);
          if (i === 1 && u.cycle.arr > 0) {
            // En arrière, la main du bas a lâché le manche.
            suite(Av, `${c}Hand`, Y.l[`${c}Hand`], Ma);
            bHa.lerp(Ma.p, u.cycle.arr * cb);
            qMain.slerp(Ma.q, u.cycle.arr * cb);
          }
          bEl.lerp(Av.p, cb);
          coude(sh, bEl, bHa, dims.arm, dims.fore);
          qa1.copy(qMain);
          bras(c, sh, bEl, bHa);
          qMain.copy(qa1);
          qBras.slerp(redresse(`${c}Arm`, Br.q, dj.subVectors(bEl, sh).normalize(), qa2), cb);
          qAvant.slerp(redresse(`${c}ForeArm`, Av.q, dj.subVectors(bHa, bEl).normalize(), qa2), cb);
        }
        const arm = put(`${c}Arm`, clav, qBras, sh);
        const fore = put(`${c}ForeArm`, arm, qAvant, bEl);
        put(`${c}Hand`, fore, qMain, bHa);
      });
      if (clip) {
        // Les autres os glissent de la pose calculée vers le geste enregistré ; un geste du haut du corps
        // laisse les jambes patiner.
        for (const [nom, tr] of clip.os) {
          const b = os[nom];
          if (!b || nom === 'Hips' || (!an.full && JAMBES.test(nom))) continue;
          if (tr.q) b.quaternion.slerp(lire(tr.q, an.t, cq, 4), an.w);
          // La position vient du geste quand il la donne (l'attache de la main glisse le long du manche au banc).
          b.position.lerp(tr.p ? lire(tr.p, an.t, cp, 3) : local0[nom], an.w);
        }
        // La crosse suit la main du haut, comme dans Blender.
        const st = u.stick;
        if (st?.mesh && st.model?.place) {
          mesh.parent.updateWorldMatrix(true, false);
          // La crosse est rigide dans la main, comme dans Blender : main du haut (gauche) pour le patineur, au
          // sommet du manche ; main droite pour le gardien, avec le décalage relevé dans gardien.blend. Pendant
          // le fondu, elle glisse de sa place calculée vers cette place.
          const prop = gardien ? os.Prop_MainDroite : os.Prop_MainGauche;
          prop.updateWorldMatrix(true, false);
          cm.copy(mesh.parent.matrixWorld).invert().multiply(prop.matrixWorld).multiply(gardien ? G_CROSSE : P_CROSSE);
          cm.decompose(cp, cq, cs);
          st.mesh.matrix.decompose(sp, sq, ss);
          st.mesh.matrix.compose(sp.lerp(cp, an.w), sq.slerp(cq, an.w), ss.lerp(cs, an.w));
        }
      }
      if (u.look && (u.look.yaw || u.look.pitch || u.look.roll)) regarder(u.look);
      inertie(u, an);
    }
    /**
     * Transitions (avenant M1) : quand le geste change (d'un geste à un autre, ou entre un geste et la pose calculée),
     * l'écart entre la pose affichée à l'image précédente et la nouvelle pose est gardé, puis résorbé en douceur :
     * plus de coupe, et plus de détour par la pose calculée entre deux gestes. `u.saut` le demande aussi.
     */
    const I = { nom: null, t: 9, T: 0.2, pret: false, hanche: new THREE.Vector3(), hanche0: new THREE.Vector3(), cp: new THREE.Vector3(), cq: new THREE.Quaternion(), cp0: new THREE.Vector3(), cq0: new THREE.Quaternion(), crosse: false };
    const inOs = Object.keys(os).map((nom) => ({ b: os[nom], ecart: new THREE.Quaternion(), avant: new THREE.Quaternion() }));
    const inQ = new THREE.Quaternion(), inP = new THREE.Vector3(), inS = new THREE.Vector3(), ID = new THREE.Quaternion();
    const VIFS = /^(G_Mitaine|G_Bouclier|G_Extension|G_Papillon_Descente|Tir_|Passe|Vol_|Charge)/;
    function inertie(u, an) {
      if (u.inertie === false) return; // planche de contrôle (&inertie=0) : pour comparer avec et sans
      const nom = an ? an.name : null;
      const st = u.stick?.mesh ?? null;
      if (st) st.matrix.decompose(inP, inQ, inS);
      if (u.first || !I.pret) {
        I.t = 9;
      } else if (nom !== I.nom || u.saut) {
        for (const o of inOs) o.ecart.copy(o.avant).multiply(ID.copy(o.b.quaternion).invert());
        ID.identity();
        I.hanche.copy(I.hanche0).sub(os.Hips.position);
        I.crosse = !!st;
        if (st) {
          I.cp.copy(I.cp0).sub(inP);
          I.cq.copy(I.cq0).multiply(ID.copy(inQ).invert());
          ID.identity();
        }
        I.t = 0;
        // Un geste vif (arrêt, tir, passe) part plus vite qu'un retour au calme.
        I.T = nom && VIFS.test(nom) ? 0.1 : 0.22;
      }
      I.nom = nom;
      I.pret = true;
      u.saut = false;
      if (I.t < I.T) {
        I.t += u.dt ?? 0;
        const x = Math.min(1, I.t / I.T);
        const k = 1 - x * x * (3 - 2 * x);
        for (const o of inOs) o.b.quaternion.premultiply(inQ.copy(ID).slerp(o.ecart, k));
        os.Hips.position.addScaledVector(I.hanche, k);
        if (st && I.crosse) {
          st.matrix.decompose(inP, inQ, inS);
          inP.addScaledVector(I.cp, k);
          inQ.premultiply(I.cq0.copy(ID).slerp(I.cq, k));
          st.matrix.compose(inP, inQ, inS);
        }
      }
      for (const o of inOs) o.avant.copy(o.b.quaternion);
      I.hanche0.copy(os.Hips.position);
      if (st) st.matrix.decompose(I.cp0, I.cq0, inS);
    }
    /**
     * Regard : tourne le cou (40 %) puis la tête (60 %) de `yaw` (de côté, vers la gauche du joueur si positif dans
     * le repère du jeu) et `pitch` (vers le haut), dans le repère de la figurine (face vers +x), par-dessus la pose.
     */
    const lq = new THREE.Quaternion(), lp = new THREE.Quaternion(), lr = new THREE.Quaternion(), lf = new THREE.Quaternion();
    const AXE_Y = new THREE.Vector3(0, 1, 0), AXE_Z = new THREE.Vector3(0, 0, 1), AXE_X = new THREE.Vector3(1, 0, 0);
    function regarder(look) {
      mesh.parent.updateWorldMatrix(true, false);
      mesh.parent.getWorldQuaternion(lf);
      for (const [nom, part] of [['Neck', 0.4], ['Head', 0.6]]) {
        const b = os[nom];
        if (!b) continue;
        // Rotation voulue dans le repère de la figurine, ramenée dans celui du parent de l'os.
        lr.setFromAxisAngle(AXE_Y, -look.yaw * part).multiply(lq.setFromAxisAngle(AXE_Z, look.pitch * part));
        if (look.roll) lr.premultiply(lp.setFromAxisAngle(AXE_X, look.roll * part)); // tête d'aplomb quand le corps se couche
        lr.premultiply(lf).multiply(lq.copy(lf).invert()); // dans le monde
        b.parent.updateWorldMatrix(true, false);
        b.parent.getWorldQuaternion(lp);
        b.quaternion.premultiply(lq.copy(lp).invert().multiply(lr).multiply(lp));
      }
    }
    const cq = new THREE.Quaternion();
    const cs = new THREE.Vector3();
    const sp = new THREE.Vector3();
    const sq = new THREE.Quaternion();
    const ss = new THREE.Vector3();
    const cp = new THREE.Vector3();
    const cd = new THREE.Vector3();
    const cm = new THREE.Matrix4();

    // Le numéro et le nom sont dans la texture de la tenue : la figurine n'a pas à poser les siens.
    return { mesh, bones: [], dims, drive, numeros: true, cycles: !!cycles, equipe: gardien, backX: 0, chestX: 0, numY: 0 };
  }

  return { instantiate, prepare, dims, clips: Object.fromEntries(Object.entries(clips).map(([k, v]) => [k, v.duration])) };
}

/**
 * Crosse de Blender (objet rigide), avec le même contrat que loadStickModel : place(mesh, haut, talon, longueur).
 * Dans le fichier, l'origine est au sommet du manche, qui descend le long de −Y.
 */
export async function loadStick(gardien = false) {
  const { stickRig } = await import('./model.js');
  const g = await glb(gardien ? 'gardien/crosse-gardien.glb' : 'materiel/crosse.glb');
  const src = g.scene.getObjectByName(gardien ? 'Crosse_Gardien' : 'Crosse_Droitier');
  // Talon : le point le plus bas de l'axe du manche ; pointe : le sommet le plus éloigné de cet axe.
  let bas = 0;
  let loin = 0;
  const tip = new THREE.Vector3();
  const v = new THREE.Vector3();
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  src.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      const d = Math.hypot(v.x, v.z);
      if (d < 0.03) bas = Math.min(bas, v.y);
      if (d > loin) {
        loin = d;
        tip.copy(v);
      }
    }
  });
  const rig = stickRig(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, bas, 0), tip, 1, false);
  // Points extrêmes de la palette (le plus loin dans chaque direction) : de quoi trouver vite celui qui touche la piste.
  const lame = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    let best = -Infinity;
    const pt = new THREE.Vector3();
    src.traverse((o) => {
      if (!o.isMesh || (!x && !y && !z)) return;
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (v.y > bas + 0.15) continue;
        const s = v.x * x + v.y * y + v.z * z;
        if (s > best) {
          best = s;
          pt.copy(v);
        }
      }
    });
    if (best > -Infinity) lame.push(pt);
  }
  function instantiate() {
    const mesh = new THREE.Group();
    const o = src.clone(true);
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    o.scale.set(1, 1, 1);
    o.traverse((m) => m.isMesh && ((m.castShadow = true), (m.frustumCulled = false)));
    mesh.add(o);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
  return { instantiate, place: rig.place, lame };
}

/** Décor de Blender : la salle, la cage et le palet. Chaque pièce manquante vaut null (l'ancien décor la remplace). */
export async function loadDecor() {
  const piece = (path) => glb(path).then((g) => g.scene, (err) => (console.warn(`${path} indisponible :`, err.message), null));
  const [cage, palet, pub] = await Promise.all([piece('materiel/cage.glb'), piece('materiel/palet.glb'), loadPublic()]);
  return { cage, palet, public: pub };
}

/**
 * Salle du match, chargée à la demande et une seule fois : `salle` (gymnase Denis Morin, toutes les rencontres)
 * ou `salle-finale` (finale de la saison, ou choisie au menu du match amical). Elle n'est demandée qu'au début du
 * match, pour qu'un match de finale ne télécharge pas aussi le gymnase. Sans la salle de la finale, on retombe sur
 * le gymnase ; sans aucune, la salle dessinée par le jeu.
 */
const salles = {};
export async function loadSalle(nom = 'salle') {
  salles[nom] ??= glb(`salle/${nom}.glb`).then((g) => Object.assign(g.scene, { name: nom }));
  try {
    return await salles[nom];
  } catch (err) {
    console.warn(`salle/${nom}.glb indisponible :`, err.message);
    delete salles[nom];
    return nom === 'salle' ? null : loadSalle('salle');
  }
}

/** Public de Blender : quatre spectateurs sur un même squelette, leur masque de couleurs, le drapeau du kop. */
async function loadPublic() {
  try {
    const [g, masque, drapeau] = await Promise.all([glb('public/public.glb'), texture('public/textures/public_masque.png', false), glb('public/drapeau.glb').catch(() => null)]);
    return { gltf: g, masque, drapeau, clone: cloneSkinned, drapeauDe: (club) => texture(`public/drapeaux/${clubDe(club)}.png`, true).catch(() => null) };
  } catch (err) {
    console.warn('Public de Blender indisponible :', err.message);
    return null;
  }
}
