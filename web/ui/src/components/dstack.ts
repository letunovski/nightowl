import { useEffect, useRef, useState } from "react";

// shared z-stack so Esc only closes the topmost drawer
const stack: symbol[] = [];

export function useDrawerEsc(onEsc: () => void) {
  const ref = useRef(onEsc);
  ref.current = onEsc;
  const [depth, setDepth] = useState(-1);
  useEffect(() => {
    const tok = Symbol("drawer");
    stack.push(tok);
    setDepth(stack.indexOf(tok));
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === tok) ref.current();
    };
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("keydown", esc);
      const i = stack.indexOf(tok);
      if (i >= 0) stack.splice(i, 1);
    };
  }, []);
  return depth; // >0 means another drawer sits underneath
}
