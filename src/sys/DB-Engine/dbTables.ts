// src/sys/DB-Engine/bdTables.ts
import { Pool } from "mysql2/promise";
import { info } from "../logging";

export async function mngrTables(pool: Pool) {
  info("🔧 Verificando/Creando todas las tablas necesarias...", "Database");
  // Tabla de comando /replybots
  await pool.query(`
    CREATE TABLE IF NOT EXISTS channel_configs (
      guild_id VARCHAR(30) NOT NULL,
      channel_id VARCHAR(30) NOT NULL,
      enabled BOOLEAN DEFAULT TRUE,
      reply_bots BOOLEAN DEFAULT TRUE,
      PRIMARY KEY (guild_id, channel_id)
    )
  `);
  // Tabla de comando /embed
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guild_replacements (
      guild_id VARCHAR(30) NOT NULL,
      replacement_type VARCHAR(50) NOT NULL,
      custom_url VARCHAR(255),
      enabled BOOLEAN DEFAULT TRUE,
      user_id VARCHAR(30),
      PRIMARY KEY (guild_id, replacement_type)
    )
  `);
  // Tabla de comandos /welcome
  await pool.query(`
    CREATE TABLE IF NOT EXISTS welcome_banner (
      guild_id VARCHAR(30) NOT NULL,
      channel_id VARCHAR(30),
      custom_message TEXT,
      fText TEXT,
      sText TEXT,
      tText TEXT,
      background VARCHAR(255),
      ringcolor VARCHAR(7),
      exitmesseng BOOLEAN DEFAULT FALSE,
      PRIMARY KEY (guild_id)
    )
  `);
  // Tabla de comandos /rolemoji
  await pool.query(`
    CREATE TABLE IF NOT EXISTS role_assignments (
      id INT AUTO_INCREMENT,
      guild_id VARCHAR(30) NOT NULL,
      message_id VARCHAR(30) NOT NULL,
      channel_id VARCHAR(30) NOT NULL,
      emoji VARCHAR(50) NOT NULL,
      role_id VARCHAR(30) NOT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY unique_assignment (guild_id, message_id, emoji)
    )
  `);
  // Tabla de comandos /youtube
  await pool.query(`
    CREATE TABLE IF NOT EXISTS youtube_feeds (
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      channel_id VARCHAR(50) NOT NULL,
      youtube_channel_id VARCHAR(250) NOT NULL,
      youtube_channel_name VARCHAR(250) NOT NULL,
      rss_url VARCHAR(255) NOT NULL,
      last_video_id VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_guild_youtube (guild_id, youtube_channel_id)
    )
  `);
  // Tabla de comandos /reddit
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reddit_feeds (
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      channel_id VARCHAR(50) NOT NULL,
      subreddit_url VARCHAR(250) NOT NULL,
      subreddit_name VARCHAR(250) NOT NULL,
      last_post_id VARCHAR(100),
      filter_mode VARCHAR(50) NOT NULL DEFAULT 'all',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      nsfw_protect BOOLEAN DEFAULT FALSE,
      UNIQUE KEY unique_guild_subreddit (guild_id, subreddit_name)
    )
  `);
  // Tabla de JoinCreate /giveChannel (voice_configs)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_configs (
      guild_id VARCHAR(30) PRIMARY KEY,
      channel_id VARCHAR(30),
      enabled BOOLEAN DEFAULT TRUE
    )
  `);
  // Tabla de canales temporales de voz
  await pool.query(`
    CREATE TABLE IF NOT EXISTS temp_voice_channels (
      channel_id VARCHAR(30) PRIMARY KEY,
      guild_id VARCHAR(30) NOT NULL,
      owner_id VARCHAR(30),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // Tabla de Mangadex /mangadex
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mangadex_feeds ( 
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      channel_id VARCHAR(50) NOT NULL,
      RSS_manga VARCHAR(250) NOT NULL,
      mangaUrl VARCHAR(250) NOT NULL,
      language VARCHAR(250),
      manga_title VARCHAR(250) NOT NULL,
      last_chapter VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE INDEX idx_unique_manga_channel (guild_id, channel_id, mangaUrl)
    )
  `);
  // Tabla de permisos /permission
  await pool.query(`
    CREATE TABLE IF NOT EXISTS command_permissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      target_id VARCHAR(50) NOT NULL,
      target_type ENUM('USER', 'ROLE') NOT NULL,
      command_name VARCHAR(50) NOT NULL,
      user_give_perm VARCHAR(50) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_perm (guild_id, target_id, command_name)
    )
  `);
  // Tabla de msgCustom /buttonRole
  await pool.query(`
    CREATE TABLE IF NOT EXISTS buttonMsg_configs (
      guild_id VARCHAR(50) NOT NULL,
      id_Button VARCHAR(50) NOT NULL,
      msgButton_id TEXT,
      PRIMARY KEY (id_Button)
    )
  `);
  // Tabla de /cronpost
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cronpost_config (
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      channel_id VARCHAR(50) NOT NULL,
      cron VARCHAR(25) NOT NULL,
      mensaje_data TEXT NOT NULL,
      exec_date TEXT NOT NULL,
      stop_after INT DEFAULT 0,
      count_exec INT DEFAULT 0,
      dlt_msg INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // Tabla de deltMsg
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cron_timeout (
      message_id VARCHAR(50) PRIMARY KEY,
      channel_id VARCHAR(50) NOT NULL,
      delete_at BIGINT(20) NOT NULL
    )
  `);
  // Tabla de limites
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guild_limits (
      guild_id VARCHAR(50) PRIMARY KEY,
      cron_limited INT DEFAULT 5,
      chk_domain BOOLEAN DEFAULT FALSE,
      no_wait_node BOOLEAN DEFAULT FALSE,
      dex_max INT DEFAULT 10,
      red_max INT DEFAULT 10,
      yt_max INT DEFAULT 10,
      tweet_max INT DEFAULT 10,
      pixi_max INT DEFAULT 10,
      bsky_max INT DEFAULT 10
    )
  `);
  // Tabla de estados
  await pool.query(`
    CREATE TABLE IF NOT EXISTS status_configs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL
    )
  `);
  // Tabla de Dominios
  await pool.query(`
    CREATE TABLE IF NOT EXISTS domains (
      site VARCHAR(255) PRIMARY KEY,
      domains VARCHAR(255) NOT NULL
    )
  `);
  //Tabla lavalink
  await pool.query(`
    CREATE TABLE IF NOT EXISTS lavalinks (
      name VARCHAR(255) PRIMARY KEY,
      host VARCHAR(255) NOT NULL,
      password VARCHAR(255) NOT NULL
    )
  `);
  //Tabla noeveryone
  await pool.query(`
    CREATE TABLE IF NOT EXISTS noeveryone (
      guild_id VARCHAR(50) PRIMARY KEY,
      state BOOLEAN DEFAULT FALSE,
      penality BOOLEAN DEFAULT FALSE,
      role VARCHAR(50)
    )
  `);
  //Tabla TimmerServices
  await pool.query(`
    CREATE TABLE IF NOT EXISTS timmersServices (
      id INT AUTO_INCREMENT PRIMARY KEY,
      service VARCHAR(255) NOT NULL,
      timmer INT NOT NULL,
      UNIQUE KEY unique_timmerService (service)
    )
  `);
  //Tabla kancolle
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kc_conf (
      guild_id VARCHAR(50) NOT NULL,
      role VARCHAR(50),
      channel VARCHAR(50) NOT NULL,
      pvp TEXT,
      quest TEXT,
      oem TEXT,
      mnt TEXT,
      mExp TEXT,
      rank TEXT,
      ver TEXT,
      launched TEXT,
      UNIQUE KEY unique_guild_kancolle (guild_id)
    )
  `);
  //Tabla kancolle Mantenimiento
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kc_maint(
      id INT PRIMARY KEY DEFAULT 1,
      lastMaintStart DATETIME NOT NULL,
      maintNotified BOOLEAN DEFAULT FALSE,
      lastNotificationTime DATETIME,
      MaintEnd DATETIME,
      version VARCHAR(10)
    )
  `);
  //Tabla kancolle rtcmsg
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kc_temp_msg(
      guild_id VARCHAR(50) NOT NULL,
      id_key VARCHAR(100) NOT NULL,
      id_msg VARCHAR(50) NOT NULL,
      id_ch VARCHAR(50) NOT NULL,
      sup_time DATETIME NOT NULL,
      UNIQUE INDEX idx_unique_key_msg (id_key, guild_id)
    )
  `);
  //Tabla FollowTwetter
  await pool.query(`
    CREATE TABLE IF NOT EXISTS followTweetX(
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      canal VARCHAR(50) NOT NULL,
      xUser VARCHAR(50) NOT NULL,
      lastPost VARCHAR(255),
      lang VARCHAR(255),
      Domain VARCHAR(255),
      addBy VARCHAR(50) NOT NULL,
      onlyMedia BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE INDEX idx_unique_follow_xUser (guild_id, xUser)
    )
  `);
  //Tabla pixivData
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pixivdata (
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      chGuild VARCHAR(50) NOT NULL,
      pixiUser VARCHAR(50) NOT NULL,
      pixiUserName VARCHAR(50) NOT NULL,
      illustOn BOOLEAN DEFAULT FALSE,
      lstPostIllust VARCHAR(100),
      mangaOn BOOLEAN DEFAULT FALSE,
      lstPostManga VARCHAR(100),
      novelOn BOOLEAN DEFAULT FALSE,
      lstPostNovel VARCHAR(100),
      addby VARCHAR(50) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE INDEX idx_unique_pixiUser (guild_id, pixiUser)
    )
  `);
  // Tabla BSky
  await pool.query(`
    CREATE TABLE IF NOT EXISTS blueskya (
      id INT AUTO_INCREMENT PRIMARY KEY,
      guild_id VARCHAR(50) NOT NULL,
      chanel VARCHAR(50) NOT NULL,
      bskyUserId VARCHAR(50) NOT NULL,
      bskyUserName VARCHAR(50) NOT NULL,
      lastPost VARCHAR(255),
      addby VARCHAR(50) NOT NULL,
      modo BOOLEAN DEFAULT FALSE,
      lang VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE INDEX idx_unique_bskyUser (guild_id, bskyUserId)
    )
  `);
  // MSGlog
  await pool.query(
    `CREATE TABLE IF NOT EXISTS msgLog (
    guild VARCHAR(255) PRIMARY KEY,
    channel VARCHAR(255) NOT NULL,
    enable BOOLEAN DEFAULT FALSE,
    activo VARCHAR(255) NOT NULL,
    ignoreCh VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`
  );
}