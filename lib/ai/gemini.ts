import { GoogleGenAI, Type } from "@google/genai";
import {
  ALLOWED_INTENTS,
  aiIntentSchema,
  INTENT_SYSTEM_PROMPT,
  type AiIntentPayload,
} from "@/lib/ai/intent-schema";

const GEMINI_INTENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intent: {
      type: Type.STRING,
      enum: [...ALLOWED_INTENTS],
    },
    filters: {
      type: Type.OBJECT,
      properties: {
        studentName: { type: Type.STRING, nullable: true },
        batchName: { type: Type.STRING, nullable: true },
        fromDate: { type: Type.STRING, nullable: true },
        toDate: { type: Type.STRING, nullable: true },
        period: {
          type: Type.STRING,
          enum: ["today", "this_week", "this_month"],
          nullable: true,
        },
        thresholdPercent: { type: Type.NUMBER, nullable: true },
      },
    },
  },
  required: ["intent", "filters"],
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("AI_TIMEOUT")),
      ms
    );
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function classifyWithGemini(question: string): Promise<{
  intent: AiIntentPayload;
  model: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("AI_NOT_CONFIGURED");
  }

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: question,
          config: {
            systemInstruction: INTENT_SYSTEM_PROMPT,
            responseMimeType: "application/json",
            responseSchema: GEMINI_INTENT_SCHEMA,
            temperature: 0.1,
          },
        }),
        15000
      );

      const rawText = response.text?.trim();
      if (!rawText) {
        lastError = new Error("Empty response from Gemini");
        continue;
      }

      const parsedJson = JSON.parse(rawText);
      const validated = aiIntentSchema.parse(parsedJson);
      return { intent: validated, model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        throw new Error("AI_RATE_LIMIT");
      }
      if (msg === "AI_TIMEOUT" || msg.includes("Timeout")) {
        throw new Error("AI_TIMEOUT");
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to classify intent with Gemini");
}
