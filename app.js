const STORAGE_KEY = "altgrepi-drafts-v1";
const platforms = [
  { id: "facebook", name: "فيسبوك", icon: "f" },
  { id: "instagram", name: "إنستغرام", icon: "◎" },
  { id: "x", name: "إكس", icon: "𝕏" },
  { id: "youtube", name: "يوتيوب", icon: "▶" },
  { id: "tiktok", name: "تيك توك", icon: "♪" },
  { id: "snapchat", name: "سناب شات", icon: "👻" },
  { id: "linkedin", name: "لينكدإن", icon: "in" },
  { id: "threads", name: "ثريدز", icon: "@" },
];

const textInput = document.querySelector("#post-text");
const charCount = document.querySelector("#char-count");
const platformList = document.querySelector("#platforms");
const draftList = document.querySelector("#draft-list");
const draftCount = document.querySelector("#draft-count");
const status = document.querySelector("#status");
const saveButton = document.querySelector("#save-button");
const shareButton = document.querySelector("#share-button");
let drafts = [];
let selectedPlatforms = new Set();
let statusTimer;

function showStatus(message, isError = false) {
  window.clearTimeout(statusTimer);
  status.textContent = message;
  status.classList.toggle("is-error", isError);
  status.classList.add("is-visible");
  statusTimer = window.setTimeout(() => status.classList.remove("is-visible"), 5000);
}

function readDrafts() {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === null) return [];

  const parsed = JSON.parse(stored);
  if (!Array.isArray(parsed) || parsed.some((draft) =>
    typeof draft.id !== "string" ||
    typeof draft.text !== "string" ||
    !Array.isArray(draft.platforms) ||
    typeof draft.createdAt !== "string"
  )) {
    throw new Error("تعذر قراءة المسودات المحفوظة؛ قد تكون بياناتها تالفة.");
  }
  return parsed;
}

function persistDrafts() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
}

function renderPlatforms() {
  for (const platform of platforms) {
    const button = document.createElement("button");
    button.className = "platform";
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", `اختيار ${platform.name}`);

    const icon = document.createElement("span");
    icon.className = "platform-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = platform.icon;

    const name = document.createElement("span");
    name.className = "platform-name";
    name.textContent = platform.name;

    button.append(icon, name);
    button.addEventListener("click", () => {
      if (selectedPlatforms.has(platform.id)) {
        selectedPlatforms.delete(platform.id);
      } else {
        selectedPlatforms.add(platform.id);
      }
      button.setAttribute("aria-pressed", String(selectedPlatforms.has(platform.id)));
    });
    platformList.append(button);
  }
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "تاريخ غير معروف";
  return new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function createDraftCard(draft) {
  const card = document.createElement("article");
  card.className = "draft-card";

  const top = document.createElement("div");
  top.className = "draft-topline";
  const date = document.createElement("time");
  date.dateTime = draft.createdAt;
  date.textContent = formatDate(draft.createdAt);
  const platformLabels = platforms
    .filter((platform) => draft.platforms.includes(platform.id))
    .map((platform) => platform.name);
  const target = document.createElement("span");
  target.className = "draft-platforms";
  target.textContent = platformLabels.length ? platformLabels.join("، ") : "لم تُحدد منصة";
  top.append(date, target);

  const preview = document.createElement("p");
  preview.className = "draft-preview";
  preview.textContent = draft.text;

  const actions = document.createElement("div");
  actions.className = "draft-actions";
  const edit = document.createElement("button");
  edit.className = "text-button";
  edit.type = "button";
  edit.textContent = "فتح للتعديل";
  edit.addEventListener("click", () => loadDraft(draft));

  const remove = document.createElement("button");
  remove.className = "text-button delete";
  remove.type = "button";
  remove.textContent = "حذف";
  remove.setAttribute("aria-label", "حذف المسودة");
  remove.addEventListener("click", () => deleteDraft(draft.id));

  actions.append(edit, remove);
  card.append(top, preview, actions);
  return card;
}

function renderDrafts() {
  draftList.replaceChildren();
  draftCount.textContent = String(drafts.length);

  if (drafts.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "لا توجد مسودات بعد. اكتب أول فكرة واحفظها هنا.";
    draftList.append(empty);
    return;
  }

  for (const draft of [...drafts].reverse()) {
    draftList.append(createDraftCard(draft));
  }
}

function updateCharCount() {
  charCount.textContent = `${textInput.value.length} / 5000`;
}

function loadDraft(draft) {
  textInput.value = draft.text;
  selectedPlatforms = new Set(draft.platforms);
  for (const [index, platform] of platforms.entries()) {
    platformList.children[index].setAttribute(
      "aria-pressed",
      String(selectedPlatforms.has(platform.id))
    );
  }
  updateCharCount();
  textInput.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
  showStatus("فُتحت المسودة للتعديل. احفظها مجددًا لتحديثها كمسودة جديدة.");
}

function saveDraft() {
  const text = textInput.value.trim();
  if (!text) {
    showStatus("اكتب نص المنشور أولًا حتى تتمكن من حفظه.", true);
    textInput.focus();
    return;
  }

  const draft = {
    id: window.crypto.randomUUID(),
    text,
    platforms: [...selectedPlatforms],
    createdAt: new Date().toISOString(),
  };

  try {
    drafts.push(draft);
    persistDrafts();
    renderDrafts();
    textInput.value = "";
    selectedPlatforms.clear();
    for (const button of platformList.children) button.setAttribute("aria-pressed", "false");
    updateCharCount();
    showStatus("حُفظت المسودة على هذا الجهاز.");
  } catch (error) {
    drafts = drafts.filter((item) => item.id !== draft.id);
    showStatus(`تعذر حفظ المسودة: ${error.message}`, true);
  }
}

function deleteDraft(id) {
  const previousDrafts = drafts;
  drafts = drafts.filter((draft) => draft.id !== id);
  try {
    persistDrafts();
    renderDrafts();
    showStatus("حُذفت المسودة.");
  } catch (error) {
    drafts = previousDrafts;
    showStatus(`تعذر حذف المسودة: ${error.message}`, true);
  }
}

async function sharePost() {
  const text = textInput.value.trim();
  if (!text) {
    showStatus("اكتب نص المنشور أولًا حتى تتمكن من مشاركته.", true);
    textInput.focus();
    return;
  }

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "منشور من Altgrepi", text });
      showStatus("تم فتح المشاركة من جهازك.");
    } catch (error) {
      if (error.name !== "AbortError") {
        showStatus(`تعذرت المشاركة من الجهاز: ${error.message}`, true);
      }
    }
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    showStatus("نُسخ النص. يمكنك لصقه في التطبيق الذي تريده.");
  } catch (error) {
    showStatus(`تعذر نسخ النص: ${error.message}`, true);
  }
}

textInput.addEventListener("input", updateCharCount);
saveButton.addEventListener("click", saveDraft);
shareButton.addEventListener("click", sharePost);

renderPlatforms();
updateCharCount();
try {
  drafts = readDrafts();
  renderDrafts();
} catch (error) {
  renderDrafts();
  showStatus(`تعذر تحميل المسودات: ${error.message}`, true);
}

if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      showStatus(`تعذر تفعيل العمل دون اتصال: ${error.message}`, true);
    });
  });
}
