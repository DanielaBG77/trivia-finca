// comun.js — conexión con Firebase y utilidades (lo usan el anfitrión y los jugadores)
function $(id) { return document.getElementById(id); }
function h(tag, cls, txt) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt !== undefined && txt !== null) e.textContent = txt;
  return e;
}
function ld(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function sv(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

var R = null, offset = 0;
if (typeof firebase === 'undefined' || !FIREBASE_CONFIG.apiKey || FIREBASE_CONFIG.apiKey.indexOf('PEGA') === 0) {
  document.addEventListener('DOMContentLoaded', function () {
    $('app').textContent = 'Falta conectar Firebase: completa el archivo firebase-config.js (mira el LEEME.txt).';
  });
} else {
  firebase.initializeApp(FIREBASE_CONFIG);
  R = firebase.database().ref('trivia');
  firebase.database().ref('.info/serverTimeOffset').on('value', function (s) { offset = s.val() || 0; });
}
function ahora() { return Date.now() + offset; }
function ranking(jug) {
  return Object.keys(jug || {}).map(function (id) { return { id: id, nombre: jug[id].nombre || '?', puntos: jug[id].puntos || 0 }; })
    .sort(function (a, b) { return b.puntos - a.puntos; });
}
function filaRank(pos, nombre, puntos) {
  var d = h('div'); d.appendChild(h('span', null, pos + '. ' + nombre)); d.appendChild(h('span', null, puntos + ' pts')); return d;
}
