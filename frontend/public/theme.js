// Applique le thème et la préférence d'animation avant le premier rendu (évite un flash).
try {
  var t = localStorage.getItem('gp-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  if (localStorage.getItem('gp-motion') === 'reduce') document.documentElement.dataset.motion = 'reduce';
} catch (e) {}
