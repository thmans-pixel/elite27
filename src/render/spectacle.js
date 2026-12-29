// Ambiance et moments forts (avenant O3) : faisceaux de lumière dans la poussière de la salle, lampe de but,
// projecteurs mobiles, confettis de la finale, entrée des équipes. Affichage seulement : rien ici ne touche au match.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HL, HW } from '../sim/geometry.js';
import { pointsMaterial } from './effets.js';

const N = 6; // faisceaux : quatre fixes, puis les deux projecteurs mobiles
const HAUT = 15; // hauteur des projecteurs
const FIXES = [[-15, -10], [-15, 10], [15, -10], [15, 10]];
/** jeu : force des faisceaux pendant le match (discrets, le palet passe avant) ; ralenti : aux plans bas ; salle : clarté gardée quand un but est fêté. */
const REGLAGE = {
  gymnase: { jeu: 0.1, ralenti: 0.4, salle: 0.8 },
  spectacle: { jeu: 0.22, ralenti: 0.7, salle: 0.45 },
};
const BUT_T = 4.2; // durée de la lampe et des projecteurs mobiles après un but, en secondes
const FORCE = 2100; // intensité d'un projecteur mobile quand un but est fêté
const CONFETTIS = 420;
const MOTES = 260;

/** Lumière renvoyée par la poussière, additionnée le long du regard jusqu'au premier objet rencontré. */
const FAISCEAUX = `
uniform sampler2D tProfondeur; uniform mat4 inv, monde; uniform vec3 oeil; uniform float temps;
uniform vec3 lieu[ ${N} ], axe[ ${N} ], teinte[ ${N} ]; uniform vec2 bord[ ${N} ]; varying vec2 vUv;
float h3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float b3( vec3 p ) {
  vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( h3( i ), h3( i + vec3( 1, 0, 0 ) ), f.x ), mix( h3( i + vec3( 0, 1, 0 ) ), h3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( h3( i + vec3( 0, 0, 1 ) ), h3( i + vec3( 1, 0, 1 ) ), f.x ), mix( h3( i + vec3( 0, 1, 1 ) ), h3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
void main() {
  vec4 q = inv * vec4( vec3( vUv, texture2D( tProfondeur, vUv ).x ) * 2.0 - 1.0, 1.0 );
  vec3 d = ( monde * vec4( q.xyz / q.w, 1.0 ) ).xyz - oeil;
  float l = min( length( d ), 60.0 ); d = normalize( d );
  float pas = l / 24.0, t = pas * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec3 s = vec3( 0.0 );
  for ( int i = 0; i < 24; i ++, t += pas ) {
    vec3 p = oeil + d * t, c = vec3( 0.0 );
    if ( p.y > ${HAUT.toFixed(1)} ) continue;
    for ( int k = 0; k < ${N}; k ++ ) {
      vec3 v = p - lieu[ k ]; float r = length( v );
      c += teinte[ k ] * smoothstep( bord[ k ].x, bord[ k ].y, dot( v, axe[ k ] ) / r ) / ( 1.0 + r * r * 0.012 );
    }
    s += c * ( 0.55 + 0.9 * b3( p * 0.7 + vec3( temps * 0.12, -temps * 0.05, temps * 0.08 ) ) );
  }
  gl_FragColor = vec4( s * pas * 0.03, 1.0 );
}`;

/** Entrée des équipes : instants (s) et trajet dans la moitié de l'équipe, de la porte du banc à l'alignement au centre. */
const ENTREE = { visiteurs: 1.6, local: 6.4, ecart: 0.42, vitesse: 8.5, jour: 15.2, fin: 18.2 };
const TRAJET = [[4, -11.2], [8, -9.4], [15, -7.6], [19.2, 0], [15, 7.4], [8, 9], [4, 7.6]];
const doux = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Spectacle {
  constructor(vue) {
    this.vue = vue;
    this.r = REGLAGE[vue.arena.finale ? 'spectacle' : 'gymnase'];
    this.niveau = 1; // clarté de la salle (1 : celle du match), lue par lumiere.js
    this.temps = 0;
    this.but = null; // but fêté : { t, side, couleur }
    this.part = 0;
    this.seed = 27;
    this.hdr = false;

    this.mobiles = [-1, 1].map((c) => {
      const s = new THREE.SpotLight(0xffffff, 0, 0, 0.17, 0.5, 2);
      s.position.set(c * 13, HAUT, 11);
      s.visible = false;
      vue.scene.add(s, s.target);
      return s;
    });
    this.rouge = new THREE.PointLight(0xff1a10, 0, 16, 1.6);
    this.rouge.visible = false;
    vue.scene.add(this.rouge);

    // Lampe de but : sur un mât derrière chaque cage, au ras du filet de protection.
    this.lampes = [-1, 1].map((side) => {
      const g = new THREE.Group();
      const socle = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.6 });
      const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2, 8), socle);
      mat.position.y = 2;
      const pied = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.1, 16), socle);
      pied.position.y = 3.02;
      const verre = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.12, 4, 16), new THREE.MeshStandardMaterial({ color: 0x7a0c08, roughness: 0.25, emissive: 0xff2010, emissiveIntensity: 0.05 }));
      verre.position.y = 3.2;
      g.add(mat, pied, verre);
      g.position.set(side * (HL + 0.3), 0, 0);
      g.visible = false;
      vue.scene.add(g);
      return { side, g, verre: verre.material };
    });

    // Confettis : seulement dans la salle de la finale.
    if (vue.arena.finale) {
      this.confettis = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.16), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), CONFETTIS);
      this.confettis.frustumCulled = false;
      this.grains = Array.from({ length: CONFETTIS }, () => ({ x: 0, y: -5, z: 0, vx: 0, vz: 0, v: 1, a: 0, b: 0, w: 0, vie: 0 }));
      const c = new THREE.Color(1, 1, 1);
      for (let i = 0; i < CONFETTIS; i++) this.confettis.setColorAt(i, c);
      this.confettis.visible = false;
      vue.scene.add(this.confettis);
      this.poser();
    }

    // Grains de poussière éclairés, visibles aux plans bas.
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(MOTES * 3);
    for (let i = 0; i < MOTES; i++) pos.set([(this.rnd() - 0.5) * 2 * HL, 0.4 + this.rnd() * 7, (this.rnd() - 0.5) * 2 * HW], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MOTES * 3).fill(0.22), 3));
    this.motes = new THREE.Points(g, pointsMaterial(0xfff4e0, 0.045));
    this.motes.frustumCulled = false;
    this.motes.visible = false;
    vue.scene.add(this.motes);
  }

  /** Hasard propre à l'affichage. */
  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** q : ligne de QUALITY (view.js). q.faisceaux : taille de leur image, en part de l'écran. */
  regler(q) {
    this.hdr = !!q.hdr;
    this.part = q.hdr ? (q.faisceaux ?? 0) : 0;
    for (const s of this.mobiles) s.visible = this.part > 0;
    this.rouge.visible = this.part > 0;
    for (const l of this.lampes) l.g.visible = this.hdr;
    if (this.confettis) this.confettis.visible = this.hdr;
    if (!this.hdr) {
      this.but = this.enAttente = null;
      this.niveau = 1;
    }
    if (!this.part && this.entree) this.finirEntree();
    if (!this.part) return void this.liberer();
    if (this.image) return;
    this.image = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const v3 = () => Array.from({ length: N }, () => new THREE.Vector3());
    this.passe = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tProfondeur: { value: null }, inv: { value: new THREE.Matrix4() }, monde: { value: new THREE.Matrix4() }, oeil: { value: new THREE.Vector3() }, temps: { value: 0 }, lieu: { value: v3() }, axe: { value: v3() }, teinte: { value: v3() }, bord: { value: Array.from({ length: N }, () => new THREE.Vector2(1, 1.1)) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
      fragmentShader: FAISCEAUX, toneMapped: false, depthTest: false, depthWrite: false,
    }));
    const u = this.passe.material.uniforms;
    FIXES.forEach(([x, z], i) => {
      u.lieu.value[i].set(x, HAUT, z);
      u.axe.value[i].set(x * 0.45, 0, z * -0.1).sub(u.lieu.value[i]).normalize();
      u.bord.value[i].set(Math.cos(0.34), Math.cos(0.2));
    });
  }

  taille(l, h) {
    if (this.part) this.image.setSize(Math.max(1, Math.round(l * this.part)), Math.max(1, Math.round(h * this.part)));
  }

  liberer() {
    if (!this.image) return;
    this.image.dispose();
    this.passe.material.dispose();
    this.image = null;
  }

  // ---------------------------------------------------------------- but

  onEvent(e) {
    if (!this.hdr) return;
    const s = this.vue.state;
    if (e.type === 'goal') this.feter(e.team, s.teams[e.team].dir);
    else if (e.type === 'shootoutShot' && e.goal) this.feter(e.team, Math.sign(s.puck.x) || 1);
    else if (e.type === 'final' && this.confettis) {
      const t = s.score[0] === s.score[1] ? -1 : s.score[0] > s.score[1] ? 0 : 1;
      this.lancer(t, 0, CONFETTIS, HL - 3);
    }
  }

  feter(team, side) {
    const c = new THREE.Color(this.vue.kits[team]?.maillot ?? '#ffffff');
    // Lumière teintée aux couleurs du club, jamais assez sombre pour éteindre la piste.
    this.but = { t: 0, side, team, couleur: c.lerp(new THREE.Color(1, 1, 1), 0.35) };
    if (this.confettis) this.lancer(team, side * 13, 260, 9);
  }

  /** Au ralenti, la fête attend : elle repart quand le palet passe la ligne. */
  attendre() {
    this.enAttente = this.but && { team: this.but.team, side: this.but.side };
    this.but = null;
    if (this.grains) for (const g of this.grains) g.vie = 0;
  }

  ligne(palet) {
    if (!this.enAttente || palet * this.enAttente.side < HL - 3.8) return;
    this.feter(this.enAttente.team, this.enAttente.side);
    this.enAttente = null;
  }

  lancer(team, cx, n, large) {
    const k = this.vue.kits[team];
    const couleurs = [k?.maillot ?? '#ffffff', k?.casque ?? '#ffffff', '#ffffff', '#f2c230'].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      Object.assign(this.grains[i], { x: cx + (this.rnd() - 0.5) * 2 * large, y: 6 + this.rnd() * 5, z: (this.rnd() - 0.5) * 2 * (HW - 1), vx: (this.rnd() - 0.5) * 1.2, vz: (this.rnd() - 0.5) * 1.2, v: 2.2 + this.rnd() * 1.6, a: this.rnd() * 6, b: this.rnd() * 6, w: 3 + this.rnd() * 5, vie: 6 });
      this.confettis.setColorAt(i, couleurs[i % couleurs.length]);
    }
    this.confettis.instanceColor.needsUpdate = true;
  }

  poser() {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    this.grains.forEach((g, i) => {
      const auSol = g.y <= 0.015;
      e.set(auSol ? -Math.PI / 2 : g.a, g.b, 0);
      m.compose(p.set(g.x, g.vie > 0 ? g.y : -5, g.z), q.setFromEuler(e), s.setScalar(Math.max(0.001, Math.min(1, g.vie / 0.6))));
      this.confettis.setMatrixAt(i, m);
    });
    this.confettis.instanceMatrix.needsUpdate = true;
  }

  /** À chaque image. jeu : le palet est en jeu, plus aucun confetti ne doit rester sur la piste. */
  update(dt, { jeu = false, bas = false } = {}) {
    this.temps += dt;
    this.bas = bas;
    this.motes.visible = this.part > 0 && bas;
    if (this.motes.visible) {
      this.motes.position.set(Math.sin(this.temps * 0.21) * 0.8, Math.sin(this.temps * 0.13) * 0.3, Math.cos(this.temps * 0.17) * 0.8);
    }
    if (this.grains?.some((g) => g.vie > 0)) {
      for (const g of this.grains) {
        if (g.vie <= 0) continue;
        g.vie -= dt;
        if (jeu) g.vie = Math.min(g.vie, 0.5);
        if (g.y > 0.015) {
          g.y = Math.max(0.012, g.y - g.v * dt);
          g.x += (g.vx + Math.sin(g.a) * 0.7) * dt;
          g.z += g.vz * dt;
          g.a += g.w * dt;
          g.b += g.w * 0.6 * dt;
        }
      }
      this.poser();
    }
    if (this.entree) return;
    const b = this.but;
    if (b && (b.t += dt) > BUT_T) this.but = null;
    const k = this.but ? doux(0, 0.25, b.t) * (1 - doux(BUT_T - 1, BUT_T, b.t)) * (jeu ? 0.3 : 1) : 0;
    // Sans projecteurs mobiles (qualité moyenne), la salle baisse à peine : rien ne la rééclairerait.
    this.niveau = 1 - (1 - (this.part ? this.r.salle : 0.85)) * k;
    // Tour de lampe lent (1,5 par seconde) et adouci : pas de clignotement brusque.
    const tour = 0.55 + 0.45 * Math.sin(this.temps * 9.4);
    for (const l of this.lampes) l.verre.emissiveIntensity = b && l.side === b.side ? 0.05 + (this.part ? 9 : 2.5) * k * tour : 0.05;
    this.rouge.intensity = 55 * k * tour;
    if (b) this.rouge.position.set(b.side * (HL - 0.4), 3.1, 0);
    this.mobiles.forEach((s, i) => {
      s.intensity = FORCE * k;
      if (!b) return;
      s.color.copy(b.couleur);
      const t = b.t * 1.5 + i * Math.PI;
      s.target.position.set(b.side * 9 + Math.sin(t) * 11, 0, Math.sin(t * 0.7 + 1) * 8);
    });
  }

  /** Calcule l'image des faisceaux d'après la profondeur de la scène. */
  dessiner(r, camera, profondeur, teinte) {
    const u = this.passe.material.uniforms;
    u.tProfondeur.value = profondeur;
    u.inv.value.copy(camera.projectionMatrixInverse);
    u.monde.value.copy(camera.matrixWorld);
    u.oeil.value.setFromMatrixPosition(camera.matrixWorld);
    u.temps.value = this.temps;
    const f = (this.bas ? this.r.ralenti : this.r.jeu) * this.niveau;
    const c = new THREE.Color(teinte);
    for (let i = 0; i < 4; i++) u.teinte.value[i].set(c.r, c.g, c.b).multiplyScalar(f);
    this.mobiles.forEach((s, i) => {
      const k = i + 4;
      u.lieu.value[k].copy(s.position);
      u.axe.value[k].copy(s.target.position).sub(s.position).normalize();
      u.bord.value[k].set(Math.cos(s.angle), Math.cos(s.angle * 0.5));
      u.teinte.value[k].set(s.color.r, s.color.g, s.color.b).multiplyScalar((s.intensity / FORCE) * (this.entree ? 2.2 : this.bas ? 1.8 : 1.1));
    });
    r.setRenderTarget(this.image);
    this.passe.render(r);
  }

  // ---------------------------------------------------------------- entrée des équipes (finale)

  /** Prépare l'entrée : des copies des joueurs, que le match ne voit jamais. */
  commencerEntree() {
    if (!this.part || !this.confettis) return false; // sans projecteurs mobiles, la salle éteinte serait noire
    const s = this.vue.state;
    const rang = [0, 0];
    const files = s.players.map((p) => p).sort((a, b) => b.goalie - a.goalie || a.id - b.id);
    const joueurs = s.players.map((p) => ({ ...p, status: 'rink', x: 0, y: 0, vx: 0, vy: 0, turn: 0, stun: 0, charge: 0, down: 0, skid: false, back: false, checkT: 0, kneeling: false, dodgeT: 0, save: null, breath: 1, pull: p.goalie ? 1 : 0 }));
    const n = s.players.filter((p) => p.team === 0).length;
    const courses = files.map((p) => {
      const cote = -s.teams[p.team].dir;
      const i = rang[p.team]++;
      const place = new THREE.Vector3(cote * 3.6, 0, -5.6 + (11.2 * i) / Math.max(1, n - 1));
      const c = new THREE.CatmullRomCurve3([...TRAJET.map(([x, z]) => new THREE.Vector3(cote * x, 0, z)), place]);
      c.arcLengthDivisions = 120;
      return { p: joueurs[p.id], cote, c, l: c.getLength(), s: 0, depart: ENTREE[p.team === 0 ? 'local' : 'visiteurs'] + i * ENTREE.ecart, tete: i === 0 };
    });
    for (const j of joueurs) j.status = 'bench';
    this.entree = { t: 0, joueurs, courses, vu: -1 };
    this.but = null;
    this.rouge.intensity = 0;
    return true;
  }

  finirEntree() {
    this.entree = null;
    this.niveau = 1;
    this.mobiles.forEach((s, i) => {
      s.intensity = 0;
      s.angle = 0.17;
      s.position.set(i ? 13 : -13, HAUT, 11);
    });
  }

  /** Avance l'entrée. Renvoie l'équipe à annoncer quand elle change (1 : visiteurs, 0 : équipe qui reçoit, 2 : les deux). */
  avancerEntree(dt) {
    const e = this.entree;
    dt = Math.max(0, dt); // la première image d'un match peut porter un temps négatif
    e.t += dt;
    const p = new THREE.Vector3();
    const d = new THREE.Vector3();
    for (const k of e.courses) {
      const j = k.p;
      if (e.t < k.depart) continue;
      j.status = 'rink';
      const reste = k.l - k.s;
      const v = Math.min(ENTREE.vitesse, Math.sqrt(6 * Math.max(0, reste)) + 0.15, 2 + (e.t - k.depart) * 6);
      k.s = Math.min(k.l, k.s + v * dt);
      k.c.getPointAt(k.s / k.l, p);
      k.c.getTangentAt(k.s / k.l, d);
      const arrive = k.l - k.s < 0.05;
      const vise = arrive ? (k.cote > 0 ? Math.PI : 0) : Math.atan2(d.z, d.x);
      let ecart = Math.atan2(Math.sin(vise - (j.face ?? vise)), Math.cos(vise - (j.face ?? vise)));
      if (!k.vu) {
        j.face = vise;
        ecart = 0;
        k.vu = true;
      }
      const tour = arrive ? ecart * Math.min(1, dt * 5) : ecart;
      j.face += tour;
      j.turn = dt > 0 && !arrive ? tour / dt : 0;
      j.x = p.x;
      j.y = p.z;
      j.vx = arrive ? 0 : d.x * v;
      j.vy = arrive ? 0 : d.z * v;
      if (j.goalie) j.pull = arrive ? 0 : 1;
    }
    // Lumières (placées de côté, pour que le cône se dessine sans voiler les joueurs) : salle éteinte, une poursuite par équipe, puis le jour revient.
    const jour = doux(ENTREE.jour, ENTREE.fin - 0.8, e.t);
    this.niveau = 0.07 + 0.93 * jour;
    this.mobiles.forEach((s, i) => {
      const t = i === 0 ? 1 : 0;
      const tete = e.courses.filter((k) => k.p.team === t && k.p.status === 'rink');
      const suivis = tete.filter((k) => k.l - k.s > 0.05);
      const sur = (suivis.length ? suivis : tete).slice(0, 3);
      const cote = -this.vue.state.teams[t].dir;
      s.position.set(cote * 1, HAUT, -13);
      if (sur.length) {
        const x = sur.reduce((a, k) => a + k.p.x, 0) / sur.length;
        const z = sur.reduce((a, k) => a + k.p.y, 0) / sur.length;
        const a = Math.min(1, dt * 10);
        s.target.position.x += (x - s.target.position.x) * a;
        s.target.position.z += (z - s.target.position.z) * a;
      } else s.target.position.set(Math.sin(e.t * 1.1 + i * 2.6) * 14, 0, Math.sin(e.t * 0.8 + i) * 8 - 2);
      s.angle = 0.19;
      s.color.set(this.vue.kits[t].maillot).lerp(new THREE.Color(1, 1, 1), 0.6);
      s.intensity = (sur.length ? 2100 : 900) * doux(0, 0.8, e.t) * (1 - jour);
    });
    const vu = e.t >= ENTREE.jour ? 2 : e.t >= ENTREE.local - 0.3 ? 0 : e.t >= ENTREE.visiteurs - 0.3 ? 1 : -1;
    const annonce = vu !== e.vu ? vu : -1;
    e.vu = vu;
    e.fini = e.t >= ENTREE.fin;
    return annonce;
  }

  /** Plans de l'entrée : au ras de la piste devant l'équipe qui arrive, puis la salle entière. Renvoie la distance de netteté. */
  cadrer(camera) {
    const e = this.entree;
    const t = e.vu;
    if (t === 2 || t === -1) {
      const k = t === 2 ? doux(ENTREE.jour, ENTREE.fin, e.t) : 0;
      camera.position.set(t === 2 ? 6 - k * 6 : -12 + e.t * 1.5, t === 2 ? 2.4 + k * 5 : 3.2, t === 2 ? 12 + k * 3 : 10.5);
      camera.lookAt(0, t === 2 ? 1.6 - k * 0.6 : 3, t === 2 ? 0 : -6);
      return 13;
    }
    const cote = -this.vue.state.teams[t].dir;
    const k = e.t - ENTREE[t === 0 ? 'local' : 'visiteurs'];
    // Le regard suit la tête de file, et la caméra glisse à la rencontre de l'équipe.
    const tete = e.courses.find((c) => c.tete && c.p.team === t).p;
    const x = tete.status === 'rink' ? tete.x : cote * 4;
    const z = tete.status === 'rink' ? tete.y : -11;
    e.vise ??= new THREE.Vector3(x, 1.1, z);
    if (e.cadre !== t) e.vise.set(cote * 5, 1.1, -10);
    e.cadre = t;
    e.vise.lerp(new THREE.Vector3(x, 1.1, z), 0.09);
    camera.position.set(cote * (5.5 + k * 0.35), 1.7 + k * 0.12, 1.5 + k * 0.5);
    camera.lookAt(e.vise);
    return camera.position.distanceTo(e.vise);
  }
}
