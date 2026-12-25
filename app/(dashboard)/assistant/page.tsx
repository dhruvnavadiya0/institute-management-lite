"use client";

import React, { useState } from "react";
import { MessagesSquare, Send, ArrowUpRight } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
} from "@/components/ui/primitives";

const SUGGESTED_QUESTIONS = [
  "Which students have overdue fees?",
  "Which students have outstanding fees?",
  "How much did we collect this month?",
  "What was attendance this week?",
  "Who has attendance below 75%?",
  "How many students are enrolled?",
  "Which enquiries are still open?",
];

interface AskResponse {
  question: string;
  intent: string;
  provider: string;
  model: string;
  latencyMs: number;
  answer: string;
  columns: string[];
  rows: Record<string, string | number>[];
}

export default function AssistantPage() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AskResponse[]>([]);

  async function askQuestion(q: string) {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Assistant request failed");
      }
      setHistory((prev) => [data, ...prev]);
      setQuestion("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Assistant request failed"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          AI Institute Assistant
        </h1>
        <p className="text-sm text-slate-500">
          Read-only natural-language assistant powered by Gemini (with optional
          local Qwen2.5:3B). All totals come directly from PostgreSQL.
        </p>
      </div>

      <Card className="p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(question);
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about overdue fees, collections, attendance, or open enquiries..."
            disabled={loading}
          />
          <Button type="submit" disabled={loading || question.trim().length < 2}>
            <Send className="h-4 w-4" />
            {loading ? "Thinking..." : "Ask"}
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((sq) => (
            <button
              key={sq}
              type="button"
              disabled={loading}
              onClick={() => askQuestion(sq)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 transition-all duration-150 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
            >
              <ArrowUpRight className="h-3 w-3" />
              {sq}
            </button>
          ))}
        </div>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}

      <div className="space-y-4">
        {history.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            <MessagesSquare className="mx-auto mb-2 h-8 w-8 text-slate-400" />
            Ask a question above or click a suggested prompt to query live
            institute data.
          </Card>
        ) : (
          history.map((item, idx) => (
            <Card key={idx} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  &ldquo;{item.question}&rdquo;
                </p>
                <div className="flex items-center gap-2">
                  <Badge tone="info">{item.intent}</Badge>
                  <Badge tone="neutral">
                    {item.provider}:{item.model} · {item.latencyMs}ms
                  </Badge>
                </div>
              </div>

              <p className="text-sm text-slate-800">{item.answer}</p>

              {item.rows.length > 0 && item.columns.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                      <tr>
                        {item.columns.map((col) => (
                          <th key={col} className="px-3 py-2">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {item.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="transition-colors hover:bg-slate-50/70"
                        >
                          {item.columns.map((col) => (
                            <td
                              key={col}
                              className="px-3 py-2 tabular-nums text-slate-700"
                            >
                              {String(row[col] ?? "—")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
