# Commande Blender : gestes de transition (avenant M, lot 2)

Ce document s'adresse à la session qui travaille dans Blender, sur le PC de Thibault. Il complète
`docs/3d/brief-blender.md` (à relire : § 4 squelette imposé, § 10 règles des animations, § 12 contrôle, § 13 à ne
pas faire). Il ne demande aucun nouveau maillage, aucun nouvel os : seulement des **actions** sur le squelette
existant, ajoutées à `anim-joueur.glb` et `anim-gardien.glb`.

## Pourquoi

Le jeu enchaîne aujourd'hui les gestes par un fondu calculé (avenant M1). Il manque les mouvements que le calcul
ne sait pas inventer : un vrai départ, une entrée et une sortie de freinage, un pivot, et une foulée de patineur
qui ne soit pas un sinus. Ce sont eux qui feront la différence à l'écran.

## Règles (rappel du brief, plus ce qui est propre à cette commande)

- 30 images par seconde, noms d'actions **imposés**, os seulement, doigts animés (les deux mains serrent le manche
  sauf mention contraire), rien sous le sol, les patins **roulent** dans leur axe, ils ne marchent pas et ne
  glissent pas de côté (sauf dérapage, où ils sont en travers).
- Joueur droitier : main gauche en haut du manche, main droite en bas, palette à droite.
- **Tenue des bras** (retour de Thibault du 23 décembre 2026) : le haut du bras est **décollé du buste**, coudes
  écartés, les mains devant le buste. Jamais la main du haut remontée contre l'épaule, jamais le coude coincé
  derrière le dos. À vérifier de face sur chaque image clé.
- « sur place » : `Hips` ne se déplace pas à l'horizontale (il peut monter, descendre, se pencher, tourner).
  Le jeu déplace lui-même le joueur.
- **Cycles** : la première et la dernière image sont identiques (boucle parfaite), vitesse des os continue au
  raccord. Le jeu ne lit pas un cycle au fil du temps : il le cale sur la distance parcourue. Convention :
  - un cycle = **deux poussées** (une par jambe) ;
  - image 0 : le patin **gauche** est au bout de sa poussée (jambe gauche tendue en arrière et sur le côté),
    le patin droit porte le poids ; à la moitié du cycle, c'est l'inverse, en miroir ;
  - `Hips` reste sur place ; le balancement latéral du bassin (jusqu'à 6 cm vers la jambe d'appui) et la
    montée-descente (2 à 3 cm) sont animés.
- **Raccords** : chaque action indique sa pose de départ et sa pose de fin. Quand deux actions se suivent
  (`Freinage_Entree` puis `Freinage_Sortie`), la dernière image de l'une est la première de l'autre, au degré près.

## Famille A : cycles de patinage (joueur) — à faire en premier

| Action | Durée | Type | Description |
|---|---|---|---|
| `Patinage_Cycle` | boucle 1,0 s | sur place | foulée de croisière : poussée latérale longue, retour du patin sous le bassin, buste penché de 20 à 25°, épaules qui contrebalancent la poussée, crosse à deux mains, palette au sol devant à droite |
| `Sprint_Cycle` | boucle 0,7 s | sur place | foulée de sprint : buste à 35°, poussées plus courtes et plus hautes en fréquence, bras qui travaillent, palette qui peut quitter le sol de quelques centimètres |
| `Patinage_Arriere_Cycle` | boucle 1,0 s | sur place | patinage arrière en « C » : assis bas, les patins dessinent des demi-cercles chacun leur tour, buste presque droit, crosse à une main (gauche) tendue devant, la main droite libre à hauteur de hanche |
| `Croise_Gauche` | boucle 0,9 s | sur place | croisé en virage à gauche : corps incliné de 25° vers la gauche, le patin droit passe par-dessus le gauche, puis le gauche ressort par-dessous |
| `Croise_Droite` | boucle 0,9 s | sur place | le miroir, virage à droite (ce n'est pas un simple miroir : la crosse reste à droite) |

Notes pour le jeu (rien à faire dans Blender) : un cycle correspond à 5 m parcourus en croisière ; le jeu mélange
`Patinage_Cycle` et `Sprint_Cycle` selon la vitesse, et y ajoute lui-même l'inclinaison du virage.

## Famille B : départs, freinages, pivots (joueur)

| Action | Durée | Type | Départ → fin | Description |
|---|---|---|---|---|
| `Depart` | 0,8 s | sur place | `Pose_Patinage` → image 0 de `Patinage_Cycle` | trois poussées courtes et rapides, patins ouverts en canard, buste très engagé (40°) qui se redresse à la fin |
| `Freinage_Entree` | 0,3 s | sur place | image 0 de `Patinage_Cycle` → pose de freinage | le bassin et les épaules tournent de 80° vers la **gauche** d'abord, les patins suivent une image ou deux après, en travers, genoux très fléchis, poids en arrière, palette au sol du côté de la course |
| `Freinage_Tenue` | boucle 0,6 s | sur place | pose de freinage | dérapage tenu : petites vibrations des genoux et du buste, rien de plus |
| `Freinage_Sortie` | 0,35 s | sur place | pose de freinage → `Pose_Patinage` | le joueur se redresse, les patins reviennent dans l'axe, puis le buste |
| `Freinage_Entree_D`, `Freinage_Tenue_D`, `Freinage_Sortie_D` | idem | sur place | idem | les mêmes en tournant vers la **droite** (crosse toujours à droite) |
| `Pivot_Avant_Arriere` | 0,4 s | sur place | image 0 de `Patinage_Cycle` → image 0 de `Patinage_Arriere_Cycle` | demi-tour du corps par la gauche en ouvrant le patin gauche (pivot « mohawk »), le regard reste vers l'avant de la course le plus longtemps possible |
| `Pivot_Arriere_Avant` | 0,4 s | sur place | image 0 de `Patinage_Arriere_Cycle` → image 0 de `Patinage_Cycle` | l'inverse |
| `Demi_Tour` | 0,7 s | sur place | image 0 de `Patinage_Cycle` → image 0 de `Patinage_Cycle` | freinage court puis relance dans l'autre sens : `Hips` tourne de 180° autour de la verticale |

Dans les pivots et le demi-tour, la rotation du corps est portée par `Hips` (le jeu la retranche de l'orientation
du joueur) : indique dans la livraison l'angle exact de `Hips` à la dernière image.

## Famille C : gardien

| Action | Durée | Type | Départ → fin | Description |
|---|---|---|---|---|
| `G_Suivi` | boucle 2,0 s | sur place | `Pose_Gardien_Base` | petits ajustements : transferts de poids d'un patin sur l'autre, mitaine qui s'ouvre, tête qui cherche le palet ; plus vivant que `G_Base` |
| `G_Retour_Mitaine` | 0,3 s | sur place | dernière image de `G_Mitaine_Haut` → `Pose_Gardien_Base` | le bras redescend, la mitaine se referme sur le palet puis revient devant |
| `G_Retour_Bouclier` | 0,3 s | sur place | dernière image de `G_Bouclier_Haut` → `Pose_Gardien_Base` | le bouclier et la crosse reviennent devant les jambières |
| `G_Glissade_Gauche`, `G_Glissade_Droite` | 0,4 s | déplacement : 0,8 m de côté | `G_Papillon_Tenue` → `G_Papillon_Tenue` | déplacement en papillon : le patin opposé pousse, les jambières glissent à plat |
| `G_Releve_Extension` | 0,6 s | sur place | dernière image de `G_Extension_Gauche` → `Pose_Gardien_Base` | il ramène la jambe tendue, se remet sur les genoux puis debout ; livrer aussi `G_Releve_Extension_D` depuis `G_Extension_Droite` |

## Reprise : `Tir_Frappe_Arme`

Thibault a signalé le bras gauche de l'armé du tir : le haut du bras est collé au corps et l'avant-bras vrille.
À reprendre : coude gauche écarté du buste, main gauche devant la hanche gauche (pas contre l'épaule), poignet
plié de moins de 60°. Même nom, même durée (0,4 s), même fin (crosse levée) : `Tir_Frappe` part toujours de là,
vérifie que le raccord tient encore.

## Ordre et validation

Une famille à la fois, dans l'ordre A, B, C, puis la reprise ; Thibault valide chaque famille avant la suivante
(brief § 13 : ne pas livrer plusieurs étapes d'un coup). Pour chaque famille, fournis :

- les fichiers `anim-joueur.glb` / `anim-gardien.glb` complets (anciennes actions comprises, inchangées) ;
- pour chaque action : six images clés de profil **et de face**, et une courte vidéo si possible ; pour un cycle,
  la vidéo boucle trois fois ;
- les contrôles chiffrés habituels : mains sur le manche (écart en cm), point le plus bas du corps, pli des
  poignets au pire, et pour les cycles l'écart entre la première et la dernière image (0 attendu) ;
- pour les raccords : l'écart d'angle, os par os, entre la dernière image d'une action et la première de la suivante ;
- une note `LIVRAISON.md` à ajouter dans `docs/3d/livraisons/animations/` (joueur) et `gardien/` (gardien), avec
  ce qui s'écarte de cette commande et pourquoi.

Côté jeu, chaque fichier passera `node tools/modele/controle.mjs fichier.glb` avant d'entrer dans le dépôt.
