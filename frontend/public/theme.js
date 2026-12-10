// Applique le thème choisi avant le premier rendu (évite un flash de couleur).
try {
  var t = localStorage.getItem('gp-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}
