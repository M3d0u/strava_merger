# Strava Helper

Interface HTML, CSS et JavaScript en français, servie par Flask. L’application est prévue pour un seul compte, en local. Python 3.12 ou plus récent et uv sont nécessaires.

## Démarrage

```sh
make launch
```

Ouvre [Strava Helper](http://127.0.0.1:8501). Le serveur écoute sur la machine locale. Il lit les variables d’environnement en priorité, puis le fichier `secrets.toml` à la racine du projet. En son absence, il lit l’ancien fichier `.streamlit/secrets.toml` sans nécessiter Streamlit.

```toml
APP_PASSWORD = "..."
STRAVA_CLIENT_ID = "..."
STRAVA_CLIENT_SECRET = "..."
STRAVA_REFRESH_TOKEN = "..."
```

Garde ces valeurs privées. Si Strava renouvelle le jeton de rafraîchissement, le serveur conserve la nouvelle valeur en mémoire uniquement. Une reconnexion peut être nécessaire au redémarrage.

Pour essayer l’interface avec des données fictives, lance `make demo`, puis ouvre [la démo](http://127.0.0.1:8503). Les modifications de la démo restent en mémoire et l’envoi à Strava est désactivé.

## Utilisation

- Le bilan des sept derniers jours utilise les dates locales des activités chargées. Choisis 50, 100 ou 200 activités. La recherche et le filtre par sport agissent sur la liste uniquement.
- Clique sur un nom pour modifier une activité, appliquer une suggestion ou ajouter la météo. La météo utilise les coordonnées de départ et la date de la séance via Open-Meteo. Lors d’une fusion, elle est recherchée pour chaque départ à l’envoi.
- Coche 2 à 12 activités ou utilise une suggestion vélotaf. Les sélections restent actives après filtrage. Vérifie le sport et les trajets dans l’aperçu.
- **Télécharge les GPX avant toute suppression sur Strava.** L’application ne supprime aucune activité. Les GPX contiennent les traces, les horaires et, si disponibles, l’altitude et la fréquence cardiaque. Ils ne sauvegardent pas toutes les données Strava.
- Le bouton de reprise retrouve la dernière fusion préparée dans l’onglet. Le serveur garde au maximum huit préparations, exports individuels compris, pendant une heure au plus. Un redémarrage vide ce cache.
- Seule la confirmation envoie la fusion. En cas de délai dépassé, vérifie le résultat sur Strava avant de réessayer.
- Les onglets Équipements et Plan marathon donnent accès au kilométrage du matériel et au plan sub-3h existant.

## Plan marathon

La [vue marathon](http://127.0.0.1:8501/#plan) affiche les 29 semaines du fichier `html/plan_marathon.json` dans le tableau de bord. Elle remplace la page HTML autonome. L’accueil utilise les activités récentes. À l’ouverture du plan, le serveur charge les activités de la période par pages de 200. Le bouton Actualiser relance la synchronisation.

- Le rapprochement automatique utilise la date locale, le sport et la distance totale prévue lorsqu’elle est explicite. Sinon, il compare le temps en mouvement à la durée prévue. Une association indique qu’une activité correspond à la séance, sans vérifier chaque fraction ni l’intensité.
- Plusieurs activités compatibles, un écart supérieur à 30 % ou un conflit Upper A/B déclenchent une vérification. Les séances de repos et les trajets vélo restent hors rapprochement.
- Clique sur une séance pour choisir une activité à trois jours près, retirer le lien ou revenir au mode automatique. Chaque sortie ne peut être liée qu’une fois. Le kilométrage hebdomadaire suit les dates réelles, même si la séance est rattachée à une autre semaine.
- Pour renommer une activité associée, clique sur son nom dans le journal ou sur « Renommer avec le plan » dans la fiche de la séance. La suggestion reprend les emojis existants, la semaine, la séance prévue et, pour les entraînements de course, la distance enregistrée. Vérifie les répétitions prévues avant de valider. La météo de départ est ajoutée à tes notes si elle est disponible et qu’aucune température n’est déjà présente. Seul « Enregistrer sur Strava » applique les modifications au compte.
- Échange deux jours de la même semaine par glisser-déposer ou depuis la fiche. Les deux associations sont recalculées. Les corrections et les déplacements restent dans ce navigateur, séparément pour la démo et le compte réel. Ils ne modifient pas Strava.
- Exporte une séance, une semaine ou le calendrier complet au format ICS.

## Vérification

```sh
uv run python -m unittest discover -s tests
uvx ruff check .
uvx ty check
node --test tests/plan.test.mjs
```

## Déploiement Render

La branche `codex/render-strava-helper` contient le Blueprint `render.yaml`. Il définit un service web gratuit à Francfort, avec lancement manuel des déploiements suivants. Les quatre variables du démarrage sont à saisir dans Render. Choisis un mot de passe unique et robuste. Ne copie aucun fichier de secrets dans Git.

Le serveur Gunicorn utilise un seul processus pour partager les aperçus GPX, les sessions et la limitation des connexions entre les requêtes. Le point de contrôle `/healthz` vérifie la présence des variables sans appeler Strava. Un redémarrage invalide les sessions et les aperçus temporaires. Les corrections du plan restent propres à chaque navigateur et à chaque adresse du site.
