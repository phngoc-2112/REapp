import { cache } from './bridge';
import { cropGeometry } from './crop';
import type { Doc, T } from './editor';

type Props = {
  doc: Doc;
  selected: number;
  pick: (index: number) => void;
  overlay: boolean;
  t: T;
};

export function LayoutPicker({ doc, selected, pick, overlay, t }: Props) {
  const [a, b] = doc.output.ratio.split(':').map(Number);
  const w = 720 * Math.max(1, a / b),
    h = 720 * Math.max(1, b / a);
  const library = new Map(doc.library.map((m) => [m.hash, m]));
  return (
    <svg
      className={'layoutPicker' + (overlay ? ' overlay' : '')}
      viewBox={`0 0 ${w} ${h}`}
      aria-label={t('Chọn ảnh theo ô', 'Choose media by slot')}
    >
      {!overlay && doc.ref.thumb && (
        <image href={cache(doc.ref.thumb)} width={w} height={h} preserveAspectRatio="none" />
      )}
      {doc.clips.map((c, i) => {
        const m = library.get(c.src);
        const g = cropGeometry(c, m || { w, h }, w, h);
        const points = g.points.join(' ');
        const label = t('Chọn ảnh cho ô ', 'Choose media for slot ') + (i + 1);
        const radius = Math.min(46, g.w * 0.18, g.h * 0.18);
        return (
          <g
            key={c.id}
            data-slot={i}
            role="button"
            aria-disabled={c.locked}
            aria-label={label}
            aria-pressed={i === selected}
            tabIndex={c.locked ? -1 : 0}
            onClick={() => !c.locked && pick(i)}
            onKeyDown={(e) => {
              if (c.locked || !['Enter', ' '].includes(e.key)) return;
              e.preventDefault();
              e.stopPropagation();
              pick(i);
            }}
          >
            <title>{label}</title>
            {!overlay && m && (
              <>
                <defs>
                  <clipPath id={'slot' + i}>
                    <polygon points={points} />
                  </clipPath>
                </defs>
                <g clipPath={`url(#slot${i})`} pointerEvents="none">
                  <image
                    href={cache(m.thumb)}
                    transform={`translate(${g.cx} ${g.cy}) scale(${c.mirror ? -1 : 1} 1) rotate(${-c.rotation || 0})`}
                    x={g.imageX}
                    y={g.imageY}
                    width={g.iw}
                    height={g.ih}
                    preserveAspectRatio="none"
                  />
                </g>
              </>
            )}
            <polygon className="slotOutline" points={points} vectorEffect="non-scaling-stroke" />
            <g className="slotBadge" pointerEvents="none">
              <circle cx={g.cx} cy={g.cy} r={radius} />
              <text
                x={g.cx}
                y={g.cy}
                textAnchor="middle"
                dy=".34em"
                fontSize={radius * 1.1}
                fontWeight="bold"
              >
                {i + 1}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}
