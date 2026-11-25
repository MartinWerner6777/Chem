import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Bot, Eye, KeyRound, Settings2, Square, Trash2, X } from 'lucide-react';
import type Anthropic from '@anthropic-ai/sdk';
import { useApp } from '../store/app';
import { moduleById } from '../modules/registry';
import { MODELS, SYSTEM_PROMPT, buildContext, clearConfig, describeError, isConfigured, loadConfig, makeClient, saveConfig, type AiConfig, type ModelId } from '../lib/ai/assistant';
import { Button, Field, Input, Select, cx } from './ui';

interface Msg {
  role: 'user' | 'assistant';
  text: string;
  /** context block that was sent with this user turn */
  context?: string;
  status?: 'streaming' | 'done' | 'refused' | 'error' | 'stopped';
  error?: string;
  model?: string;
}

const SUGGESTIONS: Record<string, string[]> = {
  molecule: ['Explain the key functional groups of this molecule', 'Which IR and ¹H NMR signals do you expect?', 'Suggest a synthesis route from common reagents'],
  predict: ['Interpret these ADME descriptors', 'Why might ESOL be off for this structure?', 'Which modification would lower logP?'],
  spectra: ['Assign the detected peaks to the structure', 'Which peaks do not fit the expected compound?', 'Is the baseline correction reasonable?'],
  stoich: ['Walk me through balancing a redox equation', 'How do I prepare 250 mL of 0.1 M NaOH?', 'Explain limiting reagent with an example'],
  lab: ['What are the safety points for a reflux setup?', 'Which glassware do I need for a steam distillation?'],
  periodic: ['Explain the trend in first ionisation energy across period 3', 'Why is the electron configuration of Cr unusual?'],
  process: ['Which lever matters most for green hydrogen cost?', 'What CO₂ price makes green H₂ competitive?', 'Compare PEM and alkaline electrolysers'],
  report: ['Summarise this session as a short lab note'],
};

/** Minimal, safe rendering for model text: code spans, bold and fenced blocks. No HTML injection. */
function RichText({ text }: { text: string }) {
  const blocks = text.split(/```/);
  return (
    <>
      {blocks.map((b, i) =>
        i % 2 === 1 ? (
          <pre key={i} className="my-1.5 overflow-x-auto rounded border border-line bg-bg p-2 font-mono text-[11.5px]">
            {b.replace(/^[a-z]*\n/, '')}
          </pre>
        ) : (
          <span key={i}>
            {b.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((s, j) =>
              s.startsWith('`') && s.endsWith('`') && s.length > 2 ? (
                <code key={j} className="rounded bg-panel-2 px-1 font-mono text-[11.5px] text-accent">
                  {s.slice(1, -1)}
                </code>
              ) : s.startsWith('**') && s.endsWith('**') && s.length > 4 ? (
                <strong key={j} className="font-semibold text-fg">
                  {s.slice(2, -2)}
                </strong>
              ) : (
                s
              ),
            )}
          </span>
        ),
      )}
    </>
  );
}

function Chip({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={cx(
        'h-6 rounded-full border px-2 text-[11px] transition-colors disabled:opacity-35',
        on ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

function Settings({ cfg, onSave, onClose }: { cfg: AiConfig; onSave: (c: AiConfig) => void; onClose?: () => void }) {
  const [draft, setDraft] = useState(cfg);
  const [mode, setMode] = useState<'key' | 'proxy'>(cfg.baseURL ? 'proxy' : 'key');
  const ok = mode === 'key' ? draft.apiKey.trim().startsWith('sk-') : /^https:\/\//.test(draft.baseURL.trim()) || /^http:\/\/localhost/.test(draft.baseURL.trim());
  return (
    <div className="space-y-3 p-3">
      <div className="inline-flex h-7 w-full rounded-md border border-line bg-bg p-0.5">
        {(['key', 'proxy'] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={cx('flex-1 rounded-[4px] text-[12px] font-medium', mode === m ? 'bg-panel-2 text-fg shadow-[inset_0_0_0_1px_var(--c-border-strong)]' : 'text-muted')}>
            {m === 'key' ? 'Own API key' : 'Backend proxy'}
          </button>
        ))}
      </div>
      {mode === 'key' ? (
        <>
          <Field label="Anthropic API key" hint="Starts with sk-ant. Create one in the Claude Console.">
            <Input type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value, baseURL: '' })} />
          </Field>
          <label className="flex items-start gap-2 text-[12px] text-muted">
            <input type="checkbox" className="mt-0.5 accent-[var(--c-accent)]" checked={draft.remember} onChange={(e) => setDraft({ ...draft, remember: e.target.checked })} />
            <span>Remember on this device. Off keeps the key only until this tab closes.</span>
          </label>
        </>
      ) : (
        <Field label="Proxy base URL" hint="An endpoint that speaks the Anthropic Messages API and adds the key server side.">
          <Input placeholder="https://api.example.org/anthropic" value={draft.baseURL} onChange={(e) => setDraft({ ...draft, baseURL: e.target.value, apiKey: '' })} />
        </Field>
      )}
      <Field label="Model">
        <Select value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value as ModelId })}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="rounded-md border border-line bg-panel-2 p-2.5 text-[11.5px] leading-relaxed text-muted">
        <p className="mb-1 font-medium text-fg">Privacy</p>
        <p>
          Messages and the context you enable are sent to Anthropic PBC in the USA, directly from your browser or via your proxy. Nothing passes through a ChemLab server. Anthropic processes API data under its commercial terms and data processing addendum. Do not send personal data or confidential research results.
        </p>
        <p className="mt-1">A key stored in the browser can be read by scripts on this origin. For shared deployments use the proxy.</p>
      </div>
      <div className="flex justify-between gap-2">
        <Button variant="ghost" icon={<Trash2 size={12} />} onClick={() => { clearConfig(); onSave({ apiKey: '', baseURL: '', model: draft.model, remember: false }); }}>
          Forget key
        </Button>
        <div className="flex gap-2">
          {onClose && <Button onClick={onClose}>Cancel</Button>}
          <Button variant="primary" disabled={!ok} onClick={() => onSave(mode === 'key' ? { ...draft, baseURL: '' } : { ...draft, apiKey: '' })}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function AIPanel() {
  const setAi = useApp((s) => s.setAi);
  const moduleId = useApp((s) => s.module);
  const molecule = useApp((s) => s.molecule);
  const spectrum = useApp((s) => s.spectrum);
  const notes = useApp((s) => s.moduleNotes);
  const [cfg, setCfg] = useState<AiConfig>(loadConfig);
  const [showSettings, setShowSettings] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [inc, setInc] = useState({ molecule: true, spectrum: true, module: true });
  const [peek, setPeek] = useState(false);
  const streamRef = useRef<{ abort: () => void } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const configured = isConfigured(cfg);
  const mod = moduleById(moduleId);
  const busy = msgs.some((m) => m.status === 'streaming');

  const context = useMemo(
    () => buildContext({ module: { id: moduleId, label: mod.label }, molecule, spectrum, note: notes[moduleId] }, inc),
    [moduleId, mod.label, molecule, spectrum, notes, inc],
  );

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [msgs]);

  useEffect(() => () => streamRef.current?.abort(), []);

  const patchLast = (p: Partial<Msg> | ((m: Msg) => Partial<Msg>)) =>
    setMsgs((all) => {
      const copy = all.slice();
      const last = copy[copy.length - 1];
      copy[copy.length - 1] = { ...last, ...(typeof p === 'function' ? p(last) : p) };
      return copy;
    });

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy || !configured) return;
    setInput('');
    const history = msgs.filter((m) => m.status !== 'error' && m.text);
    const userMsg: Msg = { role: 'user', text: q, context };
    setMsgs([...msgs, userMsg, { role: 'assistant', text: '', status: 'streaming' }]);

    // Context travels with the newest user turn only, so it always reflects the current workspace
    const apiMessages: Anthropic.Beta.BetaMessageParam[] = [
      ...history.map((m) => ({ role: m.role, content: m.text })),
      { role: 'user', content: `<workspace_context>\n${context}\n</workspace_context>\n\n${q}` },
    ];

    try {
      const client = makeClient(cfg);
      const direct = !cfg.baseURL.trim();
      const stream = client.beta.messages.stream({
        model: cfg.model,
        max_tokens: 64000,
        system: SYSTEM_PROMPT,
        messages: apiMessages,
        // Server side refusal fallback. Only on the first party API, proxies may not forward betas.
        ...(direct ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      });
      streamRef.current = stream;
      stream.on('text', (delta) => patchLast((m) => ({ text: m.text + delta })));
      const final = await stream.finalMessage();
      patchLast({ status: final.stop_reason === 'refusal' ? 'refused' : 'done', model: final.model });
    } catch (e) {
      const aborted = (e as Error)?.name === 'APIUserAbortError' || /abort/i.test((e as Error)?.message ?? '');
      patchLast(aborted ? { status: 'stopped' } : { status: 'error', error: describeError(e) });
    } finally {
      streamRef.current = null;
    }
  }

  const save = (c: AiConfig) => {
    if (isConfigured(c)) saveConfig(c);
    setCfg(c);
    setShowSettings(false);
  };

  return (
    <aside className="flex h-full w-full max-w-[400px] print:hidden min-w-[320px] shrink-0 flex-col border-l border-line bg-panel max-[1680px]:fixed max-[1680px]:inset-y-0 max-[1680px]:right-0 max-[1680px]:z-40 max-[1680px]:shadow-[-12px_0_40px_rgba(0,0,0,0.35)]" aria-label="Assistant">
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Bot size={15} className="text-accent" />
          <span className="text-[13px] font-semibold">Assistant</span>
          {configured && <span className="truncate text-[11px] text-faint">{MODELS.find((m) => m.id === cfg.model)?.label}</span>}
        </div>
        <div className="flex items-center gap-0.5">
          {msgs.length > 0 && (
            <Button size="icon" variant="ghost" title="Clear conversation" onClick={() => { streamRef.current?.abort(); setMsgs([]); }}>
              <Trash2 size={13} />
            </Button>
          )}
          {configured && (
            <Button size="icon" variant="ghost" title="Settings" onClick={() => setShowSettings((v) => !v)}>
              <Settings2 size={14} />
            </Button>
          )}
          <Button size="icon" variant="ghost" title="Close (Ctrl+J)" onClick={() => setAi(false)}>
            <X size={14} />
          </Button>
        </div>
      </header>

      {!configured || showSettings ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!configured && (
            <div className="border-b border-line p-4">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-panel-2">
                <KeyRound size={16} className="text-accent" />
              </div>
              <p className="text-[13px] font-medium">Connect Claude to use the assistant</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                The assistant answers with your current molecule, spectrum and module state as context. It needs your own Anthropic API key or a backend proxy. Without one it stays off, it never shows placeholder answers.
              </p>
            </div>
          )}
          <Settings cfg={cfg} onSave={save} onClose={configured ? () => setShowSettings(false) : undefined} />
        </div>
      ) : (
        <>
          <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {msgs.length === 0 && (
              <div className="space-y-2">
                <p className="text-[12px] text-muted">Ask about what you are working on in {mod.label}.</p>
                {(SUGGESTIONS[moduleId] ?? []).map((s) => (
                  <button key={s} onClick={() => send(s)} className="block w-full rounded-md border border-line bg-panel-2 px-2.5 py-2 text-left text-[12px] text-muted transition-colors hover:border-line-strong hover:text-fg">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {msgs.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="ml-6 rounded-lg border border-line bg-panel-2 px-3 py-2 text-[12.5px] whitespace-pre-wrap">
                  {m.text}
                </div>
              ) : (
                <div key={i} className="text-[12.5px] leading-relaxed whitespace-pre-wrap text-fg/90">
                  <RichText text={m.text} />
                  {m.status === 'streaming' && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-accent align-middle" />}
                  {m.status === 'refused' && <p className="mt-1 rounded border border-warn/40 px-2 py-1 text-[11.5px] text-warn">Claude declined this request. Rephrase it or ask something else.</p>}
                  {m.status === 'stopped' && <p className="mt-1 text-[11px] text-faint">Stopped</p>}
                  {m.status === 'error' && <p className="rounded border border-err/40 px-2 py-1 text-[11.5px] text-err">{m.error}</p>}
                  {m.status === 'done' && m.model && m.model !== cfg.model && <p className="mt-1 text-[10.5px] text-faint">Answered by {m.model}</p>}
                </div>
              ),
            )}
          </div>

          <div className="shrink-0 border-t border-line p-2.5">
            <div className="mb-2 flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[11px] text-faint">Context</span>
              <Chip on={inc.molecule && !!molecule} disabled={!molecule} onClick={() => setInc({ ...inc, molecule: !inc.molecule })}>
                {molecule ? molecule.name.slice(0, 18) : 'No molecule'}
              </Chip>
              <Chip on={inc.spectrum && !!spectrum?.peaks.length} disabled={!spectrum?.peaks.length} onClick={() => setInc({ ...inc, spectrum: !inc.spectrum })}>
                Spectrum
              </Chip>
              <Chip on={inc.module && !!notes[moduleId]} disabled={!notes[moduleId]} onClick={() => setInc({ ...inc, module: !inc.module })}>
                Module
              </Chip>
              <button className="ml-auto text-faint hover:text-fg" title="Show exactly what is sent" onClick={() => setPeek((v) => !v)} aria-pressed={peek}>
                <Eye size={13} />
              </button>
            </div>
            {peek && <pre className="mb-2 max-h-40 overflow-auto rounded border border-line bg-bg p-2 font-mono text-[10.5px] whitespace-pre-wrap text-muted">{context}</pre>}
            <form
              className="flex items-end gap-1.5 rounded-lg border border-line bg-bg p-1.5 focus-within:border-accent/60"
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                rows={Math.min(6, Math.max(1, input.split('\n').length))}
                placeholder="Ask about this molecule, spectrum or calculation"
                className="min-h-[28px] flex-1 resize-none bg-transparent px-1.5 py-1 text-[12.5px] placeholder:text-faint focus:outline-none"
                aria-label="Message"
              />
              {busy ? (
                <Button type="button" size="icon" variant="default" title="Stop" onClick={() => streamRef.current?.abort()}>
                  <Square size={12} />
                </Button>
              ) : (
                <Button type="submit" size="icon" variant="primary" disabled={!input.trim()} title="Send (Enter)">
                  <ArrowUp size={14} />
                </Button>
              )}
            </form>
          </div>
        </>
      )}
    </aside>
  );
}
