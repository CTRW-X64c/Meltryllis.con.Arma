// src/sys/DB-Engine/links/Rolemoji.ts
import { RowDataPacket } from "mysql2";
import getPool from "../database";
import { debug, error, info } from "../../logging";

export interface RoleAssignment {
  id: number,
  guild_id: string,
  messageId: string,
  channelId: string,
  emoji: string,
  roleId: string
}

const sysKache = new Map<string, Map<string, RoleAssignment> | null>();
const fastIDmsg = new Set<string>()
// ============ PRELOAD ============ //
export async function preRolemoji(guildIds: string[]) {
  if (!guildIds.length) return;
  const startRun = Date.now();
  const pool = await getPool();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, guild_id, message_id, channel_id, emoji, role_id FROM role_assignments WHERE guild_id IN (?)`,
    [guildIds]
  );

  const grouped = new Map<string, Map<string, RoleAssignment>>();
  for (const r of rows) {
    let arr = grouped.get(r.guild_id);
    if (!arr) { arr = new Map<string, RoleAssignment>(); grouped.set(r.guild_id, arr); }

    const key = `${r.message_id}:${r.emoji}`;
    arr.set(key, {
      id: r.id,
      guild_id: r.guild_id,
      messageId: r.message_id,
      channelId: r.channel_id,
      emoji: r.emoji,
      roleId: r.role_id,
    });

    if (r.message_id) fastIDmsg.add(r.message_id);
  };

  for (const id of guildIds) { sysKache.set(id, grouped.get(id) ?? null) };

  const endRun = Date.now();
  info(`[Rolemoji-BD]: Pre-carga completada. ⏱️: ${endRun - startRun}ms`, "Rolemoji-BD");
}

// ============ GET ============ //
export async function getRoleAssignments(guildId: string): Promise<Map<string, RoleAssignment> | null> {
  const kche = sysKache.get(guildId)
  if (kche !== undefined) { return kche; }

  debug(`[BD.Rolemoji] Cache MISS para guild: ${guildId}, consultando BD`, "Rolemoji-BD");
  try {
    const pool = await getPool();
    const [rows] = await pool.query("SELECT id, guild_id, message_id, channel_id, emoji, role_id FROM role_assignments WHERE guild_id = ?",
      [guildId]
    );

    const assignmentMap = new Map<string, RoleAssignment>();

    for (const row of rows as any[]) {
      const key = `${row.message_id}:${row.emoji}`;
      assignmentMap.set(key, { id: row.id, guild_id: row.guild_id, messageId: row.message_id, channelId: row.channel_id, emoji: row.emoji, roleId: row.role_id });
    }

    if (assignmentMap.size > 0) {
      sysKache.set(guildId, assignmentMap);
      return assignmentMap;
    } else {
      sysKache.set(guildId, null)
      return null
    }

  } catch (err) {
    error(`[BD.Rolemoji] Error al cargar asignaciones: ${err}`, "Database");
    throw err;
  }
}

// ============ ADD ============ //
export async function setRoleAssignment(guildId: string, messageId: string, channelId: string, emoji: string, roleId: string): Promise<void> {
  try {
    const pool = await getPool();

    await pool.query(`INSERT INTO role_assignments (guild_id, message_id, channel_id, emoji, role_id) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE role_id = VALUES(role_id), channel_id = VALUES(channel_id)`,
      [guildId, messageId, channelId, emoji, roleId]
    );

    sysKache.delete(guildId);
    fastIDmsg.add(messageId)

    debug(`[BD.Rolemoji] Asignación guardada en BD y caché invalidada para guild: ${guildId}, Mensaje: ${messageId}, Emoji: ${emoji}`, "Database");
  } catch (err) {
    error(`[BD.Rolemoji] Error al guardar asignación: ${err}`, "Database");
    throw err;
  }
}

// ============ REMOVE ============ //
export async function removeRoleAssignment(guildId: string, id: number): Promise<boolean> {
  try {
    const pool = await getPool();
    await pool.query(
      "DELETE FROM role_assignments WHERE id = ? AND guild_id = ?",
      [id, guildId]
    );

    sysKache.delete(guildId);

    debug(`[BD.Rolemoji] No se encontró asignación ID ${id} en guild ${guildId} para eliminar`, "Database");
    return false;
  } catch (err) {
    error(`[BD.Rolemoji] Error al eliminar asignación ID ${id}: ${err}`, "Database");
    throw err;
  }
}

// ============ DELL ALL ============ //
export async function delleteAllRolemojiConfig(guildId: string): Promise<void> {
  try {
    const pool = await getPool();
    await pool.query(
      "DELETE FROM role_assignments WHERE guild_id = ?",
      [guildId]
    );

    sysKache.set(guildId, null)

    debug(`[BD.Rolemoji] Invalidando caché del guild: ${guildId}`, "Database");
  } catch (err) {
    error(`[BD.Rolemoji] Error al borrar las configuraciones de guild: ${guildId} Error: ${err}`, "Database");
  }
}

// ============ GetbMsg ============ //
export function get4Msg(guild: string, msgId: string): RoleAssignment[] | null {
  if (!fastIDmsg.has(msgId)) return null;

  const guildMap = sysKache.get(guild);
  if (!guildMap) return null;

  const results: RoleAssignment[] = [];
  for (const assignment of guildMap.values()) {
    if (assignment.messageId === msgId) {
      results.push(assignment);
    }
  }

  return results.length > 0 ? results : null;
}

// ============ Delebatch ============ //
export async function del4Batch(guild: string, ids: number[]) {
  if (ids.length == 0) return;
  try {
    const pool = await getPool();
    await pool.query("DELETE FROM role_assignments WHERE id IN (?)", [ids]);

    sysKache.delete(guild);
    await getRoleAssignments(guild).catch(() => null)
  } catch (e) {
    error(`[BD.Rolemoji] Error al borrar asignaciones por lote: ${e}`, "Database");
  }
}