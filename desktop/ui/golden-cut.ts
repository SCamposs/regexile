// Coordinates and timing from the approved 1.10 s Golden Cut. The paths
// and letter spacing come from the very same SVG used by the title bar.
export const duration = 1100;

export function goldenCut(g: CanvasRenderingContext2D, svg: string) {
  const mark = new DOMParser().parseFromString(svg, "image/svg+xml");
  const paths = Array.from(mark.querySelectorAll("path"));
  if (paths.length !== 13) throw new Error("Unexpected lockup");
  const parts = paths.map((path) => new Path2D(path.getAttribute("d")!));
  const positions = paths.slice(6).map((path) => {
    const x = path.getAttribute("transform")?.match(/^translate\(([\d.]+) 0\)$/)?.[1];
    if (!x) throw new Error("Unexpected lettering");
    return Number(x);
  });

  const gold = "#C9A85E",
    ivory = "#E7E2D8",
    pi = Math.PI;
  const clamp = (x: number) => Math.min(1, Math.max(0, x)),
    p = (x: number, a: number, b: number) => clamp((x - a) / (b - a)),
    smooth = (x: number) => x * x * (3 - 2 * x),
    out = (x: number) => 1 - (1 - x) ** 3,
    mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const slash = new Path2D("M273 865 816 360 801 516 344 948H273Z"),
    right = new Path2D("M816 360 976 540 775 742 697 663 825 542 801 516Z");

  function group(x: number, y: number, s: number, a: number, draw: () => void, rot = 0, sy = s) {
    if (a <= 0 || !s || !sy) return;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(s, sy);
    g.globalAlpha *= clamp(a);
    draw();
    g.restore();
  }
  function fill(d: Path2D, col: string | CanvasGradient) {
    g.fillStyle = col;
    g.fill(d, "evenodd");
  }
  function line(x: number, y: number, X: number, Y: number, w: number, col: string | CanvasGradient) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(X, Y);
    g.lineWidth = w;
    g.strokeStyle = col;
    g.stroke();
  }
  function glow(x: number, y: number, r: number, col: string, opacity: number, stretch = 1, rot = 0) {
    group(
      x,
      y,
      1,
      opacity,
      () => {
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
        gr.addColorStop(0, col);
        gr.addColorStop(0.32, col + "64");
        gr.addColorStop(1, col + "00");
        g.fillStyle = gr;
        g.fillRect(-r, -r, r * 2, r * 2);
      },
      rot,
      stretch,
    );
  }
  function spark(x: number, y: number, r: number, a: number, rot = 0) {
    group(
      x,
      y,
      r,
      a,
      () => {
        glow(0, 0, 1.3, "#ffb13f", 0.52);
        glow(0, 0, 2.6, "#ffd98a", 0.76, 0.08);
        fill(new Path2D("M-1 0Q-.03 -.018 0 -.48Q.03 -.018 1 0Q.03 .018 0 .48Q-.03 .018 -1 0"), "#ffefbe");
      },
      rot,
    );
  }
  function paint(i: number) {
    return i === 0 || i === 1 || i === 5 ? gold : ivory;
  }
  function symbol(x: number, y: number, size: number, fn: () => void) {
    group(x, y, size * 0.105, 1, () => {
      g.translate(-512, -512);
      fn();
    });
  }
  function letters(fn: (path: Path2D, index: number) => void) {
    group(-116.73, -26, 0.57, 1, () => {
      positions.forEach((x, j) => group(x, 0, 1, 1, () => fn(parts[6 + j], j)));
    });
  }
  function logo() {
    symbol(-165.97, -0.24, 1, () => {
      for (let i = 0; i < 6; i++) fill(parts[i], paint(i));
    });
    letters((d) => fill(d, ivory));
  }
  function sweep(d: Path2D, x: number, w: number, a: number) {
    if (a <= 0) return;
    const c = g.createLinearGradient(x - w, 0, x + w, -w * 0.55);
    c.addColorStop(0, "#fff1b000");
    c.addColorStop(0.42, "#fff0b77a");
    c.addColorStop(0.54, "#fff6d3");
    c.addColorStop(1, "#ffedb200");
    group(0, 0, 1, a, () => fill(d, c));
  }
  function cut(t: number) {
    const spread = smooth(p(t, 490, 887)),
      shine = p(t, 520, 1010);
    const x = -165.97 * spread,
      S = mix(1.32, 1, spread);
    const open = out(p(t, 110, 350)),
      cut = p(t, 46, 322),
      flash = Math.sin(pi * cut);
    const cx = 299 + 523 * cut,
      cy = 907 - 487 * cut;
    glow(x, 0, 151, "#d89231", 0.105 * Math.sin(pi * p(t, 0, 860)));
    symbol(x, -0.24, S, () => {
      const blade = out(p(t, 158, 356)),
        b = out(p(t, 92, 399));
      for (const [d, dir] of [
        [parts[0], -1],
        [right, 1],
      ] as const) {
        if (dir === 1 && b >= 1) continue;
        group(dir * 335 * (1 - b), 0, 1, open, () => {
          fill(d, gold);
          sweep(d, -140 + 1460 * shine, 182, 1 - shine);
        });
      }
      for (const [i, dx, dy, start] of [
        [2, -110, -150, 219],
        [3, 114, 130, 260],
        [4, -45, 99, 292],
        [1, -82, -142, 278],
      ]) {
        const k = out(p(t, start, start + 230));
        group(dx * (1 - k), dy * (1 - k), 1, k, () => {
          fill(parts[i], paint(i));
          sweep(parts[i], -140 + 1460 * shine, 182, (i === 1 ? 0.86 : 0.23) * (1 - shine));
        });
      }
      group(0, 0, 1, blade, () => {
        if (b < 1) {
          g.beginPath();
          g.moveTo(0, 1100);
          g.lineTo(0, 580);
          g.lineTo(cx - 210, cy - 410);
          g.lineTo(cx + 430, cy + 190);
          g.lineTo(700, 1200);
          g.closePath();
          g.clip();
        }
        const piece = b >= 1 ? parts[5] : slash;
        fill(piece, gold);
        sweep(piece, -140 + 1460 * shine, 182, 1 - shine);
      });
      group(0, 0, 1, flash, () => {
        const ray = g.createLinearGradient(cx - 800, cy + 740, cx, cy);
        ray.addColorStop(0, "#e29d2300");
        ray.addColorStop(1, "#ffeab2");
        line(cx - 800, cy + 744, cx, cy, 10, ray);
        line(cx - 466, cy + 452, cx + 26, cy - 6, 2, ray);
      });
      spark(cx, cy, 245, p(t, 0, 62) * (1 - smooth(p(t, 253, 421))), -0.75);
    });
    if (t > 490) {
      group(0, 0, 1, 1, () => {
        const shift = (1 - spread) * 182;
        g.translate(shift, 0);
        const edge = x + 52 * S - shift;
        g.beginPath();
        g.rect(edge - 7, -61, 430, 122);
        g.clip();
        const reveal = -140 + 419 * smooth(p(t, 530, 969));
        g.beginPath();
        g.moveTo(-240, -61);
        g.lineTo(reveal + 65, -61);
        g.lineTo(reveal - 65, 61);
        g.lineTo(-240, 61);
        g.closePath();
        g.clip();
        letters((d, j) =>
          group(0, 0, 1, p(t, 529 + j * 40, 668 + j * 40), () => {
            fill(d, ivory);
            sweep(d, shine * 1060 - positions[j] - 340, 96, 0.47);
          }),
        );
      });
    }
    if (t > 900) {
      const f = p(t, 900, 1100);
      glow(186, 0, 65, "#ffe9a9", 0.05 * Math.sin(pi * f));
    }
  }
  return (time: number) => (time >= duration ? logo() : cut(time));
}
