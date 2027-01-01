// src/sys/DB-Engine/links/Youtube.ts
import { RowDataPacket } from "mysql2";
import getPool from "../database";
import { debug, error, info } from "../../logging";

export interface YouTubeFeed {
  id: number,
  guild_id: string,
  channel_id: string,
  youtube_channel_id: string,
  youtube_channel_name: string,
  rss_url: string,
  last_video_id: string | null,
  created_at: Date
}

const sysKche = new Map<string, YouTubeFeed[] | null>();
// ===== PRELOAD ===== // 
export async function preLoadYT(guildIds: string[]) {
  if (!guildIds.length) return;
  const startRun = Date.now();
  const pool = await getPool();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT  id, guild_id, channel_id, youtube_channel_id, youtube_channel_name, rss_url, last_video_id, created_at FROM youtube_feeds WHERE guild_id IN (?)`,
    [guildIds]
  );

  const grouped = new Map<string, YouTubeFeed[]>();
  for (const r of rows) {
    let arr = grouped.get(r.guild_id);
    if (!arr) { arr = []; grouped.set(r.guild_id, arr); }

    arr.push({
      id: r.id,
      guild_id: r.guild_id,
      channel_id: r.channel_id,
      youtube_channel_id: r.youtube_channel_id,
      youtube_channel_name: r.youtube_channel_name,
      rss_url: r.rss_url,
      last_video_id: r.last_video_id,
      created_at: new Date(r.created_at)
    });
  }

  for (const id of guildIds) sysKche.set(id, grouped.get(id) ?? null);

  const endRun = Date.now();
  info(`[YT-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "Database");
}

// ===== GET ===== // 
export async function getYouTubeFeeds(guildId: string): Promise<YouTubeFeed[] | null> {
  const kche = sysKche.get(guildId)
  if (kche !== undefined) return kche;
  debug(`[YT-BD]: No se encontro cache para ${guildId}, generando nueva`)

  try {
    const pool = await getPool();
    const [rows] = await pool.query(
      "SELECT id, guild_id, channel_id, youtube_channel_id, youtube_channel_name, rss_url, last_video_id, created_at FROM youtube_feeds WHERE guild_id = ?",
      [guildId]
    );

    const feeds = (rows as any[]).map(row => ({
      id: row.id,
      guild_id: row.guild_id,
      channel_id: row.channel_id,
      youtube_channel_id: row.youtube_channel_id,
      youtube_channel_name: row.youtube_channel_name,
      rss_url: row.rss_url,
      last_video_id: row.last_video_id,
      created_at: new Date(row.created_at)
    }));

    if (feeds.length > 0) {
      sysKche.set(guildId, feeds);
      return feeds;
    } else {
      sysKche.set(guildId, null);
      return null;
    }

  } catch (err) {
    error(`[YT-BD] Error al cargar feeds: ${err}`, "Database");
    return null
  }
}

// ===== ADD ===== // 
export async function addYouTubeFeed(feed: Omit<YouTubeFeed, 'id' | 'created_at'>): Promise<boolean> {
  try {
    const pool = await getPool();
    await pool.query(
      `INSERT INTO youtube_feeds (guild_id, channel_id, youtube_channel_id, youtube_channel_name, rss_url, last_video_id) VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE channel_id = VALUES(channel_id)`,
      [feed.guild_id, feed.channel_id, feed.youtube_channel_id, feed.youtube_channel_name, feed.rss_url, feed.last_video_id]
    );

    const kche = sysKche.get(feed.guild_id);
    const exist = kche?.find(f => f.youtube_channel_id === feed.youtube_channel_id);
    if (kche && exist) {
      exist.channel_id = feed.channel_id;
    } else {
      sysKche.delete(feed.guild_id);
      await getYouTubeFeeds(feed.guild_id);
    };

    debug(`[YT-BD]: Feed agregado para guild: ${feed.guild_id}`, "Database");
    return true;
  } catch (err) {
    error(`[YT-BD]: Error al agregar feed: ${err}`, "Database");
    return false
  }
}

// ===== UPDATE LAST ===== // 
export async function updateYouTubeFeedLastVideo(id: number, lastVideoId: string, guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query(`UPDATE youtube_feeds SET last_video_id = ? WHERE id = ?`,
      [lastVideoId, id]
    );

    const kche = sysKche.get(guildId);
    const find = kche?.find(f => f.id === id);
    if (kche && find) { find.last_video_id = lastVideoId; }

    debug(`[YT-BD]: Se actualizo lastPost en guild: ${guildId}`, "Database");
  } catch (err) {
    error(`[YT-BD]: Error al actualizar feed: ${err}`, "Database");
  }
}

// ===== DELETE FOLLOW ===== // 
interface eraseYT { guild: string, id?: number, chID?: string }
export async function removeYouTubeFeed(dta: eraseYT): Promise<boolean> {
  if (!dta.id && !dta.chID) return false
  try {
    const pool = await getPool();
    if (dta.chID) { await pool.query(`DELETE FROM youtube_feeds WHERE guild_id = ? AND youtube_channel_id = ?`, [dta.guild, dta.chID]); }
    else { await pool.query(`DELETE FROM youtube_feeds WHERE guild_id = ? AND id = ?`, [dta.guild, dta.id]); }

    const kche = sysKche.get(dta.guild)
    if (kche) {
      const newkche = kche.filter(f => dta.chID ? f.youtube_channel_id !== dta.chID : f.id !== dta.id);
      if (newkche.length > 0) sysKche.set(dta.guild, newkche);
      else sysKche.set(dta.guild, null);
    }

    debug(`[YT-BD]: Feed eliminado para guild: ${dta.guild}, canal YouTube: ${dta.chID || dta.id}`, "Database");
    return true;
  } catch (err) {
    error(`[YT-BD]: Error al eliminar feed: ${err}`, "Database");
    return false;
  }
}

// ===== DELETE ALL ===== // 
export async function deleteAllYoutubeConfig(guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query(
      "DELETE FROM youtube_feeds WHERE guild_id = ?",
      [guildId]
    );

    sysKche.set(guildId, null);
    debug(`[YT-BD]: Todas las configuraciones eliminadas para guild: ${guildId}`, "Database");
  } catch (err) {
    error(`[YT-BD]: Error al borrar las configuraciones de guild: ${guildId} Error: ${err}`, "Database");
  }
}
