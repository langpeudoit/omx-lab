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
    if (A.some((r) => r.length !== A.length)) throw new Error("행렬식은 정사각 행렬만 계산할 수 있습니다");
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

  window.OmxMatrix = { math };
})();
