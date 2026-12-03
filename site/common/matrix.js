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
  const show = (v) => math.fmt(v).replace("-", MINUS);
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
    let fillKind = ""; // 열려 있는 채우기 입력 줄

    const root = document.createElement("div");
    root.className = "mx" + (opts.large ? " mx-large" : "");
    root.innerHTML =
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
      '</div>' +
      '<div class="mx-result" aria-live="polite"></div>' +
      '<div class="mx-steps"></div>' +   /* Task 3: 식 두 줄 */
      '<div class="mx-ctl"></div>' +     /* Task 3: 조작 줄 */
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
      if (name === "A") {
        head += '<select class="mx-fill" aria-label="빠른 채우기">' +
          FILLS.map((f) => '<option value="' + f[0] + '"' + (f[0] === fillKind ? " selected" : "") + ">" + f[1] + "</option>").join("") + "</select>";
      }
      head += "</div>";
      let fillRow = "";
      if (name === "A" && fillKind && fillKind !== "I") {
        fillRow = '<div class="mx-fillrow">' + (fillKind === "T"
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
      const cur = res ? (sel || [r - 1, c - 1]) : null;
      for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
        const on = cur && cur[0] === i && cur[1] === j;
        h += '<button type="button" class="mx-out" data-i="' + i + '" data-j="' + j + '"' +
          (res ? ' aria-pressed="' + (on ? "true" : "false") + '"' : " disabled") + ">" + (res ? show(M[i][j]) : "") + "</button>";
      }
      box.innerHTML = h + "</div>";
    }

    function drawErr() { $(".mx-err").textContent = errMsg; }
    function drawAll() { drawMat("A"); drawMat("B"); drawResult(); drawErr(); }

    function reset() {
      prep = null; res = null; sel = null; errMsg = ""; errAt = null;
      root.querySelectorAll(".mx-cell.err").forEach((x) => x.classList.remove("err"));
      drawResult(); drawErr();
    }

    function fail(e) {
      errMsg = e.message;
      errAt = e.cell ? { name: e.message.charAt(0), i: e.cell[0], j: e.cell[1] } : null;
      prep = null; res = null; sel = null;
      drawAll();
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
          prep = { kind: "mat", M: math.mul(p.A, p.B), steps: math.mulSteps(p.A, p.B) };
        } else if (kind === "det") {
          const A = parseAB(["A"]).A, v = math.det(A);
          prep = { kind: "det", v, steps: A.length === 2 || A.length === 3 ? math.detSteps(A) : null };
          if (!prep.steps) { res = prep; prep = null; }   // 1×1, 4×4 는 단계 없이 바로
        } else if (kind === "T") {
          res = { kind: "mat", M: math.transpose(parseAB(["A"]).A) };
        } else return false;
      } catch (e) { return fail(e); }
      drawResult();
      return true;
    }

    function finish() {
      if (prep) { res = prep; prep = null; sel = null; drawResult(); }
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
      fillKind = "";
      reset(); drawAll(); changed();
    }

    function resize(name, r, c) {
      const old = st[name], cells = blank(r, c);
      for (let i = 0; i < Math.min(r, old.r); i++) for (let j = 0; j < Math.min(c, old.c); j++) cells[i][j] = old.cells[i][j];
      st[name] = { r, c, cells };
    }

    function inVal(k) { return ((root.querySelector('.mx-fin[data-k="' + k + '"]') || {}).value || "").trim() || "0"; }

    function doFill(kind) {
      const A = st.A, sq = A.r === A.c ? A.r : 0;
      if (kind === "I") st.A = toMat(math.fill.identity(sq || 4));
      else if (kind === "T") st.A = toMat(math.fill.trans(inVal("x"), inVal("y"), inVal("z")));
      else st.A = toMat(math.fill.rot(kind, inVal("t"), sq === 3 ? 3 : 4));
      fillKind = "";
      reset(); drawAll(); changed();
    }

    root.addEventListener("input", (e) => {
      const t = e.target;
      if (!t.classList.contains("mx-cell")) return;
      st[t.closest(".mx-mat").dataset.m].cells[+t.dataset.i][+t.dataset.j] = t.value;
      hint(t);
      reset(); changed();
    });
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.classList.contains("mx-size")) {
        const [r, c] = t.value.split("x").map(Number);
        resize(t.closest(".mx-mat").dataset.m, r, c);
        reset(); drawAll(); changed();
      } else if (t.classList.contains("mx-fill")) {
        fillKind = t.value;
        if (fillKind === "I") doFill("I"); else if (fillKind) { reset(); drawMat("A"); } else drawMat("A");
      }
    });
    root.addEventListener("click", (e) => {
      const o = e.target.closest(".mx-out");
      if (o) { if (res) { sel = [+o.dataset.i, +o.dataset.j]; drawResult(); } return; }
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const act = b.dataset.act;
      if (act === "mul" || act === "det" || act === "T") op(act);
      else if (act === "toA") {
        if (!res || res.kind !== "mat") return;
        st.A = toMat(res.M.map((r) => r.map((v) => String(+v.toPrecision(12)))));
        fillKind = "";
        reset(); drawAll(); changed();
      } else if (act === "dofill") doFill(fillKind);
    });

    function destroy() { root.remove(); }

    drawAll();
    return { root, set, get, op, finish, reset, value, destroy };
  }

  window.OmxMatrix = { math, mount };
})();
