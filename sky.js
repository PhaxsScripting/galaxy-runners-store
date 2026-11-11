(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function sky() {
    var canvas = $('sky');
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stars = [];
    var snow = [];
    var w = 0;
    var h = 0;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var tints = ['#ffffff', '#cfe9ff', '#e3d8ff', '#fff1c2'];
    function size() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      var count = Math.round(Math.min(260, w * h / 5200));
      stars = [];
      for (var i = 0; i < count; i++) stars.push({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.4 + 0.3, p: Math.random() * 6.28, s: 0.6 + Math.random() * 1.6, c: tints[i % tints.length] });
      var flakes = Math.round(Math.min(70, w / 18));
      snow = [];
      for (var j = 0; j < flakes; j++) snow.push({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2.2 + 0.8, v: 0.3 + Math.random() * 0.8, d: Math.random() * 6.28 });
    }
    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      var time = (t || 0) / 1000;
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        ctx.globalAlpha = still ? 0.8 : 0.35 + 0.65 * Math.abs(Math.sin(s.p + time * s.s * 0.6));
        ctx.fillStyle = s.c;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#ffffff';
      for (var j = 0; j < snow.length; j++) {
        var f = snow[j];
        if (!still) {
          f.y += f.v;
          f.x += Math.sin(time * 0.8 + f.d) * 0.35;
          if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!still) window.requestAnimationFrame(draw);
    }
    size();
    window.addEventListener('resize', function () { size(); if (still) draw(0); });
    if (still) draw(0);
    else window.requestAnimationFrame(draw);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sky);
  else sky();
})();
