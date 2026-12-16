"use strict";
(() => {
  let account = null,
    generation = 0,
    spoken = null,
    controller;
  const t = (s) => window.hanT(s);
  function cancel() {
    window.speechSynthesis?.cancel();
    spoken = null;
  }
  function speak(word, rate = 1) {
    if (!word || !window.speechSynthesis || !window.SpeechSynthesisUtterance)
      return alert(t("読み上げに対応していません"));
    cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "ko-KR";
    u.rate = rate;
    const voice = speechSynthesis
      .getVoices()
      .find((v) => /^ko(?:-|_)/i.test(v.lang));
    if (voice) u.voice = voice;
    u.onerror = (e) => {
      if (!["interrupted", "canceled"].includes(e.error))
        alert(t("韓国語音声を端末で確認してください"));
    };
    speechSynthesis.speak(u);
  }
  function speechButton(word) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "読み上げ";
    b.onclick = () => speak(word);
    return b;
  }
  function showSpeech(item, after) {
    const visible = item.dir === "ko" || after;
    $("speechQuiz").hidden = !visible;
    $("speakNormal").onclick = () => speak(item.w.korean);
    $("speakSlow").onclick = () => speak(item.w.korean, 0.65);
    if (visible && $("autoSpeech").checked && spoken !== item) {
      speak(item.w.korean);
      spoken = item;
    }
  }
  async function request(action, payload, signal) {
    if (!window.HAN_AI_ENDPOINT) throw Error(t("AI接続先が未設定です"));
    const token = await window.hanSync.token();
    const response = await fetch(window.HAN_AI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ action, ...payload }),
      signal,
    });
    if (!response.ok) throw Error("AI HTTP " + response.status);
    return response.json();
  }
  async function judge(input, expected) {
    const actual = splitMeanings(input),
      targets = splitMeanings(expected);
    const result = await request("judge", { actual, targets });
    return validateVariants(result.pairs).filter(
      ([a, b]) => targets.includes(a) && actual.includes(b),
    );
  }
  async function imageData(file) {
    if (file.size > 20 * 1024 * 1024) throw Error("Image exceeds 20 MB");
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.85);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function renderRows(rows) {
    $("photoRows").replaceChildren();
    for (const w of rows) {
      const row = document.createElement("div");
      row.className = "photo-row";
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = true;
      check.setAttribute("aria-label", "登録対象");
      const fields = [
        ["id", "番号"],
        ["korean", "韓国語"],
        ["japanese", "日本語"],
      ].map(([name, label]) => {
        const el = document.createElement("input");
        el.dataset.field = name;
        el.value = w[name] ?? "";
        el.setAttribute("aria-label", label);
        if (name === "id") {
          el.type = "number";
          el.min = "1";
        }
        return el;
      });
      row.append(check, ...fields);
      $("photoRows").append(row);
    }
    $("photoAdd").hidden = !rows.length;
  }
  $("photoExtract").onclick = async () => {
    const files = [...$("photoFiles").files];
    if (!files.length || files.length > 5)
      return alert(t("写真を1〜5枚選択してください"));
    if (!account) return;
    if (!confirm(t("選択した写真を外部AIに送信しますか？"))) return;
    const gen = ++generation;
    controller?.abort();
    controller = new AbortController();
    $("photoExtract").disabled = true;
    renderRows([]);
    $("photoStatus").textContent = t("抽出中…");
    try {
      const rows = [];
      for (const file of files) {
        const data = await imageData(file);
        const result = await request(
          "extract",
          { image: data },
          controller.signal,
        );
        if (gen !== generation) return;
        if (!Array.isArray(result.words)) throw Error("Invalid response");
        rows.push(...result.words);
      }
      if (gen !== generation) return;
      const category = $("photoCategory").value.trim();
      let n =
        Number($("photoStart").value) ||
        Math.max(
          0,
          ...state.words
            .filter((w) => w.category === category)
            .map((w) => w.id),
        ) + 1;
      renderRows(
        rows.map((w) => ({
          ...w,
          id: $("photoStart").value
            ? n++
            : Number.isSafeInteger(w.id) && w.id > 0
              ? w.id
              : n++,
        })),
      );
      $("photoStatus").textContent = rows.length + "件";
    } catch (e) {
      if (gen === generation) $("photoStatus").textContent = e.message;
    } finally {
      if (gen === generation) $("photoExtract").disabled = false;
    }
  };
  $("photoAdd").onclick = () => {
    try {
      const category = $("photoCategory").value,
        label = $("photoLabel").value;
      const rows = [...$("photoRows").children]
        .filter((r) => r.firstChild.checked)
        .map((r) =>
          validate({
            ...Object.fromEntries(
              [...r.querySelectorAll("[data-field]")].map((e) => [
                e.dataset.field,
                e.value,
              ]),
            ),
            category,
            label,
          }),
        );
      if (!rows.length) return;
      const keys = new Set(state.words.map(key)),
        meanings = new Set(
          state.words.map((w) =>
            JSON.stringify([w.category, w.korean, w.japanese]),
          ),
        );
      let skipped = 0;
      const fresh = rows.filter((w) => {
        const k = key(w),
          m = JSON.stringify([w.category, w.korean, w.japanese]);
        if (keys.has(k) || meanings.has(m)) {
          skipped++;
          return false;
        }
        keys.add(k);
        meanings.add(m);
        return true;
      });
      if (!confirm(`${fresh.length}件登録 / ${skipped}件重複スキップ`)) return;
      if (
        fresh.length &&
        !save({ ...state, words: [...state.words, ...fresh] })
      )
        return;
      stopQuiz();
      refresh();
      renderRows([]);
      $("photoFiles").value = "";
      $("photoStatus").textContent =
        `${fresh.length}件登録 / ${skipped}件スキップ`;
    } catch (e) {
      $("photoStatus").textContent = e.message;
    }
  };
  function reset(next) {
    generation++;
    controller?.abort();
    cancel();
    account = next;
    renderRows([]);
    for (const id of [
      "photoFiles",
      "photoCategory",
      "photoLabel",
      "photoStart",
      "photoStatus",
    ]) {
      const el = $(id);
      if (id === "photoStatus") el.textContent = "";
      else el.value = "";
    }
    $("photoExtract").disabled = false;
    for (const id of ["autoSpeech", "aiGrade"])
      $(id).checked = !!next && localStorage.getItem(next + ":" + id) === "1";
    $("aiStatus").textContent = window.HAN_AI_ENDPOINT
      ? ""
      : t("AI接続先が未設定です");
  }
  for (const id of ["autoSpeech", "aiGrade"])
    $(id).onchange = () => {
      if (account)
        localStorage.setItem(account + ":" + id, $(id).checked ? "1" : "0");
    };
  window.hanExtras = { speechButton, showSpeech, cancel, judge, reset };
})();
