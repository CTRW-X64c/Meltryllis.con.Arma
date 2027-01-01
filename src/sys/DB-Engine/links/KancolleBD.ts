import getPool from '../database';
import { debug, error, info } from '../../logging';
import { RowDataPacket } from 'mysql2';

// ========================================================= masterKch ========================================================= //
export const dataKC = new Map<string, Kancolle | null>();
export interface Kancolle {
    guild: string; role: string | null;
    channel: string;
    pvp: { av: boolean; ntf: boolean };
    quest: { av: boolean; ntf: boolean };
    oem: { av: boolean; ntf: boolean };
    mnt: { av: boolean; ntf: boolean };
    mExp: { av: boolean; ntf: boolean };
    rank: { av: boolean; ntf: boolean };
    ver: { av: boolean; ntf: boolean };
    launched: { av: boolean; ntf: boolean };
}

// ==== preload ==== //
export async function preLoadKC(guildIds: string[]): Promise<void> {
    if (!guildIds.length) return;
    const startRun = Date.now();
    const pool = await getPool();
    const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT guild_id, role, channel, pvp, quest, oem, mnt, mExp, rank, ver, launched FROM kc_conf WHERE guild_id IN (?)",
        [guildIds]
    );

    const pending = new Set(guildIds);
    for (const r of rows) {
        pending.delete(r.guild_id);
        try { dataKC.set(r.guild_id, getKc(r)); }
        catch (e: any) {
            dataKC.set(r.guild_id, null);
            error(`Fallo pre-load de Guild: ${r.guild_id}: ${e.message}`, "KancolleBD");
        }
    }

    for (const id of pending) dataKC.set(id, null);

    const endRun = Date.now();
    info(`[KC-BD]: Pre-carga de configuraciones completada. Tiempo: ${endRun - startRun}ms`, "KancolleBD");
}

// ==== masterKch list ==== //
export async function getKCConfig(guild: string): Promise<Kancolle | null> {
    const kch = dataKC.get(guild)
    if (kch) return kch;

    const pool = await getPool();
    const rows = await pool
        .query<RowDataPacket[]>("SELECT guild_id, role, channel, pvp, quest, oem, mnt, mExp, rank, ver, launched FROM kc_conf WHERE guild_id = ?", [guild])
        .then(([result]) => result)
        .catch((e: any) => {
            error(`[KC-BD]: Error consultando configuraciobes de Guild: ${guild} | Error: ${e.message}`, "KancolleBD");
            return null;
        });

    if (!rows) return null;

    let out: Kancolle | null = null;
    if (rows.length > 0) {
        try { out = getKc(rows[0]); }
        catch (e: any) { error(`[KC-BD]: Config corrupta para Guild: ${guild} | Error: ${e.message}`, "KancolleBD"); }
    }

    dataKC.set(guild, out);
    debug(`[KC-BD]: Configuración cargada correctamente, Guild: ${guild}`, "KancolleBD");
    return out;
}

// ==== masterKch add ==== //
export async function addBD(guildId: string, kcData: Kancolle) {
    try {
        const pool = await getPool();
        await pool.query(
            `INSERT INTO kc_conf (guild_id, role, channel, pvp, quest, oem, mnt, mExp, rank, ver, launched) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE role = VALUES(role), channel = VALUES(channel), pvp = VALUES(pvp), quest = VALUES(quest), oem = VALUES(oem), mnt = VALUES(mnt), mExp = VALUES(mExp), rank = VALUES(rank), ver = VALUES(ver), launched = VALUES(launched)`,
            [guildId, kcData.role, kcData.channel, JSON.stringify(kcData.pvp), JSON.stringify(kcData.quest), JSON.stringify(kcData.oem), JSON.stringify(kcData.mnt), JSON.stringify(kcData.mExp), JSON.stringify(kcData.rank), JSON.stringify(kcData.ver), JSON.stringify(kcData.launched)]
        );

        dataKC.set(guildId, kcData);
        debug(`[KC-BD]: Config GUARDADA/ACTUALIZADA: Guild ${guildId}`, "KancolleBD");
        return true;
    } catch (e: any) {
        error(`[KC-BD]: Fallo añadir a datos, Guild: ${guildId} | Error: ${e}`, "KancolleBD")
        return false
    }
}

// ==== masterKch erase ==== //
export async function delKCBD(guildId: string) {
    try {
        const pool = await getPool();
        await pool.query(`DELETE FROM kc_conf WHERE guild_id = ?`, [guildId]);
        dataKC.set(guildId, null);
        debug(`[KC-BD]: Kancolle Config ELIMINADA para Guild: ${guildId}`, "KancolleBD");
    } catch (e: any) {
        error(`[KC-BD]: Error eliminando Kancolle Config: ${e.message}`, "KancolleBD");
    }
}

// === AUX === //
function getKc(r: RowDataPacket): Kancolle {
    return {
        guild: r.guild_id,
        role: r.role,
        channel: r.channel,
        pvp: JSON.parse(r.pvp),
        quest: JSON.parse(r.quest),
        oem: JSON.parse(r.oem),
        mnt: JSON.parse(r.mnt),
        mExp: JSON.parse(r.mExp),
        rank: JSON.parse(r.rank),
        ver: JSON.parse(r.ver),
        launched: JSON.parse(r.launched)
    }
};

// ========================================================= mantKche BD data ========================================================= //
export let maint: KCmant = { lastMaintStart: null, maintNotified: false, lastNotificationTime: null, MaintEnd: null, version: null };
export interface KCmant {
    lastMaintStart: Date | null,
    maintNotified: boolean,
    lastNotificationTime: Date | null,
    MaintEnd: Date | null,
    version: string | null
}

// ==== mantKche upDate ==== //
export async function updateKCmant(upD: KCmant) {
    try {
        const pool = await getPool();
        await pool.query(`INSERT INTO kc_maint (id, lastMaintStart, maintNotified, lastNotificationTime, MaintEnd, version) VALUES (1, ?, ?, ?, ?, ?) 
            ON DUPLICATE KEY UPDATE lastMaintStart = VALUES(lastMaintStart), maintNotified = VALUES(maintNotified), lastNotificationTime = VALUES(lastNotificationTime), MaintEnd = VALUES(MaintEnd), version = VALUES(version)`,
            [upD.lastMaintStart, upD.maintNotified, upD.lastNotificationTime, upD.MaintEnd, upD.version]);

        maint = { lastMaintStart: upD.lastMaintStart, maintNotified: upD.maintNotified, lastNotificationTime: upD.lastNotificationTime, MaintEnd: upD.MaintEnd, version: upD.version };
        debug(`Se actualizo la info del mantenimiento Kancolle`, "KancolleBD");
    } catch (e) {
        error(`Error al añadir nueva info de mantenimiento Kancolle: ${e}`, "KancolleBD");
    }
}

// ==== mantKche load ==== //
export async function kcheMaint() {
    try {
        const pool = await getPool();
        const [rows]: any = await pool.query("SELECT * FROM kc_maint WHERE id = 1");
        if (rows && rows.length > 0) {
            const r = rows[0];
            maint = {
                lastMaintStart: r.lastMaintStart ?? null,
                maintNotified: Boolean(r.maintNotified ?? false),
                lastNotificationTime: r.lastNotificationTime ?? null,
                MaintEnd: r.MaintEnd ?? null,
                version: r.version ?? null,
            }; debug(`Kancolle maintenance kche cargada`, "KancolleBD");
        } else debug(`Kancolle maintenance usando default kche`, "KancolleBD");
        return true
    } catch (e) {
        error(`Fallo la carga de la maintenance kche: ${e}`, "KancolleBD");
        return false
    }
}

// ========================================================= tempBD ========================================================= //
interface kchT {
    guild_id: string;
    id_key: string;
    id_msg: string;
    id_ch: string;
    sup_time: Date;
}

export async function kchTempMSg(upD: kchT) {
    try {
        const pool = await getPool();
        await pool.query(
            `INSERT INTO kc_temp_msg (guild_id, id_key, id_msg, id_ch, sup_time) VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE id_msg = VALUES(id_msg), id_ch = VALUES(id_ch), sup_time = VALUES(sup_time)`,
            [upD.guild_id, upD.id_key, upD.id_msg, upD.id_ch, upD.sup_time]
        );
        debug(`Kancolle Temp Msg GUARDADO/ACTUALIZADO: Key ${upD.id_key} (Guild ${upD.guild_id})`, "KancolleBD");
    } catch (err) {
        error(`Error guardando Kancolle Temp Msg: ${err}`, "KancolleBD");
    }
}

export async function delKchTemp(idkey: string, idguild: string) {
    try {
        const pool = await getPool();
        await pool.query(`DELETE FROM kc_temp_msg WHERE id_key = ? AND guild_id = ?`, [idkey, idguild]);
        debug(`Kancolle Temp ELIMINADA para idkey: ${idkey}`, "KancolleBD");
    } catch (err) {
        error(`Error eliminando Kancolle Temp: ${err}`, "KancolleBD");
    }
}

export async function loadKchMsg(): Promise<kchT[]> {
    try {
        const pool = await getPool();
        const [rows]: any = await pool.query("SELECT guild_id, id_key, id_msg, id_ch, sup_time FROM kc_temp_msg");
        if (rows && rows.length > 0) {
            return rows.map((r: any) => ({
                guild_id: r.guild_id,
                id_key: r.id_key,
                id_msg: r.id_msg,
                id_ch: r.id_ch,
                sup_time: r.sup_time
            }));
        }
        return [];
    } catch (err) {
        error(`Error cargando Kancolle Temp Msg: ${err}`, "KancolleBD");
        return [];
    }
}