// src/index.ts 
import dotenv from "dotenv";
import { info, initLogger, error, warn } from "./sys/logging";
import { getEnvironmentMode } from "./sys/environment";
import { ShardingManager, Client } from "discord.js";

dotenv.config();

async function start() {
    const environmentMode = getEnvironmentMode();
    initLogger(environmentMode);

    const token = process.env.DISCORD_BOT_TOKEN;
    const ownerId = process.env.HOST_DISCORD_USER_ID;

    if (!token) {
        error("❌ Falta Token en \"DISCORD_BOT_TOKEN=\", checa tu archivo .env o docker-compose > environment:", "startup");
        process.exit(1);
    } else if (!ownerId) {
        error("❌ Falta ID de dueño en \"HOST_DISCORD_USER_ID=\", checa tu archivo .env o docker-compose > environment:", "startup");
        process.exit(1);
    }

    try {
        info("🔐 Validando token e Id de usuario...", "startup");
        const testClient = new Client({ intents: [] });
        await testClient.login(token);
        const owner = await testClient.users.fetch(ownerId);
        await testClient.destroy();
        info(`✅ Token e Id válidos | 🆔 OwnerName: ${owner.username}`, "startup")

    } catch (e: any) {
        if (e.message.includes("An invalid token was provided")) {
            error("❌ EL TOKEN PROPORCIONADO ES INVÁLIDO!!", "startup");
            error("📋 \"Revisa https://discord.com/developers/applications/ > App > Bot: Token\" Revisa o Genera un nuevo Token", "startup");
        }
        else if (e.message.includes("Privileged Gateway Intents")) {
            error("❌ LOS 'PRIVILEGED GATEWAY INTENTS' NO ESTÁN HABILITADOS!!", "startup");
            error("📋 \"Revisa https://discord.com/developers/applications/ > App > Bot: Presence Intent\" Habilita los 'Privileged Gateway Intents'.", "startup");

        }
        else if (e.message.includes("Unknown User") || e.message.includes("NUMBER_TYPE_MAX")) {
            error("El ID user es incorrecto!!")
        }
        else {
            error(`❌ HUBO UN PROBLEMA CON EL TOKEN & ID DE USUARIO!! ERROR CODE: ${e.message}`, "startup");
        }

        process.exit(1);
    }

    info(`🚀 Iniciando bot en modo: ${environmentMode}`, "startup");
    await manageSharing(token).catch((e: any) => {
        error(`FALLO EN SHARINGS!! ERROR: ${e.message}`, "startup");
        process.exit(1)
    });
};

start();

async function manageSharing(token: string) {
    const manager = new ShardingManager("./comp/sys/core.js", {
        token,
        totalShards: "auto",
        respawn: true,
    });

    manager.on("shardCreate", (shard) => {
        info(`Shard ${shard.id} lanzado`, "sharding");
        shard.on("ready", () => info(`Shard ${shard.id} listo y conectado`, "sharding"));
        shard.on("disconnect", () => warn(`Shard ${shard.id} desconectado`, "sharding"));
        shard.on("reconnecting", () => info(`Shard ${shard.id} reconectando...`, "sharding"));
        shard.on("resume", () => info(`Shard ${shard.id} reanudado correctamente`, "sharding"));
        shard.on("death", () => error(`Shard ${shard.id} murió`, "sharding"));
        shard.on("error", (e) => error(`Error en Shard ${shard.id}: ${e.message}`, "sharding"));
        shard.on("message", (msg) => {
            if (msg?.type === "broadcast") {
                manager.broadcast(msg.payload).catch((e) => { error(`Broadcast falló: ${e instanceof Error ? e.message : e}`, "sharding"); });
            }
        });
    });

    try {
        await manager.spawn({ timeout: 60_000, delay: 5_000 });
        info(`✅ ${manager.totalShards} shard(s) activos`, "sharding");
    } catch (spawnError) {
        error(`💥 Error al iniciar shards: ${spawnError instanceof Error ? spawnError.message : spawnError}`, "startup");
        process.exit(1);
    };

    const shutdown = async (sig: string) => {
        info(`Recibido ${sig}, apagando shards...`, "shutdown");
        await Promise.allSettled([...manager.shards.values()].map((s) => s.kill()));
        process.exit(0);
    };

    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));

    return manager;
}