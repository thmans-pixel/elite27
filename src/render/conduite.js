// Conduite de balle (avenant Q) : le porteur pousse le palet d'une face de la palette, passe la crosse par-dessus et
// le reprend de l'autre face. Affichage seulement : pour la logique, le palet reste au même point devant le porteur.
// Sans three ni navigateur, pour les tests.

const TOUR = 2 * Math.PI;
const VIRE = 1.2; // rad/s : à partir de là, le porteur pousse le palet dans le virage au lieu de dribbler
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Conduite {
  constructor() {
    this.id = -1;
    this.t = Math.PI / 2; // place dans l'aller-retour : π/2, coup droit (palette à droite) ; 3π/2, revers
    this.w = 0;
    this.ampl = 0;
    this.o = 0; // écart du palet sur le côté, en mètres (positif à droite du porteur)
    this.avant = 0; // en virage sur son revers, il éloigne le palet : la crosse a la place de passer derrière
    this.cote = 1; // face qui touche : 1, palette à droite du palet (elle pousse vers la gauche) ; -1, l'inverse
    this.leve = 0; // hauteur de la palette quand elle passe par-dessus le palet
  }

  /** c : le porteur (null sans porteur, ou s'il arme un tir) ; dt : temps de jeu écoulé. */
  avancer(c, dt) {
    if (c && c.id !== this.id) {
      this.id = c.id;
      this.t = Math.PI / 2;
      this.w = 0;
    }
    const v = c ? Math.hypot(c.vx, c.vy) : 0;
    const vite = Math.min(1, v / 9);
    // Lancé, il touche moins souvent et garde le palet plus près de sa ligne.
    const ampl = c ? (c.skid || c.back ? 0.06 : 0.17 - 0.09 * vite) : 0;
    this.w += ((c ? 1 : 0) - this.w) * Math.min(1, dt * (c ? 9 : 20));
    this.ampl += (ampl - this.ampl) * Math.min(1, dt * (c ? 6 : 20));
    if (c) {
      let pas = (8 - 2.5 * vite) * dt;
      if (Math.abs(c.turn ?? 0) > VIRE) {
        // Virage : la palette passe du côté extérieur et y reste, elle pousse le palet dans le nouveau sens.
        const vers = c.turn > 0 ? 1.5 * Math.PI : 0.5 * Math.PI;
        const reste = (((vers - this.t) % TOUR) + TOUR) % TOUR;
        pas = reste > TOUR - 0.7 ? 0 : Math.min(reste, pas * 1.7);
      }
      this.t = (this.t + pas) % TOUR;
    }
    this.avant += ((c && c.turn > VIRE ? 0.3 : 0) - this.avant) * Math.min(1, dt * (c ? 8 : 20));
    const s = Math.sin(this.t);
    this.o = this.ampl * s;
    // La palette reste au contact pendant la poussée, puis saute de l'autre côté pendant que le palet glisse.
    const k = clamp(s * 1.5, -1, 1);
    this.cote = k * (1.5 - 0.5 * k * k);
    this.leve = 0.1 * (1 - k * k);
    return this;
  }
}
