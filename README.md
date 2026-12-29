# BY ANDERSAN MUSIC BOT

Telegram music discovery bot.

## Features
- Search tracks by title or artist using the Deezer public search catalog.
- Show track title, artist, album cover and duration.
- Send an available Deezer MP3 preview directly into Telegram as an audio file.
- The sent audio appears in Telegram's built-in audio player and can be downloaded from the chat.
- Preview files are short clips (typically about 30 seconds), not full songs.
- Does not download protected full tracks or bypass DRM / platform restrictions.

## Deploy on Railway
1. Create a Telegram bot with BotFather.
2. In Railway, add the environment variable BOT_TOKEN with the bot token.
3. Deploy this repository. Railway runs npm start.

Never commit your Telegram bot token to GitHub.
