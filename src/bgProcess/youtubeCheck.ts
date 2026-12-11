// src/client/coreCommands/youtubeCheck.ts
import { error, debug } from '../sys/logging';
import { getYouTubeFeeds, removeYouTubeFeed, updateYouTubeFeedLastVideo, YouTubeFeed } from '../sys/DB-Engine/links/Youtube';
import { Client, GuildTextBasedChannel } from 'discord.js';
import { outBGprocess } from '../sys/zGears/newAux';
import { stillOn } from '../sys/zGears/auxiliares';
import { callPost } from '../sys/zGears/_engineMeltApis';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const ytRun = "YOUTUBE"

// Kaches
const chKache = new Map<string, GuildTextBasedChannel>();
const fastResponse = new Map<string, YT4API>();
const isRunning = new Map<string, boolean>();

// Inicializador de timer y espera al inicio.
export async function startYoutubeService(client: Client) {
  if (isRunning.has(ytRun)) return;
  try {
    isRunning.set(ytRun, true);

    const allGuilds = Array.from(client.guilds.cache.values());
    for (const guild of allGuilds) {
      const follow = await getYouTubeFeeds(guild.id).catch(() => null);
      if (!follow || !follow.length) continue;

      await sender({ client, follow })
    };

  } catch (e: any) { debug(`Youtube init Error ${e.message}`) }
  finally {
    isRunning.clear();
    chKache.clear();
    fastResponse.clear();
  }
}

// SendPost
async function sender(dta: { client: Client, follow: YouTubeFeed[] }) {
  for (const follow of dta.follow) {
    let ch: GuildTextBasedChannel;
    const wCh = chKache.get(follow.channel_id);
    if (!wCh) {
      const chkSout = await stillOn({ cli: dta.client, chkChID: follow.channel_id, chkGuiId: follow.guild_id });
      if (!chkSout.ok) {
        if (chkSout.erase) { await removeYouTubeFeed(follow.guild_id, follow.youtube_channel_name).catch((ex: any) => { error(`Error al borrar el feed ${follow.id}: ${ex}`, "YoutubeRSSCheck") }) };
        debug(`${chkSout.msg}`, "YoutubeRSSCheck");
        continue;
      } else {
        ch = chkSout.canale as GuildTextBasedChannel;
        chKache.set(follow.channel_id, ch);
      };
    } else { ch = wCh };

    let ydDta: YT4API | null = null;
    const kcheKey = `${follow.youtube_channel_id}:${follow.last_video_id}`;
    const followKche = fastResponse.get(kcheKey);
    if (!followKche) {
      ydDta = await callPost<YT4API>({ set: { link: follow.rss_url, last: follow.last_video_id }, terminal: "youtube" }).catch(() => null);
      if (!ydDta) { await wait(2_000); continue }
      else if (follow.last_video_id) fastResponse.set(kcheKey, ydDta);
    } else { ydDta = followKche };

    const vList = [...ydDta.videosList].reverse();
    if (vList.length === 0) continue;

    for (const post of vList) {
      await outBGprocess({ orgLink: post.isURL, newLink: post.isURL, sujeto: ydDta.nameChannel, ch, service: "youtube.com", guild: follow.guild_id, title: `Video: ${post.titulo}` })
        .catch((e) => { error(`Error al publicar video de Youtube ${follow.id}: ${e}`, "YoutubeRSSCheck"); return false });
    };

    await updateYouTubeFeedLastVideo(follow.id, ydDta.lastIDs, follow.guild_id);

    if (!followKche) await wait(2_000);
  }
}

export interface YT4API {
  videosList: { videoId: string, titulo: string, isURL: string, publicado: string }[],
  lastIDs: string,
  nameChannel: string
}