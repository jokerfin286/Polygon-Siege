import { useLayoutEffect, useRef } from 'react';
import { helperPortrait, paintHelperBody } from '../game/helperArt';

export function HelperGlyph({ id, size = 36, large = false }: { id: string; size?: number; large?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const art = helperPortrait(id);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !art) return;
    const dim = Math.ceil(size * Math.max(2, Math.min(3, window.devicePixelRatio || 1)));
    canvas.width = canvas.height = dim;
    ctx.translate(dim / 2, dim / 2);
    ctx.fillStyle = art.color + '14';
    ctx.beginPath(); ctx.arc(0, 0, dim * .42, 0, Math.PI * 2); ctx.fill();
    const radius = dim * (art.kind === 9 ? .22 : art.kind === 0 || art.kind === 10 ? .25 : .29);
    paintHelperBody(ctx, art.kind, radius, -.25, art.color, 0, .35, 18);
  }, [art, size]);
  if (!art) return null;
  return <canvas data-helper-glyph={id} ref={ref} aria-hidden="true" width={size} height={size}
    className={large ? 'guide-portrait shrink-0' : 'shrink-0'} style={large ? undefined : { width: size, height: size }} />;
}
