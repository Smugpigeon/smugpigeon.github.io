// Coordinates and bond indices come from the PubChem conformer in site.js.
(() => {
  const canvas = $('.molecule canvas'), button = $('.molecule .rotate');
  const ctx = canvas?.getContext('2d');
  if (!ctx || !button) return;
  const {width, height} = canvas;
  const tau = 2 * Math.PI, camera = 21;
  const elements = {
    1: ['H', .21, [255, 248, 222]],
    6: ['C', .40, [151, 150, 141]],
    7: ['N', .41, [255, 194, 61]],
    8: ['O', .42, [255, 76, 40]]
  };

  // Bake the key light, warm reflected light and specular highlights once per material.
  function sphere(rgb) {
    const tile = document.createElement('canvas');
    const size = tile.width = tile.height = 144;
    const g = tile.getContext('2d'), pixels = g.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const x = (i % size + .5) * 2 / size - 1;
      const y = (Math.floor(i / size) + .5) * 2 / size - 1;
      const rr = x*x + y*y;
      if (rr > 1) continue;
      const z = Math.sqrt(1 - rr);
      const diffuse = .21 + .86 * Math.max(0, .68*z - .45*x - .59*y);
      const gloss = 148 * Math.pow(Math.max(0, .908*z - .249*x - .336*y), 76);
      const rim = Math.pow(1 - z, 2);
      const bounce = Math.max(0, .75*x + .64*y - .52*z);
      const warm = 98*bounce + 60*rim;
      const offset = i * 4;
      pixels.data[offset] = rgb[0]*diffuse + gloss + warm;
      pixels.data[offset+1] = rgb[1]*diffuse + gloss + warm*.67;
      pixels.data[offset+2] = rgb[2]*diffuse + gloss + warm*.44;
      pixels.data[offset+3] = 255 * Math.min(1, (1 - rr) * size / 4);
    }
    g.putImageData(pixels, 0, 0);
    return tile;
  }
  const sprites = {};
  for (const [key, [, , rgb]] of Object.entries(elements)) sprites[key] = sphere(rgb);
  const atoms = caffeine.atoms.map(([element, x, y, z], index) => ({
    id: index + 1, element, initial: [x, y, z], symbol: elements[element][0],
    radius: elements[element][1]
  }));
  const bonds = caffeine.bonds.map(([i, j, order]) => {
    const a = atoms[i - 1], b = atoms[j - 1];
    const distance = Math.hypot(...a.initial.map((v, k) => v - b.initial[k]));
    // Cylinder ends sit just below the sphere surface, including on the far atom.
    const inset = atom => Math.sqrt(atom.radius**2 - (order === 2 ? .11 : .07)**2) / distance;
    return {a, b, order, start: inset(a), end: inset(b)};
  });
  const layers = [...atoms, ...bonds];

  let spin = !reduced.matches, inView = false, frame = 0, last = 0;
  let drag = null, hover = null, pinned = null;
  let vx = 0, vy = 0, phase = 0;

  // Compose camera-space rotations so that a drag always follows the pointer.
  function turn(yaw, pitch, roll = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw), u = Math.cos(pitch), v = Math.sin(pitch);
    const p = Math.cos(roll), q = Math.sin(roll);
    for (const a of atoms) {
      const x = c*a.X + s*a.Z, z = c*a.Z - s*a.X;
      const y = u*a.Y + v*z;
      a.Z = u*z - v*a.Y;
      a.X = p*x - q*y;
      a.Y = q*x + p*y;
    }
  }
  function reset() {
    for (const a of atoms) [a.X, a.Y, a.Z] = a.initial;
    turn(.46, -.40, -.34);
    phase = vx = vy = 0;
  }

  function bond({a, b, order, z, start, end}, scale) {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1) return;
    const nx = -dy / length, ny = dx / length;
    const w = scale * (order === 1 ? .066 : .045) * (camera / (camera - z));
    const light = (nx + ny < 0 ? -1 : 1) * w;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2*w;
    for (let k = 0; k < order; k++) {
      const shift = (k - (order - 1)/2) * .185*scale;
      const x = a.x + shift*nx, y = a.y + shift*ny;
      const g = ctx.createLinearGradient(x - light*nx, y - light*ny, x + light*nx, y + light*ny);
      g.addColorStop(0, '#8e8777');
      g.addColorStop(.24, '#fff9e7');
      g.addColorStop(.63, '#afa999');
      g.addColorStop(1, '#575047');
      ctx.strokeStyle = g;
      ctx.beginPath();
      const t1 = start * (camera - b.Z) / (camera - a.Z + start*(a.Z-b.Z));
      const t2 = end * (camera - a.Z) / (camera - b.Z + end*(b.Z-a.Z));
      ctx.moveTo(x + t1*dx, y + t1*dy);
      ctx.lineTo(x + (1-t2)*dx, y + (1-t2)*dy);
      ctx.stroke();
    }
  }

  function annotate(a) {
    const {x, y, r, symbol, id} = a;
    const side = x > width/2 ? -1 : 1;
    const tx = x + (r + 84)*side;
    const ty = y + (y < height/2 ? 58 : -58);
    const offset = (r + 8) / Math.hypot(tx-x, ty-y);
    ctx.strokeStyle = '#ffce68';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r + 8, 0, tau);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + (tx-x)*offset, y + (ty-y)*offset);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = '#191917';
    ctx.fillRect(tx - 58, ty - 23, 116, 46);
    ctx.fillStyle = '#ffe1a1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 28px ui-monospace, monospace';
    ctx.fillText(symbol + ' · ' + String(id).padStart(2, '0'), tx, ty);
  }

  function draw() {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const a of atoms) {
      const depth = camera / (camera - a.Z);
      a.x = a.X * depth;
      a.y = -a.Y * depth;
      a.r = a.radius * depth;
      a.z = a.Z + a.radius*.55;
      left = Math.min(left, a.x - a.r);
      right = Math.max(right, a.x + a.r);
      top = Math.min(top, a.y - a.r);
      bottom = Math.max(bottom, a.y + a.r);
    }
    // Fit the projected sphere bounds in every orientation, including end-on views.
    const scale = Math.min(94, (width-48)/(right-left), (height-64)/(bottom-top));
    for (const a of atoms) {
      a.x = width/2 + scale*(a.x - (left+right)/2);
      a.y = height/2 + scale*(a.y - (top+bottom)/2);
      a.r *= scale;
    }
    for (const b of bonds) b.z = (b.a.Z + b.b.Z)/2;
    layers.sort((a,b) => a.z - b.z);
    ctx.clearRect(0, 0, width, height);
    for (const item of layers) {
      const {x, y, r, element} = item;
      if (element) ctx.drawImage(sprites[element], x-r, y-r, r*2, r*2);
      else bond(item, scale);
    }
    if (hover || pinned) annotate(hover || pinned);
  }

  function moving() {
    return !drag && !hover && (spin || vx || vy);
  }
  function tick(t) {
    frame = 0;
    const dt = last ? Math.min(.06, (t-last)/1000) : 0;
    if (!vx && !vy && dt && dt < .03) { frame = requestAnimationFrame(tick); return; }
    last = t;
    if (vx || vy) {
      turn(vx*dt, vy*dt);
      const friction = Math.exp(-5*dt);
      vx *= friction;
      vy *= friction;
      if (Math.hypot(vx,vy) < .015) vx = vy = 0;
    } else {
      phase += dt*.31;
      turn(-.23*dt, .072*Math.sin(phase)*dt);
    }
    draw();
    if (moving()) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    button.textContent = spin ? choose('Pause','暂停') : choose('Rotate','旋转');
    if (!inView || document.hidden) return;
    draw();
    if (moving()) frame = requestAnimationFrame(tick);
  }
  function toggle() {
    spin = !spin;
    vx = vy = 0;
    hover = null;
    sync();
  }

  function hit(e) {
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left)*width/box.width, y = (e.clientY - box.top)*height/box.height;
    for (let i = layers.length-1; i >= 0; i--) {
      const a = layers[i];
      if (a.element && Math.hypot(x-a.x, y-a.y) < a.r + 5) return a;
    }
    return null;
  }
  const status = document.createElement('span');
  status.className = 'sr';
  status.setAttribute('role', 'status');
  canvas.after(status);
  function select(a) {
    pinned = a;
    hover = null;
    status.textContent = a ? choose('Atom ', '原子 ') + a.id + ' · ' + a.symbol : '';
  }
  canvas.tabIndex = 0;
  canvas.style.touchAction = 'pan-y pinch-zoom';
  canvas.style.cursor = 'grab';
  canvas.style.userSelect = 'none';
  canvas.setAttribute('aria-label', canvas.getAttribute('aria-label') + choose(
    '. Drag or use arrow keys to rotate. Space toggles rotation. Press Enter to inspect atoms, Escape to clear, Home to reset.',
    '。拖动或按方向键旋转，空格暂停或继续，回车依次查看原子，Esc 清除标注，Home 复位。'
  ));
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, t:e.timeStamp, moved:false};
    vx = vy = 0;
    canvas.style.cursor = 'grabbing';
    sync();
  });
  canvas.addEventListener('pointermove', e => {
    if (!e.isPrimary) return;
    if (!drag) {
      if (e.pointerType === 'touch') return;
      const a = hit(e);
      if (a !== hover) { hover = a; sync(); }
      return;
    }
    if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx,dy) < 4) return;
    if (!drag.moved) select(null);
    const sensitivity = 4 / canvas.clientWidth;
    const dt = Math.max(8, e.timeStamp - drag.t) / 1000;
    turn(dx*sensitivity, -dy*sensitivity);
    const speed = Math.min(sensitivity/dt, 4/(Math.hypot(dx,dy) || 1));
    vx = dx*speed;
    vy = -dy*speed;
    Object.assign(drag, {x:e.clientX, y:e.clientY, t:e.timeStamp, moved:true});
    if (inView && !document.hidden && !frame) {
      frame = requestAnimationFrame(() => { frame = 0; draw(); });
    }
  });
  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && e.type === 'pointerup') {
      const a = hit(e);
      select(a === pinned ? null : a);
    }
    if (e.type !== 'pointerup' || !spin || reduced.matches || e.timeStamp - drag.t > 90) vx = vy = 0;
    drag = null;
    canvas.style.cursor = 'grab';
    sync();
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, release);
  canvas.addEventListener('pointerleave', () => {
    if (hover && !drag) { hover = null; sync(); }
  });
  canvas.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? .4 : .14;
    switch (e.key) {
      case 'ArrowLeft': turn(-step, 0); break;
      case 'ArrowRight': turn(step, 0); break;
      case 'ArrowUp': turn(0, step); break;
      case 'ArrowDown': turn(0, -step); break;
      case 'Home': reset(); select(null); break;
      case 'Escape': select(null); break;
      case 'Enter': select(atoms[(pinned?.id || 0) % atoms.length]); break;
      case ' ': e.preventDefault(); if (!e.repeat) toggle(); return;
      default: return;
    }
    e.preventDefault();
    hover = null;
    vx = vy = 0;
    sync();
  });

  reset();
  draw();
  canvas.closest('.molecule').hidden = button.hidden = false;
  button.addEventListener('click', toggle);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', () => {
    spin = !reduced.matches;
    vx = vy = 0;
    sync();
  });
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  }).observe(canvas);
  sync();
})();
