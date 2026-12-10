// src/sys/zGears/newAux.ts
import axios from 'axios';
import { debug, error, info, warn } from "../logging";
import { Agent } from 'https';
import { urlProcess } from '../embedding/embedingSwitch';
import { GuildTextBasedChannel, MessageFlags } from 'discord.js';
import { getGuildReplacementConfig } from '../DB-Engine/links/Embed';
import localEmb from '../embedding';

// =========================== ProxyService =========================== //
export let Proxy: Agent | undefined = undefined;
let proxyStatus = false;
const proxCheck = new Map<string, NodeJS.Timeout>();

async function chkProxy(proxyUrl: string) {
    let ctrlStatus: boolean;
    try {
        const { HttpsProxyAgent } = await import('https-proxy-agent');
        const agent = new HttpsProxyAgent(proxyUrl);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);

        const response = await axios.get('https://cloudflare.com/cdn-cgi/trace', {
            httpAgent: agent,
            httpsAgent: agent,
            signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.status !== 200) { throw new Error(`HTTP ${response.status}`); }

        Proxy = agent;
        ctrlStatus = true;

    } catch (e: any) {
        Proxy = undefined;
        ctrlStatus = false;
        debug(`❌ Proxy: Falló el check: ${e.message}`, "AUXILIAR");
    }

    if (proxyStatus !== ctrlStatus) {
        warn(`⚠️ CAMBIO EL ESTADO DEL PROXY A: ${ctrlStatus ? "✅ ACTIVO" : "❌ INACTIVO"}`, "AUXILIAR");
        proxyStatus = ctrlStatus;
    }
}

export function startProxyChecker() {
    const proxyUrl = process.env.PROXY;
    if (!proxyUrl) {
        Proxy = undefined;
        info("❌ Sistema de Proxy: No asignado!");
        return;
    }

    try { new URL(proxyUrl); } catch {
        Proxy = undefined;
        info("❌ Sistema de Proxy: Bad URL!");
        return;
    }

    chkProxy(proxyUrl);

    const intervalId = setInterval(() => chkProxy(proxyUrl), 1_000 * 60 * 5);
    if (intervalId.unref) intervalId.unref();
    proxCheck.set('checkProxy', intervalId);
    info(`✅ Sistema de Proxy: ${proxyUrl} Iniciado!`);
}

// =========================== processMSG =========================== //
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
interface inBG { orgLink: string, newLink: string, sujeto: string, ch: GuildTextBasedChannel, service: string, guild: string, title: string, nsfw?: boolean }
export async function outBGprocess(dta: inBG) {
    const gConf = await getGuildReplacementConfig(dta.guild)
    const remp = localEmb.getParam(gConf);

    try {
        const proccess = await urlProcess({ oURL: dta.newLink, domain: dta.service, intCall: true, gConf, remp, guild: dta.guild, isSpoiler: dta.nsfw })
        if (proccess.ok) {
            if (proccess.fix) {
                const isNSFW = dta.nsfw ? `> ## ||[Nuevo](${proccess.fix})|| ${dta.title} de ${dta.sujeto}` : `> ## [Nuevo](${proccess.fix}) ${dta.title} de ${dta.sujeto}`
                const msgEmb = await dta.ch.send({ content: isNSFW }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO EMB| Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });
                await wait(3_000);

                if (msgEmb && msgEmb.embeds.length === 0) {
                    let freshMsg = dta.ch.messages.cache.get(msgEmb.id) ?? await dta.ch.messages.fetch(msgEmb.id).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO EMB | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });
                    if (!freshMsg) return;
                    if (freshMsg.embeds.length > 0) return;

                    let embOk = false;
                    for (let att = 1; att <= 3; att++) {
                        await freshMsg.edit({ content: "⏳" }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO EMB | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });
                        await wait(2_000 * att);

                        await freshMsg.edit({ content: isNSFW }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO EMB | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });
                        await wait(3_000 * att);

                        freshMsg = await freshMsg.channel.messages.fetch(freshMsg.id).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO EMB | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });

                        if (!freshMsg) break;
                        if (freshMsg.embeds.length > 0) { embOk = true; break }
                    }

                    if (freshMsg && !embOk) { await freshMsg.edit({ content: `> ## [Nuevo](${dta.orgLink}) ${dta.title} de @${dta.sujeto} \n \`Fallo embeding, mandando link original!\`` }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO MELTRYS | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null }); }
                }

            } else if (proccess.pack) {
                const sMSg = await dta.ch.send({ components: proccess.pack.components, files: proccess.pack.files, flags: MessageFlags.IsComponentsV2 }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO MELTRYS | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });
                if (!sMSg) await dta.ch.send({ content: `> ## [Nuevo](${dta.orgLink}) ${dta.title} de @${dta.sujeto} \n \`Fallo Meltrys.Api, mandando link original!\`` }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO MELTRYS | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null });
            };

        } else { await dta.ch.send({ content: `> ## [Nuevo](${dta.orgLink}) ${dta.title} de @${dta.sujeto} \n \`Fallo al procesar link, mandando link original!\`` }).catch((e: any) => { error(`[BG-SENDER]: FALLO EN ENVIO RAW | Srv: ${dta.service} | Err: ${e.message}`, "NEW-AUXILIAR"); return null }); }

    } catch (e: any) { error(`[BG-SENDER]: Fallo el envio del mensaje. ERROR: ${e.message} SERVICIO: ${dta.service}`, "NEW-AUXILIAR") }
}

