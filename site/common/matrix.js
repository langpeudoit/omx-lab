/* 피지컬AI 실험실 · 행렬 계산기 (window.OmxMatrix)
 * math: 화면과 상관없는 계산 코어. 칸 식은 OmxCalc.evaluate 로 계산(각도 DEG/RAD 설정 따름).
 * 곱(단계별 포함), 행렬식(1~4), 전치, 단위행렬·회전·이동 채우기, 숫자 표시(fmt)
 */
(function () {
  "use strict";

  const math = {};

  // 칸 글자(문자열 표) → 숫자 표. 빈 칸은 0. 오류는 "A 2행 3열: …" + err.cell = [i, j]
  math.parse = function (name, cells, opts) {
    const deg = !opts || opts.deg !== false;
    return cells.map((row, i) => row.map((src, j) => {
      const s = String(src == null ? "" : src);
      if (s.trim() === "") return 0;
      try { return window.OmxCalc.evaluate(s, { deg }); }
      catch (e) {
        const err = new Error(name + " " + (i + 1) + "행 " + (j + 1) + "열: " + e.message);
        err.cell = [i, j];
        throw err;
      }
    }));
  };

  function checkMul(A, B) {
    if (A[0].length !== B.length) {
      throw new Error("A 의 열 수(" + A[0].length + ")와 B 의 행 수(" + B.length + ")가 같아야 곱할 수 있습니다");
    }
  }

  // 곱 한 칸마다 항(a·b=p)과 합. 행 우선 순서
  math.mulSteps = function (A, B) {
    checkMul(A, B);
    const steps = [];
    for (let i = 0; i < A.length; i++) {
      for (let j = 0; j < B[0].length; j++) {
        const terms = [];
        let sum = 0;
        for (let k = 0; k < B.length; k++) {
          const a = A[i][k], b = B[k][j], p = a * b;
          terms.push({ a, b, p });
          sum += p;
        }
        steps.push({ i, j, terms, sum });
      }
    }
    return steps;
  };

  math.mul = function (A, B) {
    const C = A.map(() => new Array(B[0].length).fill(0));
    for (const s of math.mulSteps(A, B)) C[s.i][s.j] = s.sum;
    return C;
  };

  function checkSquare(A) {
    if (A.some((r) => r.length !== A.length)) throw new Error("정사각 행렬만 행렬식을 구할 수 있습니다");
  }

  function minorOf(A, j) {
    return A.slice(1).map((r) => r.filter((_, c) => c !== j));
  }

  math.det = function (A) {
    checkSquare(A);
    const n = A.length;
    if (n === 1) return A[0][0];
    if (n === 2) return A[0][0] * A[1][1] - A[0][1] * A[1][0];
    let v = 0;
    for (let j = 0; j < n; j++) v += (j % 2 ? -1 : 1) * A[0][j] * math.det(minorOf(A, j));
    return v;
  };

  math.detSteps = function (A) {
    checkSquare(A);
    const n = A.length;
    if (n === 2) {
      const a = A[0][0], b = A[0][1], c = A[1][0], d = A[1][1];
      return { kind: "2x2", a, b, c, d, ad: a * d, bc: b * c, value: a * d - b * c };
    }
    if (n === 3) {
      const terms = [0, 1, 2].map((j) => {
        const minor = minorOf(A, j);
        return { j, a: A[0][j], sign: j % 2 ? -1 : 1, minor, minorDet: math.det(minor) };
      });
      return { kind: "3x3", terms, value: math.det(A) };
    }
    return { kind: "value", value: math.det(A) };
  };

  math.transpose = function (A) {
    return A[0].map((_, j) => A.map((r) => r[j]));
  };

  // 칸 채우기: 식 글자 그대로 넣는다 (학생이 칸에서 볼 수 있게)
  const fill = {};
  fill.identity = function (n) {
    return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? "1" : "0")));
  };
  fill.rot = function (axis, theta, n) {
    const c = "cos(" + theta + ")", s = "sin(" + theta + ")", ns = "-sin(" + theta + ")";
    const R = {
      x: [["1", "0", "0"], ["0", c, ns], ["0", s, c]],
      y: [[c, "0", s], ["0", "1", "0"], [ns, "0", c]],
      z: [[c, ns, "0"], [s, c, "0"], ["0", "0", "1"]],
    }[axis];
    if (n === 4) return R.map((r) => r.concat("0")).concat([["0", "0", "0", "1"]]);
    return R;
  };
  fill.trans = function (x, y, z) {
    return [["1", "0", "0", x], ["0", "1", "0", y], ["0", "0", "1", z], ["0", "0", "0", "1"]];
  };
  math.fill = fill;

  // 유효숫자 4자리, -0 → 0, 1e-9 보다 작으면 0
  math.fmt = function (v) {
    if (!isFinite(v)) return String(v);
    if (Math.abs(v) < 1e-9) return "0";
    return String(+v.toPrecision(4));
  };


  // ---------------------------------------------------------------- 화면 부품
  const MINUS = "−";
  const show = (v) => math.fmt(v).replace(/-/g, MINUS);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const blank = (r, c) => Array.from({ length: r }, () => Array(c).fill(""));
  const toMat = (m, dflt) => {
    if (!m) return dflt;
    const cells = (Array.isArray(m) ? m : m.cells).map((row) => row.map((v) => String(v == null ? "" : v)));
    return { r: cells.length, c: cells[0].length, cells };
  };
  const copy = (m) => ({ r: m.r, c: m.c, cells: m.cells.map((row) => row.slice()) });

  const FILLS = [
    ["", "빠른 채우기"], ["I", "단위행렬"], ["z", "Rz(θ)"], ["y", "Ry(θ)"], ["x", "Rx(θ)"], ["T", "이동 T"],
  ];

  function mount(el, opts) {
    opts = opts || {};
    const deg = () => (opts.deg ? opts.deg() !== false : true);
    const st = {
      A: toMat(opts.state && opts.state.A, { r: 3, c: 3, cells: blank(3, 3) }),
      B: toMat(opts.state && opts.state.B, { r: 3, c: 3, cells: blank(3, 3) }),
    };
    let prep = null;   // 준비된 계산 (단계 보여 주기 전). finish() 가 res 로 옮김
    let res = null;    // 화면에 나온 결과 {kind:"mat", M} | {kind:"det", v}
    let sel = null;    // 고른 결과 칸 [i, j]
    let errMsg = "";
    let errAt = null;  // {name, i, j}
    const fillKind = { A: "", B: "" }; // 행렬마다 열려 있는 채우기 입력 줄
    let cur = null;    // 한 칸씩 보여 줄 계산 {kind:"mul"|"det2"|"det3", obj, steps, total}
    let idx = -1;      // 현재 단계 (시작 전 -1)
    let timer = null;  // 자동 재생
    let spd = 1;       // 속도 배율
    const cbs = [];

    const root = document.createElement("div");
    root.className = "mx" + (opts.large ? " mx-large" : "");
    root.innerHTML =
      '<div class="mx-stage">' +
      '<div class="mx-io">' +
        '<section class="mx-mat" data-m="A"></section>' +
        '<div class="mx-times" aria-hidden="true">×</div>' +
        '<section class="mx-mat" data-m="B"></section>' +
      '</div>' +
      '<div class="mx-ops">' +
        '<button type="button" data-act="mul">A·B</button>' +
        '<button type="button" data-act="det">det A</button>' +
        '<button type="button" data-act="T">Aᵀ</button>' +
        '<button type="button" data-act="toA">결과 → A</button>' +
        '<button type="button" data-act="clear" title="A·B 를 빈 3×3 으로">지우기</button>' +
      '</div>' +
      '<div class="mx-result" aria-live="polite"></div>' +
      '<svg class="mx-lines" aria-hidden="true"></svg>' +
      '</div>' +
      '<div class="mx-steps"></div>' +
      '<div class="mx-ctl"></div>' +
      '<div class="mx-err" role="alert"></div>';
    el.appendChild(root);
    const $ = (q) => root.querySelector(q);

    const changed = () => { if (opts.onChange) opts.onChange(get()); };

    function sizeOptions(m) {
      let h = "";
      for (let r = 1; r <= 4; r++) for (let c = 1; c <= 4; c++) {
        h += '<option value="' + r + "x" + c + '"' + (m.r === r && m.c === c ? " selected" : "") + ">" + r + "×" + c + "</option>";
      }
      return h;
    }

    function drawMat(name) {
      const m = st[name], box = $('[data-m="' + name + '"]');
      let head = '<div class="mx-head"><b>' + name + "</b>" +
        '<select class="mx-size" aria-label="' + name + ' 크기">' + sizeOptions(m) + "</select>";
      head += '<select class="mx-fill" aria-label="' + name + ' 빠른 채우기">' +
        FILLS.map((f) => '<option value="' + f[0] + '"' + (f[0] === fillKind[name] ? " selected" : "") + ">" + f[1] + "</option>").join("") + "</select>";
      head += "</div>";
      let fillRow = "";
      const fk = fillKind[name];
      if (fk && fk !== "I") {
        fillRow = '<div class="mx-fillrow">' + (fk === "T"
          ? '<input type="text" class="mx-fin" data-k="x" placeholder="x" aria-label="x"><input type="text" class="mx-fin" data-k="y" placeholder="y" aria-label="y"><input type="text" class="mx-fin" data-k="z" placeholder="z" aria-label="z">'
          : '<input type="text" class="mx-fin" data-k="t" placeholder="θ" aria-label="θ">') +
          '<button type="button" data-act="dofill">채우기</button></div>';
      }
      let grid = '<div class="mx-grid" style="--mx-cols:' + m.c + '">';
      for (let i = 0; i < m.r; i++) for (let j = 0; j < m.c; j++) {
        const bad = errAt && errAt.name === name && errAt.i === i && errAt.j === j;
        grid += '<div class="mx-c"><input type="text" class="mx-cell' + (bad ? " err" : "") + '" data-i="' + i + '" data-j="' + j +
          '" value="' + esc(m.cells[i][j]) + '" autocomplete="off" spellcheck="false" aria-label="' + name + " " + (i + 1) + "행 " + (j + 1) + '열">' +
          '<span class="mx-hint"></span></div>';
      }
      grid += "</div>";
      box.innerHTML = head + fillRow + grid;
      box.querySelectorAll(".mx-cell").forEach((inp) => hint(inp));
    }

    // 숫자가 아닌 식이면 칸 아래에 계산값
    function hint(inp) {
      const sp = inp.nextElementSibling, src = inp.value.trim();
      sp.textContent = "";
      if (src === "" || /^[-+]?(\d+\.?\d*|\.\d+)$/.test(src)) return;
      try { sp.textContent = "= " + show(window.OmxCalc.evaluate(src, { deg: deg() })); } catch (e) { /* 오류는 계산할 때 알림 */ }
    }

    function drawResult() {
      const box = $(".mx-result");
      const out = res || prep;
      if (!out) { box.innerHTML = ""; return; }
      if (out.kind === "det") {
        let txt = "?";
        if (res) txt = Math.abs(res.v) < 1e-9 ? "0 — 역행렬이 없습니다 (특이점)" : show(res.v);
        box.innerHTML = '<div class="mx-det"><span class="mx-lbl">det A =</span> <span class="mx-detv">' + txt + "</span></div>";
        return;
      }
      const M = out.M, r = M.length, c = M[0].length;
      let h = '<div class="mx-lbl">결과</div><div class="mx-grid mx-rgrid" style="--mx-cols:' + c + '">';
      const pick = res ? (sel || [r - 1, c - 1]) : null;
      for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
        const on = pick && pick[0] === i && pick[1] === j;
        h += '<button type="button" class="mx-out" data-i="' + i + '" data-j="' + j + '"' +
          (res ? ' aria-pressed="' + (on ? "true" : "false") + '" title="' + String(+M[i][j].toPrecision(10)) + '"' : " disabled") + ">" +
          (res || (cur && i * c + j <= idx) ? show(M[i][j]) : "") + "</button>";
      }
      box.innerHTML = h + "</div>";
    }

    function drawErr() { $(".mx-err").textContent = errMsg; }
    function drawAll() { drawMat("A"); drawMat("B"); drawResult(); drawErr(); }

    function reset() {
      pause();
      prep = null; res = null; sel = null; errMsg = ""; errAt = null; cur = null; idx = -1;
      root.querySelectorAll(".mx-cell.err").forEach((x) => x.classList.remove("err"));
      clearVis(); drawResult(); drawErr(); drawCtl();
    }

    function refresh() {
      root.querySelectorAll(".mx-cell").forEach((inp) => hint(inp));
      reset();
    }

    function fail(e) {
      errMsg = e.message;
      errAt = e.cell ? { name: e.message.charAt(0), i: e.cell[0], j: e.cell[1] } : null;
      prep = null; res = null; sel = null; cur = null; idx = -1; pause();
      drawAll(); clearVis(); drawCtl();
      return false;
    }

    function parseAB(names) {
      const out = {};
      for (const n of names) out[n] = math.parse(n, st[n].cells, { deg: deg() });
      return out;
    }

    function op(kind) {
      reset();
      try {
        if (kind === "mul") {
          const p = parseAB(["A", "B"]);
          const steps = math.mulSteps(p.A, p.B);
          prep = { kind: "mat", M: math.mul(p.A, p.B), steps };
          cur = { kind: "mul", obj: prep, steps, total: steps.length };
        } else if (kind === "det") {
          const A = parseAB(["A"]).A, v = math.det(A);
          prep = { kind: "det", v, steps: A.length === 2 || A.length === 3 ? math.detSteps(A) : null };
          if (!prep.steps) { res = prep; prep = null; }   // 1×1, 4×4 는 단계 없이 바로
          else cur = { kind: A.length === 2 ? "det2" : "det3", obj: prep, steps: prep.steps, total: A.length === 2 ? 3 : 4 };
        } else if (kind === "T") {
          res = { kind: "mat", M: math.transpose(parseAB(["A"]).A) };
        } else return false;
      } catch (e) { return fail(e); }
      drawResult(); drawCtl();
      return true;
    }

    function finish() {
      pause();
      if (cur) go(cur.total - 1);
      else if (prep) { res = prep; prep = null; sel = null; drawResult(); }
    }

    // ---------------------------------------------------------------- 한 칸씩
    const par = (v) => (show(v).charAt(0) === MINUS ? "(" + show(v) + ")" : show(v));
    const gcell = (name, i, j) => $('[data-m="' + name + '"] .mx-cell[data-i="' + i + '"][data-j="' + j + '"]');

    function clearVis() {
      root.querySelectorAll(".mx-hl, .mx-hl2, .mx-dim, .mx-now").forEach((x) => x.classList.remove("mx-hl", "mx-hl2", "mx-dim", "mx-now"));
      $(".mx-lines").innerHTML = "";
      $(".mx-steps").innerHTML = "";
    }

    // 칸의 위치: offsetLeft/Top 을 기준 상자(.mx-stage)까지 더한다 (CSS 확대에도 같은 값)
    function box(el) {
      const stage = $(".mx-stage");
      let x = 0, y = 0, e = el;
      while (e && e !== stage) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    }

    function line(a, b, cls, how) {
      const p = box(a), q = box(b);
      const pt = how === "edge"
        ? [p.x + p.w, p.y + p.h / 2, q.x, q.y + q.h / 2]
        : [p.x + p.w / 2, p.y + p.h / 2, q.x + q.w / 2, q.y + q.h / 2];
      const L = document.createElementNS("http://www.w3.org/2000/svg", "line");
      ["x1", "y1", "x2", "y2"].forEach((k, n) => L.setAttribute(k, String(pt[n])));
      L.setAttribute("class", cls);
      $(".mx-lines").appendChild(L);
    }

    function describe() {
      const k = idx;
      if (cur.kind === "mul") {
        const s = cur.steps[k], A = st.A;
        const side = $('[data-m="B"]').offsetLeft > $('[data-m="A"]').offsetLeft;  // B 가 A 오른쪽일 때만 선 (세로로 쌓이면 강조만)
        for (let t = 0; t < A.c; t++) {
          gcell("A", s.i, t).classList.add("mx-hl");
          gcell("B", t, s.j).classList.add("mx-hl");
          if (side) line(gcell("A", s.i, t), gcell("B", t, s.j), "l1", "edge");
        }
        const o = $('.mx-out[data-i="' + s.i + '"][data-j="' + s.j + '"]');
        if (o) o.classList.add("mx-now");
        return {
          text1: s.terms.map((t) => par(t.a) + "×" + par(t.b)).join(" + "),
          text2: "= " + s.terms.map((t) => par(t.p)).join(" + ") + " = " + show(s.sum),
        };
      }
      if (cur.kind === "det2") {
        const d = cur.steps, one = (c, a, b) => {
          gcell("A", a[0], a[1]).classList.add(c); gcell("A", b[0], b[1]).classList.add(c);
          line(gcell("A", a[0], a[1]), gcell("A", b[0], b[1]), c === "mx-hl" ? "l1" : "l2");
        };
        if (k === 0) { one("mx-hl", [0, 0], [1, 1]); return { text1: "a×d = " + par(d.a) + "×" + par(d.d), text2: "= " + show(d.ad) }; }
        if (k === 1) { one("mx-hl2", [0, 1], [1, 0]); return { text1: "b×c = " + par(d.b) + "×" + par(d.c), text2: "= " + show(d.bc) }; }
        one("mx-hl", [0, 0], [1, 1]); one("mx-hl2", [0, 1], [1, 0]);
        return { text1: "a×d − b×c = " + par(d.ad) + " − " + par(d.bc), text2: "= " + show(d.ad) + " − " + par(d.bc) + " = " + show(d.value) };
      }
      const d = cur.steps;
      if (k < 3) {
        const t = d.terms[k], sg = t.sign < 0 ? MINUS : "+";
        for (let c = 0; c < 3; c++) if (c !== k) gcell("A", 0, c).classList.add("mx-dim");
        for (let r = 1; r < 3; r++) gcell("A", r, k).classList.add("mx-dim");
        gcell("A", 0, k).classList.add("mx-hl");
        const mn = "[" + t.minor.map((r) => "[" + r.map(show).join(", ") + "]").join(", ") + "]";
        return {
          text1: sg + " " + par(t.a) + " × det" + mn,
          text2: "= " + sg + " " + par(t.a) + " × " + par(t.minorDet) + " = " + show(t.sign * t.a * t.minorDet),
        };
      }
      const v = d.terms.map((t) => t.sign * t.a * t.minorDet);
      return { text1: v.map(par).join(" + "), text2: "= " + show(d.value) };
    }

    function render() {
      clearVis(); drawResult(); drawCtl();
      if (!cur || idx < 0) return;
      const r = describe();
      $(".mx-steps").innerHTML = '<div class="mx-t1"></div><div class="mx-t2"></div><div class="mx-note"></div>';
      $(".mx-t1").textContent = r.text1; $(".mx-t2").textContent = r.text2; $(".mx-note").textContent = "끝자리는 반올림 때문에 다를 수 있음";
      const info = { op: cur.kind === "mul" ? "mul" : "det", index: idx, total: cur.total, text1: r.text1, text2: r.text2 };
      cbs.forEach((f) => f(info));
    }

    function go(n) {
      idx = n; sel = null;
      if (n >= cur.total - 1) { res = cur.obj; prep = null; } else { prep = cur.obj; res = null; }
      render();
    }

    function next() { if (!cur || idx >= cur.total - 1) return false; go(idx + 1); return true; }
    function prev() { if (!cur || idx < 0) return false; go(idx - 1); return true; }
    function pause() { if (timer) { clearInterval(timer); timer = null; drawCtl(); } }
    function arm() { timer = setInterval(() => { if (!next()) pause(); }, 1000 / spd); }
    function play() {
      if (!cur) return;
      if (idx >= cur.total - 1) go(-1);
      if (!timer) arm();
      drawCtl();
    }
    function speed(k) {
      k = Math.min(3, Math.max(0.25, +k || 1)); spd = k;
      $(".mx-speed").value = String(k);
      if (timer) { clearInterval(timer); arm(); }
    }
    function drawCtl() {
      const ctl = $(".mx-ctl");
      if (!ctl.firstChild) {
        ctl.innerHTML =
          '<button type="button" data-ctl="prev">◀ 한 칸</button>' +
          '<button type="button" data-ctl="next">▶ 한 칸</button>' +
          '<button type="button" data-ctl="play"></button>' +
          '<button type="button" data-ctl="end">⏭ 바로 결과</button>' +
          '<label class="mx-spd">속도 <input type="range" class="mx-speed" min="0.25" max="3" step="0.25" value="' + spd + '" aria-label="재생 속도"></label>';
      }
      const on = !!cur;
      ctl.querySelector('[data-ctl="prev"]').disabled = !on || idx < 0;
      ctl.querySelector('[data-ctl="next"]').disabled = !on || idx >= cur.total - 1;
      ctl.querySelector('[data-ctl="end"]').disabled = !on || idx >= cur.total - 1;
      const pb = ctl.querySelector('[data-ctl="play"]');
      pb.disabled = !on; pb.textContent = timer ? "⏸" : "⏵ 자동";
      ctl.hidden = !on;
    }

    function value() {
      if (!res) return null;
      if (res.kind === "det") return res.v;
      const M = res.M, c = sel || [M.length - 1, M[0].length - 1];
      return M[c[0]][c[1]];
    }

    function get() { return { A: copy(st.A), B: copy(st.B) }; }

    function set(s) {
      if (s.A) st.A = toMat(s.A, st.A);
      if (s.B) st.B = toMat(s.B, st.B);
      fillKind.A = fillKind.B = "";
      reset(); drawAll(); changed();
    }

    function clear() {
      st.A = { r: 3, c: 3, cells: blank(3, 3) };
      st.B = { r: 3, c: 3, cells: blank(3, 3) };
      fillKind.A = fillKind.B = "";
      reset(); drawAll(); changed();
    }

    function resize(name, r, c) {
      const old = st[name], cells = blank(r, c);
      for (let i = 0; i < Math.min(r, old.r); i++) for (let j = 0; j < Math.min(c, old.c); j++) cells[i][j] = old.cells[i][j];
      st[name] = { r, c, cells };
    }

    function inVal(name, k) { return (($('[data-m="' + name + '"] .mx-fin[data-k="' + k + '"]') || {}).value || "").trim() || "0"; }

    function doFill(name, kind) {
      const M = st[name], sq = M.r === M.c ? M.r : 0;
      if (kind === "I") st[name] = toMat(math.fill.identity(sq || 4));
      else if (kind === "T") st[name] = toMat(math.fill.trans(inVal(name, "x"), inVal(name, "y"), inVal(name, "z")));
      else st[name] = toMat(math.fill.rot(kind, inVal(name, "t"), sq === 3 ? 3 : 4));
      fillKind[name] = "";
      reset(); drawAll(); changed();
    }

    root.addEventListener("input", (e) => {
      const t = e.target;
      if (!t.classList.contains("mx-cell")) return;
      st[t.closest(".mx-mat").dataset.m].cells[+t.dataset.i][+t.dataset.j] = t.value;
      hint(t);
      reset(); changed();
    });
    root.addEventListener("input", (e) => { if (e.target.classList.contains("mx-speed")) speed(e.target.value); });
    const onResize = () => { if (cur && idx >= 0) render(); };
    window.addEventListener("resize", onResize);
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.classList.contains("mx-size")) {
        const [r, c] = t.value.split("x").map(Number);
        resize(t.closest(".mx-mat").dataset.m, r, c);
        reset(); drawAll(); changed();
      } else if (t.classList.contains("mx-fill")) {
        const name = t.closest(".mx-mat").dataset.m;
        fillKind[name] = t.value;
        if (t.value === "I") doFill(name, "I"); else if (t.value) { reset(); drawMat(name); } else drawMat(name);
      }
    });
    root.addEventListener("click", (e) => {
      const o = e.target.closest(".mx-out");
      if (o) { if (res) { sel = [+o.dataset.i, +o.dataset.j]; drawResult(); } return; }
      const ct = e.target.closest("[data-ctl]");
      if (ct) {
        const k = ct.dataset.ctl;
        if (k === "prev") { pause(); prev(); } else if (k === "next") { pause(); next(); }
        else if (k === "end") { pause(); finish(); } else if (k === "play") { timer ? pause() : play(); }
        return;
      }
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const act = b.dataset.act;
      if (act === "mul" || act === "det" || act === "T") op(act);
      else if (act === "toA") {
        if (!res || res.kind !== "mat") return;
        st.A = toMat(res.M.map((r) => r.map((v) => (Math.abs(v) < 1e-9 ? "0" : String(+v.toPrecision(12))))));
        fillKind.A = "";
        reset(); drawAll(); changed();
      } else if (act === "clear") clear();
      else if (act === "dofill") { const name = b.closest(".mx-mat").dataset.m; doFill(name, fillKind[name]); }
    });

    function destroy() { pause(); window.removeEventListener("resize", onResize); root.remove(); }

    drawAll(); drawCtl();
    return {
      root, set, get, op, finish, reset, clear, refresh, value, destroy, next, prev, play, pause, speed,
      step: () => idx,
      onStep: (f) => { cbs.push(f); },
    };
  }

  window.OmxMatrix = { math, mount };
})();
