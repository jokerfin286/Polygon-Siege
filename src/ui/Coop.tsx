import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { codeOf, request } from '../account/api';
import type { Lang } from '../i18n';
import './coop.css';

type Choice = { id: string; ru: string; en: string };
type Pilot = { x: number; y: number; hp: number; maxHp: number; element: 'ice' | 'lightning'; level: number; build: string[]; choices: Choice[] | null };
type Enemy = { id: string | number; x: number; y: number; hp: number; maxHp: number; frozen: boolean; boss: boolean };
type Effect = { kind: 'ice' | 'lightning' | 'combo'; x: number; y: number; toX?: number; toY?: number };
type Game = { status: 'playing' | 'won' | 'lost'; wave: number; totalWaves: number; players: Pilot[]; enemies: Enemy[]; effects: Effect[]; comboCount: number };
type Snapshot = { connected: number; phase: 'waiting' | 'playing' | 'won' | 'lost'; game: Game | null };
type Room = { code: string; key: string; slot: 0 | 1; state: Snapshot };
const W = 960, H = 600;
const tint = { ice: '#8df4ff', lightning: '#d3a9ff' };
const copy = {
  ru: {
    title: 'Кооп: Лёд и молния', intro: 'Пройдите четыре волны вдвоём. Замораживайте врагов и бейте молнией по льду. Монеты, награды и рейтинг в этом режиме не меняются.',
    close: 'Закрыть', create: 'Создать комнату', join: 'Войти', code: 'Код комнаты', copy: 'Скопировать код',
    copied: 'Код скопирован', copyError: 'Не удалось скопировать. Выдели код вручную.',
    busy: 'Подключаемся…', waiting: 'Ждём второго игрока', share: 'Отправь другу этот код. Бой начнётся, когда друг войдёт.',
    connected: 'Игроки на связи', reconnect: 'Связь прервалась. Переподключаемся…', opened: 'Связь установлена',
    you: 'Ты', ally: 'Напарник', ice: 'Лёд', lightning: 'Молния', first: 'Игрок 1', second: 'Игрок 2', wave: 'Волна',
    combo: 'Ледяные разряды', choose: 'Выбери улучшение', mobile: 'Свайп по арене: движение', keyboard: 'WASD / стрелки: движение · Пробел: рывок',
    dash: 'Рывок', canvas: 'Совместная арена', level: 'Ур.', hp: 'Здоровье', leave: 'Выйти из комнаты',
    won: 'Арена удержана!', lost: 'Осада прорвалась', end: 'В главное меню', roomClosed: 'Комната закрыта. Создай новую или введи другой код.',
    roomFull: 'Комната уже заполнена.', badRequest: 'Проверь код: в нём шесть букв или цифр.', rate: 'Слишком много попыток. Попробуй чуть позже.',
    capacity: 'Все комнаты заняты. Попробуй чуть позже.', unavailable: 'Не удалось подключиться. Проверь интернет и попробуй снова.',
  },
  en: {
    title: 'Co-op: Ice & Lightning', intro: 'Clear four waves together. Freeze enemies and strike the ice with lightning. Coins, rewards, and ranked scores are unchanged in this mode.',
    close: 'Close', create: 'Create room', join: 'Join', code: 'Room code', copy: 'Copy code',
    copied: 'Code copied', copyError: 'Could not copy. Select the code manually.',
    busy: 'Connecting…', waiting: 'Waiting for player two', share: 'Send this code to your friend. The fight begins when they join.',
    connected: 'Players connected', reconnect: 'Connection interrupted. Reconnecting…', opened: 'Connected',
    you: 'You', ally: 'Teammate', ice: 'Ice', lightning: 'Lightning', first: 'Player 1', second: 'Player 2', wave: 'Wave',
    combo: 'Ice shocks', choose: 'Choose an upgrade', mobile: 'Drag on the arena to move', keyboard: 'WASD / arrows: move · Space: dash',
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
    && (s.phase === 'waiting' || !!s.game && Array.isArray(s.game.players) && Array.isArray(s.game.enemies) && Array.isArray(s.game.effects));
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
function ratio(hp: number, max: number) { return Math.max(0, Math.min(1, hp / Math.max(1, max))); }

function Arena({ game, slot, input, label }: {
  game: Game; slot: number; input: { down: (e: PointerEvent<HTMLCanvasElement>) => void; move: (e: PointerEvent<HTMLCanvasElement>) => void; up: (e: PointerEvent<HTMLCanvasElement>) => void }; label:string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    c.fillStyle = '#070e20'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#22344e'; c.lineWidth = 1; c.beginPath();
    for (let x = 0; x <= W; x += 40) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (let y = 0; y <= H; y += 40) { c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke();
    c.strokeStyle='#526783'; c.lineWidth=2; c.strokeRect(4,4,W-8,H-8);
    for(const enemy of game.enemies) {
      const r=enemy.boss?21:10; c.beginPath(); c.rect(enemy.x-r,enemy.y-r,r*2,r*2);
      c.fillStyle=enemy.frozen?'#175775':'#63233c'; c.fill(); c.strokeStyle=enemy.frozen?tint.ice:'#ff7893'; c.lineWidth=enemy.boss?3:2; c.stroke();
      c.fillStyle='#192137'; c.fillRect(enemy.x-r,enemy.y-r-8,r*2,4);
      c.fillStyle=enemy.frozen?tint.ice:'#ff7893'; c.fillRect(enemy.x-r,enemy.y-r-8,r*2*ratio(enemy.hp,enemy.maxHp),4);
    }
    for(const e of game.effects) {
      c.save();
      const glow=e.kind==='combo'?'#ffde90':tint[e.kind];
      c.shadowColor=glow; c.shadowBlur=e.kind==='combo'?22:10; c.strokeStyle=glow; c.lineWidth=e.kind==='combo'?5:2;
      if(e.toX!==undefined&&e.toY!==undefined) {
        const dx=e.toX-e.x,dy=e.toY-e.y;
        c.beginPath();c.moveTo(e.x,e.y);c.lineTo(e.x+dx*.33-dy*.09,e.y+dy*.33+dx*.09);
        c.lineTo(e.x+dx*.68+dy*.09,e.y+dy*.68-dx*.09);c.lineTo(e.toX,e.toY);c.stroke();
      }
      c.beginPath();c.arc(e.x,e.y,e.kind==='combo'?41:e.kind==='ice'?28:19,0,Math.PI*2);c.stroke(); c.restore();
    }
    for(const [i,p] of game.players.entries()) {
      c.save();c.translate(p.x,p.y);c.globalAlpha=p.hp>0?1:.4;
      c.beginPath();
      for(let j=0;j<6;j++){const a=j*Math.PI/3-Math.PI/2;const x=Math.cos(a)*16,y=Math.sin(a)*16;if(!j)c.moveTo(x,y);else c.lineTo(x,y);}
      c.closePath();c.fillStyle=p.element==='ice'?'#15516c':'#452673';c.fill();
      c.strokeStyle=tint[p.element];c.lineWidth=i===slot?3:2;c.stroke();
      c.font='bold 13px ui-monospace, monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';c.fillText(String(i+1),0,1);
      if(i===slot){c.fillStyle=tint[p.element];c.beginPath();c.moveTo(-5,-25);c.lineTo(5,-25);c.lineTo(0,-19);c.closePath();c.fill();}
      c.restore();
    }
  },[game,slot]);
  return <canvas ref={ref} width={W} height={H} className="coop-arena" aria-label={label}
    onPointerDown={input.down} onPointerMove={input.move} onPointerUp={input.up} onPointerCancel={input.up} onLostPointerCapture={input.up} />;
}

export function Coop({ lang, onClose }: { lang: Lang; onClose: () => void }) {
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
  const [choosing, setChoosing] = useState(false);
  const keys = useRef(new Set<string>());
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const touch = useRef({x:0,y:0});
  const dash = useRef(false);
  const choice = useRef<string | undefined>(undefined);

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
        const active=phaseRef.current==='playing' && !document.hidden;
        const dx=active?(Number(pressed('right'))-Number(pressed('left'))||touch.current.x):0;
        const dy=active?(Number(pressed('down'))-Number(pressed('up'))||touch.current.y):0;
        const size=Math.max(1,Math.hypot(dx,dy));
        const pressedDash=active&&dash.current, selected=active?choice.current:undefined;
        dash.current=false; choice.current=undefined;
        const { state } = await request('coop/sync',{code:room.code,key:room.key,x:dx/size,y:dy/size,dash:pressedDash,
          ...(selected?{choice:selected}:{})},controller.signal) as {state:Snapshot};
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
        if(!choice.current) setChoosing(false);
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
    if(phase!=='playing')return;
    const down=(e:KeyboardEvent)=>{
      if(e.ctrlKey||e.altKey||e.metaKey||e.target instanceof HTMLElement&&['INPUT','TEXTAREA'].includes(e.target.tagName))return;
      if(keyToAxis[e.code]){keys.current.add(e.code);e.preventDefault();}
      if(e.code==='Space'&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();if(!e.repeat)dash.current=true;}
    };
    const up=(e:KeyboardEvent)=>{keys.current.delete(e.code);};
    const clear=()=>{keys.current.clear();pointer.current=null;touch.current={x:0,y:0};dash.current=false;};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',clear);
    document.addEventListener('visibilitychange',clear);
    return()=>{clear();window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',clear);};
  },[phase]);

  async function connect(which:'create'|'join') {
    if(connectRequest.current||credentials.current)return;
    const value=code.trim().toUpperCase();
    if(which==='join'&&!codeRx.test(value)){setError('badRequest');return;}
    const controller=new AbortController();
    connectRequest.current=controller;setBusy(true);setError('');setCopied(null);
    try {
      const next=await request('coop/'+which,which==='join'?{code:value}:{},controller.signal) as Room;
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
      if(phase!=='playing'||pointer.current||e.pointerType==='mouse'&&e.button!==0)return;
      pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY}; e.currentTarget.setPointerCapture(e.pointerId);
    },
    move(e:PointerEvent<HTMLCanvasElement>){
      const start=pointer.current;if(start?.id!==e.pointerId)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;const len=Math.hypot(dx,dy);
      touch.current=len<7?{x:0,y:0}:{x:dx/Math.max(42,len),y:dy/Math.max(42,len)};
    },
    up(e:PointerEvent<HTMLCanvasElement>){
      if(pointer.current?.id!==e.pointerId)return;
      pointer.current=null;touch.current={x:0,y:0};
    },
  };
  const roles=[{label:x.first,element:'ice' as const},{label:x.second,element:'lightning' as const}];
  const g=snapshot?.game;
  const personal=g?.players[room?.slot ?? 0];
  return <dialog ref={dialog} className="coop-dialog" aria-labelledby="coop-title" onCancel={e=>{e.preventDefault();onClose();}}>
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
        <div className="coop-roles">{roles.map(({label,element},i)=>{
          const p=g?.players[i];
          return <div key={element} className="coop-role" data-element={element}>
            <strong><span aria-hidden="true">{i===0?'❄':'ϟ'}</span> {x[element]} · {room.slot===i?x.you:g?x.ally:label}</strong>
            {p && <><div className="coop-role-values"><span>{x.hp} {Math.ceil(p.hp)}/{p.maxHp}</span><span>{x.level} {p.level}</span></div>
              <progress max={Math.max(1,p.maxHp)} value={Math.max(0,p.hp)} aria-label={label+' · '+x.hp} /></>}
          </div>;
        })}</div>
        {g && <>
          <div className="coop-stats"><span>{x.wave} {g.wave}/{g.totalWaves}</span><span>{x.combo}: {g.comboCount}</span></div>
          <div className="coop-field"><Arena game={g} slot={room.slot} input={input} label={x.canvas} />
            {phase==='playing'&&<button type="button" className="coop-dash" onClick={()=>{dash.current=true;}} aria-label={x.dash}>»</button>}
            {(phase==='won'||phase==='lost')&&<div className="coop-result"><strong>{phase==='won'?x.won:x.lost}</strong>
              <button type="button" className="coop-primary" onClick={onClose}>{x.end}</button></div>}
          </div>
          {phase==='playing' && <>
            <p className="coop-help"><span>{x.keyboard}</span><span>{x.mobile}</span></p>
            {!!personal?.choices?.length && <div className="coop-choices"><strong>{x.choose}</strong>
              <div>{personal.choices.map(c=><button type="button" key={c.id} disabled={choosing||retrying} onClick={()=>{
                if(choice.current||choosing)return; choice.current=c.id;setChoosing(true);
              }}>{c[lang]}</button>)}</div>
            </div>}
          </>}
        </>}
      </>}
    </div>
  </dialog>;
}
