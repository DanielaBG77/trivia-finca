// anfitrion.js — tu pantalla: controla el juego, cuenta los puntos y muestra los resultados
var sala = { estado: 'lobby' }, jug = {}, nResp = 0, refResp = null, cerrando = -1, URLJ = new URL('./', location.href).href;

function mostrarPregunta(i) {
  var P = PREGUNTAS[i];
  R.child('sala').set({ estado: 'pregunta', q: i, texto: P.t, opciones: P.o, dur: DURACION, total: PREGUNTAS.length,
    inicio: firebase.database.ServerValue.TIMESTAMP });
}
function cerrar() {
  var s = sala;
  if (s.estado !== 'pregunta' || cerrando === s.q) return;
  cerrando = s.q;
  var P = PREGUNTAS[s.q];
  Promise.all([R.child('respuestas/' + s.q).once('value'), R.child('jugadores').once('value')]).then(function (r) {
    var resp = r[0].val() || {}, js = r[1].val() || {}, up = {}, conteo = [0, 0, 0, 0], dur = s.dur * 1000, id;
    for (id in resp) {
      var o = resp[id];
      if (typeof o.op !== 'number' || o.op < 0 || o.op > 3 || typeof o.t !== 'number' || !js[id]) continue;
      conteo[o.op]++;
      if (o.op === P.c) {
        var pts = Math.round(1000 * (1 - Math.min(Math.max(o.t, 0), dur) / dur / 2));
        up['jugadores/' + id + '/puntos'] = (js[id].puntos || 0) + pts;
        up['jugadores/' + id + '/ultimo'] = pts;
      }
    }
    for (id in js) if (up['jugadores/' + id + '/ultimo'] === undefined) up['jugadores/' + id + '/ultimo'] = 0;
    up['sala/estado'] = 'resultado'; up['sala/correcta'] = P.c; up['sala/conteo'] = conteo;
    return R.update(up);
  });
}
function siguiente() {
  if (sala.q + 1 < PREGUNTAS.length) mostrarPregunta(sala.q + 1);
  else R.child('sala').update({ estado: 'fin' });
}
function topLista(n) {
  var box = h('div', 'rank'); ranking(jug).slice(0, n).forEach(function (x, i) { box.appendChild(filaRank(i + 1, x.nombre, x.puntos)); });
  return box;
}
function boton(txt, fn) { var b = h('button', null, txt); b.onclick = fn; return b; }

function render() {
  var a = $('app'), s = sala, n = Object.keys(jug).length; a.textContent = '';
  if (s.estado === 'lobby') {
    a.appendChild(h('h1', null, '🎉 Trivia en vivo'));
    a.appendChild(h('p', 'mut', 'Que todos abran esta dirección en su celular:'));
    a.appendChild(h('p', 'addr', URLJ));
    a.appendChild(h('div', 'big', '' + n)); a.appendChild(h('p', 'mut', 'jugadores conectados'));
    var b = boton('▶ Iniciar juego', function () { mostrarPregunta(0); }); b.disabled = n === 0; a.appendChild(b);
  } else if (s.estado === 'pregunta') {
    a.appendChild(h('div', 'mut', 'Pregunta ' + (s.q + 1) + ' de ' + s.total));
    var t = h('div', 'timer', ''); t.id = 't'; a.appendChild(t);
    a.appendChild(h('div', 'q', s.texto));
    var g = h('div', 'opts'); s.opciones.forEach(function (o, i) { g.appendChild(h('div', 'o' + i, 'ABCD'[i] + ') ' + o)); });
    a.appendChild(g);
    var c = h('p', 'mut', ''); c.id = 'rc'; a.appendChild(c); contarResp();
    a.appendChild(boton('Terminar ya', cerrar));
  } else if (s.estado === 'resultado') {
    a.appendChild(h('div', 'q', s.texto));
    var g2 = h('div', 'opts'); s.opciones.forEach(function (o, i) {
      g2.appendChild(h('div', 'o' + i + (i === s.correcta ? ' bien' : ' mal'), 'ABCD'[i] + ') ' + o + '  —  ' + ((s.conteo || [])[i] || 0)));
    });
    a.appendChild(g2);
    a.appendChild(h('p', 'mut', 'Los 5 primeros'));
    a.appendChild(topLista(5));
    a.appendChild(boton(s.q + 1 < s.total ? 'Siguiente pregunta ▶' : '🏆 Ver ganadores', siguiente));
  } else if (s.estado === 'fin') {
    a.appendChild(h('div', 'big', '🏆 Ganadores'));
    a.appendChild(topLista(10));
    var nb = boton('Nueva partida', function () {
      if (nb.dataset.s !== '1') { nb.dataset.s = '1'; nb.textContent = 'Toca otra vez para confirmar'; setTimeout(function () { nb.dataset.s = ''; nb.textContent = 'Nueva partida'; }, 4000); return; }
      cerrando = -1; R.remove();
    });
    a.appendChild(nb);
  }
}
function contarResp() {
  var c = $('rc'); if (c) c.textContent = 'Respondieron: ' + nResp + ' de ' + Object.keys(jug).length;
}

if (R) {
  R.child('sala').on('value', function (s) {
    var antes = sala.q; sala = s.val() || { estado: 'lobby' };
    if (sala.estado === 'pregunta' && sala.q !== antes || sala.estado === 'pregunta' && !refResp) {
      if (refResp) refResp.off();
      nResp = 0; refResp = R.child('respuestas/' + sala.q);
      refResp.on('value', function (r) {
        nResp = r.numChildren(); contarResp();
        if (sala.estado === 'pregunta' && nResp > 0 && nResp >= Object.keys(jug).length) cerrar();
      });
    }
    render();
  });
  R.child('jugadores').on('value', function (s) { jug = s.val() || {}; render(); });
  setInterval(function () {
    if (sala.estado !== 'pregunta' || !sala.inicio) return;
    var r = Math.max(0, sala.dur - (ahora() - sala.inicio) / 1000), t = $('t');
    if (t) t.textContent = Math.ceil(r);
    if (r <= 0) cerrar();
  }, 250);
}
