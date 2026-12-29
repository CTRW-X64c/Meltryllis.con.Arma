// src/Events-Commands/commands/permissions.ts
import {
    ChatInputCommandInteraction, PermissionFlagsBits, SlashCommandBuilder, EmbedBuilder, MessageFlags, AutocompleteInteraction,
  /*Botones*/ ButtonBuilder, ButtonStyle, ActionRowBuilder, ButtonInteraction
} from "discord.js";
import { addCommandPermission, removeCommandPermission, listCommandPermissions, clearGuildPermissions, PermissionEntry } from "../../sys/DB-Engine/links/Permission";
import { error, info } from "../../sys/logging";
import i18next from "i18next";

let configurableCommands: { name: string, description: string }[] = [];
let commandChoices: { name: string, value: string }[] = [];

export async function permisosAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const permlist = interaction.options.getFocused().toLowerCase();
    const filtered = commandChoices.filter(choice => choice.name.toLowerCase().includes(permlist));

    await interaction.respond(filtered.slice(0, 25));
};

export async function registerPermissionsCommand(commandsList: { name: string, description: string }[] = []) {
    configurableCommands = commandsList.filter(cmd => cmd.name !== 'hola' && cmd.name !== 'owner' && cmd.name !== 'permisos' && cmd.name !== 'play' && cmd.name !== 'skip' && cmd.name !== 'stop' && cmd.name !== 'queue');
    commandChoices = [
        ...configurableCommands.map(cmd => ({
            name: `/${cmd.name} - ${cmd.description}`,
            value: cmd.name
        })),
        { name: "Musica - /play /skip /stop /queue", value: "play /stop /skip /queue" },
        { name: "Todos los permisos", value: "AllPermissions" }
    ];

    const permissions = new SlashCommandBuilder()
        .setName("permisos")
        .setDescription(i18next.t("commands:permisos.slashBuilder.description"))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(s => s.setName("añadir").setDescription(i18next.t("commands:permisos.slashBuilder.add_description"))
            .addStringOption(o => o.setName("comando").setDescription(i18next.t("commands:permisos.slashBuilder.add_option_description")).setRequired(true).setAutocomplete(true))
            .addRoleOption(o => o.setName("rol").setDescription(i18next.t("commands:permisos.slashBuilder.option_rol")).setRequired(false))
            .addUserOption(o => o.setName("usuario").setDescription(i18next.t("commands:permisos.slashBuilder.option_usuario")).setRequired(false))
        )
        .addSubcommand(s => s.setName("remover").setDescription(i18next.t("commands:permisos.slashBuilder.remove_description"))
            .addStringOption(o => o.setName("comando").setDescription(i18next.t("commands:permisos.slashBuilder.remove_option_description")).setRequired(true).setAutocomplete(true))
            .addRoleOption(o => o.setName("rol").setDescription(i18next.t("commands:permisos.slashBuilder.option_rol")).setRequired(false))
            .addUserOption(o => o.setName("usuario").setDescription(i18next.t("commands:permisos.slashBuilder.option_usuario")).setRequired(false))
        )
        .addSubcommand(s => s.setName("lista").setDescription(i18next.t("commands:permisos.slashBuilder.list_description"))
            .addStringOption(o => o.setName("comando").setDescription(i18next.t("commands:permisos.slashBuilder.list_option_description")).setRequired(false).setAutocomplete(true))
        )
        .addSubcommand(s => s.setName("limpiar").setDescription(i18next.t("commands:permisos.slashBuilder.clear_description"))
        );

    return [permissions] as SlashCommandBuilder[];
};

const isRunning = new Map<string, boolean>()
export async function handlePermissionsCommand(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const { memberPermissions, guild, user } = interaction;
    if (!guild) { await interaction.editReply(i18next.t("common:Errores.noGuild")); return; }

    const isAdmin = memberPermissions?.has(PermissionFlagsBits.Administrator) || guild.ownerId === user.id;
    if (!isAdmin) { await interaction.editReply({ content: i18next.t("common:Errores.isAdmin"), }); return; }

    try {
        if (isRunning.get(guild.id)) { await interaction.editReply({ content: i18next.t("common:Errores.isRunning", { a1: interaction.commandName }) }); return; };
        isRunning.set(guild.id, true)

        const subcommand = interaction.options.getSubcommand();
        switch (subcommand) {
            case "añadir":
                await addPerm(interaction, guild.id).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /permissions añadir: ${e}`) });
                break;
            case "remover":
                await removePerm(interaction, guild.id).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /permissions remover: ${e}`) });
                break;
            case "lista":
                await listPerm(interaction, guild.id).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /permissions lista: ${e}`) });
                break;
            case "limpiar":
                await clearPerms(interaction, guild.id).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /permissions limpiar: ${e}`) });
                break;
        }
    } catch (e: any) {
        error(`Error ejecutando comando Permisos: ${e}`);
        if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName })); }
        else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}

// =============== addPermisos =============== //
async function addPerm(interaction: ChatInputCommandInteraction, guildId: string) {
    const targetRole = interaction.options.getRole("rol");
    const targetUser = interaction.options.getUser("usuario");
    const commandName = interaction.options.getString("comando", true);

    if (!targetRole && !targetUser) {
        await interaction.editReply({ content: i18next.t("commands:permisos.interacciones.add_error") });
        return;
    }

    const targetId = targetRole ? targetRole.id : targetUser!.id;
    const type = targetRole ? 'ROLE' : 'USER';
    const name = targetRole ? targetRole.name : targetUser!.username;
    const commandInfo = configurableCommands.find(cmd => cmd.name === commandName);
    const commandDisplay = commandInfo ? `\`/${commandInfo.name}\` (${commandInfo.description})` : `\`/${commandName}\``;
    const i18Type = type === 'ROLE' ? 'rol' : 'usuario';
    const userGivePerm = interaction.user.id;

    try {
        const success = await addCommandPermission(guildId, targetId, type, commandName, userGivePerm);

        if (success) {
            await interaction.editReply({
                content: i18next.t("commands:permisos.interacciones.add_success", { a1: name, a2: i18Type, a3: commandDisplay })
            });

        } else {
            await interaction.editReply({
                content: i18next.t("commands:permisos.interacciones.add_error_01", { a1: name, a2: commandDisplay })
            });
        }
    } catch (err) {
        error(`Error DB addPerm: ${err}`);
        await interaction.editReply({ content: i18next.t("commands:permisos.interacciones.error_add") });
    }
}

// =============== removerPermisos =============== //

async function removePerm(interaction: ChatInputCommandInteraction, guildId: string) {
    const targetRole = interaction.options.getRole("rol");
    const targetUser = interaction.options.getUser("usuario");
    const commandName = interaction.options.getString("comando", true);

    if (!targetRole && !targetUser) {
        await interaction.editReply({ content: i18next.t("commands:permisos.interacciones.remove_error_target") });
        return;
    }

    const targetId = targetRole ? targetRole.id : targetUser!.id;
    const name = targetRole ? targetRole.name : targetUser!.username;
    const commandInfo = configurableCommands.find(cmd => cmd.name === commandName);
    const commandDisplay = commandInfo ? `\`/${commandInfo.name}\` (${commandInfo.description})` : `\`/${commandName}\``;

    try {
        const removed = await removeCommandPermission(guildId, targetId, commandName);

        if (removed) {
            await interaction.editReply({
                content: i18next.t("commands:permisos.interacciones.remove_success", { a1: name, a2: commandDisplay }),
            });
        } else {
            await interaction.editReply({
                content: i18next.t("commands:permisos.interacciones.remove_error", { a1: name, a2: commandDisplay }),
            });
        }
    } catch (err) {
        error(`Error al revocar permiso: ${err}`);
        await interaction.editReply({ content: i18next.t("commands:permisos.interacciones.error_remove") });
    }
}

// =============== listaPermisos =============== //

async function listPerm(interaction: ChatInputCommandInteraction, guildId: string) {
    const commandFilter = interaction.options.getString("comando", false);

    try {
        const permissions = await listCommandPermissions(guildId, commandFilter || undefined);

        if (permissions.length === 0) {
            const message = commandFilter
                ? i18next.t("commands:permisos.interacciones.list_by_command", { a1: commandFilter })
                : i18next.t("commands:permisos.interacciones.list_error");
            await interaction.editReply({ content: message });
            return;
        }

        const embed = new EmbedBuilder()
            .setColor(0x5865F2)
            .setTimestamp();

        if (commandFilter) {
            const commandPermissions = permissions.filter(p => p.command_name === commandFilter);
            const commandInfo = configurableCommands.find(cmd => cmd.name === commandFilter);
            const outName = commandFilter === "AllPermissions" ? `> **PUEDE EJECUTAR TODOS LOS COMANDOS!! (exepto este):**` : `> **/${commandFilter}:**`;

            embed.setTitle(i18next.t("commands:permisos.interacciones.list_by_command_emb", { a1: outName }));

            if (commandInfo) { embed.setDescription(`**${commandInfo.description}**`); }

            const roles = commandPermissions.filter(p => p.target_type === 'ROLE');
            const users = commandPermissions.filter(p => p.target_type === 'USER');

            let content = "";

            if (roles.length > 0) {
                const roleMentions = roles.map(r => `<@&${r.target_id}>` + ` - ${i18next.t("commands:permisos.interacciones.asig_por")}` + ` <@${r.user_give_perm}>`).join("\n  ");
                let limitedRoleMentions = roleMentions;
                if (roleMentions.length > 800) {
                    limitedRoleMentions = roleMentions.substring(0, 797) + '...';
                }
                content += `• 👥 **${roles.length} rol(es):**\n  ${limitedRoleMentions}\n\n`;
            }

            if (users.length > 0) {
                const userMentions = users.map(u => `<@${u.target_id}>` + ` - ${i18next.t("commands:permisos.interacciones.asig_por")}` + ` <@${u.user_give_perm}>`).join("\n  ");
                let limitedUserMentions = userMentions;
                if (userMentions.length > 800) {
                    limitedUserMentions = userMentions.substring(0, 797) + '...';
                }
                content += `• 👤 **${users.length} usuario(s):**\n  ${limitedUserMentions}`;
            }

            if (content) {
                if (content.length > 1024) {
                    content = content.substring(0, 1021) + '...';
                }
                embed.addFields({
                    name: "Permisos asignados:",
                    value: content,
                    inline: false
                });
            } else {
                embed.setDescription(i18next.t("commands:permisos.interacciones.no_permissions"));
            }

            embed.setFooter({
                text: i18next.t("commands:permisos.interacciones.total_footer", { a1: commandPermissions.length })
            });

        } else {
            embed.setTitle(i18next.t("commands:permisos.interacciones.list_all_command_emb"));

            const groupedByCommand: Record<string, PermissionEntry[]> = {};

            permissions.forEach(perm => {
                if (!groupedByCommand[perm.command_name]) {
                    groupedByCommand[perm.command_name] = [];
                }
                groupedByCommand[perm.command_name].push(perm);
            });

            const sortedCommandNames = Object.keys(groupedByCommand).sort();

            let description = "";
            let totalCommands = 0;
            let totalPermissions = 0;

            for (const commandName of sortedCommandNames) {
                const commandPerms = groupedByCommand[commandName];
                const roles = commandPerms.filter(p => p.target_type === 'ROLE');
                const users = commandPerms.filter(p => p.target_type === 'USER');
                const commandDisplay = commandName === "AllPermissions" ? `> **PUEDE EJECUTAR TODOS LOS COMANDOS!! (exepto este):**` : `> **/${commandName}:**`;

                description += `${commandDisplay}\n`;

                if (roles.length > 0) {
                    const roleMentions = roles.slice(0, 3).map(r => `<@&${r.target_id}>` + ` - ${i18next.t("commands:permisos.interacciones.asig_por")}` + ` <@${r.user_give_perm}>`).join(" ");
                    const extraRoles = roles.length > 3 ? ` +${roles.length - 3} más` : '';
                    description += `• 👥 **${roles.length} rol(es):** ${roleMentions}${extraRoles}\n`;
                }

                if (users.length > 0) {
                    const userMentions = users.slice(0, 3).map(u => `<@${u.target_id}>` + ` - ${i18next.t("commands:permisos.interacciones.asig_por")}` + ` <@${u.user_give_perm}>`).join(" ");
                    const extraUsers = users.length > 3 ? ` +${users.length - 3} más` : '';
                    description += `• 👤 **${users.length} usuario(s):** ${userMentions}${extraUsers}\n`;
                }

                description += "\n";

                totalCommands++;
                totalPermissions += commandPerms.length;

                if (description.length > 3500) {
                    description += `\n... y ${sortedCommandNames.length - totalCommands} comandos más (límite de caracteres)`;
                    break;
                }
            }

            embed.setDescription(description);

            embed.setFooter({
                text: i18next.t("commands:permisos.interacciones.total_footer_complete", { a1: totalPermissions, a2: totalCommands })
            });
        }

        await interaction.editReply({ embeds: [embed] });
    } catch (err) {
        error(`Error al listar permisos: ${err}`);
        await interaction.editReply({ content: i18next.t("commands:permisos.interacciones.error_list_res_emb") });
    }
}

// =============== borrarTodo =============== //

async function clearPerms(interaction: ChatInputCommandInteraction, guildId: string) {
    const confirmButton = new ButtonBuilder()
        .setCustomId('confirm_delete')
        .setLabel('Confirmar!')
        .setStyle(ButtonStyle.Danger);

    const cancelButton = new ButtonBuilder()
        .setCustomId('cancel_delete')
        .setLabel('Cancelar')
        .setStyle(ButtonStyle.Primary);

    const actionRow = new ActionRowBuilder<ButtonBuilder>()
        .addComponents(cancelButton, confirmButton);

    const confirmMessage = i18next.t("commands:permisos.interacciones.cleanup_confirm");

    await interaction.editReply({
        content: confirmMessage,
        components: [actionRow],
    });

    try {
        const buttonInteraction = await interaction.channel?.awaitMessageComponent({
            filter: (i) => i.customId === 'confirm_delete' || i.customId === 'cancel_delete',
            time: 20000
        }) as ButtonInteraction;

        if (buttonInteraction.customId === 'cancel_delete') {
            await buttonInteraction.update({
                content: i18next.t("commands:permisos.interacciones.cleanup_cancelled"),
                components: []
            });
            return;
        }

        if (buttonInteraction.customId === 'confirm_delete') {
            await buttonInteraction.deferUpdate();
            await clearGuildPermissions(guildId);
            await buttonInteraction.editReply({
                content: i18next.t("commands:permisos.interacciones.cleanup_result"),
                components: []
            });
            info(`Permisos limpiados en servidor ${guildId}`, "Permisos");
        }
    } catch (err) {
        if (err instanceof Error && err.message.includes('time')) {
            await interaction.editReply({
                content: i18next.t("commands:permisos.interacciones.cleanup_timeout"),
                components: []
            });
        } else {
            error(`Error en limpieza: ${err}`, "Permisos");
            await interaction.editReply({
                content: i18next.t("commands:permisos.interacciones.cleanup_error"),
                components: []
            });
        }
    }
}

