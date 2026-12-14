<!-- The spelling check knows English and German only. cspell:disable -->

# Fiche du Chrome Web Store (français)

## Nom

Player Switch for Autodarts

## Short description

Passez d'un compte Autodarts à l'autre d'une simple pression sur un écran partagé, sans vous reconnecter.

## Description détaillée

Partagez un seul écran Autodarts dans l'entrée, au club ou au bar, et laissez
chacun jouer avec son propre compte.

Player Switch for Autodarts garde la connexion de plusieurs comptes sur
l'ordinateur et passe de l'un à l'autre d'une simple pression — sans taper de mot
de passe, sans se déconnecter puis se reconnecter.

Comment ça marche :

• Enregistrez chaque compte une fois : après « Ajouter un compte », la connexion
  suivante sur Autodarts est enregistrée automatiquement. Une pression sur une
  vignette met ce compte sur la cible.
• Le compte qui cède sa place reste connecté, et une pression le ramène aussitôt.
• Les comptes mis de côté sont tenus prêts en arrière-plan, et ils fonctionnent
  encore des jours plus tard.
• Conçu pour l'écran de la cible : un bouton rond sur la page Autodarts et le
  raccourci Alt+Maj+O affichent les joueurs par-dessus la page, aussi en plein
  écran et en mode kiosque, en grandes vignettes pour un écran tactile. Les
  touches 1 à 9 choisissent un joueur.
• Sur la page d'un match en cours, un changement demande d'abord, pour qu'un match
  ne se termine jamais par surprise.
• Deux joueurs sur une même cible, chacun avec ses propres statistiques : sur un
  lobby d'Autodarts, « Rejoindre le lobby » sous la tuile d'un joueur en attente
  l'ajoute aussi au lobby, sans changement, sans téléphone et sans reconnexion.
• Pour un club ou un bar, en option et désactivé par défaut : un PIN du gérant
  protège « Gérer les comptes » et les paramètres, chaque joueur peut protéger son
  compte par son propre PIN, et après une pause l'écran revient de lui-même à un
  compte de la maison, jamais pendant un match. L'extension ne garde aucun PIN,
  seulement une empreinte salée.
• En option : laissez l'extension mémoriser un mot de passe, et elle reconnecte un
  compte d'elle-même si sa session cesse un jour de fonctionner. Les comptes qui se
  connectent avec Google ou Apple ne peuvent pas l'utiliser, car ils n'ont pas de
  mot de passe Autodarts à mémoriser.
• Avec un mot de passe mémorisé, un clic sur l'icône de l'extension sur la page de
  connexion d'Autodarts, par exemple quand darts-caller demande à être relié avec
  un code, affiche « Remplir la connexion » sous chacun de ces joueurs : un appui
  saisit le nom d'utilisateur et le mot de passe et connecte, sans clavier sur un
  écran tactile.
• Supprimer un compte le déconnecte aussi d'Autodarts, et « Oublier tous les
  comptes » vide l'écran avant qu'il change de mains.

Tout reste sur votre ordinateur. L'extension ne parle qu'à Autodarts, ne collecte
aucune statistique et n'envoie rien à personne d'autre. La politique de
confidentialité donne les détails.

La page d'assistance, en anglais, explique chaque message de l'extension et renvoie
à un guide pour un écran de cible en mode kiosque qui démarre avec l'ordinateur.

Non affilié à Autodarts.

## Permission justifications

• activeTab — après un clic sur l'icône de l'extension, pour voir si l'onglet du
  premier plan affiche la page de connexion d'Autodarts, et après un appui sur
  « Remplir la connexion » pour saisir dans son formulaire un nom d'utilisateur et
  un mot de passe mémorisés et l'envoyer. Il ne vaut que pour
  cet onglet, jusqu'à ce qu'il aille ailleurs, et n'affiche aucun avertissement.
• storage — pour garder vos comptes enregistrés, leurs sessions et les paramètres
  sur votre ordinateur, dans le mode pour club ou bar aussi les empreintes salées
  des PIN.
• alarms — pour renouveler les sessions mises de côté en arrière-plan, afin
  qu'elles restent prêtes, et dans le mode pour club ou bar pour vérifier une fois
  par minute si l'écran doit revenir après une pause.
• scripting — pour apporter le bouton d'une nouvelle version dans les onglets
  Autodarts déjà ouverts lors de la mise à jour, ou dans un onglet qui ne répond
  plus, afin qu'un écran en mode kiosque continue de fonctionner sans
  rechargement. Il n'exécute que le code de l'extension elle-même : son script
  sur play.autodarts.com et, après un appui sur « Remplir la connexion », le
  remplissage de la page de connexion du premier plan, que permet activeTab.
• unlimitedStorage — pour que Chrome n'efface jamais la clé qui scelle vos
  sessions et mots de passe enregistrés quand le disque se remplit. Sans elle,
  chaque compte mis de côté devrait se reconnecter.
• Ressource accessible sur le Web switcher.html, pour play.autodarts.com
  uniquement — les joueurs que le bouton de la page Autodarts affiche par-dessus
  la page. C'est une page de l'extension dans un cadre, et les scripts de la page
  Autodarts ne peuvent pas y lire les comptes enregistrés.
• Accès à l'hôte `https://play.autodarts.com/*` — pour faire entrer une session dans la page
  Autodarts et l'en faire sortir, y afficher le bouton et trouver les onglets
  Autodarts ouverts, afin qu'un changement s'applique dans celui du premier plan
  et que les autres se rechargent. L'extension ne peut lire ni l'adresse ni le
  titre des autres onglets, sauf ceux de l'onglet du premier plan après un clic
  sur son icône (activeTab).
• Accès à l'hôte `https://api.autodarts.com/*` — pour se connecter, renouveler une session et
  y mettre fin, pour ajouter un joueur enregistré au lobby affiché à l'écran et pour
  lire avec qui les cibles d'un compte enregistré sont partagées, les mêmes requêtes
  que celles du site Autodarts. L'extension ne se connecte à aucun autre serveur, et
  sa politique de sécurité du contenu l'impose.

## Page d'accueil et assistance

Le store prend les adresses de la page d'accueil et de l'assistance une seule fois
pour toutes les langues, dans [`listing.en.md`](listing.en.md#homepage-and-support-urls).
Le site existe en anglais et en allemand ; les pages anglaises valent aussi pour
cette fiche.

## Catégorie

Productivité

## Objectif unique

Changer le compte Autodarts connecté sur un écran partagé sans se reconnecter.

## Images

Les captures d'écran (1280×800) et les vignettes promotionnelles (440×280 et 1400×560) de cette fiche sont les fichiers `.fr` de [`images/`](images/), rendus par `bash scripts/screenshots.sh` ; [le guide des versions](../docs/releases.md#the-images-of-the-store) indique quel emplacement du tableau de bord prend quel fichier.
