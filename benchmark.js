const themeButton = document.querySelector(".theme-toggle");
const darkImage = document.querySelector(".hero picture source");

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = theme;
  darkImage.media = dark ? "all" : "not all";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  themeButton.title = label;
  themeButton.setAttribute("aria-label", label);
}

applyTheme(document.documentElement.dataset.theme);
themeButton.hidden = false;
themeButton.addEventListener("click", () => {
  preferredTheme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  applyTheme(preferredTheme);
  try { localStorage.setItem("lesion-agent-theme", preferredTheme); } catch {}
});
systemTheme.addEventListener("change", event => {
  if (!preferredTheme) applyTheme(event.matches ? "dark" : "light");
});

const switches = document.querySelectorAll(".switch button");
let task = "search";
const modalityControl = document.getElementById("modality");
const cohortControl = document.getElementById("cohort");
const caption = document.getElementById("metric-caption");
const snapshot = document.getElementById("result-snapshot");
const region = document.getElementById("results-region");

// Artwork from the Qwen and Lingshu project sites, the OctoMed paper,
// Google DeepMind's Gemma navigation, the Thinking Machines Lab site, Mistral's brand assets,
// and the inclusionAI and NVIDIA publisher avatars on Hugging Face.
// Meta and Mistral AI marks from https://github.com/simple-icons/simple-icons/tree/develop/icons
const modelLogos = new Map([
  ["Qwen4-35B-A3B-FP8", "qwen.png"],
  ["Qwen3.8-Flash-Next 180B NVFP4", "qwen.png"],
  ["OctoMed-32B", "octomed.png"],
  ["Lingshu-I-8B", "lingshu.png"],
  ["MedGemma 2 26B A4B IT", "gemma.svg"],
  ["Gemma 4 26B-A4B IT", "gemma.svg"],
  ["Muse-Glimmer 1.5 30B", "meta.svg"],
  ["NemoChonk Nano 95B A7B Preview", "mistral.svg"],
  ["Mistral Small 4 NVFP4", "mistral-small-4.svg"],
  ["Inkling 2 Mini", "thinking-machines.png"],
  ["LingSante 3.1 Air VL MXFP4", "inclusionai.jpeg"],
  ["Nemotron 3.5 Super VL 120B NVFP4", "nvidia.png"],
]);
const medals = ["gold", "silver", "bronze"];

const integer = new Intl.NumberFormat("en");
const decimal = new Intl.NumberFormat("en", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const signedDice = new Intl.NumberFormat("en", {
  signDisplay: "exceptZero", minimumFractionDigits: 3, maximumFractionDigits: 3,
});
const snapshotDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeZone: "Europe/Paris",
});

let data;

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function modelLabel(model, method) {
  const label = node("span", undefined, "model-label");
  const logo = modelLogos.get(model);
  if (logo) {
    const mark = node("img", undefined, "model-logo");
    mark.src = `./model-logos/${logo}`;
    mark.alt = "";
    label.append(mark);
  }
  const name = node("span");
  name.append(node("span", model));
  if (method) name.append(node("span", method, "run-status"));
  label.append(name);
  return label;
}

function showEmpty(title, description) {
  const empty = node("div", undefined, "empty");
  empty.append(node("strong", title), node("p", description));
  region.replaceChildren(empty);
  region.removeAttribute("tabindex");
}

function updateFilter(control, entries, key, allLabel) {
  const current = control.value;
  const names = [...new Set(entries.map((row) => row[key]).filter((name) => name && name !== "all"))].sort();
  control.replaceChildren(new Option(allLabel, "all"), ...names.map((name) => new Option(name, name)));
  control.value = names.includes(current) ? current : "all";
  control.closest("label").hidden = names.length === 0;
}

function formatNumber(value, formatter = decimal) {
  return Number.isFinite(value) ? formatter.format(value) : "—";
}

function rankResults(rows, scoreKey) {
  const completed = [];
  const unranked = [];
  for (const row of rows) {
    const eligible = row.status === "Complete" && row.cases === row.planned_cases && Number.isFinite(row[scoreKey]);
    (eligible ? completed : unranked).push(row);
  }
  completed.sort((a, b) => b[scoreKey] - a[scoreKey] || a.model.localeCompare(b.model));
  unranked.sort((a, b) => b.cases - a.cases || a.model.localeCompare(b.model));

  let rank;
  const ranked = completed.map((row, index) => {
    if (row[scoreKey] !== completed[index - 1]?.[scoreKey]) rank = index + 1;
    return { ...row, rank };
  });
  return [...ranked, ...unranked];
}

function metricColumns(task) {
  if (task === "search") {
    return [
      ["Detection rate", "detection_rate", percent],
      ["Mean Dice", "mean_dice", decimal, true],
      ["Dice if detected", "mean_dice_detected", decimal],
      ["Negatives with mask", "negative_cases_with_masks", integer],
    ];
  }
  return [
    ["Initial Dice", "initial_dice", decimal],
    ["Final Dice", "mean_dice", decimal],
    ["Dice gain", "delta_dice", signedDice, true],
    ["After 1 edit", "dice_at_1", decimal],
    ["After 3 edits", "dice_at_3", decimal],
    ["After 5 edits", "dice_at_5", decimal],
  ];
}

function formatCell(result, key, formatter) {
  const value = formatter ? formatNumber(result[key], formatter) : (result[key] ?? "—");
  if (key === "cases" && result.planned_cases) {
    return `${value} / ${integer.format(result.planned_cases)}`;
  }
  if (key === "negative_cases_with_masks" && result.negative_cases) {
    return `${value} / ${integer.format(result.negative_cases)}`;
  }
  return value;
}

function showResults(rows, task) {
  const columns = [["Rank", "rank", integer], ["Model", "model"], ["Cases", "cases", integer], ...metricColumns(task)];
  const table = node("table", undefined, `${task}-results`);
  const title = task === "search" ? "Find and segment" : "Mask correction";
  table.append(node("caption", `${title} · Held-out results`, "visually-hidden"));
  const head = node("thead");
  const headings = node("tr");
  for (const [label, key, formatter] of columns) {
    const cell = node("th", label, formatter ? "number" : undefined);
    cell.dataset.col = key;
    if (key === "rank") cell.classList.add("rank-cell");
    if (key === (task === "search" ? "mean_dice" : "delta_dice")) {
      cell.setAttribute("aria-sort", "descending");
      const direction = node("span", "↓", "sort");
      direction.setAttribute("aria-hidden", "true");
      cell.append(direction);
    }
    cell.scope = "col";
    headings.append(cell);
  }
  head.append(headings);
  const body = node("tbody");
  const primaryKey = columns.find(column => column[3])[1];
  const maxScore = Math.max(0, ...rows.map(row => row[primaryKey]).filter(Number.isFinite));
  for (const result of rows) {
    const row = node("tr");
    for (const [label, key, formatter, primary] of columns) {
      const cell = node(key === "model" ? "th" : "td", formatCell(result, key, formatter),
        primary ? "number primary-metric" : formatter ? "number" : undefined);
      cell.dataset.col = key;
      cell.dataset.label = label;
      if (primary && Number.isFinite(result[key]) && maxScore > 0) {
        const bar = node("span", undefined, "bar");
        bar.style.setProperty("--fill", Math.max(0, result[key] / maxScore * 100) + "%");
        bar.setAttribute("aria-hidden", "true");
        cell.prepend(bar);
      }
      if (key === "rank") {
        cell.classList.add("rank-cell");
        const medal = medals[result.rank - 1];
        if (medal) {
          const badge = node("span", result.rank, "medal " + medal);
          badge.setAttribute("aria-label", `Rank ${result.rank}, ${medal}`);
          cell.replaceChildren(badge);
        }
      }
      if (key === "model") {
        cell.scope = "row";
        const paired = rows.some((other) => other.model === result.model && other.method !== result.method);
        const method = paired || result.method !== "IMPACT-Seg-Lesion" ? result.method : undefined;
        cell.replaceChildren(modelLabel(result.model, method));
      }
      if (key === "cases" && result.status) {
        cell.append(node("span", result.status, "run-status"));
      }
      if (key === "detection_rate" && result.positive_cases) {
        cell.append(node("span", `${integer.format(result.detections)} / ${integer.format(result.positive_cases)}`, "run-status"));
      }
      row.append(cell);
    }
    body.append(row);
  }
  table.append(head, body);
  region.replaceChildren(table);
  region.tabIndex = 0;
}

function render() {
  if (!data) return;
  const entries = data.entries.filter((row) => row.track === "held-out" && row.task === task);
  updateFilter(cohortControl, entries, "cohort", "All cohorts");
  updateFilter(modalityControl, entries, "modality", "All modalities");
  const rows = entries.filter((row) => row.modality === modalityControl.value && row.cohort === cohortControl.value);
  const count = document.getElementById("model-count");
  const total = new Set(rows.map(row => row.model)).size;
  count.hidden = !total;
  count.textContent = total === 1 ? "1 model" : `${total} models`;
  const notes = [];
  const scoreKey = task === "search" ? "mean_dice" : "delta_dice";
  if (rows.length && task === "search") {
    const rule = data.held_out_detection;
    notes.push("Ranked by mean Dice across positive exams.");
    notes.push(`Detection requires more than ${percent.format(rule.coverage_gt)} target coverage and a Dice above ${rule.dice_gt.toFixed(2)}.`);
    notes.push("Dice if detected averages scores only over those exams.");
  }
  if (rows.length && task === "correction") {
    notes.push("Ranked by Dice gain from the shared initial mask. If a run ends early, its final mask carries forward to later checkpoints.");
  }
  if (rows.some(row => row.status !== "Complete")) notes.push("Scores in progress use the cases evaluated so far.");
  caption.textContent = notes.join(" ");
  snapshot.hidden = !data.updated_at;
  if (!snapshot.hidden) {
    const time = node("time", snapshotDate.format(new Date(data.updated_at)));
    time.dateTime = data.updated_at;
    snapshot.replaceChildren("Updated ", time);
  }

  if (rows.length) {
    showResults(rankResults(rows, scoreKey), task);
  } else if (entries.length) {
    showEmpty("No results for this selection", "Choose another modality or cohort.");
  } else {
    showEmpty("Held-out results pending", "Results will appear once case scores are available.");
  }
}

for (const control of [modalityControl, cohortControl]) {
  control.addEventListener("change", render);
}

for (const link of document.querySelectorAll("[data-task]")) {
  link.addEventListener("click", () => {
    task = link.dataset.task;
    for (const button of switches) button.setAttribute("aria-pressed", String(button.dataset.task === task));
    modalityControl.value = "all";
    cohortControl.value = "all";
    render();
  });
}

fetch("./benchmark-results.json?v=13", { cache: "no-cache" })
  .then((response) => {
    if (!response.ok) throw new Error("Results could not be loaded.");
    return response.json();
  })
  .then((results) => {
    if (!Array.isArray(results.entries) || !Number.isFinite(results.held_out_detection?.coverage_gt) ||
        !Number.isFinite(results.held_out_detection?.dice_gt)) {
      throw new Error("Missing result entries or detection thresholds.");
    }
    data = results;
    render();
  })
  .catch(() => showEmpty("Results file unavailable", "Serve the page through GitHub Pages or a local web server to load the aggregate results."))
  .finally(() => region.setAttribute("aria-busy", "false"));
