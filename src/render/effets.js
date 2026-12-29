// Effets de l'affichage (avenant L1) : traînée du palet sur un tir fort, gerbe au dérapage, flashs dans le
// public sur un but. Ils lisent l'état et les événements, ne touchent jamais au match.
import * as THREE from 'three';

const TRAIL_N = 14; // positions gardées pour la traînée du palet
const SPARK_N = 90; // grains de la gerbe de dérapage
const FLASH_N = 28; // flashs d'appareils photo

let disque = null;
/** Petit disque flou, pour que les points soient ronds et doux. */
function rond() {
  if (disque || typeof document === 'undefined') return disque;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  disque = new THREE.CanvasTexture(c);
  return disque;
}

export function pointsMaterial(color, size) {
  return new THREE.PointsMaterial({ color, size, map: rond(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true });
}

export class Effets {
  /** people : spectateurs de crowd.js ({ x, y, z }) où partent les flashs. */
  constructor(scene, people = []) {
    this.on = true;
    this.people = people;

    // Traînée : un ruban de points de plus en plus pâles derrière le palet.
    this.trail = [];
    this.trailHot = 0; // secondes pendant lesquelles la traînée reste visible après un tir fort
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
    this.trailPts = new THREE.Points(tg, pointsMaterial(0xffffff, 0.16));
    this.trailPts.frustumCulled = false;
    scene.add(this.trailPts);

    // Gerbe de dérapage : grains de poussière clairs projetés par les roues.
    this.sparks = Array.from({ length: SPARK_N }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }));
    this.sparkI = 0;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3));
    sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3));
    this.sparkPts = new THREE.Points(sg, pointsMaterial(0xffffff, 0.07));
    this.sparkPts.frustumCulled = false;
    scene.add(this.sparkPts);

    // Flashs : des éclats blancs très brefs dans les tribunes.
    this.flashes = Array.from({ length: FLASH_N }, () => ({ x: 0, y: -10, z: 0, t: 0, delay: 0 }));
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLASH_N * 3), 3));
    fg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FLASH_N * 3), 3));
    this.flashPts = new THREE.Points(fg, pointsMaterial(0xffffff, 0.55));
    this.flashPts.frustumCulled = false;
    scene.add(this.flashPts);
    this.flashT = 0;
    this.seed = 1;
  }

  rnd() {
    // Hasard propre à l'affichage : il ne doit pas consommer celui du match.
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** En grande dynamique (avenant O1), flashs et traînée dépassent le blanc de l'écran : ils prennent un halo. */
  eclat(on) {
    this.vif = on;
    this.flashPts.material.color.setScalar(on ? 6 : 1);
    this.trailPts.material.color.setScalar(on ? 2.5 : 1);
  }

  /** Le palet frappé fort rougeoie le temps de sa traînée. */
  chauffer(puck) {
    const e = 0.5 + (this.vif && this.on ? Math.min(1, this.trailHot / 0.25) * 36 : 0);
    if (e === this.palet) return;
    this.palet = e;
    puck.traverse((o) => o.isMesh && (o.material.emissiveIntensity = e));
  }

  setEnabled(on) {
    this.on = on;
    this.trailPts.visible = this.sparkPts.visible = this.flashPts.visible = on;
  }

  onEvent(e) {
    if (!this.on) return;
    if (e.type === 'shot' && e.speed > 18) this.trailHot = 0.55;
    if (e.type === 'goal') {
      this.flashT = 2.4;
      for (const f of this.flashes) f.delay = this.rnd() * 2.2;
    }
  }

  /** Une roue qui dérape : quelques grains partent à l'opposé du mouvement. */
  skid(x, z, vx, vz, dt) {
    if (!this.on) return;
    const n = Math.min(4, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) {
      const s = this.sparks[this.sparkI];
      this.sparkI = (this.sparkI + 1) % SPARK_N;
      s.x = x + (this.rnd() - 0.5) * 0.3;
      s.y = 0.04;
      s.z = z + (this.rnd() - 0.5) * 0.3;
      s.vx = vx * 0.35 + (this.rnd() - 0.5) * 1.6;
      s.vz = vz * 0.35 + (this.rnd() - 0.5) * 1.6;
      s.vy = 0.6 + this.rnd() * 1.2;
      s.life = 0.35 + this.rnd() * 0.25;
    }
  }

  update(dt, puck) {
    if (!this.on) return;
    // Traînée
    this.trail.unshift({ x: puck.position.x, y: puck.position.y + 0.03, z: puck.position.z });
    if (this.trail.length > TRAIL_N) this.trail.length = TRAIL_N;
    this.trailHot = Math.max(0, this.trailHot - dt);
    const tp = this.trailPts.geometry.attributes.position.array;
    const tc = this.trailPts.geometry.attributes.color.array;
    const k = Math.min(1, this.trailHot / 0.25);
    for (let i = 0; i < TRAIL_N; i++) {
      const p = this.trail[Math.min(i, this.trail.length - 1)];
      tp[i * 3] = p.x;
      tp[i * 3 + 1] = p.y;
      tp[i * 3 + 2] = p.z;
      const a = k * (1 - i / TRAIL_N) * 0.9;
      tc[i * 3] = a;
      tc[i * 3 + 1] = a * 0.75;
      tc[i * 3 + 2] = a * 0.5;
    }
    this.trailPts.geometry.attributes.position.needsUpdate = true;
    this.trailPts.geometry.attributes.color.needsUpdate = true;

    // Gerbe
    const sp = this.sparkPts.geometry.attributes.position.array;
    const sc = this.sparkPts.geometry.attributes.color.array;
    this.sparks.forEach((s, i) => {
      if (s.life > 0) {
        s.life -= dt;
        s.vy -= 6 * dt;
        s.x += s.vx * dt;
        s.y = Math.max(0.01, s.y + s.vy * dt);
        s.z += s.vz * dt;
      }
      const a = Math.max(0, Math.min(1, s.life / 0.3)) * 0.55;
      sp[i * 3] = s.x;
      sp[i * 3 + 1] = s.y;
      sp[i * 3 + 2] = s.z;
      sc[i * 3] = sc[i * 3 + 1] = sc[i * 3 + 2] = a;
    });
    this.sparkPts.geometry.attributes.position.needsUpdate = true;
    this.sparkPts.geometry.attributes.color.needsUpdate = true;

    // Flashs
    const fp = this.flashPts.geometry.attributes.position.array;
    const fc = this.flashPts.geometry.attributes.color.array;
    if (this.flashT > 0) this.flashT -= dt;
    this.flashes.forEach((f, i) => {
      let a = 0;
      if (this.flashT > 0 && this.people.length) {
        f.delay -= dt;
        if (f.delay <= 0 && f.t <= 0) {
          const who = this.people[Math.floor(this.rnd() * this.people.length)];
          Object.assign(f, { x: who.x, y: who.y + 1.35, z: who.z + 0.25, t: 0.09 });
          f.delay = 0.3 + this.rnd() * 1.1;
        }
        if (f.t > 0) {
          f.t -= dt;
          a = 1;
        }
      }
      fp[i * 3] = f.x;
      fp[i * 3 + 1] = a ? f.y : -10;
      fp[i * 3 + 2] = f.z;
      fc[i * 3] = fc[i * 3 + 1] = fc[i * 3 + 2] = a;
    });
    this.flashPts.geometry.attributes.position.needsUpdate = true;
    this.flashPts.geometry.attributes.color.needsUpdate = true;
  }
}
