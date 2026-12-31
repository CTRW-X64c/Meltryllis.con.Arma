import { Client, GuildTextBasedChannel } from "discord.js";
import { deletePixi, guildPixiFollow, updatePixi } from "../../sys/DB-Engine/follows/PixivData";
import { debug, error } from "../../sys/logging";
import { stillOn } from "../../sys/zGears/auxiliares";
import { outBGprocess } from "../../sys/zGears/newAux";
import { callPost } from "../../sys/zGears/_engineMeltApis";

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// ============================================================== core ============================================================== //
export async function initPixivCheck(idGuilds: string[], cli: Client) {
    const kacheCh: Record<string, GuildTextBasedChannel | null> = {}; // kche
    const depurBD = async (guildy: string, idBDpos: number, idDelKach: string) => { // BDelepa
        kacheCh[idDelKach] = null;
        try {
            await deletePixi({ gldPi: guildy, idPi: idBDpos });
            debug(`Borrando de la BD el Pixiv con ID: ${idBDpos} del server: ${guildy}`, "BG.PixivFollow");
        } catch (e) { error(`Algo fallo en la BD ${e}`, "BG.PixivFollow"); }
    };

    for (const pGuild of idGuilds) {
        const data = await guildPixiFollow(pGuild)
        if (!data || data.length === 0) continue;

        for (const pixi of data) { // work
            try {
                const idKch = `${pixi.guild_id}-${pixi.chGuild}`;

                let chToSend: GuildTextBasedChannel | null = null;
                if (idKch in kacheCh) { chToSend = kacheCh[idKch]; }
                else {
                    const chekSrvCh = await stillOn({ cli, chkGuiId: pixi.guild_id, chkChID: pixi.chGuild });
                    if (!chekSrvCh.ok) {
                        if (chekSrvCh.erase) { await depurBD(pixi.guild_id, pixi.id, idKch); }
                        continue;
                    }

                    const ch = chekSrvCh.canale as GuildTextBasedChannel;
                    kacheCh[idKch] = ch;
                    chToSend = ch;
                }

                if (!chToSend) continue;

                await wait(300);
                await process({
                    ch: chToSend, gld: pixi.guild_id, pUser: pixi.pixiUser, pUserName: pixi.pixiUserName,
                    illust: { on: pixi.illustOn, lst: pixi.lstPostIllust ?? undefined },
                    manga: { on: pixi.mangaOn, lst: pixi.lstPostManga ?? undefined },
                    novel: { on: pixi.novelOn, lst: pixi.lstPostNovel ?? undefined }
                }).catch(() => null);
            } catch (e) { error(`Fallo el checkPixivFollow ${e}`, "BG.PixivFollow") }
        };
    };
};


// ============================================================== sndMSG ============================================================== //
interface outMsg {
    gld: string,
    ch: GuildTextBasedChannel,
    pUser: string,
    pUserName: string,
    illust: { on: boolean, lst?: string },
    manga: { on: boolean, lst?: string },
    novel: { on: boolean, lst?: string }
}

interface pixget {
    illust: { news: string[], lastIds: string };
    manga: { news: string[], lastIds: string };
    novel: { news: string[], lastIds: string };
}

async function process(out: outMsg) {
    try {
        const getFollows = await callPost<pixget>({ set: { user: out.pUser, onIllust: out.illust.on, illust: out.illust.lst, onManga: out.manga.on, manga: out.manga.lst, onNovel: out.novel.on, novel: out.novel.lst }, terminal: "pixiv_follow" });
        if (!getFollows) { error(`[Pixiv Follow]: Fallo el llamado de nuevos post. Server: ${out.gld} | User: ${out.pUser}`); return };

        const outMsg = async (url: string, tipo: "t1" | "t2" | "t3") => {
            const tipoStr = tipo === "t1" ? `Post Ilustración` : (tipo === "t2" ? `Post Manga` : `Post Novela`)
            await outBGprocess({ orgLink: url, newLink: url, sujeto: out.pUserName, ch: out.ch, service: "pixiv.net", guild: out.gld, title: tipoStr })
                .catch((e: any) => { error(`Fallo el envio del Post Pixiv, ERROR: ${e.message},`, "BG.PixivFollow") });
        };

        if (getFollows.illust.news.length > 0) {
            for (const A1 of getFollows.illust.news.reverse()) {
                await wait(2_000);
                await outMsg(A1, "t1")
            }
        };

        if (getFollows.manga.news.length > 0) {
            for (const A2 of getFollows.manga.news.reverse()) {
                await wait(2_000);
                await outMsg(A2, "t2")
            }
        };

        if (getFollows.novel.news.length > 0) {
            for (const A3 of getFollows.novel.news.reverse()) {
                await wait(2_000);
                await outMsg(A3, "t3")
            }
        };

        await updatePixi(out.gld, out.pUser, getFollows.illust.lastIds, getFollows.manga.lastIds, getFollows.novel.lastIds).catch(() => null);
    } catch (e: any) { error(`Fallo al enviar el Post en pixivCheck: ${e.message}`, "BG.PixivFollow") };
};