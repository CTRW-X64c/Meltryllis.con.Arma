// src/sys/managerPermission.ts
import { ChatInputCommandInteraction, PermissionFlagsBits } from "discord.js";
import { getCommandPermissions } from "../DB-Engine/links/Permission";


export async function hasPermission(interaction: ChatInputCommandInteraction, commandName: string): Promise<boolean> {
    const { guild, user, member, memberPermissions } = interaction;

    if (!guild || !member) return false;
    if (user.id === guild.ownerId || memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;

    const [allPerm, allowed] = await Promise.all([
        getCommandPermissions(guild.id, "AllPermissions"),
        getCommandPermissions(guild.id, commandName),
    ]);

    const canRun = new Set([...allPerm, ...allowed]);

    if (canRun.size === 0) return false;

    if (canRun.has(user.id)) return true;

    const roles = Array.isArray(member.roles) ? member.roles : [...member.roles.cache.keys()];
    return roles.some((role) => canRun.has(role));
};
