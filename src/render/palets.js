// Traces noires de palet sur les balustrades (avenant O) : beaucoup derrière les cages, peu ailleurs.
// Affichage seulement. Une seule image pour tout le tour de la piste, lue par la matière de la balustrade d'après
// la position dans la salle : aucun objet de plus à dessiner, et les publicités sont salies comme le reste.
import * as THREE from 'three';
import { HL, HW, CORNER_R } from '../sim/geometry.js';

const DROIT = HW - CORNER_R; // du milieu du fond au début de l'angle
const ARC = (CORNER_R * Math.PI) / 2;
const QUART = DROIT + ARC + HL - CORNER_R; // du milieu du fond au milieu du long côté
const HAUT = 1.02; // sous la main courante
const L = 4096;
const H = 128;

/** Combien de traces, et où : `t` en mètres depuis le milieu du fond, le long de la balustrade. */
const NOMBRE = {
  cage: 430, // par fond : autour de la cage, là où finissent les tirs manqués
  angle: 34, // par angle
  cote: 26, // par moitié de long côté : tribunes, bancs, table de marque
};

/** Suite de nombres toujours identique : la même salle garde les mêmes traces d'un match à l'autre. */
function suite(n) {
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Une trace de caoutchouc : le palet touche (bout noir et net), puis frotte et s'efface dans le sens de sa course.
 * Elle est faite de fils irréguliers sur la hauteur de la tranche (2,5 cm), pas d'une tache pleine.
 */
function trace(g, a, fort) {
  const rase = a() < 0.35; // tir rasant : longue trace presque à plat
  const l = rase ? 0.3 + 0.6 * a() : 0.07 + 0.2 * a() * (0.5 + a());
  const e = rase ? 0.014 : 0.022 + 0.012 * a();
  const noir = (fort ? 0.52 : 0.46) + 0.45 * a();
  const pli = (a() - 0.5) * 0.14 * l;
  g.rotate((a() - 0.5) * (rase ? 0.22 : 1.1));
  if (a() < 0.5) g.scale(-1, 1);
  const fils = rase ? 3 : 5;
  for (let i = 0; i < fils; i++) {
    const y = ((i + 0.5) / fils - 0.5) * e;
    const d = l * 0.12 * a();
    const n = l * (0.45 + 0.55 * a());
    const d2 = g.createLinearGradient(d, 0, d + n, 0);
    d2.addColorStop(0, `rgba(0,0,0,${noir.toFixed(3)})`);
    d2.addColorStop(0.25, `rgba(0,0,0,${(noir * 0.75).toFixed(3)})`);
    d2.addColorStop(1, 'rgba(0,0,0,0)');
    g.strokeStyle = d2;
    g.lineWidth = (e / fils) * (0.7 + 0.9 * a());
    g.beginPath();
    g.moveTo(d, y);
    g.quadraticCurveTo(d + n * 0.5, y + pli, d + n, y + pli * 0.4);
    g.stroke();
  }
}

let image = null;
/** Quatre bandes, une par quart de tour, chacune du milieu du fond (à gauche) au milieu du long côté. */
function dessin() {
  if (image) return image;
  const c = document.createElement('canvas');
  c.width = L;
  c.height = H * 4;
  const g = c.getContext('2d');
  const a = suite(27);
  const cloche = () => a() + a() + a() - 1.5; // de -1,5 à 1,5, surtout près de 0
  const poser = (fond, t, h, fort) => {
    const graine = Math.floor(a() * 1e9);
    // À cheval sur le milieu du fond, une trace est dessinée dans les deux bandes : elle n'est pas coupée.
    for (const cote of [0, 1]) {
      const s = cote ? 1 : -1;
      if (t * s < -0.5) continue;
      g.save();
      g.beginPath();
      g.rect(0, (fond * 2 + cote) * H, L, H);
      g.clip();
      g.translate(0, (fond * 2 + cote) * H + H);
      g.scale(L / QUART, -H / HAUT);
      g.translate(t * s, h);
      g.scale(s, 1);
      trace(g, suite(graine), fort);
      g.restore();
    }
  };
  const hauteur = () => 0.05 + 0.92 * Math.pow(a(), 1.5); // surtout en bas : la plupart des palets glissent
  for (const fond of [0, 1]) {
    for (let i = 0; i < NOMBRE.cage; i++) poser(fond, cloche() * 4.2, hauteur(), true);
    for (const s of [-1, 1]) {
      for (let i = 0; i < NOMBRE.angle; i++) poser(fond, s * (DROIT + a() * ARC), hauteur(), false);
      for (let i = 0; i < NOMBRE.cote; i++) poser(fond, s * (DROIT + ARC + a() * (HL - CORNER_R)), hauteur(), false);
    }
  }
  image = new THREE.CanvasTexture(c);
  image.flipY = false;
  image.generateMipmaps = true;
  image.minFilter = THREE.LinearMipmapLinearFilter;
  image.anisotropy = 8;
  return image;
}

const f = (n) => n.toFixed(4);
const LIRE = `#include <map_fragment>
{
  vec2 a = abs( vPalet.xz );
  vec2 c = a - vec2( ${f(HL - CORNER_R)}, ${f(DROIT)} );
  bool fond = c.x > 0.0 && c.y <= 0.0, angle = c.x > 0.0 && c.y > 0.0;
  float ecart = fond ? c.x : angle ? length( c ) : a.y - ${f(DROIT)};
  float t = fond ? a.y : angle ? ${f(DROIT)} + ${f(CORNER_R)} * atan( c.y, c.x ) : ${f(DROIT + ARC)} - c.x;
  float h = vPalet.y / ${f(HAUT)};
  vec2 uvP = vec2( t / ${f(QUART)}, 0.0 );
  float bande = ( vPalet.x > 0.0 ? 2.0 : 0.0 ) + ( vPalet.z > 0.0 ? 1.0 : 0.0 );
  // Pentes prises avant de choisir la bande : pas de couture d'une bande à l'autre.
  vec2 dx = vec2( dFdx( uvP.x ), - dFdx( h ) * 0.25 ), dy = vec2( dFdy( uvP.x ), - dFdy( h ) * 0.25 );
  uvP.y = ( bande + 1.0 - clamp( h, 0.02, 0.98 ) ) * 0.25;
  // Face côté piste ; du côté de la caméra, translucide, les traces se devinent aussi à travers.
  bool dedans = ecart < ${f(CORNER_R + 0.03)} || vPalet.z > ${f(HW - 0.5)};
  if ( dedans && ecart > ${f(CORNER_R - 0.1)} && h < 1.0 ) palet = textureGrad( tPalets, uvP, dx, dy ).a;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.012 ), palet );
}`;

/** Ajoute les traces au programme d'une matière de balustrade (à appeler dans son onBeforeCompile). `palet` : force de la trace. */
export function salir(sh) {
  sh.uniforms.tPalets = { value: dessin() };
  sh.vertexShader = 'varying vec3 vPalet;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvPalet = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
  sh.fragmentShader = 'uniform sampler2D tPalets; varying vec3 vPalet; float palet = 0.0;\n' + sh.fragmentShader.replace('#include <map_fragment>', LIRE);
}
