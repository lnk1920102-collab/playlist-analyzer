import { useState } from "react";
import {
  TrendingUp,
  TrendingDown,
  Sparkles,
  AlertCircle,
  Plus,
  X,
  RefreshCw,
  Music,
  Image as ImageIcon,
  Type,
  ChevronRight,
} from "lucide-react";

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days < 1) return "오늘";
  if (days < 30) return `${days}일 전`;
  const months = Math.floor(days / 30);
  return `${months}개월 전`;
}

function analyzeChannel(videos) {
  if (!videos.length) return null;
  const avg = videos.reduce((s, v) => s + v.views, 0) / videos.length;
  const sorted = [...videos].sort((a, b) => b.views - a.views);
  const top = sorted.slice(0, Math.max(3, Math.ceil(videos.length * 0.25)));
  const bottom = sorted.slice(-Math.max(3, Math.ceil(videos.length * 0.25)));

  const moodStats = {};
  videos.forEach((v) => {
    v.moods.forEach((m) => {
      if (!moodStats[m]) moodStats[m] = { count: 0, totalViews: 0 };
      moodStats[m].count += 1;
      moodStats[m].totalViews += v.views;
    });
  });
  const moodRanked = Object.entries(moodStats)
    .map(([mood, s]) => ({ mood, avg: s.totalViews / s.count, count: s.count }))
    .sort((a, b) => b.avg - a.avg);

  const recent5 = videos.slice(0, 5);
  const prior5 = videos.slice(5, 10);
  const recentAvg = recent5.length ? recent5.reduce((s, v) => s + v.views, 0) / recent5.length : 0;
  const priorAvg = prior5.length ? prior5.reduce((s, v) => s + v.views, 0) / prior5.length : recentAvg;
  const trend = priorAvg > 0 ? ((recentAvg - priorAvg) / priorAvg) * 100 : 0;

  const variance = videos.reduce((s, v) => s + Math.pow(v.views - avg, 2), 0) / videos.length;
  const cv = avg > 0 ? Math.sqrt(variance) / avg : 0;

  return { avg, top, bottom, moodRanked, trend, cv };
}

function StatPill({ label }) {
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-stone-600 bg-stone-100">
      {label}
    </span>
  );
}

export default function Home() {
  const [channels, setChannels] = useState([]);
  const [channelInput, setChannelInput] = useState("");
  const [activeIdx, setActiveIdx] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [recoLoading, setRecoLoading] = useState(false);
  const [recoError, setRecoError] = useState("");

  const addChannel = () => {
    if (!channelInput.trim() || channels.length >= 3) return;
    setChannels((prev) => [
      ...prev,
      { input: channelInput.trim(), status: "idle", data: null, analysis: null, error: null },
    ]);
    setChannelInput("");
  };

  const removeChannel = (idx) => {
    setChannels((prev) => prev.filter((_, i) => i !== idx));
    if (activeIdx === idx) setActiveIdx(null);
  };

  const analyzeOne = async (idx) => {
    setChannels((prev) => prev.map((c, i) => (i === idx ? { ...c, status: "loading", error: null } : c)));
    try {
      const res = await fetch("/api/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelInput: channels[idx].input }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "분석에 실패했어요.");
      const analysis = analyzeChannel(result.videos);
      setChannels((prev) => prev.map((c, i) => (i === idx ? { ...c, status: "done", data: result, analysis } : c)));
      setActiveIdx(idx);
    } catch (e) {
      setChannels((prev) => prev.map((c, i) => (i === idx ? { ...c, status: "error", error: e.message } : c)));
    }
  };

  const activeChannel = activeIdx !== null ? channels[activeIdx] : null;

  const handleGenerateReco = async () => {
    if (!activeChannel || !activeChannel.data) return;
    setRecoLoading(true);
    setRecoError("");
    setRecommendation(null);
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelTitle: activeChannel.data.channelTitle,
          analysis: activeChannel.analysis,
        }),
      });
      const reco = await res.json();
      if (!res.ok) throw new Error(reco.error || "기획안 생성에 실패했어요.");
      setRecommendation(reco);
    } catch (e) {
      setRecoError(e.message);
    } finally {
      setRecoLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full"
      style={{ background: "linear-gradient(180deg, #FBF8F3 0%, #F5EFE4 100%)" }}
    >
      <div className="max-w-5xl mx-auto px-5 py-10">
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-lg bg-stone-900 flex items-center justify-center">
              <Music size={16} className="text-amber-300" />
            </div>
            <span className="text-xs font-semibold tracking-widest text-stone-400 uppercase">
              Playlist Lab
            </span>
          </div>
          <h1 className="text-3xl text-stone-900 font-bold leading-tight" style={{ fontFamily: "'Noto Serif KR', serif" }}>
            플레이리스트 채널 진단소
          </h1>
          <p className="text-stone-500 text-sm mt-1.5">
            채널 데이터를 분석해서, 다음 영상의 음악 · 제목 · 썸네일을 추천해드려요.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 mb-6 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <label className="text-xs font-semibold text-stone-500">채널 등록 ({channels.length}/3)</label>
          </div>
          <div className="flex gap-2 mb-3">
            <input
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addChannel()}
              placeholder="@GrooveLolly 또는 채널 URL"
              disabled={channels.length >= 3}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/10 focus:border-stone-400 disabled:opacity-50"
            />
            <button
              onClick={addChannel}
              disabled={channels.length >= 3 || !channelInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-medium flex items-center gap-1.5 disabled:opacity-30 hover:bg-stone-800 transition-colors"
            >
              <Plus size={15} /> 추가
            </button>
          </div>

          <div className="space-y-2">
            {channels.map((ch, idx) => (
              <div
                key={idx}
                className={`flex items-center gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                  activeIdx === idx ? "border-stone-900 bg-stone-50" : "border-stone-150 hover:bg-stone-50"
                }`}
                onClick={() => ch.status === "done" && setActiveIdx(idx)}
              >
                {ch.data?.channelThumbnail ? (
                  <img src={ch.data.channelThumbnail} className="w-9 h-9 rounded-full object-cover" alt="" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-stone-200 flex items-center justify-center text-stone-400">
                    <Music size={14} />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-stone-800 truncate">
                    {ch.data?.channelTitle || ch.input}
                  </div>
                  {ch.status === "done" && (
                    <div className="text-xs text-stone-400">
                      구독자 {ch.data.subscriberCount.toLocaleString()}명 · 영상 {ch.data.videos.length}개
                    </div>
                  )}
                  {ch.status === "error" && (
                    <div className="text-xs text-rose-500 flex items-center gap-1">
                      <AlertCircle size={11} /> {ch.error}
                    </div>
                  )}
                  {ch.status === "loading" && (
                    <div className="text-xs text-stone-400 flex items-center gap-1">
                      <RefreshCw size={11} className="animate-spin" /> 데이터 수집 중...
                    </div>
                  )}
                </div>
                {ch.status !== "done" && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      analyzeOne(idx);
                    }}
                    disabled={ch.status === "loading"}
                    className="px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 disabled:opacity-50"
                  >
                    분석
                  </button>
                )}
                {ch.status === "done" && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      analyzeOne(idx);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-stone-500 text-xs flex items-center gap-1 hover:bg-stone-100"
                  >
                    <RefreshCw size={11} /> 갱신
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    removeChannel(idx);
                  }}
                  className="text-stone-300 hover:text-stone-500"
                >
                  <X size={15} />
                </button>
              </div>
            ))}
            {channels.length === 0 && (
              <p className="text-sm text-stone-400 text-center py-4">분석할 채널을 추가해주세요 (최대 3개)</p>
            )}
          </div>
        </div>

        {activeChannel && activeChannel.status === "done" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-xl font-bold text-stone-900" style={{ fontFamily: "'Noto Serif KR', serif" }}>
                  {activeChannel.data.channelTitle} 진단 결과
                </h2>
                <StatPill label={`평균 조회수 ${Math.round(activeChannel.analysis.avg).toLocaleString()}회`} />
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="rounded-xl bg-stone-50 p-4">
                  <div className="text-xs text-stone-400 mb-1">최근 트렌드 (최근 5개 vs 이전 5개)</div>
                  <div
                    className={`text-2xl font-bold flex items-center gap-1 ${
                      activeChannel.analysis.trend >= 0 ? "text-emerald-600" : "text-rose-500"
                    }`}
                  >
                    {activeChannel.analysis.trend >= 0 ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                    {activeChannel.analysis.trend >= 0 ? "+" : ""}
                    {activeChannel.analysis.trend.toFixed(0)}%
                  </div>
                </div>
                <div className="rounded-xl bg-stone-50 p-4">
                  <div className="text-xs text-stone-400 mb-1">성과 편차 (변동성)</div>
                  <div className="text-2xl font-bold text-stone-800">
                    {activeChannel.analysis.cv > 1.2 ? "큼" : activeChannel.analysis.cv > 0.6 ? "보통" : "안정"}
                  </div>
                </div>
              </div>

              <div className="mb-2">
                <h3 className="text-sm font-semibold text-stone-700 mb-3">무드별 평균 조회수</h3>
                <div className="space-y-2">
                  {activeChannel.analysis.moodRanked.map((m, i) => {
                    const maxAvg = activeChannel.analysis.moodRanked[0].avg;
                    const pct = (m.avg / maxAvg) * 100;
                    return (
                      <div key={m.mood} className="flex items-center gap-3">
                        <span className="text-xs w-20 text-stone-500 shrink-0">{m.mood}</span>
                        <div className="flex-1 h-2 bg-stone-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${i === 0 ? "bg-amber-400" : "bg-stone-300"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs w-16 text-right text-stone-600 font-medium shrink-0">
                          {Math.round(m.avg).toLocaleString()}
                        </span>
                        <span className="text-[10px] w-10 text-stone-400 shrink-0">{m.count}개</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-stone-700 mb-4 flex items-center gap-1.5">
                <TrendingUp size={15} className="text-emerald-500" /> 가장 잘 된 영상
              </h3>
              <div className="space-y-3">
                {activeChannel.analysis.top.slice(0, 4).map((v) => (
                  <div key={v.id} className="flex items-center gap-3">
                    <img src={v.thumbnail} className="w-16 h-10 rounded-md object-cover shrink-0" alt="" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-stone-800 truncate">{v.title}</div>
                      <div className="text-xs text-stone-400 flex items-center gap-1.5 mt-0.5">
                        <span>{v.views.toLocaleString()}회</span>
                        <span>·</span>
                        <span>{timeAgo(v.publishedAt)}</span>
                        <span>·</span>
                        <span>{v.moods.join(", ")}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-stone-900 rounded-2xl p-6 text-white">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-lg font-bold flex items-center gap-2" style={{ fontFamily: "'Noto Serif KR', serif" }}>
                  <Sparkles size={18} className="text-amber-300" /> 다음 영상 기획안
                </h3>
                <button
                  onClick={handleGenerateReco}
                  disabled={recoLoading}
                  className="px-4 py-2 rounded-xl bg-amber-300 text-stone-900 text-sm font-semibold hover:bg-amber-200 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {recoLoading ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" /> 생성 중...
                    </>
                  ) : (
                    <>
                      기획안 받기 <ChevronRight size={14} />
                    </>
                  )}
                </button>
              </div>
              <p className="text-stone-400 text-xs mb-4">위 데이터를 근거로 음악 무드, 제목, 썸네일 컨셉을 추천해드려요.</p>

              {recoError && <div className="bg-rose-500/10 text-rose-300 text-sm p-3 rounded-xl mb-3">{recoError}</div>}

              {recommendation && (
                <div className="space-y-5 mt-2">
                  <div className="bg-white/5 rounded-xl p-4">
                    <div className="text-xs text-amber-300 font-semibold mb-1">진단</div>
                    <p className="text-sm text-stone-100">{recommendation.diagnosis}</p>
                  </div>

                  <div className="bg-white/5 rounded-xl p-4">
                    <div className="text-xs text-amber-300 font-semibold mb-1 flex items-center gap-1">
                      <Music size={12} /> 추천 음악 무드
                    </div>
                    <p className="text-sm font-medium text-white mb-1.5">{recommendation.recommended_mood}</p>
                    <p className="text-xs text-stone-400">{recommendation.reasoning}</p>
                  </div>

                  <div className="bg-white/5 rounded-xl p-4">
                    <div className="text-xs text-amber-300 font-semibold mb-2 flex items-center gap-1">
                      <Type size={12} /> 제목 후보
                    </div>
                    <div className="space-y-1.5">
                      {recommendation.titles?.map((t, i) => (
                        <div key={i} className="text-sm text-stone-100 flex gap-2">
                          <span className="text-stone-500">{i + 1}.</span> {t}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/5 rounded-xl p-4">
                    <div className="text-xs text-amber-300 font-semibold mb-2 flex items-center gap-1">
                      <ImageIcon size={12} /> 썸네일 컨셉
                    </div>
                    <div className="space-y-3">
                      {recommendation.thumbnail_concepts?.map((c, i) => (
                        <div key={i}>
                          <div className="text-sm font-medium text-white">{c.concept}</div>
                          <div className="text-xs text-stone-400 mt-0.5">{c.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
