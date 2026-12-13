(() => {
  const cfg = window.HEARTBEAT_CONFIG || {};
  const T = cfg.TICKER || "$DRBAGS";
  const SITE = cfg.SITE_URL || location.href.replace(/floor\.html.*$/, "");
  const MINT = cfg.MINT || "";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---- storage --------------------------------------------------------------
  const todayKey = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const daily = (k, d) => load(`${k}:${todayKey()}`, d);
  const saveDaily = (k, v) => save(`${k}:${todayKey()}`, v);

  $("tk").textContent = T;
  $("holo-tk").textContent = T;

  // ---- countdown ------------------------------------------------------------
  function daysToXmas() {
    const now = new Date();
    let x = new Date(now.getFullYear(), 11, 25);
    if (now > new Date(now.getFullYear(), 11, 25, 23, 59)) x = new Date(now.getFullYear() + 1, 11, 25);
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((x - start) / 86400000);
  }
  const DAYS = daysToXmas();
  $("days").textContent = DAYS === 0 ? "🎄" : DAYS;

  // ---- log ------------------------------------------------------------------
  let logItems = load("floor:log", []);
  function log(msg) {
    logItems.unshift({ t: Date.now(), msg });
    logItems = logItems.slice(0, 60);
    save("floor:log", logItems);
    renderLog();
  }
  function renderLog() {
    $("log").innerHTML = logItems.map((l) =>
      `<li><time>${new Date(l.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>${esc(l.msg)}</li>`).join("")
      || `<li class="muted">Nothing yet. Draft something!</li>`;
  }
  renderLog();

  // ---- the crew ---------------------------------------------------------------
  // Positions are % of the floor; an agent's (x,y) is where its feet are.
  const CREW = [
    { id: "pulse",  name: "PULSE",  role: "AI lead",   body: "#d7263d", lead: true, home: [50, 70], gear: "heart" },
    { id: "quill",  name: "QUILL",  role: "writer",    body: "#2f6fdf", home: [18, 44], gear: "pencil" },
    { id: "scout",  name: "SCOUT",  role: "scout",     body: "#1f9d55", home: [82, 44], gear: "scope" },
    { id: "ticker", name: "TICKER", role: "analyst",   body: "#8a4fd8", home: [18, 96], gear: "chart" },
    { id: "elf",    name: "JINGLE", role: "scheduler", body: "#e07b16", home: [82, 96], gear: "bell" },
  ];

  function botSVG(a) {
    const gear = {
      heart: `<path d="M50 70c-9-7-15-12-15-19a7 7 0 0 1 15-3 7 7 0 0 1 15 3c0 7-6 12-15 19z" fill="#ff4d5e" stroke="#fff" stroke-width="2"/>
              <path d="M30 58c-6 10 0 22 10 22M70 58c6 10 0 22-10 22" fill="none" stroke="#e9eef5" stroke-width="3"/><circle cx="50" cy="84" r="4" fill="#f5c542"/>`,
      pencil: `<g transform="rotate(35 78 62)"><rect x="74" y="40" width="8" height="34" rx="2" fill="#f5c542"/><path d="M74 74l4 9 4-9z" fill="#333"/></g>`,
      scope: `<rect x="66" y="42" width="24" height="10" rx="4" fill="#333" transform="rotate(-20 78 47)"/><circle cx="90" cy="41" r="5" fill="#7fd3ff"/>`,
      chart: `<rect x="62" y="48" width="30" height="22" rx="3" fill="#0b1222" stroke="#e9eef5" stroke-width="2"/><path d="M65 64l6-6 5 4 6-9 6 5" fill="none" stroke="#2bff88" stroke-width="2.5"/>`,
      bell: `<path d="M78 50c-7 0-9 6-9 12v5h18v-5c0-6-2-12-9-12z" fill="#f5c542"/><circle cx="78" cy="69" r="3" fill="#c98d14"/>`,
    }[a.gear];
    return `<svg viewBox="0 0 100 110" aria-hidden="true">
      <ellipse cx="50" cy="106" rx="26" ry="4" fill="rgba(0,0,0,.35)"/>
      <rect x="34" y="92" width="10" height="14" rx="4" fill="#2a2f45"/><rect x="56" y="92" width="10" height="14" rx="4" fill="#2a2f45"/>
      <rect x="24" y="44" width="52" height="52" rx="16" fill="${a.body}" stroke="#0b1222" stroke-width="3"/>
      <rect x="28" y="12" width="44" height="36" rx="14" fill="#e9eef5" stroke="#0b1222" stroke-width="3"/>
      <rect x="33" y="20" width="34" height="20" rx="8" fill="#0b1222"/>
      <circle cx="43" cy="30" r="4" fill="#2bff88"><animate attributeName="r" values="4;4;1;4" dur="4s" repeatCount="indefinite"/></circle>
      <circle cx="57" cy="30" r="4" fill="#2bff88"><animate attributeName="r" values="4;4;1;4" dur="4s" repeatCount="indefinite"/></circle>
      <path d="M26 16c6-16 34-18 46-4l10 2-6 6H28z" fill="#d7263d" stroke="#0b1222" stroke-width="2"/>
      <rect x="24" y="12" width="52" height="8" rx="4" fill="#fff"/><circle cx="84" cy="16" r="6" fill="#fff"/>
      ${gear}
    </svg>`;
  }

  const floor = $("floor");
  const agents = {};
  for (const a of CREW) {
    const el = document.createElement("div");
    el.className = `agent${a.lead ? " lead" : ""}`;
    el.innerHTML = `<div class="bubble"></div>${botSVG(a)}<span class="tag">${a.name}</span>`;
    el.title = `${a.name}: ${a.role}`;
    floor.append(el);
    agents[a.id] = { ...a, el, pos: [...a.home], busyUntil: 0 };
    place(a.id, a.home);
  }
  function place(id, [x, y]) {
    const a = agents[id];
    a.pos = [x, y];
    a.el.style.left = `${x}%`;
    a.el.style.top = `${y}%`;
  }
  function walk(id, to) {
    return new Promise((res) => {
      const a = agents[id];
      a.el.classList.add("walking");
      place(id, to);
      setTimeout(() => { a.el.classList.remove("walking"); res(); }, 1850);
    });
  }
  const bubbleTimers = {};
  function say(id, text, ms = 4200) {
    const a = agents[id];
    a.el.querySelector(".bubble").textContent = text;
    a.el.classList.add("talk");
    clearTimeout(bubbleTimers[id]);
    bubbleTimers[id] = setTimeout(() => a.el.classList.remove("talk"), ms);
  }
  function busy(id, ms) {
    const a = agents[id];
    a.busyUntil = Date.now() + ms;
    a.el.classList.add("busy");
    setTimeout(() => a.el.classList.remove("busy"), ms);
  }
  async function huddle(id, line, reply) {
    const a = agents[id];
    a.busyUntil = Date.now() + 9000;
    await walk(id, [50 + (a.home[0] < 50 ? -14 : 14), 58]);
    say(id, line, 3500);
    setTimeout(() => reply && say("pulse", reply, 3500), 1600);
    setTimeout(() => walk(id, a.home), 4600);
  }

  // ---- templates (Quill's joke book) -------------------------------------------
  const caLine = () => (MINT ? `\nCA: ${MINT}` : "");
  const POSTS = [
    () => `The doctor is in 🩺 Free bag checkups all December. ${T}`,
    () => `Pulse check on your bags:\n💚 strong\n💛 weak\n💀 flatline\nReply with yours. The doctor is making house calls.`,
    () => `Every trade is a heartbeat. Watch it beat live 🫀 ${SITE}`,
    () => `Prescription for red candles: two candy canes, one eggnog, and a long hold until Christmas 🎅`,
    () => `Ho ho hold. ${T}${caLine()}`,
    () => `Bag checkup results: overweight on hopium, underweight on Christmas spirit.\nTreatment: ${T}`,
    () => `Santa's sack has a heartbeat now 🩺 ${SITE}`,
    () => `Not a real doctor. Just really good at checking bags.`,
    () => `Flatline? Not on my watch. Paddles charged ⚡ CLEAR. ${T}`,
    () => `Take two ${T} and call me in the morning 🩺${caLine()}`,
    () => `${DAYS} days to Christmas. The doctor's still doing house calls.`,
    () => `Your portfolio called. It wants a second opinion. Dr. Bags will see you now.`,
    () => `The only doctor who looks at your bags and doesn't judge. Merry Christmas 🎅`,
    () => `Holiday bags got you down? Doctor's orders: memes, eggnog, and stop refreshing the chart every 4 minutes.`,
    () => `Some people check their bags once a day. ${T} checks them every second 🫀 ${SITE}`,
    () => `Elves make toys. The doctor makes house calls. You hold the bag. Christmas teamwork.`,
    () => `Name a worse diagnosis than "chronic paper hands." I'll wait.`,
    () => `Dear Santa, this year I want green candles and a doctor who understands me.\n— every holder`,
    () => `When the chart goes quiet, the doctor reaches for the paddles. ⚡ ${T}`,
    () => `New patient intake is open 🩺 Symptoms: holding bags, checking charts at 3am, believing in Christmas.${caLine()}`,
    () => `The stethoscope is cold but the bags are warm. ${T}`,
    () => `Making a list. Checking it twice. Checking your bags every second. 🎅🩺`,
    () => `Doctor's note: excused from selling until after Christmas.`,
    () => `Vitals:\nHeart rate: festive\nBlood pressure: candy cane\nBags: checked ✅\n${T}`,
  ];
  const REPLIES = {
    loss: [
      "Diagnosis: seasonal bag fatigue. Prescription: hot cocoa and no chart checks till Christmas 🩺",
      "Code red 🚨 somebody get this chart a defibrillator",
      "The doctor has seen worse. You'll pull through.",
      "Flatlined bags qualify for a free Christmas checkup. No appointment needed.",
      "Sending this chart to the ICU with a candy cane and a hug",
    ],
    holding: [
      "Ran a full checkup on mine. Heartbeat detected 💚",
      `Holding ${T}. The doctor says the pulse is festive.`,
      "My bags just got a clean bill of health from a doctor in a Santa hat. Seems legit.",
      "Bags checked. Twice. It's that time of year 🎅",
    ],
    pump: [
      "Pulse is strong on this one. Doctor approves 🩺",
      "Now that's a healthy heartbeat 💚",
      "Charts this green should be illegal before Christmas",
      "Vitals looking festive",
    ],
    xmas: [
      "Santa's checking bags twice this year 🎅🩺",
      "Making a list, checking it twice, checking your bags every second",
      "All I want for Christmas is a heartbeat on my chart",
    ],
    general: [
      "The doctor is in 🩺",
      "Every chart needs a checkup now and then",
      "Bag check complete. Still holding. Still festive.",
      `Doctor's orders: more memes, less panic. ${T}`,
      "Prescribing one (1) Christmas miracle",
      "Stethoscope says: this one's got a pulse",
    ],
  };
  const KEYWORDS = {
    loss: /rekt|loss|lost|down|dump|red|rug|pain|ngmi|cooked|bleed/i,
    holding: /hold|bag|portfolio|what are you|bought|aping|ape/i,
    pump: /pump|green|up only|ath|moon|send|running|ripping/i,
    xmas: /christmas|xmas|santa|holiday|gift|present|december/i,
  };

  let used = new Set(load("floor:used", []));
  function pickUnused(list, n) {
    const fresh = list.filter((s) => !used.has(s));
    const pool = (fresh.length >= n ? fresh : list).slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, n);
  }
  function templateDrafts(kind, context, n) {
    if (kind === "post") return pickUnused(POSTS.map((f) => f()), n);
    const groups = Object.keys(KEYWORDS).filter((k) => KEYWORDS[k].test(context));
    const list = [...groups.flatMap((g) => REPLIES[g]), ...REPLIES.general];
    return pickUnused([...new Set(list)], n);
  }

  // ---- drafts desk -------------------------------------------------------------
  let kind = "post";
  let drafts = [];
  const floorKey = () => localStorage.getItem("floor:key") || "";
  const aiOn = () => Boolean(cfg.API_URL && floorKey());

  function renderMode() {
    $("draft-mode").textContent = aiOn()
      ? "Quill is writing with Claude through your Worker."
      : "Quill is using the built-in joke book. Add the Worker URL to config.js and a floor key in Settings to switch on AI drafts.";
  }
  renderMode();

  document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b));
    kind = b.dataset.kind;
    $("context").placeholder = kind === "reply"
      ? "Paste the post you're replying to (helps Quill match the vibe)"
      : "Give an angle for today (optional)";
  }));

  async function generate() {
    const ctx = $("context").value.trim();
    const btn = $("gen");
    btn.disabled = true; btn.textContent = "Drafting…";
    busy("quill", 6000);
    say("quill", kind === "reply" ? "Reading the room… writing replies ✍️" : "Cooking up fresh posts ✍️", 5000);
    try {
      if (aiOn()) {
        const res = await fetch(`${cfg.API_URL.replace(/\/$/, "")}/api/draft`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-floor-key": floorKey() },
          body: JSON.stringify({ kind, context: ctx, count: 5 }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        drafts = data.drafts;
      } else {
        drafts = templateDrafts(kind, ctx, 5);
      }
      renderDrafts();
      log(`Quill drafted ${drafts.length} ${kind === "reply" ? "replies" : "posts"}${aiOn() ? " with Claude" : ""}.`);
      huddle("quill", `Got ${drafts.length} drafts. First one: "${drafts[0]?.slice(0, 70)}…"`, "Ship the best one. Never the same text twice.");
    } catch (err) {
      say("quill", `Couldn't draft: ${err.message}`, 6000);
      log(`Draft failed: ${err.message}`);
    } finally {
      btn.disabled = false; btn.textContent = "Draft 5";
    }
  }
  $("gen").addEventListener("click", generate);

  function markUsed(text) {
    used.add(text);
    save("floor:used", [...used].slice(-400));
  }
  function renderDrafts() {
    $("drafts").innerHTML = "";
    drafts.forEach((text) => {
      const li = document.createElement("li");
      if (used.has(text)) li.classList.add("used");
      const p = document.createElement("p");
      p.textContent = text;
      const acts = document.createElement("div");
      acts.className = "acts";
      if (kind === "post") {
        const post = Object.assign(document.createElement("a"), {
          className: "btn small", target: "_blank", rel: "noopener", textContent: "Post on X",
          href: `https://x.com/intent/post?text=${encodeURIComponent(text)}`,
        });
        post.addEventListener("click", () => { markUsed(text); li.classList.add("used"); log(`Opened X to post: "${text.slice(0, 60)}…"`); say("pulse", "Posted? Pin it if it's a banger 📌"); });
        acts.append(post);
      }
      const copy = Object.assign(document.createElement("button"), { className: "btn ghost small", textContent: "Copy" });
      copy.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(text); copy.textContent = "Copied"; markUsed(text); li.classList.add("used"); log(`Copied ${kind}: "${text.slice(0, 60)}…"`); }
        catch { copy.textContent = "Copy failed"; }
        setTimeout(() => (copy.textContent = "Copy"), 1400);
      });
      acts.append(copy, Object.assign(document.createElement("span"), { className: "len", textContent: `${text.length}/280` }));
      li.append(p, acts);
      $("drafts").append(li);
    });
  }

  // ---- scout ------------------------------------------------------------------
  const SEARCHES = [
    ["pump.fun", "pump.fun"], ["$BEAT", "$BEAT"], ["solana memecoin", "solana memecoin"],
    ["\"what are you holding\"", "what are you holding"], ["\"my bags\"", "my bags"],
    ["memecoin christmas", "memecoin christmas"], ["\"new launch\" solana", "new launches"],
    ["\"chart check\"", "chart check"], [T, `${T} mentions`],
  ];
  $("searches").innerHTML = "";
  for (const [q, label] of SEARCHES) {
    const a = Object.assign(document.createElement("a"), {
      href: `https://x.com/search?q=${encodeURIComponent(q)}&f=live`, target: "_blank", rel: "noopener", textContent: `🔎 ${label}`,
    });
    a.addEventListener("click", () => {
      log(`Scout opened live search: ${label}`);
      huddle("scout", `Fresh posts on "${label}". Reply in the first minutes!`, "Funny first, ticker second.");
    });
    $("searches").append(a);
  }
  const GOAL = 40;
  $("replies-goal").textContent = GOAL;
  function renderQuota() {
    const n = daily("floor:replies", 0);
    $("replies-n").textContent = n;
    $("replies-bar").style.width = `${Math.min(100, (n / GOAL) * 100)}%`;
  }
  function bumpReplies(d) {
    const n = Math.max(0, daily("floor:replies", 0) + d);
    saveDaily("floor:replies", n);
    renderQuota();
    if (d > 0) {
      busy("pulse", 1200);
      if (n === GOAL) { say("pulse", "40 replies! Daily goal smashed 🎉", 5000); log("Hit the daily reply goal 🎉"); }
      else if (n % 10 === 0) { say("pulse", `${n} replies in. Keep going 💪`); log(`${n} replies today.`); }
    }
  }
  $("reply-plus").addEventListener("click", () => bumpReplies(1));
  $("reply-minus").addEventListener("click", () => bumpReplies(-1));
  renderQuota();

  // ---- analyst ------------------------------------------------------------------
  let stats = null;
  function renderAnalyst(state) {
    const el = $("analyst");
    if (state.kind === "waiting") {
      el.innerHTML = `<div class="stat"><b>–</b>trades / hour</div><div class="stat"><b>–</b>last trade</div>
        <p class="note">Waiting for a clean ${esc(T)} contract address in <code>config.js</code> (MINT). Once it's set, Ticker watches every trade here.</p>`;
    } else if (state.kind === "error") {
      el.innerHTML = `<p class="note" style="color:#ff4d5e">Couldn't read the chain: ${esc(state.msg)}. Retrying…</p>`;
    } else {
      const ago = state.last == null ? "none yet" : state.last < 60 ? `${state.last}s ago` : state.last < 3600 ? `${Math.floor(state.last / 60)}m ago` : `${Math.floor(state.last / 3600)}h ago`;
      el.innerHTML = `<div class="stat"><b>${state.hour}</b>trades / last hour${state.capped ? "+" : ""}</div><div class="stat"><b>${ago}</b>last trade</div>
        <p class="note">Every successful transaction touching the coin counts. <a href="https://solscan.io/token/${esc(MINT)}" target="_blank" rel="noopener">Solscan ↗</a></p>`;
    }
  }
  async function analyse() {
    if (!MINT && !cfg.API_URL) { renderAnalyst({ kind: "waiting" }); stats = null; return; }
    try {
      const now = Math.floor(Date.now() / 1000);
      let sigs;
      if (cfg.API_URL) {
        const r = await fetch(`${cfg.API_URL.replace(/\/$/, "")}/api/pulse`, { cache: "no-store" });
        const d = await r.json();
        if (!r.ok || d.status === "error") throw new Error(d.error || `HTTP ${r.status}`);
        if (d.status === "unconfigured") { renderAnalyst({ kind: "waiting" }); return; }
        sigs = d.recent.map((x) => ({ blockTime: x.t }));
      } else {
        const r = await fetch(cfg.RPC_URL || "https://api.mainnet-beta.solana.com", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [MINT, { limit: 100 }] }),
        });
        const d = await r.json();
        if (d.error) throw new Error(d.error.message);
        sigs = d.result.filter((s) => !s.err && s.blockTime);
      }
      const hour = sigs.filter((s) => now - s.blockTime <= 3600).length;
      stats = { kind: "ok", hour, capped: hour >= sigs.length && sigs.length >= 25, last: sigs[0] ? now - sigs[0].blockTime : null };
      renderAnalyst(stats);
    } catch (err) {
      stats = null;
      renderAnalyst({ kind: "error", msg: err.message });
    }
  }
  analyse();
  setInterval(analyse, 20000);

  // ---- calendar -------------------------------------------------------------------
  const YEAR = new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();
  const PLAN = [
    [13, "The doctor is in", `The doctor is in 🩺 ${T} is making house calls every day until Christmas. First patient: your bags.${caLine()}`],
    [14, "Free bag checkups", "Free bag checkup day 🩺 Reply with your worst bag and get a diagnosis. No appointment needed."],
    [15, "Show the heartbeat", `Every trade is a heartbeat. Here's the live EKG 🫀 ${SITE}`],
    [16, "Prescription day", "Today's prescription: 1 eggnog, 2 candy canes, 0 panic sells. Refills until Christmas 🎅"],
    [17, "Second opinion", "Your portfolio asked for a second opinion. The second opinion is: more Christmas spirit."],
    [18, "Defibrillator day", `When the chart goes quiet, the doctor charges the paddles ⚡ CLEAR. ${T}`],
    [19, "Hiring elves", "Now hiring: elf interns for the bag clinic. Pay: vibes. Benefits: candy canes. Apply in the replies 🎄"],
    [20, "Bag X-ray", "Ran your bags through the X-ray 🩻 Results: 70% hopium, 30% eggnog. Totally normal for December."],
    [21, "Longest night", "Longest night of the year 🌙 The pulse is still beating. The doctor's on night shift."],
    [22, "Wishlist", "Dear Santa: green candles, a working heartbeat, and a doctor who gets me. Drop yours below 🎁"],
    [23, "Checking it twice", "Making a list. Checking it twice. Checking your bags every second 🎅🩺"],
    [24, "Christmas Eve rounds", `Christmas Eve rounds. The doctor is visiting every holder tonight 🎅🩺 ${SITE}`],
    [25, "Merry Christmas", `Merry Christmas from the bag clinic 🎄 Thanks for every heartbeat. ${T}`],
  ];
  let calDone = load("floor:calendar", {});
  function renderCalendar() {
    const today = new Date();
    $("calendar").innerHTML = "";
    for (const [day, title, text] of PLAN) {
      const date = new Date(YEAR, 11, day);
      const key = date.toLocaleDateString("en-CA");
      const isToday = key === todayKey();
      const past = date < new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const li = document.createElement("li");
      if (isToday) li.classList.add("today");
      if (calDone[key]) li.classList.add("done");
      li.innerHTML = `<div class="d">Dec ${day}</div><div class="t"><b>${esc(title)}${isToday ? " · TODAY" : past && !calDone[key] ? " · missed" : ""}</b><span>${esc(text)}</span></div>`;
      const acts = document.createElement("div");
      acts.className = "a";
      acts.append(Object.assign(document.createElement("a"), {
        className: "btn small", target: "_blank", rel: "noopener", textContent: "Post", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}`,
      }));
      const done = Object.assign(document.createElement("button"), { className: "btn ghost small", textContent: calDone[key] ? "Undo" : "Done" });
      done.addEventListener("click", () => {
        calDone[key] = !calDone[key];
        save("floor:calendar", calDone);
        if (calDone[key]) { log(`House call posted: ${title}`); say("elf", `"${title}" is out! 🔔 See you tomorrow.`, 5000); busy("elf", 2500); }
        renderCalendar();
      });
      acts.append(done);
      li.append(acts);
      $("calendar").append(li);
    }
  }
  renderCalendar();
  const todaysPlan = () => PLAN.find(([d]) => new Date(YEAR, 11, d).toLocaleDateString("en-CA") === todayKey());

  // ---- checklist ------------------------------------------------------------------
  const CHECKS = [
    "Profile: avatar, banner, bio with ticker + site (+ CA once clean)",
    "Pinned post is current",
    "Today's house-call post is out",
    "40 replies sent",
    "Posted in at least one X Community",
    "Posted in the coin's pump.fun thread",
    "Shared the live heartbeat page once",
    "Checked creator fee panel (claim in batches)",
  ];
  function renderChecklist() {
    const state = daily("floor:checks", {});
    $("checklist").innerHTML = "";
    CHECKS.forEach((c, i) => {
      const li = document.createElement("li");
      const label = document.createElement("label");
      const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: Boolean(state[i]) });
      box.addEventListener("change", () => {
        const s = daily("floor:checks", {});
        s[i] = box.checked;
        saveDaily("floor:checks", s);
        if (box.checked) { log(`Checked off: ${c}`); say("pulse", "Nice. Next item 👉", 2500); }
      });
      label.append(box, document.createTextNode(c));
      li.append(label);
      $("checklist").append(li);
    });
  }
  renderChecklist();

  // ---- settings --------------------------------------------------------------------
  $("floor-key").value = floorKey();
  $("save-key").addEventListener("click", () => {
    const v = $("floor-key").value.trim();
    if (v) localStorage.setItem("floor:key", v); else localStorage.removeItem("floor:key");
    renderMode();
    log(v ? "Floor key saved in this browser." : "Floor key removed.");
  });

  // ---- ambient behavior, driven by real state ---------------------------------------
  function directive() {
    const n = daily("floor:replies", 0);
    const plan = todaysPlan();
    const planKey = todayKey();
    if (plan && !calDone[planKey]) return `Today's house call "${plan[1]}" isn't out yet. Jingle has it ready.`;
    if (n < GOAL) return `${GOAL - n} replies to go today. Scout has fresh targets.`;
    const checks = daily("floor:checks", {});
    const left = CHECKS.length - Object.values(checks).filter(Boolean).length;
    if (left) return `${left} checklist item${left > 1 ? "s" : ""} left today.`;
    return "Everything's done today. Go touch grass 🎄";
  }
  const lines = {
    pulse: () => directive(),
    quill: () => {
      const d = drafts.find((x) => !used.has(x));
      return d ? `Unposted draft: "${d.slice(0, 80)}${d.length > 80 ? "…" : ""}"` : "Desk's empty. Hit “Draft 5” and I'll write.";
    },
    scout: () => `Watching live: "${SEARCHES[Math.floor(Math.random() * SEARCHES.length)][1]}"`,
    ticker: () => !stats ? (MINT || cfg.API_URL ? "Reading the chain…" : "No clean CA yet. I'm on standby.")
      : stats.last == null ? "No trades yet. Flatline. Time for replies." : `${stats.hour} trades in the last hour. Last one ${stats.last < 60 ? stats.last + "s" : Math.floor(stats.last / 60) + "m"} ago.`,
    elf: () => {
      const p = todaysPlan();
      if (!p) return DAYS > 13 ? "Calendar starts Dec 13 🔔" : "Christmas is done. Ho ho hold 🎄";
      return calDone[todayKey()] ? `Today's "${p[1]}" is posted ✅` : `Today: "${p[1]}". Hit Post when ready 🔔`;
    },
  };
  let turn = 0;
  setInterval(() => {
    const ids = Object.keys(agents);
    const id = ids[turn++ % ids.length];
    const a = agents[id];
    if (Date.now() < a.busyUntil) return;
    // small wander around home so the floor feels alive
    const [hx, hy] = a.home;
    if (id !== "pulse" && Math.random() < 0.35) walk(id, [hx + (Math.random() * 10 - 5), hy + (Math.random() * 4 - 2)]);
    else if (id === "pulse" && Math.random() < 0.5) walk(id, [30 + Math.random() * 40, 64 + Math.random() * 10]);
    setTimeout(() => say(id, lines[id](), 4200), 600);
  }, 2600);

  setTimeout(() => say("pulse", `Morning, boss. ${directive()}`, 6000), 800);
})();
