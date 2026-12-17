const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const fileMeta = document.getElementById("fileMeta");
const errorBox = document.getElementById("errorBox");
const statsEl = document.getElementById("stats");
const chartPanel = document.getElementById("chartPanel");
const thresholdInput = document.getElementById("threshold");

let chart = null;
let currentRows = [];

function showError(msg) {
  errorBox.style.display = "block";
  errorBox.textContent = msg;
}

function clearError() {
  errorBox.style.display = "none";
  errorBox.textContent = "";
}

function parseCsv(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) throw new Error("CSV 内容为空或只有表头");

  const header = splitCsvLine(lines[0]).map((h) => h.trim());
  const timeIdx = header.findIndex((h) => h === "时间" || /^time|^timestamp$/i.test(h));
  const durIdx = header.findIndex((h) => h === "执行耗时" || /duration|耗时/i.test(h));
  if (timeIdx < 0 || durIdx < 0) {
    throw new Error("未找到「时间」「执行耗时」列，请确认是本脚本导出的 CSV");
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const timeRaw = (cols[timeIdx] || "").trim();
    const durRaw = (cols[durIdx] || "").trim();
    if (!timeRaw && !durRaw) continue;
    const duration = Number(durRaw);
    if (!Number.isFinite(duration)) continue;
    const ts = timeRaw ? new Date(timeRaw.replace(" ", "T")) : null;
    rows.push({
      time: ts && !Number.isNaN(ts.getTime()) ? ts : null,
      timeLabel: timeRaw || "-",
      duration,
      index: rows.length + 1,
    });
  }
  if (!rows.length) throw new Error("未解析到有效数据行");
  return rows;
}

// 解析 deep-server 之类服务日志里的行：
//   [2026-12-17 11:49:24.866] [_run] Execution time: 11.3965 seconds
// 时间戳取自行首方括号，耗时取自 「Execution time: <数字> seconds」。
function parseLog(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const re = /^\s*\[(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)\][^\n]*?Execution time:\s*(-?[\d.]+)\s*(ms|seconds?|s)?\b/gim;
  const rows = [];
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const raw = m[2].trim();
    const duration = Number(raw);
    if (!Number.isFinite(duration)) continue;
    const unit = (m[3] || "seconds").toLowerCase();
    // 秒是默认单位；ms 换算成秒。
    const seconds = unit === "ms" ? duration / 1000 : duration;
    const tsRaw = m[1].replace(" ", "T");
    const ts = new Date(tsRaw);
    rows.push({
      time: !Number.isNaN(ts.getTime()) ? ts : null,
      timeLabel: m[1],
      duration: seconds,
      index: rows.length + 1,
    });
  }
  if (!rows.length) throw new Error("日志中未找到「Execution time: 数值 seconds」记录");
  return rows;
}

// 根据内容自动识别 CSV / 日志文件：日志里会出现 Execution time:
function parseFile(text) {
  const cleaned = String(text || "").replace(/^\uFEFF/, "");
  const lower = cleaned.toLowerCase();
  if (lower.indexOf("execution time:") >= 0) {
    return { rows: parseLog(cleaned), format: "日志" };
  }
  return { rows: parseCsv(cleaned), format: "CSV" };
}

function splitCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function renderStats(rows) {
  const durations = rows.map((r) => r.duration).sort((a, b) => a - b);
  const sum = durations.reduce((a, b) => a + b, 0);
  const avg = sum / durations.length;
  const min = durations[0];
  const max = durations[durations.length - 1];
  const p50 = percentile(durations, 0.5);
  const p95 = percentile(durations, 0.95);
  const threshold = Number(thresholdInput.value) || 0;
  const slow = rows.filter((r) => r.duration > threshold).length;

  const items = [
    { label: "样本数", value: String(rows.length) },
    { label: "最小", value: min.toFixed(3), unit: "s" },
    { label: "平均", value: avg.toFixed(3), unit: "s" },
    { label: "P50", value: p50.toFixed(3), unit: "s" },
    { label: "P95", value: p95.toFixed(3), unit: "s" },
    { label: "最大", value: max.toFixed(3), unit: "s" },
    { label: `超过 ${threshold}s`, value: String(slow) },
  ];

  statsEl.style.display = "grid";
  statsEl.innerHTML = items
    .map(
      (item) => `
    <div class="stat">
      <div class="label">${item.label}</div>
      <div class="value">${item.value}${
        item.unit ? `<span class="value unit">${item.unit}</span>` : ""
      }</div>
    </div>`
    )
    .join("");
}

function renderChart(rows) {
  const threshold = Number(thresholdInput.value) || 0;
  const useTimeAxis = rows.every((r) => r.time);
  const points = rows.map((r, i) => ({
    x: useTimeAxis ? r.time : i + 1,
    y: r.duration,
    label: r.timeLabel,
  }));

  const ctx = document.getElementById("chart").getContext("2d");
  if (chart) chart.destroy();

  chart = new Chart(ctx, {
    type: "line",
    data: {
      datasets: [
        {
          label: "执行耗时 (s)",
          data: points,
          borderColor: "#4ec9b0",
          backgroundColor: "rgba(78, 201, 176, 0.12)",
          borderWidth: 1.5,
          pointRadius: rows.length > 400 ? 0 : 2,
          pointHoverRadius: 4,
          fill: true,
          tension: 0.15,
        },
        {
          label: `阈值 ${threshold}s`,
          data: points.map((p) => ({ x: p.x, y: threshold })),
          borderColor: "#e8a54b",
          borderWidth: 1,
          borderDash: [6, 4],
          pointRadius: 0,
          fill: false,
          tension: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "nearest", intersect: false, axis: "x" },
      plugins: {
        legend: {
          labels: { color: "#c5d0db" },
        },
        tooltip: {
          callbacks: {
            title(items) {
              const raw = items[0]?.raw;
              return raw?.label || String(raw?.x ?? "");
            },
            label(item) {
              if (item.datasetIndex === 1) return `阈值: ${threshold.toFixed(3)} s`;
              return `耗时: ${Number(item.parsed.y).toFixed(3)} s`;
            },
          },
        },
      },
      scales: {
        x: useTimeAxis
          ? {
              type: "time",
              time: {
                tooltipFormat: "yyyy-MM-dd HH:mm:ss.SSS",
                displayFormats: {
                  second: "HH:mm:ss",
                  minute: "HH:mm",
                  hour: "MM-dd HH:mm",
                  day: "MM-dd",
                },
              },
              title: { display: true, text: "时间", color: "#8b9aab" },
              ticks: { color: "#8b9aab", maxRotation: 0 },
              grid: { color: "rgba(46, 58, 72, 0.8)" },
            }
          : {
              type: "linear",
              title: { display: true, text: "序号", color: "#8b9aab" },
              ticks: { color: "#8b9aab", precision: 0 },
              grid: { color: "rgba(46, 58, 72, 0.8)" },
            },
        y: {
          title: { display: true, text: "执行耗时 (s)", color: "#8b9aab" },
          ticks: { color: "#8b9aab" },
          grid: { color: "rgba(46, 58, 72, 0.8)" },
          beginAtZero: true,
        },
      },
    },
  });

  chartPanel.style.display = "block";
}

function handleFile(file) {
  clearError();
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = parseFile(String(reader.result || ""));
      currentRows = parsed.rows;
      fileMeta.style.display = "block";
      fileMeta.textContent = `已加载: ${file.name} · ${parsed.format} · ${currentRows.length} 条记录`;
      renderStats(currentRows);
      renderChart(currentRows);
    } catch (err) {
      showError(err.message || String(err));
      statsEl.style.display = "none";
      chartPanel.style.display = "none";
    }
  };
  reader.onerror = () => showError("读取文件失败");
  reader.readAsText(file, "UTF-8");
}

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener("change", () => {
  const file = fileInput.files && fileInput.files[0];
  handleFile(file);
  fileInput.value = "";
});

["dragenter", "dragover"].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
});
["dragleave", "drop"].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
  });
});
dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  handleFile(file);
});

document.getElementById("btnApply").addEventListener("click", () => {
  if (!currentRows.length) return;
  renderStats(currentRows);
  renderChart(currentRows);
});
