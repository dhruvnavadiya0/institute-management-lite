import { classifyWithOllama } from "@/lib/ai/ollama";
import { classifyWithGemini } from "@/lib/ai/gemini";
import type { AiIntentPayload } from "@/lib/ai/intent-schema";

export type ClassificationResult =
  | {
      ok: true;
      intent: AiIntentPayload;
      provider: "ollama" | "gemini";
      model: string;
      latencyMs: number;
    }
  | {
      ok: false;
      provider: "ollama" | "gemini";
      error: string;
    };

export async function classifyIntent(
  question: string
): Promise<ClassificationResult> {
  const configured =
    process.env.AI_PROVIDER?.toLowerCase() === "ollama" ? "ollama" : "gemini";
  const start = Date.now();

  try {
    if (configured === "gemini") {
      const { intent, model } = await classifyWithGemini(question);
      return {
        ok: true,
        intent,
        provider: "gemini",
        model,
        latencyMs: Date.now() - start,
      };
    }

    const { intent, model } = await classifyWithOllama(question);
    return {
      ok: true,
      intent,
      provider: "ollama",
      model,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "AI provider unavailable";
    return {
      ok: false,
      provider: configured,
      error: message,
    };
  }
}
