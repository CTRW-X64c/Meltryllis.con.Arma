// src/client/coreCommands/rolemojiEvents.ts
import { Client, MessageReaction, User, PartialMessageReaction, PartialUser, GuildMember } from "discord.js";
import { debug, error } from "../sys/logging";
import { getRoleAssignments, preRolemoji, removeRoleAssignment } from "../sys/DB-Engine/links/Rolemoji";
import { Events } from "discord.js";

// ===== INIT ===== //
export async function registerRolemojiEvents(client: Client) {
    try {
        const allGldsRaw = client.guilds.cache.values();
        const idGuilds = Array.from(allGldsRaw).map((g) => g.id);
        await preRolemoji(idGuilds).catch((e: any) => { // preLoad Kche BD
            error(`Error cargando preRolemoji: ${e.message}`, "RolemojiEvents");
            return null;
        });
    } catch (e) { error(`Error en rolemojiEvents: ${e}`, "RolemojiEvents"); }

    rolemojiCore(client);
}

// ===== CORE ===== //
export function rolemojiCore(client: Client) {
    debug('Event listeners for role assignment are being registered.', "RolemojiEvents");
    client.on(Events.MessageReactionAdd, async (reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) => {
        debug(`Event 'messageReactionAdd' triggered by user ${user.username} for reaction ${reaction.emoji.name}`, "RolemojiEvents");
        if (user.id === client.user!.id) return;

        const fgld = reaction.message.guildId ?? reaction.message.guild?.id;
        const assignments = fgld ? await getRoleAssignments(fgld) : null;
        if (!assignments) return

        const emojiKey = reaction.emoji.id ? reaction.emoji.id : reaction.emoji.name;
        if (!emojiKey) return;

        const key = `${reaction.message.id}:${emojiKey}`;
        const keyConfs = assignments.get(key);
        if (!keyConfs) return;

        const vMsg = await reacSolve(reaction, keyConfs.id);
        if (!vMsg) return;

        if (user.partial) { try { await user.fetch() } catch { return } };

        const guildo = vMsg.message.guild;
        if (!guildo) return;

        const member = guildo.members.cache.get(user.id) ?? await guildo.members.fetch(user.id).catch(() => null);
        if (!member) return;

        try {
            const role = guildo.roles.cache.get(keyConfs.roleId) ?? await guildo.roles.fetch(keyConfs.roleId).catch(async (e: any) => {
                if (e?.code === 10011) await removeRoleAssignment(guildo.id, keyConfs.id);
                return null;
            });

            if (role) await member.roles.add(role)
        } catch (e: any) { error(` Error en rolemoji, Error: ${e} | Guild: ${guildo}`, "RolemojiEvents"); }
    });

    /* ========= Removedor de Roles ========= */

    client.on(Events.MessageReactionRemove, async (reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) => {
        debug(`Event 'messageReactionRemove' triggered by user ${user.username} for reaction ${reaction.emoji.name}`, "RolemojiEvents");
        if (user.id === client.user!.id) return;

        const fgld = reaction.message.guildId ?? reaction.message.guild?.id;
        const assignments = fgld ? await getRoleAssignments(fgld) : null;
        if (!assignments) return;

        const emojiKey = reaction.emoji.id ? reaction.emoji.id : reaction.emoji.name;
        if (!emojiKey) return;

        const key = `${reaction.message.id}:${emojiKey}`;
        const keyConfs = assignments.get(key);
        if (!keyConfs) return;

        const vMsg = await reacSolve(reaction, keyConfs.id);
        if (!vMsg) return;

        if (user.partial) { try { await user.fetch() } catch { return } };

        const guildo = vMsg.message.guild;
        if (!guildo) return;

        const member: GuildMember | null = guildo.members.cache.get(user.id) ?? await guildo.members.fetch(user.id).catch(() => null);
        if (!member) return;

        try {
            const role = guildo.roles.cache.get(keyConfs.roleId) ?? await guildo.roles.fetch(keyConfs.roleId).catch(async (e: any) => {
                if (e?.code === 10011) await removeRoleAssignment(guildo.id, keyConfs.id);
                return null;
            });

            if (role) await member.roles.remove(role);
        } catch (e: any) { error(` Error en rolemoji, Error: ${e} | Guild: ${guildo}`, "RolemojiEvents"); }
    });
}

// ===== ReacSolve ===== //
const FallCodes = new Set([10003, 10008, 10014]);
async function reacSolve(reaction: MessageReaction | PartialMessageReaction, id: number): Promise<MessageReaction | null> {
    try {
        if (reaction.partial) reaction = await reaction.fetch();

        if (reaction.message.partial) await reaction.message.fetch();

        return reaction as MessageReaction;
    } catch (e: any) {
        if (FallCodes.has(e?.code)) {
            if (reaction.message.guildId) { await removeRoleAssignment(reaction.message.guildId, id) };
            return null;
        };

        error(`No se pudo recuperar reaccion / message parcial, Error: ${e.message}`, "RolemojiEvents");
        return null;
    }
}
