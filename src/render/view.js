// Affichage 3D d'un match : ne fait que lire l'état de la logique, sans jamais le modifier.
import * as THREE from 'three';
import { buildArena } from './arena.js';
import { Filets } from './filet.js';
import { makeFigure, poseFigure } from './figures.js';
import { HW, HL, DT } from '../sim/geometry.js';
import { offRinkPos, periodLabel } from '../sim/state.js';
import { GOAL_X, boardInfo } from '../sim/geometry.js';
import { ENGAGEMENT } from '../sim/rules.js';
import { Crowd } from './crowd.js';
import { Effets } from './effets.js';
import { Lumiere } from './lumiere.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Garde des poteaux (livraison Blender du 16 novembre 2026) : origine du gardien dans le repère de la cage.
const POTEAU_X = 0.09; // de côté, vers le poteau gardé
const POTEAU_Z = 0.102; // derrière la ligne de but
const REGARD_COTE = (70 * Math.PI) / 180;
const REGARD_HAUT = (40 * Math.PI) / 180;
const RING = ['#ffe14d', '#4de1ff', '#7dff7a', '#ff8ad0']; // un repère par joueur (en ligne : par place)
const REF_KIT = { maillot: '#ffffff', epaules: '#ffffff', numero: '#000000', casque: '#111111', pantalon: '#111111' };
const lerp = (a, b, t) => a + (b - a) * t;
const SHOT_T = 0.7;
const PASS_T = 0.24;
const POKE_T = 0.3;
const FOUL_T = 0.6;
// Réaction de la victime selon la faute, et sa durée. Sans entrée ici (charge incorrecte), la chute ordinaire suffit.
const REACT = { TRE: ['fauche', 1.0], ACC: ['retenu', 0.65], CIN: ['cingle', 0.85], DOS: ['ventre', 1.2], CBA: ['balustrade', 1.1], OBS: ['vacille', 0.7] };
const SIGNAL_T = 2.4;
const newGest = () => ({ shot: 0, pass: 0, poke: 0, px: 0, py: 0, foul: null, react: null, st0: 0, fall: null, rise: 0, armed: false, frappe: false });
// Gestes enregistrés dans Blender, par situation du match.
const CHUTES = { fauche: 'Chute_Avant', ventre: 'Chute_Ventre', balustrade: 'Chute_Balustrade' };
const REACTIONS = { vacille: 'Vacille', retenu: 'Retenu', cingle: 'Cingle' };
const GESTES_FAUTIFS = { ACC: 'Accrocher', CIN: 'Cinglage', TRE: 'Faire_Trebucher' };
// Gestes officiels des arbitres (anim-arbitre.glb), par code de signal.
const GESTES_ARBITRE = { OBS: 'A_Obstruction', CBA: 'A_Balustrade', INC: 'A_Charge', DOS: 'A_Dos', ACC: 'A_Accrocher', TRE: 'A_Trebucher', CIN: 'A_Cinglage', TP: 'A_Tir_Penalite', BUT: 'A_But', ANNULATION: 'A_Annulation', TEMPS_MORT: 'A_Temps_Mort' };
// Gardien : fin de l'arrêt tenu dans G_Mitaine_Haut et G_Bouclier_Haut (image 9) ; les G_Retour_* partent de là (s).
const ARRET_TENU = 0.3;
// Engagement (avenant N) : distance de l'arbitre au point pendant qu'il vérifie (1 m du rond peint), puis quand il lance (portée du
// bras) ; instant de A_Engagement où la main s'ouvre.
const RETRAIT = 1.3;
const BRAS = 0.68;
const LACHER_T = 0.9;
/** Un pas d'au plus `max` mètres de r vers (x, y). */
function vers(r, x, y, max) {
  const d = Math.hypot(x - r.x, y - r.y);
  const k = d > max ? max / d : 1;
  return { x: r.x + (x - r.x) * k, y: r.y + (y - r.y) * k };
}
const RISE_T = 0.55; // le joueur se relève plus vite que dans l'animation : le match ne l'immobilise pas plus longtemps
const fondu = (t, d, entree = 0.06, sortie = 0.12) => Math.max(0, Math.min(1, t / entree, (d - t) / sortie));

/** Réglages de qualité : finesse de l'image, ombres, part du public affichée et animée. */
export const QUALITY = {
  // env : reflets de la salle (avenant L1) ; effets : traînée, gerbe, flashs.
  // hdr : chaîne d'image et ambiance de la salle (avenant O1) ; halo : finesse du halo (0 : aucun) ;
  // projos : quatre projecteurs, chacun avec ses ombres ; reflets : taille du reflet de la piste, en part de l'écran ;
  // contact : occlusion ambiante (avenant O2) ; faisceaux : taille de leur image, en part de l'écran ; flou : profondeur
  // de champ et traînée du mouvement aux ralentis (avenant O3).
  ultra: { ratio: 2, shadow: 2048, crowd: 1, animated: true, env: 1, effets: true, hdr: true, halo: 1, projos: true, reflets: 0.3, refletPublic: true, contact: true, faisceaux: 1 / 3, flou: true },
  haute: { ratio: 2, shadow: 2048, crowd: 1, animated: true, env: 1, effets: true, hdr: true, halo: 0.5, reflets: 0.2, faisceaux: 0.25 },
  moyenne: { ratio: 1.5, shadow: 1024, crowd: 0.5, animated: true, env: 1, effets: true, hdr: true },
  basse: { ratio: 1, shadow: 0, crowd: 0.35, animated: false, env: 0, effets: false },
};
export const QUALITY_ORDER = ['ultra', 'haute', 'moyenne', 'basse'];

// Ralenti du but : durée d'action gardée en mémoire, vitesse de relecture.
const REPLAY_T = 3;
const REPLAY_SPEED = 0.5;
/** Ce que l'affichage lit d'un joueur : de quoi le redessiner plus tard sans toucher au match. */
const P_FIELDS = ['id', 'team', 'goalie', 'status', 'x', 'y', 'face', 'vx', 'vy', 'stun', 'charge', 'down', 'turn', 'skid', 'back', 'checkT', 'kneeling', 'dodgeT', 'ddx', 'ddy', 'slot', 'pull', 'breath'];

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

export class MatchView {
  /** kits : [tenue de l'équipe 0, tenue de l'équipe 1] ; model, refModel : modèles 3D des patineurs et des arbitres (facultatifs) */
  constructor(canvas, state, kits, model = null, refModel = null, goalieModel = null, stickModel = null, goalieStickModel = null, padModel = null, decor = null) {
    this.state = state;
    this.padModel = padModel;
    this.stickModel = stickModel;
    this.goalieStickModel = goalieStickModel;
    this.model = model;
    this.goalieModel = goalieModel;
    this.refModel = refModel;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    // Fond sombre de salle : plus de vide clair derrière les murs (avenant L1).
    this.scene.background = new THREE.Color(0x2b2e35);
    this.scene.fog = new THREE.Fog(0x2b2e35, 70, 140);
    // Reflets de la salle sur casques, crosses, cage et balustrade.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.camMode = 'proche'; // 'large' : la caméra d'avant l'avenant L1
    this.shake = 0;
    this.lead = { x: 0, y: 0, px: null, py: null };
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 4, 140);
    // Nom du porteur en bas de l'écran (etiqueter).
    this.kits = kits;
    this.noms = true;
    this.nomDe = -1;
    this.nomVu = -2;
    this.moi = null; // patineur dirigé depuis cet écran (posé par render)
    this.calqueNoms = typeof document !== 'undefined' ? document.getElementById('noms') : null;
    this.camX = 0;
    this.lookX = 0;
    this.lookZ = 0;
    this.zoom = 0;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x59606b, 0.75);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff6e8, 1.55);
    sun.position.set(-8, 30, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -30;
    sc.right = 30;
    sc.top = 18;
    sc.bottom = -18;
    sc.near = 5;
    sc.far = 60;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3; // ombres adoucies
    this.scene.add(sun);
    this.sun = sun;
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.35);
    fill.position.set(10, 16, -20);
    this.scene.add(fill);
    this.fill = fill;

    const home = state.cfg.teams[0];
    // Nom écrit sur la balustrade : la salle du club qui reçoit, ou celui de la salle de la finale.
    this.arena = buildArena(this.scene, { salle: decor?.nom ?? home.salle, decor });
    // La piste ne prend qu'un peu des reflets : un léger brillant, sans la délaver (avenant L1). Avec sa propre
    // carte, son intensité ne suit pas celle de la scène (posée dans setQuality).
    this.pisteMats = [];
    this.scene.traverse((o) => {
      const m = o.isMesh ? o.material : null;
      if (m && m.name === 'M_Piste') this.pisteMats.push(m);
    });
    this.filets = new Filets(this.arena.cages ?? []); // filets qui bougent quand le palet les frappe
    this.salle = !!decor?.salle;
    this.benchT = [0, 0]; // temps pendant lequel chaque banc fête un but
    const avant = this.scene.children.length;
    this.crowd = new Crowd(this.scene, kits[0].maillot, kits[1].maillot, decor?.public ?? null, decor?.flag ?? null);
    const tribunes = this.scene.children.slice(avant);
    this.effets = new Effets(this.scene, this.crowd.people);
    this.lumiere = new Lumiere(this, tribunes);
    this.time = 0;
    this.quality = 'haute';
    // Ralenti : les derniers instants du jeu, pas à pas, et la relecture en cours.
    this.tape = [];
    this.replay = null;
    this.tapeT = REPLAY_T; // secondes gardées en mémoire (le mode Arbitre en garde davantage)
    this.review = null; // révision vidéo du mode Arbitre
    this.marks = null; // joueurs entourés (mode Arbitre) : Map(id → couleur)
    this.shown = state.players; // joueurs tels qu'ils sont dessinés (pour désigner un joueur d'un clic)
    // Animations enregistrées des réactions (facultatives) : { fauche: données, ... }.
    this.clips = {};

    this.figs = state.players.map((p) => {
      const f = makeFigure(kits[p.team], { id: p.id, nom: p.name, num: p.num, goalie: p.goalie, model: p.goalie ? this.goalieModel : this.model, stickModel: p.goalie ? this.goalieStickModel : this.stickModel, padModel: this.padModel });
      f.scale.setScalar(1.15);
      this.scene.add(f);
      return f;
    });
    this.prev = state.players.map((p) => ({ x: p.x, y: p.y, face: p.face }));
    // Gestes en cours, déclenchés par les événements de la logique : tir, passe, harponnage.
    this.gest = state.players.map(newGest);


    // Deux arbitres, en diagonale : un le long de chaque balustrade, décalés de part et d'autre du jeu.
    this.referees = [
      { y: -HW + 1.2, lead: 6 },
      { y: HW - 1.0, lead: -8 },
    ].map((r) => {
      const fig = makeFigure(REF_KIT, { referee: true, model: this.refModel });
      fig.scale.setScalar(1.15);
      this.scene.add(fig);
      // todo : gestes officiels à faire, dans l'ordre ({ code, T, t, bx, by, table }).
      return { fig, pos: { x: r.lead, y: r.y, face: Math.PI / 2, vx: 0, vy: 0 }, lead: r.lead, home: r.y, todo: [] };
    });

    this.puck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.4, emissive: 0x7a1c00, emissiveIntensity: 0.5 }));
    if (decor?.palet) {
      // Palet de Blender, grossi comme l'ancien pour rester lisible depuis la caméra du match.
      this.puck = decor.palet.clone(true);
      this.puck.scale.setScalar(2.4);
      this.puck.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0x7a1c00);
        o.material.emissiveIntensity = 0.5;
      });
    }
    this.puck.castShadow = true;
    this.scene.add(this.puck);
    this.prevPuck = { x: 0, y: 0, z: 0 };

    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.lumiere?.taille();
    this.camera.aspect = w / h;
    // Sur un écran étroit, on élargit le champ pour garder la largeur de piste visible.
    this.camera.fov = w / h < 1.4 ? 44 : 34;
    this.camera.updateProjectionMatrix();
  }

  /** À appeler juste avant chaque pas de logique, pour interpoler entre deux pas. */
  /** Posture du gardien selon le danger : 0 détendu, 1 position de base (adversaire avec le palet dans sa
   * moitié), 2 position basse (palet à moins de 8 m de la cage). */
  stance(g, k = this.state.puck, phase = this.state.phase) {
    const s = { players: this.state.players };
    if (phase !== 'play') return 0;
    const mine = k.x * Math.sign(g.x) > 0;
    const c = k.carrier >= 0 ? s.players[k.carrier] : null;
    const threat = c ? c.team !== g.team : k.lastTeam !== g.team;
    if (!mine || !threat) return 0;
    return Math.hypot(k.x - g.x, k.y - g.y) < 8 ? 2 : 1;
  }

  capture() {
    const s = this.state;
    s.players.forEach((p, i) => {
      const q = this.prev[i];
      q.x = p.x;
      q.y = p.y;
      q.face = p.face;
    });
    this.prevPuck.x = s.puck.x;
    this.prevPuck.y = s.puck.y;
    this.prevPuck.z = s.puck.z;
  }

  /** Donne les animations enregistrées des réactions : { nom de la réaction: données du fichier }. */
  setClips(clips) {
    this.clips = clips ?? {};
  }

  /** Applique un réglage de qualité ('haute', 'moyenne', 'basse'). */
  setQuality(name) {
    const q = QUALITY[name] ?? QUALITY.haute;
    this.quality = QUALITY[name] ? name : 'haute';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    this.sun.castShadow = q.shadow > 0;
    if (q.shadow > 0 && this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.crowd.setLevel(q.crowd, q.animated);
    // Reflets : la lumière d'ambiance baisse d'autant, pour garder la même clarté d'ensemble.
    this.scene.environment = q.env ? this.envMap : null;
    this.scene.environmentIntensity = 0.45;
    this.hemi.intensity = q.env ? 0.6 : 0.75;
    for (const m of this.pisteMats) {
      m.envMap = q.env ? this.envMap : null;
      m.envMapIntensity = 0.12;
      m.needsUpdate = true;
    }
    this.effets.setEnabled(q.effets);
    this.lumiere.regler(q); // en dernier : l'ambiance de la salle remplace les lumières posées plus haut
    if (!this.entree) this.camera.near = 4; // la qualité a pu couper l'entrée des équipes
    this.resize();
  }

  /** Garde en mémoire le pas qui vient d'être joué (à appeler après chaque pas de logique). */
  record(events) {
    const s = this.state;
    if (this.replay) return;
    this.tape.push({
      players: s.players.map((p) => {
        const o = {};
        for (const f of P_FIELDS) o[f] = p[f];
        o.save = p.save ? { ...p.save } : null;
        return o;
      }),
      puck: { x: s.puck.x, y: s.puck.y, z: s.puck.z, carrier: s.puck.carrier, lastTeam: s.puck.lastTeam },
      tick: s.tick,
      events: events.filter((e) => ['shot', 'michigan', 'fake', 'pass', 'poke', 'foul', 'hit'].includes(e.type)),
    });
    const max = Math.round(this.tapeT / DT);
    if (this.tape.length > max) this.tape.splice(0, this.tape.length - max);
  }

  /** Lance le ralenti du but qui vient d'être marqué. side : +1 ou -1, côté de la cage. */
  startReplay(side) {
    if (this.tape.length < 30) return false;
    // Les trois dernières secondes ; la bande elle-même reste disponible pour la révision du mode Arbitre.
    this.replay = { frames: this.tape.slice(-Math.round(REPLAY_T / DT)), i: 0, f: 0, side, gest: this.state.players.map(newGest) };
    if (this.tapeT <= REPLAY_T) this.tape = [];
    this.lumiere.spectacle.attendre();
    return true;
  }

  endReplay() {
    this.replay = null;
  }

  get replaying() {
    return !!this.replay;
  }

  // ---------------------------------------------------------------- révision vidéo (mode Arbitre)

  /** Extrait de la bande : `seconds` secondes au plus, qui contiennent le pas `tick` et vont jusqu'à maintenant si possible. */
  clip(tick, seconds = 8, lead = 2.5) {
    const n = Math.round(seconds / DT);
    const t = this.tape;
    if (!t.length) return [];
    let at = t.findIndex((f) => f.tick >= tick);
    if (at < 0) at = t.length - 1;
    // L'extrait commence un peu avant l'action et va jusqu'à l'arrêt de l'image quand il tient dans la durée.
    const from = Math.max(0, Math.min(Math.max(at - Math.round(lead / DT), t.length - n), at - Math.round(1 / DT)));
    return t.slice(from, from + n);
  }

  /** Ouvre la révision d'un extrait. focus : [id, id] joueurs que la vue rapprochée suit. */
  startReview(frames, focus = []) {
    if (frames.length < 3) return false;
    this.review = { frames, i: 0, f: 0, speed: 0.5, paused: false, cam: 'large', focus, gest: this.state.players.map(newGest), camX: null };
    return true;
  }

  endReview() {
    this.review = null;
    this.camera.clearViewOffset();
  }

  /** Va à l'image i de la révision ; les gestes en cours à ce moment-là sont recalculés. */
  reviewSeek(i) {
    const r = this.review;
    if (!r) return;
    r.i = Math.max(0, Math.min(r.frames.length - 2, i));
    r.f = 0;
    r.gest = this.state.players.map(newGest);
    for (let j = Math.max(0, r.i - 150); j <= r.i; j++) {
      for (const e of r.frames[j].events) this.gesture(r.gest, e, r.frames[j].players);
      if (j < r.i) {
        for (const ge of r.gest) {
          ge.shot = Math.max(0, ge.shot - DT);
          ge.pass = Math.max(0, ge.pass - DT);
          ge.poke = Math.max(0, ge.poke - DT);
          if (ge.foul && (ge.foul.t -= DT) <= 0) ge.foul = null;
          if (ge.react && (ge.react.t -= DT) <= 0) ge.react = null;
        }
      }
    }
  }

  renderReview(dt) {
    const r = this.review;
    const s = this.state;
    const d = r.paused ? 0 : dt * r.speed;
    r.f += d / DT;
    while (r.f >= 1 && r.i < r.frames.length - 2) {
      r.f -= 1;
      r.i++;
      for (const e of r.frames[r.i].events) this.gesture(r.gest, e, r.frames[r.i].players);
    }
    // En bout d'extrait, l'image reste sur la dernière : c'est au joueur de relancer.
    if (r.i >= r.frames.length - 2 && r.f >= 1) r.f = 1;
    const a = r.frames[r.i];
    const b = r.frames[r.i + 1];
    const alpha = Math.min(1, r.f);
    const px = lerp(a.puck.x, b.puck.x, alpha);
    const py = lerp(a.puck.y, b.puck.y, alpha);
    const src = { teams: s.teams, players: b.players, phase: 'play' };
    this.shown = b.players;
    this.drawPlayers(src, b.players, a.players, b.puck, px, py, alpha, d, r.gest, this.marks ?? new Map());
    this.puck.position.set(px, 0.02 + lerp(a.puck.z, b.puck.z, alpha), py);
    this.filets.update(px, py, this.puck.position.y, d);
    for (const ref of this.referees) poseFigure(ref.fig, { ...ref.pos, vx: 0, dt: d, armUp: false });
    // Point suivi : le milieu des deux joueurs concernés, sinon le palet.
    const who = r.focus.map((id) => b.players[id]).filter((p) => p && p.status === 'rink');
    const fx = who.length ? who.reduce((t, p) => t + p.x, 0) / who.length : px;
    const fy = who.length ? who.reduce((t, p) => t + p.y, 0) / who.length : py;
    const cx = Math.max(-17, Math.min(17, fx * 0.8));
    r.camX = r.camX == null ? cx : r.camX + (cx - r.camX) * Math.min(1, dt * 3.2);
    const c = this.camera;
    if (r.cam === 'oppose') {
      c.position.set(r.camX, 9.5, -(HW + 9));
      c.lookAt(r.camX + (fx - r.camX) * 0.6, 0.6, fy * 0.3 - 0.4);
    } else if (r.cam === 'but') {
      const side = fx >= 0 ? 1 : -1;
      c.position.set(side * (GOAL_X + 7.5), 6.5, fy * 0.3);
      c.lookAt(fx * 0.7 + side * 2, 0.8, fy * 0.8);
    } else if (r.cam === 'proche') {
      c.position.set(fx + (r.camX - fx) * 0.25, 4.6, fy + 11);
      c.lookAt(fx, 1.0, fy);
    } else {
      c.position.set(r.camX, 13.2, HW + 15.5);
      c.lookAt(r.camX + Math.max(-4, Math.min(4, (fx - r.camX) * 0.6)), 0.6, fy * 0.3 + 0.4);
    }
    // Le panneau de décision occupe la droite de l'écran : l'image est décalée pour que l'action reste visible.
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    if (w > 900) c.setViewOffset(w, h, Math.min(210, w * 0.16), 0, w, h);
    this.lumiere.spectacle.update(d, { jeu: true });
    c.updateMatrixWorld();
    this.etiqueter();
    this.lumiere.dessiner(c);
  }

  /** Joueur de piste dessiné le plus près du point cliqué (à moins de 70 pixels), ou -1. */
  pick(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3();
    let best = -1;
    let bd = 70;
    for (const p of this.shown) {
      if (p.status !== 'rink') continue;
      v.set(p.x, 1.0, p.y).project(this.camera);
      const d = Math.hypot(rect.left + ((v.x + 1) / 2) * rect.width - clientX, rect.top + ((1 - v.y) / 2) * rect.height - clientY);
      if (d < bd) {
        bd = d;
        best = p.id;
      }
    }
    return best;
  }

  /** Réagit aux événements de la logique (gestes de crosse, zoom sur but). */
  onEvent(e) {
    this.crowd.onEvent(e);
    if (e.type === 'goal') this.benchT[e.team] = 3.2;
    this.gesture(this.gest, e, this.state.players);
    this.refSignal(e);
    if (e.type === 'goal') this.zoom = 1;
    this.effets.onEvent(e);
    this.lumiere.spectacle.onEvent(e);
    if (e.type === 'shot' && e.speed > 22) this.shake = Math.max(this.shake, 0.12);
    if (e.type === 'hit' && e.force > 5) this.shake = Math.max(this.shake, Math.min(0.3, e.force * 0.03));
  }

  /** Déclenche le geste ou la réaction qu'un événement de la logique appelle (en direct comme au ralenti). */
  gesture(gest, e, players) {
    if (e.type === 'goal' && e.scorer && !e.csc) {
      const who = this.state.players.find((q) => q.team === e.team && q.num === e.scorer.num);
      if (who) gest[who.id].celeb = { name: who.id % 2 ? 'But_Poing' : 'But_Bras_Leves', t: 0 };
    }
    if (e.type === 'whistle' && e.reason === 'freeze' && e.call?.team != null) {
      const g = players.find((q) => q.goalie && q.team === e.call.team && q.status === 'rink');
      if (g) gest[g.id].gel = { t: 0 };
    }
    if (e.type === 'shot' || e.type === 'michigan') {
      gest[e.by].shot = SHOT_T;
      gest[e.by].tir = false;
    }
    else if (e.type === 'fake') gest[e.by].pass = PASS_T;
    else if (e.type === 'pass' && e.from != null) gest[e.from].pass = PASS_T;
    else if (e.type === 'poke') Object.assign(gest[e.by], { poke: POKE_T, px: e.x, py: e.y });
    else if (e.type === 'foul') {
      const v = e.victim >= 0 ? players[e.victim] : null;
      const by = players[e.by];
      if (!v) return;
      // Faute de crosse : le geste propre à la faute remplace le coup de crosse ordinaire.
      if (['ACC', 'CIN', 'TRE'].includes(e.code)) Object.assign(gest[e.by], { poke: 0, foul: { code: e.code, t: FOUL_T, on: v.id } });
      const r = REACT[e.code];
      // Avec une animation enregistrée, la réaction dure le temps de l'animation (entre 0,8 et 1,5 s).
      const T = r && this.clips[r[0]] ? Math.max(0.8, Math.min(1.5, this.clips[r[0]].duree)) : r?.[1];
      if (r) gest[v.id].react = { kind: r[0], t: T, T, side: this.sideOf(v, e.code === 'CBA' ? null : by) };
    } else if (e.type === 'hit' && e.force > 4.5 && e.a != null) {
      // Contact appuyé mais régulier : celui qui reste debout vacille.
      for (const [id, other] of [[e.a, e.b], [e.b, e.a]]) {
        const p = players[id];
        if (p.goalie || p.stun > 0 || gest[id].react) continue;
        gest[id].react = { kind: 'vacille', t: 0.7, T: 0.7, side: this.sideOf(p, players[other]) };
      }
    }
  }

  /**
   * Gestes enregistrés du gardien (animations de Blender du 16 novembre 2026). Un geste particulier s'il y en a un
   * (`goalieGeste`), sinon la pose de base et les pas de côté tant qu'il garde sa cage ; loin de la cage ou lancé,
   * il patine avec la pose calculée.
   */
  goalieAnim(p, ge, dt, puck, face, phase) {
    const D = this.goalieModel?.clips;
    if (!D || p.status !== 'rink' || p.pull) return null; // gardien qui rejoint son banc : pas de geste d'arrêt
    const a = this.goalieGeste(D, p, ge, dt, puck, phase);
    if (a) {
      // Après un geste, la pose de base revient d'un coup à plein poids : c'est le fondu de geste à geste de
      // `drive` (avenant M1) qui fait le passage, sans détour par la pose calculée.
      ge.gb = 1;
      ge.step = null;
      return a;
    }
    if (!D.G_Base || phase === 'final' || p.stun > 0) return null;
    const s = Math.sign(p.x) || 1;
    if (Math.hypot(p.x - s * GOAL_X, p.y) > 3.2 || Math.hypot(p.vx, p.vy) > 4) {
      ge.gb = 0;
      ge.step = null;
      return null;
    }
    ge.gb = Math.min(1, (ge.gb ?? 0) + dt / 0.2);
    // Pas de côté : les jambes font le pas, c'est le match qui déplace le gardien (le mètre de l'animation n'est pas repris).
    const vlat = p.vy * s; // vers sa gauche
    if (!ge.step && Math.abs(vlat) > 1.3 && D.G_Pas_Gauche) ge.step = { c: vlat > 0 ? 'Gauche' : 'Droite', t: 0 };
    if (ge.step) {
      const name = `G_Pas_${ge.step.c}`;
      ge.step.t += dt * Math.max(0.6, Math.min(1.6, Math.abs(vlat) / 2.7));
      if (ge.step.t < D[name]) return { name, t: ge.step.t, w: ge.gb, full: true };
      ge.step = null;
    }
    // Palet en jeu : il vit sur ses patins (avenant M2) ; à l'arrêt de jeu, la pose de base. `depl` : le transfert de
    // poids déplace le bassin de quelques centimètres, sans quoi ce sont les patins qui glisseraient.
    const garde = phase === 'play' && D.G_Suivi ? 'G_Suivi' : 'G_Base';
    ge.gbt = ((ge.gbt ?? 0) + dt) % D[garde];
    return { name: garde, t: ge.gbt, w: ge.gb, full: true, depl: garde === 'G_Suivi' };
  }

  /**
   * Arrêts (mitaine, bouclier, extension), papillon, gel du palet, garde des poteaux et passage de l'un à l'autre.
   * Retours d'arrêt haut, relevé d'extension et glissades au sol : avenant M2. Un nouvel arrêt les coupe toujours.
   */
  goalieGeste(D, p, ge, dt, puck, phase) {
    const s = Math.sign(p.x) || 1;
    let sv = p.save;
    // Arrêt haut : il a sa propre horloge, car la logique fige `save` au coup de sifflet ; le bras resterait en l'air.
    // Seule une remontée de plus de 0,1 s est un nouvel arrêt : en ligne, une correction du serveur recule un peu `t`.
    if (!sv) ge.arr = null;
    else if (sv.h > 0.55 && (sv.part === 'mitaine' || sv.part === 'bouclier') && D.G_Retour_Mitaine) {
      if (!ge.arr || sv.t > ge.arr.sv + 0.1 || ge.arr.part !== sv.part) ge.arr = { part: sv.part, t: 0.5 - sv.t };
      else ge.arr.t += dt;
      ge.arr.sv = sv.t;
      if (ge.arr.t >= ARRET_TENU + D.G_Retour_Mitaine) sv = null; // bras revenu : l'arrêt est fini pour l'affichage
    } else ge.arr = null;
    if (sv && (sv.part === 'mitaine' || sv.part === 'bouclier')) {
      const main = sv.part === 'mitaine' ? 'Mitaine' : 'Bouclier';
      const name = `G_${main}_${sv.h > 0.55 ? 'Haut' : 'Bas'}`;
      const k = 1 - sv.t / 0.5;
      ge.gd = 0;
      ge.gp = 0;
      ge.pas = ge.ext = ge.ret = ge.gliss = null;
      // Un arrêt bas finit en papillon : la remontée s'enchaîne.
      ge.gup = sv.h > 0.55 ? 0 : D.G_Papillon_Remontee;
      const retour = `G_Retour_${main}`;
      if (ge.arr && D[retour]) {
        // Arrêt haut à sa vitesse, coupé à la fin de l'arrêt tenu ; puis le bras revient, au-delà de l'arrêt lui-même.
        const t = ge.arr.t;
        if (t < ARRET_TENU) return { name, t, w: Math.min(1, t * 24), full: true };
        ge.ret = { name: retour, t: t - ARRET_TENU };
        return { ...ge.ret, w: 1, full: true };
      }
      return { name, t: k * D[name], w: Math.min(1, k * 12, sv.h > 0.55 ? (1 - k) * 6 : 1), full: true };
    }
    // Arrêt des jambières loin sur le côté : extension, tenue couché une seconde, puis il se relève (fondu).
    if (sv && sv.part === 'jambieres' && Math.abs(sv.lat) > 0.45 && sv.t > 0.4 && D.G_Extension_Gauche && !(ge.ext?.t < 0.3)) {
      ge.ext = { c: sv.lat < 0 ? 'Gauche' : 'Droite', t: 0 };
      ge.gp = 0;
      ge.pas = ge.ret = ge.gliss = null;
    }
    if (ge.ret) {
      ge.ret.t += dt;
      if (ge.ret.t < D[ge.ret.name] && !(p.down > 0)) return { ...ge.ret, w: 1, full: true };
      ge.ret = null;
    }
    if (ge.ext) {
      ge.ext.t += dt;
      const name = `G_Extension_${ge.ext.c}`;
      const releve = ge.ext.c === 'Gauche' ? 'G_Releve_Extension' : 'G_Releve_Extension_D';
      if (D[releve] && ge.ext.t >= 1) {
        // Couché une seconde, puis il ramène la jambe et se relève ; s'il doit replonger ou filer, le relevé est coupé.
        const t = ge.ext.t - 1;
        if (t < D[releve] && !(p.down > 0) && Math.hypot(p.vx, p.vy) < 3) {
          ge.gd = 0;
          ge.gup = 0;
          return { name: releve, t, w: 1, full: true, depl: true };
        }
        if (p.down > 0 && t < 0.3) ge.gd = D.G_Papillon_Descente; // il est encore sur les genoux : papillon tout de suite
        ge.ext = null;
      } else if (ge.ext.t < 1.25) {
        ge.gd = 0;
        ge.gup = 0;
        return { name, t: Math.min(D[name], ge.ext.t), w: Math.min(1, ge.ext.t * 15, D[releve] ? 1 : (1.25 - ge.ext.t) / 0.25), full: true, depl: true };
      } else ge.ext = null;
    }
    if (p.down > 0) {
      ge.gd = (ge.gd ?? 0) + dt;
      ge.gp = 0;
      ge.pas = null;
      ge.gup = D.G_Papillon_Remontee;
      if (ge.gd < D.G_Papillon_Descente) return { name: 'G_Papillon_Descente', t: ge.gd, w: Math.min(1, ge.gd * 20), full: true };
      // Déplacé de côté au sol : le patin opposé pousse, les jambières glissent. C'est le match qui le déplace (les 80 cm de
      // l'animation ne sont pas repris) ; une poussée commencée va au bout.
      const vlat = p.vy * s; // vers sa gauche
      if (ge.gliss && ge.gliss.t >= D[ge.gliss.name]) ge.gliss = null; // poussée finie : une autre s'enchaîne s'il glisse encore
      if (!ge.gliss && Math.abs(vlat) > 0.8 && D.G_Glissade_Gauche) ge.gliss = { name: `G_Glissade_${vlat > 0 ? 'Gauche' : 'Droite'}`, t: 0 };
      if (ge.gliss) {
        const { name, t } = ge.gliss;
        ge.gliss.t += dt * Math.max(0.8, Math.min(1.6, Math.abs(vlat) / 2));
        return { name, t, w: 1, full: true };
      }
      return { name: 'G_Papillon_Tenue', t: (ge.gd - D.G_Papillon_Descente) % D.G_Papillon_Tenue, w: 1, full: true };
    }
    ge.gd = 0;
    ge.gliss = null;
    if (ge.gup > 0) {
      ge.gup -= dt;
      const T = D.G_Papillon_Remontee;
      return { name: 'G_Papillon_Remontee', t: T - Math.max(0, ge.gup), w: Math.min(1, ge.gup / 0.12), full: true };
    }
    // Gel du palet (coup de sifflet « freeze ») : mitaine posée sur le palet, tenue jusqu'à la remise en place.
    if (ge.gel && D.G_Gel_Palet) {
      if (phase === 'whistle' && ge.gel.t < 4) ge.gel.t += dt;
      else ge.gel.out = (ge.gel.out ?? 0.3) - dt;
      if (ge.gel.out == null || ge.gel.out > 0) return { name: 'G_Gel_Palet', t: Math.min(D.G_Gel_Palet, ge.gel.t), w: Math.min(1, ge.gel.t * 10, (ge.gel.out ?? 0.3) / 0.3), full: true, depl: true };
      ge.gel = null;
    } else ge.gel = null;
    if (!D.G_Poteau_Gauche) return null;
    // Passage d'un poteau à l'autre : il va au bout, puis c'est la tenue de l'autre poteau (voir l'ancre dans drawPlayers).
    const T = D.G_Poteau_Gauche;
    if (ge.pas) {
      const name = `G_Poteau_${ge.pas.de}_${ge.pas.a}`;
      ge.pas.t += dt;
      if (ge.pas.t < D[name]) return { name, t: ge.pas.t, w: 1, full: true, depl: true, poteau: ge.pas.de };
      ge.gpc = ge.pas.a;
      ge.gp = T;
      ge.pas = null;
    }
    // Garde du poteau : le palet est derrière la ligne de but ou au ras du fond, sur un côté de la cage.
    const fond = phase === 'play' && puck && puck.x * s > GOAL_X - 0.4 && Math.abs(puck.y) > 1.1 && Math.abs(puck.y) < 9;
    if (fond) {
      const cote = puck.y * s > 0 ? 'Gauche' : 'Droite'; // sa gauche : y positif pour le gardien de la cage x positif
      if (ge.gpc && ge.gpc !== cote && ge.gp > 0) {
        const name = `G_Poteau_${ge.gpc}_${cote}`;
        if (ge.gp >= T - 1e-3 && D[name]) {
          ge.pas = { de: ge.gpc, a: cote, t: 0 };
          return { name, t: 0, w: 1, full: true, depl: true, poteau: ge.gpc };
        }
        ge.gp = Math.max(0, ge.gp - dt * 1.6); // pas encore en garde : il se redresse d'abord
      } else {
        ge.gpc = cote;
        ge.gp = Math.min(T, (ge.gp ?? 0) + dt);
      }
    } else ge.gp = Math.max(0, (ge.gp ?? 0) - dt * 1.6);
    if (ge.gp > 0 && ge.gpc) return { name: `G_Poteau_${ge.gpc}`, t: ge.gp, w: Math.min(1, ge.gp / 0.15), full: true, depl: true, poteau: ge.gpc };
    return null;
  }

  /**
   * Engagement (avenant N) : l'arbitre du fond se place à 1 m du rond, face à la table de marque, regarde l'autre
   * arbitre puis les deux gardiens, se rapproche seulement ensuite et lance le palet, puis recule. Dès l'arrêt de
   * jeu il part vers le point. Le temps restant (`phaseT`) vient de la logique ; ici, rien que l'affichage. Renvoie
   * sa position, son orientation, son regard et son geste, ou null quand il suit le jeu.
   */
  engagement(ref, dt) {
    const s = this.state;
    const r = ref.pos;
    const E = ENGAGEMENT;
    const S = s.faceoff?.spot;
    const avant = S && !s.pshot && ['whistle', 'goal', 'timeout'].includes(s.phase);
    if (!S || !(avant || s.phase === 'faceoff')) {
      // Palet lancé : la main finit son geste pendant qu'il recule.
      if (ref.eng && s.phase === 'play' && (ref.eng.apres += dt) < 0.8) return { x: r.x, y: Math.max(ref.home, r.y - 2.5 * dt), face: Math.PI / 2, t: LACHER_T + E.lacher + ref.eng.apres };
      if (ref.eng) ref.recul = 2.5;
      ref.eng = null;
      return null;
    }
    const loin = S.y - RETRAIT;
    if (avant) {
      if (ref.todo.length) return null;
      return { ...vers(r, S.x, loin, 8 * dt), face: Math.atan2(S.y - r.y, S.x - r.x) };
    }
    ref.todo.length = 0;
    const e = (ref.eng ??= { apres: 0, main: null });
    e.apres = 0;
    const T = s.phaseT;
    const autre = this.referees[1].pos;
    const cage = (d) => ({ x: d * GOAL_X, y: 0 });
    // Ce qu'il regarde, dans l'ordre ; les épaules suivent un peu quand la tête se tourne vers une cage.
    const cible = T > E.arbitre ? null : T > E.gardien1 ? autre : T > E.gardien2 ? cage(-1) : T > E.approche ? cage(1) : null;
    const tourne = cible && cible !== autre ? Math.sign(cible.x) * -0.4 : 0;
    const k = Math.min(1, Math.max(0, (E.approche - T) / (E.approche - E.lacher)));
    const place = T > E.approche ? vers(r, S.x, loin, Math.max(6, Math.hypot(S.x - r.x, loin - r.y) / Math.max(0.05, T - E.arbitre)) * dt) : { x: S.x, y: lerp(loin, S.y - BRAS, k * k * (3 - 2 * k)) };
    return { ...place, face: Math.PI / 2 + tourne, cible, bas: T <= E.approche, t: LACHER_T + E.lacher - T };
  }

  /** Le palet dans la main de l'arbitre, puis lancé sur le point d'engagement (affichage). */
  paletEnMain(ref) {
    const s = this.state;
    const e = ref.eng;
    if (!e || s.phase !== 'faceoff') return;
    const L = ENGAGEMENT.lacher;
    const pos = this.puck.position;
    if (s.phaseT > L || !e.main) {
      ref.main ??= ref.fig.getObjectByName('Prop_MainGauche') ?? false;
      if (ref.main) {
        ref.main.updateWorldMatrix(true, false);
        pos.setFromMatrixPosition(ref.main.matrixWorld);
      } else {
        ref.fig.updateMatrixWorld();
        pos.copy(ref.fig.userData.arms[0].ha).applyMatrix4(ref.fig.matrixWorld);
      }
      e.main = { x: pos.x, y: pos.y, z: pos.z, h: s.puck.z || 1 };
      return;
    }
    const k = Math.min(1, Math.max(0, 1 - s.phaseT / L));
    pos.set(lerp(e.main.x, s.puck.x, k), 0.02 + (e.main.y - 0.02) * Math.min(1, s.puck.z / e.main.h), lerp(e.main.z, s.puck.y, k));
  }

  /** Geste officiel enregistré d'un arbitre : le signal en cours, ou le bras levé. */
  refAnim(ref, signal, armUp, dt) {
    const D = this.refModel?.clips;
    if (!D) return null;
    if (signal) {
      const name = GESTES_ARBITRE[signal.code];
      // Pénalité annoncée à la table : après le geste, le bras désigne le banc (pose calculée, vers le bon côté).
      const fin = signal.bx != null ? 0.62 : 1;
      if (!name || signal.k >= fin || (signal.code === 'BUT' && signal.bx != null)) return null;
      const k = signal.k / fin;
      return { name, t: k * D[name], w: Math.min(1, k * 10, (1 - k) * 10), full: false };
    }
    // Bras levé (avantage, coup de sifflet) : le geste monte puis se tient.
    ref.armT = armUp ? Math.min(0.9, (ref.armT ?? 0) + dt) : Math.max(0, (ref.armT ?? 0) - dt * 2.5);
    return ref.armT > 0 ? { name: 'A_Bras_Leve', t: ref.armT, w: Math.min(1, ref.armT * 5), full: false } : null;
  }

  /**
   * Geste enregistré à jouer sur un patineur de Blender, ou null : { name, t, w, full }. Par ordre de priorité :
   * chute et relevé, réaction à une faute, geste fautif, tir, passe, coup de crosse.
   */
  boneAnim(p, ge, dt, puck, face, phase) {
    if (p.goalie) return this.goalieAnim(p, ge, dt, puck, face, phase);
    const D = this.model?.clips;
    if (!D) return null;
    // Sur le banc ou en prison : assis, en boucle, chacun à son rythme.
    if (p.status === 'bench' || p.status === 'box') {
      // Après un but de leur équipe, les joueurs du banc se lèvent et tapent la balustrade avec leur crosse.
      if (p.status === 'bench' && this.benchT[p.team] > 0) return { name: 'Banc_Tape', t: (this.time + p.id * 0.31) % D.Banc_Tape, w: 1, full: true };
      const name = p.status === 'box' ? 'Assis_Prison' : 'Assis_Banc';
      return { name, t: (this.time + p.id * 0.83) % D[name], w: 1, full: true };
    }
    if (p.status !== 'rink') return null;
    if (p.stun > 0) {
      if (!ge.st0) {
        ge.st0 = p.stun;
        ge.fall = CHUTES[ge.react?.kind] ?? 'Chute_Avant';
      }
      // La chute tient dans le temps où le match immobilise le joueur.
      const k = 1 - p.stun / ge.st0;
      return { name: ge.fall, t: k * D[ge.fall], w: Math.min(1, k * 10), full: true };
    }
    if (ge.st0) {
      ge.st0 = 0;
      ge.rise = RISE_T;
    }
    if (ge.rise > 0) {
      ge.rise -= dt;
      return { name: 'Se_Relever', t: (1 - Math.max(0, ge.rise) / RISE_T) * D.Se_Relever, w: Math.min(1, ge.rise / 0.15), full: true };
    }
    // Le buteur fête son but : le haut du corps seulement, il continue de rouler.
    if (ge.celeb) {
      ge.celeb.t += dt;
      const T = D[ge.celeb.name];
      if (ge.celeb.t < T) return { name: ge.celeb.name, t: ge.celeb.t, w: fondu(ge.celeb.t, T, 0.15, 0.3), full: false };
      ge.celeb = null;
    }
    const r = ge.react;
    if (r) {
      const name = CHUTES[r.kind] ?? REACTIONS[r.kind];
      const done = r.T - r.t;
      if (name) return { name, t: Math.min(D[name], (done / r.T) * D[name]), w: fondu(done, r.T, 0.08, 0.2), full: !!CHUTES[r.kind] };
    }
    if (ge.foul) {
      const name = GESTES_FAUTIFS[ge.foul.code];
      const done = FOUL_T - ge.foul.t;
      if (name) return { name, t: (done / FOUL_T) * D[name], w: fondu(done, FOUL_T), full: false };
    }
    // Tir : l'armé pendant que le joueur charge, puis la frappe ; sans armé, un tir du poignet pris au moment
    // où le palet part.
    if (p.charge > 0.05) {
      ge.armed = p.charge > 0.3;
      ge.armedT = 0;
      ge.tir = false;
      ge.vuArme = 0.15;
      return { name: 'Tir_Frappe_Arme', t: Math.min(1, p.charge) * D.Tir_Frappe_Arme, w: Math.min(1, p.charge * 5), full: false };
    }
    if (ge.shot > 0) {
      // La frappe ou le tir du poignet se choisit une fois, à la première image du tir : relu aux images suivantes,
      // l'armé déjà effacé changeait la frappe en tir du poignet au bout d'une image.
      if (!ge.tir) {
        ge.tir = true;
        ge.frappe = ge.armed;
        ge.direct = ge.armed || ge.vuArme > 0;
      }
      ge.armed = false;
      const done = SHOT_T - ge.shot;
      const name = ge.frappe ? 'Tir_Frappe' : 'Tir_Poignet';
      const t0 = ge.frappe ? 0 : 0.2;
      // Après un armé, même court, le tir entre à plein poids : il ne repasse pas par la pose calculée, c'est le
      // fondu de geste à geste (M1) qui fait le passage.
      return { name, t: Math.min(D[name], t0 + done), w: fondu(done, SHOT_T, ge.direct ? 1e-3 : 0.04, 0.2), full: false };
    }
    ge.tir = false;
    if (ge.vuArme > 0) ge.vuArme -= dt;
    // L'armé reste en mémoire un court instant : le tir part parfois une image après la fin de la charge.
    if (ge.armed && (ge.armedT = (ge.armedT ?? 0) + dt) > 0.15) ge.armed = false;
    if (ge.pass > 0) return { name: 'Passe', t: 0.12 + (1 - ge.pass / PASS_T) * (D.Passe - 0.12), w: fondu(PASS_T - ge.pass, PASS_T, 0.03, 0.1), full: false };
    if (ge.poke > 0) return { name: 'Vol_Palet', t: (1 - ge.poke / POKE_T) * D.Vol_Palet, w: fondu(POKE_T - ge.poke, POKE_T, 0.04, 0.1), full: false };
    return null;
  }

  /**
   * Animation enregistrée d'une réaction, s'il y en a une : elle est jouée sur la durée de la réaction, avec une
   * entrée et une sortie fondues pour s'enchaîner avec la pose calculée.
   */
  clipOf(react) {
    const data = react && this.clips[react.kind];
    if (!data) return null;
    const done = react.T - react.t;
    return { data, t: (done / react.T) * data.duree, w: Math.min(1, done / 0.12, react.t / 0.25) };
  }

  /** De quel côté du joueur (+1 à sa droite, -1 à sa gauche) part la poussée de other, ou se trouve la balustrade. */
  sideOf(p, other) {
    let dx;
    let dy;
    if (other) {
      dx = p.x - other.x;
      dy = p.y - other.y;
    } else {
      const b = boardInfo(p.x, p.y);
      dx = b.nx;
      dy = b.ny;
    }
    return Math.sign(-dx * Math.sin(p.face) + dy * Math.cos(p.face)) || 1;
  }

  /**
   * Gestes officiels. Pénalité : l'arbitre le plus proche de l'action fait le geste de l'infraction sur place,
   * puis l'arbitre côté table de marque vient s'y placer, refait le geste face à la table et désigne le banc
   * des pénalités. But, but refusé, temps mort, tir de pénalité : le plus proche fait le geste.
   */
  refSignal(e) {
    const s = this.state;
    const k = s.puck;
    const near = this.referees.reduce((best, r) => (Math.hypot(r.pos.x - k.x, r.pos.y - k.y) < Math.hypot(best.pos.x - k.x, best.pos.y - k.y) ? r : best));
    if (e.type === 'whistle' && e.call?.kind === 'penalty') {
      const t = s.cfg.teams.findIndex((q) => q.sigle === e.call.sigle);
      const side = t >= 0 && s.teams[t].dir > 0 ? -1 : 1;
      const table = this.referees.reduce((best, r) => (r.pos.y > best.pos.y ? r : best));
      near.todo = [{ code: e.call.code, T: 1.1, t: 1.1 }];
      const report = { code: e.call.code, T: SIGNAL_T, t: SIGNAL_T, bx: side * 3.4, by: HW + 1.3, table: true, wait: 2.2 };
      if (table === near) near.todo.push(report);
      else table.todo = [report];
      return;
    }
    let sig = null;
    if (e.type === 'whistle' && e.reason === 'nogoal') sig = { code: 'ANNULATION' };
    else if (e.type === 'goal') sig = { code: 'BUT', bx: s.teams[e.team].dir * GOAL_X, by: 0 };
    else if (e.type === 'timeout') sig = { code: 'TEMPS_MORT' };
    else if (e.type === 'shootout' && e.single) sig = { code: 'TP' };
    if (sig) near.todo = [{ ...sig, T: SIGNAL_T, t: SIGNAL_T }];
  }


  /**
   * Pose toutes les figurines. src : l'état du match, ou son équivalent pour un ralenti ({ teams, players, phase }) ;
   * prev : positions du pas précédent, pour interpoler ; k : le palet ; gest : gestes de crosse en cours.
   */
  drawPlayers(src, players, prev, k, px, py, alpha, dt, gest, humanSel) {
    // Nom affiché en bas de l'écran : le porteur du palet, sinon le joueur dirigé depuis cet écran.
    const porteur = players.find((p) => p.id === k.carrier && p.status === 'rink');
    this.nomDe = src.phase === 'final' || src.phase === 'pregame' ? -1 : porteur ? porteur.id : humanSel === this.marks ? -1 : (this.moi ?? -1);
    for (let t = 0; t < 2; t++) this.benchT[t] = Math.max(0, this.benchT[t] - dt);
    players.forEach((p, i) => {
      const f = this.figs[i];
      if (p.status === 'out') {
        f.visible = false;
        return;
      }
      f.visible = true;
      let x;
      let y;
      let face;
      if (p.status === 'rink') {
        const q = prev[i];
        x = lerp(q.x, p.x, alpha);
        y = lerp(q.y, p.y, alpha);
        face = lerpAngle(q.face, p.face, alpha);
      } else {
        const o = offRinkPos(src, p);
        x = o.x;
        y = o.y;
        if (this.salle) {
          // Salle de Blender : les joueurs sont assis sur les bancs du décor (assise à 45 cm).
          // Debout contre la balustrade pour fêter un but (sa face intérieure à 36 cm devant le bassin).
          y = p.status === 'box' ? 14.06 : this.benchT[p.team] > 0 && this.model?.clips ? -12.94 : -14.17;
          if (p.status !== 'box') x = Math.sign(o.x) * (3.4 + (p.id % 9) * 0.88);
        }
        face = p.status === 'box' ? -Math.PI / 2 : Math.PI / 2;
      }
      const ge = gest[i];
      // Le gardien ne quitte jamais le palet des yeux : en jeu comme aux arrêts de jeu et aux engagements, il lui
      // fait face (sauf sorti de sa cage ou au sol). Affichage seulement.
      if (p.goalie && p.status === 'rink' && !p.pull && !(p.stun > 0) && Math.hypot(px - x, py - y) > 0.3) {
        const vers = Math.atan2(py - y, px - x);
        ge.regard = ge.regard == null ? vers : lerpAngle(ge.regard, vers, Math.min(1, dt * 10));
        face = ge.regard;
        // Devant sa cage, le corps ne se retourne pas vers un palet passé sur le côté ou derrière : il reste à moins
        // de 55° de l'axe de la cage, le cou et la tête font le reste.
        const sg = Math.sign(p.x) || 1;
        if (Math.hypot(x - sg * GOAL_X, y) < 3.2) {
          const axe = sg > 0 ? Math.PI : 0;
          let ecart = face - axe;
          ecart = Math.atan2(Math.sin(ecart), Math.cos(ecart));
          face = axe + Math.max(-0.96, Math.min(0.96, ecart));
        }
      } else if (!p.goalie || p.status !== 'rink' || p.pull) ge.regard = null;
      // Gardien : son geste se choisit ici, car la garde d'un poteau le place dans le repère de la cage
      // (origine à 9 cm du milieu de la ligne, 10,2 cm derrière : c'est l'animation qui amène le bassin au poteau).
      let geste;
      let look = null;
      if (p.goalie) {
        geste = this.boneAnim(p, ge, dt, { x: px, y: py }, face, src.phase);
        const s = Math.sign(p.x) || 1;
        ge.anc = Math.max(0, Math.min(1, (ge.anc ?? 0) + (geste?.poteau ? dt / 0.15 : -dt / 0.2)));
        // Changement de poteau à la fin d'un passage : l'ancre saute de 18 cm d'un coup, sans fondu (voulu par l'animation).
        if (geste?.poteau) ge.ancP = { x: s * (GOAL_X + POTEAU_Z), y: (geste.poteau === 'Gauche' ? s : -s) * POTEAU_X };
        if (ge.anc > 0 && ge.ancP) {
          x = lerp(x, ge.ancP.x, ge.anc);
          y = lerp(y, ge.ancP.y, ge.anc);
          face = lerpAngle(face, s > 0 ? Math.PI : 0, ge.anc);
        }
        // Regard : le cou et la tête se tournent vers le palet par-dessus le geste (±70° de côté, ±40° en hauteur).
        if (p.status === 'rink' && !p.pull && this.goalieModel?.clips) {
          const d = Math.hypot(px - x, py - y);
          let yaw = Math.atan2(py - y, px - x) - face;
          yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
          const cible = d > 0.3 ? { yaw: Math.max(-REGARD_COTE, Math.min(REGARD_COTE, yaw)), pitch: Math.max(-REGARD_HAUT, Math.min(REGARD_HAUT, Math.atan2(k.z - 1.5, d))) } : { yaw: 0, pitch: 0 };
          const a = Math.min(1, dt / 0.15);
          ge.lk ??= { yaw: 0, pitch: 0 };
          ge.lk.yaw += (cible.yaw - ge.lk.yaw) * a;
          ge.lk.pitch += (cible.pitch - ge.lk.pitch) * a;
          look = ge.lk;
        }
      } else {
        geste = this.boneAnim(p, ge, dt, { x: px, y: py }, face, src.phase);
        // Patineur (avenant L2) : il suit le palet des yeux quand il ne le porte pas (±60° de côté).
        if (p.status === 'rink' && k.carrier !== p.id && !(p.stun > 0) && !ge.react && !ge.foul && !p.kneeling) {
          const d = Math.hypot(px - x, py - y);
          let yaw = Math.atan2(py - y, px - x) - face;
          yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
          // ±40° au plus : au-delà, un joueur tourne les épaules, pas le cou. Palet dans le dos : il regarde devant lui.
          const cible = d > 0.5 && Math.abs(yaw) < 1.9 ? { yaw: Math.max(-0.7, Math.min(0.7, yaw)), pitch: Math.max(-0.2, Math.min(0.1, Math.atan2(k.z - 1.5, d))) } : { yaw: 0, pitch: 0 };
          const a = Math.min(1, dt / 0.25);
          ge.lk ??= { yaw: 0, pitch: 0 };
          ge.lk.yaw += (cible.yaw - ge.lk.yaw) * a;
          ge.lk.pitch += (cible.pitch - ge.lk.pitch) * a;
          look = ge.lk;
        } else if (ge.lk) {
          ge.lk.yaw *= 1 - Math.min(1, dt / 0.2);
          ge.lk.pitch *= 1 - Math.min(1, dt / 0.2);
          look = ge.lk;
        }
      }
      ge.shot = Math.max(0, ge.shot - dt);
      ge.pass = Math.max(0, ge.pass - dt);
      ge.poke = Math.max(0, ge.poke - dt);
      if (ge.foul && (ge.foul.t -= dt) <= 0) ge.foul = null;
      if (ge.react && (ge.react.t -= dt) <= 0) ge.react = null;
      const rink = p.status === 'rink';
      poseFigure(f, {
        x,
        y,
        face,
        vx: rink ? p.vx : 0,
        vy: rink ? p.vy : 0,
        dt,
        fallen: p.stun > 0 && !this.clipOf(ge.react),
        charge: rink ? p.charge : 0,
        down: p.goalie && p.down > 0,
        stance: p.goalie ? this.stance(p, k, src.phase) : 0,
        breath: p.breath,
        leaving: p.goalie && rink && p.pull === 1, // gardien sorti pendant un avantage : il patine vers son banc
        save: p.goalie && p.save ? { part: p.save.part, lat: p.save.lat, h: p.save.h, k: 1 - p.save.t / 0.5 } : null,
        puck: rink && k.carrier === p.id ? { x: px, y: py } : null,
        puckZ: k.carrier === p.id ? k.z : 0,
        turn: rink ? p.turn : 0,
        skid: rink && p.skid,
        back: rink && p.back,
        check: rink && p.checkT > 0,
        kneel: rink && p.kneeling,
        sit: p.status === 'box',
        dodge: rink && p.dodgeT > 0 ? Math.sign(-p.ddx * Math.sin(face) + p.ddy * Math.cos(face)) : 0,
        shot: ge.shot > 0 ? 1 - ge.shot / SHOT_T : null,
        pass: ge.pass > 0 ? 1 - ge.pass / PASS_T : null,
        poke: ge.poke > 0 ? { x: ge.px, y: ge.py, k: 1 - ge.poke / POKE_T } : null,
        foul: ge.foul ? { code: ge.foul.code, x: players[ge.foul.on].x, y: players[ge.foul.on].y, k: 1 - ge.foul.t / FOUL_T } : null,
        react: ge.react ? { kind: ge.react.kind, k: 1 - ge.react.t / ge.react.T, side: ge.react.side } : null,
        clip: this.clipOf(ge.react),
        anim: geste,
        look,
        ring: rink && src.phase !== 'final' ? humanSel.get(p.id) : null,
      });
    });
  }

  /** Ralenti : rejoue les positions enregistrées à mi-vitesse, caméra près de la cage. */
  renderReplay(dt) {
    const r = this.replay;
    const s = this.state;
    r.f += (dt * REPLAY_SPEED) / DT;
    while (r.f >= 1 && r.i < r.frames.length - 2) {
      r.f -= 1;
      r.i++;
      // Les gestes de crosse repartent au moment où ils avaient été faits.
      for (const e of r.frames[r.i].events) this.gesture(r.gest, e, r.frames[r.i].players);
    }
    if (r.i >= r.frames.length - 2 && r.f >= 1) return void this.endReplay();
    const a = r.frames[r.i];
    const b = r.frames[r.i + 1];
    const alpha = Math.min(1, r.f);
    const px = lerp(a.puck.x, b.puck.x, alpha);
    const py = lerp(a.puck.y, b.puck.y, alpha);
    const src = { teams: s.teams, players: b.players, phase: 'play' };
    this.drawPlayers(src, b.players, a.players, b.puck, px, py, alpha, dt * REPLAY_SPEED, r.gest, new Map());
    this.puck.position.set(px, 0.02 + lerp(a.puck.z, b.puck.z, alpha), py);
    this.filets.update(px, py, this.puck.position.y, dt * REPLAY_SPEED);
    for (const ref of this.referees) poseFigure(ref.fig, { ...ref.pos, vx: 0, dt: dt * REPLAY_SPEED, armUp: false });
    // Caméra basse, de trois quarts devant la cage, qui suit le palet.
    const gx = r.side * GOAL_X;
    this.camera.position.set(gx - r.side * 11, 4.2, 9.5);
    this.camera.lookAt(lerp(gx, px, 0.45), 0.9, py * 0.5);
    const sp = this.lumiere.spectacle;
    sp.ligne(px);
    sp.update(dt, { bas: true });
    // Netteté sur le palet, avec un léger retard, comme un cadreur qui suit l'action.
    const d = this.camera.position.distanceTo(this.puck.position);
    r.net = r.net == null ? d : r.net + (d - r.net) * Math.min(1, dt * 6);
    this.etiqueter();
    this.lumiere.flou = { net: r.net, memoire: dt > 0 ? Math.exp(-dt / 0.022) : 0 };
    this.lumiere.dessiner(this.camera);
    this.lumiere.flou = null;
  }

  // ---------------------------------------------------------------- entrée des équipes à la finale (avenant O3)

  /** Lance l'entrée des équipes ; faux s'il n'y en a pas (autre salle, qualité basse). Le match attend dans `main.js`. */
  startEntree() {
    if (!this.lumiere.spectacle.commencerEntree()) return false;
    this.entreeGest = this.state.players.map(newGest);
    this.camera.near = 0.5; // plans au ras de la piste
    this.camera.updateProjectionMatrix();
    return true;
  }

  endEntree() {
    this.lumiere.spectacle.finirEntree();
    this.camera.near = 4;
    this.camera.updateProjectionMatrix();
  }

  get entree() {
    return !!this.lumiere.spectacle.entree;
  }

  renderEntree(dt) {
    const sp = this.lumiere.spectacle;
    const annonce = sp.avancerEntree(dt);
    if (annonce >= 0) {
      this.crowd.cheer(annonce === 1 ? 'away' : annonce === 0 ? 'home' : 'all', 4, 1);
      this.onEntree?.(annonce);
    }
    const js = sp.entree.joueurs;
    const centre = { x: 0, y: 0, z: 0, carrier: -1, lastTeam: -1 };
    this.drawPlayers({ teams: this.state.teams, players: js, phase: 'faceoff' }, js, js, centre, 0, 0, 1, dt, this.entreeGest, new Map());
    this.puck.position.set(0, 0.02, 0);
    for (const ref of this.referees) poseFigure(ref.fig, { ...ref.pos, vx: 0, dt, armUp: false });
    const net = sp.cadrer(this.camera);
    sp.update(dt, { bas: true });
    this.lumiere.flou = { net, memoire: 0 };
    this.lumiere.dessiner(this.camera);
    this.lumiere.flou = null;
    if (sp.entree.fini) this.endEntree();
  }

  render(alpha, dt) {
    const s = this.state;
    this.time += dt;
    this.crowd.update(dt, this.time);
    if (this.review) return this.renderReview(dt);
    if (this.replay) return this.renderReplay(dt);
    if (this.entree) return this.renderEntree(dt);
    const k = s.puck;
    this.shown = s.players;
    const humanSel = this.marks ?? new Map(s.humans.map((h, i) => [h.selected, RING[h.seat ?? i]]));
    this.moi = (s.humans.find((h) => h.seat === this.seat) ?? (this.seat == null ? s.humans[0] : null))?.selected ?? null;
    let px = lerp(this.prevPuck.x, k.x, alpha);
    let py = lerp(this.prevPuck.y, k.y, alpha);
    // Dribble (avenant L2) : le porteur fait aller et venir le palet sur sa palette, à l'affichage seulement.
    const c = k.carrier >= 0 && s.phase === 'play' ? s.players[k.carrier] : null;
    const drib = c && !c.goalie && !(c.charge > 0) ? 1 - Math.min(1, Math.hypot(c.vx, c.vy) / 9) * 0.6 : 0;
    this.drib = (this.drib ?? 0) + (drib - (this.drib ?? 0)) * Math.min(1, dt * (drib ? 6 : 20));
    if (c) this.dribFace = c.face;
    if (this.drib > 0.01 && this.dribFace != null) {
      // Après un tir ou une passe, l'écart s'efface en quelques centièmes de seconde, sans saut.
      const o = Math.sin(this.time * 7.5) * 0.13 * this.drib;
      px += -Math.sin(this.dribFace) * o;
      py += Math.cos(this.dribFace) * o;
    }
    this.drawPlayers(s, s.players, this.prev, k, px, py, alpha, dt, this.gest, humanSel);

    this.puck.position.set(px, 0.02 + lerp(this.prevPuck.z, k.z, alpha), py);
    this.filets.update(px, py, this.puck.position.y, dt);

    // Arbitres : ils suivent le jeu le long des balustrades, lèvent le bras pendant l'avantage, font les gestes
    // officiels, et celui du côté de la table de marque vient y annoncer les pénalités.
    for (const ref of this.referees) {
      const r = ref.pos;
      const eng = ref === this.referees[0] ? this.engagement(ref, dt) : null;
      const job = ref.todo[0] ?? null;
      let tx = Math.max(-HL + 4, Math.min(HL - 4, px * 0.8 + ref.lead));
      let rate = 1.1;
      let atTable = false;
      if (job?.table) {
        // Il rejoint la table de marque (au centre) avant d'annoncer ; s'il tarde, il annonce d'où il est.
        // Il s'avance un peu sur la piste, du côté du banc des pénalités concerné, pour rester visible à l'écran.
        tx = Math.sign(job.bx) * 6.2;
        rate = 2.6;
        job.wait -= dt;
        atTable = Math.abs(r.x - tx) < 1.6 || job.wait <= 0;
      }
      let nx = r.x + (tx - r.x) * Math.min(1, dt * rate);
      let ny = r.y + ((job?.table ? HW - 3 : ref.home) - r.y) * Math.min(1, dt * 2.6);
      if (eng) ({ x: nx, y: ny } = eng);
      else if (ref.recul > 0) {
        // Après l'engagement, il regagne la balustrade à une allure de patineur.
        ref.recul -= dt;
        ({ x: nx, y: ny } = vers(r, nx, ny, 5 * dt));
      }
      if (dt > 0) {
        r.vx = (nx - r.x) / dt;
        r.vy = (ny - r.y) / dt;
        // Virage de l'arbitre (avenant K) : vitesse de rotation de sa trajectoire, lissée, pour qu'il se penche.
        const head = Math.atan2(r.vy, r.vx);
        const moving = Math.hypot(r.vx, r.vy) > 0.5;
        const spin = moving && ref.head != null ? Math.atan2(Math.sin(head - ref.head), Math.cos(head - ref.head)) / dt : 0;
        r.turn = (r.turn ?? 0) + (Math.max(-4, Math.min(4, spin)) - (r.turn ?? 0)) * Math.min(1, dt * 5);
        ref.head = moving ? head : null;
      }
      r.x = nx;
      r.y = ny;
      const want = eng ? eng.face : job?.table ? Math.atan2(HW + 1 - r.y, -r.x) : Math.atan2(py - r.y, px - r.x);
      r.face = eng || job?.table || ref.recul > 0 ? lerpAngle(r.face, want, Math.min(1, dt * 6)) : want;
      const signing = job && (!job.table || atTable);
      if (signing && (job.t -= dt) <= 0) ref.todo.shift();
      const armUp = !job && (s.advantage >= 0 || s.ref?.arm >= 0 || s.phase === 'whistle');
      let signal = signing && job.t > 0 ? { code: job.code, k: 1 - job.t / job.T, bx: job.bx, by: job.by } : null;
      let anim = this.refAnim(ref, signal, armUp, dt);
      // Engagement : le regard passe d'une cible à l'autre, puis la main s'avance et s'ouvre.
      const lk = (ref.lk ??= { yaw: 0, pitch: 0 });
      let yaw = 0;
      if (eng?.cible) {
        yaw = Math.atan2(eng.cible.y - r.y, eng.cible.x - r.x) - r.face;
        yaw = Math.max(-1.25, Math.min(1.25, Math.atan2(Math.sin(yaw), Math.cos(yaw))));
      }
      lk.yaw += (yaw - lk.yaw) * Math.min(1, dt * 9);
      lk.pitch += ((eng?.bas ? -0.35 : 0) - lk.pitch) * Math.min(1, dt * 9);
      if (eng?.t > 0) {
        const D = this.refModel?.clips?.A_Engagement;
        if (D) anim = { name: 'A_Engagement', t: Math.min(D, eng.t), w: Math.min(1, eng.t * 5, Math.max(0, (LACHER_T + ENGAGEMENT.lacher + 0.8 - eng.t) * 4)), full: false };
        else signal = { code: 'ENGAGEMENT', k: Math.min(0.99, eng.t / 2.1) };
      }
      // Avec un geste enregistré, la pose calculée du bras levé n'est pas ajoutée par-dessus.
      poseFigure(ref.fig, { ...r, dt, armUp: armUp && !this.refModel?.clips, signal, anim, look: Math.abs(lk.yaw) + Math.abs(lk.pitch) > 0.01 ? lk : null });
    }
    this.paletEnMain(this.referees[0]);

    // Effets : traînée du palet, gerbe des patineurs qui dérapent.
    for (const p of s.players) {
      if (p.status !== 'rink' || !p.skid) continue;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 2.5) this.effets.skid(p.x, p.y, p.vx, p.vy, dt);
    }
    this.effets.update(dt, this.puck);
    this.effets.chauffer(this.puck);
    if (dt > 0) this.lumiere.piste.rouler(s.players);
    this.lumiere.spectacle.update(dt, { jeu: s.phase === 'play' || s.phase === 'faceoff' });

    // Caméra de retransmission : elle suit le palet en travelling, côté table de marque.
    // Le point visé reste proche de l'aplomb de la caméra : la piste est toujours vue de face, jamais en biais.
    // En « proche » (avenant L1), elle est plus basse et plus près, et anticipe la course du palet.
    const proche = this.camMode !== 'large';
    const follow = Math.min(1, dt * 3.2);
    let ax = px;
    let ay = py;
    if (proche && dt > 0) {
      const L = this.lead;
      if (L.px != null) {
        const vx = (px - L.px) / dt;
        const vy = (py - L.py) / dt;
        const t = Math.min(1, dt * 2);
        L.x += (Math.max(-5, Math.min(5, vx * 0.35)) - L.x) * t;
        L.y += (Math.max(-3, Math.min(3, vy * 0.25)) - L.y) * t;
      }
      L.px = px;
      L.py = py;
      ax += L.x;
      ay += L.y;
    }
    this.camX += (Math.max(-17, Math.min(17, ax * 0.8)) - this.camX) * follow;
    const aim = this.camX + Math.max(-4, Math.min(4, (ax - this.camX) * 0.6));
    this.lookX += (aim - this.lookX) * follow;
    this.lookZ += (ay * 0.3 - this.lookZ) * follow;
    this.zoom = Math.max(0, this.zoom - dt * 0.28);
    // Près des cages, la caméra proche se resserre un peu.
    const nearGoal = proche ? Math.max(0, Math.min(1, (Math.abs(px) - 12) / 8)) * 0.35 : 0;
    const z = Math.max(Math.min(1, this.zoom), nearGoal) * 0.22;
    const height = proche ? 10.6 : 13.2;
    const back = proche ? 12.2 : 15.5;
    this.camera.position.set(this.camX, height * (1 - z * 0.5), HW + back * (1 - z));
    this.camera.lookAt(this.lookX, 0.6, this.lookZ + (proche ? 0.9 : 0.4));
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 0.35;
      this.camera.position.x += Math.sin(this.time * 71) * a;
      this.camera.position.y += Math.sin(this.time * 53 + 1) * a;
    }

    const mm = Math.floor(s.clock / 60);
    const ss = Math.floor(s.clock % 60);
    this.arena.setScore(s.cfg.teams[0].sigle, s.cfg.teams[1].sigle, s.score, `${mm}:${String(ss).padStart(2, '0')}`, periodLabel(s));

    this.etiqueter();
    this.lumiere.dessiner(this.camera);
  }

  /**
   * Nom du porteur du palet (à défaut, du joueur dirigé) dans l'étiquette fixe #noms, en bas de l'écran.
   * `this.noms` : false pour ne rien afficher.
   */
  etiqueter() {
    const el = this.calqueNoms;
    if (!el) return;
    const id = this.noms ? this.nomDe : -1;
    if (id === this.nomVu) return;
    this.nomVu = id;
    el.hidden = id < 0;
    if (id < 0) return;
    const p = this.state.players[id];
    el.textContent = `${p.num} ${p.name}`;
    el.style.borderColor = this.kits[p.team].maillot;
  }

  dispose() {
    if (this.calqueNoms) this.calqueNoms.hidden = true;
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}

export { DT };
