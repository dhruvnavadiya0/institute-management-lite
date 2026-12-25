import { classifyWithGemini } from "@/lib/ai/gemini";
import type { AiIntentPayload } from "@/lib/ai/intent-schema";

export type ClassificationResult =
  | {
      ok: true;
      intent: AiIntentPayload;
      provider: "gemini";
      model: string;
      latencyMs: number;
    }
  | {
      ok: false;
      provider: "gemini";
      error: string;
    };

export async function classifyIntent(
  question: string
): Promise<ClassificationResult> {
  const start = Date.now();

  try {
    const { intent, model } = await classifyWithGemini(question);
    return {
      ok: true,
      intent,
      provider: "gemini",
      model,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gemini AI provider unavailable";
    return {
      ok: false,
      provider: "gemini",
      error: message,
    };
  }
}
