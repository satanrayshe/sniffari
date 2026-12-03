// Shows the preview at an exact phone size inside a larger window.
const q = new URLSearchParams(location.search);
const f = document.getElementById('f');
if (f instanceof HTMLIFrameElement) {
  f.style.width = `${q.get('w') ?? 390}px`;
  f.style.height = `${q.get('h') ?? 760}px`;
  f.src = `index.html?${q.toString()}`;
}
