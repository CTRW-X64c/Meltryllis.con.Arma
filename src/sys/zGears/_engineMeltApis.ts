import { AttachmentBuilder } from "discord.js";
import { error } from "../logging";

const EXTRACTOR_URL = process.env.MELT_API_URL || "http://127.0.0.1:3000";

// ========================================= POST API FILES ========================================= //
export interface FileKey { key: string; name: string; }
export interface ExtractorResult<T> {
    ok: boolean;
    data: T | null;
    files: AttachmentBuilder[];
}

export async function callExtractor<T>(endpoint: string, body: Record<string, unknown>): Promise<ExtractorResult<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    try {
        const res = await fetch(`${EXTRACTOR_URL}/${endpoint}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
        });

        if (!res.ok) return { ok: false, data: null, files: [] };

        const ct = res.headers.get("content-type") ?? "";

        if (ct.includes("application/json")) {
            const json = await res.json() as { ok?: boolean };
            return { ok: Boolean(json.ok), data: null, files: [] };
        }

        if (!ct.includes("multipart/form-data")) {
            return { ok: false, data: null, files: [] };
        }
        const form = await res.formData();

        const rawPayload = form.get("payload");
        if (typeof rawPayload !== "string") {
            return { ok: false, data: null, files: [] };
        }
        const payload = JSON.parse(rawPayload) as T & { ok: boolean; fileKeys?: FileKey[] };

        const files: AttachmentBuilder[] = [];
        for (const { key, name } of payload.fileKeys ?? []) {
            const blob = form.get(key);
            if (!(blob instanceof Blob)) continue;

            const buffer = Buffer.from(await blob.arrayBuffer());
            files.push(new AttachmentBuilder(buffer, { name }));
        }

        const { fileKeys: _drop, ...data } = payload;

        return { ok: payload.ok, data: data as T, files };

    } catch (err: any) {
        if (err.name !== "AbortError") { error(`[ExtractorClient] Fallo llamando a ${endpoint}: ${err.message}`); }
        return { ok: false, data: null, files: [] };
    } finally { clearTimeout(timer); }
}

// ========================================= POST API JSON ========================================= //
export async function callPost<int>(dta: { id: Record<string, unknown>, terminal: string }) {
    const res = await fetch(`${EXTRACTOR_URL}/${dta.terminal}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dta.id),
    });

    const out = await res.json() as int;
    return out;
}

// ========================================= GET API JSON ========================================= //
export async function getDtaApi<Int>(aGet: string) {
    const callAPI = await fetch(`${EXTRACTOR_URL}/${aGet}`)
    if (!callAPI) return null

    const processDta = await callAPI.json() as Int
    if (!processDta) return null

    return processDta
}