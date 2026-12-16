import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { codeOf } from '../account/api';
import type { CloudSave } from '../account/sync';
import { t, type Lang } from '../i18n';
import { LangToggle } from './Screens';
import { ProfileVisibilitySetting } from './ProfileVisibilitySetting';

interface SettingsProps {
  lang: Lang;
  muted: boolean;
  shakeEnabled: boolean;
  cloud?: CloudSave | null;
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

const idle = () => () => {};
const noStatus = () => null;

export function Settings({ lang, muted, shakeEnabled, cloud, onLang, onMute, onShake, onClose }: SettingsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const snapshot = cloud?.snapshot ?? noStatus;
  const view = useSyncExternalStore(cloud?.subscribe ?? idle, snapshot, snapshot);
  const [updating, setUpdating] = useState(false);
  const [visibilityFailed, setVisibilityFailed] = useState(false);
  const changing = useRef(false);
  const ru = lang === 'ru';

  useEffect(() => {
    if (!cloud) return;
    let active = true;
    const syncVisibility = () => {
      void cloud.refreshProfileOptions().catch(error => {
        if (active && codeOf(error) === 'expired') cloud.expire();
      });
    };
    syncVisibility();
    window.addEventListener('focus', syncVisibility);
    return () => { active = false; window.removeEventListener('focus', syncVisibility); };
  }, [cloud]);

  async function changeVisibility(enabled: boolean) {
    if (!cloud || changing.current) return;
    changing.current = true;
    setUpdating(true);
    setVisibilityFailed(false);
    try { await cloud.setProfileVisibility(enabled); }
    catch (error) {
      if (codeOf(error) === 'expired') cloud.expire();
      else setVisibilityFailed(true);
    } finally { changing.current = false; setUpdating(false); }
  }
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
      {cloud && view?.status !== 'expired' && <ProfileVisibilitySetting lang={lang} mode="settings"
        enabled={cloud.profilePublic} onChange={changeVisibility} disabled={updating} />}
      {cloud && view?.status === 'expired' && <p className="py-2 text-xs text-amber-200" role="status">
        {ru ? 'Войди снова, чтобы изменить видимость профиля.' : 'Sign in again to change profile visibility.'}
      </p>}
      {visibilityFailed && <p className="py-2 text-xs text-rose-200" role="alert">
        {ru ? 'Не удалось сохранить видимость профиля.' : 'Could not save profile visibility.'}
      </p>}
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
