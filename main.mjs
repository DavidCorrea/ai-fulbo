import { createGame } from "./game.mjs";

const canvas = document.querySelector("#game");
const pipButton = document.querySelector("#pip-watch");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Missing #game canvas element.");
}

const game = createGame(canvas);

// ── Debug panels ────────────────────────────────────────────────────

const panelLeft = document.querySelector("#debug-panel-left");
const panelRight = document.querySelector("#debug-panel-right");

function buildRow(player) {
  const row = document.createElement("div");
  row.className = "debug-row";
  row.dataset.team = String(player.team);
  row.addEventListener("mouseenter", () => { game.hoveredId = player.id; row.classList.add("hovered"); });
  row.addEventListener("mouseleave", () => { game.hoveredId = -1; row.classList.remove("hovered"); });

  row.innerHTML = `
    <div class="debug-row-head">
      <div class="debug-line-1">
        <span class="debug-drift-arrow"></span>
        <span class="debug-id">#${player.id}</span>
        <span class="debug-exp"></span>
      </div>
      <div class="debug-line-2">
        <span class="debug-stat debug-goals">Goals: 0</span>
        <span class="debug-stat debug-assists">Assists: 0</span>
        <span class="debug-stat debug-tackles">Touches: 0</span>
      </div>
      <div class="debug-line-3">
        <span class="debug-role">—</span>
        <span class="debug-intent"></span>
      </div>
    </div>
    <div class="debug-row-detail">
      <div class="debug-mods"></div>
      <div class="debug-section debug-shot-bias"></div>
      <div class="debug-section debug-role-affinity"></div>
      <div class="debug-section debug-pair-affinity"></div>
    </div>
  `;

  row.querySelector(".debug-row-head").addEventListener("click", () => {
    const panel = row.closest(".debug-panel");
    if (!row.classList.contains("expanded")) {
      for (const other of panel.querySelectorAll(".debug-row.expanded")) {
        other.classList.remove("expanded");
      }
    }
    row.classList.toggle("expanded");
  });

  return row;
}

const rowMap = new Map();
const mgrHeaderMap = new Map();

function buildManagerHeader(team) {
  const header = document.createElement("div");
  header.className = "debug-manager";
  header.dataset.team = String(team);
  header.addEventListener("mouseenter", () => { game.hoveredManager = team; header.classList.add("hovered"); });
  header.addEventListener("mouseleave", () => { game.hoveredManager = -1; header.classList.remove("hovered"); });
  header.innerHTML = `
    <div class="debug-mgr-head">
      <span class="debug-strategy">—</span>
      <span class="debug-mgr-stats">
        <span class="mgr-goals">0</span> – <span class="mgr-conceded">0</span>
        <span class="mgr-possession mod-value">0%</span>
      </span>
    </div>
    <div class="mgr-reaction-badge reaction-neutral">neutral</div>
    <div class="debug-manager-detail">
      <div class="debug-mod-entry" title="Team-wide caution during transitions. Higher = more conservative positioning after losing possession."><span class="mod-label">transition caution</span> <span class="mgr-transition mod-value"></span></div>
    </div>
  `;

  header.querySelector(".debug-mgr-head").addEventListener("click", () => {
    header.classList.toggle("expanded");
  });

  return header;
}

function initPanels() {
  panelLeft.innerHTML = "";
  panelRight.innerHTML = "";
  for (const mgr of game.managers) {
    const header = buildManagerHeader(mgr.team);
    mgrHeaderMap.set(mgr.team, header);
    (mgr.team === 0 ? panelLeft : panelRight).appendChild(header);
  }
  for (const p of game.players) {
    const row = buildRow(p);
    rowMap.set(p.id, row);
    (p.team === 0 ? panelLeft : panelRight).appendChild(row);
  }
}

const MOD_LABELS = [
  ["shotRange", "shot range", "How far from goal the player considers shooting. Higher = shoots from further out."],
  ["passThreshold", "pass threshold", "Minimum advantage a pass must offer to be chosen. Lower = passes more freely."],
  ["pressureDistance", "pressure dist", "How far ahead of the carrier the pressure player positions. Higher = more aggressive."],
  ["sweepIdleBlend", "sweep blend", "How far the sweeper drifts from goal when idle. Higher = plays deeper."],
  ["carrierCaution", "carrier caution", "How readily the carrier redirects under pressure. Higher = gives up the ball sooner."],
  ["coverTightness", "cover tightness", "How tightly the cover player marks the receiver vs. tracking the ball. Higher = sticks closer to the mark."],
  ["momentum", "momentum", "Movement urgency and acceleration. Boosted after scoring, drops after conceding."],
];

function renderMods(container, mods) {
  if (!container.hasChildNodes()) {
    for (const [key, label, tip] of MOD_LABELS) {
      const el = document.createElement("div");
      el.className = "debug-mod-entry";
      el.dataset.mod = key;
      el.title = tip;
      el.innerHTML = `<span class="mod-label">${label}</span> <span class="mod-value"></span>`;
      container.appendChild(el);
    }
  }
  for (const [key] of MOD_LABELS) {
    const el = container.querySelector(`[data-mod="${key}"]`);
    const val = mods[key];
    const valEl = el.querySelector(".mod-value");
    valEl.textContent = val.toFixed(2);
    const diff = val - 1;
    if (diff > 0.01) {
      valEl.className = "mod-value mod-above";
    } else if (diff < -0.01) {
      valEl.className = "mod-value mod-below";
    } else {
      valEl.className = "mod-value mod-baseline";
    }
  }
}

function modColor(val, baseline) {
  const diff = val - baseline;
  if (diff > 0.01) return "mod-above";
  if (diff < -0.01) return "mod-below";
  return "mod-baseline";
}

function renderShotBias(container, shotBias) {
  container.innerHTML = `
    <div class="debug-section-label" title="Multiplier on shot openness per goal zone. Higher = prefers that zone.">shot bias</div>
    <div class="debug-bias-row">
      <span class="bias-zone">L <span class="mod-value ${modColor(shotBias.left, 1)}">${shotBias.left.toFixed(2)}</span></span>
      <span class="bias-zone">C <span class="mod-value ${modColor(shotBias.center, 1)}">${shotBias.center.toFixed(2)}</span></span>
      <span class="bias-zone">R <span class="mod-value ${modColor(shotBias.right, 1)}">${shotBias.right.toFixed(2)}</span></span>
    </div>
  `;
}

const ROLES = [
  ["carrier", "Carries the ball toward goal."],
  ["support", "Runs ahead of the carrier to receive passes."],
  ["anchor", "Holds a safe fallback position behind the play."],
  ["pressure", "Chases the ball carrier to force turnovers."],
  ["cover", "Marks the most dangerous passing option."],
  ["sweeper", "Guards the goal area and intercepts through balls."],
  ["chase", "Contests for a loose ball."],
];

function renderRoleAffinity(container, roleAffinity) {
  let html = '<div class="debug-section-label" title="Bias toward being assigned each role. Positive = more likely, negative = less likely.">role affinity</div>';
  for (const [role, tip] of ROLES) {
    const val = roleAffinity[role] || 0;
    const cls = val > 0.01 ? "mod-above" : val < -0.01 ? "mod-below" : "mod-baseline";
    const sign = val > 0 ? "+" : "";
    html += `<div class="debug-mod-entry" title="${tip}"><span class="mod-label">${role}</span> <span class="mod-value ${cls}">${sign}${val.toFixed(2)}</span></div>`;
  }
  container.innerHTML = html;
}

function renderPairAffinity(container, player, allPlayers, pairAff) {
  const mates = allPlayers.filter((m) => m.team === player.team && m.id !== player.id);
  let html = '<div class="debug-section-label" title="Pass preference toward each teammate. Higher = more likely to pass to them.">pass affinity</div>';
  for (const m of mates) {
    const val = pairAff[player.id + "," + m.id] || 1;
    const cls = modColor(val, 1);
    html += `<div class="debug-mod-entry"><span class="mod-label">→ #${m.id}</span> <span class="mod-value ${cls}">${val.toFixed(2)}</span></div>`;
  }
  container.innerHTML = html;
}

function countActiveExperience(player) {
  let count = 0;
  for (const key in player.experience) {
    if (player.experience[key].n >= 3) count++;
  }
  return count;
}

function updatePanels() {
  const visible = game.debugMode;
  panelLeft.hidden = !visible;
  panelRight.hidden = !visible;
  if (!visible) return;

  for (const mgr of game.managers) {
    const header = mgrHeaderMap.get(mgr.team);
    if (!header) continue;
    header.querySelector(".debug-strategy").textContent = mgr.strategy.replace("_", " ");
    const s = mgr.stats;
    const posPct = s.totalFrames > 0 ? Math.round(100 * s.possessionFrames / s.totalFrames) : 0;
    const totalG = s.goalsLeft + s.goalsCenter + s.goalsRight;
    const totalC = s.concededLeft + s.concededCenter + s.concededRight;
    header.querySelector(".mgr-goals").textContent = totalG;
    header.querySelector(".mgr-conceded").textContent = totalC;
    header.querySelector(".mgr-possession").textContent = posPct + "%";
    const tcEl = header.querySelector(".mgr-transition");
    const tc = mgr.transitionCaution;
    const tcDiff = tc - 1;
    tcEl.textContent = tc.toFixed(2);
    tcEl.className = "mgr-transition mod-value " + (tcDiff > 0.01 ? "mod-above" : tcDiff < -0.01 ? "mod-below" : "mod-baseline");
    const badge = header.querySelector(".mgr-reaction-badge");
    const r = mgr.reaction;
    if (r && r.timer > 0 && r.reason) {
      badge.textContent = r.reason;
      badge.className = "mgr-reaction-badge reaction-" + r.type;
    } else {
      badge.textContent = "neutral";
      badge.className = "mgr-reaction-badge reaction-neutral";
    }
  }

  for (const p of game.players) {
    const row = rowMap.get(p.id);
    if (!row) continue;
    let driftSum = 0;
    for (const [key] of MOD_LABELS) driftSum += p.mods[key] - 1;
    const sb = p.mods.shotBias;
    driftSum += (sb.left - 1) + (sb.center - 1) + (sb.right - 1);

    const arrowEl = row.querySelector(".debug-drift-arrow");
    if (driftSum > 0.02) {
      arrowEl.textContent = "▲";
      arrowEl.className = "debug-drift-arrow drift-up";
    } else if (driftSum < -0.02) {
      arrowEl.textContent = "▼";
      arrowEl.className = "debug-drift-arrow drift-down";
    } else {
      arrowEl.textContent = "■";
      arrowEl.className = "debug-drift-arrow drift-neutral";
    }

    const activeExp = countActiveExperience(p);
    const expEl = row.querySelector(".debug-exp");
    expEl.textContent = activeExp > 0 ? `(Exp: ${activeExp})` : "";
    expEl.title = "Learned behaviors influencing decisions.";

    const ps = game.playerStats[p.id];
    row.querySelector(".debug-goals").textContent = `Goals: ${ps.goals}`;
    row.querySelector(".debug-assists").textContent = `Assists: ${ps.assists}`;
    row.querySelector(".debug-tackles").textContent = `Touches: ${ps.tackles}`;

    row.querySelector(".debug-role").textContent = p.role || "—";

    const intentEl = row.querySelector(".debug-intent");
    if (p.botIntent) {
      intentEl.textContent = p.botIntent.type;
      intentEl.className = "debug-intent " + (p.botIntent.type === "shoot" ? "intent-shoot" : "intent-pass");
    } else {
      intentEl.textContent = "";
      intentEl.className = "debug-intent";
    }

    if (row.classList.contains("expanded")) {
      renderMods(row.querySelector(".debug-mods"), p.mods);
      renderShotBias(row.querySelector(".debug-shot-bias"), p.mods.shotBias);
      renderRoleAffinity(row.querySelector(".debug-role-affinity"), p.mods.roleAffinity);
      renderPairAffinity(row.querySelector(".debug-pair-affinity"), p, game.players, game.pairAffinity);
    }
  }
}

initPanels();
setInterval(updatePanels, 100);

// ── HUD (score, MVP, goal) ──────────────────────────────────────────

let isPiP = false;

const hudEl = document.querySelector("#hud");
const hudBlue = document.querySelector("#hud-blue");
const hudRed = document.querySelector("#hud-red");
const hudMvp = document.querySelector("#hud-mvp");
const hudGoal = document.querySelector("#hud-goal");

let prevGoalVisible = false;

function updateHUD() {
  const [blue, red] = game.scores;
  hudBlue.textContent = blue;
  hudRed.textContent = red;

  const mvp = game.mvpId;
  if (mvp >= 0) {
    const p = game.players[mvp];
    hudMvp.textContent = `MVP #${mvp}`;
    hudMvp.style.color = p.team === 0 ? "#9dc4ff" : "#ffb3b3";
  } else {
    hudMvp.textContent = "";
  }

  const c = game.celebrating;
  const goalVisible = game.pauseTimer > 0 && c != null;
  if (goalVisible) {
    hudGoal.hidden = false;
    hudGoal.style.color = c.team === 0 ? "#4b8dff" : "#ff6b6b";
    hudGoal.textContent = c.scorerId >= 0 ? `Goal! #${c.scorerId}` : "Goal!";
    if (!prevGoalVisible) {
      hudGoal.style.animation = "none";
      hudGoal.offsetHeight; // reflow to restart animation
      hudGoal.style.animation = "";
    }
  } else {
    hudGoal.hidden = true;
  }
  prevGoalVisible = goalVisible;

  hudEl.hidden = isPiP;
  hudGoal.hidden = hudGoal.hidden || isPiP;
}

setInterval(updateHUD, 100);

// ── Picture-in-Picture ──────────────────────────────────────────────

/** @type {HTMLVideoElement | null} */
let pipVideo = null;
/** @type {MediaStream | null} */
let pipStream = null;

function stopPipStream() {
  if (pipStream) {
    for (const track of pipStream.getTracks()) {
      track.stop();
    }
    pipStream = null;
  }
}

async function watchInPictureInPicture() {
  if (typeof canvas.captureStream !== "function") {
    window.alert("This browser does not support canvas.captureStream. Try Chromium-based desktop browsers.");
    return;
  }
  if (!document.pictureInPictureEnabled) {
    window.alert("Picture-in-picture is disabled or unsupported here.");
    return;
  }

  if (document.pictureInPictureElement) {
    await document.exitPictureInPicture();
  }
  stopPipStream();

  if (!pipVideo) {
    pipVideo = document.createElement("video");
    pipVideo.muted = true;
    pipVideo.playsInline = true;
    pipVideo.setAttribute("playsinline", "");
    pipVideo.addEventListener("leavepictureinpicture", () => {
      stopPipStream();
      pipVideo.srcObject = null;
      isPiP = false;
      game.pipMode = false;
    });
  }

  pipStream = canvas.captureStream(30);
  pipVideo.srcObject = pipStream;
  await pipVideo.play();
  await pipVideo.requestPictureInPicture();
  isPiP = true;
  game.pipMode = true;
}

if (pipButton instanceof HTMLButtonElement) {
  pipButton.addEventListener("click", () => {
    watchInPictureInPicture().catch((err) => {
      console.error(err);
      const message = err instanceof Error ? err.message : String(err);
      window.alert(message || "Could not start picture-in-picture.");
    });
  });
}

window.addEventListener("beforeunload", () => {
  if (document.pictureInPictureElement === pipVideo) {
    document.exitPictureInPicture().catch(() => {});
  }
  stopPipStream();
  if (pipVideo) {
    pipVideo.srcObject = null;
  }
  game.dispose();
});
