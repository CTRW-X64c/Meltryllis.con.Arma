// sys/DB-Engine/links/Mangadex.ts
import getPool from "../database";
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { debug, error, info } from "../../logging";

export interface MangadexFeed {
  id: number,
  guild_id: string,
  channel_id: string,
  RSS_manga: string,
  mangaUrl: string,
  language: string;
  manga_title: string,
  last_chapter: string | null,
  created_at: Date
}

const sysKche = new Map<string, MangadexFeed[] | null>();
// ============ PRELOAD ============ //
export async function preLoadDex(guildIds: string[]) {
  if (!guildIds.length) return;
  const startRun = Date.now();
  const pool = await getPool();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, guild_id, channel_id, RSS_manga, mangaUrl, language, manga_title, last_chapter, created_at FROM mangadex_feeds WHERE guild_id IN (?)`,
    [guildIds]
  );

  const grouped = new Map<string, MangadexFeed[]>();
  for (const r of rows) {
    let arr = grouped.get(r.guild_id);
    if (!arr) { arr = []; grouped.set(r.guild_id, arr); }

    arr.push({
      id: r.id,
      guild_id: r.guild_id,
      channel_id: r.channel_id,
      RSS_manga: r.RSS_manga,
      mangaUrl: r.mangaUrl,
      language: r.language,
      manga_title: r.manga_title,
      last_chapter: r.last_chapter,
      created_at: new Date(r.created_at),
    });
  }

  for (const id of guildIds) sysKche.set(id, grouped.get(id) ?? null);

  const endRun = Date.now();
  info(`[MDex-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "MD-BD");
}

// ============ GET DEX ============ //
export async function getMangadexFeeds(guildId: string): Promise<MangadexFeed[] | null> {
  const kche = sysKche.get(guildId)
  if (kche !== undefined) return kche;
  debug(`[MDex-BD]: No se encontro cache para ${guildId}, generando nueva`)

  try {
    const pool = await getPool();
    const [rows] = await pool.query(
      "SELECT id, guild_id, channel_id, RSS_manga, mangaUrl, language, manga_title, last_chapter, created_at FROM mangadex_feeds WHERE guild_id = ?",
      [guildId]
    );

    const feeds = (rows as any[]).map(row => ({
      id: row.id,
      guild_id: row.guild_id,
      channel_id: row.channel_id,
      RSS_manga: row.RSS_manga,
      mangaUrl: row.mangaUrl,
      language: row.language,
      manga_title: row.manga_title,
      last_chapter: row.last_chapter,
      created_at: new Date(row.created_at)
    }));

    if (feeds.length > 0) {
      sysKche.set(guildId, feeds);
      return feeds;
    } else {
      sysKche.set(guildId, null);
      return null;
    };

  } catch (err) {
    error(`[MDex-BD]: Error al cargar feeds: ${err}`, "Database");
    return null;
  }
}

// ============ ADD DEX ============ //
export async function AddMangadexFeed(feed: Omit<MangadexFeed, 'id' | 'created_at' | 'last_chapter'>): Promise<boolean> {
  try {
    const pool = await getPool();
    await pool.query(
      `INSERT INTO mangadex_feeds (guild_id, channel_id, RSS_manga, mangaUrl, language, manga_title) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE RSS_manga = VALUES(RSS_manga), language = VALUES(language)`,
      [feed.guild_id, feed.channel_id, feed.RSS_manga, feed.mangaUrl, feed.language, feed.manga_title]
    );

    const kche = sysKche.get(feed.guild_id);
    const exist = kche?.find(f => f.channel_id === feed.channel_id && f.mangaUrl === feed.mangaUrl);
    if (kche && exist) {
      exist.RSS_manga = feed.RSS_manga;
      exist.language = feed.language;
      exist.manga_title = feed.manga_title;
    } else {
      sysKche.delete(feed.guild_id)
      await getMangadexFeeds(feed.guild_id)
    }

    debug(`[MDex-BD]: Se agrego/actualizo feed de ${feed.guild_id}`)
    return true
  } catch (err) {
    error(`[MDex-BD]: Error al agregar/actualizar feed: ${err}`, "Database");
    return false
  }
}

// ============ UPDATE LASTCHAPTER ============ //
export async function updateMangadexFeedLastChapter(id: number, lastChapter: string, guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query(
      "UPDATE mangadex_feeds SET last_chapter = ? WHERE id = ?",
      [lastChapter, id]
    );

    const kache = sysKche.get(guildId);
    const feed = kache?.find(f => f.id === id);
    if (kache && feed) {
      feed.last_chapter = lastChapter;
    }

    debug(`[BD.Mangadex] Último capítulo actualizado para feed ${id} en guild: ${guildId}`, "Database");
  } catch (err) {
    error(`[MDex-BD]: Error al actualizar feed: ${err}`, "Database");
    throw err;
  }
}

// ============ REMOVE DEX ============ //
export async function removeMangadexFeed(guildId: string, feedId: number): Promise<boolean> {
  try {
    const pool = await getPool();
    const [result] = await pool.query(
      "DELETE FROM mangadex_feeds WHERE guild_id = ? AND id = ?",
      [guildId, feedId]
    );

    const header = result as ResultSetHeader;
    if (header.affectedRows > 0) {
      const hvKch = sysKche.get(guildId)
      if (hvKch) {
        const feed = hvKch.filter((item) => item.id !== feedId)
        if (feed.length === 0) {
          sysKche.set(guildId, null);
        } else {
          sysKche.set(guildId, feed);
        }
      }
      debug(`[MDex-BD]: Feed ID ${feedId} eliminado en guild ${guildId}`, "Database");
      return true;
    }

    debug(`[MDex-BD]: No se encontró feed ID ${feedId} en guild ${guildId} para eliminar`, "Database");
    return false;
  } catch (err) {
    error(`[MDex-BD]: Error al eliminar feed: ${err}`, "Database");
    throw err;
  }
}

// ============ DELETE ALL ============ //
export async function delleteAllMangadexConfig(guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query(
      "DELETE FROM mangadex_feeds WHERE guild_id = ?",
      [guildId]
    );

    sysKche.set(guildId, null)
    debug(`[MDex-BD]: Invalidando caché del guild: ${guildId}`, "Database");
  } catch (err) {
    error(`[MDex-BD]: Error al borrar las configuraciones de guild: ${guildId} Error: ${err}`, "Database");
  }
}
