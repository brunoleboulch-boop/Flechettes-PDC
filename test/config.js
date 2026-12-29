/* Configuration de la COPIE DE TEST de l'application Fléchettes PDC.

   databaseURL vide = mode local : rien n'est envoyé à la base commune du club pendant les essais.

   PDC_PHOTO : envoi des photos de test vers le dossier Drive du club (voir drive/INSTALLATION-DRIVE.txt).
     url  = adresse du script publié (se termine par /exec)
     code = le même code que celui écrit dans le script (variable CODE)
   Tant que url est vide, les photos restent en attente sur le téléphone.
*/
window.PDC_CONFIG = {
  databaseURL: ''
};
window.PDC_PHOTO = {
           url: 'https://script.google.com/macros/s/AKfycbxMUiCJfXCTyPjBuWWSMBCkptB3trio5Nn7E6zRXSsXlywOHO7T2ROC6MiiDgy8k60/exec',
           code: 'pdcTest7K2m'
         };

/* Partie en ligne (enligne.js) : les deux téléphones se trouvent grâce au serveur public et gratuit de PeerJS, puis se parlent directement.
   iceServers : liste facultative de serveurs relais (TURN), utile si deux téléphones en 4G/5G n'arrivent pas à se joindre.
   Attention, ce fichier est public : n'y mettre que des accès prévus pour cela. */
window.PDC_ENLIGNE = {
  iceServers: [],
  // Salons (salon.js) : base du club, branche « salon » uniquement. Les scores de la copie de test restent locaux. Voir GUIDE-SALON.txt.
  // Notifications application fermée : adresse du script (notifications/INSTALLATION.txt). Vide = seulement juste après avoir quitté l'application.
  pushURL: 'https://script.google.com/macros/s/AKfycby4v5O4z-KpPDo6x2VH9Ox6yqnJ3QBAuy-VA8Yi-b4ZjjVAZifrebwNoswSnJY1C0wc/exec',
  salonURL: 'https://pornic-darts-competition-default-rtdb.europe-west1.firebasedatabase.app'
};
