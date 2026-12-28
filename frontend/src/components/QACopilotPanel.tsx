import { useState, type FormEvent } from 'react';
import { Bot, Clock, Info, Loader2, Send, Sparkles, User } from 'lucide-react';
import type { QAMessage } from '../types';
import { formatLatency, formatModelShortName } from '../utils/format';

interface QACopilotPanelProps {
  caseId: string;
  messages: QAMessage[];
  loading: boolean;
  onAskQuestion: (question: string) => void;
}

const STARTER_QUESTIONS = [
  'Compare the receipt against the bank ledger',
  'Why was this risk score assigned?',
  'Which policy rules were triggered?',
];

export function QACopilotPanel({
  caseId,
  messages,
  loading,
  onAskQuestion,
}: QACopilotPanelProps) {
  const [input, setInput] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setInput('');
    onAskQuestion(trimmed);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Intro & Starter Chips */}
      <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
          <span>Grounded Case Q&amp;A ({caseId})</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-indigo-800/90">
          Ask follow-up questions grounded strictly in this case&apos;s ledger records, attached
          evidence, and policy rules.
        </p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => onAskQuestion(q)}
              className="cursor-pointer rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-left text-[11px] font-medium text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation thread */}
      <div className="fg-scroll mb-3 flex-1 space-y-3 overflow-y-auto pr-0.5">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
            <Bot className="mx-auto h-6 w-6 text-slate-300" />
            <p className="mt-2 text-xs font-medium text-slate-600">
              Click a quick question above or type your own below.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-indigo-600 px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-2xs">
                    <div className="mb-0.5 flex items-center justify-end gap-1 text-[10px] font-semibold text-indigo-200">
                      <span>Analyst</span>
                      <User className="h-3 w-3" />
                    </div>
                    <p>{msg.text}</p>
                  </div>
                </div>
              );
            }

            if (msg.role === 'info') {
              return (
                <div
                  key={msg.id}
                  className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs leading-relaxed text-sky-900"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                  <span>{msg.text}</span>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[95%] rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold text-slate-500">
                    <span className="inline-flex items-center gap-1 text-indigo-700">
                      <Bot className="h-3 w-3" />
                      FinGuard Copilot
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      {msg.model_used && (
                        <span className="rounded bg-white px-1.5 py-0.2 border border-slate-200">
                          {formatModelShortName(msg.model_used)}
                        </span>
                      )}
                      {msg.latency_ms !== undefined && (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-2.5 w-2.5" />
                          {formatLatency(msg.latency_ms)}
                        </span>
                      )}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            <span>Checking case ledger &amp; policy rules…</span>
          </div>
        )}
      </div>

      {/* Prompt input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-slate-100 pt-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Ask about amounts, TXN IDs, or rules…"
          aria-label="Ask AI Copilot a question"
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send question"
          className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-indigo-600 p-2 text-white shadow-2xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
