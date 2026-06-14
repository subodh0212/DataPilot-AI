"use client";

import { AlertCircle, Bot, Loader2, MessageSquare, Send, UserRound } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useTheme } from "@/context/ThemeContext";
import { chatWithData } from "@/lib/datapilotApi";

type ChatRole = "assistant" | "user";

type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
};

type DataChatBotProps = {
  isModelReady: boolean;
  sessionId: string | null;
};

const quickPrompts = [
  "Why are employees leaving?",
  "Which department has highest risk?",
  "What happens if overtime decreases by 50%?"
];

function buildInitialMessages(isModelReady: boolean): ChatMessage[] {
  return [
    {
      id: "assistant-initial",
      role: "assistant",
      text: isModelReady
        ? "Ask your uploaded dataset anything. I will answer using the backend profile, feature importance, winning model, and prediction context."
        : "Upload a dataset and run the model arena, then I can answer questions using the live backend analysis."
    }
  ];
}

export function DataChatBot({ isModelReady, sessionId }: DataChatBotProps) {
  const { isDark, tokens } = useTheme();
  const [messages, setMessages] = useState<ChatMessage[]>(
    buildInitialMessages(isModelReady)
  );
  const [draftPrompt, setDraftPrompt] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages(buildInitialMessages(isModelReady));
    setChatError(null);
  }, [isModelReady, sessionId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function submitPrompt(prompt: string) {
    const trimmedPrompt = prompt.trim();

    if (!trimmedPrompt || isSubmitting) {
      return;
    }

    if (!sessionId) {
      setChatError("Upload and profile a dataset before using Ask Your Data.");
      return;
    }

    const timestamp = Date.now();
    const userMessage: ChatMessage = {
      id: `user-${timestamp}`,
      role: "user",
      text: trimmedPrompt
    };

    setMessages((currentMessages) => [...currentMessages, userMessage]);
    setDraftPrompt("");
    setIsSubmitting(true);
    setChatError(null);

    try {
      const response = await chatWithData(sessionId, trimmedPrompt);
      const assistantMessage: ChatMessage = {
        id: `assistant-${timestamp}`,
        role: "assistant",
        text: response.answer
      };

      setMessages((currentMessages) => [...currentMessages, assistantMessage]);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Chat request failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPrompt(draftPrompt);
  }

  return (
    <aside
      className={`${tokens.component} ${tokens.border} ${tokens.shadow} flex h-[680px] min-h-0 flex-col rounded-lg border transition-colors duration-300 xl:self-end`}
    >
      <div className={`${tokens.border} border-b p-4`}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className={`${tokens.accentPanel} ${tokens.accentText} flex h-10 w-10 items-center justify-center rounded-lg border`}
            >
              <Bot aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <p className={`${tokens.primaryText} text-base font-semibold`}>
                Ask Your Data
              </p>
              <p className={`${tokens.secondaryText} text-xs font-medium`}>
                {sessionId ? "Connected to FastAPI session" : "Waiting for dataset"}
              </p>
            </div>
          </div>
          <MessageSquare
            aria-hidden="true"
            className={`${tokens.accentText} h-5 w-5 shrink-0`}
          />
        </div>
      </div>

      <div
        className={`flex-1 space-y-4 overflow-y-auto p-4 ${
          isDark ? "bg-slate-950" : "bg-slate-50"
        }`}
      >
        {messages.map((message) => {
          const isUser = message.role === "user";

          return (
            <div
              className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
              key={message.id}
            >
              {!isUser ? (
                <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
                  <Bot aria-hidden="true" className="h-4 w-4" />
                </span>
              ) : null}
              <div
                className={`max-w-[82%] rounded-lg px-4 py-3 text-sm leading-6 ${
                  isUser
                    ? "bg-emerald-500 text-slate-950"
                    : `${tokens.border} ${tokens.primaryText} border ${
                        isDark ? "bg-slate-900" : "bg-white"
                      }`
                }`}
              >
                {message.text}
              </div>
              {isUser ? (
                <span
                  className={`${tokens.border} mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    isDark ? "bg-slate-900" : "bg-white"
                  }`}
                >
                  <UserRound
                    aria-hidden="true"
                    className={`${tokens.accentText} h-4 w-4`}
                  />
                </span>
              ) : null}
            </div>
          );
        })}

        {isSubmitting ? (
          <div className="flex justify-start gap-3">
            <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
              <Bot aria-hidden="true" className="h-4 w-4" />
            </span>
            <div
              className={`${tokens.border} ${tokens.primaryText} flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-semibold ${
                isDark ? "bg-slate-900" : "bg-white"
              }`}
            >
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-emerald-500" />
              Reading backend profile
            </div>
          </div>
        ) : null}

        {chatError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-400">
            <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{chatError}</span>
          </div>
        ) : null}

        <div ref={threadEndRef} />
      </div>

      <div className={`${tokens.border} border-t p-4`}>
        <div className="mb-3 flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              className={`${tokens.accentPanel} ${tokens.accentText} rounded-lg border px-3 py-2 text-left text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-60`}
              disabled={!sessionId || isSubmitting}
              key={prompt}
              onClick={() => void submitPrompt(prompt)}
              type="button"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form className="flex gap-2" onSubmit={handleSubmit}>
          <input
            className={`${tokens.border} ${tokens.primaryText} h-11 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-70 ${
              isDark ? "bg-slate-950" : "bg-slate-50"
            }`}
            disabled={!sessionId || isSubmitting}
            onChange={(event) => setDraftPrompt(event.target.value)}
            placeholder={
              sessionId ? "Ask a follow-up..." : "Upload a dataset first..."
            }
            value={draftPrompt}
          />
          <button
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/70 disabled:cursor-not-allowed disabled:opacity-70"
            disabled={!sessionId || isSubmitting}
            title="Send message"
            type="submit"
          >
            {isSubmitting ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Send aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </form>
      </div>
    </aside>
  );
}
