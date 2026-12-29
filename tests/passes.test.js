// Avenant N : passes assistées, frottement du palet, palet lancé par l'arbitre à l'engagement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step } from '../src/sim/match.js';
import { doPass } from '../src/sim/physics.js';
import { ENGAGEMENT } from '../src/sim/rules.js';
import { TEAMS } from '../src/data/teams.js';

/** Un joueur humain au centre, un coéquipier 9 m plus loin en travers, tous les autres écartés. */
function scene(difficulty, vitesse = 0, simple = false) {
  const s = createMatch({ home: structuredClone(TEAMS.valence), away: structuredClone(TEAMS.rethel), difficulty, humans: [{ team: 0 }], seed: 5, simple });
  while (s.phase !== 'play') step(s, [{}]);
  const [a, b, ...reste] = s.players.filter((p) => p.team === 0 && !p.goalie && p.status === 'rink');
  for (const p of [...reste, ...s.players.filter((q) => q.team === 1 && !q.goalie && q.status === 'rink')]) Object.assign(p, { x: -20, y: p.id - 8, vx: 0, vy: 0, stun: 9 });
  Object.assign(a, { x: 0, y: -5, vx: 0, vy: 0, face: Math.PI / 2 });
  Object.assign(b, { x: 0, y: 4, vx: vitesse, vy: 0, face: 0 });
  Object.assign(s.puck, { carrier: a.id, passTarget: -1 });
  s.humans[0].selected = a.id;
  step(s, [{}]); // jeu simple : un bouton ne compte qu'une fois le palet en main depuis un pas
  s.events.length = 0;
  return { s, a, b };
}

/** Passe puis `tenue` comme commande ; renvoie le destinataire et l'instant de la réception, ou null. */
function passer(sc, tenue) {
  const { s, b } = sc;
  step(s, [{ mx: 0, my: 1, pass: true }]);
  assert.equal(s.puck.passTarget, b.id);
  for (let i = 0; i < 150; i++) {
    step(s, [tenue]);
    if (s.puck.carrier === b.id) return i;
  }
  return null;
}

test('passe assistée : le receveur prend la passe, direction du passeur gardée, à tous les niveaux', () => {
  for (const d of ['facile', 'normal', 'difficile']) for (const v of [0, 5]) assert.notEqual(passer(scene(d, v), { mx: 0, my: 1 }), null, `${d}, receveur à ${v} m/s`);
});

test('facile et jeu simple : le receveur attend la passe même si le joueur pousse à l\'opposé', () => {
  assert.notEqual(passer(scene('facile'), { mx: 1, my: 0 }), null);
  assert.notEqual(passer(scene('difficile', 0, true), { mx: 1, my: 0 }), null);
});

test('facile : un receveur arrêté reste où le palet arrive', () => {
  const sc = scene('facile');
  passer(sc, { mx: 0, my: 1 });
  assert.ok(Math.hypot(sc.b.x, sc.b.y - 4) < 1, `déplacé jusqu'à ${sc.b.x.toFixed(2)}, ${sc.b.y.toFixed(2)}`);
});

test('normal : changer nettement de direction rend la main au joueur', () => {
  const { s, b } = scene('normal');
  step(s, [{ mx: 0, my: 1, pass: true }]);
  step(s, [{ mx: 0, my: 1 }]);
  for (let i = 0; i < 12; i++) step(s, [{ mx: 1, my: 0 }]);
  assert.equal(b.ctl.mx, 1);
});

test('le palet s\'arrête sur la piste : lancé à 10 m/s, il parcourt 10 à 15 m', () => {
  const { s } = scene('normal');
  for (const p of s.players) if (!p.goalie && p.status === 'rink') Object.assign(p, { x: -20, stun: 9 });
  Object.assign(s.puck, { carrier: -1, x: -5, y: 0, z: 0, vx: 10, vy: 0, vz: 0 });
  for (let i = 0; i < 240; i++) step(s, [{}]);
  assert.equal(s.puck.vx, 0);
  assert.ok(s.puck.x + 5 > 10 && s.puck.x + 5 < 15, `${(s.puck.x + 5).toFixed(1)} m`);
});

test('une passe de gardien ou d\'ordinateur reste jouable : elle arrive malgré le frottement', () => {
  const { s, a, b } = scene('normal');
  Object.assign(a, { y: -11 });
  Object.assign(b, { y: 11 });
  s.humans[0].selected = b.id;
  Object.assign(s.puck, { x: a.x, y: a.y });
  doPass(s, a, b.id);
  let ok = false;
  for (let i = 0; i < 180 && !ok; i++) {
    step(s, [{}]);
    ok = s.puck.carrier === b.id;
  }
  assert.ok(ok);
});

test('engagement : le palet reste dans la main de l\'arbitre, puis tombe sur le point quand le jeu reprend', () => {
  const s = createMatch({ home: structuredClone(TEAMS.valence), away: structuredClone(TEAMS.rethel), humans: [], seed: 3 });
  step(s);
  const haut = s.puck.z;
  assert.ok(haut > 0.5);
  let avant = haut;
  while (s.phase === 'faceoff') {
    if (s.phaseT > ENGAGEMENT.lacher) assert.equal(s.puck.z, haut);
    else assert.ok(s.puck.z <= avant);
    avant = s.puck.z;
    step(s);
  }
  assert.ok(avant < 0.1, `hauteur juste avant la reprise : ${avant}`);
  assert.equal(s.phase, 'play');
  assert.equal(s.puck.z, 0);
  assert.ok(s.puck.carrier >= 0);
});
