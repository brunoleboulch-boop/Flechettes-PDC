#!/usr/bin/env python3
"""Fabrique l'application principale (racine du dépôt) à partir de la version test (dossier test/).

    python3 outils/bascule.py [--version V21.0] [--build AAAAMMJJ-HHMM]

On peut le relancer autant de fois que voulu : il repart toujours de test/ tel qu'il est. Il ne touche ni à test/, ni à config.js,
ni au manifeste, ni aux icônes de l'application principale, et n'envoie rien à Firebase.
Si test/ a changé au point qu'un remplacement ne trouve plus son texte, il s'arrête sans rien écrire et dit lequel.
"""
import argparse, datetime, json, pathlib, re, sys

RACINE = pathlib.Path(__file__).resolve().parent.parent
TEST = RACINE / 'test'
JS = ['graphiques.js', 'vision.js', 'camera.js', 'enligne.js', 'salon.js', 'menu3d.js', 'retour.js', 'ouverture.js', 'peerjs.min.js']
CSS = ['relief3d.css']
ICONES = ['phenix-512.jpg', 'phenix-feu.webp']
# Fichiers de test/ qui restent volontairement dans test/
LAISSES = {'config.js', 'index.html', 'sw.js', 'manifest.webmanifest', 'firebase-rules-salon.json', 'GUIDE-CAMERAS.txt', 'GUIDE-SALON.txt'}
# QR code de https://brunoleboulch-boop.github.io/Flechettes-PDC/ (33 modules, correction M)
QR = 'M0 0h7v1h-7zM9 0h3v1h-3zM13 0h2v1h-2zM16 0h4v1h-4zM21 0h1v1h-1zM23 0h1v1h-1zM26 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM10 1h1v1h-1zM12 1h6v1h-6zM21 1h2v1h-2zM26 1h1v1h-1zM32 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h2v1h-2zM12 2h2v1h-2zM15 2h1v1h-1zM17 2h2v1h-2zM21 2h1v1h-1zM23 2h1v1h-1zM26 2h1v1h-1zM28 2h3v1h-3zM32 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h1v1h-1zM12 3h1v1h-1zM14 3h1v1h-1zM16 3h1v1h-1zM19 3h1v1h-1zM22 3h2v1h-2zM26 3h1v1h-1zM28 3h3v1h-3zM32 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM10 4h1v1h-1zM15 4h1v1h-1zM17 4h2v1h-2zM23 4h1v1h-1zM26 4h1v1h-1zM28 4h3v1h-3zM32 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM8 5h1v1h-1zM10 5h1v1h-1zM14 5h3v1h-3zM20 5h3v1h-3zM24 5h1v1h-1zM26 5h1v1h-1zM32 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h1v1h-1zM24 6h1v1h-1zM26 6h7v1h-7zM8 7h2v1h-2zM11 7h1v1h-1zM15 7h1v1h-1zM19 7h3v1h-3zM0 8h1v1h-1zM2 8h5v1h-5zM10 8h1v1h-1zM12 8h4v1h-4zM17 8h1v1h-1zM19 8h1v1h-1zM22 8h1v1h-1zM24 8h1v1h-1zM26 8h5v1h-5zM3 9h1v1h-1zM5 9h1v1h-1zM7 9h4v1h-4zM12 9h1v1h-1zM16 9h1v1h-1zM18 9h4v1h-4zM23 9h1v1h-1zM26 9h2v1h-2zM29 9h2v1h-2zM32 9h1v1h-1zM0 10h2v1h-2zM3 10h1v1h-1zM5 10h5v1h-5zM11 10h1v1h-1zM15 10h2v1h-2zM18 10h1v1h-1zM20 10h3v1h-3zM24 10h3v1h-3zM28 10h1v1h-1zM30 10h1v1h-1zM0 11h1v1h-1zM4 11h2v1h-2zM10 11h2v1h-2zM14 11h1v1h-1zM16 11h1v1h-1zM19 11h1v1h-1zM21 11h3v1h-3zM28 11h3v1h-3zM32 11h1v1h-1zM0 12h2v1h-2zM4 12h3v1h-3zM8 12h2v1h-2zM15 12h1v1h-1zM18 12h1v1h-1zM22 12h2v1h-2zM25 12h1v1h-1zM27 12h3v1h-3zM2 13h1v1h-1zM4 13h1v1h-1zM8 13h5v1h-5zM14 13h3v1h-3zM19 13h1v1h-1zM21 13h3v1h-3zM26 13h1v1h-1zM29 13h1v1h-1zM31 13h2v1h-2zM1 14h2v1h-2zM5 14h4v1h-4zM10 14h2v1h-2zM13 14h2v1h-2zM17 14h2v1h-2zM20 14h3v1h-3zM25 14h4v1h-4zM31 14h1v1h-1zM0 15h1v1h-1zM2 15h1v1h-1zM4 15h2v1h-2zM7 15h5v1h-5zM13 15h1v1h-1zM16 15h1v1h-1zM18 15h2v1h-2zM21 15h2v1h-2zM25 15h2v1h-2zM29 15h2v1h-2zM2 16h1v1h-1zM4 16h1v1h-1zM6 16h6v1h-6zM17 16h1v1h-1zM22 16h1v1h-1zM24 16h2v1h-2zM27 16h2v1h-2zM32 16h1v1h-1zM1 17h1v1h-1zM3 17h2v1h-2zM8 17h4v1h-4zM14 17h1v1h-1zM16 17h6v1h-6zM23 17h1v1h-1zM26 17h2v1h-2zM29 17h2v1h-2zM32 17h1v1h-1zM1 18h11v1h-11zM14 18h2v1h-2zM17 18h1v1h-1zM25 18h1v1h-1zM27 18h2v1h-2zM30 18h2v1h-2zM0 19h1v1h-1zM4 19h1v1h-1zM7 19h4v1h-4zM12 19h1v1h-1zM14 19h1v1h-1zM16 19h3v1h-3zM20 19h3v1h-3zM25 19h1v1h-1zM27 19h5v1h-5zM0 20h9v1h-9zM10 20h3v1h-3zM14 20h1v1h-1zM16 20h1v1h-1zM19 20h1v1h-1zM24 20h2v1h-2zM27 20h1v1h-1zM29 20h1v1h-1zM31 20h1v1h-1zM0 21h1v1h-1zM3 21h1v1h-1zM8 21h3v1h-3zM12 21h2v1h-2zM15 21h1v1h-1zM17 21h2v1h-2zM20 21h2v1h-2zM23 21h1v1h-1zM26 21h1v1h-1zM32 21h1v1h-1zM0 22h1v1h-1zM2 22h1v1h-1zM4 22h4v1h-4zM9 22h1v1h-1zM11 22h3v1h-3zM15 22h3v1h-3zM24 22h1v1h-1zM28 22h4v1h-4zM0 23h1v1h-1zM2 23h3v1h-3zM7 23h1v1h-1zM10 23h1v1h-1zM12 23h4v1h-4zM20 23h2v1h-2zM24 23h1v1h-1zM26 23h1v1h-1zM28 23h3v1h-3zM0 24h1v1h-1zM5 24h2v1h-2zM8 24h2v1h-2zM11 24h1v1h-1zM15 24h1v1h-1zM17 24h1v1h-1zM22 24h7v1h-7zM31 24h1v1h-1zM8 25h7v1h-7zM18 25h3v1h-3zM23 25h2v1h-2zM28 25h1v1h-1zM30 25h3v1h-3zM0 26h7v1h-7zM9 26h2v1h-2zM12 26h1v1h-1zM15 26h1v1h-1zM18 26h1v1h-1zM20 26h5v1h-5zM26 26h1v1h-1zM28 26h1v1h-1zM30 26h2v1h-2zM0 27h1v1h-1zM6 27h1v1h-1zM8 27h1v1h-1zM11 27h1v1h-1zM13 27h1v1h-1zM15 27h1v1h-1zM20 27h5v1h-5zM28 27h3v1h-3zM0 28h1v1h-1zM2 28h3v1h-3zM6 28h1v1h-1zM8 28h2v1h-2zM12 28h1v1h-1zM15 28h1v1h-1zM18 28h1v1h-1zM21 28h2v1h-2zM24 28h6v1h-6zM32 28h1v1h-1zM0 29h1v1h-1zM2 29h3v1h-3zM6 29h1v1h-1zM8 29h1v1h-1zM10 29h4v1h-4zM15 29h3v1h-3zM20 29h1v1h-1zM22 29h1v1h-1zM25 29h1v1h-1zM28 29h2v1h-2zM31 29h2v1h-2zM0 30h1v1h-1zM2 30h3v1h-3zM6 30h1v1h-1zM8 30h1v1h-1zM10 30h1v1h-1zM12 30h1v1h-1zM17 30h1v1h-1zM22 30h1v1h-1zM24 30h4v1h-4zM29 30h1v1h-1zM0 31h1v1h-1zM6 31h1v1h-1zM11 31h1v1h-1zM13 31h1v1h-1zM16 31h1v1h-1zM21 31h2v1h-2zM28 31h1v1h-1zM30 31h1v1h-1zM0 32h7v1h-7zM8 32h1v1h-1zM10 32h1v1h-1zM16 32h2v1h-2zM20 32h1v1h-1zM22 32h6v1h-6zM31 32h1v1h-1z'

# Ce que l'on reprend de la version test sur un téléphone qui l'a utilisée : le nom, les salons privés, le calage de la caméra.
# Les parties, tournois et records d'essai restent dans la version test : ils n'entrent jamais dans les scores du club.
REPRISE = """<script>
/* Première ouverture après les essais : reprend le nom en ligne, les salons et le calage de la caméra, jamais les scores d'essai. */
(function(){try{var L=localStorage,P='pdctest~',i,k,a=[];if(L.getItem('pdc_reprise_test'))return;
for(i=0;i<L.length;i++){k=L.key(i);if(k.indexOf(P)===0&&/^pdc_(online_name|salon_(id|club|entre|prives|masques|vu.*)|cam_(calibs?|choix|zoom))$/.test(k.slice(P.length)))a.push(k);}
a.forEach(function(k){var q=k.slice(P.length);if(L.getItem(q)===null)L.setItem(q,L.getItem(k));});L.setItem('pdc_reprise_test','1');}catch(e){}})();
</script>
"""


class Echec(Exception):
    pass


def change(texte, avant, apres, ou, fois=1):
    n = texte.count(avant)
    if n != fois:
        raise Echec(f'{ou} : « {avant[:90]} » trouvé {n} fois au lieu de {fois}')
    return texte.replace(avant, apres)


def change_re(texte, motif, apres, ou):
    texte, n = re.subn(motif, lambda m: apres, texte, flags=re.S)
    if n != 1:
        raise Echec(f'{ou} : motif « {motif[:90]} » trouvé {n} fois au lieu de 1')
    return texte


def commentaires(t):
    """Retire la mention « copie de test » des commentaires."""
    t = re.sub(r'COPIE DE TEST( :| —) (\w)', lambda m: m[2].upper(), t)
    return re.sub(r' \(copie de test\)', '', t)


def index(version, build):
    f = 'test/index.html'
    t = (TEST / 'index.html').read_text(encoding='utf-8')
    t = change(t, '<title>Fléchettes PDC — TEST</title>', '<title>Fléchettes — Club de Pornic</title>', f)
    t = change(t, 'content="PDC TEST"', 'content="Fléchettes PDC"', f, 2)
    t = change_re(t, r"<script>\n/\* COPIE DE TEST : tout le stockage local.*?</script>\n", REPRISE, f)
    t = change(t, '<script src="config.js"></script>', f'<script src="config.js"></script>\n<script src="config-enligne.js?v={build}"></script>', f)
    t = change(t, 'icons/test-cible-favicon-48.png', 'icons/favicon-48.png', f)
    t = change(t, 'icons/test-cible-apple-180.png', 'icons/apple-touch-icon.png', f)
    t = change_re(t, r'(?<=<meta name="pdc-build" content=")[^"]+', build, f)
    t = change_re(t, r'(?<=opacity:0\.55;">· )V[\d.]+(?=</span>)', version, f)
    t = change(t, 'Club de Pornic · COPIE DE TEST', 'Club de Pornic', f)
    # QR code et lien à partager
    t = change_re(t, r'(?<=id="qr-path" d=")[^"]+', QR, f)
    t = change(t, 'aria-label="QR code de la version test"', 'aria-label="QR code de l\'application"', f)
    t = change(t, 'pour ouvrir la version test.', 'pour ouvrir l\'application.', f)
    t = change(t, 'github.io/Flechettes-PDC/test/', 'github.io/Flechettes-PDC/', f, 2)
    t = change(t, 'Fléchettes PDC (version test)', 'Fléchettes PDC', f)
    t = change(t, 'du club de Pornic (version test)', 'du club de Pornic', f)
    # Lecture vidéo présentée comme un essai
    t = change(t, '<b>Lecture en direct</b><span>Essayer la caméra', '<b>Lecture en direct</b><span>En essai : la caméra', f)
    # Le numéro ?v= oblige chaque téléphone à prendre les fichiers de la même version que la page
    for x in JS:
        if x != 'peerjs.min.js':
            t = change(t, f'<script src="{x}"></script>', f'<script src="{x}?v={build}"></script>', f)
    for x in CSS:
        t = change(t, f'<link rel="stylesheet" href="{x}">', f'<link rel="stylesheet" href="{x}?v={build}">', f)
    return commentaires(t)


def modules(build):
    out = {}
    for x in JS + CSS:
        t = (TEST / x).read_text(encoding='utf-8')
        if x == 'camera.js':
            t = change(t, '🎥 Vidéo</button>', '🎥 Vidéo (essai)</button>', x)
            # Un record envoyé au club ne s'efface pas depuis l'application : chaque volée lue par la caméra est validée par le joueur,
            # sauf s'il choisit lui-même la validation automatique.
            t = change(t, "return ls(K_AUTO) !== '0';", "return ls(K_AUTO) === '1';", x)
        if x == 'salon.js':
            t = change(t, "'pdctest-notif'", "'notif-pdc'", x)
        if x == 'enligne.js':
            t = change(t, "'peerjs.min.js'", f"'peerjs.min.js?v={build}'", x)
        out[x] = commentaires(t)
    return out


def sw(version, build):
    f = 'test/sw.js'
    t = (TEST / 'sw.js').read_text(encoding='utf-8')
    t = change(t, '/* Service worker — COPIE DE TEST de Fléchettes PDC (ne supprime que ses propres caches « pdc-test-… »)\n   Service worker — Fléchettes PDC\n',
               '/* Service worker — Fléchettes PDC (fabriqué par outils/bascule.py ; laisse les caches du dossier test, « pdc-test-… »)\n', f)
    t = change_re(t, r"(?<=const CACHE_VERSION = ')[^']+", f'pdc-{version}-{build}', f)
    t = change(t, "k.indexOf('pdc-test-') === 0 && k !== CACHE_VERSION", "k.indexOf('pdc-') === 0 && k.indexOf('pdc-test-') !== 0 && k !== CACHE_VERSION", f)
    t = change(t, "'pdctest-notif'", "'notif-pdc'", f)
    t = change(t, 'icons/test-cible-192.png', 'icons/icon-192.png', f, 2)
    t = change(t, "  './config.js',\n", f"  './config.js',\n  './config-enligne.js?v={build}',\n", f)
    for x in JS + CSS:
        t = change(t, f"'./{x}'", f"'./{x}?v={build}'", f)
    # Un fichier demandé avec ?v= doit être celui de cette version ; sans réseau, on accepte celui que l'on a.
    t = change(t, "const cached = await cache.match(req, { ignoreSearch: true });",
               "const cached = await cache.match(req, { ignoreSearch: url.search.indexOf('?v=') !== 0 });", f)
    t = change(t, "      if (req.mode === 'navigate') return cache.match('./index.html');  // hors connexion",
               "      const ancien = await cache.match(req, { ignoreSearch: true });\n      if (ancien) return ancien;\n"
               "      if (req.mode === 'navigate') return cache.match('./index.html');  // hors connexion", f)
    return t


def config_enligne():
    t = (TEST / 'config.js').read_text(encoding='utf-8')
    i = t.find('window.PDC_PHOTO')
    if i < 0 or 'window.PDC_ENLIGNE' not in t[i:]:
        raise Echec('test/config.js : PDC_PHOTO puis PDC_ENLIGNE attendus')
    corps = change(t[i:], 'Les scores de la copie de test restent locaux. ', '', 'test/config.js')
    return ('/* Réglages de la partie en ligne, des salons et des essais de la caméra (fabriqué par outils/bascule.py d\'après test/config.js).\n'
            '   L\'adresse de la base des scores reste dans config.js.\n'
            '   PDC_PHOTO : dossier Drive du club, uniquement pour les essais que le joueur accepte d\'envoyer. */\n' + corps)


def regles():
    """Règles Firebase : celles de la version test, qui doivent contenir celles de l'application principale à l'identique, plus les salons."""
    t = (TEST / 'firebase-rules-salon.json').read_text(encoding='utf-8')
    neuf, vieux = json.loads(t)['rules'], json.loads((RACINE / 'firebase-rules.json').read_text(encoding='utf-8'))['rules']
    for k in vieux:
        if neuf.get(k) != vieux[k]:
            raise Echec(f'règles Firebase : la partie « {k} » diffère entre la racine et test/')
    return t


def guide(nom):
    t = (TEST / nom).read_text(encoding='utf-8')
    t = t.replace(' (copie de test)', '').replace(' (version test)', '').replace('la version test', "l'application")
    if nom == 'GUIDE-SALON.txt':
        t = change_re(t, r'  - Le fichier contient les règles de l\'application officielle.*?republier alors firebase-rules-salon\.json\.\n',
                      '  - firebase-rules.json contient toutes les règles : scores, joueurs, tournois, suivi et salons.\n', nom)
        t = t.replace('firebase-rules-salon.json', 'firebase-rules.json')
    return t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', default='V21.0')
    ap.add_argument('--build', default=datetime.datetime.now().strftime('%Y%m%d-%H%M'))
    a = ap.parse_args()
    if not re.fullmatch(r'V\d+(\.\d+)*', a.version) or not re.fullmatch(r'\d{8}-\d{4}', a.build):
        raise Echec('version attendue comme V21.0, build comme 20270105-1800')
    connus = LAISSES | set(JS) | set(CSS)
    inconnus = [p.name for p in TEST.iterdir() if p.is_file() and p.name not in connus]
    if inconnus:
        raise Echec('fichiers nouveaux dans test/, à ajouter à ce script : ' + ', '.join(sorted(inconnus)))
    out = {'index.html': index(a.version, a.build), 'sw.js': sw(a.version, a.build), 'config-enligne.js': config_enligne(),
           'firebase-rules.json': regles(), 'GUIDE-SALON.txt': guide('GUIDE-SALON.txt'), 'GUIDE-CAMERAS.txt': guide('GUIDE-CAMERAS.txt')}
    out.update(modules(a.build))
    for nom, t in out.items():
        if nom == 'peerjs.min.js':
            continue
        reste = re.sub(r"P='pdctest~'|« pdc-test-… »|indexOf\('pdc-test-'\)|test/config\.js|pdcTest7K2m|pdc_reprise_test|pdc_test_menu3d", '', t)
        m = re.search(r'.{0,60}(copie de test|version test|PDC TEST|pdctest|test-cible|Flechettes-PDC/test).{0,60}', reste, re.I)
        if m:
            raise Echec(f'{nom} : il reste une trace de la version test : « {m[0]} »')
    for nom, t in out.items():
        (RACINE / nom).write_text(t, encoding='utf-8')
    for nom in ICONES:
        (RACINE / 'icons' / nom).write_bytes((TEST / 'icons' / nom).read_bytes())
    print(f'Application principale {a.version} ({a.build}) fabriquée : {len(out)} fichiers et {len(ICONES)} images.')


if __name__ == '__main__':
    try:
        main()
    except Echec as e:
        sys.exit('ARRÊT, rien n\'a été écrit. ' + str(e))
