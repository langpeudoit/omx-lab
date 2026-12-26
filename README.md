<p align="center">
  <img src="site/common/logo.jpg" width="96" alt="랑프 두잇 로고">
</p>

<h1 align="center">피지컬AI 실험실</h1>

<p align="center">
  OMX-AI로 배우는 기구학·동역학 — 예측 → 시뮬레이션 → 비교
</p>

<p align="center">
  <a href="https://omx-lab.langpeu.com/"><img src="https://img.shields.io/badge/실험실_열기-omx--lab.langpeu.com-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white" alt="사이트"></a>
  <a href="https://www.youtube.com/@langpeudoit"><img src="https://img.shields.io/badge/해설_영상-YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube"></a>
  <br>
  <img src="https://img.shields.io/badge/공개_문제-18%2F22-2EA44F?style=flat-square" alt="공개 문제">
  <img src="https://img.shields.io/badge/MuJoCo-3.17-0A66C2?style=flat-square" alt="MuJoCo">
  <img src="https://img.shields.io/badge/three.js-r128-000000?style=flat-square&logo=threedotjs" alt="three.js">
  <img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="라이선스">
</p>

## 소개

OMX-AI 팔로워 팔(OMX-F)을 브라우저 안의 MuJoCo 로 움직이며 로봇 기구학과 동역학을 배우는 비공식 학습 자료입니다.

1. **손으로 예측** — 식을 세워 직접 계산합니다 (예: 팔을 버티는 데 필요한 토크).
2. **시뮬레이션 실험** — 브라우저 안 MuJoCo 로 OMX 팔을 실제로 움직여 봅니다. 설치할 것은 없습니다.
3. **예측과 비교** — 내 예측값의 ×0.9 / ×1 / ×1.1 세 번 실행해 맞았는지 바로 판정합니다.

## 배우는 내용

| 단원 | 문제 |
|---|---|
| **기초**<br><sub>식, 기호, 단위</sub> | 🟢 [0 · 기초 개념](https://omx-lab.langpeu.com/basics/) |
| **기구학**<br><sub>위치와 각도</sub> | 🟢 [1 · FK: 손끝은 어디에?](https://omx-lab.langpeu.com/fk/)<br>🟢 [2 · IK: 공을 잡으려면 몇 도?](https://omx-lab.langpeu.com/ik/)<br>🟢 [3 · 손끝 속도와 특이점](https://omx-lab.langpeu.com/singularity/) |
| **정역학**<br><sub>멈춰서 버티는 힘</sub> | 🟢 [4 · 명령을 보내도 안 움직임](https://omx-lab.langpeu.com/torque/)<br>🟢 [5 · 물체를 들면 동작 이상](https://omx-lab.langpeu.com/payload/)<br>⚪ 6 · 어느 방향으로 밀 때 제일 셀까<br>🟢 [7 · 미끄러짐](https://omx-lab.langpeu.com/slip/)<br>🟢 [8 · 넘어짐](https://omx-lab.langpeu.com/tipping/) |
| **동역학**<br><sub>움직일 때의 관성</sub> | 🟢 [9 · 뻗은 팔은 왜 느리게 돌까](https://omx-lab.langpeu.com/inertia/)<br>🟢 [10 · 힘 빠진 팔 흔들기](https://omx-lab.langpeu.com/pendulum/)<br>🟢 [11 · 어깨를 돌리면 팔꿈치가 끌려간다](https://omx-lab.langpeu.com/coupling/)<br>🟢 [12 · 원심력은 무시해도 될까](https://omx-lab.langpeu.com/centrifugal/) |
| **제어**<br><sub>목표를 따라가게 하기</sub> | 🟢 [13 · 떨림·진동](https://omx-lab.langpeu.com/vibration/)<br>🟢 [14 · 목표까지 못 감·처짐](https://omx-lab.langpeu.com/sag/)<br>⚪ 15 · 처짐을 I항으로 없애기<br>🟢 [16 · 너무 느림·궤적 지연](https://omx-lab.langpeu.com/lag/) |
| **액추에이터**<br><sub>모터·서보 특성</sub> | ⚪ 17 · 빠를수록 힘이 약해진다<br>⚪ 18 · 서보가 뜨거워지는 이유 |
| **시뮬레이션**<br><sub>시뮬레이터의 한계</sub> | 🟢 [19 · 시뮬 폭발·발산](https://omx-lab.langpeu.com/diverge/)<br>🟢 [20 · 관통·튕김](https://omx-lab.langpeu.com/contact/)<br>🟢 [21 · Sim-to-Real 갭](https://omx-lab.langpeu.com/sim2real/) |
| **도구**<br><sub>계산기</sub> | 🟢 [서보 스펙 계산기](https://omx-lab.langpeu.com/tool-servo/)<br>🟢 [단위 변환·어림 계산](https://omx-lab.langpeu.com/tool-estimate/)<br>⚪ FK·IK 계산기 |

## 만든 사람들

<table>
  <tr>
    <td align="center" width="200">
      <a href="https://github.com/langpeu">
        <img src="https://github.com/langpeu.png?size=200" width="100" alt="langpeu"><br>
        <b>랑프 Langpeu</b>
      </a><br>
      <sub>@langpeu</sub><br><br>
      🧪 기획 · 💻 개발 · 🎬 영상
    </td>
    <td align="center" width="200">
      <a href="https://github.com/P-digit">
        <img src="https://github.com/P-digit.png?size=200" width="100" alt="P-digit"><br>
        <b>Jinsoo Park</b>
      </a><br>
      <sub>@P-digit</sub><br><br>
      💻 개발 · 📐 동역학 문제
    </td>
  </tr>
</table>

## 개발자 안내

### 구조

저장소 루트는 작업 공간이고, **배포되는 것은 `site/` 폴더뿐**입니다.

```
CLAUDE.md             작업 메모 (배포 안 됨)
docs/                 설계 문서, plans/ 구현 계획 (배포 안 됨)
site/                 ← 배포되는 사이트. 아래 경로는 모두 site/ 기준
index.html            첫 화면 (단원별 문제 목록)
common/lab.css        공통 디자인 (사이드바 틀, 카드, 계산기)
common/lab.js         공통 코드: 단원·문제 목록(UNITS, PROBLEMS, TOOLS), 사이드바 틀(shell),
                      MuJoCo 불러오기, 3D, 계기판, 경계 계산
common/calc.js        떠 있는 계산기 (모든 페이지, \ 키)
common/logo.jpg       랑프 두잇 로고
lib/                  mujoco.js/.wasm (MuJoCo 3.17.0), three.js r128
model/                omx_lab.xml + meshes/*.stl (ROBOTIS 원본에서 생성)
<id>/                 문제 하나: index.html(내용) + <id>.js(이 문제의 실험). 예: torque/, sag/
tool-*/               도구: 서보 스펙 계산기, 단위 변환·어림 계산
tools/                개발용 (Cloudflare 빌드 명령 `rm -rf site/tools` 로 배포에서 뺌): build_xml.py, check_site.py, test.html, calc_test.html
```

### 번호 규칙

번호·단원·제목은 `common/lab.js` 의 `PROBLEMS` 에만 있습니다. 페이지에는 번호를 쓰지 않습니다.
다른 문제를 가리킬 때는 `<a data-ref="sag" href="../sag/">상황 {n}</a>` 처럼 쓰면 번호가 자동으로 들어갑니다(JS 안에서는 `OmxLab.label("sag")`).
그래서 문제를 중간에 끼워 넣어도 `PROBLEMS` 순서만 바꾸면 됩니다.

### 문제 추가

1. `site/` 안에서 비슷한 문제 폴더(예: `torque/`)를 복사해 `<새 id>/` 를 만들고 내용과 실험(`<새 id>.js`)을 바꿉니다. 실험 JS 는 `OmxLab.shell("<새 id>")` 를 부릅니다.
2. `common/lab.js` 의 `PROBLEMS` 에서 그 id 의 `ready` 를 `true` 로 바꿉니다 (없으면 한 줄 추가).
3. `python3 site/tools/check_site.py` 로 검사합니다.

### 로컬에서 보기

```
cd site && python3 -m http.server 8000
```
브라우저에서 http://localhost:8000 (파일을 더블클릭해 열면 동작하지 않습니다). 검사: http://localhost:8000/tools/test.html

## 출처와 라이선스

로봇 모델은 ROBOTIS open_manipulator (Apache-2.0), 물리 엔진은 MuJoCo (Apache-2.0), 3D는 three.js (MIT) 입니다.
자세한 내용은 `NOTICE` 를 보세요. 이 저장소의 코드도 Apache-2.0 (`LICENSE`) 입니다.
