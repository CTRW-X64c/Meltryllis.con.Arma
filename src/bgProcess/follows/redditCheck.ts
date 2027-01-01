// src/client/coreCommands/redditCheck.ts
import { Client, GuildTextBasedChannel } from 'discord.js';
import { getRedditFeeds, updateRedditFeedLastPost, RedditFeed, removeRedditFeed } from '../../sys/DB-Engine/follows/Reddit';
import { debug, error } from '../../sys/logging';
import { stillOn } from '../../sys/zGears/auxiliares';
import { outBGprocess } from '../../sys/zGears/newAux';
import { callPost, redditBG } from '../../sys/zGears/_engineMeltApis';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const minuts = 1_000 * 60, second = 1_000;
export async function startRedditChecker(idGuilds: string[], client: Client) {
    await wait(30 * second)
    debug("[Reddit Checker]: Iniciando ciclo de revisión de feeds...");
    for (const guild of idGuilds) {
        const allFeeds = await getRedditFeeds(guild);
        if (!allFeeds) continue;

        let timeRun = Date.now(), runsCount = 0;
        for (const feed of allFeeds) {
            try {
                processSingleFeed(client, feed).catch((e: any) => { error(`[Reddit Checker]: Error en Feed: ${feed.subreddit_name} del Guild: ${feed.guild_id}, error: ${e.message}`) }).catch(() => null);
                runsCount++;

                if (runsCount >= 70) {
                    const lfTime = minuts - (Date.now() - timeRun);
                    const tiame = lfTime > 0 ? lfTime + minuts : 2 * minuts;
                    await wait(tiame);
                    timeRun = Date.now();
                    runsCount = 0;
                }
            } catch (e) { error(`[Reddit Checker]: Error en el ciclo principal del checker: ${e} `) }
        }
    }
}

/* ====================================== Process  ====================================== */
async function processSingleFeed(client: Client, feed: RedditFeed) {
    let ch: GuildTextBasedChannel;

    const chkSout = await stillOn({ cli: client, chkChID: feed.channel_id, chkGuiId: feed.guild_id });
    if (!chkSout.ok) {
        if (chkSout.erase) { await removeRedditFeed({ guild: feed.guild_id, name: feed.subreddit_name }).catch((ex: any) => { debug(`Error al borrar el feed ${feed.id}: ${ex.message}`, "RedditCheck") }) };
        debug(`${chkSout.msg}`, "RedditCheck");
        return;
    } else { ch = chkSout.canale as GuildTextBasedChannel };

    const lastoPosto = feed.last_post_id ?? undefined;
    const getPost = await callPost<redditBG>({ set: { link: feed.subreddit_url, last: lastoPosto }, terminal: "reddit_follow" }).catch(() => { error(`[Reddit Checker]: Fallo el recuperar links de API`); return null });
    if (!getPost) return;

    if (!getPost.isOk && getPost.reason) {
        const removed = await removeRedditFeed({ guild: feed.guild_id, name: feed.subreddit_name }).catch(() => false);
        if (!removed) error(`[Reddit Checker]: Fallo al remover ${feed.subreddit_name} del server ${feed.guild_id}`);
        else await ch.send(`[Reddit] El subreddit/user **${feed.subreddit_name}** fue eliminado de /reddit follow. \nRAZON: ${getPost.reason}`).catch((e) => { error(`[Reddit Checker]: Fallo el aviso de remocion del ${feed.subreddit_name} del servidor ${feed.guild_id} ERROR: ${e}`, "RedditCheck"); return null });
        return;
    }

    if (!getPost.listPost || !getPost.lastPost) return;
    for (const post of getPost.listPost.reverse()) {
        if (feed.filter_mode === 'media_only' && post.hint !== 'media_only') continue;
        if (feed.filter_mode === 'text_only' && post.hint !== 'text_only') continue;

        const nsfwCh = ch.isThread() ? ch.parent?.nsfw : ch.nsfw;
        const nsfwCheck = post.isNsfw && !nsfwCh;

        await outBGprocess({ orgLink: post.link, newLink: post.link, sujeto: post.user, ch, service: "reddit.com", guild: feed.guild_id, title: "Reddit Post", nsfw: nsfwCheck }).catch((e: any) => { error(`[Reddit Checker]: Error al enviar. ERROR: ${e}`) });
        await wait(1_500);
    }

    await updateRedditFeedLastPost(feed.id, getPost.lastPost, feed.guild_id).catch(() => null);
}
