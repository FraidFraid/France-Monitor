# Rejeu du 11/12/2026 : hypothèses « lycées » répétées chaque matin

Constat : la note de 7 h annonçait chaque matin les mêmes hypothèses « Violences aux abords des lycées ». Bilan de décembre lu en production le 11/12 : 49 hypothèses émises, dont 38 par cette règle, 4 arrivées.

## Méthode

Vrai moteur (`toSignals`, `evaluate`) et vrai test d'arrivée de la règle, heure par heure, sur la presse archivée (`/api/news`, 52 161 articles du 13/11 au 11/12). Registre en mémoire, manifestations non rejouées. Constats, pas des critères de recette.

## Cause

1. Un incident fondait plusieurs scénarios. L'article a encore moins de 24 h quand la fenêtre passe à la journée de cours suivante (16 h, heure de Paris) : il rouvrait la même hypothèse pour le lendemain. Un événement de presse consolidé garde le même identifiant et prend la date de sa dernière reprise : il restait « récent » plusieurs jours (Strasbourg, lycée Marcel-Rudloff : scénarios des 8, 9 et 10/12 sur le même événement).
2. Le test d'arrivée, lui, exigeait un fait nouveau, non cité. La règle se réannonçait donc sur un fait qui ne pouvait plus la confirmer.
3. Des suites étaient lues comme des incidents : « un lycéen interpellé à son domicile », « trois mineurs déférés », « l'infirmière jugée », « que s'est-il passé lundi ».

## Correctif

Un fait de presse ne fonde qu'un scénario (`freshFacts`, `rules/common.js`), pour les règles « lycées » et « fausses alertes », passées en version 2. Suites d'un incident scolaire écartées par mots-clés (`press-tags.js`).

## Résultat

| Période | Avant | Après |
| --- | --- | --- |
| 1er au 11/12, émises | 51 | 30 |
| 1er au 11/12, arrivées | 10 | 5 |
| 13/11 au 11/12, émises | n.d. | 91 |
| 13/11 au 11/12, arrivées | n.d. | 26 |

Après correctif, du 13/11 au 11/12 : « peu probable » 9 arrivées sur 48 closes, « possibilité réelle » 17 sur 42 ; scénario national 10 sur 11 ; scénario départemental sur un seul incident 15 sur 72.

## Limites

- Presse presque absente de l'archive du 22 au 30/11 (3 à 148 articles par jour contre environ 2 900) : à vérifier côté ingestion.
- En décembre le mouvement retombe : un incident isolé dans un département est rarement suivi d'un autre le lendemain (1 sur 25). Le seuil d'un seul incident n'a pas été changé.
- La règle d'arrêt ne regarde que les scénarios annoncés « probable » ou plus : une règle qui émet beaucoup en « peu probable » n'est jamais mise en revue.
