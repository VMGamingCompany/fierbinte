/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Setări care se pot schimba fără să umbli în restul codului.
window.FIERBINTE = {
  // Servere de mesaje (MQTT prin WebSocket). Jocul folosește două deodată: dacă pică unul, merge pe celălalt.
  // Sunt servere publice gratuite, fără garanție. Pentru ceva serios pune aici serverul tău.
  brokers: [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ],
  vector: 'https://tiles.openfreemap.org',  // harta cu străzi
  v: 10, b: 12, nume: '1.7.1',  // aceleași numere și în versiune.json; b e și versionCode la aplicația Android
  site: 'https://vmgamingcompany.github.io/fierbinte/', // adresa site-ului; aplicația o folosește în invitații abia după ce acolo e urcată versiunea nouă
  apk: 'fierbinte.apk', // aplicația Android, pusă lângă pagină
  // rezervă, dacă harta de sus nu răspunde:
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap',
  demo: false   // true = GPS simulat, fără rețea
};
