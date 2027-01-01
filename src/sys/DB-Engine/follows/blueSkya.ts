import { RowDataPacket } from "mysql2";
import { debug, error, info } from "../../logging";
import getPool from "../database";

interface bsky {
    id: number,
    guild_id: string,
    chanel: string,
    bskyUserId: string,
    bskyUserName: string,
    lastPost: string | null,
    addby: string,
    modo: boolean,
    lang: string | null,
    created_at: Date,
}

const sysKche = new Map<string, bsky[] | null>();
// ===== PRELOAD ===== // 
export async function preLoadBsky(guildIds: string[]) {
    if (!guildIds.length) return;
    const startRun = Date.now();
    const pool = await getPool();

    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id, guild_id, chanel, bskyUserId, bskyUserName, lastPost, addby, modo, lang, created_at FROM blueskya WHERE guild_id IN (?)`, [guildIds]
    );

    const grouped = new Map<string, bsky[]>();
    for (const r of rows) {
        let arr = grouped.get(r.guild_id);
        if (!arr) { arr = []; grouped.set(r.guild_id, arr); }

        arr.push({
            id: r.id,
            guild_id: r.guild_id,
            chanel: r.chanel,
            bskyUserId: r.bskyUserId,
            bskyUserName: r.bskyUserName,
            lastPost: r.lastPost,
            addby: r.addby,
            modo: r.modo,
            lang: r.lang,
            created_at: new Date(r.created_at),
        });
    }

    for (const id of guildIds) sysKche.set(id, grouped.get(id) ?? null);

    const endRun = Date.now();
    info(`[BSKY-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "Database");
}

// ===== GET ===== // 
export async function getGuildBSky(guild: string): Promise<bsky[] | null> {
    const kche = sysKche.get(guild);
    if (kche !== undefined) return kche
    debug(`[BSKY-BD]: No se encontro cache para ${guild}, generando nueva`)

    try {
        const pool = await getPool();
        const [rows] = await pool.query("SELECT id, guild_id, chanel, bskyUserId, bskyUserName, lastPost, addby, modo, lang, created_at FROM blueskya WHERE guild_id = ?", [guild]);
        const out = rows as bsky[];

        if (out.length > 0) {
            sysKche.set(guild, out)
            return out
        } else {
            sysKche.set(guild, null);
            return null;
        }

    } catch (e: any) {
        error(`[BSKY-BD]: Falló la recuperación de datos de blueskya: ${e.message}`, "DB.blueskya");
        return null;
    }
}

// ===== ADD ===== // 
export async function addFollowBSky(dta: Omit<bsky, "id" | "created_at" | "lastPost">) {
    const pool = await getPool();
    try {
        await pool.query(`INSERT INTO blueskya (guild_id, chanel, bskyUserId, bskyUserName, addby, modo, lang) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE chanel = ?, lang = ?, modo = ?`,
            [dta.guild_id, dta.chanel, dta.bskyUserId, dta.bskyUserName, dta.addby, dta.modo, dta.lang, dta.chanel, dta.lang, dta.modo]);

        const kche = sysKche.get(dta.guild_id);
        const exist = kche?.find((f) => f.bskyUserId === dta.bskyUserId)

        if (kche && exist) {
            exist.chanel = dta.chanel;
            exist.modo = dta.modo;
            exist.lang = dta.lang;
        } else {
            sysKche.delete(dta.guild_id);
            await getGuildBSky(dta.guild_id);
        }

        debug(`[BSKY-BD]: Follow agregado o actualizado correctamente, Guild: ${dta.guild_id}`, "Database")
        return true
    } catch (e: any) { error(`[BSKY-BD]: Error al añadir el seguimiento de blueskya: ${e.message}`, "DB.blueskya"); return false }

}

// ===== DELETE ===== // 
interface delInt { gremio: string, id?: number, userId?: string }
export async function deleteBskyFollow(dta: delInt) {
    if (!dta.id && !dta.userId) return;
    const pool = await getPool();
    try {
        if (dta.id) await pool.query("DELETE FROM blueskya WHERE guild_id = ? AND id = ?", [dta.gremio, dta.id]);
        else { await pool.query("DELETE FROM blueskya WHERE guild_id = ? AND bskyUserId = ?", [dta.gremio, dta.userId]); }

        const kche = sysKche.get(dta.gremio);
        if (kche) {
            const newKche = kche.filter((f) => dta.userId ? f.bskyUserId !== dta.userId : f.id !== dta.id);
            if (newKche.length > 0) sysKche.set(dta.gremio, newKche)
            else sysKche.set(dta.gremio, null)
        }

        debug(`[BSKY-BD]: Follow eliminado correctamente, Guild: ${dta.gremio}`, "Database")
        return true
    } catch (e: any) { error(`[BSKY-BD]: Error al eliminar el seguimiento de blueskya: ${e.message}`, "DB.blueskya"); return false }
}

// ===== UPDATE LAST ===== // 
interface updatePost { guild_id: string, user_id: string, post_id: string }
export async function updateBskyLastPost(dta: updatePost) {
    try {
        const pool = await getPool();
        await pool.query("UPDATE blueskya SET lastPost = ? WHERE guild_id = ? AND bskyUserId = ?", [dta.post_id, dta.guild_id, dta.user_id]);

        const kche = sysKche.get(dta.guild_id);
        const oldDta = kche?.find((f) => f.bskyUserId === dta.user_id);
        if (kche && oldDta) {
            oldDta.lastPost = dta.post_id;
        }

        debug(`[BSKY-BD]: Post actualizado correctamente, Guild: ${dta.guild_id}`, "Database")
    } catch (e: any) { error(`[BSKY-BD]: Error al actualizar el último post de blueskya: ${e.message}`, "DB.blueskya") }
}

// ===== DELLETE ALL ===== // 
export async function bdEraseBlueSky(guildo: string) {
    const pool = await getPool();
    try {
        await pool.query(`DELETE FROM blueskya WHERE guild_id = ?`, [guildo])
        sysKche.set(guildo, null)

        debug(`[BSKY-BD]: Todos los follows de blueskya borrados correctamente, Guild: ${guildo}`, "Database")
    } catch (e) {
        error(`[BSKY-BD]: Fallo borrar los seguidores de bsky del servidor: ${guildo} | Error: ${e} `)
    }
}

