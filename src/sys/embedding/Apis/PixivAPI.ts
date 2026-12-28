// src/sys/embedding/Apis/PixivAPI.ts
import { MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, ContainerBuilder, SeparatorSpacingSize, TextDisplayBuilder, GuildTextBasedChannel, ButtonBuilder, ButtonStyle, SectionBuilder } from "discord.js";
import { ApiHandler, inParam, outResult } from "../embedingSwitch"
import { error } from "../../logging";
import emojis from '../../../../adds/otros/emojis.json'
import { callExtractor } from "../../zGears/_engineMeltApis";
import urlStatusManager from "../domainChecker";

// ================================= APi: Pixiv Meltrys ================================= //
export class apiPixivCustom implements ApiHandler {
    name = "PixivMeltrys";

    isAvailable(): boolean { return urlStatusManager.getActiveUrl("MelApi") ? true : false; }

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

        const pixivData = await callExtractor<pixiv>("pixiv", { id: match });
        if (!pixivData.ok || !pixivData.data || pixivData.files.length === 0) return { ok: false };
        if (pixivData.data.fPic === 2) return { ok: false };

        if (ch) {
            const isChannelNSFW = ch.isThread() ? ch.parent?.nsfw : ch.nsfw;
            if (pixivData.data.isNSFW && !isChannelNSFW) {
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

            let desc = `> ${emojis.int.user} [${pixivData.data.author}](https://www.pixiv.net/users/${pixivData.data.userID})`;
            const postDate = pixivData.data.postDate ? `${emojis.pipe} ${pixivData.data.postDate}` : ""
            if (pixivData.data.stats) {
                desc += `\n> ${emojis.int.like} **${pixivData.data.stats.likes}** ${emojis.pipe} ${emojis.int.see} **${pixivData.data.stats.view}** ${emojis.pipe} ${emojis.int.comento} **${pixivData.data.stats.comments}** ${emojis.pipe} ${emojis.int.bookmarks} **${pixivData.data.stats.guardados}** ${postDate}`;
            }

            if (pixivData.data.numPages > 10) { desc += `\n> ${emojis.msc.gallery} **Mostrando 10 de ${pixivData.data.numPages} imagenes!**`; }
            else { desc += `\n> ${emojis.msc.gallery} **Galeria de ${pixivData.data.numPages === 1 ? 'una imagen!' : `${pixivData.files.length} imagenes`}**`; }

            if (pixivData.data.isIA) desc += `\n> ${emojis.msc.bot} **Esta galeria esta marcada como generada por IA**`;

            let midleTxt: string | undefined = undefined;
            if (pixivData.data.title) midleTxt = `**${pixivData.data.title}**`
            if (pixivData.data.descripcion) midleTxt += "\n\n" + (pixivData.data.descripcion.length > 2500 ? pixivData.data.descripcion.slice(0, 2500) : pixivData.data.descripcion);
            if (pixivData.data.tags) midleTxt += "\n\n" + pixivData.data.tags;

            pixivData.files.forEach((file) => { gallegry.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${file.name}`)); });

            const container = new ContainerBuilder();
            const parte = new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
            if (pMsg.intCall) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> ## Nuevo Post de @${pixivData.data.author}`)).addSeparatorComponents(parte);
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(desc)).setAccentColor(0x0096FA).setSpoiler(spoiler).addSeparatorComponents(parte);

            if (midleTxt) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(midleTxt));
            if (gallegry.items.length > 0) container.addSeparatorComponents(parte).addMediaGalleryComponents(gallegry);
            const addEndTxt = new SectionBuilder()
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emojis.logos.pixiv} Pixiv • by Meltryllis Api`))
                .setButtonAccessory(new ButtonBuilder().setLabel("URL Post").setURL(pixivData.data.url).setStyle(ButtonStyle.Link));
            container.addSeparatorComponents(parte).addSectionComponents(addEndTxt);

            components.push(container);
            return { ok: true, pack: { components, files: pixivData.files, isV2: true } };

        } catch (e) {
            error(`[apiPixivCustom] Error al enviar embeds: ${e}`);
            return { ok: false };
        }
    }
}

// ================================= Pixiv Process ================================= //
interface pixiv {
    title: string;
    author: string;
    userID: string;
    url: string;
    numPages: number;
    isNSFW: boolean;
    fPic: number;
    isIA: boolean;
    stats: { view: string; comments: string; likes: string; guardados: string };
    descripcion?: string;
    tags?: string;
    postDate?: string;
}

