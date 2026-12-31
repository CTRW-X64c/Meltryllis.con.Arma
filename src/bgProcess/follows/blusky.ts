import { Client, GuildTextBasedChannel } from "discord.js";
import { deleteBskyFollow, getGuildBSky, updateBskyLastPost } from "../../sys/DB-Engine/follows/blueSkya";
import { debug, error } from "../../sys/logging";
import { stillOn } from "../../sys/zGears/auxiliares";
import { outBGprocess } from "../../sys/zGears/newAux";
import { callPost } from "../../sys/zGears/_engineMeltApis";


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
                const lango = bky.lang ?? undefined, lstPosto = bky.lastPost ?? undefined;
                await process({ guild: bky.guild_id, ch: chToSend, lang: lango, usrID: bky.bskyUserId, usrName: bky.bskyUserName, modo: bky.modo, lstPost: lstPosto }).catch(() => null);
            } catch (e) { error(`Fallo el bskyEngine ${e}`, "BG.bskyFollow") }
        }
    }
}

// ========================================== outMsg ========================================== //
interface msgOutSendIn { guild: string, ch: GuildTextBasedChannel, lang?: string, usrID: string, usrName: string, lstPost?: string, modo: boolean };
interface listok { lastPost: string, newLinks: string[] };
async function process(out: msgOutSendIn) {
    try {
        const getFollows = await callPost<listok>({ set: { user: out.usrID, isMedia: out.modo, lPost: out.lstPost }, terminal: "basky_follow" });
        if (!getFollows) { error(`[Bsky-Follow]: Fallo el llamado de nuevos post. Server: ${out.guild} | User: ${out.usrID}`); return };
        if (!getFollows.newLinks.length) { debug(`[Bsky-Follow]: No hay posts nuevos del User: ${out.usrID} | Server ${out.guild}`); return };

        for (const exit of getFollows.newLinks.reverse()) {
            const linTL = out.lang ? `${exit}/${out.lang}` : exit;
            await outBGprocess({ orgLink: exit, newLink: linTL, sujeto: out.usrName, ch: out.ch, service: "bsky.app", guild: out.guild, title: "post" })
                .catch((e: any) => { error(`[Bsky-Follow]:Fallo en el envio del post Bsky. ${e.message}`, "BG.bskySend") });;
            await wait(100);
        }

        await updateBskyLastPost({ guild_id: out.guild, user_id: out.usrID, post_id: getFollows.lastPost });
    } catch (e: any) { error(e, "BG.bskySend") }
}
