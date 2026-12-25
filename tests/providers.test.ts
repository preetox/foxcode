import http from "http"
import { describe, expect, it } from "vitest"
import ai from "../electron/ai-providers.js"
import term from "../electron/terminal.js"
import updater from "../electron/updater.js"

const { detectProviderFromInput, pickBestModel, validateAndConfigureProvider } = ai
const { detectDevServerUrl, analyzeErrorOutput } = term
const { compareSemver } = updater

describe("electron/ai-providers", () => {
  it("auto-detects providers from base URL or API key prefix", () => {
    expect(detectProviderFromInput("https://api.anthropic.com/v1", "").kind).toBe("anthropic")
    expect(detectProviderFromInput("", "sk-ant-api03-xxxxxxxxxxxx").kind).toBe("anthropic")
    expect(detectProviderFromInput("https://openrouter.ai/api/v1", "").kind).toBe("openrouter")
    expect(detectProviderFromInput("http://localhost:11434", "").kind).toBe("ollama")
    expect(detectProviderFromInput("http://localhost:1234/v1", "").kind).toBe("lmstudio")
    expect(detectProviderFromInput("https://api.groq.com/openai/v1", "").kind).toBe("groq")
    expect(detectProviderFromInput("https://custom.example.com/v1", "key").kind).toBe("openai_compatible")
  })

  it("picks the best compatible coding model automatically", () => {
    expect(pickBestModel("openai", ["text-embedding-3-small", "gpt-4o-mini", "gpt-4o"])).toBe("gpt-4o")
    expect(pickBestModel("anthropic", ["claude-3-5-haiku-20241022", "claude-sonnet-4-20250514"])).toBe(
      "claude-sonnet-4-20250514"
    )
    expect(pickBestModel("ollama", ["llama3.1:8b", "qwen2.5-coder:7b"])).toBe("qwen2.5-coder:7b")
  })

  it("validates a live OpenAI-compatible localhost server and rejects bad keys", async () => {
    const server = http.createServer((req, res) => {
      const auth = req.headers.authorization
      res.setHeader("Content-Type", "application/json")
      if (auth !== "Bearer test-valid-token") {
        res.writeHead(401)
        res.end(JSON.stringify({ error: { message: "Unauthorized" } }))
        return
      }
      if (req.url === "/v1/models") {
        res.writeHead(200)
        res.end(JSON.stringify({ data: [{ id: "gpt-4o-mini" }, { id: "gpt-4o" }] }))
        return
      }
      if (req.url === "/v1/chat/completions") {
        res.writeHead(200)
        res.end(JSON.stringify({ model: "gpt-4o", choices: [{ message: { content: "OK" } }] }))
        return
      }
      res.writeHead(404)
      res.end("{}")
    })

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
    const addr = server.address()
    const port = typeof addr === "object" && addr ? addr.port : 0
    const baseUrl = `http://127.0.0.1:${port}/v1`

    try {
      const bad = await validateAndConfigureProvider({ baseUrl, apiKey: "wrong-key" })
      expect(bad.ok).toBe(false)
      expect(bad.error).toMatch(/401|Authentication/)

      const good = await validateAndConfigureProvider({ baseUrl, apiKey: "test-valid-token" })
      expect(good.ok).toBe(true)
      expect(good.provider?.modelId).toBe("gpt-4o")
    } finally {
      server.close()
    }
  })

  it("detects dev-server URLs, explains common errors, and compares semver", () => {
    expect(detectDevServerUrl("➜  Local:   http://localhost:5173/")).toBe("http://localhost:5173")
    expect(analyzeErrorOutput("Error: Cannot find module 'zod'")).toMatch(/zod/)
    expect(analyzeErrorOutput("listen EADDRINUSE: address already in use :::3000")).toMatch(/3000/)
    expect(compareSemver("2.0.1", "2.0.0")).toBe(1)
    expect(compareSemver("v1.0.2", "1.0.2")).toBe(0)
  })
})
