---
name: admin
description: Keeps the Chreol Empire shop admin navigable and synced with the Contabo stock database. Use when editing /admin, the client page, gift-card code stock, or any request made from the admin panel. A client screen must return to /admin.
---

# Admin

## Retour

called '/admin.' that does: return

- Toute fiche ouverte depuis Clients, Inscrits ou Stock codes affiche un bouton **Retour** dont le lien est `/admin`.
- Le détail d'un client a aussi un retour vers la liste. Le bouton principal reste `/admin`.

## Stock Contabo

- Les codes cartes cadeaux passent par `/api/admin/stock`, protégé par le cookie admin.
- Lecture, ajout et suppression utilisent `CONTABO_DATABASE_URL` (MySQL). Ne jamais écrire cette URL dans le client, les logs ou un commit.
- Supprimer un code dans le panneau exécute `DELETE` sur la même ligne `gift_codes`. Ne pas se contenter de le masquer à l'écran.
- Si la variable est absente, la page Stock l'indique. Ne pas inventer d'hôte ni de mot de passe.

## Limites

- Commandes, clients, finances et emails restent internes. Ne pas les publier sur la boutique.
- Ne pas réécrire `src/lib/promos.ts` ni pousser un commit Git pour publier une offre. Les offres et codes promo actifs sont lus depuis Supabase par `/api/catalog`.
- Ne pas modifier le tunnel de paiement pour une tâche admin.
