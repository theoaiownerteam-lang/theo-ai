const $ = id => document.getElementById(id);
const input = $("message");
const button = $("sendButton");
const thread = $("thread");
const sidebar = document.querySelector(".sidebar");

const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
};

let history = [];
let mode = "overview";
let pending = null;
let currentUser = null;
let registerMode = false;

const authScreen = $("authScreen");
const appShell = $("appShell");
function showAuth() {
  authScreen.hidden = false; appShell.hidden = true;
  $("authTitle").textContent = registerMode ? "Create your account" : "Sign in to THEO";
  $("authDescription").textContent = registerMode ? "Create a secure account to start using THEO." : "Your account keeps your workspace protected.";
  $("authSubmit").textContent = registerMode ? "Create account" : "Sign in";
  $("authSwitch").textContent = registerMode ? "Already have an account? Sign in" : "Create an account";
  $("authPassword").autocomplete = registerMode ? "new-password" : "current-password";
}
async function initializeApp() {
  const response = await fetch("/api/auth/me");
  if (!response.ok) { showAuth(); return; }
  const data = await response.json();
  currentUser = data.user;
  history = load(`theo-history-${currentUser.id}`, []);
  if (!Array.isArray(history)) history = [];
  render();
  authScreen.hidden = true; appShell.hidden = false;
  $("accountEmail").textContent = `${currentUser.email} · ${currentUser.role}`;
  $("adminPanel").hidden = currentUser.role !== "admin";
  await checkHealth();
  if (currentUser.role === "admin") loadAdminUsers();
}
$("authSwitch").onclick = () => { registerMode = !registerMode; $("authError").textContent = ""; showAuth(); };
$("authForm").onsubmit = async event => {
  event.preventDefault();
  const submit = $("authSubmit"); submit.disabled = true; $("authError").textContent = "";
  try {
    const response = await fetch(registerMode ? "/api/auth/register" : "/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: $("authEmail").value, password: $("authPassword").value })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Authentication failed.");
    $("authPassword").value = ""; await initializeApp();
  } catch (error) { $("authError").textContent = error.message; }
  finally { submit.disabled = false; }
};
$("logoutButton").onclick = async () => {
  await fetch("/api/auth/logout", { method: "POST" });
  currentUser = null; history = []; render(); showAuth();
};
async function loadAdminUsers() {
  try {
    const response = await fetch("/api/admin/users");
    if (!response.ok) return;
    const { users } = await response.json();
    const host = $("adminUsers"); host.replaceChildren();
    users.forEach(user => {
      const row = document.createElement("div"); row.className = "admin-user";
      const label = document.createElement("span"); label.textContent = `${user.email} · ${user.role}${user.disabled ? " · disabled" : ""}`;
      row.append(label);
      if (user.role !== "admin") {
        const action = document.createElement("button"); action.type = "button"; action.className = "ghost";
        action.textContent = user.disabled ? "Enable" : "Disable";
        action.onclick = async () => {
          const result = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disabled: !user.disabled }) });
          if (result.ok) loadAdminUsers();
        };
        row.append(action);
      }
      host.append(row);
    });
  } catch {}
}

function addTurn(role, text) {
  const turn = document.createElement("div");
  turn.className = `turn ${role}`;

  const title = document.createElement("div");
  title.className = "response-title";
  title.textContent = role === "user" ? "YOU" : "THEO RESPONSE";

  const body = document.createElement("div");
  body.className = "response";
  body.textContent = text; // textContent: replies can never run as HTML

  turn.append(title, body);

  if (role === "assistant" && navigator.clipboard) {
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "ghost";
    copy.textContent = "Copy";
    copy.onclick = async () => {
      await navigator.clipboard.writeText(body.textContent);
      copy.textContent = "Copied";
    };
    turn.append(copy);
  }

  thread.append(turn);
  return { turn, body };
}

function render() {
  thread.replaceChildren();
  history.forEach(item => addTurn(item.role, item.content));
  $("intro").hidden = history.length > 0;
}

async function sendMessage() {
  const message = input.value.trim();
  if (pending || !message) return input.focus();

  const controller = new AbortController();
  pending = controller;
  button.textContent = "Stop";
  $("intro").hidden = true;

  const userTurn = addTurn("user", message);
  const answer = addTurn("assistant", "THEO is processing your request...");
  answer.turn.scrollIntoView({ block: "nearest" });
  input.value = "";

  try {
    const headers = { "Content-Type": "application/json" };
    const result = await fetch("/api/chat", {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        message,
        provider: $("provider").value,
        mode,
        history: history.slice(-20)
      })
    });

    const data = await result.json().catch(() => ({}));
    if (result.status === 401) { showAuth(); throw new Error("Your session expired. Please sign in again."); }
    if (!result.ok) throw new Error(data.error || `Request failed (${result.status}).`);
    if (!data.reply) throw new Error("No response received.");

    history.push(
      { role: "user", content: message },
      { role: "assistant", content: data.reply }
    );
    history = history.slice(-40);
    save(`theo-history-${currentUser.id}`, history);
    render();
    thread.lastElementChild.scrollIntoView({ block: "start" });
  } catch (error) {
    if (!input.value) input.value = message; // let the user retry
    if (controller.signal.aborted) {
      userTurn.turn.remove();
      answer.turn.remove();
      $("intro").hidden = history.length > 0;
    } else {
      answer.body.classList.add("error");
      answer.body.textContent = error instanceof TypeError
        ? "Connection error. Check that the THEO server is running."
        : error.message;
    }
  } finally {
    pending = null;
    button.textContent = "Initialize →";
  }
}

button.addEventListener("click", () => (pending ? pending.abort() : sendMessage()));

input.addEventListener("keydown", event => {
  // On touch devices Enter adds a new line; the button sends.
  const touch = matchMedia("(pointer: coarse)").matches;
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !touch) {
    event.preventDefault();
    sendMessage();
  }
});

function setMenu(open) {
  sidebar.classList.toggle("open", open);
  $("menuButton").setAttribute("aria-expanded", String(open));
}
$("menuButton").onclick = () => setMenu(!sidebar.classList.contains("open"));
document.querySelector(".main").addEventListener("click", event => {
  if (!event.target.closest("#menuButton")) setMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") setMenu(false);
});

document.querySelectorAll("[data-mode]").forEach(item => {
  item.onclick = () => {
    const chosen = item.dataset.mode;
    document.querySelectorAll("[data-mode]").forEach(n => n.classList.toggle("active", n === item));
    $("crumb").textContent = `THEO / ${item.textContent.slice(2)}`;
    setMenu(false);
    if (chosen === "conversations") {
      (thread.lastElementChild || input).scrollIntoView();
      return;
    }
    mode = chosen;
    input.focus();
  };
});

$("settingsButton").onclick = () => {
  $("settings").hidden = !$("settings").hidden;
  setMenu(false);
  if (!$("settings").hidden) $("settings").scrollIntoView();
};

$("newButton").onclick = () => {
  if (pending || (history.length && !confirm("Delete this conversation?"))) return;
  history = [];
  save(`theo-history-${currentUser.id}`, history);
  render();
  input.focus();
};

$("provider").onchange = () => save("theo-provider", $("provider").value);

async function checkHealth() {
  try {
    const data = await (await fetch("/api/health")).json();
    const ready = Object.keys(data.providers).filter(name => data.providers[name]);
    const saved = load("theo-provider", null);
    $("provider").value = ready.includes(saved) ? saved : ready[0] || "openai";
    for (const option of $("provider").options) {
      option.disabled = !data.providers[option.value];
    }
    $("statusText").textContent = ready.length ? "Core online" : "No API key configured";
    $("status").classList.toggle("status-off", !ready.length);
  } catch {
    $("statusText").textContent = "Server offline";
    $("status").classList.add("status-off");
  }
}

render();
initializeApp().catch(() => showAuth());
