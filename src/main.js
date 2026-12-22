import "./styles.css";
import { CreateMLCEngine } from "@mlc-ai/web-llm";
import * as pdfjs from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

const app = document.querySelector("#app");
app.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <button class="icon-button" id="menu-button" type="button" aria-label="فتح الملفات">☰</button>
      <div class="brand">
        <span class="brand-icon" aria-hidden="true">A</span>
        <span>Altgrepi PDF</span>
      </div>
      <button class="icon-button" id="new-chat" type="button" aria-label="محادثة جديدة">＋</button>
    </header>

    <aside class="sidebar" id="sidebar" aria-label="ملفات PDF">
      <div class="sidebar-head">
        <h2>المكتبة</h2>
        <button class="close-button" id="close-sidebar" type="button" aria-label="إغلاق">×</button>
      </div>
      <label class="upload-button" for="pdf-input">＋ إضافة ملفات PDF</label>
      <input id="pdf-input" type="file" accept="application/pdf,.pdf" multiple hidden />
      <div id="document-list" class="document-list"></div>
    </aside>

    <section class="chat" aria-label="المحادثة">
      <div id="messages" class="messages">
        <div class="welcome" id="welcome">
          <span class="welcome-mark" aria-hidden="true">A</span>
          <h1>اسأل عن ملفاتك</h1>
          <p>ارفع ملفات PDF، ثم اسأل بأي لغة وبأي أسلوب تحتاجه.</p>
          <div class="suggestions">
            <button type="button" data-prompt="لخّص أهم النقاط في هذه الملفات">لخّص أهم النقاط</button>
            <button type="button" data-prompt="استخرج جميع التواريخ والأسماء المهمة">استخرج المعلومات المهمة</button>
            <button type="button" data-prompt="أنشئ قائمة بالأفكار الرئيسية مرتبة حسب الأولوية">رتب الأفكار الرئيسية</button>
          </div>
        </div>
      </div>

      <form class="composer" id="chat-form">
        <div class="model-row">
          <span id="model-status">النموذج يحتاج تنزيله مرة واحدة</span>
          <button id="load-model" type="button">تنزيل النموذج</button>
        </div>
        <div class="input-row">
          <textarea id="question" rows="1" placeholder="اسأل عن ملفاتك..." aria-label="سؤال"></textarea>
          <button id="send-button" type="submit" aria-label="إرسال">↑</button>
        </div>
      </form>
    </section>

    <div class="backdrop" id="backdrop"></div>
  </main>
`;

const pdfInput = document.querySelector("#pdf-input");
const documentList = document.querySelector("#document-list");
const messages = document.querySelector("#messages");
const welcome = document.querySelector("#welcome");
const question = document.querySelector("#question");
const chatForm = document.querySelector("#chat-form");
const sendButton = document.querySelector("#send-button");
const modelStatus = document.querySelector("#model-status");
const loadModelButton = document.querySelector("#load-model");
const sidebar = document.querySelector("#sidebar");
const backdrop = document.querySelector("#backdrop");

const documents = [];
let engine = null;

function openSidebar() {
  sidebar.classList.add("open");
  backdrop.classList.add("visible");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  backdrop.classList.remove("visible");
}

document.querySelector("#menu-button").addEventListener("click", openSidebar);
document.querySelector("#close-sidebar").addEventListener("click", closeSidebar);
backdrop.addEventListener("click", closeSidebar);
document.querySelector("#new-chat").addEventListener("click", () => {
  messages.querySelectorAll(".message").forEach((node) => node.remove());
  messages.append(welcome);
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    question.value = button.dataset.prompt;
    question.focus();
  });
});

function renderDocuments() {
  documentList.replaceChildren();
  if (documents.length === 0) {
    const empty = document.createElement("p");
    empty.className = "library-empty";
    empty.textContent = "لا توجد ملفات بعد.";
    documentList.append(empty);
    return;
  }

  documents.forEach((document, index) => {
    const item = document.createElement("article");
    item.className = "document";
    item.innerHTML = `
      <span class="document-icon">PDF</span>
      <div>
        <strong>${escapeHtml(document.name)}</strong>
        <small>${document.pages} صفحة · ${formatBytes(document.size)}</small>
      </div>
      <button type="button" aria-label="حذف الملف" data-delete="${index}">×</button>
    `;
    documentList.append(item);
  });

  documentList.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      documents.splice(Number(button.dataset.delete), 1);
      renderDocuments();
    });
  });
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`;
}

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1);
}

function retrieveContext(query, limit = 6) {
  const queryTerms = new Set(tokenize(query));
  const candidates = [];

  documents.forEach((document) => {
    document.chunks.forEach((chunk) => {
      const terms = tokenize(chunk.text);
      const score = terms.reduce((sum, term) => sum + (queryTerms.has(term) ? 1 : 0), 0);
      if (score > 0) candidates.push({ document, chunk, score });
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit);
}

function buildContext(results) {
  return results.map(({ document, chunk }) =>
    `[المصدر: ${document.name}، الصفحة: ${chunk.page}]\n${chunk.text}`
  ).join("\n\n");
}

pdfInput.addEventListener("change", async () => {
  if (!pdfInput.files.length) return;
  for (const file of pdfInput.files) {
    try {
      await addPdf(file);
    } catch (error) {
      addMessage("assistant", `تعذرت قراءة ${file.name}: ${error.message}`);
    }
  }
  pdfInput.value = "";
  renderDocuments();
});

async function addPdf(file) {
  const bytes = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const chunks = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => item.str).join(" ").replace(/\s+/g, " ").trim();
    if (text) chunks.push(...splitText(text, pageNumber));
  }

  if (chunks.length === 0) throw new Error("لا يحتوي الملف على نص قابل للاستخراج.");
  documents.push({ name: file.name, size: file.size, pages: pdf.numPages, chunks });
  addMessage("assistant", `تمت إضافة **${file.name}** (${pdf.numPages} صفحة).`);
}

function splitText(text, pageNumber) {
  const pieces = [];
  for (let index = 0; index < text.length; index += 1000) {
    pieces.push({ page: pageNumber, text: text.slice(index, index + 1600) });
  }
  return pieces;
}

async function loadModel() {
  loadModelButton.disabled = true;
  modelStatus.textContent = "جارٍ تنزيل النموذج وتحميله...";

  try {
    engine = await CreateMLCEngine("Llama-3.2-1B-Instruct-q4f16_1-MLC", {
      initProgressCallback(progress) {
        modelStatus.textContent = `تحميل النموذج: ${Math.round(progress.progress * 100)}٪`;
      },
    });
    modelStatus.textContent = "النموذج جاهز للعمل دون اتصال";
    loadModelButton.textContent = "جاهز";
  } catch (error) {
    modelStatus.textContent = "تعذر تحميل النموذج؛ سيتم استخدام البحث النصي";
    loadModelButton.textContent = "إعادة المحاولة";
    loadModelButton.disabled = false;
  }
}

loadModelButton.addEventListener("click", loadModel);

function addMessage(role, text) {
  if (welcome?.isConnected) welcome.remove();
  const article = document.createElement("article");
  article.className = `message ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = formatMessage(text);
  article.append(bubble);
  messages.append(article);
  messages.scrollTop = messages.scrollHeight;
  return bubble;
}

function formatMessage(text) {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
}

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = question.value.trim();
  if (!input) return;
  if (documents.length === 0) {
    addMessage("assistant", "أضف ملف PDF واحدًا على الأقل من زر «إضافة ملفات PDF» أولًا.");
    return;
  }

  question.value = "";
  question.style.height = "auto";
  addMessage("user", input);
  sendButton.disabled = true;

  const results = retrieveContext(input);
  if (results.length === 0) {
    addMessage("assistant", "لم أجد في النص المقاطع المطابقة لسؤالك. جرّب استخدام كلمات موجودة في PDF أو اطلب ملخصًا عامًا.");
    sendButton.disabled = false;
    return;
  }

  const context = buildContext(results);
  if (!engine) {
    const answer = results.map(({ document, chunk }) =>
      `من **${document.name}**، الصفحة ${chunk.page}: ${chunk.text}`
    ).join("\n\n");
    addMessage("assistant", `نتائج البحث من مستنداتك:\n\n${answer}`);
    sendButton.disabled = false;
    return;
  }

  const assistantBubble = addMessage("assistant", "جارٍ التفكير...");
  try {
    const prompt = `أجب بالعربية فقط اعتمادًا على المصادر أدناه. لا تخترع معلومات. اذكر اسم المصدر والصفحة عند كل معلومة مهمة. إذا كانت المعلومات غير كافية، قل ذلك بوضوح.\n\nالمصادر:\n${context}\n\nالسؤال:\n${input}`;
    const reply = await engine.chat.completions.create({
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 700,
    });
    assistantBubble.innerHTML = formatMessage(reply.choices[0].message.content);
  } catch (error) {
    assistantBubble.innerHTML = formatMessage(`تعذر توليد الإجابة: ${error.message}`);
  } finally {
    sendButton.disabled = false;
  }
});

question.addEventListener("input", () => {
  question.style.height = "auto";
  question.style.height = `${Math.min(question.scrollHeight, 120)}px`;
});

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/altgrepi/sw.js").catch(() => {});
  });
}
