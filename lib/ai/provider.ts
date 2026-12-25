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
      error: string;
    };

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
    const message =
      err instanceof Error ? err.message : `${provider} AI provider unavailable`;
    return {
      ok: false,
      provider,
      error: message,
    };
  }
}
