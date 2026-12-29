// Page « Manettes » : ce que le navigateur voit, essai en direct de chaque manette, et le joueur à qui elle va.
const $ = (id) => document.getElementById(id);
/** Boutons de la disposition standard, dans l'ordre du navigateur. */
const BOUTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Select', 'Start', 'Stick G', 'Stick D', '↑', '↓', '←', '→'];
const texte = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class ManettesScreen {
  /** hooks : solo() (un seul joueur dirigé), equipes() (leurs noms), garder() (les places ont changé). */
  constructor(input, hooks) {
    this.input = input;
    this.hooks = hooks;
    this.vu = '';
    $('manettesClose').addEventListener('click', () => this.close());
    $('manettesPlay').addEventListener('click', () => this.lancer());
    $('manettesListe').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const index = Number(b.closest('[data-index]').dataset.index);
      if (b.dataset.vibrer !== undefined) this.input.vibrerManette(index, 0.8, 300);
      else {
        this.input.affecter(index, b.dataset.joueur === '' ? null : Number(b.dataset.joueur));
        this.hooks.garder();
      }
    });
  }

  get opened() {
    return !$('manettes').hidden;
  }

  /** Ouvre la page. jouer : lance le match (bouton « Jouer »), absent hors du départ ; onClose : retour en arrière. */
  open({ jouer = null, onClose = null } = {}) {
    this.jouer = jouer;
    this.onClose = onClose;
    this.vu = '';
    $('manettes').hidden = false;
    $('manettesPlay').hidden = !jouer;
    $('manettesClose').textContent = jouer ? 'Retour' : 'Fermer';
    const suivre = () => {
      if (!this.opened) return;
      this.montrer();
      requestAnimationFrame(suivre);
    };
    suivre();
  }

  close() {
    $('manettes').hidden = true;
    this.onClose?.();
  }

  lancer() {
    if (!this.jouer) return;
    $('manettes').hidden = true;
    this.jouer();
  }

  montrer() {
    const { input } = this;
    const pads = input.liste();
    const n = this.hooks.solo() ? 1 : 2;
    const places = Array.from({ length: n }, (_, i) => input.manette(i)?.index ?? null);
    // La page n'est refaite que si une manette arrive, part ou change de joueur ; l'essai, lui, bouge à chaque image.
    const vu = JSON.stringify([n, places, pads.map((p) => [p.index, p.id])]);
    if (vu !== this.vu) {
      this.vu = vu;
      this.refaire(pads, places);
    }
    for (const p of pads) {
      const carte = $('manettesListe').querySelector(`[data-index="${p.index}"]`);
      carte.querySelectorAll('.touches i').forEach((el, k) => el.classList.toggle('on', !!p.buttons[k]?.pressed));
      carte.querySelector('.stick i').style.transform = `translate(${(p.axes[0] ?? 0) * 18}px, ${(p.axes[1] ?? 0) * 18}px)`;
    }
  }

  refaire(pads, places) {
    const n = places.length;
    const rang = (index) => pads.findIndex((p) => p.index === index) + 1;
    const equipes = this.hooks.equipes();
    const prets = places.filter((x) => x !== null).length;
    const manque = places.findIndex((x) => x === null);
    const etat = $('manettesEtat');
    etat.classList.toggle('ok', prets === n);
    etat.textContent = !navigator.getGamepads
      ? 'Ce navigateur ne prend pas les manettes en charge.'
      : prets === n
        ? n === 2 ? 'Les deux manettes sont connectées, une par joueur.' : 'La manette est connectée.'
        : `Il manque la manette du joueur ${manque + 1} : branche-la, puis appuie sur un de ses boutons.`;
    $('manettesJoueurs').innerHTML = places
      .map((x, i) => `<div class="${x === null ? '' : 'ok'}"><b>Joueur ${i + 1}</b><small>${texte(equipes[i] ?? '')}</small><span>${x === null ? 'Clavier' : `Manette ${rang(x)}`}</span></div>`)
      .join('');
    $('manettesListe').innerHTML = pads
      .map((p, k) => {
        const choix = [...places.keys()].map((i) => [i, `Joueur ${i + 1}`]).concat([['', 'Personne']]);
        const a = places.indexOf(p.index);
        return `<div class="manette" data-index="${p.index}">
          <p><b>Manette ${k + 1}</b> <small>${texte(p.id.slice(0, 60))}${p.mapping === 'standard' ? '' : ' · disposition non standard, les boutons peuvent être décalés'}</small></p>
          <div class="essai"><div class="stick"><i></i></div><div class="touches">${BOUTONS.map((b) => `<i>${b}</i>`).join('')}</div></div>
          <div class="opt">${choix.map(([v, t]) => `<button data-joueur="${v}" class="${(a < 0 ? '' : a) === v ? 'on' : ''}">${t}</button>`).join('')}<button data-vibrer>Faire vibrer</button></div>
        </div>`;
      })
      .join('');
  }
}
