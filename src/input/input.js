// Commandes clavier et manette. Les touches sont repérées par leur position physique :
// Z Q S D d'un clavier AZERTY sont les mêmes touches que W A S D d'un clavier QWERTY.
export const KEYS = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], pass: ['KeyF'], shoot: ['KeyG'], steal: ['KeyH'], sw: ['KeyR'], skid: ['ShiftLeft'], dodge: ['Space'], check: ['KeyE'], kneel: ['KeyC'], line: ['KeyQ'], timeout: ['KeyT'], pull: ['KeyV'], sprint: ['KeyX'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], pass: ['KeyK'], shoot: ['KeyL'], steal: ['Semicolon', 'KeyM'], sw: ['KeyI'], skid: ['ShiftRight'], dodge: ['Enter', 'NumpadEnter'], check: ['KeyO'], kneel: ['KeyU'], line: ['KeyY'], timeout: ['KeyB'], pull: ['KeyN'], sprint: ['KeyJ'] },
];
/** Boutons de manette (disposition standard) : numéro du bouton pour chaque action. */
export const PAD = { pass: 0, steal: 1, shoot: 2, dodge: 3, sw: 4, skid: 5, kneel: 6, check: 7, line: 8, pause: 9, sprint: 10, timeout: 11 };
const DEAD = 0.22;
/** Deux manettes relâchées à moins de ce délai (ms) sont tenues pour une seule, vue deux fois par le navigateur. */
const DOUBLE = 150;
const manettes = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])];

export class Input {
  constructor() {
    this.down = new Set();
    this.solo = true;
    this.simple = false; // jeu simple : à la manette, X tire ou vole, A passe ou change de joueur, B esquive ou charge
    this.again = false; // entraînement : « Nouveau palet » demandé depuis la pause (un seul pas)
    this.tactile = null; // commandes au doigt (src/input/tactile.js), pour le joueur 1
    this.pausePressed = false;
    // Manette de chaque joueur : { index, id }, ou null. L'emplacement donné par le navigateur ne suffit pas : un
    // appareil fantôme ou une manette vue deux fois (Steam) peut occuper le deuxième et priver le joueur 2 de la sienne.
    this.places = [null, null];
    this.ecartees = new Set(); // emplacements mis à « Personne » sur la page « Manettes »
    this._suivi = new Map(); // par emplacement : bouton tenu, instant du dernier relâchement, demande de place
    this._startHeld = [false, false];
    this._kd = (e) => {
      if (e.repeat) return;
      this.down.add(e.code);
      if (e.code === 'Escape' || e.code === 'KeyP') this.pausePressed = true;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };
    this._ku = (e) => this.down.delete(e.code);
    this._blur = () => this.down.clear();
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
    window.addEventListener('blur', this._blur);
  }

  any(codes) {
    return codes.some((c) => this.down.has(c));
  }

  /** Manette du joueur i, ou null si elle n'est pas attribuée ou plus branchée. */
  manette(i) {
    const m = this.places[i];
    const pad = m && manettes()[m.index];
    return pad && pad.connected && pad.id === m.id ? pad : null;
  }

  /** Manettes branchées, telles que le navigateur les voit. */
  liste() {
    return manettes().filter((p) => p && p.connected);
  }

  /** Donne la manette d'un emplacement au joueur i, ou à personne (null). Si un autre joueur l'avait, ils échangent. */
  affecter(index, i) {
    const p = this.liste().find((q) => q.index === index);
    if (!p) return;
    const avant = this.places.findIndex((m) => m?.index === index);
    if (i === null) {
      if (avant >= 0) this.places[avant] = null;
      this.ecartees.add(index);
      return;
    }
    if (avant >= 0) this.places[avant] = this.manette(i) ? this.places[i] : null;
    this.places[i] = { index, id: p.id };
    this.ecartees.delete(index);
  }

  /**
   * Attribue les manettes, dans l'ordre où l'on appuie sur un de leurs boutons (à appeler régulièrement ; t en ms).
   * Seul, la dernière manette utilisée est celle du joueur. À deux, une place prise ne change de manette que si la
   * sienne est débranchée. Rend vrai si une place a changé.
   */
  attribuer(t) {
    const prises = () => (this.solo ? [this.manette(0)] : [this.manette(0), this.manette(1)]).filter(Boolean).map((p) => p.index);
    const vues = this.liste();
    for (const k of this._suivi.keys()) {
      if (vues.some((p) => p.index === k)) continue;
      this._suivi.delete(k);
      this.ecartees.delete(k);
    }
    for (const p of vues) {
      const s = this._suivi.get(p.index) ?? { tenu: false, lache: -Infinity, demande: false };
      const tenu = p.buttons.some((b) => b.pressed);
      // C'est le relâchement qui compte : un appareil au bouton bloqué ne prend jamais de place.
      if (s.tenu && !tenu) {
        s.lache = t;
        s.demande = !prises().includes(p.index) && !this.ecartees.has(p.index);
      }
      s.tenu = tenu;
      this._suivi.set(p.index, s);
    }
    let change = false;
    const demandes = vues.filter((p) => this._suivi.get(p.index).demande && t - this._suivi.get(p.index).lache >= DOUBLE);
    // Une manette vue deux fois : on garde celle dont le navigateur connaît la disposition.
    demandes.sort((a, b) => (b.mapping === 'standard') - (a.mapping === 'standard') || a.index - b.index);
    for (const p of demandes) {
      const s = this._suivi.get(p.index);
      s.demande = false;
      if (this.ecartees.has(p.index)) continue;
      const pris = prises();
      if (pris.some((k) => Math.abs(this._suivi.get(k).lache - s.lache) < DOUBLE)) continue;
      const i = this.solo || !this.manette(0) ? 0 : this.manette(1) ? -1 : 1;
      if (i < 0) continue;
      if (this.places[1 - i]?.index === p.index) this.places[1 - i] = null;
      this.places[i] = { index: p.index, id: p.id };
      change = true;
    }
    return change;
  }

  /** Commandes du joueur i (0 ou 1), au format attendu par la logique. « Haut » éloigne de la caméra. */
  read(i) {
    const k = KEYS[i];
    let mx = (this.any(k.right) ? 1 : 0) - (this.any(k.left) ? 1 : 0);
    let my = (this.any(k.down) ? 1 : 0) - (this.any(k.up) ? 1 : 0);
    let pass = this.any(k.pass);
    let shoot = this.any(k.shoot);
    let steal = this.any(k.steal);
    let sw = this.any(k.sw);
    let skid = this.any(k.skid);
    let dodge = this.any(k.dodge);
    let check = this.any(k.check);
    let kneel = this.any(k.kneel);
    let line = this.any(k.line);
    let timeout = this.any(k.timeout);
    let pull = this.any(k.pull);
    let sprint = this.any(k.sprint);
    if (i === 0 && this.solo) {
      // Seul, le joueur 1 peut aussi se déplacer avec les flèches.
      const a = KEYS[1];
      mx += (this.any(a.right) ? 1 : 0) - (this.any(a.left) ? 1 : 0);
      my += (this.any(a.down) ? 1 : 0) - (this.any(a.up) ? 1 : 0);
      mx = Math.max(-1, Math.min(1, mx));
      my = Math.max(-1, Math.min(1, my));
    }
    const pad = this.manette(i);
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const b = (n) => !!pad.buttons[n]?.pressed;
      if (Math.hypot(ax, ay) > DEAD) {
        mx = ax;
        my = ay;
      } else if (b(12) || b(13) || b(14) || b(15)) {
        mx = (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
        my = (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
      }
      pass = pass || b(PAD.pass);
      shoot = shoot || b(PAD.shoot);
      if (this.simple) dodge = dodge || b(PAD.steal);
      else steal = steal || b(PAD.steal);
      sw = sw || b(PAD.sw);
      skid = skid || b(PAD.skid);
      dodge = dodge || b(PAD.dodge);
      check = check || b(PAD.check);
      kneel = kneel || b(PAD.kneel);
      line = line || b(PAD.line);
      timeout = timeout || b(PAD.timeout);
      sprint = sprint || b(PAD.sprint);
      // Sortir le gardien à la manette : LT et RT ensemble (tous les boutons sont pris). Tant que LT est tenu,
      // RT ne lance pas de charge : appuyer LT d'abord.
      if (b(PAD.kneel) && b(PAD.check)) {
        pull = true;
        check = this.any(k.check);
      }
      if (b(PAD.pause) && !this._startHeld[i]) this.pausePressed = true;
      this._startHeld[i] = b(PAD.pause);
      this.padUsed = this.padUsed || pad.buttons.some((x) => x.pressed) || Math.hypot(ax, ay) > DEAD;
    }
    if (i === 0 && this.again) {
      timeout = true;
      this.again = false;
    }
    const t = i === 0 ? this.tactile : null;
    if (t && !t.racine.hidden) {
      if (t.mx || t.my) {
        mx = t.mx;
        my = t.my;
      }
      shoot = shoot || t.tenus.tir;
      pass = pass || t.tenus.passe;
      dodge = dodge || t.tenus.geste;
    }
    return { mx, my, pass, shoot, steal, sw, skid, dodge, check, kneel, line, timeout, pull, sprint };
  }

  takePause() {
    const p = this.pausePressed || !!this.tactile?.takePause();
    this.pausePressed = false;
    return p;
  }

  /** Vibration de la manette i (avenant L3) : force de 0 à 1, durée en millisecondes. Sans effet si elle ne vibre pas. */
  vibrer(i, force, ms) {
    const pad = this.vibre && this.manette(i);
    if (pad) this.vibrerManette(pad.index, force, ms);
  }

  /** Vibration d'une manette par son emplacement, qu'elle ait un joueur ou non (essai sur la page « Manettes »). */
  vibrerManette(index, force, ms) {
    const act = this.liste().find((p) => p.index === index)?.vibrationActuator;
    if (!act?.playEffect) return;
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: force, weakMagnitude: Math.min(1, force * 1.4) }).catch(() => {});
  }

  padCount() {
    return this.liste().length;
  }
}
