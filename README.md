# SupplyBox Togo

Marketplace locale de Lomé : les clients découvrent les articles et contactent les vendeurs sur WhatsApp. Les boutiques disposent de 5 annonces gratuites ; les Pass PRO (3 000 FCFA) et VIP (8 000 FCFA) donnent 30 jours de visibilité prioritaire et des annonces illimitées. VIP apparaît aussi à la une. Les prix sont ceux du projet initial.

## Mise en service

1. Sauvegarder la base Supabase existante. Dans le SQL Editor du projet Supabase utilisé dans `app.js`, exécuter `supabase_setup.sql`. La migration conserve les données et remplace les politiques d’accès de `merchants`, `products` et des tables SupplyBox concernées. Les anciens comptes simulés dans le navigateur ne constituent pas des comptes Auth. Les anciennes boutiques sans propriétaire restent présentes ; rattacher leur `owner_id` à un utilisateur Auth uniquement après vérification de son identité. Les anciens Pass sans date d’expiration sont considérés gratuits.
2. Activer **Email** dans Supabase Authentication. Dans **URL Configuration**, définir l’URL du site Netlify comme Site URL et autoriser son URL `/supplybox_merchant_app.html` comme redirect URL. Configurer l’envoi des e-mails de confirmation et de récupération pour la production.
3. Créer ou choisir un compte Auth pour l’administration. Dans le SQL Editor, remplacer l’identifiant ci-dessous par son UUID dans **Authentication → Users**, puis exécuter :

   ```sql
   insert into public.sb_admins(user_id) values ('UUID_DU_COMPTE_AUTH')
   on conflict do nothing;
   ```

4. Publier les fichiers statiques sur Netlify (répertoire de publication : racine). `netlify.toml` fournit la configuration et la redirection de l’ancien lien marchand. Les paramètres Supabase publics sont dans `app.js` ; remplacer URL et clé publique si le projet Supabase change. Ne jamais mettre de clé `service_role` dans le navigateur.
5. Ouvrir `/supplybox_admin_dashboard.html`, se connecter avec le compte administrateur, puis saisir les numéros **de réception** T-Money et/ou Flooz. Utiliser uniquement des numéros dont vous contrôlez les fonds. Sans numéro configuré, le réseau correspondant n’est pas proposé.

## Encaissement et remboursement

Le marchand envoie lui-même l’argent au numéro affiché et soumet la référence du reçu. L’administrateur vérifie le montant, la référence et la réception réelle dans son compte Mobile Money avant de confirmer. Le serveur active alors le Pass pour 30 jours. Aucune demande ne débite automatiquement un compte. Une référence seule ne prouve pas un paiement.

Pendant 7 jours après activation, le marchand peut demander un remboursement. L’administrateur vérifie la demande, effectue le remboursement sur le réseau utilisé puis le marque remboursé. Cette action retire le Pass. Un refus laisse le Pass actif. Les paiements et remboursements doivent être rapprochés avec les relevés Mobile Money ; le tableau de bord affiche les montants validés par l’administrateur.

## Exploitation

- Inviter les premières boutiques de Lomé à créer leur compte et publier de vraies annonces. Proposer PRO ou VIP lorsque la visibilité supplémentaire répond à leur besoin.
- Le catalogue et les comptes sont partagés via Supabase. Les politiques RLS limitent l’écriture aux propriétaires ; les montants, limites et activations sont contrôlés côté base.
- Le contact WhatsApp commercial est public sur les annonces. Informer les vendeurs de ce point avant inscription.
- Aucun envoi de notifications push ni intégration automatique Mobile Money n’est activé. Une intégration automatique nécessiterait un contrat fournisseur et une vérification serveur des paiements.
