# Journal

## 2026-12-09 — PC Bazzite — Avenant K : patinage plus naturel
- Fait : inclinaison d'un bloc en virage (jusqu'à 35°), croisés, écart des patins, bassin plus bas, patins sur leur carre, arbitre qui penche ; planche `tools/poses.html?planche=virages`.
- État : partiel — code relu et corrigé, 159 tests, simulation identique à main ; restent ralenti/révision/en ligne à l'écran, images/s en qualité basse et téléphone, jugement de Thibault.
- Fichiers : src/render/figures.js, view.js, perso.js, model.js, tools/poses.html, docs/specs/001-elite27.md (section K), CLAUDE.md.
- Piège : la caméra du match a near = 4 (casques coupés en capture rapprochée) ; l'arbitre n'avait pas de `turn` avant ce lot.
- Prochaine étape : Thibault regarde un match (`?demo=1`) et dit si l'inclinaison lui va ; un seul nombre la règle.

## 2026-12-12 — nuage — Avenant L (proposé) : rendu et postures
- Fait : avenant L écrit (à valider) ; L1 rendu (reflets RoomEnvironment, fond sombre, caméra « Proche » par défaut, traînée, gerbe, flashs) ; L2 postures (position de hockeyeur à l'arrêt, regard vers le palet, dribble affiché). L'armé qui monte avec la charge existait déjà.
- État : partiel — 159 tests, simulation identique à main ; vu en capture sans carte graphique (swiftshader), images/s pas mesurées ; L3 (logique) attend la validation.
- Fichiers : src/render/view.js, effets.js, figures.js, vendor/three/addons/environments/RoomEnvironment.js, index.html, src/main.js, README.md.
- Piège : avec `scene.environment`, Three.js impose `scene.environmentIntensity` à tout matériau sans `envMap` propre ; la piste a donc sa propre carte (`pisteMats`).
- Prochaine étape : Thibault regarde `?demo=1` et valide L ; puis L3.

## 2026-12-12 — nuage — Avenant L2 repris : postures contrôlées mouvement par mouvement
- Fait : planche `?planche=mouvements` (27 conditions, `&seule=N`) ; cou qui se tordait image après image corrigé (`cou0`) ; dérapage en travers ; patinage arrière ; poussée en diagonale ; tête d'aplomb ; regard limité à 40°.
- État : partiel — 159 tests, simulation identique à main ; contrôlé sur la planche et en capture de match, pas en mouvement à 60 i/s ; le contrôle par le calcul de l'avenant K (98 % de la jambe) n'a pas été refait.
- Fichiers : src/render/figures.js, perso.js, view.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md.
- Piège : `regarder` (perso.js) fait `premultiply` sur le cou ; sans geste enregistré rien ne le reposait.
- Prochaine étape : Thibault regarde `?demo=1` ; puis L3.

## 2026-12-12 — nuage — Avenant L3 : jouabilité
- Fait : élan en virage (4,5 m de rayon à pleine vitesse), tir visé, passe qui évite une ligne coupée, vibration de la manette ; l'ordinateur dérape pour un virage franc à pleine vitesse.
- État : partiel — 161 tests ; 40 matchs en normal : 6,8 buts, 2,45 fautes ; rien n'a été joué manette en main, la vibration n'a pas pu être essayée (pas de manette dans le nuage).
- Fichiers : src/sim/physics.js, src/input/input.js, src/main.js, index.html, tests/moves.test.js, README.md, CLAUDE.md, docs/specs/001-elite27.md.
- Piège : sans le dérapage de l'ordinateur, l'élan faisait monter les obstructions de 1,9 à 3,3 par match.
- Prochaine étape : Thibault joue un match et règle `latFast` (plus bas = virages plus larges).

## 2026-12-23 — nuage — Avenant M1 : moteur de transitions
- Fait : fondu de geste à geste par inertie des os (perso.js), os remis au repos à chaque image, buste vivant, dérapage et patinage arrière en deux temps, tir et passe qui gardent l'inclinaison du virage, planche `?seq=transition`.
- État : partiel — 161 tests, simulation identique à main ; à-coups mesurés sur la planche (gant du gardien 70 → 8 cm par image) ; pas vu en mouvement (8 images/s sans carte graphique ici).
- Fichiers : src/render/perso.js, figures.js, view.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md.
- Piège : la phase de foulée d'une figurine part au hasard ; pour mesurer, la fixer (`userData.phase`) et avancer par pas de 1/60 s.
- Prochaine étape : jugement de Thibault ; M2 demande les .blend (absents du dépôt).

## 2026-12-27 — PC Bazzite — Avenant M2 : branchement, étape 1 (gardien)
- Fait : cahier du branchement en trois étapes (spec, avenant M) ; étape 1 : `G_Suivi` en jeu, retours d'arrêt haut, relevés d'extension, glissades en papillon ; bras qui restait en l'air au coup de sifflet corrigé.
- État : étape 1 acceptée — 161 tests, simulation identique à main, 60 images/s comme main ; partie en ligne à deux pas essayée.
- Fichiers : src/render/view.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md.
- Piège : la logique fige `p.save` aux arrêts de jeu ; tout geste calé dessus se fige aussi (d'où l'horloge `ge.arr`).
- Prochaine étape : étape 2, cycles de patinage (deux couches dans `drive`).

## 2026-12-29 — nuage — Diagnostic de Thibault : coude gauche, frappe, sauts de la crosse
- Fait : main du haut placée sous contraintes (coude 75° au moins, plus de bras replié), prise du manche réellement active, frappe choisie une fois, crosse qui ne se retourne plus en fin de tir, fondu de la crosse stable, quatre poses de porteur ajoutées à la planche des mouvements.
- État : partiel — 168 tests, simulation identique à main ; mesuré sur un match à 60 images/s en temps virtuel (coude du porteur 27° → 80°, pire saut de crosse 167° → 49°) ; pas vu en mouvement réel.
- Fichiers : src/render/figures.js, perso.js, view.js, model.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md.
- Piège : pour mesurer un match image par image dans le nuage, horloge virtuelle de Playwright (`page.clock.install()` avant le chargement, `pauseAt`, puis `runFor(1000/60)`) ; en temps réel on n'a que 8 images/s.
- Prochaine étape : étape 2 de M2 (cycles de patinage et croisés), puis étape 3.

## 2026-12-29 — nuage — Avenant M2, étape 2 : cycles de patinage et croisés
- Fait : couche de base dans `drive` (cycles `Patinage_Cycle`, `Sprint_Cycle`, `Croise_*`, `Patinage_Arriere_Cycle` calés sur la foulée) sous le geste du haut du corps ; bras du porteur calculés sur les épaules du cycle ; foulée à la longueur de chaque cycle ; crosse reposée sur la piste ; fondus qui gardent leur côté.
- État : partiel — 168 tests, simulation identique à main ; mesuré sur un match en temps virtuel (ripage médian 1,14 → 0,72 m/s, pire saut de crosse 29°) ; pas vu en mouvement réel, images par seconde non comparées.
- Fichiers : src/render/perso.js, figures.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md.
- Piège : dans les cycles M2 livrés, la crosse passe 10 cm sous la piste (bassin plus bas, `Prop_MainGauche` non animé) ; une capture de côté trompe (la crosse est plus près de la caméra), mesurer le point le plus bas du maillage.
- Prochaine étape : étape 3 de M2 (départ, freinages, pivots, demi-tour), après jugement de Thibault en match.

## 2026-12-29 — nuage — Avenant M2, étape 3 : départ, freinages, pivots
- Fait : `gesteDeBase` (figures.js) choisit `Depart`, `Freinage_*` (deux côtés), `Pivot_*`, `Demi_Tour` et les joue dans la couche de base ; orientation du bassin retirée des gestes (`sansLacet`) ; `&ms=` sur la planche des transitions.
- État : partiel — 168 tests, simulation identique à main ; mesuré sur un match en temps virtuel (aucun saut de crosse au-delà de 28°) ; sortie de freinage et demi-tour jamais déclenchés sur ce match, pas vu en mouvement réel.
- Fichiers : src/render/figures.js, perso.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md.
- Piège : le côté du dérapage (`u.skidSide`) n'est connu qu'une image après `p.skid` ; l'ordinateur change `p.back` deux fois en un quart de seconde.
- Prochaine étape : jugement de Thibault en match ; points 8 et 12 du diagnostic (départ trop vif, toupie à l'arrêt) relèvent de M3 ; roue libre, dos, vie à l'arrêt : avenant à écrire.


## 2026-12-29 — nuage — Avenant Q : palet noir, bascule et tranche, conduite des deux faces
- Fait : `src/sim/palet.js` (disque rigide, 8 sous-pas), palet noir à repères gris, `Conduite` (aller-retour du palet, palette par-dessus, côté extérieur en virage), planche `conduite`, 5 tests.
- État : partiel — 173 tests ; 40 matchs : 6,6 buts, 1,8 faute ; pas vu en mouvement réel, ni en ligne à deux écrans.
- Fichiers : src/sim/palet.js, physics.js, rules.js, match.js, src/render/palet.js, conduite.js, view.js, figures.js, effets.js, tools/poses.html, docs/specs/001-elite27.md, CLAUDE.md, README.md.
- Piège : le test « jamais le même patineur » (human.test.js) dépend de la graine : sur `main`, il échoue avec 200 (« sans patineur hors tir (whistle) »), défaut antérieur à corriger à part.
- Prochaine étape : jugement de Thibault en match.

## 2026-12-29 — nuage — Deux manettes : le joueur 2 sans commandes
- Fait : manettes attribuées à l'appui sur un bouton (`Input.attribuer`), plus par l'emplacement du navigateur ; manette vue deux fois écartée ; places gardées ; page « Manettes » (connexion, essai, attribution) avant un match à deux ; Start reprend le match en pause.
- État : partiel — essayé avec des manettes simulées seulement ; cause exacte chez Thibault supposée (emplacement 2 pris par un appareil fantôme ou un double).
- Fichiers : src/input/input.js, src/main.js, src/ui/controls.js, src/ui/manettes.js, tests/manettes.test.js.
- Prochaine étape : Thibault essaie avec ses deux manettes.
