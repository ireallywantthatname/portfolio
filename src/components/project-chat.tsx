"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { MessageCircle, Minus, RotateCcw, Send, X } from "lucide-react";
import {
  createContext,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ChatMarkdown } from "@/components/chat-markdown";
import { btnPrimary, btnSecondary, panel } from "@/lib/styles";
import { cn } from "@/lib/utils";

const STARTER_PROMPTS = [
  "Summarize your pinned projects",
  "What AI projects have you built?",
  "Which tech stacks do you use most?",
] as const;

const EDGE_INSET = 12;
const KEY_STEP = 16;
const KEY_STEP_LARGE = 48;

type Point = { x: number; y: number };

type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

type DragSession = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

function getBounds(parent: HTMLElement, panelEl: HTMLElement): Bounds {
  const maxRawX = Math.max(0, parent.clientWidth - panelEl.offsetWidth);
  const maxRawY = Math.max(0, parent.clientHeight - panelEl.offsetHeight);
  const padX = Math.min(EDGE_INSET, maxRawX / 2);
  const padY = Math.min(EDGE_INSET, maxRawY / 2);
  return {
    minX: padX,
    maxX: maxRawX - padX,
    minY: padY,
    maxY: maxRawY - padY,
  };
}

function clampPoint(point: Point, bounds: Bounds): Point {
  return {
    x: Math.min(Math.max(point.x, bounds.minX), bounds.maxX),
    y: Math.min(Math.max(point.y, bounds.minY), bounds.maxY),
  };
}

function applyTransform(el: HTMLElement, point: Point) {
  el.style.transform = `translate3d(${Math.round(point.x)}px, ${Math.round(point.y)}px, 0)`;
}

function useDraggablePanel(open: boolean) {
  const panelRef = useRef<HTMLDivElement>(null);
  const posRef = useRef<Point>({ x: 0, y: 0 });
  const hasDraggedRef = useRef(false);
  const dragRef = useRef<DragSession | null>(null);
  const [dragging, setDragging] = useState(false);

  const syncPosition = useCallback(() => {
    const panelEl = panelRef.current;
    const parent = panelEl?.parentElement;
    if (!panelEl || !parent) return;

    const bounds = getBounds(parent, panelEl);
    const next = hasDraggedRef.current
      ? clampPoint(posRef.current, bounds)
      : { x: bounds.maxX, y: bounds.maxY };
    posRef.current = next;
    applyTransform(panelEl, next);
  }, []);

  const resetPosition = useCallback(() => {
    hasDraggedRef.current = false;
    syncPosition();
  }, [syncPosition]);

  useLayoutEffect(() => {
    if (!open) {
      dragRef.current = null;
      return;
    }

    const panelEl = panelRef.current;
    const parent = panelEl?.parentElement;
    if (!panelEl || !parent) return;

    syncPosition();

    const observer = new ResizeObserver(() => {
      syncPosition();
    });
    observer.observe(parent);
    observer.observe(panelEl);

    return () => {
      observer.disconnect();
      dragRef.current = null;
      setDragging(false);
    };
  }, [open, syncPosition]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (
        e.target instanceof Element &&
        e.target.closest("[data-drag-ignore]")
      ) {
        return;
      }
      if (e.pointerType === "mouse" && e.detail === 2) {
        resetPosition();
        return;
      }
      const panelEl = panelRef.current;
      if (!panelEl) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: posRef.current.x,
        originY: posRef.current.y,
      };
      setDragging(true);
    },
    [resetPosition],
  );

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    const panelEl = panelRef.current;
    const parent = panelEl?.parentElement;
    if (!panelEl || !parent) return;

    const bounds = getBounds(parent, panelEl);
    const next = clampPoint(
      {
        x: session.originX + (e.clientX - session.startX),
        y: session.originY + (e.clientY - session.startY),
      },
      bounds,
    );
    hasDraggedRef.current = true;
    posRef.current = next;
    applyTransform(panelEl, next);
  }, []);

  const endDrag = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  }, []);

  const onHandleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>) => {
      const panelEl = panelRef.current;
      const parent = panelEl?.parentElement;
      if (!panelEl || !parent) return;

      if (e.key === "Home") {
        e.preventDefault();
        resetPosition();
        return;
      }

      const step = e.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;

      e.preventDefault();
      const bounds = getBounds(parent, panelEl);
      const next = clampPoint(
        { x: posRef.current.x + dx, y: posRef.current.y + dy },
        bounds,
      );
      hasDraggedRef.current = true;
      posRef.current = next;
      applyTransform(panelEl, next);
    },
    [resetPosition],
  );

  return {
    panelRef,
    dragging: open && dragging,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onLostPointerCapture: endDrag,
    },
    onHandleKeyDown,
  };
}

type ChatUiState = {
  open: boolean;
  minimized: boolean;
  openChat: () => void;
  closeChat: () => void;
  toggleMinimized: () => void;
};

const ProjectChatContext = createContext<ChatUiState | null>(null);

export function useProjectChat() {
  const ctx = useContext(ProjectChatContext);
  if (!ctx) {
    throw new Error("useProjectChat must be used within ProjectChatProvider");
  }
  return ctx;
}

export function ProjectChatProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);

  const value = useMemo<ChatUiState>(
    () => ({
      open,
      minimized,
      openChat: () => {
        setOpen(true);
        setMinimized(false);
      },
      closeChat: () => setOpen(false),
      toggleMinimized: () => setMinimized((v) => !v),
    }),
    [open, minimized],
  );

  return (
    <ProjectChatContext.Provider value={value}>
      {children}
    </ProjectChatContext.Provider>
  );
}

function messageText(message: UIMessage): string {
  return message.parts
    .filter(
      (part): part is { type: "text"; text: string } => part.type === "text",
    )
    .map((part) => part.text)
    .join("");
}

export function ProjectChatWindow() {
  const { open, minimized, closeChat, toggleMinimized, openChat } =
    useProjectChat();
  const { panelRef, dragging, handleProps, onHandleKeyDown } =
    useDraggablePanel(open);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottomRef = useRef(true);
  const [input, setInput] = useState("");
  const transport = useMemo(
    () => new DefaultChatTransport({ api: "/api/chat" }),
    [],
  );

  const { messages, sendMessage, regenerate, status, error, stop } = useChat({
    transport,
  });

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (!open || minimized) return;
    inputRef.current?.focus();
  }, [open, minimized]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeChat]);

  useEffect(() => {
    if (!open || minimized) return;
    if (!stickToBottomRef.current) return;
    const el = listRef.current;
    if (!el) return;
    if (messages.length === 0 && status === "ready") return;
    el.scrollTop = el.scrollHeight;
  }, [messages, status, open, minimized]);

  const onListScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    stickToBottomRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  }, []);

  const sendPrompt = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busy) return;
      stickToBottomRef.current = true;
      await sendMessage({ text: trimmed });
    },
    [busy, sendMessage],
  );

  const submit = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    await sendPrompt(text);
  }, [input, busy, sendPrompt]);

  const onSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void submit();
    },
    [submit],
  );

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Project chat"
      className={cn(
        panel,
        "absolute top-0 left-0 z-40 flex w-[min(360px,calc(100%-1.5rem))] flex-col overflow-hidden bg-secondary-background",
        minimized ? "h-auto" : "h-[min(420px,calc(100%-2rem))]",
      )}
    >
      <div
        {...handleProps}
        className={cn(
          "flex touch-none select-none items-center justify-between border-b-4 border-border bg-main px-3 py-2",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <button
          type="button"
          onKeyDown={onHandleKeyDown}
          aria-label="Move project chat. Use arrow keys to move or Home to reset."
          className="flex items-center gap-2 rounded-base text-main-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <MessageCircle className="size-4" aria-hidden />
          <span className="text-xs font-bold uppercase tracking-[0.16em]">
            Project chat
          </span>
        </button>
        <div data-drag-ignore className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleMinimized}
            className="inline-flex size-8 items-center justify-center rounded-base border-2 border-border bg-secondary-background text-foreground hover:bg-background focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={minimized ? "Expand chat" : "Minimize chat"}
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={closeChat}
            className="inline-flex size-8 items-center justify-center rounded-base border-2 border-border bg-secondary-background text-foreground hover:bg-background focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label="Close chat"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {!minimized ? (
        <>
          <div
            ref={listRef}
            onScroll={onListScroll}
            aria-live="polite"
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
          >
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-foreground/80">
                  Ask about pinned projects. Answers use each repo&apos;s
                  CONTEXT.md.
                </p>
                <div className="flex flex-col gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={busy}
                      onClick={() => void sendPrompt(prompt)}
                      className="rounded-base border-2 border-border bg-background px-3 py-2 text-left text-xs leading-snug text-foreground transition-colors hover:bg-main/20 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {messages.map((message) => {
              const text = messageText(message);
              if (!text && message.role === "assistant") {
                return (
                  <div
                    key={message.id}
                    className="max-w-[92%] self-start rounded-base border-2 border-border bg-main/15 px-3 py-2 text-sm"
                  >
                    …
                  </div>
                );
              }
              return (
                <div
                  key={message.id}
                  className={cn(
                    "max-w-[92%] break-words rounded-base border-2 border-border px-3 py-2 text-sm leading-relaxed",
                    message.role === "user"
                      ? "self-end whitespace-pre-wrap bg-main text-main-foreground"
                      : "self-start bg-background",
                  )}
                >
                  {message.role === "assistant" ? (
                    <ChatMarkdown content={text} />
                  ) : (
                    text
                  )}
                </div>
              );
            })}
            {error ? (
              <div className="flex items-center justify-between gap-2 rounded-base border-2 border-border bg-background px-3 py-2 text-sm text-foreground">
                <p>Something went wrong.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    stickToBottomRef.current = true;
                    void regenerate();
                  }}
                  className={cn(
                    btnSecondary,
                    "gap-1.5 border-2 px-2.5 py-1 text-[10px] shadow-none hover:translate-y-0 hover:shadow-none",
                  )}
                >
                  <RotateCcw className="size-3" aria-hidden />
                  Retry
                </button>
              </div>
            ) : null}
          </div>

          <form
            onSubmit={onSubmit}
            className="flex items-end gap-2 border-t-4 border-border p-3"
          >
            <label className="sr-only" htmlFor="project-chat-input">
              Message
            </label>
            <textarea
              ref={inputRef}
              id="project-chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={2}
              placeholder="Ask about a project…"
              className="min-h-[44px] flex-1 resize-none rounded-base border-2 border-border bg-background px-3 py-2 text-sm leading-snug outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            {busy ? (
              <button
                type="button"
                onClick={() => void stop()}
                className={cn(btnPrimary, "h-[44px] shrink-0 px-3")}
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className={cn(
                  btnPrimary,
                  "h-[44px] shrink-0 px-3 disabled:pointer-events-none disabled:opacity-50",
                )}
                aria-label="Send"
              >
                <Send className="size-4" />
              </button>
            )}
          </form>
        </>
      ) : (
        <button
          type="button"
          onClick={openChat}
          className="px-3 py-2 text-left text-xs font-bold uppercase tracking-[0.16em] text-foreground/80 hover:bg-main/10"
        >
          Click to expand
        </button>
      )}
    </div>
  );
}

export function OpenProjectChatButton({
  className,
  children = "Ask about projects",
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const { openChat, open } = useProjectChat();
  return (
    <button
      type="button"
      onClick={openChat}
      className={className}
      aria-pressed={open}
    >
      {children}
    </button>
  );
}
