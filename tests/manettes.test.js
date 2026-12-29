// Attribution des manettes aux joueurs, avec un navigateur simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input/input.js';

let pads = [];
globalThis.window = { addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const pad = (index, id = 'manette', mapping = 'standard') => ({ index, id, mapping, connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) });

function banc(solo, liste) {
  pads = liste;
  const input = new Input();
  input.solo = solo;
  let t = 0;
  const passer = (ms) => {
    for (let k = 0; k < ms; k += 30) input.attribuer((t += 30));
  };
  const appuyer = (...ps) => {
    for (const p of ps) p.buttons[0].pressed = true;
    passer(90);
    for (const p of ps) p.buttons[0].pressed = false;
    passer(300);
  };
  passer(60);
  return { input, passer, appuyer };
}

test('deux manettes, un appareil fantôme au deuxième emplacement : chaque joueur a la sienne', () => {
  const [a, fantome, b] = [pad(0), pad(1, 'fantôme', ''), pad(2)];
  fantome.buttons[3].pressed = true; // bouton bloqué
  fantome.axes = [-1, -1];
  const { input, appuyer } = banc(false, [a, fantome, b, null]);
  appuyer(a);
  appuyer(b);
  a.axes = [1, 0];
  b.axes = [0, 1];
  b.buttons[0].pressed = true;
  assert.equal(input.read(0).mx, 1);
  assert.equal(input.read(1).my, 1);
  assert.equal(input.read(1).pass, true);
  assert.equal(input.read(0).pass, false);
});

test('manettes vues deux fois : le double ne prend pas la place du joueur 2', () => {
  const [a, a2, b, b2] = [pad(0, 'A', ''), pad(1, 'A bis'), pad(2, 'B', ''), pad(3, 'B bis')];
  const { input, appuyer } = banc(false, [a, a2, b, b2]);
  appuyer(a, a2);
  appuyer(a, a2);
  assert.equal(input.manette(0), a2);
  assert.equal(input.manette(1), null);
  appuyer(b, b2);
  assert.equal(input.manette(1), b2);
});

test('seul : la dernière manette utilisée est celle du joueur, quel que soit son emplacement', () => {
  const [a, b] = [pad(0), pad(2)];
  const { input, appuyer } = banc(true, [a, null, b]);
  appuyer(a);
  assert.equal(input.manette(0), a);
  appuyer(b);
  assert.equal(input.manette(0), b);
});

test('manette débranchée puis rebranchée ailleurs : elle retrouve son joueur', () => {
  const [a, b] = [pad(0), pad(1)];
  const { input, appuyer } = banc(false, [a, b]);
  appuyer(b);
  appuyer(a);
  assert.equal(input.manette(0), b);
  pads = [a, null];
  appuyer(a);
  assert.equal(input.manette(0), null);
  assert.equal(input.manette(1), a);
  const c = pad(3);
  pads = [a, null, null, c];
  appuyer(c);
  assert.equal(input.manette(0), c);
  assert.equal(input.manette(1), a);
});

test('Start tenu ne compte qu une fois, à deux manettes aussi', () => {
  const [a, b] = [pad(0), pad(1)];
  const { input, appuyer } = banc(false, [a, b]);
  appuyer(a);
  appuyer(b);
  a.buttons[9].pressed = true;
  let n = 0;
  for (let k = 0; k < 10; k++) {
    input.read(0);
    input.read(1);
    if (input.takePause()) n++;
  }
  assert.equal(n, 1);
});

test('page « Manettes » : donner une manette, l échanger, ne la donner à personne', () => {
  const [a, b] = [pad(0), pad(1)];
  const { input, appuyer } = banc(false, [a, b]);
  input.affecter(1, 0);
  assert.equal(input.manette(0), b);
  appuyer(a);
  assert.equal(input.manette(1), a);
  input.affecter(0, 0);
  assert.deepEqual([input.manette(0), input.manette(1)], [a, b]);
  input.affecter(1, null);
  appuyer(b);
  assert.deepEqual([input.manette(0), input.manette(1)], [a, null]);
  input.affecter(1, 1);
  assert.equal(input.manette(1), b);
});
