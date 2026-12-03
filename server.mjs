import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const env = await readEnvFile(join(__dirname, ".env"));

const port = Number(process.env.PORT || env.PORT || 3000);
const apiKey = process.env.API_KEY || env.API_KEY;
const apiBase = process.env.API_BASE || env.API_BASE || "https://generativelanguage.googleapis.com/v1beta";
const model = process.env.MODEL || env.MODEL || "gemini-2.5-flash";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "POST" && url.pathname === "/api/chat") {
    try {
      if (!apiKey) throw new Error("API_KEY is missing in Render Environment Variables.");
      const { messages } = JSON.parse(await readBody(req));
      if (!Array.isArray(messages) || messages.length === 0) {
        throw new Error("messages must be a non-empty array");
      }

      const response = await fetch(`${apiBase}/models/${model}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: messages.map(({ role, content }) => ({
            role: role === "assistant" ? "model" : "user",
            parts: [{ text: content }]
          }))
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message || `Provider returned ${response.status}`);

      const reply = data?.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("");
      if (typeof reply !== "string") throw new Error("Provider returned no text response");
      sendJson(res, 200, { reply });
    } catch (error) {
      sendJson(res, 500, { error: error.message || "Unable to contact AI provider" });
    }
    return;
  }

  const filename = url.pathname === "/" ? "coco13.html" : url.pathname.slice(1);
  const safePath = normalize(join(__dirname, filename));
  if (!safePath.startsWith(__dirname)) return sendText(res, 403, "Forbidden");

  try {
    const content = await readFile(safePath);
    res.writeHead(200, { "Content-Type": mimeTypes[extname(safePath)] || "application/octet-stream" });
    res.end(content);
  } catch {
    sendText(res, 404, "Not found");
  }
}).listen(port, "0.0.0.0", () => console.log(`Coco AI is running on port ${port}`));

async function readEnvFile(path) {
  try {
    const raw = await readFile(path, "utf8");
    return Object.fromEntries(raw.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#")).map(line => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1)];
    }));
  } catch { return {}; }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}
