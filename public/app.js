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

let history = load("theo-history", []);
if (!Array.isArray(history)) history = [];
let mode = "overview";
let pending = null; // AbortController of the running request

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
    const token = $("token").value.trim();
    if (token) {
      if (!/^[\x21-\x7e]+$/.test(token)) throw new Error("The access token may only use plain letters, numbers and symbols.");
      headers["x-theo-token"] = token;
    }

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
    if (!result.ok) throw new Error(data.error || `Request failed (${result.status}).`);
    if (!data.reply) throw new Error("No response received.");

    history.push(
      { role: "user", content: message },
      { role: "assistant", content: data.reply }
    );
    history = history.slice(-40);
    save("theo-history", history);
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
  save("theo-history", history);
  render();
  input.focus();
};

$("token").value = ""; // Access token stays in page memory; never persist credentials.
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
    if (data.authRequired && !$("token").value) $("settings").hidden = false;
  } catch {
    $("statusText").textContent = "Server offline";
    $("status").classList.add("status-off");
  }
}

render();
checkHealth();
