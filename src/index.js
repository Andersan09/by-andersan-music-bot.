const { Telegraf, Markup } = require('telegraf');

const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('Missing BOT_TOKEN environment variable.');
  process.exit(1);
}

const bot = new Telegraf(token);
const PAGE_SIZE = 5;

function esc(value = '') {
  return String(value).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
}

function platformLinks(query) {
  const q = encodeURIComponent(query);
  return [
    [ 'Spotify', `https://open.spotify.com/search/${q}` ],
    [ 'Яндекс Музыка', `https://music.yandex.ru/search?text=${q}` ],
    [ 'SoundCloud', `https://soundcloud.com/search?q=${q}` ],
    [ 'YouTube Music', `https://music.youtube.com/search?q=${q}` ]
  ];
}

async function searchDeezer(query) {
  const url = `https://api.deezer.com/search/track?q=${encodeURIComponent(query)}&limit=10`;
  const response = await fetch(url, { headers: { 'User-Agent': 'BY-ANDERSAN-MUSIC-BOT/1.0' } });
  if (!response.ok) throw new Error(`Deezer returned ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || 'Music search failed');
  return data.data || [];
}

function trackKeyboard(track, index) {
  const rows = [];
  if (track.link) rows.push([Markup.button.url('Открыть трек', track.link)]);
  if (track.preview) rows.push([Markup.button.url('▶️ Прослушать превью', track.preview)]);
  return Markup.inlineKeyboard(rows);
}

async function showSearch(ctx, query) {
  const clean = query.trim().slice(0, 180);
  if (!clean) return ctx.reply('Напиши название песни или исполнителя.');
  await ctx.reply('🔎 Ищу музыку…');
  try {
    const tracks = await searchDeezer(clean);
    const links = platformLinks(clean);
    if (!tracks.length) {
      return ctx.reply('Ничего не нашёл в каталоге. Попробуй другое название.', {
        ...Markup.inlineKeyboard(links.map(([name, url]) => [Markup.button.url(name, url)]))
      });
    }

    await ctx.reply(`🎵 Результаты по запросу: <b>${esc(clean)}</b>`, { parse_mode: 'HTML' });
    for (const [i, track] of tracks.slice(0, PAGE_SIZE).entries()) {
      const title = esc(track.title);
      const artist = esc(track.artist?.name || 'Неизвестный исполнитель');
      const album = esc(track.album?.title || '');
      const duration = track.duration ? `${Math.floor(track.duration / 60)}:${String(track.duration % 60).padStart(2, '0')}` : '—';
      const text = `<b>${i + 1}. ${title}</b>\n👤 ${artist}\n💿 ${album}\n⏱ ${duration}\n\n<i>Доступно официальное прослушивание и короткое превью, если оно предоставлено каталогом.</i>`;
      const keyboard = [];
      if (track.link) keyboard.push([Markup.button.url('Открыть трек', track.link)]);
      if (track.preview) keyboard.push([Markup.button.url('▶️ Превью', track.preview)]);
      if (track.album?.cover_medium) {
        await ctx.replyWithPhoto(track.album.cover_medium, {
          caption: text,
          parse_mode: 'HTML',
          ...(keyboard.length ? { reply_markup: Markup.inlineKeyboard(keyboard).reply_markup } : {})
        });
      } else {
        await ctx.reply(text, {
          parse_mode: 'HTML',
          ...(keyboard.length ? { reply_markup: Markup.inlineKeyboard(keyboard).reply_markup } : {})
        });
      }
    }
    await ctx.reply('🌐 Поиск на других платформах:', {
      ...Markup.inlineKeyboard(links.map(([name, url]) => [Markup.button.url(name, url)]))
    });
  } catch (error) {
    console.error('Search error:', error);
    await ctx.reply('Не удалось выполнить поиск сейчас. Попробуй позже или открой поиск на музыкальных платформах ниже.', {
      ...Markup.inlineKeyboard(platformLinks(clean).map(([name, url]) => [Markup.button.url(name, url)]))
    });
  }
}

bot.start(ctx => ctx.reply(
  '🎧 <b>BY ANDERSAN MUSIC BOT</b>\n\nИщи музыку по названию или исполнителю. Я покажу треки, обложки, ссылки и доступные превью.\n\nОтправь название песни или исполнителя.',
  { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('🔍 Как искать', 'help')]]) }
));

bot.action('help', ctx => ctx.answerCbQuery().then(() =>
  ctx.reply('Просто отправь название трека или имя исполнителя. Для защищённых треков бот показывает официальные ссылки и доступные превью, а не обходит ограничения платформ.')
));

bot.command('help', ctx => ctx.reply(
  'Отправь название песни или исполнителя. Команды: /start, /help.'
));

bot.on('text', async ctx => {
  const text = ctx.message.text || '';
  if (text.startsWith('/')) return;
  await showSearch(ctx, text);
});

bot.catch((err) => console.error('Telegram bot error:', err));
bot.launch().then(() => console.log('BY ANDERSAN MUSIC BOT is running.'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
