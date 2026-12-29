/* Réglages de la partie en ligne, des salons et des essais de la caméra (fabriqué par outils/bascule.py d'après test/config.js).
   L'adresse de la base des scores reste dans config.js.
   PDC_PHOTO : dossier Drive du club, uniquement pour les essais que le joueur accepte d'envoyer. */
window.PDC_PHOTO = {
           url: 'https://script.google.com/macros/s/AKfycbxMUiCJfXCTyPjBuWWSMBCkptB3trio5Nn7E6zRXSsXlywOHO7T2ROC6MiiDgy8k60/exec',
           code: 'pdcTest7K2m'
         };

/* Partie en ligne (enligne.js) : les deux téléphones se trouvent grâce au serveur public et gratuit de PeerJS, puis se parlent directement.
   iceServers : liste facultative de serveurs relais (TURN), utile si deux téléphones en 4G/5G n'arrivent pas à se joindre.
   Attention, ce fichier est public : n'y mettre que des accès prévus pour cela. */
window.PDC_ENLIGNE = {
  iceServers: [],
  // Salons (salon.js) : base du club, branche « salon » uniquement. Voir GUIDE-SALON.txt.
  // Notifications application fermée : adresse du script (notifications/INSTALLATION.txt). Vide = seulement juste après avoir quitté l'application.
  pushURL: 'https://script.google.com/macros/s/AKfycby4v5O4z-KpPDo6x2VH9Ox6yqnJ3QBAuy-VA8Yi-b4ZjjVAZifrebwNoswSnJY1C0wc/exec',
  salonURL: 'https://pornic-darts-competition-default-rtdb.europe-west1.firebasedatabase.app'
};
