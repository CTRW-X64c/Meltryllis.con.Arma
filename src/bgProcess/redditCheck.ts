// src/client/coreCommands/redditCheck.ts
import { Client, GuildTextBasedChannel } from 'discord.js';
import { getAllRedditFeeds, updateRedditFeedLastPost, RedditFeed, removeRedditFeed } from '../sys/DB-Engine/links/Reddit';
import { debug, error } from '../sys/logging';
import i18next from 'i18next';
import { redditApi, RedditPost, reddSouceApi } from '../sys/zGears/RedditApi';
import { stillOn } from '../sys/zGears/auxiliares';
import { outBGprocess } from '../sys/zGears/newAux';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const minuts = 1_000 * 60, second = 1_000;
let isRuning = false;
export async function startRedditChecker(client: Client) {
    if (isRuning) return;
    isRuning = true;
    try {
        await wait(30 * second)
        debug("[Reddit Checker]: Iniciando ciclo de revisión de feeds...");

        const allFeeds = await getAllRedditFeeds() ?? [];
        if (allFeeds.length === 0) return;

        let timeRun = Date.now(), runsCount = 0;
        for (const feed of allFeeds) {
            processSingleFeed(client, feed).catch((e: any) => { error(`[Reddit Checker]: Error en Feed: ${feed.subreddit_name} del Guild: ${feed.guild_id}, error: ${e.message}`) }).catch(() => null);
            runsCount++;

            if (runsCount >= 70) {
                const lfTime = minuts - (Date.now() - timeRun);
                const tiame = lfTime > 0 ? lfTime + minuts : 2 * minuts;
                await wait(tiame);
                timeRun = Date.now();
                runsCount = 0;
            }
        }
    } catch (e) { error(`[Reddit Checker]: Error en el ciclo principal del checker: ${e} `) }
    finally { isRuning = false }
}

/* ====================================== Process  ====================================== */
async function processSingleFeed(client: Client, feed: RedditFeed) {
    let ch: GuildTextBasedChannel;
    const chkSout = await stillOn({ cli: client, chkChID: feed.channel_id, chkGuiId: feed.guild_id });
    if (!chkSout.ok) {
        if (chkSout.erase) { await removeRedditFeed(feed.guild_id, feed.subreddit_name).catch((ex: any) => { debug(`Error al borrar el feed ${feed.id}: ${ex.message}`, "RedditCheck") }) }
        debug(`${chkSout.msg}`, "RedditCheck");
        return;
    } else { ch = chkSout.canale as GuildTextBasedChannel };

    const solveData = (dt: string): { name: string | undefined; showName: string; resource: reddSouceApi } => {
        const nameTets = dt.match(/(?:reddit\.com\/(?:r|user|u)\/|^(?:r|u)\/)([a-zA-Z0-9_-]+)/);
        const nameOut = nameTets ? nameTets[1] : undefined;
        // == name == //
        const resTest = (dt.includes('/user/') || dt.startsWith('u/'))
        const resOut = resTest ? 'user' : 'subreddit'
        const show = resTest ? `u/${nameOut}` : `r/${nameOut}`
        // == out == //
        return { name: nameOut, showName: show, resource: resOut }
    }

    const getDta = solveData(feed.subreddit_url)
    if (!getDta.name) return;

    try {
        const jsonData = await redditApi.getFeed({ souce: getDta.name, type: getDta.resource, limit: 20 });
        if (jsonData?.reason === 'banned' || jsonData?.reason === 'private' || jsonData?.reason === 'quarantined') {
            try {
                const removed = await removeRedditFeed(feed.guild_id, feed.subreddit_name);
                if (removed && ch) {
                    switch (jsonData.reason) {
                        case 'banned': await ch.send(i18next.t("commands:reddit.check.Reduit_baneado", { a1: getDta.showName }));
                            break;
                        case 'private': await ch.send(i18next.t("commands:reddit.check.Reduit_privado", { a1: getDta.showName }));
                            break;
                        case 'quarantined': await ch.send(i18next.t("commands:reddit.check.Reduit_cuarentena", { a1: getDta.showName }));
                            break;
                        default:
                            break;
                    }
                }
                debug(`[Reddit Checker]: Se eliminó ${getDta.showName} por razón: ${jsonData.reason}.`);
            }
            catch (err) { error(`[Reddit Checker]: Error al eliminar ${getDta.showName}: ${err}`) }
            return;
        }

        /* ====================================== AQUI CONTINUA NORMAL ====================================== */
        if (!jsonData?.data?.children || !Array.isArray(jsonData.data.children)) throw new Error('Estructura de respuesta inválida de Reddit API');

        const posts = jsonData.data.children;
        if (!posts || posts.length === 0) return;

        const lastPostId = feed.last_post_id?.split("#") || [];
        const newPosts: RedditPost[] = [];

        for (const postWrapper of posts) {
            const post = postWrapper.data;
            if (post.pinned || post.stickied) continue;
            if (lastPostId.includes(post.name)) break;
            newPosts.push(post);
        }

        if (newPosts.length > 0) {
            debug(`[Reddit Checker]: ¡${newPosts.length} post(s) nuevo(s) en ${getDta.showName}`);
            const newIds = newPosts.map((p) => p.name);
            const newLastIds = Array.from(new Set([...newIds, ...lastPostId])).slice(0, 5).filter(Boolean);
            newPosts.reverse()

            for (const post of newPosts) {
                const hint = post.post_hint; const noHint = post.is_gallery || post.is_video;
                switch (feed.filter_mode) {
                    case 'media_only':
                        const visualHint = hint === 'image' || hint === 'hosted:video' || hint === 'rich:video' || hint === 'link';
                        const isMedia = visualHint || noHint;
                        if (!isMedia) { continue; } break;
                    case 'text_only':
                        if (hint !== 'self') { continue; } break;
                    case 'all':
                    default: break;
                }

                // Hyperlink Fix & procesamiento de link
                const nsfwPost = !!post.over_18;
                const nsfwCh = ch.isThread() ? ch.parent?.nsfw : ch.nsfw;
                const nsfwCheck = nsfwPost && !nsfwCh;
                // === //
                const postLink = `https://www.reddit.com${post.permalink}`;

                await outBGprocess({ orgLink: postLink, newLink: postLink, sujeto: getDta.showName, ch, service: "reddit.com", guild: feed.guild_id, title: "Reddit Post", nsfw: nsfwCheck }).catch((e: any) => { error(`[Reddit Checker]: Error al enviar. ERROR: ${e}`) });
                await wait(1_500);
            }

            const latestPostId = newLastIds.length ? newLastIds.join('#') : 'NoLastPost';
            await updateRedditFeedLastPost(feed.id, latestPostId, feed.guild_id);
        }
    } catch (err) { error(`[Reddit Checker]: Error procesando el feed de ${getDta.showName}: ${err}`) }
}
