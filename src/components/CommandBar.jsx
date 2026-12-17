import { useEffect, useRef, useState } from 'react';
import { COMMAND_HELP } from '../writers/commands.js';
import { speechToCommand, speechRecognitionSupported } from '../writers/voice.js';

// Typed and spoken entry. Type a short command and press Enter (press / from
// anywhere to jump here), or tap the mic and say the play. Both end up as the
// same command, run by GameScreen's runCommand.

export default function CommandBar({ inputRef, rosters, onRun, disabled }) {
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState(null); // { ok, text }
  const [help, setHelp] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);
  const voiceOk = speechRecognitionSupported();
  // A voice result arrives after later renders; always run it against the
  // newest game screen, not the one that was current when listening began.
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const rostersRef = useRef(rosters);
  rostersRef.current = rosters;

  // Leaving the game (Exit, or an import that swaps the screen) ends any
  // listening, and a result that still arrives is dropped, so a play can
  // never land in a different game.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const r = recognitionRef.current;
      if (r) {
        r.onresult = null;
        r.onerror = null;
        r.onend = null;
        try {
          r.abort();
        } catch {
          // already stopped
        }
      }
    };
  }, []);

  const run = (command, heard) => {
    if (!mountedRef.current) return;
    const result = onRunRef.current(command);
    const prefix = heard ? `Heard "${heard}" → ${command}: ` : '';
    setFeedback({ ok: result.ok, text: prefix + (result.ok ? result.message : result.error) });
    if (result.ok) setText('');
    else setText(command);
  };

  const listen = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;
    recognition.onresult = (event) => {
      if (!mountedRef.current) return;
      const alternatives = Array.from(event.results[0] ?? []).map((a) => a.transcript);
      for (const heard of alternatives) {
        const parsed = speechToCommand(heard, rostersRef.current);
        if (parsed.ok) {
          run(parsed.command, heard);
          return;
        }
      }
      const heard = alternatives[0] ?? '';
      setFeedback({ ok: false, text: `Heard "${heard}": ${speechToCommand(heard, rostersRef.current).error}` });
    };
    recognition.onerror = (event) => setFeedback({ ok: false, text: `Voice: ${event.error === 'not-allowed' ? 'microphone access is off' : event.error}` });
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    setFeedback({ ok: true, text: 'Listening… say "home 44 three pointer" or "away 5 free throw made"' });
    recognition.start();
  };

  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) run(text.trim());
        }}
      >
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setText('');
              e.currentTarget.blur();
            }
          }}
          disabled={disabled}
          placeholder="h44 2 · a5 3 a12 · h21 m · ht d  (press / to type)"
          aria-label="Type a play"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-slate-200 px-3 font-mono text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-50"
        />
        <button type="submit" disabled={disabled} className="min-h-11 rounded-xl bg-slate-800 px-4 text-sm font-bold text-white disabled:opacity-40">
          ↵
        </button>
        {voiceOk && (
          <button
            type="button"
            disabled={disabled}
            onClick={listen}
            className={`min-h-11 rounded-xl px-3 text-sm font-bold disabled:opacity-40 ${listening ? 'bg-red-600 text-white' : 'border border-slate-300 text-slate-700'}`}
            title="Say the play"
          >
            {listening ? '● Stop' : '🎤 Voice'}
          </button>
        )}
        <button type="button" onClick={() => setHelp(!help)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-bold text-slate-700" aria-expanded={help}>
          ?
        </button>
      </form>
      {feedback && <p className={`mt-2 text-xs font-medium ${feedback.ok ? 'text-emerald-700' : 'text-red-600'}`}>{feedback.text}</p>}
      {help && (
        <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs md:grid-cols-2">
          {COMMAND_HELP.map(([cmd, meaning]) => (
            <div key={cmd} className="flex gap-3">
              <code className="w-40 shrink-0 font-mono font-bold text-slate-800">{cmd}</code>
              <span className="text-slate-600">{meaning}</span>
            </div>
          ))}
          <div className="flex gap-3">
            <code className="w-40 shrink-0 font-mono font-bold text-slate-800">space · / · ⌘Z</code>
            <span className="text-slate-600">Start/stop clock · type a play · undo</span>
          </div>
          <p className="text-slate-500 md:col-span-2">
            While a question is open (assist, block, rebound, steal), a matching command answers it: after h44 2, type h12 ast. Voice: say the team (home, away or a team
            name), the jersey and the play, like "home 44 layup assist 12".{!voiceOk && ' Voice entry needs Safari or Chrome.'}
          </p>
        </div>
      )}
    </div>
  );
}
