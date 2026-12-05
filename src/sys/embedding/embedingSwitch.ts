import { Message, EmbedBuilder, AttachmentBuilder, ContainerBuilder } from "discord.js"
import { debug } from "../logging"
import { apiEmbedez } from "./Apis/embedez"
import { apiPixivCustom } from "./Apis/PixivAPI"
import { fakeApiFB } from "./Apis/fbFakeApi"
import { xTwitterCustom } from "./Apis/Alttwitter"
import { redditMeltrys } from "./Apis/reddita"

// =========== Interfaces =========== //
export interface inParam { url: string, message?: Message, isSpoiler?: boolean, intCall?: boolean }
export interface itemsPack { content?: string, embeds?: EmbedBuilder[], files?: AttachmentBuilder[], components?: ContainerBuilder[], isV2?: boolean }
export interface outResult { ok: boolean, fix?: string, pack?: itemsPack }

export interface ApiHandler {
    name: string;
    isAvailable(): boolean;
    isDomain(domain: string): boolean;
    guildChk(domain: string, guildConfigs: Map<string, any>, guildId?: string): Promise<boolean>;
    process(pMsg: inParam): Promise<outResult>;
}

// =========== Registro de APIs =========== //
const apiHandlers: ApiHandler[] = [
    new redditMeltrys(),
    new apiEmbedez(),
    new apiPixivCustom(),
    new fakeApiFB(),
    new xTwitterCustom(),
];

// =========== Procesador principal =========== //
interface urlData { oURL: string, domain: string, guild: string, gConf: Map<string, any>, remp: Record<string, any>, msg?: Message, isSpoiler?: boolean, intCall?: boolean }
export async function urlProcess(dta: urlData): Promise<outResult> {
    for (const apiHandler of apiHandlers) {
        if (!apiHandler.isAvailable()) continue;
        if (!apiHandler.isDomain(dta.domain)) continue;

        const shouldUse = await apiHandler.guildChk(dta.domain, dta.gConf, dta.guild);
        if (!shouldUse) continue;

        try {
            const apiResult = await apiHandler.process({ url: dta.oURL, message: dta.msg, isSpoiler: dta.isSpoiler, intCall: dta.intCall });
            if (apiResult.ok === true) return apiResult;
        } catch (err) {
            debug(`Error crítico en API ${apiHandler.name}: ${(err as Error).message}`, "Events.MessageCreate");
        }
    }

    for (const [key, replaceFunc] of Object.entries(dta.remp)) {
        const manualDomainConfig = dta.gConf.get(key);
        if (manualDomainConfig && manualDomainConfig.enabled === false) continue;

        if (new RegExp(key).test(dta.oURL)) {
            const result = (replaceFunc as any)(dta.oURL.replace(/\|/g, ""));
            if (result) {
                debug(`Se usó el reemplazador local: ${key}`, "Events.MessageCreate");
                return { fix: result, ok: true };
            }
        }
    }
    return { ok: false };
}