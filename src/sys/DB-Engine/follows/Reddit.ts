// src/sys/DB-Engine/links/Reddit.ts
import { RowDataPacket } from "mysql2";
import getPool from "../database";
import { debug, error, info } from "../../logging";

export interface RedditFeed {
  id: number,
  guild_id: string,
  channel_id: string,
  subreddit_url: string,
  subreddit_name: string,
  last_post_id: string | null,
  created_at: Date,
  filter_mode: 'all' | 'media_only' | 'text_only',  //Añadiendo filtro de tipo contenido
  nsfw_protect: boolean
}

const sysKche = new Map<string, RedditFeed[] | null>();
// ===== PRELOAD ===== // 
export async function preLoadReddit(guildIds: string[]) {
  if (!guildIds.length) return;
  const startRun = Date.now();
  const pool = await getPool();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, guild_id, channel_id, subreddit_url, subreddit_name, last_post_id, filter_mode, nsfw_protect, created_at FROM reddit_feeds WHERE guild_id IN (?)`,
    [guildIds]
  );

  const grouped = new Map<string, RedditFeed[]>();
  for (const r of rows) {
    let arr = grouped.get(r.guild_id);
    if (!arr) { arr = []; grouped.set(r.guild_id, arr); }

    arr.push({
      id: r.id,
      guild_id: r.guild_id,
      channel_id: r.channel_id,
      subreddit_url: r.subreddit_url,
      subreddit_name: r.subreddit_name,
      last_post_id: r.last_post_id,
      filter_mode: r.filter_mode,
      created_at: new Date(r.created_at),
      nsfw_protect: Boolean(Number(r.nsfw_protect)),
    });
  }

  for (const id of guildIds) sysKche.set(id, grouped.get(id) ?? null);

  const endRun = Date.now();
  info(`[Reddit-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "Database");
}

// ===== GET ===== // 
export async function getRedditFeeds(guildId: string): Promise<RedditFeed[] | null> {
  const kche = sysKche.get(guildId);
  if (kche !== undefined) return kche;
  debug(`[Reddit-BD]: No se encontro cache para ${guildId}, generando nueva`)

  try {
    const pool = await getPool();
    const [rows] = await pool.query("SELECT id, guild_id, channel_id, subreddit_url, subreddit_name, last_post_id, filter_mode, nsfw_protect, created_at FROM reddit_feeds WHERE guild_id = ?",
      [guildId]
    );

    const feeds = (rows as any[]).map(row => ({
      id: row.id,
      guild_id: row.guild_id,
      channel_id: row.channel_id,
      subreddit_url: row.subreddit_url,
      subreddit_name: row.subreddit_name,
      last_post_id: row.last_post_id,
      filter_mode: row.filter_mode,
      created_at: new Date(row.created_at),
      nsfw_protect: Boolean(Number(row.nsfw_protect)),
    }));

    if (feeds.length > 0) {
      sysKche.set(guildId, feeds);
      return feeds;
    } else {
      sysKche.set(guildId, null);
      return null;
    }
  } catch (e: any) {
    error(`[Reddit-BD]: Error al cargar cache del Guild: ${guildId}: ${e.message}`, "Database");
    return null
  }
}

// ===== ADD ===== // 
export async function addRedditFeed(feed: Omit<RedditFeed, 'id' | 'created_at'>): Promise<boolean> {
  try {
    const kche = sysKche.get(feed.guild_id)
    const exist = kche?.find(f => f.subreddit_name === feed.subreddit_name) ?? null;

    const pool = await getPool();
    await pool.query(`INSERT INTO reddit_feeds (guild_id, channel_id, subreddit_url, subreddit_name, last_post_id, filter_mode, nsfw_protect) VALUES (?, ?, ?, ?, ?, ?, ?) 
      ON DUPLICATE KEY UPDATE channel_id = VALUES(channel_id), filter_mode = VALUES(filter_mode)`,
      [feed.guild_id, feed.channel_id, feed.subreddit_url, feed.subreddit_name, feed.last_post_id, feed.filter_mode, feed.nsfw_protect]
    );

    if (kche && exist) {
      exist.channel_id = feed.channel_id;
      exist.filter_mode = feed.filter_mode;
    } else {
      sysKche.delete(feed.guild_id)
      await getRedditFeeds(feed.guild_id);
    }

    debug(`[Reddit-BD]: Feed agregado/actualizado en guild ${feed.guild_id}`, "Database");
    return true;
  } catch (e: any) {
    error(`[Reddit-BD]: Error al agregar feed: ${e.message}`, "Database");
    return false
  }
}

// ===== LASTPOST ===== // 
export async function updateRedditFeedLastPost(feedId: number, lastPostId: string, guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query("UPDATE reddit_feeds SET last_post_id = ? WHERE id = ?",
      [lastPostId, feedId]
    );

    const kche = sysKche.get(guildId)
    const find = kche?.find(r => r.id === feedId)
    if (kche && find) { find.last_post_id = lastPostId }

    debug(`[Reddit-BD]: Se actualizo un feed en ${guildId}`, "Database");
  } catch (e: any) {
    error(`[Reddit-BD]: Error al actualizar feed: ${e.message}`, "Database");
  }
}

// ===== REMOVE ===== // 
interface eraseR { guild: string, id?: number, name?: string }
export async function removeRedditFeed(dta: eraseR): Promise<boolean> {
  if (!dta.id && !dta.name) return false;
  try {
    const pool = await getPool();
    if (dta.name) { await pool.query("DELETE FROM reddit_feeds WHERE guild_id = ? AND subreddit_name = ?", [dta.guild, dta.name]) }
    else { await pool.query("DELETE FROM reddit_feeds WHERE guild_id = ? AND id = ?", [dta.guild, dta.id]) }

    const kche = sysKche.get(dta.guild);
    if (kche) {
      const newkche = kche.filter((f) => dta.name ? f.subreddit_name !== dta.name : f.id !== dta.id)
      if (newkche.length === 0) { sysKche.set(dta.guild, null) }
      else { sysKche.set(dta.guild, newkche) }
    };

    debug(`[Reddit-BD]: Se elimino un feed en ${dta.guild}, renovando cache!`, "Database");
    return true
  } catch (e: any) {
    error(`[Reddit-BD]: Error al eliminar feed: ${e.message}`, "Database");
    return false
  }
}

// ===== DELETE ALL ===== // 
export async function delleteAllRedditConfig(guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query("DELETE FROM reddit_feeds WHERE guild_id = ?",
      [guildId]
    );

    sysKche.set(guildId, null)
    debug(`[Reddit-BD]: Se eliminaron todas las configuraciones de guild ${guildId}`, "Database");
  } catch (e: any) {
    error(`[BD.Reddit] Error al borrar las configuraciones de guild: ${guildId} Error: ${e.message}`, "Database");
  }
}
