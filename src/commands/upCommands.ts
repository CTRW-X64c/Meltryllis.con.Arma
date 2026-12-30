// src/Events-Commands/upCommands.ts
import { error, info, debug } from "../sys/logging";
import { Client, ChatInputCommandInteraction, AutocompleteInteraction, ModalSubmitInteraction, MessageFlags, ButtonInteraction, SlashCommandBuilder } from "discord.js";
import { handleReportResponseButton, helpRepo } from "./commandModales/reportHelp";
import { registerTestCommand, handleTestCommand } from "./commands/test";
import { registerHelpCommand, handleHelpCommand, helpAutocomplete } from "./commands/help";
import { registerWorkCommand, handleWorkCommand } from "./commands/work";
import { registerEmbedCommand, handleEmbedCommand, embedAutocomplete } from "./commands/embed";
import { registerWelcomeCommand, handleWelcomeCommand, fontsAutocomplete } from "./commands/welcome";
import { registerRolemojiCommand, handleRolemojiCommand } from "./commands/rolemoji"
import { registerOwnerCommands, handleOwnerCommands, respondReportModal, modalTkn } from "../sys/zGears/owner";
import { registerYouTubeCommand, handleYouTubeCommand, youtubeList } from "./commands/youtube";
import { registerRedditCommand, handleRedditCommand, redditList } from "./commands/reddit";
import { registerPostCommand, handlePostCommand } from "./commands/post";
import { registerCleanUpCommand, handleCleanUpCommand } from "./commands/cleanup";
import { registerJoinToCreateCommand, handleJoinToCreateCommand, cleanupChannels } from "./commands/jointovoice";
import { registerMangadexCommand, handleMangadexCommand, dexList } from "./commands/mangadex";
import { registerPermissionsCommand, handlePermissionsCommand, permisosAutocomplete } from "./commands/permission";
import { registerMusicCommands, handleMusicInteraction } from "./commands/music";
import { registerRoleButtonCommand, handleRoleButtonCommand, roleButton } from "./commandButtons/roleButton";
import { registerButtonLinkCommand, handleButtonLinkCommand } from "./commandButtons/buttonLink";
import { registerCronpostCommand, handleCronPost } from "./commands/cronpost";
import { handleLimitsModalA, handleLimitsModalB } from "./commandModales/modalLimits";
import { handleLimitsButton } from "./commandButtons/NewLimits";
import { handleMypermissionsCommand, registerMypermissionsCommands } from "./commands/chkperm";
import { handleNoEveryoneCommand, registernoEveryoneCommand } from "../bgProcess/noEvery";
import { handleKantaiCollectionCommand, registerKantaiCollectionCommand } from "./commands/kancolle";
import { handleFollowXCommand, registerFollowXCommand, twitList } from "./commands/followX";
import { handlePixiFollowCommand, pixList, registerFollowPixiCommand } from "./commands/pixiFollow";
import { bskyListAuto, handleBSkyCommand, registerBSkyCommand } from "./commands/blueSky";
import { handleSrvStatsCommand, registerSrvStatsCommand } from "./commands/myStats";
import { handleMsgLogCommand, registerMsgLogCommand } from "./commands/msgLog";

/* ================================= Registro de comandos ================================= */

export async function sysUpRegister(client: Client) {
  const commands = [
    ...(await registerHelpCommand()),
    ...(await registerTestCommand()),
    ...(await registerWorkCommand()),
    ...(await registerEmbedCommand()),
    ...(await registerWelcomeCommand()),
    ...(await registerRolemojiCommand()),
    ...(await registerOwnerCommands()),
    ...(await registerYouTubeCommand()),
    ...(await registerRedditCommand()),
    ...(await registerPostCommand()),
    ...(await registerCleanUpCommand()),
    ...(await registerJoinToCreateCommand()),
    ...(await registerMangadexCommand()),
    ...(await registerMusicCommands()),
    ...(await registerRoleButtonCommand()),
    ...(await registerButtonLinkCommand()),
    ...(await registerCronpostCommand()),
    ...(await registerMypermissionsCommands()),
    ...(await registernoEveryoneCommand()),
    ...(await registerKantaiCollectionCommand()),
    ...(await registerFollowXCommand()),
    ...(await registerFollowPixiCommand()),
    ...(await registerBSkyCommand()),
    ...(await registerSrvStatsCommand()),
    ...(await registerMsgLogCommand())
  ];

  const permissionsCommand = await registerPermissionsCommand(commands as SlashCommandBuilder[]);
  commands.push(...permissionsCommand);

  for (const cmd of commands) {
    try {
      const cmdData = typeof cmd.toJSON === 'function' ? cmd.toJSON() : cmd;
      debug(`Revisando comando: ${cmdData}`)
    } catch (err) {
      error(`❌ ¡ERROR CRÍTICO DETECTADO EN EL COMANDO!`);
      error(`El objeto del comando problemático es: ${cmd.toJSON()}`);
      process.exit(1);
    }
  }

  const comandList = commands.map((command) => command.name).join(", /");
  client.application?.commands.set(commands)
    .then(() => info(`Comandos registrados (${commands.length}):\n/${comandList}`, "Commands.Register"))
    .catch((err) => error(`Error al registrar comandos: ${err}`, "Commands.Register"));
}

/* ================================= Registro de interacciones ================================= */

export async function sysUpCommands(interaction: ChatInputCommandInteraction) {
  const command = interaction.commandName;
  const fail = async (interaction: ChatInputCommandInteraction) => {
    error(`Algo anda mal en upCommands.ts, Comando: ${interaction.commandName}`, "upCommands.Commandos")
    if (interaction.isRepliable()) await interaction.reply({ content: 'Como llegamos aqui? Error:B4784x122Read', flags: MessageFlags.Ephemeral });
  };

  try {
    switch (command) {
      case 'play': case 'stop': case 'skip': case 'queue':
        await handleMusicInteraction(interaction); break;
      case 'help':
        await handleHelpCommand(interaction); break;
      case 'test':
        await handleTestCommand(interaction); break;
      case 'work':
        await handleWorkCommand(interaction); break;
      case 'embed':
        await handleEmbedCommand(interaction); break;
      case 'welcome':
        await handleWelcomeCommand(interaction); break;
      case 'rolemoji':
        await handleRolemojiCommand(interaction); break;
      case 'owner':
        await handleOwnerCommands(interaction); break;
      case 'youtube':
        await handleYouTubeCommand(interaction); break;
      case 'reddit':
        await handleRedditCommand(interaction); break;
      case 'post':
        await handlePostCommand(interaction); break;
      case 'cleanup':
        await handleCleanUpCommand(interaction); break;
      case 'jointovoice':
        await handleJoinToCreateCommand(interaction); break;
      case 'mangadex':
        await handleMangadexCommand(interaction); break;
      case 'permisos':
        await handlePermissionsCommand(interaction); break;
      case 'buttonrole':
        await handleRoleButtonCommand(interaction); break;
      case 'buttonlink':
        await handleButtonLinkCommand(interaction); break;
      case 'cronpost':
        await handleCronPost(interaction); break;
      case 'server':
        await handleMypermissionsCommand(interaction); break;
      case 'noeveryone':
        await handleNoEveryoneCommand(interaction); break;
      case 'kancolle':
        await handleKantaiCollectionCommand(interaction); break;
      case 'twitter':
        await handleFollowXCommand(interaction); break;
      case 'pixiv':
        await handlePixiFollowCommand(interaction); break;
      case 'bsky':
        await handleBSkyCommand(interaction); break;
      case 'srv_stats':
        await handleSrvStatsCommand(interaction); break;
      case 'msg_log':
        await handleMsgLogCommand(interaction); break;
      default:
        fail(interaction); break;
    } /* Ya todo en un switch, no? */
  } catch (e: any) { error(`[COMMAND ERROR]: SWITCH MAESTRO DE COMANDOS!! ${e}`) }
}

/* ================================= Autocompletado ================================= */

export async function sysUpAutoComplete(interaction: AutocompleteInteraction) {
  try {
    switch (interaction.commandName) {
      case "embed":
        await embedAutocomplete(interaction); break;
      case "permisos":
        await permisosAutocomplete(interaction); break;
      case "help":
        await helpAutocomplete(interaction); break;
      case "welcome":
        await fontsAutocomplete(interaction); break;
      case "twitter":
        await twitList(interaction); break;
      case "pixiv":
        await pixList(interaction); break;
      case "bsky":
        await bskyListAuto(interaction); break;
      case "mangadex":
        await dexList(interaction); break;
      case "reddit":
        await redditList(interaction); break;
      case "youtube":
        await youtubeList(interaction); break;
      default:
        error(`Autocompletado (${interaction.commandName}) inexistente!!`, "upCommands.AutoComplete"); break;
    }
  } catch (e: any) { error(`[COMMAND ERROR]: SWITCH MAESTRO DE AUTOCOMPLETADO!! ${e}`) }
}

/* ================================= Formularios ================================= */

export async function sysUpModals(interaction: ModalSubmitInteraction) {
  try {
    if (interaction.customId.startsWith("helpRepo_")) await helpRepo(interaction);
    else if (interaction.customId.startsWith("respondReport_")) await respondReportModal(interaction);
    else if (interaction.customId.startsWith("modal_lim_A_")) await handleLimitsModalA(interaction);
    else if (interaction.customId.startsWith("modal_lim_B_")) await handleLimitsModalB(interaction);
    else if (interaction.customId.startsWith("token_verify_")) await modalTkn(interaction);
    debug(`Modal (${interaction.customId}) no manejado!!`, "upCommands.Modals");
  } catch (e: any) { error(`[COMMAND ERROR]:  SECCION MAESTRA DE FORMULARIOS!! ${e}`) }
}

/* ================================= Botones ================================= */

export async function sysUpButtons(interaction: ButtonInteraction) {
  try {
    if (interaction.customId.startsWith("roleButton_")) await roleButton(interaction);
    else if (interaction.customId.startsWith("lim_")) await handleLimitsButton(interaction);
    else if (interaction.customId.startsWith("btn_openreport_")) await handleReportResponseButton(interaction);
    else if (interaction.customId.startsWith("joinToV_delTemp_")) await cleanupChannels(interaction);
    debug(`Boton (${interaction.customId}) no manejado!!`, "upCommands.Buttons");
  } catch (e: any) { error(`[COMMAND ERROR]: SECCION MAESTRA DE BOTONES!! ${e}`) }
} 
