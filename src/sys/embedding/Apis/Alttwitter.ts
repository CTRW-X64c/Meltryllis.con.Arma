// src/sys/embedding/Apis/PixivAPI.ts
import { AttachmentBuilder, GuildTextBasedChannel, MediaGalleryBuilder, MediaGalleryItemBuilder, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, ThumbnailBuilder, SectionBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { ApiHandler, inParam, outResult } from "../embedingSwitch"
import { error } from "../../logging";
import emojis from '../../../../adds/otros/emojis.json'
import { callExtractor } from "./_engineMeltApis";
import urlStatusManager from "../domainChecker";

// ================================= APi: xTwitter Meltrys ================================= //

export class xTwitterCustom implements ApiHandler {
    name = "xTwitterMeltrys";

    isAvailable(): boolean {
        const tst = urlStatusManager.getActiveUrl("MelApi");
        return !!tst;
    }

    isDomain(domain: string): boolean { return /(^|:\/\/|\.)(x|twitter)\.com/.test(domain); }
    async guildChk(domain: string, guildConfigs: Map<string, any>): Promise<boolean> {
        if (!domain) return false;
        const aDom = "Meltrys.xTwitter", albe = guildConfigs.get(aDom);
        if (!albe || (albe && albe.enabled === false)) return false;
        return true;
    }

    public async process(pMsg: inParam): Promise<outResult> {
        const match = pMsg.url.match(/(?:twitter\.com|x\.com)\/\w+\/status\/(\d+)/i);
        if (!match) return { ok: false };
        const xId = match[1];
        // Typing
        const ch: GuildTextBasedChannel | null = (pMsg.message && !pMsg.message.channel.isDMBased()) ? pMsg.message.channel : null;
        if (ch) await ch.sendTyping();
        // url para
        const matchLang = pMsg.url.match(/(?:twitter\.com|x\.com)\/\w+\/status\/\d+.*?\/([a-z]+)(?:\/|$)/i);
        const lang = matchLang ? matchLang[1].toLowerCase() : undefined;
        const iLang = (lang && lang.length === 2) ? lang : undefined;
        const wQuote = (pMsg.url.endsWith("/q") || pMsg.url.endsWith("/Q")) ? false : true;
        const mosaic = (pMsg.url.endsWith("/m") || pMsg.url.endsWith("/M")) ? true : false;
        const spoiler = pMsg.isSpoiler === true;
        // get dta
        const xData = await callExtractor<twitter>("twitter", { id: xId, mosaic: mosaic, tlLang: iLang });
        if (!xData || !xData.data) return { ok: false };
        if (!xData.data.hasMedias && !xData.data.tweetDesc) return { ok: false };
        try {
            const files: AttachmentBuilder[] = [], components: ContainerBuilder[] = [];
            // Formato plano
            const pip = emojis.pipe
            const statStrin = `${emojis.int.like}: ${xData.data.stats.likes} ${pip} ${emojis.int.bookmarks}: ${xData.data.stats.mark} ${pip} ${emojis.int.rtweet}: ${xData.data.stats.rTwets} ${pip} ${emojis.int.comento}: ${xData.data.stats.resp} ${pip} ${emojis.int.see}: ${xData.data.stats.views}`
            const TopTxt = `### ${emojis.int.user} ${xData.data.userName.length > 20 ? xData.data.userName.slice(0, 20) + `...` : xData.data.userName} \n[@${xData.data.showName}](https://x.com/${xData.data.showName}) ${xData.data.datePost ? ` **|** ${xData.data.datePost}` : ""} \n${statStrin}`
            const BottomTxt = `${emojis.logos.twitter} ***X|Twitter • by Meltryllis Api *** `;
            // originalMedia
            const gallegry = new MediaGalleryBuilder(), gallegryExt = new MediaGalleryBuilder();
            const GalBuildMas = xData.data.kchMedia.dtaMedia;
            if (GalBuildMas.length > 0) {
                const fPart = GalBuildMas.slice(0, 10);
                for (const XRa of fPart) {
                    if (XRa.file) {
                        gallegry.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${XRa.file.name}`));
                        files.push(XRa.file)
                    }
                    else { gallegry.addItems(new MediaGalleryItemBuilder().setURL(XRa.url)) }
                }
                // add 2da prt
                if (GalBuildMas.length > 10) {
                    const sPart = GalBuildMas.slice(10, 20);
                    for (const XRb of sPart) {
                        if (XRb.file) {
                            gallegryExt.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${XRb.file.name}`));
                            files.push(XRb.file)
                        } else { gallegryExt.addItems(new MediaGalleryItemBuilder().setURL(XRb.url)) }
                    }
                }
            }
            // === QuoMedia == //
            const gallegryQuo = new MediaGalleryBuilder(), gallegryQuoExt = new MediaGalleryBuilder();
            const GalBuildQuo = xData.data.tQuote?.kchMedia.dtaMedia ?? [];
            if (GalBuildQuo.length > 0) {
                const fPart = GalBuildQuo.slice(0, 10);
                for (const XTa of fPart) {
                    if (XTa.file) {
                        gallegryQuo.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${XTa.file.name}`));
                        files.push(XTa.file)
                    }
                    else { gallegryQuo.addItems(new MediaGalleryItemBuilder().setURL(XTa.url)) }
                }
                // add 2da prt
                if (GalBuildQuo.length > 10) {
                    const sPart = GalBuildQuo.slice(10, 20);
                    for (const XTb of sPart) {
                        if (XTb.file) {
                            gallegryQuoExt.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${XTb.file.name}`));
                            files.push(XTb.file)
                        } else { gallegryQuoExt.addItems(new MediaGalleryItemBuilder().setURL(XTb.url)) }
                    }
                }
            }
            //Topinfo
            const topChunk = new SectionBuilder().setThumbnailAccessory(new ThumbnailBuilder({ media: { url: xData.data.avatarPic } })).addTextDisplayComponents(new TextDisplayBuilder()
                .setContent(TopTxt + (xData.data.kchMedia.overFile ? `\nEn galerías con más de 5 videos puede mostrarse mal o no cargar!!` : "")));
            // ensambler
            const parte = new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
            const container = new ContainerBuilder();
            if (pMsg.intCall) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> ## Nuevo Post de @${xData.data.showName}`)).addSeparatorComponents(parte);
            container.addSectionComponents(topChunk);
            if (xData.data.tweetDesc) { container.addTextDisplayComponents(new TextDisplayBuilder().setContent(xData.data.tweetDesc)) };
            if (gallegry.items.length > 0) container.addMediaGalleryComponents(gallegry);
            if (gallegryExt.items.length > 0) container.addMediaGalleryComponents(gallegryExt);
            // txtQue
            const quoteDta = xData.data.tQuote
            if (wQuote && quoteDta) {
                let outTxtQuote: string | undefined = undefined;
                const qDate = quoteDta.datePost ? ` **|** ${quoteDta.datePost}` : "";
                if (quoteDta.author || quoteDta.url || quoteDta.txt) {
                    const quoUser = quoteDta.name ? (quoteDta.name.length > 28 ? quoteDta.name.slice(0, 25) + `...` : quoteDta.name) : "Usuario desconocido!!";
                    const quoUrl = ((quoteDta.url && quoteDta.author) ? `\n[@${quoteDta.author}](https://x.com/${quoteDta.author})` : `\nURL no encontrada!`) + qDate
                    const citTxt = xData.data.tQuote?.txt ?? "";
                    const staQuo = `${emojis.int.like}: ${quoteDta.stats.likes} ${pip} ${emojis.int.bookmarks}: ${quoteDta.stats.mark} ${pip} ${emojis.int.rtweet}: ${quoteDta.stats.rTwets} ${pip} ${emojis.int.comento}: ${quoteDta.stats.resp} ${pip} ${emojis.int.see}: ${quoteDta.stats.views}`
                    outTxtQuote = `${`### Citado: ${emojis.int.user} ${quoUser} ${quoUrl} \n${staQuo}`} \n\n${citTxt}`;
                }
                if (outTxtQuote) {
                    const quoTop = new SectionBuilder().setThumbnailAccessory(new ThumbnailBuilder({ media: { url: quoteDta.avtrPic } })).addTextDisplayComponents(new TextDisplayBuilder().setContent(outTxtQuote));
                    container.addSeparatorComponents(parte).addSectionComponents(quoTop);
                }
                if (gallegryQuo.items.length > 0) { container.addMediaGalleryComponents(gallegryQuo); }
                if (gallegryQuoExt.items.length > 0) { container.addMediaGalleryComponents(gallegryQuoExt); }
            };
            // close
            const postBtn = new ButtonBuilder().setLabel("URL Post").setURL(xData.data.urlPost).setStyle(ButtonStyle.Link);
            const endChunk = new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(BottomTxt)).setButtonAccessory(postBtn);
            container.addSeparatorComponents(parte).addSectionComponents(endChunk).setAccentColor(0x000055).setSpoiler(spoiler);

            components.push(container);
            // === filesitos === //
            return { ok: true, pack: { files: files, components: components, isV2: true } }

        } catch (e) {
            error(`[xTwitterCustom] Error al enviar:`);
            return { ok: false };
        }
    }
}

// ================================= xTwitter Process ================================= //
interface mediosDta { dtaMedia: { url: string; file?: AttachmentBuilder }[], overFile: boolean };
interface twitter {
    platform: "twitter";
    urlPost: string;
    showName: string;
    userName: string;
    stats: { likes: string, rTwets: string, resp: string, views: string, mark: string };
    tweetDesc?: string;
    avatarPic: string;
    hasMedias: boolean;
    datePost: string;
    kchMedia: mediosDta;
    tQuote?: {
        txt?: string, author?: string, url?: string, name?: string, avtrPic: string,
        kchMedia: mediosDta,
        stats: { likes: string, rTwets: string, resp: string, views: string, mark: string },
        datePost: string | undefined
    } | undefined;
}
