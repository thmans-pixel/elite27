// Avenant Q : le palet bascule, roule sur la tranche et se recouche ; conduite de balle des deux faces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { A_PLAT, RAYON, DEMI, aplomb, avancer, basculer, retomber } from '../src/sim/palet.js';
import { Conduite } from '../src/render/conduite.js';
import { instantane, appliquer, coder } from '../src/net/protocole.js';
import { createMatch, step } from '../src/sim/match.js';
import { TEAMS } from '../src/data/teams.js';

const palet = (o = {}) => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ...A_PLAT, ...o });
const match = (seed) => createMatch({ home: structuredClone(TEAMS.valence), away: structuredClone(TEAMS.rethel), humans: [], seed });

test('palet lancé droit sur sa tranche : il roule, ralentit, puis se couche à plat', () => {
  const a = Math.PI / 2;
  const k = palet({ vx: 7, z: RAYON - DEMI, qx: Math.sin(a / 2), qw: Math.cos(a / 2), libre: true });
  let tranche = 0;
  let n = 0;
  while (k.libre && n++ < 1200) {
    avancer(k);
    if (aplomb(k) < 0.3) tranche++;
    // Une fois parti, il roule sans patiner : la vitesse de rotation suit celle du palet.
    if (n === 45) assert.ok(Math.abs(Math.hypot(k.wx, k.wy, k.wz) * RAYON - Math.hypot(k.vx, k.vy)) < 0.4, 'il roule');
  }
  assert.ok(tranche > 60, `sur la tranche : ${tranche} pas`);
  assert.ok(!k.libre && k.z === 0 && aplomb(k) > 0.999, 'couché à plat');
  assert.ok(n < 600, `${n} pas`);
});

test("chocs au hasard : jamais sous la piste, jamais d'envol, toujours reposé", () => {
  for (let i = 0; i < 200; i++) {
    const k = palet({ vx: 3 + (i % 14) });
    basculer({ rng: i * 7919 + 1 }, k, (i % 11) / 10);
    let n = 0;
    while (k.libre && n++ < 900) {
      avancer(k);
      assert.ok(Number.isFinite(k.x + k.y + k.z + k.qw), 'valeurs finies');
      assert.ok(k.z > -0.03 && k.z < 1.5, `hauteur ${k.z}`);
      assert.ok(Math.hypot(k.vx, k.vy) < 3 + (i % 14) + 2, 'vitesse');
    }
    assert.ok(!k.libre, `essai ${i} : toujours en mouvement`);
  }
});

test("jeu arrêté palet en l'air : il retombe sur place", () => {
  const k = palet({ x: 3, y: 2, z: 0.8, vx: 0, wx: 5 });
  for (let n = 0; n < 600 && (k.libre || k.z > 0); n++) retomber(k);
  assert.deepEqual([k.x, k.y, k.z, k.libre], [3, 2, 0, false]);
});

test('match : le palet porté est à plat, il lui arrive de basculer, et le jeu en ligne transmet son orientation', () => {
  const s = match(1077);
  const copie = match(1077);
  let bascules = 0;
  for (let n = 0; n < 9000; n++) {
    step(s);
    const k = s.puck;
    if (k.libre && aplomb(k) < 0.8) {
      bascules++;
      if (bascules === 5) {
        appliquer(copie, JSON.parse(coder(instantane(s))));
        for (const c of ['qx', 'qy', 'qz', 'qw', 'z']) assert.ok(Math.abs(copie.puck[c] - k[c]) < 0.001, c);
        assert.equal(copie.puck.libre, true);
      }
    }
    if (k.carrier >= 0 && s.phase === 'play') assert.ok(aplomb(k) > 0.999 || k.libre === false, 'porté à plat');
    s.events.length = 0;
  }
  assert.ok(bascules > 5, `${bascules} pas en bascule`);
});

test('conduite de balle : les deux faces touchent le palet, et la palette passe par-dessus entre les deux', () => {
  const m = new Conduite();
  const c = { id: 3, vx: 3, vy: 0, turn: 0 };
  const faces = new Set();
  for (let i = 0; i < 180; i++) {
    m.avancer(c, 1 / 60);
    if (m.w > 0.9 && Math.abs(m.cote) > 0.97) {
      faces.add(Math.sign(m.cote));
      assert.ok(m.leve < 0.03, 'palette au sol quand elle touche');
      assert.equal(Math.sign(m.o), Math.sign(m.cote), 'le palet est du côté de la face qui le pousse');
    }
    if (Math.abs(m.cote) < 0.1) assert.ok(m.leve > 0.09, 'palette levée quand elle passe le palet');
  }
  assert.equal(faces.size, 2);
  // Virage d'un côté puis de l'autre : la palette se place à l'extérieur, et y reste.
  for (const turn of [3, -3]) {
    for (let i = 0; i < 60; i++) m.avancer({ ...c, turn }, 1 / 60);
    for (let i = 0; i < 60; i++) assert.ok(m.avancer({ ...c, turn }, 1 / 60).cote * -Math.sign(turn) > 0.97);
  }
  // Tir ou passe : plus de porteur, le palet revient vite dans l'axe.
  for (let i = 0; i < 20; i++) m.avancer(null, 1 / 60);
  assert.ok(Math.abs(m.o) < 0.005);
});
