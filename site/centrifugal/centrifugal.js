/* centrifugal · 원심력은 무시해도 될까 — C(q,q̇)·q̇ 중 원심력: joint1 이 ω 로 돌 때 joint2 토크 = ω²·Σm·x·z
 *
 * 자세: 일직선으로 편 팔을 45° 위로 (joint2 25°, joint3 −70°). 수평(joint2 70°)이면 z ≈ 0 이라 원심 토크가 거의 없음.
 * joint1: 토크 모터로 속도 제어. 토크 한계 1.5·(1 − ω/6.39) (XL430 토크-속도 직선), 마찰 0.1 켬. −110° 에서 출발해 0.8초 (50 rpm 이면 약 210° 회전).
 * joint2~5: 원래 위치 제어(중력 처짐은 목표에 미리 더함), 마찰·joint2 damping 끔.
 * 학생 식: 링크를 점질량으로 봄 (Σm·x·z 0.00769, MuJoCo 0.00784, 2% 차이). 채점은 MuJoCo 값 ±5%.
 * 확인한 값 (MuJoCo, 2026-12-26): 중력 0.394, 원심 50 rpm 0.215 N·m (중력의 54%), 10 rpm 2%, 61 rpm 81%, 같아지는 속도 약 68 rpm(서보 최고 61 넘음).
 *   수평·50 rpm 은 0.009 N·m. 합 0.605: ×0.9 떨어짐 / ×1.1 버팀. 200 g: 45.6 rpm (×0.9 버팀 / ×1.1 떨어짐).
 */
(() => {
  "use strict";
  const { $, Q, A, B, GRAV, deg, rad, logTable, pill } = OmxLab;
  const P45 = { [Q.j2]: rad(25), [Q.j3]: rad(-70) }, FLAT = { [Q.j2]: rad(70), [Q.j3]: rad(-70) };
  const TS = 1.5, W0 = 61 * 2 * Math.PI / 60, R0 = 50, M5 = 0.2, DUR = 0.8, START = rad(-110), DROP = 3, TOL = 0.05, FACT = [0.9, 1, 1.1];
  const BTN = ["btn-chk", "btn-m10", "btn-m50", "btn-h50", "btn-chk5"];
  OmxLab.shell("centrifugal");
  const box = OmxLab.store("omx-lab-centrifugal"), state = box.get(), save = () => box.set(state);
  const logs3 = [], logs4 = [], logs5 = [];
  let lab = null, rows = [], ee = null, truth = null, pick = -1, busy = false, locked = false, q2ref = P45[Q.j2];
  const om = (rpm) => rpm * 2 * Math.PI / 60, rpmOf = (w) => w * 60 / (2 * Math.PI);
  const okNum = (v) => v != null && isFinite(v) && v > 0;
  const setButtons = () => BTN.forEach((id) => { $(id).disabled = !lab || busy || locked; });

  const popt = { T: DUR, yRange: [0, 0.8], digits: 1,
    series: [{ name: "중력만", color: "--gravity", width: 1 }, { name: "내 예측", color: "--muted", dash: true }, { name: "실제 joint2", color: "--accent" }] };
  const plot = OmxLab.Plot($("plot"), popt);
  plot.legend($("plot-legend"));

  // 자세·물체 무게에서 joint2 가 버텨야 하는 중력 토크와, joint1 이 1 rad/s 로 돌 때의 원심 토크 (MuJoCo)
  function bias(pose, m) {
    const { mj, model, data } = lab;
    lab.resetPose(pose); lab.setPayload(m);
    mj.mj_forward(model, data); const g = Math.abs(data.qfrc_bias[Q.j2]);
    data.qvel[Q.j1] = 1; mj.mj_forward(model, data); const c = Math.abs(data.qfrc_bias[Q.j2]) - g;
    return { g, c };
  }
  function computeTruth() {
    const { model, data } = lab;
    truth = { p45: bias(P45, 0), flat: bias(FLAT, 0), load: bias(P45, M5) };
    lab.resetPose(P45);
    const bm = model.body_mass, xi = data.xipos, s = B.link2 * 3;
    const part = (name, link, ids) => {
      const m = ids.reduce((a, b) => a + bm[b], 0), c = [0, 2].map((k) => ids.reduce((a, b) => a + bm[b] * xi[b * 3 + k], 0) / m);
      return { name, link, ids, m, x: c[0] - data.xpos[s], z: c[1] - data.xpos[s + 2] };
    };
    rows = [part("위팔", "link2", [B.link2]), part("아래팔", "link3", [B.link3]), part("손목", "link4", [B.link4]), part("그리퍼", "link5", [B.link5]), part("손가락 2개", "link6+7", [B.link6, B.link7])];
    ee = { x: data.xpos[B.ee * 3] - data.xpos[s], z: data.xpos[B.ee * 3 + 2] - data.xpos[s + 2] };
  }
  // 학생 식: 부분 표에서 Σm·x, Σm·x·z
  function student(m) {
    const mx = rows.reduce((s, r) => s + r.m * r.x, 0) + m * ee.x, mxz = rows.reduce((s, r) => s + r.m * r.x * r.z, 0) + m * ee.x * ee.z;
    return { mx, mxz, g: GRAV * mx };
  }

  function fillTables() {
    $("linktbl").innerHTML = rows.map((r, i) =>
      `<tr class="pick" data-i="${i}" tabindex="0" aria-pressed="false" title="${r.link}"><td>${r.name}</td><td class="n">${r.m.toFixed(4)}</td><td class="n">${r.x.toFixed(4)}</td><td class="n">${r.z.toFixed(4)}</td></tr>`).join("");
    const a = student(0), b = student(M5), w = om(R0), w5 = Math.sqrt((TS - b.g) / b.mxz), t = truth.p45;
    $("sol").innerHTML = "Σ m·x<br>" + rows.map((r) => `${r.m.toFixed(4)} × ${r.x.toFixed(4)} = ${(r.m * r.x).toFixed(6)}`).join("<br>") +
      `<br>중력 토크 = 9.81 × ${a.mx.toFixed(5)} = <b>${a.g.toFixed(3)} N·m</b><br><br>Σ m·x·z<br>` +
      rows.map((r) => `${r.m.toFixed(4)} × ${r.x.toFixed(4)} × ${r.z.toFixed(4)} = ${(r.m * r.x * r.z).toFixed(6)}`).join("<br>") +
      `<br>원심 토크 = ${w.toFixed(2)}² × ${a.mxz.toFixed(5)} = <b>${(w * w * a.mxz).toFixed(3)} N·m</b>` +
      `<br><br><span style="color:var(--muted)">채점 기준은 링크의 크기까지 넣은 MuJoCo 값 ${t.g.toFixed(3)}, ${(w * w * t.c).toFixed(3)} N·m입니다. 손계산과 2% 안팎 차이라 맞음으로 판정됩니다.</span>`;
    const same = rpmOf(Math.sqrt(t.g / t.c)), pct = (n) => om(n) ** 2 * t.c / t.g * 100;
    $("ratiotbl").innerHTML = [[10, "무시해도 됨"], [30, ""], [50, ""], [61, "XL430 최고 속도 (힘을 안 쓸 때)"], [same, "중력과 같아지는 속도. 서보로는 못 냄"]].map(([n, note]) =>
      `<tr><td class="n">${n.toFixed(0)}</td><td class="n">${(om(n) ** 2 * t.c).toFixed(3)}</td><td class="n">${pct(n).toFixed(0)}%</td><td class="note">${note}</td></tr>`).join("");
    $("given5").innerHTML = `물체 m = 0.200 kg, x = ${ee.x.toFixed(4)} m, z = ${ee.z.toFixed(4)} m<br>2단계에서 구한 Σ m·x 와 Σ m·x·z 에 물체 몫을 더하세요.`;
    $("sol5").innerHTML = `중력 토크 = ${a.g.toFixed(3)} + 9.81 × 0.2 × ${ee.x.toFixed(4)} = ${b.g.toFixed(3)} N·m` +
      `<br>Σ m·x·z = ${a.mxz.toFixed(5)} + 0.2 × ${ee.x.toFixed(4)} × ${ee.z.toFixed(4)} = ${b.mxz.toFixed(5)}` +
      `<br>ω = √((1.5 − ${b.g.toFixed(3)}) ÷ ${b.mxz.toFixed(5)}) = ${w5.toFixed(2)} rad/s<br>= <b>${rpmOf(w5).toFixed(1)} rpm</b>`;
  }

  function showPose() { if (lab && lab.mode !== "run") { q2ref = P45[Q.j2]; lab.showPose(P45, "45° 든 자세"); } }
  function setPick(i) {   // i = -1: 해제
    pick = (i === pick) ? -1 : i;
    document.querySelectorAll("#linktbl tr.pick").forEach((tr) => {
      const on = +tr.dataset.i === pick; tr.classList.toggle("sel", on); tr.setAttribute("aria-pressed", on);
    });
    lab.showLever(pick >= 0 ? rows[pick].ids : null, B.link2);
    if (pick >= 0) showPose();
  }

  // ---- 실행: o = { rpm, lim: joint2 최대 토크, m: 손끝 물체, flat, pred: 점선[N·m] } → { drop: 내려간 각도[°], tau: 끝 0.3초 평균 토크, g } ----
  const run = (o) => new Promise((resolve) => {
    if (pick >= 0) setPick(-1);
    const pose = o.flat ? FLAT : P45, m = o.m || 0, w = om(o.rpm), lim = o.lim ?? TS, g = (o.flat ? truth.flat : m ? truth.load : truth.p45).g;
    let sum = 0, cnt = 0, drop = 0;
    q2ref = pose[Q.j2];
    popt.yRange = [0, m ? 1.6 : 0.8];
    plot.reset(DUR);
    lab.run({
      duration: DUR, speed: 1 / 3,
      setup(model, data) {
        lab.setPayload(m);
        lab.motor(A.j1);
        for (let j = 1; j < 5; j++) model.dof_frictionloss[j] = 0;   // joint1 마찰은 켜 둠
        model.dof_damping[Q.j1] = model.dof_damping[Q.j2] = 0;       // joint1 의 속도 손실은 토크-속도 직선으로 넣음
        for (const [i, v] of Object.entries(pose)) data.qpos[+i] = v;
        data.qpos[Q.j1] = START;
        lab.mj.mj_forward(model, data);
        for (const a of [A.j2, A.j3, A.j4, A.j5]) data.ctrl[a] = data.qpos[a] + data.qfrc_bias[a] / model.actuator_gainprm[a * 10];   // 중력 처짐 미리 보정
        model.actuator_forcerange[A.j2 * 2] = -lim; model.actuator_forcerange[A.j2 * 2 + 1] = lim;
      },
      control(t, data, model) {
        const v = data.qvel[Q.j1], cap = TS * Math.max(0, 1 - Math.abs(v) / W0);
        data.ctrl[A.j1] = Math.max(-TS, Math.min(cap, model.dof_frictionloss[Q.j1] + 2 * (w - v)));
      },
      sample(t, data) {
        const tau = Math.abs(data.actuator_force[A.j2]);
        drop = deg(data.qpos[Q.j2] - pose[Q.j2]);
        if (t > DUR - 0.3) { sum += tau; cnt++; }
        plot.push(t, [g, o.pred ?? NaN, tau]);
      },
      judge() { const fell = drop > DROP; return { drop, fell, tau: sum / cnt, g, state: fell ? "떨어짐" : "버팀", cls: fell ? "fall" : "hold" }; },
      done(r) { resolve({ ...o, ...r, lim }); },
    });
  });

  // 예측 ×0.9 / ×1 / ×1.1 을 이어서 실행. 멈춘 화면을 볼 수 있게 잠깐 쉼
  async function check(o) {
    let i = 0; locked = true; setButtons();
    try {
      return await OmxLab.check3({ ...o, good: "버팁니다", bad: "떨어집니다", factors: FACT, run: async (v) => {
        const r = await run(o.job(v));
        o.logs.push({ n: o.logs.length + 1, factor: FACT[i++], ...r }); render();
        await new Promise((res) => setTimeout(res, 600));
        return !r.fell;
      } });
    } finally { locked = false; setButtons(); }
  }

  const need = () => (okNum(state.predG) && okNum(state.predC) ? state.predG + state.predC : null);
  function render() {
    const empty = "아직 실험 기록이 없습니다.", res = { f: (r) => pill(!r.fell, "버팀", "떨어짐") };
    logTable($("log3"), logs3, [{ f: (r) => r.n, n: 1 }, { f: (r) => "×" + r.factor, n: 1 }, { f: (r) => r.lim.toFixed(3), n: 1 }, { f: (r) => r.drop.toFixed(1), n: 1 }, res], empty);
    logTable($("log4"), logs4, [{ f: (r) => r.n, n: 1 }, { f: (r) => (r.flat ? "수평" : "45°") }, { f: (r) => r.rpm, n: 1 }, { f: (r) => r.g.toFixed(3), n: 1 }, { f: (r) => r.tau.toFixed(3), n: 1 }, { f: (r) => (r.tau - r.g).toFixed(3), n: 1 }], empty);
    logTable($("log5"), logs5, [{ f: (r) => r.n, n: 1 }, { f: (r) => "×" + r.factor, n: 1 }, { f: (r) => r.rpm.toFixed(1), n: 1 }, { f: (r) => r.drop.toFixed(1), n: 1 }, res], empty);
    const s = need();
    $("p-sum").textContent = s ? `${state.predG} + ${state.predC} = ${s.toFixed(3)} N·m` : "아직 없음 (2단계에서 먼저 계산)";
    if (state.okG && state.okC) { $("c1").classList.add("done"); $("c2").classList.add("done"); }
    if (state.okChk) $("c3").classList.add("done");
    if (state.okMeas && state.okQuiz) $("c4").classList.add("done");
    if (state.okChk5) $("c5").classList.add("done");
  }
  const say = (id, cls, html) => { const fb = $(id); fb.hidden = false; fb.className = "fb " + cls; fb.innerHTML = html; };

  // ---- 2단계 ----
  $("btn-pred-g").addEventListener("click", () => {
    if (!lab) return;
    const v = parseFloat($("pred-g").value);
    state.predG = isFinite(v) ? v : null;
    state.okG = OmxLab.checkPrediction($("fb-pred-g"), v, truth.p45.g, TOL, "N·m", "", "부분마다 m × x를 구해 모두 더한 뒤 9.81을 곱하세요.") ? 1 : 0;
    save(); render();
  });
  $("btn-pred-c").addEventListener("click", () => {
    if (!lab) return;
    const v = parseFloat($("pred-c").value), t = om(R0) ** 2 * truth.p45.c, near = (x) => isFinite(v) && Math.abs(v - x) / x <= TOL;
    state.predC = isFinite(v) ? v : null;
    const hint = near(R0 ** 2 * truth.p45.c) ? "rpm을 그대로 넣었네요. 5.24 rad/s로 바꿔 넣으세요." : near(om(R0) * truth.p45.c) ? "ω를 제곱했는지 확인하세요."
      : "부분마다 m × x × z를 구해 모두 더한 뒤 5.24²을 곱하세요.";
    state.okC = OmxLab.checkPrediction($("fb-pred-c"), v, t, TOL, "N·m", "3단계에서 실험으로 확인해 보세요.", hint) ? 1 : 0;
    save(); render();
  });
  // ---- 3단계 ----
  $("btn-chk").addEventListener("click", async () => {
    const s = need();
    if (!s) { say("fb-chk", "no", "2단계에서 두 토크를 먼저 예측하세요."); return; }
    if (s * 1.1 > TS) { say("fb-chk", "no", "×1.1이 XL430 최대 토크 1.5 N·m를 넘습니다. 2단계 식을 다시 확인해 보세요."); return; }
    const r = await check({ pred: s, lowGood: false, fb: $("fb-chk"), logs: logs3, round: (v) => Math.round(v * 1000) / 1000, fmt: (v) => v.toFixed(3) + " N·m",
      job: (lim) => ({ rpm: R0, lim, pred: s }), hint: "필요한 토크 = 중력 토크 + 원심 토크입니다." });
    if (r.ok) { state.okChk = 1; save(); render(); $("fb-chk").innerHTML += ` 중력만 계산한 ${truth.p45.g.toFixed(3)} N·m로 서보를 골랐다면 돌리는 순간 무너졌을 것입니다.`; }
  });
  // ---- 4단계 ----
  const measure = async (o) => {
    const r = await run(o); logs4.push({ n: logs4.length + 1, ...r });
    const up = r.tau - r.g, p = up / r.g * 100;
    say("fb-meas", "", `${o.flat ? "수평" : "45°"}, ${o.rpm} rpm: 원심력 때문에 ${up.toFixed(3)} N·m 늘었습니다. 중력 토크의 ${p.toFixed(0)}%입니다. ` +
      (o.flat ? "50 rpm인데도 거의 늘지 않았습니다." : o.rpm <= 10 ? "이 속도라면 무시해도 됩니다." : "이 속도에서는 무시하면 안 됩니다."));
    state.meas = { ...(state.meas || {}), [o.flat ? "h50" : "m" + o.rpm]: 1 };
    if (state.meas.m10 && state.meas.m50 && state.meas.h50) state.okMeas = 1;
    save(); render();
  };
  $("btn-m10").addEventListener("click", () => measure({ rpm: 10 }));
  $("btn-m50").addEventListener("click", () => measure({ rpm: 50 }));
  $("btn-h50").addEventListener("click", () => measure({ rpm: 50, flat: true }));
  $("quiz").addEventListener("change", (e) => {
    if (e.target.value === "b") {
      say("fb-quiz", "ok", "맞습니다. 수평이면 무게가 어깨와 같은 높이라 z ≈ 0입니다. 원심력은 팔을 바깥으로 당기기만 하고 어깨를 돌리지 못합니다. 그래서 원심력을 무시해도 되는지는 <b>속도와 자세</b>를 함께 봐야 합니다.");
      state.okQuiz = 1; save(); render();
    } else say("fb-quiz", "no", e.target.value === "a" ? "원심력 m·x·ω²은 x가 클수록 오히려 커집니다. 그 힘이 어깨를 어느 방향으로 당기는지 생각해 보세요."
      : "중력은 아래로, 원심력은 옆으로 작용해서 서로 상쇄하지 않습니다. 식의 z를 보세요.");
  });
  // ---- 5단계 ----
  $("btn-chk5").addEventListener("click", async () => {
    const v = parseFloat($("pred-r5").value);
    if (!okNum(v)) { say("fb-chk5", "no", "속도를 rpm 단위로 먼저 입력하세요."); return; }
    if (v < 8) { say("fb-chk5", "no", "너무 느립니다. rad/s 값을 넣었다면 60 ÷ 2π(9.55)를 곱해 rpm으로 바꾸세요."); return; }
    if (v > 51) { say("fb-chk5", "no", "51 rpm을 넘으면 ×1.1 실험에서 마찰이 있는 XL430이 낼 수 있는 속도를 넘습니다. 식을 다시 확인해 보세요."); return; }
    state.predR5 = v; save();
    const r = await check({ pred: v, lowGood: true, fb: $("fb-chk5"), logs: logs5, round: (x) => Math.round(x * 10) / 10, fmt: (x) => x.toFixed(1) + " rpm",
      job: (rpm) => ({ rpm, m: M5, pred: TS }), hint: "1.5에서 중력 토크를 뺀 나머지를 Σ m·x·z로 나누고 제곱근을 구하세요. 물체 몫을 두 곳에 모두 더해야 합니다." });
    if (r.ok) { state.okChk5 = 1; save(); render(); $("fb-chk5").innerHTML += ` 멈춰 있을 때는 ${truth.load.g.toFixed(2)} N·m만 필요해서 문제없던 물체입니다.`; }
  });

  const tb = $("linktbl");
  tb.addEventListener("click", (e) => { const tr = e.target.closest("tr.pick"); if (tr && lab && !busy && !locked) setPick(+tr.dataset.i); });
  tb.addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr.pick");
    if (tr && lab && !busy && !locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setPick(+tr.dataset.i); }
  });
  for (const [id, k] of [["pred-g", "predG"], ["pred-c", "predC"], ["pred-r5", "predR5"]]) if (state[k] != null) $(id).value = state[k];
  render();

  OmxLab.start({ home: P45, camera: { pos: [0.55, -0.85, 0.5], target: [0.05, 0, 0.19] } }).then((l) => {
    lab = l;
    computeTruth(); fillTables(); showPose();
    lab.onBusy((b) => { busy = b; setButtons(); });
    setButtons(); $("btn-pred-g").disabled = $("btn-pred-c").disabled = false;
    lab.readouts($("gauge"), [
      { k: "joint1 속도", v: () => `${rpmOf(Math.abs(lab.data.qvel[Q.j1])).toFixed(0)}<small> / 61 rpm</small>` },
      { k: "joint2 토크 / 한계", v: () => `${lab.posing ? "—" : Math.abs(lab.data.actuator_force[A.j2]).toFixed(2)}<small> / ${+lab.model.actuator_forcerange[A.j2 * 2 + 1].toFixed(2)} N·m</small>` },
      { k: "어깨가 내려간 각도", v: () => `${Math.max(0, deg(lab.data.qpos[Q.j2] - q2ref)).toFixed(1)}<small>°</small>` },
    ]);
    lab.onFrame(() => plot.draw());
  }).catch((e) => { console.error(e); });
})();
