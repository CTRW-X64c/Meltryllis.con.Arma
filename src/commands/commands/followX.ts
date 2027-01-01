import { AutocompleteInteraction, ChannelSelectMenuBuilder, ChatInputCommandInteraction, EmbedBuilder, Guild, LabelBuilder, MessageFlags, ModalBuilder, ModalSubmitInteraction, PermissionFlagsBits, SlashCommandBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, TextInputBuilder, TextInputStyle } from "discord.js";
import i18next from "i18next";
import { hasPermission } from "../../sys/zGears/mPermission";
import { error, debug } from "../../sys/logging";
import { addFollowTweet, checFollowUser, deleteFollowTweet, followTweetonGuild } from "../../sys/DB-Engine/follows/followTweet";
import { countItems } from "../../sys/DB-Engine/database";
import { getGuildLimits } from "../../sys/DB-Engine/links/noRules";
import { masterPerm } from "../../sys/zGears/auxiliares";

export async function twitList(auto: AutocompleteInteraction) {
    const guild = auto.guildId;
    if (!guild) { return auto.respond([]).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /followX Autocompletado: ${e.message}`); }); }

    const focusedValue = auto.options.getFocused().toLowerCase().trim();
    const getList = (await followTweetonGuild(guild)) ?? [];
    const out = getList
        .filter((x) => {
            if (!focusedValue) return true;
            return (x.xUser.toLowerCase().includes(focusedValue) || String(x.id).includes(focusedValue));
        })
        .slice(0, 25)
        .map((x) => ({ name: `ID: ${x.id} | @${x.xUser}`.slice(0, 75), value: String(x.id), }));

    await auto.respond(out).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /followX Autocompletado: ${e.message}`); });
};

export async function registerFollowXCommand(): Promise<SlashCommandBuilder[]> {
    const followX = new SlashCommandBuilder()
        .setName("twitter")
        .setDescription("Permite seguir usarios de X | Twitter!")
        .setDefaultMemberPermissions(PermissionFlagsBits.UseApplicationCommands)
        .addSubcommand(s => s.setName("seguir").setDescription("Seguir usuario"))
        .addSubcommand(s => s.setName("lista").setDescription("Ver lista de usuarios seguidos"))
        .addSubcommand(s => s.setName("dejar").setDescription("Dejar de seguir usuario")
            .addStringOption(o => o.setName("lista").setDescription("Lista de usuarios siguendo").setRequired(true).setAutocomplete(true)))
    return [followX] as SlashCommandBuilder[];
}

const isRunning = new Map<string, boolean>()
export async function handleFollowXCommand(inter: ChatInputCommandInteraction) {
    const guild = inter.guild;
    if (!guild) { await inter.reply({ content: i18next.t("common:Errores.noGuild"), flags: MessageFlags.Ephemeral }); return };

    const isAllowed = await hasPermission(inter, inter.commandName);
    if (!isAllowed) { await inter.reply({ content: i18next.t("common:Errores.isAllowed"), flags: MessageFlags.Ephemeral }); return };

    try {
        if (isRunning.get(guild.id)) { await inter.reply({ content: i18next.t("common:Errores.isRunning", { a1: inter.commandName }), flags: MessageFlags.Ephemeral }); return; };
        isRunning.set(guild.id, true)

        const subcommand = inter.options.getSubcommand();
        switch (subcommand) {
            case "seguir":
                await followXModal(inter).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /followX seguir: ${e}`) });
                break;
            case "lista":
                await listFollow(inter, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /followX lista: ${e}`) });
                break;
            case "dejar":
                removeFollowModal(inter).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /followX dejar: ${e}`) });
                break;
            default:
                inter.editReply({ content: i18next.t("common:Errores.switchGeneral") }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /followX switch: ${e}`) });
        }
    } catch (e: any) {
        error(`Comando: /followX SWITCH | Guild: ${inter.guild!.id} | Error: ${e.message}`);
        if (inter.replied || inter.deferred) { await inter.editReply(i18next.t("common:Errores.switch_catch_err", { a1: inter.commandName })); }
        else { await inter.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: inter.commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}

// =================================================== addFollowX ===================================================
async function followXModal(i: ChatInputCommandInteraction) {
    // User X|Twitter
    const userOp1 = new TextInputBuilder().setCustomId('usuario').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder("ej: @x | x.com/x | x");
    const userIn = new LabelBuilder().setLabel('Usuario de X/Twitter').setTextInputComponent(userOp1);
    // Channel
    const chOp1 = new ChannelSelectMenuBuilder().setCustomId("canal").setPlaceholder("ej: #twitter_cringe").setRequired(false).setChannelTypes(0, 5, 10, 11, 12);
    const chIn = new LabelBuilder().setLabel('Canal o hilo a enviar!').setChannelSelectMenuComponent(chOp1);
    // Menu Solomedia
    const oMediaOp2 = new StringSelectMenuOptionBuilder().setLabel("Solo Multimedia").setValue("true").setDescription("Solo tweets con imagen/video/links");
    const oMediaOp1 = new StringSelectMenuOptionBuilder().setLabel("Todo tipo").setValue("false").setDescription("Se mostrarán todos los tweets");
    const oMediaMenu1 = new StringSelectMenuBuilder().setCustomId("onlymedia").addOptions(oMediaOp1, oMediaOp2).setMinValues(1).setMaxValues(1).setRequired(false);
    const oMediaIn = new LabelBuilder().setLabel('¿Tipo de posts?').setStringSelectMenuComponent(oMediaMenu1);
    // Lang
    const langOp1 = new TextInputBuilder().setCustomId('traducir').setPlaceholder(`ej: "es", "en" ...`).setStyle(TextInputStyle.Short).setRequired(false);
    const langIn = new LabelBuilder().setLabel('Escribe clave ISO de idioma').setTextInputComponent(langOp1);
    // Out
    const modal = new ModalBuilder().setCustomId(`followX_${i.id}`).setTitle('Configurar X/Twitter').addLabelComponents(userIn, chIn, oMediaIn, langIn);
    await i.showModal(modal);
    // == // == // FINAL MODAL // == // == //
    const submitInt = await i.awaitModalSubmit({
        filter: (submitInt) => submitInt.customId === `followX_${i.id}` && submitInt.user.id === i.user.id,
        time: 120_000, // 2 min
    }).catch((e: any) => {
        debug(`Modal FolloXadd error ${e.message}`);
        i.followUp({ content: '⏱️ ¡El formulario expiró después de 2 minutos; si fue intencional, ignora esta notificación!', flags: MessageFlags.Ephemeral });
    }) as ModalSubmitInteraction;
    if (!submitInt) return;

    try {
        await submitInt.deferReply({ flags: MessageFlags.Ephemeral });
        const guild = submitInt.guild!;
        const userX = submitInt.fields.getTextInputValue("usuario");
        const rawinCh = submitInt.fields.getSelectedChannels("canal")?.first() || null;
        const rawOnlyMedia = submitInt.fields.getStringSelectValues("onlymedia");
        const inTranslate = submitInt.fields.getTextInputValue("traducir") || null;
        // converts
        const inCh = rawinCh ? (await guild.channels.fetch(rawinCh.id).catch(() => null)) : null;
        // validUser
        const isValiUser = await userCheck(userX);
        if (!isValiUser) { await submitInt.editReply("¡Algo falló al añadir el usuario, puede ser privado o estar mal escrito!"); return; }
        const langChk = chekLang(inTranslate);
        // emb build
        const embed = new EmbedBuilder().setTitle("Follow Twitter").setColor(0xff0000).setTimestamp();

        const oldyData = await checFollowUser(guild.id, isValiUser);
        if (!oldyData || oldyData.length === 0) {
            if (!inCh) { await submitInt.editReply({ content: "Necesitas asignar un canal para primera configuracion de este usuario X | Twitter" }); return; }
            const testPerm = masterPerm(inCh, "viewCh|sendMsg|addlink")
            if (!testPerm.ok) { await submitInt.editReply({ content: i18next.t("common:Errores.missing_permissions", { a1: `<#${inCh.id}>`, a2: testPerm.msg.join('\n') }) }); return; }
            // valid cupos
            const conty = await countItems(guild.id, 'followTweetX');
            const limit = await getGuildLimits(guild.id);
            const inoMedia = rawOnlyMedia[0] === "true";
            if ((conty >= limit.tweetMax)) {
                await submitInt.editReply({ content: i18next.t("common:Errores.servLimit", { a1: conty, a2: limit.tweetMax }) });
                return;
            }

            const verify = await addFollowTweet({ guild_id: guild.id, canal: inCh.id, xUser: isValiUser, lang: langChk, Domain: null, lastPost: null, addBy: i.user.id, onlyMedia: inoMedia });
            if (verify) {
                embed.setDescription(`Se añadio correctamente el usuario: **@${isValiUser}**` + `\n` + `Follows restantes: ${(limit.tweetMax - 1) - conty}/${limit.tweetMax}`)
                    .addFields(
                        { name: "Usuario", value: `@${isValiUser}`, inline: false },
                        { name: "Tipo de contenido:", value: inoMedia ? "Solo post con multimedia." : "Cualquier post.", inline: false },
                        { name: "Canal donde postear:", value: `<#${inCh.id}>`, inline: false },
                        { name: "Idioma", value: langChk || "No definido", inline: false }
                    )
                    .setFooter({ text: `Total de follows: ${conty + 1}` });
                await submitInt.editReply({ embeds: [embed] });
            } else { await submitInt.editReply(`Ocurrio un erro al seguir **${isValiUser}**`); }
        }
        else {
            const { canal, lang, onlyMedia, addBy, xUser, created_at } = oldyData[0];
            let channelo = canal, lango = lang, onlyMediaO = onlyMedia;
            const inoMediaX = (rawOnlyMedia.length === 0) ? onlyMedia : rawOnlyMedia[0] === "true";
            if (!inCh && inoMediaX === onlyMedia && !inTranslate) {
                await submitInt.editReply({ content: `No proporcionaste ninguna actualizacion para @${xUser}` });
                return;
            }

            if (inCh) {
                const validCh = masterPerm(inCh, "viewCh|sendMsg|addlink")
                if (!validCh.ok) { await submitInt.editReply({ content: i18next.t("common:Errores.missing_permissions", { a1: `<#${inCh.id}>`, a2: validCh.msg.join('\n') }) }); return; }
                channelo = inCh.id;
            }

            if (inoMediaX) onlyMediaO = inoMediaX;
            if (inTranslate) lango = langChk;

            const verify = await addFollowTweet({ guild_id: guild.id, canal: channelo, xUser: xUser, lang: lango, Domain: null, lastPost: null, addBy: addBy, onlyMedia: onlyMediaO });
            if (verify) {
                embed.setDescription(`Se actualizo correctamente el usuario: **@${xUser}**`)
                    .addFields(
                        { name: "Tipo de contenido:", value: onlyMediaO ? "Solo post con multimedia." : "Cualquier post.", inline: false },
                        { name: "Canal donde postear:", value: `<#${channelo}>`, inline: false },
                        { name: "Idioma:", value: lango || "No traducir", inline: false },
                        { name: "Informacion del usuario:", value: `Fue añadido por <@${addBy}> el ${created_at.toLocaleString('es-MX', { dateStyle: 'short', })}` }
                    )
                await submitInt.editReply({ embeds: [embed] });
            }
            else { await submitInt.editReply(`Ocurrio un erro al actualizar **${xUser}**`); }
        }
    } catch (e: any) {
        error(`Algo salio mal en añadir follow en el gremio: ${submitInt.guild!.id}`);
        await submitInt.reply("Ocurrio un error al procesar la solicitud!!").catch(() => null);
    }
}

// ======================= listFollow ======================= //
async function listFollow(i: ChatInputCommandInteraction, guild: Guild) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        const follow = await followTweetonGuild(guild.id);
        const flagsMap: Record<string, string> = { 'es': '🇲🇽', 'en': '🇺🇸', 'pt': '🇧🇷', 'ja': '🇯🇵', 'ko': '🇰🇷' };

        if (!follow || follow.length === 0) {
            const embFall = new EmbedBuilder()
                .setAuthor({ name: "Lista de Usuarios de X | Twitter siguiendo!" })
                .setDescription("# No se han agregado usuarios para seguir")
                .setColor(0xFF00BB)
            await i.editReply({ embeds: [embFall] });
            return;
        }

        const byCh: Record<string, string[]> = {};
        for (const flw of follow) {
            if (!byCh[flw.canal]) byCh[flw.canal] = [];

            const F2 = flw.lang ? flagsMap[flw.lang] : '`No traducir!`';
            const F3 = new Date(flw.created_at).toLocaleString('es-MX', { dateStyle: 'short' });

            byCh[flw.canal].push(`🆔: \`${flw.id}\` | 🗣️: [@${flw.xUser}](https://x.com/${flw.xUser}) | 👤: <@${flw.addBy}>\n📅: \`${F3}\` | 🌐: ${F2} | 🎥: ${flw.onlyMedia ? "`Media`" : "`Todo`"}`);
        }

        const chunks: string[] = [];
        let itChunk = "";
        let InChunk = 0;

        for (const [canalId, lines] of Object.entries(byCh)) {
            let Head4Chunk = false;
            for (const line of lines) {
                if (InChunk >= 8) {
                    chunks.push(itChunk);
                    itChunk = "";
                    InChunk = 0;
                    Head4Chunk = false;
                }

                if (!Head4Chunk) {
                    itChunk += `### 🗨️ Canal: <#${canalId}>\n`;
                    Head4Chunk = true;
                }

                itChunk += line + "\n\n";
                InChunk++;
            }
        }

        if (itChunk.trim().length > 0) chunks.push(itChunk);
        for (let index = 0; index < chunks.length; index++) {
            const embOk = new EmbedBuilder()
                .setColor(0x010101)
                .setDescription(chunks[index]);

            if (index === 0) { embOk.setAuthor({ name: "Lista de Usuarios de X | Twitter siguiendo!" }); }
            if (index === chunks.length - 1) { embOk.setFooter({ text: `Total de follows: ${follow.length}` }); }
            if (index === 0) { await i.editReply({ embeds: [embOk] }); }
            else { await i.followUp({ embeds: [embOk], flags: MessageFlags.Ephemeral }); }
        }
    } catch (e: any) {
        error(`Comando: /followX List | Guild: ${i.guild!.id} | Error: ${e.message}`);
        await i.editReply("¡Algo falló al listar los usuarios!");
    }
}
// ======================= removeFollow ======================= //
async function removeFollowModal(i: ChatInputCommandInteraction) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const guild = i.guild
    if (!guild) { await i.editReply({ content: i18next.t("common:Errores.noGuild") }); return; }

    const id = i.options.getString("lista", true)
    const numID = Number(id);

    if (!Number.isInteger(numID) || numID <= 0) {
        await i.editReply({ content: "Parece que el usuario no existe o fue eliminado durante la generación de la lista.", }).catch(() => null);
        return;
    }

    const okErase = await deleteFollowTweet({ gremio: guild.id, id: numID });
    if (okErase) { await i.editReply({ content: "Follow eliminado exitosamente!" }); }
    else { await i.editReply({ content: "Ocurrio un error al eliminar el Follow!" }); }
};

// =============================== Aux =============================== // 
interface fCheck { code?: number, user?: fUser }
interface altChek { code?: number, results?: { author: fUser }[] }
interface fUser { screen_name?: string, url?: string }
async function userCheck(userX: string): Promise<string | undefined> {
    const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const testin = (u: string): string | undefined => {
        const cleanUsr = u.match(/(?:https?:\/\/(?:www\.)?(?:twitter|x)\.com\/|@?)([a-zA-Z0-9_]{1,15})/i);
        return cleanUsr ? cleanUsr[1].trim() : undefined
    }

    try {
        const chekUserX = testin(userX);
        if (!chekUserX) {
            error(`[followX]: Fallo test user: ${chekUserX} | input: ${userX}`);
            return undefined;
        }

        let aFetch: fUser | null = null;
        let attempt = 0;
        while (!aFetch && attempt < 5) {
            const xChek = await fetch(`https://api.fxtwitter.com/2/profile/${chekUserX}?about_account=1`, { method: 'GET' }).catch(() => { return null });
            if (xChek && xChek.ok) {
                const codFe = await xChek.json() as fCheck;
                if (codFe.code === 200 && codFe.user) { aFetch = codFe.user };
            } else {
                await wait(100);
                const newTry = await fetch(`https://api.fxtwitter.com/2/profile/${chekUserX}/statuses?count=1`, { method: 'GET' }).catch(() => null);
                if (newTry && newTry.ok) {
                    const newJson = await newTry.json() as altChek;
                    const dtaSrch = newJson.results?.[0].author ?? null;
                    if (newJson.code === 200 && dtaSrch) { aFetch = dtaSrch };
                };
            };

            attempt++;

            if (!aFetch && attempt < 5) { await wait(250) };
        }

        if (!aFetch) {
            const finalAtt = await fetch(`https://api.fxtwitter.com/2/profile/${chekUserX}/about`).catch(() => null);
            if (finalAtt && finalAtt.ok) {
                const finalJson = await finalAtt.json() as { code: number }
                if (finalJson.code === 200) {
                    aFetch = { screen_name: chekUserX };
                    debug(`[followX]: Usuario encontrado usando about; no se verifico nombre preciso. ${chekUserX} | input: ${userX}`);
                }
            };
        }

        if (aFetch) {
            if (aFetch.screen_name) return aFetch.screen_name;
            else if (aFetch.url) { return testin(aFetch.url) }
        }

        error(`[followX]: Fallo el fetch | input: ${userX} | formated: ${chekUserX} `);
        return undefined;
    } catch (e: any) {
        error(`[followX]: Network/Fetch error: ${e.message}`);
        return undefined;
    }
}

function chekLang(lang: string | null) {
    let tlChk: string | null;
    lang ? tlChk = lang.toLowerCase().trim() : tlChk = null;
    if (tlChk && !['es', 'en', 'pt', 'ja', 'ko'].includes(tlChk)) return null;
    return tlChk
}

/*
function chekDomain(domain: string | null) {
    if (domain) {
        const AAYY = domain?.match(/(?:https?:\/\/)?(?:www\.)?([^\/\?#]+)/)?.[1]
        if (AAYY) return AAYY
        else return null
    } else return null;
}
*/


