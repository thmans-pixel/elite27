// La piste (avenant O2) : reflets planaires, relief et brillance des dalles, traces de roues. Affichage seulement.
// La scène est dessinée une seconde fois, vue en miroir sous le sol, dans une image plus petite que l'écran ; la
// matière de la piste la relit, très floutée et peu marquée : ce sont des dalles de PVC, satinées, pas un sol verni.
import * as THREE from 'three';
import { HL, HW } from '../sim/geometry.js';

const DALLE = 0.305; // mètres : pas du quadrillage dessiné sur T_Piste, joints alignés sur les bords de la piste
const CALQUE = 1; // objets vus seulement dans le reflet
const MAT = 0.82; // rugosité du PVC : les projecteurs n'y font pas de tache brillante
const TRACE_N = 48; // segments de roue au plus par image
/** Reflet : force d'ensemble et éclat des rampes de la salle, qui n'existent que dans le reflet. */
const REFLET = {
  gymnase: { force: 0.32, rampe: 1.1, teinte: 0xfff1dc },
  spectacle: { force: 0.36, rampe: 1.5, teinte: 0xe9f1ff },
};

const VERTEX = `
uniform mat4 mReflet; varying vec4 vReflet; varying vec3 vSol;
`;
const FRAGMENT = `
uniform sampler2D tReflet, tTraces; uniform float reflet; varying vec4 vReflet; varying vec3 vSol;
float hachage( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1137 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
float bruit( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hachage( i ), hachage( i + vec2( 1, 0 ) ), f.x ), mix( hachage( i + vec2( 0, 1 ) ), hachage( i + vec2( 1, 1 ) ), f.x ), f.y );
}
`;
// Avant la lumière : les traces ternissent la couleur du sol.
const COULEUR = `
vec2 trace = vec2( 0.0 );
float surPiste = step( abs( vSol.x ), ${HL.toFixed(1)} ) * step( abs( vSol.z ), ${HW.toFixed(1)} );
{
  trace = ( 1.0 - exp( -2.2 * texture2D( tTraces, vec2( vSol.x / ${(2 * HL).toFixed(1)}, vSol.z / ${(2 * HW).toFixed(1)} ) + 0.5 ).rg ) ) * surPiste;
  diffuseColor.rgb *= 1.0 - 0.1 * trace.r - 0.42 * trace.g;
}`;
const LUMIERE = `
{
  vec2 d = ( vSol.xz + vec2( ${HL.toFixed(1)}, ${HW.toFixed(1)} ) ) / ${DALLE};
  vec2 n = floor( d ), f = abs( fract( d ) - 0.5 );
  // Le relief s'efface au loin, là où une dalle ne fait plus que quelques pixels.
  float net = surPiste * ( 1.0 - smoothstep( 0.12, 0.45, max( fwidth( d.x ), fwidth( d.y ) ) ) );
  float joint = smoothstep( 0.44, 0.49, max( f.x, f.y ) ) * net;
  // D'une dalle à l'autre, le satiné varie un peu ; l'usure le ternit par zones.
  float usure = ( 0.8 + 0.4 * bruit( vSol.xz * 0.55 ) ) * ( 1.0 + 0.24 * ( hachage( n ) - 0.5 ) * net );
  vec2 uvR = vReflet.xy / vReflet.w;
  vec3 r = vec3( 0.0 ); float poids = 0.0;
  // Flou large, étiré vers le bas comme sur toute surface mate : on devine des couleurs, jamais une image nette.
  for ( int i = -3; i <= 3; i ++ ) for ( int j = -2; j <= 2; j ++ ) {
    float g = exp( -0.2 * float( i * i ) - 0.4 * float( j * j ) );
    r += g * min( textureLod( tReflet, uvR + vec2( float( j ) * 0.011, float( i ) * 0.026 ), 3.2 ).rgb, vec3( 2.0 ) );
    poids += g;
  }
  float rasant = 1.0 - max( dot( normalize( cameraPosition - vSol ), vec3( 0.0, 1.0, 0.0 ) ), 0.0 );
  float k = reflet * ( 0.12 + 0.88 * pow( rasant, 4.0 ) ) * usure * ( 1.0 - 0.7 * joint ) * ( 1.0 - 0.3 * trace.r - 0.6 * trace.g );
  outgoingLight = outgoingLight * ( 1.0 - 0.07 * joint - 0.3 * k ) + r / poids * k;
}
#include <opaque_fragment>`;

export class Piste {
  constructor(vue) {
    this.vue = vue;
    this.part = 0; // taille du reflet, en part de l'image (0 : aucun reflet)
    this.sols = [];
    vue.scene.traverse((o) => o.isMesh && o.material.name === 'M_Piste' && this.sols.push(o));
    this.miroir = new THREE.PerspectiveCamera();
    this.miroir.layers.enable(CALQUE);
    this.u = { tReflet: { value: null }, tTraces: { value: null }, mReflet: { value: new THREE.Matrix4() }, reflet: { value: 0 } };
    for (const { material: m } of this.sols) {
      m.onBeforeCompile = (sh) => {
        if (!this.part) return; // qualité moyenne et basse : la matière d'origine, sans rien de plus à calculer
        Object.assign(sh.uniforms, this.u);
        sh.vertexShader = VERTEX + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 sol = modelMatrix * vec4( transformed, 1.0 ); vSol = sol.xyz; vReflet = mReflet * sol;');
        sh.fragmentShader = FRAGMENT + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + COULEUR).replace('#include <opaque_fragment>', LUMIERE);
      };
      m.customProgramCacheKey = () => (this.part ? 'piste-O2' : '');
    }
    this.pas = vue.state.players.map(() => null); // dernière position des roues de chaque joueur
  }

  /** Images et rampes, créées au premier usage : sans reflets, rien n'est réservé sur la carte graphique. */
  creer() {
    if (this.image) return;
    const type = THREE.HalfFloatType;
    this.image = new THREE.WebGLRenderTarget(4, 4, { type, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    // Traces : rouge pour le roulage, vert pour les dérapages ; 2,4 cm par pixel, jamais effacées pendant le match.
    this.traces = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
    this.vierge = true;
    this.u.tReflet.value = this.image.texture;
    this.u.tTraces.value = this.traces.texture;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACE_N * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRACE_N * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.traits = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.traits.frustumCulled = false;
    this.feuille = new THREE.Scene();
    this.feuille.add(this.traits);
    this.plan = new THREE.OrthographicCamera(-HL, HL, HW, -HW, -1, 1);

    const r = REFLET[this.vue.arena.finale ? 'spectacle' : 'gymnase'];
    this.rampes = new THREE.Group();
    const geo = new THREE.PlaneGeometry(3.4, 0.9).rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(r.teinte).multiplyScalar(r.rampe), fog: false });
    for (const x of [-18, -6, 6, 18]) for (const z of [-8, 0, 8]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, 11, z);
      m.layers.set(CALQUE);
      this.rampes.add(m);
    }
    this.vue.scene.add(this.rampes);
  }

  /** q : ligne de QUALITY (view.js). q.reflets : part de l'écran ; q.refletPublic : le public s'y voit aussi. */
  regler(q) {
    this.part = this.sols.length ? (q.reflets ?? 0) : 0;
    for (const { material: m } of this.sols) {
      m.userData.rugosite ??= m.roughness;
      m.roughness = this.part ? MAT : m.userData.rugosite;
      m.needsUpdate = true;
    }
    this.public = !!q.refletPublic;
    if (this.part) this.creer();
    else if (this.image) {
      this.image.dispose();
      this.traces.dispose();
      this.vue.scene.remove(this.rampes);
      this.rampes.children[0].geometry.dispose();
      this.rampes.children[0].material.dispose();
      this.traits.geometry.dispose();
      this.traits.material.dispose();
      this.image = null;
      this.u.tReflet.value = this.u.tTraces.value = null;
    }
    this.u.reflet.value = this.part ? REFLET[this.vue.arena.finale ? 'spectacle' : 'gymnase'].force : 0;
  }

  taille(l, h) {
    if (this.part) this.image.setSize(Math.max(1, Math.round(l * this.part)), Math.max(1, Math.round(h * this.part)));
  }

  /** Dessine le reflet, avant l'image principale. `tribunes` : objets du public. */
  refleter(camera, tribunes) {
    if (!this.part) return;
    const { renderer: r, scene } = this.vue;
    const c = this.miroir;
    camera.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const d = camera.getWorldDirection(new THREE.Vector3());
    // Caméra symétrique sous le sol, tête en bas : l'image est celle que renverrait un miroir posé sur la piste.
    c.position.set(p.x, -p.y, p.z);
    c.up.set(0, -1, 0);
    c.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z);
    c.updateMatrixWorld();
    c.near = camera.near;
    c.far = camera.far;
    c.projectionMatrix.copy(camera.projectionMatrix);
    c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.u.mReflet.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const caches = [...this.sols, ...(this.public ? [] : tribunes)].filter((o) => o.visible);
    for (const o of caches) o.visible = false;
    r.setRenderTarget(this.image);
    r.render(scene, c);
    r.setRenderTarget(null);
    for (const o of caches) o.visible = true;
  }

  /** Trace les roues des patineurs du match en cours (jamais pendant un ralenti ni une révision). */
  rouler(joueurs) {
    if (!this.part) return;
    const g = this.traits.geometry;
    const pos = g.attributes.position.array;
    const col = g.attributes.color.array;
    let n = 0;
    joueurs.forEach((p, i) => {
      const a = this.pas[i];
      if (p.status !== 'rink') return void (this.pas[i] = null);
      if (!a) return void (this.pas[i] = { x: p.x, y: p.y, face: p.face });
      const l = Math.hypot(p.x - a.x, p.y - a.y);
      if (l < 0.06) return;
      // Un saut (remise en place à l'engagement) ne laisse pas de trace.
      if (l < 1.2) {
        for (const cote of [-0.17, 0.17]) {
          if (n >= TRACE_N) break;
          pos.set([a.x - Math.sin(a.face) * cote, -(a.y + Math.cos(a.face) * cote), 0, p.x - Math.sin(p.face) * cote, -(p.y + Math.cos(p.face) * cote), 0], n * 6);
          const c = p.skid ? [0.1, 0.2, 0] : [0.1, 0.012, 0];
          col.set([...c, ...c], n * 6);
          n++;
        }
      }
      Object.assign(a, { x: p.x, y: p.y, face: p.face });
    });
    if (!n && !this.vierge) return;
    const { renderer: r } = this.vue;
    g.setDrawRange(0, n * 2);
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.traces);
    if (this.vierge) {
      const c = r.getClearColor(new THREE.Color());
      const o = r.getClearAlpha();
      r.setClearColor(0x000000, 1);
      r.clear();
      r.setClearColor(c, o);
      this.vierge = false;
    }
    r.render(this.feuille, this.plan);
    r.setRenderTarget(null);
    r.autoClear = auto;
  }
}
