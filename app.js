const PLACE_LABELS = {
  tree: "クリスマスツリーの下",
  stocking: "ドアノブに掛けた靴下",
  table: "クッキーを置いたテーブル",
  window: "雪の見える窓辺",
  chair: "暖炉の前の椅子"
};

const AXES = ["akari", "shin", "tsubasa", "yohaku", "inori"]; // 灯り / 芯 / 翼 / 余白 / 祈り

const state = {
  questionsData: [],
  lettersData: null,
  selectedPlace: null,
  isReturnToRoom: false,
  quizList: [],
  currentIndex: 0,
  scores: { akari: 0, shin: 0, tsubasa: 0, yohaku: 0, inori: 0 },
  touchedStoryOrIntuition: new Set(),
  result: null
};

const $ = (id) => document.getElementById(id);

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function init() {
  const [qRes, lRes] = await Promise.all([
    fetch("data/questions.json"),
    fetch("data/letters.json")
  ]);
  state.questionsData = await qRes.json();
  state.lettersData = await lRes.json();
  bindEvents();
}

function bindEvents() {
  // 表紙 -> プロローグ
  $("btn-open-book").addEventListener("click", () => showScreen("screen-prologue"));
  // プロローグ -> 部屋
  $("btn-to-room").addEventListener("click", () => showScreen("screen-room"));

  // 部屋の受取場所選択
  document.querySelectorAll(".hotspot").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isReturnToRoom) return;
      document.querySelectorAll(".hotspot").forEach((h) => h.classList.remove("selected"));
      btn.classList.add("selected");
      state.selectedPlace = btn.dataset.place;
      $("btn-start-quiz").disabled = false;
    });
  });

  // 質問スタート
  $("btn-start-quiz").addEventListener("click", startQuiz);

  // プレゼント開封 -> 手紙
  $("btn-open-gift").addEventListener("click", () => {
    renderLetter();
    showScreen("screen-letter");
  });

  // 保存 / シェア / リトライ
  $("btn-save-image").addEventListener("click", saveShareImage);
  $("btn-share-image").addEventListener("click", shareImage);
  $("btn-retry").addEventListener("click", resetGame);

  // 画像保存モーダル
  $("img-modal-close").addEventListener("click", () => {
    $("img-modal").classList.add("hidden");
  });
  $("img-modal").addEventListener("click", (e) => {
    if (e.target.id === "img-modal") {
      $("img-modal").classList.add("hidden");
    }
  });
}

function startQuiz() {
  const fantasy = shuffle(state.questionsData.filter((q) => q.category === "fantasy"));
  const daily = shuffle(state.questionsData.filter((q) => q.category === "daily"));

  // 100問揃ったときは物語8問 + 日常8問の計16問。サンプル時はある分だけで動かす
  const selected = [...fantasy.slice(0, 8), ...daily.slice(0, 8)];
  state.quizList = shuffle(selected);
  state.currentIndex = 0;
  state.scores = { akari: 0, shin: 0, tsubasa: 0, yohaku: 0, inori: 0 };
  state.touchedStoryOrIntuition = new Set();
  $("ornament-bar").innerHTML = "";

  renderQuestion();
  showScreen("screen-quiz");
}

function renderQuestion() {
  const q = state.quizList[state.currentIndex];
  const total = state.quizList.length;
  $("quiz-count").textContent = `${state.currentIndex + 1} / ${total}`;
  $("quiz-illust-label").textContent = q.sceneLabel || "情景イラスト";
  $("quiz-question").textContent = q.text;

  const grid = $("quiz-choices");
  grid.innerHTML = "";
  grid.className = q.choices.length === 2 ? "choices-grid two-col" : "choices-grid";

  q.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.textContent = choice.label;
    btn.addEventListener("click", () => handleAnswer(q, choice));
    grid.appendChild(btn);
  });
}

function handleAnswer(question, choice) {
  // スコアは完全マスク（画面に出さない）
  Object.entries(choice.scores).forEach(([axis, pt]) => {
    state.scores[axis] = (state.scores[axis] || 0) + pt;
    if (pt > 0 && (question.category === "fantasy" || question.type === "intuition")) {
      state.touchedStoryOrIntuition.add(axis);
    }
  });

  // ツリーの飾りを1つ増やす
  const dot = document.createElement("span");
  dot.className = "ornament-dot";
  $("ornament-bar").appendChild(dot);

  state.currentIndex += 1;
  if (state.currentIndex < state.quizList.length) {
    renderQuestion();
  } else {
    finishQuizAndReturnToRoom();
  }
}

function calculateResult() {
  // 1位（表に出やすい魅力）
  const sorted = [...AXES].sort((a, b) => state.scores[b] - state.scores[a]);
  const primary = sorted[0];

  // 隠れた魅力：0点以外で下位の中から「物語」や「直感」で触れたものを優先
  const candidates = AXES.filter((a) => a !== primary && state.scores[a] > 0);
  const pool = candidates.length > 0 ? candidates : AXES.filter((a) => a !== primary);
  const minScore = Math.min(...pool.map((a) => state.scores[a]));
  const lowest = pool.filter((a) => state.scores[a] === minScore);
  const prioritized = lowest.filter((a) => state.touchedStoryOrIntuition.has(a));
  const hidden = pickRandom(prioritized.length > 0 ? prioritized : lowest);

  const key = `${primary}_${hidden}`;
  const d = state.lettersData;

  return {
    primary,
    hidden,
    key,
    place: state.selectedPlace,
    salutation: d.salutations[key] || d.salutations.default,
    strength: pickRandom(d.strengths[primary]),
    hiddenCharm: pickRandom(d.hiddenCharms[hidden]),
    placeMessage: pickRandom(d.placeMessages[state.selectedPlace]),
    gift: d.gifts[key] || d.gifts.default,
    closing: pickRandom(d.closings)
  };
}

function finishQuizAndReturnToRoom() {
  state.result = calculateResult();
  state.isReturnToRoom = true;

  $("room-title").textContent = "おかえりなさい。";
  $("room-subtitle").textContent = `${PLACE_LABELS[state.selectedPlace]}に、プレゼントが届いているよ。`;
  $("btn-start-quiz").classList.add("hidden");
  $("btn-open-gift").classList.remove("hidden");

  document.querySelectorAll(".hotspot").forEach((h) => {
    if (h.dataset.place === state.selectedPlace) {
      h.classList.add("selected", "has-gift");
    }
  });

  showScreen("screen-room");
}

function renderLetter() {
  const r = state.result;
  $("letter-envelope").dataset.place = r.place;
  $("letter-place-tag").textContent = `届いた場所：${PLACE_LABELS[r.place]}`;
  $("letter-salutation").textContent = r.salutation;
  $("letter-body").innerHTML = `
    <p>${r.strength}</p>
    <p>${r.hiddenCharm}</p>
    <p>${r.placeMessage}</p>
  `;
  $("letter-gift-name").textContent = r.gift.name;
  $("letter-gift-meaning").textContent = r.gift.meaning;
  $("letter-closing").textContent = r.closing;
}

function drawShareCanvas() {
  const canvas = $("share-canvas");
  const ctx = canvas.getContext("2d");
  const mode = document.querySelector('input[name="shareMode"]:checked').value;
  const r = state.result;

  // 背景（4:5 / 1080 x 1350）
  ctx.fillStyle = "#f6efe2";
  ctx.fillRect(0, 0, 1080, 1350);

  // 外枠
  ctx.strokeStyle = "#c69f59";
  ctx.lineWidth = 14;
  ctx.strokeRect(42, 42, 996, 1266);

  ctx.fillStyle = "#7b1e26";
  ctx.font = "bold 52px serif";
  ctx.textAlign = "center";
  ctx.fillText("サンタさんが来た朝", 540, 150);

  ctx.fillStyle = "#5a463a";
  ctx.font = "28px serif";
  ctx.fillText(`届いた場所：${PLACE_LABELS[r.place]}`, 540, 215);

  ctx.textAlign = "left";
  ctx.fillStyle = "#2f2621";
  if (mode === "full") {
    ctx.fillStyle = "#7b1e26";
    ctx.font = "bold 36px serif";
    wrapText(ctx, r.salutation, 110, 340, 860, 54);

    ctx.fillStyle = "#2f2621";
    ctx.font = "30px serif";
    wrapText(ctx, r.strength, 110, 490, 860, 52);
    wrapText(ctx, r.hiddenCharm, 110, 700, 860, 52);

    ctx.fillStyle = "#7b1e26";
    ctx.font = "bold 30px serif";
    ctx.fillText(`贈り物：${r.gift.name}`, 110, 980);
  } else {
    ctx.textAlign = "center";
    ctx.fillStyle = "#7b1e26";
    ctx.font = "bold 46px serif";
    ctx.fillText("今朝、サンタさんが来た！", 540, 560);
    ctx.fillStyle = "#2f2621";
    ctx.font = "32px serif";
    ctx.fillText("あなたへの手紙も、そっと届いているかも。", 540, 650);
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#6b584b";
  ctx.font = "24px serif";
  ctx.fillText(window.location.href, 540, 1230);

  return canvas;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  let line = "";
  let curY = y;
  for (const ch of text) {
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, x, curY);
}

function saveShareImage() {
  // iPhoneでは直接ダウンロードが効かないため、画像を大きく表示して長押し保存してもらう
  const canvas = drawShareCanvas();
  $("img-modal-preview").src = canvas.toDataURL("image/png");
  $("img-modal").classList.remove("hidden");
}

async function shareImage() {
  const canvas = drawShareCanvas();
  const mode = document.querySelector('input[name="shareMode"]:checked').value;
  const text = (mode === "full"
    ? "『サンタさんが来た朝』で、自分だけの手紙が届いたよ。"
    : "今朝、サンタさんが来た！") + "\n" + window.location.href;

  canvas.toBlob(async (blob) => {
    const file = new File([blob], "santa-morning-letter.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: "サンタさんが来た朝", text, files: [file] });
    } else if (navigator.share) {
      try {
        await navigator.share({ title: "サンタさんが来た朝", text });
      } catch (e) {
        if (!e || e.name !== "AbortError") saveShareImage();
      }
    } else {
      saveShareImage();
    }
  }, "image/png");
}

function resetGame() {
  state.selectedPlace = null;
  state.isReturnToRoom = false;
  state.result = null;
  $("room-title").textContent = "どこにプレゼントを置いてほしい？";
  $("room-subtitle").textContent = "好きな場所をひとつタッチしてね";
  $("btn-start-quiz").classList.remove("hidden");
  $("btn-start-quiz").disabled = true;
  $("btn-open-gift").classList.add("hidden");
  document.querySelectorAll(".hotspot").forEach((h) => h.classList.remove("selected", "has-gift"));
  showScreen("screen-cover");
}

init();
