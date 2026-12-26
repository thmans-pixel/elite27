# Tâches de Élite 27

Feuille de route lue par la page Projets de Rick. Une tâche faite : remplacer `[ ]` par `[x]`. Priorité : **P1** maintenant, **P2** ensuite, **P3** plus tard. Ne pas modifier ni dupliquer l'identifiant en fin de ligne (`<!-- … -->`). Une tâche **Terrain** ou **Décision** revient à Thibault.

## 0. Mouvements

Maintenant · environ 3,5 j · **Fini quand** : les lots M1 et M2 sont jugés en match.

- [ ] **Juger les transitions en match (M1)** — Terrain · `elite27` · 0,2 j · P1 <!-- p0-juger-m1 -->  
  ?demo=1, le ralenti du but et le jeu en ligne.
- [ ] **Déposer les fichiers .blend des joueurs et du gardien** — Terrain · `elite27` · 0,2 j · P1 <!-- p0-fichiers-blend -->  
  M2 ne peut pas commencer sans eux ; ils sont absents du dépôt.
- [ ] **Nouveaux gestes du joueur et du gardien (M2)** — Code · `elite27` · 3 j · P2 <!-- p0-gestes-m2 -->  
  Après le dépôt des fichiers .blend. Spec, avenant M, et docs/3d/brief-blender.md ; reprendre le bras gauche du tir.
- [ ] **Valider les temps de passage dans la logique (M3)** — Décision · `elite27` · 0,1 j · P3 <!-- p0-valider-m3 -->  
  À décider après M1 et M2 : cela change le jeu.

## 1. Fluidité et téléphone

Ensuite · environ 2,2 j · **Fini quand** : le jeu est mesuré et tient sur un téléphone.

- [ ] **Ajouter une mesure d'images par seconde reproductible** — Code · `elite27` · 1 j · P2 <!-- p1-mesure-ips -->  
  Un mode d'essai qui joue la démonstration et affiche la moyenne et les pires images, dans les trois qualités. Demandé par les critères laissés ouverts de l'avenant K.
- [ ] **Relire la saison sur petit écran** — Code · `elite27` · 1 j · P2 <!-- p1-saison-mobile -->  
  Critère ouvert de la spec : calendrier, classement et play-offs à 390 px de large.
- [ ] **Jouer un match entier au doigt** — Terrain · `elite27` · 0,2 j · P2 <!-- p1-match-doigt -->  
  Sur un vrai téléphone.

## 2. En ligne

Ensuite · environ 1,5 j · **Fini quand** : les critères du jeu en ligne sont constatés.

- [ ] **Essai à deux appareils, puis à trois ou quatre** — Terrain · `elite27` · 0,5 j · P1 <!-- p2-essai-ligne -->  
  Même score, même temps, coupure de moins de 30 secondes, arbitre à distance.
- [ ] **Faire respecter la règle du téléphone par le serveur** — Code · `elite27` · 1 j · P3 <!-- p2-regle-telephone -->  
  Critère ouvert : seul le navigateur l'applique aujourd'hui. Dire d'abord ce que le serveur peut vraiment vérifier.
