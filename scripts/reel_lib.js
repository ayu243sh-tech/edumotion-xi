// Shared builder turning compact curated NCERT reel tuples into full ReelPlayer JSON objects.
const SUBJECT_THEMES = {
  History: ["terracotta", "sandstone", "maroon", "carnelian"],
  Economics: ["emerald", "royal", "sandstone", "maroon"],
  "Political Science": ["royal", "maroon", "carnelian", "emerald"],
  English: ["maroon", "royal", "sandstone", "terracotta"],
  "Physical Education": ["emerald", "carnelian", "terracotta", "royal"],
  Yoga: ["emerald", "sandstone", "terracotta", "royal"],
  Physics: ["royal", "maroon", "emerald", "carnelian"],
  Chemistry: ["carnelian", "emerald", "royal", "maroon"],
  Mathematics: ["maroon", "royal", "emerald", "sandstone"],
  Geography: ["sandstone", "emerald", "terracotta", "royal"],
  Science: ["emerald", "royal", "carnelian", "maroon"],
  "Social Science": ["terracotta", "sandstone", "royal", "maroon"],
  Hindi: ["sandstone", "maroon", "terracotta", "carnelian"],
};

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Build reel array from compact chapter packs:
 * chapterDef = {
 *   idPrefix: "his12-ch1",
 *   class_level: "12",
 *   subject: "History",
 *   chapter: "Ch 1: Bricks, Beads & Bones",
 *   reels: [
 *     [badge, headline, big, sub, [p1, p2, p3], [q, [o1, o2, o3], ansIdx, explain], hiIntro, hiDetail]
 *   ]
 * }
 */
function buildChapterReels(chapterDef, themeOffset = 0) {
  const { idPrefix, class_level, subject, chapter, reels } = chapterDef;
  const palette = SUBJECT_THEMES[subject] || ["maroon", "royal", "emerald", "terracotta"];
  return reels.map((row, i) => {
    const [badge, headline, big, sub, points, quiz, hiIntro, hiDetail] = row;
    const [question, options, answer, explain] = quiz;
    if (!Array.isArray(options) || options.length < 2 || typeof answer !== "number" || answer < 0 || answer >= options.length) {
      throw new Error(`Invalid quiz in ${idPrefix} #${i + 1}: ${headline}`);
    }
    const theme = palette[(i + themeOffset) % palette.length];
    const badgeSlug = slugify(badge).slice(0, 18);
    const id = badgeSlug ? `${idPrefix}-r${i + 1}-${badgeSlug}` : `${idPrefix}-r${i + 1}`;
    const chLabel = chapter.split(":")[0].trim();
    return {
      id,
      type: "reel",
      class_level: String(class_level),
      subject,
      chapter,
      title: headline,
      theme,
      duration_sec: 35,
      slides: [
        {
          kind: "hook",
          badge: `${chLabel} · ${subject}`,
          big: String(big),
          headline,
          sub,
          narration: hiIntro,
        },
        {
          kind: "points",
          badge,
          headline: `${badge}: मुख्य बिंदु`,
          points,
          narration: hiDetail,
        },
        {
          kind: "stat",
          badge: "Exam Key",
          big: String(big),
          headline: "परीक्षा में क्या याद रखें",
          sub: explain,
          narration: `${hiIntro} याद रखें, ${options[answer]} सही उत्तर से जुड़ा मुख्य तथ्य है।`,
        },
        {
          kind: "quiz",
          badge: "Quick Recall",
          question,
          options,
          answer,
          explain,
          narration: `अब एक छोटा प्रश्न। ${hiDetail.split("।")[0]}। सही उत्तर चुनिए।`,
        },
      ],
    };
  });
}

function buildPack(chapters) {
  const out = [];
  chapters.forEach((ch, idx) => {
    out.push(...buildChapterReels(ch, idx));
  });
  return out;
}

module.exports = { buildChapterReels, buildPack };
