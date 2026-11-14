import { useState, useEffect } from "react";

export type Lang = "en" | "ru";

const D: Record<string, [string, string]> = {
  "sec.operate": ["operate", "работа"],
  "sec.configure": ["configure", "настройка"],
  "sec.observe": ["observe", "наблюдение"],
  "sec.account": ["account", "аккаунт"],
  "nav.queue": ["queue", "очередь"],
  "nav.incidents": ["incidents", "инциденты"],
  "nav.oncall": ["on-call", "дежурства"],
  "nav.schedules": ["schedules", "расписания"],
  "nav.policies": ["policies", "политики"],
  "nav.users": ["users", "люди"],
  "nav.teams": ["teams", "команды"],
  "nav.silences": ["silences", "сайленсы"],
  "nav.integrations": ["integrations", "интеграции"],
  "nav.deliveries": ["deliveries", "доставки"],
  "nav.reports": ["reports", "отчёты"],
  "nav.import": ["import", "импорт"],
  "nav.me": ["my profile", "мой профиль"],
  "search": ["search / commands", "поиск / команды"],
  "oncall.pill": ["on call", "дежурит"],
  "signout": ["sign out", "выйти"],
  "login.user": ["username", "логин"],
  "login.pass": ["password", "пароль"],
  "login.show": ["show password", "показать пароль"],
  "login.hide": ["hide password", "скрыть пароль"],
  "login.signin": ["sign in", "войти"],
  "login.busy": ["signing in…", "входим…"],
  "login.err": ["username or password doesn't match", "логин или пароль не подходит"],
  "login.trust": ["self-hosted — your alerts never leave this host", "self-hosted — алерты не уходят с этого хоста"],
  "login.sub": ["on-call console", "консоль дежурного"],
  "q.open": ["open", "открытые"],
  "q.firing": ["firing", "горит"],
  "q.acked": ["acked", "подтв."],
  "q.silenced": ["silenced", "заглушено"],
  "q.resolved": ["resolved", "решено"],
  "q.all": ["all", "все"],
  "q.filter": ["filter title / service / id", "фильтр по названию / сервису / id"],
  "q.clear": ["queue is clear — nothing is paging right now", "очередь пуста — ничего не пейджится"],
  "a.ack": ["ack", "подтвердить"],
  "a.silence": ["silence…", "заглушить…"],
  "a.resolve": ["resolve", "решить"],
  "a.delete": ["delete", "удалить"],
  "a.cancel": ["cancel", "отмена"],
  "a.save": ["save", "сохранить"],
  "a.open": ["open →", "открыть →"],
  "dw.escalation": ["escalation", "эскалация"],
  "dw.detail": ["detail", "детали"],
  "dw.labels": ["labels", "метки"],
  "dw.annotations": ["annotations", "аннотации"],
  "dw.timeline": ["timeline", "таймлайн"],
  "dw.toIncident": ["→ incident…", "→ инцидент…"],
  "dw.newIncident": ["+ declare new incident…", "+ объявить инцидент…"],
  "dw.declare": ["declare incident", "объявить инцидент"],
  "dw.declareBtn": ["declare + link", "объявить + связать"],
  "dw.commander": ["commander", "командир"],
  "dw.openInc": ["incident →", "инцидент →"],
  "dw.updPh": ["status update — what do we know?", "апдейт — что известно?"],
  "dw.post": ["post", "отправить"],
  "inc.declare": ["declare", "объявить"],
  "dw.delQ": ["delete alert group?", "удалить группу алертов?"],
  "dw.delBody": ["the group is removed permanently; notification history stays.", "группа удаляется навсегда; история доставок остаётся."],
  "oc.today": ["today", "сегодня"],
  "oc.week": ["week", "неделя"],
  "oc.handoff": ["handoff", "передача"],
  "oc.ovr": ["+ override", "+ оверрайд"],
  "oc.editPlan": ["edit plan", "редактировать план"],
  "oc.ovrTitle": ["override", "оверрайд"],
  "oc.ovrWho": ["who covers", "кто покрывает"],
  "oc.ovrFrom": ["from", "с"],
  "oc.ovrTo": ["to", "по"],
  "oc.ovrHint": ["this person replaces whoever is scheduled inside the window", "этот человек заменяет дежурного в указанном окне"],
  "oc.ovrAdd": ["add override", "добавить оверрайд"],
  "oc.nobody": ["nobody on call", "никто не дежурит"],
  "oc.legend": ["override — someone covering instead of the scheduled person", "оверрайд — подмена вместо дежурного по расписанию"],
  "oc.clickDay": ["click to add an override for this day", "клик — добавить оверрайд на этот день"],
  "oc.schedules": ["schedules", "расписаний"],
};

let cur: Lang = (localStorage.getItem("lang") as Lang) || "en";
const subs = new Set<() => void>();

export function setLang(l: Lang) {
  cur = l;
  localStorage.setItem("lang", l);
  document.documentElement.lang = l;
  subs.forEach(f => f());
}
export function getLang() { return cur; }
export function t(k: string) { const e = D[k]; return e ? (cur === "en" ? e[0] : e[1]) : k; }

export function useLang(): Lang {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force(x => x + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, []);
  return cur;
}
