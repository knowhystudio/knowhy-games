// Apply the saved appearance before the first paint.
try {
  if (localStorage.getItem('knowhy.games.theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark';
    document.querySelector('meta[name="theme-color"]').content = '#101715';
  }
} catch { /* The page still works when storage is unavailable. */ }
