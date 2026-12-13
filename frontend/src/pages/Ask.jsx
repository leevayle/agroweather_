import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { streamChat } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { Icon } from "../lib/icons.jsx";

const SUGGESTIONS = [
  "Is it a good week to plant maize?",
  "What should I do before the rains?",
  "How do I protect my beans from too much rain?",
  "When should I harvest and dry my crops?",
];

export default function Ask() {
  const { user } = useAuth();
  const key = `aw.chat.${user.id}`;
  const [messages, setMessages] = useState(() => { try { return JSON.parse(sessionStorage.getItem(key)) || []; } catch { return []; } });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [done, setDone] = useState("");
  const abort = useRef(null);
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(messages.slice(-30))); } catch { /* ignore */ } }, [messages, key]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const send = async (raw) => {
    const message = raw.trim();
    if (!message || busy) return;
    const history = messages.filter((m) => m.text).slice(-6).map((m) => ({ role: m.role, content: m.text.slice(0, 600) }));
    setMessages((m) => [...m, { role: "user", text: message }, { role: "assistant", text: "" }]);
    setText(""); setFailure(null); setDone(""); setBusy(true);
    abort.current = new AbortController();
    try {
      await streamChat(message, history, {
        signal: abort.current.signal,
        onToken: (t) => setMessages((m) => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], text: c[c.length - 1].text + t }; return c; }),
      });
      setDone("The assistant has finished replying.");
    } catch (err) {
      if (abort.current.signal.aborted) setDone("Reply stopped.");
      else setFailure({ message: err.message, retry: message });
    } finally {
      setBusy(false);
      setMessages((m) => (m[m.length - 1]?.role === "assistant" && !m[m.length - 1].text ? m.slice(0, -1) : m));
      input.current?.focus();
    }
  };

  return (
    <div className="chat-page">
      <header className="page-head">
        <div><h1>Ask the assistant</h1><p className="muted">Answers use your crops, the station reading and this week’s forecast.</p></div>
        {messages.length > 0 && <button type="button" className="btn small" disabled={busy} onClick={() => { setMessages([]); setFailure(null); }}>Clear chat</button>}
      </header>

      <section className="box chat" aria-label="Conversation">
        <div className="chat-log" tabIndex={0} role="log" aria-label="Messages" aria-busy={busy}>
          {messages.length === 0 && (
            <div className="state">
              <Icon name="chat" size={36} />
              <h2>Ask about your farm</h2>
              <p>Try one of these, or type your own question.</p>
              <div className="chips" style={{ justifyContent: "center" }}>
                {SUGGESTIONS.map((s) => <button key={s} type="button" className="chip" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              <span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>
              {m.text
                ? m.role === "assistant"
                  ? <div className="markdown"><ReactMarkdown>{m.text}</ReactMarkdown></div>
                  : m.text
                : <span className="typing" aria-label="The assistant is typing"><i /><i /><i /></span>}
            </div>
          ))}
          {failure && (
            <div className="banner bad" role="alert">
              <span className="grow">{failure.message}</span>
              <button type="button" className="btn small" onClick={() => { setMessages((m) => m.slice(0, -1)); send(failure.retry); }}>Try again</button>
            </div>
          )}
          <div ref={end} />
        </div>
        <span className="sr-only" role="status">{done}</span>
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <label htmlFor="chat-input" className="sr-only">Your question</label>
          <textarea id="chat-input" ref={input} className="input" rows={2} maxLength={2000} placeholder="Type your question"
            value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} />
          {busy ? (
            <button type="button" className="btn" onClick={() => abort.current?.abort()}><Icon name="stop" size={16} />Stop</button>
          ) : (
            <button type="submit" className="btn primary"><Icon name="send" size={16} />Send</button>
          )}
        </form>
        <p className="xs muted">Enter sends, Shift and Enter adds a line. Guidance from AI is not a substitute for your local agricultural officer.</p>
      </section>
    </div>
  );
}
