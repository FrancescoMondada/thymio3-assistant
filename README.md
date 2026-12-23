# Thymio assistant

Assistant vocal pour le Thymio 3 et, surtout, **outil pour comprendre comment un assistant vocal fonctionne** (enfants d'environ 10 ans).
Deux modes prévus : **Assistant** (juste la fonction) et **Transparent** (chargement et mémoire des modules, opérations dans l'ordre, pas à pas).
Tout est décrit dans [DEFINITION.md](DEFINITION.md) (en anglais).

## La chaîne

Une phrase qui commence par « Thymio » traverse : **Oreilles** (micro + détecteur Silero) → **Lecteur** (Whisper) → **Contrôle du nom** → **Cerveau** (Qwen2.5 Coder 1.5B écrit un programme Python) → **Vérificateur** (liste blanche) → ensuite :
- **un ordre** : le robot dit « D'accord, je m'en occupe ! » (son rangé dans le robot) puis exécute le programme (un seul script, 30 s au plus, bouton central = stop) ;
- **une question** (le Cerveau n'écrit aucun programme) : le Cerveau écrit une réponse courte → **Bouche** (Piper, MP3 16 kbit/s) → envoi Bluetooth → le robot la dit. Sans robot, la réponse sort du haut-parleur de l'ordinateur ;
- **un refus** du Vérificateur : le robot dit « Je ne sais pas faire ça ».
Pendant que le Cerveau travaille, le robot dit « Je réfléchis » (depuis sa propre mémoire). Une chose à la fois : une phrase qui arrive pendant un ordre n'est pas lue, la page l'affiche « occupé ». Le micro est coupé pendant que le robot ou l'ordinateur fait un son.

Fichiers : `src/trace.js` (spans : station, nom, où, modèle, début, fin ; porte pour le pas à pas ; `run`, `begin`, `record`), `src/listen.js` (Oreilles), `src/engine.js` (une phrase → décision → chaîne ; règle « occupé »), `src/chain.js` (Cerveau → Vérificateur → Bouche → Corps, tout injecté donc testé sans modèle ni robot), `src/assistant.js` (modèles, robot, micro, page), `src/robot.js` (lien, sons rangés, réponse, programme ; repris du banc d'essai `thymio3-voice` où chaque appel a été essayé sur un vrai robot, sans son « mode voix » résident), `src/pyscript.js` + `src/py/script_mode.py` (vérificateur et programme du robot, copiés du banc d'essai), `src/chat.js`, `src/llm.js`, `src/tts.js`, `src/mp3.js`, `src/stored.js` (les 3 phrases rangées : think, ok, sorry), `src/wake.js`/`src/session.js` (contrôle du nom : une phrase, « Thymio » au début, pas de fenêtre d'attente).
Pas encore : textes en anglais, allemand et italien, aide, arrêt par la voix.

## Lancer

**En ligne : <https://francescomondada.github.io/thymio3-assistant/>** (republié à chaque envoi sur `main`, voir `.github/workflows/deploy.yml`). À cette adresse, le navigateur retélécharge les modèles (≈ 1,5 Go la première fois) ; GitHub Pages n'envoie pas les en-têtes d'isolation du serveur local, donc ce qui tourne en WebAssembly (dont la synthèse vocale) n'utilise qu'un seul cœur.

Sur son ordinateur :

```bash
npm install
npm run dev      # http://localhost:5183 (même port que thymio3-voice : les modèles déjà chargés par le navigateur sont partagés ; n'en lancer qu'un à la fois)
npm test
```

**Une pause après « Thymio »** : si l'enfant dit « Thymio », fait une petite pause, puis donne l'ordre, la détection de voix coupe le son en deux. Après « Thymio » seul, la phrase suivante qui commence dans les 3 s (réglage « Pause permise après « Thymio » seul », 0 = jamais) est prise pour l'ordre. Aucune attente pour une phrase complète : elle est traitée dès qu'elle se termine.

**Couleurs du sol** : le capteur de couleur sous le robot est disponible dans les programmes par `sees("red")` (rouge, orange, vert, bleu, violet, blanc, noir ; les deux verts comptent comme « vert »). « Avance jusqu'à la feuille rouge », « Quand tu vois du bleu, allume-toi en bleu ». Les seuils sont ceux du micrologiciel : un sol en bois peut être pris pour de l'orange. Pas encore essayé sur un vrai robot.

**Questions sur ce que le robot perçoit** : « Es-tu au bord de la table ? », « Tu vois un obstacle ? », « Quelle couleur vois-tu ? ». Le modèle écrit un programme qui lit le capteur et choisit une phrase (`say("...")`, `say_colour()`) ; le robot exécute le programme, puis la page prononce la phrase sur le robot. Le robot ne reçoit qu'un numéro par phrase. Une phrase dite dans une boucle `while` met fin à la boucle. Au premier essai sur le robot rien n'était dit : le firmware n'envoie un texte court qu'une seconde après la dernière ligne, et la page n'écoutait plus. Le programme termine maintenant par une ligne longue, envoyée tout de suite, et la page attend les retardataires. Essayé sur le robot après correction : les réponses sont bien prononcées.

**L'interface.** Les deux modes ont le même bouton rond : il charge les modèles, écoute, ou s'arrête ; « Écrire » permet de taper la phrase. Tous les réglages sont dans le panneau (icône en haut à droite, touche `D`) : langue parlée, apparence, robot, modèles, écoute, essais, journal. L'interface est en français (textes à corriger : `src/ops.js`, `src/team.js`, `src/views/`).
- **Assistant** : le bouton et la conversation, rien d'autre.
- **Transparent, au démarrage** : un encadré « Comment démarrer » (bouton, phrase à dire, où regarder) tant qu'il n'y a pas encore de tentative (`src/views/Start.jsx`).
- **Transparent** : des noms techniques (microphone, VAD, STT, LLM, TTS…), avec le niveau sonore et la probabilité de parole en direct à côté du bouton.
- **Transparent → Analyse du traitement** : les dernières tentatives sont empilées, la plus récente en haut (20 au plus, tant que la page est ouverte). Chacune se déplie : une case par opération, dans l'ordre où elles se font, à lire de gauche à droite (le même module revient à chaque fois qu'il travaille ; « ∥ » entre deux cases : en même temps), puis la fiche de l'opération (ce qu'elle produit et ses chiffres), le graphe et le tableau ; « Rejouer » et les flèches la repassent. Un nouvel ordre ou une nouvelle question s'ouvre tout seul (et la page défile jusqu'à lui s'il est hors de l'écran) ; la tentative que l'on est en train de regarder reste ouverte aussi. Les segments sans « Thymio » (bruit de la salle) sont comptés à part : masqués, et ils ne chassent jamais une tentative.
- **Le graphe** : une ligne par processeur ou liaison ; la longueur est le temps, l'épaisseur la puissance de calcul. Les tentatives affichées ont la même échelle. « Grossir les lignes fines » rend visibles les petites puissances.
- **Pas à pas** : chaque opération attend « Suivant » (ou la barre d'espace), le micro est coupé pendant ce temps.
- **Transparent → Modèles et mémoire** : Internet, disque, mémoire, robot ; chaque modèle est une boîte aussi haute que la place qu'il prend. Toucher une boîte : rôle, chiffres, charger, changer de taille, supprimer du disque.

**Ce qui est mesuré et ce qui est estimé.** Mesurés : les durées, les tokens lus et générés par le LLM, les octets (MP3, Bluetooth), les fichiers du disque, la mémoire graphique (chaque réservation est comptée par la page, `src/probe.js`), une partie de la mémoire ordinaire (les blocs WebAssembly). **Estimés** (`src/work.js`) : les calculs, ≈ 2 × poids du modèle × nombre de passages, et donc la puissance (calculs / durée). Pour le STT, l'encodeur lit toujours 30 s de son et les tokens sont devinés d'après la longueur du texte ; pour le TTS, c'est un ordre de grandeur. Le mot-clé, la vérification du code et le MP3 n'ont pas de réseau de neurones ; rien n'est estimé pour Bluetooth et le robot.

Pas encore montré : le spectrogramme que lit Whisper, et les candidats à chaque token du LLM.

Fichiers de l'interface : `src/App.jsx` (barre du haut, les deux modes), `src/ui/Talk.jsx` (le bouton et les signaux), `src/views/Assistant.jsx`, `Journey.jsx` (la pile), `Attempt.jsx`, `Card.jsx`, `Graph.jsx`, `Memory.jsx`, `Settings.jsx`, `src/ops.js` (blocs et opérations), `src/work.js` (estimations), `src/trace.js` (ce qui est enregistré et gardé), `src/stepper.js` (pas à pas), `src/draw.js` (onde et axe du temps).

Essayé le 2026-12-22 dans le navigateur de Claude avec des **doublures** à la place des trois modèles (vrai détecteur de voix sur un son de synthèse joué comme un micro : pile, bruit ignoré, rejouer, pas à pas, question et programme, mémoire, largeur de téléphone) : **pas encore avec les vrais modèles, le micro ni le robot** depuis cette refonte.

**Si le micro n'entend rien** : la page écoute l'entrée son choisie par l'ordinateur (réglages son du système ou de Chrome), qui n'est pas forcément celle du casque. Elle affiche un message si le micro est refusé ou si aucun son n'arrive. Un casque réglé à 8000 Hz comme sortie ne la bloque plus.

**Questions sur le robot** : le petit modèle invente volontiers des chiffres. Les faits vrais sur Thymio (capteurs, roues, lumières…) sont donc écrits dans la consigne donnée au modèle pour ses réponses : `THYMIO_FACTS` dans `src/chat.js`, dans les quatre langues. Ajouter un fait à cet endroit pour que le robot puisse le dire. Cela réduit les erreurs sans les supprimer.

`testdata/phrases-fr.wav` : quatre phrases (voix de synthèse) pour essayer sans micro : « Thymio, avance de dix centimètres » · une phrase sans le nom · « Thymio. » seul · « Salut Thymio, comment tu t'appelles ? ».
Dans la console du navigateur : `await assistant.loadModel('stt')`, puis `assistant.feedAudio(await assistant.decodeTo16k(await (await fetch(...)).arrayBuffer()))`.

## Ce qui a été vérifié

**Étape 1** (2026-12-21, panneau du navigateur, Whisper base, voix de synthèse) : 4 phrases sur 4 découpées et lues ; « Salut Thymio » écrit « Salutimeo » (règle ajoutée) ; l'utilisateur a essayé avec son vrai micro : « ça marche ».

**Étape 2** (2026-12-21, panneau du navigateur, Whisper base + Coder 1.5B + Piper siwis-low, **sans robot**) :
- phrases tapées : « avance de dix centimètres » → `forward(10)` en 1,5 s ; « comment tu t'appelles ? » → « Je suis Thymio. » ;
- enregistrement joué en temps réel : lecture 0,5 s, programme 1,2 s, réponse 0,5 s, voix 1,6 s, MP3 10 ms, son sur l'ordinateur ; ordre non exécuté (pas de robot), indiqué ;
- 111 tests (dont `tests/chain.test.js` et `tests/engine.test.js` avec de faux services : ordre des opérations, son « je réfléchis » en même temps que le Cerveau, micro coupé et rendu, refus, programme qui ne finit pas, erreur du Cerveau, règle « occupé »).
- **Pas encore essayé** : tout ce qui touche le **vrai robot** (connexion, ranger les 3 phrases, « je réfléchis », ordre exécuté, réponse envoyée et jouée, micro coupé pendant les sons) ; la voix d'un enfant ; Whisper small ou le Cerveau dans une vraie salle.
