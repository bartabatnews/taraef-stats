import fs from 'node:fs/promises';

const YT_KEY = process.env.YT_KEY || '';
const YT_CHANNEL = process.env.YT_CHANNEL || 'UCq0WMdqY2ioGA5B0xW46AQQ';
const TT_USER = (process.env.TT_USER || '').replace(/^@/, '');
const OUT = new URL('./data.json', import.meta.url);
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

async function prev() {
  try { return JSON.parse(await fs.readFile(OUT, 'utf8')); } catch { return {}; }
}

async function youtube() {
  if (!YT_KEY) return null;
  const base = 'https://www.googleapis.com/youtube/v3';
  const chRes = await fetch(`${base}/channels?part=statistics,contentDetails&id=${YT_CHANNEL}&key=${YT_KEY}`);
  if (!chRes.ok) throw new Error(`youtube channels ${chRes.status}`);
  const ch = (await chRes.json()).items?.[0];
  if (!ch) throw new Error('youtube: channel not found');
  const s = ch.statistics;
  const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
  let items = [];
  if (uploads) {
    const plRes = await fetch(`${base}/playlistItems?part=snippet&maxResults=6&playlistId=${uploads}&key=${YT_KEY}`);
    const ids = ((await plRes.json()).items || []).map(i => i.snippet.resourceId.videoId).filter(Boolean);
    if (ids.length) {
      const vRes = await fetch(`${base}/videos?part=statistics,snippet&id=${ids.join(',')}&key=${YT_KEY}`);
      items = ((await vRes.json()).items || []).map(v => ({
        id: v.id,
        title: v.snippet.title,
        views: Number(v.statistics.viewCount || 0),
        published: v.snippet.publishedAt
      }));
    }
  }
  return { subs: Number(s.subscriberCount), views: Number(s.viewCount), videos: Number(s.videoCount), items };
}

async function tiktok() {
  if (!TT_USER) return null;
  const res = await fetch(`https://www.tiktok.com/@${encodeURIComponent(TT_USER)}`, {
    headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' }
  });
  if (!res.ok) throw new Error(`tiktok profile ${res.status}`);
  const html = await res.text();
  const num = (k) => { const m = html.match(new RegExp(`"${k}":(\\d+)`)); return m ? Number(m[1]) : null; };
  const followers = num('followerCount');
  if (followers === null) throw new Error('tiktok: counts not found in page');
  return { followers, likes: num('heartCount'), videos: num('videoCount'), items: [] };
}

const old = await prev();
const out = { updated: new Date().toISOString(), youtube: old.youtube || {}, tiktok: old.tiktok || {} };

try {
  const y = await youtube();
  if (y) out.youtube = { ...y, history: [...(old.youtube?.history || []), { ts: out.updated, subs: y.subs, views: y.views }].slice(-2000) };
} catch (e) { console.error('youtube failed:', e.message); }

try {
  const t = await tiktok();
  if (t) out.tiktok = { ...t, history: [...(old.tiktok?.history || []), { ts: out.updated, followers: t.followers, likes: t.likes }].slice(-2000) };
} catch (e) { console.error('tiktok failed:', e.message); }

if (!out.youtube.subs && !out.tiktok.followers) {
  console.error('nothing fetched, leaving data.json untouched');
  process.exit(1);
}
await fs.writeFile(OUT, JSON.stringify(out, null, 2) + '\n');
console.log('wrote data.json', JSON.stringify({ yt: out.youtube.subs, tt: out.tiktok.followers }));
