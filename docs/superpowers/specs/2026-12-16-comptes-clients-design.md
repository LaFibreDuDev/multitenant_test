# Comptes clients et création de site en libre-service

Date : 2026-12-16. Statut : à valider.

## Intention

Un visiteur du domaine principal crée son compte, déclare son domaine et met son site en ligne
sans intervention d'un administrateur. Les administrateurs de la plateforme ont des comptes à part.

Aujourd'hui, toute personne qui s'inscrit sur `/signup` devient un `user` et accède à `/tenants`,
où elle peut activer ou supprimer n'importe quel site. Ce document corrige aussi ce point.

## Objectifs

- Table `customers`, distincte de `users` (les administrateurs).
- Inscription ouverte à tous sur `/signup`, connexion sur `/login`.
- Connexion administrateur sur `/admin/login`, sans inscription publique.
- Un client crée, active et supprime ses propres sites, et ne voit que ceux-là.

## Hors périmètre

- Comptes pour les visiteurs des sites de tenants.
- Vérification de l'email et mot de passe oublié.
- Limitation des tentatives de connexion et d'inscription.
- Paiement, abonnement, modération du contenu.
- Séparation `tenants` / domaines, transfert de session vers le domaine du client.

**Avant une vraie mise en production**, il faudra les deuxième et troisième points.

## À éviter

- Un client qui voit ou modifie le site d'un autre.
- Un formulaire de connexion unique qui cherche dans `users` et `customers`.
- Un domaine bloqué par quelqu'un qui n'en est pas propriétaire.

## Approches envisagées

| Approche | Pour | Contre |
|---|---|---|
| **Table `customers` + second guard (retenue)** | un client ne peut pas devenir administrateur par une erreur de rôle | deux connexions à maintenir |
| `users` avec une colonne `role` | un seul guard | chaque route d'administration dépend d'un contrôle de rôle |

Activation : par le client (retenue), car le DNS est déjà vérifié par le code.
La validation par un administrateur ferait attendre sans apporter beaucoup plus.

## Parcours

1. `/signup` : nom, email, mot de passe, confirmation. Le client est connecté et arrive sur `/sites`.
2. `/sites` : liste vide et bouton « Créer mon site ».
3. Saisie du domaine : le site est créé en `pending`.
4. La page du site indique les deux enregistrements DNS à créer :
   - `A` : `<domaine>` vers `SERVER_IP` ;
   - `TXT` : `_site-verification.<domaine>` contenant le jeton du client.
5. « Vérifier et activer » : contrôle du TXT, puis du A, puis création du domaine dans Dokploy.
   Le site passe en `active`. En cas d'échec, un message dit quel enregistrement manque.

## Conception

### Données

- `customers` : `id`, `full_name` (nullable), `email` (254, unique), `password`,
  `domain_token` (aléatoire, généré à l'inscription), dates.
- `tenants.customer_id` : nullable, référence `customers`, `ON DELETE RESTRICT`.
  Les sites existants ou créés par un administrateur n'ont pas de propriétaire.
- `tenants.last_activation_attempt_at` : nullable.
- Unicité de `tenants.host` : elle ne porte plus que sur les sites `active`
  (index unique partiel). Plusieurs clients peuvent avoir le même domaine en attente ;
  seul celui qui prouve la propriété l'obtient. Un client ne peut pas déclarer
  deux fois le même domaine.

**Attention à la migration :** `tenants.tenant_id` référence la table elle-même avec
`ON DELETE CASCADE`. Sous SQLite, modifier une contrainte reconstruit la table, ce qui peut
effacer des lignes. La migration doit être essayée sur une copie de base remplie,
et toutes les lignes doivent être conservées.

### Authentification

- Guard `web` (`users`) et nouveau guard `customer` (`customers`), tous deux en session.
- Les redirections dépendent du guard. Non connecté : `/login` pour un client,
  `/admin/login` pour un administrateur. Déjà connecté sur une page de connexion :
  `/sites` ou `/dashboard`. Les middlewares actuels ont `/login` et `/` en dur.
- `silent_auth_middleware` ne vérifie que le guard par défaut : les vues ne doivent pas
  supposer que `auth.user` représente un client.
- Chaque déconnexion ne ferme que son propre guard.

### Routes (domaine principal uniquement)

| Route | Accès |
|---|---|
| `GET/POST /signup`, `GET/POST /login` | visiteur non connecté comme client |
| `/sites` (liste, création, détail, activation, suppression), déconnexion client | guard `customer` |
| `GET/POST /admin/login` | visiteur non connecté comme administrateur |
| `/dashboard`, `/tenants…`, déconnexion administrateur | guard `web` |

Les routes des sites de tenants ne changent pas.

### Écrans

- Les vues `signup` et `login` actuelles servent aux clients.
- La connexion administrateur reprend les mêmes champs, sans lien d'inscription.
- L'espace client a sa propre navigation (« Mes sites », déconnexion).
- La liste des administrateurs affiche le propriétaire de chaque site.

### Règles

- Un site d'un autre client répond 404.
- `appDomain` est refusé comme domaine de site.
- Au plus 5 sites par client.
- Au plus une tentative d'activation par minute et par site.
- Un domaine déjà actif est refusé à l'activation, avant tout appel à Dokploy.
- Deux activations simultanées ne doivent pas laisser de domaine orphelin dans Dokploy.
- Deux créations simultanées doivent réussir toutes les deux (l'id est aujourd'hui
  calculé par « dernier + 1 »).
- La suppression garde la règle actuelle : domaine Dokploy d'abord, site ensuite.
  Clients et administrateurs partagent cette logique.
- L'activation par un administrateur ne demande pas le TXT.

### Comptes administrateurs

- Commande `node ace admin:create` pour en créer un.
- **Au déploiement :** vérifier la table `users`. Tout compte inscrit jusqu'ici
  est administrateur ; supprimer ceux qui ne doivent pas l'être.

## Vérification

Tests automatisés au minimum pour :

- un client n'accède ni à `/tenants`, ni au site d'un autre client ;
- l'inscription publique ne crée jamais de `user` ;
- l'activation échoue sans TXT, sans A, ou si le domaine est déjà actif (DNS et Dokploy simulés) ;
- la migration conserve les sites existants.

## Laissé à l'implémentation

Noms des contrôleurs, découpage des vues et textes des messages.
