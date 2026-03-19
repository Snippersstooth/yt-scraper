require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { fal } = require('@fal-ai/client');

const app = express();
const PORT = process.env.PORT || 3001;
const API_KEY = process.env.YOUTUBE_API_KEY;

app.use(cors());
app.use(express.json());

// Set FAL_KEY for the SDK
process.env.FAL_KEY = process.env.FAL_KEY || '';

// ── Helpers ────────────────────────────────────────────────────────
function parseDuration(iso) {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '0s';
  const h = parseInt(match[1] || 0);
  const m = parseInt(match[2] || 0);
  const s = parseInt(match[3] || 0);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function durationToSeconds(iso) {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  return (parseInt(match[1] || 0) * 3600) + (parseInt(match[2] || 0) * 60) + parseInt(match[3] || 0);
}

// Increased threshold to 70s because YouTube sometimes pads durations
function isShort(dur) { return durationToSeconds(dur) <= 70; }

async function resolveChannelIdAndPlaylist(url) {
  console.log(`Resolving: ${url}`);
  const idMatch = url.match(/youtube\.com\/channel\/(UC[\w-]+)/);
  let channelId = idMatch?.[1];
  
  // Extract handle, removing @ if present
  const handleMatch = url.match(/youtube\.com\/@?([\w.-]+)/);
  const cMatch = url.match(/youtube\.com\/(?:c|user)\/([\w.-]+)/);
  let handle = handleMatch?.[1] || cMatch?.[1];

  if (!channelId && handle) {
    console.log(`Searching for handle: ${handle}`);
    // Try resolving handle to channel ID
    const res = await axios.get('https://www.googleapis.com/youtube/v3/channels', {
      params: { part: 'id,contentDetails', forHandle: handle, key: API_KEY }
    });
    if (res.data.items?.length) {
      console.log(`Found via forHandle: ${res.data.items[0].id}`);
      return { 
        channelId: res.data.items[0].id, 
        uploadsPlaylistId: res.data.items[0].contentDetails.relatedPlaylists.uploads 
      };
    }
    
    // Fallback: search for handle
    console.log(`Handle search failed, falling back to general search for: ${handle}`);
    const s = await axios.get('https://www.googleapis.com/youtube/v3/search', {
      params: { part: 'snippet', q: handle, type: 'channel', maxResults: 1, key: API_KEY }
    });
    if (s.data.items?.length) {
       channelId = s.data.items[0].snippet.channelId;
       console.log(`Found via search: ${channelId}`);
    }
  }

  if (channelId) {
    const res = await axios.get('https://www.googleapis.com/youtube/v3/channels', {
      params: { part: 'id,contentDetails', id: channelId, key: API_KEY }
    });
    if (res.data.items?.length) {
      return { 
        channelId: res.data.items[0].id, 
        uploadsPlaylistId: res.data.items[0].contentDetails.relatedPlaylists.uploads 
      };
    }
  }
  throw new Error('Could not resolve channel ID');
}

async function getVideoIdsFromPlaylist(playlistId, max) {
  console.log(`Fetching items from playlist: ${playlistId}`);
  const res = await axios.get('https://www.googleapis.com/youtube/v3/playlistItems', {
    params: { 
      part: 'contentDetails', 
      playlistId, 
      maxResults: Math.min(max * 10, 50), // Overfetch aggressively
      key: API_KEY 
    }
  });
  const ids = res.data.items.map(item => item.contentDetails.videoId);
  console.log(`Found ${ids.length} raw IDs in playlist`);
  return ids;
}

async function getVideoDetails(videoIds) {
  if (videoIds.length === 0) return [];
  const details = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const res = await axios.get('https://www.googleapis.com/youtube/v3/videos', {
      params: { part: 'snippet,statistics,contentDetails', id: batch.join(','), key: API_KEY }
    });
    details.push(...res.data.items);
  }
  return details;
}

// ── Transcription with fal.ai (Robust Upload Flow) ────────────────
async function transcribeWithFal(videoId) {
  if (!process.env.FAL_KEY) return "FAL_KEY Missing";
  const tmpDir = path.join(__dirname, 'tmp');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir);
  const outputTemplate = path.join(tmpDir, `${videoId}.%(ext)s`);

  try {
    console.log(`[fal.ai] Downloading audio for ${videoId}...`);
    execSync(
      `yt-dlp -f ba --output "${outputTemplate}" "https://www.youtube.com/watch?v=${videoId}"`,
      { stdio: 'ignore', timeout: 40000 }
    );

    const files = fs.readdirSync(tmpDir).filter(f => f.startsWith(videoId));
    if (files.length === 0) {
      console.error(`[fal.ai] No audio file created for ${videoId}`);
      return null;
    }
    const audioPath = path.join(tmpDir, files[0]);

    console.log(`[fal.ai] Uploading ${files[0]}...`);
    const fileBuffer = fs.readFileSync(audioPath);
    const uploadedUrl = await fal.storage.upload(fileBuffer, {
      fileName: files[0],
    });

    console.log(`[fal.ai] Transcribing via Whisper...`);
    const result = await fal.subscribe('fal-ai/whisper', {
      input: { audio_url: uploadedUrl },
    });

    fs.unlinkSync(audioPath);
    return result.data.text || null;
  } catch (err) {
    console.error(`[fal.ai] Error [${videoId}]: ${err.message}`);
    try {
      const leftovers = fs.readdirSync(tmpDir).filter(f => f.startsWith(videoId));
      leftovers.forEach(f => fs.unlinkSync(path.join(tmpDir, f)));
    } catch {}
    return null;
  }
}

// ── API endpoint ──────────────────────────────────────────────────
app.post('/api/scrape', async (req, res) => {
  const { channelUrl, videoType, maxVideos } = req.body;
  console.log(`\n--- NEW SCRAPE REQUEST ---`);
  console.log(`URL: ${channelUrl}, Type: ${videoType}, Max: ${maxVideos}`);
  if (!channelUrl) return res.status(400).json({ error: 'Channel URL is required' });

  try {
    const { channelId, uploadsPlaylistId } = await resolveChannelIdAndPlaylist(channelUrl);
    
    const rawIds = await getVideoIdsFromPlaylist(uploadsPlaylistId, maxVideos || 10);
    const details = await getVideoDetails(rawIds);

    let filtered = details.filter(v => {
      const dur = v.contentDetails.duration;
      const isS = isShort(dur);
      if (videoType === 'shorts') return isS;
      if (videoType === 'videos') return !isS;
      return true;
    });

    console.log(`Filtered to ${filtered.length} matching videos`);

    filtered.sort((a, b) => new Date(b.snippet.publishedAt) - new Date(a.snippet.publishedAt));
    const finalBatch = filtered.slice(0, maxVideos || 10);

    const videos = [];
    for (const v of finalBatch) {
       console.log(`Scraping: ${v.snippet.title} (${v.id})`);
       const transcript = await transcribeWithFal(v.id);
       videos.push({
         id: v.id,
         title: v.snippet.title,
         thumbnail: v.snippet.thumbnails?.medium?.url || '',
         views: parseInt(v.statistics.viewCount || 0),
         likes: parseInt(v.statistics.likeCount || 0),
         duration: parseDuration(v.contentDetails.duration),
         publishedAt: v.snippet.publishedAt,
         transcript
       });
    }

    console.log(`Done. Returning ${videos.length} videos.`);
    res.json({ videos, channelId, total: videos.length });
  } catch (err) {
    console.error(`Scrape Error: ${err.message}`);
    res.status(500).json({ error: err.message || 'Scrape failed' });
  }
});

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
