# Thymio assistant

Assistant vocal pour le Thymio 3 et, surtout, **outil pour comprendre comment un assistant vocal fonctionne** (enfants d'environ 10 ans). Tout se passe dans le navigateur : les modèles sont téléchargés une fois, puis rien n'est envoyé à un serveur pour comprendre ou répondre.

**En ligne : <https://francescomondada.github.io/thymio3-assistant/>**

Deux modes :

- **Assistant** : un bouton rond et la conversation, rien d'autre.
- **Transparent** : la même chose, vue de l'intérieur (chaque opération, sa durée, ses calculs, les modèles et la mémoire).

La définition de l'application (en anglais, avec les décisions prises) est dans [DEFINITION.md](DEFINITION.md).

## Pour les enseignants

Une leçon prête à projeter, qui ouvre un assistant vocal pièce par pièce (20 diapositives, en français) :

- [les diapositives en PowerPoint](docs/diapositives-enseignants.pptx), modifiables (PowerPoint, Keynote, LibreOffice, Google Slides), avec les notes pour l'enseignant.

La leçon n'a pas encore été donnée en classe.

Sources dans `docs/slides/` ; les dessins au trait sont faits par `node scripts/sketches.mjs`, et `npm run docs:slides` refait le fichier PowerPoint (avec Chrome).

## Ce qu'il faut

- Un ordinateur avec **Chrome** (WebGPU pour les modèles, Web Bluetooth pour le robot) et un microphone.
- Au premier usage, environ **1,5 Go** à télécharger ; le navigateur les garde.
- Un Thymio 3 (facultatif) : sans robot, les réponses sortent sur l'ordinateur et les ordres ne sont pas exécutés.

## La chaîne

On dit **une phrase qui commence par « Thymio »**. Elle passe par :

| Opération | Ce qui la fait |
|---|---|
| Capture du son | microphone, 16 kHz |
| Découpage | détection de voix (VAD), Silero |
| Transcription | Whisper small |
| Mot-clé | la phrase commence-t-elle par « Thymio » ? |
| Code | modèle de langage (LLM), Qwen2.5 Coder 1.5B : un petit programme Python |
| Vérification | seules les instructions autorisées passent |

Ensuite :

- **un ordre** : le programme est envoyé au robot ; il dit « D'accord, j'exécute ton ordre ! » et l'exécute (30 s au plus, bouton central = stop) ;
- **une question** (le modèle n'écrit aucun programme) : le modèle écrit une réponse courte, Piper en fait une voix, compressée en MP3, envoyée par Bluetooth et jouée par le robot ;
- **un refus** de la vérification : le robot dit « Je ne sais pas faire ça ».

Pendant que le modèle écrit, le robot dit « Je réfléchis ». Ces trois phrases fixes sont préparées une fois et gardées dans le robot : la page les y enregistre elle-même, dès que le robot est connecté et la voix chargée, et recommence quand leur texte change. Une chose à la fois : une phrase qui arrive pendant un ordre n'est pas lue (« occupé »). Le micro est coupé pendant que le robot ou l'ordinateur fait un son.

Les modèles se changent dans les réglages (Whisper tiny / base / small, plusieurs modèles de langage, plusieurs voix), ainsi que la langue (français, anglais, allemand, italien). **La langue choisie est celle de toute l'application** : interface, reconnaissance, réponses et voix ; elle est gardée d'une visite à l'autre. Les phrases de l'interface sont dans `src/words.js`, une ligne par phrase (français, anglais, allemand, italien) ; `npm test` signale une phrase sans traduction. Les traductions n'ont pas été relues par des personnes de langue maternelle.

## Utiliser

Le bouton rond charge les modèles, écoute, ou s'arrête. « Écrire » permet de taper la phrase au lieu de la dire. Les réglages sont dans le panneau qui s'ouvre en touchant l'icône de l'application, en haut à gauche (ou la touche `D`), comme dans les autres applications Thymio : langue, apparence, montrer le programme (mode Assistant), lien vers l'application (code QR générique ou iOS · Bluefy), robot (phrases gardées, arrêt), modèles, écoute, essais, journal. En haut à droite : la connexion au robot ; une fois connecté, son nom, sa batterie (lue à la connexion) et la version de son micrologiciel, avec « Déconnecter ».

**Une pause après « Thymio »** : si l'enfant dit « Thymio », s'arrête un instant, puis donne l'ordre, la détection de voix coupe le son en deux. Après « Thymio » seul, la phrase suivante qui commence dans les 3 s (réglable, 0 = jamais) est prise pour l'ordre. Une phrase complète est traitée dès qu'elle se termine, sans attente.

**Couleurs du sol** : les programmes peuvent lire le capteur de couleur (`sees("red")` : rouge, orange, vert, bleu, violet, blanc, noir ; les deux verts comptent comme « vert »). Les seuils sont ceux du micrologiciel : un sol en bois peut être pris pour de l'orange. Les couleurs n'ont pas été vérifiées une à une sur le robot.

**Questions sur ce que le robot perçoit** (« Es-tu au bord de la table ? », « Tu vois un obstacle ? ») : le modèle écrit un programme qui lit le capteur et choisit une phrase ; le robot l'exécute, puis la phrase est prononcée.

**Questions sur le robot** : le petit modèle invente volontiers des chiffres. Les faits vrais sur Thymio sont donc écrits dans la consigne du modèle (`THYMIO_FACTS` dans `src/chat.js`, quatre langues). Ajouter un fait à cet endroit pour que le robot puisse le dire. Cela réduit les erreurs sans les supprimer.

**Si le micro n'entend rien** : la page écoute l'entrée son choisie par l'ordinateur (réglages du système ou de Chrome), qui n'est pas forcément celle du casque. Elle affiche un message si le micro est refusé ou si aucun son n'arrive.

## Le mode transparent

- **En haut, un petit compteur de calculs** depuis l'ouverture de la page, en trois parts : l'**écoute**, les **fausses détections** (sons lus qui n'étaient pas pour Thymio) et les calculs **utiles**. Le toucher l'ouvre : explications, comparaison avec le robot, remise à zéro.
- **Au démarrage** : un encadré « Comment démarrer » et un exemple de chaîne, tant qu'il n'y a pas de tentative.
- **Les tentatives** sont empilées, la plus récente en haut (20 au plus, tant que la page est ouverte). Le bruit de la salle (segments sans « Thymio ») est affiché aussi (une case permet de le masquer) ; il est compté à part et ne chasse jamais une tentative.
- **Une tentative dépliée** montre : le total des calculs, puis **une case par opération**, dans l'ordre, à lire de gauche à droite (« ∥ » : en même temps) ; la fiche de l'opération choisie (ce qu'elle produit, ses chiffres) ; le graphe et le tableau. « Rejouer » et les flèches la repassent.
- **Le graphe** : une ligne par processeur ou liaison ; la longueur est le temps, l'épaisseur les calculs par seconde. « Grossir les lignes fines » rend visibles les petites.
- **Pas à pas** : chaque opération attend « Suivant » (ou la barre d'espace).
- **Modèles et mémoire** : Internet, disque, mémoire, robot ; chaque modèle est une boîte aussi haute que la place qu'il prend. On peut le charger, en changer, le supprimer du disque.

## Les calculs : ce qui est mesuré, ce qui est estimé

**Mesurés** : les durées, les tokens lus et écrits par le modèle de langage, les octets (MP3, Bluetooth), les fichiers du disque, la mémoire graphique réservée (`src/probe.js`), les blocs WebAssembly.

**Estimés** (`src/work.js`) : le nombre de calculs. Un navigateur ne peut pas compter ce que fait la puce ; le nombre est déduit du plan publié de chaque réseau. **Un calcul = une multiplication ou une addition.** À l'écran : « 390 milliards de calculs », et le temps pendant lequel **le Thymio devrait éviter des obstacles** pour en faire autant (ici 31 ans) : son comportement d'évitement est un tout petit réseau, environ 40 calculs 10 fois par seconde.

| Opération | Comment c'est compté | Ordre de grandeur |
|---|---|---|
| Découpage (Silero) | couches comptées dans le fichier du réseau : 1,4 million par fenêtre de 32 ms | 43 millions par seconde de son |
| Transcription (Whisper small) | 30 s d'écoute **quelle que soit la durée** (un segment court est complété par du silence), puis chaque token écrit | 390 milliards par segment, même pour un bruit |
| Modèle de langage (Qwen 1.5B) | chaque token lu (poids sans la table des tokens) ou écrit (tous les poids), plus l'attention aux tokens précédents | 2,7 milliards par token lu ; 3 à 4 milliards par token écrit |
| Voix (Piper) | couches comptées d'après le plan du réseau, qui travaille de plus en plus finement | 3 à 5 milliards par seconde de voix |
| Capture, MP3 | traitement de signal, sans réseau : valeurs très approximatives | millions par seconde de son |

Rien n'est compté pour le mot-clé et la vérification (presque rien), ni pour Bluetooth et le robot. La marge est large : la méthode de calcul de la puce (arrondis, raccourcis) n'est pas visible, et les tokens de Whisper sont devinés d'après la longueur du texte. Les tailles des modèles viennent de Hugging Face (vérifiées le 2026-12-27).

Pas encore montré : le spectrogramme que lit Whisper, et les candidats à chaque token du modèle de langage. Pas encore fait : arrêt par la voix.

## Lancer sur son ordinateur

```bash
npm install
npm run dev      # http://localhost:5183
npm test
```

Le port est celui de `thymio3-voice` : les modèles déjà chargés par le navigateur sont partagés ; n'en lancer qu'un à la fois.

La version en ligne est republiée à chaque envoi sur `main` (`.github/workflows/deploy.yml`). À son adresse, le navigateur retélécharge les modèles, et comme GitHub Pages n'envoie pas les en-têtes d'isolation du serveur local, ce qui tourne en WebAssembly (dont la voix) n'utilise qu'un seul cœur.

**Essayer sans micro** : `testdata/phrases-fr.wav` contient quatre phrases (voix de synthèse). Dans la console du navigateur : `await assistant.loadModel('stt')`, puis `assistant.feedAudio(await assistant.decodeTo16k(await (await fetch(...)).arrayBuffer()))`.

## Les fichiers

- **La chaîne** : `src/listen.js` (micro et détection de voix), `src/stt.js`, `src/engine.js` (une phrase → décision ; règle « occupé »), `src/wake.js` et `src/session.js` (mot-clé), `src/chain.js` (modèle de langage → vérification → voix → robot ; testé sans modèle ni robot), `src/llm.js`, `src/chat.js`, `src/pyscript.js` et `src/py/script_mode.py` (vérification et programme du robot), `src/tts.js`, `src/mp3.js`, `src/robot.js`, `src/stored.js` et `src/phrases.js` (les trois phrases gardées dans le robot, enregistrées toutes seules), `src/battery.js`, `src/assistant.js` (le tout).
- **L'interface** : `src/App.jsx`, `src/ui/`, `src/views/` (`Journey` : la pile ; `Attempt` : une tentative ; `Card` : une opération ; `Graph`, `Counter` : le compteur ; `Memory`, `Settings`, `Start`, `Assistant`), `src/share.js` et `src/qr.js` (code QR de l'application), `src/ops.js` (noms et explications des opérations), `src/team.js` (textes des modèles).
- **Les mesures** : `src/trace.js` (ce qui est enregistré), `src/work.js` (estimations), `src/counter.js` (compteur de calculs), `src/probe.js`, `src/inventory.js`, `src/stepper.js`, `src/draw.js`.
- **Pour les enseignants** : `docs/slides/` (diapositives), `scripts/sketches.mjs` (les dessins), `scripts/slides.mjs` et `scripts/pptx.mjs` (le fichier PowerPoint).

## État des essais

- **Avec le robot** : la chaîne (parole, ordre exécuté, question et réponse parlée) a été essayée par l'auteur sur un vrai Thymio 3, avec son micro. Les deux modes de l'interface ont aussi été essayés, puis retouchés d'après ses remarques, dont les nouveaux affichages des calculs et une première version du compteur (avec son micro).
- **Pas encore confirmé sur le robot** : la batterie affichée à la connexion, et l'enregistrement automatique des trois phrases, avec la nouvelle « D'accord, j'exécute ton ordre ! ».
- **Vérifié seulement sur l'ordinateur** : les dernières retouches, dans le navigateur avec des phrases simulées et par les 177 tests.
- **Pas encore essayé** : la voix d'un enfant, une salle de classe bruyante, les codes QR lus par un second appareil.
