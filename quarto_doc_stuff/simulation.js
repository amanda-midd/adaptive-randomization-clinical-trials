(() => {
  "use strict";

  const WAVES = 5;
  const scenarios = {
    small: { a: 0.30, b: 0.35 },
    moderate: { a: 0.30, b: 0.40 },
    large: { a: 0.30, b: 0.50 }
  };

  const panelsRoot = document.getElementById("trial-panels");
  if (!panelsRoot) return;

  const evidenceRoot = document.getElementById("wave-evidence");
  const scenarioSelect = document.getElementById("effect-scenario");
  const waveSizeSelect = document.getElementById("wave-size");
  const slider = document.getElementById("trial-time");
  const timeLabel = document.getElementById("trial-time-label");
  const playButton = document.getElementById("trial-play");
  const stepButton = document.getElementById("trial-step");
  const resetButton = document.getElementById("trial-reset");
  const newButton = document.getElementById("trial-new");

  let seed = 5102026;
  let timer = null;
  let trials = {};

  function mulberry32(initialSeed) {
    let state = initialSeed >>> 0;
    return function random() {
      state += 0x6D2B79F5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function standardNormal(random) {
    const u = Math.max(random(), Number.EPSILON);
    const v = Math.max(random(), Number.EPSILON);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function gammaSample(shape, random) {
    if (shape < 1) {
      return gammaSample(shape + 1, random) * Math.pow(random(), 1 / shape);
    }
    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    while (true) {
      let x;
      let v;
      do {
        x = standardNormal(random);
        v = 1 + c * x;
      } while (v <= 0);
      v = v * v * v;
      const u = random();
      if (u < 1 - 0.0331 * Math.pow(x, 4)) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }

  function betaSample(alpha, beta, random) {
    const x = gammaSample(alpha, random);
    const y = gammaSample(beta, random);
    return x / (x + y);
  }

  function probabilityBBest(state, random) {
    let wins = 0;
    const draws = 600;
    for (let i = 0; i < draws; i += 1) {
      const a = betaSample(state.alphaA, state.betaA, random);
      const b = betaSample(state.alphaB, state.betaB, random);
      if (b > a) wins += 1;
    }
    return wins / draws;
  }

  function drawBinomial(n, probability, random) {
    let count = 0;
    for (let i = 0; i < n; i += 1) {
      if (random() < probability) count += 1;
    }
    return count;
  }

  function updatePosterior(state, arm, successes, total) {
    if (arm === "a") {
      state.alphaA += successes;
      state.betaA += total - successes;
    } else {
      state.alphaB += successes;
      state.betaB += total - successes;
    }
  }

  function runTrial(type, probabilities, random, waveSize) {
    const state = { alphaA: 1, betaA: 1, alphaB: 1, betaB: 1 };
    const waves = [];
    const minimumPerArm = Math.max(1, Math.ceil(waveSize * 0.10));

    for (let wave = 0; wave < WAVES; wave += 1) {
      const probabilityBefore = wave === 0 || type === "fixed"
        ? 0.5
        : Math.max(0.10, Math.min(0.90, probabilityBBest(state, random)));

      let assignedB;
      if (type === "fixed" || wave === 0) {
        assignedB = waveSize / 2;
      } else {
        assignedB = drawBinomial(waveSize, probabilityBefore, random);
        assignedB = Math.max(minimumPerArm, Math.min(waveSize - minimumPerArm, assignedB));
      }
      const assignedA = waveSize - assignedB;
      const successA = drawBinomial(assignedA, probabilities.a, random);
      const successB = drawBinomial(assignedB, probabilities.b, random);

      updatePosterior(state, "a", successA, assignedA);
      updatePosterior(state, "b", successB, assignedB);

      const probabilityAfter = probabilityBBest(state, random);
      waves.push({
        wave: wave + 1,
        assignedA,
        assignedB,
        successA,
        successB,
        probabilityBefore,
        probabilityAfter,
        meanA: state.alphaA / (state.alphaA + state.betaA),
        meanB: state.alphaB / (state.alphaB + state.betaB)
      });
    }
    return waves;
  }

  function buildTrials() {
    stop();
    const probabilities = scenarios[scenarioSelect.value];
    const waveSize = Number(waveSizeSelect.value);
    trials = {
      fixed: runTrial("fixed", probabilities, mulberry32(seed + 101), waveSize),
      adaptive: runTrial("adaptive", probabilities, mulberry32(seed + 202), waveSize)
    };
    slider.value = "0";
    render();
  }

  function totals(waves, completed) {
    return waves.slice(0, completed).reduce((summary, wave) => {
      summary.assignedA += wave.assignedA;
      summary.assignedB += wave.assignedB;
      summary.successA += wave.successA;
      summary.successB += wave.successB;
      return summary;
    }, { assignedA: 0, assignedB: 0, successA: 0, successB: 0 });
  }

  function waveBars(waves, completed) {
    return waves.map((wave, index) => {
      const visible = index < completed;
      const waveSize = wave.assignedA + wave.assignedB;
      const aHeight = wave.assignedA / waveSize * 100;
      const bHeight = wave.assignedB / waveSize * 100;
      const label = visible
        ? `Wave ${wave.wave}: ${wave.assignedA} assigned to A and ${wave.assignedB} assigned to B`
        : `Wave ${wave.wave}: not yet enrolled`;
      return `
        <div class="wave-column ${visible ? "is-complete" : "is-pending"}" aria-label="${label}">
          <div class="wave-lock">${visible ? "&#128274;" : ""}</div>
          <div class="wave-bar">
            ${visible ? `<div class="wave-segment bar-b" style="height:${bHeight}%"><span>B ${wave.assignedB}</span></div>` : ""}
            ${visible ? `<div class="wave-segment bar-a" style="height:${aHeight}%"><span>A ${wave.assignedA}</span></div>` : ""}
          </div>
          <div class="wave-label">Wave ${wave.wave}</div>
        </div>`;
    }).join("");
  }

  function panelHtml(title, note, waves, completed) {
    const summary = totals(waves, completed);
    const enrolled = summary.assignedA + summary.assignedB;
    const successes = summary.successA + summary.successB;
    const shareB = enrolled ? summary.assignedB / enrolled : 0.5;
    return `
      <article class="trial-panel wave-panel">
        <div class="panel-title"><h4>${title}</h4><span>${note}</span></div>
        <div class="wave-chart">${waveBars(waves, completed)}</div>
        <div class="metrics">
          <div class="metric"><span>Patients enrolled</span><strong>${enrolled}</strong></div>
          <div class="metric"><span>Assigned to B</span><strong>${enrolled ? Math.round(shareB * 100) + "%" : "—"}</strong></div>
          <div class="metric"><span>Observed successes</span><strong>${successes}</strong></div>
        </div>
      </article>`;
  }

  function evidenceHtml(completed) {
    const probabilities = scenarios[scenarioSelect.value];
    if (completed === 0) {
      return `
        <div class="evidence-step"><span>Before enrollment</span><strong>No outcomes yet</strong></div>
        <div class="evidence-arrow">&#8594;</div>
        <div class="evidence-step emphasis"><span>Wave 1 allocation</span><strong>A 50% &middot; B 50%</strong></div>`;
    }

    const last = trials.adaptive[completed - 1];
    const observedA = Math.round(last.meanA * 100);
    const observedB = Math.round(last.meanB * 100);
    const probabilityBest = Math.round(last.probabilityAfter * 100);

    if (completed === WAVES) {
      return `
        <div class="evidence-step"><span>All outcomes observed</span><strong>Control est. ${observedA}% &middot; Treatment est. ${observedB}%</strong></div>
        <div class="evidence-arrow">&#8594;</div>
        <div class="evidence-step emphasis"><span>Trial complete</span><strong>The new treatment has ${probabilityBest}% posterior probability of being better</strong></div>`;
    }

    const next = trials.adaptive[completed];
    return `
      <div class="evidence-step"><span>After wave ${completed}</span><strong>Control est. ${observedA}% &middot; Treatment est. ${observedB}%</strong></div>
      <div class="evidence-arrow">&#8594;</div>
      <div class="evidence-step"><span>Evidence</span><strong>The new treatment has ${probabilityBest}% probability of being better</strong></div>
      <div class="evidence-arrow">&#8594;</div>
      <div class="evidence-step emphasis"><span>Wave ${completed + 1} allocation</span><strong>A ${next.assignedA} &middot; B ${next.assignedB}</strong></div>
      <div class="truth-note">Simulation truth: control ${Math.round(probabilities.a * 100)}%, treatment ${Math.round(probabilities.b * 100)}%</div>`;
  }

  function render() {
    const completed = Number(slider.value);
    timeLabel.textContent = String(completed);
    evidenceRoot.innerHTML = evidenceHtml(completed);
    panelsRoot.innerHTML = [
      panelHtml("Fixed randomization", `Every wave is ${trials.fixed[0].assignedA} A / ${trials.fixed[0].assignedB} B`, trials.fixed, completed),
      panelHtml("Moderated Thompson sampling", "Only the next wave adapts", trials.adaptive, completed)
    ].join("");
  }

  function stop() {
    if (timer) window.clearInterval(timer);
    timer = null;
    playButton.textContent = "Play";
  }

  function play() {
    if (timer) {
      stop();
      return;
    }
    if (Number(slider.value) >= WAVES) slider.value = "0";
    playButton.textContent = "Pause";
    timer = window.setInterval(() => {
      const next = Number(slider.value) + 1;
      slider.value = String(Math.min(next, WAVES));
      render();
      if (next >= WAVES) stop();
    }, 950);
  }

  playButton.addEventListener("click", play);
  stepButton.addEventListener("click", () => {
    stop();
    slider.value = String(Math.min(Number(slider.value) + 1, WAVES));
    render();
  });
  resetButton.addEventListener("click", () => {
    stop();
    slider.value = "0";
    render();
  });
  newButton.addEventListener("click", () => {
    seed = (seed + 7919) >>> 0;
    buildTrials();
  });
  scenarioSelect.addEventListener("change", buildTrials);
  waveSizeSelect.addEventListener("change", buildTrials);
  slider.addEventListener("input", () => {
    stop();
    render();
  });

  buildTrials();
})();
