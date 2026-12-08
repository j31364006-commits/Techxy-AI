// Techxy AI backend.
// It keeps your API key secret and talks to the AI model for the website.
import "dotenv/config";
import express from "express";
import { GoogleGenerativeAI } from "@google/generative-ai";
import cors from "cors";

if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY) {
  console.error("Missing GEMINI_API_KEY. Create a .env file (see .env.example).");
  process.exit(1);
}

const app = express();
app.use(cors());
const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// This is Techxy AI's personality. Change it to change how the AI behaves.
const SYSTEM_PROMPT = `You are Techxy AI, a friendly and smart assistant.
Explain things in simple, clear language. Be helpful with learning, writing,
coding and ideas. If you are not sure about something, say so honestly.`;

const MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-2.5-flash";

app.use(express.json({ limit: "100kb" }));
app.use(express.static("."));

app.post("/api/chat", async (req, res) => {
  try {
    const incoming = Array.isArray(req.body.messages) ? req.body.messages : [];

    // Keep only valid messages and the most recent 20.
    const messages = incoming
      .filter(
        (m) =>
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim() !== ""
      )
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));

    if (messages.length === 0 || messages[0].role !== "user") {
      return res.status(400).json({ error: "Send at least one message." });
    }

    const request = {
      contents: messages.map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      })),
    };

    let result;
    try {
      const model = ai.getGenerativeModel({
        model: MODEL,
        systemInstruction: SYSTEM_PROMPT,
      });
      result = await model.generateContent(request);
    } catch (err) {
      // Some API keys or API versions may not have access to the primary model.
      if (err.status !== 404) throw err;
      const fallbackModel = ai.getGenerativeModel({
        model: FALLBACK_MODEL,
        systemInstruction: SYSTEM_PROMPT,
      });
      result = await fallbackModel.generateContent(request);
    }
    const reply = result.response.text();

    res.json({ reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Techxy AI could not answer right now. Please try again." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Techxy AI is running at http://localhost:${PORT}`));