import { classifyWithGemini } from "@/lib/ai/gemini";
import { classifyWithOllama } from "@/lib/ai/ollama";
import type { AiIntentPayload } from "@/lib/ai/intent-schema";

export type ClassificationResult =
  | {
      ok: true;
      intent: AiIntentPayload;
      provider: "gemini" | "ollama";
      model: string;
      latencyMs: number;
    }
  | {
      ok: false;
      provider: "gemini" | "ollama";
      status: 429 | 503;
      error: string;
    };

function sanitizeAiError(err: unknown): { status: 429 | 503; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : "";

  if (
    raw.includes("AI_RATE_LIMIT") ||
    raw.includes("429") ||
    raw.includes("RESOURCE_EXHAUSTED")
  ) {
    return {
      status: 429,
      message:
        "AI request limit reached. Please wait a few seconds and try again.",
    };
  }

  if (
    raw.includes("AI_TIMEOUT") ||
    name === "TimeoutError" ||
    name === "AbortError"
  ) {
    return {
      status: 503,
      message:
        "AI assistant timed out. Please try again or use the Reports page.",
    };
  }

  if (raw.includes("AI_NOT_CONFIGURED")) {
    return {
      status: 503,
      message:
        "AI assistant is not configured on this server. Core institute operations remain available.",
    };
  }

  return {
    status: 503,
    message:
      "AI assistant is temporarily unavailable. Core institute operations remain available.",
  };
}

export async function classifyIntent(
  question: string
): Promise<ClassificationResult> {
  const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const useOllama =
    !isVercel && process.env.AI_PROVIDER?.toLowerCase() === "ollama";
  const provider: "gemini" | "ollama" = useOllama ? "ollama" : "gemini";
  const start = Date.now();

  try {
    const { intent, model } = useOllama
      ? await classifyWithOllama(question)
      : await classifyWithGemini(question);

    return {
      ok: true,
      intent,
      provider,
      model,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    console.error(`[AI ${provider} Error]`, err);
    const sanitized = sanitizeAiError(err);
    return {
      ok: false,
      provider,
      status: sanitized.status,
      error: sanitized.message,
    };
  }
}
