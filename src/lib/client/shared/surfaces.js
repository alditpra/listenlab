// A dialog refresh (filter choice, validation or editor step) is not a new opening.
function geometry(layer) {
  const panel = layer.firstElementChild;
  if (panel.hasAttribute('data-drawer')) return 'translateX(100%)';
  if (layer.classList.contains('items-end') && window.matchMedia('(max-width:639px)').matches)
    return 'translateY(100%)';
  if (panel.classList.contains('ll-editor') && window.matchMedia('(max-width:767px)').matches)
    return 'translateY(8%)';
  return 'scale(.97)';
}

function currentFrame(layer) {
  return {
    opacity: getComputedStyle(layer).opacity,
    transform: getComputedStyle(layer.firstElementChild).transform
  };
}

function animateLayer(layer, entering, frame) {
  const offset = geometry(layer);
  const edge = offset.startsWith('translate');
  const duration = entering ? (edge ? 270 : 210) : (edge ? 190 : 150);
  const easing = edge ? 'cubic-bezier(.32,.72,0,1)' : 'cubic-bezier(.23,1,.32,1)';
  const opacity = frame?.opacity ?? (entering ? 0 : 1);
  const fade = layer.animate({ opacity: [opacity, entering ? 1 : 0] }, {
    duration, easing: entering ? 'ease-out' : 'ease-in', fill: 'both'
  });
  const start = frame?.transform ?? (entering ? offset : 'none');
  layer.firstElementChild.animate({ transform: [start, entering ? 'none' : offset] },
    { duration, easing, fill: 'backwards' });
  fade.onfinish = () => {
    if (!entering) layer.remove();
    fade.cancel();
  };
}

export function replaceLayers(root, html, change) {
  const exit = document.getElementById('modal-exit');
  if (!exit || !root.animate || document.hidden || document.documentElement.hasAttribute('data-keyboard') ||
      window.matchMedia('(prefers-reduced-motion:reduce)').matches) {
    exit?.replaceChildren?.();
    root.innerHTML = html;
    return;
  }
  if (!change) {
    root.innerHTML = html;
    return;
  }

  // Keep a closing panel out of the focus trap. Reversals start at the visible frame.
  const previous = exit.firstElementChild;
  const frame = previous && change === 'open' ? currentFrame(previous) : null;
  const shape = previous && geometry(previous);
  exit.replaceChildren();
  if (change === 'close' && root.lastElementChild) {
    const layer = root.lastElementChild;
    const start = currentFrame(layer);
    for (const animation of layer.getAnimations({ subtree:true })) animation.cancel();
    exit.append(layer);
    animateLayer(layer, false, start);
  }
  root.innerHTML = html;
  if (change === 'open' && root.lastElementChild) {
    const next = root.lastElementChild;
    animateLayer(next, true, shape === geometry(next) ? frame : null);
  }
}
