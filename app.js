const PLACE_LABELS = {
  tree: "クリスマスツリーの下",
  stocking: "ドアノブに掛けた靴下",
  table: "クッキーを置いたテーブル",
  window: "雪の見える窓辺",
  chair: "暖炉の前の椅子"
};

const AXES = ["akari", "shin", "tsubasa", "yohaku", "inori"]; // 灯り / 芯 / 翼 / 余白 / 祈り

// 画面ごとの画像候補（専用画像 → 共通シーン画像 → CSSの絵本フレームの順に逃がす）
const SCENE_IMAGES = {
  cover: ["assets/scenes/cover.webp"],
  room: ["assets/scenes/room.webp"],
  roomMorning: ["assets/scenes/room-morning.webp", "assets/scenes/room.webp"],
  fantasyDefault: ["assets/scenes/fantasy-default.webp"],
  dailyDefault: ["assets/scenes/daily-default.webp"]
};

function applyImageWithFallback(imgEl, candidates, onDone) {
  if (!imgEl) return;
  const list = (candidates || []).filter(Boolean);
  let idx = 0;

  imgEl.classList.add("hidden");

  const finish = (loaded) => {
    if (typeof onDone === "function") onDone(loaded);
  };

  // 要素に直接srcを入れると読み込まれないことがあるため、先に使い捨てのImageで読み込みを確認してから要素へ反映する
  const tryNext = () => {
    if (idx >= list.length) {
      imgEl.removeAttribute("src");
      imgEl.classList.add("hidden");
      finish(false);
      return;
    }
    const url = list[idx++];
    const probe = new Image();
    probe.onload = () => {
      imgEl.src = url;
      imgEl.classList.remove("hidden");
      finish(true);
    };
    probe.onerror = tryNext;
    probe.src = url;
  };

  tryNext();
}

function initSceneImages() {
  // 表紙と部屋はHTML側にsrcを持たせているので、実在チェックだけ行い、失敗したら代替チェーンに切り替える
  const coverImg = $("cover-bg");
  const roomImg = $("room-bg");
  if (coverImg) {
    if (coverImg.getAttribute("src")) probePresetImage(coverImg, SCENE_IMAGES.cover);
    else applyImageWithFallback(coverImg, SCENE_IMAGES.cover);
  }
  if (roomImg) {
    if (roomImg.getAttribute("src")) probePresetImage(roomImg, SCENE_IMAGES.room);
    else applyImageWithFallback(roomImg, SCENE_IMAGES.room);
  }
}

// HTMLに直書きされたsrcが実在するか確認し、失敗したら代替チェーンに切り替える
function probePresetImage(imgEl, candidates) {
  const probe = new Image();
  probe.onload = () => imgEl.classList.remove("hidden");
  probe.onerror = () => applyImageWithFallback(imgEl, candidates);
  probe.src = imgEl.getAttribute("src");
}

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
  if (id === "screen-room") requestAnimationFrame(drawCallouts);
}

// 部屋マップ：各スポットのポチから外側のボタンへリーダーラインを引く
function drawCallouts() {
  const map = $("room-map");
  const svg = $("callout-lines");
  if (!map || !svg) return;
  const mapRect = map.getBoundingClientRect();
  if (mapRect.width === 0) return;
  svg.setAttribute("viewBox", `0 0 ${map.clientWidth} ${map.clientHeight}`);
  svg.innerHTML = "";
  document.querySelectorAll(".spot-dot").forEach((dot) => {
    const place = dot.dataset.place;
    const btn = document.querySelector(`.hotspot[data-place="${place}"]`);
    if (!btn) return;
    const d = dot.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", d.left + d.width / 2 - mapRect.left);
    line.setAttribute("y1", d.top + d.height / 2 - mapRect.top);
    line.setAttribute("x2", b.left + b.width / 2 - mapRect.left);
    line.setAttribute("y2", b.top + b.height / 2 - mapRect.top);
    line.setAttribute("class", "callout-line");
    line.dataset.place = place;
    if (btn.classList.contains("hidden")) line.classList.add("hidden");
    svg.appendChild(line);
  });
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
  try {
    const [qRes, lRes] = await Promise.all([
      fetch("data/questions.json"),
      fetch("data/letters.json")
    ]);
    if (!qRes.ok || !lRes.ok) throw new Error("data load failed");
    state.questionsData = await qRes.json();
    state.lettersData = await lRes.json();
  } catch (e) {
    const errEl = $("load-error");
    if (errEl) errEl.classList.remove("hidden");
    return;
  }
  bindEvents();
  initSceneImages();
}

function bindEvents() {
  // 表紙 -> プロローグ
  $("btn-open-book").addEventListener("click", () => showScreen("screen-prologue"));
  $("btn-open-book").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      showScreen("screen-prologue");
    }
  });
  // プロローグ -> 部屋
  $("btn-to-room").addEventListener("click", () => showScreen("screen-room"));

  // 部屋の受取場所選択
  document.querySelectorAll(".hotspot").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isReturnToRoom) return;
      document.querySelectorAll(".hotspot").forEach((h) => h.classList.remove("selected"));
      btn.classList.add("selected");
      state.selectedPlace = btn.dataset.place;
      document.querySelectorAll(".spot-dot").forEach((d) =>
        d.classList.toggle("selected", d.dataset.place === state.selectedPlace)
      );
      document.querySelectorAll(".btn-course").forEach((b) => (b.disabled = false));
    });
  });

  // ポチをタッチしても選べるようにする
  document.querySelectorAll(".spot-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      if (state.isReturnToRoom) return;
      const btn = document.querySelector(`.hotspot[data-place="${dot.dataset.place}"]`);
      if (btn) btn.click();
    });
  });

  window.addEventListener("resize", () => {
    if ($("screen-room").classList.contains("active")) drawCallouts();
  });

  // 質問スタート
  document.querySelectorAll(".btn-course").forEach((b) =>
    b.addEventListener("click", () => startQuiz(Number(b.dataset.count)))
  );

  // プレゼント開封 -> 手紙
  $("btn-open-gift").addEventListener("click", () => {
    renderLetter();
    const total = state.quizList.length;
    countEvent(`letter-${total}`, `${total}問の手紙を読んだ`);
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

// 本を開いた数・手紙まで読んだ数を数える（計測が読み込めなくても遊べる）
function countEvent(name, title) {
  if (window.goatcounter && window.goatcounter.count) {
    window.goatcounter.count({ path: name, title: title, event: true });
  }
}

function startQuiz(count) {
  countEvent(`start-${count}`, `${count}問の本を開いた`);
  const fantasy = shuffle(state.questionsData.filter((q) => q.category === "fantasy"));
  const daily = shuffle(state.questionsData.filter((q) => q.category === "daily"));

  // 100問揃ったときは選んだコースの問題数を、物語と日常で半分ずつ。サンプル時はある分だけで動かす
  const selected = [...fantasy.slice(0, count / 2), ...daily.slice(0, count / 2)];
  state.quizList = shuffle(selected);
  state.currentIndex = 0;
  state.scores = { akari: 0, shin: 0, tsubasa: 0, yohaku: 0, inori: 0 };
  state.touchedStoryOrIntuition = new Set();
  $("ornament-bar").innerHTML = "";

  renderQuestion();
  showScreen("screen-quiz");
}

function setQuizImage(question) {
  const fallback = $("quiz-fallback");
  $("quiz-illust-label").textContent = question.sceneLabel || "情景イラスト";

  const categoryFallback =
    question.category === "fantasy"
      ? SCENE_IMAGES.fantasyDefault
      : SCENE_IMAGES.dailyDefault;

  applyImageWithFallback(
    $("quiz-image"),
    [question.image, ...categoryFallback],
    (loaded) => {
      fallback.classList.toggle("hidden", loaded);
    }
  );
}

// 4択カードの共通挿絵（選択肢のスコアが一番高い軸から自動で選ぶ）
const CHOICE_FALLBACK_IMAGES = {
  akari: "assets/choices/akari.webp",
  shin: "assets/choices/shin.webp",
  tsubasa: "assets/choices/tsubasa.webp",
  yohaku: "assets/choices/yohaku.webp",
  inori: "assets/choices/inori.webp",
  default: "assets/choices/default.webp"
};

function getPrimaryAxisOfChoice(choice) {
  const entries = Object.entries(choice.scores || {});
  if (entries.length === 0) return "default";
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

function renderQuestion() {
  const q = state.quizList[state.currentIndex];
  const total = state.quizList.length;
  $("quiz-count").textContent = `${state.currentIndex + 1} / ${total}`;
  setQuizImage(q);
  $("quiz-question").textContent = q.text;

  const isFourChoice = q.choices.length === 4;
  const grid = $("quiz-choices");
  grid.innerHTML = "";
  grid.className = q.choices.length === 2 ? "choices-grid two-col" : "choices-grid";

  q.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = isFourChoice ? "choice-btn has-thumb" : "choice-btn";

    if (isFourChoice) {
      const axis = getPrimaryAxisOfChoice(choice);
      const candidates = [
        choice.image,
        CHOICE_FALLBACK_IMAGES[axis],
        CHOICE_FALLBACK_IMAGES.default
      ].filter(Boolean);

      const thumbWrap = document.createElement("span");
      thumbWrap.className = "choice-thumb-wrap";

      const img = document.createElement("img");
      img.className = "choice-thumb hidden";
      img.alt = "";

      const mark = document.createElement("span");
      mark.className = "choice-thumb-mark";
      mark.textContent = "✦";

      thumbWrap.append(img, mark);

      const label = document.createElement("span");
      label.className = "choice-label";
      label.textContent = choice.label;

      btn.append(thumbWrap, label);

      applyImageWithFallback(img, candidates, (loaded) => {
        mark.classList.toggle("hidden", loaded);
      });
    } else {
      btn.textContent = choice.label;
    }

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
    salutation: (d.salutations && (d.salutations[key] || d.salutations.default)) || "あなたへ",
    strength: pickRandom((d.strengths && d.strengths[primary]) || []) || "あなたの歩んできた日々が、そのまま魅力になっています。",
    hiddenCharm: pickRandom((d.hiddenCharms && d.hiddenCharms[hidden]) || []) || "まだ眠っている魅力が、静かに目覚めるのを待っています。",
    placeMessage: pickRandom((d.placeMessages && d.placeMessages[state.selectedPlace]) || []) || "ここに、そっと置いておくね。",
    gift: (d.gifts && (d.gifts[key] || d.gifts.default)) || { name: "小さな贈り物", meaning: "開けるまでの時間も、贈り物のうち。" },
    closing: pickRandom(d.closings || []) || "メリークリスマス。"
  };
}

function finishQuizAndReturnToRoom() {
  state.result = calculateResult();
  state.isReturnToRoom = true;

  // 帰還後の部屋背景（プレゼント出現後の差分があれば差し替え、なければ通常の部屋背景）
  applyImageWithFallback($("room-bg"), SCENE_IMAGES.roomMorning);

  $("room-title").textContent = "おかえりなさい。";
  $("room-subtitle").textContent = `${PLACE_LABELS[state.selectedPlace]}に、プレゼントが届いているよ。`;
  $("book-choice").classList.add("hidden");
  $("btn-open-gift").classList.remove("hidden");

  // 帰還後は、選んだ場所だけを表示して押せるようにする
  document.querySelectorAll(".hotspot").forEach((h) => {
    if (h.dataset.place === state.selectedPlace) {
      h.classList.remove("hidden");
      h.classList.add("selected", "has-gift");
    } else {
      h.classList.add("hidden");
    }
  });
  document.querySelectorAll(".spot-dot").forEach((d) => {
    if (d.dataset.place === state.selectedPlace) {
      d.classList.remove("hidden");
      d.classList.add("selected");
    } else {
      d.classList.add("hidden");
    }
  });
  requestAnimationFrame(drawCallouts);

  showScreen("screen-room");
}

// 手紙背景（場所別 → 共通）と贈り物画像（個別 → 組み合わせ → 軸 → 共通）の候補
const LETTER_BG_IMAGES = {
  tree: ["assets/letters/bg-tree.webp", "assets/letters/bg-default.webp"],
  stocking: ["assets/letters/bg-stocking.webp", "assets/letters/bg-default.webp"],
  table: ["assets/letters/bg-table.webp", "assets/letters/bg-default.webp"],
  window: ["assets/letters/bg-window.webp", "assets/letters/bg-default.webp"],
  chair: ["assets/letters/bg-chair.webp", "assets/letters/bg-default.webp"],
  default: ["assets/letters/bg-default.webp"]
};

function getGiftImageCandidates(result) {
  return [
    result.gift?.image,
    `assets/gifts/${result.key}.webp`,
    `assets/gifts/axis-${result.primary}.webp`,
    "assets/gifts/default.webp"
  ].filter(Boolean);
}

// Canvas描画用：候補のうち最初に読み込めた画像を返す（無ければ null）
function loadFirstImage(candidates) {
  return new Promise((resolve) => {
    const list = (candidates || []).filter(Boolean);
    let idx = 0;

    const tryNext = () => {
      if (idx >= list.length) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = tryNext;
      img.src = list[idx++];
    };

    tryNext();
  });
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

  // 手紙背景フォールバック
  const bgCandidates = LETTER_BG_IMAGES[r.place] || LETTER_BG_IMAGES.default;
  applyImageWithFallback($("letter-bg"), bgCandidates);

  // 贈り物画像フォールバック
  const giftMark = $("letter-gift-mark");
  applyImageWithFallback($("letter-gift-img"), getGiftImageCandidates(r), (loaded) => {
    giftMark.classList.toggle("hidden", loaded);
  });
}

async function drawShareCanvas() {
  const canvas = $("share-canvas");
  const ctx = canvas.getContext("2d");
  const mode = document.querySelector('input[name="shareMode"]:checked').value;
  const r = state.result;

  // 1. ベース紙面（画像がなくても必ずこの見た目になる）
  ctx.fillStyle = "#f6efe2";
  ctx.fillRect(0, 0, 1080, 1350);

  // 2. 背景画像フォールバック（場所別 → 共通 → 省略）
  const bgImg = await loadFirstImage(LETTER_BG_IMAGES[r.place] || LETTER_BG_IMAGES.default);
  if (bgImg) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.drawImage(bgImg, 0, 0, 1080, 1350);
    ctx.restore();

    ctx.fillStyle = "rgba(246, 239, 226, 0.55)";
    ctx.fillRect(0, 0, 1080, 1350);
  }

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

  if (mode === "full") {
    ctx.textAlign = "left";
    ctx.fillStyle = "#7b1e26";
    ctx.font = "bold 36px serif";
    wrapText(ctx, r.salutation, 110, 320, 860, 50);

    ctx.fillStyle = "#2f2621";
    ctx.font = "29px serif";
    wrapText(ctx, r.strength, 110, 465, 860, 46);
    wrapText(ctx, r.hiddenCharm, 110, 640, 860, 46);
    wrapText(ctx, r.placeMessage, 110, 815, 860, 46);

    // 贈り物サムネイルフォールバック（個別 → 組み合わせ → 軸 → 共通 → 枠のみ）
    const giftImg = await loadFirstImage(getGiftImageCandidates(r));
    if (giftImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(110, 945, 110, 110, 18);
      ctx.clip();
      ctx.drawImage(giftImg, 110, 945, 110, 110);
      ctx.restore();
    } else {
      ctx.strokeStyle = "#c69f59";
      ctx.lineWidth = 3;
      ctx.strokeRect(110, 945, 110, 110);
      ctx.fillStyle = "#7b1e26";
      ctx.font = "48px serif";
      ctx.textAlign = "center";
      ctx.fillText("✦", 165, 1018);
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#7b1e26";
    ctx.font = "bold 29px serif";
    wrapText(ctx, `贈り物：${r.gift.name}`, 245, 990, 720, 40);

    ctx.fillStyle = "#2f2621";
    ctx.font = "24px serif";
    wrapText(ctx, r.gift.meaning, 110, 1095, 860, 36);

    ctx.textAlign = "center";
    ctx.fillStyle = "#5a463a";
    ctx.font = "21px serif";
    ctx.fillText(r.closing, 540, 1225);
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
  ctx.font = "22px serif";
  ctx.fillText(shareUrl(), 540, 1285);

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

async function saveShareImage() {
  // iPhoneでは直接ダウンロードが効かないため、画像を大きく表示して長押し保存してもらう
  const canvas = await drawShareCanvas();
  $("img-modal-preview").src = canvas.toDataURL("image/png");
  $("img-modal").classList.remove("hidden");
}

// シェア用のアドレス（?ref=x などの計測用の目印は付けない）
function shareUrl() {
  return window.location.origin + window.location.pathname;
}

async function shareImage() {
  let canvas;
  try {
    canvas = await drawShareCanvas();
  } catch (e) {
    return;
  }
  const mode = document.querySelector('input[name="shareMode"]:checked').value;
  const text = (mode === "full"
    ? "『サンタさんが来た朝』で、自分だけの手紙が届いたよ。"
    : "今朝、サンタさんが来た！") + "\n" + shareUrl();

  canvas.toBlob(async (blob) => {
    if (!blob) {
      saveShareImage();
      return;
    }
    const file = new File([blob], "santa-morning-letter.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: "サンタさんが来た朝", text, files: [file] });
      } catch (e) {
        // 共有シートのキャンセルは通常操作なので何もしない
        if (!e || e.name !== "AbortError") saveShareImage();
      }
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
  // 部屋背景を通常版に戻す
  applyImageWithFallback($("room-bg"), SCENE_IMAGES.room);
  $("room-title").textContent = "どこにプレゼントを置いてほしい？";
  $("room-subtitle").textContent = "好きな場所をひとつタッチしてね";
  $("book-choice").classList.remove("hidden");
  document.querySelectorAll(".btn-course").forEach((b) => (b.disabled = true));
  $("btn-open-gift").classList.add("hidden");
  document.querySelectorAll(".hotspot").forEach((h) => h.classList.remove("selected", "has-gift", "hidden"));
  document.querySelectorAll(".spot-dot").forEach((d) => d.classList.remove("selected", "hidden"));
  showScreen("screen-cover");
}

init();
