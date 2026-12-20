const paths = {
  cart: 'M2 3h3l2.5 12h12l2-9H6M10 19.5a1 1 0 1 0 0 .01m8-.01a1 1 0 1 0 0 .01',
  book: 'M12 5Q8 2 2 4v15q6-2 10 1 4-3 10-1V4q-6-2-10 1v15',
  settings: 'm9 3-.8 2.7-2.7.7-2 .2-1.6 2.8 1.8 2.4v2.4l-1.7 2.2 1.5 2.7 2.8.1L9 20l.7 2h3.5l.8-2.5 2.3-.9 2.8.3 1.8-3-1.9-2.2v-2.5l1.8-2.1-1.7-3-2.9.4-2.3-1.2L13 3H9Zm5.6 9.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  sound: 'M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m2.8-11.2a10 10 0 0 1 0 14.4',
  muted: 'M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5',
  play: 'M6 4.7v14.6q0 1.5 1.4.72l13-7.3q1.25-.72 0-1.44L7.4 4Q6 3.2 6 4.7Z',
  diamond: 'm12 2 10 10-10 10L2 12Zm1 10a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  trophy: 'M7 3h10v7a5 5 0 0 1-10 0V3Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 4v5m-4 1h8',
  coin: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 3 3 4-3 4-3-4Z',
  snow: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4.5l3 2 3-2m-6 15 3-2 3 2M4 10l3-1-.4-3m13 8-3 1 .4 3M4 14l3 1-.4 3m13-8-3-1 .4-3',
  back: 'm11 5-7 7 7 7M4 12h16',
  chevron: 'm9 5 7 7-7 7',
} as const;

export function MenuIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
