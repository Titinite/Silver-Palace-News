# Silver Palace News 🇫🇷

Publie automatiquement les actualités françaises de **Silver Palace** dans un salon Discord.

Le projet tourne sur GitHub Actions, sans serveur ni hébergement.

> Projet de fan non officiel, sans lien avec Elementa ni Silver Studio.

## Fonctionnement

1. Toutes les heures, GitHub Actions lance `index.mjs`.
2. Playwright ouvre la [page Actualités officielle](https://silverpalace.elementagames.com/fr-fr/news) et lit les articles.
3. Les nouveaux articles sont envoyés sur Discord via un webhook.
4. Les articles déjà traités sont enregistrés dans `seen.json` pour éviter les doublons.

Au premier lancement, seule l'actualité la plus récente est publiée.

## Structure

| Fichier | Rôle |
|---|---|
| `index.mjs` | Lecture des actualités et envoi sur Discord |
| `.github/workflows/news.yml` | Planification et exécution |
| `seen.json` | Historique, généré automatiquement |

## Installation

1. Forker ou copier ce dépôt. En cas de copie, supprimer `seen.json` pour repartir de zéro.
2. Créer un webhook Discord : **Modifier le salon → Intégrations → Webhooks**.
3. Ajouter son URL dans **Settings → Secrets and variables → Actions**, sous le nom `DISCORD_WEBHOOK`.
4. Lancer un premier test : **Actions → Silver Palace News → Run workflow**.

> ⚠️ L'URL du webhook doit rester secrète : ne jamais l'écrire dans le code.

## Configuration

| Réglage | Emplacement |
|---|---|
| Fréquence | `cron` dans `news.yml` (heure UTC) |
| Actualités ignorées | `IGNORE` dans `index.mjs` |
| Nom et couleur des messages | `username` et `color` dans `index.mjs` |

Par défaut, les avis de sanctions de comptes sont ignorés.

## Lancer en local

Prérequis : Node.js 22 ou plus.

```bash
npm install --no-save playwright
npx playwright install chromium
DISCORD_WEBHOOK="url_du_webhook" node index.mjs
```

Sous Windows (PowerShell), remplacer la dernière ligne par :

```powershell
$env:DISCORD_WEBHOOK="url_du_webhook"; node index.mjs
```

## Limites

- GitHub peut retarder les exécutions planifiées.
- Un changement de structure du site officiel peut nécessiter une mise à jour du script.
- Les messages renvoient vers la page Actualités, pas vers l'article précis.
