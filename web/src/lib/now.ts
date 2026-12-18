import { useEffect, useState } from 'react';

// Match timing runs on the chain's clock. The API reports it on every response, and we keep
// the difference from this device's clock so countdowns stay right even if the two disagree.
let offsetSec = 0;

export function setChainNow(chainNow: number): void {
  if (Number.isFinite(chainNow) && chainNow > 0) offsetSec = chainNow - Date.now() / 1000;
}

function current(): number {
  return Math.floor(Date.now() / 1000 + offsetSec);
}

/** Current chain time in unix seconds, ticking once a second. */
export function useNow(): number {
  const [now, setNow] = useState(current);
  useEffect(() => {
    const t = setInterval(() => setNow(current()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}
