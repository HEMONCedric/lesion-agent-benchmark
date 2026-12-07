const taskControl = document.getElementById("task");
const modalityControl = document.getElementById("modality");
const cohortControl = document.getElementById("cohort");
const caption = document.getElementById("metric-caption");
const snapshot = document.getElementById("result-snapshot");
const region = document.getElementById("results-region");
const tracks = document.querySelectorAll('input[name="track"]');

const qwenIcon = ["QW", "qwen"];
const modelIcons = new Map([
  ["Qwen4-35B-A3B-FP8", qwenIcon],
  ["Qwen3.8-Flash-Next 180B NVFP4", qwenIcon],
  ["OctoMed-32B", ["OM", "octomed"]],
  ["Lingshu-I-8B", ["LS", "lingshu"]],
  ["MedGemma 2 26B A4B IT", ["MG", "medgemma"]],
  ["Inkling 2 Mini", ["IK", "inkling"]],
]);

const integer = new Intl.NumberFormat("en");
const decimal = new Intl.NumberFormat("en", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const signedDice = new Intl.NumberFormat("en", {
  signDisplay: "exceptZero", minimumFractionDigits: 3, maximumFractionDigits: 3,
});
const snapshotDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris",
});

let data;

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function modelLabel(model) {
  const label = node("span", undefined, "model-label");
  const icon = modelIcons.get(model);
  if (icon) {
    const [monogram, family] = icon;
    const mark = node("span", monogram, `model-icon model-icon--${family}`);
    mark.setAttribute("aria-hidden", "true");
    label.append(mark);
  }
  label.append(node("span", model));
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

function metricColumns(task, heldOut) {
  if (task === "search") {
    const columns = [
      ["Strict detection", "detection_rate", percent, true],
      ["Mean Dice", "mean_dice", decimal],
    ];
    if (heldOut) columns.push(["Negatives with a mask", "negative_cases_with_masks", integer]);
    return columns;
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

function showResults(rows, task, track) {
  const heldOut = track === "held-out";
  const columns = [["Model", "model"]];
  columns.push(["Cases", "cases", integer], ...metricColumns(task, heldOut));
  if (heldOut) columns.splice(1, 0, ["Protocol", "protocol"]);
  const table = node("table", undefined, `${task}-results`);
  const title = task === "search" ? "Find and segment" : "Mask correction";
  table.append(node("caption", `${title} · ${heldOut ? "Held-out results" : "Development pilot"}`, "visually-hidden"));
  const head = node("thead");
  const headings = node("tr");
  for (const [label, , formatter] of columns) {
    const cell = node("th", label, formatter ? "number" : undefined);
    cell.scope = "col";
    headings.append(cell);
  }
  head.append(headings);
  const body = node("tbody");
  for (const result of rows) {
    const row = node("tr");
    for (const [, key, formatter, primary] of columns) {
      const cell = node(key === "model" ? "th" : "td", formatCell(result, key, formatter),
        primary ? "number primary-metric" : formatter ? "number" : undefined);
      if (key === "model") {
        cell.scope = "row";
        cell.replaceChildren(modelLabel(result.model));
      }
      if (key === "protocol" && result.harness) cell.append(node("span", `Harness ${result.harness}`, "run-status"));
      if (key === "cases" && result.status) cell.append(node("span", result.status, "run-status"));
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
  const track = document.querySelector('input[name="track"]:checked').value;
  const task = taskControl.value;
  const entries = data.entries.filter((row) => row.track === track && row.task === task);
  updateFilter(cohortControl, entries, "cohort", "All cohorts");
  updateFilter(modalityControl, entries, "modality", "All modalities");
  const rows = entries.filter((row) => row.modality === modalityControl.value && row.cohort === cohortControl.value);
  const heldOut = track === "held-out";
  const notes = [];
  if (rows.length && task === "search") {
    notes.push("Strict detection requires at least 30% target coverage and a Dice of at least 0.30.");
    if (heldOut) notes.push("Detection and mean Dice use positive exams.");
  }
  if (rows.length && task === "correction") {
    notes.push("Dice gain uses the shared initial mask. If a run ends early, its final mask carries forward to later checkpoints.");
  }
  if (heldOut && rows.length) notes.push("Scores in progress use the cases evaluated so far.");
  caption.textContent = notes.join(" ");
  snapshot.hidden = !heldOut || !data.updated_at;
  if (!snapshot.hidden) {
    const time = node("time", snapshotDate.format(new Date(data.updated_at)));
    time.dateTime = data.updated_at;
    snapshot.replaceChildren("Results snapshot · ", time, " (Paris)");
  }

  if (rows.length) {
    showResults(rows, task, track);
  } else if (entries.length) {
    showEmpty("No results for this selection", "Choose another modality or cohort.");
  } else if (heldOut) {
    showEmpty("Held-out results pending", "Results will appear once case scores are available.");
  } else {
    showEmpty("Pilot scores pending", "The aggregate results for this task are not included in the published pilot snapshot.");
  }
}

for (const control of [taskControl, modalityControl, cohortControl, ...tracks]) {
  control.addEventListener("change", render);
}

for (const link of document.querySelectorAll("[data-task]")) {
  link.addEventListener("click", () => {
    taskControl.value = link.dataset.task;
    modalityControl.value = "all";
    cohortControl.value = "all";
    render();
  });
}

fetch("./benchmark-results.json")
  .then((response) => {
    if (!response.ok) throw new Error("Results could not be loaded.");
    return response.json();
  })
  .then((results) => {
    if (!Array.isArray(results.entries)) throw new Error("Missing result entries.");
    data = results;
    render();
  })
  .catch(() => showEmpty("Results file unavailable", "Serve the page through GitHub Pages or a local web server to load the aggregate results."))
  .finally(() => region.setAttribute("aria-busy", "false"));
