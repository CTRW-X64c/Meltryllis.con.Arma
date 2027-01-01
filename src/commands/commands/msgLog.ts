import { ChannelSelectMenuBuilder, ChatInputCommandInteraction, EmbedBuilder, Guild, LabelBuilder, MessageFlags, ModalBuilder, ModalSubmitInteraction, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import i18next from "i18next";
import { hasPermission } from "../../sys/zGears/mPermission";
import { debug, error } from "../../sys/logging";
import { addMsgLog, delMsgLog, getMsgLog } from "../../sys/DB-Engine/links/msgLogBd";


export async function registerMsgLogCommand(): Promise<SlashCommandBuilder[]> {
    const msgLog = new SlashCommandBuilder()
        .setName("msg_log")
        .setDescription("Registra la Edicion/Borrado de mensajes!")
        .setDefaultMemberPermissions(PermissionFlagsBits.UseApplicationCommands)
        .addSubcommand(s => s.setName("activar").setDescription("Activa el log de mensajes"))
        .addSubcommand(s => s.setName("desactivar").setDescription("Desactiva el log de mensajes"))
        .addSubcommand(s => s.setName("info").setDescription("Muestra la informacion de la configuracion"))
    return [msgLog] as SlashCommandBuilder[];
}

const isRunning = new Map<string, boolean>()
export async function handleMsgLogCommand(inter: ChatInputCommandInteraction) {
    const guild = inter.guild;
    if (!guild) { await inter.reply({ content: i18next.t("common:Errores.noGuild"), flags: MessageFlags.Ephemeral }); return };

    const isAllowed = await hasPermission(inter, inter.commandName);
    if (!isAllowed) { await inter.reply({ content: i18next.t("common:Errores.isAllowed"), flags: MessageFlags.Ephemeral }); return };

    try {
        if (isRunning.get(guild.id)) { await inter.reply({ content: i18next.t("common:Errores.isRunning", { a1: inter.commandName }), flags: MessageFlags.Ephemeral }); return; };
        isRunning.set(guild.id, true)

        const subcommand = inter.options.getSubcommand();
        switch (subcommand) {
            case "activar":
                await msgLogsAct(inter, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /msg_log activar: ${e}`) });
                break;
            case "desactivar":
                await msgLogsDes(inter, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /msg_log desactivar: ${e}`) });
                break;
            case "info":
                await msgLogsInf(inter, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /msg_log info: ${e}`) });
                break;
            default:
                inter.editReply({ content: i18next.t("common:Errores.switchGeneral") }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /msg_log switch: ${e}`) })
        }
    } catch (e: any) {
        error(`Comando: /msg_log SWITCH | Guild: ${inter.guild!.id} | Error: ${e.message}`);
        if (inter.replied || inter.deferred) { await inter.editReply(i18next.t("common:Errores.switch_catch_err", { a1: inter.commandName })); }
        else { await inter.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: inter.commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}


export async function msgLogsAct(i: ChatInputCommandInteraction, guild: Guild): Promise<void> {
    // Canal de informes
    const chLogs = new ChannelSelectMenuBuilder().setCustomId("canal").setPlaceholder("ej: #logs").setRequired(true).setChannelTypes(0, 5, 10, 11, 12);
    const stepA = new LabelBuilder().setLabel('Canal de logs').setChannelSelectMenuComponent(chLogs);
    // Canales a ignorar
    const chIngnore = new ChannelSelectMenuBuilder().setCustomId("ignores").setPlaceholder("ej: #myFollow").setRequired(false).setChannelTypes(0, 5, 10, 11, 12).setMaxValues(10);
    const stepB = new LabelBuilder().setLabel('Canales/Hilos a ignorar').setChannelSelectMenuComponent(chIngnore);
    // Out
    const modal = new ModalBuilder().setCustomId(`msgLog_add${i.id}`).setTitle('Configurar Logs de mensajes').addLabelComponents(stepA, stepB);
    await i.showModal(modal);
    // Capturador 
    const submitInt = await i.awaitModalSubmit({
        filter: (submitInt) => submitInt.customId === `msgLog_add${i.id}` && submitInt.user.id === i.user.id,
        time: 120_000, // 2 min
    }).catch((e: any) => {
        debug(`Modal BskyModal error ${e.message}`);
        i.followUp({ content: '⏱️ ¡El formulario expiró después de 2 minutos; si fue intencional, ignora esta notificación!', flags: MessageFlags.Ephemeral });
    }) as ModalSubmitInteraction;
    if (!submitInt) return;
    // == // == // FINAL MODAL // == // == //

    try {
        await submitInt.deferReply({ flags: MessageFlags.Ephemeral });

        const idChRaw = submitInt.fields.getSelectedChannels("canal", true).first() ?? null;
        if (!idChRaw) return

        const igCh = submitInt.fields.getSelectedChannels("ignores");
        const ariCh = igCh ? Array.from(igCh.keys()) : [];

        const dtaAdd = {
            guild: guild.id,
            channel: idChRaw.id,
            enable: true,
            activo: i.user.id,
            ignoreCh: ariCh
        };

        const addOk = await addMsgLog(dtaAdd)
        if (!addOk) submitInt.editReply({ content: "❌ Fallo el registrar la configuracion!! " })

        const emb = new EmbedBuilder().setFooter({ text: "Systema de Logs" })
            .setDescription(
                "### Systema de Logs:"
                + `\nCanal de logs: <#${dtaAdd.channel}>`
                + `\nActivado: ${dtaAdd.activo ? '✅' : '❌'}`
                + `\nActivado por: <@${dtaAdd.activo}>`
                + `\nCanales/Hilos ignorados (max 10):  \n${dtaAdd.ignoreCh.length ? dtaAdd.ignoreCh.map((c: string) => `<#${c}>`).join(" | ") : "Ninguno"}`
            );

        submitInt.editReply({ embeds: [emb] }).catch((e: any) => {
            error(`Error al registrar en BD /msgLog, Guild: ${guild.id} | Error: ${e.message}`);
            submitInt.editReply({ content: "Error escribiendo en el log" })
        });

    } catch (e: any) {
        error(`Fallo el registro/configuracion de Log, Guild: ${guild.id} | Error: ${e.message}`);
        await submitInt.reply("Fallo el registro/configuracion de Log").catch(() => null);
    }
};


async function msgLogsDes(int: ChatInputCommandInteraction, guild: Guild) {
    await int.deferReply({ flags: MessageFlags.Ephemeral })
    const remove = await delMsgLog(guild.id)
    if (!remove) {
        await int.editReply({ content: "Fallo la desctivacion del log!!" });
        return;

    } else {
        const desDta = await getMsgLog(guild.id)
        if (!desDta) {
            int.editReply({ content: "NO EXISTE CONFIGURACION PREVIA!! \nUsa /msg_log activar para configurara!" });
            return;

        } else {
            const emb = new EmbedBuilder().setFooter({ text: "Systema de Logs" })
                .setDescription(
                    "### Systema de Logs:"
                    + `\nCanal de logs: <#${desDta.channel}>`
                    + `\nActivado: ${desDta.activo ? '✅' : '❌'}`
                    + `\nActivado por: <@${desDta.activo}>`
                    + `\nCanales/Hilos ignorados (max 10):  \n${desDta.ignoreCh.length ? desDta.ignoreCh.map((c: string) => `<#${c}>`).join(" | ") : "Ninguno"}`
                );

            int.editReply({ embeds: [emb] }).catch((e: any) => {
                error(`Error al desactivar en BD /msgLog, Guild: ${guild.id} | Error: ${e.message}`);
                int.editReply({ content: "Error escribiendo en el log" })
            });
        }
    }
};


async function msgLogsInf(int: ChatInputCommandInteraction, guild: Guild) {
    await int.deferReply({ flags: MessageFlags.Ephemeral })

    const inf = await getMsgLog(guild.id)
    if (!inf) {
        int.editReply({ content: "NO EXISTE CONFIGURACION PREVIA!! \nsa /msg_log activar para configurara!" });
        return;

    } else {
        const emb = new EmbedBuilder().setFooter({ text: "Systema de Logs" })
            .setDescription(
                "### Systema de Logs:"
                + `\nCanal de logs: <#${inf.channel}>`
                + `\nActivado: ${inf.activo ? '✅' : '❌'}`
                + `\nActivado por: <@${inf.activo}>`
                + `\nCanales/Hilos ignorados (max 10):  \n${inf.ignoreCh.length ? inf.ignoreCh.map((ch: string) => `<#${ch}>`).join(" | ") : "Ninguno"}`
            );

        int.editReply({ embeds: [emb] }).catch((e: any) => {
            error(`Error al desactivar en BD /msgLog, Guild: ${guild.id} | Error: ${e.message}`);
            int.editReply({ content: "Error escribiendo en el log" })
        });
    }
};
