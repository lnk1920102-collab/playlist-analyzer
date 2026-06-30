// pages/api/recommend.js
// 서버에서 Anthropic API를 호출해서 다음 영상 기획안을 생성합니다.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST 요청만 허용돼요." });
  }
  const { channelTitle, analysis } = req.body;
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: "서버에 Anthropic API 키가 설정되어 있지 않아요." });
  }

  const topMoods = analysis.moodRanked.slice(0, 3);
  const worstMoods = analysis.moodRanked.slice(-2);
  const topTitles = analysis.top
    .slice(0, 5)
    .map((v) => `- "${v.title}" (조회수 ${v.views.toLocaleString()})`)
    .join("\n");
  const bottomTitles = analysis.bottom
    .slice(0, 3)
    .map((v) => `- "${v.title}" (조회수 ${v.views.toLocaleString()})`)
    .join("\n");

  const prompt = `너는 유튜브 플레이리스트 채널 전문 컨설턴트야. 아래는 "${channelTitle}" 채널의 실제 데이터 분석 결과야.

[가장 잘 된 영상들]
${topTitles}

[가장 안 된 영상들]
${bottomTitles}

[무드별 평균 조회수 순위]
${topMoods.map((m) => `- ${m.mood}: 평균 ${Math.round(m.avg).toLocaleString()}회 (${m.count}개 영상)`).join("\n")}

[성과 낮은 무드]
${worstMoods.map((m) => `- ${m.mood}: 평균 ${Math.round(m.avg).toLocaleString()}회`).join("\n")}

[최근 트렌드]
최근 5개 영상 평균 조회수가 이전 5개 대비 ${analysis.trend >= 0 ? "+" : ""}${analysis.trend.toFixed(0)}% 변화했어.

이 데이터를 바탕으로, 다음에 올릴 영상 기획안을 JSON으로만 응답해줘. 다른 설명, 마크다운 없이 순수 JSON만:

{
  "diagnosis": "한 문장으로 이 채널의 핵심 문제 진단",
  "recommended_mood": "추천 음악 무드/장르 (구체적으로)",
  "reasoning": "왜 이 무드를 추천하는지 데이터 근거 2-3문장",
  "titles": ["제목 후보1", "제목 후보2", "제목 후보3"],
  "thumbnail_concepts": [
    {"concept": "컨셉명", "description": "구체적 설명 (색감, 구도, 인물 표정/포즈, 소품)"},
    {"concept": "컨셉명2", "description": "설명2"},
    {"concept": "컨셉명3", "description": "설명3"}
  ]
}`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1000,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    const text = data.content.find((c) => c.type === "text")?.text || "{}";
    const clean = text.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);
    return res.status(200).json(parsed);
  } catch (e) {
    return res.status(500).json({ error: e.message || "기획안 생성에 실패했어요." });
  }
}
