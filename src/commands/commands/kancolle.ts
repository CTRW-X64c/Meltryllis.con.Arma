import { ChannelSelectMenuBuilder, ChatInputCommandInteraction, EmbedBuilder, Guild, GuildTextBasedChannel, LabelBuilder, MessageFlags, ModalBuilder, ModalSubmitInteraction, RoleSelectMenuBuilder, SlashCommandBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, TextChannel } from 'discord.js';
import { addBD, delKCBD, getKCConfig } from '../../sys/DB-Engine/links/KancolleBD';
import i18next from 'i18next';
import { hasPermission } from '../../sys/zGears/mPermission';
import { debug, error } from '../../sys/logging';
import { checkCooldown, masterPerm, msgDeleter, startCooldown } from '../../sys/zGears/auxiliares';
import { allLefts, mantDates, turnDate, JSTtoUTC, getNowJST, rankInt } from '../../sys/zGears/kc_aux'
import { getDtaApi } from "../../sys/zGears/_engineMeltApis"
import { maint } from '../../sys/DB-Engine/links/KancolleBD'
import emj from '../../../adds/otros/emojis.json'

const listServers = [
    { name: "横須賀鎮守府 (Yokosuka Naval District)", value: "1" },
    { name: "呉鎮守府 (Kure Naval District)", value: "2" },
    { name: "佐世保鎮守府 (Sasebo Naval District)", value: "3" },
    { name: "舞鶴鎮守府 (Maizuru Naval District)", value: "4" },
    { name: "大湊警備府 (Ominato Guard District)", value: "5" },
    { name: "トラック泊地 (Truk Anchorage)", value: "6" },
    { name: "リンガ泊地 (Lingga Anchorage)", value: "7" },
    { name: "ラバウル基地 (Rabaul Naval Base)", value: "8" },
    { name: "ショートランド泊地 (Shortland Anchorage)", value: "9" },
    { name: "ブイン基地 (Buin Naval Base)", value: "10" },
    { name: "タウイタウイ泊地 (Tawi-Tawi Anchorage)", value: "11" },
    { name: "パラオ泊地 (Palau Anchorage)", value: "12" },
    { name: "ブルネイ泊地 (Brunei Anchorage)", value: "13" },
    { name: "単冠湾泊地 (Hitokappu Bay Anchorage)", value: "14" },
    { name: "幌筵泊地 (Paramushir Anchorage)", value: "15" },
    { name: "宿毛湾泊地 (Sukumo Bay Anchorage)", value: "16" },
    { name: "鹿屋基地 (Kanoya Naval Base)", value: "17" },
    { name: "岩川基地 (Iwagawa Naval Base)", value: "18" },
    { name: "佐伯湾泊地 (Saiki Bay Anchorage)", value: "19" },
    { name: "柱島泊地 (Hashirajima Anchorage)", value: "20" }
]

export async function registerKantaiCollectionCommand() {
    const kancolle = new SlashCommandBuilder()
        .setName('kancolle')
        .setDescription('Kantai Collection')
        .addSubcommand(s => s.setName('resets').setDescription(i18next.t("commands:kancolle.slashBuilder.resets"))
            .addBooleanOption(o => o.setName('post').setDescription(i18next.t("commands:kancolle.slashBuilder.post_4_all")).setRequired(false)))
        .addSubcommand(s => s.setName('rank').setDescription(i18next.t("commands:kancolle.slashBuilder.rank"))
            .addStringOption(o => o.addChoices(listServers).setName('servidor').setRequired(false).setDescription('Selecciona servidor'))
            .addBooleanOption(o => o.setName('post').setDescription(i18next.t("commands:kancolle.slashBuilder.post_4_all")).setRequired(false))
            .addStringOption(o => o.setName('sauce').setDescription("Server a consultar").addChoices({ name: "Senka.su", value: "1" }, { name: "bonodere.famluro.es", value: "2" }).setRequired(false))
        )
        .addSubcommand(s => s.setName('activar').setDescription(i18next.t("commands:kancolle.slashBuilder.activar")))
        .addSubcommand(s => s.setName('desactivar').setDescription(i18next.t("commands:kancolle.slashBuilder.desactivar")))
        .addSubcommand(s => s.setName('status').setDescription(i18next.t("commands:kancolle.slashBuilder.status")))
    return [kancolle] as SlashCommandBuilder[];
}

const isRunning = new Map<string, boolean>();
export async function handleKantaiCollectionCommand(interaction: ChatInputCommandInteraction) {
    const guild = interaction.guild;
    if (!guild) { await interaction.reply({ content: i18next.t("common:Errores.noGuild"), flags: MessageFlags.Ephemeral }); return };

    const channel = interaction.channel
    const ch: GuildTextBasedChannel | null = (channel && !channel.isDMBased() && channel.isSendable()) ? channel : null;

    try {
        if (isRunning.get(guild.id)) { await interaction.reply({ content: i18next.t("common:Errores.isRunning", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); return; };
        isRunning.set(guild.id, true)

        const isAllowed = await hasPermission(interaction, interaction.commandName);
        const command = interaction.options.getSubcommand();

        if (command === "resets") { await resrts(interaction, isAllowed, guild, ch); return }
        if (command === "rank") { await rankServ(interaction, isAllowed, guild, ch); return }

        if (!isAllowed) { await interaction.reply({ content: i18next.t("common:Errores.isAllowed"), flags: MessageFlags.Ephemeral }); return };

        switch (command) {
            case 'activar':
                await enableModal(interaction).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /kancolle activar: ${e}`) });
                break;
            case 'desactivar':
                await disable(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /kancolle desactivar: ${e}`) });
                break;
            case `status`:
                await status(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /kancolle status: ${e}`) });
                break;
        }
    } catch (err) {
        error(`Error ejecutando comando Kancolle: ${err}`);
        if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName })); }
        else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}

// ==================================================== activar ==================================================== //
async function enableModal(i: ChatInputCommandInteraction) {
    const chOp = new ChannelSelectMenuBuilder().setCustomId("canal").setPlaceholder("ej:#kantai-collection").setRequired(true).setChannelTypes(0, 5, 10, 11, 12);
    const chMod = new LabelBuilder().setLabel('Canal o Hilo para enviar aviso!').setChannelSelectMenuComponent(chOp);

    const roleOp = new RoleSelectMenuBuilder().setCustomId("role").setPlaceholder("ej:@kancolle-ntfy").setRequired(false);
    const roleMod = new LabelBuilder().setLabel('Rol a mencionar al notificar!').setRoleSelectMenuComponent(roleOp)

    const KancolleToDo = [
        { label: "Mantenimientos", value: "mnt", default: false, emoji: emj.KC.mante },
        { label: "PvPs, Ejercicios!", value: "pvp", default: false, emoji: emj.KC.pvp },
        { label: "Misiones", value: "quest", default: false, emoji: emj.KC.quest },
        { label: "Extra Operaciones", value: "oem", default: false, emoji: emj.KC.oem },
        { label: "Expediciones Mensuales", value: "mExp", default: false, emoji: emj.KC.mexp },
        { label: "Senka.su Rank cut-off", value: "rank", default: false, emoji: emj.KC.rank },
        { label: "Cambios de version", value: "ver", default: false, emoji: emj.KC.ver },
        { label: "Cumpleaños/Laucheds", value: "launched", default: false, emoji: "🎉" }
    ];

    const msgSendTypes = new StringSelectMenuBuilder().setCustomId("msgSendTypes")
        .setMinValues(1).setMaxValues(7).setPlaceholder("Mantenimiento, PvP, Misiones...").setRequired(false)
        .addOptions(KancolleToDo.map(l => new StringSelectMenuOptionBuilder().setLabel(l.label).setValue(l.value).setEmoji(l.emoji).setDefault(l.default)));
    const msgSend = new LabelBuilder().setLabel('Aviso silencioso!').setStringSelectMenuComponent(msgSendTypes);

    const ntfyTypes = new StringSelectMenuBuilder().setCustomId("ntfyTypes")
        .setMinValues(1).setMaxValues(7).setPlaceholder("RECUERDA ASIGNAR UN ROL!!").setRequired(false)
        .addOptions(KancolleToDo.map(l => new StringSelectMenuOptionBuilder().setLabel(l.label).setValue(l.value).setEmoji(l.emoji).setDefault(l.default)));
    const ntfy = new LabelBuilder().setLabel('Aviso con mención: Requiere un Rol!').setStringSelectMenuComponent(ntfyTypes);

    const modal = new ModalBuilder().setCustomId(`KanColle_${i.id}`).setTitle('Notificaciones de Kancolle').addLabelComponents(chMod, roleMod, msgSend, ntfy);
    await i.showModal(modal);
    // == // == // FINAL MODAL // == // == //
    const submitInt = await i.awaitModalSubmit({
        filter: (submitInt) => submitInt.customId === `KanColle_${i.id}` && submitInt.user.id === i.user.id,
        time: 120_000, // 2 min
    }).catch((e: any) => {
        debug(`Modal kancolle error ${e.message}`);
        i.followUp({ content: '⏱️ ¡El formulario expiró después de 2 minutos; si fue intencional, ignora esta notificación!', flags: MessageFlags.Ephemeral });
    }) as ModalSubmitInteraction;
    if (!submitInt) return;

    try {
        await submitInt.deferReply({ flags: MessageFlags.Ephemeral });
        const guild = submitInt.guild!
        const rawCh = submitInt.fields.getSelectedChannels("canal", true).first();
        const vrfyCh = rawCh ? await guild.channels.fetch(rawCh.id) as TextChannel : null;
        if (!vrfyCh) { await submitInt.editReply(i18next.t("commands:kancolle.interacciones.error_ch_noValido")); return; }

        const testPerm = masterPerm(vrfyCh, "viewCh|sendMsg|msgManager|mentions")
        if (!testPerm.ok) { await submitInt.editReply({ content: i18next.t("common:Errores.missing_permissions", { a1: `${rawCh}`, a2: testPerm.msg.join('\n') }) }); return; }

        const rawRole = submitInt.fields.getSelectedRoles("role")?.first() ?? null;
        const vrfyRol = rawRole ? await guild.roles.fetch(rawRole.id) : null;

        const rawSndAviso = submitInt.fields.getStringSelectValues("msgSendTypes") || [];
        const rawSndNtfy = submitInt.fields.getStringSelectValues("ntfyTypes") || [];
        if (rawSndAviso.length === 0 && rawSndNtfy.length === 0) {
            await submitInt.editReply({ content: i18next.t("commands:kancolle.interacciones.error_both_noValido") });
            return;
        }

        const { snd, ntfy } = turnIntoBoo(rawSndAviso, rawSndNtfy, !!vrfyRol)
        const ntfANDsnd = (ntfy: boolean, snd: boolean) => ({ av: ntfy || snd, ntf: ntfy });

        const cnfKC = {
            guild: guild.id,
            role: vrfyRol ? vrfyRol.id : null,
            channel: vrfyCh.id,
            pvp: ntfANDsnd(ntfy.pvp, snd.pvp),
            quest: ntfANDsnd(ntfy.quest, snd.quest),
            oem: ntfANDsnd(ntfy.oem, snd.oem),
            mnt: ntfANDsnd(ntfy.mnt, snd.mnt),
            mExp: ntfANDsnd(ntfy.mExp, snd.mExp),
            rank: ntfANDsnd(ntfy.rank, snd.rank),
            ver: ntfANDsnd(ntfy.ver, snd.ver),
            launched: ntfANDsnd(ntfy.launched, snd.launched)
        };

        const okAdd = await addBD(guild.id, cnfKC);
        if (!okAdd) {
            await submitInt.editReply({ content: "❌ No se pudo guardar la configuración" });
            return;
        }

        const emb = new EmbedBuilder()
            .setTitle("Kancolle - Activado")
            .setColor(0xdf0000)
            .setFooter({ text: "⚓ |  Kancolle notify  | ⚓" })
            .setDescription("Si activaste aviso con mencion sin elegir Rol estas se desactivaran automaticamente")
            .addFields(
                { name: "Canal:", value: `<#${cnfKC.channel}>` },
                { name: "Rol a notificar:", value: `${cnfKC.role ? `<@&${cnfKC.role}>` : "No asignado!!"}` },
                { name: `${emj.KC.mante} Mantenimientos:`, value: `Aviso: ${cnfKC.mnt.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.mnt.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `${emj.KC.pvp} PvP, Ejercicios:`, value: `Aviso: ${cnfKC.pvp.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.pvp.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `${emj.KC.quest} Misiones:`, value: `Aviso: ${cnfKC.quest.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.quest.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `${emj.KC.oem} Extra Operaciones:`, value: `Aviso: ${cnfKC.oem.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.oem.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `${emj.KC.mexp} Expediciones Mensuales:`, value: `Aviso: ${cnfKC.mExp.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.mExp.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `${emj.KC.rank} Senka.su Rank cut-off:`, value: `Aviso: ${cnfKC.rank.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.rank.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `${emj.KC.ver} Cambios de version:`, value: `Aviso: ${cnfKC.ver.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.ver.ntf ? emj.cmn.ok : emj.cmn.fail}` },
                { name: `🎉 Cumpleaños/Laucheds:`, value: `Aviso: ${cnfKC.launched.av ? emj.cmn.ok : emj.cmn.fail} | Notificacion: ${cnfKC.launched.ntf ? emj.cmn.ok : emj.cmn.fail}` }
            );

        await submitInt.editReply({ embeds: [emb] });
    } catch (err) {
        error(`Error ejecutando comando Kancolle: ${err}`);
        await submitInt.reply({ content: i18next.t("commands:mangadex.interacciones.command_error") }).catch(() => null);
    }
}

// ==================================================== disable ==================================================== //
async function disable(interacciones: ChatInputCommandInteraction, guild: Guild) {
    await interacciones.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        const cnf = await getKCConfig(guild.id);
        if (!cnf) {
            await interacciones.editReply(i18next.t("commands:kancolle.interacciones.error_no_config"));
            return;
        }
        await delKCBD(guild.id);
        interacciones.editReply(i18next.t("commands:kancolle.interacciones.activar_success"));
    } catch (err) {
        error(`Error ejecutando comando Kancolle: ${err}`);
        await interacciones.editReply({ content: i18next.t("commands:mangadex.interacciones.command_error") });
    }
}

// ==================================================== status ==================================================== //
async function status(interacciones: ChatInputCommandInteraction, guild: Guild) {
    await interacciones.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        const cnfList = await getKCConfig(guild.id);
        if (!cnfList) {
            await interacciones.editReply(i18next.t("commands:kancolle.interacciones.error_no_config"));
            return;
        }
        const cnf = cnfList;
        const emb = new EmbedBuilder()
            .setTitle(i18next.t("commands:kancolle.interacciones.status_embed_title"))
            .addFields(
                { name: i18next.t("commands:kancolle.interacciones.status_embed_field_basic"), value: i18next.t("commands:kancolle.interacciones.status_embed_field_basic_value", { a1: `<#${cnf.channel}>`, a2: cnf.role ? `<@&${cnf.role}>` : "Ninguno!" }) },
                {
                    name: i18next.t("commands:kancolle.interacciones.status_embed_field_active"), value: i18next.t("commands:kancolle.interacciones.status_embed_field_active_value", {
                        a1: cnf.pvp.av ? emj.cmn.ok : emj.cmn.fail,
                        a2: cnf.quest.av ? emj.cmn.ok : emj.cmn.fail,
                        a3: cnf.oem.av ? emj.cmn.ok : emj.cmn.fail,
                        a4: cnf.mnt.av ? emj.cmn.ok : emj.cmn.fail,
                        a5: cnf.mExp.av ? emj.cmn.ok : emj.cmn.fail,
                        a6: cnf.rank.av ? emj.cmn.ok : emj.cmn.fail,
                        a7: cnf.ver.av ? emj.cmn.ok : emj.cmn.fail,
                        a8: cnf.launched.av ? emj.cmn.ok : emj.cmn.fail
                    })
                },
                {
                    name: i18next.t("commands:kancolle.interacciones.status_embed_field_active_ntf"), value: i18next.t("commands:kancolle.interacciones.status_embed_field_active_value", {
                        a1: cnf.pvp.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a2: cnf.quest.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a3: cnf.oem.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a4: cnf.mnt.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a5: cnf.mExp.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a6: cnf.rank.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a7: cnf.ver.ntf ? emj.cmn.ok : emj.cmn.fail,
                        a8: cnf.launched.ntf ? emj.cmn.ok : emj.cmn.fail
                    })
                }
            )
            .setColor(0x00FF00);

        await interacciones.editReply({ embeds: [emb] });
    } catch (err) {
        error(`Error ejecutando comando Kancolle: ${err}`);
        await interacciones.editReply({ content: i18next.t("commands:mangadex.interacciones.command_error") });
    }
}

// ==================================================== resets ==================================================== //
async function resrts(interacciones: ChatInputCommandInteraction, isAllowed: boolean, guild: Guild, ch: GuildTextBasedChannel | null) {
    await interacciones.deferReply({ flags: MessageFlags.Ephemeral });

    const ltim = allLefts(), TZjp = 'Asia/Tokyo', TZutc = 'UTC', TZmx = 'America/Mexico_City';
    const nowTime = getNowJST();

    const now = new Date();
    const jstDate = now.toLocaleString("es-MX", { timeZone: TZjp, hour12: false, timeStyle: 'short', dateStyle: 'short' });
    const mxDate = now.toLocaleString("es-MX", { timeZone: TZmx, hour12: false, timeStyle: 'short', dateStyle: 'short' });
    const utcDate = now.toLocaleString("es-MX", { timeZone: TZutc, hour12: false, timeStyle: 'short', dateStyle: 'short' });

    const dateInit = JSTtoUTC(maint.lastMaintStart ?? null);
    const dateEnd = JSTtoUTC(maint.MaintEnd ?? null);

    let statusStart = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart"), statusEnd = "TBA";
    const tm = mantDates(dateInit, dateEnd)
    if (dateInit) {
        const datStartTime = dateInit.getTime();
        const diffStart = datStartTime - nowTime;

        if (dateEnd) {
            const datEndTime = dateEnd.getTime();
            const diffEnd = datEndTime - nowTime;

            if (diffStart > 0) {
                statusStart = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart_C", { a1: turnDate(diffStart) });
                statusEnd = i18next.t("commands:kancolle.interacciones.resrts_let_statusEnd", { a1: turnDate(diffEnd) });
            } else if (diffEnd > 0) {
                statusStart = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart_A");
                statusEnd = i18next.t("commands:kancolle.interacciones.resrts_let_statusEnd", { a1: turnDate(diffEnd) });
            } else {
                statusStart = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart");
                statusEnd = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart");
            }
        } else {
            if (diffStart > 0) {
                statusStart = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart_C", { a1: turnDate(diffStart) });
            } else {
                statusStart = i18next.t("commands:kancolle.interacciones.resrts_let_statusStart_A");
            }
        }
    }

    const fields: { name: string, value: string }[] = [
        { name: i18next.t("commands:kancolle.interacciones.emb_name_pvp"), value: i18next.t("commands:kancolle.interacciones.emb_value_pvp", { a1: ltim.pvp, a2: ltim.pvp3h, a3: ltim.pvp15h }) },
        { name: i18next.t("commands:kancolle.interacciones.emb_name_quest"), value: i18next.t("commands:kancolle.interacciones.emb_value_quest", { a1: ltim.dQuest, a2: ltim.wQuest, a3: ltim.mQuest, a4: ltim.qQuest }) },
        { name: i18next.t("commands:kancolle.interacciones.emb_name_rank"), value: i18next.t("commands:kancolle.interacciones.emb_value_rank", { a1: ltim.dPtCutof, a2: ltim.mPtCutof }) },
        { name: i18next.t("commands:kancolle.interacciones.emb_name_oem"), value: i18next.t("commands:kancolle.interacciones.emb_value_oem", { a1: ltim.oem, a2: ltim.mExp }) },
        { name: i18next.t("commands:kancolle.interacciones.emb_name_mante"), value: i18next.t("commands:kancolle.interacciones.emb_value_mante", { a1: statusStart, a2: statusEnd }) }
    ]

    if (statusStart !== i18next.t("commands:kancolle.interacciones.resrts_let_statusStart")) {
        fields.push({
            name: "Fechas:", value:
                "> ***🇯🇵 JST*** | ***GMT+9***" + "\n" + `📅 INICIO: \`${tm.sJP}\` \n📅 TERMINO: \`${tm.eJP}\`` + "\n" +
                "> ***🌐 UTC***" + "\n" + `📅 INICIO: \`${tm.sUTC}\` \n📅 TERMINO: \`${tm.eUTC}\`` + "\n" +
                "> ***🇲🇽 MX_City*** | ***🇸🇻 SV*** | ***🇨🇷 CR*** | ***GMT-6***" + "\n" + `📅 INICIO: \`${tm.sMX}\` \n📅 TERMINO: \`${tm.eMX}\``
        })
    }

    const emb = new EmbedBuilder()
        .setDescription(i18next.t("commands:kancolle.interacciones.resrts_let_description", { a1: jstDate, a2: mxDate, a3: utcDate }))
        .addFields(fields)
        .setColor(0x00FF00)
        .setFooter({ text: `Kancolle Resets`, iconURL: "https://upload.wikimedia.org/wikipedia/ru/0/02/Kantai_Collection_logo.png" });

    const postCh = interacciones.options.getBoolean("post") ?? true;
    if (postCh) {
        if (!ch) { await interacciones.editReply({ content: `¡El canal no es válido para enviar el post!`, embeds: [emb] }); return; }

        const tommer = checkCooldown(guild.id, "Kancolle");
        const canSend = isAllowed || !tommer.onCooldown;
        if (canSend) {
            try {
                const msgSent = await ch.send({ embeds: [emb] });
                if (!isAllowed) startCooldown(guild.id, "Kancolle");
                msgDeleter({ msg: msgSent, userId: interacciones.user.id });
                await interacciones.editReply({ content: "Se envio la lista de Resets al canal." });
                return;
            } catch {
                await interacciones.editReply({ content: `Algo falló al publicar la lista de Resets en el canal. Mostrando respuesta privada:`, embeds: [emb] }); return;
            }
        } else {
            await interacciones.editReply({ content: `El comando está en Cooldown (${tommer.timeLeft}). Pide a un Admin que ejecute el comando para omitir el tiempo de espera.`, embeds: [emb] });
            return;
        }
    }
    await interacciones.editReply({ embeds: [emb] });
}

// ==================================================== Ranks ==================================================== //
async function rankServ(interacciones: ChatInputCommandInteraction, isAllowed: boolean, guild: Guild, ch: GuildTextBasedChannel | null) {
    await interacciones.deferReply({ flags: MessageFlags.Ephemeral });

    const jstDate = new Date().toLocaleString("es-MX", { timeZone: 'Asia/Tokyo', hour12: false, timeStyle: 'short', dateStyle: 'short' });
    let isActual = `## Hora JP actual: ${jstDate}`;

    const fields: { name: string, value: string, inline?: boolean }[] = [];
    const emb = new EmbedBuilder().setImage("https://i.imgur.com/ZzQLWQ6.png").setColor(0x00FF00).setFooter({ text: `Kancolle Rank`, iconURL: "https://upload.wikimedia.org/wikipedia/ru/0/02/Kantai_Collection_logo.png" });

    const getRankTable = await getDtaApi<rankInt>("kancolle-rank")
    if (!getRankTable) { return }

    const server = interacciones.options.getString("servidor") ?? null;
    if (!server) {
        const selServ = interacciones.options.getString("sauce") ?? "1";
        if (selServ === "1") {
            const dtaSenka = getRankTable.Senka
            if (dtaSenka.length === 0) {
                await interacciones.editReply({ content: "Sorry algo fallo al recuperar los datos de Senku.su :(" })
                return;
            }

            for (const srv of dtaSenka) {
                fields.push({
                    name: `ID: ${srv.num} | Name: ${srv.name} ${srv.nameJP} \n> Actualizado: ${srv.isUpdate ? emj.cmn.ok : emj.cmn.fail} | ${srv.updatedIn} JP Time`,
                    value: `**Top 1:** ${srv.top1}pts | **Top 5:** ${srv.top5}pts | **Top 20:** ${srv.top20}pts \n**Top 100:** ${srv.top100}pts | **Top 500:** ${srv.top500}pts`
                });
            };
            emb.setDescription(`# Ranking servers! \n> ${isActual}\n\n Los cutoff son a las 15:00hrs y 03:00hrs! \nMostrando información de los ${dtaSenka.length} servers! \n \`Algunos servers toman su tiempo en actualizar!\``)
                .addFields(fields).setTitle("DATOS DE SENKA.SU").setURL("https://senka.su/en");

        } else {
            const dtaBono = getRankTable.Bonodere;
            for (const srv of dtaBono) {
                const datte = new Date(getRankTable.JapanTime).toLocaleString("es-MX", { hour12: false, timeStyle: 'short', dateStyle: 'short' });
                fields.push({
                    name: `ID: ${srv.number} | Name: ${srv.nameEN} (${srv.nameJP}) | Update: ${srv.update ? emj.cmn.ok : emj.cmn.fail} \n> JP Time: ${datte}`,
                    value: `**Top 1:** ${srv.cutOff.t1}pts | **Top 5:** ${srv.cutOff.t5}pts | **Top 20:** ${srv.cutOff.t20}pts \n **Top 100:** ${srv.cutOff.t100}pts | **Top 500:** ${srv.cutOff.t500}pts`
                })
            }

            emb.setDescription(`# Ranking servers! \n> ${isActual}\n\n Los cutoff son a las 15:00hrs y 03:00hrs! \nMostrando información de los ${dtaBono.length} servers! \n \`Algunos servers toman su tiempo en actualizar!\``)
                .addFields(fields).setTitle("DATOS DE BONODERE.FAMLURO.ES").setURL("https://bonodere.famluro.es/");
        }
    }
    else {
        const idNum = Number(server);
        const dta = getRankTable.Bonodere.find((serv) => serv.number === idNum);
        if (!dta) {
            await interacciones.editReply("¡No encontré información del servidor especificado!");
            return;
        }

        const updatedDate = new Date(getRankTable.JapanTime).toLocaleString("es-MX", { timeZone: 'Asia/Tokyo', hour12: false, timeStyle: 'short', dateStyle: 'short' });
        const descSingle = `# Ranking de ${dta.nameJP} (${dta.nameJP})! \n> ${isActual}\n\n Los cutoff son a las 15:00hrs y 03:00hrs!\n \`Algunos servers toman su tiempo en actualizar!\``;

        emb.setDescription(descSingle).addFields(
            {
                name: `Actualizado: ${dta.update ? emj.cmn.ok : emj.cmn.fail} | ${updatedDate} JP Time`,
                value: `**TOP 1:** ${dta.cutOff.t1} pts\n**TOP 5:** ${dta.cutOff.t5} pts\n**TOP 20:** ${dta.cutOff.t20} pts\n**TOP 100:** ${dta.cutOff.t100} pts\n**TOP 500:** ${dta.cutOff.t500} pts`
            },
            {
                name: `📈 Histórico más Alto:`,
                value:
                    `\`Top 1:\` \n**Periodo:** ${dta.best.t1.month} del ${dta.best.t1.year} \n**Puntaje:** ${dta.best.t1.valor}pts`
                    + `\n\`Top 5:\` \n**Periodo:** ${dta.best.t5.month} del ${dta.best.t5.year} \n**Puntaje:** ${dta.best.t5.valor}pts`
                    + `\n\`Top 20:\` \n**Periodo:** ${dta.best.t20.month} del ${dta.best.t20.year} \n**Puntaje:** ${dta.best.t20.valor}pts`
                    + `\n\`Top 100:\` \n**Periodo:** ${dta.best.t100.month} del ${dta.best.t100.year} \n**Puntaje:** ${dta.best.t100.valor}pts`
                    + `\n\`Top 500:\` \n**Periodo:** ${dta.best.t500.month} del ${dta.best.t500.year} \n**Puntaje:** ${dta.best.t500.valor}pts`,
                inline: true
            },
            {
                name: `📉 Histórico más Bajo: `,
                value:
                    `\`Top 1:\` \n**Periodo:** ${dta.worst.t1.month} del ${dta.worst.t1.year} \n**Puntaje:** ${dta.worst.t1.valor}pts`
                    + `\n\`Top 5:\` \n**Periodo:** ${dta.worst.t5.month} del ${dta.worst.t5.year} \n**Puntaje:** ${dta.worst.t5.valor}pts`
                    + `\n\`Top 20:\` \n**Periodo:** ${dta.worst.t20.month} del ${dta.worst.t20.year} \n**Puntaje:** ${dta.worst.t20.valor}pts`
                    + `\n\`Top 100:\` \n**Periodo:** ${dta.worst.t100.month} del ${dta.worst.t100.year} \n**Puntaje:** ${dta.worst.t100.valor}pts`
                    + `\n\`Top 500:\` \n**Periodo:** ${dta.worst.t500.month} del ${dta.worst.t500.year} \n**Puntaje:** ${dta.worst.t500.valor}pts`,
                inline: true
            }
        );
    }

    const postCh = interacciones.options.getBoolean("post") ?? true;
    if (postCh) {
        if (!ch) { await interacciones.editReply({ content: `¡El canal no es válido para enviar el post!`, embeds: [emb] }); return; }

        const tommer = checkCooldown(guild.id, "Kancolle");
        const canSend = isAllowed || !tommer.onCooldown;
        if (canSend) {
            try {
                const msgSent = await ch.send({ embeds: [emb] });
                if (!isAllowed) startCooldown(guild.id, "Kancolle");
                msgDeleter({ msg: msgSent, userId: interacciones.user.id });
                await interacciones.editReply({ content: "Ranking del servidor enviado al canal." });
                return;
            } catch {
                await interacciones.editReply({ content: `Algo falló al publicar el ranking en el canal.Mostrando respuesta privada: `, embeds: [emb] }); return;
            }
        } else {
            await interacciones.editReply({ content: `El comando está en Cooldown(${tommer.timeLeft}).Pide a un Admin que ejecute el comando para omitir el tiempo de espera.`, embeds: [emb] });
            return;
        }
    }
    await interacciones.editReply({ embeds: [emb] });
}

// ===== aux ===== //
export interface tunBoo { mnt: boolean; pvp: boolean; quest: boolean; oem: boolean; mExp: boolean; rank: boolean; ver: boolean; launched: boolean }
export interface exitValue { snd: tunBoo; ntfy: tunBoo; }
function turnIntoBoo(listSend: readonly string[] = [], listNtfy: readonly string[] = [], hasRole: boolean): exitValue {
    const mapBools = (lista: readonly string[]): tunBoo => ({
        mnt: lista.includes("mnt"),
        pvp: lista.includes("pvp"),
        quest: lista.includes("quest"),
        oem: lista.includes("oem"),
        mExp: lista.includes("mExp"),
        rank: lista.includes("rank"),
        ver: lista.includes("ver"),
        launched: lista.includes("launched")
    });

    const ntfyFalse: tunBoo = { mnt: false, pvp: false, quest: false, oem: false, mExp: false, rank: false, ver: false, launched: false };
    return { snd: mapBools(listSend || []), ntfy: hasRole ? mapBools(listNtfy || []) : ntfyFalse };
}


