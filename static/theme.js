(function () {
  try {
    var saved = localStorage.getItem('listenlab.theme');
    var dark = saved === 'dark' || (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) {
      document.documentElement.classList.add('dark');
      var meta = document.getElementById('meta-theme-color');
      if (meta) meta.setAttribute('content', '#0A0F1C');
    }
  } catch (e) {}
})();
