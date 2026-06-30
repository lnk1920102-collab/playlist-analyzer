// pages/api/youtube.js
// 서버에서 YouTube Data API를 호출해서 CORS 문제를 우회합니다.

function parseISODuration(d) {
  if (!d) return 0;
  const m = d.match(/PT(\d+H)?(\d+M)?(\d+S)?/);
  if (!m) return 0;
  const h = parseInt(m[1]) || 0;
  const min = parseInt(m[2]) || 0;
  const s = parseInt(m[3]) || 0;
  return h * 3600 + min * 60 + s;
}

const MOOD_TAGS = {
  "모닝": ["morning", "아침", "모닝", "오전", "출근"],
  "여름/여행": ["summer", "여름", "travel", "여행", "sunshine", "햇살"],
  "카페": ["cafe", "카페", "coffee", "커피"],
  "나이트/칠": ["night", "밤", "cozy", "lofi", "lo-fi", "chill", "칠"],
  "재즈/그루브": ["jazz", "재즈", "jazzhop", "groove", "그루브"],
  "힙합/R&B": ["hiphop", "힙합", "r&b", "rnb", "알앤비"],
  "팝": ["pop", "팝"],
  "워크/포커스": ["work", "focus", "office", "오피스", "집중", "study"],
};

function tagMood(title) {
  const lower = title.toLowerCase();
  const found = [];
  for (const [tag, keywords] of Object.entries(MOOD_TAGS)) {
    if (keywords.some((k) => lower.includes(k.toLowerCase()))) found.push(tag);
  }
  return found.length ? found : ["기타"];
}

async function resolveChannelId(handleOrUrl, apiKey) {
  let handle = handleOrUrl.trim();
  handle = handle.replace(/^https?:\/\/(www\.)?youtube\.com\//, "");
  handle = handle.replace(/\/$/, "");
  if (handle.startsWith("channel/")) return handle.replace("channel/", "");
  if (handle.startsWith("@")) handle = handle.slice(1);
  if (handle.startsWith("c/")) handle = handle.slice(2);
  if (handle.startsWith("user/")) handle = handle.slice(5);

  let res = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?part=id,snippet&forHandle=${encodeURIComponent(
      handle
    )}&key=${apiKey}`
  );
  let data = await res.json();
  if (data.error) throw new Error(data.error.message);
  if (data.items && data.items.length > 0) return data.items[0].id;

  res = await fetch(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${encodeURIComponent(
      handle
    )}&key=${apiKey}`
  );
  data = await res.json();
  if (data.error) throw new Error(data.error.message);
  if (data.items && data.items.length > 0) return data.items[0].snippet.channelId;

  throw new Error("채널을 찾을 수 없어요. 주소를 다시 확인해주세요.");
}

async function fetchChannelVideos(channelId, apiKey) {
  const chRes = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet,statistics&id=${channelId}&key=${apiKey}`
  );
  const chData = await chRes.json();
  if (chData.error) throw new Error(chData.error.message);
  if (!chData.items || chData.items.length === 0) throw new Error("채널 정보를 가져올 수 없어요.");
  const channelInfo = chData.items[0];
  const uploadsPlaylistId = channelInfo.contentDetails.relatedPlaylists.uploads;

  let videos = [];
  let pageToken = "";
  let pages = 0;
  do {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${uploadsPlaylistId}&maxResults=50&pageToken=${pageToken}&key=${apiKey}`
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    videos = videos.concat(data.items || []);
    pageToken = data.nextPageToken || "";
    pages++;
  } while (pageToken && pages < 10);

  const videoIds = videos.map((v) => v.contentDetails.videoId);
  let statsMap = {};
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet,contentDetails&id=${batch.join(
        ","
      )}&key=${apiKey}`
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    (data.items || []).forEach((item) => {
      statsMap[item.id] = item;
    });
  }

  const merged = videos
    .map((v) => {
      const id = v.contentDetails.videoId;
      const stat = statsMap[id];
      if (!stat) return null;
      return {
        id,
        title: stat.snippet.title,
        publishedAt: stat.snippet.publishedAt,
        thumbnail: stat.snippet.thumbnails?.medium?.url || stat.snippet.thumbnails?.default?.url,
        views: parseInt(stat.statistics.viewCount || "0"),
        likes: parseInt(stat.statistics.likeCount || "0"),
        comments: parseInt(stat.statistics.commentCount || "0"),
        durationSec: parseISODuration(stat.contentDetails.duration),
        moods: tagMood(stat.snippet.title),
      };
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

  return {
    channelTitle: channelInfo.snippet.title,
    channelThumbnail: channelInfo.snippet.thumbnails?.default?.url,
    subscriberCount: parseInt(channelInfo.statistics.subscriberCount || "0"),
    videos: merged,
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST 요청만 허용돼요." });
  }
  const { channelInput } = req.body;
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: "서버에 YouTube API 키가 설정되어 있지 않아요." });
  }
  if (!channelInput) {
    return res.status(400).json({ error: "채널 주소를 입력해주세요." });
  }

  try {
    const channelId = await resolveChannelId(channelInput, apiKey);
    const result = await fetchChannelVideos(channelId, apiKey);
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ error: e.message || "알 수 없는 오류가 발생했어요." });
  }
}
