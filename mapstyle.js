/*! Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE. */
// Harta cu străzi, de zi și de noapte: date OpenStreetMap prin OpenFreeMap (vectorială, deci clară la orice zoom).
window.mapStyle = (tiles, night) => {
  const pal = night
    ? { bg: '#1f2427', green: '#25332b', water: '#183b4e', house: '#2a3034', path: '#3a4247', svc: '#3d464c', minor: '#4f5a61', main: '#69716f', big: '#8a7546', motor: '#9c6238', rail: '#4a5358', name: '#d6dce0', place: '#ffffff', halo: '#1f2427' }
    : { bg: '#e7e9eb', green: '#d3e4ca', water: '#a6cde5', house: '#dadde0', path: '#f5f5f3', svc: '#fafafa', minor: '#ffffff', main: '#fbe9a8', big: '#f7cc78', motor: '#ee9f60', rail: '#b3b9be', name: '#3a4146', place: '#16191c', halo: '#ffffff' };
  const z = (...a) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a], cls = (...c) => ['match', ['get', 'class'], c, true, false];
  const road = (id, c, color, w, min) => ({ id, type: 'line', source: 'm', 'source-layer': 'transportation', minzoom: min, filter: ['all', cls(...c), ['!=', ['get', 'brunnel'], 'tunnel']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w } });
  const name = ['coalesce', ['get', 'name'], ''], halo = { 'text-halo-color': pal.halo, 'text-halo-width': 1.6 };
  const place = (id, c, size, min, max) => ({ id, type: 'symbol', source: 'm', 'source-layer': 'place', minzoom: min, maxzoom: max, filter: cls(...c), layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': size, 'text-max-width': 8 }, paint: { 'text-color': pal.place, ...halo } });
  return {
    version: 8, glyphs: tiles + '/fonts/{fontstack}/{range}.pbf',
    sources: { m: { type: 'vector', url: tiles + '/planet', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Date: <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': pal.bg } },
      { id: 'green', type: 'fill', source: 'm', 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': pal.green, 'fill-opacity': .8 } },
      { id: 'park', type: 'fill', source: 'm', 'source-layer': 'park', paint: { 'fill-color': pal.green, 'fill-opacity': .6 } },
      { id: 'water', type: 'fill', source: 'm', 'source-layer': 'water', paint: { 'fill-color': pal.water } },
      { id: 'river', type: 'line', source: 'm', 'source-layer': 'waterway', paint: { 'line-color': pal.water, 'line-width': z(10, 1, 18, 8) } },
      { id: 'house', type: 'fill', source: 'm', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': pal.house } },
      road('path', ['path', 'track'], pal.path, z(13, .6, 18, 3), 14),
      road('service', ['service'], pal.svc, z(13, .8, 18, 9), 13),
      road('minor', ['minor'], pal.minor, z(12, .8, 15, 3.5, 18, 16), 11),
      road('main', ['tertiary', 'secondary'], pal.main, z(9, .8, 13, 3, 15, 6, 18, 22), 8),
      road('big', ['primary', 'trunk'], pal.big, z(7, .8, 13, 4, 15, 8, 18, 26), 6),
      road('motorway', ['motorway'], pal.motor, z(5, .8, 13, 5, 15, 10, 18, 30), 4),
      { id: 'rail', type: 'line', source: 'm', 'source-layer': 'transportation', minzoom: 12, filter: cls('rail'), paint: { 'line-color': pal.rail, 'line-width': 1.5, 'line-dasharray': [4, 2] } },
      { id: 'border', type: 'line', source: 'm', 'source-layer': 'boundary', filter: ['==', ['get', 'admin_level'], 2], paint: { 'line-color': pal.minor, 'line-dasharray': [3, 2] } },
      { id: 'street', type: 'symbol', source: 'm', 'source-layer': 'transportation_name', minzoom: 13, layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 17, 15] }, paint: { 'text-color': pal.name, ...halo } },
      place('quarter', ['suburb', 'neighbourhood', 'hamlet'], 13, 12, 16), place('village', ['village', 'town'], 15, 9, 15), place('city', ['city'], 18, 4, 14)
    ]
  };
};
