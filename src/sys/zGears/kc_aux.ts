// src/sys/zGears/kc_aux.ts
import i18next from "i18next";
import { notifyKC, notifyType } from "../../bgProcess/KanCron";
import { maint, updateKCmant } from "../DB-Engine/links/KancolleBD";
import { debug, error } from "../logging";
import { getDtaApi } from "./_engineMeltApis"
import emj from '../../../adds/otros/emojis.json'

// ========================================================= fetchMaint ========================================================= //
let kcTimmers = new Map<string, NodeJS.Timeout>();
let ntfMantData: ntfMant = { MaintDate: null, endMantDate: null, url: null, tweetInfo: null, version: null };
const idStart = `mntStar`, idStarPre = 'mntStar24h', idEnd = `mntEnd`;
const minuts = 60 * 1_000, HORA = 60 * minuts;

interface TweetInfoTl { jp: string, es: string, en: string }
interface ntfMant { MaintDate: Date | null, endMantDate: Date | null, url: string | null, tweetInfo: TweetInfoTl | null, version: string | null };

export async function mantChk() {
    const processData = await getDtaApi<updateDta>("kancolle-update")
    if (!processData) return;

    const newMaintStartStr = processData.manteStar ?? null;
    if (!newMaintStartStr) return;
    const newMaintEndStr = processData.manteEmd ?? null;
    //startManteTimes
    const newMaintDate = new Date(newMaintStartStr);
    const lastMantTime = maint?.lastMaintStart ? maint.lastMaintStart.getTime() : null;
    const newMantTime = newMaintDate.getTime();
    // endManteTimes
    const endMantDate = newMaintEndStr ? new Date(newMaintEndStr) : null;
    const lastEndTime = maint?.MaintEnd ? maint.MaintEnd.getTime() : null;
    const endMantTime = endMantDate ? endMantDate.getTime() : null;
    // version
    const version = processData.version ?? null

    if (lastMantTime !== newMantTime) {
        maint.lastMaintStart = newMaintDate;
        maint.MaintEnd = endMantDate;
        maint.maintNotified = false;
        maint.version = version
        await updateKCmant({ lastMaintStart: newMaintDate, maintNotified: false, lastNotificationTime: null, MaintEnd: endMantDate, version: version });
    }

    if ((lastEndTime && endMantTime) && lastEndTime !== endMantTime) {
        if (kcTimmers.has(idEnd)) kcTimmers.delete(idEnd)
        maint.MaintEnd = endMantDate;
        await updateKCmant({ lastMaintStart: maint.lastMaintStart, maintNotified: maint.maintNotified, lastNotificationTime: maint.lastNotificationTime, MaintEnd: endMantDate, version: maint.version });
    }

    if (maint.maintNotified === false) {
        if (newMantTime < Date.now()) {
            debug(`🔧 Mantenimiento pasado detectado en BD. Marcando como notificado silenciosamente.`, "KancolleBD");
            maint.maintNotified = true;
            await updateKCmant({ lastMaintStart: newMaintDate, maintNotified: true, lastNotificationTime: null, MaintEnd: endMantDate, version: processData.version ?? null });
            return;
        }

        debug(`🔧 Anunciando nuevo mantenimiento a los servidores: ${newMaintStartStr}`, "KancolleBD");
        ntfMantData.MaintDate = newMaintDate; ntfMantData.endMantDate = endMantDate; ntfMantData.url = processData.twtURL; ntfMantData.tweetInfo = processData.tweTxt;
        notifyKC("mntAviso");
        maint.maintNotified = true;
        await updateKCmant({ lastMaintStart: newMaintDate, maintNotified: true, lastNotificationTime: new Date(), MaintEnd: endMantDate, version: maint.version });
    }
    if (!kcTimmers.has(idStart) || !kcTimmers.has(idEnd) || !kcTimmers.has(idStarPre)) { startMant().catch(() => null); }
}


// ===== notifyMaint ===== //
async function startMant() {
    try {
        if (!maint.lastMaintStart) return;
        const now = getNowJST(), INItime = JSTtoUTC(maint.lastMaintStart);
        if (!INItime) return;
        const mntStar = INItime.getTime();
        const leftStart = mntStar - now;

        if (leftStart > 0 && leftStart < (4 * HORA)) {
            if (leftStart > HORA && !kcTimmers.has(idStart)) {
                const mntStr = leftStart - HORA;
                const timer1h = setTimeout(() => {
                    notifyKC(idStart);
                    kcTimmers.delete(idStart);
                }, mntStr);
                kcTimmers.set(idStart, timer1h);
                debug(`[KanCron]: Establecido ${idStart} en ${Math.round(mntStr / minuts)} min`);
            }
        }

        if (leftStart > 0 && leftStart < (14 * HORA)) { // pre Start12h
            if (leftStart > (12 * HORA) && !kcTimmers.has(idStarPre)) {
                const p12StrA = leftStart - (12 * HORA);
                const timer24hS = setTimeout(() => {
                    notifyKC(idStarPre);
                    kcTimmers.delete(idStarPre);
                }, p12StrA);
                kcTimmers.set(idStarPre, timer24hS);
                debug(`[KanCron]: Establecido ${idStarPre} en ${Math.round(p12StrA / minuts)} min`);
            }
        }

        if (leftStart > 0 && leftStart < (8 * HORA)) { // pre Start6h
            if (leftStart > (6 * HORA) && !kcTimmers.has(idStarPre)) {
                const p12StrB = leftStart - (6 * HORA);
                const timer24hS = setTimeout(() => {
                    notifyKC(idStarPre);
                    kcTimmers.delete(idStarPre);
                }, p12StrB);
                kcTimmers.set(idStarPre, timer24hS);
                debug(`[KanCron]: Establecido ${idStarPre} en ${Math.round(p12StrB / minuts)} min`);
            }
        }

        if (maint.MaintEnd && !kcTimmers.has(idEnd)) {
            const ENDtime = JSTtoUTC(maint.MaintEnd);
            if (ENDtime) {
                const maintEndMs = new Date(ENDtime).getTime();
                const leftEnd = maintEndMs - now;
                if (leftEnd > 0 && leftEnd < (12 * HORA)) {
                    const endoMeinto = setTimeout(() => {
                        notifyKC(idEnd);
                        kcTimmers.delete(idEnd);
                    }, leftEnd);
                    kcTimmers.set(idEnd, endoMeinto);
                    debug(`[KanCron]: Establecido ${idEnd} en ${Math.round(leftEnd / minuts)} min`);
                }
            }
        }
    } catch (e) { error(`Error al programar temporizadores de mantenimiento: ${e}`, "KancolleBD"); }
}

// ========================================================= Euxiliares ========================================================= //
export function allLefts() {
    // Reglas mes: 1-31, 100 = ultimo dia del mes; Semana: domingo = 0 - sabado = 6, def= 1 lunes (1); Minutos: 0-59 def 0
    return {
        pvp: turnDate(leftTimeConv({ type: 'daily', hours: [3, 15] })), // PvP Dual
        pvp3h: turnDate(leftTimeConv({ type: 'daily', hours: 3 })), // PvP 03:00
        pvp15h: turnDate(leftTimeConv({ type: 'daily', hours: 15 })), // PvP 15:00
        oem: turnDate(leftTimeConv({ type: 'monthly', targetDay: 1, hours: 0 })), // Extra Operaciones
        dQuest: turnDate(leftTimeConv({ type: 'daily', hours: 5 })), // Misiones diarias
        wQuest: turnDate(leftTimeConv({ type: 'weekly', targetDay: 1, hours: 5 })), // Misiones semanales
        mQuest: turnDate(leftTimeConv({ type: 'monthly', targetDay: 1, hours: 5 })), // Misiones Mensuales
        qQuest: turnDate(leftTimeConv({ type: 'quarterly', targetDay: 1, hours: 5 })), // Misiones trimestrales
        dPtCutof: turnDate(leftTimeConv({ type: 'daily', hours: [2, 14] })), // Rank cutoof
        mPtCutof: turnDate(leftTimeConv({ type: 'monthly', targetDay: 100, hours: 22 })), // Rank cutoof mensuales
        mExp: turnDate(leftTimeConv({ type: 'monthly', targetDay: 15, hours: 12 })) // Expediciones mensuales
    };
}

// === misiones === //
function aQuest() {
    const now = getNowJST(), tokyoDate = new Date(now);
    const dayOfWeek = tokyoDate.getDay(); // 1 = lunes
    const numDay = tokyoDate.getDate(); // 1 - 31
    const month = tokyoDate.getMonth(); // 0 = enero, 11 = diciembre
    // === msg === //
    let aviso = `\n## ${emj.KC.Daily} DIARIAS!!`
    if (dayOfWeek === 1) aviso += `\n## ${emj.KC.Weekly} SEMANALES!!`
    if (numDay === 1) aviso += `\n## ${emj.KC.Monthly} MENSUALES!!`
    if (numDay === 1 && [2, 5, 8, 11].includes(month)) aviso += `\n## ${emj.KC.Quarterly} TRIMESTRALES (Quarterly)!!` //Marzo, Junio, Septiembre, Diciembre
    return aviso;
}

function lQusty() {
    const cmpDay = 23 * HORA; // Fix por chek de 24hrs
    const now = getNowJST() + cmpDay, tokyoDate = new Date(now);
    const month = tokyoDate.getMonth(); // 0 = enero, 11 = diciembre
    // === msg === //
    let aviso = `## PREAVISO DE RESET DE MISONES: \n\n# ${emj.KC.Monthly} MENSUALES!!`
    if ([2, 5, 8, 11].includes(month)) aviso += `\n# ${emj.KC.Quarterly} TRIMESTRALES (Quarterly)!!` //Marzo, Junio, Septiembre, Diciembre 
    return aviso;
}

// === timeDateConvert === //
export function turnDate(data: number) {
    const fixTime = data + 20_000; // añadido tiempo de compensacion
    const d = Math.floor(fixTime / 86400000);
    const h = Math.floor((fixTime % 86400000) / 3600000);
    const m = Math.floor((fixTime % 3600000) / 60000);
    const s = Math.floor((fixTime % 60000) / 1000);
    const t = [];

    if (d >= 1) t.push(d === 1 ? "1 día" : `${d} días`);
    if (h >= 1) t.push(h === 1 ? "1 hora" : `${h} horas`);
    if (m >= 1) t.push(m === 1 ? "1 minuto" : `${m} minutos`);
    if (s > 0 && d === 0 && h === 0 && m === 0) t.push(s === 1 ? "1 segundo" : `${s} segundos`);
    return t.join(', ') || '0 segundos';
}

// === multiTz === //
export function mantDates(start: Date | null, end: Date | null) {
    let sJP = "TBA", eJP = "TBA", sUTC = "TBA", eUTC = "TBA", sMX = "TBA", eMX = "TBA";
    const aUTC = 9 * 60 * 60 * 1000, aMX = 15 * 60 * 60 * 1000;
    if (start) { // Start Date
        const sDate = start.getTime(), UCTMant = sDate - aUTC, MXmant = sDate - aMX;
        sJP = new Date(start).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'medium' }) + " hrs";
        sUTC = new Date(UCTMant).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'medium' }) + " hrs";
        sMX = new Date(MXmant).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'medium' }) + " hrs";
    }
    if (end) { // End Date
        const eDate = end.getTime(), UTCendMant = eDate - aUTC, MXmantEnd = eDate - aMX;
        eJP = new Date(end).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'medium' }) + " hrs";
        eUTC = new Date(UTCendMant).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'medium' }) + " hrs";
        eMX = new Date(MXmantEnd).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'medium' }) + " hrs";
    }
    return { sJP, eJP, sUTC, eUTC, sMX, eMX }
}

// === getLeftTime === //
type timSlap = 'daily' | 'weekly' | 'monthly' | 'quarterly';
interface timeData { type: timSlap; hours: number | number[]; minutes?: number; targetDay?: number; targetMonths?: number[]; }
export function leftTimeConv(opts: timeData): number {
    const nowTime = getNowJST();
    const tokyoDate = new Date(nowTime)
    const getLastDay = new Date(tokyoDate.getFullYear(), tokyoDate.getMonth() + 1, 0).getDate();
    const isLastDay = (opts.targetDay === 100) ? getLastDay : (opts.targetDay || 1);

    let target = new Date(tokyoDate);
    target.setMinutes(opts.minutes || 0, 0, 0); /* hora target */
    if (opts.type === 'daily') { /* Soporte para multi horas del dia*/
        const hours = Array.isArray(opts.hours) ? opts.hours : [opts.hours];
        hours.sort((a, b) => a - b);

        let found = false;
        for (const h of hours) {
            target.setHours(h);
            if (target.getTime() > nowTime) {
                found = true;
                break;
            }
        }
        if (!found) { // Si ya paso el dia/hora pasamos al siguiente dia
            target.setHours(hours[0]);
            target.setDate(target.getDate() + 1);
        }

    } else if (opts.type === 'monthly') {
        target.setDate(isLastDay);
        target.setHours(opts.hours as number);

        if (target.getTime() <= nowTime) { /*Si ya fue lo cambiamos a la sigueinte mes */
            target.setMonth(target.getMonth() + 1);
        }

    } else if (opts.type === 'weekly') {
        const tDay = opts.targetDay || 1; // Por defecto Lunes (1)
        target.setHours(opts.hours as number);

        let daysUntilTarget = tDay - target.getDay();
        if (daysUntilTarget < 0) daysUntilTarget += 7;

        if (daysUntilTarget === 0 && target.getTime() <= nowTime) { /*Si ya fue lo cambiamos a la sigueinte semana */
            daysUntilTarget = 7;
        }

        target.setDate(target.getDate() + daysUntilTarget);

    } else if (opts.type === 'quarterly') {
        const months = opts.targetMonths || [2, 5, 8, 11]; //KC default
        months.sort((a, b) => a - b);

        const currentYear = tokyoDate.getFullYear();
        let targetFound = false;
        for (const m of months) {
            target.setDate(1); // Anti desbordamientos
            target.setFullYear(currentYear);
            target.setMonth(m);
            target.setDate(isLastDay);
            target.setHours(opts.hours as number);

            if (target.getTime() > nowTime) {
                targetFound = true;
                break;
            }
        }

        if (!targetFound) { /* ya no esta en el año*/
            target.setDate(1);
            target.setFullYear(currentYear + 1);
            target.setMonth(months[0]);
            target.setDate(isLastDay);
            target.setHours(opts.hours as number);
        }
    }
    const fnTime = target.getTime() - nowTime; // NO TOCAR!!
    return fnTime;
}

// === TZcore === //
export function JSTtoUTC(dateInput: string | Date | null | undefined): Date | null {
    if (!dateInput) return null;
    if (dateInput instanceof Date) return new Date(dateInput.getTime());
    const match = dateInput.match(/^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/);
    if (match) {
        const [_, year, month, day, hours, minutes, seconds] = match.map(Number);
        return new Date(Date.UTC(year, month - 1, day, hours - 9, minutes, seconds));
    }

    try {
        const parsed = new Date(dateInput);
        return isNaN(parsed.getTime()) ? null : parsed;
    } catch {
        return null;
    }
}

export function getNowJST(): number {
    const now = new Date();
    return now.getTime() + (now.getTimezoneOffset() * 60 * 1000) + (9 * 60 * 60 * 1000);
}

// === fetchData === //
export async function fetchData(url: string) {
    let chkData;
    try { chkData = await fetch(url); }
    catch (e) { error(`❌ Error de red al obtener DATA: ${e}`); return null }
    if (!chkData.ok) return null;
    return chkData
}

// =================================================================================================================================== //
// =========================================================== SitchNotify =========================================================== //
// =================================================================================================================================== //
interface fiDo { name: string, value: string, inline?: boolean };
interface presetsKC {
    title: { A: string, B: string },
    desc: { ini: string, l30: string, l15: string, fn: string },
    urlPic: { A?: string, B?: string },
    field: { A: fiDo[], B?: fiDo[] },
    mTimmer: number,
    ntfy: { ntf_30: boolean, ntf_15: boolean, ntf_end: boolean },
    url?: string,
    foot?: string
};

export async function rawPreset(type: notifyType): Promise<presetsKC | null> {
    const rst = allLefts(), minuts = 60 * 1_000;
    let vlueTxt = i18next.t("commands:kancolle.bgProsses.siwtchNotify_vText", { a1: rst.pvp, a2: rst.oem, a3: rst.mExp, a4: rst.dQuest, a5: rst.wQuest, a6: rst.mQuest, a7: rst.qQuest, a8: rst.dPtCutof, a9: rst.mPtCutof });
    if (maint.lastMaintStart && (maint.lastMaintStart.getTime() > getNowJST())) {
        const resTime = maint.lastMaintStart.getTime() - getNowJST();
        const mantData = "\n" + "> Mantenimiento:" + "\n" + `**⏰ INICIA EN:** ${turnDate(resTime)}` + "\n\n"
        if (!["mntStar", "mntStar24h"].includes(type)) vlueTxt += mantData;
    }
    // ===== switch ===== //
    switch (type) {
        case "pvp": // Aviso PvPs
            const timePvp = leftTimeConv({ type: 'daily', hours: [3, 15] });
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_pvp_title"), B: i18next.t("commands:kancolle.bgProsses.siwtchNotify_pvp_uTitle"), },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_pvp_desc"),
                    l30: i18next.t("commands:kancolle.bgProsses.siwtchNotify_pvp_desc_30"),
                    l15: i18next.t("commands:kancolle.bgProsses.siwtchNotify_pvp_desc_15"),
                    fn: i18next.t("commands:kancolle.bgProsses.siwtchNotify_pvp_uDesc"),
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset"), value: vlueTxt }] },
                mTimmer: timePvp,
                ntfy: { ntf_30: true, ntf_15: true, ntf_end: true, },
                urlPic: { A: "https://i.imgur.com/rhaHOhq.png" }
            };
        // ======================================== QUEST ======================================== //
        case "quest": // Aviso Diarias
            const timeQuest = leftTimeConv({ type: 'daily', hours: 5 });
            const tx = aQuest();
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_title"), B: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_uTitle") },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_desc", { a1: tx }),
                    l30: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_desc_30m", { a1: tx }),
                    l15: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_desc_15", { a1: tx }),
                    fn: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_uDesc", { a1: tx }),
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset"), value: vlueTxt }] },
                mTimmer: timeQuest,
                ntfy: { ntf_30: true, ntf_15: true, ntf_end: true, },
                urlPic: { A: "https://i.imgur.com/pJZdK4i.jpeg" }
            };
        case "quest24h": // Aviso Mensuales/Quaterly
            const reset = lQusty()
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_quest_title"), B: "TBA" },
                desc: {
                    ini: `${reset} \n\n ## > RESET EN 24 HRS`,
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset_A_F"), value: vlueTxt }] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://i.imgur.com/2pCJyiW.jpeg" }
            };
        // ======================================== OEM NTFY ======================================== //
        case "oem":
            const timeOem = leftTimeConv({ type: 'monthly', targetDay: 1, hours: [0] });
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_title"), B: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_uTitle") },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_desc"),
                    l30: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_desc_30m"),
                    l15: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_desc_15"),
                    fn: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_uDesc"),
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset"), value: vlueTxt }] },
                mTimmer: timeOem,
                ntfy: { ntf_30: true, ntf_15: true, ntf_end: true, },
                urlPic: { A: "https://i.imgur.com/72A2KNE.png", }
            };
        case "oem24h": // pre aviso OEM
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_oem_title"), B: "TBA" },
                desc: {
                    ini: `# REINICIO EN 24 HRS!!`,
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset_A_F"), value: vlueTxt }] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://pbs.twimg.com/media/FOqFIkaXIAMbdMy.jpg" }
            };
        // ========================================  MEXP NTFY ======================================== //
        case "mExp":
            const timemExp = leftTimeConv({ type: 'monthly', targetDay: 15, hours: 12 });
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mExp_title"), B: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mExp_uTitle") },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mExp_desc"),
                    l30: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mExp_desc_30m"),
                    l15: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mExp_desc_15"),
                    fn: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mExp_uDesc"),
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset"), value: vlueTxt }] },
                mTimmer: timemExp,
                ntfy: { ntf_30: true, ntf_15: true, ntf_end: true, },
                urlPic: { A: "https://i.redd.it/pbl5gjzvaqy31.png" }
            };
        case "mExp24h": // pre aviso mExp
            return {
                title: { A: "EXPEDICIONES MENSUALES!", B: "TBA" },
                desc: {
                    ini: `# REINICIO EN 24 HRS!!`,
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset_A_F"), value: vlueTxt }] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://i.redd.it/pbl5gjzvaqy31.png" }
            }
        // ======================================== Mantenimiento ======================================== //
        case "mntStar24h": // preaviso 12hrs
            const clkStr = JSTtoUTC(maint.lastMaintStart);
            if (!clkStr) return null;
            const strLtime = clkStr.getTime() - getNowJST();
            const outSLT = turnDate(strLtime);

            return {
                title: { A: "MANTENIMIENTO!!", B: "TBA" },
                desc: {
                    ini: `# EL MANTENIMIENTO INICIA EN ${outSLT.toUpperCase()}!!`,
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset_A"), value: vlueTxt }] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://i.imgur.com/zTF3hlZ.png" }
            };
        case "mntStar": // aviso inico
            const endRawDate = JSTtoUTC(maint.MaintEnd);
            const endDate = endRawDate ? new Date(endRawDate).toLocaleString('es-MX', { hour12: false }) : `\`TBA!\``;
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_1h_uTitle"), B: i18next.t("commands:kancolle.bgProsses.siwtchNotify_1h_uTitle") },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mntsStart", { a1: endDate }),
                    l30: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mntsStart_30"),
                    l15: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mntsStart_15"),
                    fn: i18next.t("commands:kancolle.bgProsses.siwtchNotify_1h_uDesc", { a1: endDate, a2: maint.version ?? "unknown" }),
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset_A"), value: vlueTxt }] },
                mTimmer: 60 * minuts,
                ntfy: { ntf_30: true, ntf_15: true, ntf_end: true, },
                urlPic: { A: "https://i.imgur.com/zTF3hlZ.png", B: "https://i.imgur.com/ed3cVTh.png" }
            };
        case "mntAviso": // aviso de nuevo mante
            if (!ntfMantData.MaintDate) return null;
            const tokyoDate = getNowJST(), INItime = JSTtoUTC(ntfMantData.MaintDate), ENDtime = JSTtoUTC(ntfMantData.endMantDate);;
            const left2start = INItime ? turnDate(INItime.getTime() - tokyoDate) : "TBA";
            const lef2end = ENDtime ? turnDate(ENDtime.getTime() - tokyoDate) : "TBA";
            const tim = mantDates(ntfMantData.MaintDate, ntfMantData.endMantDate)
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_1h_uTitle"), B: "TBA" },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_mntStart_des"), l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: {
                    A: [
                        { name: '> ***Tiempo restante:***', value: `⏰ INICIO: \`${left2start}\` \n⏰ TERMINO:  \`${lef2end}\`` },
                        { name: "> ***🇯🇵 JST*** | ***GMT+9***", value: `📅 INICIO: \`${tim.sJP}\` \n📅 TERMINO: \`${tim.eJP}\`` },
                        { name: "> ***🌐 UTC***", value: `📅 INICIO: \`${tim.sUTC}\` \n📅 TERMINO: \`${tim.eUTC} \`` },
                        { name: "> ***🇲🇽 MX_City*** | ***🇸🇻 SV*** | ***🇨🇷 CR*** | ***GMT-6***", value: `📅 INICO: \`${tim.sMX}\` \n📅 TERMINO: \`${tim.eMX}\`` },
                        { name: "> ***Tweet del anuncio:***", value: ntfMantData.tweetInfo ? ntfMantData.tweetInfo.jp : "No disponible!" },
                        { name: "> ***Tweet traducido al Español:***", value: ntfMantData.tweetInfo ? ntfMantData.tweetInfo.es : "No disponible!" },
                        { name: "> ***Tweet traducido al Inglés:***", value: ntfMantData.tweetInfo ? ntfMantData.tweetInfo.en : "No disponible!" }
                    ]
                },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://i.imgur.com/sInDmjs.jpeg" },
                url: ntfMantData.url ? ntfMantData.url : undefined
            }
        case "mntEnd": // aviso fin mante
            return {
                title: { A: i18next.t("commands:kancolle.bgProsses.siwtchNotify_1h_uTitle"), B: "TBA" },
                desc: {
                    ini: i18next.t("commands:kancolle.bgProsses.siwtchNotify_endMant", { a1: maint.version ?? "unknown" }),
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset_A_F"), value: vlueTxt }] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://i.imgur.com/sInDmjs.jpeg" }
            };
        case "rank":
            return {
                title: { A: `**Senka.su - Ranking Cutoff!!**`, B: "**Mostrando actualizacion de pts.**" },
                desc: { ini: `## Ranking Cutoff!`, l30: "TBA", l15: "TBA", fn: "TBA" },
                field: { A: [], B: [] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: { A: "https://i.imgur.com/ZzQLWQ6.png" }
            };
        case "verntf":
            if (!maint.version) return null
            return {
                title: { A: `**SE DETECTÓ UN CAMBIO DE VERSIÓN:** `, B: "TBA" },
                desc: {
                    ini: ntfMantData.version ? `## Nueva version: ${ntfMantData.version} ${emj.cmn.arrowR} ${maint.version}` : `## Nueva version: ${maint.version}`,
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [{ name: i18next.t("commands:kancolle.bgProsses.siwtchNotify_nextReset"), value: vlueTxt }] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: {}
            };
        case "launched":
            const launchDta = await getDtaApi<launchIn>("kancolle-launch");
            if (!launchDta || !launchDta.ships.length) return null;

            const txtLaun: string[] = [];
            launchDta.ships.forEach(laun => txtLaun.push(`> ID: ${laun.id} \n**Nombre:** ${laun.name} \n**Type:** ${laun.type} \n**Class:** ${laun.class} \n**Astillero:** ${laun.builder} \n**Botadura**: ${laun.dateForm}`))

            return {
                title: { A: `🎉🎉 BIRTHDAYS 🎉🎉`, B: "TBA" },
                desc: {
                    ini: `## ${launchDta.today} \n\n${txtLaun.length ? txtLaun.join("\n\n") : ""}`,
                    l30: "TBA", l15: "TBA", fn: "TBA"
                },
                field: { A: [] },
                mTimmer: 0,
                ntfy: { ntf_30: false, ntf_15: false, ntf_end: false, },
                urlPic: {},
                foot: "KanColle - JP Time: 03:00hrs"
            }
        // ======================================== END ======================================== //
        default:
            error("[KanCron]: ALGO LLEGO AL DEFAULT DEL SWITCH!!")
            return null;
    }
};

// =========================================================== CALLDATAS =========================================================== //
interface senka { num: number, name: string, updatedIn: string, nameJP: string, isUpdate: boolean, top1: number, top5: number, top20: number, top100: number, top500: number }
interface bonodere {
    number: number, nameJP: string, nameEN: string, update: boolean,
    cutOff: { t1: number, t5: number, t20: number, t100: number, t500: number },
    best: {
        t1: { valor: number, year: number, month: string },
        t5: { valor: number, year: number, month: string },
        t20: { valor: number, year: number, month: string },
        t100: { valor: number, year: number, month: string },
        t500: { valor: number, year: number, month: string },
    },
    worst: {
        t1: { valor: number, year: number, month: string },
        t5: { valor: number, year: number, month: string },
        t20: { valor: number, year: number, month: string },
        t100: { valor: number, year: number, month: string },
        t500: { valor: number, year: number, month: string },

    }
}

export interface rankInt { // Rank interface
    JapanTime: string,
    Senka: senka[],
    Bonodere: bonodere[]
}

interface updateDta { // Update interface
    twtURL: string | null,
    manteStar: string | null,
    manteEmd: string | null,
    version?: string,
    tweTxt: { jp: string, es: string, en: string }
}

interface launchIn {
    today: string,
    ships: {
        id: number,
        name: string,
        type: string,
        class: string,
        builder: string,
        dateForm: string
    }[]
}