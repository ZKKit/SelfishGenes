# SelfishGenes

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **Français** · [Español](README.es.md) · [Latina](README.la.md)

**Un jeu de survie cellulaire à deux joueurs sur un plateau de 15 × 15 cases.**
Déplacez vos cellules, laissez le Jeu de la vie de Conway remodeler le plateau,
et gardez votre colonie en vie pendant que le pool génétique adverse disparaît.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![SelfishGenes — position initiale](docs/screenshot.fr.png)

## Jouer localement en trois étapes

Vous avez seulement besoin de **[Node.js](https://nodejs.org/) 22.12 ou plus
récent**. npm est fourni avec Node.js. Aucun compte, clé d'API ni extension de
navigateur n'est nécessaire.

1. **Installez Node.js.** Téléchargez la version **LTS** actuelle sur
   [nodejs.org](https://nodejs.org/) et terminez l'installation. Si un terminal
   était déjà ouvert, fermez-le et rouvrez-le ensuite.
2. **Ouvrez un terminal dans le dossier du projet.**

   - Windows : ouvrez le dossier `SelfishGenes` dans l'Explorateur de fichiers,
     cliquez dans la barre d'adresse, tapez `powershell`, puis appuyez sur Entrée.
   - macOS : dans le Finder, faites un clic droit sur le dossier et choisissez
     **Nouveau terminal au dossier** (ou ouvrez Terminal et utilisez `cd` pour
     rejoindre le dossier).
   - Linux : ouvrez un terminal dans le dossier du projet.

3. **Exécutez ces deux commandes.** `npm install` n'est nécessaire que la
   première fois et télécharge les dépendances. `npm run dev` démarre le serveur
   local du jeu.

   ```bash
   npm install
   npm run dev
   ```

Ouvrez **http://127.0.0.1:5173** dans votre navigateur. Gardez le terminal ouvert
pendant que vous jouez. Appuyez sur **Ctrl+C** dans le terminal pour arrêter le
serveur.

> **Si la commande n'est pas reconnue :** vérifiez que Node.js est bien installé
> avec `node --version` et `npm --version`. Rouvrez un terminal après avoir
> installé Node.js. Le jeu nécessite Node.js 22.12 ou plus récent.

Le jeu dans le navigateur s'exécute entièrement sur votre ordinateur.
L'entraînement de l'agent neuronal en Python est facultatif ; `npm install`
installe tout ce qu'il faut pour jouer.

## Votre première partie

1. Laissez **Humain contre Humain** sélectionné, puis cliquez sur **Commencer
   une nouvelle partie**.
2. À votre tour, cliquez sur l'une de **vos propres cellules** (un disque noir
   ou blanc mis en évidence), puis sur une case vide mise en évidence à côté.
3. Les Noirs jouent en premier, puis les Blancs. Après le coup des Blancs, les
   deux joueurs cliquent sur **Confirmer** (ou appuient sur **Espace**) pour
   exécuter la mise à jour de la Vie.
4. Le jeu annonce le vainqueur. Commencez une autre partie quand vous le
   souhaitez.

Vous pouvez changer le mode, l'adversaire ordinateur et le rythme dans **Réglage
de la partie**. Les nouveaux réglages s'appliquent après avoir cliqué sur
**Commencer une nouvelle partie**.

Vous voulez une première partie plus simple ? Choisissez **Humain contre
Ordinateur**, sélectionnez **Drift**, puis cliquez sur **Commencer une nouvelle
partie**. Drift est l'adversaire aléatoire. Pour les règles complètes et les
commandes au clavier, ouvrez le **Guide de jeu** dans l'en-tête de l'application.

### Déroulement d'une manche

- Déplacez exactement **une** de vos cellules vers une case vide qui la touche
  (horizontalement, verticalement ou en diagonale). Il est interdit de passer ou
  de capturer.
- Après que les Noirs et les Blancs ont joué et confirmé, tout le plateau est
  mis à jour une seule fois, simultanément, selon le **Jeu de la vie de Conway
  (B3/S23)** :
  - une cellule vivante avec 2 ou 3 voisins vivants survit ;
  - une case vide avec exactement 3 voisins vivants donne naissance à une
    cellule ;
  - toutes les autres cellules vivantes meurent.
- Chaque cellule vivante compte comme voisin, y compris les **cellules
  cancéreuses** grises.
- Trois parents noirs créent une cellule noire ; trois parents blancs créent une
  cellule blanche. Toute autre combinaison de parents crée un cancer.

Vous gagnez si votre colonie est la dernière à avoir des cellules, ou si vous
laissez l'adversaire sans coup légal. Si les deux pools génétiques sont encore
vivants après la manche 511, la partie est nulle. La spécification complète se
trouve dans [`docs/RULES.md`](docs/RULES.md).

## Modes de jeu

| Mode | Ce qu'il fait |
| --- | --- |
| **Humain contre Humain** | Deux personnes jouent sur le même écran. |
| **Humain contre Ordinateur** | Jouez les Noirs ou les Blancs contre un agent intégré. |
| **Ordinateur contre Ordinateur** | Regardez deux agents jouer ; mettez en pause, avancez d'un coup ou changez le rythme. |

### Agents ordinateur

| Agent | Niveau | Façon de jouer |
| --- | --- | --- |
| **Drift** | Tout facile | Choisit un coup légal au hasard. Un premier adversaire agréable. |
| **Starter** | Facile | Minimax à deux demi-coups : matériel, mobilité et exposition au cancer. |
| **Sage** | Fine | Recherche alpha-bêta à quatre demi-coups avec 48 candidats à la racine. |
| **Oracle** | Difficile | Recherche alpha-bêta à six demi-coups par approfondissement itératif, avec 48 candidats à la racine. |
| **Lineage** | Entraînée | Un petit réseau neuronal avec PUCT MCTS, exécuté localement dans le navigateur. |

Les agents artisanaux n'ont pas de classement Elo. Oracle cherche plus loin que
Sage et réfléchit plus longtemps. L'agent entraîné Lineage utilise le modèle
ONNX de [`public/models`](public/models) et lance 48 simulations par coup sur
votre ordinateur.

## Fonctionnalités

- Jeu complet sur 15 × 15 avec indications de coups légaux, surbrillance du
  dernier coup, populations et compteur de manches.
- Modes humain contre humain, humain contre ordinateur et ordinateur contre
  ordinateur.
- **Guide de jeu** intégré, couvrant chaque règle et chaque cas limite.
- **Replay et relecture de l'historique** avec première position, coup précédent,
  coup suivant, dernière position, curseur de chronologie et lecture du replay.
- **Sauvegardez et chargez des parties** au format JSON depuis le panneau
  **Journal des coups**.
- **Retourner le plateau** change la vue sans modifier l'état réel de la partie.
- Jeu au clavier et libellés accessibles aux lecteurs d'écran.
- **Six langues d'interface** : anglais, chinois simplifié, chinois traditionnel,
  français, espagnol et latin. Le choix de la langue est mémorisé sur votre
  appareil.
- Mise en page adaptative pour ordinateur, tablette et téléphone.
- Chaîne d'entraînement Python facultative et carnet Google Colab pour créer de
  nouveaux agents neuronaux.

## Sauvegarder, rejouer et reprendre une partie

Utilisez les icônes du panneau **Journal des coups** pour télécharger une partie
en JSON ou en importer une. Un enregistrement inachevé reprend à sa dernière
position. Un enregistrement terminé s'ouvre au début pour que vous puissiez le
rejouer.

La chronologie reste visible avant le premier coup, mais ses contrôles sont
désactivés tant qu'il n'y a rien à rejouer. Pendant la relecture d'une position
antérieure, le plateau est en lecture seule ; utilisez **Revenir à la position
actuelle** pour continuer. Téléchargez une partie avant d'en importer une autre
si vous voulez la conserver. Les fichiers de plus de 10 Mo sont refusés.

## Commandes utiles

Exécutez les commandes depuis le dossier du projet.

| Commande | Ce qu'elle fait |
| --- | --- |
| `npm run dev` | Démarre le serveur de développement sur http://127.0.0.1:5173. |
| `npm run build` | Vérifie les types et crée une version optimisée dans `dist/`. |
| `npm run preview` | Sert localement la version de production. |
| `npm run typecheck` | Vérifie les types TypeScript. |
| `npm test` | Exécute les tests unitaires TypeScript avec Vitest. |
| `npm run test:e2e` | Exécute les tests de navigateur Playwright. Google Chrome doit être installé. |

Totaux actuels des tests : **81 tests unitaires TypeScript**, **78 tests Python**
et **19 tests de navigateur Playwright**. Les tests de navigateur démarrent
automatiquement le serveur local. Le flux de développement est décrit dans
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## Documentation complémentaire

*Les documents techniques détaillés ci-dessous sont actuellement en anglais.*

- [Règles telles qu'implémentées](docs/RULES.md) — la machine à états exacte et
  les cas limites.
- [Agents IA et modèle Lineage](docs/AI_MODEL.md) — architecture des agents,
  encodages, enregistrements et arène en ligne de commande.
- [Entraîner l'agent neuronal](docs/TRAINING.md) — environnement Python
  facultatif, auto-jeu, évaluation et export ONNX.
- [Entraînement dans Google Colab](colab/README.md) — flux de travail facultatif
  avec carnet.
- [Contribuer](CONTRIBUTING.md) et [notes de sécurité](SECURITY.md).

## Organisation du projet

```text
src/
  engine/        Moteur de règles TypeScript pur
  ai/            Agents artisanaux, MCTS neuronal, intégration ONNX
  game/          Déroulement des parties, enregistrements, validation, replay
  components/    Interface React et guide de jeu intégré
  i18n/          Traductions vers cinq langues, dépendantes du texte anglais
public/
  models/        Modèle ONNX Lineage entraîné et métadonnées
  textures/      Images générées du plateau et du cadre
  ort/           Fichiers d'exécution ONNX Runtime Web
tests/e2e/       Tests de navigateur Playwright
training/        Moteur Python, entraînement et tests facultatifs
scripts/         Arène en ligne de commande, générateurs de tests et aide Colab
docs/            Règles, IA, entraînement et captures d'écran
colab/           Carnet Google Colab, guide et instantané de départ facultatif
```

Le code du navigateur utilise React + TypeScript + Vite. Le moteur de règles
n'a aucune dépendance au DOM ni à un framework. La chaîne d'entraînement
facultative utilise PyTorch et exporte un modèle ONNX compatible avec le
navigateur. Les détails d'encodage se trouvent dans
[`docs/AI_MODEL.md`](docs/AI_MODEL.md).

### Environnement Python facultatif pour l'entraînement

Python n'est **pas** nécessaire pour compiler, tester ou jouer au jeu web. Pour
entraîner ou évaluer des modèles, créez un environnement Python 3.13 et installez
les paquets de [`training/requirements.txt`](training/requirements.txt). Le guide
d'entraînement contient des exemples complets pour PowerShell et Google Colab.

## Vie privée et données

- SelfishGenes n'a ni compte, ni publicité, ni analyse d'audience, ni télémétrie.
- Le jeu s'exécute entièrement dans votre navigateur. Les données de partie
  restent sur votre ordinateur.
- Le seul stockage du navigateur utilisé par l'application est le stockage local
  pour la langue de l'interface.
- Télécharger un enregistrement crée un fichier JSON local. Importer un
  enregistrement lit uniquement le fichier que vous choisissez.
- Le dépôt ne contient pas les environnements locaux, les paquets installés, les
  résultats de build, les caches, la sortie des tests ni les gros dossiers
  locaux `training/runs/`. Un instantané compact pour le flux Google Colab
  facultatif se trouve dans `colab/SelfishGenes_Colab_bundle.zip`.

## Limites connues

- Pas de jeu en ligne ni de sauvegarde automatique dans le cloud. Utilisez
  Télécharger/Importer pour déplacer un enregistrement d'un appareil à l'autre.
- La relecture de l'historique est en lecture seule : elle ne revient pas en
  arrière dans la partie en cours et ne la branche pas.
- L'entraînement est facultatif et gourmand en processeur. Le jeu dans le
  navigateur n'a pas besoin de Python.

## Licence

SelfishGenes est publié sous la [licence MIT](LICENSE).

Copyright © 2026 SelfishGenes contributors. Les dépendances tierces conservent
leurs propres licences ; consultez `package.json`, `package-lock.json` et les
fichiers de licence des paquets installés.
