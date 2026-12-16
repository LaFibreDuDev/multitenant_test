# Multitenant

Application AdonisJS qui héberge plusieurs sites vitrines, chacun sur son propre nom de domaine, à
partir d'une seule instance. Un client crée son compte, déclare son domaine et met son site en ligne
sans intervention d'un administrateur. Les domaines et leurs certificats HTTPS sont créés dans
[Dokploy](https://dokploy.com) par son API. La mise en ligne sur un domaine demande un abonnement,
payé avec [Stripe](https://stripe.com).

- [Contexte](#contexte)
- [Développement local](#développement-local)
- [Variables d'environnement](#variables-denvironnement)
- [Commandes](#commandes)
- [Abonnements Stripe](#abonnements-stripe)
- [Intégration continue](#intégration-continue)
- [Déploiement avec Dokploy](#déploiement-avec-dokploy)
- [Exploitation](#exploitation)
- [Dépannage](#dépannage)
- [Limites connues](#limites-connues)

## Contexte

### Les acteurs

| Acteur         | Table       | Connexion                          | Ce qu'il peut faire               |
| -------------- | ----------- | ---------------------------------- | --------------------------------- |
| Client         | `customers` | `/signup`, `/login`                | gérer ses sites et son abonnement |
| Administrateur | `users`     | `/admin/login` (pas d'inscription) | gérer tous les sites (`/tenants`) |
| Visiteur       | aucune      | aucune                             | consulter les sites et les tarifs |

Les clients et les administrateurs ont des comptes et des sessions séparés (guards `customer` et
`web`). Toute ligne de la table `users` est un administrateur.

### Routage

Le **domaine principal** est le nom d'hôte de `APP_URL`.

| Requête                           | Réponse                                           |
| --------------------------------- | ------------------------------------------------- |
| `plateforme.fr/`                  | page d'accueil de la plateforme                   |
| `plateforme.fr/tarifs`            | grille des offres                                 |
| `plateforme.fr/sites`             | espace client                                     |
| `plateforme.fr/abonnement`        | abonnement du client                              |
| `plateforme.fr/webhooks/stripe`   | événements envoyés par Stripe                     |
| `plateforme.fr/tenants`           | administration                                    |
| `plateforme.fr/3`, `/3/contact`   | aperçu du site n° 3, même en attente d'activation |
| `client.fr/`, `client.fr/contact` | site actif dont le domaine est `client.fr`        |
| tout autre nom d'hôte             | 404 « Domaine inconnu »                           |

### Cycle de vie d'un site

1. Le site est créé avec le statut `pending`.
2. Le client crée chez son registraire les deux enregistrements affichés sur la page du site :
   - `A` : `client.fr` vers l'IP du serveur (`SERVER_IP`) ;
   - `TXT` : `_site-verification.client.fr` avec son jeton personnel.
3. « Vérifier et activer » contrôle que l'offre du client le permet, puis le TXT et le A, et crée
   le domaine dans Dokploy (port 3333, certificat Let's Encrypt).
4. Le site passe en `active` et répond sur son domaine.

Un administrateur peut activer un site sans l'enregistrement TXT ; le `A` reste obligatoire.
Un client a au plus 5 sites et une tentative d'activation par minute et par site. Supprimer un site
supprime d'abord son domaine dans Dokploy.

### Technique

Node.js 24, AdonisJS 7, Lucid avec SQLite (`better-sqlite3`), vues Edge, Vite, Stripe, tests Japa.

| Dossier               | Contenu                                                     |
| --------------------- | ----------------------------------------------------------- |
| `app/controllers`     | sites, tenants, tarifs, abonnement, webhook, connexions     |
| `app/services`        | sites et quotas, Stripe, appels Dokploy, lectures DNS       |
| `app/middleware`      | `tenant_middleware` retrouve le site à partir de la requête |
| `commands`            | commandes `node ace` du projet                              |
| `database/migrations` | schéma de la base                                           |
| `docs/superpowers`    | document de conception et plan des comptes clients          |
| `start/routes.ts`     | toutes les routes                                           |

## Développement local

Prérequis : Node.js 24 ou plus récent.

```bash
npm ci
cp .env.example .env
node ace generate:key      # écrit APP_KEY dans .env
node ace migration:run
node ace admin:create      # premier administrateur
node ace stripe:sync       # facultatif : avec une clé Stripe de test dans .env
npm run dev                # http://localhost:3333
```

Avec `APP_URL=http://localhost:3333`, le domaine principal est `localhost` : utilisez cette adresse,
pas `127.0.0.1`. Les sites s'affichent en aperçu sur `http://localhost:3333/<id>`.

Pour essayer les paiements, voir [Abonnements Stripe](#abonnements-stripe). Sans clé Stripe,
l'application fonctionne, mais aucun abonnement ne peut être souscrit.

L'activation d'un domaine demande un vrai Dokploy et un vrai DNS. Elle n'est pas testable en local ;
les tests automatisés la couvrent avec de faux services.

```bash
npm test            # tests, sur une base dédiée définie dans .env.test
npm run lint
npm run typecheck
```

## Variables d'environnement

| Variable                | Exemple en production              | Rôle                                                |
| ----------------------- | ---------------------------------- | --------------------------------------------------- |
| `APP_KEY`               | résultat de `openssl rand -hex 32` | chiffrement des sessions et des cookies             |
| `APP_URL`               | `https://plateforme.fr`            | définit le domaine principal                        |
| `SESSION_DRIVER`        | `cookie`                           | stockage des sessions                               |
| `DB_DATABASE`           | `db.sqlite3`                       | nom du fichier SQLite, dans `tmp/`                  |
| `DOKPLOY_URL`           | `https://dokploy.plateforme.fr`    | adresse du panneau Dokploy, sans `/api`             |
| `DOKPLOY_API_KEY`       | clé générée dans Dokploy           | authentification à l'API                            |
| `DOKPLOY_APP_ID`        | identifiant de l'application       | application à laquelle rattacher les domaines       |
| `STRIPE_SECRET_KEY`     | `rk_live_…`                        | clé restreinte Stripe (bac à sable hors production) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…`                          | vérification des webhooks Stripe                    |
| `SERVER_IP`             | `203.0.113.10`                     | IP publique attendue dans les enregistrements `A`   |

L'image Docker fixe déjà `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3333`, `LOG_LEVEL=info` et
`TZ=UTC`. Ne changez pas le port : les domaines sont créés avec le port 3333.

## Commandes

| Commande                                | Effet                                             |
| --------------------------------------- | ------------------------------------------------- |
| `node ace admin:create`                 | crée un administrateur                            |
| `node ace tenants:purge`                | supprime tous les sites et leurs domaines Dokploy |
| `node ace tenants:purge --skip-dokploy` | supprime en base seulement, les domaines restent  |
| `node ace stripe:sync`                  | reporte les offres et leurs tarifs dans Stripe    |
| `node ace migration:run --force`        | applique les migrations en production             |

`stripe:sync` crée dans Stripe un produit par offre payante et ses prix mensuel et annuel, et
enregistre leurs identifiants dans la table `plans`. La base fait foi : après un changement de tarif,
appliquez la migration puis relancez la commande. Un nouveau prix est créé et l'ancien archivé. La
commande peut être relancée sans créer de doublon, et demande confirmation avec une clé de production.

`tenants:purge` demande une confirmation (`--force` pour s'en passer) et conserve les comptes.

## Abonnements Stripe

| Offre      | Prix sans TVA    | Sites en ligne |
| ---------- | ---------------- | -------------- |
| Découverte | gratuit          | 0              |
| Solo       | 9 € ou 90 €/an   | 1              |
| Pro        | 24 € ou 240 €/an | 5              |

Les offres sont en base (table `plans`), créées par les migrations.

Un client connecté choisit une offre sur `/tarifs` et paie sur la page Stripe Checkout. L'abonnement
est enregistré à la réception du webhook. Au retour du paiement, l'application le relit aussi chez
Stripe, pour ouvrir les droits sans attendre. Il est visible dans « Mon abonnement ». Le webhook reste
indispensable pour les renouvellements, les échecs de paiement et les résiliations.

Le nombre de sites **en ligne** dépend de l'offre (`plans.max_active_sites`) : Découverte 0,
Solo 1, Pro 5. Tout client peut déclarer 5 sites et les prévisualiser. Les droits sont ouverts par un
abonnement actif, en essai ou en retard de paiement. Quand un abonnement se termine, les sites déjà
en ligne le restent, mais aucune nouvelle activation n'est possible. L'administrateur n'est pas limité.

Un client qui a déjà payé gère son abonnement sur le portail Stripe, ouvert depuis « Mon
abonnement » : passage à une offre supérieure (immédiat, différence débitée), offre inférieure et
résiliation (à la fin de la période), carte, adresse et factures. La configuration du portail est
créée par `stripe:sync` : relancer la commande après une mise à jour de l'application.

### Mise en place, pour chaque environnement

1. renseigner `STRIPE_SECRET_KEY` (bac à sable hors production) ;
2. lancer `node ace migration:run`, puis `node ace stripe:sync` ;
3. renseigner `STRIPE_WEBHOOK_SECRET` :
   - en local, avec le secret affiché par `stripe listen` :

     ```bash
     stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to 0.0.0.0:3333/webhooks/stripe
     ```

     L'hôte doit être celui de `APP_URL`, et le relais doit tourner pendant les essais.

   - en production, avec le secret de l'endpoint créé dans _Workbench → Webhooks_ : adresse
     `https://plateforme.fr/webhooks/stripe`, format **instantané**, et les mêmes événements.

Carte de test : `4242 4242 4242 4242`, date future, code à trois chiffres.

### Droits d'une clé restreinte

Avec une clé `rk_…`, accordez : _Products_, _Prices_, _Customers_, _Checkout Sessions_ et _Customer
portal_ en écriture, _Subscriptions_ en lecture. Essayez la clé dans un bac à sable avant de l'utiliser
en production.

## Intégration continue

Le workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) lance le lint, le typage et les
tests, puis construit l'image et la publie sur Docker Hub sous `<identifiant>/multitenant`.

| Événement       | Tags publiés                             |
| --------------- | ---------------------------------------- |
| push sur `main` | `latest`, `sha-xxxxxxx`                  |
| tag `v1.2.3`    | `1.2.3`, `1.2`, `sha-xxxxxxx`            |
| pull request    | aucun (l'image est seulement construite) |

Il ne déclenche pas le déploiement.

## Déploiement avec Dokploy

Dans ce qui suit, `plateforme.fr` est le domaine principal et `203.0.113.10` l'IP du serveur.
Remplacez-les par les vôtres.

### 1. Préparer le serveur

Il faut un serveur Linux avec au moins 2 Go de RAM et 30 Go de disque, les ports 80, 443 et 3000
libres. En root :

```bash
curl -sSL https://dokploy.com/install.sh | sh
```

Ouvrez ensuite `http://203.0.113.10:3000` et créez le compte administrateur de Dokploy.

### 2. Configurer le DNS de la plateforme

Chez votre registraire, créez :

| Type | Nom                     | Valeur         |
| ---- | ----------------------- | -------------- |
| `A`  | `plateforme.fr`         | `203.0.113.10` |
| `A`  | `dokploy.plateforme.fr` | `203.0.113.10` |

Le second est facultatif : il sert à donner un domaine en HTTPS au panneau Dokploy
(_Settings → Web Server_), ce qui évite de faire transiter la clé d'API en clair.

### 3. Préparer Docker Hub et GitHub

1. Sur Docker Hub, créez le dépôt `multitenant` en **privé**.
2. Créez deux jetons d'accès (_Account settings → Personal access tokens_) :
   un en _Read & Write_ pour GitHub, un en _Read-only_ pour Dokploy.
3. Dans GitHub, _Settings → Secrets and variables → Actions_ :
   - variable `DOCKERHUB_USERNAME` : votre identifiant Docker Hub ;
   - secret `DOCKERHUB_TOKEN` : le jeton _Read & Write_.
4. Poussez `main` et attendez que le workflow soit vert. L'image `latest` doit apparaître sur
   Docker Hub.

### 4. Créer l'application dans Dokploy

1. _Projects → Create Project_, puis créez un service de type **Application**.
2. Onglet _General_, source **Docker** :

   | Champ             | Valeur                             |
   | ----------------- | ---------------------------------- |
   | Docker Image      | `<identifiant>/multitenant:latest` |
   | Registry URL      | laisser vide (Docker Hub)          |
   | Registry Username | votre identifiant Docker Hub       |
   | Registry Password | le jeton _Read-only_               |

3. Enregistrez, sans déployer pour l'instant.

### 5. Monter le volume de la base

La base SQLite est dans `/app/tmp`. **Sans volume, elle est perdue à chaque déploiement.**

Onglet _Advanced → Volumes_ (ou _Mounts_), ajoutez un montage :

| Champ       | Valeur             |
| ----------- | ------------------ |
| Type        | **Volume Mount**   |
| Volume Name | `multitenant-data` |
| Mount Path  | `/app/tmp`         |

Choisissez bien un volume nommé et non un _bind mount_ : l'application tourne avec l'utilisateur
`node`, qui ne pourrait pas écrire dans un dossier du serveur appartenant à root.

Gardez **un seul réplica** : SQLite n'est pas partagé entre plusieurs instances.

### 6. Renseigner les variables d'environnement

1. Créez une clé d'API : _Settings → Profile → API/CLI Keys_.
2. Relevez l'identifiant de l'application : c'est la dernière partie de l'adresse de sa page,
   après `/application/`.
3. Générez la clé de l'application : `openssl rand -hex 32`.
4. Onglet _Environment_ :

```env
APP_KEY=<clé générée>
APP_URL=https://plateforme.fr
SESSION_DRIVER=cookie
DB_DATABASE=db.sqlite3
DOKPLOY_URL=https://dokploy.plateforme.fr
DOKPLOY_API_KEY=<clé d'API Dokploy>
DOKPLOY_APP_ID=<identifiant de l'application>
SERVER_IP=203.0.113.10
STRIPE_SECRET_KEY=<clé Stripe>
STRIPE_WEBHOOK_SECRET=
```

`STRIPE_WEBHOOK_SECRET` se remplit à l'étape 9. Pour une démonstration sans encaissement, utilisez la
clé d'un bac à sable réservé à la production.

Conservez `APP_KEY` en lieu sûr : la changer déconnecte tout le monde.

### 7. Déployer et ajouter le domaine principal

1. Cliquez sur **Deploy** et vérifiez dans les journaux la ligne
   `started HTTP server on 0.0.0.0:3333`.
2. Onglet _Domains_, _Create Domain_ :

   | Champ          | Valeur          |
   | -------------- | --------------- |
   | Host           | `plateforme.fr` |
   | Path           | `/`             |
   | Container Port | `3333`          |
   | HTTPS          | activé          |
   | Certificate    | Let's Encrypt   |

### 8. Initialiser la base et créer l'administrateur

Les migrations **ne sont pas lancées automatiquement**. Connectez-vous au serveur en SSH et
repérez le conteneur :

```bash
docker ps --format '{{.Names}}'
```

Puis, avec son nom :

```bash
docker exec -it <conteneur> node ace migration:run --force
docker exec -it <conteneur> node ace admin:create
docker exec -it <conteneur> node ace stripe:sync
```

### 9. Brancher le webhook Stripe

1. Dans Stripe, _Workbench → Webhooks_, créez une destination vers
   `https://plateforme.fr/webhooks/stripe`, au format **instantané**, avec les événements :
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid` et `invoice.payment_failed`.
2. Copiez son secret de signature dans `STRIPE_WEBHOOK_SECRET`, onglet _Environment_ de Dokploy.
3. Redéployez pour que la variable soit prise en compte.

Utilisez la destination et la clé du **même** bac à sable.

### 10. Vérifier

1. `https://plateforme.fr` affiche la page d'accueil.
2. `https://plateforme.fr/admin/login` accepte le compte créé à l'étape 8.
3. Sur `https://plateforme.fr/signup`, créez un compte client, puis un site avec un domaine de test
   que vous contrôlez.
4. Sur `/tarifs`, abonnez ce compte à une offre (avec un bac à sable, carte `4242 4242 4242 4242`).
   « Mon abonnement » doit l'afficher.
5. Créez les enregistrements `A` et `TXT` affichés, puis cliquez sur « Vérifier et activer ».
6. Le domaine apparaît dans l'onglet _Domains_ de l'application et le site répond en HTTPS
   (le certificat peut prendre quelques instants).

## Exploitation

### Sauvegarder la base

Depuis le serveur :

```bash
docker exec <conteneur> node -e "new (require('better-sqlite3'))('/app/tmp/db.sqlite3').backup('/app/tmp/backup.sqlite3').then(() => console.log('ok'))"
docker cp <conteneur>:/app/tmp/backup.sqlite3 ./backup-$(date +%F).sqlite3
```

Copiez le fichier hors du serveur. Dokploy propose aussi des sauvegardes de volumes
(_Volume Backups_) pour les planifier.

### Mettre à jour

1. Poussez sur `main` et attendez que le workflow soit vert.
2. **Sauvegardez la base.**
3. Dans Dokploy, cliquez sur **Deploy**.
4. Si la version contient de nouvelles migrations, lancez
   `docker exec -it <conteneur> node ace migration:run --force`.
5. Si la version touche aux offres ou aux abonnements, lancez
   `docker exec -it <conteneur> node ace stripe:sync`.

Pour revenir à une version précédente, remplacez `latest` par un tag `sha-xxxxxxx` et redéployez.
Un changement de schéma n'est pas annulé pour autant : restaurez la sauvegarde si nécessaire.

Dokploy peut redéployer automatiquement grâce à un webhook Docker Hub. Ne l'activez que si vous
acceptez que l'application tourne avant l'application des migrations.

**Mise à jour d'une installation antérieure aux comptes clients :** tous les comptes de la table
`users` deviennent des administrateurs. Vérifiez-les avant de déployer.

## Dépannage

| Symptôme                                       | Cause probable                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| « Domaine inconnu » sur la plateforme          | `APP_URL` ne correspond pas au nom d'hôte utilisé (`www.`, IP…)  |
| L'application redémarre en boucle              | variable obligatoire absente, voir les journaux                  |
| Erreur `no such table`                         | migrations non lancées (étape 8)                                 |
| Impossible de rester connecté                  | accès en HTTP : en production le cookie de session exige HTTPS   |
| « Configuration Dokploy incomplète »           | une variable `DOKPLOY_*` ou `SERVER_IP` manque                   |
| « Dokploy est injoignable »                    | `DOKPLOY_URL` inaccessible depuis le conteneur                   |
| « Dokploy a refusé la requête (401) »          | clé d'API invalide                                               |
| « Enregistrement TXT introuvable »             | TXT absent, mal nommé ou pas encore propagé                      |
| « L'enregistrement A … ne pointe pas encore »  | `A` absent, pas encore propagé, ou différent de `SERVER_IP`      |
| « Le paiement est momentanément indisponible » | `STRIPE_SECRET_KEY` absente, invalide ou aux droits insuffisants |
| « Cette offre n'est pas disponible… »          | `stripe:sync` n'a pas été lancé                                  |
| « La gestion en ligne n'est pas disponible »   | portail non configuré : relancer `stripe:sync`                   |
| Webhook en erreur 400 dans Stripe              | `STRIPE_WEBHOOK_SECRET` d'une autre destination                  |
| Renouvellement ou résiliation non répercutés   | webhook absent, ou `stripe listen` arrêté en local               |

Les clients ne voient pas le détail des erreurs Dokploy : il est dans les journaux de l'application.

## Limites connues

À traiter avant d'ouvrir les inscriptions au public :

- n'importe qui peut déclarer un domaine qu'il ne possède pas, et son aperçu est alors visible sur
  le domaine principal (`/<id>`) ;
- pas de vérification de l'email ni de mot de passe oublié ;
- pas de limitation des tentatives de connexion et d'inscription ;
- la fin d'un abonnement ne met pas hors ligne les sites déjà activés ;
- un changement d'offre programmé pour la fin de période n'est visible que sur le portail Stripe ;
- les litiges et remboursements Stripe ne sont pas traités ;
- aucune TVA n'est calculée : l'application suppose une franchise en base (mention ajoutée aux
  factures à la création du client Stripe). En cas d'assujettissement, il faudra ajouter un taux.
