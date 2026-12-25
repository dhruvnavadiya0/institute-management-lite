import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { classifyIntent } from "@/lib/ai/provider";
import { executeIntentQuery } from "@/lib/ai/query-handlers";

const askSchema = z.object({
  question: z.string().trim().min(2, "Please enter a question").max(400),
});

export async function POST(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession();
    const body = await request.json();
    const { question } = askSchema.parse(body);

    const classification = await classifyIntent(question);
    if (!classification.ok) {
      return jsonError(
        `AI provider (${classification.provider}) is unavailable: ${classification.error}. Core dashboard operations remain available.`,
        503
      );
    }

    const result = await executeIntentQuery(
      supabase,
      session.workspaceId,
      classification.intent
    );

    return jsonOk({
      question,
      intent: classification.intent.intent,
      filters: classification.intent.filters,
      provider: classification.provider,
      model: classification.model,
      latencyMs: classification.latencyMs,
      ...result,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
