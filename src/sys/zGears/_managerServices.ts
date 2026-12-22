// sc/sys/_managerServices.ts
import { Client } from "discord.js";
import { error, info, warn } from "../logging";
import getPool from "../DB-Engine/database";
// == Follows Init == //
import { preLoadYT } from "../DB-Engine/follows/Youtube";
import { startYoutubeService } from "../../bgProcess/follows/youtubeCheck";
import { preLoadDex } from "../DB-Engine/follows/Mangadex";
import { startMangadexChecker } from "../../bgProcess/follows/mangadexChek";
import { preLoadReddit } from "../DB-Engine/follows/Reddit";
import { startRedditChecker } from "../../bgProcess/follows/redditCheck";
import { preLoadFollowTweet } from "../DB-Engine/follows/followTweet";
import { initFolloX } from "../../bgProcess/follows/followTweet";
import { preLoadBsky } from "../DB-Engine/follows/blueSkya";
import { bskyEngine } from "../../bgProcess/follows/blusky";
import { preLoadPixi } from "../DB-Engine/follows/PixivData";
import { initPixivCheck } from "../../bgProcess/follows/pixivCheck";

// ====== caso de añadir mas serv ====== //
const vServices = ["youtube", "mangadex", "reddit", "twitter", "basky", "pixiv"];
export type chkServices = "youtube" | "mangadex" | "reddit" | "twitter" | "basky" | "pixiv";

async function initLoaders(guildsId: string[]) {
    try {
        await Promise.all([
            preLoadDex(guildsId).catch((e) => error(`_engineMeltApis: Fallo Mangadex Preload, Error: ${e.message}`)),
            preLoadReddit(guildsId).catch((e) => error(`_engineMeltApis: Fallo Reddit Preload, Error: ${e.message}`)),
            preLoadFollowTweet(guildsId).catch((e) => error(`_engineMeltApis: Fallo FollowTweet Preload, Error: ${e.message}`)),
            preLoadBsky(guildsId).catch((e) => error(`_engineMeltApis: Fallo Bluesky Preload, Error: ${e.message}`)),
            preLoadYT(guildsId).catch((e) => error(`_engineMeltApis: Fallo Youtube Preload, Error: ${e.message}`)),
            preLoadPixi(guildsId).catch((e) => error(`_engineMeltApis: Fallo Pixiv Preload, Error: ${e.message}`))
        ]);
    } catch (e: any) { error(`Fallos initLoaders ${e.message}`) }
}

// =========================== MasterFollows =========================== //
const timSrv = new Map<chkServices, NodeJS.Timeout>()
const minTim = 5, defaulTim = 15;
const turnStr = (str: string): undefined | chkServices => {
    const test = str.trim().toLowerCase();
    if (vServices.includes(test)) return test as chkServices;
    return undefined;
};

function runService(srv: chkServices, time: number, client: Client) {
    const hasTimm = timSrv.get(srv)
    if (hasTimm) {
        clearInterval(hasTimm);
        timSrv.delete(srv)
    }

    if (time === 0) {
        timSrv.delete(srv);
        info(`[_managerServices]: El servicio ${srv} ha sido desactivado`);
        return;
    };

    const runTask = () => { masterFollows(srv, client).catch((e: any) => { error(`[_managerServices]: Serv: ${srv} Error: ${e.message}`); }); };
    runTask();

    const t = time * (60 * 1_000);
    const runSrv = setInterval(runTask, t);
    timSrv.set(srv, runSrv)

    info(`[${srv} Checker]: Timer establecido en ${time} minutos.`);
};

// === Runing === //
const isRun = new Map<chkServices, boolean>()
async function masterFollows(service: chkServices, client: Client) {
    const allGuilds = Array.from(client.guilds.cache.values())
    const idsGuilds = allGuilds.map((g) => g.id);

    switch (service) {
        case "youtube":
            try {
                if (isRun.get(service)) return;
                isRun.set(service, true);
                await startYoutubeService(idsGuilds, client)
            } catch (e) { error(`fallo serivico ${service}, Error: ${e}`) }
            finally { isRun.delete(service) }
            return;

        case "mangadex":
            try {
                if (isRun.get(service)) return;
                isRun.set(service, true);
                await startMangadexChecker(idsGuilds, client)
            } catch (e) { error(`fallo serivico ${service}, Error: ${e}`) }
            finally { isRun.delete(service) }
            return;

        case "reddit":
            try {
                if (isRun.get(service)) return;
                isRun.set(service, true);
                await startRedditChecker(idsGuilds, client)
            } catch (e) { error(`fallo serivico ${service}, Error: ${e}`) }
            finally { isRun.delete(service) }
            return;

        case "twitter":
            try {
                if (isRun.get(service)) return;
                isRun.set(service, true);
                await initFolloX(idsGuilds, client)
            } catch (e) { error(`fallo serivico ${service}, Error: ${e}`) }
            finally { isRun.delete(service) }
            return;

        case "basky":
            try {
                if (isRun.get(service)) return;
                isRun.set(service, true);
                await bskyEngine(idsGuilds, client)
            } catch (e) { error(`fallo serivico ${service}, Error: ${e}`) }
            finally { isRun.delete(service) }
            return;

        case "pixiv":
            try {
                if (isRun.get(service)) return;
                isRun.set(service, true);
                await initPixivCheck(idsGuilds, client)
            } catch (e) { error(`fallo serivico ${service}, Error: ${e}`) }
            finally { isRun.delete(service) }
            return;

        default:
            warn(`No existe un servicio registrado con ese nombre ${service}`)
    }
};

// =========================== BD load =========================== //
const bdTimmers = new Map<string, number>();
const envKeys: Record<chkServices, string | undefined> = {
    youtube: process.env.YOUTUBE_CHECK_TIMMER,
    mangadex: process.env.MANGADEX_CHECK_TIMMER,
    reddit: process.env.REDDIT_CHECK_TIMMER,
    twitter: process.env.TWITTER_CHECK_TIMMER,
    basky: process.env.BASKY_CHECK_TIMMER,
    pixiv: process.env.PIXIV_CHECK_TIMMER
};

export async function startServices(client: Client) {
    try {
        bdTimmers.clear();
        const allGuilds = Array.from(client.guilds.cache.values())
        if (!allGuilds.length) {
            warn(`En ningun server, no se inciaron los servicios de follows ni precargaron caches! /owner restar para reintentar`)
            return;
        };

        const pool = await getPool();
        const [timmerBD]: any = await pool.query("SELECT service, timmer FROM timmersServices");
        for (const fila of (timmerBD as any[])) { bdTimmers.set(fila.service, fila.timmer); }
        // seccion preLoad kche
        const guildsId = allGuilds.map((g) => g.id)
        await initLoaders(guildsId)
        // ignit
        for (const serv of vServices) {
            const vServ = turnStr(serv)
            if (!vServ) {
                error(`Se encontro un servicio invalido registrado: ${serv}`);
                continue;
            }
            const envVal = envKeys[vServ];
            const envTimmer = envVal ? parseInt(envVal, 10) : NaN;
            const fTimmer = bdTimmers.get(vServ) ?? envTimmer;

            if (!isNaN(fTimmer) && (fTimmer >= minTim || fTimmer === 0)) bdTimmers.set(vServ, fTimmer);
            else bdTimmers.set(vServ, defaulTim);

            const mTimmer = bdTimmers.get(vServ)!;
            runService(vServ, mTimmer, client);
        }
    } catch (e) { error(`[_managerServices]: Ocurrió un error al establecer la secuencia de timers en el arranque: ${e}`) }
};

// =========================== COMANDOS =========================== //
export async function newTimmerService(srv: string, time: number, client: Client): Promise<string> {
    try {
        const vSrv = turnStr(srv);
        if (!vSrv) return `❌${srv} no es un servicio valido, \nSercivios validos: ${vServices.join(", ")}`;
        if (time < minTim && time !== 0) { return `⚠️ El timer mínimo configurado debe ser igual o mayor a ${minTim} minutos.`; }

        const pool = await getPool();
        await pool.query(
            "INSERT INTO timmersServices (service, timmer) VALUES (?, ?) ON DUPLICATE KEY UPDATE timmer = VALUES(timmer)",
            [vSrv, time]
        );

        bdTimmers.set(vSrv, time);
        runService(vSrv, time, client);

        return `✅ Timer de **${vSrv}** ${time > 0 ? `actualizado a **${time} minutos** y reiniciado.` : "desactivado por completo."}`;
    } catch (e) {
        error(`[_managerServices]: Ocurrió un error en el comando dinámico de timers: ${e}`);
        return `❌ Ocurrió un error interno al establecer el timer: ${e}`;
    }
};

export async function restartService(srv: string, cli: Client): Promise<string> {
    const vSrv = turnStr(srv);
    if (!vSrv) return `❌${srv} no es un servicio valido, \nSercivios validos: ${vServices.join(", ")}`;
    if (!bdTimmers.has(vSrv)) return `❌ No existe un timemer establecido para ${srv}`;

    runService(vSrv, bdTimmers.get(vSrv)!, cli);
    return `✅ Se forzo la ejecucion de ${srv}`
};

export async function restore(srv: string, cli: Client): Promise<string> {
    try {
        const vSrv = turnStr(srv);
        if (!vSrv) return `❌${srv} no es un servicio valido, \nSercivios validos: ${vServices.join(", ")}`;

        const pool = await getPool();
        await pool.query("DELETE FROM timmersServices WHERE service = ?", [vSrv]);

        const envVal = envKeys[vSrv];
        const envTimmer = envVal ? parseInt(envVal, 10) : NaN;
        const dTime = (!isNaN(envTimmer) && (envTimmer >= minTim || envTimmer === 0)) ? envTimmer : defaulTim;

        bdTimmers.set(vSrv, dTime);
        runService(vSrv, dTime, cli);
        return `✅ Timer de **${vSrv}** restaurado al valor por defecto (${dTime} minutos) y reiniciado.`;
    } catch (e) {
        error(`Ocurrió un error al restaurar el timer: ${e}`, "[Services.Restore]");
        return `❌ Ocurrió un error al restaurar el timer: ${e}`;
    }
};

export function list(): string[] {
    const lista: string[] = []
    for (const [key, value] of bdTimmers) { lista.push(`${key}:` + (value === 0 ? ` desactivado!!` : ` ${value} minutos`)) }
    if (lista.length === 0) return ["Parece que algo anda mal!!"]
    return lista
};
