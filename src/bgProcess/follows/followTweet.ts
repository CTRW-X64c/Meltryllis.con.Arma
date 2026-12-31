import { Client, GuildTextBasedChannel } from "discord.js"
import { deleteFollowTweet, followTweetonGuild, updateFollowTweet } from "../../sys/DB-Engine/follows/followTweet"
import { debug, error } from "../../sys/logging";
import { stillOn } from "../../sys/zGears/auxiliares";
import { outBGprocess } from "../../sys/zGears/newAux";
import { callPost } from "../../sys/zGears/_engineMeltApis";

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// ===================== Engine ===================== //
export async function initFolloX(guilds: string[], cli: Client): Promise<void> {
    const kacheCh: Record<string, GuildTextBasedChannel | null> = {};  // Kche
    const depurBD = async (guildy: string, idBDpos: number, idDelKach: string) => { // BDelepa
        kacheCh[idDelKach] = null;
        try {
            await deleteFollowTweet({ gremio: guildy, id: idBDpos });
            debug(`Borrando de la BD el X/Twitter con ID: ${idBDpos} del server: ${guildy}`, "BG.TwitterFollow");
        } catch (e) { error(`Algo fallo en la BD ${e}`, "BG.TwitterFollow"); }
    };

    for (const guild of guilds) {
        const dta = await followTweetonGuild(guild);
        if (!dta) continue;

        try { // work
            for (const twt of dta) {
                const idKch = `${twt.guild_id}-${twt.canal}`;

                let chToSend: GuildTextBasedChannel | null = null;
                if (idKch in kacheCh) { chToSend = kacheCh[idKch]; }
                else {
                    const chekSrvCh = await stillOn({ cli, chkGuiId: twt.guild_id, chkChID: twt.canal });
                    if (!chekSrvCh.ok) {
                        if (chekSrvCh.erase) { await depurBD(twt.guild_id, twt.id, idKch); }
                        continue;
                    }

                    const ch = chekSrvCh.canale as GuildTextBasedChannel;
                    kacheCh[idKch] = ch;
                    chToSend = ch;
                }

                if (!chToSend) continue;

                const lang = twt.lang ?? undefined, lastPosID = twt.lastPost ?? undefined;
                process({ ch: chToSend, guild: twt.guild_id, lang, xUser: twt.xUser, lastPosID, oMedia: twt.onlyMedia }).catch(() => null);
                await wait(150);
            }
        } catch (e) { error(`Fallo el checkTwitterFollow ${e}`, "BG.TwitterFollow") };
    };
};

// === msgSender === //
interface msgSendIn { ch: GuildTextBasedChannel, guild: string, lang?: string, xUser: string, lastPosID?: string, oMedia: boolean }
interface listok { lastPost: string, newLinks: string[] }
async function process(dta: msgSendIn) {
    const getFollows = await callPost<listok>({ set: { user: dta.xUser, isMedia: dta.oMedia, lPost: dta.lastPosID }, terminal: "twitter_follow" });
    if (!getFollows) return;
    if (!getFollows.newLinks.length) { debug(`[X-Follows]: No hay posts nuevos del User: ${dta.xUser} | Server ${dta.guild}`); return };

    for (const twt of getFollows.newLinks.reverse()) {
        const iswTL = dta.lang ? `${twt}/${dta.lang}` : twt;
        await outBGprocess({ orgLink: twt, newLink: iswTL, sujeto: `@${dta.xUser}`, ch: dta.ch, service: "x.com", guild: dta.guild, title: "tweet" })
            .catch((e: any) => { error(`[X-Follows]: Fallo en el envio del tweet. ${e.message}`, "BG.TwitterFollow") });
        await wait(100);
    };

    await updateFollowTweet(dta.guild, dta.ch.id, dta.xUser, getFollows.lastPost);
};
