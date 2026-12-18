// news section
let currentPage = 1;
const pageSize = 10;

let last3GlobalSearchTerm = "";

/// filtration stuff

// === Column Filters: generic engine ===
const columnFilterState = {};            // key -> { colIndex: {text}|{min,max} }
const DEBOUNCE_MS = 750;

function debounce(fn, ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a), ms); }; }

// robust numeric parser (handles %, commas, currency)
function toNumber(v){
  if (v == null) return null;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isNaN(n) ? null : n;
}

// Detect column types from sample of data
function inferTypes(rows, headers, isArrayRows){
  return headers.map((h,i)=>{
    let num=0, tot=0;
    for (const r of rows){
      const raw = isArrayRows ? r[i] : r[h];
      if (raw === "" || raw == null) continue;
      tot++; if (toNumber(raw) !== null) num++;
      if (tot >= 50) break;              // cap sampling
    }
    return (tot && num / tot >= 0.8) ? "number" : "text";
  });
}

// Apply filters to rows
function applyFilters(rows, headers, types, filters, isArrayRows){
  return rows.filter(r => headers.every((h,i)=>{
    const raw = isArrayRows ? r[i] : r[h];
    if (types[i] === "number"){
      const val = toNumber(raw);
      const f = filters?.[i] || {};
      if (f.min != null && (val == null || val < f.min)) return false;
      if (f.max != null && (val == null || val > f.max)) return false;
      return true;
    } else {
      const q = (filters?.[i]?.text || "").trim().toLowerCase();
      if (!q) return true;
      return String(raw ?? "").toLowerCase().includes(q);
    }
  }));
}

// Build the second header row with inputs
function buildFilterRow(thead, headers, types, stateKey, onChange){
  const filters = columnFilterState[stateKey] || {};
  const tr = document.createElement("tr");

  headers.forEach((h,i)=>{
    const th = document.createElement("th");
    th.style.padding = "2px 4px";

    if (types[i] === "number"){
      const wrap = document.createElement("div");
      wrap.className = "num-range";
      const min = document.createElement("input");
      const max = document.createElement("input");
      min.type = "number"; max.type = "number";
      min.placeholder = "min"; max.placeholder = "max";
      min.className = "col-filter"; max.className = "col-filter";
      if (filters[i]?.min != null) min.value = filters[i].min;
      if (filters[i]?.max != null) max.value = filters[i].max;

      const fire = debounce(()=>{
        columnFilterState[stateKey] = { ...(columnFilterState[stateKey]||{}),
          [i]: { min: min.value === "" ? null : Number(min.value),
                 max: max.value === "" ? null : Number(max.value) }
        };
        onChange();
      }, DEBOUNCE_MS);
      min.addEventListener("input", fire); max.addEventListener("input", fire);

      wrap.append(min, max);
      th.appendChild(wrap);
    } else {
      const inp = document.createElement("input");
      inp.type = "text"; inp.placeholder = "contains";
      inp.className = "col-filter";
      if (filters[i]?.text) inp.value = filters[i].text;
      inp.addEventListener("input", debounce(()=>{
        columnFilterState[stateKey] = { ...(columnFilterState[stateKey]||{}), [i]: { text: inp.value } };
        onChange();
      }, DEBOUNCE_MS));
      th.appendChild(inp);
    }
    tr.appendChild(th);
  });

  thead.appendChild(tr);
}


// Season tabs switching
document.querySelectorAll(".season-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".season-tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".season-content").forEach(c => c.classList.remove("active"));

    btn.classList.add("active");
    document.getElementById("season-" + btn.dataset.season).classList.add("active");
  });
});

const specialCsvBase = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/special_stats/";
let specialCsvData = {}; // cache

const tabKeys = Array.from({ length: 31 }, (_, i) => `tab${i + 1}`);
// tabs for special stats, change if length needs to be changed

const parseCustomCSV = (csv) => {
  const lines = [];
  let currentLine = "";
  let insideQuotes = false;

  const chars = csv.trim().split("");

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];

    if (c === '"') {
      insideQuotes = !insideQuotes;
    }

    if (c === '\n' && !insideQuotes) {
      lines.push(currentLine);
      currentLine = "";
    } else {
      currentLine += c;
    }
  }

  if (currentLine) lines.push(currentLine); // last line

  const headers = splitSafe(lines[0]);

  const rows = lines.slice(1).map(line => {
    const values = splitSafe(line);
    return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
  });

  return rows;
};
function parseCSV(text) {
  const lines = text.trim().split("\n");
  const headers = lines[0].split(",");
  const rows = lines.slice(1).map(line => {
    const values = line.split(",");
    return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
  });
  return { headers, rows };
}

function openTab(evt, tabName) {
  // Hide all tab content sections
  const tabcontent = document.getElementsByClassName("tabcontent");
  for (let i = 0; i < tabcontent.length; i++) {
    tabcontent[i].style.display = "none";
  }

  // Remove "active" class from all tab buttons
  const tablinks = document.getElementsByClassName("tablinks");
  for (let i = 0; i < tablinks.length; i++) {
    tablinks[i].classList.remove("active");
  }

  // Show the clicked tab
  document.getElementById(tabName).style.display = "block";
  evt.currentTarget.classList.add("active");
}


function splitSafe(line) {
  const parts = [];
  let current = "";
  let insideQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const c = line[i];

    if (c === '"') {
      insideQuotes = !insideQuotes;
    }

    if (line[i] === "$" && !insideQuotes) {
      parts.push(current);
      current = "";
    } else {
      current += c;
    }
  }

  parts.push(current);
  return parts.map(p => p.replace(/^"|"$/g, "")); // remove outer quotes
}


let specialSortConfig = { tabKey: "", column: null, order: "asc" };

function renderSpecialTable(tabKey, searchTerm = "", page = 1) {
  const container = document.getElementById("special-table-container");
  container.innerHTML = "";

  const { headers, rows } = specialCsvData[tabKey] || {};
  if (!headers || !rows) {
    container.innerHTML = "<p>No data loaded.</p>";
    return;
  }

   // 🆕 infer types + make state key
  const types = inferTypes(rows, headers, false);
  const stateKey = `special:${tabKey}`;

  // 🔍 Filter rows
  let filteredRows = rows;
  if (searchTerm) {
    filteredRows = rows.filter(row =>
      headers.some(h => row[h]?.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }

  // ⬇️ add column filter step here
  filteredRows = applyFilters(
    filteredRows,
    headers,
    types,
    columnFilterState[stateKey],
    false
  );

  // 🔃 Sort if configured
  if (specialSortConfig.tabKey === tabKey && specialSortConfig.column !== null) {
    const h = headers[specialSortConfig.column];
    const order = specialSortConfig.order;
    filteredRows.sort((a, b) => {
      const aVal = a[h], bVal = b[h];
      const isNum = !isNaN(parseFloat(aVal)) && !isNaN(parseFloat(bVal));
      if (isNum) {
        return order === "asc" ? aVal - bVal : bVal - aVal;
      }
      return order === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }

  // 📄 Create table
  const table = document.createElement("table");
  table.style.width = "100%";
  table.style.borderCollapse = "collapse";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headers.forEach((h, idx) => {
    const th = document.createElement("th");
    th.textContent = h;
    th.style.cursor = "pointer";
    th.style.border = "1px solid #ccc";
    th.style.padding = "4px";

    // Add sort indicator
    if (specialSortConfig.tabKey === tabKey && specialSortConfig.column === idx) {
      th.textContent += specialSortConfig.order === "asc" ? " ▲" : " ▼";
    }

    th.addEventListener("click", () => {
      if (specialSortConfig.tabKey === tabKey && specialSortConfig.column === idx) {
        specialSortConfig.order = specialSortConfig.order === "asc" ? "desc" : "asc";
      } else {
        specialSortConfig = { tabKey, column: idx, order: "asc" };
      }
      renderSpecialTable(tabKey, document.getElementById("specialSearch").value, 1);
    });

    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  buildFilterRow(
  thead, 
  headers, 
  types, 
  stateKey, 
  () => renderSpecialTable(
    tabKey, 
    document.getElementById("specialSearch").value, 
    1
  )
);


  // ⬇️ Paginate rows
  const rowsPerPage = 20;
  const start = (page - 1) * rowsPerPage;
  const currentRows = filteredRows.slice(start, start + rowsPerPage);

  const tbody = document.createElement("tbody");
  currentRows.forEach(row => {
    const tr = document.createElement("tr");
    headers.forEach(h => {
      const td = document.createElement("td");
      td.textContent = row[h];
      td.style.border = "1px solid #ccc";
      td.style.padding = "4px";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);

  // 📌 Pagination controls
  const pagination = document.getElementById("special-pagination");
  pagination.innerHTML = renderPagination(filteredRows.length, rowsPerPage, page);
  pagination.querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      const newPage = parseInt(btn.dataset.page);
      renderSpecialTable(tabKey, searchTerm, newPage);
    });
  });
}




function loadSeasonSubtabContent(seasonId, type, matchNum, container) {
  container.textContent = "Loading...";

  let baseUrl = `https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Season_${seasonId}/`;
  let fileUrl = "";

  if (type.toLowerCase().startsWith("flow")) {
    // Clear the container
    container.innerHTML = "";
  
    // Create match number dropdown
    const matchSelector = document.createElement("select");
    for (let i = 1; i <= 94; i++) {
      const option = document.createElement("option");
      const matchId = `${i}`;

      option.value = matchId;
      option.textContent = `Match ${matchId}`;
      if (matchId === matchNum) option.selected = true;
      matchSelector.appendChild(option);
    }
  
    // Create search input
    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.placeholder = "Search within flow...";
    searchInput.style.margin = "10px";
  
    // Create display area (using <pre> for proper formatting)
    const flowDisplay = document.createElement("pre");
    flowDisplay.style.whiteSpace = "pre-wrap";
    flowDisplay.style.border = "1px solid #ccc";
    flowDisplay.style.padding = "10px";
    flowDisplay.textContent = "Loading...";
  
    container.appendChild(matchSelector);
    container.appendChild(searchInput);
    container.appendChild(flowDisplay);
  
    const loadMatchFlow = (matchId) => {
      const fileUrl = `${baseUrl}Match_flows/ball-by-ball_${matchId}.txt`;
  
      fetch(fileUrl)
        .then(res => {
          if (!res.ok) throw new Error("File not found");
          return res.text();
        })
        .then(text => {
          flowDisplay.textContent = text;
          flowDisplay.dataset.raw = text; // store original for search
        })
        .catch(err => {
          flowDisplay.textContent = "Error loading file.";
          console.error("Error loading file:", fileUrl, err);
        });
    };
  
    // Initial load
    loadMatchFlow(matchNum);
  
    // Match number selection change
    matchSelector.addEventListener("change", () => {
      const selected = matchSelector.value;
      loadMatchFlow(selected);
    });
  
    // Search filtering
    searchInput.addEventListener("input", () => {
      const rawText = flowDisplay.dataset.raw || "";
      const query = searchInput.value.toLowerCase();
      if (!query) {
        flowDisplay.textContent = rawText;
      } else {
        const filtered = rawText
          .split("\n")
          .filter(line => line.toLowerCase().includes(query))
          .join("\n");
        flowDisplay.textContent = filtered;
      }
    });
  }


  else if (type.toLowerCase().startsWith("scorecard")) {
    // Clear container
    container.innerHTML = "";
  
    // Match selector dropdown
    const matchSelector = document.createElement("select");
    for (let i = 1; i <= 94; i++) {
      const option = document.createElement("option");
      const matchId = i < 10 ? `0${i}` : `${i}`;
      option.value = matchId;
      option.textContent = `Match ${matchId}`;
      if (matchId === matchNum) option.selected = true;
      matchSelector.appendChild(option);
    }
  
    // Search input
    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.placeholder = "Search scorecard...";
    searchInput.style.margin = "10px";
  
    // Text display area
    const scorecardDisplay = document.createElement("pre");
    scorecardDisplay.style.whiteSpace = "pre-wrap";
    scorecardDisplay.style.border = "1px solid #ccc";
    scorecardDisplay.style.padding = "10px";
    scorecardDisplay.textContent = "Loading...";
  
    // Append UI
    container.appendChild(matchSelector);
    container.appendChild(searchInput);
    container.appendChild(scorecardDisplay);
  
    // Load scorecard from txt
    const loadScorecard = (matchId) => {
      
      let fileUrl = "";

      if (String(seasonId).startsWith("01")) {
        fileUrl = `${baseUrl}Scorecards/matchcard_M0${matchId}.txt`;
      } else {
        fileUrl = `${baseUrl}Scorecards/matchcard_S${seasonId}M0${matchId}.txt`;
      }

  
      fetch(fileUrl)
        .then(res => {
          if (!res.ok) throw new Error("File not found");
          return res.text();
        })
        .then(text => {
          scorecardDisplay.textContent = text;
          scorecardDisplay.dataset.raw = text;
        })
        .catch(err => {
          scorecardDisplay.textContent = "Error loading file.";
          console.error("Scorecard file error:", fileUrl, err);
        });
    };
  
    // Initial load
    //loadScorecard(matchNum);
    loadScorecard('01');
  
    // Match selector change
    matchSelector.addEventListener("change", () => {
      const selected = matchSelector.value;
      loadScorecard(selected);
      searchInput.value = "";
    });
  
    // Search inside scorecard
    searchInput.addEventListener("input", () => {
      const rawText = scorecardDisplay.dataset.raw || "";
      const query = searchInput.value.toLowerCase();
      if (!query) {
        scorecardDisplay.textContent = rawText;
      } else {
        const filtered = rawText
          .split("\n")
          .filter(line => line.toLowerCase().includes(query))
          .join("\n");
        scorecardDisplay.textContent = filtered;
      }
    });
  }
   else if (type === "graphs") {
    container.textContent = "Graphs will be shown here soon.";
  }
}

const tabSpecialstatsnames = [
  "Phase-Pitch-wise Batter", "Phase-Pitch-wise Bowler", "Inning-Pitch-wise Bowler", "Inning-Pitch-wise Batter",
  "Batter order-wise Bowler", "Bowler type-Phase wise Batter", "Fastest-100", "Fastest-50 (max. 30 balls)",
  "Fastest-5W-haul", "Fastest_3W-haul (max. 15 balls)", "Pitch-Inning-wise Win%", 
  "Form_inning_1 Batter", "Form_inning_2 Batter", "Form_inning_1 Bowler",
  "Form_inning_2 Bowler", "Venue stats", "Pos.n-wise Batter (min. 100 balls)", "H2H stats (min. 20 balls)",
  "Partnership stats (min. 50 balls)", "Home-Away record", "Venue-wise Bowler", "Venue-wise Batter",
  "Opposition-wise Bowler","Opposition-wise Batter",
  "Indi. Impact list (>=50 pts)", "Bowl-type wise Team", "Team-v-Team record", 
  "Franchise-wise Batters (500+ runs, 2+ teams)", "Franchise-wise Bowlers (20+ wkts, 2+ teams)",
  "Overall Batting Form Class (10 inns, 50+ balls)", "Overall Bowling Form Class (10 inns, 13.2+ overs)"
  // fill with whatever name you want
];



const specialSubtabs = document.getElementById("special-subtabs");

tabKeys.forEach((tabKey, i) => {
  const displayName = tabSpecialstatsnames[i] || tabKey;

  const button = document.createElement("button");
  button.textContent = displayName;
  button.dataset.tabkey = tabKey;

  button.addEventListener("click", () => {
    document.querySelectorAll("#special-subtabs button").forEach(b => b.classList.remove("active"));
    button.classList.add("active");
    renderSpecialTable(tabKey, document.getElementById("specialSearch").value);
  });

  specialSubtabs.appendChild(button);

  fetch(`${specialCsvBase}${tabKey}.csv`)
    .then(res => res.text())
    .then(text => {
      specialCsvData[tabKey] = parseCSV(text);
      if (i === 0) {
        button.classList.add("active");
        renderSpecialTable(tabKey);
      }
    });
});


document.getElementById("specialSearch").addEventListener("input", () => {
  const activeTab = document.querySelector("#special-subtabs button.active");
const tabKey = activeTab?.dataset.tabkey;
if (tabKey) {
  // renderSpecialTable(tabKey, document.getElementById("specialSearch").value);
  renderSpecialTable(tabKey, document.getElementById("specialSearch").value, 1);

}

});


// --- Player Name Mappings ---
const playerMappingsCsvUrl = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/player_mappings_current.csv";

function renderPlayerMappingsTable(headers, rows, searchTerm = "") {
  const container = document.getElementById("player-mappings-table");
  container.innerHTML = "";

  // Filter rows
  const filtered = searchTerm
    ? rows.filter(row => row.join(" ").toLowerCase().includes(searchTerm.toLowerCase()))
    : rows;

  // Create table
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");

  // Header row
  const trHead = document.createElement("tr");
  headers.forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);

  // Data rows
  filtered.forEach(row => {
    const tr = document.createElement("tr");
    row.forEach(val => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  table.appendChild(thead);
  table.appendChild(tbody);
  container.appendChild(table);
}

function loadPlayerMappings() {
  fetch(playerMappingsCsvUrl)
    .then(res => res.text())
    .then(csv => {
      const lines = csv.trim().split("\n");
      const headers = lines[0].split(",");
      const rows = lines.slice(1).map(line => line.split(","));
      renderPlayerMappingsTable(headers, rows);

      // Attach search
      document.getElementById("playerMappingsSearch").addEventListener("input", (e) => {
        renderPlayerMappingsTable(headers, rows, e.target.value);
      });
    })
    .catch(err => {
      console.error("Error loading player mappings CSV:", err);
      document.getElementById("player-mappings-table").innerHTML = "<p>Error loading data.</p>";
    });
}

// Load only when tab clicked
document.querySelector('[data-tab="player-mappings"]').addEventListener("click", loadPlayerMappings);



// Stats tab data
const statsCsvBase = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/";
const statsDisplayNames = [
  "Orange-cap leaderboard", "Purple-cap leaderboard", "points table", "MVP", 
  "Impact_pts","Fantasy pts",
  // "Bowler ranking","Batter ranking",
  "Fielding","Most Dots",
  "Most 4s", "Most 6s", "Most_Run_Contribution", "Most_Wkt_Contribution", "Most_3wkt_hauls","Most_50+",
  "Lowest_Economy (min. 4 ovs)", "Best_Strike_Rate (min. 50 runs)", 
  "Team_best_Performance", "Match_Summary", 
  "Entry_Exit_pt_stats",
  "phase_bowl_stats", "Phase_wise_team_bowling", "Phase_wise_team_batting",
  "BowlType_wise_team_bowling", "BowlType_wise_team_batting",
  "Partnership_stats (min. 20 balls)"
];


let statsCsvData = {}; // cache
let statsSortConfig = { season: "", tab: "", column: null, order: "asc" };

// Initialize Stats tab
function initStatsTab() {
  const seasonTabs = document.getElementById("stats-season-tabs");
  const statsSubtabs = document.getElementById("stats-subtabs");
  
  // Create season tabs
  ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09'].forEach(season => {
    const btn = document.createElement("button");
    btn.textContent = `Season ${season.slice(1)}`;
    btn.dataset.season = season;
    btn.addEventListener("click", () => switchStatsSeason(season));
    seasonTabs.appendChild(btn);
  });

  // Create stats subtabs
  statsDisplayNames.forEach((name, i) => {
    const tabId = `TAB${String(i+1).padStart(2, '0')}`;
    const btn = document.createElement("button");
    btn.textContent = name;
    btn.dataset.tab = tabId;
    btn.addEventListener("click", function() {
      // Remove active from all stats subtabs
      document.querySelectorAll("#stats-subtabs button").forEach(b => b.classList.remove("active"));
      // Add active to this button
      btn.classList.add("active");
      renderStatsTable(
        document.querySelector("#stats-season-tabs button.active").dataset.season,
        tabId
      );
    });
    statsSubtabs.appendChild(btn);
  });

  // Set up search
  document.getElementById("statsSearch").addEventListener("input", () => {
    const activeSeason = document.querySelector("#stats-season-tabs button.active").dataset.season;
    const activeTab = document.querySelector("#stats-subtabs button.active").dataset.tab;
    if (activeSeason && activeTab) {
      renderStatsTable(activeSeason, activeTab, document.getElementById("statsSearch").value);
    }
  });

  // Load initial data
  switchStatsSeason('S09');
}

function switchStatsSeason(season) {
  // Update active season tab
  document.querySelectorAll("#stats-season-tabs button").forEach(btn => 
    btn.classList.toggle("active", btn.dataset.season === season)
  );

  // Remove "active" from all stats subtabs
  document.querySelectorAll("#stats-subtabs button").forEach(b => b.classList.remove("active"));

  // Load first tab for this season and set it active
  const firstTab = document.querySelector("#stats-subtabs button");
  if (firstTab) {
    firstTab.classList.add("active");
    renderStatsTable(season, firstTab.dataset.tab);
  }
}



function renderStatsTable(season, tabId, searchTerm = "") {
  const container = document.getElementById("stats-table-container");
  container.innerHTML = "";

  // Check if data is cached
  const cacheKey = `${season}_${tabId}`;
  if (statsCsvData[cacheKey]) {
    renderStatsTableFromCache(cacheKey, searchTerm);
    return;
  }

  // Fetch data if not cached
  const url = `${statsCsvBase}${season}/${tabId}.csv`;
  fetch(url)
    .then(res => res.text())
    .then(text => {
      const data = parseCSV(text);
      statsCsvData[cacheKey] = data;
      renderStatsTableFromCache(cacheKey, searchTerm);
    })
    .catch(err => {
      container.innerHTML = `<p>Error loading data: ${err.message}</p>`;
    });
}

function renderStatsTableFromCache(cacheKey, searchTerm = "", page = 1) {
  const container = document.getElementById("stats-table-container");
  container.innerHTML = "";

  const { headers, rows } = statsCsvData[cacheKey] || {};
  if (!headers || !rows) {
    container.innerHTML = "<p>No data loaded.</p>";
    return;
  }

  // 🔍 Filter
  let filteredRows = rows;
  if (searchTerm) {
    filteredRows = rows.filter(row =>
      headers.some(h => row[h]?.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }

  // 🔃 Sort
  if (statsSortConfig.column !== null) {
    const h = headers[statsSortConfig.column];
    const order = statsSortConfig.order;
    filteredRows.sort((a, b) => {
      const aVal = a[h], bVal = b[h];
      const isNum = !isNaN(parseFloat(aVal)) && !isNaN(parseFloat(bVal));
      if (isNum) {
        return order === "asc" ? aVal - bVal : bVal - aVal;
      }
      return order === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }

  // 📄 Table
  const table = document.createElement("table");
  table.style.width = "100%";
  table.style.borderCollapse = "collapse";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headers.forEach((h, idx) => {
    const th = document.createElement("th");
    th.textContent = h;
    th.style.cursor = "pointer";
    th.style.border = "1px solid #ccc";
    th.style.padding = "4px";

    // Sort indicator
    if (statsSortConfig.column === idx) {
      th.textContent += statsSortConfig.order === "asc" ? " ▲" : " ▼";
    }

    th.addEventListener("click", () => {
      if (statsSortConfig.column === idx) {
        statsSortConfig.order = statsSortConfig.order === "asc" ? "desc" : "asc";
      } else {
        statsSortConfig.column = idx;
        statsSortConfig.order = "asc";
      }
      renderStatsTableFromCache(cacheKey, searchTerm, 1); // reset to page 1 on sort
    });

    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  // ⬇️ Pagination logic
  const rowsPerPage = 20;
  const start = (page - 1) * rowsPerPage;
  const currentRows = filteredRows.slice(start, start + rowsPerPage);

  const tbody = document.createElement("tbody");
  currentRows.forEach(row => {
    const tr = document.createElement("tr");
    headers.forEach(h => {
      const td = document.createElement("td");
      td.textContent = row[h];
      td.style.border = "1px solid #ccc";
      td.style.padding = "4px";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);

  // ➕ Pagination control
  const pagination = document.getElementById("stats-pagination");
  pagination.innerHTML = renderPagination(filteredRows.length, rowsPerPage, page);
  pagination.querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      const newPage = parseInt(btn.dataset.page);
      renderStatsTableFromCache(cacheKey, searchTerm, newPage);
    });
  });
}


// --- Skill Ratings Tab ---

const skillCsvBase = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/skill_ratings/";

const skillFiles = {
  "bat": "Batting",
  "bowl": "Bowling"
};

let skillCsvData = {};
let skillTabInitialized = false;

let skillSortConfig = {
  tabKey: "",
  column: null,
  order: "asc"
};

function initSkillTab() {

  if (skillTabInitialized) return;
  skillTabInitialized = true;

  const subtabs = document.getElementById("skill-subtabs");
  const searchInput = document.getElementById("skillSearch");

  // Create subtabs
  Object.entries(skillFiles).forEach(([tabKey, displayName], i) => {

    const button = document.createElement("button");
    button.textContent = displayName;
    button.dataset.tabkey = tabKey;

    button.addEventListener("click", () => {

      document.querySelectorAll("#skill-subtabs button")
        .forEach(b => b.classList.remove("active"));

      button.classList.add("active");

      renderSkillTable(
        tabKey,
        searchInput.value,
        1
      );

    });

    subtabs.appendChild(button);

  });

  // Search functionality
  searchInput.addEventListener("input", () => {

    const activeTab = document.querySelector("#skill-subtabs button.active");
    const tabKey = activeTab?.dataset.tabkey;

    if (tabKey) {
      renderSkillTable(tabKey, searchInput.value, 1);
    }

  });

  // Load default tab
  const firstTab = document.querySelector("#skill-subtabs button");

  if (firstTab) {
    firstTab.classList.add("active");
    renderSkillTable(firstTab.dataset.tabkey);
  }

}


function renderSkillTable(tabKey, searchTerm = "", page = 1) {

  const container = document.getElementById("skill-table-container");
  const pagination = document.getElementById("skill-pagination");

  container.innerHTML = "Loading...";
  pagination.innerHTML = "";

  // Check cache
  if (skillCsvData[tabKey]) {
    renderSkillTableFromCache(tabKey, searchTerm, page);
    return;
  }

  // Fetch CSV
  const url = `${skillCsvBase}${tabKey}.csv`;

  fetch(url)
    .then(res => {
      if (!res.ok) throw new Error("File not found");
      return res.text();
    })
    .then(text => {

      skillCsvData[tabKey] = parseCSV(text);

      renderSkillTableFromCache(tabKey, searchTerm, page);

    })
    .catch(err => {

      container.innerHTML = `<p>Error loading ${skillFiles[tabKey]} ratings: ${err.message}</p>`;

    });

}


function renderSkillTableFromCache(tabKey, searchTerm = "", page = 1) {

  const container = document.getElementById("skill-table-container");
  const pagination = document.getElementById("skill-pagination");

  container.innerHTML = "";
  pagination.innerHTML = "";

  const { headers, rows } = skillCsvData[tabKey] || {};

  if (!headers || !rows) {
    container.innerHTML = "<p>No data loaded.</p>";
    return;
  }

  // Infer column types
  const types = inferTypes(rows, headers, false);

  const stateKey = `skill:${tabKey}`;

  // Global search
  let filteredRows = rows.filter(row =>
    !searchTerm ||
    headers.some(h =>
      String(row[h] ?? "").toLowerCase().includes(searchTerm.toLowerCase())
    )
  );

  // Column-level filters
  filteredRows = applyFilters(
    filteredRows,
    headers,
    types,
    columnFilterState[stateKey],
    false
  );

  // Sorting
  if (skillSortConfig.tabKey === tabKey && skillSortConfig.column !== null) {

    const h = headers[skillSortConfig.column];
    const order = skillSortConfig.order;

    filteredRows.sort((a, b) => {

      const aVal = a[h] ?? "";
      const bVal = b[h] ?? "";

      const numA = toNumber(aVal);
      const numB = toNumber(bVal);

      if (numA !== null && numB !== null) {
        return order === "asc" ? numA - numB : numB - numA;
      }

      return order === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));

    });

  }

  // Create table
  const table = document.createElement("table");
  table.style.width = "100%";
  table.style.borderCollapse = "collapse";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");

  headers.forEach((h, idx) => {

    const th = document.createElement("th");

    th.textContent = h;
    th.style.cursor = "pointer";
    th.style.border = "1px solid #ccc";
    th.style.padding = "4px";

    if (
      skillSortConfig.tabKey === tabKey &&
      skillSortConfig.column === idx
    ) {
      th.textContent += skillSortConfig.order === "asc" ? " ▲" : " ▼";
    }

    th.addEventListener("click", () => {

      if (
        skillSortConfig.tabKey === tabKey &&
        skillSortConfig.column === idx
      ) {

        skillSortConfig.order =
          skillSortConfig.order === "asc" ? "desc" : "asc";

      } else {

        skillSortConfig = {
          tabKey,
          column: idx,
          order: "asc"
        };

      }

      renderSkillTableFromCache(tabKey, searchTerm, 1);

    });

    headRow.appendChild(th);

  });

  thead.appendChild(headRow);

  // Column filters
  buildFilterRow(
    thead,
    headers,
    types,
    stateKey,
    () => renderSkillTableFromCache(tabKey, searchTerm, 1)
  );

  table.appendChild(thead);

  // Pagination
  const rowsPerPage = 20;
  const totalPages = Math.ceil(filteredRows.length / rowsPerPage);

  page = Math.min(page, Math.max(totalPages, 1));

  const start = (page - 1) * rowsPerPage;
  const currentRows = filteredRows.slice(start, start + rowsPerPage);

  // Table body
  const tbody = document.createElement("tbody");

  currentRows.forEach(row => {

    const tr = document.createElement("tr");

    headers.forEach(h => {

      const td = document.createElement("td");

      td.textContent = row[h];
      td.style.border = "1px solid #ccc";
      td.style.padding = "4px";

      tr.appendChild(td);

    });

    tbody.appendChild(tr);

  });

  table.appendChild(tbody);
  container.appendChild(table);

  // Pagination controls
  pagination.innerHTML = renderPagination(
    filteredRows.length,
    rowsPerPage,
    page
  );

  pagination.querySelectorAll("button").forEach(btn => {

    btn.addEventListener("click", () => {

      const newPage = parseInt(btn.dataset.page);

      renderSkillTableFromCache(tabKey, searchTerm, newPage);

    });

  });

}

// Initialize when DOM is loaded
// document.addEventListener("DOMContentLoaded", initStatsTab);

// Create match selector dropdown
function createMatchSelector(seasonId, container, type, maxMatches) {
  if (container.querySelector(".match-select")) return;

  const select = document.createElement("select");
  select.classList.add("match-select");
  select.style.margin = "10px 0";
  for (let i = 1; i <= maxMatches; i++) {
    let option = document.createElement("option");
    option.value = i;
    option.textContent = `Match ${i.toString().padStart(3, "0")}`;
    select.appendChild(option);
  }

  select.addEventListener("change", () => {
    loadSeasonSubtabContent(seasonId, type, select.value, container);
  });

  container.prepend(select);
}

// Season subtabs logic
document.querySelectorAll(".season-subtab").forEach(btn => {
  btn.addEventListener("click", () => {
    const parentTabs = btn.parentNode;
    parentTabs.querySelectorAll(".season-subtab").forEach(b => b.classList.remove("active"));
    const container = parentTabs.nextElementSibling.parentNode;
    container.querySelectorAll(".season-subtab-content").forEach(c => c.classList.remove("active"));

    btn.classList.add("active");
    const activeSubtabId = btn.dataset.subtab;
    const activeSubtabContent = container.querySelector("#" + activeSubtabId);
    activeSubtabContent.classList.add("active");

    const seasonContainer = btn.closest(".season-content");
    const seasonId = seasonContainer.id.split("-")[1];

    // Remove existing select dropdowns (Flow, Scorecard, Impact)
    const existingSelect = activeSubtabContent.querySelector(".match-select");
    if (existingSelect) {
      existingSelect.remove();
    }

    const maxMatches = 94;

    if (activeSubtabId.startsWith("flow") || activeSubtabId.startsWith("scorecard")) {
      createMatchSelector(seasonId, activeSubtabContent, activeSubtabId, maxMatches);
      loadSeasonSubtabContent(seasonId, activeSubtabId, 1, activeSubtabContent);
    } 
    
    else if (activeSubtabId.startsWith("impact")) {
      // Create dropdown dynamically
      const select = document.createElement("select");
      select.className = "match-select";
      select.style.marginBottom = "10px";
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select a match --";
      select.appendChild(defaultOption);

      for (let i = 1; i <= maxMatches; i++) {
        const matchNum = i.toString().padStart(3, '0');
        const matchId = `S09M${matchNum}`;
        const opt = document.createElement("option");
        opt.value = matchId;
        opt.textContent = `Match ${matchNum}`;
        select.appendChild(opt);
      }

      const pre = activeSubtabContent.querySelector("pre") || document.createElement("pre");
      pre.id = "impactContent";
      pre.className = "subtab-pre-content";

      activeSubtabContent.innerHTML = ""; // Clear old content
      activeSubtabContent.appendChild(select);
      activeSubtabContent.appendChild(pre);

      pre.textContent = "Please select a match.";

      select.addEventListener("change", () => {
        const matchId = select.value;
        if (!matchId) {
          pre.textContent = "Please select a match.";
          return;
        }

        const url = `https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Season_09/total_impact/${matchId}_impact.txt`;

        fetch(url)
          .then(res => {
            if (!res.ok) throw new Error("File not found");
            return res.text();
          })
          .then(text => {
            pre.textContent = text;
          })
          .catch(() => {
            pre.textContent = "Impact file not found for " + matchId;
          });
      });
    }

    // match breakdown stuff (mbd)
    else if (activeSubtabId.startsWith("mbd")) {
      // Create dropdown dynamically
      const select = document.createElement("select");
      select.className = "match-select";
      select.style.marginBottom = "10px";
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select a match --";
      select.appendChild(defaultOption);

      for (let i = 1; i <= maxMatches; i++) {
        const matchNum = i.toString().padStart(3, '0');
        const matchId = `S09M${matchNum}`;
        const opt = document.createElement("option");
        opt.value = matchId;
        opt.textContent = `Match ${matchNum}`;
        select.appendChild(opt);
      }

      const pre = activeSubtabContent.querySelector("pre") || document.createElement("pre");
      pre.id = "mbdContent";
      pre.className = "subtab-pre-content";

      activeSubtabContent.innerHTML = ""; // Clear old content
      activeSubtabContent.appendChild(select);
      activeSubtabContent.appendChild(pre);

      pre.textContent = "Please select a match.";

      select.addEventListener("change", () => {
        const matchId = select.value;
        if (!matchId) {
          pre.textContent = "Please select a match.";
          return;
        }

        const url = `https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Season_09/Match_Breakdown/${matchId}_breakdown.txt`;

        fetch(url)
          .then(res => {
            if (!res.ok) throw new Error("File not found");
            return res.text();
          })
          .then(text => {
            pre.textContent = text;
          })
          .catch(() => {
            pre.textContent = "Breakdown file not found for " + matchId;
          });
      });
    }

    // If future subtabs like "graphs" return:
    else if (activeSubtabId === "graphs") {
      activeSubtabContent.textContent = "Graphs will be shown here soon.";
    }
  });
});







function setupSearch(headers, data) {
  const searchInput = document.getElementById("csv-search");
  const tableDiv = document.getElementById("csv-table-container");

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.toLowerCase();

    const filteredRows = data.filter(row =>
      row.some(cell => cell.toLowerCase().includes(query))
    );

    renderFilteredTable(headers, filteredRows); // Renders all matched rows
  });
}


function loadCSVData(seasonId, tabId) {
const csvPath = `https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/${seasonId}/${tabId}.csv`;

fetch(csvPath)
    .then(response => response.text())
    .then(data => {
        renderCSV(data);
    })
    .catch(error => {
        document.getElementById("CSVTableOutput").innerHTML = `<div>Error loading ${tabId}: ${error}</div>`;
    });
}

let currentSort = { columnIndex: null, ascending: true };

function renderFilteredTable(headers, rows, onlyFirstRow = false) {

const tableDiv = document.getElementById("csv-table-container");

// Show only first 20 rows
const visibleRows = onlyFirstRow ? rows.slice(0, 1) : rows;


let html = `
  <table id="csv-table" style="
    border-collapse: collapse;
    width: 100%;
    margin-top: 10px;
    font-family: Arial, sans-serif;
    font-size: 14px;
  ">
    <thead>
      <tr style="background-color: #f2f2f2;">
`;

headers.forEach((header, index) => {
  html += `<th style="
    border: 1px solid #ddd;
    padding: 8px;
    text-align: left;
    cursor: pointer;
  " onclick="sortTable(${index})">${header} &#x25B4;&#x25BE;</th>`;
});

html += `</tr></thead><tbody>`;

for (let i = 0; i < visibleRows.length; i++) {
  html += `<tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#fafafa'};">`;
  visibleRows[i].forEach(cell => {
    html += `<td style="
      border: 1px solid #ddd;
      padding: 8px;
    ">${cell}</td>`;
  });
  html += `</tr>`;
}

html += `</tbody></table>`;
tableDiv.innerHTML = html;

// Store latest headers & full rows for future sorting
tableDiv.dataset.headers = JSON.stringify(headers);
tableDiv.dataset.rows = JSON.stringify(rows);
}

function sortTable(colIndex) {
  const tableDiv = document.getElementById("csv-table-container");
  const headers = JSON.parse(tableDiv.dataset.headers);
  let rows = JSON.parse(tableDiv.dataset.rows);

  // Determine current sort direction (asc/desc) by tracking it per column
  if (!sortTable.directions) sortTable.directions = {};
  sortTable.directions[colIndex] = !sortTable.directions[colIndex]; // toggle

  const isAsc = sortTable.directions[colIndex];

  rows.sort((a, b) => {
    const valA = a[colIndex].toLowerCase();
    const valB = b[colIndex].toLowerCase();
    
    if (!isNaN(valA) && !isNaN(valB)) {
      return isAsc ? valA - valB : valB - valA;
    }

    return isAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
  });

  // Re-render with sorted rows (again only showing first 20)
  renderFilteredTable(headers, rows);
}


function filterTable(query, headers, allRows) {
const filtered = allRows.filter(row =>
    row.some(cell => cell.toLowerCase().includes(query))
);
renderFilteredTable(headers, filtered);
}

// last 3 seasons
function renderLast3CSV(csvText, tabName) {
  const tableContainer = document.getElementById("last3-table-container");
  const paginationContainer = document.getElementById("last3-pagination");

  tableContainer.innerHTML = "";
  paginationContainer.innerHTML = "";

  const rows = csvText.trim().split("\n").map(r => r.split(","));
  const headers = rows[0];
  let dataRows = rows.slice(1);

  const rowsPerPage = 20;
  let currentPage = 1;

  // 🔑 Column filters isolated per subtab
  const stateKey = "last3-" + tabName;

  if (!columnFilterState[stateKey]) {
    columnFilterState[stateKey] = {};
  }

  const types = inferTypes(dataRows, headers, true);

  function renderTablePage(page) {
    tableContainer.innerHTML = "";
    paginationContainer.innerHTML = "";
    currentPage = page;

    let filtered = dataRows;

    // 🔍 Shared Global Search (across subtabs)
    if (last3GlobalSearchTerm) {
      const q = last3GlobalSearchTerm.toLowerCase();
      filtered = filtered.filter(row =>
        row.some(cell => String(cell).toLowerCase().includes(q))
      );
    }

    // 🧠 Column filters (isolated per subtab)
    filtered = applyFilters(
      filtered,
      headers,
      types,
      columnFilterState[stateKey],
      true
    );

    const totalPages = Math.ceil(filtered.length / rowsPerPage);
    const start = (currentPage - 1) * rowsPerPage;
    const pageRows = filtered.slice(start, start + rowsPerPage);

    const table = document.createElement("table");

    // ===== HEADER =====
    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    headers.forEach((h, colIndex) => {
      const th = document.createElement("th");
      th.textContent = h;
      th.style.cursor = "pointer";

      th.addEventListener("click", () => {
        dataRows.sort((a, b) => {
          const valA = a[colIndex];
          const valB = b[colIndex];

          const numA = parseFloat(valA);
          const numB = parseFloat(valB);

          if (!isNaN(numA) && !isNaN(numB)) {
            return numB - numA;
          }
          return valA.localeCompare(valB);
        });

        renderTablePage(1);
      });

      headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);

    // 🔥 Column filter row
    buildFilterRow(
      thead,
      headers,
      types,
      stateKey,
      () => renderTablePage(1)
    );

    table.appendChild(thead);

    // ===== BODY =====
    const tbody = document.createElement("tbody");

    pageRows.forEach(row => {
      const tr = document.createElement("tr");
      row.forEach(cell => {
        const td = document.createElement("td");
        td.textContent = cell;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    tableContainer.appendChild(table);

    // ===== PAGINATION =====
    for (let i = 1; i <= totalPages; i++) {
      const btn = document.createElement("button");
      btn.textContent = i;

      if (i === currentPage) btn.classList.add("active");

      btn.addEventListener("click", () => {
        renderTablePage(i);
      });

      paginationContainer.appendChild(btn);
    }
  }

  renderTablePage(1);

  // 🔍 Shared search input binding
  const searchInput = document.getElementById("last3Search");

  if (searchInput) {
    searchInput.value = last3GlobalSearchTerm;

    searchInput.oninput = function () {
      last3GlobalSearchTerm = this.value;
      renderTablePage(1);
    };
  }
}



function renderCSV(csvText) {
const tableContainer = document.getElementById("CSVTableOutput");
tableContainer.innerHTML = "";

const rows = csvText.trim().split("\n").map(row => row.split(","));
const headers = rows[0];
const dataRows = rows.slice(1);

// 🔍 Create filter input box
const filterInput = document.createElement("input");
filterInput.type = "text";
filterInput.placeholder = "Type to filter rows...";
filterInput.style.marginBottom = "10px";
filterInput.style.display = "block";
filterInput.oninput = () => {
    filterTable(filterInput.value.toLowerCase(), headers, dataRows);
};

tableContainer.appendChild(filterInput);

// Table rendering container
const tableDiv = document.createElement("div");
tableDiv.id = "csv-table-container";
tableContainer.appendChild(tableDiv);

renderFilteredTable(headers, dataRows); // initial full render
}
// Initialize Stats Tab when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
  initStatsTab();



// Enhanced main tab switching (hides everything else)
document.querySelectorAll(".main-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    // Deactivate all main tabs
    document.querySelectorAll(".main-tab").forEach(b => b.classList.remove("active"));

    // Hide all tab content blocks
    document.querySelectorAll(".tab-content").forEach(t => {
      t.classList.remove("active");
      t.style.display = "none";
    });

    // Activate the clicked tab
    btn.classList.add("active");

    const targetTab = document.getElementById(btn.dataset.tab);
    targetTab.classList.add("active");
    targetTab.style.display = "block";
    // last 3 seasons
    if (btn.dataset.tab === "last3") {
      initLast3Subtabs();
    }

    // Skill Ratings
    if (btn.dataset.tab === "skill") {
      initSkillTab();
    }    
  });
});
});


// --- Schedule Tab Functionality ---

const scheduleCSVs = {
  "sch-s01": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S01.csv",
  "sch-s02": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S02.csv",
  "sch-s03": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S03.csv",
  "sch-s04": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S04.csv",
  "sch-s05": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S05.csv",
  "sch-s06": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S06.csv",
  "sch-s07": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S07.csv",
  "sch-s08": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S08.csv",
  "sch-s09": "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Fixtures/schedule_S09.csv"
};

const scheduleCache = {};  // to store loaded CSVs

function parseScheduleCSV(csvText) {
  const lines = csvText.trim().split("\n");
  const headers = lines[0].split(",");
  const rows = lines.slice(1).map(line => line.split(","));
  return { headers, rows };
}

function renderScheduleTable(tabId, data) {
  const container = document.getElementById(tabId);
  container.innerHTML = "";

  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");

  const headerRow = document.createElement("tr");
  data.headers.forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    headerRow.appendChild(th);
  });
  thead.appendChild(headerRow);

  data.rows.forEach(row => {
    const tr = document.createElement("tr");
    row.forEach(val => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  table.appendChild(thead);
  table.appendChild(tbody);
  container.appendChild(table);
}

// Subtab switching for schedule
document.querySelectorAll(".schedule-subtab").forEach(btn => {
  btn.addEventListener("click", () => {
    const tabId = btn.dataset.tab;

    // Toggle active classes
    document.querySelectorAll(".schedule-subtab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".schedule-table-container").forEach(div => div.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(tabId).classList.add("active");

    // Lazy-load if not already loaded
    if (!scheduleCache[tabId]) {
      fetch(scheduleCSVs[tabId])
        .then(res => res.text())
        .then(csv => {
          const parsed = parseScheduleCSV(csv);
          scheduleCache[tabId] = parsed;
          renderScheduleTable(tabId, parsed);
        });
    }
  });
});

// Default: show only S01 tab and trigger its load
document.querySelector(".schedule-subtab.active").click();

// Current Squads tab
const teamList = ["CSK", "DC", "GT", "KKR", "LSG", "MI", "PBKS", "RR", "RCB", "SRH"];
const squadBaseUrl = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/Squads/";

function renderSquadTable(team, data) {
  const container = document.getElementById(team);
  const table = document.createElement("table");

  // Create table header
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  data.headers.forEach((h, idx) => {
    const th = document.createElement("th");
    th.textContent = h;
    th.style.cursor = "pointer";

    th.addEventListener("click", () => {
      const sortedRows = [...data.rows].sort((a, b) => {
        const aVal = a[h] ?? "";
        const bVal = b[h] ?? "";
        const isNumeric = !isNaN(aVal) && !isNaN(bVal);
        return isNumeric
          ? parseFloat(aVal) - parseFloat(bVal)
          : aVal.localeCompare(bVal);
      });

      renderSquadTable(team, { headers: data.headers, rows: sortedRows });
    });

    headRow.appendChild(th);
  });
  thead.appendChild(headRow);

  // Create table body
  const tbody = document.createElement("tbody");
  data.rows.forEach(row => {
    const tr = document.createElement("tr");
    data.headers.forEach(h => {
      const td = document.createElement("td");
      td.textContent = row[h] ?? "";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  table.appendChild(thead);
  table.appendChild(tbody);

  container.innerHTML = "";
  container.appendChild(table);
}


// Load all team CSVs once
teamList.forEach(team => {
  fetch(`${squadBaseUrl}${team}.csv`)
    .then(res => res.text())
    .then(text => {
      const data = parseCSV(text);
      renderSquadTable(team, data);
    });
});

// Subtab switching logic
document.querySelectorAll(".squad-subtab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".squad-subtab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".squad-table-container").forEach(div => div.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

// --- Combined Points Table Tab ---
const combinedCsvUrlOverall = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/combined_pts_table.csv"; // Overall
const combinedCsvUrlCurrent = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/combined_cc_pts_table.csv"; // Current cycle

// Store CSV data for both tables
const combinedData = {
  current: { headers: [], rows: [] },
  overall: { headers: [], rows: [] }
};

function renderCombinedTable(headers, rows, containerId, searchTerm = "") {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  // Filter rows by search term (only checks first column for now)
  const filtered = searchTerm
    ? rows.filter(row => row[0].toLowerCase().includes(searchTerm.toLowerCase()))
    : rows;

  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");

  // Header row
  const trHead = document.createElement("tr");
  headers.forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);

  // All rows
  filtered.forEach(row => {
    const tr = document.createElement("tr");
    row.forEach(val => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  table.appendChild(thead);
  table.appendChild(tbody);
  container.appendChild(table);
}
// last 3 seasons
function initLast3Subtabs() {
  const container = document.getElementById("last3-subtabs");
  container.innerHTML = "";

  Object.keys(last3Files).forEach((key, index) => {
    const btn = document.createElement("button");
    btn.textContent = key;
    btn.classList.add("last3-subtab");

    if (index === 0) btn.classList.add("active");

    btn.addEventListener("click", () => {
      document.querySelectorAll("#last3-subtabs button")
        .forEach(b => b.classList.remove("active"));

      btn.classList.add("active");
      loadLast3CSV(key);
    });

    container.appendChild(btn);
  });

  // Load first tab by default
  loadLast3CSV(Object.keys(last3Files)[0]);
}

function loadLast3CSV(type) {
  const url = last3BasePath + last3Files[type];

  fetch(url)
    .then(res => res.text())
    .then(text => {
      renderLast3CSV(text, type);  // 🔥 pass type here
    })
    .catch(err => {
      console.error("Error loading Last 3 Seasons CSV:", err);
    });
}




function loadCombinedCSV(url, key, containerId) {
  fetch(url)
    .then(res => res.text())
    .then(csv => {
      const lines = csv.trim().split("\n");
      const headers = lines[0].split(",");
      const rows = lines.slice(1).map(line => line.split(","));
      combinedData[key] = { headers, rows };
      renderCombinedTable(headers, rows, containerId);
    })
    .catch(err => console.error(`Error loading ${key} CSV:`, err));
}

// Tab switching
document.querySelectorAll('.combined-points-subtab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.combined-points-subtab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.combined-points-subtab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.subtab).classList.add('active');
  });
});

// Search filter — applies only to the active table
document.getElementById("combinedSearch").addEventListener("input", (e) => {
  const activeTabId = document.querySelector('.combined-points-subtab-content.active').id;
  const key = activeTabId === "cpt-current" ? "current" : "overall";
  const containerId = key === "current" ? "combined-table-container-current" : "combined-table-container-overall";
  renderCombinedTable(combinedData[key].headers, combinedData[key].rows, containerId, e.target.value);
});

// last 3 seasons
document.getElementById("last3Search").addEventListener("input", () => {
  const activeBtn = document.querySelector("#last3-subtabs button.active");
  if (activeBtn) {
    loadLast3CSV(activeBtn.textContent);
  }
});


// Initial load
loadCombinedCSV(combinedCsvUrlCurrent, "current", "combined-table-container-current");
loadCombinedCSV(combinedCsvUrlOverall, "overall", "combined-table-container-overall");




function renderPagination(totalRows, rowsPerPage, currentPage, onPageChange) {
  const totalPages = Math.ceil(totalRows / rowsPerPage);
  if (totalPages <= 1) return "";

  let html = `<div class="pagination-buttons">`;
  if (currentPage > 1) html += `<button data-page="${currentPage - 1}">Prev</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button data-page="${i}" ${i === currentPage ? "class='active'" : ""}>${i}</button>`;
  }
  if (currentPage < totalPages) html += `<button data-page="${currentPage + 1}">Next</button>`;
  html += `</div>`;

  return html;
}
  
/// last 3 seasons stats

// const last3BasePath = "SPL/data/last_3_seasons/";
const last3BasePath = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/last_3_seasons/";

const last3Files = {
  "Batting": "batting.csv",
  "Bowling": "bowling.csv",
  "Batting -- Pitch_Phase_Inning (20+ runs)": "ppi_bat.csv",
  "Bowling -- Pitch_Phase_Inning (1+ wkts)": "ppi_bowl.csv",
  "Batting -- BowlType_Phase_Inning (20+ runs)": "bpi_bat.csv"
  // Fielding: "fielding.csv"
};








/// Records tab thing

const recordsUrl = "https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/records.csv";

function renderRecordsTable(data, searchTerm = "", sortConfig = {}, page = 1) {
  const container = document.getElementById("records-table-container");
  const paginationDiv = document.getElementById("records-pagination");
  container.innerHTML = "";
  paginationDiv.innerHTML = "";

  let rows = data.rows;
  const headers = data.headers;

  if (searchTerm) {
    rows = rows.filter(row =>
      Object.values(row).some(val => val.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }

  const rowsPerPage = 20;
  const start = (page - 1) * rowsPerPage;
  const currentRows = rows.slice(start, start + rowsPerPage);

  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tr = document.createElement("tr");

  headers.forEach((h, idx) => {
    const th = document.createElement("th");
    th.textContent = h;

    if (sortConfig.column === idx) {
      th.textContent += sortConfig.order === "asc" ? " ▲" : " ▼";
    }

    th.addEventListener("click", () => {
      const currentOrder = (sortConfig.column === idx && sortConfig.order === "asc") ? "desc" : "asc";
      const sortedRows = [...data.rows].sort((a, b) => {
        const aVal = a[h], bVal = b[h];
        const isNumeric = !isNaN(parseFloat(aVal)) && !isNaN(parseFloat(bVal));
        return isNumeric
          ? (currentOrder === "asc" ? aVal - bVal : bVal - aVal)
          : (currentOrder === "asc" ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal));
      });

      renderRecordsTable({ headers, rows: sortedRows }, document.getElementById("recordsSearch").value, {
        column: idx,
        order: currentOrder
      }, 1);
    });

    tr.appendChild(th);
  });
  thead.appendChild(tr);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  currentRows.forEach(row => {
    const tr = document.createElement("tr");
    headers.forEach(h => {
      const td = document.createElement("td");
      td.textContent = row[h];
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);

  paginationDiv.innerHTML = renderPagination(rows.length, rowsPerPage, page, () => {});
  paginationDiv.querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", () => {
      renderRecordsTable(data, document.getElementById("recordsSearch").value, sortConfig, parseInt(btn.dataset.page));
    });
  });
}

fetch(recordsUrl)
  .then(res => res.text())
  .then(text => {
    const parsed = parseCSV(text);
    renderRecordsTable(parsed);

    document.getElementById("recordsSearch").addEventListener("input", () => {
      renderRecordsTable(parsed, document.getElementById("recordsSearch").value);
    });
  });


  document.addEventListener("DOMContentLoaded", function() {
    const btn = document.getElementById("statsDarkToggle");
    const statsTab = document.getElementById("stats");
  
    if (!btn || !statsTab) return;
  
    btn.addEventListener("click", function() {
      statsTab.classList.toggle("dark-mode");
      btn.textContent = statsTab.classList.contains("dark-mode")
        ? "Light Mode"
        : "Dark Mode";
    });
  });
  


/// NEWS tab stuff
document.addEventListener("DOMContentLoaded", () => {
  const newsList = document.getElementById("news-list");
  const detailTitle = document.querySelector(".news-detail-title");
  const detailBody = document.querySelector(".news-detail-body");
  const searchInput = document.getElementById("newsSearch");

  const newsFiles = ['260625_LSG_Stokes_missing.txt','250625_KKR_trumps_RR.txt','250625_KKR_duo.txt','240625_CSK_MI.txt',
    '250625_recap.txt','160625_SRH_MI_recap.txt','240625_Liam_dim.txt','250625_PBKS_GT_thriller.txt',
    '240625_Allen_fire.txt','260625_GT_debuts.txt','230625_GT_RCB_thriller.txt','220625_DC_injury.txt','170625_MI_caps.txt',
    '190625_RR_ownership.txt','240625_MI_injury.txt','160625_GT_caps.txt','260625_Big_Show_Maxi.txt','260625_Conway_vanish.txt',
    '260625_LSG_RCB.txt','260625_CSK_SRH.txt','260625_RR_caps.txt','270625_LSG_decline.txt','270625_MI_PBKS.txt',
    '270625_KKR_GT.txt','280625_RR_RCB.txt','280625_LSG_DC.txt','290625_KKR_CSK.txt','290625_PBKS_SRH.txt','290625_RR_caps.txt',
    '290625_MI_caps.txt','300625_RR_DC.txt','300625_MI_GT.txt','010725_SRH_CSK.txt','010725_RCB_LSG.txt',
    '020725_RR_caps.txt','020725_RR_KKR.txt','020725_DC_MI.txt','030725_PBKS_RCB.txt','030725_GT_caps.txt','030725_GT_LSG.txt','040725_RR_caps.txt',
    '050725_PBKS_caps.txt','040725_DC_SRH.txt','040725_CSK_RR.txt','050725_MI_cap.txt','050725_PBKS_MI.txt','050725_KKR_LSG.txt','050725_MI_injury.txt',
    '060725_RCB_CSK.txt','060725_GT_SRH.txt','070725_DC_PBKS.txt','070725_LSG_MI.txt','080725_RCB_RR.txt','080725_CSK_GT.txt','090725_SRH_PBKS.txt',
    '090725_KKR_DC.txt','100725_MI_RR.txt','100725_CSK_RCB.txt',
    '120725_TcRp.txt',
    '110725_LSG_GT.txt','110725_KKR_SRH.txt','110725_SRH_injury.txt','120725_RCB_MI.txt','120725_PBKS_CSK.txt','130725_RR_GT.txt','130725_DC_KKR.txt',
    '140725_LSG_PBKS.txt','140725_SRH_RCB.txt','140725_SRH_injury.txt','150725_MI_KKR.txt','150725_GT_DC.txt','160725_CSK_LSG.txt','160725_PBKS_RR.txt',
    '170725_RCB_KKR.txt','170725_MI_DC.txt','180725_SRH_LSG.txt','180725_GT_RR.txt',
    '200725_GT_RCB_Q1.txt','210725_MI_DC_E.txt','220725_MI_RCB_Q2.txt','230725_GT_MI_GF.txt',
    '270725_S04_retentions_special.txt','270725_S04_retentions.txt','020825_S04_mega_day_1.txt','030825_S04_mega_day_2.txt','040825_S04_mega_day_3.txt','060825_S04_mega_day_4.txt',
    '240825_GT_MI.txt','240825_RCB_DC.txt','240825_CSK_SRH.txt','240825_PBKS_KKR.txt','240825_RR_LSG.txt','250825_DC_SRH.txt','250825_RCB_LSG.txt','260825_Injuries.txt','260825_MI_PBKS.txt',
    '260825_GT_KKR.txt','270825_RR_CSK.txt','270825_SRH_RCB.txt','280825_LSG_DC.txt','280825_KKR_MI.txt','290825_Injuries.txt','290825_PBKS_GT.txt','290825_CSK_RR.txt','300825_Injury.txt',
    '300825_LSG_SRH.txt','300825_DC_RCB.txt','310825_LSG_RCB.txt','310825_KKR_RR.txt','310825_SRH_PBKS.txt','310825_MI_CSK.txt','310825_DC_GT.txt','010925_GT_CSK.txt','010925_RR_PBKS.txt',
    '020925_MI_KKR.txt','020925_RCB_SRH.txt','030925_PBKS_LSG.txt','030925_CSK_DC.txt','040925_GT_RCB.txt','040925_RR_KKR.txt','050925_DC_MI.txt','050925_CSK_PBKS.txt','060925_GT_LSG.txt','060925_RR_RCB.txt',
    '070925_KKR_CSK.txt','070925_SRH_MI.txt','070925_PBKS_RR.txt','070925_RCB_GT.txt','070925_DC_LSG.txt','080925_SRH_CSK.txt','080925_KKR_PBKS.txt','090925_MI_DC.txt','090925_LSG_RR.txt',
    '100925_PBKS_RCB.txt','100925_SRH_GT.txt','110925_CSK_LSG.txt','110925_DC_RR.txt','120925_GT_PBKS.txt','120925_RCB_MI.txt','130925_Replacements.txt','130925_KKR_SRH.txt','130925_DC_CSK.txt','140925_injury.txt',
    '140925_CSK_GT.txt','140925_RR_DC.txt','140925_PBKS_SRH.txt','140925_KKR_RCB.txt','140925_MI_LSG.txt','150925_PBKS_MI.txt','150925_RR_GT.txt','160925_injury.txt','160925_CSK_RCB.txt','160925_LSG_KKR.txt',
    '170925_MI_RR.txt','170925_SRH_DC.txt','170925_injury.txt','180925_Replacements.txt','180925_KKR_LSG.txt','180925_RCB_PBKS.txt','190925_GT_RR.txt','190925_CSK_MI.txt','200925_RCB_KKR.txt','200925_SRH_LSG.txt',
    '200925_injury.txt','210925_GT_DC.txt','210925_MI_RCB.txt','210925_CSK_KKR.txt','220925_DC_PBKS.txt','220925_MI_GT.txt','230925_RR_SRH.txt','240925_KKR_DC.txt','240925_LSG_CSK.txt','250925_MI_SRH.txt','250925_KKR_GT.txt',
    '260925_RR_MI.txt','260925_RCB_CSK.txt','260925_PBKS_DC.txt','270925_SRH_KKR.txt','270925_LSG_GT.txt','270925_injury.txt',
    '280925_GT_SRH.txt','280925_PBKS_CSK.txt','280925_LSG_MI.txt','280925_DC_KKR.txt','280925_RCB_RR.txt','300925_Q1.txt','011025_E.txt','021025_Q2.txt','021025_injury.txt','031025_F.txt',
    '281025_S05_warmups_Day_1.txt','291025_S05_warmups_Day_2.txt','301025_S05_warmups_Day_3.txt','311025_S05_warmups_Day_4.txt',
    '011125_RR_PBKS.txt','021125_DC_GT.txt','021125_CSK_LSG.txt','021125_RCB_SRH.txt','021125_KKR_MI.txt','031125_MI_DC.txt','031125_PBKS_CSK.txt','031125_LSG_RR.txt','041125_KKR_RCB.txt','051125_SRH_LSG.txt',
    '051125_DC_RR.txt','051125_GT_MI.txt','061125_SRH_CSK.txt','061125_PBKS_RCB.txt','071125_GT_RR.txt','071125_LSG_KKR.txt','071125_injury.txt','081125_CSK_MI.txt','081125_DC_PBKS.txt','091125_PBKS_SRH.txt','091125_DC_KKR.txt',
    '091125_GT_RCB.txt','091125_RR_CSK.txt','091125_LSG_MI.txt','101125_RR_SRH.txt','101125_RCB_LSG.txt','101125_injury.txt','111125_KKR_GT.txt','111125_MI_PBKS.txt','121125_CSK_DC.txt','121125_RR_LSG.txt','131125_GT_SRH.txt','131125_MI_RCB.txt',
    '141125_LSG_PBKS.txt','141125_CSK_KKR.txt','151125_RR_KKR.txt','151125_MI_SRH.txt','151125_RCB_CSK.txt','151125_LSG_DC.txt','151125_GT_PBKS.txt','161125_LSG_GT.txt','161125_PBKS_KKR.txt','171125_RCB_RR.txt',
    '181125_CSK_GT.txt','181125_PBKS_MI.txt','181125_SRH_KKR.txt','191125_DC_RCB.txt','191125_MI_GT.txt','201125_KKR_PBKS.txt','211125_GT_CSK.txt','211125_RCB_DC.txt','221125_PBKS_GT.txt','221125_DC_LSG.txt','221125_KKR_RR.txt',
    '221125_CSK_RCB.txt','221125_SRH_MI.txt','241125_PBKS_LSG.txt','241125_KKR_SRH.txt','241125_RR_MI.txt','241125_TcRps.txt','241125_DC_SRH.txt','251125_GT_KKR.txt','251125_RR_RCB.txt','251125_DC_CSK.txt','271125_SRH_GT.txt','281125_RCB_MI.txt',
    '281125_KKR_CSK.txt','291125_SRH_RR.txt','291125_GT_LSG.txt','301125_SRH_PBKS.txt','301125_DC_KKR.txt','301125_RCB_GT.txt','301125_CSK_RR.txt','301125_MI_LSG.txt','011225_DC_MI.txt','011225_CSK_PBKS.txt','021225_LSG_SRH.txt','021225_RCB_KKR.txt',
    '031225_RR_DC.txt','041225_CSK_SRH.txt','041225_RCB_PBKS.txt','041225_KKR_LSG.txt','051225_RR_GT.txt','061225_PBKS_DC.txt','061225_MI_CSK.txt','061225_LSG_RCB.txt','071225_PBKS_RR.txt','071225_GT_DC.txt','071225_LSG_CSK.txt','071225_SRH_RCB.txt',
    '071225_MI_KKR.txt','091225_Q1.txt','101225_E.txt','111225_Q2.txt','131225_F.txt','241225_T&R.txt','281225_SMAT_batters_to_LOF.txt','281225_SMAT_bowlers_to_LOF.txt','301225_S06_Auction_highlights.txt',
    '100126_m01.txt','100126_m02.txt','100126_m03.txt','100126_m04.txt','100126_m05.txt','110126_m06.txt','110126_m07.txt','110126_m08.txt','110126_m09.txt','110126_m10.txt','150126_m11.txt','150126_m12.txt','150126_m13.txt','150126_m14.txt','150126_m15.txt',
    '170126_m16.txt','170126_m17.txt','170126_m18.txt','170126_m19.txt','170126_m20.txt','170126_injury.txt','180126_m21.txt','180126_m22.txt','180126_m23.txt','180126_m24.txt','180126_m25.txt','240126_injury.txt','240126_m26.txt','240126_m27.txt',
    '240126_m28.txt','240126_m29.txt','240126_m30.txt','250126_injury.txt','250126_m31.txt','250126_m32.txt','250126_m33.txt','250126_m34.txt','250126_m35.txt','260126_m36.txt','260126_m37.txt','260126_m38.txt','260126_m39.txt','260126_m40.txt',
    '310126_m41.txt','310126_m42.txt','310126_m43.txt','310126_m44.txt','310126_m45.txt','010226_m46.txt','010226_m47.txt','010226_m48.txt','010226_m49.txt','010226_m50.txt','010226_injury.txt','070226_injury.txt','070226_m51.txt','070226_m52.txt','070226_m53.txt',
    '070226_m54.txt','070226_m55.txt','080226_m56.txt','080226_m57.txt','080226_m58.txt','080226_m59.txt','080226_m60.txt','140226_m61.txt','140226_m62.txt','140226_m63.txt','140226_m64.txt','140226_m65.txt','150226_m66.txt','150226_m67.txt','150226_m68.txt',
    '150226_m69.txt','150226_m70.txt','170226_Q1.txt','180226_E.txt','190226_Q2.txt','210226_GF.txt','020426_S07_Auction_1.txt','020426_S07_Auction_2.txt',
    '110426_m01.txt','110426_m02.txt','110426_m03.txt','110426_m04.txt','110426_m05.txt','120426_m06.txt','120426_m07.txt','120426_m08.txt','120426_m09.txt','120426_m10.txt','180426_m11.txt','180426_m12.txt','180426_m13.txt','180426_m14.txt','180426_m15.txt',
    '190426_m16.txt','190426_m17.txt','190426_m18.txt','190426_m19.txt','190426_m20.txt','250426_m21.txt','250426_m22.txt','250426_m23.txt','250426_m24.txt','250426_m25.txt','260426_m26.txt','260426_m27.txt','260426_m28.txt','260426_m29.txt','260426_m30.txt',
    '260426_injury.txt','290426_m35.txt','290426_m31.txt','290426_m32.txt','290426_m33.txt','290426_m34.txt','010526_m36.txt','010526_m37.txt','010526_m38.txt','010526_m39.txt','010526_m40.txt','020526_m44.txt','020526_m45.txt','020526_m42.txt','020526_m41.txt',
    '020526_m43.txt','020526_injury.txt','030526_m46.txt','030526_m47.txt','030526_m49.txt','030526_m48.txt','030526_m50.txt','090526_m51.txt','090526_m52.txt','090526_m53.txt','090526_m54.txt','090526_m55.txt','090526_injury.txt','100526_injury.txt','100526_m56.txt',
    '100526_m57.txt','100526_m58.txt','100526_m59.txt','100526_m60.txt','140526_m62.txt','140526_m63.txt','140526_m65.txt','140526_injury.txt','150526_m61.txt','150526_m64.txt','160526_m66.txt','160526_m67.txt','160526_m68.txt','170526_m70.txt','170526_m69.txt',
    '170526_injury.txt','190526_Q1.txt','210526_E.txt','230526_Q2.txt','240526_F.txt','060626_T&R.txt','060626_Buys.txt',
    '200626_m1.txt','200626_m3.txt','200626_m4.txt','200626_m5.txt','200626_m2_walkover.txt','200626_injury.txt','210626_m6.txt','210626_m7.txt','210626_m68.txt','210626_m9.txt','210626_m10.txt','210626_injury.txt','270626_m11.txt','270626_m13.txt','270626_m14.txt',
    '270626_m12.txt','270626_m15.txt','280626_m16.txt','280626_m17.txt','280626_m18.txt','280626_m19.txt','280626_m20.txt','280626_injury.txt','040726_m21.txt','040726_m23.txt','040726_m25.txt','040726_m22.txt','040726_m24.txt',
    '050726_m26.txt','050726_m27.txt','050726_m29.txt','050726_m28.txt','050726_m30.txt','050726_injury.txt','080726_m35.txt','090726_m34.txt','090726_m31.txt','100726_m32.txt','100726_m33.txt','120726_m36.txt','120726_m37.txt','120726_m38.txt','120726_m39.txt','120726_m40.txt',
    '120726_injury.txt','150726_m43.txt','150726_m45.txt','160726_m42.txt','170726_m41.txt','170726_m44.txt','170726_injury.txt','200726_m46.txt','200726_m47.txt','200726_m48.txt','200726_m49.txt','200726_m50.txt','250726_m51.txt','250726_m52.txt','250726_m53.txt',
    '250726_m54.txt','250726_m55.txt','250726_injury.txt','260726_m60.txt','260726_m58.txt','260726_m59.txt','260726_m57.txt','260726_m56.txt','300726_injury.txt','300726_m61.txt','300726_m62.txt','300726_m63.txt','300726_m65.txt','310726_m64.txt',
    '020826_m70.txt','020826_m66.txt','020826_m67.txt','020826_m68.txt','020826_m69.txt','020826_injury.txt','050826_E.txt','050826_Q1.txt','080826_Q2.txt','090826_F.txt',
    '190926_s09_md01.txt','200926_s09_md02.txt','200926_injury.txt','260926_s09_md03.txt','270926_s09_md04.txt','031026_s09_md05.txt','041026_s09_md06.txt','101026_s09_md07.txt','111026_s09_md08.txt','171026_injury.txt','171026_s09_md09.txt','181026_s09_md10.txt',
    '211026_s09_md11.txt','241026_s09_md12.txt','241026_injury.txt','251026_s09_md13.txt','311026_s09_md14.txt','031126_s09_md15.txt','041126_s09_md16.txt','051126_s09_md17.txt','081126_s09_md18.txt',
    '141226_s10_auction_day1.txt','181226_s10_auction_day2.txt'

    ]
    ;

  const newsData = []; // will store all stories

  const getDateFromFilename = (filename) => {
    const match = filename.match(/^(\d{2})(\d{2})(\d{2})_/); // e.g., 260625_
    if (!match) return new Date(0);
    const [_, dd, mm, yy] = match;
    return new Date(`20${yy}-${mm}-${dd}`);
  };
  
  Promise.all(
    newsFiles.map(filename => {
      return fetch(`https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/news/${filename}`)
        .then(res => res.ok ? res.text() : null)
        .then(text => {
          if (!text) return null;
          const lines = text.trim().split("\n");
          const title = lines[0] || "Untitled";
          const body = lines.slice(1).join("\n");
          return { filename, title, body };
        });
    })
  ).then(fetchedNews => {
    const validNews = fetchedNews.filter(item => item !== null);
  
    validNews.sort((a, b) => getDateFromFilename(b.filename) - getDateFromFilename(a.filename)); // LIFO
  
    newsData.push(...validNews);
    renderNewsList(newsData, searchInput.value.trim().toLowerCase());
  });
  

  function renderNewsList(data, filter) {
    const newsList = document.getElementById("news-list");
    const pagination = document.getElementById("news-pagination");
  
    const filtered = data.filter(story =>
      story.title.toLowerCase().includes(filter) ||
      story.body.toLowerCase().includes(filter)
    );
  
    const totalPages = Math.ceil(filtered.length / pageSize);
    currentPage = Math.min(currentPage, totalPages) || 1;
  
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const paginatedData = filtered.slice(startIndex, endIndex);
  
    newsList.innerHTML = "";
    pagination.innerHTML = "";
  
    paginatedData.forEach(({ filename, title, body }) => {
      const card = document.createElement("div");
      card.className = "news-card";
      card.textContent = title;
  
      card.addEventListener("click", () => {
        detailTitle.textContent = title;
        detailBody.textContent = body;
        window.location.hash = filename.replace(".txt", "");
      });
  
      newsList.appendChild(card);
    });
  
    if (filtered.length === 0) {
      newsList.innerHTML = `<div style="color:#666; font-style: italic;">No news matched your search.</div>`;
      detailTitle.textContent = "Select a news item";
      detailBody.textContent = "Full story will appear here.";
      return;
    }
  
    // Pagination controls
    if (totalPages > 1) {
      const prevBtn = document.createElement("button");
      prevBtn.textContent = "← Prev";
      prevBtn.disabled = currentPage === 1;
      prevBtn.onclick = () => {
        currentPage--;
        renderNewsList(data, filter);
      };
  
      const nextBtn = document.createElement("button");
      nextBtn.textContent = "Next →";
      nextBtn.disabled = currentPage === totalPages;
      nextBtn.onclick = () => {
        currentPage++;
        renderNewsList(data, filter);
      };
  
      pagination.appendChild(prevBtn);
  
      const pageInfo = document.createElement("span");
      pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
      pageInfo.style.padding = "0 10px";
      pagination.appendChild(pageInfo);
  
      pagination.appendChild(nextBtn);
    }
  }
  

  searchInput.addEventListener("input", () => {
    currentPage = 1;  // reset to first page on new search
    const filter = searchInput.value.trim().toLowerCase();
    renderNewsList(newsData, filter);
  });
  

  const franchiseCardBasePath =
  "SPL/data/Franchise_Cards";

const franchiseFrame = document.getElementById("franchise-frame");

// default franchise load
if (franchiseFrame) {
  franchiseFrame.src = `${franchiseCardBasePath}/Card_CSK.html`;
}

document.querySelectorAll(".franchise-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document
      .querySelectorAll(".franchise-tab")
      .forEach(b => b.classList.remove("active"));

    btn.classList.add("active");

    const team = btn.dataset.team;
    franchiseFrame.src =
      `${franchiseCardBasePath}/Card_${team}.html`;
  });
});


  // Optional: Load story from URL hash
  const hash = window.location.hash.replace("#", "");
  if (hash) {
    fetch(`https://raw.githubusercontent.com/RoumyaDas/SPL/main/SPL/data/news/${hash}.txt`)
      .then(res => res.ok ? res.text() : null)
      .then(text => {
        if (!text) return;
        const lines = text.trim().split("\n");
        detailTitle.textContent = lines[0];
        detailBody.textContent = lines.slice(1).join("\n");
      });
  }
});
