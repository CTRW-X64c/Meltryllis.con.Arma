// src/Events-Commands/commands/reddit.ts
import { AutocompleteInteraction, ChannelSelectMenuBuilder, ChatInputCommandInteraction, EmbedBuilder, Guild, GuildTextBasedChannel, LabelBuilder, MessageFlags, ModalBuilder, ModalSubmitInteraction, PermissionFlagsBits, SlashCommandBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, TextInputBuilder, TextInputStyle } from "discord.js";
import { addRedditFeed, getRedditFeeds, removeRedditFeed, RedditFeed } from "../../sys/DB-Engine/follows/Reddit";
import { error, debug } from "../../sys/logging";
import { hasPermission } from "../../sys/zGears/mPermission";
import i18next from "i18next";
import { masterPerm } from "../../sys/zGears/auxiliares";
import { getGuildLimits } from "../../sys/DB-Engine/links/noRules";
import { countItems } from "../../sys/DB-Engine/database";
import { callPost, redditBG } from "../../sys/zGears/_engineMeltApis";
import { outBGprocess } from "../../sys/zGears/newAux";

export async function redditList(auto: AutocompleteInteraction) {
    const guild = auto.guildId;
    if (!guild) { return auto.respond([]).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /reddit Autocompletado: ${e.message}`); }); }

    const focusedValue = auto.options.getFocused().toLowerCase().trim();
    const getList = (await getRedditFeeds(guild)) ?? [];
    const out = getList
        .filter((x) => {
            if (!focusedValue) return true;
            return (x.subreddit_name.toLowerCase().includes(focusedValue) || String(x.id).includes(focusedValue));
        })
        .slice(0, 25)
        .map((x) => ({ name: `ID: ${x.id} | ${x.subreddit_url.includes('/user/') ? 'u/' : 'r/'}${x.subreddit_name}`.slice(0, 75), value: String(x.id), }));

    await auto.respond(out).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /reddit Autocompletado: ${e.message}`); });
};

export async function registerRedditCommand() {
    const reddit = new SlashCommandBuilder()
        .setName("reddit")
        .setDefaultMemberPermissions(PermissionFlagsBits.UseApplicationCommands)
        .setDescription(i18next.t("commands:reddit.slashBuilder.command_reddit"))
        .addSubcommand(s => s.setName("seguir").setDescription(i18next.t("commands:reddit.slashBuilder.descripcion")))
        .addSubcommand(s => s.setName("lista").setDescription(i18next.t("commands:reddit.slashBuilder.lista")))
        .addSubcommand(s => s.setName("dejar").setDescription(i18next.t("commands:reddit.slashBuilder.dejar"))
            .addStringOption(o => o.setName("lista").setDescription("Lista de subredits/users siguiendo").setRequired(true).setAutocomplete(true)))
        .addSubcommand(s => s.setName("test").setDescription(i18next.t("commands:reddit.slashBuilder.test")));
    return [reddit] as SlashCommandBuilder[];
}

const isRunning = new Map<string, boolean>()
export async function handleRedditCommand(interaction: ChatInputCommandInteraction) {
    const guild = interaction.guild;
    if (!guild) { await interaction.reply({ content: i18next.t("common:Errores.noGuild"), flags: MessageFlags.Ephemeral }); return };

    const isAllowed = await hasPermission(interaction, interaction.commandName);
    if (!isAllowed) { await interaction.reply({ content: i18next.t("common:Errores.isAllowed"), flags: MessageFlags.Ephemeral }); return };

    try {
        if (isRunning.get(guild.id)) { await interaction.reply({ content: i18next.t("common:Errores.isRunning", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); return; };
        isRunning.set(guild.id, true)

        const subcommand = interaction.options.getSubcommand();
        switch (subcommand) {
            case "seguir":
                await SeguiRedditModal(interaction).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /reddit seguir: ${e}`) });
                break;
            case "lista":
                await ListaReddit(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /reddit lista: ${e}`) });
                break;
            case "dejar":
                await DejarReddit(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /reddit dejar: ${e}`) });
                break;
            case "test":
                await TestReddit(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /reddit test: ${e}`) });
                break;
        }
    } catch (e) {
        error(`Error ejecutando comando Reddit: ${e}`);
        if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName })); }
        else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}

// =============== SubSeguir =============== //

async function SeguiRedditModal(i: ChatInputCommandInteraction) {
    const chOp = new ChannelSelectMenuBuilder().setCustomId("canal").setPlaceholder("ej:#reddit-post").setRequired(true).setChannelTypes(0, 5, 10, 11, 12);
    const chMod = new LabelBuilder().setLabel('Canal o Hilo para enviar posts!').setChannelSelectMenuComponent(chOp);

    const userOp1 = new TextInputBuilder().setCustomId('url_reddit').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder("ej: /r/all | /user/funalito");
    const userIn = new LabelBuilder().setLabel('subReddit | usuario').setTextInputComponent(userOp1);

    const typeCont = [
        { default: true, emoji: "🗃️", value: 'all', label: "Sin filtro" },
        { default: false, emoji: "📽️", value: 'media_only', label: "Solo contenido multimedia" },
        { default: false, emoji: "📄", value: 'text_only', label: "Solo texto" }
    ]

    const typePost = new StringSelectMenuBuilder().setCustomId("filtro")
        .setMinValues(1).setMaxValues(1).setPlaceholder("Filtro de tipo de contenido").setRequired(true)
        .addOptions(typeCont.map(l => new StringSelectMenuOptionBuilder().setLabel(l.label).setValue(l.value).setEmoji(l.emoji).setDefault(l.default)));
    const msgSend = new LabelBuilder().setLabel('Tipo de contenido a seguir').setStringSelectMenuComponent(typePost);

    const modal = new ModalBuilder().setCustomId(`reddiChk_${i.id}`).setTitle('Reddit - r/reddit | u/reddit').addLabelComponents(chMod, userIn, msgSend);
    await i.showModal(modal);
    // == // == // FINAL MODAL // == // == //
    const submitInt = await i.awaitModalSubmit({
        filter: (submitInt) => submitInt.customId === `reddiChk_${i.id}` && submitInt.user.id === i.user.id,
        time: 120_000, // 2 min
    }).catch((e: any) => {
        debug(`Modal Reddit error ${e.message}`)
        i.followUp({ content: '⏱️ ¡El formulario expiró después de 2 minutos; si fue intencional, ignora esta notificación!', flags: MessageFlags.Ephemeral });
    }) as ModalSubmitInteraction;
    if (!submitInt) return;

    try {
        await submitInt.deferReply({ flags: MessageFlags.Ephemeral });
        const guild = submitInt.guild!
        const rawfilter = submitInt.fields.getStringSelectValues("filtro")
        const urlReddit = submitInt.fields.getTextInputValue("url_reddit");
        const rawChannle = submitInt.fields.getSelectedChannels("canal", true).first();

        const ch = rawChannle ? guild.channels.cache.get(rawChannle.id) : undefined;
        if (!ch || !ch.isTextBased()) {
            await submitInt.editReply({ content: i18next.t("common:Errores.noChannel") });
            return;
        }

        const conty = await countItems(guild.id, "reddit_feeds");
        const limit = await getGuildLimits(guild.id);
        if ((conty >= limit.dexMax)) {
            await submitInt.editReply({ content: i18next.t("common:Errores.servLimit", { a1: conty, a2: limit.dexMax }) });
            return;
        }

        const testPerm = masterPerm(ch, "viewCh|sendMsg|addlink")
        if (!testPerm.ok) { await submitInt.editReply({ content: i18next.t("common:Errores.missing_permissions", { a1: `<#${ch.id}>`, a2: testPerm.msg.join('\n') }) }); return; }


        const resourceInfo = getRedditResourceInfo(urlReddit);
        if (!resourceInfo) {
            await submitInt.editReply({ content: i18next.t("commands:reddit.interacciones.subreddit_error") });
            return;
        }

        const { name: resourceName, displayName, resourceType } = resourceInfo;
        const filterMode = (rawfilter[0] ?? 'all') as 'all' | 'media_only' | 'text_only';

        let jsonUrl: string;
        if (resourceType === 'subreddit') { jsonUrl = `https://www.reddit.com/r/${resourceName}`; }
        else { jsonUrl = `https://www.reddit.com/user/${resourceName}`; }

        const response = await callPost<redditBG>({ set: { link: jsonUrl, size: 1 }, terminal: "reddit_follow" }).catch(() => { error(`[Reddit Checker]: Fallo el recuperar links de API`); return null });
        if (!response || !response.isOk || !response.lastPost || !response.listPost) {
            await submitInt.editReply({ content: i18next.t("commands:reddit.interacciones.add_not_found", { a1: resourceName }) });
            return;
        }

        const existingFeeds = await getRedditFeeds(guild.id);
        if (existingFeeds && existingFeeds.some(feed => feed.subreddit_name.toLowerCase() === resourceName.toLowerCase())) {
            await submitInt.editReply({ content: i18next.t("commands:reddit.interacciones.duplicado", { a1: displayName }) });
            return;
        }

        const nsfwStatus = ch.isThread() ? ch.parent?.nsfw : ch.nsfw;

        await addRedditFeed({
            guild_id: guild.id,
            channel_id: ch.id,
            subreddit_name: resourceName, // Input de url si es tipo User o Subreddit
            subreddit_url: jsonUrl,
            last_post_id: null,
            filter_mode: filterMode, // Parche filtrado
            nsfw_protect: !!nsfwStatus
        });

        const filterToText = {
            all: i18next.t("commands:reddit.slashBuilder.sin_filtro"),
            media_only: i18next.t("commands:reddit.slashBuilder.filtro_multimedia"),
            text_only: i18next.t("commands:reddit.slashBuilder.filtro_texto")
        };
        const filterText = filterToText[filterMode] || i18next.t("commands:reddit.slashBuilder.sin_filtro");

        await submitInt.editReply({
            content: nsfwStatus
                ? i18next.t("commands:reddit.interacciones.seguir_success_nsfw", { a1: displayName, a2: ch, a3: filterText })
                : i18next.t("commands:reddit.interacciones.seguir_success", { a1: displayName, a2: ch, a3: filterText })
        });
        debug(`Se registro nuevo follow: ${displayName}`);

    } catch (e) {
        error(`Error al agreagar nuevo follow Reddit en gremio ${submitInt.guild!.name}: ${e}`);
        await submitInt.reply({ content: i18next.t("commands:reddit.interacciones.seguir_error") }).catch(() => null);
    }
}

// =============== SubList =============== //
async function ListaReddit(interaction: ChatInputCommandInteraction, guild: Guild) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const feeds = await getRedditFeeds(guild.id);

    if (!feeds || feeds.length === 0) {
        await interaction.editReply({ content: i18next.t("commands:reddit.interacciones.lista_vacia") });
        return;
    }

    const feedsPorCanal = new Map<string, RedditFeed[]>();
    const guildName = guild.name;

    for (const feed of feeds) {
        if (!feedsPorCanal.has(feed.channel_id)) {
            feedsPorCanal.set(feed.channel_id, []);
        }
        feedsPorCanal.get(feed.channel_id)!.push(feed);
    }

    const embed = new EmbedBuilder()
        .setTitle(i18next.t("commands:reddit.interacciones.lista_titulo", { a1: feeds.length, a2: guildName }))
        .setColor(0xFF4500);

    for (const [canalId, grupo] of feedsPorCanal) {
        const canalClickeable = `<#${canalId}>`;
        const listaSubreddits = grupo.map(feed => {
            const displayName = feed.subreddit_url.includes('/user/') ? `u/${feed.subreddit_name}` : `r/${feed.subreddit_name}`;
            return `**${displayName}**`;
        })

        /* Mangadex nos enseño que a esto le podria pasar lo mismo */
        const TAMANO_BLOQUE = 40;
        for (let i = 0; i < listaSubreddits.length; i += TAMANO_BLOQUE) {
            const bloque = listaSubreddits.slice(i, i + TAMANO_BLOQUE).join('\n');
            const sufijo = listaSubreddits.length > TAMANO_BLOQUE ? ` (Parte ${Math.floor(i / TAMANO_BLOQUE) + 1})` : '';
            const nombreCampo = `#${canalClickeable} - ${sufijo}`;

            embed.addFields({
                name: i18next.t("commands:reddit.interacciones.lista_name", { a1: nombreCampo, a2: grupo.length }),
                value: bloque || i18next.t("commands:reddit.interacciones.lista_value"),
                inline: false,
            });
        }
    }

    embed.setFooter({ text: i18next.t("commands:reddit.interacciones.lista_footer") });
    await interaction.editReply({ embeds: [embed] });
}

// =============== SubDejar =============== //
async function DejarReddit(i: ChatInputCommandInteraction, guild: Guild) {
    const id = i.options.getString("lista", true)
    const numID = Number(id);

    if (!Number.isInteger(numID) || numID <= 0) {
        await i.editReply({ content: "Parece que el usuario no existe o fue eliminado durante la generación de la lista.", }).catch(() => null);
        return;
    }

    const okErase = await removeRedditFeed({ guild: guild.id, id: numID });
    if (okErase) { await i.editReply({ content: "Follow eliminado exitosamente!" }); }
    else { await i.editReply({ content: "Ocurrio un error al eliminar el Follow!" }); }
}

// =============== SubTest =============== //
async function TestReddit(interaction: ChatInputCommandInteraction, guild: Guild) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const channel = interaction.channel;
    const ch: GuildTextBasedChannel | null = (channel && channel.isSendable() && !channel.isDMBased()) ? channel : null;
    if (!ch) {
        await interaction.editReply({ content: "No estas en un canal valido para enviar los post" }).catch(() => null);
        return;
    }

    const feeds = await getRedditFeeds(guild.id).catch(() => null);
    if (!feeds) {
        await interaction.editReply({ content: i18next.t("commands:reddit.interacciones.test_subreddit_error") }).catch(() => null);
        return;
    }

    await interaction.editReply({ content: i18next.t("commands:reddit.interacciones.test_buscando") }).catch(() => null);

    for (const test of feeds) {
        const jsonData = await callPost<redditBG>({ set: { link: test.subreddit_url, size: 1 }, terminal: "reddit_follow" }).catch(() => null);
        if (!jsonData || !jsonData.isOk || !jsonData.listPost) continue;
        await outBGprocess({ orgLink: jsonData.listPost[0].link, newLink: jsonData.listPost[0].link, sujeto: jsonData.listPost[0].user, ch, service: "reddit.com", guild: guild.id, title: "Reddit Post", nsfw: jsonData.listPost[0].isNsfw }).catch((e: any) => { error(`[Reddit Test]: Error al enviar. ERROR: ${e}`) });
        await new Promise(resolve => setTimeout(resolve, 750));
    }

    await interaction.editReply({ content: i18next.t("commands:reddit.interacciones.test_pass") });
}

// =============== Helpers =============== //
type reddSouceApi = 'user' | 'subreddit';
function getRedditResourceInfo(input: string): { name: string; displayName: string; endpoint: string; resourceType: reddSouceApi; } | null {
    const getNameReddit = (url: string) => {
        try {
            const urlObject = new URL(url);
            const subredditMatch = urlObject.pathname.match(/\/r\/([a-zA-Z0-9_-]+)/);
            const userMatch = urlObject.pathname.match(/\/user\/([a-zA-Z0-9_-]+)/);

            if (subredditMatch) return subredditMatch[1];
            if (userMatch) return userMatch[1];
        } catch (e) { /*regresado, aun que parece inutil esto sirve para algo*/ }

        const urlMatch = url.match(/(?:reddit\.com\/(?:r|user)\/|^(?:r|u)\/)([a-zA-Z0-9_-]+)/);
        if (urlMatch) return urlMatch[1];

        const rSlashMatch = url.match(/^(?:r|u)\/([a-zA-Z0-9_-]+)$/);
        if (rSlashMatch) return rSlashMatch[1];

        const simpleMatch = url.match(/^[a-zA-Z0-9_-]+$/);
        if (simpleMatch) return simpleMatch[0];

        return null;
    }

    const name = getNameReddit(input);
    if (!name) return null;

    let displayName: string;
    let endpoint: string;
    let resourceType: reddSouceApi;

    if (input.includes('/user/') || input.startsWith('u/')) {
        displayName = `u/${name}`;
        endpoint = `/user/${name}`; // Para la API autenticada
        resourceType = `user`;
    } else {
        displayName = `r/${name}`;
        endpoint = `/r/${name}`; // Para la API autenticada
        resourceType = `subreddit`;
    }

    return { name, displayName, endpoint, resourceType };
}
