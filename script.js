const OCR_ENDPOINT =
"/document/text";

const TEXT_ENDPOINT =
"/document/text";

const HOOHOO_CHAT_ENDPOINT =
"/chat";

const OCR_COMPARE_ENDPOINT =
"https://n8n.tks.co.th/webhook/thai-ocr-compare";

let pdfJsPromise;
let workspaceVersion = 0;
let activeRequestController = null;

const modeSelect = document.getElementById("mode");
const boxB = document.getElementById("boxB");
const fileAInput = document.getElementById("fileA");
const fileBInput = document.getElementById("fileB");
const previewA = document.getElementById("previewA");
const previewB = document.getElementById("previewB");
const fileALabel = document.getElementById("fileALabel");
const fileBLabel = document.getElementById("fileBLabel");
const resultBox = document.getElementById("result");
const statusText = document.getElementById("statusText");
const uploadGrid = document.getElementById("uploadGrid");
const loginForm = document.getElementById("loginForm");
const loginSection = document.getElementById("login");
const loginPanel = document.getElementById("loginPanel");
const landingStartButton = document.getElementById("landingStartButton");
const owlSound = document.getElementById("owlSound");
const logoutButton = document.getElementById("logoutButton");
const appShell = document.querySelector(".app-shell");

landingStartButton.addEventListener("click", enterWorkspace);

if (owlSound) {
  let owlSoundTimer;

  owlSound.volume = 0.72;

  document.addEventListener("click", async (event) => {
    const button = event.target.closest(".owl-sound-button");
    if (!button) return;

    clearTimeout(owlSoundTimer);
    owlSound.pause();
    owlSound.currentTime = 0;
    document.querySelectorAll(".owl-sound-button").forEach((item) => {
      item.classList.remove("is-playing");
    });
    button.classList.add("is-playing");

    try {
      await owlSound.play();
    } catch (error) {
      button.classList.remove("is-playing");
      console.warn("Cannot play owl sound:", error);
      return;
    }

    owlSoundTimer = setTimeout(() => {
      button.classList.remove("is-playing");
    }, 1200);
  });

  owlSound.addEventListener("ended", () => {
    clearTimeout(owlSoundTimer);
    document.querySelectorAll(".owl-sound-button").forEach((button) => {
      button.classList.remove("is-playing");
    });
  });
}

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();

  // Login สำเร็จ แต่ยังไม่เข้า Workspace
  // ให้แสดงหน้าทักทาย (ภาพที่ 3) ก่อน
  sessionStorage.setItem("hooHooLoggedIn", "true");

     document.body.classList.remove("logged-in");
     document.body.classList.add("logged-out");

  closeLoginModal();

  // ยังซ่อนหน้า Workspace ไว้
  appShell.setAttribute("aria-hidden", "true");

  // กลับไปด้านบนของหน้าทักทาย
  window.location.hash = "login";
  window.scrollTo({
    top: 0,
    behavior: "instant"
  });
});

loginSection.addEventListener("click", (event) => {
  if (!loginSection.classList.contains("show-login")) return;
  if (loginPanel.contains(event.target)) return;
  closeLoginModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && loginSection.classList.contains("show-login")) {
    closeLoginModal();
  }
});

logoutButton.addEventListener("click", () => {
  setLoggedIn(false);
  window.location.hash = "login";
});

modeSelect.addEventListener("change", updateMode);
fileAInput.addEventListener("change", (event) => preview(event, previewA, fileALabel, "ไฟล์ A"));
fileBInput.addEventListener("change", (event) => preview(event, previewB, fileBLabel, "ไฟล์ B"));

document.querySelectorAll(".upload-box").forEach((box) => {
  ["dragenter", "dragover"].forEach((eventName) => {
    box.addEventListener(eventName, (event) => {
      event.preventDefault();
      box.classList.add("is-dragging");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    box.addEventListener(eventName, (event) => {
      event.preventDefault();
      box.classList.remove("is-dragging");
    });
  });
});

function updateMode() {
  workspaceVersion++;
  activeRequestController?.abort();
  activeRequestController = null;
  requestBusy = false;
  fileAInput.value = "";
  fileBInput.value = "";
  for (const image of [previewA, previewB]) {
    image.removeAttribute("src");
    image.style.display = "none";
  }
  fileBLabel.textContent = "เลือกไฟล์ B";
  resultBox.replaceChildren();
  resultBox.classList.remove("is-loading", "has-result");
  const button = document.querySelector('.submit-button');
  if (button) {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
  const mode = modeSelect.value;

  if (mode === "single") {
    boxB.classList.add("is-hidden");
    boxB.style.display = "none";

    fileALabel.textContent = "เลือกภาพหลักสำหรับ OCR";
    statusText.textContent = "โหมด OCR + ตรวจคำผิด";

    fileAInput.accept = "image/*,.pdf";
  }

  else if (mode === "compare") {
    boxB.classList.remove("is-hidden");
    boxB.style.display = "";

    fileALabel.textContent = "เลือกไฟล์ A";
    fileBLabel.textContent = "เลือกไฟล์ B";

    statusText.textContent = "โหมดเทียบ 2 ไฟล์";

    fileAInput.accept = "image/*,.pdf";
    fileBInput.accept = "image/*,.pdf";
  }

  else if (mode === "text-proofreader") {
    boxB.classList.add("is-hidden");
    boxB.style.display = "none";

    fileALabel.textContent = "เลือกไฟล์ TXT, DOCX หรือ PDF";
    statusText.textContent = "โหมดตรวจ TXT / DOCX / PDF";

    fileAInput.accept = ".txt,.doc,.docx,.pdf,application/pdf";
    fileBInput.value = "";
    previewB.removeAttribute("src");
    previewB.style.display = "none";
  }

  uploadGrid.classList.toggle("is-compare", mode === "compare");
}

function setLoggedIn(isLoggedIn) {
  document.body.classList.toggle("logged-in", isLoggedIn);
  document.body.classList.toggle("logged-out", !isLoggedIn);
  appShell.setAttribute("aria-hidden", String(!isLoggedIn));
  closeLoginModal();

  if (isLoggedIn) {
    sessionStorage.setItem("hooHooLoggedIn", "true");
  } else {
    sessionStorage.removeItem("hooHooLoggedIn");
  }
}

function openLoginModal() {
  loginSection.classList.add("show-login");
  document.getElementById("loginEmail")?.focus();
}

function closeLoginModal() {
  loginSection.classList.remove("show-login");
}

function enterWorkspace() {
  sessionStorage.setItem("hooHooLoggedIn", "true");
  setLoggedIn(true);
  window.location.hash = "workspace";
  setTimeout(() => {
    document.getElementById("workspace")?.scrollIntoView({ block: "start" });
  }, 50);
}

function preview(event, imageElement, labelElement, label) {
  const file = event.target.files[0];
  if (!file) return;

  labelElement.textContent = `${label}: ${file.name}`;

  if (!file.type.startsWith("image/")) {
    imageElement.removeAttribute("src");
    imageElement.style.display = "none";
    return;
  }

  const previewVersion = workspaceVersion;
  const reader = new FileReader();
  reader.onload = (readerEvent) => {
    if (previewVersion !== workspaceVersion || event.target.files[0] !== file) return;
    imageElement.src = readerEvent.target.result;
    imageElement.style.display = "block";
  };
  reader.readAsDataURL(file);
}

function isDocumentFile(file) {
  const name = String(file?.name || "").toLowerCase();
  const type = String(file?.type || "").toLowerCase();

  return (
    name.endsWith(".pdf") ||
    name.endsWith(".txt") ||
    name.endsWith(".doc") ||
    name.endsWith(".docx") ||
    type.includes("pdf") ||
    type.includes("text/plain") ||
    type.includes("wordprocessingml") ||
    type.includes("msword")
  );
}

function isPdfFile(file) {
  const name = String(file?.name || "").toLowerCase();
  const type = String(file?.type || "").toLowerCase();
  return name.endsWith(".pdf") || type.includes("pdf");
}

async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import("./vendor/pdfjs/pdf.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/pdf.worker.mjs";
      return pdfjs;
    });
  }
  return pdfJsPromise;
}

async function pdfToPngFile(file) {
  const pdfjs = await loadPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const pages = [];
  const gap = 24;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
  // PDF pages often contain Thai body text that becomes too small for OCR at
  // the old ~1,000 px render width. Render PDFs at a higher resolution while
  // keeping ordinary image uploads unchanged.
  // 1,800 px is the stable middle ground for Surya/Datalab: it preserves
  // small Thai glyphs without triggering the model's empty <div><img/></div>
  // response seen with oversized pages.
  const scale = Math.min(4, 1800 / Math.max(baseViewport.width, 1));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    pages.push(canvas);
  }

  const width = Math.max(...pages.map((page) => page.width));
  const height = pages.reduce((sum, page) => sum + page.height, 0)
    + gap * Math.max(0, pages.length - 1);
  if (height > 32000) {
    throw new Error("PDF มีจำนวนหน้ามากเกินกว่าที่จะแปลงเป็นภาพเดียว กรุณาแบ่งไฟล์ก่อนส่งตรวจ");
  }

  const combined = document.createElement("canvas");
  combined.width = width;
  combined.height = height;
  const combinedContext = combined.getContext("2d", { alpha: false });
  combinedContext.fillStyle = "#ffffff";
  combinedContext.fillRect(0, 0, width, height);

  let y = 0;
  for (const page of pages) {
    const x = Math.floor((width - page.width) / 2);
    combinedContext.drawImage(page, x, y);
    y += page.height + gap;
  }

  const blob = await new Promise((resolve, reject) => {
    combined.toBlob(
      (value) => value ? resolve(value) : reject(new Error("ไม่สามารถแปลง PDF เป็น PNG ได้")),
      "image/png"
    );
  });
  const outputName = file.name.replace(/\.pdf$/i, "") + "-pages.png";
  return new File([blob], outputName, { type: "image/png" });
}

function toBrowserOcrPayload(ocr) {
  if (!ocr || !Number.isInteger(ocr.width) || !Number.isInteger(ocr.height) ||
      ocr.width < 1 || ocr.height < 1 || ocr.width * ocr.height > 16000000 ||
      !Array.isArray(ocr.lines)) return null;
  const nx = x => Math.round(Math.max(0, Math.min(1000, x / ocr.width * 1000)));
  const ny = y => Math.round(Math.max(0, Math.min(1000, y / ocr.height * 1000)));
  const regions = [];
  for (const line of ocr.lines.slice(0, 2000)) {
    const text = String(line.text || '').normalize('NFC');
    const glyphs = (line.glyphs || []).filter(g => Array.isArray(g.box) &&
      g.box.length === 4 && g.box.every(Number.isFinite));
    if (!text.trim() || text.length > 10000 || !glyphs.length) continue;
    const boxFor = gs => [
      nx(Math.min(...gs.map(g => g.box[0]))), ny(Math.min(...gs.map(g => g.box[1]))),
      nx(Math.max(...gs.map(g => g.box[2]))), ny(Math.max(...gs.map(g => g.box[3])))
    ];
    const bbox = boxFor(glyphs);
    if (bbox[2] <= bbox[0] || bbox[3] <= bbox[1]) continue;
    const words = [];
    if (typeof Intl.Segmenter === 'function') {
      for (const part of new Intl.Segmenter('th', {granularity:'word'}).segment(text)) {
        if (!part.isWordLike) continue;
        const start = part.index, end = start + part.segment.length;
        const matches = glyphs.filter(g => g.end > start && g.start < end);
        if (!matches.length) continue;
        const wordBox = boxFor(matches);
        if (wordBox[2] > wordBox[0] && wordBox[3] > wordBox[1])
          words.push({text: text.slice(start, end), start, end, bbox: wordBox});
      }
    }
    regions.push({text, bbox, words});
  }
  if (regions.length < 2 || regions.reduce((n, r) => n + r.text.length, 0) < 15) return null;
  return {version:1, engine:'tesseract-browser-7', width:ocr.width, height:ocr.height, regions};
}

async function readPaddleImage(file, parentSignal) {
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(180_000)]);
  const form = new FormData();
  form.append("fileA", file);
  const response = await fetch("/ocr", {method: "POST", body: form, signal});
  if (!response.ok) throw new Error("OCR HTTP " + response.status);
  const result = await response.json();
  if (!Number.isInteger(result.width) || !Number.isInteger(result.height) ||
      result.width < 1 || result.height < 1 || !Array.isArray(result.words)) {
    throw new Error("OCR returned invalid image coordinates");
  }
  const regions = result.words.filter(word =>
    typeof word.text === "string" && word.text.trim() &&
    Array.isArray(word.box) && word.box.length === 4 &&
    word.box.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))
  ).map(word => {
    const xs = word.box.map(point => point[0]);
    const ys = word.box.map(point => point[1]);
    const normalize = (value, size) => Math.round(Math.max(0, Math.min(1000, value / size * 1000)));
    return {
      text: word.text,
      bbox: [normalize(Math.min(...xs), result.width), normalize(Math.min(...ys), result.height),
        normalize(Math.max(...xs), result.width), normalize(Math.max(...ys), result.height)],
      words: [],
      characters: (word.characters || []).map(character => ({
        text:character.text, start:character.start, end:character.end,
        box:character.box.map(point => [
          normalize(point[0], result.width), normalize(point[1], result.height)])
      })),
    };
  }).filter(region => region.bbox[2] > region.bbox[0] && region.bbox[3] > region.bbox[1]);
  if (!regions.length) throw new Error("OCR found no text");
  return {version:1, engine:"openthai-ocr-text", width:result.width, height:result.height, regions};
}

// Location OCR is optional: the server also receives the original image.
async function readImageLocations(file, parentSignal) {
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(90_000)]);
  signal.throwIfAborted();
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, {once:true});
  });
  try {
    return await Promise.race([aborted, HooHooWordLocator.read(file, undefined, signal)]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

async function renderLocalImageResult(file, ocr, isCurrentRequest, incomplete = false) {
  const imageUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  if (!isCurrentRequest()) return;
  const result = HooHooWordLocator.renderLocal(imageUrl, ocr);
  resultBox.classList.remove("is-loading");
  renderResultHtml(result.html);
  statusText.textContent = incomplete
    ? "บริการตรวจคำผิดไม่สำเร็จ — แสดงผลตรวจเบื้องต้น"
    : "ผลตรวจเบื้องต้น";
  if (incomplete && result.reviewCount === 0) {
    const message = document.createElement("p");
    message.textContent = "ยังตรวจคำผิดไม่สำเร็จ ผล 0 รายการนี้ยังยืนยันว่าข้อความถูกต้องไม่ได้ กรุณาลองส่งตรวจอีกครั้ง";
    resultBox.prepend(message);
  }
}

let requestBusy = false;
async function sendToN8N() {
  if (requestBusy) return;
  const fileA = fileAInput.files[0];
  const fileB = fileBInput.files[0];
  const mode = modeSelect.value;
  const effectiveMode =
    mode !== "compare" && isDocumentFile(fileA)
      ? "text-proofreader"
      : mode;

  if (!fileA) {
    resultBox.innerHTML = "กรุณาเลือกไฟล์ A ก่อนส่งตรวจ";
    statusText.textContent = "ยังไม่ได้เลือกไฟล์ A";
    return;
  }

  if (mode === "compare" && !fileB) {
    resultBox.innerHTML = "กรุณาเลือกไฟล์ B สำหรับโหมดเทียบข้อความ";
    statusText.textContent = "ยังไม่ได้เลือกไฟล์ B";
    return;
  }

  const usage = window.HooHooUsage?.start(effectiveMode,mode==='compare'?[fileA,fileB]:[fileA]);
  let usageStatus="ERROR", usageCount=null, usageOutcome="failed", usageDetails=null;
  const requestVersion = workspaceVersion;
  const isCurrentRequest = () => requestVersion === workspaceVersion;
  const setProgress = message => { if (isCurrentRequest()) statusText.textContent = message; };
  const controller = new AbortController();
  activeRequestController = controller;
  requestBusy = true;
  const submitButton = document.querySelector('.submit-button');
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.setAttribute('aria-busy', 'true');
  }
  showCheckingState();
  resultBox.classList.remove("has-result");
  statusText.textContent = "กำลังประมวลผล";

  let browserLocator = null;
  let paddleOcr = null;
  try {
    if (mode === 'compare') {
      const result = await HooHooCompare.compare(fileA, fileB, message => {
        setProgress(message);
      });
      if (!isCurrentRequest()) return;
      resultBox.classList.remove('is-loading');
      renderResultHtml(HooHooCompare.render(result));
      usageDetails={file_name:[fileA.name,fileB.name].join(' / '),bot_output:result.uncertain.length?'มีรายการต้องตรวจเพิ่มเติม':'ประมวลผลการเปรียบเทียบเสร็จ',corrections:result.changes.slice(0,100).map(c=>({wrong:c.before||'(ไม่มีข้อความ)',correct:c.after||'(ข้อความหาย)',context:c.contextA||''}))};
      usageStatus=result.uncertain.length?'ERROR':'SUCCESS'; usageOutcome=result.uncertain.length?'partial':'complete'; usageCount=result.changes.length;
      statusText.textContent = result.uncertain.length ? 'ตรวจเสร็จ — มีรายการต้องตรวจเพิ่มเติม' : 'ตรวจเสร็จแล้ว';
      return;
    }
    let uploadFileA = fileA;
    let uploadFileB = fileB;

    if (mode === "compare" && (isPdfFile(fileA) || isPdfFile(fileB))) {
      statusText.textContent = "กำลังแปลง PDF เป็นภาพสำหรับ Datalab";
      [uploadFileA, uploadFileB] = await Promise.all([
        isPdfFile(fileA) ? pdfToPngFile(fileA) : Promise.resolve(fileA),
        isPdfFile(fileB) ? pdfToPngFile(fileB) : Promise.resolve(fileB),
      ]);
    }

    if (effectiveMode === 'single' && /^image\//.test(fileA.type)) {
      statusText.textContent = 'กำลังอ่านข้อความและตำแหน่งจากภาพ';
      const readings = await Promise.allSettled([
        readPaddleImage(fileA, controller.signal),
        readImageLocations(fileA, controller.signal),
      ]);
      if (readings[0].status === "fulfilled") paddleOcr = readings[0].value;
      else console.warn("OCR unavailable", readings[0].reason);
      if (readings[1].status === "fulfilled") browserLocator = readings[1].value;
      else console.warn("Browser OCR unavailable", readings[1].reason);
    }
    if (!isCurrentRequest()) return;
    const localImagePreview = ["localhost", "127.0.0.1"].includes(location.hostname)
      && new URLSearchParams(location.search).get("local-ocr") === "1"
      && effectiveMode === "single" && /^image\//.test(fileA.type);
    if (localImagePreview) {
      if (!browserLocator?.lines.length) throw new Error("อ่านตัวอักษรจากภาพในเบราว์เซอร์ไม่สำเร็จ");
      await renderLocalImageResult(fileA, browserLocator, isCurrentRequest);
      return;
    }
    const browserOcr = paddleOcr || toBrowserOcrPayload(browserLocator);

    const form = new FormData();
    if (browserOcr) form.append('browserOCR', JSON.stringify(browserOcr));
    form.append("mode", effectiveMode);
    form.append("fileA", uploadFileA);
    if (mode === "compare") form.append("fileB", uploadFileB);

    const endpoint =
     effectiveMode === "compare"
       ? OCR_COMPARE_ENDPOINT
       : effectiveMode === "text-proofreader"
         ? TEXT_ENDPOINT
         : OCR_ENDPOINT;

setProgress(browserOcr ? "กำลังส่งข้อความและไฟล์ต้นฉบับไปตรวจ" : "กำลังส่งไฟล์ต้นฉบับไปตรวจ");
    let json;
    const auditOptions = {
      signal: controller.signal,
      onProgress: ({checked, total}) => setProgress('ตรวจด้วยโมเดลภายในแล้ว ' + checked + ' / ' + total + ' บรรทัด'),
    };
    if (effectiveMode === 'single' && /^image\//.test(fileA.type)) {
      if (!browserOcr) throw Error('อ่านข้อความจากภาพไม่สำเร็จ กรุณาลองใหม่');
      json = await HooHooImageAudit.run(fileA, browserOcr, auditOptions);
    } else {
      json = await HooHooImageAudit.runDocument(fileA, auditOptions);
    }

    if (!isCurrentRequest()) return;
    const html = Array.isArray(json) ? json[0]?.html : json?.html;

    if (browserLocator?.lines.length && (typeof html !== "string" || !html.trim())) {
      // Use the local image result when the service sends no usable result.
      throw new Error("บริการตรวจเอกสารไม่ได้ส่งผลตรวจภาพกลับมา");
    }

    if (html) {
      let finalHtml = html;
      if(effectiveMode === "text-proofreader") usageDetails=window.HooHooUsage?.fromHtml(html,fileA.name);
      let needsReview = effectiveMode === 'single' || Boolean(json.incomplete);
      let noVerifiedLines = Boolean(json.incomplete && json.lineCoverage?.checked === 0);
      if (effectiveMode === 'single' && /^image\//.test(fileA.type)) {
        statusText.textContent = 'กำลังยืนยันตำแหน่งคำจากภาพจริง';
        const imageLocations = browserLocator || {
          width:paddleOcr?.width, height:paddleOcr?.height, lines:[]
        };
        if (paddleOcr) {
          imageLocations.paddleRegions = paddleOcr.regions.map(region => ({
            text:region.text,
            characters:(region.characters || []).map(character => ({
              start:character.start, end:character.end,
              box:[Math.min(...character.box.map(p=>p[0])), Math.min(...character.box.map(p=>p[1])),
                Math.max(...character.box.map(p=>p[0])), Math.max(...character.box.map(p=>p[1]))]
                .map((value,index)=>value/1000*(index%2?imageLocations.height:imageLocations.width))
            })),
            box:region.bbox.map((value,index) =>
              value / 1000 * (index % 2 ? imageLocations.height : imageLocations.width))
          }));
        }
        const checked = HooHooWordLocator.reanchor(html, imageLocations);
        finalHtml = checked.html;
        needsReview = !browserOcr || checked.incompleteCoverage || checked.reviewCount > 0;
        noVerifiedLines = checked.incompleteCoverage && checked.checkedLines === 0;
        if (!browserOcr) {
          finalHtml += '<p>อ่านตำแหน่งข้อความจากภาพได้ไม่ครบ โปรดตรวจทานคำแนะนำกับต้นฉบับ</p>';
        }
      } else if (effectiveMode === 'single' && /\.pdf$/i.test(fileA.name)) {
        try {
          const checked = await HooHooWordLocator.annotatePdf(html,fileA,setProgress);
          finalHtml = checked.html;
        } catch (error) {
          finalHtml = HooHooWordLocator.preserveOriginal(html);
          const warning = document.createElement('p');warning.textContent='ยังไม่ได้ยืนยันตำแหน่ง: '+error.message;
          finalHtml += warning.outerHTML;
        }
      } else if (effectiveMode === 'text-proofreader' && isPdfFile(fileA)) {
        try {
          const checked = await HooHooWordLocator.annotatePdf(html, fileA, setProgress, {hoverOnly:true,sourcePages:json.sourcePages});
          finalHtml = checked.html;
          needsReview = checked.count > 0;
        } catch (error) {
          const warning = document.createElement('p');
          warning.textContent = 'ยังแสดงตำแหน่งคำบน PDF ไม่สำเร็จ: ' + error.message;
          finalHtml += warning.outerHTML;
          needsReview = true;
        }
      } else if (effectiveMode === 'single') {
        finalHtml = HooHooWordLocator.preserveOriginal(html);
      }
      if (!isCurrentRequest()) return;
      resultBox.classList.remove("is-loading");
      renderResultHtml(finalHtml);
      usageDetails=usageDetails || window.HooHooUsage?.fromHtml(finalHtml,fileA.name);
      usageStatus=(json.incomplete||noVerifiedLines)?"ERROR":"SUCCESS"; usageOutcome=(json.incomplete||noVerifiedLines)?"partial":"complete"; usageCount=Number.isInteger(json.correctionCount)?json.correctionCount:null;
      statusText.textContent = noVerifiedLines
        ? 'ยังยืนยันผลตรวจไม่ได้'
        : needsReview ? 'ประมวลผลแล้ว — โปรดตรวจทานกับต้นฉบับ' : 'ประมวลผลเสร็จแล้ว';
    } else {
      resultBox.classList.remove("is-loading");
      resultBox.innerHTML = `
ไม่พบผลลัพธ์ที่แสดงผลได้

${JSON.stringify(json, null, 2)}
      `;
      statusText.textContent = "ไม่พบผลลัพธ์";
    }
  } catch (error) {
    if (!isCurrentRequest()) return;
    resultBox.classList.remove("is-loading");
    if (browserLocator?.lines.length) {
      try {
        console.warn("Full proofreading failed", error);
        await renderLocalImageResult(fileA, browserLocator, isCurrentRequest, true);
        return;
      } catch (fallbackError) {
        console.warn("Local spelling result unavailable", fallbackError);
      }
    }
    if (!isCurrentRequest()) return;
    resultBox.textContent = error.name === "TimeoutError"
      ? "บริการตรวจเอกสารใช้เวลานานเกินกำหนด กรุณาลองส่งใหม่หรือแบ่งเอกสารเป็นไฟล์ย่อย"
      : `ตรวจเอกสารไม่สำเร็จ: ${error.message}`;
    usageDetails={file_name:fileA.name,bot_output:resultBox.textContent,corrections:[]};
    statusText.textContent = "ประมวลผลไม่สำเร็จ";
  } finally {
    usage?.finish(usageStatus,usageCount,controller.signal.aborted?"cancelled":usageOutcome,usageDetails);
    if (!isCurrentRequest()) return;
    activeRequestController = null;
    requestBusy = false;
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.removeAttribute('aria-busy');
    }
  }
}

function showCheckingState() {
  resultBox.classList.add("is-loading");
  resultBox.innerHTML = `
    <div class="checking-state" aria-live="polite">
      <div class="checking-owl">
        <img src="assets/hooq-logo-animation-alpha.png" alt="" />
      </div>
      <button class="owl-sound-button owl-sound-button-checking" type="button" aria-label="เล่นเสียงฮูกฮูก" title="เล่นเสียงฮูกฮูก">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          <path d="M15 9.5a4 4 0 0 1 0 5" />
          <path d="M18 7a8 8 0 0 1 0 10" />
        </svg>
        <span>ฟังเสียงฮูกฮูก</span>
      </button>
      <div class="checking-copy">
        <strong>ฮูก ฮูก กำลังตรวจเอกสาร</strong>
        <span>กำลังอ่านภาพ ค้นหาคำผิด และเตรียมคำแนะนำ...</span>
      </div>
      <div class="checking-dots" aria-hidden="true">
        <i></i><i></i><i></i>
      </div>
    </div>
  `;
}

function renderResultHtml(html) {
  resultBox.innerHTML = `
    <div class="n8n-frame-wrap">
      <iframe class="n8n-result-frame" title="ผลลัพธ์การตรวจ" scrolling="no"></iframe>
    </div>
  `;

  resultBox.classList.add("has-result");
  const frame = resultBox.querySelector(".n8n-result-frame");
  frame.srcdoc = buildResultFrameHtml(html);
  frame.addEventListener("load", () => {
    setupResultCoordinates(frame);
    resizeResultFrame(frame);
    requestAnimationFrame(() => resizeResultFrame(frame));
    setTimeout(() => resizeResultFrame(frame), 250);
    setTimeout(() => resizeResultFrame(frame), 800);
  });
}

function buildResultFrameHtml(html) {
  const frameStyle = `
    <style>
      html,
      body {
        width: 100%;
        margin: 0;
        padding: 0;
        overflow: visible;
        background: transparent;
      }

      body {
        display: flex !important;
        flex-direction: column !important;
        justify-content: flex-start !important;
        align-items: stretch !important;
        box-sizing: border-box;
        padding: 0 !important;
      }

      .coordinate-toolbar {
        position: sticky;
        top: 0;
        z-index: 100;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 14px;
        width: min(100%, 1080px);
        box-sizing: border-box;
        margin: 0 auto 10px;
        padding: 8px 12px;
        border: 1px solid #d9dee3;
        border-radius: 10px;
        color: #2f3a4a;
        background: rgba(255, 255, 255, 0.96);
        font: 13px/1.4 Arial, Tahoma, sans-serif;
        text-align: left;
      }

      .coordinate-toolbar strong {
        color: #008f87;
      }

      .coordinate-toolbar label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-left: auto;
        cursor: pointer;
      }

      .result-wrap {
        display: flex !important;
        flex-direction: column !important;
        align-items: stretch !important;
        justify-content: flex-start !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 auto !important;
        box-sizing: border-box !important;
        overflow: visible !important;
        text-align: center !important;
      }

      .wrapper {
        position: relative !important;
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        line-height: 0 !important;
        overflow: visible !important;
        text-align: left !important;
        transform-origin: top left !important;
      }

      .wrapper img {
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        height: auto !important;
        margin: 0 !important;
        object-fit: contain !important;
      }

      .coordinate-grid {
        position: absolute;
        inset: 0;
        z-index: 1;
        display: none;
        box-sizing: border-box;
        border-top: 2px solid rgba(0, 143, 135, 0.8);
        border-left: 2px solid rgba(0, 143, 135, 0.8);
        background-image:
          repeating-linear-gradient(
            to right,
            rgba(0, 143, 135, 0.28) 0,
            rgba(0, 143, 135, 0.28) 1px,
            transparent 1px,
            transparent 100px
          ),
          repeating-linear-gradient(
            to bottom,
            rgba(0, 143, 135, 0.28) 0,
            rgba(0, 143, 135, 0.28) 1px,
            transparent 1px,
            transparent 100px
          );
        pointer-events: none;
      }

      .coordinate-grid.is-visible {
        display: block;
      }

      .ocr-fix-line {
        position: absolute !important;
        z-index: 2 !important;
        pointer-events: none !important;
      }

      .ocr-fix-text {
        position: absolute !important;
        z-index: 3 !important;
        pointer-events: none !important;
      }

      .correction-panel,
      .n8n-correction-panel {
        position: relative !important;
        display: flex !important;
        align-items: center !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 16px auto 0 !important;
        opacity: 1 !important;
        visibility: visible !important;
        transform: none !important;
        animation: none !important;
        transition: none !important;
      }
    </style>
  `;

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${frameStyle}</head>`);
  }

  return `<!doctype html>
<html lang="th">
  <head>
    <meta charset="UTF-8" />
    ${frameStyle}
  </head>
  <body>${html}</body>
</html>`;
}

function setupResultCoordinates(frame) {
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow) return;

  const wrapper = frameDocument.querySelector(".wrapper");
  const image = wrapper?.querySelector("img");
  if (!wrapper || !image) return;

  const initialize = () => {
    const imageWidth = image.naturalWidth;
    const imageHeight = image.naturalHeight;
    if (!imageWidth || !imageHeight) return;

    wrapper.dataset.imageWidth = String(imageWidth);
    wrapper.dataset.imageHeight = String(imageHeight);
    wrapper.style.setProperty("width", "100%", "important");
    wrapper.style.setProperty("max-width", `${imageWidth}px`, "important");
    wrapper.style.setProperty("aspect-ratio", `${imageWidth} / ${imageHeight}`, "important");
    image.style.setProperty("width", "100%", "important");
    image.style.setProperty("height", "100%", "important");
    image.style.setProperty("max-width", "100%", "important");
    image.style.setProperty("object-fit", "contain", "important");

    let grid = wrapper.querySelector(".coordinate-grid");
    if (!grid) {
      grid = frameDocument.createElement("div");
      grid.className = "coordinate-grid";
      grid.setAttribute("aria-hidden", "true");
      wrapper.appendChild(grid);
    }

    let toolbar = frameDocument.querySelector(".coordinate-toolbar");
    if (!toolbar) {
      toolbar = frameDocument.createElement("div");
      toolbar.className = "coordinate-toolbar";
      toolbar.innerHTML = `
        <span>ขนาดภาพ <strong data-image-size></strong></span>
        <span>พิกัด <strong data-coordinate>X 0, Y 0 px</strong></span>
        <span>สัดส่วน <strong data-percent>X 0.00%, Y 0.00%</strong></span>
        <label><input type="checkbox" data-grid-toggle> แสดง Grid 100 px</label>
      `;
      frameDocument.body.prepend(toolbar);
    }

    toolbar.querySelector("[data-image-size]").textContent =
      `${imageWidth} x ${imageHeight} px`;

    toolbar.querySelector("[data-grid-toggle]").addEventListener("change", (event) => {
      grid.classList.toggle("is-visible", event.target.checked);
    });

    wrapper.addEventListener("pointermove", (event) => {
      const rect = image.getBoundingClientRect();
      const x = Math.max(0, Math.min(imageWidth, (event.clientX - rect.left) * imageWidth / rect.width));
      const y = Math.max(0, Math.min(imageHeight, (event.clientY - rect.top) * imageHeight / rect.height));

      toolbar.querySelector("[data-coordinate]").textContent =
        `X ${Math.round(x)}, Y ${Math.round(y)} px`;
      toolbar.querySelector("[data-percent]").textContent =
        `X ${(x / imageWidth * 100).toFixed(2)}%, Y ${(y / imageHeight * 100).toFixed(2)}%`;
    });

    const fitResultToFrame = () => {
      const horizontalPadding = 8;
      const availableWidth = Math.max(1, frameDocument.documentElement.clientWidth - horizontalPadding);
      const scale = Math.min(1, availableWidth / imageWidth);
      wrapper.style.setProperty("--ocr-scale", String(scale), "important");
      requestAnimationFrame(() => resizeResultFrame(frame));
    };

    fitResultToFrame();
    frameWindow.addEventListener("resize", fitResultToFrame);
  };

  if (image.complete) {
    initialize();
  } else {
    image.addEventListener("load", initialize, { once: true });
  }
}

function resizeResultFrame(frame) {
  const documentElement = frame.contentDocument?.documentElement;
  const body = frame.contentDocument?.body;
  if (!documentElement || !body) return;

  const height = Math.max(
    420,
    documentElement.scrollHeight,
    body.scrollHeight,
    body.offsetHeight,
  );

  frame.style.height = `${height}px`;
}

updateMode();

sessionStorage.removeItem("hooHooLoggedIn");
setLoggedIn(false);

const chatbotWidget = document.getElementById("chatbotWidget");
const chatbotToggle = document.getElementById("chatbotToggle");
const chatbotClose = document.getElementById("chatbotClose");

chatbotToggle.addEventListener("click", function () {
  chatbotWidget.classList.toggle("open");
  chatbotToggle.setAttribute(
    "aria-expanded",
    chatbotWidget.classList.contains("open")
  );
});

chatbotClose.addEventListener("click", function () {
  chatbotWidget.classList.remove("open");
  chatbotToggle.setAttribute("aria-expanded", "false");
});

const chatbotForm = document.getElementById("chatbotForm");
const chatbotInput = document.getElementById("chatbotInput");
const chatbotMessages = document.getElementById("chatbotMessages");

function normalizeChatRequest(message) {
  const normalized = String(message || "").normalize("NFC").trim();
  const isMeaningQuestion =
    /(หมายความว่า|ความหมาย|แปลว่าอะไร|นิยาม)/u.test(normalized);
  const isSpellingQuestion =
    /(สอนเขียน|เขียน|สะกด|ถูกไหม|ถูกหรือไม่|คำที่ถูก|แก้เป็น)/u.test(normalized);

  if (isMeaningQuestion) {
    const meaningTarget = normalized
      .replace(/^(?:ช่วย)?\s*(?:คำว่า|คำ)?\s*/u, "")
      .split(/(?:ใช่|ใช้)(?:ไหม|หรือ|หรอ)?|เขียน|สะกด|ความหมาย|หมายความ|แปลว่า|คืออะไร/u)[0]
      .replace(/[\s?!。.]+$/u, "")
      .trim();

    // บังคับให้ Router เข้าโหมดอธิบายคำ ไม่หลงไปตอบคำสั่งในประโยค
    return meaningTarget
      ? `คำว่า ${meaningTarget} เขียนอย่างไร และหมายความว่าอะไร`
      : normalized;
  }

  if (!isSpellingQuestion) return normalized;

  const target = normalized
    .replace(/^(?:ช่วย)?\s*(?:คำว่า|คำ)?\s*/u, "")
    .replace(/^(?:ช่วย)?\s*(?:เขียน|สะกด)\s*/u, "")
    .replace(/(?:สอน)?(?:เขียน|สะกด)(?:ว่า|ยังไง|อย่างไร|ไง)?[\s?!。.]*$/u, "")
    .replace(/(?:ถูกไหม|ถูกหรือไม่|คำที่ถูก|แก้เป็น).*$/u, "")
    .trim();

  // ส่งรูปแบบเดียวให้ Workflow เพื่อไม่ให้โมเดลหยิบคำสั่ง เช่น "สอน/เขียน/ไง" มาตอบ
  return target ? `${target} เขียนอย่างไร` : normalized;
}



let chatPending=false;
chatbotForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const message = chatbotInput.value.trim();

  if (!message || chatPending) return;
  chatPending=true;
  const chatSendButton=chatbotForm.querySelector('button[type="submit"]');
  if(chatSendButton)chatSendButton.disabled=true;

  const chatUsage=window.HooHooUsage?.start("chat");
  let chatSuccess=false, chatAnswer="";
  addChatMessage(message, "user");

  chatbotInput.value = "";

const typingIndicator = document.createElement("div");
typingIndicator.id = "typing-indicator";
typingIndicator.className = "chat-message bot typing-indicator";
typingIndicator.innerHTML = "<span></span><span></span><span></span>";

chatbotMessages.appendChild(typingIndicator);
chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

try {

  const response = await HooHooChatTransport.send(HOOHOO_CHAT_ENDPOINT, normalizeChatRequest(message));

    const raw = await response.text();
    if (!response.ok) {
      let failure="เชื่อมต่อ HOO HOO ไม่สำเร็จ";
      try { const parsed=JSON.parse(raw);if(typeof parsed.error==="string")failure=parsed.error; } catch {}
      throw new Error(failure);
    }
    chatSuccess=response.ok && Boolean(raw.trim());

let answer = raw;

try {
  const data = JSON.parse(raw);
  if (data.message === "Workflow execution failed") {
    chatSuccess=false;
    answer = "ขออภัยค่ะ ระบบประมวลผลไม่สำเร็จ กรุณาลองส่งคำถามอีกครั้ง";
  } else {
    answer = data.text || data.reply || data.html || data.message || raw;
  }
} catch (e) {
  answer = raw;
}


typingIndicator.remove();
chatAnswer=answer||"HOO HOO ยังไม่มีคำตอบ";
addChatMessage(
  answer || "HOO HOO ยังไม่มีคำตอบ",
  "bot"
);

} catch (err) {

  typingIndicator.remove();

  console.error(err);

    chatAnswer=err.message||"เชื่อมต่อ HOO HOO ไม่สำเร็จ";
    addChatMessage(
      chatAnswer,
      "bot"
    );
  } finally { chatPending=false;if(chatSendButton)chatSendButton.disabled=false;chatUsage?.finish(chatSuccess?"SUCCESS":"ERROR",null,chatSuccess?"complete":"failed",{user_input:message,bot_output:chatAnswer||"เชื่อมต่อ HOO HOO ไม่สำเร็จ"}); }
});

function addChatMessage(text, type) {

  const div = document.createElement("div");

  div.className = "chat-message " + type;

  div.innerText = text;

  chatbotMessages.appendChild(div);

  chatbotMessages.scrollTop =
  chatbotMessages.scrollHeight;
}
