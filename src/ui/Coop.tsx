import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { codeOf, request } from '../account/api';
import { shapeName, t, upgName, type Lang } from '../i18n';
import { SHAPES, UPGRADES, WEAPONS } from '../game/defs';
import { createCoopRenderer } from '../game/coopRender';
import type { CoopView } from '../game/coopWire';
import type { PublicState } from '../game/engine';
import { BuildSummary, buildUpgradeDescription } from './BuildMode';
import './coop.css';

type Choice = { id: string; level: number };
type Seat = 0 | 1;
type Pause = { slot: Seat; kind: 'upgrade' | 'replace' | 'manual' | 'victory' };
type Pilot = { hp: number; maxHp: number; level: number; shapeId: string; hasDash: boolean; xp: number; xpNeed: number;
  choices: Choice[] | null; build: PublicState['build']; replace: {slot: number | null; choices: Choice[]} | null };
type Game = { status: 'playing' | 'won' | 'lost'; wave: number; players: [Pilot,Pilot]; view: CoopView | null; pause: Pause | null };
type Snapshot = { connected: number; phase: 'waiting' | 'playing' | 'won' | 'lost'; game: Game | null };
type Room = { code: string; key: string; slot: Seat; state: Snapshot };
type Intent = { action: string; choice?: never } | { action?: never; choice: string };
const upgrades = new Map(UPGRADES.map(u=>[u.id,u]));
const titleFor = (lang: Lang, id: string) => upgName(lang,id,upgrades.get(id)?.name ?? id);
const coreName = (lang: Lang, id: string) => shapeName(lang,id,SHAPES[id]?.name ?? id);
const copy = {
  ru: {
    title: 'Кооп на двоих', intro: 'Выберите ядро и переживите осаду вместе. Монеты, награды и рейтинг в этом режиме не меняются.',
    close: 'Закрыть', create: 'Создать комнату', join: 'Войти', code: 'Код комнаты', copy: 'Скопировать код',
    copied: 'Код скопирован', copyError: 'Не удалось скопировать. Выдели код вручную.',
    busy: 'Подключаемся…', waiting: 'Ждём второго игрока', share: 'Отправь другу этот код. Бой начнётся, когда друг войдёт.',
    connected: 'Игроки на связи', reconnect: 'Связь прервалась. Переподключаемся…', opened: 'Связь установлена',
    you: 'Ты', ally: 'Напарник', ice: 'Лёд', lightning: 'Молния', first: 'Игрок 1', second: 'Игрок 2', wave: 'Волна',
    xp: 'Опыт', pause: 'Пауза', resume: 'Продолжить', replace: 'Заменить улучшение', cancel: 'Отмена',
    endless: 'В бесконечный режим', knockedOut: 'Выбыл', wait: 'Ждём напарника',
    manual: ['Ты поставил игру на паузу','Напарник поставил игру на паузу'],
    upgrade: ['Твой выбор улучшения','Напарник выбирает улучшение'],
    replacement: ['Твоя замена улучшения','Напарник заменяет улучшение'],
    selectSlot: 'Выбери, какое улучшение заменить.', next: 'Новое улучшение начнётся с первого ранга.', core: 'Ядро',
 choose: 'Выбери улучшение', mobile: 'Свайп по арене: движение', keyboard: 'WASD / стрелки: движение · Пробел: рывок',
    dash: 'Рывок', canvas: 'Совместная арена', level: 'Ур.', hp: 'Здоровье', leave: 'Выйти из комнаты',
    won: 'Арена удержана!', lost: 'Осада прорвалась', end: 'В главное меню', roomClosed: 'Комната закрыта. Создай новую или введи другой код.',
    roomFull: 'Комната уже заполнена.', badRequest: 'Проверь код: в нём шесть букв или цифр.', rate: 'Слишком много попыток. Попробуй чуть позже.',
    capacity: 'Все комнаты заняты. Попробуй чуть позже.', unavailable: 'Не удалось подключиться. Проверь интернет и попробуй снова.',
  },
  en: {
    title: 'Two-player co-op', intro: 'Choose your core and survive the siege together. Coins, rewards, and ranked scores are unchanged in this mode.',
    close: 'Close', create: 'Create room', join: 'Join', code: 'Room code', copy: 'Copy code',
    copied: 'Code copied', copyError: 'Could not copy. Select the code manually.',
    busy: 'Connecting…', waiting: 'Waiting for player two', share: 'Send this code to your friend. The fight begins when they join.',
    connected: 'Players connected', reconnect: 'Connection interrupted. Reconnecting…', opened: 'Connected',
    you: 'You', ally: 'Teammate', ice: 'Ice', lightning: 'Lightning', first: 'Player 1', second: 'Player 2', wave: 'Wave',
    xp: 'XP', pause: 'Pause', resume: 'Continue', replace: 'Replace upgrade', cancel: 'Cancel',
    endless: 'Continue to Endless', knockedOut: 'Down', wait: 'Waiting for teammate',
    manual: ['You paused the game','Your teammate paused the game'],
    upgrade: ['Your upgrade choice','Your teammate is choosing an upgrade'],
    replacement: ['Your upgrade replacement','Your teammate is replacing an upgrade'],
    selectSlot: 'Choose which upgrade to replace.', next: 'The new upgrade starts at rank one.', core: 'Core',
 choose: 'Choose an upgrade', mobile: 'Drag on the arena to move', keyboard: 'WASD / arrows: move · Space: dash',
    dash: 'Dash', canvas: 'Co-op arena', level: 'Lv.', hp: 'Health', leave: 'Leave room',
    won: 'Arena defended!', lost: 'The siege broke through', end: 'Main menu', roomClosed: 'The room is closed. Create one or enter another code.',
    roomFull: 'That room is already full.', badRequest: 'Check the code: it has six letters or digits.', rate: 'Too many attempts. Try again shortly.',
    capacity: 'All rooms are busy. Try again shortly.', unavailable: 'Could not connect. Check your internet connection and try again.',
  },
} as const;

const keyToAxis: Record<string, string> = { KeyW:'up',ArrowUp:'up',KeyS:'down',ArrowDown:'down',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right' };
const codeRx = /^[A-Z0-9]{6}$/;
function validSnapshot(s: Snapshot) {
  return !!s && Number.isInteger(s.connected) && ['waiting','playing','won','lost'].includes(s.phase)
    && (s.phase === 'waiting' || !!s.game && Array.isArray(s.game.players) && s.game.players.length === 2 && 'view' in s.game && 'pause' in s.game);
}
function errorText(x: typeof copy[Lang], code: string) {
  if (code === 'roomNotFound' || code === 'invalidKey') return x.roomClosed;
  if (code === 'roomFull' || code === 'badRequest' || code === 'rate' || code === 'capacity') return x[code];
  return x.unavailable;
}
function leaveRoom(room: Room) {
  void fetch('/api/coop/leave', {
    method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error', keepalive:true,
    headers:{'Content-Type':'application/json','X-Polygon':'1'},
    body:JSON.stringify({code:room.code,key:room.key}),
  }).catch(() => undefined);
}
type Stick = {x0:number;y0:number;x:number;y:number};
type CanvasInput = Record<'down'|'move'|'up',(e:PointerEvent<HTMLCanvasElement>)=>void>;
function Arena({ view, slot, input, label, lang, stick }: {
  view: CoopView | null; slot: Seat; input: CanvasInput; label:string; lang:Lang; stick: React.RefObject<Stick | undefined>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ view, slot, lang });
  latest.current = { view, slot, lang };
  useEffect(() => {
    const canvas=ref.current;
    if(!canvas) return;
    const renderer=createCoopRenderer(canvas);
    let frame=0;
    const draw=(now:number)=>{
      const state=latest.current;
      if(state.view) renderer.draw(state.view,state.slot,state.lang,now,stick.current);
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[stick]);
  return <canvas ref={ref} width={960} height={600} className="coop-arena" tabIndex={0} aria-label={label}
    onPointerDown={input.down} onPointerMove={input.move} onPointerUp={input.up} onPointerCancel={input.up} onLostPointerCapture={input.up} />;
}

export function Coop({ lang, onClose, core }: { lang: Lang; onClose: () => void; core?: string }) {
  const x = copy[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const credentials = useRef<Room | null>(null);
  const connectRequest = useRef<AbortController | null>(null);
  const syncRequest = useRef<AbortController | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const phase = snapshot?.phase;
  const phaseRef = useRef<Snapshot['phase'] | undefined>(phase);
  phaseRef.current = phase;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'yes'|'failed'|null>(null);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [pending, setPending] = useState(false);
  const pause = snapshot?.game?.pause;
  const mine = !!room && pause?.slot === room.slot;
  const personal = room ? snapshot?.game?.players[room.slot] : undefined;
  const active = phase === 'playing' && !pause && !!personal && personal.hp > 0;
  const activeRef = useRef(active);
  activeRef.current = active;
  const heading = useRef<HTMLHeadingElement>(null);
  const focusArena = ()=>dialog.current?.querySelector<HTMLCanvasElement>('.coop-arena')?.focus({preventScroll:true});
  const pauseKey = pause ? pause.kind + pause.slot + (mine && pause.kind==='replace' ? personal?.replace?.slot ?? ':pick' : '') : '';
  const previousPause = useRef('');
  useEffect(()=>{
    // The lobby's focused control may disappear when the teammate joins.
    if(phase==='playing' && !pause && !dialog.current?.contains(document.activeElement))
      focusArena();
  },[phase]);

  useEffect(()=>{
    if (pauseKey) heading.current?.focus({preventScroll:true});
    else if (previousPause.current) focusArena();
    previousPause.current=pauseKey;
  },[pauseKey]);

  const keys = useRef(new Set<string>());
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const touch = useRef({x:0,y:0});
  const stick = useRef<Stick | undefined>(undefined);
  const dash = useRef(false);
  const intent = useRef<Intent | undefined>(undefined);
  const inFlight = useRef(false);
  function queue(next: Intent) {
    if (retrying || intent.current || inFlight.current) return;
    intent.current=next;
    setPending(true);
  }
  useEffect(()=>{
    if (!active) {
      keys.current.clear();pointer.current=null;touch.current={x:0,y:0};stick.current=undefined;dash.current=false;
    }
  },[active]);


  useEffect(() => {
    const target = dialog.current;
    target?.showModal();
    return () => {
      target?.close();
      connectRequest.current?.abort();
      syncRequest.current?.abort();
      if(credentials.current) { const active=credentials.current; credentials.current=null; leaveRoom(active); }
    };
  }, []);
  useEffect(() => {
    if(!room) return;
    let stopped=false, timer: ReturnType<typeof setTimeout>;
    let failures=0;
    const poll=async()=>{
      if(stopped) return;
      const at=performance.now();
      const controller=new AbortController();
      syncRequest.current=controller;
      let limit: ReturnType<typeof setTimeout> | undefined;
      try{
        limit=setTimeout(()=>controller.abort(),3500);
        const pressed=(axis:string)=>[...keys.current].some(k=>keyToAxis[k]===axis);
        const active=activeRef.current && !document.hidden;
        const dx=active?(Number(pressed('right'))-Number(pressed('left'))||touch.current.x):0;
        const dy=active?(Number(pressed('down'))-Number(pressed('up'))||touch.current.y):0;
        const size=Math.max(1,Math.hypot(dx,dy));
        const pressedDash=active&&dash.current, selected=intent.current;
        dash.current=false; intent.current=undefined; inFlight.current=!!selected;
        const { state } = await request('coop/sync',{code:room.code,key:room.key,x:dx/size,y:dy/size,dash:pressedDash,
          ...selected},controller.signal) as {state:Snapshot};
        if(stopped) return;
        if(!validSnapshot(state)) throw new Error('Invalid snapshot');
        failures=0;setRetrying(false);setSnapshot(state);
      } catch(err) {
        if(stopped) return;
        const reason=codeOf(err);
        if(reason==='invalidKey'||reason==='roomNotFound'){
          stopped=true;credentials.current=null;setRoom(null);setSnapshot(null);setError(reason);setRetrying(false);
        } else { failures++; setRetrying(true); }
      } finally {
        clearTimeout(limit);
        if(syncRequest.current===controller)syncRequest.current=null;
        inFlight.current=false;
        if(!intent.current) setPending(false);
        if(!stopped){
          const interval=failures?Math.min(2000,350*failures)
            :phaseRef.current==='playing'?100:phaseRef.current==='waiting'?200:700;
          timer=setTimeout(()=>void poll(),Math.max(20,interval-(performance.now()-at)));
        }
      }
    };
    void poll();
    return()=>{stopped=true;clearTimeout(timer);syncRequest.current?.abort();};
  },[room]);
  useEffect(() => {
    if(!active)return;
    const down=(e:KeyboardEvent)=>{
      if(e.ctrlKey||e.altKey||e.metaKey||e.target instanceof HTMLElement&&['INPUT','TEXTAREA'].includes(e.target.tagName))return;
      if(keyToAxis[e.code]){keys.current.add(e.code);e.preventDefault();}
      if(e.code==='Space'&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();if(!e.repeat)dash.current=true;}
    };
    const up=(e:KeyboardEvent)=>{keys.current.delete(e.code);};
    const clear=()=>{keys.current.clear();pointer.current=null;touch.current={x:0,y:0};stick.current=undefined;dash.current=false;};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',clear);
    document.addEventListener('visibilitychange',clear);
    return()=>{clear();window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',clear);};
  },[active]);

  async function connect(which:'create'|'join') {
    if(connectRequest.current||credentials.current)return;
    const value=code.trim().toUpperCase();
    if(which==='join'&&!codeRx.test(value)){setError('badRequest');return;}
    const controller=new AbortController();
    connectRequest.current=controller;setBusy(true);setError('');setCopied(null);
    try {
      const next=await request('coop/'+which,{...(which==='join'?{code:value}:{}),...(core && Object.prototype.hasOwnProperty.call(SHAPES,core)?{core}:{})},controller.signal) as Room;
      if(!codeRx.test(next?.code)||typeof next.key!=='string'||(next.slot!==0&&next.slot!==1)||!validSnapshot(next.state))
        throw new Error('Invalid room');
      if(controller.signal.aborted){leaveRoom(next);return;}
      credentials.current=next;setRoom(next);setSnapshot(next.state);
    } catch(err) {
      if(!controller.signal.aborted)setError(codeOf(err));
    } finally {
      if(connectRequest.current===controller)connectRequest.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
  }
  async function copyRoom() {
    if(!room)return;
    try{await navigator.clipboard.writeText(room.code);setCopied('yes');}catch{setCopied('failed');}
  }
  const input={
    down(e:PointerEvent<HTMLCanvasElement>){
      if(!active||pointer.current||e.pointerType==='mouse'&&e.button!==0)return;
      pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY}; e.currentTarget.setPointerCapture(e.pointerId);
      if(e.pointerType!=='mouse'){
        const box=e.currentTarget.getBoundingClientRect();
        const x=e.clientX-box.left,y=e.clientY-box.top;
        stick.current={x0:x,y0:y,x,y};
      }
    },
    move(e:PointerEvent<HTMLCanvasElement>){
      const start=pointer.current;if(start?.id!==e.pointerId)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;const len=Math.hypot(dx,dy);
      if(stick.current) {
        const {x0,y0}=stick.current, scale=Math.max(1,len/42);
        stick.current={x0,y0,x:x0+dx/scale,y:y0+dy/scale};
      }
      touch.current=len<7?{x:0,y:0}:{x:dx/Math.max(42,len),y:dy/Math.max(42,len)};
    },
    up(e:PointerEvent<HTMLCanvasElement>){
      if(pointer.current?.id!==e.pointerId)return;
      pointer.current=null;touch.current={x:0,y:0};stick.current=undefined;
    },
  };
  const g=snapshot?.game;
  const cards=mine ? pause?.kind==='upgrade' ? personal?.choices : pause?.kind==='replace' ? personal?.replace?.choices : null : null;
  const pauseLabel=pause?.kind==='manual'?x.manual[mine?0:1]:pause?.kind==='upgrade'?x.upgrade[mine?0:1]
    :pause?.kind==='replace'?x.replacement[mine?0:1]:x.won;
  function escape() {
    if(phase!=='playing'){onClose();return;}
    if(active) queue({action:'pause'});
    else if(mine && pause?.kind==='manual') queue({action:'resume'});
    else if(mine && pause?.kind==='replace') queue({action:'cancelReplace'});
  }
  return <dialog ref={dialog} className="coop-dialog" data-playfield={!!g} aria-labelledby="coop-title" onCancel={e=>{e.preventDefault();escape();}}
    onKeyDown={e=>{
      if(e.repeat || e.altKey || e.ctrlKey || e.metaKey || phase!=='playing') return;
      if(e.code==='KeyP' && (active || mine && pause?.kind==='manual')) queue({action:active?'pause':'resume'});
      const card=cards?.[Number(e.key)-1];
      if(card && /^[123]$/.test(e.key)) { e.preventDefault(); queue({choice:card.id}); }
    }}>
    <div className="coop-shell">
      <header className="coop-header">
        <div><p>POLYGON SIEGE</p><h2 id="coop-title">{x.title}</h2></div>
        <button type="button" className="coop-close" onClick={onClose} aria-label={room?x.leave:x.close}>×</button>
      </header>
      {!room && <div className="coop-lobby"><p>{x.intro}</p>
        <button type="button" className="coop-primary" disabled={busy} onClick={()=>void connect('create')}>{x.create}</button>
        <form className="coop-join" onSubmit={(e:FormEvent)=>{e.preventDefault();void connect('join');}}>
          <label htmlFor="coop-code">{x.code}</label>
          <div><input id="coop-code" maxLength={14} autoCapitalize="characters" spellCheck={false} autoComplete="off" disabled={busy}
            value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="ABC234" />
          <button type="submit" className="coop-primary" disabled={busy||!code.trim()}>{x.join}</button></div>
        </form>
        {busy && <p role="status">{x.busy}</p>}
      </div>}
      {error && <p className="coop-error" role="alert">{errorText(x,error)}</p>}
      {room && snapshot && <>
        <div className="coop-connection" role="status">
          <span>{x.connected}: {snapshot.connected}/2</span>
          <span>{retrying?x.reconnect:x.opened}</span>
        </div>
        {phase==='waiting' && <div className="coop-lobby">
          <h3>{x.waiting}</h3><p>{x.share}</p>
          <label htmlFor="coop-share">{x.code}</label>
          <div className="coop-share"><input readOnly id="coop-share" value={room.code} onFocus={e=>e.target.select()} />
            <button type="button" className="coop-primary" onClick={()=>void copyRoom()}>{x.copy}</button></div>
          {copied && <small role="status">{copied==='yes'?x.copied:x.copyError}</small>}
        </div>}
        <div className="coop-roles">{([0,1] as const).map(i=>{
          const p=g?.players[i], label=room.slot===i?x.you:g?x.ally:i===0?x.first:x.second;
          return <div key={i} className="coop-role" data-seat={i} data-local={room.slot===i}>
            <strong>{label}{p?' · '+coreName(lang,p.shapeId):''}</strong>
            {p && <>
              <div className="coop-role-values"><span>{x.hp} {Math.max(0,Math.ceil(p.hp))}/{Math.ceil(p.maxHp)}</span>
                <span>{p.hp<=0?x.knockedOut:x.level+' '+p.level}</span></div>
              <progress max={Math.max(1,p.maxHp)} value={Math.max(0,p.hp)} aria-label={label+' · '+x.hp} />
              <div className="coop-role-values"><span>{x.xp} {Math.floor(p.xp)}/{Math.ceil(p.xpNeed)}</span></div>
              <progress className="coop-xp" max={Math.max(1,p.xpNeed)} value={Math.max(0,p.xp)} aria-label={label+' · '+x.xp} />
            </>}
          </div>;
        })}</div>
        {g && <>
          <div className="coop-stats">
            <span>{x.wave} {g.wave}</span>
            {phase==='playing' && <div className="coop-tools">
              {active && personal?.build?.canReplace && <button className="coop-primary" type="button" disabled={pending || retrying} onClick={()=>queue({action:'openReplace'})}>{x.replace}</button>}
              <button className="coop-primary" type="button" disabled={!active || pending || retrying}
                onClick={()=>queue({action:'pause'})}>{x.pause}</button>
            </div>}
          </div>
          <div className="coop-field"><Arena view={g.view} slot={room.slot} input={input} label={x.canvas} lang={lang} stick={stick} />
            {active&&personal?.hasDash&&<button type="button" className="coop-dash" onClick={()=>{dash.current=true;}} aria-label={x.dash}>»</button>}
            {(phase==='won'||phase==='lost')&&<div className="coop-result"><strong>{phase==='won'?x.won:x.lost}</strong>
              <button type="button" className="coop-primary" onClick={onClose}>{x.end}</button></div>}
          </div>
          {phase==='playing' && !pause && <p className="coop-help"><span>{x.keyboard} · P: {x.pause}</span><span>{x.mobile}</span></p>}
          {phase==='playing' && pause && <section className="coop-overlay" aria-labelledby="coop-pause-heading">
            <h3 ref={heading} id="coop-pause-heading" tabIndex={-1}>{pauseLabel}</h3>
            {!mine && <p>{x.wait}</p>}
            {mine && pause.kind==='manual' && <><button type="button" className="coop-primary" disabled={pending||retrying} onClick={()=>queue({action:'resume'})}>{x.resume}</button>
              {personal?.build && <BuildSummary lang={lang} build={personal.build} />}</>}
            {mine && pause.kind==='victory' && <button type="button" className="coop-primary" disabled={pending||retrying} onClick={()=>queue({action:'endless'})}>{x.endless}</button>}
            {mine && pause.kind==='replace' && personal?.replace?.slot===null && personal.build && <>
              <p>{x.selectSlot}</p>
              <div className="coop-choices">{personal.build.slots.map((item,i)=><button type="button" key={item.id} disabled={pending||retrying}
                onClick={()=>queue({action:'replace:'+i})}>{titleFor(lang,item.id)} · {item.rank}/{item.max}</button>)}</div>
            </>}
            {mine && pause.kind==='replace' && !!cards?.length && <p>{x.next}</p>}
            {!!cards?.length && <div className="coop-choices coop-native-cards">
              {cards.map((c,i)=>{
                const def=upgrades.get(c.id), w=def?.weapon?WEAPONS[def.weapon]:null;
                return <button type="button" key={c.id} data-rarity={def?.rarity} disabled={pending||retrying} onClick={()=>queue({choice:c.id})}>
                  <span className="coop-card-symbol" aria-hidden="true" style={{color:w?.color}}>{w?.icon ?? def?.icon ?? '◇'}</span>
                  <span><strong>{titleFor(lang,c.id)}</strong>{def && <small>{buildUpgradeDescription(lang,c.id,def.desc)}</small>}</span>
                  <span className="coop-card-meta">{t(lang,'lv')} {c.level}{def?'/'+def.max:''} <kbd>{i+1}</kbd></span>
                </button>;
              })}
            </div>}
            {mine && pause.kind==='replace' && <button type="button" className="coop-primary" disabled={pending||retrying} onClick={()=>queue({action:'cancelReplace'})}>{x.cancel}</button>}
          </section>}
        </>}
      </>}
    </div>
  </dialog>;
}
