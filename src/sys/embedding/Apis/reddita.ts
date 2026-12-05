// src/sys/embedding/Apis/reddita.ts
import { ButtonBuilder, ButtonStyle, ContainerBuilder, GuildTextBasedChannel, MediaGalleryBuilder, MediaGalleryItemBuilder, SectionBuilder, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder } from "discord.js";
import { ApiHandler, inParam, outResult } from "../embedingSwitch"
import { callExtractor } from "./_engineMeltApis";
import emojis from '../../../../adds/otros/emojis.json'
import urlStatusManager from "../domainChecker";

// ================================= APi: Reddit Meltrys ================================= //

export class redditMeltrys implements ApiHandler {
    name = "redditMeltrys";

    isAvailable(): boolean {
        const tst = urlStatusManager.getActiveUrl("MelApi");
        return !!tst;
    }

    isDomain(domain: string): boolean { return /(^|:\/\/|\.)reddit.com/.test(domain); }
    async guildChk(domain: string, guildConfigs: Map<string, any>): Promise<boolean> {
        if (!domain) return false;
        const aDom = "Meltrys.Reddit", albe = guildConfigs.get(aDom);
        if (albe && albe.enabled === false) return false;
        return true;
    }

    public async process(pMsg: inParam): Promise<outResult> {
        const ch: GuildTextBasedChannel | null = (pMsg.message && !pMsg.message.channel.isDMBased()) ? pMsg.message.channel : null;
        if (ch) await ch.sendTyping();

        const dta = await callExtractor<reddit>("reddit", { id: pMsg.url });
        if (!dta || !dta.data) return { ok: false }

        if (ch) {
            const chNSFW = ch.isThread() ? ch.parent?.nsfw : ch.nsfw;
            if (dta.data.is18Pin && !chNSFW) {
                const delN = await pMsg.message!.reply({
                    content: `⚠️ Por normas de Discord nuestra API no publica contenido NSFW en canales no NSFW!! \nUsando metodo externo...`,
                    allowedMentions: { repliedUser: false }
                });
                setTimeout(async () => { await delN.delete() }, 10_000);
                return { ok: false };
            }
        }

        const spoiler = pMsg.isSpoiler === true;
        const itemPack: ContainerBuilder[] = []

        let text = `> ### ${dta.data.title}`, toptxt = "";
        if (dta.data.desc) {
            const outtT = dta.data.desc.length > 2500 ? dta.data.desc.slice(0, 2500) : dta.data.desc;
            text += ("\n\n" + outtT);
        }
        // === //
        toptxt += dta.data.autor ? (`### Publicado por ${dta.data.autor} en ${dta.data.from}`) : (`### Publicado en ${dta.data.from}`);
        const stats = `${dta.data.score.isUP ? emojis.int.up : emojis.int.down} ${dta.data.score.workNum} ${emojis.pipe} ${emojis.int.yy} ${dta.data.score.ratio}% ${emojis.pipe} ${emojis.int.comento} ${dta.data.score.comentos}`
        if (dta.data.score) toptxt += ("\n" + `**${stats}**`);
        const BottomTxt = `${emojis.logos.reddit} *** Reddit Gallery • by Meltryllis Api *** `;
        // === //
        const parte = new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
        const gallery = new MediaGalleryBuilder(), galleryExt = new MediaGalleryBuilder();
        if (dta.data.media && dta.data.media.length > 0) {
            const urls = dta.data.media;
            const firstTen = urls.slice(0, 10);
            for (const url of firstTen) {
                gallery.addItems(new MediaGalleryItemBuilder().setURL(url));
            }
            if (urls.length > 10) {
                const remaining = urls.slice(10);
                for (const url of remaining) {
                    galleryExt.addItems(new MediaGalleryItemBuilder().setURL(url));
                }
            }
        }

        const box = new ContainerBuilder();
        const inCall = `> ## Nuevo post en Reddit ${dta.data.from ? ` de ${dta.data.from}` : ""}` + (pMsg.isSpoiler ? "\n NSFW POST EN CANAL NO NSFW" : "");
        const endChunk = new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(BottomTxt)).setButtonAccessory(new ButtonBuilder().setLabel("URL Post").setURL(dta.data.url).setStyle(ButtonStyle.Link));
        // dataComp
        if (pMsg.intCall) box.addTextDisplayComponents(new TextDisplayBuilder().setContent(inCall)).addSeparatorComponents(parte);
        if (dta.data.from) box.addTextDisplayComponents(new TextDisplayBuilder().setContent(toptxt)).addSeparatorComponents(parte)
        box.addTextDisplayComponents(new TextDisplayBuilder().setContent(text)).addSeparatorComponents(parte);
        box.addMediaGalleryComponents(gallery);
        if (galleryExt.items.length > 0) { box.addSeparatorComponents(parte).addTextDisplayComponents(new TextDisplayBuilder().setContent("> **Galeria parte 2**")).addMediaGalleryComponents(galleryExt) }
        box.addSeparatorComponents(parte).addSectionComponents(endChunk).setAccentColor(0xFF4500).setSpoiler(spoiler)

        itemPack.push(box);

        return { ok: true, pack: { components: itemPack, isV2: true } }
    }
}

interface reddit {
    exitPostId: string;
    title: string;
    desc?: string;
    from?: string;
    autor?: string;
    url: string;
    score: { isUP: boolean; workNum: string; ratio: string; comentos: string };
    is18Pin: boolean;
    media: string[];
}
