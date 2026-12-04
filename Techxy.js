// Techxy AI frontend: shows the chat and sends messages to our backend.
const app = document.querySelector(".app");
const messagesEl = document.getElementById("messages");
const form = document.getElementById("form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const voiceToggle = document.getElementById("voiceToggle");
const voicePopup = document.getElementById("voicePopup");
const voiceStatus = document.getElementById("voiceStatus");
const voiceTitle = document.getElementById("voiceTitle");
const closeVoice = document.getElementById("closeVoice");
const menuToggle = document.getElementById("menuToggle");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");

function setSidebarOpen(isOpen) {
  document.body.classList.toggle("menu-open", isOpen);
  menuToggle.setAttribute("aria-expanded", String(isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  sidebarBackdrop.hidden = !isOpen;
}

menuToggle.addEventListener("click", () => {
  setSidebarOpen(menuToggle.getAttribute("aria-expanded") !== "true");
});

sidebarBackdrop.addEventListener("click", () => setSidebarOpen(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setSidebarOpen(false);
});
window.addEventListener("resize", () => {
  if (window.innerWidth > 800) setSidebarOpen(false);
});

let history = []; // the conversation so far: { role: "user" | "assistant", content: "..." }
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;
let voiceEnabled = false;
let recognitionRunning = false;
let voiceRequestInProgress = false;
let restartTimer;

function addMessage(text, kind) {
  const div = document.createElement("div");
  div.className = "msg " + kind;
  div.textContent = text; // textContent keeps it safe from injected HTML
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

function setVoiceStatus(title, message) {
  voiceTitle.textContent = title;
  voiceStatus.textContent = message;
}

function showVoicePopup() {
  voicePopup.hidden = false;
}

function hideVoicePopup() {
  voicePopup.hidden = true;
}

function startRecognition() {
  if (!voiceEnabled || voiceRequestInProgress || recognitionRunning || !recognition) return;
  try {
    recognition.start();
  } catch (err) {
    if (err.name !== "InvalidStateError") {
      voiceEnabled = false;
      updateVoiceButton();
      setVoiceStatus("Voice mode stopped", "Could not start microphone listening. Please try again.");
    }
  }
}

function updateVoiceButton() {
  voiceToggle.setAttribute("aria-pressed", String(voiceEnabled));
  voiceToggle.setAttribute("aria-label", voiceEnabled ? "Disable voice mode" : "Enable voice mode");
  voiceToggle.title = voiceEnabled ? "Disable voice mode" : "Enable voice mode";
  voiceToggle.classList.toggle("is-active", voiceEnabled);
}

function speak(text) {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window) || !text) {
      resolve();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = resolve;
    utterance.onerror = resolve;
    window.speechSynthesis.speak(utterance);
  });
}

function handleRecognitionResult(event) {
  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    if (!event.results[i].isFinal) continue;

    const transcript = event.results[i][0].transcript.trim();
    const wakeMatch = transcript.match(/\btechxy\b[,:]?\s*/i);

    if (!wakeMatch) {
      if (voicePopup.hidden) {
        setVoiceStatus("Techxy is listening", "Say “Techxy” to get started.");
      }
      continue;
    }

    showVoicePopup();
    const request = transcript.slice(wakeMatch.index + wakeMatch[0].length).trim();
    if (request) {
      setVoiceStatus("Listening", request);
      voiceRequestInProgress = true;
      recognition.stop();
      sendMessage(request, true);
    } else {
      setVoiceStatus("I'm here", "What can I help you with?");
      voiceRequestInProgress = true;
      recognition.stop();
      speak("Hi, I'm Techxy. What can I help you with?").then(() => {
        voiceRequestInProgress = false;
        startRecognition();
      });
    }
  }
}

function setupVoiceRecognition() {
  if (!SpeechRecognition) {
    voiceToggle.disabled = true;
    voiceToggle.title = "Voice recognition is not supported in this browser";
    voiceToggle.setAttribute("aria-label", "Voice recognition is not supported in this browser");
    voiceStatus.textContent = "Voice recognition is not supported in this browser. Try Chrome or Edge.";
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.onstart = () => {
    recognitionRunning = true;
    if (voicePopup.hidden) setVoiceStatus("Techxy is listening", "Say “Techxy” to get started.");
  };
  recognition.onresult = handleRecognitionResult;
  recognition.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      voiceEnabled = false;
      updateVoiceButton();
      setVoiceStatus("Microphone permission needed", "Allow microphone access in your browser, then enable voice mode again.");
    } else if (event.error === "audio-capture") {
      voiceEnabled = false;
      updateVoiceButton();
      setVoiceStatus("Microphone unavailable", "Connect or enable a microphone, then try again.");
    }
  };
  recognition.onend = () => {
    recognitionRunning = false;
    if (voiceEnabled && !voiceRequestInProgress) {
      clearTimeout(restartTimer);
      restartTimer = setTimeout(startRecognition, 250);
    }
  };
}

async function sendMessage(text, speakReply = false) {
  app.classList.add("chatting");
  addMessage(text, "user");
  history.push({ role: "user", content: text });

  const thinking = addMessage("Thinking…", "bot thinking");
  sendBtn.disabled = true;

  try {
    const res = await fetch("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    thinking.className = "msg bot";
    thinking.textContent = data.reply;
    history.push({ role: "assistant", content: data.reply });
    if (speakReply && voiceEnabled) {
      setVoiceStatus("Techxy is speaking", data.reply);
      await speak(data.reply);
    }
  } catch (err) {
    thinking.className = "msg bot error";
    thinking.textContent = err.message;
    history.pop(); // remove the failed question so the next try works
    if (speakReply && voiceEnabled) setVoiceStatus("I couldn't answer", err.message);
  } finally {
    sendBtn.disabled = false;
    input.focus();
    if (speakReply) {
      voiceRequestInProgress = false;
      hideVoicePopup();
      startRecognition();
    }
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || sendBtn.disabled) return;
  input.value = "";
  sendMessage(text);
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    input.value = chip.dataset.prompt;
    input.focus();
  });
});

document.getElementById("newChat").addEventListener("click", () => {
  setSidebarOpen(false);
  history = [];
  messagesEl.innerHTML = "";
  app.classList.remove("chatting");
  input.focus();
});

setupVoiceRecognition();

voiceToggle.addEventListener("click", () => {
  if (!recognition) return;

  voiceEnabled = !voiceEnabled;
  updateVoiceButton();
  if (voiceEnabled) {
    showVoicePopup();
    setVoiceStatus("Starting voice mode", "Allow microphone access, then say “Techxy”.");
    startRecognition();
  } else {
    clearTimeout(restartTimer);
    recognition.stop();
    window.speechSynthesis?.cancel();
    hideVoicePopup();
  }
});

closeVoice.addEventListener("click", () => {
  voiceEnabled = false;
  voiceRequestInProgress = false;
  clearTimeout(restartTimer);
  recognition?.stop();
  window.speechSynthesis?.cancel();
  updateVoiceButton();
  hideVoicePopup();
});

document.querySelectorAll(".side-item").forEach((item) => {
  item.addEventListener("click", () => {
    setSidebarOpen(false);
    const action = item.dataset.action;

    if (action === "search") {
      input.placeholder = "Search or ask Techxy AI...";
      input.focus();
    } else if (action === "library") {
      input.placeholder = "Ask Techxy AI about a saved topic...";
      input.focus();
    } else if (action === "settings") {
      document.body.classList.toggle("compact-mode");
    }
  });
});