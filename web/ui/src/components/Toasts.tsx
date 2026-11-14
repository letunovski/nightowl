import { useEffect, useState } from "react";

type T = { id: number; msg: string; err?: boolean };
let push: (t: T) => void = () => {};
let n = 0;
export const toast = (msg: string, err?: boolean) => push({ id: ++n, msg, err });

export default function Toasts() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    push = t => {
      setItems(x => [...x, t]);
      setTimeout(() => setItems(x => x.filter(i => i.id !== t.id)), 2400);
    };
  }, []);
  return <div className="toasts">{items.map(t => <div key={t.id} className={"toast mono" + (t.err ? " err" : "")}>{t.msg}</div>)}</div>;
}
