# Fierbinte 1.8

**Joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate.**
Codul e public doar ca să poată fi găzduit jocul. Nu este open source: condițiile sunt în [LICENSE](LICENSE).

Site static: nu are nevoie de server, bază de date sau build.

## Cum îl urci
- **GitHub Pages:** fișierele stau în rădăcina repo-ului, iar în Settings, Pages alegi ramura `main`.
- **Vercel:** https://vercel.com/drop primește direct arhiva zip. Pentru proiectul existent, pune fișierele în repo-ul lui.

Trebuie deschis prin https, altfel telefonul nu dă voie la GPS.

## Fișiere
- `config.js`: serverele de mesaje și harta
- `game.js`: distanțe, filtru GPS, trepte, faze
- `net.js`: legătura criptată dintre telefoane și mașina virtuală
- `map.js`: harta care se rotește
- `ios/`: aplicația pentru iPhone, construită de `.github/workflows/ios.yml`
- `app.js`: ecranele și mersul jocului
- `style.css`: aspectul (literă Overpass, licență OFL; iconițe Lucide, licență ISC)
- `mapstyle.js`: culorile hărții, zi și noapte

Adaugă `?demo` la adresă pentru varianta cu GPS simulat.

## De știut
- Serverele de mesaje din `config.js` sunt publice și gratuite, fără garanție. Mesajele sunt criptate cu o cheie făcută din codul camerei, deci nu da codul altcuiva decât jucătorilor.
- Pagina trebuie să rămână deschisă, cu ecranul aprins. Un site nu primește GPS în fundal.
- Locul celui ascuns ajunge criptat și pe telefoanele căutătorilor, ca radarul să meargă și cât el e plecat din joc. Jocul nu îl arată, dar cineva priceput l-ar putea scoate din propriul telefon.

## Aplicația Android
- `fierbinte.apk` stă lângă pagină; pe telefoanele Android apare butonul „Descarcă aplicația Android”.
- Aplicația caută singură site-ul de la adresa din `config.js` (`site`). Dacă îl urci la altă adresă, schimb-o acolo și reconstruiește APK-ul.
- Harta cu străzi vine de la OpenFreeMap (date OpenStreetMap). Dacă nu răspunde, jocul trece singur pe imaginile OpenStreetMap.
