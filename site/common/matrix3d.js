/* 피지컬AI 실험실 · 행렬 3D 보기 (window.OmxMatrix3D)
 * 세 축(x 빨강, y 초록, z 파랑) 화살표가 "전"에서 "후"로 움직이는 모습을 그린다.
 * - math: 회전 판정, 축·각, 행렬 → 3D 자세(frame)·점(point), 중간 자세(interp, local)
 * - view(el): show(spec) 로 그림. 끌어서 시점 돌리기, 다시 보기
 * 계산기(matrix.js)와 녹화용 도화지에서 같이 쓴다. 화면 문구·계산 규칙은 docs/2026-12-02-matrix-calculator-design.md
 */
(function () {
  "use strict";
  const I3 = () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const mul3 = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const T3 = (A) => [0, 1, 2].map((j) => [A[0][j], A[1][j], A[2][j]]);
  const mv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const lerp = (a, b, u) => a + (b - a) * u;

  const math = {};
  // 회전행렬: 세 열이 길이 1·서로 직각 (RᵀR = I), 뒤집히지 않음 (det = +1)
  math.isRot = function (R) {
    if (!R) return false;
    const P = mul3(T3(R), R);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (Math.abs(P[i][j] - (i === j ? 1 : 0)) > 1e-6) return false;
    return Math.abs(det3(R) - 1) < 1e-6;
  };
  // 회전행렬 → 회전축(길이 1)과 각도(라디안, 0~π)
  math.axisAngle = function (R) {
    const c = Math.min(1, Math.max(-1, (R[0][0] + R[1][1] + R[2][2] - 1) / 2));
    const ang = Math.acos(c);
    if (ang < 1e-9) return { axis: [0, 0, 1], angle: 0 };
    if (Math.PI - ang < 1e-6) {  // 180°: 대각선에서 축을 구함
      const d = [(R[0][0] + 1) / 2, (R[1][1] + 1) / 2, (R[2][2] + 1) / 2].map((v) => Math.max(0, v));
      const k = d.indexOf(Math.max(...d)), a = [0, 0, 0];
      a[k] = Math.sqrt(d[k]);
      for (let j = 0; j < 3; j++) if (j !== k) a[j] = (R[k][j] + R[j][k]) / (4 * a[k]);
      const n = Math.hypot(...a);
      return { axis: a.map((v) => v / n), angle: Math.PI };
    }
    const s = 2 * Math.sin(ang);
    return { axis: [(R[2][1] - R[1][2]) / s, (R[0][2] - R[2][0]) / s, (R[1][0] - R[0][1]) / s], angle: ang };
  };
  // 축·각 → 회전행렬 (로드리게스 공식)
  math.rot = function (a, t) {
    const c = Math.cos(t), s = Math.sin(t), C = 1 - c, [x, y, z] = a;
    return [
      [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
      [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
      [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
    ];
  };
  // 숫자 행렬 → 3D 자세 {R 3×3, t 위치}. 2×2 는 z 를 그대로 둔 평면 회전, 4×4 는 마지막 열이 위치
  math.frame = function (M) {
    const n = M.length, m = M[0] ? M[0].length : 0;
    if (n !== m || n < 2 || n > 4) return null;
    const R = I3();
    for (let i = 0; i < Math.min(n, 3); i++) for (let j = 0; j < Math.min(n, 3); j++) R[i][j] = M[i][j];
    return { R, t: n === 4 ? [M[0][3], M[1][3], M[2][3]] : [0, 0, 0] };
  };
  // 숫자 행렬 → 점 (2×1, 3×1, 4×1)
  math.point = function (M) {
    const n = M.length;
    if (n < 2 || n > 4 || !M.every((r) => r.length === 1)) return null;
    return [M[0][0], M[1][0], n >= 3 ? M[2][0] : 0];
  };
  math.apply = (f, p) => mv(f.R, p).map((v, i) => v + f.t[i]);
  const ID = () => ({ R: I3(), t: [0, 0, 0] });
  // from → to 중간 자세 (방 기준). 둘 다 회전이면 같은 축으로 고르게 돌고, 아니면 칸마다 직선으로
  math.interp = function (from, to, u) {
    if (u >= 1) return { R: to.R.map((r) => r.slice()), t: to.t.slice() };
    const t = from.t.map((v, i) => lerp(v, to.t[i], u));
    if (math.isRot(from.R) && math.isRot(to.R)) {
      const aa = math.axisAngle(mul3(to.R, T3(from.R)));
      return { R: mul3(math.rot(aa.axis, aa.angle * u), from.R), t };
    }
    return { R: from.R.map((r, i) => r.map((v, j) => lerp(v, to.R[i][j], u))), t };
  };
  // A 자세에서 자기 축으로 B 만큼 (로봇 기준): A · B(u)
  math.local = function (A, B, u) {
    const b = math.interp(ID(), B, u);
    return { R: mul3(A.R, b.R), t: mv(A.R, b.t).map((v, i) => v + A.t[i]) };
  };
  math.det3 = det3;

  // ---------------------------------------------------------------- 화면
  const COL = ["#D85A30", "#1D9E75", "#378ADD"], AX = ["x", "y", "z"];
  const SVGNS = "http://www.w3.org/2000/svg";
  const f2 = (v) => { const r = Math.round(v * 100) / 100; return String(Object.is(r, -0) ? 0 : r).replace("-", "−"); };
  const near = (a, b) => Math.abs(a - b) < 1e-6;

  // 회전을 말로: "x 축 기준 30°" / "축 (0.58, 0.58, 0.58) 기준 120°"
  function describe(R, who) {
    if (!math.isRot(R)) {
      const d = det3(R);
      if (Math.abs(d) < 1e-9) return "회전 아님: 납작해짐 (det 0)";
      return "회전 아님: 길이·각도가 바뀜 (det " + f2(d) + ")";
    }
    const aa = math.axisAngle(R);
    if (aa.angle < 1e-9) return "회전 없음 (0°)";
    const deg = Math.round(aa.angle * 180 / Math.PI * 10) / 10;
    for (let k = 0; k < 3; k++) {
      if (near(Math.abs(aa.axis[k]), 1)) return (who === "robot" ? "로봇의 " + AX[k] + " 축(" + ["빨강", "초록", "파랑"][k] + ")" : (who === "room" ? "방의 " : "") + AX[k] + " 축") + " 기준 " + (aa.axis[k] < 0 ? "−" : "") + deg + "°";
    }
    return (who === "robot" ? "로봇 기준 " : "") + "축 (" + aa.axis.map(f2).join(", ") + ") 기준 " + deg + "°";
  }

  function view(el, opts) {
    opts = opts || {};
    const box = document.createElement("div");
    box.className = "mx3";
    box.innerHTML =
      '<svg class="mx3-svg" viewBox="0 0 400 300" role="img" aria-label="3D 축 그림 (끌어서 돌리기)"></svg>' +
      '<div class="mx3-legend"></div><div class="mx3-msg" role="status"></div>';
    el.appendChild(box);
    const svg = box.querySelector("svg"), legend = box.querySelector(".mx3-legend"), msgEl = box.querySelector(".mx3-msg");
    let az = 35 * Math.PI / 180, el3 = 22 * Math.PI / 180;
    let spec = null, key = "", u = 1, raf = 0, endT = 0, trail = [];
    const DUR = opts.duration || 1300;

    function pj(p, S) {
      const r = [-Math.sin(az), Math.cos(az), 0];
      const w = [-Math.sin(el3) * Math.cos(az), -Math.sin(el3) * Math.sin(az), Math.cos(el3)];
      return [200 + S * (p[0] * r[0] + p[1] * r[1]), 165 - S * (p[0] * w[0] + p[1] * w[1] + p[2] * w[2])];
    }
    const add = (a, b) => a.map((v, i) => v + b[i]);
    const cols = (R) => [0, 1, 2].map((j) => [R[0][j], R[1][j], R[2][j]]);
    function el2(tag, at) { const e = document.createElementNS(SVGNS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; }
    function line(a, b, S, at) { const A = pj(a, S), B = pj(b, S); return el2("line", Object.assign({ x1: A[0], y1: A[1], x2: B[0], y2: B[1] }, at)); }
    function text(p, s, S, cls, col) { const q = pj(p, S); const t = el2("text", { x: q[0], y: q[1], class: cls, "text-anchor": "middle" }); if (col) t.setAttribute("style", "fill:" + col); t.textContent = s; return t; }

    function current() {
      if (!spec) return null;
      return spec.at(u);
    }
    function scale() {
      let e = 1;
      const grow = (p) => { e = Math.max(e, Math.hypot(...p)); };
      if (spec.kind === "frame") [spec.before, spec.after].forEach((f) => { cols(f.R).forEach((c) => grow(add(f.t, c))); grow(f.t); });
      else [spec.before.p, spec.after.p].forEach(grow);
      return 112 / e;
    }

    function draw() {
      svg.innerHTML = "";
      svg.style.display = spec ? "" : "none";  // 그릴 게 없으면 빈 상자 대신 안내 문구만
      svg.appendChild(el2("defs", {})).innerHTML = '<marker id="mx3-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M2 1L8 5L2 9" fill="none" stroke="context-stroke" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>';
      if (!spec) return;
      const S = scale(), O = [0, 0, 0];
      for (let k = 0; k < 3; k++) {  // 방에 고정된 축 (흐린 회색)
        const e = [0, 0, 0]; e[k] = 1;
        svg.appendChild(line(O, e.map((v) => v * 1.25), S, { class: "mx3-world" }));
        svg.appendChild(text(e.map((v) => v * 1.36), AX[k], S, "mx3-wl"));
      }
      trail.forEach((tr, j) => {
        if (tr.length < 2) return;
        svg.appendChild(el2("polyline", { points: tr.map((p) => pj(p, S).join(",")).join(" "), class: "mx3-trail", stroke: spec.kind === "point" ? "#7F77DD" : COL[j] }));
      });
      const cur = current();
      if (spec.change && math.isRot(spec.change)) {  // 실제로 도는 축 (로봇 기준이면 A 자세의 축)
        const aa = math.axisAngle(spec.change);
        if (aa.angle > 1e-9) {
          const f = spec.about || { R: I3(), t: [0, 0, 0] }, a = mv(f.R, aa.axis);
          const p0 = f.t.map((v, i) => v - a[i] * 1.3), p1 = f.t.map((v, i) => v + a[i] * 1.3);
          svg.appendChild(line(p0, p1, S, { class: "mx3-rotax" }));
          svg.appendChild(text(f.t.map((v, i) => v + a[i] * 1.45), "회전축", S, "mx3-rl"));
        }
      }
      if (spec.kind === "frame") {
        const b = spec.before;
        cols(b.R).forEach((c, j) => svg.appendChild(line(b.t, add(b.t, c), S, { class: "mx3-before", stroke: COL[j], "marker-end": "url(#mx3-arrow)" })));
        cols(cur.R).forEach((c, j) => {
          const tip = add(cur.t, c);
          svg.appendChild(line(cur.t, tip, S, { class: "mx3-after", stroke: COL[j], "marker-end": "url(#mx3-arrow)" }));
          const q = pj(tip, S); svg.appendChild(el2("circle", { cx: q[0], cy: q[1], r: 3.5, fill: COL[j] }));
          const lp = add(cur.t, c.map((v) => v * 1.22));
          svg.appendChild(text(lp, u >= 1 ? (j + 1) + "열 (" + c.map(f2).join(", ") + ")" : AX[j], S, "mx3-lbl", COL[j]));
        });
        if (Math.hypot(...cur.t) > 1e-9) { const q = pj(cur.t, S); svg.appendChild(el2("circle", { cx: q[0], cy: q[1], r: 3, class: "mx3-org" })); }
      } else {
        const p0 = spec.before.p, p = cur.p;
        svg.appendChild(line(O, p0, S, { class: "mx3-before mx3-pt" }));
        const a = pj(p0, S); svg.appendChild(el2("circle", { cx: a[0], cy: a[1], r: 4.5, class: "mx3-p0" }));
        svg.appendChild(text(p0.map((v) => v * 1.18), "B", S, "mx3-lbl"));
        svg.appendChild(line(O, p, S, { class: "mx3-after", stroke: "#7F77DD", "marker-end": "url(#mx3-arrow)" }));
        const q = pj(p, S); svg.appendChild(el2("circle", { cx: q[0], cy: q[1], r: 5, fill: "#7F77DD" }));
        svg.appendChild(text(p.map((v) => v * 1.18), u >= 1 ? "A·B (" + p.map(f2).join(", ") + ")" : "", S, "mx3-lbl", "#7F77DD"));
      }
      const o = pj(O, S); svg.appendChild(el2("circle", { cx: o[0], cy: o[1], r: 2.5, class: "mx3-o" }));
    }

    function drawLegend() {
      legend.innerHTML = "";
      if (!spec) return;
      const L = spec.labels, row = (cls, t) => { const d = document.createElement("div"); d.className = "mx3-row"; d.innerHTML = '<span class="mx3-sw ' + cls + '"></span>'; d.appendChild(document.createTextNode(t)); legend.appendChild(d); };
      row("sw-after", "진한 화살표 = " + L.after);
      row("sw-before", "흐린 점선 = " + L.before);
      row("sw-by", L.by + (spec.change ? " — " + describe(spec.change, spec.about ? "robot" : "room") : ""));
    }

    function tick(t0) {
      return (now) => {
        u = Math.min(1, (now - t0) / DUR);
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const c = spec.at(e);
        if (spec.kind === "frame") cols(c.R).forEach((v, j) => trail[j].push(add(c.t, v))); else trail[0].push(c.p);
        u = u >= 1 ? 1 : e;
        draw();
        if (u < 1) raf = requestAnimationFrame(tick(t0)); else stop();
      };
    }
    function stop() { cancelAnimationFrame(raf); clearTimeout(endT); raf = 0; }
    function play() {
      stop();
      trail = [[], [], []];
      const still = (opts.reduce !== false && window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (!spec || still) { u = 1; draw(); return; }
      u = 0; draw();
      raf = requestAnimationFrame(tick(performance.now()));
      endT = setTimeout(() => { if (u < 1) { stop(); u = 1; draw(); } }, DUR + 120);  // 화면이 가려져 그리기가 멈춰도 끝 상태로
    }

    // spec = {kind:"frame"|"point", before, after, at(u), change(3×3)?, labels:{before, by, after}} 또는 {msg}
    function show(s) {
      if (!s || s.msg) {
        stop(); spec = null; key = "";
        msgEl.textContent = s && s.msg ? s.msg : ""; draw(); drawLegend(); return;
      }
      msgEl.textContent = "";
      const k = JSON.stringify([s.kind, s.before, s.after, s.labels]);
      spec = s; drawLegend();
      if (k === key) { if (!raf) draw(); return; }
      key = k; play();
    }

    let drag = null;
    svg.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY, az, el3]; svg.setPointerCapture(e.pointerId); });
    svg.addEventListener("pointermove", (e) => {
      if (!drag) return;
      az = drag[2] - (e.clientX - drag[0]) * 0.01;
      el3 = Math.max(-1.4, Math.min(1.4, drag[3] + (e.clientY - drag[1]) * 0.01));
      if (!raf) draw();
    });
    const up = () => { drag = null; };
    svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);

    return {
      root: box, show, replay: play,
      state: () => (spec ? { kind: spec.kind, before: spec.before, after: spec.after, cur: current(), at: spec.at, rot: spec.change ? math.isRot(spec.change) : null, u } : { msg: msgEl.textContent }),
      destroy() { stop(); box.remove(); },
    };
  }

  window.OmxMatrix3D = { math, view, describe };
})();
