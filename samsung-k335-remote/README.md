# Samsung HW-K335 — application de télécommande de remplacement

Application web (PWA, installable sur téléphone) qui reprend les fonctions de la télécommande de la barre de son **Samsung HW-K335** (barre 2.1 avec caisson filaire passif, Bluetooth, entrée optique, AUX, USB).

## Ce qui est vérifié

Les fonctions ci-dessous viennent du manuel Samsung HW-K335 (référence AH68-03017A-02, version publiée sur un site tiers) :

| Fonction | Détail (manuel) | Dans l'application |
|---|---|---|
| Marche / veille | POWER | Oui |
| Sélection d'entrée | SOURCE : D.IN, AUX, BT, TV, USB | Oui (chips + cycle) |
| Volume, muet | VOL +/-, MUTE | Oui (niveau estimé) |
| Modes son | STANDARD, MUSIC, CLEAR VOICE, SPORTS, MOVIE, NIGHT (SOUND EFFECT) | Oui |
| Surround | SOUND (bascule) | Oui |
| Auto Power Link | appui long sur t, entrée D.IN seulement | Oui |
| DRC | appui long sur SOUND EFFECT, en veille seulement | Oui |
| Aigus / basses | -6 à +6 (SOUND CONTROL) | Oui |
| Caisson | -12 à +6 | Oui |
| Synchro audio | 0 à 300 ms (entrée numérique TV) | Oui |
| Égaliseur 7 bandes | 150 Hz à 10 kHz, -6 à +6 (appui long SOUND CONTROL) | Oui |
| Lecture USB | Lecture/pause, piste précédente/suivante | Oui (entrée USB) |
| Répétition | OFF, TRACK, ALL, RANDOM | Oui (entrée USB) |
| Bluetooth | Entrée BT, appairage, Bluetooth POWER ON | Oui (instructions + bascule) |
| Mode télécommande TV | appui long SOUND ; seuls volume et muet répondent | Oui |
| Arrêt automatique | entrée AUX, 8 h, appui long Lecture/Pause | Oui |

Sources : fiche produit [Coolblue](https://www.coolblue.nl/en/product/794873/samsung-hw-k335.html) (le produit est arrêté par Samsung), [page Samsung DE](https://www.samsung.com/de/audio-devices/soundbar/2-1-ch-soundbar-black-hw-k335-zg), manuel repris sur [manualzz](https://manualzz.com/doc/49979824/samsung-soundbar-hw-k335-user-manual).

## Limites à connaître avant de commencer

1. **Une page web ne peut pas piloter la barre directement.** La barre n'a ni Wi-Fi ni API ; le Bluetooth ne transporte que l'audio et les touches du téléphone, pas les commandes de la barre. La seule voie réaliste vers la barre est l'**infrarouge** (IR), depuis un émetteur IR.
2. **Aucun code IR du K335 n'est publié.** Je n'en ai trouvé aucun, et je n'en ai donc pas inventé. Le fichier `codes.json` est vide (`null`) : tant qu'une touche n'a pas de code, l'application refuse de l'émettre en mode IR.
3. **La télécommande d'origine doit être fonctionnelle pour apprendre les codes.** Si elle ne marche plus, il faut d'abord vérifier les piles (2 × AAA), les contacts et la fenêtre IR. Sans télécommande en état de marche, il faut un autre moyen : télécommande universelle ou compatible Samsung, ou codes issus d'une base type Remote Central (à vérifier, aucun code K335 trouvé à ce jour).
4. **Non vérifié :** l'échelle de l'afficheur de volume, le pas de la synchro audio, l'ordre réel de défilement des entrées (SOURCE), la navigation dans l'égaliseur et la touche exacte « t » de l'Auto Power Link. Ces points sont signalés dans l'interface et dans `core.js`.
5. Une application « Samsung Audio Remote » est citée par un revendeur pour ce modèle. Je ne l'ai pas vérifiée : si elle fonctionne avec le K335 en Bluetooth, elle règle le problème sans matériel supplémentaire.

## Lancer l'application

```bash
cd samsung-k335-remote
npm test                 # 18 tests de la logique (node:test, sans dépendance)
python3 -m http.server 8080   # puis ouvrir http://IP-DU-PC:8080 sur le téléphone
```

- **Mode Simulation** (par défaut) : aucun matériel requis. Chaque appui est affiché dans le journal ; l'interface suit l'état comme si la barre répondait. Utile pour valider l'ergonomie.
- **Mode Émetteur IR** : renseignez l'adresse de l'émetteur dans « Connexion et journal ».

L'installation sur l'écran d'accueil nécessite HTTPS (ou `localhost`).

## Contrat avec l'émetteur IR

L'application envoie, pour chaque appui :

```
POST {adresse}/ir
Content-Type: application/json

{ "key": "VOL_UP", "hold": false, "code": "<code appris>", "protocol": "<protocole>" }
```

Une réponse 2xx signifie que le signal a été émis. Un émetteur ESP32 avec un récepteur/émetteur IR, ou un boîtier réseau compatible, peut servir de relais ; le firmware n'est pas inclus dans ce dépôt.

## Remplir `codes.json`

1. Apprenez chaque touche depuis une télécommande fonctionnelle (récepteur IR de type Flipper Zero ou équivalent).
2. Remplacez le `null` correspondant par le code (chaîne brute ou hexadécimale), et renseignez `protocole`.
3. Les 16 touches listées sont celles de la télécommande : `POWER`, `SOURCE`, `VOL_UP`, `VOL_DOWN`, `MUTE`, `SOUND`, `SOUND_EFFECT`, `SOUND_CONTROL`, `TONE_UP`, `TONE_DOWN`, `PLAY_PAUSE`, `PREV`, `NEXT`, `REPEAT`, `BT_POWER`, `T_BUTTON`.

## Structure

- `core.js` — logique pure : états, cycles, bornes, appuis à émettre (sans DOM).
- `app.js` — interface, file de commandes, transport simulation / IR.
- `index.html`, `styles.css` — interface mobile (clair/sombre).
- `codes.json` — codes IR à renseigner.
- `sw.js`, `manifest.webmanifest`, `icon.svg` — installation PWA et cache hors ligne.
- `test/core.test.mjs` — tests de la logique.

Le dossier vit dans le dépôt du site ; si GitHub Pages est activé, ces fichiers seront publiés publiquement. Déplacez-les hors du dépôt si ce n'est pas souhaité.
