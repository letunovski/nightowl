import { useState, useEffect } from "react";
import aDict from "./i18n/a.json";
import bDict from "./i18n/b.json";
import cDict from "./i18n/c.json";
import dDict from "./i18n/d.json";

export type Lang = "en" | "ru" | "zh" | "es" | "de";
export const LANGS: Lang[] = ["en", "ru", "zh", "es", "de"];
export const LANG_NAME: Record<Lang, string> = {
  en: "English", ru: "Русский", zh: "中文", es: "Español", de: "Deutsch",
};

const D: Record<string, string[]> = {
  "sec.operate": ["operate", "работа"],
  "sec.configure": ["configure", "настройка"],
  "sec.observe": ["observe", "наблюдение"],
  "sec.account": ["account", "аккаунт"],
  "nav.queue": ["queue", "очередь"],
  "nav.incidents": ["incidents", "инциденты"],
  "nav.oncall": ["on-call", "дежурства"],
  "nav.heartbeats": ["heartbeats", "хартбиты"],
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
export function t(k: string) {
  const e = D[k];
  return e ? (e[LANGS.indexOf(cur)] ?? e[0]) : k;
}

// merge a fragment of translations: {key: {en,ru,zh,es,de}}
export function addDict(part: Record<string, Partial<Record<Lang, string>>>) {
  for (const [k, v] of Object.entries(part)) {
    D[k] = LANGS.map(l => v[l] ?? D[k]?.[LANGS.indexOf(l)] ?? v.en ?? k);
  }
}

addDict(aDict);
addDict(bDict);
addDict(cDict);
addDict(dDict);
addDict({
  "me.phone":   { en: "phone (sms/voice)", ru: "телефон (sms/voice)", zh: "电话（短信/语音）", es: "teléfono (sms/voz)", de: "Telefon (SMS/Anruf)" },
  "me.phonePh": { en: "+1555…", ru: "+79…", zh: "+86…", es: "+34…", de: "+49…" },
});

// zh/es/de backfill for the original en+ru keys above
addDict({
  "sec.operate":   { zh: "操作", es: "operar", de: "betrieb" },
  "sec.configure": { zh: "配置", es: "configurar", de: "konfigurieren" },
  "sec.observe":   { zh: "观测", es: "observar", de: "beobachten" },
  "sec.account":   { zh: "账户", es: "cuenta", de: "konto" },
  "nav.queue":       { zh: "队列", es: "cola", de: "warteschlange" },
  "nav.incidents":   { zh: "事件", es: "incidentes", de: "vorfälle" },
  "nav.oncall":      { zh: "值班", es: "guardia", de: "bereitschaft" },
  "nav.heartbeats":  { zh: "心跳", es: "heartbeats", de: "heartbeats" },
  "nav.schedules":   { zh: "排班", es: "horarios", de: "dienstpläne" },
  "nav.policies":    { zh: "策略", es: "políticas", de: "richtlinien" },
  "nav.users":       { zh: "成员", es: "usuarios", de: "benutzer" },
  "nav.teams":       { zh: "团队", es: "equipos", de: "teams" },
  "nav.silences":    { zh: "静默", es: "silencios", de: "stummschaltungen" },
  "nav.integrations":{ zh: "集成", es: "integraciones", de: "integrationen" },
  "nav.deliveries":  { zh: "投递", es: "entregas", de: "zustellungen" },
  "nav.reports":     { zh: "报表", es: "informes", de: "berichte" },
  "nav.import":      { zh: "导入", es: "importar", de: "import" },
  "nav.me":          { zh: "我的资料", es: "mi perfil", de: "mein profil" },
  "search":      { zh: "搜索 / 命令", es: "buscar / comandos", de: "suche / befehle" },
  "oncall.pill": { zh: "值班中", es: "de guardia", de: "im dienst" },
  "signout":     { zh: "退出", es: "salir", de: "abmelden" },
  "login.user":   { zh: "用户名", es: "usuario", de: "benutzername" },
  "login.pass":   { zh: "密码", es: "contraseña", de: "passwort" },
  "login.show":   { zh: "显示密码", es: "mostrar contraseña", de: "passwort anzeigen" },
  "login.hide":   { zh: "隐藏密码", es: "ocultar contraseña", de: "passwort verbergen" },
  "login.signin": { zh: "登录", es: "entrar", de: "anmelden" },
  "login.busy":   { zh: "登录中…", es: "entrando…", de: "anmeldung…" },
  "login.err":    { zh: "用户名或密码不匹配", es: "usuario o contraseña incorrectos", de: "benutzername oder passwort stimmt nicht" },
  "login.trust":  { zh: "自托管——告警不会离开此主机", es: "self-hosted — tus alertas no salen de este host", de: "self-hosted — deine alarme verlassen diesen host nicht" },
  "login.sub":    { zh: "值班控制台", es: "consola de guardia", de: "bereitschaftskonsole" },
  "q.open":     { zh: "待处理", es: "abiertas", de: "offen" },
  "q.firing":   { zh: "触发中", es: "activas", de: "aktiv" },
  "q.acked":    { zh: "已确认", es: "confirmadas", de: "bestätigt" },
  "q.silenced": { zh: "已静默", es: "silenciadas", de: "stumm" },
  "q.resolved": { zh: "已解决", es: "resueltas", de: "gelöst" },
  "q.all":      { zh: "全部", es: "todas", de: "alle" },
  "q.filter":   { zh: "按标题 / 服务 / id 筛选", es: "filtrar por título / servicio / id", de: "titel / service / id filtern" },
  "q.clear":    { zh: "队列已清空——当前没有告警", es: "cola vacía — nada está paginando", de: "warteschlange leer — nichts piept gerade" },
  "a.ack":     { zh: "确认", es: "confirmar", de: "bestätigen" },
  "a.silence": { zh: "静默…", es: "silenciar…", de: "stummschalten…" },
  "a.resolve": { zh: "解决", es: "resolver", de: "lösen" },
  "a.delete":  { zh: "删除", es: "eliminar", de: "löschen" },
  "a.cancel":  { zh: "取消", es: "cancelar", de: "abbrechen" },
  "a.save":    { zh: "保存", es: "guardar", de: "speichern" },
  "a.open":    { zh: "打开 →", es: "abrir →", de: "öffnen →" },
  "dw.escalation": { zh: "升级", es: "escalado", de: "eskalation" },
  "dw.detail":     { zh: "详情", es: "detalles", de: "details" },
  "dw.labels":     { zh: "标签", es: "etiquetas", de: "labels" },
  "dw.annotations":{ zh: "注解", es: "anotaciones", de: "annotationen" },
  "dw.timeline":   { zh: "时间线", es: "cronología", de: "zeitverlauf" },
  "dw.toIncident": { zh: "→ 事件…", es: "→ incidente…", de: "→ vorfall…" },
  "dw.newIncident":{ zh: "+ 新建事件…", es: "+ declarar incidente…", de: "+ vorfall melden…" },
  "dw.declare":    { zh: "创建事件", es: "declarar incidente", de: "vorfall melden" },
  "dw.declareBtn": { zh: "创建并关联", es: "declarar + vincular", de: "melden + verknüpfen" },
  "dw.commander":  { zh: "指挥", es: "comandante", de: "einsatzleiter" },
  "dw.openInc":    { zh: "事件 →", es: "incidente →", de: "vorfall →" },
  "dw.updPh":      { zh: "状态更新——目前掌握什么？", es: "actualización — ¿qué sabemos?", de: "status-update — was wissen wir?" },
  "dw.post":       { zh: "发布", es: "publicar", de: "senden" },
  "inc.declare":   { zh: "创建", es: "declarar", de: "melden" },
  "dw.delQ":    { zh: "删除告警分组？", es: "¿eliminar grupo de alertas?", de: "alert-gruppe löschen?" },
  "dw.delBody": { zh: "分组将被永久删除；投递记录保留。", es: "el grupo se elimina permanentemente; el historial de entregas se conserva.", de: "die gruppe wird endgültig entfernt; der zustellungsverlauf bleibt erhalten." },
  "oc.today":    { zh: "今天", es: "hoy", de: "heute" },
  "oc.week":     { zh: "周", es: "semana", de: "woche" },
  "oc.handoff":  { zh: "交接", es: "relevo", de: "übergabe" },
  "oc.ovr":      { zh: "+ 顶替", es: "+ cobertura", de: "+ vertretung" },
  "oc.editPlan": { zh: "编辑排班", es: "editar plan", de: "plan bearbeiten" },
  "oc.ovrTitle": { zh: "顶替", es: "cobertura", de: "vertretung" },
  "oc.ovrWho":   { zh: "顶替人", es: "quién cubre", de: "wer vertritt" },
  "oc.ovrFrom":  { zh: "开始", es: "desde", de: "von" },
  "oc.ovrTo":    { zh: "结束", es: "hasta", de: "bis" },
  "oc.ovrHint":  { zh: "此人在该时段内顶替排班人员", es: "esta persona reemplaza al programado dentro del intervalo", de: "diese person ersetzt den geplanten dienst im fenster" },
  "oc.ovrAdd":   { zh: "添加顶替", es: "añadir cobertura", de: "vertretung hinzufügen" },
  "oc.nobody":   { zh: "无人值班", es: "nadie de guardia", de: "niemand im dienst" },
  "oc.legend":   { zh: "顶替——代替排班人员值班", es: "cobertura — alguien sustituye al programado", de: "vertretung — ersetzt den geplanten dienst" },
  "oc.clickDay": { zh: "点击为此日期添加顶替", es: "clic para añadir cobertura a este día", de: "klicken, um vertretung für diesen tag zu adden" },
  "oc.schedules":{ zh: "排班数", es: "horarios", de: "dienstpläne" },
});

addDict({
  // queue table + escalation column
  "q.sev":       { en: "sev", ru: "уров", zh: "级别", es: "sev", de: "sev" },
  "q.alert":     { en: "alert", ru: "алерт", zh: "告警", es: "alerta", de: "alarm" },
  "q.svc":       { en: "service", ru: "сервис", zh: "服务", es: "servicio", de: "dienst" },
  "q.age":       { en: "age", ru: "возраст", zh: "时长", es: "edad", de: "alter" },
  "q.esc":       { en: "escalation", ru: "эскалация", zh: "升级", es: "escalación", de: "eskalation" },
  "q.step":      { en: "step", ru: "шаг", zh: "步骤", es: "paso", de: "schritt" },
  "q.nextIn":    { en: "next in", ru: "след. через", zh: "下一步", es: "sig. en", de: "nächster in" },
  "q.exhausted": { en: "exhausted, awaiting human", ru: "исчерпано, ждёт человека", zh: "已用尽，等待人工", es: "agotada, esperando humano", de: "erschöpft, wartet auf mensch" },
  "q.noPol":     { en: "no escalation policy", ru: "нет политики эскалации", zh: "无升级策略", es: "sin política de escalación", de: "keine eskalationsrichtlinie" },
  "q.ackedBy":   { en: "acked by", ru: "подтв.", zh: "确认人", es: "ack de", de: "best. von" },
  "q.keys":      { en: "j/k nav · enter open · a ack · r resolve · x silence", ru: "j/k выбор · enter открыть · a подтв · r решить · x заглуш", zh: "j/k 移动 · enter 打开 · a 确认 · r 解决 · x 静默", es: "j/k nav · enter abrir · a ack · r resolver · x silenciar", de: "j/k nav · enter öffnen · a best. · r lösen · x stumm" },
  "a.del":       { en: "del", ru: "удал", zh: "删", es: "borrar", de: "lösch" },
  "sel.empty":   { en: "nothing here", ru: "пусто", zh: "空", es: "nada aquí", de: "nichts hier" },
  // drawer
  "dw.stacked":  { en: "another drawer underneath", ru: "под этой ещё одна панель", zh: "下面还有一层抽屉", es: "otro panel debajo", de: "weiteres panel darunter" },
  "dw.allFailed":{ en: "all attempts failed", ru: "все попытки провалились", zh: "全部失败", es: "todos los intentos fallaron", de: "alle versuche fehlgeschlagen" },
  // incident drawer
  "incd.openAlert": { en: "open alert", ru: "открыть алерт", zh: "打开告警", es: "abrir alerta", de: "alarm öffnen" },
  "incd.unlinked":  { en: "alert unlinked", ru: "алерт отвязан", zh: "已解除关联", es: "alerta desvinculada", de: "alarm getrennt" },
  "incd.resQ":      { en: "resolve incident?", ru: "закрыть инцидент?", zh: "解决事件？", es: "¿resolver incidente?", de: "vorfall lösen?" },
  "incd.stillFiring": { en: "linked alert(s) still firing — resolve anyway?", ru: "связанные алерты ещё горят — всё равно закрыть?", zh: "关联告警仍在触发——仍要解决？", es: "alerta(s) vinculada(s) aún activa(s) — ¿resolver igual?", de: "verknüpfte alarme noch aktiv — trotzdem lösen?" },
  "incd.resAnyway": { en: "resolve anyway", ru: "всё равно закрыть", zh: "仍然解决", es: "resolver igual", de: "trotzdem lösen" },
  // deliveries
  "dl.fCh":  { en: "channel", ru: "канал", zh: "渠道", es: "canal", de: "kanal" },
  "dl.fSt":  { en: "status", ru: "статус", zh: "状态", es: "estado", de: "status" },
  "dl.all":  { en: "all", ru: "все", zh: "全部", es: "todos", de: "alle" },
  "dl.gone": { en: "(group deleted)", ru: "(группа удалена)", zh: "(已删除)", es: "(grupo borrado)", de: "(gruppe gelöscht)" },
  // destructive confirms
  "usr.delQ": { en: "delete user?", ru: "удалить пользователя?", zh: "删除用户？", es: "¿borrar usuario?", de: "nutzer löschen?" },
  "tm.delQ":  { en: "delete team?", ru: "удалить команду?", zh: "删除团队？", es: "¿borrar equipo?", de: "team löschen?" },
  "sch.delQ": { en: "delete schedule?", ru: "удалить расписание?", zh: "删除排班？", es: "¿borrar horario?", de: "dienstplan löschen?" },
  "pol.delQ": { en: "delete policy?", ru: "удалить политику?", zh: "删除策略？", es: "¿borrar política?", de: "richtlinie löschen?" },
  "sil.delQ": { en: "delete silence?", ru: "удалить заглушку?", zh: "删除静默？", es: "¿borrar silencio?", de: "stummschaltung löschen?" },
  // de polish — no english loanwords
  "dw.exhausted":    { de: "keine schritte mehr — mensch nötig" },
  "pal.newPol":      { de: "neue richtlinie" },
  "dw.noPolAttached":{ de: "keine richtlinie verknüpft" },
  "dw.kv.fingerprint":{ de: "fingerabdruck" },
  // contact labels missing in some locales
  "usr.telegram":   { zh: "telegram", ru: "телеграм", es: "telegram" },
  "usr.telegramId": { zh: "telegram id", ru: "telegram id", es: "telegram id" },
  "usr.email":      { zh: "邮箱", ru: "почта", es: "email" },
  "me.tg":          { zh: "telegram id", ru: "telegram id", es: "telegram id", de: "telegram id" },
  "me.tgPh":        { en: "chat id", ru: "chat id", zh: "chat id", es: "chat id", de: "chat id" },
});

export function useLang(): Lang {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force(x => x + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, []);
  return cur;
}
