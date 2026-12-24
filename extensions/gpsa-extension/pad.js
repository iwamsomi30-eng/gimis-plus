// pad.js - eneo la kusaini kwa kidole; linatumiwa na daily.js na review.js.
window.__gpsaPad = (canvas, changed) => {
  const pen = canvas.getContext('2d');
  let data = '', last = null, length = 0;
  const point = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
  const set = (d) => {
    data = d || ''; length = 0; pen.clearRect(0, 0, canvas.width, canvas.height);
    if (data) { const i = new Image(); i.onload = () => { if (data === d) pen.drawImage(i, 0, 0); }; i.src = data; }
  };
  canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); last = point(e); };
  canvas.onpointermove = (e) => {
    if (!last) return;
    const p = point(e); pen.lineWidth = 3; pen.lineCap = 'round'; pen.strokeStyle = '#10205c';
    pen.beginPath(); pen.moveTo(...last); pen.lineTo(...p); pen.stroke();
    length += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p;
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (!last) return;
    last = null;
    if (data || length > 40) { data = canvas.toDataURL('image/png'); if (changed) changed(); }   // a single dot is not a signature
  };
  return { get: () => data, set };
};
