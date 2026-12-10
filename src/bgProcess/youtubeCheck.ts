// src/client/coreCommands/youtubeCheck.ts
import { error, debug } from '../sys/logging';
import { getYouTubeFeeds, removeYouTubeFeed, updateYouTubeFeedLastVideo } from '../sys/DB-Engine/links/Youtube';
import { Client, GuildTextBasedChannel } from 'discord.js';
import { outBGprocess } from '../sys/zGears/newAux';
import { stillOn } from '../sys/zGears/auxiliares';
import { callPost } from '../sys/zGears/_engineMeltApis';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
class YTRssService {
  private client: Client;
  private isChecking: boolean = false;

  constructor(client: Client) { this.client = client; }

  async checkAllFeeds(): Promise<void> {
    if (this.isChecking) {
      debug('Revisando Youtube RSS');
      return;
    }

    this.isChecking = true;

    try {
      const guilds = Array.from(this.client.guilds.cache.values());
      for (const guild of guilds) {
        try { await this.checkGuildFeeds(guild.id); }
        catch (err) { error(`Erro al checar el Feed en el gremio "${guild.name}": ${err}`); }
      }
    } finally { this.isChecking = false; }
  }

  private async checkGuildFeeds(guildId: string): Promise<void> {
    try {
      const feeds = await getYouTubeFeeds(guildId);
      for (const feed of feeds) {
        let channel: GuildTextBasedChannel;

        const chkSout = await stillOn({ cli: this.client, chkChID: feed.channel_id, chkGuiId: feed.guild_id });
        if (!chkSout.ok) {
          if (chkSout.erase) { await removeYouTubeFeed(feed.guild_id, feed.youtube_channel_name).catch((ex: any) => { error(`Error al borrar el feed ${feed.id}: ${ex}`, "YoutubeRSSCheck") }) }
          debug(`${chkSout.msg}`, "YoutubeRSSCheck");
          return;
        } else { channel = chkSout.canale as GuildTextBasedChannel; };

        const delay = Math.floor(Math.random() * 4000) + 3000;
        await wait(delay);

        const ydDta = await callPost<YT4API>({ set: { link: feed.rss_url, last: feed.last_video_id }, terminal: "youtube" }).catch(() => null);
        if (!ydDta) return;

        const ytList = ydDta.videosList.reverse();
        if (ytList.length === 0) return;

        for (const post of ytList) {
          await outBGprocess({ orgLink: post.isURL, newLink: post.isURL, sujeto: ydDta.nameChannel, ch: channel, service: "youtube.comm", guild: feed.guild_id, title: post.titulo })
            .catch((e) => { error(`Error al publicar video de Youtube ${feed.id}: ${e}`, "YoutubeRSSCheck"); return null });
        };

        await updateYouTubeFeedLastVideo(feed.id, ydDta.lastIDs, feed.guild_id);
      }
    } catch (e: any) { error(`Error en loop YoutubeRSS: ${e.message}`); }
  }
}

// Inicializador de timer y espera al inicio. 
export function startYoutubeService(client: Client): void {
  const rssYT = new YTRssService(client);
  rssYT.checkAllFeeds().catch(err => { error(`[Youtube Checker]: Error al inciar, Error: ${err} `) });
}

export interface YT4API {
  videosList: { videoId: string, titulo: string, isURL: string, publicado: string }[],
  lastIDs: string,
  nameChannel: string
}