import { Client, GuildTextBasedChannel } from "discord.js";
import { deleteBskyFollow, getGuildBSky, updateBskyLastPost } from "../../sys/DB-Engine/follows/blueSkya";
import { debug, error } from "../../sys/logging";
import { stillOn } from "../../sys/zGears/auxiliares";
import { outBGprocess } from "../../sys/zGears/newAux";


const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// ===================== Engine ===================== //
export async function bskyEngine(idGuilds: string[], cli: Client): Promise<void> {
    const kacheCh: Record<string, GuildTextBasedChannel | null> = {}; // Kche
    const depurBD = async (guildy: string, idBDpos: number, idDelKach: string) => { // BDelepa
        kacheCh[idDelKach] = null;
        try {
            await deleteBskyFollow({ gremio: guildy, id: idBDpos });
            debug(`Borrando de la BD el Blueskya con ID: ${idBDpos} del server: ${guildy}`, "BG.bskyFollow");
        } catch (e) { error(`Algo fallo en la BD ${e}`, "BG.bskyFollow"); }
    };

    for (const guild of idGuilds) {
        const dta = await getGuildBSky(guild);
        if (!dta || dta.length === 0) return;

        for (const bky of dta) { // work
            try {
                const idKch = `${bky.guild_id}-${bky.chanel}`;

                let chToSend: GuildTextBasedChannel | null = null
                if (idKch in kacheCh) { chToSend = kacheCh[idKch]; }
                else {
                    const chekSrvCh = await stillOn({ cli, chkGuiId: bky.guild_id, chkChID: bky.chanel });
                    if (!chekSrvCh.ok) {
                        if (chekSrvCh.erase) { await depurBD(bky.guild_id, bky.id, idKch); }
                        continue;
                    }

                    const ch = chekSrvCh.canale as GuildTextBasedChannel;
                    kacheCh[idKch] = ch;
                    chToSend = ch;
                }

                if (!chToSend) continue;

                await wait(100);
                await getFeed({ guild: bky.guild_id, ch: chToSend, lang: bky.lang, usrID: bky.bskyUserId, usrName: bky.bskyUserName, modo: bky.modo, lastPost: bky.lastPost }).catch(() => null);
            } catch (e) { error(`Fallo el bskyEngine ${e}`, "BG.bskyFollow") }
        }
    }
}

//========================================== apiGet ========================================== //
interface ApiData {
    usrID: string,
    usrName: string,
    modo: boolean,
    lastPost: string | null,
    lang: string | null,
    guild: string,
    ch: GuildTextBasedChannel
}

async function getFeed(dta: ApiData) {
    const modoGet = dta.modo ? "media" : "statuses";
    const urlGet = `https://api.fxbsky.app/2/profile/${dta.usrID}/${modoGet}?count=20&lang=es`;

    let getData: Response | null;
    try { getData = await fetch(urlGet, { method: 'GET' }) }
    catch (e: any) { error(`Fallo al obtener datos de ${dta.usrID}: ${e.message}`, "BG.bskyGetFeed"); return };
    if (!getData.ok) return;

    interface BSkyData { code?: number, results?: { id?: string, url?: string }[] };
    const datJson = await getData.json() as BSkyData;
    if (!datJson || datJson.code !== 200 || !datJson.results || datJson.results.length === 0) return;

    const bskyPosts: string[] = [];
    const lastIds = dta.lastPost?.split("#") ?? [];

    for (const pst of datJson.results) {
        if (pst.id && pst.url) {
            if (lastIds.includes(pst.id)) break;
            if (!dta.lastPost && bskyPosts.length >= 2) break;
            bskyPosts.push(pst.url)
        }
    }

    const topIds = datJson.results.slice(0, 4).map(r => r.id).filter(Boolean);
    const lastPosIDs = topIds.length ? topIds.join('#') : "noLastPost";

    await msgOutSend({ guild: dta.guild, ch: dta.ch, lang: dta.lang, bskyPosts, lastPosID: lastPosIDs, usrID: dta.usrID, usrName: dta.usrName }).catch(() => null);
}

// ========================================== outMsg ========================================== //
interface msgOutSendIn {
    guild: string,
    ch: GuildTextBasedChannel,
    lang: string | null,
    usrID: string,
    usrName: string,
    bskyPosts: string[],
    lastPosID: string,
}

async function msgOutSend(out: msgOutSendIn) {
    try {
        for (const exit of out.bskyPosts.reverse()) {
            const linTL = out.lang ? `${exit}/${out.lang}` : exit;
            await outBGprocess({ orgLink: exit, newLink: linTL, sujeto: out.usrName, ch: out.ch, service: "bsky.app", guild: out.guild, title: "post" }).catch((e: any) => { error(`Fallo en el envio del post Bsky. ${e.message}`, "BG.bskySend") });;
            await wait(100);
        }

        await updateBskyLastPost({ guild_id: out.guild, user_id: out.usrID, post_id: out.lastPosID });
    } catch (e: any) { error(e, "BG.bskySend") }
}
