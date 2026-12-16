import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { AccountError, api, codeOf } from '../account/api';
import { copy, problem } from '../account/copy';
import { blankProgress, hasProgress, isCosmeticTitle, loginPattern, maxSaveBytes, passwordMax, passwordMin,
  preserveWinter, readProgress, type CosmeticTitle, type Progress } from '../account/progress';
import { CloudSave } from '../account/sync';
import { t, type Lang } from '../i18n';
import { accountSite, importProgress, pages, transferUrl } from '../account/migration';
import { sameReset, type Meta } from '../game/meta';
import { importGuest } from '../game/storage';
import { ProfileStats, ProfileRuns } from '../ProfileStats';
import { ProfileAwards } from '../ProfileAwards';
import { ProfileTitlePicker } from '../ProfileTitlePicker';
import { TitleText } from '../TitleText';
import '../profile-shell.css';

interface Props {
  lang: Lang;
  cloud: CloudSave | null;
  available: boolean;
  guest: Progress;
  onSwitch: (next: CloudSave | null) => void;
  onProfileChange: (meta: Meta) => void;
  onClose: () => void;
}

const idle = () => () => {};
const noStatus = () => null;
function useProfileStatus(cloud: CloudSave | null) {
  const snapshot = cloud?.snapshot ?? noStatus;
  return useSyncExternalStore(cloud?.subscribe ?? idle, snapshot, snapshot);
}
const primary = 'w-full rounded-xl border border-cyan-300/45 bg-cyan-400/15 px-3 py-3 text-sm font-bold tracking-wide text-cyan-100 transition hover:bg-cyan-400/25 disabled:opacity-50';
const secondary = 'w-full rounded-xl border border-white/15 bg-white/[0.03] px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50';
const field = 'mt-1.5 block w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-3 text-base text-white outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/15';

const cosmeticNames = {
  ru: { admin: 'Админ', creator: 'Создатель', beta: 'Beta' },
  en: { admin: 'Admin', creator: 'Creator', beta: 'Beta' },
};
const cosmeticVariants = ['admin', 'creator', 'beta'] as const satisfies readonly CosmeticTitle[];

function ProfileIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M12 1.8 21 7v10l-9 5.2L3 17V7Z" strokeLinejoin="round" />
    <circle cx="12" cy="9.5" r="2.8" />
    <path d="M6.5 18a5.6 4.5 0 0 1 11 0" />
  </svg>;
}

export function ProfileButton({ lang, cloud, open }: Pick<Props, 'lang' | 'cloud'> & { open: () => void }) {
  const view = useProfileStatus(cloud);
  const c = copy(lang);
  const meta = cloud?.progress?.meta;
  const cosmetic = cloud?.cosmetics?.title ?? undefined;
  const title = cosmetic ? cosmeticNames[lang][cosmetic] : meta?.winter2026 && meta.winterTitle ? c.winterTitle : null;
  return <button type="button" onClick={open} className="flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-cyan-300/20 bg-cyan-300/5 px-4 py-2 text-sm text-cyan-100 transition hover:border-cyan-300/50 hover:bg-cyan-400/10">
    <ProfileIcon />
    <span className="min-w-0 max-w-40 truncate font-bold"><TitleText variant={cosmetic}>{cloud?.user.login ?? c.account}</TitleText></span>
    {title && <span className={'rounded-full border px-2 py-0.5 text-xs font-semibold ' +
      (cosmetic ? 'border-white/20 bg-white/5' : 'border-amber-300/30 bg-amber-300/10 text-amber-100')}><TitleText variant={cosmetic}>{title}</TitleText></span>}
    {view && <span className={'text-xs ' + (view.status === 'synced' ? 'text-emerald-300' : 'text-amber-200')}>{c[view.status]}</span>}
  </button>;
}

function Summary({ lang, data, label }: { lang: Lang; data: Progress; label: string }) {
  const c = copy(lang);
  const ranks = Object.values(data.meta.upgrades).reduce((a,b) => a+b, 0);
  return <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
    <h3 className="mb-2 truncate text-sm font-bold text-cyan-200">{label}</h3>
    <dl className="grid grid-cols-2 gap-3">
      {([[c.coins, data.meta.coins], [c.best, data.best], [c.upgrades, ranks], [c.rerolls, data.meta.rerollStock]] as const).map(([name,value]) =>
        <div key={name}><dt className="text-xs text-slate-400">{name}</dt>
          <dd className="tnum break-all text-base font-bold text-white">{value.toLocaleString(lang)}</dd></div>)}
    </dl>
  </div>;
}

function download(progress: Progress) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(progress)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'polygon-siege-save.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function AccountDialog({ lang, cloud, available, guest, onSwitch, onProfileChange, onClose }: Props) {
  const c = copy(lang);
  const dialog = useRef<HTMLDialogElement>(null);
  const view = useProfileStatus(cloud);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState(cloud?.user.login ?? '');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  const [showSaves, setShowSaves] = useState(false);
  const [imported, setImported] = useState<Progress | null>(null);
  const source = useRef<Window | null>(null);
  const [waiting, setWaiting] = useState(false);
  const ru = lang === 'ru';
  const fromPages = location.href === transferUrl;
  const onServer = location.origin === accountSite && available;
  const current = cloud?.progress ?? guest;
  const setup = cloud && !cloud.progress;
  const oldShop = !setup && !!(imported && current.meta.lastReset && !sameReset(current.meta, imported.meta));
  const expired = view?.status === 'expired';
  const registration = mode === 'register';
  useEffect(() => {
    if (!onServer) return;
    const receive = (event: MessageEvent) => {
      if (!source.current || event.source !== source.current || event.origin !== pages.origin ||
          event.data?.type !== 'polygon-siege-save-v1') return;
      const save = readProgress(event.data.progress);
      if (!save) { setError('badSave'); return; }
      source.current.close();
      source.current = null;
      setError('');
      setWaiting(false);
      setImported(save);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onServer]);
  useEffect(() => {
    const modal = dialog.current!;
    const opener = document.activeElement;
    modal.showModal();
    return () => {
      modal.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!cloud) return;
    let active = true;
    const refresh = () => {
      void cloud.refreshProfileOptions().catch(error => {
        if (active && codeOf(error) === 'expired') cloud.expire();
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [cloud]);

  async function act(work: () => Promise<void>) {
    if (busy) return;
    setError(''); setChecked(false); setBusy(true);
    try { await work(); }
    catch (e) {
      if (cloud && codeOf(e) === 'expired') cloud.expire();
      else setError(codeOf(e));
    }
    finally { setBusy(false); }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const login = username.trim().normalize('NFKC');
    const password = String(form.get('password') ?? '');
    if (!loginPattern.test(login)) return setError('badLogin');
    if (Array.from(password).length < passwordMin || Array.from(password).length > passwordMax) return setError('badPassword');
    if (registration && password !== form.get('again')) return setError('mismatch');
    void act(async () => {
      const account = await api.authenticate(mode, { login, password, remember: form.has('remember') });
      try {
        const session = await api.session();
        if (session.user.id !== account.user.id) throw new AccountError('different');
        onSwitch(new CloudSave(session));
      } catch (e) {
        if (codeOf(e) === 'expired') throw new AccountError('blocked');
        throw e;
      }
    });
  }

  async function readFile(file: File) {
    if (file.size > maxSaveBytes) throw new AccountError('fileTooLarge');
    const text = await file.text();
    let data: Progress | null;
    try { data = readProgress(JSON.parse(text)); }
    catch { throw new AccountError('badSave'); }
    if (!data) throw new AccountError('badSave');
    setImported(data);
  }

  function begin(data: Progress) {
    if (!cloud || cloud.progress) return;
    const valid = readProgress(data);
    if (!valid) return setError('badSave');
    cloud.change(valid);
    onSwitch(cloud);
  }

  function useImport(data: Progress) {
    if (cloud?.dirty) return setError('unsynced');
    if (oldShop) return setError('badSave');
    const chosen = setup ? data : importProgress(current, data);
    if (cloud) {
      if (setup) begin(chosen);
      else { cloud.change(chosen); onSwitch(cloud); }
    } else {
      if (!importGuest(chosen.meta, chosen.scores, chosen.best)) return setError('storage');
      onSwitch(null);
    }
    if (location.hash === '#from-pages') history.replaceState(null, '', location.pathname);
  }

  function logout() {
    if (!cloud) return;
    void act(async () => {
      if (cloud.dirty) await cloud.flush();
      if (cloud.dirty) throw new AccountError('unsynced');
      await api.logout(cloud.user.id);
      onSwitch(null);
    });
  }

  function sync() {
    if (!cloud) return;
    void act(async () => {
      if (cloud.dirty) {
        await cloud.flush();
        if (cloud.dirty && cloud.snapshot().status === 'offline') throw new AccountError('unavailable');
        return;
      }
      const latest = await api.session();
      if (latest.user.id !== cloud.user.id) throw new AccountError('different');
      if (latest.revision !== cloud.snapshotRevision || cloud.snapshot().status === 'offline') onSwitch(new CloudSave(latest));
      else setChecked(true);
    });
  }

  const exportButton = (data: Progress) => <button type="button" className={secondary} onClick={() => download(data)}>{c.export}</button>;
  const loadSave = <div className="space-y-2 rounded-xl border border-cyan-300/15 p-3">
    {onServer && <button type="button" className={secondary} onClick={() => {
      source.current = window.open(transferUrl, '_blank');
      setWaiting(true);
    }}>{ru ? 'Перенести с GitHub Pages' : 'Transfer from GitHub Pages'}</button>}
    {waiting && <p className="text-xs text-slate-300">{ru
      ? 'Подтверди перенос в старой вкладке. Если она не открылась, скачай там файл и загрузи его здесь.'
      : 'Confirm in the old tab. If it did not open, download the old save and load it here.'}
      {' '}<a className="text-cyan-200 underline" href={transferUrl} target="_blank" rel="noopener noreferrer">GitHub Pages</a>
    </p>}
    <label className={secondary + ' block cursor-pointer text-center focus-within:ring-2 focus-within:ring-cyan-300'}>{c.fromFile}
      <input type="file" accept=".json,application/json" className="sr-only" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (file) void act(() => readFile(file));
      }} />
    </label>
  </div>;
  // Keep the native dialog mounted when switching between profile, import,
  // conflicts and session recovery, so browser focus trapping stays intact.
  if (available && cloud?.progress && !imported && !expired && view && !view.conflict) {
    const meta = current.meta;
    const cosmetics = cloud.cosmetics;
    const cosmetic = cosmetics?.title ?? undefined;
    const equipped = !!(meta.winter2026 && meta.winterTitle);
    const titleOptions = [
      { value: '', label: c.noTitle },
      ...(meta.winter2026 ? [{ value: 'winter', label: c.winterTitle }] : []),
      ...(cosmetics ? cosmeticVariants.map(variant => ({ value: variant, variant, label: cosmeticNames[lang][variant] })) : []),
    ];
    const changeTitle = async (value: string) => {
      if (isCosmeticTitle(value)) {
        await cloud.selectCosmeticTitle(value);
        return;
      }
      if (cloud.cosmetics?.title) await cloud.selectCosmeticTitle(null);
      const enabled = value === 'winter';
      const latest = cloud.progress?.meta;
      if (!latest?.winter2026 || enabled === !!latest.winterTitle) return;
      const next = { ...latest };
      if (enabled) next.winterTitle = true;
      else delete next.winterTitle;
      onProfileChange(next);
    };
    const savesLabel = ru ? 'Синхронизация и сохранения' : 'Sync and saves';
    const state = view.status === 'synced' ? 'ok' : view.status === 'saving' ? 'busy' : 'error';
    return <dialog ref={dialog} aria-labelledby="account-title" className="ps-profile-overlay"
      onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={e => { if (!busy && e.target === e.currentTarget) onClose(); }}>
      <div className="ps-profile">
        <header className="ps-profile-head">
          <ProfileIcon />
          <h2 id="account-title">{c.title}</h2>
          <button type="button" className="ps-profile-close" disabled={busy} onClick={onClose} aria-label={c.close}>×</button>
        </header>
        <div className="ps-profile-identity">
          <div className="ps-profile-avatar" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
              <path d="M20 2h24l18 18v24L44 62H20L2 44V20Z" />
            </svg>
          </div>
          <div className="ps-profile-name">
            <h3><TitleText variant={cosmetic}>{cloud.user.login}</TitleText></h3>
            {titleOptions.length > 1 ? <ProfileTitlePicker label={c.titleChoice} description={cloud.profilePublic
                ? (ru ? 'В публичном профиле виден только выбранный титул.' : 'Only your selected title appears on the public profile.')
                : c.privateTitle} disabled={busy}
              options={titleOptions} value={cosmetic ?? (equipped ? 'winter' : '')}
              onChange={value => {
                if (cosmetics) return act(() => changeTitle(value));
                return changeTitle(value);
              }} /> : <p className="mt-1 text-sm text-slate-400">{c.noTitle}</p>}
          </div>
          <button type="button" className="ps-profile-sync" data-state={state} aria-expanded={showSaves}
            aria-controls="profile-saves" title={savesLabel} disabled={busy}
            onClick={() => setShowSaves(value => !value)}>
            <span aria-live="polite">{c[view.status]}</span>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor">
              <path d={showSaves ? 'm3 10 5-5 5 5' : 'm3 6 5 5 5-5'} strokeWidth="1.5" />
            </svg>
          </button>
        </div>
        <fieldset id="profile-saves" hidden={!showSaves} disabled={busy}
          className="mb-4 min-w-0 space-y-3 rounded-xl border border-cyan-300/15 p-3">
          <legend className="px-2 text-sm text-cyan-200">{savesLabel}</legend>
          <p className="text-xs text-slate-300">{c.saved} · {view.updatedAt ? new Date(view.updatedAt).toLocaleString(lang) : c.never}</p>
          <p className="text-sm text-slate-300">{c.ready}</p>
          <button className={primary} onClick={sync}>{busy ? c.waiting : checked ? c.upToDate : c.sync}</button>
          {loadSave}
          {exportButton(current)}
        </fieldset>
        <ProfileStats lang={lang} data={current} />
        <ProfileAwards lang={lang} meta={meta} cosmetics={!!cosmetics} />
        <ProfileRuns lang={lang} data={current} />
        <section className="mb-4 rounded-xl border border-cyan-300/20 bg-cyan-900/10 px-4 py-3" aria-labelledby="profile-visibility-label">
          <div className="flex items-center justify-between gap-3">
            <h3 id="profile-visibility-label" className="text-sm font-bold text-cyan-100">{ru ? 'Публичный профиль' : 'Public profile'}</h3>
            <button type="button" role="switch" aria-checked={cloud.profilePublic}
              aria-labelledby="profile-visibility-label" aria-describedby="profile-visibility-details"
              aria-disabled={busy || undefined}
              onClick={() => { if (!busy) void act(() => cloud.setProfileVisibility(!cloud.profilePublic)); }}
              className={'min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold ' +
                (cloud.profilePublic ? 'border-cyan-300/55 bg-cyan-300/15 text-cyan-100' :
                  'border-slate-400/40 bg-slate-950/60 text-slate-200')}>
              {cloud.profilePublic ? (ru ? 'Включён' : 'On') : (ru ? 'Выключен' : 'Off')}
            </button>
          </div>
          <p id="profile-visibility-details" className="!mt-1 text-xs leading-relaxed text-slate-300">
            {ru
              ? 'Если включить, любой сможет увидеть выбранный титул, значки наград и до трёх лучших забегов из личной истории, пока ты в топ-100. Монеты, остальные титулы и настройки скрыты. Показ можно выключить в любой момент.'
              : 'When enabled, anyone can see your selected title, award badges and up to three best runs from your personal history while you’re in the top 100. Coins, other titles and settings are hidden. Turn it off at any time.'}
          </p>
        </section>
        {error && <p role="alert" className="mt-3 text-sm text-rose-300">{problem(lang, error)}</p>}
        {error === 'different' && <button className={secondary + ' mt-3'} onClick={() => onSwitch(null)}>{c.returnGuest}</button>}
        <footer className="ps-profile-foot">
          <button type="button" className="ps-profile-signout" disabled={busy} onClick={logout}>{c.logout}</button>
          <button type="button" className="ps-profile-done" disabled={busy} onClick={onClose}>{ru ? 'Готово' : 'Done'}</button>
        </footer>
      </div>
    </dialog>;
  }

  return <dialog ref={dialog} aria-labelledby="account-title" onCancel={e => { e.preventDefault(); if (!busy && !setup) onClose(); }}
    className="glass anim-in scroll-thin m-auto max-h-[92dvh] w-[min(26rem,94vw)] overflow-y-auto rounded-3xl border border-cyan-300/25 p-5 text-slate-100 backdrop:bg-[#030813]/85 backdrop:backdrop-blur-sm sm:p-6">
    <header className="mb-4 flex items-center justify-between gap-2">
      <h2 id="account-title" className="flex min-w-0 items-center gap-2.5 text-xl font-bold text-cyan-100">
        <span className="rounded-xl border border-cyan-300/25 bg-cyan-300/10 p-2 text-cyan-300"><ProfileIcon /></span>
        <span className="truncate">{cloud?.user.login || c.title}</span>
      </h2>
      {!setup && <button className="h-9 w-9 shrink-0 rounded-xl bg-white/5 text-xl text-slate-300 hover:bg-white/15" disabled={busy} onClick={onClose} aria-label={c.close}>×</button>}
    </header>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      {!available ? <>
        <p className="text-sm leading-relaxed text-slate-300">{fromPages ?
          (ru ? 'Сверь прогресс и отправь копию в игру на Railway. Исходное сохранение останется здесь. Можно также скачать файл.' :
            'Check your save and send a copy to the game on Railway. The original stays here. You can also download a file.') : c.localOnly}</p>
        <Summary lang={lang} data={guest} label={c.guest} />
        {fromPages && window.opener && hasProgress(guest) && <button className={primary} onClick={() => {
          window.opener.postMessage({ type: 'polygon-siege-save-v1', progress: guest }, accountSite);
        }}>{ru ? 'Отправить копию в игру' : 'Send a copy to the game'}</button>}
        {fromPages && !hasProgress(guest) && <p className="text-xs text-amber-200">{ru
          ? 'Нет сохранения. Открой эту страницу на прежнем устройстве и в том же браузере.'
          : 'No save found. Open this page in the original browser on the same device.'}</p>}
        {exportButton(guest)}
        {accountSite && <a className={primary + ' block text-center'} href={accountSite} target="_blank" rel="noopener noreferrer">{c.openSite}</a>}
      </> : imported && !expired && !view?.conflict ? <>
        <Summary data={imported} label={ru ? 'Выбранное сохранение' : 'Selected save'} lang={lang} />
        {!setup && hasProgress(current) && <>
          <Summary data={current} label={cloud ? c.progress : c.guest} lang={lang} />
          <p className="text-sm text-amber-200">{ru ?
            'Монеты, жетоны и покупки заменятся выбранными. Останутся десять лучших личных результатов из обеих копий. Скачай резервную копию перед заменой.' :
            'Coins, tokens and purchases will be replaced. The ten best personal scores from both saves will remain. Download a backup first.'}</p>
          {exportButton(current)}
        </>}
        <p className="text-xs text-slate-300">{ru ? 'Старые рекорды останутся личными.' : 'Old scores stay private.'}</p>
        {oldShop && <p role="alert" className="text-sm text-amber-200">{ru
          ? 'У этой копии другая история сбросов. Чтобы не восстановить отданные покупки, выбери файл после последнего сброса.'
          : 'This save has a different reset history. Choose a file from after your latest reset to avoid restoring surrendered purchases.'}</p>}
        <button className={primary} disabled={oldShop} onClick={() => useImport(imported)}>{cloud ? c.useFile : (ru ? 'Сохранить для гостя на этом устройстве' : 'Save as guest on this device')}</button>
        <button className={secondary} onClick={() => setImported(null)}>{ru ? 'Отмена' : 'Cancel'}</button>
      </> : !cloud || expired ? <>
        {!expired && location.hash === '#from-pages' && loadSave}
        {!expired && <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1">
          {(['login','register'] as const).map(m => <button type="button" key={m} aria-pressed={mode === m}
            onClick={() => { setMode(m); setError(''); setShow(false); }}
            className={'rounded-lg py-2 text-sm font-bold transition ' + (mode === m ? 'bg-cyan-300/15 text-cyan-100' : 'text-slate-400 hover:text-white')}>{c[m]}</button>)}
        </div>}
        <p className="text-sm leading-relaxed text-slate-300">{expired ? c.loginAgain : c.guestInfo}</p>
        <form key={mode} method="post" onSubmit={submit} className="space-y-3">
          <label className="block text-sm font-semibold">{c.username}
            <input name="username" required readOnly={expired} autoComplete="username" autoCapitalize="off" spellCheck={false}
              value={username} maxLength={40} onChange={e => setUsername(e.target.value)} className={field} />
            {registration && <span className="mt-1.5 block text-xs font-normal text-slate-400">{c.loginHint}</span>}
          </label>
          <div className="relative">
            <label className="block text-sm font-semibold">{c.password}
              <input name="password" required type={show ? 'text' : 'password'} autoComplete={registration ? 'new-password' : 'current-password'}
                maxLength={256} className={field + ' pr-12'} />
            </label>
            <button type="button" className="absolute bottom-1 right-1 rounded-lg p-2.5 text-cyan-200" aria-label={show ? c.shown : c.hidden} aria-pressed={show} onClick={() => setShow(!show)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3" />{show && <path d="M3 3 21 21"/>}
              </svg>
            </button>
          </div>
          {registration && <label className="block text-sm font-semibold">{c.again}
            <input name="again" required type={show ? 'text' : 'password'} autoComplete="new-password" maxLength={256} className={field} />
            <span className="mt-1.5 block text-xs font-normal text-slate-400">{c.passwordHint}</span>
          </label>}
          <label className="flex items-center gap-2 py-1 text-sm text-slate-200">
            <input type="checkbox" name="remember" defaultChecked className="h-4 w-4 accent-cyan-300" />{c.remember}
          </label>
          <button type="submit" className={primary}>{busy ? c.waiting : c[mode]}</button>
        </form>
        {expired && <button className={secondary} onClick={() => onSwitch(null)}>{c.returnGuest}</button>}
        {!expired && hasProgress(guest) && exportButton(guest)}
        {!expired && location.hash !== '#from-pages' && loadSave}
      </> : setup ? <>
        <h3 className="text-lg font-bold">{c.transfer}</h3>
        <p className="text-sm text-slate-300">{c.transferInfo}</p>
        {hasProgress(guest) && <>
          <Summary data={guest} label={c.guest} lang={lang} />
          <button className={primary} onClick={() => begin(guest)}>{c.import}</button>
        </>}
        {loadSave}
        <button className={hasProgress(guest) ? secondary : primary} onClick={() => begin(blankProgress())}>{c.fresh}</button>
        <button className="w-full py-2 text-sm text-slate-400 hover:text-white" onClick={logout}>{c.logout}</button>
      </> : view?.conflict ? <>
        <h3 className="font-bold text-amber-200">{c.choose}</h3>
        <p className="text-sm text-slate-300">{c.conflictInfo}</p>
        <Summary data={cloud.progress!} label={c.local} lang={lang} />
        {cloud.staleInventory && <p className="text-sm text-amber-200">{ru
          ? 'На другом устройстве уже сбросили покупки. Скачай местную копию для архива и выбери облачное сохранение.'
          : 'The shop was reset on another device. Export this device’s copy for your records and choose the cloud save.'}</p>}
        <button className={secondary} disabled={cloud.staleInventory} onClick={() => void act(() => cloud.chooseDevice())}>{c.keepLocal}</button>
        <Summary data={view.conflict.progress!} label={c.server} lang={lang} />
        <button className={secondary} onClick={() => {
          const pending = cloud.progress;
          const latest = cloud.chooseServer();
          const next = new CloudSave(latest);
          if (latest.progress) {
            const merged = preserveWinter(latest.progress, pending);
            if (merged !== latest.progress) next.change(merged);
          }
          onSwitch(next);
        }}>{c.keepCloud}</button>
        {exportButton(cloud.progress!)}
      </> : null}
    </fieldset>
    {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-300">{error === 'storage' ? t(lang, 'saveUnavailable') : problem(lang, error)}</p>}
    {error === 'different' && <button className={secondary + ' mt-3'} onClick={() => onSwitch(null)}>{c.returnGuest}</button>}
  </dialog>;
}
