// src/Events-Commands/commands/help.ts
import { ChatInputCommandInteraction, SlashCommandBuilder, EmbedBuilder, MessageFlags, AutocompleteInteraction, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import i18next from "i18next";
import { error } from "../../sys/logging";
import { Report } from "../commandModales/reportHelp";
import { hasPermission } from "../../sys/zGears/mPermission";
import lavalinkManager from "../../bgProcess/lavalinkConnect";
import { testPermisos, topRol } from "../../sys/zGears/auxiliares";
import { fonts } from "../../bgProcess/welcomeEvents";

// ============================================= Autocomplete ============================================= //

export async function helpAutocomplete(interaction: AutocompleteInteraction) {
  const helpList = [
    { name: "info", value: "00" },
    { name: "REPORTAR PROBLEMA!! (solo admin)", value: "0X" },
    ...(lavalinkManager ? [{ name: "Musica: /play /stop /skip /queue", value: "05" }] : []),
    { name: "/buttonLink", value: "14" },
    { name: "/buttonRole", value: "15" },
    { name: "/cleanup", value: "01" },
    { name: "/cronpost", value: "16" },
    { name: "/embed", value: "02" },
    { name: "/follow_twitter", value: "20" },
    { name: "/jointovoice", value: "03" },
    { name: "/kancolle", value: "19" },
    { name: "/mangadex", value: "04" },
    { name: "/noeveryone", value: "18" },
    { name: "/permisos", value: "06" },
    { name: "/permisos-server", value: "17" },
    { name: "/post", value: "07" },
    { name: "/reddit", value: "08" },
    { name: "/rolemoji", value: "09" },
    { name: "/test", value: "10" },
    { name: "/welcome", value: "11" },
    { name: "/work", value: "12" },
    { name: "/youtube", value: "13" },

  ];

  const focusedValue = interaction.options.getFocused();
  const filtered = helpList.filter(list => list.name.toLowerCase().includes(focusedValue.toLowerCase()));
  await interaction.respond(
    filtered.slice(0, 25).map(list => ({ name: list.name, value: list.value }))
  );
}

// ============================================= Fonts ============================================= //

const listadoFonts = () => fonts.map(f => f.name).join("\n > ");

// ============================================= Register ============================================= //

export async function registerHelpCommand(): Promise<SlashCommandBuilder[]> {
  const holaCommand = new SlashCommandBuilder()
    .setName("help")
    .setDescription(i18next.t("help:comBuild.command_hola_description"))
    .addStringOption((op) =>
      op
        .setName("command")
        .setDescription(i18next.t("help:comBuild.command_hola_idioma_description"))
        .setRequired(false)
        .setAutocomplete(true)
    );

  return [holaCommand] as SlashCommandBuilder[];
}

// ============================================= embedMaker ============================================= //

interface hData { command: string; title: string; description?: string; color?: number; imageUrl?: string; fields?: hField[]; footer?: string; srvPerm?: string; chPerm?: string; roles?: hRole; URLs?: hLinks; }
interface hField { name: string; value: string; inline?: boolean }
interface hRole { data: string, id?: string }
interface hLinks { data0: { link: string, text: string }; data1?: { link: string, text: string }; data2?: { link: string, text: string }; data3?: { link: string, text: string }; data4?: { link: string, text: string } };
async function embedMaker(interaction: ChatInputCommandInteraction, data: hData): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const rngColor = (): string => { const color = Math.floor(Math.random() * 0xFFFFFF).toString(16).toUpperCase(); return `0x${color.padStart(6, '0')}` };
  const { command, title, description, color, imageUrl, fields = [], footer, srvPerm, chPerm, roles, URLs } = data;
  const Meltryllis = interaction.guild?.members.me;
  const embColor = color ? color : parseInt(rngColor(), 16);
  const component: ActionRowBuilder<ButtonBuilder>[] = [];
  let finText = i18next.t("help:embMaker.no_need_permission");
  if (command !== "info") {
    const canRun = await hasPermission(interaction, command);
    finText = canRun ? i18next.t("help:embMaker.can_run_yes") : i18next.t("help:embMaker.can_run_no");
  };
  if (description) { finText += '\n\n' + description };
  if (Meltryllis) {
    if (srvPerm) {
      const gPerm = Meltryllis.permissions; const tPerm = testPermisos(gPerm, srvPerm);
      if (tPerm.length > 0) {
        for (let i = 0; i < tPerm.length; i++) {
          const N = i === 0 ? i18next.t("help:embMaker.hasGlobalPermission") : `(Parte ${i + 1})`; let V = tPerm[i];
          if (i === tPerm.length - 1) { V += "\n" + i18next.t("help:embMaker.hasGlobalNota"); }
          fields.push({ name: N, value: V, inline: false });
        }
      }
    }
    if (chPerm) {
      const channel = interaction.channel;
      if (channel && 'permissionsFor' in channel) {
        const cPerm = channel.permissionsFor(Meltryllis); const tPerm = testPermisos(cPerm, chPerm);
        if (tPerm.length > 0) {
          for (let i = 0; i < tPerm.length; i++) {
            const fieldName = i === 0 ? i18next.t("help:embMaker.hasPermission", { a1: `<#${channel.id}>` }) : `(Parte ${i + 1})`;
            fields.push({ name: fieldName, value: tPerm[i], inline: false });
          }
        }
      }
    }
    if (roles) {
      const rParts = await topRol(interaction.guild!, Meltryllis, roles.id);
      if (rParts.length === 1) { fields.push({ name: `${roles.data}:`, value: rParts[0], inline: false }) }
      else { for (let i = 0; i < rParts.length; i++) { fields.push({ name: `${i === 0 ? `${roles.data}:` : `(Parte ${i + 1})`}`, value: rParts[i], inline: false }) } }
    }
  }

  if (URLs) {
    const { data0, data1, data2, data3, data4 } = URLs;
    const buttons = new ActionRowBuilder<ButtonBuilder>()
    buttons.addComponents(new ButtonBuilder().setLabel(data0.text).setStyle(ButtonStyle.Link).setURL(data0.link).setEmoji("🔗"));
    if (data1) buttons.addComponents(new ButtonBuilder().setLabel(data1.text).setStyle(ButtonStyle.Link).setURL(data1.link).setEmoji("🔗"));
    if (data2) buttons.addComponents(new ButtonBuilder().setLabel(data2.text).setStyle(ButtonStyle.Link).setURL(data2.link).setEmoji("🔗"));
    if (data3) buttons.addComponents(new ButtonBuilder().setLabel(data3.text).setStyle(ButtonStyle.Link).setURL(data3.link).setEmoji("🔗"));
    if (data4) buttons.addComponents(new ButtonBuilder().setLabel(data4.text).setStyle(ButtonStyle.Link).setURL(data4.link).setEmoji("🔗"));
    component.push(buttons);
  }

  const embed = new EmbedBuilder().setColor(embColor).setTitle(title).setTimestamp().setDescription(finText)
  if (fields.length > 0) { embed.addFields(fields); }
  if (footer) { embed.setFooter({ text: footer }); }
  if (imageUrl) { embed.setImage(imageUrl); }
  await interaction.editReply({ embeds: [embed], components: component });
}

// ============================================= Handler principal ============================================= //
const isRunning = new Map<string, boolean>()
export async function handleHelpCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) { await interaction.reply({ content: i18next.t("common:Errores.noGuild"), flags: MessageFlags.Ephemeral }); return }

  try {
    if (isRunning.get(guild.id)) { await interaction.editReply({ content: i18next.t("common:Errores.isRunning", { a1: interaction.commandName }) }); return; };
    isRunning.set(guild.id, true)

    const opHelp = interaction.options.getString("command") || "00";
    switch (opHelp) {
      case "0X": await Report(interaction).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 0X: ${e}`) }); break;
      /* ======================== info ======================== */
      case "00": await embedMaker(interaction, {
        command: "info",
        title: i18next.t("help:info.embed_title"),
        description: i18next.t("help:info.embed_description"),
        fields: [
          /*{ name: i18next.t("help:info.field_invite_name"), value: i18next.t("help:info.field_invite_value"), inline: true },
          { name: i18next.t("help:info.field_terms_name"), value: i18next.t("help:info.field_terms_value"), inline: true },*/
          { name: i18next.t("help:info.field_issue_name"), value: i18next.t("help:info.field_issue_value"), inline: false },
        ],
        imageUrl: "https://raw.githubusercontent.com/CTRW-X64c/Meltryllis.con.Arma/refs/heads/RemodelCommands/Pict/embedd.gif",
        footer: i18next.t("help:info.footer_text"),
        srvPerm: "todos",
        roles: { data: i18next.t("help:info.roles") },
        URLs: {
          data0: { link: "https://discord.com/oauth2/authorize?client_id=847989699083632671&permissions=1512150789200&scope=bot", text: i18next.t("help:info.field_invite_name") },
          data1: { link: "https://github.com/CTRW-X64c/Meltryllis.con.Arma/blob/main/Terminos%20de%20servicio%20de%20Meltryllis%20con%20Arma!.md", text: i18next.t("help:info.field_terms_name") },
          data2: { link: "https://github.com/CTRW-X64c/Meltryllis.con.Arma/blob/main/Terminos%20de%20Privacidad%20de%20Meltryllis%20con%20Arma!.md", text: i18next.t("help:info.field_privacy_name") }
        }
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 00: ${e}`) }); break;
      /* ======================== CleanUp ======================== */
      case "01": await embedMaker(interaction, {
        command: "cleanup",
        title: i18next.t("help:clean.title"),
        description: i18next.t("help:clean.description"),
        color: 0x0099ff,
        fields: [
          { name: i18next.t("help:clean.name_1"), value: i18next.t("help:clean.value_1") },
        ],
        footer: i18next.t("help:clean.footer"),
        chPerm: "viewCh|msgManager|sendMsg|addlink",
        //imageUrl: "https://raw.githubusercontent.com/CTRW-X64c/Meltryllis.con.Arma/refs/heads/main/Pict/clean.png",
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 01: ${e}`) }); break;
      /* ======================== embed ======================== */
      case "02": await embedMaker(interaction, {
        command: "embed",
        title: i18next.t("help:embed.title"),
        description: i18next.t("help:embed.description"),
        fields: [
          { name: i18next.t("help:embed.name_1"), value: i18next.t("help:embed.value_1") },
          { name: i18next.t("help:embed.name_2"), value: i18next.t("help:embed.value_2") },
        ],
        footer: i18next.t("help:embed.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 02: ${e}`) }); break;
      /* ======================== jointovoice ======================== */
      case "03": await embedMaker(interaction, {
        command: "jointovoice",
        title: i18next.t("help:jointovoice.title"),
        fields: [
          { name: i18next.t("help:jointovoice.name_1"), value: i18next.t("help:jointovoice.value_1") },
          { name: i18next.t("help:jointovoice.name_2"), value: i18next.t("help:jointovoice.value_2") },
        ],
        chPerm: "chManager",
        footer: i18next.t("help:jointovoice.footer"),
        srvPerm: "voiceConnect|voiceMove",
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 03: ${e}`) }); break;
      /* ======================== mangadex ======================== */
      case "04": await embedMaker(interaction, {
        command: "mangadex",
        title: i18next.t("help:mangadex.HelpEmb_titulo"),
        description: i18next.t("help:mangadex.HelpEmb_descripcion"),
        color: 0xFF6740,
        fields: [
          { name: i18next.t("help:mangadex.HelpEmb_Field_Name_1"), value: i18next.t("help:mangadex.HelpEmb_Field_Value_1") },
          { name: i18next.t("help:mangadex.HelpEmb_Field_Name_2"), value: i18next.t("help:mangadex.HelpEmb_Field_Value_2") },
        ],
        footer: i18next.t("help:mangadex.HelpEmb_footer"),
        URLs: {
          data0: { link: "https://mangadex.org/", text: "MangaDex" },
          data1: { link: "https://mdrss.tijlvdb.me/", text: "MDRSS" }
        }
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 04: ${e}`) }); break;
      /* ======================== Musica ======================== */
      case "05":
        if (!lavalinkManager) { await interaction.editReply({ content: i18next.t("help:musica.lavalink_off") }); break }
        await embedMaker(interaction, {
          command: "play /stop /skip /queue",
          title: i18next.t("help:musica.title"),
          description: i18next.t("help:musica.description"),
          fields: [
            { name: i18next.t("help:musica.name_5"), value: i18next.t("help:musica.value_5"), inline: false }
          ],
          footer: i18next.t("help:musica.footer"),
          srvPerm: "voiceMove|voiceConnect",
          chPerm: "viewCh"
        }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 05: ${e}`) }); break;
      /* ======================== Permisos ======================== */
      case "06": await embedMaker(interaction, {
        command: "permisos",
        title: i18next.t("help:permisos.help_title"),
        description: i18next.t("help:permisos.help_desc"),
        fields: [
          { name: i18next.t("help:permisos.help_add_title"), value: i18next.t("help:permisos.help_add_desc"), inline: false },
          { name: i18next.t("help:permisos.help_list_title"), value: i18next.t("help:permisos.help_list_desc"), inline: false },
          { name: i18next.t("help:permisos.help_remove_title"), value: i18next.t("help:permisos.help_remove_desc"), inline: false },
          { name: i18next.t("help:permisos.help_clear_title"), value: i18next.t("help:permisos.help_clear_desc"), inline: false }
        ],
        footer: i18next.t("help:permisos.footer_text_help")
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 06: ${e}`) }); break;
      /* ======================== post ======================== */
      case "07": await embedMaker(interaction, {
        command: "post",
        title: i18next.t("help:post.title"),
        description: i18next.t("help:post.description"),
        fields: [
          { name: i18next.t("help:post.name_1"), value: i18next.t("help:post.value_1") },
          { name: i18next.t("help:post.name_2"), value: i18next.t("help:post.value_2") },
          { name: i18next.t("help:post.name_3"), value: i18next.t("help:post.value_3") },
        ],
        footer: i18next.t("help:post.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 07: ${e}`) }); break;
      /* ======================== reddit ======================== */
      case "08": await embedMaker(interaction, {
        command: "reddit",
        title: i18next.t("help:reddit.HelpEmb_titulo"),
        description: i18next.t("help:reddit.HelpEmb_descripcion"),
        color: 0xFF4500,
        fields: [
          { name: i18next.t("help:reddit.HelpEmb_Field_Name_1"), value: i18next.t("help:reddit.HelpEmb_Field_Value_1") },
          { name: i18next.t("help:reddit.HelpEmb_Field_Name_2"), value: i18next.t("help:reddit.HelpEmb_Field_Value_2") },
          { name: i18next.t("help:reddit.HelpEmb_Field_Name_3"), value: i18next.t("help:reddit.HelpEmb_Field_Value_3") },
          { name: i18next.t("help:reddit.HelpEmb_Field_Name_4"), value: i18next.t("help:reddit.HelpEmb_Field_Value_4") },
        ],
        footer: i18next.t("help:reddit.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 08: ${e}`) }); break;
      /* ======================== Rolemoji ======================== */
      case "09": await embedMaker(interaction, {
        command: "rolemoji",
        title: i18next.t("help:rolemoji.help_title"),
        description: i18next.t("help:rolemoji.help_description"),
        fields: [
          { name: i18next.t("help:rolemoji.paso_1"), value: i18next.t("help:rolemoji.fix_1") },
          { name: i18next.t("help:rolemoji.paso_2"), value: i18next.t("help:rolemoji.fix_2"), inline: false },
          { name: i18next.t("help:rolemoji.paso_3"), value: i18next.t("help:rolemoji.fix_3"), inline: false }
        ],
        imageUrl: "https://raw.githubusercontent.com/CTRW-X64c/Meltryllis.con.Arma/refs/heads/main/Pict/RolemojiHelp.png",
        footer: i18next.t("help:rolemoji.help_footer"),
        srvPerm: "roles",
        chPerm: "viewCh|reactions|emojis",
        roles: { data: i18next.t("help:rolemoji.roles"), id: "roles" }
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 09: ${e}`) }); break;
      /* ======================== test ======================== */
      case "10": await embedMaker(interaction, {
        command: "test",
        title: i18next.t("help:test.title"),
        description: i18next.t("help:test.description"),
        fields: [
          { name: i18next.t("help:test.name_1"), value: i18next.t("help:test.value_1") },
          { name: i18next.t("help:test.name_2"), value: i18next.t("help:test.value_2") },
          { name: i18next.t("help:test.name_3"), value: i18next.t("help:test.value_3") },
          { name: i18next.t("help:test.name_4"), value: i18next.t("help:test.value_4") },
        ],
        footer: i18next.t("help:test.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 10: ${e}`) }); break;
      /* ======================== welcome ======================== */
      case "11": await embedMaker(interaction, {
        command: "welcome",
        title: i18next.t("help:welcome.title"),
        description: i18next.t("help:welcome.description"),
        fields: [
          { name: i18next.t("help:welcome.name_0"), value: i18next.t("help:welcome.value_0") },
          { name: i18next.t("help:welcome.name_2"), value: i18next.t("help:welcome.value_2") },
          { name: i18next.t("help:welcome.name_1"), value: i18next.t("help:welcome.value_1") },
          { name: i18next.t("help:welcome.name_3"), value: i18next.t("help:welcome.value_3") },
          { name: i18next.t("help:welcome.name_4"), value: i18next.t("help:welcome.value_4") },
          { name: i18next.t("help:welcome.name_5"), value: `> ${listadoFonts()}` }
        ],
        footer: i18next.t("help:welcome.footer"),
        chPerm: "viewCh|msgManager"
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 11: ${e}`) }); break;
      /* ======================== work ======================== */
      case "12": await embedMaker(interaction, {
        command: "work",
        title: i18next.t("help:work.title"),
        description: i18next.t("help:work.description"),
        footer: i18next.t("help:work.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 12: ${e}`) }); break;
      /* ======================== youtube ======================== */
      case "13": await embedMaker(interaction, {
        command: "youtube",
        title: i18next.t("help:youtube.titulo"),
        description: i18next.t("help:youtube.descripcion"),
        color: 0xff0000,
        fields: [
          { name: i18next.t("help:youtube.Field_Name_1"), value: i18next.t("help:youtube.Field_Value_1") },
          { name: i18next.t("help:youtube.Field_Name_2"), value: i18next.t("help:youtube.Field_Value_2") },
        ],
        footer: i18next.t("help:youtube.footer"),
        //imageUrl: "https://raw.githubusercontent.com/CTRW-X64c/Meltryllis.con.Arma/refs/heads/main/Pict/YouTubeHelp.png",
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 13: ${e}`) }); break;
      /* ======================== buttonLink ======================== */
      case "14": await embedMaker(interaction, {
        command: "buttonlink",
        title: i18next.t("help:buttonLink.title"),
        description: i18next.t("help:buttonLink.description"),
        footer: i18next.t("help:buttonLink.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 14: ${e}`) }); break;
      /* ======================== buttonRole ======================== */
      case "15": await embedMaker(interaction, {
        command: "buttonrole",
        title: i18next.t("help:buttonRole.title"),
        description: i18next.t("help:buttonRole.description"),
        footer: i18next.t("help:buttonRole.footer"),
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 15: ${e}`) }); break;
      /* ======================== cronpost ======================== */
      case "16": await embedMaker(interaction, {
        command: "cronpost",
        title: i18next.t("help:cronpost.title"),
        description: i18next.t("help:cronpost.description"),
        footer: i18next.t("help:cronpost.footer"),
        fields: [
          { name: i18next.t("help:cronpost.name_1"), value: i18next.t("help:cronpost.value_1") },
          { name: i18next.t("help:cronpost.name_2"), value: i18next.t("help:cronpost.value_2") },
          { name: i18next.t("help:cronpost.name_3"), value: i18next.t("help:cronpost.value_3") },
        ],
        chPerm: "viewCh|readMsg|sendMsg|addlink|msgManager"
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 16: ${e}`) }); break;
      /* ======================== permisos-server ======================== */
      case "17": await embedMaker(interaction, {
        command: "permisos-server",
        title: i18next.t("help:permisos-server.title"),
        description: i18next.t("help:permisos-server.description"),
        footer: i18next.t("help:permisos-server.footer"),
        fields: [
          { name: i18next.t("help:permisos-server.name_1"), value: i18next.t("help:permisos-server.value_1") },
          { name: i18next.t("help:permisos-server.name_2"), value: i18next.t("help:permisos-server.value_2") },
        ]
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 17: ${e}`) }); break;
      /* ======================== noEveryone ======================== */
      case "18": await embedMaker(interaction, {
        command: "noeveryone",
        title: i18next.t("help:noeveryone.title"),
        description: i18next.t("help:noeveryone.description"),
        footer: i18next.t("help:noeveryone.footer"),
        fields: [
          { name: i18next.t("help:noeveryone.name_1"), value: i18next.t("help:noeveryone.value_1") },
        ],
        srvPerm: "viewCh|readMsg|msgManager|moderateMembers",
        roles: { data: i18next.t("help:noeveryone.roles"), id: "moderateMembers" }
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 18: ${e}`) }); break;
      /* ======================== kancolle ======================== */
      case "19": await embedMaker(interaction, {
        command: "kancolle",
        title: i18next.t("help:kancolle.title"),
        description: i18next.t("help:kancolle.description"),
        footer: i18next.t("help:kancolle.footer"),
        fields: [
          { name: i18next.t("help:kancolle.name_1"), value: i18next.t("help:kancolle.value_1") },
          { name: i18next.t("help:kancolle.name_2"), value: i18next.t("help:kancolle.value_2") }
        ],
        srvPerm: "viewCh|readMsg|msgManager",
        URLs: {
          data0: {
            link: "https://en.kancollewiki.net/Kancolle_Wiki",
            text: i18next.t("help:kancolle.boton_0")
          },
          data1: {
            link: "https://en.kancollewiki.net/Template:Maintenance/Times",
            text: i18next.t("help:kancolle.boton_1")
          }
        }
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 19: ${e}`) }); break;

      /* ======================== followx ======================== */
      case "20": await embedMaker(interaction, {
        command: "followx",
        title: i18next.t("help:followx.title"),
        description: i18next.t("help:followx.description"),
        footer: i18next.t("help:followx.footer"),
        fields: [
          { name: i18next.t("help:followx.name_1"), value: i18next.t("help:followx.value_1") },
          { name: i18next.t("help:followx.name_2"), value: i18next.t("help:followx.value_2") },
          { name: i18next.t("help:followx.name_3"), value: i18next.t("help:followx.value_3") }
        ],
        srvPerm: "viewCh|readMsg|sendMsg",
        chPerm: "viewCh|readMsg|sendMsg",
      }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help 20: ${e}`) }); break;
      /* ======================== default ======================== */
      default:
        await interaction.reply({ content: i18next.t("help:comBuild.default_switch_error") }).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /help switch: ${e}`) });
        break;
    }
  } catch (e) {
    error(`Error al ejecutar comando /help "switch": ${e}`);
    if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName })); }
    else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); }
  } finally { isRunning.delete(guild.id) }
}
