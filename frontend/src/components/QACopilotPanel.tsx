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
      {/* Intro & Starter Prompts */}
      <div className="mb-3 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
          <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" />
          <span>
            Grounded case Q&amp;A (<span className="font-mono">{caseId}</span>)
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
          Ask follow-up questions grounded in this case&apos;s ledger rows, attached evidence, and
          policy rules. Threads persist per analyst workspace.
        </p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => onAskQuestion(q)}
              className="fg-interactive cursor-pointer rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1 text-left text-[11px] font-medium text-[#0F766E] hover:border-[#0F766E] hover:bg-[#F0FDFA] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation Thread */}
      <div className="fg-scroll mb-3 flex-1 space-y-3 overflow-y-auto pr-0.5">
        {messages.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-8 text-center">
            <Bot className="mx-auto h-6 w-6 text-[#A1A1AA]" />
            <p className="mt-2 text-xs font-medium text-[#52525B]">
              Select a starter prompt above or ask your own question below.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] rounded-xl rounded-tr-xs bg-[#0F766E] px-3.5 py-2.5 text-xs leading-relaxed text-white">
                    <div className="mb-0.5 flex items-center justify-end gap-1 text-[10px] font-medium text-[#CCFBF1]">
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
                  className="flex items-start gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3 text-xs leading-relaxed text-[#52525B]"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                  <span>{msg.text}</span>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[95%] rounded-xl rounded-tl-xs border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2.5 text-xs leading-relaxed text-[#18181B]">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold text-[#52525B]">
                    <span className="inline-flex items-center gap-1 text-[#0F766E]">
                      <Bot className="h-3 w-3" />
                      FinGuard Copilot
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      {msg.model_used && (
                        <span className="rounded border border-[#E4E4E7] bg-white px-1.5 py-0.2">
                          {formatModelShortName(msg.model_used)}
                        </span>
                      )}
                      {msg.latency_ms !== undefined && msg.latency_ms !== null && (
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
          <div className="flex items-center gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2.5 text-xs text-[#52525B]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E]" />
            <span>Checking case ledger and policy rules...</span>
          </div>
        )}
      </div>

      {/* Prompt input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[#E4E4E7] pt-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Ask about amounts, TXN IDs, or rules..."
          aria-label="Ask AI Copilot a question"
          className="fg-interactive flex-1 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send question"
          className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center justify-center rounded-lg bg-[#0F766E] p-2 text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
