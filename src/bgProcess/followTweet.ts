import { Client, GuildTextBasedChannel, MessageFlags, } from "discord.js"
import { deleteFollowTweet, getAllFollowTweet, updateFollowTweet } from "../sys/DB-Engine/links/followTweet"
import { debug, error } from "../sys/logging";
import { getGuildReplacementConfig } from "../sys/DB-Engine/links/Embed";
import { bskyEngine } from "./blusky";
import { stillOn } from "../sys/zGears/auxiliares";
import { urlProcess } from "../sys/embedding/embedingSwitch";
import localEmb from "../sys/embedding";

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function initFolloX(C: Client): Promise<void> {
    await wait(30_000);
    tweEngine(C)
}

// ===================== Engine ===================== //
export async function tweEngine(cli: Client): Promise<void> {
    try {
        const dta = await getAllFollowTweet();
        if (!dta) return;
        // Kche
        const kacheCh: Record<string, GuildTextBasedChannel | null> = {};
        // BDelepa
        const depurBD = async (guildy: string, idBDpos: number, idDelKach: string) => {
            kacheCh[idDelKach] = null;
            try {
                await deleteFollowTweet({ gremio: guildy, id: idBDpos });
                debug(`Borrando de la BD el X/Twitter con ID: ${idBDpos} del server: ${guildy}`, "BG.TwitterFollow");
            } catch (e) { error(`Algo fallo en la BD ${e}`, "BG.TwitterFollow"); }
        };
        // work
        for (const X of dta) {
            const { id, guild_id, canal, xUser, lastPost, lang, onlyMedia } = X;
            const idKch = `${guild_id}-${canal}`;

            let chToSend: GuildTextBasedChannel | null = null;
            if (idKch in kacheCh) { chToSend = kacheCh[idKch]; }
            else {
                const chekSrvCh = await stillOn({ cli, chkGuiId: guild_id, chkChID: canal });
                if (!chekSrvCh.ok) {
                    if (chekSrvCh.erase) { await depurBD(guild_id, id, idKch); }
                    continue;
                }

                const ch = chekSrvCh.canale as GuildTextBasedChannel;
                kacheCh[idKch] = ch;
                chToSend = ch;
            }

            if (!chToSend) continue;

            const newPost = await getting({ gremio: guild_id, userX: xUser, typeUserX: onlyMedia, lPost: lastPost });
            if (!newPost) { continue }

            msgSend({ ch: chToSend, guild: guild_id, tl: lang, xUser, lisTweets: newPost.lisTweets, lastPosID: newPost.lastPosID }).catch(() => null)
            await wait(150)
        }
    } catch (e) { error(`Fallo el checkTwitterFollow ${e}`, "BG.TwitterFollow") }
    await bskyEngine(cli)
}

// === msgSender === //
interface msgSendIn { ch: GuildTextBasedChannel, guild: string, tl: string | null, xUser: string, lisTweets: string[]; lastPosID: string; }
async function msgSend(dta: msgSendIn) {
    const gConf = await getGuildReplacementConfig(dta.guild)
    const remp = localEmb.getParam(gConf);

    for (const twt of dta.lisTweets.reverse()) {
        const iswTL = dta.tl ? `${twt}/${dta.tl}` : twt;
        const proccess = await urlProcess({ oURL: iswTL, domain: "x.com", isCallInt: true, gConf, remp, guild: dta.guild })
        if (proccess.ok) {
            try {
                if (proccess.fix) {
                    const msgEmb = await dta.ch.send({ content: `> ## Nuevo [tweet](${proccess.fix}) de @${dta.xUser}` }).catch(() => null);
                    await wait(3_000);

                    if (msgEmb && msgEmb.embeds.length === 0) {
                        let freshMsg = dta.ch.messages.cache.get(msgEmb.id) ?? await dta.ch.messages.fetch(msgEmb.id).catch(() => null);
                        if (!freshMsg) continue;
                        if (freshMsg.embeds.length > 0) continue;

                        let embOk = false;
                        for (let att = 1; att <= 2; att++) {
                            await freshMsg.edit({ content: "⏳" }).catch(() => null);
                            await wait(2_000 * att);

                            await freshMsg.edit({ content: `> ## Nuevo [tweet](${proccess.fix}) de @${dta.xUser}` }).catch(() => null);
                            await wait(3_000 * att);

                            freshMsg = await freshMsg.channel.messages.fetch(freshMsg.id).catch(() => null);

                            if (!freshMsg) break;
                            if (freshMsg.embeds.length > 0) { embOk = true; break }
                        }

                        if (freshMsg && !embOk) {
                            await freshMsg.edit({ content: `> ## Nuevo [tweet](${proccess.fix}) de @${dta.xUser} \n \'Fallo embeding, mandando link original!\'` }).catch(() => null);
                        }
                    }
                } else if (proccess.pack) {
                    const slog = Object.values(proccess.pack[0])[0];
                    const sMSg = dta.ch.send({ components: slog.components, files: slog.files, flags: MessageFlags.IsComponentsV2 })
                    if (!sMSg) dta.ch.send({ content: `> ## Nuevo [tweet](${proccess.fix}) de @${dta.xUser} \n \'Fallo embeding, mandando link original!\'` })
                }
            } catch { dta.ch.send({ content: `> ## Nuevo [tweet](${proccess.fix}) de @${dta.xUser} \n \'Fallo embeding, mandando link original!\'` }) }
        } else { dta.ch.send({ content: `> ## Nuevo [tweet](${proccess.fix}) de @${dta.xUser} \n \'Fallo embeding, mandando link original!\'` }) }
        await wait(100);
    }

    await updateFollowTweet(dta.guild, dta.ch.id, dta.xUser, dta.lastPosID);
}

// === apiSolver === //
interface todoInt { gremio: string, userX: string, typeUserX: boolean, lPost: string | null }
async function getting(dta: todoInt): Promise<{ lisTweets: string[]; lastPosID: string; } | null> {
    try {
        const typePostGet = dta.typeUserX ? "media" : "statuses";
        let resFetch: Response | null = null, att = 0
        while (!resFetch) {
            if (att >= 5) { debug(`Fallo el fetch a ${dta.userX}`, "BG.TwitterFollow"); return null; }
            const response = await fetch(`https://api.fxtwitter.com/2/profile/${dta.userX}/${typePostGet}?count=15`, { method: 'GET' }).catch(() => null);
            if (response && response.ok) resFetch = response;
            await wait(50)
            att++
        }

        if (!resFetch || !resFetch.ok) { return null; }

        interface tweetData { code?: number, results?: { id?: string, url?: string }[] };
        const data = await resFetch.json() as tweetData;
        if (!data || data.code !== 200 || !data.results || data.results.length === 0) {
            error(`Error en el fetch a @${dta.userX} del gremio: ${dta.gremio}`, "BG.TwitterFollow");
            return null;
        }

        const lisTweets: string[] = [];
        const ids = dta.lPost?.split("#") ?? [];

        for (const x of data.results) {
            if (x.url && x.id) {
                if (ids.includes(x.id)) break;
                if (!dta.lPost && lisTweets.length >= 2) break;
                lisTweets.push(x.url);
            }
        }

        const topIds = data.results.slice(0, 4).map(r => r.id).filter(Boolean);
        const lastPosID = topIds.length ? topIds.join('#') : "noLastPost";

        debug(`Se termino de verificar los post de: ${dta.userX} del gremio: ${dta.gremio}`, "BG.TwitterFollow")
        return { lisTweets, lastPosID };

    } catch (e: any) {
        error(`Error al processar el follow del gremio: ${dta.gremio} | User: ${dta.userX} | Error: ${e.message}`, "BG.TwitterFollow");
        return null;
    }
}
