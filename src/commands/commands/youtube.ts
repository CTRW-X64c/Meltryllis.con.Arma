// src/Events-Commands/commands/youtube.ts
import { AutocompleteInteraction, ChatInputCommandInteraction, Guild, GuildTextBasedChannel, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, } from "discord.js";
import { addYouTubeFeed, getYouTubeFeeds, removeYouTubeFeed, YouTubeFeed } from "../../sys/DB-Engine/follows/Youtube";
import { YT4API } from "../../bgProcess/follows/youtubeCheck";
import { error, debug } from "../../sys/logging";
import { hasPermission } from "../../sys/zGears/mPermission";
import i18next from "i18next"
import { masterPerm } from "../../sys/zGears/auxiliares";
import { getGuildLimits } from "../../sys/DB-Engine/links/noRules";
import { countItems } from "../../sys/DB-Engine/database";
import { callPost } from "../../sys/zGears/_engineMeltApis";

export async function youtubeList(auto: AutocompleteInteraction) {
  const guild = auto.guildId;
  if (!guild) { return auto.respond([]).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /youtube Autocompletado: ${e.message}`); }); }

  const focusedValue = auto.options.getFocused().toLowerCase().trim();
  const getList = (await getYouTubeFeeds(guild)) ?? [];
  const out = getList
    .filter((x) => {
      if (!focusedValue) return true;
      return (x.youtube_channel_name.toLowerCase().includes(focusedValue) || String(x.id).includes(focusedValue));
    })
    .slice(0, 25)
    .map((x) => ({ name: `ID: ${x.id} | @${x.youtube_channel_name}`.slice(0, 75), value: String(x.id), }));

  await auto.respond(out).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /youtube Autocompletado: ${e.message}`); });
};


export async function registerYouTubeCommand() {
  const youtube = new SlashCommandBuilder()
    .setName("youtube")
    .setDefaultMemberPermissions(PermissionFlagsBits.UseApplicationCommands)
    .setDescription(i18next.t("commands:youtube.slashBuilder.youtube"))
    .addSubcommand(s => s.setName("seguir").setDescription(i18next.t("commands:youtube.slashBuilder.descripcion"))
      .addStringOption(o => o.setName("rss_url").setDescription(i18next.t("commands:youtube.slashBuilder.seguir")).setRequired(true))
      .addChannelOption(o => o.setName("canal").addChannelTypes(0, 5, 10, 11, 12).setDescription(i18next.t("commands:youtube.slashBuilder.canal")).setRequired(true))
    )
    .addSubcommand(s => s.setName("lista").setDescription(i18next.t("commands:youtube.slashBuilder.lista")))
    .addSubcommand(s => s.setName("dejar").setDescription(i18next.t("commands:youtube.slashBuilder.dejar"))
      .addStringOption(o => o.setName("lista").setDescription("Listado de canales").setAutocomplete(true).setRequired(true))
    )
    .addSubcommand(s => s.setName("test").setDescription(i18next.t("commands:youtube.slashBuilder.test"))
      .addStringOption(o => o.setName("id_canal").setDescription("Lista de canales siguiendo!").setAutocomplete(true).setRequired(true))
    );
  return [youtube] as SlashCommandBuilder[];
}

const isRunning = new Map<string, boolean>()
export async function handleYouTubeCommand(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const guild = interaction.guild;
  if (!guild) { await interaction.editReply(i18next.t("common:Errores.noGuild")); return; }

  const isAllowed = await hasPermission(interaction, interaction.commandName);
  if (!isAllowed) { await interaction.editReply({ content: i18next.t("common:Errores.isAllowed") }); return; }

  try {
    if (isRunning.get(guild.id)) { await interaction.editReply({ content: i18next.t("common:Errores.isRunning", { a1: interaction.commandName }) }); return; };
    isRunning.set(guild.id, true)

    const subcommand = interaction.options.getSubcommand();
    switch (subcommand) {
      case "seguir":
        await seguirCanal(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /youtube seguir: ${e}`) });
        break;
      case "lista":
        await listaCanales(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /youtube lista: ${e}`) });
        break;
      case "dejar":
        await dejarCanal(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /youtube dejar: ${e}`) });
        break;
      case "test":
        await testCanal(interaction, guild).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /youtube test: ${e}`) });
        break;
    }
  } catch (err) {
    error(`Error ejecutando comando YouTube: ${err}`);
    if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName })); }
    else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName }) }); }
  } finally { isRunning.delete(guild.id) }
}

// =============== SubSeguir =============== //
async function seguirCanal(interaction: ChatInputCommandInteraction, guild: Guild) {
  const rssUrl = interaction.options.getString("rss_url", true);
  const chIn = interaction.options.getChannel("canal", true);
  const chVrf = guild.channels.cache.get(chIn.id) ?? await guild.channels.fetch(chIn.id).catch(() => null);

  const ch: GuildTextBasedChannel | null = (chVrf && chVrf.isSendable() && !chVrf.isDMBased()) ? chVrf : null;
  if (!ch) {
    await interaction.editReply({ content: i18next.t("common:Errores.noChannel") });
    return;
  }

  const conty = await countItems(guild.id, "youtube_feeds");
  const limit = await getGuildLimits(guild.id);
  if ((conty >= limit.dexMax)) {
    await interaction.editReply({ content: i18next.t("common:Errores.servLimit", { a1: conty, a2: limit.dexMax }) });
    return;
  }

  const testPerm = masterPerm(ch, "viewCh|sendMsg|addlink")
  if (!testPerm.ok) { await interaction.editReply({ content: i18next.t("common:Errores.missing_permissions", { a1: `<#${ch.id}>`, a2: testPerm.msg.join('\n') }) }); return; }

  if (!rssUrl.includes("youtube.com/feeds/videos.xml") || !rssUrl.includes("channel_id=")) {
    await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.rss_error") });
    return;
  }

  try {
    const extractRRS = (rssUrl: string): string | null => {
      const match = rssUrl.match(/channel_id=([^&]+)/);
      return match ? match[1] : null;
    }

    const youtubeID = extractRRS(rssUrl);
    if (!youtubeID) { await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.rssID_error") }); return; }

    const follows = await getYouTubeFeeds(guild.id);
    const alreadyFollowing = follows?.find(feed => feed.youtube_channel_id === youtubeID);
    if (alreadyFollowing) { await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.ya_sigueindo", { a1: alreadyFollowing.youtube_channel_name }) }); return; }

    await interaction.editReply({ content: "🔍 **Verificando el canal de YouTube...**", });

    const rssFeed = await callPost<YT4API>({ set: { link: rssUrl }, terminal: "youtube" }).catch(() => null)
    if (!rssFeed) { await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.canal_test_novideos") }); return; }

    await addYouTubeFeed({
      guild_id: guild.id,
      channel_id: ch.id,
      youtube_channel_id: youtubeID,
      youtube_channel_name: rssFeed.nameChannel,
      rss_url: rssUrl,
      last_video_id: null
    });

    await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.seguir_success", { a1: rssFeed.nameChannel, a2: ch.toString() }), });
    debug(`Nuevo canal de YouTube seguido: ${rssFeed.nameChannel} (${youtubeID}) en servidor ${guild.id}`, "YouTubeCommand");

  } catch (err) {
    error(`Error siguiendo canal: ${err}`, "YouTubeCommand");
    await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.error") });
  }
}

// =============== SubLista =============== //
async function listaCanales(interaction: ChatInputCommandInteraction, guild: Guild) {
  const feeds = await getYouTubeFeeds(guild.id);
  if (!feeds || feeds.length === 0) { await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.lista_vacia") }); return; }

  const feedsPorCanal = new Map<string, { canal: any, feeds: YouTubeFeed[] }>();

  for (const feed of feeds) {
    const clave = feed.channel_id;
    if (!feedsPorCanal.has(clave)) {
      const channel = guild.channels.cache.get(clave);
      feedsPorCanal.set(clave, { canal: channel, feeds: [] });
    }
    feedsPorCanal.get(clave)!.feeds.push(feed);
  }

  const { EmbedBuilder } = await import("discord.js");
  const embed = new EmbedBuilder()
    .setTitle(i18next.t("commands:youtube.interacciones.YT_embed_titulo"))
    .setDescription(i18next.t("commands:youtube.interacciones.YT_embed_descripcion", { a1: feeds.length, a2: feedsPorCanal.size, a3: feedsPorCanal.size > 1 ? 'es' : '' }))
    .setColor(0x5865F2);

  for (const [canalId, grupo] of feedsPorCanal) {
    const urlchannel = `https://discord.com/channels/${guild.id}/${canalId}`;
    const listaCanales = grupo.feeds.map(feed => {
      return i18next.t("commands:youtube.interacciones.YT_embed_list_entry", { a1: feed.youtube_channel_name, a2: feed.channel_id })
    });

    /* Mangadex nos enseño que a esto le podria pasar lo mismo */
    const TAMANO_BLOQUE = 30;
    for (let i = 0; i < listaCanales.length; i += TAMANO_BLOQUE) {
      const bloque = listaCanales.slice(i, i + TAMANO_BLOQUE).join('\n');
      const sufijo = listaCanales.length > TAMANO_BLOQUE ? ` (Parte ${Math.floor(i / TAMANO_BLOQUE) + 1})` : '';
      const nombreCampo = `#${urlchannel} - ${sufijo}`;

      embed.addFields({ name: nombreCampo, value: bloque || i18next.t("commands:youtube.interacciones.YT_embed_list_value"), inline: false });
    }

    embed.setFooter({ text: i18next.t("commands:youtube.interacciones.YT_embed_footer") });

    await interaction.editReply({ embeds: [embed], });
  }
}

// =============== SubDejar =============== //
async function dejarCanal(i: ChatInputCommandInteraction, guild: Guild) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const id = i.options.getString("lista", true)
  const numID = Number(id);

  if (!Number.isInteger(numID) || numID <= 0) {
    await i.editReply({ content: "Parece que el usuario no existe o fue eliminado durante la generación de la lista.", }).catch(() => null);
    return;
  }

  const okErase = await removeYouTubeFeed({ guild: guild.id, id: numID });
  if (okErase) { await i.editReply({ content: "Follow eliminado exitosamente!" }); }
  else { await i.editReply({ content: "Ocurrio un error al eliminar el Follow!" }); }
};

// =============== SubTest =============== //
async function testCanal(interaction: ChatInputCommandInteraction, guild: Guild) {
  const youtubeChannelId = interaction.options.getString("id_canal", true);

  try {
    const feeds = await getYouTubeFeeds(guild.id);
    const feed = feeds?.find(f => f.channel_id === youtubeChannelId);
    if (!feed) { await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.canal_test_error") }); return; }

    await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.canal_test_buscando") });

    const rssFeed = await callPost<YT4API>({ set: { link: feed.rss_url, last: feed.last_video_id }, terminal: "youtube" }).catch(() => null)
    if (!rssFeed) { await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.canal_test_novideos") }); return; }

    const channel = guild.channels.cache.get(feed.channel_id);
    if (!channel || !channel.isTextBased()) { await interaction.editReply({ content: i18next.t("common:Errores.noChannel") }); return; }

    await channel.send({ content: i18next.t("commands:youtube.interacciones.canal_pruebaUltimoVideo", { a1: feed.youtube_channel_name, a2: rssFeed.videosList[0].titulo, a3: rssFeed.videosList[0].isURL }), });

    const canalClickeable = `<#${feed.channel_id}>`;
    await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.canal_test_pass", { a1: feed.youtube_channel_name, a2: canalClickeable }), });

    debug(`Prueba ejecutada para canal: ${feed.youtube_channel_name} en servidor ${guild.id}`, "YouTubeCommand");
  } catch (err) {
    error(`Error en prueba de canal: ${err}`, "YouTubeCommand");
    await interaction.editReply({ content: i18next.t("commands:youtube.interacciones.error") });
  }
}
