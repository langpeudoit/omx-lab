/* coupling · 어깨를 돌리면 팔꿈치가 끌려간다 — M(q)의 대각선 밖 항: τ3 = M32·q̈2
 *
 * 팔을 곧게 편 자세(joint2 70°, joint3 −70°: 위팔의 20.1° 기울기까지 더해 일직선)에서 joint2 를 등가속도로 올립니다.
 *   일직선이면 원심력 항이 joint3 에 거의 안 걸려서(r2 와 r3 가 나란함) 결합 토크만 볼 수 있음.
 * joint2: 토크 모터 + 중력보상 + 가속 토크 + 추종 PD, 한계 1.5 N·m. joint3: 토크 모터 + 중력보상 + (제한된 PD | 약한 PD | 없음).
 * 학생 식: M32 = Σ m·r2·r3 = 0.00852 (링크 자체 관성을 뺀 값. MuJoCo M(q) 는 0.00879, 3% 차이). 채점은 MuJoCo 값 ±5%.
 * 확인한 값 (MuJoCo, 2026-12-26): 10 rad/s² → 0.0879 N·m. 여유 토크 ×0.9 → 2.7° 꺾임, ×1.1 → 0.1°.
 *   Kp 4 → 1.23° (식 1.26°). 마찰 0.1 켬 → 11.4 rad/s² 부터 끌려감 (×0.9 는 0°, ×1.1 은 1.4°).
 * 서보 한계: joint2 최대 0.79 N·m, 끝 속도 2.99 rad/s ≤ 6.39·(1 − 0.79/1.5). 5단계는 0.2초라 13 rad/s² 의 ×1.1 까지 가능.
 */
(() => {
  "use strict";
  const { $, Q, A, B, GRAV, deg, rad, logTable, pill } = OmxLab;
  const POSE = { [Q.j2]: rad(70), [Q.j3]: rad(-70) }, A0 = 10, KP4 = 4, TOL = 0.05, FACT = [0.9, 1, 1.1];
  const FORE = [B.link3, B.link4, B.link5, B.ee, B.link6, B.link7], ARM = [B.link2, ...FORE];
  const BTN = ["btn-chk", "btn-ang", "btn-run", "btn-chk5"];
  OmxLab.shell("coupling");
  const box = OmxLab.store("omx-lab-coupling"), state = box.get(), save = () => box.set(state);
  const logs3 = [], logs4 = [], logs5 = [];
  let lab = null, rows = [], truth = null, pick = -1, busy = false, locked = false, extra = null;
  const okNum = (v) => v != null && isFinite(v) && v > 0;
  const setButtons = () => BTN.forEach((id) => { $(id).disabled = !lab || busy || locked; });

  const popt = { T: 0.3, yRange: [0, 4], digits: 0,
    series: [{ name: "처음 각도", color: "--muted", width: 1 }, { name: "판정 기준·내 예측", color: "--muted", dash: true }, { name: "실제 팔꿈치", color: "--accent" }] };
  const plot = OmxLab.Plot($("plot"), popt);
  plot.legend($("plot-legend"));
  const aEl = $("sl-a"), kEl = $("sl-kp");
  const labels = () => { $("v-a").textContent = aEl.value + " rad/s²"; $("v-kp").textContent = kEl.value + " N·m/rad"; };
  aEl.addEventListener("input", labels); kEl.addEventListener("input", labels); labels();

  // 관절 하나(축 = 몸체 pivot 의 원점)가 버텨야 하는 중력 토크. + 방향은 팔이 내려가는 쪽이라 부호가 −
  function gravTau(ids, pivot) {
    const { model, data } = lab; let s = 0;
    for (const b of ids) s += model.body_mass[b] * (data.xipos[b * 3] - data.xpos[pivot * 3]);
    return -GRAV * s;
  }

  function computeTruth() {
    const { model, data } = lab;
    lab.resetPose(POSE);
    const M = lab.fullM(), nv = model.nv, bm = model.body_mass, xi = data.xipos, xp = data.xpos;
    const part = (name, link, ids) => {
      const m = ids.reduce((s, b) => s + bm[b], 0), c = [0, 2].map((k) => ids.reduce((s, b) => s + bm[b] * xi[b * 3 + k], 0) / m);
      const r = (p) => Math.hypot(c[0] - xp[p * 3], c[1] - xp[p * 3 + 2]);
      return { name, link, ids, m, r2: r(B.link2), r3: r(B.link3) };
    };
    rows = [part("아래팔", "link3", [B.link3]), part("손목", "link4", [B.link4]), part("그리퍼", "link5", [B.link5]), part("손가락 2개", "link6+7", [B.link6, B.link7])];
    truth = { M22: M[Q.j2 * nv + Q.j2], M32: M[Q.j3 * nv + Q.j2], M33: M[Q.j3 * nv + Q.j3], fric: model.dof_frictionloss[Q.j3],
      sum: rows.reduce((s, r) => s + r.m * r.r2 * r.r3, 0), own: rows.reduce((s, r) => s + r.m * r.r3 ** 2, 0) };
  }

  function fillTables() {
    $("linktbl").innerHTML = rows.map((r, i) =>
      `<tr class="pick" data-i="${i}" tabindex="0" aria-pressed="false" title="${r.link}"><td>${r.name}</td><td class="n">${r.m.toFixed(4)}</td><td class="n">${r.r2.toFixed(4)}</td><td class="n">${r.r3.toFixed(4)}</td></tr>`).join("");
    $("sol").innerHTML = "Σ m·r2·r3<br>" + rows.map((r) => `${r.m.toFixed(4)} × ${r.r2.toFixed(4)} × ${r.r3.toFixed(4)} = ${(r.m * r.r2 * r.r3).toFixed(6)}`).join("<br>") +
      `<br>M32 = ${truth.sum.toFixed(5)} kg·m²<br><br>τ3 = ${truth.sum.toFixed(5)} × ${A0} = <b>${(truth.sum * A0).toFixed(3)} N·m</b>` +
      `<br><br><span style="color:var(--muted)">채점 기준은 링크 자체 관성까지 넣은 MuJoCo 값 ${(truth.M32 * A0).toFixed(3)} N·m입니다. 위 손계산과 3% 차이라 맞음으로 판정됩니다.</span>`;
    $("given5").innerHTML = `joint3 마찰 = ${truth.fric} N·m`;
    $("sol5").innerHTML = `가속도 = 마찰 ÷ M32 = ${truth.fric} ÷ ${truth.sum.toFixed(5)} = <b>${(truth.fric / truth.sum).toFixed(1)} rad/s²</b>`;
  }

  function showPose() { if (lab && lab.mode !== "run") { extra = null; lab.showPose(POSE, "곧게 편 자세"); } }
  function setPick(i) {   // i = -1: 해제
    pick = (i === pick) ? -1 : i;
    document.querySelectorAll("#linktbl tr.pick").forEach((tr) => {
      const on = +tr.dataset.i === pick; tr.classList.toggle("sel", on); tr.setAttribute("aria-pressed", on);
    });
    lab.showLever(pick >= 0 ? rows[pick].ids : null, B.link3);
    if (pick >= 0) showPose();
  }

  // ---- 실행: o = { a: 어깨 가속도, T, lim: joint3 여유 토크 한계 | kp: 약한 PD | free: 붙잡지 않음, fric, mark: 점선 } → { dev: 끝에 꺾인 각도[°] } ----
  const run = (o) => new Promise((resolve) => {
    if (pick >= 0) setPick(-1);
    const T = o.T || 0.3, q2 = POSE[Q.j2], q3 = POSE[Q.j3], lim = o.lim ?? Infinity;
    const kp = o.free ? 0 : o.kp || 50, kd = o.free ? 0 : o.kp ? 2 * Math.sqrt(kp * truth.M33) : 1.5;   // 약한 PD 는 딱 안 흔들릴 만큼 감쇠
    let dev = 0;
    popt.yRange = [0, o.mark > 3 ? 4 * Math.ceil(o.mark * 1.3 / 4) : 4];
    plot.reset(T);
    lab.run({
      duration: T, speed: 0.2,
      setup(model, data) {
        lab.motor(A.j2); lab.motor(A.j3);
        for (let j = 0; j < 5; j++) model.dof_frictionloss[j] = 0;
        model.dof_damping[Q.j2] = model.dof_damping[Q.j3] = 0;
        if (o.fric) model.dof_frictionloss[Q.j3] = truth.fric;
        for (const [i, v] of Object.entries(POSE)) data.qpos[+i] = v;
      },
      control(t, data) {
        const e2 = q2 - 0.5 * o.a * t * t - data.qpos[Q.j2], v2 = -o.a * t - data.qvel[Q.j2];
        data.ctrl[A.j2] = gravTau(ARM, B.link2) - truth.M22 * o.a + 200 * e2 + 8 * v2;
        extra = Math.max(-lim, Math.min(lim, kp * (q3 - data.qpos[Q.j3]) - kd * data.qvel[Q.j3]));
        data.ctrl[A.j3] = gravTau(FORE, B.link3) + extra;
      },
      sample(t, data) { dev = deg(data.qpos[Q.j3] - q3); plot.push(t, [0, o.mark ?? NaN, dev]); },
      judge() { return { dev, state: `팔꿈치 ${dev.toFixed(1)}° 꺾임`, cls: "" }; },
      done(r) { resolve({ ...o, ...r }); },
    });
  });

  // 예측 ×0.9 / ×1 / ×1.1 을 이어서 실행. 멈춘 화면을 볼 수 있게 잠깐 쉼
  async function check(o) {
    let i = 0; locked = true; setButtons();
    try {
      return await OmxLab.check3({ ...o, factors: FACT, run: async (v) => {
        const r = await run(o.job(v));
        o.logs.push({ n: o.logs.length + 1, factor: FACT[i++], ...r }); render();
        await new Promise((res) => setTimeout(res, 600));
        return o.isGood(r);
      } });
    } finally { locked = false; setButtons(); }
  }

  function render() {
    const empty = "아직 실험 기록이 없습니다.";
    logTable($("log3"), logs3, [{ f: (r) => r.n, n: 1 }, { f: (r) => "×" + r.factor, n: 1 }, { f: (r) => r.lim.toFixed(3), n: 1 }, { f: (r) => r.dev.toFixed(1), n: 1 }, { f: (r) => pill(r.dev <= 1, "버팀", "꺾임") }], empty);
    logTable($("log4"), logs4, [{ f: (r) => r.n, n: 1 }, { f: (r) => r.a.toFixed(0), n: 1 }, { f: (r) => r.kp, n: 1 }, { f: (r) => deg(truth.M32 * r.a / r.kp).toFixed(2), n: 1 }, { f: (r) => r.dev.toFixed(2), n: 1 }], empty);
    logTable($("log5"), logs5, [{ f: (r) => r.n, n: 1 }, { f: (r) => "×" + r.factor, n: 1 }, { f: (r) => r.a.toFixed(1), n: 1 }, { f: (r) => r.dev.toFixed(1), n: 1 }, { f: (r) => pill(r.dev <= 0.5, "그대로", "끌려감") }], empty);
    $("p-tau").textContent = okNum(state.predTau) ? state.predTau + " N·m" : "아직 없음 (2단계에서 먼저 계산)";
    if (state.okPred) { $("c1").classList.add("done"); $("c2").classList.add("done"); }
    if (state.okChk) $("c3").classList.add("done");
    if (state.okAng && state.okQuiz) $("c4").classList.add("done");
    if (state.okChk5) $("c5").classList.add("done");
  }
  const say = (id, cls, html) => { const fb = $(id); fb.hidden = false; fb.className = "fb " + cls; fb.innerHTML = html; };

  // ---- 2단계 ----
  $("btn-pred-tau").addEventListener("click", () => {
    if (!lab) return;
    const v = parseFloat($("pred-tau").value), own = truth.own * A0;
    state.predTau = isFinite(v) ? v : null; save();
    const hint = isFinite(v) && Math.abs(v - own) / own <= TOL ? "r3을 제곱했네요. 하나는 어깨까지의 거리 r2여야 합니다."
      : "부분마다 m × r2 × r3을 구해 모두 더한 뒤, 가속도 10을 곱했는지 확인하세요.";
    if (OmxLab.checkPrediction($("fb-pred-tau"), v, truth.M32 * A0, TOL, "N·m", "3단계에서 실험으로 확인해 보세요.", hint)) { state.okPred = 1; save(); }
    render();
  });
  // ---- 3단계 ----
  $("btn-chk").addEventListener("click", async () => {
    if (!okNum(state.predTau)) { say("fb-chk", "no", "2단계에서 토크를 먼저 예측하세요."); return; }
    if (state.predTau > 1.2) { say("fb-chk", "no", "너무 큽니다. 중력을 버티는 토크까지 더하면 XL430 최대 토크 1.5 N·m를 넘습니다."); return; }
    const r = await check({ pred: state.predTau, lowGood: false, good: "버팁니다", bad: "꺾입니다", fb: $("fb-chk"), logs: logs3,
      round: (v) => Math.round(v * 10000) / 10000, fmt: (v) => v.toFixed(3) + " N·m",
      job: (lim) => ({ a: A0, lim, mark: 1 }), isGood: (x) => x.dev <= 1, hint: "τ3 = Σ m·r2·r3 × 가속도 입니다." });
    if (r.ok) { state.okChk = 1; save(); render(); }
  });
  // ---- 4단계 ----
  $("btn-ang").addEventListener("click", async () => {
    const v = parseFloat($("pred-ang").value);
    if (!okNum(v)) { say("fb-ang", "no", "꺾일 각도를 ° 단위로 먼저 입력하세요."); return; }
    state.predAng = v; save();
    const r = await run({ a: A0, kp: KP4, mark: v });
    logs4.push({ n: logs4.length + 1, ...r });
    const ok = Math.abs(v - r.dev) / r.dev <= 0.1, asRad = Math.abs(v - rad(r.dev)) / rad(r.dev) <= 0.15;
    say("fb-ang", ok ? "ok" : "no", `잰 각도 ${r.dev.toFixed(2)}°, 내 예측 ${v}°. ` + (ok ? "예측이 맞습니다. 실제 서보도 Kp가 약하면 어깨를 급히 움직일 때마다 손끝이 이렇게 흔들립니다."
      : asRad ? "라디안 값 그대로입니다. 57.3을 곱해 °로 바꾸세요." : "2단계의 토크를 Kp로 나눈 뒤 57.3을 곱했는지 확인하세요."));
    if (ok) { state.okAng = 1; save(); }
    render();
  });
  $("btn-run").addEventListener("click", async () => {
    const a = +aEl.value, kp = +kEl.value, r = await run({ a, kp, mark: deg(truth.M32 * a / kp) });
    logs4.push({ n: logs4.length + 1, ...r }); render();
  });
  $("quiz").addEventListener("change", (e) => {
    if (e.target.value === "b") {
      say("fb-quiz", "ok", "맞습니다. 가속도의 방향이 바뀌면 토크의 방향도 바뀝니다. 버스가 급정거하면 몸이 앞으로 쏠리는 것과 같습니다. 그래서 팔을 빨리 움직였다 세우면 끝에서 손이 출렁입니다.");
      state.okQuiz = 1; save(); render();
    } else say("fb-quiz", "no", "τ3 = M32 × 어깨 가속도입니다. 감속할 때 가속도의 방향이 어느 쪽인지 생각해 보세요.");
  });
  // ---- 5단계 ----
  $("btn-chk5").addEventListener("click", async () => {
    const v = parseFloat($("pred-a5").value);
    if (!okNum(v)) { say("fb-chk5", "no", "가속도를 rad/s² 단위로 먼저 입력하세요."); return; }
    if (v > 13) { say("fb-chk5", "no", "13 rad/s²를 넘으면 ×1.1 실험에서 어깨 서보의 속도 한계를 넘습니다. 식을 다시 확인해 보세요."); return; }
    state.predA5 = v; save();
    const r = await check({ pred: v, lowGood: true, good: "그대로 있습니다", bad: "끌려갑니다", fb: $("fb-chk5"), logs: logs5,
      round: (x) => Math.round(x * 10) / 10, fmt: (x) => x.toFixed(1) + " rad/s²",
      job: (a) => ({ a, T: 0.2, free: true, fric: true, mark: 0.5 }), isGood: (x) => x.dev <= 0.5, hint: "가속도 = 마찰 ÷ M32 입니다. M32는 2단계에서 구한 Σ m·r2·r3입니다." });
    if (r.ok) {
      state.okChk5 = 1; save(); render();
      $("fb-chk5").innerHTML += ` 빈손으로 천천히 움직이면 마찰이 관절 결합을 가려 줍니다. 물체를 들면 M32가 커져서 더 낮은 가속도에서도 끌려갑니다.`;
    }
  });

  const tb = $("linktbl");
  tb.addEventListener("click", (e) => { const tr = e.target.closest("tr.pick"); if (tr && lab && !busy && !locked) setPick(+tr.dataset.i); });
  tb.addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr.pick");
    if (tr && lab && !busy && !locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setPick(+tr.dataset.i); }
  });
  for (const [id, k] of [["pred-tau", "predTau"], ["pred-ang", "predAng"], ["pred-a5", "predA5"]]) if (state[k] != null) $(id).value = state[k];
  render();

  OmxLab.start({ home: POSE, camera: { pos: [0.18, -0.72, 0.3], target: [0.17, 0, 0.14] } }).then((l) => {
    lab = l;
    const m = lab.model;
    m.dof_solimp[Q.j3 * 5] = m.dof_solimp[Q.j3 * 5 + 1] = 0.9999;   // 마찰로 멈춘 관절이 조금씩 미끄러지지 않게
    computeTruth(); fillTables(); showPose();
    lab.onBusy((b) => { busy = b; setButtons(); });
    setButtons(); $("btn-pred-tau").disabled = false;
    const tau = (a) => () => `${lab.posing ? "—" : Math.abs(lab.data.actuator_force[a]).toFixed(2)}<small> / ${m.actuator_forcerange[a * 2 + 1]} N·m</small>`;
    lab.readouts($("gauge"), [
      { k: "팔꿈치 꺾인 각도", v: () => `${deg(lab.data.qpos[Q.j3] - POSE[Q.j3]).toFixed(1)}<small>°</small>` },
      { k: "joint3이 더 낸 토크", v: () => extra == null ? "—" : `${Math.abs(extra).toFixed(3)}<small> N·m</small>` },
      { k: "어깨 속도", v: () => `${(Math.abs(lab.data.qvel[Q.j2]) * 60 / (2 * Math.PI)).toFixed(0)}<small> / 61 rpm</small>` },
      { k: "joint2 토크 / 한계", v: tau(A.j2) },
      { k: "joint3 토크 / 한계", v: tau(A.j3) },
    ]);
    lab.onFrame(() => plot.draw());
  }).catch((e) => { console.error(e); });
})();
