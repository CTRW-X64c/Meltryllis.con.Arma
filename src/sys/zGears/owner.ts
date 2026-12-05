// src/Events-Commands/commands/owner.ts
import { ChatInputCommandInteraction, SlashCommandBuilder, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, ButtonInteraction, ModalBuilder, TextInputBuilder, TextInputStyle, ModalSubmitInteraction, EmbedBuilder, PresenceStatusData, LabelBuilder } from "discord.js";
import { debug, error, warn, } from "../logging";
import { Buffer } from 'node:buffer';
import { checkAllDomains, buildDomainStatusEmbed } from "./neTools";
import { deleteGuildConfig } from "./IO-Server";
import { closeBD } from "../DB-Engine/database";
import { getGuildLimits } from "../DB-Engine/links/noRules";
import { adminChannel } from "./auxiliares";
import { addStatusBD, addTempStatus, changeTimmer, clerTempStatus, deleteStatusBD, listStatus, setiState } from "./setStatus";
import { addSite, deleteSite, deletLast, editDomain, embedingList } from "../embedding/domainChecker";
import lavalinkManager, { addNodeBD, removeNodeBD, listNode } from "../../bgProcess/lavalinkConnect";
import { chkServices, list, newTimmerService, restartService, restore } from "./_managerServices";
import { entersState, getVoiceConnection, joinVoiceChannel, VoiceConnectionStatus } from "@discordjs/voice";

/* ================================================================== Listado de comandos ================================================================== */
const listCom = [
    { name: "Modificacion de estados", value: "status" },
    { name: "Responder reporte", value: "respond" },
    { name: "Dominios", value: "dominios" },
    { name: "Lavalink", value: "lavalink" },
    { name: "Revisar dominios (embedServices)", value: "checkdomains" },
    { name: "Cambiar timmers", value: "timmer" },
    { name: "Lista de servidores", value: "list" },
    { name: "Parametros de Servers", value: "rules" },
    { name: "Conectar a canal", value: "chtst" },
    { name: "Reiniciar", value: "restart" },
    { name: "Abandonar servidor", value: "leave" },
    { name: "Purgar configuracion de server de la BD", value: "purge" },
]

/* ================================================================== Registro ================================================================== */
export async function registerOwnerCommands(): Promise<SlashCommandBuilder[]> {
    const leaveServerCommand = new SlashCommandBuilder()
        .setName("owner")
        .setDefaultMemberPermissions(0)
        .setDescription("Comandos de uso exclusivo del Hoster")
        .addStringOption(op => op.setName("funcion").setDescription("Herramienta de administración").setRequired(true).addChoices(listCom))
        .addStringOption(op => op.setName("server_id").setDescription("ID del servidor a abandonar").setRequired(false))
        .addStringOption(op => op.setName("id_usr").setDescription("ID del mensaje a responder").setRequired(false))
        .addStringOption(op => op.setName("data").setDescription("Información adicional para el comando").setRequired(false))
    return [leaveServerCommand] as SlashCommandBuilder[];
}

interface runCommands { interaccion: ChatInputCommandInteraction; subcomando: string; serverId: string; idUsr: string; data: string; }
const waitCommand = new Map<string, runCommands>();
let cacheToken: { token: string } | null = null;

/* ================================================================== Owner ================================================================== */
export async function handleOwnerCommands(interaction: ChatInputCommandInteraction): Promise<void> {
    if (interaction.user.id !== process.env.HOST_DISCORD_USER_ID) {
        await interaction.reply({ content: "Este comando es de uso exclusivo del desarrollador.", flags: MessageFlags.Ephemeral });
        return;
    }

    const subcommand = interaction.options.getString("funcion", true);
    const serverId = interaction.options.getString("server_id") || "nosrv";
    const idUsr = interaction.options.getString("id_usr") || "noid";
    const data = interaction.options.getString("data") || "nodata";

    const idUser = interaction.user.id;
    const admCh = await adminChannel(interaction.client);
    if (admCh.upChannel === false || admCh.channelId !== interaction.channelId) {
        await interaction.reply({
            content: "❌ Por seguridad, los comandos de Owner solo se pueden ejecutar en el canal de administración.",
            flags: MessageFlags.Ephemeral
        }); return
    }

    const noTkn = ["restart", "checkdomains", "list", "status", "dominios", "lavalink", "timmer", "chtst"];
    if (noTkn.includes(subcommand)) {
        await runCommand(interaction, subcommand, serverId, idUsr, data);
        return;
    }

    if (cacheToken !== null) {
        await interaction.reply({ content: "❌ Ya hay un token activo en el sistema. Espera a que expire.", flags: MessageFlags.Ephemeral });
        return;
    }

    const idCommands = `${idUser}_${subcommand}_${serverId}_${idUsr}`;
    const newToken = Math.floor(Math.random() * 0xFFFFFFFFFFFF).toString(16).toUpperCase();

    cacheToken = { token: newToken };
    warn(`🔐 SOLICITUD DE TOKEN GENERADA: ${newToken}`, "SecuritySys");
    waitCommand.set(idCommands, { interaccion: interaction, subcomando: subcommand, serverId: serverId, idUsr: idUsr, data: data });

    setTimeout(() => {
        if (waitCommand.has(idCommands)) {
            waitCommand.delete(idCommands);
            cacheToken = null;
            warn(`⚠️ Token expirado y comando purgado de la memoria.`, "SecuritySys");
        }
    }, 5 * 60 * 1000);

    const authModal = new ModalBuilder()
        .setCustomId(`token_verify_${idCommands}`)
        .setTitle("🔐 Verificación de Seguridad")
        .addLabelComponents(
            new LabelBuilder()
                .setLabel("Revisa la consola e ingresa el token:") // El Label ahora pertenece al LabelBuilder
                .setTextInputComponent(
                    new TextInputBuilder()
                        .setCustomId("token_input")
                        .setStyle(TextInputStyle.Short)
                        .setPlaceholder("Ej: 1A2B3C4D5E6F")
                        .setRequired(true)
                        .setMinLength(1)
                        .setMaxLength(16)
                )
        );
    await interaction.showModal(authModal);
}

/* ================================================================== Modal ================================================================== */
export async function modalTkn(interaction: ModalSubmitInteraction): Promise<void> {
    const customId = interaction.customId;
    if (!customId.startsWith("token_verify_")) return;
    const commandId = customId.replace("token_verify_", "");
    const pendingCommand = waitCommand.get(commandId);
    if (!pendingCommand) {
        await interaction.reply({
            content: "❌ La sesión de verificación ha expirado. Por favor, ejecute el comando nuevamente.",
            flags: MessageFlags.Ephemeral
        });
        return;
    }

    const providedToken = interaction.fields.getTextInputValue("token_input");
    if (!cacheToken) {
        await interaction.reply({ content: "❌ No hay un token activo o ha expirado. Ejecute el comando nuevamente para generar uno nuevo.", flags: MessageFlags.Ephemeral });
        waitCommand.delete(commandId);
        return;
    }

    if (providedToken !== cacheToken.token) {
        await interaction.reply({ content: "❌ Token incorrecto. Acceso denegado.", flags: MessageFlags.Ephemeral });
        warn(`⚠️ TOKEN INCORRECTO proporcionado por ${interaction.user.tag}`, "SecurityToken");
        waitCommand.delete(commandId);
        return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    warn(`✅ TOKEN VERIFICADO por ${interaction.user.tag}`, "SecurityToken");
    const { subcomando: subComand, serverId, idUsr, data } = pendingCommand;
    try {
        await runCommand(interaction, subComand, serverId, idUsr, data);
        waitCommand.delete(commandId);

        await interaction.editReply({
            content: "✅ Token verificado correctamente. Comando ejecutado con éxito."
        });

    } catch (error) {
        console.error("Error ejecutando comando verificado:", error);
        await interaction.editReply({ content: "❌ Error al ejecutar el comando después de la verificación." });
    }
    waitCommand.delete(commandId);
    cacheToken = null;
    warn("Token eliminado!!!", "SecurityToken")
}

/* ================================================================== runCommands ================================================================== */
async function runCommand(integrations: any, subcommand: string, serverId: string, idUser: string, data: string): Promise<void> {
    switch (subcommand) {
        case "respond":
            await respondReport(integrations, idUser); break
        case "checkdomains":
            await ChekDominios(integrations); break
        case "list":
            await ListServers(integrations); break
        case "rules":
            await sendLimitsDashboard(integrations, serverId); break
        case "restart":
            await Restart(integrations); break
        case "leave":
            await LeaveServer(integrations, serverId); break
        case "purge":
            await purgueConfig(integrations, serverId); break
        case "status":
            await sendStatus(integrations, data); break
        case "dominios":
            await domainManager(integrations, data); break
        case "lavalink":
            await lavalinkTools(integrations, data); break
        case "timmer":
            await timmerServices(integrations, data); break
        case "chtst":
            await tstoCh(integrations); break
        default:
            await integrations.reply({ content: "Subcomando no reconocido.", flags: MessageFlags.Ephemeral });
    }
}

/* ================================================================== Listado ================================================================== */
async function ListServers(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.deferred) { await interaction.deferReply({ flags: MessageFlags.Ephemeral }); }

    const guilds = interaction.client.guilds.cache;
    if (guilds.size === 0) { await interaction.editReply({ content: "No estoy en ningún servidor actualmente." }); return; }

    let memberCount = 0;
    for (const guild of guilds.values()) {
        memberCount += guild.memberCount;
    }

    let serverList = `Total de servidores: ${guilds.size} | Miembros Totales: ${memberCount}\n\nLista de Servidores:\n\n`;
    guilds.forEach(guild => {
        const meJoin = guild.members.me?.joinedAt?.toLocaleDateString();
        serverList += `Nombre: ${guild.name} | ID: ${guild.id} | Miembros: ${guild.memberCount} | Añadida: ${meJoin ? meJoin : "No se encontro fecha!!"}\n`;
    });

    const buffer = Buffer.from(serverList, 'utf-8');

    await interaction.editReply({
        content: `📁 Listado completo de servidores.`,
        files: [{
            attachment: buffer,
            name: `servers.txt`
        }],
    });

    debug(`Lista de servidores generada para el dueño. Total: ${guilds.size}`, "LeaveServerCommand");
}

/* ================================================================== Leave Servers ================================================================== */
async function LeaveServer(interaction: ChatInputCommandInteraction, serverId: string): Promise<void> {
    if (!interaction.deferred) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }
    if (serverId === "nosrv") { await interaction.editReply({ content: "❌ Debes proporcionar el ID del servidor a abandonar en la opción 'server_id'." }); return; }
    if (!/^\d+$/.test(serverId)) { await interaction.editReply({ content: "❌ El ID del servidor debe contener solo números." }); return; }

    try {
        const guild = await interaction.client.guilds.fetch(serverId).catch(() => null);
        if (!guild) { await interaction.editReply({ content: `❌ No se encontró ningún servidor con el ID: \`${serverId}\`` }); return; }

        const guildName = guild.name;
        const guildInfo = {
            name: guild.name,
            id: guild.id,
            memberCount: guild.memberCount,
            ownerId: (guild as any).ownerId,
        };

        if (guildInfo.memberCount > 100) {
            const confirmButton = new ButtonBuilder()
                .setCustomId('confirm_leave')
                .setLabel('Confirmar Salida')
                .setStyle(ButtonStyle.Danger);

            const cancelButton = new ButtonBuilder()
                .setCustomId('cancel_leave')
                .setLabel('Cancelar Salida')
                .setStyle(ButtonStyle.Secondary);

            const row = new ActionRowBuilder<ButtonBuilder>().addComponents(confirmButton, cancelButton);
            const confirmationMessage = await interaction.editReply({
                content: `⚠️ **¿Estás seguro?**\nVas a hacer que el bot abandone un servidor grande:\n**${guild.name}** (${guild.id})\n👥 ${guild.memberCount} miembros`,
                components: [row],
            });

            try {
                const confirmation = await (confirmationMessage as any).awaitMessageComponent({
                    filter: (i: ButtonInteraction) => i.user.id === interaction.user.id,
                    componentType: ComponentType.Button,
                    time: 60_000
                });

                if (confirmation.customId === 'confirm_leave') {
                    await guild.leave();
                    await confirmation.update({ content: `✅ He abandonado **${guildName}** exitosamente.`, components: [] });
                } else {
                    await confirmation.update({ content: '❌ Salida cancelada.', components: [] });
                }
            } catch (err: any) {
                if (err?.message?.includes("time") || err?.message?.includes("collector")) {
                    try {
                        await interaction.followUp({ content: '⌛ Tiempo de confirmación agotado. Operación cancelada.', flags: MessageFlags.Ephemeral });
                    } catch { /* ignore follow-up errors */ }
                } else {
                    throw err;
                }
            }
            return;
        }

        await guild.leave();
        await interaction.editReply({ content: `✅ He abandonado **${guildName}** exitosamente.` });
        cacheToken = null;
        warn(`Token utilizado y borrado; se abandono el servidor: ${guild.name} (${guild.id})`, "LeaveServerCommand")
    } catch (err: any) {
        error(`Error al intentar abandonar el servidor ${serverId}: ${err}`, "LeaveServerCommand");

        let errorMessage = `❌ Error al intentar abandonar el servidor con ID \`${serverId}\`.`;

        if (err?.code === 10004) {
            errorMessage += "\n⚠️ El bot no está en este servidor o el ID es incorrecto.";
        } else if (err?.code === 50001) {
            errorMessage += "\n⚠️ No tengo permisos para abandonar este servidor.";
        } else if (err?.message?.includes("Missing Access")) {
            errorMessage += "\n⚠️ No tengo permisos para acceder a este servidor.";
        }

        try {
            await interaction.editReply({
                content: errorMessage,
            });
        } catch {
            try {
                await interaction.followUp({
                    content: errorMessage,
                    flags: MessageFlags.Ephemeral
                });
            } catch { }
        }
    }
}

/* ================================================================== Dominios ================================================================== */
export async function ChekDominios(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.deferred) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }
    try {
        await interaction.editReply({
            content: "🔄 Verificando estado de dominios (Comando Owner)..."
        });
        const domainStatuses = await checkAllDomains();
        const embed = buildDomainStatusEmbed(domainStatuses);
        await interaction.editReply({ content: null, embeds: [embed] });

    } catch (err: any) {
        error(`Error en comando checkdomains: ${err}`, "CheckDomains");

        if (err.message.includes("No se encontraron variables")) {
            await interaction.editReply({
                content: "❌ No se encontraron variables *_FIX_URL en .env",
            });
        } else {
            await interaction.editReply({
                content: "❌ Ocurrió un error inesperado al procesar el comando.",
            });
        }
    }
}

/* ================================================================== Reinico ================================================================== */
async function Restart(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.deferred) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }
    const confirmButton = new ButtonBuilder()
        .setCustomId('confirm_restart')
        .setLabel('Confirmar Reinicio')
        .setStyle(ButtonStyle.Danger);

    const cancelButton = new ButtonBuilder()
        .setCustomId('cancel_restart')
        .setLabel('Cancelar Reinicio')
        .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(confirmButton, cancelButton);
    const confMsg = await interaction.editReply({
        content: `⚠️ **¿Estás seguro?**\nVas a reiniciar el bot.`,
        components: [row],
    });

    try {
        const passMsg = confMsg.awaitMessageComponent({
            filter: (i: ButtonInteraction) => i.user.id === interaction.user.id,
            componentType: ComponentType.Button,
            time: 60_000
        });

        const confirmation = await passMsg;

        if (confirmation.customId === 'confirm_restart') {
            await confirmation.update({ content: '🔄 Reiniciando...', components: [] });
            warn(`SERVIDOR REINICADO!! ${confirmation.user.tag}`, "Restart");
            const offBd = closeBD
            if (!offBd) {
                await interaction.followUp({ content: "No se pudo cerrar las conexiones con la BD!! \n Abortando Reinicio!!", flags: MessageFlags.Ephemeral });
                return;
            } else {
                process.exit(0);
            }
        } else {
            await confirmation.update({ content: '❌ Reinicio cancelado.', components: [] });
            warn(`SE CANCELO EL REINICIO DEL SERVIDOR!!`, "Restart");
        }
    } catch (err) {
        await interaction.editReply({ content: "❌ Ocurrió un error inesperado al intentar reiniciar!!." })
        error(`Error en comando restart: ${err}`, "Restart");
    }
}

/* ================================================================== Respuesta report ================================================================== */
async function respondReport(interaction: ChatInputCommandInteraction, idUser: string): Promise<void> {
    if (idUser === "noid") {
        await interaction.editReply({ content: "❌ Faltó el ID del usuario a responder en la opción 'id_usr'." });
        return;
    }
    const idUserChek = await interaction.client.users.fetch(idUser).catch(() => null);
    if (!idUserChek) {
        await interaction.editReply({ content: "❌ No se pudo encontrar al usuario." });
        return;
    }

    const btnOpenReport = new ButtonBuilder()
        .setCustomId(`btn_openreport_${idUser}`)
        .setLabel('Escribir Respuesta')
        .setEmoji('📝')
        .setStyle(ButtonStyle.Primary);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(btnOpenReport);
    await interaction.editReply({
        content: `✅ Usuario encontrado: **${idUserChek.tag}**.\nHaz clic en el botón para redactar tu mensaje.`,
        components: [row]
    });
}

export async function respondReportModal(interaction: ModalSubmitInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const respondMsg = interaction.fields.getTextInputValue('reportcont');
    const idUser = interaction.customId.split('_')[1];

    try {
        const targetUser = await interaction.client.users.fetch(idUser).catch(() => null);
        if (!targetUser) {
            await interaction.editReply({ content: "❌ No se pudo encontrar al usuario para enviar la respuesta." });
            return;
        }

        const embed = new EmbedBuilder()
            .setTitle("Respuesta de Soporte")
            .setDescription(respondMsg)
            .setColor(0x00FF00)
            .setTimestamp();

        await targetUser.send({ embeds: [embed] });
        await interaction.editReply({ content: `✅ Respuesta enviada a **${targetUser.tag}**.` });
    } catch (err) {
        error(`Error en respondReportModal: ${err}`, "OwnerCommands");
        await interaction.editReply({ content: "❌ Error al enviar la respuesta. ¿Tiene el usuario los DMs cerrados?" });
    }
}

/* ================================================================== BD purge COnfig ================================================================== */
async function purgueConfig(interaction: ChatInputCommandInteraction, idServer: string) {
    if (!interaction.deferred) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }
    if (idServer === "nosrv") { await interaction.editReply({ content: "❌ No se proporcionó el ID del servidor a purgar." }); return }
    const guild = await interaction.client.guilds.fetch(idServer).catch(() => null);
    const chkIdServer = guild ? guild.id : { id: idServer } as any;
    let msgPurg = guild ? `⚠️ SE INICIARA LA PURGA DE BASE DE DATOS DEL SERVIDOR: **${guild.name}** | (${guild.id})` : `⚠️ SE PURGARA UN SERVIDOR QUE YA NO EXISTE, ID: ${idServer}!!`;

    const confirmButton = new ButtonBuilder()
        .setCustomId('confirm_purga')
        .setLabel('PURGAR BD')
        .setStyle(ButtonStyle.Danger);

    const cancelButton = new ButtonBuilder()
        .setCustomId('abort_purga')
        .setLabel('Cancelar')
        .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(confirmButton, cancelButton);
    const confMsg = await interaction.editReply({
        content: msgPurg,
        components: [row]
    });

    try {
        const passMsg = confMsg.awaitMessageComponent({
            filter: (i: ButtonInteraction) => i.user.id === interaction.user.id,
            componentType: ComponentType.Button,
            time: 60_000
        });

        const confirmation = await passMsg;

        if (confirmation.customId === 'confirm_purga') {
            await deleteGuildConfig(chkIdServer);

            await confirmation.update({ content: `✅ Limpieza de base de datos completada para el ID: \`${idServer}\``, components: [] });
            cacheToken = null;
            warn(`Token usado y borrado; se purgó la configuración del servidor: ${idServer}`, "PurgeConfig");
        } else {
            await confirmation.update({ content: '❌ Purga cancelada.', components: [] });
            warn(`SE CANCELÓ LA PURGA DEL SERVIDOR: ${idServer}`, "PurgeConfig");
        }
    } catch (err: any) {
        if (err.message.includes("time") || err.message.includes("collector")) {
            await interaction.editReply({ content: "⌛ Tiempo agotado. Purga cancelada.", components: [] });
        } else {
            await interaction.editReply({ content: "❌ Ocurrió un error inesperado al intentar purgar la base de datos.", components: [] });
            error(`Error en comando purge: ${err}`, "PurgeConfig");
        }
    }
}

/* ================================================================== setLimitsModal ================================================================== */
export async function sendLimitsDashboard(interaction: ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction, idGuild: string) {
    if (interaction.isButton && interaction.isButton()) {
        await interaction.deferUpdate();
    } else {
        if (!interaction.deferred) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    if (idGuild === "nosrv") { interaction.editReply({ content: "❌ No se proporcionó el ID del servidor a limitar." }); return }
    const guild = await interaction.client.guilds.fetch(idGuild).catch(() => null);
    const limits = await getGuildLimits(idGuild);
    const embed = new EmbedBuilder()
        .setTitle(`🛠️ Panel de Límites | Servidor: ${guild?.name || idGuild}`)
        .setColor('Blue')
        .addFields(
            { name: '📊 Limites A', value: `> **Cronjobs:** ${limits.cronLimited}\n> **MangaDex:** ${limits.dexMax}\n> **Reddit:** ${limits.redMax}\n> **YouTube:** ${limits.ytMax}\n> **Twitter:** ${limits.tweetMax}` },
            { name: '📊 Limites B', value: `> **Pixiv:** ${limits.pixiMax}\n> **BlueSky:** ${limits.bskyMax}` },
            { name: '⚙️ Permisos Especiales', value: `> **Check Domain:** ${limits.chkDomain ? '✅' : '❌'}\n> **No Wait Node:** ${limits.noWaitNode ? '✅' : '❌'}` }
        );

    const btnEditA = new ButtonBuilder()
        .setCustomId(`lim_edit_A_${idGuild}`)
        .setLabel('⏰ | 📚 | 🌚 | 📽️ |💬')
        .setStyle(ButtonStyle.Primary);
    const btnEditB = new ButtonBuilder()
        .setCustomId(`lim_edit_B_${idGuild}`)
        .setLabel('🖼️ | 🦋')
        .setStyle(ButtonStyle.Primary);
    const btnDomain = new ButtonBuilder()
        .setCustomId(`lim_tog_dom_${idGuild}`)
        .setLabel('Toggle Domain')
        .setStyle(ButtonStyle.Secondary);
    const btnNode = new ButtonBuilder()
        .setCustomId(`lim_tog_node_${idGuild}`)
        .setLabel('Toggle Node')
        .setStyle(ButtonStyle.Secondary);
    const btnReset = new ButtonBuilder()
        .setCustomId(`lim_reset_default_${idGuild}`)
        .setLabel('Reiniciar Límites')
        .setStyle(ButtonStyle.Danger);
    const rowA = new ActionRowBuilder<ButtonBuilder>().addComponents(btnEditA, btnEditB);
    const rowB = new ActionRowBuilder<ButtonBuilder>().addComponents(btnDomain, btnNode, btnReset);
    await interaction.editReply({ embeds: [embed], components: [rowA, rowB] });
}

/* ================================================================== Status ================================================================== */
async function sendStatus(interaction: ChatInputCommandInteraction, data: string): Promise<void> {
    if (!interaction.deferred) { await interaction.deferReply({ flags: MessageFlags.Ephemeral }); }

    /* === === === help emb === === === */
    const embid = new EmbedBuilder()
        .setTitle("Formato de inputs")
        .setDescription(`Todo se maneja con un solo string enviando en "data": Modo|X|Y"`)
        .addFields(
            { name: "Añadir estado permanente", value: "data = addP|Mensaje", inline: false },
            { name: "Lista de estados", value: "data = list", inline: false },
            { name: "Borrar estado permante", value: "data = delete|ID", inline: false },
            { name: "Añadir estado temporal", value: "data = addT|Mensaje|Minutos", inline: false },
            { name: "Limpiar Estados temporales", value: " data = clear", inline: false },
            { name: "Cambiar Timer", value: "data = timmer|Minutos", inline: false },
            { name: "Cambiar Estado", value: `data = stado|Estado|Minutos \nEstado: "online", "idle", "dnd", "invisible"`, inline: false },
        )
        .setColor(0xff0000);

    /* === === === Valores === === === */
    const P = data.split("|");
    const modo = P[0] || "nodata";
    const X = P[1] || "nodata"; const Y = P[2] || "nodata";

    let status = "nodata"; let num = -1; let stado = "nodata";
    switch (modo) {
        case "addP": status = X; break;
        case "addT": status = X; num = parseInt(Y, 10); break;
        case "stado": stado = X; num = parseInt(Y, 10); break;
        case "timmer": num = parseInt(X, 10); break;
        case "delete": num = parseInt(X, 10); break;
        case "list": await listStatus(interaction); return;
        case "clear": const c = await clerTempStatus();
            if (!c) await interaction.editReply({ content: "❌ No se pudo remover el estado temporal" });
            else await interaction.editReply({ content: "✅ Estado temporal removido" });
            return;
        default: await interaction.editReply({ embeds: [embid] }); return;
    }

    /* === === === chks === === === */
    if (modo === "addP" || modo === "addT") {
        if (status === "nodata" || status.length === 0) { await interaction.editReply({ content: "❌ Se te olvido el stado!!", embeds: [embid] }); return; }
        if (status.length > 60) { await interaction.editReply({ content: "❌ Mensaje demasiado largo!!", embeds: [embid] }); return; }
    }

    if (modo === "stado") {
        if (!["online", "idle", "dnd", "invisible"].includes(stado)) { await interaction.editReply({ content: "❌ Estado inválido!!", embeds: [embid] }); return; }
    }

    if ((modo === "timmer" || modo === "delete" || modo === "addT" || modo === "stado")) {
        if (num < -1) { await interaction.editReply({ content: "❌ Debes introducir un número válido, revisa los comandos que piden tiempo o ID", embeds: [embid] }); return; }
        if (modo !== "stado" && num < 1) { await interaction.editReply({ content: `${modo === "delete" ? "❌ El ID no puede ser menor a 1" : "❌ El timer minimo es de 1 minuto."}` }); return; }
    }

    /* === === === Run === === === */
    try {
        switch (modo) {
            case "stado":
                const s = await setiState(stado as PresenceStatusData, num);
                if (!s) await interaction.editReply({ content: "❌ No se pudo cambiar el estado" });
                else await interaction.editReply({ content: `✅ Estado cambiado a: ${stado} ${num === 0 ? "." : ` durante ${num} minutos.`}` }); break;

            case "addT":
                const aT = addTempStatus(status, num);
                if (!aT) await interaction.editReply({ content: "❌ No se pudo establecer el estado temporal!!" });
                else await interaction.editReply({ content: `✅ Estado establecido: "${status}" por ${num} minutos.` });
                break;

            case "addP":
                const aP = await addStatusBD(status);
                if (!aP) await interaction.editReply({ content: "❌ Ocurrió un error al establecer el estado" });
                else await interaction.editReply({ content: `✅ Estado establecido: "${status}"` });
                break;

            case "timmer":
                const t = await changeTimmer(num);
                if (!t) await interaction.editReply({ content: "❌ Ocurrió un error al cambiar el timer" });
                else await interaction.editReply({ content: `Nuevo timer establecido: ${t / 60 / 1000} minutos` });
                break;

            case "delete":
                const d = await deleteStatusBD(num);
                if (!d) await interaction.editReply({ content: "❌ No se pudo eliminar el estado" });
                else await interaction.editReply({ content: `✅ Estado ${num} eliminado` });
                break;
        }
    } catch (e) {
        error(`Se produjo un error: ${e}`);
        await interaction.editReply({ content: "❌ Ocurrió un error al procesar el comando" });
    }
}

/* ================================================================== domainManager ================================================================== */
async function domainManager(interaction: ChatInputCommandInteraction, data: string) {
    if (!interaction.deferred) { await interaction.deferReply({ flags: MessageFlags.Ephemeral }); }

    const emb = new EmbedBuilder()
        .setTitle("Dominios Manager")
        .setDescription("Los Dominios se agregan con el siguiente formato en data = modo#X=Y")
        .addFields(
            { name: "Añadir dominio a sitio", value: "data = addDom#X=Y \n ej: addDom#facebok=fixbook.com", inline: false },
            { name: "Borrar ultimo dominio de un sitio", value: "data = delDom#X \n ej: delDom#facebok", inline: false },
            { name: "Añadir/Remplazar un sitio con dominios", value: "data = nuevo#X=Y \n ej: nuevo#facebok=alt.com|alt2.com|...", inline: false },
            { name: "Borrar sitio completo!!", value: "data = borrar#X \n ej: borrar#facebok", inline: false },
            { name: "Lista de dominios", value: "data = list", inline: false },
        )
        .setColor(0x00FF00);

    const p1 = data.split("#");
    const modo = p1[0] || "nodata";
    const siteDom = p1[1] || "";

    const siteIdom = siteDom.split("=");
    const site = siteIdom[0] || "nodata";
    const dom = siteIdom[1] || "nodata";

    try {
        switch (modo) {
            case "delDom":
                if (!siteDom || siteDom === "nodata" || siteDom.includes("=")) {
                    await interaction.editReply({ content: "❌ ¡El formato para borrar un dominio es incorrecto! \n**Usa: delDom#sitio**.", embeds: [emb] });
                    return;
                }

                const d = await deletLast(siteDom);
                if (!d) await interaction.editReply({ content: "❌ No se pudo eliminar el dominio" });
                else await interaction.editReply({ content: `✅ Dominio eliminado` });
                return;

            case "addDom":
                if (!site || site === "nodata" || !dom || dom === "nodata" || siteDom.includes("|")) {
                    await interaction.editReply({ content: "❌ ¡El formato pada añadir un dominio es incorrecto! \n**Usa: addDom#sitio=dominio**", embeds: [emb] });
                    return;
                }

                const e = await editDomain(site, dom);
                if (!e) await interaction.editReply({ content: `❌ No se pudo añadir el dominio ${dom} al sitio ${site}!!` });
                else await interaction.editReply({ content: `✅ Se añadio el dominio ${dom} al sitio ${site}` });
                return;

            case "nuevo":
                if (!siteDom || siteDom === "nodata" || !siteDom.includes("=")) {
                    await interaction.editReply({ content: "❌ ¡Formato para nuevo sitio es incorrecto! \n**Usa: nuevo#sitio=dominio1|dominio2**", embeds: [emb] });
                    return;
                }

                const addDB = await addSite(site, dom);
                if (!addDB) await interaction.editReply({ content: `❌ ¡No se pudieron añadir los nuevos dominios ${dom} para el sitio ${site}!` });
                else await interaction.editReply({ content: `✅ ¡Se añadieron los nuevos dominios ${dom} para el sitio ${site}!` });
                break;

            case "borrar":
                if (!siteDom || siteDom === "nodata") {
                    await interaction.editReply({ content: "❌ ¡Formato para borrar un sitio es incorrecto! \n**Usa:** borrar#sitio**", embeds: [emb] });
                    return;
                }

                const delDB = await deleteSite(siteDom);
                if (!delDB) await interaction.editReply({ content: `❌ ¡No se pudo eliminar el sitio ${siteDom}!` });
                else await interaction.editReply({ content: `✅ ¡Se eliminó el sitio ${siteDom}!` });
                break;

            case "list":
                if (!embedingList || Object.keys(embedingList).length === 0) { await interaction.editReply("No hay lista de dominios disponible"); return; }
                const fieList: { name: string, value: string, inline: boolean }[] = [];
                for (const [site, domains] of Object.entries(embedingList)) {
                    const list = domains.split("|").map(d => `🔗 ${d}`).join("\n");
                    fieList.push({ name: `Sitio: ${site}`, value: `RawDominios:\n > ${domains}` + "\n\n" + list, inline: false });
                }
                const embList = new EmbedBuilder()
                    .setTitle("Lista de Dominios")
                    .addFields(fieList)
                    .setColor(0x000000);
                await interaction.editReply({ embeds: [embList] }); return;

            default:
                await interaction.editReply({ embeds: [emb] });
                break;
        }
    } catch (error) {
        console.error(error);
        await interaction.editReply({ content: "❌ Ocurrió un error inesperado" });
    }
}

/* ================================================================== lavalinkTools ================================================================== */
async function lavalinkTools(interaction: ChatInputCommandInteraction, data: string) {
    if (!interaction.deferred) { await interaction.deferReply({ flags: MessageFlags.Ephemeral }); }
    if (!lavalinkManager) { await interaction.editReply("Lavalink no esta activado!!"); return }

    const p1 = data.split("=")
    const modo = p1[0] || "nodata";
    const dta = p1[1] || "nodata";
    const auth = dta.split("|")
    const nodeName = auth[0] || "nodata"; const nodeUrl = auth[1] || "nodata"; const nodePass = auth[2] || "nodata";

    try {
        switch (modo) {
            case "add":
                if (!data.includes("=") || !data.includes("|")) { await interaction.editReply("Formato incorrecto!!"); return }
                if (nodeName === "nodata" || nodeUrl === "nodata" || nodePass === "nodata") { await interaction.editReply("Faltaron datos, formato Name|Ip/URL:Port|Password"); return }
                const addNode = await addNodeBD(nodeName, nodeUrl, nodePass)
                if (!addNode) { await interaction.editReply("Error al agregar el nodo!!"); return }
                await interaction.editReply("Nodo lavalink agregado!!"); return;

            case "reset":
                await lavalinkManager.hardReset();
                await interaction.editReply("Lavalink reseteado!!"); return;

            case "reconect":
                lavalinkManager.reconnectAllNodes();
                await interaction.editReply("Nodos lavalink reconectados!!"); return;

            case "delet":
                if (!data.includes("=")) { await interaction.editReply("Formato incorrecto!!"); return }
                if (dta === "nodata") { await interaction.editReply("Faltó el nombre del nodo!!"); return }
                const delNode = await removeNodeBD(dta);
                if (!delNode) { await interaction.editReply("Error al borrar el nodo!!"); return }
                await interaction.editReply("Nodo lavalink borrado!!"); return;

            case "list":
                const listNodes = await listNode();
                if (!listNodes) { await interaction.editReply("No hay nodos activos!!"); return }
                let des = "";
                for (const node of listNodes) {
                    const estado = node.state === 1 ? "🟢 Conectado" : "🔴 Desconectado/Conectando";
                    des += `**${node.name}** | Estado: ${estado}\n`;
                }
                const embed = new EmbedBuilder()
                    .setTitle("Listado de Nodos Lavalink")
                    .setColor(0x00FF00)
                    .setDescription(des);
                await interaction.editReply({ embeds: [embed] }); return;

            default:
                const emb = new EmbedBuilder()
                    .setTitle("Lavalink Manager")
                    .setDescription("Configurar lavalink")
                    .addFields(
                        { name: "Añadir nodo", value: "data = add=nodoName|nodoUUL:port|password", inline: false },
                        { name: "Borrar nodo", value: "data = delet=nodoName", inline: false },
                        { name: "Lista de nodos", value: "data = list", inline: false },
                        { name: "Reiniciar nodos", value: "data = reset", inline: false },
                        { name: "Reconectar nodos", value: "data = reconect", inline: false },
                    )
                    .setColor(0x00FF00);
                await interaction.editReply({ embeds: [emb] }); return;
        }
    } catch { await interaction.editReply("Error al procesar el comando!!") }
}

/* ================================================================== Timers Services ================================================================== */

async function timmerServices(interaction: ChatInputCommandInteraction, data: string): Promise<void> {
    if (!interaction.deferred) { await interaction.deferReply({ flags: MessageFlags.Ephemeral }); }
    try {
        const emb = new EmbedBuilder()
            .setTitle("Timmer Services").setColor(0x00FF00)
            .setDescription("Esta seccion permite cambiar los tiempo de ejecucuion de los servicios. \n Servicios: youtube, mangadex, reddit \n El tiempo se maneja en minutos, min: 10min; con 0 se desactivan")
            .addFields(
                { name: "Cambiar timmer:", value: "data = servicio=tiempo", inline: false },
                { name: "Reiniciar", value: "data = reset=servicio", inline: false },
                { name: "Restaurar timmer", value: "data = restore=servicio", inline: false },
                { name: "Listar Timers", value: "data = list", inline: false }
            );

        const p1 = data.split("=");
        const sub = p1[0] || "nodata";
        const tim = p1[1] || "nodata";
        const validServices = ["youtube", "mangadex", "reddit", "twitter"];

        if (sub === "nodata") { await interaction.editReply({ content: "Formato incorrecto", embeds: [emb] }); return; }
        switch (sub) {
            case "youtube": case "mangadex": case "reddit": case "twitter": {
                const timeNum = parseInt(tim, 10);
                if (!validServices.includes(sub)) { await interaction.editReply({ content: "❌ No existe el servicio seleccionado", embeds: [emb] }); return; }
                if (tim === "nodata" || isNaN(timeNum)) { await interaction.editReply({ content: "❌ Por favor incluya el tiempo en minutos.", embeds: [emb] }); return; }
                const newTimmer = await newTimmerService(sub, timeNum, interaction.client);
                await interaction.editReply(newTimmer); return;
            }

            case "reset": {
                if (!validServices.includes(tim)) { await interaction.editReply({ content: "❌ ¡No existe un servicio registrado con ese nombre!", embeds: [emb] }); return; }
                const timmerRest = await restartService(tim as chkServices, interaction.client);
                await interaction.editReply(timmerRest); return;
            }

            case "restore": {
                if (!validServices.includes(tim)) { await interaction.editReply({ content: "❌ ¡No existe un servicio registrado con ese nombre!", embeds: [emb] }); return; }
                const timmerRes = await restore(tim as chkServices, interaction.client);
                await interaction.editReply(timmerRes); return;
            }

            case "list": {
                const listTimers = list();
                const embList = new EmbedBuilder().setTitle("Timmer Services").setColor(0x00FF00)
                    .setDescription(`Servicios activos:` + `\n${listTimers.join("\n")}`);
                await interaction.editReply({ embeds: [embList] }); return;
            }

            default: {
                await interaction.editReply({ embeds: [emb] }); return;
            }
        }
    } catch { await interaction.editReply("Error al procesar el comando!!") }
}

/* ================================================================== tstChannel ================================================================== */

async function tstoCh(interaction: ChatInputCommandInteraction) {
    const { guild, user } = interaction;
    if (!guild) {
        await interaction.reply({ content: "Este comando solo se puede ejecutar en servidores.", flags: MessageFlags.Ephemeral });
        return;
    }

    const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
    if (!member) {
        await interaction.reply({ content: "No se pudo obtener tu información en este servidor.", flags: MessageFlags.Ephemeral });
        return;
    }

    const userCh = member.voice.channel;
    if (!userCh) {
        await interaction.reply({ content: "Debes estar en un canal de voz para usar este comando.", flags: MessageFlags.Ephemeral });
        return;
    }

    const me = guild.members.me?.voice.channel;
    if (me && me.id === userCh.id) {
        const connection = getVoiceConnection(guild.id);
        if (connection) {
            connection.destroy();
            await interaction.reply({ content: `Me desconecté de **${userCh.name}**.`, flags: MessageFlags.Ephemeral });
        } else {
            await guild.members.me?.voice.disconnect().catch(() => null);
            await interaction.reply({ content: "Desconectado del canal.", flags: MessageFlags.Ephemeral });
        }
        return;
    }

    if (me && me.id !== userCh.id) {
        await interaction.reply({ content: `Ya estoy conectado en **${me.name}**.`, flags: MessageFlags.Ephemeral });
        return;
    }

    if (!userCh.joinable) {
        await interaction.reply({ content: "No tengo permisos para unirme o hablar en ese canal de voz.", flags: MessageFlags.Ephemeral });
        return;
    }

    try {
        const connection = joinVoiceChannel({
            channelId: userCh.id,
            guildId: guild.id,
            adapterCreator: guild.voiceAdapterCreator,
            selfDeaf: true,
        });

        connection.on('error', (e) => { error(`Error en la conexión de voz: ${e}`); });

        await entersState(connection, VoiceConnectionStatus.Ready, 10_000);
        await interaction.reply({ content: `Conectado a **${userCh.name}**.`, flags: MessageFlags.Ephemeral });

    } catch (err) {
        error(`Fallo la conexión al canal de voz! ERROR: ${err}`);
        getVoiceConnection(guild.id)?.destroy();
        await interaction.reply({ content: "Algo falló al intentar conectarme al canal.", flags: MessageFlags.Ephemeral });
    }
}

/* ================================================================== Nada ================================================================== */
