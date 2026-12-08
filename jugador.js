// jugador.js — pantalla del celular de cada invitado
var sala = { estado: 'lobby' }, jug = {}, mia = {}, pidiendo = {}, cerrado = {};
var id = ld('trivia-id', null), nombre = ld('trivia-nombre', '');
if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); sv('trivia-id', id); }

function entrar(n) {
  nombre = n.trim().slice(0, 20); sv('trivia-nombre', nombre);
  if (nombre) R.child('jugadores/' + id).update({ nombre: nombre });
  render();
}
function posicion() {
  var r = ranking(jug);
  for (var i = 0; i < r.length; i++) if (r[i].id === id) return { pos: i + 1, pts: r[i].puntos, total: r.length };
  return { pos: 0, pts: 0, total: r.length };
}
function responder(i) {
  var s = sala;
  if (s.estado !== 'pregunta' || mia[s.q] !== -1) return;
  var t = ahora() - s.inicio;
  if (t > s.dur * 1000) return;
  mia[s.q] = i;
  R.child('respuestas/' + s.q + '/' + id).set({ op: i, t: t });
  render();
}
function render() {
  var a = $('app'); a.textContent = '';
  if (!nombre) {
    a.appendChild(h('h1', null, '🎉 Trivia en vivo'));
    a.appendChild(h('p', 'mut', '¿Cómo te llamas?'));
    var inp = h('input'); inp.maxLength = 20; inp.placeholder = 'Tu nombre'; a.appendChild(inp);
    a.appendChild(h('p'));
    var b = h('button', null, 'Entrar'); b.onclick = function () { if (inp.value.trim()) entrar(inp.value); };
    a.appendChild(b); return;
  }
  var s = sala, me = posicion();
  if (s.estado === 'lobby') {
    a.appendChild(h('h1', null, '¡Listo, ' + nombre + '!'));
    a.appendChild(h('p', 'mut', 'Esperando que el anfitrión inicie el juego…'));
    a.appendChild(h('div', 'big', '' + me.total)); a.appendChild(h('p', 'mut', 'jugadores conectados'));
  } else if (s.estado === 'pregunta') {
    if (mia[s.q] === undefined && !pidiendo[s.q]) {
      pidiendo[s.q] = 1;
      R.child('respuestas/' + s.q + '/' + id).once('value').then(function (r) { mia[s.q] = r.exists() ? r.val().op : -1; render(); });
    }
    a.appendChild(h('div', 'mut', 'Pregunta ' + (s.q + 1) + ' de ' + s.total));
    var t = h('div', 'timer', ''); t.id = 't'; a.appendChild(t);
    a.appendChild(h('div', 'q', s.texto));
    var g = h('div', 'opts'), vencido = cerrado[s.q];
    (s.opciones || []).forEach(function (o, i) {
      var bt = h('button', 'o' + i, 'ABCD'[i] + ') ' + o);
      bt.disabled = mia[s.q] !== -1 || vencido;
      if (mia[s.q] === i) bt.style.outline = '6px solid #fff';
      bt.onclick = function () { responder(i); }; g.appendChild(bt);
    });
    a.appendChild(g);
    if (mia[s.q] !== undefined && mia[s.q] !== -1) a.appendChild(h('p', 'mut', 'Respuesta enviada. Espera al resto…'));
  } else if (s.estado === 'resultado') {
    var r = mia[s.q], ok = r === s.correcta, ult = (jug[id] && jug[id].ultimo) || 0;
    if (r === undefined) { R.child('respuestas/' + s.q + '/' + id).once('value').then(function (x) { mia[s.q] = x.exists() ? x.val().op : -1; render(); }); return; }
    a.appendChild(h('div', 'big', r === -1 ? '⏰' : ok ? '✅' : '❌'));
    a.appendChild(h('div', 'q', r === -1 ? 'No respondiste' : ok ? '¡Correcto! +' + ult + ' puntos' : 'Incorrecta'));
    a.appendChild(h('p', 'mut', 'La respuesta era: ' + 'ABCD'[s.correcta] + ') ' + (s.opciones || [])[s.correcta]));
    a.appendChild(h('p', null, 'Vas en el puesto ' + me.pos + ' de ' + me.total + ' con ' + me.pts + ' puntos'));
  } else if (s.estado === 'fin') {
    a.appendChild(h('div', 'big', '🏆'));
    a.appendChild(h('div', 'q', 'Quedaste en el puesto ' + me.pos + ' de ' + me.total));
    a.appendChild(h('p', null, me.pts + ' puntos'));
  }
}

if (R) {
  R.child('sala').on('value', function (s) { sala = s.val() || { estado: 'lobby' }; render(); });
  R.child('jugadores').on('value', function (s) { jug = s.val() || {}; render(); });
  if (nombre) R.child('jugadores/' + id).update({ nombre: nombre });
  setInterval(function () {
    if (sala.estado !== 'pregunta' || !sala.inicio) return;
    var r = Math.max(0, sala.dur - (ahora() - sala.inicio) / 1000), t = $('t');
    if (t) t.textContent = Math.ceil(r);
    if (r <= 0 && !cerrado[sala.q]) { cerrado[sala.q] = true; render(); }
  }, 250);
}
