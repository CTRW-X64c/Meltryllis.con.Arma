import { RowDataPacket } from "mysql2";
import { debug, error, info } from "../../logging";
import getPool from "../database";

interface FollowTweetX {
    id: number,
    guild_id: string,
    canal: string,
    xUser: string,
    lastPost: string | null,
    lang: string | null,
    Domain: string | null,
    addBy: string,
    onlyMedia: boolean,
    created_at: Date
}

const sysKche = new Map<string, FollowTweetX[] | null>()
// ============ PRELOAD ============ //
export async function preLoadFollowTweet(guildIds: string[]) {
    if (!guildIds.length) return;
    const startRun = Date.now();
    const pool = await getPool();

    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id, guild_id, canal, xUser, lastPost, lang, Domain, addBy, onlyMedia, created_at FROM followTweetX WHERE guild_id IN (?)`,
        [guildIds]
    );

    const grouped = new Map<string, FollowTweetX[]>();
    for (const r of rows) {
        let arr = grouped.get(r.guild_id);
        if (!arr) { arr = []; grouped.set(r.guild_id, arr); }

        arr.push({
            id: r.id,
            guild_id: r.guild_id,
            canal: r.canal,
            xUser: r.xUser,
            lastPost: r.lastPost,
            lang: r.lang,
            Domain: r.Domain,
            addBy: r.addBy,
            onlyMedia: Boolean(Number(r.onlyMedia)),
            created_at: new Date(r.created_at)
        });
    };

    for (const id of guildIds) sysKche.set(id, grouped.get(id) ?? null);

    const endRun = Date.now();
    info(`[X-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "Twitter-BD");
}

// ============ GET ============ //
export async function followTweetonGuild(guildId: string): Promise<FollowTweetX[] | null> {
    try {
        const kche = sysKche.get(guildId)
        if (kche !== undefined) return kche;
        debug(`[X-BD]: No se encontro cache para ${guildId}, generando nueva`)

        const pool = await getPool();
        const [rows] = await pool.query(`SELECT id, guild_id, canal, xUser, lastPost, lang, Domain, addBy, onlyMedia, created_at FROM followTweetX WHERE guild_id = ?`,
            [guildId]);

        const out = rows as FollowTweetX[];
        if (out.length > 0) {
            sysKche.set(guildId, out);
            return out;
        } else {
            sysKche.set(guildId, null);
            return null;
        };

    } catch (e) {
        error(`Falló la recuperación de datos de followTweet: ${e}`);
        return null;
    }
}

// ============ UPDATE LASTPOST ============ //
export async function updateFollowTweet(gremio: string, canal: string, xUser: string, lastPost: string): Promise<boolean> {
    try {
        const pool = await getPool();
        await pool.query(`UPDATE followTweetX SET lastPost = ? WHERE guild_id = ? AND canal = ? AND xUser = ?`,
            [lastPost, gremio, canal, xUser]);

        const findOld = sysKche.get(gremio) ?? null;
        const fnd = findOld?.find(f => f.xUser === xUser);
        if (fnd) fnd.lastPost = lastPost;

        debug(`[X-BD]: se actualizo lastPost de ${gremio}`)
        return true;
    } catch (e) {
        error(`[X-BD]: Falló la actualización de datos de followTweet: ${e}`);
        return false;
    }
}

// ============ DELETE FOLLOW ALL ============ //
export async function deleteFollowTweetByGuild(guild: string): Promise<void> {
    try {
        const pool = await getPool();
        await pool.query(`DELETE FROM followTweetX WHERE guild_id = ?`, [guild]);

        debug(`[X-BD]: se borraron todos los follows de ${guild}`)
        sysKche.set(guild, null)
    } catch (e) {
        error(`[X-BD]: Falló la eliminación de datos de followTweet (Guild): ${e}`);
    }
}

// ============ ADD ============ //
export async function addFollowTweet(dta: Omit<FollowTweetX, 'id' | 'created_at'>): Promise<boolean> {
    try {
        const kache = sysKche.get(dta.guild_id)
        const exist = kache?.find(f => f.xUser === dta.xUser) ?? null;

        const pool = await getPool();
        await pool.query(`
            INSERT INTO followTweetX (guild_id, canal, xUser, lang, Domain, addBy, onlyMedia) VALUES (?, ?, ?, ?, ?, ?, ?) 
            ON DUPLICATE KEY UPDATE canal = ?, lang = ?, Domain = ?, onlyMedia = ?`,
            [dta.guild_id, dta.canal, dta.xUser, dta.lang, dta.Domain, dta.addBy, dta.onlyMedia,
            dta.canal, dta.lang, dta.Domain, dta.onlyMedia]);

        if (exist) {
            exist.canal = dta.canal;
            exist.lang = dta.lang;
            exist.Domain = dta.Domain;
            exist.onlyMedia = dta.onlyMedia;
        } else {
            sysKche.delete(dta.guild_id)
            await followTweetonGuild(dta.guild_id)
        }

        debug(`[X-BD]: se añadio/actualizo el follow en ${dta.guild_id}`)
        return true;
    } catch (e) {
        error(`[X-BD]: Falló la operación en followTweet: ${e}`);
        return false;
    }
}

// ============ FindUser ============ //
export async function checFollowUser(gremio: string, user: string): Promise<FollowTweetX[] | null> {
    const kche = sysKche.get(gremio);
    if (kche) return kche.filter(f => f.xUser === user);
    try {
        const pool = await getPool();
        const [rows] = await pool.query("SELECT id, guild_id, canal, xUser, lastPost, lang, Domain, addBy, onlyMedia, created_at FROM followTweetX WHERE guild_id = ? AND xUser = ?",
            [gremio, user]);
        return rows as FollowTweetX[];
    } catch (e) {
        error(`[X-BD]: Falló la recuperación de datos de followTweet en guild: ${e} `);
        return null;
    }
}

// ============ DELETE FOLLOW ============ //
interface deleteFollowInt { gremio: string, id?: number, xUser?: string }
export async function deleteFollowTweet(dta: deleteFollowInt): Promise<boolean> {
    try {
        const { gremio, id, xUser } = dta;
        if (!id && !xUser) return false;

        const pool = await getPool();
        if (id) await pool.query(`DELETE FROM followTweetX WHERE guild_id = ? AND id = ? `, [gremio, id])
        else await pool.query(`DELETE FROM followTweetX WHERE guild_id = ? AND xUser = ? `, [gremio, xUser]);

        const kche = sysKche.get(gremio);
        if (kche) {
            const newLis = kche.filter(f => dta.xUser ? f.xUser !== xUser : f.id !== id);
            if (newLis.length === 0) { sysKche.set(gremio, null) }
            else { sysKche.set(gremio, newLis) }
        }

        debug(`[X-BD]: Se eliminaron los follows de ${dta.gremio}`)
        return true;
    } catch (e) {
        error(`[X-BD]: Falló la eliminación de datos de followTweet(ID): ${e} `);
        return false;
    }
}
