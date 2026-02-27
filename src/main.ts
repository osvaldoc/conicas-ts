type Coeffs = { A: number; B: number; C: number; D: number; E: number; F: number };

type View = {
  // rango del plano visible
  xmin: number; xmax: number;
  ymin: number; ymax: number;
};

const canvas = document.getElementById("plot") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const W = canvas.width;
const H = canvas.height;

const defaultView: View = { xmin: -10, xmax: 10, ymin: -7, ymax: 7 };
let view: View = { ...defaultView };

const coeffDefaults: Coeffs = { A: 1, B: 0, C: 1, D: 0, E: 0, F: -25 }; // círculo r=5

function f(x: number, y: number, k: Coeffs): number {
  return k.A * x * x + k.B * x * y + k.C * y * y + k.D * x + k.E * y + k.F;
}

// Mapeos plano<->pixel
function xToPx(x: number): number {
  return (x - view.xmin) / (view.xmax - view.xmin) * W;
}
function yToPy(y: number): number {
  return H - (y - view.ymin) / (view.ymax - view.ymin) * H;
}
function pxToX(px: number): number {
  return view.xmin + (px / W) * (view.xmax - view.xmin);
}
function pyToY(py: number): number {
  return view.ymin + ((H - py) / H) * (view.ymax - view.ymin);
}

function clear() {
  ctx.clearRect(0, 0, W, H);
}

function drawAxes() {
  ctx.save();
  ctx.lineWidth = 1;

  // grid suave
  ctx.globalAlpha = 0.12;
  const step = chooseGridStep();
  for (let gx = Math.ceil(view.xmin / step) * step; gx <= view.xmax; gx += step) {
    const px = xToPx(gx);
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, H);
    ctx.stroke();
  }
  for (let gy = Math.ceil(view.ymin / step) * step; gy <= view.ymax; gy += step) {
    const py = yToPy(gy);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(W, py);
    ctx.stroke();
  }

  // ejes
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(xToPx(0), 0);
  ctx.lineTo(xToPx(0), H);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, yToPy(0));
  ctx.lineTo(W, yToPy(0));
  ctx.stroke();

  ctx.restore();
}

function chooseGridStep(): number {
  // heurística para que el grid se vea razonable
  const xrange = view.xmax - view.xmin;
  const targetLines = 10;
  const raw = xrange / targetLines;
  const pow10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const candidates = [1, 2, 5, 10].map(m => m * pow10);
  let best = candidates[0];
  let bestDiff = Math.abs(candidates[0] - raw);
  for (const c of candidates) {
    const d = Math.abs(c - raw);
    if (d < bestDiff) { best = c; bestDiff = d; }
  }
  return best;
}

function drawImplicitCurve(k: Coeffs) {
  const img = ctx.createImageData(W, H);
  const data = img.data;

  // tamaño de un píxel en unidades del plano (para umbral)
  const dx = (view.xmax - view.xmin) / W;
  const dy = (view.ymax - view.ymin) / H;
  // umbral: cuanto más "fino" el pixel, más pequeño el umbral
  const eps = Math.max(dx, dy) * 3.0;

  // Para evitar huecos, usamos una condición basada en cambio de signo con vecinos
  // (una forma simple de "marching squares" light).
  for (let py = 0; py < H; py++) {
    const y = pyToY(py);
    for (let px = 0; px < W; px++) {
      const x = pxToX(px);

      const v = f(x, y, k);

      // chequeo rápido de cercanía a 0
      let hit = Math.abs(v) < eps;

      // o cambio de signo con vecino derecho/abajo
      if (!hit && px + 1 < W) {
        const v2 = f(pxToX(px + 1), y, k);
        if (v === 0 || v2 === 0 || (v < 0) !== (v2 < 0)) hit = true;
      }
      if (!hit && py + 1 < H) {
        const v3 = f(x, pyToY(py + 1), k);
        if (v === 0 || v3 === 0 || (v < 0) !== (v3 < 0)) hit = true;
      }

      if (hit) {
        const i = (py * W + px) * 4;
        // negro sólido
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}

function redraw(k: Coeffs) {
  clear();
  drawAxes();
  drawImplicitCurve(k);
}

function makeControls() {
  const controls = document.getElementById("controls")!;
  const keys: (keyof Coeffs)[] = ["A", "B", "C", "D", "E", "F"];

  for (const key of keys) {
    const wrap = document.createElement("div");
    const label = document.createElement("label");
    label.textContent = key;
    label.htmlFor = `coef-${key}`;

    const input = document.createElement("input");
    input.id = `coef-${key}`;
    input.type = "number";
    input.step = "any";
    input.value = String(coeffDefaults[key]);

    wrap.appendChild(label);
    wrap.appendChild(input);
    controls.appendChild(wrap);
  }
}

function readCoeffs(): Coeffs {
  const get = (k: keyof Coeffs) => {
    const el = document.getElementById(`coef-${k}`) as HTMLInputElement;
    const v = Number(el.value);
    return Number.isFinite(v) ? v : 0;
  };
  return { A: get("A"), B: get("B"), C: get("C"), D: get("D"), E: get("E"), F: get("F") };
}

// Zoom con rueda y pane con drag
let dragging = false;
let last = { x: 0, y: 0 };

canvas.addEventListener("mousedown", (e) => {
  dragging = true;
  last = { x: e.offsetX, y: e.offsetY };
});

window.addEventListener("mouseup", () => dragging = false);

canvas.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  const dxpx = e.offsetX - last.x;
  const dypx = e.offsetY - last.y;
  last = { x: e.offsetX, y: e.offsetY };

  const dx = (view.xmax - view.xmin) * (dxpx / W);
  const dy = (view.ymax - view.ymin) * (dypx / H);

  // mover vista (nota: y invertido)
  view.xmin -= dx; view.xmax -= dx;
  view.ymin += dy; view.ymax += dy;

  redraw(readCoeffs());
});

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const zoomFactor = Math.exp(-e.deltaY * 0.001);

  const mx = pxToX(e.offsetX);
  const my = pyToY(e.offsetY);

  view.xmin = mx + (view.xmin - mx) / zoomFactor;
  view.xmax = mx + (view.xmax - mx) / zoomFactor;
  view.ymin = my + (view.ymin - my) / zoomFactor;
  view.ymax = my + (view.ymax - my) / zoomFactor;

  redraw(readCoeffs());
}, { passive: false });

// Init UI
makeControls();

(document.getElementById("drawBtn") as HTMLButtonElement).addEventListener("click", () => {
  redraw(readCoeffs());
});

(document.getElementById("resetBtn") as HTMLButtonElement).addEventListener("click", () => {
  view = { ...defaultView };
  redraw(readCoeffs());
});

// Primer render
redraw(coeffDefaults);