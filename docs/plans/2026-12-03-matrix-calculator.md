# 행렬 계산기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 떠 있는 계산기에 "행렬" 탭을 더하고, 입력한 값 그대로 행렬 곱·행렬식을 한 칸씩 계산해 보여 주는 부품 `OmxMatrix` 를 만든다.

**Architecture:** `site/common/matrix.js` 하나에 계산(`OmxMatrix.math`, 화면 없음)과 화면 부품(`OmxMatrix.mount`)을 둔다. `calc.js` 는 자기와 같은 폴더의 `matrix.js` 를 스스로 불러와 행렬 탭에 `mount` 한다(18개 페이지 HTML 은 고치지 않음). 나중에 녹화용 도화지가 같은 `mount` 를 쓴다.

**Tech Stack:** 정적 JS(빌드 없음), 기존 `OmxCalc.evaluate`, CSS 변수(`common/lab.css`), 브라우저 테스트 페이지(`site/tools/*_test.html`, 제목에 `PASS n/n`).

**Spec:** `docs/2026-12-02-matrix-calculator-design.md`

## Global Constraints

- 화면 글은 모두 한국어. 글꼴·색·크기는 `docs/style-guide.md` / `lab.css :root` 변수만 (숫자·식은 `--font-mono`).
- 새 외부 라이브러리 없음. `eval` 없음 (칸 식은 `OmxCalc.evaluate`).
- 기존 계산기 기능(숫자 식, 기록 테이프, 답 넣기, `\` 키, 끌어 옮기기, 820px 이하 아래 서랍) 그대로. `tools/calc_test.html` 13개 계속 PASS.
- 행렬 크기 1~4 행 × 1~4 열. 빈 칸 = 0. 표시 유효숫자 4자리, 계산은 원래 값.
- 행렬 탭은 늘 열림 (페이지가 끄는 옵션 없음).
- main 직접 commit·push 금지: 작업 브랜치 → PR(템플릿 항목) → 사용자 확인 후 merge. 커밋·PR 에 Claude 표시 넣지 않음. 배포는 사용자 요청 때만.
- 오류 문구(그대로):
  - 크기: `A 의 열 수(3)와 B 의 행 수(1)가 같아야 곱할 수 있습니다` (숫자는 실제 값)
  - 정사각 아님: `정사각 행렬만 행렬식을 구할 수 있습니다`
  - 칸 식 오류: `A 2행 3열: <evaluate 오류 문구>`
  - det ≈ 0 (|det| < 1e-9): `0 — 역행렬이 없습니다 (특이점)`
  - 반올림 안내: `끝자리는 반올림 때문에 다를 수 있음`

## Review Focus

1. 애니메이션 도중 칸을 고치거나 DEG↔RAD 를 바꾸면 → 결과와 단계가 지워지고 처음으로 (낡은 결과가 남지 않음). Task 3 테스트.
2. 잘못된 식이 든 칸 → 그 칸만 빨간 테두리, 위 오류 문구, 계산 안 함. Task 1·2 테스트.
3. 창을 끌어 오른쪽 끝에 둔 뒤 행렬 탭으로 넓어질 때 → 창이 화면 밖으로 나가지 않음. Task 4 테스트.
4. 820px 이하 서랍에서 4×4 · 4×4 → 행렬 줄만 가로 스크롤, 버튼은 보임. Task 4 브라우저 확인.
5. 다크 모드 → 강조색·선이 변수로 칠해져 보임. Task 3 브라우저 확인.

---

### Task 0: 이슈·브랜치 준비

- [ ] **Step 1:** 이슈 만들기 (`.github/ISSUE_TEMPLATE/` 의 개선 템플릿 항목대로). 제목 `[개선] 계산기에 행렬 탭 (곱·행렬식 애니메이션)`, 라벨 `개선`, `도구`, `공통코드`. 본문에 설계 문서 경로.
- [ ] **Step 2:** worktree 에 브랜치 `feature/14-matrix-calc` (main 에서).
- [ ] **Step 3:** 설계 문서와 이 계획을 브랜치에 커밋: `git add docs/2026-12-02-matrix-calculator-design.md docs/plans/2026-12-03-matrix-calculator.md && git commit -m "행렬 계산기 설계·계획 문서"`
- [ ] **Step 4:** 로컬 서버를 `.claude/launch.json` 에 등록(이름 `site`, `python3 -m http.server 8765`, cwd `site`, port 8765) — 없으면 만들고 `preview_start` 로 띄운다. 이후 테스트는 내장 브라우저로 `http://localhost:8765/tools/<파일>` 을 열어 문서 제목을 읽는다.

### Task 1: 계산 코어 `OmxMatrix.math`

**Files:**
- Create: `site/common/matrix.js` (이 Task 에서는 `math` 만)
- Create: `site/tools/matrix_test.html` (calc_test.html 과 같은 모양: 표 + 제목 `PASS n/n`)

**Interfaces:**
- Consumes: `OmxCalc.evaluate(src, {deg, ans}) -> number` (오류는 throw, 메시지 한국어)
- Produces (`window.OmxMatrix.math`):
  - `parse(name: "A"|"B", cells: string[][], opts:{deg:boolean}) -> number[][]` 빈 칸 0, 오류는 `Error("A 2행 3열: …")` + `err.cell = [i, j]`
  - `mul(A, B) -> number[][]`, `mulSteps(A, B) -> Step[]`, `Step = {i, j, terms:[{a, b, p}], sum}` (행 우선 순서)
  - `det(A) -> number` (1~4), `detSteps(A) -> DetPlan`:
    `{kind:"2x2", a, b, c, d, ad, bc, value}` 또는 `{kind:"3x3", terms:[{j, a, sign, minor: number[][], minorDet}], value}`; 4×4 는 `{kind:"value", value}`
  - `transpose(A) -> number[][]`
  - `fill.identity(n) -> string[][]`, `fill.rot(axis:"x"|"y"|"z", theta:string, n:3|4) -> string[][]`, `fill.trans(x, y, z: string) -> string[][]` (4×4)
  - `fmt(v:number) -> string` 유효숫자 4자리, `-0` → `0`, 1e-9 보다 작으면 `0`

- [ ] **Step 1: 실패하는 테스트** — `matrix_test.html` 에 `calc.js` 다음 `matrix.js` 를 불러오고 아래 검사를 넣는다.

```js
const M = OmxMatrix.math, near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
T("곱 2×2", () => eq(M.mul([[2,1],[0,4]], [[3,0],[1,5]]), [[7,5],[4,20]]));
T("곱 4×4·4×1", () => eq(M.mul([[1,0,0,0.1],[0,1,0,0],[0,0,1,0.2],[0,0,0,1]], [[1],[2],[3],[1]]), [[1.1],[2],[3.2],[1]]));
T("곱 단계 수·순서", () => { const s = M.mulSteps([[2,1],[0,4]], [[3,0],[1,5]]); return s.length === 4 && s[1].i === 0 && s[1].j === 1 && s[0].terms[0].p === 6 && s[0].sum === 7; });
T("크기 안 맞음", () => throws(() => M.mul([[1,2,3]], [[1,2,3]]), "A 의 열 수(3)와 B 의 행 수(1)가 같아야 곱할 수 있습니다"));
T("det 2×2", () => near(M.det([[1,2],[3,4]]), -2) && M.detSteps([[1,2],[3,4]]).ad === 4);
T("det 3×3 값", () => near(M.det([[6,1,1],[4,-2,5],[2,8,7]]), -306));
T("det 3×3 단계", () => { const p = M.detSteps([[6,1,1],[4,-2,5],[2,8,7]]); return p.kind === "3x3" && p.terms.map(t => t.sign).join() === "1,-1,1" && near(p.terms[0].minorDet, -54); });
T("det 4×4 값만", () => M.detSteps([[1,0,0,0],[0,2,0,0],[0,0,3,0],[0,0,0,4]]).kind === "value" && near(M.det([[1,0,0,0],[0,2,0,0],[0,0,3,0],[0,0,0,4]]), 24));
T("det 정사각 아님", () => throws(() => M.det([[1,2,3],[4,5,6]]), "정사각 행렬만"));
T("전치", () => eq(M.transpose([[1,2,3],[4,5,6]]), [[1,4],[2,5],[3,6]]));
T("Rz(90)·x축 = y축", () => eq(M.mul(M.parse("A", M.fill.rot("z","90",3), {deg:true}), [[1],[0],[0]]), [[0],[1],[0]]));
T("Rz 칸 식 그대로", () => M.fill.rot("z","30",3)[0][1] === "-sin(30)");
T("Ry(90)·x축 = -z축", () => eq(M.mul(M.parse("A", M.fill.rot("y","90",3), {deg:true}), [[1],[0],[0]]), [[0],[0],[-1]]));
T("동차 4×4 회전+이동", () => { const R = M.parse("A", M.fill.rot("z","90",4), {deg:true}); R[0][3] = 0.1; return eq(M.mul(R, [[1],[0],[0],[1]]), [[0.1],[1],[0],[1]]); });
T("이동 T", () => eq(M.parse("A", M.fill.trans("0.1","0","0.2"), {}), [[1,0,0,0.1],[0,1,0,0],[0,0,1,0.2],[0,0,0,1]]));
T("빈 칸 = 0", () => eq(M.parse("A", [["", "2"],["3", " "]], {}), [[0,2],[3,0]]));
T("칸 식 오류 위치", () => { try { M.parse("A", [["1","2","3"],["4","5","foo(1)"]], {}); return false; } catch (e) { return e.message.startsWith("A 2행 3열: ") && e.cell.join() === "1,2"; } });
T("RAD 설정", () => near(M.parse("A", [["cos(pi)"]], {deg:false})[0][0], -1));
T("fmt", () => M.fmt(0.28067) === "0.2807" && M.fmt(-0) === "0" && M.fmt(3e-12) === "0" && M.fmt(12345.6) === "12350");
```
(`T(이름, fn)` 은 표에 한 줄, `eq` 는 모든 칸 `near`, `throws(fn, 문구)` 는 메시지에 문구 포함. `fmt` 는 `String(+v.toPrecision(4))` 규칙.)

- [ ] **Step 2:** 내장 브라우저로 `http://localhost:8765/tools/matrix_test.html` → 제목 `FAIL 0/…` (OmxMatrix 없음 오류).
- [ ] **Step 3:** `matrix.js` 에 위 `math` 구현. det 는 1×1 그대로, 2×2 `ad−bc`, 3×3·4×4 첫 행 여인수 전개(재귀). Rz/Ry/Rx 는 오른손 규칙 표준형 (Ry 의 `sin` 부호: `[[c,0,s],[0,1,0],[-s,0,c]]`). 4×4 는 3×3 회전 + 마지막 행·열 `0 0 0 1`.
- [ ] **Step 4:** 다시 열어 제목 `PASS n/n`. `tools/calc_test.html` 도 `PASS 13/13`.
- [ ] **Step 5:** `git add site/common/matrix.js site/tools/matrix_test.html && git commit -m "행렬 계산 코어: 곱·행렬식·전치·회전 채우기"`

### Task 2: 화면 부품 `OmxMatrix.mount` (입력·결과, 애니메이션 없이)

**Files:**
- Modify: `site/common/matrix.js` (mount 추가)
- Modify: `site/common/lab.css` (계산기 절 아래 `/* ---------- 행렬 계산기 ---------- */`, 클래스 접두사 `.mx-`)
- Modify: `site/tools/matrix_test.html` (부품 검사)

**Interfaces:**
- Consumes: Task 1 `OmxMatrix.math`
- Produces: `OmxMatrix.mount(el: HTMLElement, opts?) -> Inst`
  - `opts = { deg?: () => boolean, large?: boolean, state?: {A:{r,c,cells}, B:{r,c,cells}}, onChange?: (state) => void }`
  - `Inst.set({A?, B?})` (각 `{r, c, cells: string[][]}` 또는 `string[][]`), `Inst.get() -> state`
  - `Inst.op("mul"|"det"|"T") -> boolean` (오류면 false + 오류 줄), `Inst.finish()`, `Inst.reset()`
  - `Inst.value() -> number|null` 고른 결과(칸 또는 det), `Inst.destroy()`
  - `Inst.root` (부품 최상위 요소, 클래스 `mx`, `large` 면 `mx mx-large`)
  - 인스턴스끼리 상태를 나누지 않음 (전역 변수 없음)

화면 (위에서 아래로): A 머리(크기 고르기 `r×c` select, 빠른 채우기 select: 단위행렬 / Rz(θ) / Ry(θ) / Rx(θ) / 이동 T — 회전·이동은 `prompt` 대신 작은 입력 줄로 θ 또는 x,y,z 를 받고 크기는 A 가 3×3 이면 3, 4×4 면 4, 아니면 4×4 로 바꿈), A 표 / 가운데 `×` / B 머리·표, 버튼 `A·B` `det A` `Aᵀ` `결과 → A`, 결과 표(또는 det 값), 식 두 줄 자리, 조작 줄(Task 3), 오류 줄.
칸은 `<input type="text" class="mx-cell">`, 숫자가 아닌 식이면 칸 아래 작게 계산값(`fmt`). 결과 칸은 버튼(`.mx-out`), 누르면 고른 칸(`aria-pressed`). 고른 칸 없으면 마지막 칸.

- [ ] **Step 1: 실패하는 테스트** (matrix_test.html 에 부품 검사 묶음 추가, 화면 밖 `div` 에 mount)

```js
const host = document.createElement("div"); document.body.append(host);
const a = OmxMatrix.mount(host), b = OmxMatrix.mount(document.body.appendChild(document.createElement("div")));
a.set({A: [["2","1"],["0","4"]], B: [["3","0"],["1","5"]]});
T("부품 두 개 따로", () => b.get().A.cells.flat().join() !== "2,1,0,4");
T("곱 바로 결과", () => a.op("mul") && (a.finish(), a.root.querySelectorAll(".mx-out")[1].textContent.trim() === "5"));
T("고른 값 기본 = 마지막 칸", () => a.value() === 20);
T("칸 고르기", () => (a.root.querySelectorAll(".mx-out")[0].click(), a.value() === 7));
T("det", () => (a.set({A: [["1","2"],["3","4"]]}), a.op("det"), a.finish(), a.value() === -2));
T("det≈0 안내", () => (a.set({A: [["1","2"],["2","4"]]}), a.op("det"), a.finish(), a.root.textContent.includes("역행렬이 없습니다")));
T("칸 오류 표시", () => (a.set({A: [["1","foo(1)"],["3","4"]]}), a.op("det") === false && a.root.querySelector(".mx-cell.err") !== null && a.root.textContent.includes("A 1행 2열: ")));
T("결과 → A", () => { a.set({A: [["2","1"],["0","4"]], B: [["3","0"],["1","5"]]}); a.op("mul"); a.finish(); a.root.querySelector("[data-act=toA]").click(); return a.get().A.cells.flat().join() === "7,5,4,20"; });
T("onChange 저장 모양", () => { let s; const c = OmxMatrix.mount(document.body.appendChild(document.createElement("div")), {onChange: v => s = v}); c.set({A: [["1"]]}); return s && s.A.r === 1 && s.A.c === 1; });
```

- [ ] **Step 2:** 열어서 새 검사 FAIL 확인.
- [ ] **Step 3:** `mount` 구현 + `.mx-*` CSS (표는 `display:grid`, 칸 너비는 고정폭 글꼴 9자, 오류 칸 테두리 `var(--bad)`, 고른 결과 칸 `var(--accent-soft)` 바탕). `large` 는 `.mx-large { --mx-k: 1.6 }` 로 글자·칸 크기에 곱한다. 칸 입력·크기 바꾸기·채우기 때마다 `onChange(get())` 부르고 결과·단계를 지운다(`reset`).
- [ ] **Step 4:** `PASS n/n`, calc_test 13/13.
- [ ] **Step 5:** `git commit -m "행렬 부품: 입력 표, 곱·행렬식·전치 결과, 결과 → A"` (matrix.js, lab.css, matrix_test.html)

### Task 3: 한 칸씩 애니메이션

**Files:**
- Modify: `site/common/matrix.js`, `site/common/lab.css`, `site/tools/matrix_test.html`

**Interfaces:**
- Consumes: Task 1 `mulSteps`/`detSteps`, Task 2 `Inst`
- Produces: `Inst.next() -> boolean` (더 갈 단계 없으면 false), `Inst.prev()`, `Inst.play()`, `Inst.pause()`, `Inst.speed(k: number)` (0.25~3, 기본 1 = 한 칸 1000 ms), `Inst.onStep(cb: ({op, index, total, text1, text2}) => void)`, `Inst.step() -> number` (현재 단계, 시작 전 −1)
- 부품은 키보드를 가로채지 않는다.

단계 정의:
- 곱: 단계 k = 결과 칸 k (행 우선). 그 칸의 A 행·B 열에 `.mx-hl` 색, 짝 칸끼리 SVG 선. `text1 = "0.866×0.3241 + (−0.5)×0 + 0×0.1132"` (음수는 괄호, `fmt`), `text2 = "= 0.2807 + 0 + 0 = 0.2807"`. 칸 수 > 1 인 줄 아래에 반올림 안내 문구. 채워진 칸까지만 결과 표에 숫자.
- det 2×2: 단계 0 = a·d 대각선(색 1), 단계 1 = b·c 대각선(색 2), 단계 2 = `a×d − b×c = 값`.
- det 3×3: 단계 = 첫 행 칸마다 (그 칸 강조, 그 행·열 `.mx-dim`, `text1 = "+ 6 × det[[−2, 5], [8, 7]]"`, `text2 = "= + 6 × (−54) = −324"`), 마지막 단계 = 세 항 합.
- 4×4 det, 전치: 단계 없음(바로 결과).
- 선 그리기: 부품 안 `<svg class="mx-lines">` 를 표들과 같은 기준 상자에 두고, 끝점은 칸의 `offsetLeft/offsetTop/offsetWidth/offsetHeight` 를 기준 상자까지 더해 구한다 (`getBoundingClientRect` 쓰지 않음 — 도화지가 CSS transform 으로 줌해도 맞게).
- 색: 곱 강조 `var(--accent)`, det 대각선 두 색 `var(--accent)` / `var(--gravity)`, 흐림 opacity 0.35.
- 조작 줄: `◀ 한 칸` `▶ 한 칸` `⏵ 자동`/`⏸` `⏭ 바로 결과` 속도 슬라이더(0.25~3).

- [ ] **Step 1: 실패하는 테스트**

```js
const c = OmxMatrix.mount(document.body.appendChild(document.createElement("div")));
const seen = []; c.onStep(s => seen.push(s));
c.set({A: [["2","1"],["0","4"]], B: [["3","0"],["1","5"]]}); c.op("mul");
T("시작 전 단계 -1", () => c.step() === -1);
T("한 칸", () => c.next() && seen.at(-1).text1 === "2×3 + 1×1" && seen.at(-1).text2 === "= 6 + 1 = 7" && seen.at(-1).total === 4);
T("채운 칸만 숫자", () => [...c.root.querySelectorAll(".mx-out")].map(x => x.textContent.trim()).join() === "7,,,");
T("강조 행·열", () => c.root.querySelectorAll(".mx-hl").length === 4);
T("선 2개", () => c.root.querySelectorAll(".mx-lines line").length === 2);
T("뒤로", () => (c.next(), c.prev(), c.step() === 0));
T("끝에서 next false", () => { c.finish(); return c.next() === false; });
T("음수 괄호", () => { c.set({A: [["-0.5","1"]], B: [["2"],["3"]]}); c.op("mul"); c.next(); return seen.at(-1).text1 === "(−0.5)×2 + 1×3"; });
T("입력 바꾸면 처음으로", () => { c.op("mul"); c.next(); c.set({B: [["4"],["3"]]}); return c.step() === -1 && c.root.querySelectorAll(".mx-hl").length === 0; });
T("det 2×2 세 단계", () => { c.set({A: [["1","2"],["3","4"]]}); c.op("det"); c.next(); c.next(); c.next(); return seen.at(-1).text2.endsWith("= −2") && c.next() === false; });
T("det 3×3 부호", () => { c.set({A: [["6","1","1"],["4","-2","5"],["2","8","7"]]}); c.op("det"); c.next(); return seen.at(-1).text1.startsWith("+ 6 × det") && seen.at(-1).text2 === "= + 6 × (−54) = −324"; });
T("줌해도 선 좌표 같음", () => { c.set({A: [["2","1"],["0","4"]], B: [["3","0"],["1","5"]]}); c.op("mul"); c.next(); const x1 = c.root.querySelector(".mx-lines line").getAttribute("x1"); c.root.style.transform = "scale(2)"; c.prev(); c.next(); const x2 = c.root.querySelector(".mx-lines line").getAttribute("x1"); c.root.style.transform = ""; return x1 === x2; });
T("자동 재생 속도", () => { c.speed(3); return c.root.querySelector(".mx-speed").value === "3"; });
```
(뺄셈 기호는 화면 표기 `−`(U+2212) 로 통일.)

- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `PASS n/n`, calc_test 13/13. 내장 브라우저에서 테스트 페이지에 띄운 부품으로 자동 재생을 눈으로 확인(라이트·다크 모두: `resize_window colorScheme`) — 스크린샷 1장씩.
- [ ] **Step 5:** `git commit -m "행렬 부품: 곱·행렬식 한 칸씩 애니메이션"`

### Task 4: 떠 있는 계산기에 숫자 | 행렬 탭

**Files:**
- Modify: `site/common/calc.js`, `site/common/lab.css`, `site/tools/matrix_test.html`

**Interfaces:**
- Consumes: Task 2·3 `OmxMatrix.mount`, `Inst.value()`
- Produces: `OmxCalc.tab(name: "num"|"mx")` (테스트·도화지용), 저장 `omx-lab-calc` 에 `tab`, `mx` (= `Inst.get()`) 추가 (옛 저장값에 없으면 기본값)

동작:
- `calc.js` 가 `document.currentScript.src` 기준으로 같은 폴더 `matrix.js` 를 `<script>` 로 불러온다(이미 `window.OmxMatrix` 있으면 생략). 행렬 탭을 처음 열 때 `mount(…, {deg: () => st.deg, state: st.mx, onChange})`.
- 머리줄 `계산기` 글자 자리에 탭 두 개 `숫자` `행렬` (`role=tab`). 행렬 탭: 테이프·입력·키패드 숨기고 부품 보임, `.calc.mx-mode { width: 720px }`. 탭을 바꿀 때 창 오른쪽이 화면 밖이면 `left` 를 `innerWidth − 너비 − 12` 로 당김.
- DEG/RAD 버튼은 두 탭 공통. 바꾸면 행렬 부품 `reset`.
- `답 넣기`: 행렬 탭에서는 `Inst.value()` 를 `fmt` 없이 원래 값(`String(+v.toPrecision(10))`, 숫자 탭과 같은 규칙)으로 넣는다. 값 없으면 `먼저 계산하세요`.
- 820px 이하: 너비 100% 그대로, `.mx-mats { overflow-x: auto }`.

- [ ] **Step 1: 실패하는 테스트** (matrix_test.html 끝, 계산기는 이미 build 됨)

```js
T("탭 전환", () => { OmxCalc.open(); OmxCalc.tab("mx"); const box = document.getElementById("calc"); return box.classList.contains("mx-mode") && box.querySelector(".mx") !== null && box.querySelector(".keys").offsetParent === null; });
T("저장", () => JSON.parse(localStorage.getItem("omx-lab-calc")).tab === "mx");
T("오른쪽 끝에서 넓어져도 화면 안", () => { OmxCalc.tab("num"); const box = document.getElementById("calc"); box.style.left = (innerWidth - 350) + "px"; box.style.right = "auto"; OmxCalc.tab("mx"); return box.getBoundingClientRect().right <= innerWidth; });
T("답 넣기", () => { const inp = document.body.appendChild(Object.assign(document.createElement("input"), {type: "number"})); inp.focus(); /* 계산기 안 행렬 부품에 값 넣고 det */ const box = document.getElementById("calc"); OmxCalc.tab("mx"); OmxCalc._mx.set({A: [["1","2"],["3","4"]]}); OmxCalc._mx.op("det"); OmxCalc._mx.finish(); box.querySelector(".put").click(); return inp.value === "-2"; });
T("숫자 탭 그대로", () => (OmxCalc.tab("num"), document.getElementById("calc").querySelector(".keys").offsetParent !== null));
```
(`OmxCalc._mx` 는 행렬 부품 인스턴스를 테스트에 내보내는 이름. 테스트 시작 전 `localStorage.removeItem("omx-lab-calc")`, 끝나면 다시 지움.)

- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `matrix_test.html` PASS, `calc_test.html` 13/13, `tools/test.html` 전부 PASS (기존 42개). 내장 브라우저로 `http://localhost:8765/fk/` 에서 `\` → 행렬 탭 → Rz(30) 채우기 → B `0.3241,0,0.1132` → `A·B` 자동 재생 → 결과 2행이 `0.162` 로 시작 (0.3241 × sin 30°, FK 5단계 joint1 30° 의 y 값과 같은 계산) 확인, 스크린샷. 창 폭 `resize_window` 375×812 에서 서랍·가로 스크롤 확인 후 `desktop` 으로 되돌림.
- [ ] **Step 5:** `git commit -m "계산기: 숫자 | 행렬 탭"`

### Task 5: 마무리·PR

**Files:**
- Modify: `CLAUDE.md` ("작업 방법 메모" 에 한 줄: `common/matrix.js`(OmxMatrix: math·mount), 검사 `tools/matrix_test.html`)
- Modify: `site/index.html` 이나 `basics` 는 고치지 않음 (기초 개념 "행렬" 항목은 첫 행렬 문제 때)

- [ ] **Step 1:** `python3 site/tools/check_site.py` → 문제 없음 출력.
- [ ] **Step 2:** CLAUDE.md 한 줄 추가 후 커밋 `git commit -m "CLAUDE.md: 행렬 계산기 메모"`.
- [ ] **Step 3:** push, `gh pr create` — 본문은 `.github/pull_request_template.md` 항목(변경 내용 / 관련 이슈 `Closes #번호` / 확인 체크리스트 / 참고)을 채움. Claude 표시 넣지 않음.
- [ ] **Step 4:** 사용자에게 PR 링크와 로컬 확인 방법(`http://localhost:8765/fk/` → `\` → 행렬, Ctrl+Shift+R) 안내. merge 는 사용자 확인 뒤.
