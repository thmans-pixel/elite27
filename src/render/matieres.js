// Matières et public (avenant O4) : tissu des maillots, liseré de lumière, casques et visières vernis, plexiglas de la
// salle de la finale, écharpes et téléphones des tribunes. Affichage seulement : rien ici ne touche au match.
import * as THREE from 'three';
import { pointsMaterial } from './effets.js';

/** liseré : lumière des projecteurs accrochée aux contours ; vernis : reflets de la salle sur casques et visières ; gradins : lumière de la piste sur le public. */
const REGLAGE = {
  gymnase: { lisere: 0.2, vernis: 0.7, gradins: 0.12 },
  spectacle: { lisere: 0.42, vernis: 0.55, gradins: 0.5 },
};
const TISSU = /^M_(Joueur|Gardien|Arbitre)$/;
const VERNIS = /^M_(Casque|Visiere)/;
const TELEPHONES = 0.34; // part du public qui a son téléphone à la main

/** Filet technique : de petites mailles en quinconce, effacées dès qu'elles ne se distinguent plus à l'écran. */
const MAILLES = `
{
  vec2 g = vMapUv * vec2( 420.0, 420.0 ), e = fwidth( g );
  g.x += 0.5 * mod( floor( g.y ), 2.0 );
  float net = 1.0 - smoothstep( 0.25, 0.7, max( e.x, e.y ) );
  float trou = 1.0 - smoothstep( 0.16, 0.34, length( fract( g ) - 0.5 ) );
  #ifdef ZONE_TISSU
  net *= clamp( ( texture2D( uMasque, vMapUv ).r + texture2D( uMasque, vMapUv ).g ) * 2.0, 0.0, 1.0 );
  #endif
  diffuseColor.rgb *= 1.0 + net * ( 0.05 - 0.3 * trou );
}`;
const LISERE = `
{
  // Lumière rasante venue du haut : elle détache la silhouette du sol sans éclaircir le maillot lui-même.
  vec3 hautVue = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  float bord = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 3.5 );
  outgoingLight += uLisere * bord * ( 0.3 + 0.7 * clamp( dot( normal, hautVue ) + 0.45, 0.0, 1.0 ) ) * ( 0.45 + diffuseColor.rgb );
}
#include <opaque_fragment>`;

/** Plexiglas : presque invisible de face, il renvoie la salle en vue rasante ; rayures fines et traces de chocs. */
const PLEXI = `
{
  vec2 r = vec2( vPlexi.x + vPlexi.z, vPlexi.y );
  float rayure = 0.0;
  for ( int i = 0; i < 3; i ++ ) {
    float a = 0.35 + float( i ) * 1.1, k = 3.0 + float( i );
    vec2 q = vec2( cos( a ) * r.x + sin( a ) * r.y, cos( a ) * r.y - sin( a ) * r.x ) * vec2( 2.2, k * 1.7 );
    vec2 c = floor( q ); float h = fract( sin( dot( c, vec2( 41.3, 289.1 ) ) ) * 43758.5453 );
    float l = abs( fract( q.y ) - 0.2 - 0.6 * h ), w = fwidth( q.y );
    rayure += step( 0.72, h ) * ( 1.0 - smoothstep( 0.0, w + 0.002, l ) ) * smoothstep( 0.0, 0.25, fract( q.x ) ) * smoothstep( 1.0, 0.6, fract( q.x ) ) * min( 1.0, 0.02 / w );
  }
  float rasant = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 4.0 );
  // Voile clair en biais, comme la lumière des projecteurs qui glisse sur chaque panneau.
  float voile = smoothstep( 0.55, 1.0, sin( ( r.x + r.y * 0.55 ) * 2.1 ) ) * smoothstep( 1.0, 2.9, vPlexi.y );
  vec3 reflet = totalSpecular * ( 0.6 + 1.5 * rasant ) + uLisere * ( 0.05 * rayure + 0.045 * voile + 0.14 * rasant );
  float a = clamp( 0.035 + max( reflet.r, max( reflet.g, reflet.b ) ), 0.0, 0.45 );
  outgoingLight = ( vec3( 0.02, 0.03, 0.035 ) * 0.035 + reflet ) / a;
  diffuseColor.a = a;
}
#include <opaque_fragment>`;

export class Matieres {
  constructor(vue) {
    this.vue = vue;
    this.finale = !!vue.arena.finale;
    this.r = REGLAGE[this.finale ? 'spectacle' : 'gymnase'];
    this.on = false;
    this.niveau = 1;
    this.u = { uLisere: { value: new THREE.Color() } };
    this.teinte = new THREE.Color(this.finale ? 0xe9f1ff : 0xfff1dc);
    this.vernis = [];
    this.vitres = [];
    this.vues = new Set();
    if (this.finale) {
      // Protections de la salle de la finale : du plexiglas à la place du filet (le gymnase garde ses filets).
      vue.scene.traverse((o) => o.isMesh && o.material.name === 'M_Filet' && !/Cage/.test(o.name) && this.vitres.push({ o, filet: o.material, plexi: null }));
    }
    if (vue.crowd.lots) this.tribune(vue.crowd);
  }

  /** Ajoute grain, liseré ou vernis à une matière, sans défaire la teinte que perso.js y a mise. */
  enrichir(m) {
    if (this.vues.has(m)) return;
    this.vues.add(m);
    const tissu = TISSU.test(m.name);
    const avant = m.onBeforeCompile;
    const cle = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => {
      avant.call(m, sh, r);
      if (!this.on) return;
      Object.assign(sh.uniforms, this.u);
      if (sh.uniforms.uMasque) sh.fragmentShader = '#define ZONE_TISSU\n' + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLisere;').replace('#include <opaque_fragment>', LISERE);
      // Après la teinte du club, qui occupe la place de map_fragment.
      if (tissu) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', MAILLES + '\n#include <color_fragment>');
    };
    m.customProgramCacheKey = () => cle + (this.on ? (tissu ? '-tissu' : '-lisere') : '');
    if (VERNIS.test(m.name)) this.vernis.push({ m, r: m.roughness });
  }

  /** q : ligne de QUALITY (view.js). q.matieres : tout ce lot, ou rien. */
  regler(q) {
    const on = !!q.hdr && !!q.matieres;
    const { vue } = this;
    for (const f of [...(vue.figs ?? []), ...(vue.referees ?? []).map((r) => r.fig)]) f.traverse((o) => o.isMesh && !Array.isArray(o.material) && (TISSU.test(o.material.name) || VERNIS.test(o.material.name)) && this.enrichir(o.material));
    this.on = on;
    for (const m of this.vues) m.needsUpdate = true;
    for (const { m, r } of this.vernis) {
      m.roughness = on ? Math.min(r, 0.14) : r;
      m.envMap = on ? vue.envMap : null;
    }
    for (const v of this.vitres) {
      if (on) v.plexi ??= this.plexi();
      v.o.material = on ? v.plexi : v.filet;
      v.o.castShadow = !on;
    }
    if (this.echarpes) for (const e of this.echarpes) e.visible = on;
    if (this.tels) this.tels.visible = on;
    for (const m of this.publics ?? []) m.userData.public.uLueur.value.setScalar(0);
    vue.crowd.active = true;
    this.niveau = -1; // à recalculer
    this.moduler(1);
  }

  plexi() {
    const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.08, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMap: this.vue.envMap });
    m.name = 'M_Plexi';
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = 'varying vec3 vPlexi;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvPlexi = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = 'varying vec3 vPlexi; uniform vec3 uLisere;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', PLEXI);
    };
    return m;
  }

  /** Suit la clarté de la salle (Lumiere.moduler) : dans le noir, ni liseré ni reflets. */
  moduler(k) {
    if (k === this.niveau) return;
    this.niveau = k;
    this.u.uLisere.value.copy(this.teinte).multiplyScalar(this.on ? this.r.lisere * k : 0);
    for (const { m } of this.vernis) m.envMapIntensity = this.r.vernis * k;
    for (const v of this.vitres) if (v.plexi) v.plexi.envMapIntensity = 1.1 * k;
    for (const m of this.publics ?? []) m.userData.public.uLueur.value.copy(this.teinte).multiplyScalar(this.on ? this.r.gradins * k : 0);
  }

  // ---------------------------------------------------------------- public

  /** Écharpes des supporters et, à la finale, téléphones allumés. */
  tribune(crowd) {
    this.crowd = crowd;
    this.publics = crowd.lots.map((l) => l.meshes[0].material);
    const kits = this.vue.kits;
    this.porteurs = crowd.people.map((p, i) => ({ p, i })).filter(({ p }) => p.side !== 'neutral' && p.lively < 0.5);
    // Écharpe nouée (cou et deux pans) et écharpe tendue à bout de bras.
    const cou = new THREE.TorusGeometry(0.135, 0.055, 7, 16).rotateX(Math.PI / 2 + 0.25).scale(1, 1.2, 1);
    const pan = (x, l) => new THREE.BoxGeometry(0.1, l, 0.035, 1, 6).rotateX(-0.12).translate(x, -l / 2, 0.19);
    const nouee = fusion([cou, pan(-0.065, 0.4), pan(0.06, 0.32)]);
    const tendue = fusion([new THREE.BoxGeometry(0.86, 0.15, 0.02, 12, 1)]);
    const mat = new THREE.MeshLambertMaterial();
    mat.name = 'M_Echarpe';
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPos = position;');
      sh.fragmentShader = 'varying vec3 vPos;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        // Rayures blanches : en travers des pans, et le long de l'écharpe tendue.
        float raie = abs( vPos.x ) > 0.16 || vPos.z < 0.05 ? vPos.x : vPos.y;
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.55 ), step( 0.5, fract( raie * 6.0 + 0.25 ) ) );`);
    };
    this.echarpes = [nouee, tendue].map((g) => {
      const m = new THREE.InstancedMesh(g, mat, this.porteurs.length);
      const c = new THREE.Color();
      this.porteurs.forEach(({ p }, j) => {
        c.set(kits[p.side === 'home' ? 0 : 1].maillot);
        // Une écharpe blanche rayée de blanc ne se verrait pas : elle prend la couleur sombre du club.
        if (c.r + c.g + c.b > 2) c.set(kits[p.side === 'home' ? 0 : 1].numero ?? '#222222');
        m.setColorAt(j, c);
      });
      m.frustumCulled = false;
      m.visible = false;
      this.vue.scene.add(m);
      return m;
    });
    // Où sont le cou et les mains dans chaque pose figée : mesuré sur les silhouettes elles-mêmes.
    this.reperes = crowd.lots.map((l) => l.meshes.map((m, k) => (k === 2 ? { ...mesurer(m.geometry, 0), cou: mesurerCou(l.meshes[2].geometry) } : { cou: mesurerCou(m.geometry) })));
    if (this.finale) {
      this.mains = crowd.people.map((p, i) => ({ p, i })).filter(({ p }) => (p.phase * 7.3) % 1 < TELEPHONES);
      const g = new THREE.BufferGeometry();
      const n = this.mains.length;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      this.tels = new THREE.Points(g, pointsMaterial(0xffffff, 0.24));
      this.tels.frustumCulled = false;
      this.tels.visible = false;
      this.vue.scene.add(this.tels);
    }
  }

  /** Objets à cacher avec le public dans le reflet de la piste (qualité haute). */
  get objets() {
    return [...(this.echarpes ?? []), ...(this.tels ? [this.tels] : [])];
  }

  /** À chaque image, après Crowd.update. `noir` : la salle est éteinte, tous les téléphones sont levés ; `bouge` : le public vient d'être redessiné. */
  animer(time, noir, bouge) {
    if (!this.on || !this.crowd) return;
    const c = this.crowd;
    // Les écharpes ne bougent qu'avec le public : rien à refaire tant qu'il est assis.
    if (bouge || !this.pose) {
      this.pose = true;
      const m = new THREE.Matrix4();
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      this.porteurs.forEach(({ p, i }, j) => {
        const vu = i < c.shown;
        const pose = p.pose ?? 0;
        const r = this.reperes[p.type][pose];
        const hop = p.hop ?? 0;
        const tend = pose === 2 && p.lively < 0.35;
        this.echarpes[0].setMatrixAt(j, vu && !tend ? m.makeTranslation(p.x + r.cou.x, p.y + r.cou.y + hop, p.z + r.cou.z) : zero);
        this.echarpes[1].setMatrixAt(j, vu && tend ? m.makeTranslation(p.x + r.x, p.y + r.y + hop, p.z + r.z) : zero);
      });
      for (const e of this.echarpes) e.instanceMatrix.needsUpdate = true;
    }
    if (!this.tels) return;
    const pos = this.tels.geometry.attributes.position.array;
    const col = this.tels.geometry.attributes.color.array;
    this.leve = (this.leve ?? 0) + ((noir ? 1 : 0) - (this.leve ?? 0)) * 0.05;
    this.mains.forEach(({ p, i }, j) => {
      const bras = Math.sin(time * 1.6 + p.x * 0.5) * 0.14 * this.leve; // balancés ensemble, par vagues
      pos[j * 3] = p.x + 0.16 + bras;
      pos[j * 3 + 1] = i < c.shown ? p.y + 0.95 + 0.55 * this.leve : -10;
      pos[j * 3 + 2] = p.z + 0.42;
      // En jeu, un téléphone sur quatre ; l'écran se rallume et s'éteint lentement.
      const seul = p.lively < 0.3 ? 0.8 * (0.5 + 0.5 * Math.sin(time * 0.35 + p.phase)) : 0;
      const a = seul + (0.9 - seul) * this.leve;
      col[j * 3] = a * 0.86;
      col[j * 3 + 1] = a * 0.94;
      col[j * 3 + 2] = a;
    });
    this.tels.geometry.attributes.position.needsUpdate = this.tels.geometry.attributes.color.needsUpdate = true;
  }
}

/** Réunit des géométries simples (position, normale, index) en une seule. */
function fusion(gs) {
  const pos = [];
  const nor = [];
  const idx = [];
  for (const g of gs) {
    const n = pos.length / 3;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (const i of g.index.array) idx.push(i + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Centre des points les plus hauts d'une silhouette : les mains, bras levés. */
function mesurer(g, sous) {
  const p = g.attributes.position;
  g.computeBoundingBox();
  const haut = g.boundingBox.max.y - sous;
  let x0 = 1e9;
  let x1 = -1e9;
  let z = 0;
  let n = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < haut - 0.12) continue;
    x0 = Math.min(x0, p.getX(i));
    x1 = Math.max(x1, p.getX(i));
    z += p.getZ(i);
    n++;
  }
  return { x: (x0 + x1) / 2, y: haut - 0.06, z: z / n };
}

/** Le cou : la tranche la plus étroite du corps, autour de l'axe, entre les épaules et le crâne. */
function mesurerCou(g) {
  const p = g.attributes.position;
  let haut = -1e9;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.07) haut = Math.max(haut, p.getY(i));
  let mieux = { l: 1e9, y: haut - 0.27, z: 0 };
  for (let y = haut - 0.34; y < haut - 0.18; y += 0.02) {
    let z0 = 1e9;
    let z1 = -1e9;
    let l = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - y) > 0.025 || Math.abs(p.getX(i)) > 0.12) continue;
      l = Math.max(l, Math.abs(p.getX(i)));
      z0 = Math.min(z0, p.getZ(i));
      z1 = Math.max(z1, p.getZ(i));
    }
    if (l > 0 && l < mieux.l) mieux = { l, y, z: (z0 + z1) / 2 };
  }
  return { x: 0, y: mieux.y - 0.02, z: mieux.z };
}
