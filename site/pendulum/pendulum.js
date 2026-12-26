/* pendulum · 힘 빠진 팔 흔들기 — 진자 주기 T = 2π√(I / (m·g·d))
 *
 * 위팔을 세우고(joint2 0°) 아래팔을 수평(joint3 0°)으로 둔 뒤 joint4 토크를 끄고, 늘어진 손을 1 rad/s 로 밉니다.
 * 늘어진 자세는 시뮬로 가라앉혀 구함(처음 한 번, 물체 무게마다). joint1~3·5 는 원래 위치 제어, 마찰 끔.
 * 학생 식: I = Σm·r² + I모터(joint4 armature 0.001), m·g·d = g·Σm·r (부분마다 축 바로 아래에 있다고 봄).
 * 확인한 값 (브라우저 MuJoCo, 2026-12-25): 손만 1.039 s (학생 식 1.015), 모터 관성 뺌 0.525 s.
 *   마찰 0.1 N·m 켬 → 0.05초 만에 멈춤 (중력 토크는 최대 0.0495), damping 0.05 켬 → 흔들림 없이 천천히 돌아옴(임계 감쇠 0.016 의 3배).
 * 5단계(마찰·damping 켬, 손끝 100 g): θ = asin(마찰 ÷ m·g·d) = 36.5°. 시뮬 32.9° 그대로 / 40.2° 떨어짐, 90° 에서 놓으면 36.9° 에서 멈춤, 손만이면 90° 에서도 그대로.
 *   MuJoCo 기본 설정은 멈춘 관절도 마찰을 이기고 초당 몇 도씩 미끄러짐 → joint4 마찰의 solimp 를 0.9999 로 올려 없앰.
 * 3단계 check3: 예측 ×0.9 / ×1 / ×1.1 이 지난 순간 "처음 자리를 민 방향으로 다시 지났나".
 */
(() => {
  "use strict";
  const { $, Q, A, B, GRAV, deg, logTable, pill } = OmxLab;
  const W = 1, M5 = 0.1, TOL = 0.05, FACT = [0.9, 1, 1.1];
  const BTN = ["btn-chk", "btn-meas", "btn-fric", "btn-run", "btn-chk5", "btn-r90", "btn-r90h"];
  OmxLab.shell("pendulum");
  const box = OmxLab.store("omx-lab-pendulum"), state = box.get(), save = () => box.set(state);
  const logs3 = [], logs4 = [], logs5 = [], hang = {};
  let lab = null, pick = -1, rows = [], base = null, cur = null, lastT = null, busy = false, locked = false;
  const period = (I, mgd) => 2 * Math.PI * Math.sqrt(I / mgd);
  const okNum = (v) => v != null && isFinite(v) && v > 0;
  const setButtons = () => BTN.forEach((id) => { $(id).disabled = !lab || busy || locked; });

  const popt = { T: 1.5, yRange: [-20, 20], digits: 0,
    series: [{ name: "처음 자리", color: "--muted", width: 1 }, { name: "내 예측", color: "--muted", dash: true }, { name: "실제 손", color: "--accent" }] };
  const plot = OmxLab.Plot($("plot"), popt);
  plot.legend($("plot-legend"));
  const wEl = $("sl-w"), mEl = $("sl-m");
  const labels = () => { $("v-w").textContent = (+wEl.value).toFixed(1) + " rad/s"; $("v-m").textContent = mEl.value + " g"; };
  wEl.addEventListener("input", labels); mEl.addEventListener("input", labels); labels();

  // ---- joint4 를 토크 0 인 모터로, 다른 관절의 마찰은 끔 ----
  function limp(model, o) {
    lab.motor(A.j4);
    for (let j = 0; j < 5; j++) model.dof_frictionloss[j] = 0;
    if (o.fric) model.dof_frictionloss[Q.j4] = base.fric;
    model.dof_damping[Q.j4] = o.damp ? base.damp : 0;
    if (o.noArm) model.dof_armature[Q.j4] = 0;
    lab.setPayload(o.m || 0);
  }
  // ---- 물체 무게마다 늘어진 자세(3초 동안 가라앉힘)와 I, m·g·d ----
  function hangPose(m) {
    if (hang[m]) return hang[m];
    const { mj, model, data } = lab;
    lab.resetPose({ [Q.j4]: Math.PI / 2 });
    limp(model, { m });
    model.dof_damping[Q.j4] = 0.03;
    for (let i = 0; i < 1500; i++) mj.mj_step(model, data);
    const ax = [data.xpos[B.link4 * 3], data.xpos[B.link4 * 3 + 2]], xi = data.xipos, bm = model.body_mass;
    let X = 0, Z = 0;
    for (const b of [B.link4, B.link5, B.ee, B.link6, B.link7]) { X += bm[b] * (xi[b * 3] - ax[0]); Z += bm[b] * (xi[b * 3 + 2] - ax[1]); }
    const h = { q: Array.from(data.qpos), M: lab.fullM()[Q.j4 * model.nv + Q.j4], mgd: GRAV * Math.hypot(X, Z) };
    const part = (name, link, ids) => {
      const w = ids.reduce((s, b) => s + bm[b], 0), c = [0, 2].map((k) => ids.reduce((s, b) => s + bm[b] * xi[b * 3 + k], 0) / w);
      return { name, link, ids, m: w, r: Math.hypot(c[0] - ax[0], c[1] - ax[1]) };
    };
    h.rows = [part("손목", "link4", [B.link4]), part("그리퍼", "link5", [B.link5]), part("손가락 2개", "link6+7", [B.link6, B.link7])];
    h.rEE = Math.hypot(data.xpos[B.ee * 3] - ax[0], data.xpos[B.ee * 3 + 2] - ax[1]);
    lab.resetPose(Object.fromEntries(h.q.map((v, i) => [i, v])));
    return (hang[m] = h);
  }
  // 학생 식: 부분 표에서 I, m·g·d, T
  function student(m) {
    const s2 = rows.reduce((s, r) => s + r.m * r.r ** 2, 0) + m * base.rEE ** 2, s1 = rows.reduce((s, r) => s + r.m * r.r, 0) + m * base.rEE;
    return { s2, s1, I: s2 + base.arm, mgd: GRAV * s1, T: period(s2 + base.arm, GRAV * s1), noArm: period(s2, GRAV * s1) };
  }
  const dropDeg = () => deg(Math.asin(base.fric / student(M5).mgd));   // 5단계 답
  const truthT = (m) => period(hang[m].M, hang[m].mgd);

  function fillTables() {
    $("linktbl").innerHTML = rows.map((r, i) =>
      `<tr class="pick" data-i="${i}" tabindex="0" aria-pressed="false" title="${r.link}"><td>${r.name}</td><td class="n">${r.m.toFixed(4)}</td><td class="n">${r.r.toFixed(4)}</td></tr>`).join("");
    const arm = `모터 관성 I모터 = ${base.arm.toFixed(3)} kg·m² (joint4의 armature)<br>g = 9.81 m/s²`;
    $("given2").innerHTML = arm;
    const a = student(0), b = student(M5);
    $("sol").innerHTML = "Σ m·r²<br>" + rows.map((r) => `${r.m.toFixed(4)} × ${r.r.toFixed(4)}² = ${(r.m * r.r ** 2).toFixed(6)}`).join("<br>") +
      `<br>I = ${a.s2.toFixed(6)} + ${base.arm.toFixed(3)} = ${a.I.toFixed(6)} kg·m²<br><br>Σ m·r<br>` +
      rows.map((r) => `${r.m.toFixed(4)} × ${r.r.toFixed(4)} = ${(r.m * r.r).toFixed(6)}`).join("<br>") +
      `<br>m·g·d = 9.81 × ${a.s1.toFixed(6)} = ${a.mgd.toFixed(4)} N·m<br><br>T = 2π × √(${a.I.toFixed(6)} ÷ ${a.mgd.toFixed(4)}) = <b>${a.T.toFixed(3)} s</b>` +
      `<br><br><span style="color:var(--muted)">채점 기준은 링크 자체 관성까지 넣은 MuJoCo 값 ${truthT(0).toFixed(3)} s입니다. 위 손계산과 2% 차이라 둘 다 맞음으로 판정됩니다.</span>`;
    $("given5").innerHTML = `마찰 토크 = ${base.fric} N·m, 손만의 m·g·d = ${a.mgd.toFixed(4)} N·m<br>물체 m = 0.100 kg, joint4 축에서 거리 r = ${base.rEE.toFixed(4)} m`;
    $("sol5").innerHTML = `m·g·d = ${a.mgd.toFixed(4)} + 0.1 × 9.81 × ${base.rEE.toFixed(4)} = ${b.mgd.toFixed(4)} N·m` +
      `<br>sin θ = ${base.fric} ÷ ${b.mgd.toFixed(4)} = ${(base.fric / b.mgd).toFixed(4)}<br>θ = sin⁻¹(${(base.fric / b.mgd).toFixed(4)}) = <b>${dropDeg().toFixed(1)}°</b>`;
    $("fric-val").textContent = base.fric; $("damp-val").textContent = base.damp;
  }

  function showHang() { if (lab && lab.mode !== "run") lab.showPose(Object.fromEntries(hang[0].q.map((v, i) => [i, v])), "늘어진 손"); }
  function setPick(i) {   // i = -1: 해제
    pick = (i === pick) ? -1 : i;
    document.querySelectorAll("#linktbl tr.pick").forEach((tr) => {
      const on = +tr.dataset.i === pick; tr.classList.toggle("sel", on); tr.setAttribute("aria-pressed", on);
    });
    lab.showLever(pick >= 0 ? rows[pick].ids : null, B.link4);
    if (pick >= 0) { cur = null; showHang(); }
  }

  // ---- 실행: o = { m, w, fric, damp, noArm, stop: 멈출 시각, pred, speed } → { T | null, back, ang, max } ----
  const run = (o) => new Promise((resolve) => {
    if (pick >= 0) setPick(-1);
    const h = hangPose(o.m || 0), w = o.w || W, dur = o.stop || 3, q0 = h.q[Q.j4], cross = [];
    let prev = 0, tPrev = 0, max = 0;
    cur = { q0, mgd: h.mgd }; lastT = null;
    const amp = deg(w / Math.sqrt(h.mgd / h.M));
    popt.yRange = [-1, 1].map((s) => s * Math.max(20, Math.ceil(amp * 1.1 / 20) * 20));
    plot.reset(o.pred ? Math.max(o.pred * 1.2, dur) : dur);
    lab.run({
      duration: dur, speed: o.speed || 1,
      setup(model, data) {
        limp(model, o);
        h.q.forEach((v, i) => { data.qpos[i] = v; });
        data.qvel[Q.j4] = w;
      },
      sample(t, data) {
        const v = data.qpos[Q.j4] - q0;
        if (prev < 0 && v >= 0) { cross.push(tPrev + (-prev) / (v - prev) * (t - tPrev)); lastT = cross[cross.length - 1] / cross.length; }
        max = Math.max(max, Math.abs(v)); prev = v; tPrev = t;
        const pr = o.pred ? deg(w * o.pred / (2 * Math.PI)) * Math.sin(2 * Math.PI * t / o.pred) : NaN;
        plot.push(t, [0, pr, deg(v)]);
      },
      judge() {
        const T = cross.length ? cross[cross.length - 1] / cross.length : null;
        return { T, back: cross.length > 0, ang: deg(prev), max: deg(max),
          state: o.stop ? (cross.length ? "왕복함" : "아직 왕복 못 함") : T ? `주기 ${T.toFixed(3)} s` : "흔들리지 않음", cls: "" };
      },
      done(r) { resolve({ ...o, ...r, w }); },
    });
  });

  // ---- 5단계 실행: 마찰·damping 을 켜고 lift[°] 만큼 든 채 가만히 놓기 → { fell, end } ----
  const release = (o) => new Promise((resolve) => {
    if (pick >= 0) setPick(-1);
    const h = hangPose(o.m), q0 = h.q[Q.j4], dur = o.dur || 1.5;
    let end = o.lift;
    cur = { q0, mgd: h.mgd, up: true }; lastT = null;
    popt.yRange = [0, o.lift > 60 ? 100 : Math.ceil(o.lift * 1.2 / 20) * 20];
    plot.reset(dur);
    lab.run({
      duration: dur,
      setup(model, data) {
        limp(model, { m: o.m, fric: true, damp: true });
        h.q.forEach((v, i) => { data.qpos[i] = v; });
        data.qpos[Q.j4] = q0 - o.lift * Math.PI / 180;
      },
      sample(t, data) { end = deg(q0 - data.qpos[Q.j4]); plot.push(t, [0, o.pred || NaN, end]); },
      judge() { const fell = o.lift - end > 0.5; return { fell, end, state: fell ? "떨어짐" : "그대로 있음", cls: "" }; },
      done(r) { resolve({ ...o, ...r }); },
    });
  });

  // 예측 시간 ×0.9 / ×1 / ×1.1 에서 멈춰 보기. 멈춘 화면을 볼 수 있게 잠깐 쉼
  async function check(pred, m, logs, fb) {
    let i = 0; locked = true; setButtons();
    try {
      return await OmxLab.check3({
        pred, factors: FACT, lowGood: false, good: "왕복을 마쳤습니다", bad: "아직 왕복하지 못했습니다", fb,
        round: (v) => Math.round(v * 1000) / 1000, fmt: (v) => v.toFixed(3) + " s",
        run: async (stop) => {
          const r = await run({ m, stop, pred, speed: 0.5 });
          logs.push({ n: logs.length + 1, factor: FACT[i++], ...r }); render();
          await new Promise((res) => setTimeout(res, 700));
          return r.back;
        },
        hint: "T = 2π√(I ÷ (m·g·d)) 에서 I에는 r의 제곱과 모터 관성이, m·g·d에는 r이 그대로 들어갑니다.",
      });
    } finally { locked = false; setButtons(); }
  }

  const stopCols = [
    { f: (r) => r.n, n: 1 }, { f: (r) => "×" + r.factor, n: 1 }, { f: (r) => r.stop.toFixed(3), n: 1 },
    { f: (r) => (r.ang >= 0 ? "+" : "−") + Math.abs(r.ang).toFixed(1), n: 1 }, { f: (r) => pill(r.back, "왕복함", "아직") },
  ];
  function render() {
    const empty = "아직 실험 기록이 없습니다.";
    logTable($("log3"), logs3, stopCols, empty);
    logTable($("log5"), logs5, [
      { f: (r) => r.n, n: 1 }, { f: (r) => (r.factor ? "예측 ×" + r.factor : r.m ? "100 g" : "손만") },
      { f: (r) => r.lift.toFixed(1), n: 1 }, { f: (r) => r.end.toFixed(1), n: 1 }, { f: (r) => pill(!r.fell, "그대로", "떨어짐") },
    ], empty);
    logTable($("log4"), logs4, [
      { f: (r) => r.n, n: 1 },
      { f: (r) => [r.fric && "마찰 켬", r.damp && "damping 켬", r.noArm && "모터 관성 뺌", r.m && `물체 ${Math.round(r.m * 1000)} g`].filter(Boolean).join(" · ") || "모두 끔" },
      { f: (r) => r.w.toFixed(1), n: 1 }, { f: (r) => r.max.toFixed(1), n: 1 }, { f: (r) => r.T ? r.T.toFixed(3) : "흔들리지 않음", n: 1 },
    ]);
    $("p-T").textContent = okNum(state.predT) ? state.predT + " s" : "아직 없음 (2단계에서 먼저 계산)";
    if (state.okPred) { $("c1").classList.add("done"); $("c2").classList.add("done"); }
    if (state.okChk) $("c3").classList.add("done");
    if (state.okMeas && state.okQuiz) $("c4").classList.add("done");
    if (state.okDrop) $("c5").classList.add("done");
  }
  const say = (id, cls, html) => { const fb = $(id); fb.hidden = false; fb.className = "fb " + cls; fb.innerHTML = html; };
  const needPred = (id) => { if (okNum(state.predT)) return false; say(id, "no", "2단계에서 주기 T를 먼저 예측하세요."); return true; };
  const near = (v, t) => Math.abs(v - t) / t <= TOL;

  // ---- 2단계 ----
  $("btn-pred-T").addEventListener("click", () => {
    if (!lab) return;
    const v = parseFloat($("pred-T").value), s = student(0);
    state.predT = isFinite(v) ? v : null; save();
    const hint = near(v, s.noArm) ? "모터 관성 I모터를 더했는지 확인하세요. 손은 가벼워서 관성의 대부분이 모터 관성입니다."
      : "I에는 r의 제곱, m·g·d에는 r을 그대로 씁니다. 2π를 곱했는지도 확인하세요.";
    if (OmxLab.checkPrediction($("fb-pred-T"), v, truthT(0), TOL, "s", "3단계에서 실험으로 확인해 보세요.", hint)) { state.okPred = 1; save(); }
    render();
  });
  // ---- 3단계 ----
  $("btn-chk").addEventListener("click", async () => {
    if (needPred("fb-chk")) return;
    if (state.predT > 5) { say("fb-chk", "no", "5초보다 깁니다. 2단계 식을 다시 확인해 보세요."); return; }
    const r = await check(state.predT, 0, logs3, $("fb-chk"));
    if (r.ok) { state.okChk = 1; save(); render(); }
  });
  // ---- 4단계 ----
  $("btn-meas").addEventListener("click", async () => {
    if (needPred("fb-meas")) return;
    const pred = state.predT, r = await run({ pred });
    logs4.push({ n: logs4.length + 1, ...r });
    const err = Math.abs(pred - r.T) / r.T, ok = err <= TOL;
    say("fb-meas", ok ? "ok" : "no", ok ? `예측이 맞습니다. 측정 ${r.T.toFixed(3)} s, 내 예측 ${pred.toFixed(3)} s (차이 ${(err * 100).toFixed(1)}%).`
      : `측정 ${r.T.toFixed(3)} s, 내 예측 ${pred.toFixed(3)} s로 ${(err * 100).toFixed(0)}% 차이 납니다. ${pred < r.T ? "예측이 너무 짧습니다. 모터 관성을 더했는지 확인하세요." : "예측이 너무 깁니다. m·g·d를 작게 잡지 않았는지 확인하세요."}`);
    if (ok) { state.okMeas = 1; save(); }
    render();
  });
  $("btn-fric").addEventListener("click", async () => {
    const r = await run({ fric: true });
    logs4.push({ n: logs4.length + 1, ...r }); render();
    say("fb-fric", "", `똑같이 밀었는데 ${r.max.toFixed(1)}°만 움직이고 멈췄습니다. 손의 중력 토크는 옆으로 90° 들었을 때도 ${hang[0].mgd.toFixed(4)} N·m, 마찰은 ${base.fric} N·m입니다.`);
  });
  $("btn-run").addEventListener("click", async () => {
    const r = await run({ m: +mEl.value / 1000, w: +wEl.value, fric: $("cb-fric").checked, damp: $("cb-damp").checked, noArm: !$("cb-arm").checked });
    logs4.push({ n: logs4.length + 1, ...r }); render();
  });
  $("quiz").addEventListener("change", (e) => {
    if (e.target.value === "b") {
      say("fb-quiz", "ok", "맞습니다. 중력 토크가 가장 클 때도 마찰의 절반쯤이라, 한 번 멈추면 중력만으로는 다시 움직이지 못합니다. 실제 서보도 기어 마찰이 이만큼 크면 토크를 꺼도 가벼운 손은 흔들리지 않습니다. 그래서 이 실험은 마찰을 끈 시뮬레이션에서만 볼 수 있습니다.");
      state.okQuiz = 1; save(); render();
    } else say("fb-quiz", "no", "마찰은 무게나 관성을 바꾸지 않고, 움직임을 막는 토크만 겁니다. 되돌리는 중력 토크와 마찰의 크기를 비교해 보세요.");
  });
  // ---- 5단계 ----
  $("btn-chk5").addEventListener("click", async () => {
    const v = parseFloat($("pred-A5").value);
    if (!okNum(v) || v > 80) { say("fb-chk5", "no", "0°와 80° 사이의 각도를 입력하세요."); return; }
    state.predA5 = v; save();
    let i = 0, r; locked = true; setButtons();
    try {
      r = await OmxLab.check3({
        pred: v, factors: FACT, lowGood: true, good: "그대로 있습니다", bad: "떨어집니다", fb: $("fb-chk5"),
        round: (x) => Math.round(x * 10) / 10, fmt: (x) => x.toFixed(1) + "°",
        run: async (lift) => {
          const q = await release({ m: M5, lift, pred: v });
          logs5.push({ n: logs5.length + 1, factor: FACT[i++], ...q }); render();
          await new Promise((res) => setTimeout(res, 700));
          return !q.fell;
        },
        hint: "sin θ = 마찰 ÷ (m·g·d) 입니다. m·g·d에 물체 100 g을 더했는지, 계산기에서 sin⁻¹ 값을 °로 읽었는지 확인하세요.",
      });
    } finally { locked = false; setButtons(); }
    if (r.ok) { state.okDrop = 1; save(); render(); $("fb-chk5").innerHTML += ` 계산값은 ${dropDeg().toFixed(1)}°입니다.`; }
  });
  const from90 = async (m) => {
    const r = await release({ m, lift: 90, dur: 3 });
    logs5.push({ n: logs5.length + 1, ...r }); render();
    say("fb-r90", "", m ? `떨어지다가 ${r.end.toFixed(1)}°에서 멈췄습니다. 내려올수록 중력 토크가 줄어, 마찰보다 작아지는 경계 각도 근처에서 다시 붙잡힙니다.`
      : `90°에서도 ${r.fell ? "떨어졌습니다" : "그대로 있습니다"}. 손만의 중력 토크는 가장 클 때도 ${hang[0].mgd.toFixed(4)} N·m라 마찰 ${base.fric} N·m를 이기지 못합니다.`);
  };
  $("btn-r90").addEventListener("click", () => from90(M5));
  $("btn-r90h").addEventListener("click", () => from90(0));

  const tb = $("linktbl");
  tb.addEventListener("click", (e) => { const tr = e.target.closest("tr.pick"); if (tr && lab && !busy && !locked) setPick(+tr.dataset.i); });
  tb.addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr.pick");
    if (tr && lab && !busy && !locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setPick(+tr.dataset.i); }
  });
  if (state.predT != null) $("pred-T").value = state.predT;
  if (state.predA5 != null) $("pred-A5").value = state.predA5;
  render();

  OmxLab.start({ home: { [Q.j4]: Math.PI / 2 }, camera: { pos: [0.3, -0.5, 0.26], target: [0.13, 0, 0.13] } }).then((l) => {
    lab = l;
    const m = lab.model;
    m.dof_solimp[Q.j4 * 5] = m.dof_solimp[Q.j4 * 5 + 1] = 0.9999;   // 멈춘 관절이 마찰을 이기고 미끄러지지 않게
    base = { arm: m.dof_armature[Q.j4], fric: m.dof_frictionloss[Q.j4], damp: m.dof_damping[Q.j4], rEE: 0 };
    rows = hangPose(0).rows; base.rEE = hang[0].rEE; hangPose(M5);
    fillTables(); showHang();
    lab.onBusy((b) => { busy = b; setButtons(); });
    setButtons(); $("btn-pred-T").disabled = false;
    const ang = () => cur ? (lab.data.qpos[Q.j4] - cur.q0) * (cur.up ? -1 : 1) : 0;
    const hold = (a) => () => `${lab.posing ? "—" : Math.abs(lab.data.actuator_force[a]).toFixed(2)}<small> / ${m.actuator_forcerange[a * 2 + 1]} N·m</small>`;
    lab.readouts($("gauge"), [
      { k: "손 각도", v: () => `${deg(ang()).toFixed(1)}<small>°</small>` },
      { k: "되돌리는 중력 토크", v: () => `${Math.abs((cur || hang[0]).mgd * Math.sin(ang())).toFixed(4)}<small> N·m</small>` },
      { k: "잰 주기", v: () => lastT != null ? `${lastT.toFixed(3)}<small> s</small>` : "—" },
      { k: "joint2 버티는 토크 / 한계", v: hold(A.j2) },
      { k: "joint3 버티는 토크 / 한계", v: hold(A.j3) },
    ]);
    lab.onFrame(() => plot.draw());
  }).catch((e) => { console.error(e); });
})();
