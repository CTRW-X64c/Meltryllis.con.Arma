// src/sys/embedding/Apis/PixivAPI.ts
import { AttachmentBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, ContainerBuilder, SeparatorSpacingSize, TextDisplayBuilder, GuildTextBasedChannel } from "discord.js";
import { ApiHandler, inParam, outResult } from "../embedingSwitch"
import { debug, error } from "../../logging";
import emojis from '../../../../adds/otros/emojis.json'
import axios from "axios";
import { Proxy } from "../../zGears/newAux";

// ================================= APi: Pixiv Meltrys ================================= //
export class apiPixivCustom implements ApiHandler {
    name = "PixivMeltrys";

    isAvailable(): boolean { return true; }
    isDomain(domain: string): boolean { return /(^|:\/\/|\.)pixiv\.net/.test(domain); }
    async guildChk(domain: string, guildConfigs: Map<string, any>): Promise<boolean> {
        if (!domain) return false;
        const aDom = "Meltrys.Pixiv";
        const albe = guildConfigs.get(aDom)
        if (albe && albe.enabled === false) return false;
        return true;
    }

    async process(pMsg: inParam): Promise<outResult> {
        const vlink = (tLink: string) => {
            const A = tLink.match(/pixiv\.net\/(?:en\/)?artworks\/(\d+)/i);
            const B = tLink.match(/(?:illust_id=|novel_id=|artworks\/|novel\/show\.php\?id=)(\d+)/);
            return A ? A[1] : (B ? B[1] : null);
        };

        const match = vlink(pMsg.url)
        if (!match) return { ok: false };

        const ch: GuildTextBasedChannel | null = (pMsg.message && !pMsg.message.channel.isDMBased()) ? pMsg.message.channel : null;
        if (ch) await ch.sendTyping();

        const illustId = match;
        const pixivData = await PixivAPI.getIllustData(illustId);
        if (!pixivData || pixivData.arch.length === 0) return { ok: false };
        if (pixivData.fPic === 2) return { ok: false };

        if (ch) {
            const isChannelNSFW = ch.isThread() ? ch.parent?.nsfw : ch.nsfw;
            if (pixivData.isNSFW && !isChannelNSFW) {
                const delN = await pMsg.message!.reply({
                    content: `⚠️ Por normas de Discord nuestra API no publica contenido NSFW en canales no NSFW!! \nUsando metodo externo...`,
                    allowedMentions: { repliedUser: false }
                });
                setTimeout(async () => { await delN.delete() }, 15 * 1_000);
                return { ok: false };
            }
        }

        try {
            const gallegry = new MediaGalleryBuilder();
            const components: ContainerBuilder[] = [];
            const spoiler = pMsg.isSpoiler === true;

            let desc = `> ${emojis.int.user} [${pixivData.author}](${pixivData.url})`;
            if (pixivData.stats) desc += `\n> ${emojis.int.like} **${pixivData.stats.likes}** ${emojis.pipe} ${emojis.int.see} **${pixivData.stats.view}** ${emojis.pipe} ${emojis.int.comento} **${pixivData.stats.comments}** ${emojis.pipe} ${emojis.int.bookmarks} **${pixivData.stats.guardados}**`;
            if (pixivData.sizePag > 10) desc += `\n> ${emojis.msc.gallery} **Mostrando 10 de ${pixivData.sizePag} imagenes!**`
            else desc += `\n> ${emojis.msc.gallery} **Galeria de ${pixivData.sizePag === 1 ? 'una imagen!' : `${pixivData.arch.length} imagenes`}**`;
            if (pixivData.isIA) desc += `\n> ${emojis.msc.bot} **Esta galeria esta marcada como generada por IA**`;

            let midleTxt: string | undefined = undefined;
            if (pixivData.title) midleTxt = `**${pixivData.title}**`
            if (pixivData.descripcion) midleTxt += "\n\n" + (pixivData.descripcion.length > 2500 ? pixivData.descripcion.slice(0, 2500) : pixivData.descripcion);
            if (pixivData.tags) midleTxt += "\n\n" + pixivData.tags;

            pixivData.arch.forEach((file) => { gallegry.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${file.name}`)); })

            const container = new ContainerBuilder();
            const parte = new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(desc)).setAccentColor(0x0096FA).setSpoiler(spoiler).addSeparatorComponents(parte);
            if (midleTxt) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(midleTxt));
            if (gallegry.items.length > 0) container.addSeparatorComponents(parte).addMediaGalleryComponents(gallegry);
            container.addSeparatorComponents(parte).addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emojis.logos.pixiv} Pixiv • by Meltryllis Api`))

            components.push(container);
            return { ok: true, pack: { components: components, files: pixivData.arch, isV2: true } };

        } catch (e) {
            error(`[apiPixivCustom] Error al enviar embeds: ${e}`);
            return { ok: false };
        }
    }
}

// ================================= Pixiv Process ================================= //
interface PixivPostData {
    title: string;
    author: string;
    url: string;
    arch: AttachmentBuilder[];
    sizePag: number;
    isNSFW: boolean;
    fPic: number;
    isIA: boolean;
    stats: { view: string, comments: string, likes: string, guardados: string };
    descripcion?: string;
    tags?: string;
}

interface PixivInfoResponse {
    error: boolean;
    body?: {
        title: string;
        userName: string;
        xRestrict: number;
        illustType: number;
        aiType?: number;
        description?: string;
        viewCount?: number;
        likeCount?: number;
        commentCount?: number;
        bookmarkCount?: number;
        tags: { tags: Array<{ tag: string }> }
    };
}

interface PixivPagesResponse {
    error: boolean;
    body?: Array<{
        urls: {
            regular: string;
            original: string;
        }
    }>;
}

const cookiePixiv = process.env.PIXIV_COOKIE ? `PHPSESSID=${process.env.PIXIV_COOKIE}` : "";
export class PixivAPI {
    private static get headers() {
        return {
            'Referer': 'https://www.pixiv.net/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Cookie': cookiePixiv
        };
    }

    public static async getIllustData(illustId: string): Promise<PixivPostData | null> {
        try {
            const infoRes = await fetch(`https://www.pixiv.net/ajax/illust/${illustId}`, { headers: this.headers });
            const infoData = await infoRes.json() as PixivInfoResponse;
            const maxPics = 10;

            if (infoData.error || !infoData.body) {
                debug(`[PixivAPI] Post borrado o inaccesible. ID: ${illustId}`);
                return null;
            }

            const isNsfwContent = infoData.body.xRestrict > 0;
            const listTag = infoData.body.tags?.tags.map(t => t.tag) || [];
            const pagesRes = await fetch(`https://www.pixiv.net/ajax/illust/${illustId}/pages`, { headers: this.headers });
            const pagesData = await pagesRes.json() as PixivPagesResponse;
            if (pagesData.error || !pagesData.body || pagesData.body.length === 0) {
                debug(`[PixivAPI] Error al obtener páginas para ID: ${illustId}`);
                return null;
            }

            const downPixi = async (urlDown: string) => {
                const ctrlAbort = new AbortController(), ctrlTime = setTimeout(() => ctrlAbort.abort(), 4_000);
                try {
                    const rawPic = await axios.get<ArrayBuffer>(urlDown, { headers: this.headers, httpAgent: Proxy, httpsAgent: Proxy, signal: ctrlAbort.signal, responseType: 'arraybuffer' });
                    return Buffer.from(rawPic.data);
                } catch { return null }
                finally { clearTimeout(ctrlTime); }
            };

            const maxImages = Math.min(pagesData.body.length, maxPics);
            const mDowns = pagesData.body.slice(0, maxImages).map(async (pic, i) => {
                const urlPic = pic.urls.regular || pic.urls.original;
                const dowPic = await downPixi(urlPic);
                if (!dowPic) return null;

                const ext = urlPic.split('.').pop() || 'jpg';
                return new AttachmentBuilder(dowPic, { name: `${illustId}_P${i}.${ext}` });
            });

            const results = await Promise.all(mDowns);
            if (results.includes(null)) return null;

            return {
                title: infoData.body.title || 'Pixiv Art',
                author: infoData.body.userName || 'Autor Desconocido',
                url: `https://www.pixiv.net/en/artworks/${illustId}`,
                arch: results as AttachmentBuilder[],
                sizePag: pagesData.body.length,
                isNSFW: isNsfwContent,
                fPic: infoData.body.illustType,
                isIA: infoData.body.aiType === 2,
                stats: { view: this.numShort(infoData.body.viewCount), comments: this.numShort(infoData.body.commentCount), likes: this.numShort(infoData.body.likeCount), guardados: this.numShort(infoData.body.bookmarkCount) },
                descripcion: infoData.body.description ? this.clenDesc(infoData.body.description) : undefined,
                tags: listTag.length > 0 ? this.buildTageo(listTag) : undefined,
            };

        } catch (e) {
            error(`[PixivAPI] Error interno al obtener ilustracion ${illustId}: ${e}`);
            return null;
        }
    }

    private static numShort(total?: number | null): string {
        if (!total) return "0";
        if (total >= 1_000_000_000) return `${(total / 1_000_000_000).toFixed(1)}B`;
        if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(1)}M`;
        if (total >= 1_000) return `${(total / 1_000).toFixed(1)}K`;
        return total.toString();
    }

    private static buildTageo(list: string[]) {
        const stgTags: string[] = [];
        list.forEach((tag) => stgTags.push(`[#${tag}](https://www.pixiv.net/tags/${tag})`));
        return stgTags.join(" ");
    }

    private static clenDesc(texto: string) {
        return texto
            .replace(/<\s*br\s*\/?\s*>/gi, '\n')
            .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/[ \t]+/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }
}

