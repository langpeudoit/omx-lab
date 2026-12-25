/* inertia · 뻗은 팔은 왜 느리게 돌까 — 자세에 따라 바뀌는 관성 M(q): I = Σm·r² + I모터, t = √(2θ·I/τ)
 *
 * joint1을 토크 모터로 바꿔 일정 토크로 0 → 45° 돌리고, 45°를 지나는 순간(두 스텝 사이 보간)을 잽니다.
 * 나머지 관절은 원래 위치 제어로 자세 유지. 관절 마찰·joint1 damping 끔(자유 실험에서 켤 수 있음). 45°를 지나면 PD 브레이크.
 * 토크·각도는 실제 XL430으로 가능한 범위: 끝 속도 2θ/t 가 토크-속도 직선 ω0·(1 − τ/1.5), ω0 = 61 rpm 아래.
 *   (예전 0.5 N·m·90° 는 끝 속도 8.7 / 13.4 rad/s 로 무부하 속도 6.39 rad/s 를 넘어 실현 불가 → 2026-12-24 변경)
 * 자세: 뻗음 joint2 +80.2°, joint3 −80.2° / 접음 joint3 +60°, joint4 −60° (더 접으면 link3이 베이스에 닿음).
 * 확인한 값 (MuJoCo, 파이썬 4.2.0으로 먼저 확인): I 뻗음 0.02061 / 접음 0.00873 (armature 0.005 포함, 링크 자체 관성 약 2%).
 *   0.15 N·m, 45°: 0.465 / 0.302 s (끝 속도 3.4 / 5.2 rad/s, 한계 5.75).
 *   0.35 s 필요 토크: 뻗음 0.264, 접음 0.112 (×1.1 끝 속도 4.7 rad/s, 한계 5.2 / 5.9).
 *   마찰·damping 켬(뻗음 0.15 N·m): 마찰만 0.80 s, damping만 1.15 s, 둘 다 약 3.3 s.
 */
(() => {
  "use strict";
  const { $, Q, A, B, deg, rad, logTable, pill } = OmxLab;
  const POSE = {
    ext: { name: "뻗은 자세", q: { [Q.j2]: 1.4, [Q.j3]: -1.4 } },
    fold: { name: "접은 자세", q: { [Q.j3]: rad(60), [Q.j4]: rad(-60) } },
  };
  const TH = Math.PI / 4, TAU0 = 0.15, TGT = 0.35, W0 = 61 * 2 * Math.PI / 60, TS = 1.5, TOL = 0.05, KH = 5, KDH = 0.4;
  const BTN = ["btn-run", "btn-run-ext", "btn-run-fold", "btn-chk-ext", "btn-chk-fold"];
  OmxLab.shell("inertia");
  const box = OmxLab.store("omx-lab-inertia"), state = box.get(), save = () => box.set(state);
  state.predT = state.predT || {}; state.okT = state.okT || {}; state.predTau = state.predTau || {}; state.okTau = state.okTau || {};
  const truth = { arm: 0.005, rows: [], ext: null, fold: null };
  const logs = [], logs5 = [];   // 3단계(시간 재기·자유 실험) / 5단계(필요한 토크)
  let lab = null, pick = -1, view = "ext", lastT = null, curM = null;
  const tOf = (I, tau) => Math.sqrt(2 * TH * I / tau);       // 45° 도는 시간
  const tauOf = (I, T) => 2 * TH * I / (T * T);               // T초에 45° 도는 토크
  const wLim = (tau) => W0 * (1 - tau / TS);                  // 이 토크를 내면서 낼 수 있는 최고 속도 (토크-속도 직선)
  const rpm = (w) => w * 60 / (2 * Math.PI);
  const okPred = (k) => isFinite(state.predT[k]) && state.predT[k] > 0;

  const plot = OmxLab.Plot($("plot"), { T: 1, yRange: [0, 60], digits: 0,
    series: [{ name: "45°", color: "--muted", width: 1 }, { name: "내 예측", color: "--muted", dash: true }, { name: "실제 joint1", color: "--accent" }] });
  plot.legend($("plot-legend"));
  const tauEl = $("sl-tau"); const tu = () => { $("v-tau").textContent = (+tauEl.value).toFixed(2) + " N·m"; }; tauEl.addEventListener("input", tu); tu();

  // ---- 정답 값: 두 자세에서 MuJoCo로 계산 ----
  function computeTruth() {
    const { mj, model, data } = lab;
    truth.arm = model.dof_armature[Q.j1];
    const parts = [["회전부", [B.link1], "link1"], ["위팔", [B.link2], "link2"], ["아래팔", [B.link3], "link3"], ["손목", [B.link4], "link4"],
      ["그리퍼", [B.link5], "link5"], ["손가락 2개", [B.link6, B.link7], "link6+7"]];
    truth.rows = parts.map(([name, ids, link]) => ({ name, ids, link, m: ids.reduce((s, b) => s + model.body_mass[b], 0), r: {} }));
    for (const k of Object.keys(POSE)) {
      mj.mj_resetData(model, data);
      for (const [i, v] of Object.entries(POSE[k].q)) data.qpos[+i] = v;
      mj.mj_forward(model, data);
      const ax = [data.xpos[B.link1 * 3], data.xpos[B.link1 * 3 + 1]], xi = data.xipos, bm = model.body_mass;
      let sum = 0;
      for (const row of truth.rows) {
        const c = [0, 1].map((k2) => row.ids.reduce((s, b) => s + bm[b] * xi[b * 3 + k2], 0) / row.m);
        row.r[k] = Math.hypot(c[0] - ax[0], c[1] - ax[1]);
        sum += row.m * row.r[k] ** 2;
      }
      const M = lab.fullM()[0];
      truth[k] = { sum, I: sum + truth.arm, M };
    }
    lab.resetPose(POSE.ext.q);
  }

  function fillTables() {
    $("linktbl").innerHTML = truth.rows.map((r, i) =>
      `<tr class="pick" data-i="${i}" tabindex="0" aria-pressed="false" title="${r.link}"><td>${r.name}</td><td class="n">${r.m.toFixed(4)}</td><td class="n">${r.r.ext.toFixed(4)}</td><td class="n">${r.r.fold.toFixed(4)}</td></tr>`).join("");
    $("given2").innerHTML = `모터 관성 I모터 = ${truth.arm.toFixed(3)} kg·m² (ROBOTIS MuJoCo 모델의 joint1 armature)<br>토크 τ = ${TAU0} N·m, θ = 45° = π/4 rad`;
    const line = (k) => {
      const t = truth[k];
      return `<b>${POSE[k].name}</b><br>` + truth.rows.map((r) => `${r.m.toFixed(4)} × ${r.r[k].toFixed(4)}² = ${(r.m * r.r[k] ** 2).toFixed(6)}`).join("<br>") +
        `<br>Σ m·r² = ${t.sum.toFixed(5)}, + I모터 ${truth.arm.toFixed(3)} → I = ${t.I.toFixed(5)} kg·m²` +
        `<br>t = √(2 × 0.785 × ${t.I.toFixed(5)} ÷ ${TAU0}) = <b>${tOf(t.I, TAU0).toFixed(3)} s</b>`;
    };
    $("sol").innerHTML = line("ext") + "<br><br>" + line("fold") +
      `<br><br><span style="color:var(--muted)">채점 기준은 링크 자체 관성까지 넣은 MuJoCo M(q) 값입니다: 뻗음 ${truth.ext.M.toFixed(5)} → ${tOf(truth.ext.M, TAU0).toFixed(3)} s, 접음 ${truth.fold.M.toFixed(5)} → ${tOf(truth.fold.M, TAU0).toFixed(3)} s. 위 손계산과 1~2% 차이라 둘 다 맞음으로 판정됩니다.</span>`;
    $("sumtbl").innerHTML = Object.keys(POSE).map((k) => {
      const t = truth[k];
      return `<tr><td>${k === "ext" ? "뻗음" : "접음"}</td><td class="n">${t.sum.toFixed(5)}</td><td class="n">${t.I.toFixed(5)}</td><td class="n">${(truth.arm / t.M * 100).toFixed(0)}%</td></tr>`;
    }).join("");
    $("m-note").textContent = `뻗음 ${truth.ext.M.toFixed(5)}, 접음 ${truth.fold.M.toFixed(5)}`;
    $("ratio-text").innerHTML = `팔만(Σm·r²) 보면 뻗은 자세가 접은 자세의 <b>${(truth.ext.sum / truth.fold.sum).toFixed(1)}배</b>입니다. ` +
      `그런데 ${TAU0} N·m로 45° 도는 시간은 <b>${(tOf(truth.ext.M, TAU0) / tOf(truth.fold.M, TAU0)).toFixed(2)}배</b>만 차이 납니다. 왜일까요?`;
    $("fric-val").textContent = lab.model.dof_frictionloss[Q.j1].toFixed(1);
    $("damp-val").textContent = lab.model.dof_damping[Q.j1].toFixed(1);
  }

  // ---- 2단계: 3D로 자세 보기, 표 행 선택 → 부위 표시 ----
  function showView(k) {
    view = k; curM = truth[k] ? truth[k].M : null;
    $("btn-view-ext").classList.toggle("ghost", k !== "ext"); $("btn-view-fold").classList.toggle("ghost", k !== "fold");
    if (lab && lab.mode !== "run") lab.showPose(POSE[k].q, POSE[k].name + " 보기");
  }
  function setPick(i) {
    pick = (i === pick) ? -1 : i;
    document.querySelectorAll("#linktbl tr.pick").forEach((tr) => {
      const on = +tr.dataset.i === pick; tr.classList.toggle("sel", on); tr.setAttribute("aria-pressed", on);
    });
    lab.showLever(pick >= 0 ? truth.rows[pick].ids : null, B.link1);
    showView(view);
  }

  // ---- 실행: o = { pose, tau, fric, damp, speed, pred } → { t90 | null } ----
  const run = (o) => new Promise((resolve) => {
    curM = truth[o.pose].M;
    const P = POSE[o.pose], dur = (o.fric && o.damp) ? 4.0 : (o.fric || o.damp) ? 2.0 : 1.0;
    let t90 = null, wEnd = null, qPrev = 0, tPrev = 0, wPrev = 0;
    lab.showLever(null); pick = -1;
    document.querySelectorAll("#linktbl tr.pick").forEach((tr) => { tr.classList.remove("sel"); tr.setAttribute("aria-pressed", false); });
    plot.reset(dur);
    lab.run({
      duration: dur, speed: o.speed || 1,
      setup(model, data) {
        lab.motor(A.j1);
        if (!o.fric) for (let j = 0; j < 5; j++) model.dof_frictionloss[j] = 0;
        if (!o.damp) model.dof_damping[Q.j1] = 0;
        for (const [i, v] of Object.entries(P.q)) { data.qpos[+i] = v; data.ctrl[+i] = v; }   // j2~j4: qpos 번호 = actuator 번호
      },
      control(t, data) {
        data.ctrl[A.j1] = t90 == null ? o.tau : KH * (TH - data.qpos[Q.j1]) - KDH * data.qvel[Q.j1];   // 45° 지나면 브레이크
      },
      sample(t, data) {
        const q = data.qpos[Q.j1], w = data.qvel[Q.j1];
        if (t90 == null && q >= TH) { const f = (TH - qPrev) / (q - qPrev); t90 = tPrev + f * (t - tPrev); wEnd = wPrev + f * (w - wPrev); }
        qPrev = q; tPrev = t; wPrev = w;
        const pr = o.pred ? (t <= o.pred ? 45 * (t / o.pred) ** 2 : NaN) : NaN;
        plot.push(t, [45, pr, deg(q)]);
      },
      judge() { return { t90, wEnd, wLim: wLim(o.tau), state: t90 != null ? `45° 도달 ${t90.toFixed(3)} s` : "45° 도달 못 함", cls: "" }; },
      done(r) { lastT = r.t90; const L = o.target ? logs5 : logs; L.push({ n: L.length + 1, ...o, ...r }); render(); resolve(r); },
    });
  });

  const endSpeed = (r) => r.wEnd != null ? `${r.wEnd.toFixed(2)} rad/s ${pill(r.wEnd <= r.wLim, "서보 가능", "한계 넘음")}` : "—";
  function render() {
    logTable($("log"), logs, [
      { f: (r) => r.n, n: 1 }, { f: (r) => POSE[r.pose].name }, { f: (r) => r.tau.toFixed(3) + " N·m", n: 1 },
      { f: (r) => (r.fric || r.damp) ? [r.fric && "마찰", r.damp && "damping"].filter(Boolean).join("·") + " 켬" : "끔" },
      { f: (r) => r.pred ? r.pred.toFixed(3) + " s" : "—", n: 1 },
      { f: (r) => r.t90 != null ? r.t90.toFixed(3) + " s" : "—", n: 1 },
      { f: endSpeed, n: 1 },
      { f: (r) => r.pred && r.t90 != null ? pill(Math.abs(r.t90 - r.pred) / r.t90 <= TOL, "예측 맞음", "차이 큼") : "" },
    ]);
    logTable($("log5"), logs5, [
      { f: (r) => r.n, n: 1 }, { f: (r) => r.pose === "ext" ? "뻗음" : "접음" }, { f: (r) => "×" + r.factor, n: 1 },
      { f: (r) => r.tau.toFixed(3), n: 1 }, { f: (r) => r.t90 != null ? r.t90.toFixed(3) : "—", n: 1 },
      { f: (r) => pill(r.t90 != null && r.t90 <= r.target, "시간 안", "늦음") },
      { f: (r) => r.wEnd != null ? r.wEnd.toFixed(2) + (r.wEnd > r.wLim ? " " + pill(false, "", "한계 넘음") : "") : "—", n: 1 },
    ], "아직 기록이 없습니다. 예측 확인을 누르면 세 번의 결과가 여기에 쌓입니다.");
    $("p-ext").textContent = okPred("ext") ? state.predT.ext + " s" : "아직 없음";
    $("p-fold").textContent = okPred("fold") ? state.predT.fold + " s" : "아직 없음";
    if (state.okT.ext && state.okT.fold) $("c3").classList.add("done");
    if (state.okTau.ext && state.okTau.fold) $("c5").classList.add("done");
  }

  // ---- 2단계 예측 확인 ----
  for (const k of Object.keys(POSE)) {
    $("btn-pred-" + k).addEventListener("click", () => {
      if (!lab) return;
      const v = parseFloat($("pred-" + k).value), fb = $("fb-pred-" + k), t = truth[k];
      state.predT[k] = v; save(); render();
      const noArm = tOf(t.sum, TAU0);
      const hint = isFinite(v) && Math.abs(v - noArm) / noArm <= TOL ? "팔의 Σm·r²만 넣었네요. 모터 관성 I모터를 더했는지 확인하세요."
        : "r은 제곱, θ는 라디안(π/4 = 0.785)입니다. I모터도 더했는지 확인하세요.";
      OmxLab.checkPrediction(fb, v, tOf(t.M, TAU0), TOL, "s", "3단계에서 실험으로 확인해 보세요.", hint);
      if (okPred("ext") && okPred("fold") &&
        [ "ext", "fold" ].every((k2) => Math.abs(state.predT[k2] - tOf(truth[k2].M, TAU0)) / tOf(truth[k2].M, TAU0) <= TOL)) {
        $("c1").classList.add("done"); $("c2").classList.add("done");
      }
    });
  }

  // ---- 3단계: 시간 재기 ----
  for (const k of Object.keys(POSE)) {
    $("btn-run-" + k).addEventListener("click", async () => {
      const fb = $("fb-run");
      if (!okPred(k)) { fb.hidden = false; fb.className = "fb no"; fb.textContent = `2단계에서 ${POSE[k].name}의 시간을 먼저 예측하세요.`; return; }
      const pred = state.predT[k], r = await run({ pose: k, tau: TAU0, pred });
      fb.hidden = false;
      if (r.t90 == null) { fb.className = "fb no"; fb.textContent = "45°에 닿지 못했습니다. 다시 실행해 보세요."; return; }
      const err = Math.abs(r.t90 - pred) / r.t90, ok = err <= TOL;
      fb.className = "fb " + (ok ? "ok" : "no");
      fb.innerHTML = ok ? `예측이 맞습니다. ${POSE[k].name}: 측정 ${r.t90.toFixed(3)} s, 내 예측 ${pred.toFixed(3)} s (차이 ${(err * 100).toFixed(1)}%).`
        : `${POSE[k].name}: 측정 ${r.t90.toFixed(3)} s, 내 예측 ${pred.toFixed(3)} s로 ${(err * 100).toFixed(0)}% 차이 납니다. ` +
          (pred < r.t90 ? "예측이 너무 빠릅니다. 관성을 작게 잡았는지(I모터 빠뜨림?) 확인하세요." : "예측이 너무 느립니다. r을 제곱했는지, τ를 맞게 넣었는지 확인하세요.");
      if (ok) { state.okT[k] = 1; save(); render(); }
      if (ok && state.okT.ext && state.okT.fold) fb.innerHTML += " 두 자세 모두 맞혔습니다.";
    });
  }
  $("btn-run").addEventListener("click", () => {
    const pose = document.querySelector('input[name="free-pose"]:checked').value;
    run({ pose, tau: +tauEl.value, fric: $("cb-fric").checked, damp: $("cb-damp").checked });
  });

  // ---- 4단계 퀴즈 ----
  $("quiz").addEventListener("change", (e) => {
    const fb = $("fb-quiz"); fb.hidden = false;
    if (e.target.value === "b") {
      fb.className = "fb ok";
      fb.textContent = "맞습니다. 모터 관성은 어느 자세에서나 똑같이 더해집니다. 접은 자세에서는 관성의 절반 넘게가 모터 관성이라, 팔을 아무리 접어도 그 아래로는 줄지 않습니다. 게다가 시간은 √I에 비례해서 관성 차이보다 시간 차이가 더 작게 나타납니다. 그래서 모터 관성을 빼고 계산하면 접은 자세의 시간을 절반 가까이로 잘못 예측합니다.";
      $("c4").classList.add("done");
    } else {
      fb.className = "fb no";
      fb.textContent = "실험에서는 관절 마찰을 껐고, joint1은 수직축이라 중력이 돌리는 방향으로 힘을 주지 않습니다. 위 표에서 자세가 바뀌어도 그대로인 칸을 보세요.";
    }
  });

  // ---- 5단계: 필요한 토크 (check3) ----
  for (const k of Object.keys(POSE)) {
    $("btn-chk-" + k).addEventListener("click", async () => {
      const v = parseFloat($("pred-tau-" + k).value), fb = $("fb-chk-" + k);
      if (!(v > 0)) { fb.hidden = false; fb.className = "fb no"; fb.textContent = "필요한 토크를 N·m 단위로 먼저 입력하세요."; return; }
      if (v * 1.1 > 1.5) { fb.hidden = false; fb.className = "fb no"; fb.textContent = "XL430 최대 토크 1.5 N·m를 넘습니다. 식을 다시 확인해 보세요."; return; }
      state.predTau[k] = v; save();
      const factors = [0.9, 1, 1.1]; let i = 0;
      const r = await OmxLab.check3({
        pred: v, factors, lowGood: false, good: "0.35초 안에 닿습니다", bad: "늦습니다", fb,
        round: (x) => Math.round(x * 1000) / 1000, fmt: (x) => x.toFixed(3) + " N·m",
        run: (tau) => run({ pose: k, tau, factor: factors[i++], target: TGT, speed: 2 }).then((x) => x.t90 != null && x.t90 <= TGT),
        hint: "τ = 2·θ·I ÷ t² 입니다. θ = π/4, t = 0.35 s, I에는 모터 관성도 들어갑니다.",
      });
      if (r.ok) { state.okTau[k] = 1; save(); render(); fb.innerHTML += ` 계산값은 ${tauOf(truth[k].M, TGT).toFixed(3)} N·m입니다.`; }
    });
  }

  $("btn-view-ext").addEventListener("click", () => showView("ext"));
  $("btn-view-fold").addEventListener("click", () => showView("fold"));
  const tb = $("linktbl");
  tb.addEventListener("click", (e) => { const tr = e.target.closest("tr.pick"); if (tr && lab) setPick(+tr.dataset.i); });
  tb.addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr.pick");
    if (tr && lab && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setPick(+tr.dataset.i); }
  });
  for (const k of Object.keys(POSE)) {
    if (state.predT[k] != null) $("pred-" + k).value = state.predT[k];
    if (state.predTau[k] != null) $("pred-tau-" + k).value = state.predTau[k];
  }
  render();

  OmxLab.start({ home: POSE.ext.q, camera: { pos: [0.45, -0.55, 0.6], target: [0.05, 0.05, 0.1] } }).then((l) => {
    lab = l;
    lab.onBusy((busy) => BTN.forEach((id) => { $(id).disabled = busy; }));
    BTN.forEach((id) => { $(id).disabled = false; });
    computeTruth(); fillTables(); showView("ext");
    lab.readouts($("gauge"), [
      { k: "joint1 각도", v: () => `${deg(lab.data.qpos[Q.j1]).toFixed(1)}<small>°</small>` },
      { k: "joint1 관성 M(q)", v: () => curM != null ? `${curM.toFixed(4)}<small> kg·m²</small>` : "—" },
      { k: "joint1 속도", v: () => `${rpm(Math.abs(lab.data.qvel[Q.j1])).toFixed(0)}<small> rpm (최대 61)</small>` },
      { k: "45° 도달 시간", v: () => lastT != null ? `${lastT.toFixed(3)}<small> s</small>` : "—" },
    ]);
    lab.onFrame(() => plot.draw());
  }).catch(() => {});
})();
