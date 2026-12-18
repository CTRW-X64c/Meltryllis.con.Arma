import { RowDataPacket } from "mysql2";
import { error } from "../../logging";
import getPool from "../database";

export interface outMsgLog {
    guild: string,
    channel: string,
    enable: boolean,
    activo: string,
    ignoreCh: string[]
}

const kcheMsgLog = new Map<string, outMsgLog | null>();

export async function getMsgLog(guild: string): Promise<outMsgLog | null> {
    if (kcheMsgLog.has(guild)) return kcheMsgLog.get(guild) ?? null;

    const pool = await getPool();
    const get = await pool
        .query<RowDataPacket[]>(`SELECT guild, channel, enable, activo, ignoreCh FROM msgLog WHERE guild = ?`, [guild])
        .then(([result]) => result)
        .catch((e) => { error(`[Fallo getMsgLog]: Guild: ${guild} | Error: ${e.message}`); return null; });

    if (!get) return null;

    if (get.length === 0) {
        kcheMsgLog.set(guild, null);
        return null;
    }

    const dta = get[0];
    const getList = dta.ignoreCh ? dta.ignoreCh.split("|") : [];

    const confs: outMsgLog = {
        guild: dta.guild,
        channel: dta.channel,
        enable: Boolean(dta.enable),
        activo: dta.activo,
        ignoreCh: getList
    };

    kcheMsgLog.set(guild, confs);
    return confs;
}

export async function addMsgLog(dta: outMsgLog): Promise<boolean> {
    const addStr = dta.ignoreCh.length ? dta.ignoreCh.join("|") : null;
    const pool = await getPool();
    const add = await pool
        .query(`INSERT INTO msgLog (guild, channel, enable, activo, ignoreCh) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE channel = VALUES(channel), enable = VALUES(enable), activo = VALUES(activo), ignoreCh = VALUES(ignoreCh)`,
            [dta.guild, dta.channel, dta.enable, dta.activo, addStr])
        .then(() => true)
        .catch((e) => { error(`[Fallo addMsgLog]: Guild: ${dta.guild} | Error: ${e.message}`); return false; });

    if (add) {
        kcheMsgLog.set(dta.guild, { ...dta });
        return true;
    }
    return false;
}

export async function delMsgLog(guild: string): Promise<boolean> {
    const pool = await getPool();
    const del = await pool
        .query(`DELETE FROM msgLog WHERE guild = ?`, [guild])
        .then(() => true)
        .catch((e) => { error(`[Fallo delMsgLog]: Guild: ${guild} | Error: ${e.message}`); return false; });

    if (del) {
        kcheMsgLog.delete(guild);
        return true;
    }

    return false;
}