// Lumière et image (avenant O1) : ambiance propre à chaque salle, projecteurs à ombres multiples, rendu en grande
// dynamique (HDR), halo des sources lumineuses et étalonnage. Affichage seulement : rien ici ne touche au match.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Piste } from './piste.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * Ambiances. ciel : lumière d'ambiance ; soleil : lumière principale quand il n'y a pas de projecteurs ;
 * appoint : le même, réduit, sous les projecteurs ; projo : intensité de chacun des quatre projecteurs ;
 * tribunes : clarté du public et des gradins quand seule la lumière principale éclaire la salle ;
 * gradins : la même, sous les projecteurs.
 */
export const AMBIANCES = {
  gymnase: { ciel: 0.42, soleil: 1.2, appoint: 0.4, projo: 370, reflets: 0.36, tribunes: 0.85, gradins: 0.9, teinte: 0xfff1dc, fond: 0x23262d, exposition: 0.95, vignette: 0.22, contraste: 0.22, saturation: 1.06, halo: 0.35 },
  spectacle: { ciel: 0.15, soleil: 1.12, appoint: 0.14, projo: 560, reflets: 0.16, tribunes: 0.4, gradins: 0.5, teinte: 0xe9f1ff, fond: 0x0a0c14, exposition: 1.0, vignette: 0.36, contraste: 0.3, saturation: 1.1, halo: 0.5 },
};

// Seuil du halo, en lumière linéaire : au-dessus de ce que renvoient un maillot blanc ou le sol en pleine lumière,
// pour que seules débordent les sources (écrans, tableau, traînée du palet, flashs).
export const SEUIL_HALO = 1.7;
const ECRAN = 2.6; // les écrans et le tableau dépassent le seuil
const PROJOS = [[-15, -10], [-15, 10], [15, -10], [15, 10]];

/** Dernière étape : tons (ACES) et couleurs de l'écran, puis contraste, saturation, vignettage et un grain
 * invisible qui évite les bandes dans les dégradés sombres. */
const FINITION = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
  fragmentShader: `
    uniform sampler2D tImage; uniform float vignette, contraste, saturation; varying vec2 vUv;
    void main() {
      gl_FragColor = vec4( texture2D( tImage, vUv ).rgb, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 c = clamp( gl_FragColor.rgb, 0.0, 1.0 );
      c = mix( c, c * c * ( 3.0 - 2.0 * c ), contraste );
      c = mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, saturation );
      vec2 d = vUv - 0.5;
      c *= 1.0 - vignette * smoothstep( 0.1, 0.5, dot( d, d ) );
      c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
      gl_FragColor = vec4( c, 1.0 );
    }`,
};

// Position dans le repère de la caméra, d'après la profondeur.
const LIRE = `
uniform sampler2D tProfondeur; uniform mat4 inv; varying vec2 vUv;
vec3 lire( vec2 uv ) { vec4 p = inv * vec4( vec3( uv, texture2D( tProfondeur, uv ).x ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }`;

/** Occlusion ambiante : autour de chaque point, dans un rayon de 45 cm, ce qui dépasse de la surface l'assombrit. */
const CONTACT = `${LIRE}
uniform mat4 proj; uniform vec2 pas;
void main() {
  vec3 p = lire( vUv );
  // Normale tirée des voisins les plus proches en profondeur, pour ne pas mélanger un joueur et le sol derrière lui.
  vec3 d = lire( vUv + vec2( pas.x, 0. ) ) - p, g = p - lire( vUv - vec2( pas.x, 0. ) );
  vec3 h = lire( vUv + vec2( 0., pas.y ) ) - p, b = p - lire( vUv - vec2( 0., pas.y ) );
  vec3 n = normalize( cross( abs( d.z ) < abs( g.z ) ? d : g, abs( h.z ) < abs( b.z ) ? h : b ) );
  float R = 0.45, rayon = R * proj[ 1 ][ 1 ] * 0.5 / -p.z, a = 0.0;
  float angle = 6.2832 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  for ( int i = 0; i < 14; i ++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 14.0 ), t = angle + float( i ) * 2.39996;
    vec3 v = lire( vUv + vec2( cos( t ) * pas.x / pas.y, sin( t ) ) * r * rayon ) - p;
    float l = length( v );
    a += max( dot( v, n ) / ( l + 1e-4 ) - 0.12, 0.0 ) * ( 1.0 - smoothstep( R * 0.6, R * 1.4, l ) );
  }
  gl_FragColor = vec4( clamp( 1.0 - a * 5.0 / 14.0, 0.0, 1.0 ), 0.0, 0.0, 1.0 );
}`;

/** Copie sans anticrénelage ; l'occlusion y est lissée sans déborder d'un objet sur l'autre. */
const COPIE = `${LIRE}
uniform sampler2D tImage, tCreux; uniform vec2 pas; uniform float contact;
void main() {
  vec4 c = texture2D( tImage, vUv );
  if ( contact > 0.0 ) {
    float z = lire( vUv ).z, a = 0.0, k = 0.0;
    for ( int i = -2; i <= 2; i ++ ) for ( int j = -2; j <= 2; j ++ ) {
      vec2 uv = vUv + vec2( i, j ) * pas;
      float w = exp( -abs( lire( uv ).z - z ) * 6.0 ) + 1e-4;
      a += w * texture2D( tCreux, uv ).r; k += w;
    }
    // Les sources de lumière et les points très clairs ne s'assombrissent pas.
    c.rgb *= mix( 1.0, a / k, contact * ( 1.0 - smoothstep( 1.0, 1.7, max( c.r, max( c.g, c.b ) ) ) ) );
  }
  gl_FragColor = c;
}`;

export class Lumiere {
  /** vue : MatchView déjà construite ; tribunes : objets du public (assombris selon l'ambiance). */
  constructor(vue, tribunes = []) {
    this.vue = vue;
    this.active = false;
    this.halo = 0;
    this.amb = AMBIANCES[vue.arena.finale ? 'spectacle' : 'gymnase'];

    // Matières dont la clarté dépend du réglage, avec leur valeur d'origine (la qualité basse la retrouve).
    this.sombres = new Map();
    this.ecrans = new Map();
    const garder = (o, noms) => {
      if (!o.isMesh) return;
      for (const m of [o.material].flat()) if (m?.color && (!noms || noms.test(m.name))) this.sombres.set(m, m.color.clone());
    };
    for (const t of tribunes) t.traverse((o) => garder(o));
    vue.scene.traverse((o) => {
      garder(o, /^M_Arene$/);
      if (o.isMesh && o.material.name === 'M_Ecran') this.ecrans.set(o.material, o.material.emissiveIntensity);
    });
    this.tableau = vue.arena.tableau ?? null;
    this.tribunes = tribunes;
    this.piste = new Piste(vue);

    // Quatre projecteurs en croix : chaque joueur porte plusieurs ombres légères, comme dans une vraie salle.
    this.projos = PROJOS.map(([x, z]) => {
      const s = new THREE.SpotLight(this.amb.teinte, this.amb.projo, 0, 0.92, 0.85, 2);
      s.position.set(x, 15, z);
      s.target.position.set(x * 0.5, 0, z * 0.1);
      s.castShadow = true;
      s.shadow.mapSize.set(2048, 2048);
      s.shadow.camera.near = 5;
      s.shadow.camera.far = 50;
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.radius = 3;
      s.visible = false;
      vue.scene.add(s, s.target);
      return s;
    });
  }

  /** Chaîne d'image, créée au premier usage : la qualité basse n'en paie jamais la mémoire. */
  chaine() {
    if (this.image) return;
    const type = THREE.HalfFloatType;
    this.image = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) });
    this.fond = new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.5, SEUIL_HALO);
    this.copie = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tImage: { value: this.image.texture } }, vertexShader: FINITION.vertexShader, fragmentShader: COPIE, toneMapped: false, depthTest: false, depthWrite: false }));
    // Occlusion ambiante, à demi-taille : elle se lit dans la profondeur de la scène, sans la redessiner.
    this.creux = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false });
    this.contact = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tProfondeur: { value: this.image.depthTexture }, proj: { value: new THREE.Matrix4() }, inv: { value: new THREE.Matrix4() }, pas: { value: new THREE.Vector2() } }, vertexShader: FINITION.vertexShader, fragmentShader: CONTACT, toneMapped: false, depthTest: false, depthWrite: false }));
    Object.assign(this.copie.material.uniforms, { tCreux: { value: this.creux.texture }, tProfondeur: { value: this.image.depthTexture }, inv: { value: new THREE.Matrix4() }, pas: { value: new THREE.Vector2() }, contact: { value: 0 } });
    this.finition = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tImage: { value: null }, vignette: { value: 0 }, contraste: { value: 0 }, saturation: { value: 1 } }, ...FINITION, depthTest: false, depthWrite: false }));
  }

  /** q : ligne de QUALITY (view.js). Sans `hdr`, la salle retrouve exactement la lumière de la qualité basse. */
  regler(q) {
    const { vue, amb } = this;
    this.active = !!q.hdr;
    this.halo = q.hdr ? (q.halo ?? 0) : 0;
    this.piste.regler(q);
    const projos = this.active && q.projos;
    for (const s of this.projos) s.visible = projos;
    for (const [m, c] of this.sombres) m.color.copy(c).multiplyScalar(!this.active ? 1 : projos ? amb.gradins : amb.tribunes);
    for (const [m, e] of this.ecrans) m.emissiveIntensity = this.active ? ECRAN : e;
    this.tableau?.color.setScalar(this.active ? ECRAN : 1);
    vue.effets.eclat(this.active);
    if (this.active) {
      vue.hemi.intensity = amb.ciel;
      vue.sun.color.set(amb.teinte);
      vue.sun.intensity = projos ? amb.appoint : amb.soleil;
      vue.sun.castShadow = !projos && q.shadow > 0;
      vue.fill.intensity = projos ? 0.12 : 0.25;
      vue.scene.environmentIntensity = amb.reflets;
      vue.scene.background.set(amb.fond);
      vue.scene.fog.color.set(amb.fond);
      vue.renderer.toneMappingExposure = amb.exposition;
      this.chaine();
      this.bloom.strength = amb.halo;
      this.creuse = !!q.contact;
      this.copie.material.uniforms.contact.value = q.contact ? 1 : 0;
      const u = this.finition.material.uniforms;
      u.vignette.value = amb.vignette;
      u.contraste.value = amb.contraste;
      u.saturation.value = amb.saturation;
    } else {
      vue.sun.color.set(0xfff6e8);
      vue.sun.intensity = 1.55;
      vue.fill.intensity = 0.35;
      vue.scene.background.set(0x2b2e35);
      vue.scene.fog.color.set(0x2b2e35);
      vue.renderer.toneMappingExposure = 0.92;
      this.liberer();
    }
  }

  /** Taille de l'image en pixels réels ; `halo` 0,5 : halo calculé à demi-taille (qualité haute). */
  taille() {
    if (!this.image) return;
    const t = this.vue.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.image.setSize(t.x, t.y);
    this.piste.taille(t.x, t.y);
    if (this.creuse) {
      const l = Math.ceil(t.x / 2);
      const h = Math.ceil(t.y / 2);
      this.creux.setSize(l, h);
      this.contact.material.uniforms.pas.value.set(1 / l, 1 / h);
      this.copie.material.uniforms.pas.value.set(1 / l, 1 / h);
    }
    if (!this.halo) return;
    this.fond.setSize(t.x, t.y);
    this.bloom.setSize(Math.round(t.x * this.halo), Math.round(t.y * this.halo));
  }

  /** Dessine la scène à l'écran, avec ou sans la chaîne d'image. */
  dessiner(camera) {
    const { renderer: r, scene } = this.vue;
    if (!this.active) return r.render(scene, camera);
    // Le reflet passe le premier et calcule les ombres ; l'image principale s'en sert sans les refaire.
    this.piste.refleter(camera, this.tribunes);
    const ombres = r.shadowMap.autoUpdate;
    if (this.piste.part) r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.image);
    r.render(scene, camera);
    r.shadowMap.autoUpdate = ombres;
    let sortie = this.image;
    if (this.halo) {
      // Copie sans anticrénelage : le halo s'ajoute dans l'image qu'il vient de lire.
      if (this.creuse) {
        this.contact.material.uniforms.proj.value.copy(camera.projectionMatrix);
        this.contact.material.uniforms.inv.value.copy(camera.projectionMatrixInverse);
        this.copie.material.uniforms.inv.value.copy(camera.projectionMatrixInverse);
        r.setRenderTarget(this.creux);
        this.contact.render(r);
      }
      r.setRenderTarget(this.fond);
      this.copie.render(r);
      this.bloom.render(r, null, this.fond);
      sortie = this.fond;
    }
    this.finition.material.uniforms.tImage.value = sortie.texture;
    r.setRenderTarget(null);
    this.finition.render(r);
  }

  /** Rend la mémoire de la carte graphique quand la qualité descend jusqu'à basse. */
  liberer() {
    if (!this.image) return;
    for (const o of [this.image.depthTexture, this.image, this.fond, this.creux, this.bloom, this.contact.material, this.copie.material, this.finition.material]) o.dispose();
    this.image = null;
  }
}
