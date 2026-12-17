// Pip positions on a 3x3 grid, cells numbered 0-8 row by row
const PIPS: Record<number, number[]> = {
   1: [4],
   2: [0, 8],
   3: [0, 4, 8],
   4: [0, 2, 6, 8],
   5: [0, 2, 4, 6, 8],
   6: [0, 2, 3, 5, 6, 8],
};

export function Pips({ value }: { value: number }) {
   const filled = PIPS[value] ?? [];
   return (
      <>
         {Array.from({ length: 9 }, (_, cell) => (
            <span key={cell} className={filled.includes(cell) ? "pip" : undefined} />
         ))}
      </>
   );
}

interface DieFaceProps {
   value: number;
   size?: "sm" | "md";
   title?: string;
}

/** Flat die face, used in lists and the guess picker. */
export function DieFace({ value, size = "md", title }: DieFaceProps) {
   return (
      <span className={`die-face-2d die-face-2d--${size}`} role="img" aria-label={title ?? `Die showing ${value}`}>
         <Pips value={value} />
      </span>
   );
}
