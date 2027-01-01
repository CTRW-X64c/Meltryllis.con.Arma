import { ChatInputCommandInteraction, SlashCommandBuilder, GuildMember, TextChannel, EmbedBuilder, VoiceState, MessageFlags } from "discord.js";
import lavalinkManager, { LavalinkManager } from "../../bgProcess/lavalinkConnect";
import { error, debug } from "../../sys/logging";
import { hasPermission } from "../../sys/zGears/mPermission";
import i18next from "i18next";
import { checkCooldown, startCooldown } from "../../sys/zGears/auxiliares"
import { getGuildLimits } from "../../sys/DB-Engine/links/noRules";

/* === SISTEMA DE COLA  === */
interface QueueEntry {
    track: any;
    requester: string;
    title: string;
    uri: string;
    duration: number;
    textChannelId: string;
}

const musicQueue = new Map<string, QueueEntry[]>();
const currentPlaying = new Map<string, QueueEntry>();
const mapTimmers = new Map<string, NodeJS.Timeout>();

export async function registerMusicCommands() {
    if (!lavalinkManager) return [];

    return [
        new SlashCommandBuilder().setName("play").setDescription(i18next.t("commands:mussic.slashBuilder.mussic_play_01"))
            .addStringOption(o => o.setName("cancion")
                .setDescription(i18next.t("commands:mussic.slashBuilder.mussic_play_02")).setRequired(true))
            .addStringOption(o => o.setName("queue")
                .setDescription(i18next.t("commands:mussic.slashBuilder.mussic_play_03")).setRequired(false)
                .addChoices({ name: "yes", value: "yes" })),
        new SlashCommandBuilder().setName("stop").setDescription(i18next.t("commands:mussic.slashBuilder.mussic_stop_01")),
        new SlashCommandBuilder().setName("skip").setDescription(i18next.t("commands:mussic.slashBuilder.mussic_skip_01")),
        new SlashCommandBuilder().setName("queue").setDescription(i18next.t("commands:mussic.slashBuilder.mussic_queue_01"))
            .addStringOption(o => o.setName("clean")
                .setDescription(i18next.t("commands:mussic.slashBuilder.mussic_queue_02")).setRequired(false)
                .addChoices({ name: "yes", value: "yes" })),
    ];
}

const isRunning = new Map<string, boolean>()
export async function handleMusicInteraction(interaction: ChatInputCommandInteraction) {
    if (!lavalinkManager) {
        await interaction.reply({ content: i18next.t("commands:mussic.interacciones.error_01"), flags: MessageFlags.Ephemeral });
        await deletReplyMsg(interaction);
        return;
    }

    const guild = interaction.guild;
    if (!guild) { await interaction.reply({ content: i18next.t("common:Errores.noGuild"), flags: MessageFlags.Ephemeral }); return; }

    const isAllowed = await hasPermission(interaction, "play /stop /skip /queue");
    if (!isAllowed) { await interaction.reply({ content: i18next.t("common:Errores.isAllowed"), flags: MessageFlags.Ephemeral }); return; }

    try {
        if (isRunning.get(guild.id)) { await interaction.reply({ content: i18next.t("common:Errores.isRunning", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); return; };
        isRunning.set(guild.id, true)

        const commandName = interaction.commandName;
        switch (commandName) {
            case "play":
                await handlePlay(interaction, lavalinkManager).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /music play: ${e}`) });
                break;
            case "stop":
                await handleStop(interaction, lavalinkManager).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /music stop: ${e}`) });
                break;
            case "skip":
                await handleSkip(interaction, lavalinkManager).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /music skip: ${e}`) });
                break;
            case "queue":
                await handleQueue(interaction).catch((e: any) => { error(`[COMMAND ERROR]: Error en comando /music queue: ${e}`) });
                break;
        }
    } catch (e) {
        error(`Error ejecutando comando music: ${e}`);
        if (interaction.replied || interaction.deferred) { await interaction.editReply(i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName })); }
        else { await interaction.reply({ content: i18next.t("common:Errores.switch_catch_err", { a1: interaction.commandName }), flags: MessageFlags.Ephemeral }); }
    } finally { isRunning.delete(guild.id) }
}

/* ========================= PLAY ========================= */

async function handlePlay(interaction: ChatInputCommandInteraction, lavalink: LavalinkManager) {
    await interaction.deferReply();
    const guildId = interaction.guildId!;
    const member = interaction.member as GuildMember;
    const idCommand = "playMusic";
    const inChannelPlaying = currentPlaying.get(guildId);
    const queue = musicQueue.get(guildId) || [];
    let query = interaction.options.getString("cancion", true);
    const playlist = interaction.options.getString("queue");


    if (!member.voice.channelId) {
        await interaction.editReply(i18next.t("commands:mussic.interacciones.error_empit"));
        await deletReplyMsg(interaction);
        return;
    }
    // si no hay cola ni esta reproduciendo pero esta conectada "reinicia" la conexion
    if (!inChannelPlaying && queue.length === 0) await lavalink.shoukaku?.leaveVoiceChannel(guildId);

    const timmer = checkCooldown(guildId, idCommand);
    const limit = await getGuildLimits(guildId);
    if (timmer.onCooldown && limit.noWaitNode === false) {
        await interaction.editReply(i18next.t("commands:mussic.interacciones.onCooldown", { a1: timmer.timeLeft }));
        await deletReplyMsg(interaction);
        return;
    }

    try {
        let player = lavalink.getPlayer(interaction.guildId!)
        const botVoiceChannel = interaction.guild?.members.me?.voice.channelId;

        if (player && botVoiceChannel) {
            if (botVoiceChannel !== member.voice.channelId) {
                await interaction.editReply(i18next.t("commands:mussic.interacciones.occupied"));
                await deletReplyMsg(interaction);
                return;
            }
        } else {
            player = await lavalink.joinVoiceChannel(guildId, member.voice.channelId);
        }
        const node = lavalink.getNode();
        if (!node) {
            await interaction.editReply(i18next.t("commands:mussic.interacciones.lavalink_down"));
            lavalinkManager?.reconnectAllNodes();
            startCooldown(guildId, idCommand);
            await deletReplyMsg(interaction);
            if (inChannelPlaying) return;
            lavalink.shoukaku?.leaveVoiceChannel(guildId);
            return;
        }

        // Previene que se añadan listas de reproduccion, se añada opcion para que si acepte listas
        if (playlist !== "yes") {
            query.includes("youtube.com/watch") && query.includes("&")
            const ampersandIndex = query.indexOf('&');
            if (ampersandIndex !== -1) query = query.substring(0, ampersandIndex);
        }

        const searchEngine = /^https?:\/\//.test(query) ? query : `ytsearch:${query}`;
        const result = await node.rest.resolve(searchEngine);

        if (!result || result.loadType === 'empty' || result.loadType === 'error') {
            await interaction.editReply(i18next.t("commands:mussic.interacciones.no_found"));
            if (inChannelPlaying) return;
            lavalink.shoukaku?.leaveVoiceChannel(guildId);
            await deletReplyMsg(interaction);
            return;
        }

        let tracksToAdd: QueueEntry[] = [];
        let message = "";

        const mapTrack = (track: any, requester: string) => ({
            track: track.encoded,
            requester,
            title: track.info.title,
            uri: track.info.uri || "",
            duration: track.info.length,
            textChannelId: interaction.channelId
        });

        if (result.loadType === 'playlist') {
            for (const track of result.data.tracks) {
                tracksToAdd.push(mapTrack(track, interaction.user.tag));
            }
            message = i18next.t("commands:mussic.interacciones.playlist", { a1: result.data.tracks.length, a2: tracksToAdd.length });
        } else {
            const trackData = result.loadType === 'search' ? result.data[0] : result.data;
            tracksToAdd.push(mapTrack(trackData, interaction.user.tag));
            message = i18next.t("commands:mussic.interacciones.playlist_queue", { a1: trackData.info.title });
            await deletReplyMsg(interaction);
        }

        let queue = musicQueue.get(guildId);

        if (!queue) { queue = []; musicQueue.set(guildId, queue); }
        queue.push(...tracksToAdd);

        if (!currentPlaying.has(guildId)) {
            await playNext(guildId, player, interaction);
            const msg = await interaction.editReply(i18next.t("commands:mussic.interacciones.playlist_start"));
            setTimeout(() => msg.delete().catch(() => { }), 2000);
            if (result.loadType === 'playlist') {
                const msg = await (interaction.channel as TextChannel).send(message);
                setTimeout(() => { msg.delete().catch(() => { }); }, 30000);
            }
        } else {
            await interaction.editReply(message);
            await deletReplyMsg(interaction);
        }

    } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes("Can't find any nodes to connect on")) {
            lavalinkManager?.reconnectAllNodes();
            lavalink.shoukaku?.leaveVoiceChannel(guildId);
            error(`Todos los nodos caidos Reiniciando conexiones. ERROR: ${errMsg}`);
            await interaction.editReply(i18next.t("commands:mussic.interacciones.lavalink_down"));
            await deletReplyMsg(interaction);
            startCooldown(guildId, idCommand);
            return;
        } else {
            error(`Play Error: ${err}`);
            lavalink.shoukaku?.leaveVoiceChannel(guildId);
            await interaction.editReply(i18next.t("commands:mussic.interacciones.error_play"));
            await deletReplyMsg(interaction);
            startCooldown(guildId, idCommand);
            return;
        }
    }
}

/* ========================= STOP ========================= */

async function handleStop(interaction: ChatInputCommandInteraction, lavalink: LavalinkManager) {
    const player = lavalink.getPlayer(interaction.guildId!);
    const guildId = interaction.guildId!;

    if (!player) {
        await interaction.reply({ content: i18next.t("commands:mussic.interacciones.Stop_01") });
        await deletReplyMsg(interaction);
        return;
    }

    musicQueue.delete(guildId!);
    currentPlaying.delete(guildId!);

    await player.stopTrack();
    try {
        await lavalink.shoukaku?.leaveVoiceChannel(guildId);
    } catch (e) { error(`Error al desconectarse del canal de voz: ${e}`); }

    await interaction.reply(i18next.t("commands:mussic.interacciones.Stop_02"));
    await deletReplyMsg(interaction);
}

/* ========================= SKIP ========================= */

async function handleSkip(interaction: ChatInputCommandInteraction, lavalink: LavalinkManager) {
    const player = lavalink.getPlayer(interaction.guildId!);
    const queue = musicQueue.get(interaction.guildId!) || [];
    const inChannelPlaying = currentPlaying.get(interaction.guildId!);
    const guildId = interaction.guildId!;
    const t = checkCooldown(guildId, "skip");
    if (t.onCooldown) {
        await interaction.reply({ content: i18next.t("commands:mussic.interacciones.span_skip", { a1: t.timeLeft }) });
        await deletReplyMsg(interaction);
        return;
    }

    if (inChannelPlaying && queue.length > 0) {
        await interaction.reply({ content: i18next.t("commands:mussic.interacciones.Skip_01") });
        await player?.stopTrack();
        await deletReplyMsg(interaction);
        return;
    }

    if (inChannelPlaying && queue.length === 0) {
        await interaction.reply({ content: i18next.t("commands:mussic.interacciones.Skip_02") });
        await deletReplyMsg(interaction);
        return;
    }

    await interaction.reply({ content: i18next.t("commands:mussic.interacciones.Skip_03") });
    await deletReplyMsg(interaction);
    startCooldown(guildId, "skip");
}

/* ========================= QUEUE ========================= */

async function handleQueue(interaction: ChatInputCommandInteraction) {
    const guildId = interaction.guildId!;
    const queue = musicQueue.get(guildId) || [];
    const current = currentPlaying.get(guildId);
    const cleanqueue = interaction.options.getString("clean");
    const list: { name: string, value: string, inline: boolean }[] = []
    const time = (num: number): string => {
        const hours = Math.floor(num / 3600000);
        const minutes = Math.floor((num % 3600000) / 60000)
        const seconds = Math.floor((num % 60000) / 1000);
        if (hours > 0) { return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` }
        else { return `${minutes}:${String(seconds).padStart(2, "0")}` }
    }

    const embed = new EmbedBuilder()
        .setTitle(i18next.t("commands:mussic.interacciones.Queue_02"))
        .setColor(0x00AE86)

    if (cleanqueue === "yes") { /*Ahora permite borrar la lista*/
        if (queue.length === 0 || !current) {
            await interaction.reply(i18next.t("commands:mussic.interacciones.Queue_06"));
            await deletReplyMsg(interaction);
            return;
        }

        if (queue.length > 0 && current) {
            musicQueue.delete(guildId);
            await interaction.reply(i18next.t("commands:mussic.interacciones.Queue_07"));
            await deletReplyMsg(interaction);
            return;
        }
    }

    if (!current && queue.length === 0) {
        embed.setDescription(i18next.t("commands:mussic.interacciones.Queue_01"));
        list.push({ name: i18next.t("commands:mussic.interacciones.Queue_"), value: i18next.t("commands:mussic.interacciones.Queue_09"), inline: false })
    }

    if (current) {
        if (queue.length === 0) {
            embed.setDescription(i18next.t("commands:mussic.interacciones.Queue_03_name") + `\n` + i18next.t("commands:mussic.interacciones.Queue_03_value", { a1: current.title, a2: current.uri, a3: current.requester }));
            list.push({ name: i18next.t("commands:mussic.interacciones.Queue_01"), value: i18next.t("commands:mussic.interacciones.Queue_09"), inline: false })
        }
        else {
            embed.setDescription(i18next.t("commands:mussic.interacciones.Queue_03_name") + `\n` + i18next.t("commands:mussic.interacciones.Queue_03_value", { a1: current.title, a2: current.uri, a3: current.requester }) + `\n\n ${'='.repeat(70)}`);
            let number = 0;
            for (const data of queue) {
                number++;
                const X = data.title.length > 50 ? data.title.slice(0, 50) + "..." : data.title;
                list.push({ name: `${number}.- ${X}`, value: `Añadida por: @${data.requester} | Duración: ${time(data.duration)} | [Ver en web](${data.uri})`, inline: false });
                if (number >= 15) { embed.setFooter({ text: `Mostrando 15 de ${queue.length} canciones` }); break }
            }
        }
    }
    embed.addFields(list);

    await interaction.reply({ embeds: [embed] });
    await deletReplyMsg(interaction);
}

/* ========================= HELPER - reproduccion - ========================= */

async function playNext(guildId: string, player: any, interaction?: ChatInputCommandInteraction) {
    const queue = musicQueue.get(guildId);

    if (!queue || queue.length === 0) {
        musicQueue.delete(guildId);
        currentPlaying.delete(guildId);

        lavalinkManager?.shoukaku?.leaveVoiceChannel(guildId);

        if (interaction?.channel) (interaction.channel as TextChannel).send(i18next.t("commands:mussic.interacciones.pNext_01"));
        return;
    }

    const song = queue.shift()!;
    currentPlaying.set(guildId, song);
    await player.playTrack({ track: { encoded: song.track } });

    const msg = i18next.t("commands:mussic.interacciones.pNext_02", { a1: song.title, a2: song.requester });

    try {
        const channel = (lavalinkManager?.shoukaku?.connector as any).client.channels.cache.get(song.textChannelId) as TextChannel;
        if (channel) {
            const playingMsg = await channel.send(msg);
            setTimeout(() => playingMsg.delete().catch(() => { }), 30_000);
        }
    } catch (e) { }

    if (player.listenerCount('end') === 0) {
        player.on('end', async (data: any) => {
            if (data.reason === 'replaced') return;
            await playNext(guildId, player, undefined);
        });
    }
}

/* ========================= HELPER - nadie escuchando - ========================= */

export async function checkVoiceEmptyShoukaku(oldState: VoiceState): Promise<void> {
    const guildId = oldState.guild.id;
    const Meltrys = oldState.guild.members.me;

    if (!Meltrys?.voice.channelId) {
        if (mapTimmers.has(guildId)) {
            clearTimeout(mapTimmers.get(guildId)!);
            mapTimmers.delete(guildId);
        }
        return;
    }

    const botChannel = Meltrys.voice.channel;
    if (!botChannel) return;

    const humanCount = botChannel.members.filter(m => !m.user.bot).size;

    const leave = async () => {
        try {
            const currentChannel = oldState.guild.members.me?.voice.channel;
            if (currentChannel) {
                const noBots = currentChannel.members.filter(m => !m.user.bot).size;
                if (noBots === 0) {
                    musicQueue.delete(guildId);
                    currentPlaying.delete(guildId);
                    await lavalinkManager?.shoukaku?.leaveVoiceChannel(guildId);
                    debug(`Me desconecté en ${guildId}, nadie escuchando`);
                }
            }
        } catch (e) {
            error(`Error en checkVoiceEmptyShoukaku: ${e}`);
        } finally {
            mapTimmers.delete(guildId);
        }
    };

    if (humanCount === 0) {
        if (!mapTimmers.has(guildId)) {
            const timer = setTimeout(() => leave(), 10 * 1000); // 10 segundos
            mapTimmers.set(guildId, timer);
        }
    } else {
        // Si hay humanos, CANCELAMOS cualquier temporizador activo (alguien volvió a entrar)
        if (mapTimmers.has(guildId)) {
            clearTimeout(mapTimmers.get(guildId)!);
            mapTimmers.delete(guildId);
            debug(`Usuario entró al canal en ${guildId}, cancelación abortada.`);
        }
    }
}

/* ========================= HELPER - borrador de mensajes - ========================= */

async function deletReplyMsg(interaction: ChatInputCommandInteraction) {
    setTimeout(() => {
        interaction.deleteReply().catch((e) => {
            debug(`Error al borrar respuesta ${e}`);
        });
    }, 30000); // Borra a los 30s
}