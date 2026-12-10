import { ChatInputCommandInteraction, EmbedBuilder, Guild, GuildTextBasedChannel, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import i18next from "i18next";
import { hasPermission } from "../../sys/zGears/mPermission";
import { error } from "../../sys/logging";
import emjs from '../../../adds/otros/emojis.json'
import { getGuildReplacementConfig } from "../../sys/DB-Engine/links/Embed";
import { countItems, FeedTables } from "../../sys/DB-Engine/database";
import { getConfigMap } from "../../sys/DB-Engine/links/ReplyBots";
import { getRoleAssignments } from "../../sys/DB-Engine/links/Rolemoji";
import { rMetaList } from "../../sys/embedding/embedingConfig";
import { getGuildLimits } from "../../sys/DB-Engine/links/noRules";

export async function registerSrvStatsCommand(): Promise<SlashCommandBuilder[]> {
    const myStsts = new SlashCommandBuilder()
        .setName("srv_stats")
        .setDescription("Muestra las estadisticas del server!!")
        .setDefaultMemberPermissions(PermissionFlagsBits.UseApplicationCommands)
    return [myStsts] as SlashCommandBuilder[];
}


const isRunning = new Map<string, boolean>()
export async function handleSrvStatsCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    const { guild, channel, commandName } = interaction;

    const isAllowed = await hasPermission(interaction, commandName);
    if (!isAllowed) { await interaction.reply({ content: i18next.t("common:Errores.isAllowed") }); return; };

    if (!guild) { await interaction.reply(i18next.t("common:Errores.noGuild")); return };

    const ch: GuildTextBasedChannel | null = (channel && !channel.isDMBased() && channel.isSendable()) ? channel : null;
    if (!ch) { await interaction.reply("No tengo permisos para responer en el canal!") };

    try {
        if (isRunning.get(guild.id)) { await interaction.reply({ content: i18next.t("common:Errores.isRunning", { a1: commandName }) }); return; };
        isRunning.set(guild.id, true)

        await getStats(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /myStats: ${e}`) })

    } catch (e) {
        error(`Fallo al procesar el coamndo /srv_stats || Guidl: ${guild.id} Error: ${e}`);
        if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: commandName })); }
        else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}


async function getStats(interaction: ChatInputCommandInteraction, guild: Guild) {
    await interaction.deferReply()
    const { memberCount, createdAt, id, name, afkChannel, ownerId, nsfwLevel, roles, description, emojis, premiumTier, premiumSubscriptionCount, channels, verified } = guild

    try {
        const nsfwLvl: Record<number, string> = { 0: "Predeterminado", 1: "Tiene contenido para adultos", 2: "Libre de contenido para adultos", 3: "Requiere verificación de edad!" };
        const premLvl: Record<number, string> = { 0: "Ninguno", 1: "Tier 1", 2: "Tier 2", 3: "Tier 3" };
        const emojisAvi = emojis.cache.filter(x => x.available);

        const txtDesc = () => {
            const txtL = [
                `## 📊 Server stats!`,
                "",
                `**Nombre:** ${name}`,
                `**ID del Servidor:** \`${id}\``,
                `**Dueño:** <@${ownerId}>`,
                `**Premium:** ${premLvl[premiumTier]} ${premiumSubscriptionCount ? `|| **Mejoras:** ${premiumSubscriptionCount}` : ""}`,
                `**Creado:** <t:${Math.floor(createdAt.getTime() / 1000)}:R>`,
                `**Verificado:** ${verified ? emjs.cmn.ok : emjs.cmn.fail}`,
                "",
                `** Descripción:** ${description || 'Sin descripción'} `,
                `** Canal AFK:** ${afkChannel || 'Sin asignar'} `,
                `** Filtro NSFW:** ${nsfwLvl[nsfwLevel] || 'Desconocido'} `,
                "",
                `** Miembros:** ${memberCount} `,
                `** Canales:** ${channels.cache.size} `,
                `** Roles:** ${roles.cache.size} `,
                "",
                `** EMOJIS(${emojisAvi.size}):** ${emojisAvi.size > 0 ? emojisAvi.map(e => e.toString()).join(" ") : 'Sin Emojis'} `,
                "",
                `## MIS CONFIGURACIONES!`
            ];
            return txtL.join("\n");
        };

        const bdStats = await getBDstats(guild.id)
        const fieldSrv = [
            { name: "> Follow en redes sociales", value: bdStats.follow },
            { name: "> Configuraciones de /embed", value: bdStats.emb },
            { name: "> Configuraciones de canles /work", value: bdStats.worher },
            { name: "> Configuraciones de /rolemoji", value: bdStats.rEmj }
        ]

        const dtaFoot = { text: `${interaction.user.tag} para mas info usa /help `, iconURL: interaction.user.displayAvatarURL() };
        const emb = new EmbedBuilder().setDescription(txtDesc()).setTimestamp().setFooter(dtaFoot).setColor(0x5865F2).addFields(fieldSrv);

        if (guild.iconURL()) emb.setThumbnail(guild.iconURL());
        if (guild.bannerURL()) emb.setImage(guild.bannerURL());

        await interaction.editReply({ embeds: [emb] })
    } catch (e: any) {
        error(`Fallo al obtener stats del server | Guild: ${guild.id} | Error: ${e.message} `);
    }
}


// ============== Aux ============== //
async function getBDstats(guild: string): Promise<{ follow: string, emb: string, worher: string, rEmj: string }> {
    const follows = async () => { // X, Reddit, Youtube, Pixiv...
        type sFollow = Exclude<FeedTables, "cronpost_config">;
        const dtaLim = await getGuildLimits(guild);
        const AT: Record<sFollow, { name: string, size: number }> = {
            "mangadex_feeds": { name: "Mangadex", size: dtaLim.dexMax }, "reddit_feeds": { name: "Reddit", size: dtaLim.redMax }, "youtube_feeds": { name: "Youtube", size: dtaLim.ytMax },
            "followTweetX": { name: "Twitter", size: dtaLim.tweetMax }, "pixivdata": { name: "Pixiv", size: dtaLim.pixiMax }, "blueskya": { name: "Bluesky", size: dtaLim.bskyMax },
        };

        const social = Object.keys(AT) as sFollow[];
        const linesSC: string[] = [];
        for (const sc of social) {
            const count = await countItems(guild, sc);
            linesSC.push(`**${AT[sc].name}:** ${count ?? 0}**/**${AT[sc].size} Suscripciones`);
        };

        return linesSC.join("\n");
    }

    const embed = async () => { // embed
        const dtaRmp = await getGuildReplacementConfig(guild);
        if (!dtaRmp || dtaRmp.size === 0) return "No hay configuraciones establecidas!";

        const linesEmb: string[] = [];
        const keyList = rMetaList.map((lcl) => lcl.dbKey);
        let countEmb = 0;
        for (const [key, dta] of dtaRmp) {
            countEmb++;
            const isApi = !keyList.includes(key);
            linesEmb.push(`${isApi ? "API: " : "**Remplazer:** "} ${key} | **Enable:** ${dta.enabled ? emjs.cmn.ok : emjs.cmn.fail} ${isApi ? "" : ` | **Custom:** ${dta.custom_url ? dta.custom_url : emjs.cmn.fail}`}`);
            if (countEmb >= 8) break;
        };
        if (countEmb > 8) linesEmb.push(`mostrando ${countEmb}/${dtaRmp.size} usa \`/test\` para mas info`)

        return linesEmb.join("\n");
    }

    const workH = async () => { // workhere
        const dtaWork = await getConfigMap();
        const guildDta = dtaWork.get(guild)
        if (!guildDta || guildDta.size === 0) return "Sin configuraciones"

        const linesWH: string[] = []
        let countWH = 0;
        for (const [ch, dta] of guildDta) {
            countWH++;
            linesWH.push(`**Canal:** <#${ch}> | **Reply:** ${dta.replyBots ? emjs.cmn.ok : emjs.cmn.fail} | **Work:** ${dta.enabled ? emjs.cmn.ok : emjs.cmn.fail}`);
            if (countWH >= 8) break;
        }
        if (countWH >= 8) linesWH.push(`mostrando ${countWH}/${guildDta.size} usa \`/test\` para mas info`)

        return linesWH.join("\n")
    }

    const roleMoji = async () => { //rolemoji
        const dtaEmj = await getRoleAssignments(guild);
        if (!dtaEmj || dtaEmj.size === 0) return "No existen configuraciones";

        const linesEmj: string[] = [];
        let countEmj = 0
        for (const dta of dtaEmj.values()) {
            countEmj++
            linesEmj.push(`ID: ${dta.id} | Emoji: ${dta.emoji} | Rol: <@&${dta.roleId}>`);
            if (countEmj >= 8) break;
        };
        if (countEmj >= 8) linesEmj.push(`mostrando ${countEmj}/${dtaEmj.size} usa \`/rolemoji list\` para mas info`)

        return linesEmj.join("\n");
    }
    const [follow, emb, worher, rEmj] = await Promise.all([follows(), embed(), workH(), roleMoji()]);
    return { follow, emb, worher, rEmj }
}

