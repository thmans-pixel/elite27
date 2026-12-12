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
