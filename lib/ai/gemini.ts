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

export async function classifyWithGemini(question: string): Promise<{
  intent: AiIntentPayload;
  model: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: question,
        config: {
          systemInstruction: INTENT_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: GEMINI_INTENT_SCHEMA,
          temperature: 0.1,
        },
      });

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
        throw new Error(
          "Gemini API rate limit reached (free tier). Please wait a few seconds and try again."
        );
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to classify intent with Gemini");
}
