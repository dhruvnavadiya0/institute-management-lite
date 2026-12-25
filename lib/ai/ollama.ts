import {
  aiIntentSchema,
  INTENT_SYSTEM_PROMPT,
  type AiIntentPayload,
} from "@/lib/ai/intent-schema";

export async function classifyWithOllama(question: string): Promise<{
  intent: AiIntentPayload;
  model: string;
}> {
  const baseUrl = (
    process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434"
  ).replace(/\/$/, "");
  const model = process.env.OLLAMA_MODEL || "qwen2.5:3b";

  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        options: { temperature: 0.1 },
        messages: [
          { role: "system", content: INTENT_SYSTEM_PROMPT },
          { role: "user", content: question },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
    };
    const rawContent = data.message?.content?.trim();
    if (!rawContent) {
      lastError = new Error("Empty response from Ollama");
      continue;
    }

    try {
      const parsedJson = JSON.parse(rawContent);
      const validated = aiIntentSchema.parse(parsedJson);
      return { intent: validated, model };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to parse valid intent JSON from Ollama");
}
