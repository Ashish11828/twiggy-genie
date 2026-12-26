import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CloudSun,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  api,
  streamGenieChat,
  type CartSummary,
  type OrderRecord,
  type SuggestionsPayload,
  type ToolTrace,
  type User,
} from '../api/client';
import { MarkdownText } from './MarkdownText';
import { OrderTracker } from './OrderTracker';
import {
  ChefCookingScene,
  CookingLoader,
  CUISINE_CARDS,
  DishMarqueeStrip,
  getCuisineImage,
  TwiggyLogo,
} from './FoodArt';

export interface ChatUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools?: ToolTrace[];
  orderId?: string;
}

interface ChatPanelProps {
  user: User;
  suggestions: SuggestionsPayload | null;
  ordersById: Record<string, OrderRecord>;
  onCartUpdate: (cart: CartSummary) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onOrderUpdated: (order: OrderRecord) => void;
  onOpenProfile: () => void;
}

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Bhai kuch mast spicy veg bhej do 300 ke andar',
  'Get me a light lunch under ₹350',
  'Order Lemon Rice from Chaat Hub 1 (tests peanut guardrail)',
  'Order 10 Idli Sambar for the office (tests >₹2,000 guardrail)',
];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  user,
  suggestions,
  ordersById,
  onCartUpdate,
  onOrderPlaced,
  onOrderUpdated,
  onOpenProfile,
}) => {
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [speakReplies, setSpeakReplies] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Human-factors shortcut: press '/' anywhere to focus Genie input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const speakText = (text: string) => {
    if (!speakReplies || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/[*_`#]/g, '').slice(0, 420);
    const utt = new SpeechSynthesisUtterance(cleaned);
    utt.lang = 'en-IN';
    utt.rate = 1.05;
    window.speechSynthesis.speak(utt);
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streaming) return;

    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    const userMsg: ChatUiMessage = { id: `u_${Date.now()}`, role: 'user', content: text };
    const assistantId = `a_${Date.now() + 1}`;
    const assistantMsg: ChatUiMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tools: [],
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setStreaming(true);

    let fullText = '';

    await streamGenieChat(text, history, {
      onDelta: (chunk) => {
        fullText += chunk;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m))
        );
      },
      onToolStart: (tool) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  tools: [...(m.tools ?? []), { ...tool, pending: true }],
                }
              : m
          )
        );
      },
      onToolResult: (trace) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  tools: (m.tools ?? []).map((t) =>
                    t.id === trace.id ? { ...trace, pending: false } : t
                  ),
                }
              : m
          )
        );
      },
      onCartUpdate,
      onOrderPlaced: (order) => {
        onOrderPlaced(order);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, orderId: order.id } : m))
        );
      },
      onDone: (payload) => {
        if (!fullText && payload.reply) {
          fullText = payload.reply;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: payload.reply } : m))
          );
        }
        onCartUpdate(payload.cart);
        if (payload.order_placed) {
          onOrderPlaced(payload.order_placed);
        }
        speakText(fullText);
      },
      onError: (err) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: `Sorry, I ran into an error: ${err}` }
              : m
          )
        );
      },
    });

    setStreaming(false);
  };

  /**
   * BONUS: Voice ordering input — uses Web Speech API when available,
   * falls back to MediaRecorder + server voice transcription (/api/voice/transcribe).
   */
  const toggleVoiceInput = async () => {
    setVoiceNote(null);
    if (listening) {
      recognitionRef.current?.stop();
      mediaRecRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (SpeechRec) {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setInput(transcript);
          void sendMessage(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNote('Microphone access denied or unavailable.');
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
      return;
    }

    // Fallback: record audio and transcribe via server voice API (/api/voice/transcribe)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setListening(false);
        const blob = new Blob(chunks, { type: 'audio/webm' });
        try {
          setVoiceNote('Transcribing voice order...');
          const res = await api.transcribeVoice(blob);
          setVoiceNote(null);
          if (res.text) {
            setInput(res.text);
            void sendMessage(res.text);
          }
        } catch (err) {
          setVoiceNote(err instanceof Error ? err.message : 'Transcription failed');
        }
      };
      mediaRecRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setVoiceNote('Microphone permission needed for voice ordering.');
    }
  };

  return (
    <section className="chat-pane" aria-label="Genie AI Ordering Chat">
      <div className="profile-strip">
        <div className="profile-badges">
          <span className="badge badge-veg">
            <ShieldCheck size={12} /> Diet: {user.diet.toUpperCase()}
          </span>
          {user.allergens.length > 0 ? (
            <span className="badge badge-danger">
              <ShieldAlert size={12} /> No {user.allergens.join(', ')}
            </span>
          ) : (
            <span className="badge badge-neutral">No declared allergens</span>
          )}
          <span className="badge badge-neutral">
            {user.city} · Budget ₹{user.budget}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {messages.length > 0 && (
            <button
              className="btn btn-sm"
              onClick={() => setMessages([])}
              title="Start new conversation"
            >
              <RotateCcw size={12} /> New Chat
            </button>
          )}
          <button className="btn btn-sm" onClick={onOpenProfile}>
            Edit Profile
          </button>
        </div>
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="welcome-block">
            <div className="welcome-hero welcome-hero-visual">
              <div className="welcome-banner-media">
                <img
                  src="/images/hero-feast.jpg"
                  alt="Fresh Indian dishes ready to deliver"
                  className="welcome-banner-img"
                />
                <div className="welcome-banner-scrim" />
                <div className="welcome-banner-content">
                  <div className="welcome-banner-text">
                    <h2>
                      {suggestions ? `${suggestions.greeting}, ${user.name.split(' ')[0]}!` : `Hi ${user.name.split(' ')[0]}!`}
                    </h2>
                    <p>
                      Order in English or Hinglish — your <strong>{user.diet}</strong> diet
                      {user.allergens.length > 0 ? ` & no-${user.allergens.join('/')} preferences` : ''} are always protected.
                    </p>
                    {suggestions && (
                      <div className="welcome-weather-pill">
                        <CloudSun size={14} />
                        <span>
                          <strong>{suggestions.city}</strong> · {suggestions.weather.condition} ({suggestions.weather.temp_c}°C)
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="welcome-hero-art welcome-chef-badge">
                    <ChefCookingScene size={118} />
                  </div>
                </div>
              </div>

              {suggestions?.usual && (
                <div className="usual-banner">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <img
                      src={getCuisineImage(suggestions.usual.dish_name)}
                      alt={suggestions.usual.dish_name}
                      className="usual-thumb"
                    />
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Preference Memory · Your Usual
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        {suggestions.usual.dish_name} · ₹{suggestions.usual.unit_price}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {suggestions.usual.restaurant_name} · Ordered {suggestions.usual.order_count}× before
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      sendMessage(
                        `Order my usual: ${suggestions.usual!.dish_name} (${suggestions.usual!.dish_id}) from ${suggestions.usual!.restaurant_name}`
                      )
                    }
                  >
                    <Sparkles size={13} /> Order My Usual
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="section-eyebrow">Fresh From Today’s Kitchens</div>
              <DishMarqueeStrip onPick={(p) => void sendMessage(p)} />
            </div>

            <div>
              <div className="section-eyebrow">Explore by Craving</div>
              <div className="cuisine-showcase-grid">
                {CUISINE_CARDS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    className="cuisine-photo-card"
                    onClick={() => void sendMessage(c.prompt)}
                  >
                    <img src={c.image} alt={c.name} className="cuisine-photo-img" />
                    <div className="cuisine-photo-scrim" />
                    <span className="cuisine-eta-tag">{c.eta}</span>
                    <div className="cuisine-photo-caption">
                      <div className="cuisine-photo-name">{c.name}</div>
                      <div className="cuisine-photo-sub">{c.tagline}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {suggestions && suggestions.picks.length > 0 && (
              <div>
                <div className="section-eyebrow">
                  {suggestions.time_slot} Safe Picks in {suggestions.city}
                </div>
                <div className="suggestions-grid">
                  {suggestions.picks.map((pick) => (
                    <button
                      key={pick.dish_id}
                      className="suggestion-card suggestion-card-media"
                      onClick={() =>
                        sendMessage(
                          `Add ${pick.dish_name} (${pick.dish_id}) from ${pick.restaurant_name} and preview the order`
                        )
                      }
                    >
                      <img
                        src={getCuisineImage(`${pick.cuisine} ${pick.dish_name}`)}
                        alt={pick.dish_name}
                        className="suggestion-thumb"
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="suggestion-card-title">
                          {pick.dish_name}
                        </div>
                        <div className="suggestion-card-meta">
                          {pick.restaurant_name} · {pick.eta_minutes} min
                        </div>
                        <div className="suggestion-card-price">
                          <span>₹{pick.price}</span>
                          <span className="suggestion-add-cta">+ Preview</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Try Asking Genie (English &amp; Hinglish)
              </div>
              <div className="prompt-chips">
                {QUICK_PROMPTS.map((q) => (
                  <button key={q} className="prompt-chip" onClick={() => sendMessage(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`msg-row ${msg.role}`}>
              {msg.role === 'assistant' && msg.tools && msg.tools.length > 0 && (
                <div className="tool-trace-stack">
                  {msg.tools.map((t) => {
                    const isOpen = Boolean(expandedTools[t.id]);
                    return (
                      <div key={t.id} className={`tool-trace-card ${t.blocked ? 'blocked' : ''}`}>
                        <button
                          type="button"
                          className="tool-trace-header"
                          onClick={() =>
                            setExpandedTools((prev) => ({ ...prev, [t.id]: !prev[t.id] }))
                          }
                        >
                          <span className="tool-trace-left">
                            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <Wrench size={12} style={{ color: 'var(--accent)' }} />
                            <span>mcp:{t.name}</span>
                            {t.pending && <span className="badge badge-warn">running…</span>}
                            {!t.pending && t.blocked && (
                              <span className="badge badge-danger">
                                {t.guardrail_code || 'BLOCKED'}
                              </span>
                            )}
                            {!t.pending && !t.blocked && (
                              <span className="badge badge-veg">OK</span>
                            )}
                          </span>
                          {t.duration_ms !== undefined && (
                            <span style={{ fontSize: 11, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                              {t.duration_ms}ms
                            </span>
                          )}
                        </button>
                        {isOpen && (
                          <div className="tool-trace-body">
                            <div style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>Args</div>
                            <pre>{JSON.stringify(t.args, null, 2)}</pre>
                            {t.result !== undefined && (
                              <>
                                <div style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>Result</div>
                                <pre>{JSON.stringify(t.result, null, 2)}</pre>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className={msg.role === 'assistant' ? 'assistant-bubble-wrap' : undefined}>
                {msg.role === 'assistant' && (
                  <div className="genie-avatar-logo" aria-hidden="true">
                    <TwiggyLogo size={32} />
                  </div>
                )}
                <div className="msg-bubble">
                  {msg.role === 'assistant' ? (
                    msg.content ? (
                      <MarkdownText content={msg.content} />
                    ) : streaming ? (
                      <CookingLoader />
                    ) : (
                      ''
                    )
                  ) : (
                    msg.content
                  )}
                </div>
              </div>

              {msg.role === 'assistant' &&
                !streaming &&
                msg.id === messages[messages.length - 1]?.id &&
                !msg.orderId &&
                msg.tools?.some((t) => t.name === 'preview_order' && !t.blocked) && (
                  <div className="quick-confirm-bar">
                    <button
                      type="button"
                      className="btn btn-veg btn-sm"
                      onClick={() => void sendMessage('Yes, confirm and place the order')}
                    >
                      <Check size={13} /> Yes, Confirm &amp; Place Order
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void sendMessage('Make it two')}
                    >
                      Make it two
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void sendMessage('Swap that for something less spicy')}
                    >
                      Swap for less spicy
                    </button>
                  </div>
                )}

              {msg.orderId && ordersById[msg.orderId] && (
                <div style={{ marginTop: 10, width: '100%' }}>
                  <OrderTracker
                    order={ordersById[msg.orderId]}
                    compact
                    onUpdated={onOrderUpdated}
                  />
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="composer-wrap">
        <form
          className="composer-form"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
        >
          <input
            ref={inputRef}
            id="genie-chat-input"
            className="composer-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Press / to ask Genie… e.g. 'spicy veg under 300 in 30 mins'"
            aria-label="Ask Genie what you would like to order"
            disabled={streaming}
          />
          <button
            type="button"
            className={`btn btn-icon ${listening ? 'mic-active' : ''}`}
            onClick={toggleVoiceInput}
            title={listening ? 'Stop listening' : 'Voice order (Speech In)'}
            aria-label="Voice input"
          >
            {listening ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setSpeakReplies((v) => !v)}
            title={speakReplies ? 'Mute spoken replies' : 'Read Genie replies aloud (Speech Out)'}
            aria-label="Toggle voice output"
          >
            {speakReplies ? <Volume2 size={16} style={{ color: 'var(--accent)' }} /> : <VolumeX size={16} />}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={streaming || !input.trim()}
          >
            <Send size={15} />
            {streaming ? 'Working…' : 'Send'}
          </button>
        </form>
        <div className="composer-hint">
          <span>
            {voiceNote
              ? voiceNote
              : 'Genie previews every order and waits for your explicit "yes" before placing.'}
          </span>
          <span>Hot meals · Allergy &amp; diet protected</span>
        </div>
      </div>
    </section>
  );
};
