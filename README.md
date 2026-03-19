# YouTube Scraper - AI powered Channel Analytics

A professional-grade YouTube channel scraper with high-accuracy AI transcription powered by **fal.ai Whisper**.

## Features
- **AI Transcription**: Uses `fal-ai/whisper` (Whisper Large-v3) for industry-leading accuracy.
- **Smart Discovery**: Automatically fetches the latest videos and shorts from any channel handle.
- **Cost Efficient**: Defaults to "Shorts" to minimize transcription duration and API costs.
- **Modern Dark UI**: Premium glassmorphism design with real-time logs and SVG icons.
- **Exports**: Download full transcripts (TXT), metadata (CSV/JSON).

## Setup
1. Clone the repository.
2. Install dependencies:
   ```bash
   npm install
   cd client && npm install
   ```
3. Add your `YOUTUBE_API_KEY` and `FAL_KEY` to `.env`.
4. Run in development:
   ```bash
   npm run dev
   ```

## Tech Stack
- **Frontend**: React, Vite, Vanilla CSS.
- **Backend**: Node.js, Express, yt-dlp, fal.ai SDK.
- **APIs**: YouTube Data API v3, fal.ai Whisper API.
