import { useEffect, useState } from "react";

function nowSeconds(): number {
   return Math.floor(Date.now() / 1000);
}

/** Current Unix time in seconds, updated every second (for countdowns). */
export function useNow(): number {
   const [now, setNow] = useState(nowSeconds);
   useEffect(() => {
      const timer = setInterval(() => setNow(nowSeconds()), 1000);
      return () => clearInterval(timer);
   }, []);
   return now;
}
