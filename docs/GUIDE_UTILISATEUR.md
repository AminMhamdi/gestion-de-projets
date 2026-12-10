# Guide utilisateur

Ce guide explique comment utiliser la plateforme selon votre rôle : **Administrateur**, **Chef de projet** ou **Employé**. L'application s'utilise dans un navigateur sur ordinateur.

> Pour essayer l'application, le jeu de données de démonstration (voir le README) crée des comptes fictifs `admin@demo.local`, `chef1@demo.local`, `emp1@demo.local`… avec le mot de passe `Demo2026!`. Ces données sont uniquement des exemples.

## 1. Se connecter

1. Ouvrez l'adresse de l'application (par exemple `http://localhost:5173` en développement).
2. Saisissez votre **adresse e-mail** et votre **mot de passe**, puis cliquez sur **Se connecter**.
3. Vous arrivez sur votre page d'accueil : le **Tableau de bord** (administrateur et chef de projet) ou **Mes tâches** (employé).

![Connexion](captures/connexion.png)

- Après 10 tentatives échouées en 15 minutes, la connexion est bloquée temporairement.
- La session dure 8 heures. Elle se ferme aussi si l'administrateur change votre rôle ou votre mot de passe.
- Mot de passe oublié : demandez à l'administrateur de le réinitialiser (l'application n'envoie pas d'e-mails).
- Pour vous déconnecter, utilisez le bouton de déconnexion en bas de la barre latérale.

## 2. Repères dans l'interface

- **Barre latérale** à gauche : les pages auxquelles votre rôle donne accès, regroupées en *Principal*, *Pilotage* et *Administration*. Un compteur rouge indique le nombre de tâches en retard.
- **Réglages** : cliquez sur la roue dentée, à côté de votre nom en bas de la barre latérale (ou en haut à droite de l'écran de connexion). Choisissez l'apparence **Clair**, **Sombre** ou **Automatique** (suit le réglage de votre ordinateur). Le choix est mémorisé. La touche Échap ferme le panneau.
- **Statuts des tâches** : Non commencée, En cours, Terminée.
- **Statuts des projets** : calculés automatiquement à partir des tâches :
  - *Non commencé* : aucune tâche, ou toutes les tâches non commencées ;
  - *Terminé* : toutes les tâches terminées ;
  - *En cours* : tous les autres cas.
- **En retard** : une tâche non terminée dont la date limite est dépassée.
- **Échéance proche** : une tâche non terminée dont la date limite est aujourd'hui ou dans les 2 jours.
- **Recherche rapide** : touche **Ctrl+K** (ou le champ « Rechercher » en haut de la barre latérale) pour ouvrir une page, un projet ou une tâche au clavier.
- **Calendrier** : les tâches placées à leur date limite, mois par mois, filtrables par projet.
- **Tâches** : boutons **Liste** / **Kanban** (en Kanban, glissez une carte dans une autre colonne pour changer son statut), bouton **Exporter** (fichier CSV des tâches filtrées, ouvrable dans Excel), **Enregistrer ce filtre** pour retrouver une combinaison de filtres en un clic.
- **Notifications** : la cloche en haut de la barre latérale affiche le nombre de notifications non lues. Cliquez dessus pour ouvrir la liste : un clic sur une notification la marque comme lue et ouvre la page concernée ; **Tout marquer comme lu** vide le compteur. Une petite alerte apparaît aussi quand une notification arrive pendant que vous travaillez (la liste est relevée toutes les 30 secondes). Selon votre rôle, vous êtes prévenu :
  - *Administrateur* : création et suppression d'un projet ;
  - *Chef de projet* : changement de statut d'une tâche par un employé, projet terminé, tâche de vos projets à échéance proche ou en retard, fin de projet dans les 7 jours ou dépassée, tâche restée sans responsable après la suppression d'un compte ;
  - *Employé* : tâche qui vous est confiée, retirée, modifiée ou supprimée, changement de statut fait par le chef, rappel d'échéance proche et de retard.
  Les rappels ne sont envoyés qu'une fois par tâche et par date ; ils disparaissent d'eux-mêmes si la tâche est terminée entre-temps. Les notifications lues sont effacées au bout de 30 jours.
- **Historique** : l'icône horloge d'une tâche montre qui a changé quoi et quand.
- Les actions irréversibles (suppression) demandent toujours une confirmation.
- Les formulaires vous préviennent **pendant la saisie** : nom de projet, titre de tâche ou e-mail déjà pris, date limite hors des bornes (aujourd'hui à 5 ans). Le bouton d'envoi reste désactivé tant que le problème n'est pas corrigé. Si vous fermez un formulaire modifié, une confirmation vous évite de perdre votre saisie.

## 3. Administrateur

L'administrateur gère les comptes et supervise l'activité. Il consulte les projets et les tâches mais ne les modifie pas.

### Tableau de bord

![Tableau de bord](captures/tableau-de-bord-admin.png)

Il affiche, pour toute la plateforme : le total des projets, les tâches terminées, en cours, non commencées et en retard, l'avancement de chaque projet, la répartition des tâches par statut, par priorité, et des projets par statut.

### Gérer les utilisateurs (page **Utilisateurs**)

- **Rechercher** par nom, prénom ou e-mail ; **filtrer** par rôle.
- **Créer** : bouton **Nouvel utilisateur**, puis nom, prénom, e-mail, rôle (Chef de projet ou Employé) et mot de passe (8 caractères minimum, avec au moins une lettre et un chiffre).
- **Modifier** : icône crayon. Laissez le mot de passe vide pour le conserver ; en saisir un nouveau le réinitialise.
- **Changer le rôle** : refusé si un chef dirige encore des projets ou si un employé a encore des tâches assignées. Le message indique pourquoi.
- **Supprimer** : icône corbeille. L'application vérifie d'abord les conséquences :
  - un **employé qui a des tâches « En cours »** ne peut pas être supprimé (règle du cahier des charges) ;
  - un **chef qui dirige des projets** ne peut pas être supprimé ;
  - sinon, la fenêtre indique les tâches qui deviendront non assignées. Pour confirmer, recopiez l'adresse e-mail de l'utilisateur.
- Vous ne pouvez pas supprimer votre propre compte. Les comptes administrateurs se créent avec le script d'installation (voir le README).

## 4. Chef de projet

Le chef de projet gère **ses** projets et leurs tâches. Il ne voit pas les projets des autres chefs.

### Tableau de bord

Mêmes indicateurs que l'administrateur, limités à vos projets. Le bouton **Nouveau projet** permet d'en créer un directement.

### Projets

![Projets](captures/projets-chef-sombre.png)

- **Filtrer** par statut (Tous, Non commencé, En cours, Terminé) et **rechercher** par nom.
- **Créer** : **Nouveau projet**, puis un nom (3 à 100 caractères, **unique** dans toute la plateforme), une **date de début** (aujourd'hui ou une date future) et une **date de fin** (obligatoires) et une description facultative. Les dates limites des tâches doivent tomber dans cette période.
- **Supprimer** : icône corbeille sur la carte (au survol) ou bouton **Supprimer** de la fiche. Possible uniquement pour un projet **vide ou terminé** (toutes ses tâches terminées) ; ses tâches terminées sont supprimées avec lui. Une confirmation par le nom du projet est demandée.
- Chaque chef de projet ne voit et ne gère **que ses propres projets**.
- Cliquez sur une carte pour ouvrir la **fiche du projet**.

### Filtrer les projets (tous les rôles)

En haut de la page **Projets** : recherche par nom, statut (boutons en haut à droite), chef de projet (administrateur et employé), tranche d'avancement, période d'activité (« Actif du … au … » : projets en cours au moins un jour dans cet intervalle) et tri (nom, date de fin la plus proche, avancement, nombre de retards, création récente).

Les **vues rapides** répondent aux questions courantes, avec le nombre de projets concernés : *À surveiller* (retards, fin dépassée ou dans les 7 jours), *Avec des retards*, *Fin dépassée*, *Fin dans 30 jours*, *Presque terminés* (au moins 75 %), *Sans tâche*. Les filtres restent dans l'adresse de la page et peuvent être **enregistrés** comme sur la page Tâches. **Réinitialiser** les efface tous.

Les pages **Utilisateurs** (rôle avec nombre de comptes, tri) et **Calendrier** (projet, statut, priorité, membre, en retard) ont aussi leurs filtres, gardés dans l'adresse.

### Fiche d'un projet

![Fiche projet](captures/fiche-projet-sombre.png)

- Avancement, nombre de tâches terminées, en cours, non commencées et en retard.
- **Modifier** le nom ou la description.
- **Supprimer** : possible uniquement si le projet est **vide ou terminé**. Tant qu'une tâche est en cours ou non commencée, le bouton est désactivé et indique combien de tâches restent à terminer. Pour confirmer, recopiez le nom du projet.
- **Nouvelle tâche** : titre (unique dans le projet), description, priorité (Basse, Moyenne, Haute), date limite (obligatoire, pas dans le passé) et employé assigné (facultatif). Une nouvelle tâche commence toujours au statut **Non commencée**.
- Dans la liste des tâches : changer le statut, modifier ou supprimer une tâche (une tâche **en cours** ne peut pas être supprimée). Rouvrir une tâche terminée demande une confirmation.

### Tâches (toutes vos tâches)

![Tâches et filtres](captures/taches-filtres.png)

- **Rechercher** par titre.
- **Filtrer** par projet, statut, priorité, membre (ou « Non assignées »), intervalle de **date limite**, et **En retard uniquement**.
- **Trier** en cliquant sur les en-têtes de colonnes. Les filtres restent dans l'adresse de la page : vous pouvez la mettre en favori.

## 5. Employé

L'employé voit ses tâches et les projets auxquels il participe (ceux où il a au moins une tâche).

### Mes tâches

![Mes tâches](captures/mes-taches-employe.png)

- En haut, un résumé : nombre de tâches non commencées, en cours, terminées et en retard.
- La liste propose la même recherche et les mêmes filtres que pour le chef de projet.
- **Changer le statut** d'une tâche avec le sélecteur de la colonne Statut. C'est la seule modification permise à l'employé. Rouvrir une tâche terminée demande une confirmation.

### Projets

La page **Projets** liste les projets auxquels vous participez, avec leur statut et leur avancement. La fiche d'un projet n'affiche que vos tâches.

## 6. Messages d'erreur fréquents

| Message | Signification |
| --- | --- |
| « Un projet s'appelle déjà … » / « Un projet porte déjà ce nom. » | Choisissez un autre nom de projet (majuscules et espaces ne comptent pas). |
| « Choisissez une date comprise dans la période du projet… » | La date limite d'une tâche doit tomber entre la date de début et la date de fin du projet. Prolongez le projet si besoin. |
| « La période ne couvre plus toutes les tâches du projet » | Vous raccourcissez un projet alors qu'une tâche a une date limite en dehors : modifiez d'abord cette tâche. |
| « Vérifiez l'année : la date limite doit être au plus tard le … » | La date est à plus de 5 ans : probablement une faute de frappe sur l'année. |
| « Une tâche ne peut pas être à la fois en retard et à échéance proche » | Ne cochez qu'un de ces deux filtres. |
| « Trop de tentatives sur ce compte » | Attendez 15 minutes ou demandez à l'administrateur de réinitialiser le mot de passe. |
| « Modifications non enregistrées » | Continuez la saisie puis enregistrez, ou abandonnez les modifications. |
| « Ce projet n’est pas terminé… » | Terminez (ou supprimez) les tâches restantes avant de supprimer le projet. |
| « Ce projet contient déjà une tâche … » | Choisissez un titre plus précis (étape, livrable, version). |
| Suppression d'un employé impossible | Il a au moins une tâche « En cours ». Changez d'abord le statut de ces tâches. |
| « Projet introuvable ou inaccessible. » | Le projet a été supprimé, ou il ne fait pas partie de vos projets. |
| « Veuillez vous connecter pour continuer. » | Votre session a expiré : reconnectez-vous. |
