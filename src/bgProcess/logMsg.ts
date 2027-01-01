import { AttachmentBuilder, Client, ContainerBuilder, Events, FileBuilder, GuildTextBasedChannel, Message, MessageFlags, PartialMessage, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder } from "discord.js";
import { getMsgLog } from "../sys/DB-Engine/links/msgLogBd"
import { debug, error } from "../sys/logging";
import { del4Batch, get4Msg } from "../sys/DB-Engine/links/Rolemoji";

export function msgLogs(client: Client): void {
    client.on(Events.MessageUpdate, async (oldMessage, newMessage) => {
        if (newMessage.author?.bot) return;

        const guild = newMessage.guild;
        if (!guild) return;

        const msgNew = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;
        if (!msgNew || msgNew.author?.bot) return;

        if (oldMessage.content === msgNew.content) return;

        const orgMsg: GuildTextBasedChannel | undefined = (newMessage.channel.isTextBased() && !newMessage.channel.isDMBased()) ? newMessage.channel : undefined;
        if (!orgMsg) return;

        const configs = await getMsgLog(guild.id).catch(() => null);
        if (!configs || !configs.activo) return;

        const isIgnored = configs.ignoreCh.includes(msgNew.channel.id) || !!(msgNew.channel.isThread() && msgNew.channel.parentId && configs.ignoreCh.includes(msgNew.channel.parentId));
        if (isIgnored) return;

        const channel = guild.channels.cache.get(configs.channel) ?? await guild.channels.fetch(configs.channel).catch(() => null);
        const chToSend: GuildTextBasedChannel | null = (channel && channel.isTextBased() && !channel.isDMBased()) ? channel : null;
        if (!chToSend) return;

        const oldContent = oldMessage.content ?? "El mensaje es viejo o no pude ver el contenido anterior.";
        const newContent = msgNew.content;

        // ==== Building ==== //
        const files: AttachmentBuilder[] = [];
        const separt = new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
        const fechia = msgNew.editedTimestamp ? `Editado: <t:${Math.floor(msgNew.editedTimestamp / 1000)}:R>` : `Editado: <t:${Math.floor(Date.now() / 1000)}:R>`
        const build = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder()
            .setContent(`### 📑 SISTEMA DE LOGS | MENSAJE EDITADO \nMensaje de ${msgNew.author.displayName} \nCanal: <#${orgMsg.id}> \nMSG: ${msgNew.url} | ID: ${msgNew.id} \n${fechia}`))
            .addSeparatorComponents(separt).setAccentColor(0xf90208);
        // old Msg
        if (oldContent.length > 1800) {
            const oldFile = new AttachmentBuilder(Buffer.from(oldContent), { name: `${msgNew.id} - old.txt` });
            files.push(oldFile);
            build.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> Mensaje viejo(Archivo TXT, texto muy largo): `));
            build.addFileComponents(new FileBuilder().setURL(`attachment://${oldFile.name}`)).addSeparatorComponents(separt);
        } else {
            build.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> Mensaje viejo: \n${oldContent}`)).addSeparatorComponents(separt);
        };
        // new Msg
        if (newContent.length > 1800) {
            const newFile = new AttachmentBuilder(Buffer.from(newContent), { name: `${newMessage.id}-new.txt` });
            files.push(newFile);
            build.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> Mensaje nuevo (Archivo TXT, texto muy largo):`));
            build.addFileComponents(new FileBuilder().setURL(`attachment://${newFile.name}`));
        } else {
            build.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> Mensaje nuevo: \n${newContent}`));
        };

        await chToSend.send({ components: [build], files, flags: MessageFlags.IsComponentsV2 }).catch((e: any) => {
            error(`[MSGlog]: Fallo enviar el Log del mensaje editado. Guild: ${guild.name} | Error: ${e.message}`);
            return null;
        });
    });

    // ===== Message Del ===== //
    client.on(Events.MessageDelete, async (message) => {
        roleMojiDel(message).catch(() => null);

        if (message.author?.bot) return;

        const guild = message.guild;
        if (!guild) return;

        const orgMsg: GuildTextBasedChannel | undefined = (message.channel.isTextBased() && !message.channel.isDMBased()) ? message.channel : undefined;
        if (!orgMsg) return;

        const configs = await getMsgLog(guild.id).catch(() => null);
        if (!configs || !configs.activo || configs.ignoreCh.includes(message.channel.id)) return;

        const channel = guild.channels.cache.get(configs.channel) ?? await guild.channels.fetch(configs.channel).catch(() => null);
        const chToSend: GuildTextBasedChannel | null = (channel && channel.isTextBased() && !channel.isDMBased()) ? channel : null;
        if (!chToSend) return;

        const authorName = message.author?.displayName ?? "Desconocido";
        const dltMsg = message.content ?? "El mensaje es viejo o no pude ver su contenido.";

        // ==== Building ==== //
        const files: AttachmentBuilder[] = [];
        const separt = new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
        const build = new ContainerBuilder()
            .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### 📑 SISTEMA DE LOGS | MENSAJE ELIMINADO \nMensaje de ${authorName} \nCanal: <#${orgMsg.id}> \nID: ${message.id} \nBorrado: <t:${Math.floor(Date.now() / 1000)}:R>`))
            .addSeparatorComponents(separt).setAccentColor(0xfc5404);

        if (dltMsg.length > 1800) {
            const oldFile = new AttachmentBuilder(Buffer.from(dltMsg), { name: `${message.id}.txt` });
            files.push(oldFile);
            build.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> Mensaje eliminado (Archivo TXT, texto muy largo):`));
            build.addFileComponents(new FileBuilder().setURL(`attachment://${oldFile.name}`));
        } else {
            build.addTextDisplayComponents(new TextDisplayBuilder().setContent(`> Mensaje eliminado: \n${dltMsg}`));
        }

        await chToSend.send({ components: [build], files, flags: MessageFlags.IsComponentsV2 }).catch((e: any) => {
            error(`[MSGlog]: Fallo enviar el Log del mensaje eliminado. Guild: ${guild.name} | Error: ${e.message}`);
            return null;
        });
    });
}

// === AUX ROLEMOJI === //
async function roleMojiDel(msg: Message | PartialMessage) {
    const guild = msg.guildId ?? msg.guild?.id;
    if (!guild) return;

    const assignments = get4Msg(guild, msg.id);
    if (!assignments || assignments.length === 0) return;

    const forDelet: number[] = []
    for (const info of assignments) {
        if (info.messageId === msg.id) { forDelet.push(info.id) }
    }

    if (forDelet.length > 0) {
        debug(`Se incio la purga de emojis relaciandos a mesaje eliminado en ${guild}`)
        await del4Batch(guild, forDelet).catch(() => null);
    }
}
