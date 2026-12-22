import { RowDataPacket } from "mysql2";
import { debug, error, info } from "../../logging";
import getPool from "../database";

interface PixiData {
    id: number,
    guild_id: string,
    chGuild: string,
    pixiUser: string,
    pixiUserName: string,
    illustOn: boolean,
    lstPostIllust: string | null,
    mangaOn: boolean,
    lstPostManga: string | null,
    novelOn: boolean,
    lstPostNovel: string | null,
    addby: string,
    created_at: Date
}

const sysKche = new Map<string, PixiData[] | null>();
// ============ PRELOAD ============ //
export async function preLoadPixi(guildIds: string[]) {
    if (!guildIds.length) return;
    const startRun = Date.now();
    const pool = await getPool();

    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id, guild_id, chGuild, pixiUser, pixiUserName, illustOn, lstPostIllust, mangaOn, lstPostManga, novelOn, lstPostNovel, addby, created_at FROM pixivdata WHERE guild_id IN (?)`,
        [guildIds]
    );

    const grouped = new Map<string, PixiData[]>();
    for (const r of rows) {
        let arr = grouped.get(r.guild_id);
        if (!arr) { arr = []; grouped.set(r.guild_id, arr); }

        arr.push({
            id: r.id,
            guild_id: r.guild_id,
            chGuild: r.chGuild,
            pixiUser: r.pixiUser,
            pixiUserName: r.pixiUserName,
            illustOn: r.illustOn,
            lstPostIllust: r.lstPostIllust,
            mangaOn: r.mangaOn,
            lstPostManga: r.lstPostManga,
            novelOn: r.novelOn,
            lstPostNovel: r.lstPostNovel,
            addby: r.addby,
            created_at: r.created_at
        });
    }

    for (const id of guildIds) sysKche.set(id, grouped.get(id) ?? null);

    const endRun = Date.now();
    info(`[Pixiv-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "Pixiv-BD");
}

// ============ GET ============ //
export async function guildPixiFollow(guild: string): Promise<PixiData[] | null> {
    const kche = sysKche.get(guild);
    if (kche !== undefined) return kche;
    debug(`[Pixiv-BD]: No se encontro cache para ${guild}, generando nueva`)

    try {
        const pool = await getPool()
        const [rows] = await pool.query("SELECT id, guild_id, chGuild, pixiUser, pixiUserName, illustOn, lstPostIllust, mangaOn, lstPostManga, novelOn, lstPostNovel, addby, created_at FROM pixivdata WHERE guild_id = ?", [guild])

        const out = rows as PixiData[]
        if (out.length > 0) {
            sysKche.set(guild, out);
            return out
        } else {
            sysKche.set(guild, null);
            return null;
        }

    } catch (e: any) {
        error(e.message)
        return null
    }
}

// ============ ADD ============ //
export async function addPixiFollow(dta: Omit<PixiData, "id" | "created_at" | "lstPostIllust" | "lstPostManga" | "lstPostNovel">) {
    try {
        const pool = await getPool();
        await pool.query(`
            INSERT INTO pixivdata (guild_id, chGuild, pixiUser, pixiUserName, illustOn, mangaOn, novelOn, addby) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE chGuild = ?, illustOn = ?, mangaOn = ?, novelOn = ?`,
            [dta.guild_id, dta.chGuild, dta.pixiUser, dta.pixiUserName, dta.illustOn, dta.mangaOn, dta.novelOn, dta.addby, dta.chGuild, dta.illustOn, dta.mangaOn, dta.novelOn]);

        const kche = sysKche.get(dta.guild_id);
        if (kche) {
            const existing = kche.find(x => x.pixiUser === dta.pixiUser);
            if (existing) {
                existing.chGuild = dta.chGuild;
                existing.illustOn = dta.illustOn;
                existing.mangaOn = dta.mangaOn;
                existing.novelOn = dta.novelOn;
            } else {
                sysKche.delete(dta.guild_id);
                await guildPixiFollow(dta.guild_id);
            }
        };

        debug(`[Pixiv-BD]: se añadio/actualizo la cache de ${dta.guild_id}`)
        return true;
    } catch (e: any) {
        error(`[Pixiv-BD]: Fallo al añadir/actualizar follow en ${dta.guild_id} | Error: ${e.message}`)
        return false;
    }
}

// ============ DEL FOLLOW ============ //
interface delFoll { gldPi: string, idPi?: number, usrPi?: string }
export async function deletePixi(dta: delFoll) {
    if (!dta.idPi && !dta.usrPi) return false;
    const pool = await getPool();
    try {
        if (dta.idPi) { await pool.query("DELETE FROM pixivdata WHERE guild_id = ? AND id = ?", [dta.gldPi, dta.idPi]); }
        else if (dta.usrPi) { await pool.query("DELETE FROM pixivdata WHERE guild_id = ? AND pixiUser = ?", [dta.gldPi, dta.usrPi]); }

        const kche = sysKche.get(dta.gldPi);
        if (kche) {
            const newKche = kche.filter(x => dta.usrPi ? x.pixiUser !== dta.usrPi : x.id !== dta.idPi)
            if (newKche.length > 0) sysKche.set(dta.gldPi, newKche)
            else sysKche.set(dta.gldPi, null);
        }

        debug(`[Pixiv-BD]: se borro el follow del servidor ${dta.gldPi}`)
        return true;
    } catch (e: any) {
        error(`[Pixiv-BD]: Error al borrar follow del server ${dta.gldPi} | Error: ${e.message}`)
        return false;
    }
}

// ============ LASTPOST UPDATE ============ //
export async function updatePixi(guild: string, pixiUser: string, lstPostIllust: string | null, lstPostManga: string | null, lstPostNovel: string | null) {
    try {
        const pool = await getPool()
        await pool.query("UPDATE pixivdata SET lstPostIllust = ?, lstPostManga = ?, lstPostNovel = ? WHERE guild_id = ? AND pixiUser = ?", [lstPostIllust, lstPostManga, lstPostNovel, guild, pixiUser])

        const kch = sysKche.get(guild);
        if (kch) {
            const exist = kch.find(x => x.pixiUser === pixiUser)
            if (exist) {
                exist.lstPostIllust = lstPostIllust;
                exist.lstPostManga = lstPostManga;
                exist.lstPostNovel = lstPostNovel;
            }
        }

        debug(`[Pixiv-BD]: se actualizo lastPost de ${guild}`)
    } catch (e: any) {
        error(`[Pixiv-BD]: Error al actualizar lastpost del servidor ${guild} | Error: ${e.message}`)
    }
}

// ============ ERASE COMPLETO ============ //
export async function erasePixi(guildo: string) {
    const pool = await getPool();
    try {
        await pool.query(`DELETE FROM pixivdata WHERE guild_id = ?`, [guildo])
        sysKche.set(guildo, null)

        debug(`[Pixiv-BD]: Se borraron los follows de pixiv del servidor: ${guildo}`)
    } catch (e: any) {
        error(`[Pixiv-BD]: Fallo borrar los follows de pixiv del servidor: ${guildo} | Error: ${e.message} `)
    }
}

