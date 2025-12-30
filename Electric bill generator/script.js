/* ---------------------
   Data & DOM references
   --------------------- */
const wattTable = {
  "Ceiling Fan": 70,
  "Table Fan": 45,
  "LED Bulb": 12,
  "CFL Bulb": 20,
  "Tube Light": 40,
  "TV (LED)": 60,
  "Laptop": 50,
  "Desktop PC": 150,
  "Refrigerator": 150,
  "AC 1 Ton": 1200,
  "AC 1.5 Ton": 1800,
  "Washing Machine": 500,
  "Water Pump": 750,
  "Iron": 1000,
  "Rice Cooker": 700,
  "Microwave Oven": 1200,
  "Mobile Charger": 5
};

const applianceSelect = document.getElementById("applianceSelect");
const wattInput = document.getElementById("wattInput");
const hourInput = document.getElementById("hourInput");
const qtyInput = document.getElementById("qtyInput");
const deviceTableBody = document.querySelector("#deviceTable tbody");
const totalUnitsEl = document.getElementById("totalUnits");
const estimatedBillEl = document.getElementById("estimatedBill");
const breakdownList = document.getElementById("breakdownList");
const tariffInput = document.getElementById("tariffInput");
const monthSelect = document.getElementById("monthSelect");
const monthDaysEl = document.getElementById("monthDays");
const addDeviceBtn = document.getElementById("addDeviceBtn");
const clearAllBtn = document.getElementById("clearAllBtn");
const calcBtn = document.getElementById("calcBtn");
const exportCsvBtn = document.getElementById("exportCsvBtn");
const saveLocalBtn = document.getElementById("saveLocalBtn");
const modeToggle = document.getElementById("modeToggle");

/* -------------- Populate appliance dropdown -------------- */
function populateAppliances() {
  applianceSelect.innerHTML = "";
  for (let k of Object.keys(wattTable)) {
    const opt = document.createElement("option");
    opt.value = k;
    opt.textContent = k;
    applianceSelect.appendChild(opt);
  }
  // set default watt
  wattInput.value = wattTable[applianceSelect.value];
}
populateAppliances();

/* -------------- Auto-fill watt on change -------------- */
applianceSelect.addEventListener("change", (e) => {
  wattInput.value = wattTable[e.target.value] ?? "";
});

/* -------------- State -------------- */
let deviceList = [];

/* -------------- Helpers -------------- */
function formatNumber(n, decimals = 2) {
  return Number(n).toFixed(decimals);
}

/* -------------- Add device -------------- */
addDeviceBtn.addEventListener("click", () => {
  const device = applianceSelect.value;
  const watt = Number(wattInput.value || 0);
  const hour = Number(hourInput.value || 0);
  const qty = Number(qtyInput.value || 0);

  if (!device || watt <= 0 || hour <= 0 || qty <= 0) {
    alert("Please fill valid values for appliance, watt, hours and quantity.");
    return;
  }

  // push and render
  deviceList.push({ device, watt, hour, qty });
  renderTable();
  // clear small inputs
  hourInput.value = "";
  qtyInput.value = "1";
});

/* -------------- Render table -------------- */
function renderTable() {
  deviceTableBody.innerHTML = "";
  deviceList.forEach((d, idx) => {
    const unitsMonthly = (d.watt / 1000) * d.hour * Number(monthSelect.value) * d.qty;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${d.device}</td>
      <td>${d.watt}</td>
      <td>${d.hour}</td>
      <td>${d.qty}</td>
      <td>${formatNumber(unitsMonthly,2)}</td>
      <td><button class="remove-btn" data-idx="${idx}">Remove</button></td>
    `;
    deviceTableBody.appendChild(tr);
  });

  // attach listeners to remove buttons
  document.querySelectorAll(".remove-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const i = Number(e.currentTarget.dataset.idx);
      deviceList.splice(i,1);
      renderTable();
    });
  });
}

/* -------------- Clear all -------------- */
clearAllBtn.addEventListener("click", () => {
  if (!confirm("Clear all devices?")) return;
  deviceList = [];
  renderTable();
  updateSummary(0,0);
});

/* -------------- Parse tariff string --------------
   Accepts: "0-75:4.5,76-200:5.26,201-300:8.5,301-9999:10"
   Returns array: [{min, max, rate}, ...]
-------------------------------------------------- */
function parseTariffString(str) {
  const parts = String(str).split(",").map(s => s.trim()).filter(Boolean);
  const slabs = [];
  for (let p of parts) {
    // allow formats like "0-75:4.5" or "0-75:4.5"
    const [range, rateRaw] = p.split(":").map(x => x && x.trim());
    if (!range || !rateRaw) continue;
    let [minRaw, maxRaw] = range.split("-").map(x => x && x.trim());
    const min = Number(minRaw);
    const max = Number(maxRaw);
    const rate = Number(rateRaw);
    if (isFinite(min) && isFinite(max) && isFinite(rate)) {
      slabs.push({ min, max, rate });
    }
  }
  // sort by min ascending
  slabs.sort((a,b)=> a.min - b.min);
  return slabs;
}

/* -------------- Billing calculation -------------- */
function calculateBill() {
  // compute total units
  let totalUnits = 0;
  deviceList.forEach(item => {
    // units = (W/1000) * hoursPerDay * monthDays * qty
    const units = (item.watt / 1000) * item.hour * Number(monthSelect.value) * item.qty;
    totalUnits += units;
  });

  // parse slabs
  const slabs = parseTariffString(tariffInput.value);
  let bill = 0;
  let remaining = totalUnits;

  if (slabs.length === 0) {
    alert("Please enter at least one tariff slab in the Tariff field.");
    return;
  }

  // Use progressive billing: for each slab, compute how many units fall in that slab range
  for (let i = 0; i < slabs.length && remaining > 0; i++) {
    const slab = slabs[i];
    const slabSize = slab.max - slab.min + 1; // inclusive range
    // Determine how many units of totalUnits fall into this slab:
    // For robust calc we compute overlap between [slab.min, slab.max] and [consumedStart, consumedEnd]
    // easier approach: subtract progressively starting from lowest slab.
    // Units to charge in this slab:
    const chargeable = Math.max(0, Math.min(remaining, slabSize));
    if (chargeable > 0) {
      bill += chargeable * slab.rate;
      remaining -= chargeable;
    }
  }

  // If remaining still positive (no Infinity slab defined), charge with last rate
  if (remaining > 0) {
    const lastRate = slabs[slabs.length - 1].rate;
    bill += remaining * lastRate;
  }

  updateSummary(totalUnits, bill);
  renderBreakdown();
}

/* -------------- Update summary UI -------------- */
function updateSummary(units, bill) {
  totalUnitsEl.textContent = `${formatNumber(units,2)} kWh`;
  estimatedBillEl.textContent = `৳ ${formatNumber(bill,2)}`;
}

/* -------------- Render breakdown list -------------- */
function renderBreakdown() {
  breakdownList.innerHTML = "";
  if (deviceList.length === 0) {
    breakdownList.innerHTML = `<p class="muted">No appliances yet — add appliances to see breakdown.</p>`;
    return;
  }

  const rows = deviceList.map(d => {
    const units = (d.watt / 1000) * d.hour * Number(monthSelect.value) * d.qty;
    const el = document.createElement("div");
    el.className = "breakdown-item";
    el.innerHTML = `<div class="name">${d.device} <span class="small">x${d.qty}</span></div>
                    <div class="small">${formatNumber(units,2)} kWh</div>`;
    return el;
  });

  rows.forEach(r => breakdownList.appendChild(r));
}

/* -------------- CSV Export -------------- */
function exportCSV() {
  const rows = [
    ["Item","Watt","HoursPerDay","Quantity","kWhPerMonth"]
  ];
  deviceList.forEach(d => {
    const units = (d.watt / 1000) * d.hour * Number(monthSelect.value) * d.qty;
    rows.push([d.device, d.watt, d.hour, d.qty, formatNumber(units,2)]);
  });
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "appliances.csv";
  document.body.appendChild(a);
  a.click();
  URL.revokeObjectURL(url);
  a.remove();
}

/* -------------- Save local (localStorage) -------------- */
function saveLocal() {
  const saveObject = {
    monthDays: Number(monthSelect.value),
    devices: deviceList,
    tariff: tariffInput.value,
    savedAt: new Date().toISOString()
  };
  localStorage.setItem("ebe_saved", JSON.stringify(saveObject));
  alert("Saved locally in browser storage.");
}

/* -------------- Load local on start (if present) -------------- */
function loadLocalIfAny() {
  try {
    const raw = localStorage.getItem("ebe_saved");
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.devices)) {
      deviceList = data.devices;
    }
    if (data.tariff) tariffInput.value = data.tariff;
    if (data.monthDays) {
      monthSelect.value = data.monthDays;
      monthDaysEl.textContent = data.monthDays;
    }
    renderTable();
    calculateBill();
  } catch (e) {
    console.warn("Failed to load saved data", e);
  }
}
loadLocalIfAny();

/* -------------- Month select change -------------- */
monthSelect.addEventListener("change", (e) => {
  monthDaysEl.textContent = e.target.value;
  // re-render kWh if there are devices
  if (deviceList.length) calculateBill();
});

/* -------------- Buttons -------------- */
calcBtn.addEventListener("click", calculateBill);
exportCsvBtn.addEventListener("click", exportCSV);
saveLocalBtn.addEventListener("click", saveLocal);

/* -------------- Mode toggle (simple light/dark) -------------- */
let dark = true;
function applyMode() {
  if (dark) {
    document.documentElement.style.setProperty("color-scheme","dark");
    modeToggle.textContent = "🌙";
    modeToggle.setAttribute("aria-pressed","true");
  } else {
    document.documentElement.style.setProperty("color-scheme","light");
    modeToggle.textContent = "☀️";
    modeToggle.setAttribute("aria-pressed","false");
  }
}
modeToggle.addEventListener("click", () => {
  dark = !dark;
  applyMode();
});
applyMode();

/* -------------- Initialize small state -------------- */
monthDaysEl.textContent = monthSelect.value;
renderTable();
renderBreakdown();
updateSummary(0,0);
