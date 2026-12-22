(function () {
  const host = document.getElementById("regret-static");
  if (!host) return;
  const P = [0.30, 0.60], N = 300, REPS = 500, GAP = P[1] - P[0];

  let seed = 20261026;
  function rand() {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function gamma(a) {
    if (a < 1) return gamma(a + 1) * Math.pow(rand(), 1 / a);
    const d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v;
      do {
        x = Math.sqrt(-2 * Math.log(rand() || 1e-12)) * Math.cos(2 * Math.PI * rand());
        v = 1 + c * x;
      } while (v <= 0);
      v = v * v * v;
      if (Math.log(rand()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
    }
  }
  const beta = (a, b) => { const x = gamma(a), y = gamma(b); return x / (x + y); };

  function trial(mode) {
    const s = [0, 0], n = [0, 0], out = [];
    let regret = 0;
    for (let i = 0; i < N; i++) {
      let arm;
      if (mode === 1) arm = rand() < 0.5 ? 1 : 0;
      else if (mode === 0) {
        const m0 = (s[0] + 1) / (n[0] + 2), m1 = (s[1] + 1) / (n[1] + 2);
        arm = m1 === m0 ? (rand() < 0.5 ? 1 : 0) : (m1 > m0 ? 1 : 0);
      } else arm = beta(1 + s[1], 1 + n[1] - s[1]) > beta(1 + s[0], 1 + n[0] - s[0]) ? 1 : 0;
      n[arm]++;
      s[arm] += rand() < P[arm] ? 1 : 0;
      if (arm === 0) regret += GAP;
      out.push(regret);
    }
    return out;
  }
  const avg = mode => {
    const a = new Array(N).fill(0);
    for (let r = 0; r < REPS; r++) { const t = trial(mode); for (let i = 0; i < N; i++) a[i] += t[i] / REPS; }
    return a;
  };

  const series = [
    { name: "Exploit only (greedy)", color: "#eb6834", dash: "2 4", data: avg(0) },
    { name: "Explore only (fixed 50/50)", color: "#898781", dash: "7 5", data: avg(1) },
    { name: "Thompson sampling", color: "#2a78d6", dash: "", data: avg(2) }
  ];
  const W = 680, H = 340, L = 56, R = 16, T = 16, B = 44;
  const yMax = Math.ceil(Math.max(...series.map(s => s.data[N - 1])) / 10) * 10;
  const x = i => L + (W - L - R) * i / (N - 1);
  const y = v => H - B - (H - T - B) * v / yMax;

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:100%;height:auto;font-family:system-ui,sans-serif">`;
  for (let k = 0; k <= 4; k++) {
    const v = yMax * k / 4;
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".15"/>`;
    svg += `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="currentColor" opacity=".7">${Math.round(v)}</text>`;
  }
  [0, 100, 200, 300].forEach(p => {
    const i = Math.min(p, N) - 1 < 0 ? 0 : Math.min(p, N) - 1;
    svg += `<text x="${x(i)}" y="${H - B + 18}" text-anchor="middle" font-size="12" fill="currentColor" opacity=".7">${p}</text>`;
  });
  svg += `<text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle" font-size="13" fill="currentColor">Patients enrolled</text>`;
  svg += `<text transform="rotate(-90)" x="${-(H - B + T) / 2}" y="16" text-anchor="middle" font-size="13" fill="currentColor">Cumulative regret (lost successes)</text>`;
  series.forEach(s => {
    const pts = s.data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    svg += `<polyline fill="none" stroke="${s.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""} points="${pts}"/>`;
  });

  const lx = L + 14;
  series.forEach((s, k) => {
    const ly = T + 14 + k * 20;
    svg += `<line x1="${lx}" x2="${lx + 26}" y1="${ly}" y2="${ly}" stroke="${s.color}" stroke-width="3" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""}/>`;
    svg += `<text x="${lx + 34}" y="${ly + 4}" font-size="13" fill="currentColor">${s.name}</text>`;
  });
  host.innerHTML = svg + "</svg>";
})();