/* Palm Mile: die Banner-Palmen der Kopfzeile, live bewegt (WebGL2, ohne Bibliothek). 22.12.2026.
   PalmenBanner(canvas, banner, {teile, atlas, himmel, mask, notfall}). Koordinaten = Ausschnitt 2560x592 des Banners
   (Zeilen 330..922). Am Handy derselbe Ausschnitt wie das Handy-Poster: Spalten 590..1970, Zeilen 54..1290. */
(function () {
  'use strict';
  var BW = 2560, BH = 592;
  var LEER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAC0lEQVR4nGNgQAYAAA4AAamRc7EAAAAASUVORK5CYII=', GRUND = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGOcFrSGgYGBiQEMABMEAZjzwYtkAAAAAElFTkSuQmCC';
  var PALMEN = [ // Kronenmitte, Groesse, Stamm, Deckung-Kanal (0 gross, 1 klein/verblasst), Phase
    { x: 1068, y: 394, s: 0.725, stamm: 'stammL', kanal: 1, ph: 1.9 },
    { x: 1490, y: 394, s: 0.725, stamm: 'stammR', kanal: 1, ph: 4.1 },
    { x: 674, y: 323, s: 1, stamm: 'stammL', kanal: 0, ph: 0.0 },
    { x: 1883, y: 320, s: 1, stamm: 'stammR', kanal: 0, ph: 2.9 }
  ];
  var NQ = 9; // Stuetzstellen quer zum Wedel

  var VS = '#version 300 es\nin vec2 p; in vec2 q; out vec2 v;' +
    'uniform vec4 sicht;' +
    'void main(){v=q; vec2 n=(p-sicht.xy)/sicht.zw; gl_Position=vec4(n.x*2.-1.,1.-n.y*2.,0,1);}';
  var FS = '#version 300 es\nprecision highp float; in vec2 v; out vec4 o;' +
    'uniform sampler2D atlas; uniform vec4 rahmen; uniform vec2 groesse, kanal;' +
    'void main(){ if(v.x<rahmen.x||v.y<rahmen.y||v.x>rahmen.z||v.y>rahmen.w) discard;' +
    ' float a=texture(atlas,v/groesse,-0.4).r; o=vec4(a*kanal.x,a*kanal.y,0,0);}';
  var VS2 = '#version 300 es\nin vec2 p; out vec2 uv; void main(){uv=p; gl_Position=vec4(p*2.-1.,0,1);}';
  var FS2 = '#version 300 es\nprecision highp float; in vec2 uv; out vec4 o;' +
    'uniform sampler2D palmen, himmel, schrift; uniform vec4 sicht;' +
    'void main(){' +
    ' vec2 b=sicht.xy+vec2(uv.x,1.-uv.y)*sicht.zw;' +                  // Bannerpunkt
    ' vec2 t=b/vec2(2560.,592.);' +
    ' vec2 th=vec2(t.x,(b.y+276.)/868.);' +
    ' vec3 c=texture(himmel,vec2(th.x,th.y+90./868.*(1.-smoothstep(250.,520.,b.y)))).rgb; vec3 pf=vec3(34.,17.,52.)/255.;' +
    ' vec2 a=texture(palmen,uv).rg;' +
    ' float oben=1.;' +                          // weicher Kronenschnitt wie im Banner
    ' float klein=smoothstep(.04,.96,a.g)*.40*(1.-smoothstep(560.,592.,b.y)*.6);' +
    ' float gross=clamp((a.r-.5)*1.3+.5,0.,1.);' +
    ' c=mix(c,pf,klein*oben); c=mix(c,pf,gross*oben);' +
    ' vec2 m=texture(schrift,t).rg;' +
    ' vec3 hell=min(c*vec3(.96,1.53,1.06)+vec3(62.3,36.5,57.)/255.,1.);' +
    ' c=mix(c,hell,m.r); c=mix(c,pf,m.g);' +
    ' o=vec4(c,1);}';

  function bild(url) {
    return new Promise(function (ok, nein) {
      var i = new Image(); i.onload = function () { ok(i); }; i.onerror = nein; i.src = url;
    });
  }

  function programm(gl, vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var h = gl.createShader(s[0]); gl.shaderSource(h, s[1]); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    });
    gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'q');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function textur(gl, img) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /* Boeenstaerke 0..1: unregelmaessig, wandert von links nach rechts. */
  function wind(t, x) {
    t -= x / 1100;
    var w = 0.50 + 0.27 * Math.sin(t * 0.83) + 0.17 * Math.sin(t * 1.93 + 1.7) + 0.09 * Math.sin(t * 3.11 + 0.4);
    return Math.max(0.06, Math.min(1, w));
  }

  /* Ein Teil eines Baums: Gitter entlang der Mittelrippe. */
  function Glied(teil, palme, nr) {
    var s = teil.spine, n = s.length, i, j;
    this.t = teil; this.n = n;
    var len = [], ang = [], sum = [0];
    for (i = 0; i < n - 1; i++) {
      var dx = s[i + 1][0] - s[i][0], dy = s[i + 1][1] - s[i][1];
      len.push(Math.hypot(dx, dy)); ang.push(Math.atan2(dy, dx)); sum.push(sum[i] + len[i]);
    }
    for (i = 1; i < ang.length; i++) {          // Winkel stetig halten
      while (ang[i] - ang[i - 1] > Math.PI) ang[i] -= 2 * Math.PI;
      while (ang[i] - ang[i - 1] < -Math.PI) ang[i] += 2 * Math.PI;
    }
    this.len = len; this.ang = ang; this.u = sum.map(function (v) { return v / sum[n - 1]; });
    var ex = s[n - 1][0] - s[0][0], ey = s[n - 1][1] - s[0][1], el = Math.hypot(ex, ey);
    this.rx = ex / el; this.ry = ey / el;
    var z = Math.sin(nr * 12.9898 + palme.ph * 78.233) * 43758.5453; z -= Math.floor(z);
    this.f = 0.46 + 0.26 * z;                   // eigene Frequenz (Hz) je Wedel
    this.ph = palme.ph + nr * 2.39996;
    this.rest = new Float32Array(n * NQ * 2);   // Lage in der Textur
    this.fest = new Float32Array(n * NQ * 3);   // Ruhelage und Anteil der Bewegung
    var W = teil.width, tx = teil.tex;
    for (i = 0; i < n; i++) {
      var a = ang[Math.min(i, n - 2)]; if (i > 0 && i < n - 1) a = (ang[i - 1] + ang[i]) / 2;
      var nx = -Math.sin(a), ny = Math.cos(a);
      for (j = 0; j < NQ; j++) {
        var q = (j / (NQ - 1) * 2 - 1) * W;
        var rx0 = s[i][0] + nx * q, ry0 = s[i][1] + ny * q, k = teil.k || 1;
        this.rest[(i * NQ + j) * 2] = (rx0 - teil.off[0]) * k + tx[0];
        this.rest[(i * NQ + j) * 2 + 1] = (ry0 - teil.off[1]) * k + tx[1];
        var e = Math.max(0, Math.min(1, (Math.hypot(rx0, ry0) - 36) / 100));
        this.fest[(i * NQ + j) * 3] = rx0; this.fest[(i * NQ + j) * 3 + 1] = ry0;
        this.fest[(i * NQ + j) * 3 + 2] = e * e * (3 - 2 * e);
      }
    }
    this.pos = new Float32Array(n * NQ * 2);
    this.mx = new Float32Array(n); this.my = new Float32Array(n); this.a = new Float32Array(n);
  }

  Glied.prototype.forme = function (t, p, k, staerke, kx, ky, kipp) {
    var n = this.n, s = this.t.spine, i, j, T = this.t, W = T.width;
    var w = wind(t, p.x) * staerke, art = T.kind;
    var TAU = 6.283185307, f = this.f, ph = this.ph;
    var mx = this.mx, my = this.my, an = this.a;
    var wurzel = T.root;
    var ck = Math.cos(kipp), sk = Math.sin(kipp);
    // Mittelrippe neu aufbauen: Winkel aendert sich entlang des Wedels, Laenge bleibt
    var druck = w * (-0.20 * this.ry - 0.06 * this.rx);       // Wind kommt von links
    var amp = staerke * (0.050 + 0.105 * wind(t, p.x));
    var x = s[0][0], y = s[0][1];
    for (i = 0; i < n; i++) {
      var u = Math.max(0, (this.u[i] - wurzel) / (1 - wurzel));
      var b = 0;
      if (art === 'wedel') {
        var bieg = Math.pow(u, 1.35), gelenk = Math.min(1, u * 4);
        b = gelenk * (0.30 * druck + staerke * 0.018 * Math.sin(TAU * f * 0.6 * t + ph)) +
          bieg * (druck +
            amp * Math.sin(TAU * f * t + ph - 2.3 * u) +
            amp * 0.38 * Math.sin(TAU * f * 2.17 * t + 2 * ph - 4.6 * u));
      }
      an[i] = b;
      mx[i] = x; my[i] = y;
      if (i < n - 1) {
        var w2 = this.ang[i] + b;
        x += Math.cos(w2) * this.len[i]; y += Math.sin(w2) * this.len[i];
      }
    }
    var pos = this.pos, sc = p.s;
    var flatter = staerke * (0.6 + 3.4 * wind(t, p.x));
    for (i = 0; i < n; i++) {
      var u2 = this.u[i];
      var a = this.ang[Math.min(i, n - 2)]; if (i > 0 && i < n - 1) a = (this.ang[i - 1] + this.ang[i]) / 2;
      a += an[i];
      var tx = Math.cos(a), ty = Math.sin(a), nx = -ty, ny = tx;
      // Wedel dreht sich um die eigene Achse: Fiedern klappen leicht zusammen und auf
      var breit = art === 'wedel' ? 1 + staerke * 0.13 * Math.sin(TAU * f * 0.83 * t + ph * 1.7 - 1.6 * u2) * Math.min(1, u2 * 2.5) : 1;
      for (j = 0; j < NQ; j++) {
        var v = j / (NQ - 1) * 2 - 1, q = v * W * breit, av = Math.abs(v);
        var px = mx[i] + nx * q, py = my[i] + ny * q;
        if (art === 'wedel') {                   // Fiederspitzen flattern, Welle laeuft nach aussen
          var fl = flatter * av * (0.35 + u2) * Math.sin(TAU * 2.6 * t - 13 * u2 + ph * 3 + (v > 0 ? 2.1 : 0));
          px += tx * fl + nx * fl * 0.45; py += ty * fl + ny * fl * 0.45;
        }
        if (art === 'wedel') {
          var m = (i * NQ + j) * 3, g = this.fest[m + 2];
          px = this.fest[m] + (px - this.fest[m]) * g; py = this.fest[m + 1] + (py - this.fest[m + 1]) * g;
        }
        var X, Y;
        if (art === 'stamm') {                   // Stamm biegt sich: unten fest, oben am staerksten
          var h = Math.max(0, Math.min(1, (280 - py) / 220)), r = 1 - Math.max(0, Math.min(1, (py - 60) / 100));
          X = p.x + px * sc + kx * h * h - (px * (1 - ck) + py * sk) * sc * r;
          Y = p.y + py * sc + ky * h + (px * sk - py * (1 - ck)) * sc * r;
        } else {                                 // Krone sitzt auf der Stammspitze und neigt sich mit
          X = p.x + (px * ck - py * sk) * sc + kx; Y = p.y + (px * sk + py * ck) * sc + ky;
        }
        var o = (i * NQ + j) * 2; pos[o] = X; pos[o + 1] = Y;
      }
    }
  };

  window.PalmenBanner = function (cv, el, opt) {
    var aus = false;
    function notfall() { if (aus) return; aus = true; el.classList.remove('is-playing'); cv.style.display = 'none'; opt.notfall(); }
    var gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    var api = { fps: function () { return 0; }, bereit: null };
    if (!gl) { notfall(); return api; }

    api.bereit = Promise.all([
      fetch(opt.teile).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
      bild(opt.atlas), bild(opt.himmel), bild(opt.mask)
    ]).then(function (A) {
      var daten = A[0], teile = {};
      daten.teile.forEach(function (t) { teile[t.name] = t; });
      var p1 = programm(gl, VS, FS), p2 = programm(gl, VS2, FS2);
      var tAtlas = textur(gl, A[1]);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      var tHimmel = textur(gl, A[2]), tSchrift = textur(gl, A[3]);

      var baeume = PALMEN.map(function (p, b) {
        var namen = [p.stamm, 'om', 'la', 'ra', 'lb', 'rb', 'lc', 'rc', 'ld', 'rd', 'le', 're', 'kern'];
        return { p: p, glieder: namen.map(function (nm, i) { return new Glied(teile[nm], p, i + b * 13); }) };
      });

      // Dreiecke (fuer alle Glieder gleich aufgebaut)
      var N = baeume[0].glieder[0].n, idx = [];
      for (var i = 0; i < N - 1; i++) for (var j = 0; j < NQ - 1; j++) {
        var a = i * NQ + j; idx.push(a, a + 1, a + NQ, a + 1, a + NQ + 1, a + NQ);
      }
      var ib = gl.createBuffer(), pb = gl.createBuffer(), qb = gl.createBuffer(), qd = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, qd); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);

      var fbo = gl.createFramebuffer(), ft = gl.createTexture(), fw = 0, fh = 0, sicht = [0, 0, BW, BH];

      var handy = matchMedia('(max-width: 760px)');
      function groesse() {
        var b = cv.clientWidth, h = cv.clientHeight;
        if (!b || !h) return false;
        var dpr = Math.min(window.devicePixelRatio || 1, 2), cw, ch;
        // Die Zeichenflaeche hat das Seitenverhaeltnis des bisherigen Videos bzw. Handy-Posters, das CSS schneidet wie gehabt zu
        sicht = handy.matches ? [590, -276, 1380, 1236] : [0, 0, BW, BH];
        var breit = handy.matches ? b : Math.max(b, h * BW / BH);
        cw = Math.round(Math.min(breit * dpr, sicht[2])); ch = Math.round(cw * sicht[3] / sicht[2]);
        if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
        if (fw !== cw || fh !== ch) {
          fw = cw; fh = ch;
          gl.bindTexture(gl.TEXTURE_2D, ft);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ft, 0);
        }
        return true;
      }

      function male(t) {
        if (aus || !groesse()) return;
        var st = 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, fw, fh);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(p1);
        gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);   // Vereinigung, keine Doppelkanten
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tAtlas);
        gl.uniform1i(gl.getUniformLocation(p1, 'atlas'), 0);
        gl.uniform2f(gl.getUniformLocation(p1, 'groesse'), daten.atlas[0], daten.atlas[1]);
        gl.uniform4fv(gl.getUniformLocation(p1, 'sicht'), sicht);
        var uR = gl.getUniformLocation(p1, 'rahmen'), uK = gl.getUniformLocation(p1, 'kanal');
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
        gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
        baeume.forEach(function (B) {
          var p = B.p, w = wind(t, p.x);
          // Stammspitze: folgt der Boee traege und pendelt nach
          var kx = st * p.s * (30 * (wind(t - 0.35, p.x) - 0.5) + 7 * Math.sin(2.45 * t + p.ph));
          var ky = st * p.s * (Math.abs(kx) * 0.08 + 2.2 * Math.sin(3.4 * t + p.ph * 2) * w);
          var kipp = kx / p.s / 650;
          gl.uniform2f(uK, p.kanal ? 0 : 1, p.kanal ? 1 : 0);
          B.glieder.forEach(function (G) {
            G.forme(t, p, 0, st, kx, ky, kipp);
            var T = G.t.tex;
            gl.uniform4f(uR, T[0], T[1], T[0] + T[2], T[1] + T[3]);
            gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, G.pos, gl.STREAM_DRAW);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, G.rest, gl.STREAM_DRAW);
            gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
            gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
          });
        });
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
        gl.useProgram(p2);
        gl.disableVertexAttribArray(1);
        gl.bindBuffer(gl.ARRAY_BUFFER, qd); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        [[ft, 'palmen'], [tHimmel, 'himmel'], [tSchrift, 'schrift']].forEach(function (x, n) {
          gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, x[0]);
          gl.uniform1i(gl.getUniformLocation(p2, x[1]), n);
        });
        gl.uniform4fv(gl.getUniformLocation(p2, 'sicht'), sicht);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      var lauf = 0, start = null, letzt = 0, imBild = true, gezeigt = false, zaehler = 0, seit = 0, rate = 0;
      function zeigen() { if (!gezeigt && !aus && cv.clientWidth) { gezeigt = true; el.classList.add('is-playing'); } }
      function schritt(ms) {
        lauf = requestAnimationFrame(schritt);
        if (ms - letzt < 1000 / 61) return;       // hoechstens 60 Bilder/s, auch an 144-Hz-Schirmen
        letzt = ms; if (start === null) start = ms;
        male((ms - start) / 1000); zeigen();
        zaehler++; if (ms - seit > 1000) { rate = zaehler * 1000 / (ms - seit); zaehler = 0; seit = ms; }
      }
      function schalte() {
        cancelAnimationFrame(lauf); lauf = 0; rate = 0;
        if (!aus && imBild && !document.hidden) lauf = requestAnimationFrame(schritt);
      }
      new IntersectionObserver(function (e) { imBild = e[e.length - 1].isIntersecting; schalte(); }).observe(el);
      document.addEventListener('visibilitychange', schalte);
      cv.addEventListener('webglcontextlost', function () { cancelAnimationFrame(lauf); notfall(); });
      api.fps = function () { return rate; };
      schalte();
      return api;
    }).catch(function (e) { console.warn('Palmen:', e); notfall(); });
    return api;
  };
})();
