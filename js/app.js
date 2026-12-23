const DATA_BASE = "data/";

const elements = {
  pages: [...document.querySelectorAll(".page")],
  navLinks: [...document.querySelectorAll("[data-page]")],
  about: document.getElementById("about-content"),
  publications: document.getElementById("publications-list"),
  reportYear: document.getElementById("report-year"),
  reportViewer: document.getElementById("report-viewer"),
  error: document.getElementById("load-error"),
  nav: document.getElementById("main-nav"),
  menuToggle: document.querySelector(".menu-toggle")
};

async function loadText(path) {
  const response = await fetch(`${DATA_BASE}${path}`);
  if (!response.ok) throw new Error(`Не вдалося завантажити ${path} (код ${response.status})`);
  return response.text();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

// Форматувальник заголовків, абзаців, маркованих і нумерованих списків та виділення жирним.
function formatInline(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function formatText(text) {
  const lines = text.trim().split(/\r?\n/);
  const output = [];
  let paragraph = [];
  let list = [];
  let orderedList = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      output.push(`<p>${paragraph.map(formatInline).join(" ")}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      output.push(`<ul>${list.map(item => `<li>${formatInline(item)}</li>`).join("")}</ul>`);
      list = [];
    }
  };
  const flushOrderedList = () => {
    if (orderedList.length) {
      output.push(`<ol>${orderedList.map(item => `<li>${formatInline(item)}</li>`).join("")}</ol>`);
      orderedList = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph(); flushList(); flushOrderedList();
      continue;
    }
    if (line.startsWith("# ")) {
      flushParagraph(); flushList(); flushOrderedList();
      output.push(`<h2>${formatInline(line.slice(2))}</h2>`);
    } else if (line.startsWith("## ")) {
      flushParagraph(); flushList(); flushOrderedList();
      output.push(`<h3>${formatInline(line.slice(3))}</h3>`);
    } else if (line.startsWith("- ")) {
      flushParagraph(); flushOrderedList();
      list.push(line.slice(2));
    } else if (/^\d+\.\s+/.test(line)) {
      flushParagraph(); flushList();
      orderedList.push(line.replace(/^\d+\.\s+/, ""));
    } else {
      flushList(); flushOrderedList();
      paragraph.push(line);
    }
  }
  flushParagraph(); flushList(); flushOrderedList();
  return output.join("\n");
}

function parseTsv(text) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#"))
    .map(line => line.split("\t"));
}

function formatPublicationList(text) {
  const items = text.split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.startsWith("- "))
    .map(line => line.slice(2));

  if (!items.length) {
    return '<p class="muted">Публікацій поки що немає.</p>';
  }

  return `<ul class="publication-items">${items.map(item => {
    const match = item.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
    if (!match) return `<li>${escapeHtml(item)}</li>`;
    const before = item.slice(0, match.index);
    const after = item.slice(match.index + match[0].length);
    return `<li>${escapeHtml(before)}<a href="${escapeHtml(match[2])}" target="_blank" rel="noopener noreferrer">${escapeHtml(match[1])}</a>${escapeHtml(after)}</li>`;
  }).join("")}</ul>`;
}

function showPage(pageName) {
  const validPage = ["info", "publications", "reports"].includes(pageName) ? pageName : "info";
  elements.pages.forEach(page => { page.hidden = page.id !== validPage; });
  elements.navLinks.forEach(link => {
    const active = link.dataset.page === validPage;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  elements.nav.classList.remove("open");
  elements.menuToggle.setAttribute("aria-expanded", "false");
  document.title = `${validPage === "info" ? "Про нас" : validPage === "publications" ? "Публікації" : "Річні звіти"} | ${siteName}`;
}

async function loadAbout() {
  elements.about.innerHTML = formatText(await loadText("about.txt"));
}

async function loadPublications() {
  elements.publications.innerHTML = formatPublicationList(await loadText("publications.txt"));
}

async function loadReportIndex() {
  const rows = parseTsv(await loadText("reports.txt"));
  elements.reportYear.innerHTML = '<option value="">Оберіть рік</option>' + rows.map(([year]) =>
    `<option value="${escapeHtml(year)}">${escapeHtml(year)}</option>`).join("");
  if (rows.length === 1) {
    elements.reportYear.innerHTML = `<option value="${escapeHtml(rows[0][0])}">${escapeHtml(rows[0][0])}</option>`;
    await showReport(rows[0][0]);
  }
}

async function showReport(year) {
  if (!year) {
    elements.reportViewer.innerHTML = '<div class="empty-state"><span class="empty-icon">▤</span><h2>Оберіть рік</h2><p>Тут з’явиться вибраний звіт.</p></div>';
    return;
  }
  const row = (await loadText("reports.txt")).split(/\r?\n/)
    .filter(line => line.trim() && !line.trim().startsWith("#"))
    .map(line => line.split("\t")).find(parts => parts[0] === year);
  if (!row) return;
  const [, title, filename, description] = row;
  const rawContent = await loadText(`reports/${filename}`);
  const lines = rawContent.trimStart().split(/\r?\n/);
  if (lines[0]?.trim() === `# ${title || `Річний звіт за ${year} рік`}`) lines.shift();
  const content = lines.join("\n");
  elements.reportViewer.innerHTML = `
    <h2>${escapeHtml(title || `Річний звіт за ${year} рік`)}</h2>
    ${description ? `<p>${escapeHtml(description)}</p>` : ""}
    <div class="prose report-content">${formatText(content)}</div>
  `;
}

let siteName = "Одеська політехніка";

async function init() {
  try {
    const config = await loadText("site.txt");
    const nameLine = config.split(/\r?\n/).find(line => line.startsWith("name="));
    if (nameLine) siteName = nameLine.slice(5).trim() || siteName;
    document.querySelectorAll("[data-site-name]").forEach(node => { node.textContent = siteName; });
    await Promise.all([loadAbout(), loadPublications(), loadReportIndex()]);
  } catch (error) {
    elements.error.hidden = false;
    elements.error.textContent = `Не вдалося завантажити частину матеріалів. ${error.message}. Переконайтеся, що сайт відкрито через HTTP, а не як локальний файл.`;
  }

  showPage(location.hash.slice(1) || "info");
  window.addEventListener("hashchange", () => showPage(location.hash.slice(1)));
  elements.reportYear.addEventListener("change", async event => {
    try { await showReport(event.target.value); }
    catch (error) {
      elements.reportViewer.innerHTML = `<p class="muted">Не вдалося завантажити звіт: ${escapeHtml(error.message)}</p>`;
    }
  });
  elements.menuToggle.addEventListener("click", () => {
    const open = elements.nav.classList.toggle("open");
    elements.menuToggle.setAttribute("aria-expanded", String(open));
  });
}

init();
