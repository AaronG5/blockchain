import { useEffect, useLayoutEffect, useRef } from "react";
import { Pips } from "./DieFace";

export interface RollRequest {
   /** Unique per roll, so the same bet can be replayed. */
   id: number;
   betId: number;
   value: number;
   guess: number;
   won: boolean;
   payout: bigint;
}

// Cube rotation [rotateX, rotateZ] in degrees that turns each face to the top
const FACE_UP: Record<number, [number, number]> = {
   1: [90, 0],
   2: [0, 0],
   3: [0, -90],
   4: [0, 90],
   5: [180, 0],
   6: [-90, 0],
};

const DURATION = 1800;
const FALL = "cubic-bezier(0.55, 0, 1, 0.45)";
const RISE = "cubic-bezier(0, 0.55, 0.45, 1)";

// Height of the die above the table during the drop: a fall and three shrinking bounces
const DROP: Keyframe[] = [
   { offset: 0, transform: "translateY(-260px)", easing: FALL },
   { offset: 0.4, transform: "translateY(0px)", easing: RISE },
   { offset: 0.56, transform: "translateY(-70px)", easing: FALL },
   { offset: 0.72, transform: "translateY(0px)", easing: RISE },
   { offset: 0.82, transform: "translateY(-20px)", easing: FALL },
   { offset: 0.9, transform: "translateY(0px)" },
   { offset: 1, transform: "translateY(0px)" },
];

// The shadow grows and darkens as the die gets closer to the table
const SHADOW: Keyframe[] = DROP.map((frame) => {
   const height = -parseFloat(String(frame.transform).replace("translateY(", ""));
   const closeness = 1 - Math.min(height, 260) / 260;
   return {
      offset: frame.offset,
      easing: frame.easing,
      transform: `scale(${0.35 + 0.65 * closeness})`,
      opacity: 0.12 + 0.5 * closeness,
   };
});

interface DiceProps {
   request: RollRequest | null;
   onSettled?(request: RollRequest): void;
}

/**
 * CSS 3D die. Idle, it floats and spins. Given a roll, it drops onto the table, bounces and tumbles,
 * then comes to rest with the rolled number on top. The number itself always comes from the contract.
 */
export function Dice({ request, onSettled }: DiceProps) {
   const dropRef = useRef<HTMLDivElement>(null);
   const cubeRef = useRef<HTMLDivElement>(null);
   const shadowRef = useRef<HTMLDivElement>(null);
   const onSettledRef = useRef(onSettled);

   useEffect(() => {
      onSettledRef.current = onSettled;
   });

   // Layout effect: the animation must start before the browser paints the die at rest
   useLayoutEffect(() => {
      const cube = cubeRef.current;
      const drop = dropRef.current;
      const shadow = shadowRef.current;
      if (!request || !cube || !drop || !shadow) return;

      const [x, z] = FACE_UP[request.value] ?? [0, 0];
      const yaw = Math.round(Math.random() * 70 - 35);
      // Same list of functions in both frames, so the browser interpolates each angle: extra full turns = tumbling
      const end = `rotateY(${yaw}deg) rotateX(${x}deg) rotateY(0deg) rotateZ(${z}deg)`;
      const start = `rotateY(${yaw - 160}deg) rotateX(${x - 810}deg) rotateY(-360deg) rotateZ(${z + 450}deg)`;
      cube.style.transform = end;

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const timing = { duration: reducedMotion ? 1 : DURATION };
      const animations = [
         cube.animate([{ transform: start }, { transform: end }], { ...timing, easing: "cubic-bezier(0.2, 0.65, 0.3, 1)" }),
         drop.animate(DROP, timing),
         shadow.animate(SHADOW, timing),
      ];
      animations[0].finished.then(() => onSettledRef.current?.(request), () => {});

      return () => animations.forEach((animation) => animation.cancel());
   }, [request]);

   return (
      <div className={`dice-stage${request ? "" : " is-idle"}`}>
         <div className="dice-world">
            <div className="dice-floor">
               <div ref={shadowRef} className="dice-shadow" />
            </div>
            <div ref={dropRef} className="die-drop">
               <div ref={cubeRef} className="die-cube">
                  {[1, 2, 3, 4, 5, 6].map((face) => (
                     <div key={face} className="die-face" data-face={face}>
                        <Pips value={face} />
                     </div>
                  ))}
               </div>
            </div>
         </div>
      </div>
   );
}
