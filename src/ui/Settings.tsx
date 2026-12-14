import { useEffect, useRef } from 'react';
import { t, type Lang } from '../i18n';
import { LangToggle } from './Screens';

interface SettingsProps {
  lang: Lang;
  muted: boolean;
  shakeEnabled: boolean;
  onLang: (lang: Lang) => void;
  onMute: () => void;
  onShake: (enabled: boolean) => void;
  onClose: () => void;
}

function Switch({ label, enabled, onToggle }: { label: string; enabled: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={enabled} onClick={onToggle}
      className="flex w-full items-center justify-between gap-4 border-b border-white/10 py-4 text-left text-sm font-semibold text-slate-100 hover:text-cyan-200">
      {label}
      <span className={`flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 ${enabled ? 'border-cyan-300/60 bg-cyan-300/25' : 'border-slate-500 bg-slate-800'}`}>
        <span className={`h-4 w-4 rounded-full motion-safe:transition-transform ${enabled ? 'translate-x-5 bg-cyan-200' : 'bg-slate-400'}`} />
      </span>
    </button>
  );
}

export function Settings({ lang, muted, shakeEnabled, onLang, onMute, onShake, onClose }: SettingsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="settings-title" onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="glass anim-in m-auto max-h-[92dvh] w-[min(24rem,92vw)] overflow-y-auto rounded-3xl border border-cyan-300/25 p-6 text-slate-100 backdrop:bg-[#030813]/80 backdrop:backdrop-blur-sm">
      <h2 id="settings-title" className="font-display mb-2 text-xl font-black tracking-wider text-cyan-100">{t(lang, 'settings')}</h2>
      <Switch label={t(lang, 'screenShake')} enabled={shakeEnabled} onToggle={() => onShake(!shakeEnabled)} />
      <Switch label={t(lang, 'sound')} enabled={!muted} onToggle={onMute} />
      <div className="flex items-center justify-between gap-2 py-4">
        <span className="text-sm font-semibold">{t(lang, 'language')}</span>
        <LangToggle lang={lang} onChange={onLang} />
      </div>
      <button onClick={onClose} className="mt-2 w-full rounded-xl border border-cyan-300/50 bg-cyan-400/15 py-3 font-display text-sm font-bold tracking-widest text-cyan-100 hover:bg-cyan-400/25">
        {t(lang, 'done')}
      </button>
    </dialog>
  );
}
