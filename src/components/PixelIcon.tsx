// Pixel-art glyphs the pixel font (Ari) doesn't have, drawn one CSS px per font
// pixel (Ari's pixel is 1px at 11px). A fallback font would draw them at some
// fractional width, which centres the text beside them onto half pixels; these
// have whole, known widths. Pick a box whose free space keeps the parity even.

const ICONS = {
    // ✎, pointing down-left: 8 x 8
    pencil: [
        '.....##.',
        '....#..#',
        '...#..#.',
        '..#..#..',
        '.#..#...',
        '.#.#....',
        '##......',
        '#.......',
    ],
    // ✓: 9 x 7, odd like Ari's '#', so the two share a box
    check: [
        '........#',
        '.......##',
        '#.....##.',
        '##...##..',
        '.##.##...',
        '..###....',
        '...#.....',
    ],
} as const;

export type PixelIconName = keyof typeof ICONS;

export default function PixelIcon({ name, className }: { name: PixelIconName; className?: string }) {
    const rows = ICONS[name];
    const width = rows[0].length;
    const runs: { x: number; y: number; w: number }[] = [];
    rows.forEach((row, y) => {
        for (const m of row.matchAll(/#+/g)) runs.push({ x: m.index, y, w: m[0].length });
    });
    return (
        <svg
            className={className}
            width={width}
            height={rows.length}
            viewBox={`0 0 ${width} ${rows.length}`}
            shapeRendering='crispEdges'
            fill='currentColor'
            aria-hidden='true'
            style={{ display: 'block', flex: 'none' }}
        >
            {runs.map((r) => <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />)}
        </svg>
    );
}
