# PROJECT_BLUEPRINT.md — Architecture & Spécification Complète CHREOL EMPIRE (SHOP)

> Document de référence technique exhaustif généré par audit direct des dépôts **`chreolempire-web`** (`d:\VibeCode\chreolempire-web`) et **`chreolempireAPI`** (`d:\VibeCode\chreolempireAPI`).  
> Domaine de production : `https://shop.chreolempire.com` · API Contabo : `https://api.chreolempire.com` (port `3850`).  
> Société : **CHREOL EMPIRE SARL** — RCCM `CM-NSI-02-2026-B12-0898` · NIU `M092618984598Y`.

---

## 1. Vue d'ensemble de l'Architecture

### 1.1 Séparation en deux dépôts

Le système repose sur une architecture découplée en **deux dépôts distincts** :

1. **`chreolempire-web` (Frontend + BFF Next.js App Router)**
   - **Stack :** Next.js `16.2.6` (App Router), React `19.2.4`, TypeScript `^5`, Tailwind CSS `^4`, Framer Motion `^12.38.0`, `lucide-react`, `pdf-lib`, `next-auth` `^4.24.15`, `@supabase/ssr` / `@supabase/supabase-js`, `bcryptjs`, `mysql2`, `ws`.
   - **Rôle :**
     - Vitrine e-commerce & calculateurs temps réel (Cartes cadeaux, PUBG UC, Crypto, PayPal, UBA, Coupons PCS/Transcash, Factures/Échange MoMo, Transfert d'argent).
     - Tunnel de commande (panier, anti-doublon, recalcul serveur `/api/orders/intake`, upload de preuve, paiement IwomiPay ou manuel + redirection WhatsApp).
     - Espace client (`/compte`, `/historique`) et génération de factures PDF (`/api/invoices/[orderId]`).
     - Back-office d'administration (`/admin/*`) protégé par cookie HMAC (`admin_token`).
     - Couche BFF (`/api/*`) orchestrant les notifications Brevo/Telegram, IwomiPay, Supabase Auth/Storage/REST et les appels vers `chreolempireAPI` (`CHREOL_API_URL`).

2. **`chreolempireAPI` (Backend Node.js / Express + MySQL sur Contabo)**
   - **Stack :** Node.js, Express `^4.19.2`, TypeScript `^5.5.4`, `mysql2` `^3.11.0`, `socket.io` `^4.7.5`, `node-cron`, `node-telegram-bot-api`, `bcrypt`, `resend`, `stripe`, `cors`, `morgan`, `short-uuid`.
   - **Port d'écoute :** `3850` (derrière reverse-proxy `https://api.chreolempire.com`).
   - **Rôle :**
     - Source unique de vérité MySQL sur Contabo (`chreol!`) pour le **catalogue dynamique** (`catalog`), le **stock transactionnel de codes digitaux** (`gift_codes` + tables par marque), les **commandes/ventes legacy**, le flux Google Merchant XML (`/feed.xml`), les tâches CRON (`iwopayTransactionChecker` toutes les 10 secondes) et les bots Telegram (`ChreolBot`).

---

### 1.2 Rôle exact de chaque technologie

| Technologie | Rôle exact dans l'architecture |
|---|---|
| **Next.js 16 (App Router)** | Rendu hybride (Server/Client Components), routing `/services/*` et `/admin/*`, proxy de session (`src/proxy.ts`), Route Handlers Node.js (`pdf-lib`, `iwopayClient`, `auth`) et Edge (`notify-order`, `campay-webhook`, `catalog`). |
| **MySQL (Contabo `chreol!`)** | Base de données métier sur le VPS Contabo, accessible via `chreolempireAPI` (`CHREOL_API_URL`). Stocke le **catalogue produits dynamique** (`catalog`), le **stock de codes** (`gift_codes` avec verrouillage transactionnel `SELECT ... FOR UPDATE`, plus les tables par marque), `orders`, `cartes_vendus`, `cartes_prix`, `members`. **Règle d'architecture catalogue :** Zéro appel à Supabase pour le catalogue produits (`catalog`) — tout passe par `chreolempireAPI`. |
| **Supabase** | **Auth :** Gestion des comptes clients (`auth.users`) consommée par NextAuth (`Credentials` + `Google` via API Admin `/auth/v1/admin/users`).<br>**Storage :** Bucket public `payment-proofs` (captures de paiement max 5 Mo, purge CRON à 30 jours) et bucket privé `internal` (`signup-counter.json` pour numéroter les inscrits).<br>**REST PostgreSQL (existant dans `chreolempire-web`) :** Persiste actuellement les commandes du shop (`orders`), `offers`, `promo_codes`, `exchange_rates`, `admin_auth` et `transfers` via `/rest/v1/*` (avec `SUPABASE_SERVICE_ROLE_KEY` côté serveur pour contourner les RLS). |
| **IwomiPay (`iwomipay_prodv1`)** | Agrégateur Mobile Money Cameroun (Orange Money `om` & MTN MoMo `momo`). Flux `collect` (`op_type: "credit"`) pour débiter le client via `/api/iwopay-collect` et recevoir le callback sur `/api/iwopay-webhook`. Flux `payout` (`op_type: "debit"`) réservé à l'admin via `/api/iwopay-create`. |
| **Campay** | Passerelle Mobile Money secondaire (`/api/campay-collect`, `/api/campay-status`, `/api/campay-webhook` avec vérification HMAC-SHA256). |
| **Brevo (`api.brevo.com/v3/smtp/email`)** | Envoi de tous les emails transactionnels depuis `chreolempire-web` : alerte nouvelle commande admin (avec boutons `✅ Traité` / `❌ Annuler`), confirmation commande client (avec instructions opérateur/QR/USSD), email de livraison avec facture PDF en pièce jointe, email d'annulation, email de bienvenue (`welcomeEmail.ts`), alerte nouvel inscrit, campagnes marketing admin. *(Note : `chreolempireAPI/src/notification/email.ts` utilise encore `Resend` pour les livraisons déclenchées côté bot/legacy).* |
| **Telegram Bot API** | Bot d'alertes admin (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`) : message HTML à chaque commande avec clavier inline (`💬 WhatsApp client`, `✅ Traité`, `❌ Annuler (60 min)`), envoi de photo (`sendPhoto`) lors de l'upload d'une preuve de paiement, notifications d'inscriptions et de transferts expirés. De plus, `chreolempireAPI` héberge `ChreolBot` (bot Telegram interactif `/start`, `/buy`). |
| **Tawk.to** | Widget de chat en direct injecté dans `RootLayout` (`src/components/TawkWidget.tsx`, stratégie `lazyOnload`). |

---

### 1.3 Variables d'environnement requises (`.env`)

#### A. `chreolempire-web` (`.env.local` / Vercel)

| Variable | Portée | Rôle |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public | URL publique du shop (`https://shop.chreolempire.com`), utilisée dans les liens d'emails, webhooks et métadonnées SEO. |
| `CHREOL_API_URL` | Serveur | URL de l'API Express Contabo (`https://api.chreolempire.com`). Utilisée pour le catalogue (`/api/catalog/:service`, `/api/admin/catalog`) et le stock Contabo (`src/lib/contabo.ts`). |
| `NEXT_PUBLIC_CHREOL_API_URL` | Public | URL publique de fallback vers l'API Contabo (`https://api.chreolempire.com`). |
| `NEXT_PUBLIC_CHREOL_SHOP_API_URL` | Public | URL directe du port Express (`http://shop.chreolempire.com:3850`). |
| `CONTABO_DATABASE_URL` | Serveur | Chaîne MySQL directe optionnelle (`mysql://user:pass@host:3306/db`) pour `src/lib/contabo.ts` (si hôte distant, sinon passe par `CHREOL_API_URL`). |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USERNAME`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | Serveur | Paramètres MySQL alternatifs lus par `src/lib/contabo.ts`. |
| `NEXTAUTH_URL` | Serveur | URL canonique NextAuth (`https://shop.chreolempire.com` en prod, forcée si `VERCEL` est actif). |
| `NEXTAUTH_SECRET` | Serveur | Secret JWT NextAuth (>= 32 caractères). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Serveur | Identifiants OAuth 2.0 Google pour NextAuth. |
| `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL` | Public / Serveur | URL du projet Supabase (Auth, Storage, REST). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Clé publique anonyme Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SERVICE_KEY` | Serveur | Clé privilégiée contournant RLS pour Auth Admin, Storage (`payment-proofs`, `internal`) et lectures/écritures admin. |
| `ADMIN_PASSWORD` | Serveur | Secret HMAC pour signer/vérifier `admin_token` ET mot de passe bootstrap admin (si la table `admin_auth` est vide). |
| `ADMIN_EMAIL` / `BREVO_ADMIN_EMAIL` | Serveur | Email destinataire des alertes admin (défaut `contact@chreolempire.com`). |
| `INTERNAL_API_SECRET` | Serveur | Secret partagé (`x-internal-secret`) protégeant `/api/notify-order`, `/api/orders`, `/api/check-duplicate`, `/api/iwopay-*` contre les appels externes hors même origine. |
| `MARK_DONE_SECRET` | Serveur | Secret HMAC-SHA256 signant les liens `✅ Commande traitée` et `❌ Annuler (60 min)` (`/api/mark-done`). |
| `CRON_SECRET` | Serveur | Secret Bearer protégeant `/api/cron/cleanup-proofs`. |
| `IWOPAY_BASE_URL` | Serveur | Base API IwomiPay (défaut `https://www.pay.iwomitechnologies.com/api/iwomipay_prodv1`). |
| `IWOPAY_USERNAME`, `IWOPAY_PASSWORD` | Serveur | Identifiants pour obtenir le JWT IwomiPay (`/authenticate`). |
| `IWOPAY_KEY_OM`, `IWOPAY_SECRET_OM` | Serveur | Paire de clés Orange Money (header `AccountKey` en Base64). |
| `IWOPAY_KEY_MOMO`, `IWOPAY_SECRET_MOMO` | Serveur | Paire de clés MTN MoMo (header `AccountKey` en Base64). |
| `IWOPAY_CALLBACK_URL` | Serveur | URL de callback webhook (défaut `<NEXT_PUBLIC_SITE_URL>/api/iwopay-webhook`). |
| `IWOPAY_WEBHOOK_SECRET` | Serveur | Secret optionnel vérifié via `?key=` ou header `x-iwopay-secret`. |
| `CAMPAY_BASE_URL`, `CAMPAY_API_TOKEN`, `CAMPAY_WEBHOOK_SECRET`, `CAMPAY_STRICT_SIG` | Serveur | Configuration Campay (collecte, statut, signature webhook). |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_ID` | Serveur | Envoi d'emails via Brevo REST v3. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Serveur | Bot Telegram d'alertes commandes/preuves/inscriptions. |
| `GITHUB_TOKEN` / `GH_TOKEN` | Serveur | Optionnel : commit `data/live-promos.json` via `publishPromosToGithub` lors de l'ajout d'offres/promos. |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Public | ID Google Analytics 4. |
| `VERCEL_API_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID` | Serveur | Statistiques Vercel Web Analytics dans `/api/admin/analytics`. |

#### B. `chreolempireAPI` (Contabo VPS)

*(Note d'audit : actuellement dans `chreolempireAPI`, les credentials MySQL, clés PayPal, Stripe, IwomiPay, Resend et tokens Telegram sont en partie écrits dans le code source (`src/database/database.ts`, `src/utils/index.ts`, `src/notification/email.ts`, `src/routes/index.ts`, `src/bot/main.ts`, `src/controllers/stripe.confirm.controller.ts`). Lors d'une refactorisation propre, ces valeurs doivent être externalisées dans un `.env` sur Contabo :)*
- `PORT` (`3850`)
- `MYSQL_HOST` (`localhost`), `MYSQL_USER` (`chreol!`), `MYSQL_PASSWORD`, `MYSQL_DATABASE` (`chreol!`)
- `IWOPAY_USERNAME`, `IWOPAY_PASSWORD`, `IWOPAY_KEY_OM`, `IWOPAY_SECRET_OM`, `IWOPAY_KEY_MOMO`, `IWOPAY_SECRET_MOMO`
- `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`
- `STRIPE_SECRET_KEY`
- `RESEND_API_KEY`
- `TELEGRAM_BOT_TOKEN_NOTIFY`, `TELEGRAM_BOT_TOKEN_SHOP`, `TELEGRAM_ADMIN_CHAT_ID` (`-1002170842937`)

---

## 2. Dictionnaire de Données

### 2.1 Base de données MySQL Contabo (`chreol!`) — Source métier `chreolempireAPI`

#### Table `catalog` *(Catalogue dynamique — PUBG UC, PSN, Robux, etc.)*
Créée via `chreolempireAPI/sql/catalog.sql` et vérifiée automatiquement par `Database.ensureCatalogTable()`.

| Colonne | Type MySQL | Contraintes / Index | Rôle |
|---|---|---|---|
| `id` | `INT UNSIGNED` | `PRIMARY KEY AUTO_INCREMENT` | Identifiant unique de l'offre catalogue. |
| `service_slug` | `VARCHAR(64)` | `NOT NULL`, `INDEX (service_slug, is_active)` | Identifiant du service/produit (ex : `'pubg'`, `'psn'`, `'robux'`, `'roblox-eur'`, `'steam'`, `'razer'`, `'nintendo'`, `'itunes'`, `'googleplay'`). |
| `label` | `VARCHAR(160)` | `NOT NULL` | Libellé affiché au client (ex : `'60 UC'`, `'120 UC PUBG'`). |
| `price` | `INT UNSIGNED` | `NOT NULL` | Tarif unitaire en FCFA (entier). |
| `is_active` | `TINYINT(1)` | `NOT NULL DEFAULT 1` | `1` = visible sur le site public (`GET /api/catalog/:service`) ; `0` = désactivée via `DELETE /api/admin/catalog/:id`. |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Date de création. |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP` | Date de dernière mise à jour. |

#### Table `gift_codes` *(Stock unifié de codes digitaux — `ensureGiftCodesTable()`)*

| Colonne | Type MySQL | Contraintes / Index | Rôle |
|---|---|---|---|
| `id` | `INT UNSIGNED` | `PRIMARY KEY AUTO_INCREMENT` | Identifiant interne du code. |
| `product_id` | `VARCHAR(191)` | `NOT NULL`, `INDEX (product_id, is_used)` | SKU normalisé en minuscules (`product:region:faceValue:currency`, ex : `roblox:u.s:25:usd`). |
| `product_name` | `VARCHAR(255)` | `NOT NULL DEFAULT ''` | Libellé humain (ex : `50€ France`). |
| `price_xaf` | `INT UNSIGNED` | `NOT NULL DEFAULT 0` | Prix indicatif en FCFA (utilisé notamment par `/feed.xml`). |
| `code` | `VARCHAR(191)` | `NOT NULL UNIQUE KEY` | Le code cadeau brut (dédoublonné par `INSERT IGNORE`). |
| `is_used` | `TINYINT(1)` | `NOT NULL DEFAULT 0` | `0` = disponible en stock, `1` = vendu/réservé transactionnellement (`SELECT ... FOR UPDATE`). |
| `order_id` | `VARCHAR(64)` | `DEFAULT NULL` | Référence de la commande ayant consommé ce code. |
| `created_at` / `updated_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Horodatage création et mise à jour. |

#### Table `orders` *(MySQL legacy `chreolempireAPI`)*

| Colonne | Type inféré | Rôle |
|---|---|---|
| `orderID` | `VARCHAR` | Identifiant de commande unique (ex : `om699...SHORTID`, PayPal Order ID, Stripe PaymentIntent ID). |
| `email` | `VARCHAR` | Email du client (ou `chat.id` Telegram si commandé via `ChreolBot`). |
| `type` / `typeName` | `VARCHAR` | Produit / devise (`psn`, `usdt`, etc.) et région/sous-type. |
| `amount` / `currency` | `VARCHAR` | Valeur nominale (ex : `20`, `EUR`). |
| `paidAmount` / `paidCurrency` | `VARCHAR` | Montant payé et devise (`XAF`, `EUR`, `USD`). |
| `qty` | `VARCHAR` | Quantité commandée. |
| `orderType` | `VARCHAR` | Type d'opération : `'buyGift'`, `'buyMonnaie'`, `'sellEcurrency'`, ou vente carte. |
| `paymentMethod` / `shipMethod` | `VARCHAR` | `'om'`, `'momo'`, `'paypal'`, `'stripe'`, `'pm'` ; livraison `'email'` ou `'telegram'`. |
| `externalOderID` | `VARCHAR` | *(orthographe exacte en base)* ID interne IwomiPay (`internal_id`), Capture ID PayPal ou PaymentMethod Stripe. |
| `mobileRemark` | `VARCHAR` | Message de statut retourné par IwomiPay ou détails de paiement. |
| `completed` | `TINYINT / INT` | `0` = en attente, `1` = complétée / traitée. |
| `receiveAmount` / `sellAmount` / `address` / `receiveAddress` | `VARCHAR` | Montant et adresse crypto/réception pour achat/vente de devises. |
| `customerNumber` / `customerName` / `mobileType` / `cardNumber` | `VARCHAR` | Coordonnées de versement MoMo et numéro de carte vendue (`cardUpload`). |

#### Autres tables MySQL (`chreolempireAPI`)
- **`cartes_vendus`** (`idUsers`, `type`, `cardNumber`, `cardCurrency`, `paidCurrency`, `paidAmount`, `paidMethod`, `cardRegion`, `shippedVia`, `cardAmount`, `date`) : Historique des codes vendus et leur canal de livraison (`'NOT YET'`, `'email'`, `'telegram'`).
- **`cartes_prix`** (`originCurrency`, `valeur`, `altValeur`, `valeurXAF`, `originValeur`) : Grille tarifaire historique EUR/USD/XAF lue par `getCardPricesList()`.
- **`members`** (`email`, `password` bcrypt hash, `name`, `type` = `'member'`) : Comptes utilisateurs legacy (`/signin`, `/signup`).
- **Tables de stock par marque** (`psn`, `xbox`, `spotify`, `netflix`, `google`, `itunes`, `amazon`, `steam`, `nitendo`) : colonnes `id`, `numero` (le code), `currency`, `region`, `price`.

---

### 2.2 Tables & Stockage Supabase (`chreolempire-web`)

*(Rappel architectural : Supabase gère **Auth**, **Storage** (`payment-proofs`, `internal`), et la persistance REST actuelle des commandes/promos/taux/admin du frontend Next.js — **jamais** le catalogue dynamique `catalog`.)*

#### Table `public.orders` (Supabase PostgreSQL)
Colonnes écrites/lues par `notify-order`, `upload-proof`, `api/orders`, `api/admin/orders`, `supabase/migrations/20261205_orders_cost_profit.sql` :

| Colonne | Type | Rôle |
|---|---|---|
| `id` | `text` (PK) | Identifiant unique de la commande (ex : `CE-...`, `uba-recharge-...`, `cart-...`). Les 8 derniers caractères en majuscules servent de référence affichée (`#REF`). |
| `user_id` | `uuid` (nullable, FK logique `auth.users.id`) | ID NextAuth/Supabase de l'utilisateur connecté (`null` en mode invité). Permet de filtrer `/historique` et de sécuriser `/api/invoices/[orderId]`. |
| `type` | `text` | `'achat'` par défaut. |
| `summary` | `text` | Résumé lisible des articles (`"Nom ×Qty, ..."`). |
| `total` | `numeric / double precision` | **Montant total final en FCFA**, incluant commission de service et frais opérateur (ex : +1% OM, +1,5% MTN). |
| `item_count` | `integer` | Nombre de lignes d'articles. |
| `payment_method` | `text` | Code canonique retourné par `paymentMethodCode()` (`IWOPAY`, `ORANGE`, `MTN`, `CRYPTO`, `PAYPAL`, `UBA`, `GIMAC`). |
| `proof_url` | `text` (nullable) | URL publique dans le bucket Supabase Storage `payment-proofs` de la capture d'écran de paiement fournie par le client (purgée à `null` après 30 jours par le CRON `cleanup-proofs`). |
| `status` | `text` | Statut métier brut : `'pending'`, `'processing'`, `'done'`, `'cancelled'`. |
| `payment_status` | `text` | `'manual'`, `'paid'`, `'auto'`, `'whatsapp'`. Combiné avec `status` dans `workflowOf()` (`PENDING`, `PROCESSING`, `PAID`, `DELIVERED`, `CANCELLED`). |
| `payment_auto` | `boolean` | `true` si encaissement confirmé automatiquement par webhook (IwomiPay/Campay), `false` sinon. |
| `payment_reference` | `text` (nullable) | Référence transaction externe (IwomiPay / Campay). |
| `cancel_reason` | `text` (nullable) | Motif d'annulation saisi par l'admin (max 300 caractères), affiché dans `/historique`. |
| `client_name`, `client_email`, `client_phone`, `client_city` | `text` | Coordonnées du client (`client_email` normalisé en minuscules, `client_phone` normalisé E.164 via `normalizeOrderPhone`). |
| `cost` | `double precision` | **Coût réel fournisseur en FCFA** (initialisé automatiquement par `economicsForService()` à la création, puis modifiable manuellement par l'admin dans `OrderDetailsModal`). |
| `profit` | `double precision` | **Bénéfice net en FCFA** (`total - cost` pour les encaissements, ou marge théorique sur les services de rachat/payout). Recalculé automatiquement quand l'admin met à jour `cost`. |
| `payout` | `double precision` | **Montant versé au client en FCFA** pour les services sortants (`is_payout_service = true` : rachat Coupons, vente PayPal, vente Crypto). `0` pour les encaissements classiques. |
| `details` | `jsonb` | Métadonnées complètes : `{ service, flow, sourceUrl, items[], commission, commissionLabel, serviceTotal, operatorFee, operatorFeeLabel, depositAmount, collectionOperator, cryptoWallet, cryptoNetwork, paypalEmail, payoutTarget, userId, payment_code, payment_label, payment_details, payment_proof_url, cost, profit, payout, is_payout_service, internalNote, cancelReason }`. |
| `created_at` | `timestamptz` | Date de création (utilisée pour le tri, l'anti-doublon 30 min et les exports mensuels). |

#### Autres tables & buckets Supabase (`chreolempire-web`)
- **`public.admin_auth`** (`supabase/admin_auth.sql`) : `id text primary key` (`'shop'`), `password_hash text not null` (bcrypt), RLS activé. Stocke le hash du mot de passe admin modifié depuis l'interface.
- **`public.offers`** : `id`, `title`, `description`, `price`, `promo_price`, `service`, `currency`, `badge`, `active`, `expires_at`, `wa_prefill`, `created_at`.
- **`public.promo_codes`** : `id`, `code`, `type` (`percent`/`fixed`), `value`, `min_order`, `max_uses`, `uses`, `active`, `expires_at`, `description`, `created_at`.
- **`public.exchange_rates`** : `id`, `buy_rate`, `sell_rate`, `label`, `updated_at`.
- **`public.transfers`** : `ref`, `name`, `email`, `phone`, `sender_country`, `payment_network`, `beneficiary_name`, `beneficiary_network`, `beneficiary_country`, `beneficiary_number`, `amount`, `destination`, `payment`, `notes`, `source_url`, `status` (`pending`/`cancelled`), `created_at`, `expires_at` (+60 min), `updated_at`, `cancelled_by`.
- **Supabase Auth (`auth.users`)** : `id` (UUID), `email`, `user_metadata` (`{ full_name, phone, subscriber_number }`).
- **Supabase Storage :**
  - Bucket `payment-proofs` (public, max 5 Mo, MIME `image/jpeg`, `image/png`, `image/webp`, `image/gif`). Chemin : `<safeOrderId>/<timestamp>.<ext>`.
  - Bucket `internal` (privé) : fichier `signup-counter.json` (`{ "value": <number> }`) garantissant l'unicité croissante de `subscriber_number`.

---

## 3. Cartographie des API

### 3.1 Backend Express (`chreolempireAPI` — port `3850` / `https://api.chreolempire.com`)

CORS autorisé (`src/index.ts`) : `http://localhost:3000`, `https://chreolempire.com`, `https://www.chreolempire.com`, `https://shop.chreolempire.com`, `https://chreolempire.shop`, `https://www.chreolempire.shop`.

#### Catalogue dynamique (Contabo MySQL `catalog`)
| Route | Méthode | Paramètres / Body | Logique interne | Réponse |
|---|---|---|---|---|
| `/api/catalog/:service` | `GET` | Paramètre URL `:service` (ex: `pubg`, `psn`) | Normalise `:service` en minuscules, appelle `database.getCatalogByService(service)` (`WHERE service_slug = ? AND is_active = 1 ORDER BY price ASC, id ASC`). | `200` `{ items: [{ id, service_slug, label, price, is_active, created_at }] }` |
| `/api/admin/catalog` | `GET` | — | Appelle `database.listAllCatalog()` (actifs + désactivés). | `200` `{ items: [...] }` |
| `/api/admin/catalog` | `POST` | JSON `{ service_slug (ou service), label, price, is_active? }` | Valide `service_slug`, `label` non vide, `price >= 0`, insère dans `catalog` via `createCatalogItem()`. | `201` `{ item }` ou `400` / `500` |
| `/api/admin/catalog/:id` | `DELETE` | Paramètre URL `:id` | Désactive logiquement l'offre (`UPDATE catalog SET is_active = 0 WHERE id = ?`). | `200` `{ deactivated: true, id }` ou `404` |
| `/api/admin/catalog/:id` | `PATCH` | Paramètre URL `:id` | Réactive l'offre (`UPDATE catalog SET is_active = 1 WHERE id = ?`). | `200` `{ activated: true, id }` ou `404` |

#### Stock de codes digitaux & Livraison (`gift_codes` + tables legacy)
| Route | Méthode | Paramètres / Body | Logique interne | Réponse |
|---|---|---|---|---|
| `/codes` | `GET` | — | Liste tous les codes de `gift_codes` via `listGiftCodeRows()`. | `200` `{ codes: [{ id, sku, name, priceXaf, code, createdAt, updatedAt, status, usedBy }] }` |
| `/codes/reserve` | `POST` | `{ orderId, items: [{ product, region, faceValue, currency, productIds?, quantity, label }] }` | Génère les variantes SKU candidates (`product:region:faceValue:currency`, tolérant `EUR`/`euro`, `USD`/`$`). Exécute une **transaction MySQL** (`BEGIN` → `SELECT code FROM gift_codes WHERE product_id = ? AND is_used = 0 LIMIT 1 FOR UPDATE` → `UPDATE gift_codes SET is_used = 1, order_id = ?` → `COMMIT` / `ROLLBACK`). | `200` `{ deliveries: [{ label, codes[] }], complete: boolean }` |
| `/codes/add` | `POST` | `{ sku, name, priceXaf, codes }` | Max `100` codes par envoi. Dédoublonne et insère avec `INSERT IGNORE INTO gift_codes`. | `200` `{ inserted, productId, available }` |
| `/codes/update` | `POST` | `{ id, sku?, name?, priceXaf?, code?, status? }` | Met à jour le code ou le remet en stock (`is_used = 0, order_id = NULL`). | `200` `{ code, codes }` |
| `/codes/remove` | `POST` | `{ id }` | Supprime la ligne dans `gift_codes`. | `200` `{ removed: true, codes }` |
| `/stock` | `GET` / `POST` | Query/Body `{ sku, codes }` | `GET` : compte le stock par produit dans les 9 tables legacy (`psn`, `xbox`, `spotify`, `netflix`, `google`, `itunes`, `amazon`, `steam`, `nitendo`). `POST` : insère des codes dans la table de la marque. | `{ stock }` ou `{ productId, sku, inserted, available }` |
| `/stock/items` | `GET` | — | Agrège les lignes des 9 tables legacy via `listCatalogRows()`. | `200` `{ codes: [...] }` |
| `/stock/remove` | `POST` | `{ table, id }` | Supprime une ligne dans la table legacy whitelistée. | `200` `{ removed: true }` |

#### Commandes, Paiements, Feed & Legacy (`chreolempireAPI`)
| Route | Méthode | Logique interne & Réponse |
|---|---|---|
| `/` & `/feed.xml` | `GET` | Génère le flux XML RSS Google Merchant (`application/xml`, cache 1h) depuis `listCatalogRows()` et `listGiftCodeRows()` disponibles. |
| `/orders` | `GET` / `POST` / `PATCH` | `GET` : liste `orders`. `POST` : insère une commande payée (`setOrder`). `PATCH` : met à jour `completed` (`processed`/`cancelled`). |
| `/payout` | `POST` | Reçoit `paymentType` (`om` \| `momo`), `paymentNumber`, `amount`/`paidAmount`, obtient un JWT IwomiPay (`/authenticate`), appelle `POST /iwomipay` (`op_type: "credit"`, `callback_url: "https://api.chreolempire.com/payout_confirm"`), enregistre en MySQL et renvoie `{ isWaiting, id }` (ou `{ isWaiting: false, message }`). |
| `/payout_confirm` | `POST` | Webhook IwomiPay : vérifie `/iwomipayStatus/:externalOderID`, si `status === '01'` appelle `ship_order()` (prélève le code, envoie email via Resend + message Telegram, émet l'événement Socket.io `'payment'` sur le pool `socketPool`). |
| `/paypal` & `/paypal_confirm` | `POST` / `USE` | Crée puis capture un ordre PayPal Checkout v2 (`api-m.paypal.com`), puis appelle `ship_order()` si `COMPLETED`. |
| `/stripe` & `/stripe_confirm` | `USE` | Enregistre un `PaymentIntent` Stripe, vérifie `status === 'succeeded'` puis appelle `ship_order()`. |
| `/perfectMoney` & `/perfectMoney_confirm` | `USE` | Enregistre et confirme un paiement Perfect Money (`application/x-www-form-urlencoded`) puis appelle `ship_order()`. |
| `/cardUpload` | `USE` | Enregistre une vente de carte cadeau soumise par un client (`setSellCardOrder`) et transmet photo/caption sur le groupe Telegram admin `-1002170842937`. |
| `/signin`, `/signup`, `/history` | `USE` | Auth legacy `members` (bcrypt) + notification Telegram nouvel inscrit, lecture `cartes_vendus`. |
| `/items_count`, `/items_prices`, `/items_available` | `USE` | Statistiques de stock et grille tarifaire `cartes_prix` EUR/USD/XAF. |

---

### 3.2 Route Handlers Next.js (`chreolempire-web/src/app/api/*`)

#### Routes Publiques & Tunnel de Commande
| Route | Méthode | Runtime | Paramètres / Logique | Réponse |
|---|---|---|---|---|
| `/api/catalog/[service]` | `GET` | Edge | Proxy vers `${CHREOL_API_URL}/api/catalog/${slug}` (`cache: "no-store"`). **Zéro Supabase.** | `{ items: CatalogItem[] }` |
| `/api/catalog` | `GET` | Edge | Lit les tables Supabase `offers` et `promo_codes`, désactive automatiquement les entrées expirées (`expires_at <= now`), convertit via `offerRowToPromo` / `codeRowToPublished`. | `{ offers: Promo[], codes: PublishedCode[] }` |
| `/api/promo/validate` | `POST` | Edge | `{ code, total }` → vérifie `promo_codes` (actif, expiration, `max_uses`, `min_order`), calcule la remise (`percent` ou `fixed`). | `{ valid, discount, type, value, description }` |
| `/api/orders/intake` | `POST` | Edge | `{ items }` → recalcule chaque prix unitaire côté serveur via `authoritativeUnitPrice()` (`promoConfig.ts`), ignore tout `promoPrice` falsifié côté navigateur. | `{ items, subtotal }` |
| `/api/notify-order` | `POST` | Edge | Protégée par `isAuthorizedInternal()`. Valide `orderId`, `clientEmail`, `paymentMethod` (obligatoire), téléphone (`normalizeOrderPhone`), wallet crypto si mode Crypto. Recalcule les frais opérateur (`pricedTotal()`), bloque les doublons `pending` < 30 min (même email + montant + mode), calcule les marges et insère dans Supabase (`insertOrderWithMargin`), génère les liens HMAC `mark-done` (`done` et `cancel`), puis envoie en parallèle : email admin Brevo, email client Brevo, alerte Telegram avec inline keyboard. | `{ ok, saved, ref, admin, client, telegram }` |
| `/api/upload-proof` | `POST` | Node/Default | `FormData` (`orderId`, `file`). Valide MIME (`jpeg/png/webp/gif`) et taille (`<= 5 Mo`). Crée/configure le bucket public `payment-proofs`, upload vers Supabase Storage, `PATCH` la commande (`proof_url` + `details.payment_proof_url`), puis envoie la capture sur Telegram (`sendPhoto`). | `{ ok: true, url }` |
| `/api/check-duplicate` | `GET` | Edge | `?email=` (protégée `isAuthorizedInternal()`). Cherche une commande `pending` dans les 30 dernières minutes. | `{ duplicate, orderId?, total?, summary?, created_at? }` |
| `/api/order-info` | `GET` | Edge | `?id=` Retourne les champs non sensibles d'une commande (`id`, `summary`, `total`, `status`, `payment_method`, `proof_url`, `created_at`). | JSON commande |
| `/api/orders` | `GET` | Node.js | Protégée `isAuthorizedInternal()`. Récupère l'historique des commandes (max 50) depuis Supabase (bypass RLS via `SUPABASE_SERVICE_ROLE_KEY`), filtré par `user_id` NextAuth OU `client_email` (`ilike`). | `Order[]` |
| `/api/invoices/[orderId]` | `GET` | Node.js | Vérifie la session NextAuth (un compte connecté ne peut télécharger que ses propres commandes `order.user_id === sessionUserId`; les invités passent par possession de l'ID unique) + `canDownloadInvoice(status, payment_status)`. Génère le PDF via `buildInvoicePdf()`. | `application/pdf` (`facture-<id>.pdf`) |
| `/api/mark-done` | `GET` | Node.js | Paramètres signés HMAC (`id`, `to`, `n`, `ts`, `sig`, `act`, `s`, `src`). Vérifie le HMAC-SHA256 et le TTL de 60 min pour `act=cancel`. Envoie au client via Brevo l'email de livraison (avec facture PDF générée à la volée en pièce jointe) ou d'annulation, et notifie Telegram. | Page HTML de confirmation |
| `/api/iwopay-collect` | `POST` / `GET` | Node.js | Protégée `isAuthorizedInternal()` + `rateLimit`. `POST` : `{ amount, phone, operator, motif }` → `createIwopayPayment({ direction: "collect", ... })` (encaissement `op_type: "credit"`). `GET ?ref=` : `getIwopayStatus(ref)` + `mapIwopayCustomerState()`. | `{ ok, orderId, status, internalId }` ou `{ ok, ref, code, state, label, detail }` |
| `/api/iwopay-create` | `POST` / `GET` | Node.js | **Réservée Admin ou `x-internal-secret`**. `POST` : envoie un `payout` (`op_type: "debit"`) vers un numéro client. `GET` : `{ configured: boolean }`. | `{ ok, orderId, status, internalId }` |
| `/api/iwopay-status` | `GET` | Node.js | **Réservée Admin ou `x-internal-secret`**. Interroge `getIwopayStatus(ref)`. | `{ ok, ref, status, paid }` |
| `/api/iwopay-webhook` | `POST` / `GET` | Edge | Reçoit callback IwomiPay (secret optionnel `IWOPAY_WEBHOOK_SECRET`), idempotence mémoire `processedRefs`, si `status === "01"` appelle `fulfillIwopayOrder()` (PATCH Supabase `status: "done"`, `payment_status: "auto"`, puis appelle `/api/notify-order`). | `200` `{ received: true, success }` |
| `/api/campay-collect`, `/api/campay-status`, `/api/campay-webhook` | `POST` / `GET` | Edge | Collecte Campay, statut Campay, et webhook Campay (vérification signature HMAC-SHA256 `CAMPAY_WEBHOOK_SECRET`, mise à jour Supabase + appel `/api/notify-order`). | JSON |
| `/api/transfert-request` & `/api/transfers/expire` | `POST` / `GET` | Node | Enregistre une demande de transfert dans Supabase `transfers` (expiration +60 min), notifie Telegram + Brevo avec liens `mark-done`. `expire` passe les transferts expirés à `cancelled`. | JSON |
| `/api/cron/cleanup-proofs` | `GET` / `POST` | Node.js | Protégée par `Authorization: Bearer <CRON_SECRET>`. Supprime dans Storage `payment-proofs` et met `proof_url = null` pour les commandes de plus de 30 jours. | `{ ok, cutoffDate, checked, deleted, errors }` |
| `/api/feed.xml` & `/api/review-invite` | `GET` / `POST` | — | Flux Google Merchant / invitation avis. | XML / JSON |

#### Routes Authentification (`/api/auth/*`)
- `/api/auth/[...nextauth]` : Handler NextAuth v4 (`authOptions`).
- `/api/auth/register` (`POST`) : Valide nom/email/téléphone/mot de passe (>= 8 chars), appelle `supabase.auth.signUp()`, détecte le faux-positif `identities: []`, envoie email de bienvenue Brevo (`sendWelcomeEmail`) et attribue un `subscriber_number` (`announceNewSignup` → Brevo + Telegram admin).
- `/api/auth/forgot-password` (`POST`) : Appelle `supabase.auth.resetPasswordForEmail(email, { redirectTo: <siteUrl>/reset-password })`.
- `/api/auth/reset-password` (`POST`) : Appelle `PUT ${supabaseUrl}/auth/v1/user` avec `Authorization: Bearer <accessToken>` et `{ password }`.
- `/api/auth/change-password` (`POST`) : Vérifie la session NextAuth puis met à jour le mot de passe via `updateAuthPassword()` (API Admin Supabase).

#### Routes Administration (`/api/admin/*`)
Toutes vérifient le cookie HMAC `admin_token` via `getAdminSecret()` + `verifyAdminToken()` (sauf `/api/admin/login`).
- `/api/admin/login` (`POST` / `DELETE`) : Rate-limit 5 tentatives/min par IP. Vérifie via `verifyAdminPassword()` (bcrypt contre `admin_auth` ou `ADMIN_PASSWORD`), émet le cookie `HttpOnly; SameSite=Strict; Max-Age=86400` (`Secure` en prod).
- `/api/admin/password` (`POST`) : Change le mot de passe admin (bcrypt hash écrit dans Supabase `admin_auth`).
- `/api/admin/catalogue` (`GET` / `POST` / `PATCH` / `DELETE`) : Proxy authentifié vers `${CHREOL_API_URL}/api/admin/catalog` (`Contabo MySQL`, zéro Supabase).
- `/api/admin/stock` (`GET` / `POST` / `DELETE`) : Gère le stock de codes sur Contabo via `src/lib/contabo.ts` (`/codes`, `/codes/add`, `/codes/remove`, `/stock/items`, `/stock/remove`).
- `/api/admin/orders` (`GET` / `PATCH`), `/api/admin/orders/delete` (`DELETE`), `/api/admin/orders/export` (`GET` CSV), `/api/admin/orders/invoice` (`POST` génère et envoie la facture PDF par email Brevo).
- `/api/admin/offers` (`GET` / `POST` / `PATCH` / `DELETE`) : Gère `offers` dans Supabase + `publishPromosToGithub()`.
- `/api/admin/promo` (`GET` / `POST` / `DELETE`) : Gère `promo_codes` dans Supabase + `publishPromosToGithub()`.
- `/api/admin/rates` (`GET` / `PATCH`) : Gère `exchange_rates` dans Supabase.
- `/api/admin/clients` (`GET`) : Agrège les commandes par email/téléphone (`totalSpent`, points `1 pt / 500 FCFA`, paliers `Bronze`, `Argent >= 50k`, `Or >= 200k`).
- `/api/admin/users` (`GET`) & `/api/admin/users/delete` (`DELETE`) : Liste et supprime les utilisateurs Supabase Auth (`listAuthUsers` / `countAuthUsers`).
- `/api/admin/campaign` (`POST`) : Envoie une campagne email Brevo aux clients dédupliqués de `orders`.
- `/api/admin/report` (`GET`) : Export CSV (avec BOM UTF-8, séparateur `;`) ou bilan JSON mensuel.
- `/api/admin/analytics` (`GET`) : Interroge l'API Vercel Web Analytics (`VERCEL_API_TOKEN`).

---

## 4. Cartographie du Frontend (`chreolempire-web`)

### 4.1 Pages Publiques

- **Vitrine & Contenu :** `/` (Accueil), `/services` (Catalogue filtrable + produits populaires), `/promo` (Offres flash dynamiques + codes promo), `/comment-ca-marche`, `/paiement`, `/a-propos`, `/blog` & `/blog/[slug]` (+ 4 guides dédiés), `/cgu`, `/confidentialite`, `/mentions-legales`, `/sitemap`.
- **Services Transactionnels :** `/services/cartes-cadeaux`, `/services/cartes-cadeaux/[slug]` (pages SEO par marque/région), `/services/pubg` (redirige vers `/services/cartes-cadeaux?tab=pubg`), `/services/crypto`, `/services/paypal`, `/services/uba`, `/services/coupons`, `/services/factures`, `/services/transfert`.
- **Tunnel & Compte :** `/cart`, `/checkout`, `/confirmer-paiement`, `/historique`, `/compte`, `/signin`, `/signup`, `/forgot-password`, `/reset-password`.

---

### 4.2 Flux de commande détaillé par page de service

#### 1. Cartes Cadeaux & PUBG UC (`/services/cartes-cadeaux` & `/services/pubg`)
- **Onglets :** `Standard` (`psn`, `steam`, `razer`, `nintendo`), `iTunes / Google Play` (`itunes`, `googleplay`), `Robux` (`roblox-eur`, `robux`), `PUBG UC` (`pubg`).
- **Chargement des tarifs :** Au choix d'une carte (`cardId`), fait un `fetch("/api/catalog/" + card.id)` (qui appelle `${CHREOL_API_URL}/api/catalog/:service` sur Contabo MySQL). Pour `pubg`, lit **100%** depuis Contabo. Pour les autres cartes, utilise les offres Contabo si présentes, sinon fallback sur `GIFT_CARDS` (`src/lib/services.ts`). Stock iTunes limité à `50$ US` et `50€ FR` à `80 000 FCFA` (`ITUNES_STOCK`).
- **Champs :** Carte, Région (`EU`, `FR`, `BE`, `IT`, `DE`, `ES`, `UK`, `US`, `CA`, `AU`, `GLOBAL`), Montant (ou montant personnalisé en EUR × `750 FCFA` sauf pour `robux`, `itunes`, `pubg`), Email, Téléphone (`PhoneFields` avec indicatif `+237` par défaut), Mode de paiement (`PaymentMethodSelector`).
- **Calcul :** `paymentQuote(basePrice, payOp)` ajoute `+1%` pour Orange Money (`orangeMoneyFee`) ou `+1,5%` pour MTN MoMo (`collectionFee`), ou convertit en EUR (`fcfaToPaypalEur`) / USD (`fcfaToPayUsd`).
- **Soumission :** Bouton `USSDOrderFlow` → valide contact (`validateContact`), ouvre la modale d'instructions + upload capture (`PaymentProofField`) ou `IwopayDebitForm`, déclenche `POST /api/notify-order` dès la sélection de l'opérateur, puis ouvre WhatsApp (`wa.me/237697657734`). Bouton secondaire : Ajouter au panier (`CartContext`).

#### 2. Crypto & Mobile Money (`/services/crypto`)
- **Modes :** `Vendre (Crypto → FCFA)` (`sell`) / `Acheter (FCFA → Crypto)` (`buy`).
- **Actifs & Réseaux :** 9 cryptos (`USDT`, `USDC`, `BTC`, `TRX`, `SOL`, `LTC`, `ETH`, `ADA`, `BNB`) avec taux d'achat (`buyRate`) et vente (`sellRate`) définis dans `CRYPTO_RATES` (ex: USDT `580` achat / `700` vente), réseaux associés (`CRYPTO_NETWORKS`) et adresses de réception boutique (`CRYPTO_WALLETS`).
- **Calculs :** Saisie possible en `FCFA` ou `USD` (`fcfaPerUsd = 580` en vente, `700` en achat). `cryptoQty = typedFcfa / buyRate`, `cryptoReceived = typedFcfa / sellRate`, `0%` commission affichée.
- **Champs :**
  - *Vente :* Réseau, Montant, Email, affiche le wallet boutique à copier, `TxID` (optionnel, min 20 chars si saisi), Bénéficiaire, Mode de réception (`Mobile Money` ou `PayPal` → converti via `fcfaToPaypalEur(..., "out")`), Numéro MoMo (`momoPhone`, 9 chiffres).
  - *Achat :* Réseau, Montant, Email, Adresse Wallet client (`walletAddr`), Téléphone.
- **Pop-up & API :** Bouton `USSDOrderFlow` (en mode `sell`, limité à `availableOps` selon réception; en mode `buy`, propose tous les modes avec `IwopayDebitForm` / `PayInstruction` + `PaymentProofField` obligatoire). Appelle `POST /api/notify-order` avec `cryptoWallet`, `cryptoNetwork`, `collectionOperator`.

#### 3. PayPal Europe (`/services/paypal`)
- **Modes :** `Vendre PayPal → FCFA` (`sell`, `1€ = 520 FCFA`, min `5€`, max `500€`) / `Acheter FCFA → PayPal` (`buy`, `1€ = 700 FCFA`, min `3 500 FCFA`, max `500 000 FCFA`).
- **Champs :** Devise de saisie (`EUR` / `FCFA`), Montant, Identifiant PayPal (`Email`, `Téléphone` ou `PayPal.me`), Email de contact (si format != email), Opérateur (`orange`, `mtn`, `crypto` en vente ; + `iwopay`, `gimac`, `paypal` en achat), Téléphone (`dialCode` + `momoPhone`).
- **Calculs :** À l'achat, `operatorFee = collectionFee(buyFcfa, momoOp)` (`+1%` OM, `+1,5%` MTN), `buyTotal = buyFcfa + operatorFee`. En vente, affiche l'adresse PayPal boutique (`CONTACT.paypalEmail`, `LARAMBAMBO@GMAIL.COM`), motif `#REF` et instruction obligatoire `Proches et Familles`.
- **Pop-up & API :** `USSDOrderFlow` appelle `sendNotification()` (`POST /api/notify-order` avec `flow`, `paypalId`, `eurAmount`, `payoutTarget`, `commission`, `commissionLabel`), exige une capture si `manualProofRequired`, puis redirige vers WhatsApp.

#### 4. UBA Cameroun (`/services/uba`)
- **Onglets :** `Acheter une carte` (actuellement désactivé comme indisponible dans l'UI — `disabled = m === "buy"`, affiche `UBA_CARDS` Segments I/II/III à `10 500`, `17 500`, `25 000 FCFA`) et `Recharger une carte` (`recharge`, actif).
- **Champs Recharge :** `card6` (6 premiers chiffres), `card4` (4 derniers chiffres), `clientId` (max 10 chars), `fullName`, `phone` (`+237` 9 chiffres), `email`, `amount` (`1 500` à `500 000 FCFA`).
- **Calcul des frais (`calcFee` sur `UBA_RECHARGE_FEES`) :**
  - `1 500 – 5 000` : `1 000 FCFA` fixe
  - `5 001 – 40 000` : `2 000 FCFA` fixe
  - `40 001 – 100 000` : `5 %`
  - `100 001 – 300 000` : `4 %`
  - `300 001 – 500 000` : `3,5 %`
  - `total = numAmount + fee`.
- **Pop-up & API :** `USSDOrderFlow` avec `onOperatorSelected={notifyRecharge}` (`POST /api/notify-order` avec `commission: fee`, `commissionLabel: "Frais de recharge UBA"`), upload preuve + WhatsApp, ou ajout panier.

#### 5. Coupons PCS / Transcash (`/services/coupons`)
- **Types :** `PCS Mastercard` (`450 FCFA/€`, `7%` commission, code alphanumérique 10 chars) et `Transcash` (`450 FCFA/€`, `0%` commission, code numérique 12 chiffres formaté `XXXX-XXXX-XXXX`). Minimum `20€`.
- **Calcul :** `commission = numAmt * rate.commission / 100` ; `fcfaResult = Math.round((numAmt - commission) * 450)`.
- **Champs :** Montant `>= 20€`, Code coupon, Nom bénéficiaire, Email, Opérateur de réception (`MOMO_OPERATORS` : OM, MTN, Gimac, Express Union, Yoomee), Indicatif + Numéro.
- **Flux :** Utilise `WAPopover` (pas de preuve à uploader par le client car c'est lui qui fournit le code coupon pour recevoir des FCFA) : valide, déclenche `POST /api/notify-order` (`sendNotification`), ouvre WhatsApp, puis affiche **`OrderSuccessModal`** (`onAfterSend={() => setShowModal(true)}`).

#### 6. Factures & Échange MoMo (`/services/factures`)
- **Onglet Factures :** Fournisseurs `Canal+`, `Eneo`, `Camwater`, `StarTimes` (`FACTURE_BILLERS`), identifiant (téléphone 9 chiffres ou décodeur >= 14 chiffres + téléphone contact), montant (`>= 500 FCFA`), email. Commission fixe `FACTURE_COMMISSION = 200 FCFA` (`totalFacture = numFacAmt + 200`).
- **Onglet Échange MoMo :** Opérateur source != opérateur destination, numéros source/destination, montant (`1 000` à `500 000 FCFA`), `0%` commission.
- **Flux :** `USSDOrderFlow` → `POST /api/notify-order`, upload preuve, WhatsApp.

#### 7. Transfert d'argent Afrique (`/services/transfert`)
- **Tarifs (`computeFee`) :** `<=25k: 2500`, `<=50k: 3500`, `<=100k: 5000`, `<=200k: 8000`, `<=300k: 10000`, `<=500k: 3%`, `<=1M: 2,8%`, `>1M: sur devis`. Couvre 18 pays/destinations dans `networkMap`.
- **Flux :** À la soumission, ouvre `wa.me` immédiatement (geste utilisateur) puis appelle `POST /api/transfert-request` (persiste dans Supabase `transfers` avec expiration 60 min + notifie Telegram & Brevo).

#### 8. Panier (`/cart`) & Checkout direct (`/checkout`)
- **`/cart` :** Anti-doublon à deux niveaux (localStorage `loadRecentOrder` + serveur `/api/check-duplicate`), recalcul sécurisé côté serveur via `POST /api/orders/intake`, choix d'opérateur (`choose` → `ussd`), `IwopayDebitForm` si Iwopay ou `PaymentProofField` obligatoire sinon (`uploadPaymentProof` → `/api/upload-proof`), insert client Supabase + `POST /api/notify-order`, ouverture WhatsApp, vidage panier + affichage de `OrderSuccessModal`.
- **`/checkout` :** Reçoit `?label=&amount=&product=&service=`, même flux opérateur + `IwopayDebitForm` / `PaymentProofField` + `notify-order` + `OrderSuccessModal`.

---

### 4.3 Pages Admin (`/admin/*`)

Toutes protégées par `src/proxy.ts` (redirection vers `/admin/login` si le cookie `admin_token` est absent ou invalide) et enveloppées dans `AdminShell.tsx` :
- **`/admin/login`** : Connexion par mot de passe admin (`/api/admin/login`).
- **`/admin`** (`src/app/admin/page.tsx`) : Dashboard principal avec onglets/sections : Commandes (filtres statut/service, ventilation par service `ServiceBreakdown`, ouverture `OrderDetailsModal`, actions groupées, suppression), Offres (`?section=offers`), Codes promo (`?section=promo`), Campagne Email/WhatsApp (`?section=campaign`), Exports (`?section=report`), Statistiques (`?section=analytics`).
- **`/admin/catalogue`** : Gestion du catalogue dynamique MySQL Contabo via `/api/admin/catalogue` (sélection `service_slug`, nom offre, prix FCFA, actif/désactivé).
- **`/admin/stock`** : Gestion du stock de codes digitaux dans Contabo MySQL via `/api/admin/stock`.
- **`/admin/clients`** : CRM clients (classement par total encaissé, points `1 pt / 500 FCFA`, paliers `Or`/`Argent`/`Bronze`).
- **`/admin/users`** : Liste des comptes inscrits Supabase Auth (`subscriberCount`), recherche et suppression.
- **`/admin/finances`** : Tableau financier (CA encaissé hors services payout, coût réel, bénéfice total, filtre par service).
- **`/admin/rentabilite`** : Pilotage rentabilité par période (`month`, `last`, `year`), séparation encaissements (`cashIn`) vs décaissements (`payout`) vs bénéfice net (`netProfit`) via `cashMovement()`.

---

### 4.4 Composants Clés

| Composant | Rôle exact |
|---|---|
| `Navbar.tsx` | Barre de navigation sticky : logo animé, menu `ServicesMenu`, recherche globale (`Ctrl+K` → `GlobalSearch`), menu auth NextAuth (`Mon Espace Client`, `Déconnexion`), sélecteur langue (`FR`/`EN`), toggle thème (`dark`/`light`), popover WhatsApp, badge compteur panier (`CartContext`). |
| `USSDOrderFlow.tsx` | Orchestrateur modale universel de paiement : étape 1 choix d'opérateur (`orange`, `mtn`, `iwopay`, `gimac`, `paypal`, `crypto` — saute l'étape si 1 seul opérateur), étape 2 affiche soit `IwopayDebitForm` (pour `iwopay`), soit `PayInstruction` (pour `gimac`/`paypal`/`crypto`), soit le bloc USSD + QR code marchand (`orange`/`mtn`) + `PaymentProofField` obligatoire. Gère l'annulation vers WhatsApp (`proofHelpWhatsApp`). |
| `PaymentMethodSelector.tsx` | Sélecteur inline de moyen de paiement avec mémorisation `localStorage` et affichage des instructions `PayInstruction` ou GIMAC. |
| `PayInstruction.tsx` | Calcule et affiche les instructions dynamiques pour `gimac`, `paypal` (`Proches et Familles`), et `crypto` (conversion `fcfaToPayUsd` / `fcfaToCryptoUnits`, copie wallet). |
| `PaymentProofField.tsx` | Champ upload image (`jpeg/png/webp/gif`, max 5 Mo) + helper `uploadPaymentProof(orderId, file)` vers `/api/upload-proof` + `proofHelpWhatsApp(orderId)`. |
| `IwopayDebitForm.tsx` & `IwopayStatusCard.tsx` | Formulaire de débit Mobile Money (`om`/`momo`, 9 chiffres), appelle `POST /api/iwopay-collect`, sauvegarde le reçu dans `localStorage` (`iwopayReceipts.ts`), affiche la carte de suivi en polling (`GET /api/iwopay-collect?ref=...`). |
| `OrderSuccessModal.tsx` | Modale post-commande affichant la référence `#REF` et les boutons vers `/historique`, `/services`, `/cart`, `/promo`. |
| `OrderDetailsModal.tsx` | Modale admin complète : affiche montant à encaisser, frais opérateur, lien vers la preuve `proof_url`, changement de statut (`OrderWorkflow` + motif d'annulation), édition `cost` avec recalcul instantané du `profit`, `internalNote`, et bouton `Envoyer la facture par email` (`/api/admin/orders/invoice`). |
| `AdminShell.tsx` | Coque responsive (sidebar desktop + barre mobile) regroupant Aujourd'hui, Boutique (`Catalogue`, `Stock codes`, `Offres`, `Codes promo`), Messages, Pilotage (`Finances`, `Rentabilité`, `Exports`, `Statistiques`) + modale changement de mot de passe admin. |
| `TawkWidget.tsx` | Charge le script Tawk.to (`https://embed.tawk.to/6729e1794304e3196add5688/1ibtphh0t`) en `strategy="lazyOnload"`. |
| `RateTicker.tsx` & `PromoBanner.tsx` | Bandeau défilant des taux en haut de page et bannière promo dynamique lisant `/api/catalog`. |

---

## 5. Logique Métier & Workflows

### 5.1 Authentification & Gestion des Sessions

#### A. NextAuth v4 + Supabase Auth + Polyfill WebSocket (`src/lib/auth.ts`)
1. **Résolution du bug WebSocket en environnement Node.js / Serverless :**
   En haut de `src/lib/auth.ts` (lignes 1–5), avant toute importation de `@supabase/supabase-js` :
   ```ts
   import ws from "ws";
   if (typeof global.WebSocket === "undefined") {
     global.WebSocket = ws;
   }
   ```
   Cela empêche les plantages liés à l'absence de `global.WebSocket` dans certains runtimes Node.js lors de l'initialisation du client Supabase Auth / Realtime.
2. **Configuration des cookies sécurisés :**
   Si `NEXTAUTH_URL` commence par `https://` ou `VERCEL === "1"` (sur Vercel, `NEXTAUTH_URL` est forcé à `https://shop.chreolempire.com` si non HTTPS), le préfixe `__Secure-` est appliqué aux cookies `sessionToken`, `callbackUrl`, `pkceCodeVerifier`, `state`, `nonce`, et `__Host-` sur `csrfToken` (`HttpOnly`, `SameSite: "lax"`, `Path: "/"`).
3. **Providers configurés :**
   - **`Credentials`** : normalise l'email (`trim().toLowerCase()`), crée un client admin Supabase (`persistSession: false, autoRefreshToken: false`) et appelle `supabase.auth.signInWithPassword({ email, password })`. Intercepte `email_not_confirmed` et `invalid_credentials` pour renvoyer des messages français explicites.
   - **`Google` (OAuth 2.0)** : endpoints Google explicites (sans discovery `wellKnown: ""`), `checks: ["pkce", "state"]`, `prompt: "select_account"`. Dans le callback `signIn`, si `provider === "google"`, appelle `ensureGoogleUser(email, name)` (`src/lib/authUsers.ts`) qui crée l'utilisateur dans Supabase Auth (`/auth/v1/admin/users`, `email_confirm: true`) s'il n'existe pas encore, attribue un `subscriber_number`, notifie l'admin et envoie l'email de bienvenue.
4. **Stratégie de session :** `strategy: "jwt"`. Le callback `jwt` copie `user.id` dans `token.id`, et `session` expose `session.user.id` côté serveur (`auth()` via `getServerSession(authOptions)`) et client (`useSession()`).
5. **Proxy (`src/proxy.ts`) :**
   - Ignore `/api/auth/*`.
   - Protège `/admin/*` (sauf `/admin/login`) en vérifiant le cookie `admin_token` via `verifyAdminToken(token, secret)` (HMAC-SHA256 WebCrypto). Redirige vers `/admin/login` si invalide.
   - Rafraîchit la session SSR Supabase (`createServerClient` + `supabase.auth.getUser()`) sur les requêtes entrantes.
6. **Compteur d'inscrits (`src/lib/authUsers.ts`) :**
   Lors d'une inscription (`/api/auth/register` ou Google `ensureGoogleUser`), `announceNewSignup()` lit et incrémente `signup-counter.json` dans le bucket privé `internal` de Supabase Storage (`reserveSubscriberNumber`), puis enregistre `user_metadata.subscriber_number` via `PUT /auth/v1/admin/users/:id`. La suppression d'un utilisateur dans `/admin/users` décrémente les comptes actifs sans réutiliser les anciens numéros.

---

### 5.2 Gestion des Notifications (Brevo & Telegram)

#### A. Création d'une commande (`POST /api/notify-order`)
1. Génère deux URLs signées HMAC-SHA256 (`buildMarkDoneUrl()`, signature tronquée à 32 hex chars sur `${orderId}:${clientEmail}:${ts}` avec `MARK_DONE_SECRET ?? BREVO_API_KEY`) :
   - `act=done` (`✅ Commande traitée`)
   - `act=cancel` (`❌ Annuler`, expire après `CANCEL_TTL_S = 3600s` = 60 min)
   - Encode un résumé compact Base64 UTF-8 dans le paramètre `s` (`{ it, tot, pm, ph }`).
2. Insère la commande en base via `insertOrderWithMargin()` (calcul automatique des marges initiales `cost`, `profit`, `payout`).
3. Exécute en parallèle (`Promise.all`) :
   - **Email Admin (Brevo)** : tableau articles, total + ventilation frais (`commission` / `operatorFee`), lien `sourceUrl`, bouton WhatsApp client, boutons `✅ Commande traitée` et `❌ Annuler (60 min)`.
   - **Email Client (Brevo)** : référence `#REF`, statut `EN COURS DE TRAITEMENT`, instructions spécifiques strictement alignées sur le mode choisi (`getMomoPaymentRows` avec QR code Orange Money, `getGimacPaymentRows`, `getCryptoPaymentRows`, `getIwopayPaymentRows`, `getPaypalBuyRows`, ou `getPaypalSellRows` en vente), bouton support WhatsApp et lien Google Review.
   - **Telegram (`sendTelegram`)** : message HTML sur `TELEGRAM_CHAT_ID` avec clavier inline `[💬 WhatsApp client | ✅ Traité]` et `[❌ Annuler (60 min)]`.

#### B. Preuve de paiement (`POST /api/upload-proof`)
Après upload dans le bucket `payment-proofs` et `PATCH` de la commande, déclenche `https://api.telegram.org/bot<TOKEN>/sendPhoto` avec l'URL publique de l'image, le récapitulatif `#REF` et un bouton inline `💬 WhatsApp client`.

#### C. Changement de statut en 1 clic (`GET /api/mark-done`)
- Vérifie la signature HMAC (`ts`, `sig`) et le TTL 60 min si `act === "cancel"`.
- Si `act === "done"` : génère la facture PDF à la volée avec `buildInvoicePdf()` et l'attache en Base64 dans l'email Brevo de confirmation de livraison (`attachment: [{ content, name: "facture-<ref>.pdf" }]`).
- Si `act === "cancel"` : envoie l'email d'annulation avec bouton de ré-achat WhatsApp pré-rempli (`reorderUrl`).
- Dans les deux cas, envoie une notification de statut sur Telegram (`sendTelegramStatus`).

#### D. Inscription client (`/api/auth/register` & `ensureGoogleUser`)
- **Brevo (Client)** : `sendWelcomeEmail()` (`src/lib/emails/welcomeEmail.ts`) envoie un template dark/gold avec logo et cachet `CHREOL EMPIRE SARL`.
- **Brevo (Admin) + Telegram** : `sendSignupNotice()` envoie nom, email, date, `Inscrit numéro XX` et total des inscrits.

*(Côté backend `chreolempireAPI`, `ship_order()` envoie la livraison par Resend (`MailGun`) ou Telegram (`chreolBot`) + alerte groupe admin `-1002170842937`, et `signupFunction` notifie ce même groupe Telegram.)*

---

### 5.3 Génération de Facture PDF (`src/lib/invoicePdf.ts`)

1. **Condition d'accès (`canDownloadInvoice` dans `companyInfo.ts`) :** Autorisée uniquement si `status` vaut `done`/`delivered`/`livrée` OU `payment_status` vaut `paid`/`auto`/`payée`. Vérification stricte côté `/api/invoices/[orderId]` : un utilisateur connecté (`sessionUserId`) ne peut télécharger que ses propres commandes (`order.user_id === sessionUserId`).
2. **Format & Polices :** Document A4 (`595.28 × 841.89` pt) via `pdf-lib`, polices `StandardFonts.Helvetica` et `HelveticaBold` (encodage WinAnsi).
3. **Gestion des accents et caractères spéciaux (`toWinAnsi`) :**
   - Normalise en NFC (`text.normalize("NFC")`).
   - Remplace les espaces fines/insécables (`\u202F`, `\u00A0`, `\u2009`, `\u2007`) par des espaces standards, supprime les zero-width chars, convertit `→` en `->` et `×` en `x`.
   - Conserve intégralement les caractères ASCII (`0x20–0x7E`), Latin-1 avec accents français (`0xA0–0xFF` : `é, è, ê, à, ç, É, À...`) et les extras WinAnsi (`WINANSI_EXTRAS` : `€`, `œ`, `Œ`, `—`, `–`, `…`, `™`), tout en filtrant les emojis qui feraient planter `pdf-lib`.
   - `dedupeText()` supprime les libellés de frais accidentellement dupliqués.
4. **Extraction des détails de transaction (`extractOrderDetailEntries`) :** Agrège et déduplique les entrées depuis `orderDetails.items[].details`, `paymentDetails`, `orderDetails.payment_details`, `cryptoWallet`/`cryptoNetwork`, `payoutTarget`, `paypalEmail` et `transactionDetails` (sans exposer les clés techniques internes listées dans `SKIPPED_ORDER_KEYS`).
5. **Mise en page & Cachet officiel :**
   - En-tête noir + filet or avec logo `public/assets/Logo_Chreol_Empire_revue-removebg-preview.png` (fallback texte `"CE"`), identité légale `COMPANY` (RCCM, NIU, téléphone, email).
   - Cartouche Client, cartouche Informations de commande (avec badge coloré de statut `LIVRÉE` / `PAYÉE` / `EN COURS` / `ANNULÉE` / `EN ATTENTE`), tableau paginé automatiquement (saut de page si `y < 185`), bloc Totaux (`Prix de base` + frais + `TOTAL À PAYER`).
   - **Cachet officiel :** Charge `public/Cachet/Cachet CHREOL EMPIRE SARL.png` (`embedPng`, `scaleToFit(126, 126)`) en bas à droite ; si absent (`ENOENT`), dessine un sceau vectoriel de secours bleu via `drawSeal()` (double ellipse + `"CHREOL EMPIRE SARL YAOUNDÉ"`).

---

### 5.4 Tunnel de Paiement & Calcul des Marges

#### A. Flux automatique IwomiPay vs Flux manuels
| Critère | IwomiPay (`id === "iwopay"`) | Paiements Manuels (`orange`, `mtn`, `gimac`, `crypto`, `paypal`) |
|---|---|---|
| **Sens & Type** | Automatique — `op_type: "credit"` (collecte sur OM/MoMo Cameroun uniquement) | Manuel — dépôt/virement/envoi par le client puis vérification |
| **Frais client** | `0%` commission boutique | Orange Money : `+1%` (`#150*47#`, marchand `1052061`) · MTN MoMo : `+1,5%` (dépôt `+237 683 682 958`) · GIMAC/Crypto/PayPal : `0%` boutique |
| **Preuve de paiement** | `manualProofRequired("iwopay") === false` — aucune capture exigée dans la modale ; suivi temps réel via `GET /api/iwopay-collect?ref=` (codes `01` Validé, `1000` En attente, `100` Refusé, `409` Solde insuffisant) et webhook `/api/iwopay-webhook`. | `manualProofRequired(op) === true` — **capture obligatoire** via `PaymentProofField`. Sans fichier, la commande est bloquée (`PROOF_REQUIRED_MESSAGE`). L'upload vers `/api/upload-proof` stocke l'image dans `payment-proofs` et l'envoie sur Telegram. |
| **Si preuve manquante / blocage** | Bouton optionnel WhatsApp dans `IwopayDebitForm` après envoi. | Bouton `✕ Annuler` (`cancelToWhatsApp`) appelle `proofHelpWhatsApp(orderId)` et ouvre WhatsApp (`wa.me/237697657734`) avec un message pré-rempli expliquant que le client souhaite payer sa commande mais n'arrive pas à joindre la preuve sur le site. |

#### B. Règles de Calcul des Marges (`src/lib/orderMargin.ts`)
- `economicsForService(service, total, hint)` :
  - **Coupons** (`payout`) : `profit = 10%` de `total`, `payout = total`, `isPayout = true`.
  - **PayPal Vente** (`sell`) : `profit = Math.round(amount * (700 - 520) / 520)`, `payout = amount`, `isPayout = true`.
  - **PayPal Achat** (`buy`) : `cost = Math.round(amount * 520 / 700)`, `profit = amount - cost`, `isPayout = false`.
  - **Crypto Vente** (`sell`) : `profit = 5%`, `payout = amount`, `isPayout = true`.
  - **Crypto Achat** (`buy`) : `profit = 5%`, `cost = amount - profit`, `isPayout = false`.
  - **UBA** : `profit = Math.min(500, amount)`, `cost = amount - profit`.
- En comptabilité admin (`/admin/finances` et `/admin/rentabilite`), `cashMovement()` exclut les services `isPayout` du chiffre d'affaires encaissé (`cashIn = 0`, `payout = total`).

---

## 6. Instructions de Déploiement

### 6.1 Backend Express & MySQL (`chreolempireAPI` sur Contabo)

1. **Déploiement automatique (GitHub Actions — `.github/workflows/main.yml`) :**
   Tout `git push origin main` sur `chreolempireAPI` déclenche le workflow `Deploy to Contabo` via SSH (`secrets.HOST`, `secrets.SSH_KEY`).
2. **Commandes exactes exécutées sur le serveur Contabo :**
   ```bash
   cd ../www/wwwroot/api.chreolempire.com
   git pull origin main
   npm i
   npm run build
   pm2 restart 0
   ```
3. **Initialisation / Vérification MySQL (table `catalog`) :**
   Exécuter `chreolempireAPI/sql/catalog.sql` dans la base MySQL `chreol!` (ou laisser `Database.ensureCatalogTable()` la créer automatiquement au premier appel de `/api/catalog/:service` ou `/api/admin/catalog`) :
   ```bash
   mysql -u chreol! -p chreol! < sql/catalog.sql
   ```
4. **Vérification rapide des endpoints Contabo :**
   ```bash
   curl https://api.chreolempire.com/api/catalog/pubg
   curl https://api.chreolempire.com/api/admin/catalog
   ```

---

### 6.2 Frontend Next.js (`chreolempire-web` sur Vercel & Contabo)

#### Option A : Déploiement sur Vercel (Configuration principale — `vercel.json`)
`vercel.json` configure :
- `installCommand`: `npm install`
- `buildCommand`: `npm run build`
- `outputDirectory`: `.next`
1. **Vérification locale avant push :**
   ```bash
   cd d:\VibeCode\chreolempire-web
   npx tsc --noEmit
   npm run lint
   npm run build
   ```
2. **Variables d'environnement Vercel :** Renseigner toutes les variables de la section 1.3.A (en particulier `CHREOL_API_URL=https://api.chreolempire.com`, `NEXTAUTH_URL=https://shop.chreolempire.com`, `NEXTAUTH_SECRET`, clés Supabase, `ADMIN_PASSWORD`, `BREVO_API_KEY`, `TELEGRAM_*`, `IWOPAY_*`, `INTERNAL_API_SECRET`, `MARK_DONE_SECRET`, `CRON_SECRET`).
3. **Déploiement :**
   ```bash
   git push origin main
   # ou via CLI Vercel :
   npx vercel --prod
   ```

#### Option B : Déploiement auto-hébergé sur Contabo (Node.js + PM2)
```bash
cd /var/www/shop.chreolempire.com # ou chemin du dépôt sur le VPS
git pull origin main
npm ci
npm run build
pm2 restart chreolempire-web || pm2 start npm --name "chreolempire-web" -- start
```
*(S'assurer que le `.env.local` / `.env.production` sur le serveur contient bien `CHREOL_API_URL=https://api.chreolempire.com` et `NEXTAUTH_URL=https://shop.chreolempire.com`.)*
