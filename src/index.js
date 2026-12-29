const { Telegraf, Markup, Input } = require('telegraf');

const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('Missing BOT_TOKEN environment variable.');
  process.exit(1);
}

const bot = new Telegraf(token);
const PAGE_SIZE = 5;
const PREVIEW_CACHE_TTL = 15 * 60 * 1000;
const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;
const previewCache = new Map();

function esc(value = '') {
  return String(value).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
}

async function searchDeezer(query) {
  const url = 'https://api.deezer.com/search/track?q=' +
    encodeURIComponent(query) + '&limit=10';
  const response = await fetch(url, {
    headers: { 'User-Agent': 'BY-ANDERSAN-MUSIC-BOT/1.0' }
  });
  if (!response.ok) throw new Error('Deezer returned ' + response.status);

  const data = await response.json();
  if (data.error) throw new Error(data.error.message || 'Music search failed');
  return data.data || [];
}

function rememberPreview(track) {
  const now = Date.now();

  for (const [id, item] of previewCache.entries()) {
    if (item.expiresAt <= now) previewCache.delete(id);
  }

  const id = String(track.id);
  previewCache.set(id, {
    url: track.preview,
    title: track.title || 'Unknown track',
    artist: track.artist?.name || 'Unknown artist',
    expiresAt: now + PREVIEW_CACHE_TTL
  });

  while (previewCache.size > 250) {
    const oldestId = previewCache.keys().next().value;
    previewCache.delete(oldestId);
  }
}

function previewKeyboard(track) {
  if (!track.preview || !/^\d{1,20}$/.test(String(track.id))) return undefined;

  rememberPreview(track);
  return Markup.inlineKeyboard([
    [Markup.button.callback('📥 Получить MP3-файл · 30 сек', 'preview_' + track.id)]
  ]);
}

function safeFileName(title, artist) {
  const clean = value => String(value || '')
    .split('')
    .filter(ch => ch.charCodeAt(0) >= 32 && !'\\/:*?"<>|'.includes(ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);
  return (clean(title) || 'track') + ' - ' + (clean(artist) || 'artist') + '.mp3';
}

async function sendPreview(ctx, track) {
  const parsedUrl = new URL(track.url);
  if (parsedUrl.protocol !== 'https:' ||
      !(parsedUrl.hostname === 'dzcdn.net' || parsedUrl.hostname.endsWith('.dzcdn.net'))) {
    throw new Error('Unexpected preview host');
  }

  const response = await fetch(parsedUrl.toString(), {
    headers: { 'User-Agent': 'BY-ANDERSAN-MUSIC-BOT/1.0' }
  });

  if (!response.ok) throw new Error('Preview download returned ' + response.status);

  const contentType = response.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/html') || contentType.toLowerCase().includes('application/json')) {
    throw new Error('Preview URL did not return an audio file');
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_PREVIEW_BYTES) {
    throw new Error('Preview file is larger than the allowed limit');
  }

  const audioBuffer = Buffer.from(await response.arrayBuffer());
  if (!audioBuffer.length) throw new Error('Preview file is empty');
  if (audioBuffer.length > MAX_PREVIEW_BYTES) {
    throw new Error('Preview file is larger than the allowed limit');
  }

  await ctx.replyWithAudio(
    Input.fromBuffer(audioBuffer, safeFileName(track.title, track.artist)),
    {
      title: track.title,
      performer: track.artist,
      caption: '🎧 MP3-превью из каталога Deezer. Это короткий фрагмент, не полная версия песни.'
    }
  );
}

async function showSearch(ctx, query) {
  const clean = query.trim().slice(0, 180);
  if (!clean) return ctx.reply('Напиши название песни или исполнителя.');

  await ctx.reply('🔎 Ищу музыку…');

  try {
    const tracks = await searchDeezer(clean);
    if (!tracks.length) {
      return ctx.reply('Ничего не нашёл в каталоге. Попробуй другое название.');
    }

    await ctx.reply('🎵 Результаты по запросу: <b>' + esc(clean) + '</b>', {
      parse_mode: 'HTML'
    });

    for (const [i, track] of tracks.slice(0, PAGE_SIZE).entries()) {
      const title = esc(track.title);
      const artistName = track.artist?.name || 'Неизвестный исполнитель';
      const artist = esc(artistName);
      const album = esc(track.album?.title || '');
      const duration = track.duration
        ? Math.floor(track.duration / 60) + ':' +
          String(track.duration % 60).padStart(2, '0')
        : '—';

      const hasPreview = Boolean(track.preview);
      const description = hasPreview
        ? '<i>Есть короткое MP3-превью. Нажми кнопку ниже, и бот отправит аудиофайл прямо сюда.</i>'
        : '<i>Для этого трека каталог не предоставил MP3-превью.</i>';

      const caption = '<b>' + (i + 1) + '. ' + title + '</b>\n' +
        '👤 ' + artist + '\n' +
        '💿 ' + album + '\n' +
        '⏱ ' + duration + '\n\n' + description;

      const keyboard = previewKeyboard(track);
      const extra = {
        parse_mode: 'HTML',
        ...(keyboard ? { reply_markup: keyboard.reply_markup } : {})
      };

      if (track.album?.cover_medium) {
        await ctx.replyWithPhoto(track.album.cover_medium, {
          caption,
          ...extra
        });
      } else {
        await ctx.reply(caption, extra);
      }
    }
  } catch (error) {
    console.error('Search error:', error);
    await ctx.reply('Не удалось выполнить поиск сейчас. Попробуй ещё раз немного позже.');
  }
}

bot.start(ctx => ctx.reply(
  '🎧 <b>BY ANDERSAN MUSIC BOT</b>\n\n' +
  'Ищи музыку по названию или исполнителю. Я покажу найденные треки и обложки. ' +
  'Если каталог предоставляет MP3-превью, нажми кнопку под треком: бот отправит аудиофайл прямо в Telegram.\n\n' +
  'Примечание: превью обычно длится около 30 секунд, полные версии доступны не для всех треков.\n\n' +
  'Отправь название песни или исполнителя.',
  { parse_mode: 'HTML' }
));

bot.command('help', ctx => ctx.reply(
  'Отправь название песни или исполнителя. Под треками с доступным превью появится кнопка «Получить MP3-файл». Бот отправляет аудио прямо в чат. Превью короткие, около 30 секунд.'
));

bot.action(/^preview_(\d{1,20})$/, async ctx => {
  const id = ctx.match[1];
  const track = previewCache.get(id);

  if (!track || track.expiresAt <= Date.now()) {
    previewCache.delete(id);
    return ctx.answerCbQuery('Превью устарело. Найди трек ещё раз.', { show_alert: true });
  }

  await ctx.answerCbQuery('Отправляю MP3-файл…');

  try {
    await sendPreview(ctx, track);
  } catch (error) {
    console.error('Preview send error:', error);
    await ctx.reply('Не получилось отправить этот MP3-файл. Попробуй другое превью или повтори поиск позже.');
  }
});

bot.on('text', async ctx => {
  const text = ctx.message.text || '';
  if (text.startsWith('/')) return;
  await showSearch(ctx, text);
});

bot.catch(err => console.error('Telegram bot error:', err));

bot.launch().then(() => console.log('BY ANDERSAN MUSIC BOT is running.'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
