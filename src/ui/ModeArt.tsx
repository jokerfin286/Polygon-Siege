import { useId } from 'react';

const snowLine = 'M0-48V48M-42-24l84 48m-84 0 84-48M-12-36 0-25l12-11m-24 72L0 25l12 11M-36-8l15-4-3-15m48 54-3-15 15-4m-60 19 3-15-15-4m60-19-3 15 15 4';
const specks = [[41,58],[71,146],[92,108],[109,36],[132,180],[173,58],[231,147],[251,25],[275,189],[326,58],[348,157],[371,29],[414,96],[439,162],[464,55],[495,105],[510,174]];

export function ModeArt({ winter = false }: { winter?: boolean }) {
  const id = useId();
  return <svg className="mode-art" data-winter={winter} aria-hidden="true" focusable="false" viewBox="0 0 540 225" preserveAspectRatio="xMidYMid slice">
    <defs>
      <pattern id={id + '-grid'} width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="#367995" strokeOpacity=".24" /></pattern>
      <radialGradient id={id + '-halo'} cx=".5" cy=".65" r=".65">
        <stop stopColor={winter ? '#286591' : '#135362'} stopOpacity=".55" /><stop offset="1" stopColor="#0d1d2b" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={id + '-fade'} x1="0" x2="0" y1="0" y2="1">
        <stop offset=".7" stopColor="#0d1d2b" stopOpacity="0" /><stop offset="1" stopColor="#0d1d2b" />
      </linearGradient>
      <linearGradient id={id + '-beam'}>
        <stop stopColor="#3cf3e0" stopOpacity="0" /><stop offset="1" stopColor="#46ffe0" stopOpacity=".7" />
      </linearGradient>
    </defs>
    <rect width="540" height="225" fill={`url(#${id}-halo)`} />
    <rect width="540" height="225" fill={`url(#${id}-grid)`} />
    {specks.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={winter ? 1 + (i % 3) * .8 : 1 + i % 2 * .2} fill={winter ? '#daf5ff' : '#68d9f9'} opacity=".65" />)}
    {winter ? <>
      <path d="M0 158C90 93 118 226 253 196s170-166 287-130v159H0Z" fill="#2879a966" />
      <path d="M0 164c82-43 113 77 259 48 107-21 189-67 281-36v49H0Z" fill="#5ca5ce29" />
      <g transform="translate(270 111)">
        <path d="M0-72 62-36V36L0 72-62 36V-36Z" fill="#0c3f64" stroke="#78daf4" strokeWidth="4" />
        <path d={snowLine} fill="none" stroke="#d4f5ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {[[117,59,15],[84,138,15],[395,46,16],[439,143,15]].map(([x,y,d]) => <path key={x} transform={`translate(${x} ${y})`} d={`M0 ${-d} ${d*.83} 0 0 ${d} ${-d*.83} 0Z`} fill="#123d54" stroke="#44f6f7" strokeWidth="3.5" />)}
    </> : <>
      <g transform="translate(113 114)">
        <circle r="35" fill="#0d3a43" stroke="#37f5ed" strokeWidth="4" /><circle r="9" fill="#42f8e9" />
      </g>
      {[[201,115],[248,103],[294,89]].map(([x,y]) => <g key={x}>
        <rect x={x-43} y={y-5} width="45" height="10" rx="3" fill={`url(#${id}-beam)`} /><circle cx={x} cy={y} r="6.5" fill="#58ffe5" />
      </g>)}
      <g stroke="#ff737f" strokeWidth="3.5" fill="#632c405e">
        <g transform="translate(350 55)"><path d="M0-24 24 19H-24Z" /><circle r="5" stroke="none" fill="#ff7885" /></g>
        <g transform="translate(336 145) rotate(13)"><path d="M0-23 23 19H-23Z" /><circle r="4.6" stroke="none" fill="#ff7885" /></g>
        <g transform="translate(440 114) rotate(-15)"><path d="M-21-21h42v42h-42Z" /><circle r="6.2" stroke="none" fill="#ff7885" /></g>
        <g transform="translate(465 27) rotate(16)" opacity=".34"><path d="M-21-21h42v42h-42Z" /><circle r="5.6" stroke="none" fill="#ff7885" /></g>
        <g transform="translate(492 191) rotate(27)" opacity=".36"><path d="M-18-18h36v36h-36Z" /><circle r="5" stroke="none" fill="#ff7885" /></g>
      </g>
    </>}
    <rect width="540" height="225" fill={`url(#${id}-fade)`} />
  </svg>;
}
