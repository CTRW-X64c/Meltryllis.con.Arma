import { Client, GuildTextBasedChannel } from "discord.js";
import { deletePixi, guildPixiFollow, updatePixi } from "../../sys/DB-Engine/follows/PixivData";
import { debug, error } from "../../sys/logging";
import { stillOn } from "../../sys/zGears/auxiliares";
import { outBGprocess } from "../../sys/zGears/newAux";
import { newTimmerService } from "../../sys/zGears/_managerServices";

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// ============================================================== core ============================================================== //
interface apichek {
    id: number,
    ch: GuildTextBasedChannel,
    galleta: string,
    guild: string,
    pUser: string,
    pUserName: string,
    iOn: boolean,
    mOn: boolean,
    nOn: boolean,
    lastPost: {
        illust: string | null,
        manga: string | null,
        novel: string | null,
    }
}

export async function initPixivCheck(idGuilds: string[], cli: Client) {
    const galleta = process.env.PIXIV_COOKIE ? `PHPSESSID=${process.env.PIXIV_COOKIE}` : null;
    if (!galleta) {
        const disble = await newTimmerService("pixiv", 0, cli);
        error(`❌ No se encontro la cookie de Pixiv, ACCION: ${disble}`, "BG.PixivFollow");
        return;
    };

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
                await proccesData({ id: pixi.id, guild: pixi.guild_id, ch: chToSend, galleta, pUser: pixi.pixiUser, pUserName: pixi.pixiUserName, iOn: pixi.illustOn, mOn: pixi.mangaOn, nOn: pixi.novelOn, lastPost: { illust: pixi.lstPostIllust, manga: pixi.lstPostManga, novel: pixi.lstPostNovel } }).catch(() => null);
            } catch (e) { error(`Fallo el checkPixivFollow ${e}`, "BG.PixivFollow") }
        }
    }
}

// ============================================================== Prosses ============================================================== //
interface datApi {
    error: boolean;
    body: {
        illusts: Record<string, null>,
        manga: Record<string, null>,
        novels: Record<string, null>,
    }
}

async function proccesData(dta: apichek) {
    const url = `https://www.pixiv.net/ajax/user/${dta.pUser}/profile/all`
    const options = {
        headers: {
            'Referer': 'https://www.pixiv.net/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Cookie': dta.galleta
        }
    }

    let data: Response | null = null;
    try {
        data = await fetch(url, options)
        if (!data || data.status !== 200) return;
    } catch (e: any) { error(`Fallo el fetch de Pixis ${e.message}`, "BG.PixivFollow"); return };

    const dataJson = await data.json() as datApi;
    if (dataJson.error) return;

    const illusIds = Object.keys(dataJson.body.illusts || {});
    const mangaIds = Object.keys(dataJson.body.manga || {});
    const novelIds = Object.keys(dataJson.body.novels || {});

    let listas = { illusList: [] as string[], mangaList: [] as string[], novelList: [] as string[] };
    let newLastIds = { illust: "NoAsignado", manga: "NoAsignado", novel: "NoAsignado" };

    if (dta.iOn && illusIds.length > 0) {
        const illusLastIds = dta.lastPost.illust?.split("#") ?? [];
        for (let inv = illusIds.length - 1; inv >= 0; inv--) {
            const x = illusIds[inv];
            if (illusLastIds.includes(x)) break;
            if ((!dta.lastPost.illust || dta.lastPost.illust === "NoAsignado") && listas.illusList.length >= 2) break;
            const ilusURL = `https://www.pixiv.net/en/artworks/${x}`;
            listas.illusList.push(ilusURL)
        }
        newLastIds.illust = illusIds.slice(-4).reverse().join("#")
    }

    if (dta.mOn && mangaIds.length > 0) {
        const mangaLastIds = dta.lastPost.manga?.split("#") ?? [];
        for (let inv = mangaIds.length - 1; inv >= 0; inv--) {
            const x = mangaIds[inv];
            if (mangaLastIds.includes(x)) break;
            if ((!dta.lastPost.manga || dta.lastPost.manga === "NoAsignado") && listas.mangaList.length >= 2) break;
            const mangaURL = `https://www.pixiv.net/en/artworks/${x}`;
            listas.mangaList.push(mangaURL)
        }
        newLastIds.manga = mangaIds.slice(-4).reverse().join("#")
    }

    if (dta.nOn && novelIds.length > 0) {
        const novelLastIds = dta.lastPost.novel?.split("#") ?? [];
        for (let inv = novelIds.length - 1; inv >= 0; inv--) {
            const x = novelIds[inv];
            if (novelLastIds.includes(x)) break;
            if ((!dta.lastPost.novel || dta.lastPost.novel === "NoAsignado") && listas.novelList.length >= 2) break;
            const novelURL = `https://www.pixiv.net/en/artworks/${x}`;
            listas.novelList.push(novelURL)
        }
        newLastIds.novel = novelIds.slice(-4).reverse().join("#")
    }

    await sendPost({ gld: dta.guild, ch: dta.ch, pUser: dta.pUser, pUserName: dta.pUserName, postList: listas, lastIds: newLastIds }).catch(() => null);
}

// ============================================================== sndMSG ============================================================== //
interface outMsg {
    gld: string,
    ch: GuildTextBasedChannel,
    pUser: string,
    pUserName: string,
    postList: { illusList: string[], mangaList: string[], novelList: string[] },
    lastIds: { illust: string, manga: string, novel: string }
}

async function sendPost(out: outMsg) {
    try {
        if (out.postList.illusList.length === 0 && out.postList.mangaList.length === 0 && out.postList.novelList.length === 0) return;

        const outMsg = async (url: string, tipo: "t1" | "t2" | "t3") => {
            const tipoStr = tipo === "t1" ? `Post Ilustración` : (tipo === "t2" ? `Post Manga` : `Post Novela`)
            await outBGprocess({ orgLink: url, newLink: url, sujeto: out.pUserName, ch: out.ch, service: "pixiv.net", guild: out.gld, title: tipoStr }).catch((e: any) => { error(`Fallo el envio del Post Pixiv, ERROR: ${e.message},`, "BG.PixivFollow") });
        }

        if (out.postList.illusList.length > 0) {
            for (let inv = out.postList.illusList.length - 1; inv >= 0; inv--) {
                await wait(2_000);
                await outMsg(out.postList.illusList[inv], "t1")
            }
        };

        if (out.postList.mangaList.length > 0) {
            for (let inv = out.postList.mangaList.length - 1; inv >= 0; inv--) {
                await wait(2_000);
                await outMsg(out.postList.mangaList[inv], "t2")
            }
        };

        if (out.postList.novelList.length > 0) {
            for (let inv = out.postList.novelList.length - 1; inv >= 0; inv--) {
                await wait(2_000);
                await outMsg(out.postList.novelList[inv], "t3")
            }
        };

        await updatePixi(out.gld, out.pUser, out.lastIds.illust, out.lastIds.manga, out.lastIds.novel)

    } catch (e: any) { error(`Fallo al enviar el Post en pixivCheck: ${e.message}`, "BG.PixivFollow") }
}