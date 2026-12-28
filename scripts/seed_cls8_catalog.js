// Idempotent catalog updater: adds Class 8 Science, Social Science, English, and Hindi
// subjects + all 53 NCERT new-syllabus chapters + Quizzes + Flashcards to data/seed_data.json
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const seedPath = path.join(DATA_DIR, "seed_data.json");
const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));

const THUMBS = {
  science: [
    "https://images.pexels.com/photos/256541/pexels-photo-256541.jpeg",
    "https://images.pexels.com/photos/9243552/pexels-photo-9243552.jpeg",
    "https://images.pexels.com/photos/11210286/pexels-photo-11210286.jpeg",
    "https://images.pexels.com/photos/33596415/pexels-photo-33596415.jpeg",
    "https://images.pexels.com/photos/8544954/pexels-photo-8544954.jpeg",
  ],
  "social-science": [
    "https://images.pexels.com/photos/35220738/pexels-photo-35220738.jpeg",
    "https://images.pexels.com/photos/36588603/pexels-photo-36588603.jpeg",
    "https://images.pexels.com/photos/12367652/pexels-photo-12367652.jpeg",
    "https://images.pexels.com/photos/87651/earth-blue-planet-globe-planet-87651.jpeg",
    "https://images.pexels.com/photos/466685/pexels-photo-466685.jpeg",
  ],
  english: [
    "https://images.pexels.com/photos/159581/law-book-law-library-legislation-159581.jpeg",
    "https://images.pexels.com/photos/2616865/pexels-photo-2616865.jpeg",
    "https://images.pexels.com/photos/14183652/pexels-photo-14183652.jpeg",
    "https://images.pexels.com/photos/32511262/pexels-photo-32511262.jpeg",
    "https://images.pexels.com/photos/2081199/pexels-photo-2081199.jpeg",
  ],
  hindi: [
    "https://images.pexels.com/photos/159581/law-book-law-library-legislation-159581.jpeg",
    "https://images.pexels.com/photos/1550337/pexels-photo-1550337.jpeg",
    "https://images.pexels.com/photos/4386429/pexels-photo-4386429.jpeg",
    "https://images.pexels.com/photos/2081199/pexels-photo-2081199.jpeg",
    "https://images.pexels.com/photos/8111882/pexels-photo-8111882.jpeg",
  ],
};

// 1. Ensure Science and Social Science exist in SUBJECTS and include class-8
seed.SUBJECTS = seed.SUBJECTS || [];
const ensureSubject = (def) => {
  const existing = seed.SUBJECTS.find((s) => s.id === def.id);
  if (existing) {
    for (const cid of def.classes) {
      if (!Array.isArray(existing.classes)) existing.classes = [];
      if (!existing.classes.includes(cid)) existing.classes.push(cid);
    }
  } else {
    seed.SUBJECTS.unshift(def);
  }
};

ensureSubject({
  id: "social-science",
  name: "Social Science",
  icon: "Globe2",
  color: "#B45309",
  classes: ["class-6", "class-7", "class-8", "class-9", "class-10"],
});
ensureSubject({
  id: "science",
  name: "Science",
  icon: "FlaskConical",
  color: "#0F766E",
  classes: ["class-6", "class-7", "class-8", "class-9", "class-10"],
});
ensureSubject({
  id: "english",
  name: "English",
  icon: "BookOpen",
  color: "#0F766E",
  classes: ["class-8"],
});
ensureSubject({
  id: "hindi",
  name: "Hindi",
  icon: "Languages",
  color: "#F5B400",
  classes: ["class-8"],
});

// 2. Load the 4 Class 8 packs directly so chapter names, quizzes, and flashcards stay 100% synced
const packs = [
  { subjectId: "science", bookLabel: "Curiosity", diff: ["Easy", "Medium", "Easy", "Medium", "Medium", "Medium", "Medium", "Medium", "Easy", "Medium", "Easy", "Easy", "Easy"], chapters: require("./pack_cls8_sci") },
  { subjectId: "social-science", bookLabel: "Exploring Society: India and Beyond", diff: ["Easy", "Medium", "Medium", "Hard", "Easy", "Medium", "Easy", "Easy", "Medium", "Easy", "Medium", "Easy", "Easy", "Easy", "Easy"], chapters: [...require("./pack_cls8_sst_a"), ...require("./pack_cls8_sst_b")] },
  { subjectId: "english", bookLabel: "Poorvi", diff: ["Easy", "Easy", "Easy", "Medium", "Easy", "Medium", "Medium", "Easy", "Easy", "Easy", "Easy", "Easy", "Medium", "Easy", "Medium"], chapters: [...require("./pack_cls8_eng_a"), ...require("./pack_cls8_eng_b")] },
  { subjectId: "hindi", bookLabel: "मल्हार (Malhar)", diff: ["Easy", "Easy", "Easy", "Medium", "Medium", "Easy", "Easy", "Medium", "Medium", "Easy"], chapters: require("./pack_cls8_hin") },
];

seed.CHAPTERS = (seed.CHAPTERS || []).filter((c) => !String(c.id || "").startsWith("ch8-"));
seed.QUIZZES = seed.QUIZZES || {};
seed.FLASHCARDS = seed.FLASHCARDS || {};

const added = [];
for (const pack of packs) {
  const thumbList = THUMBS[pack.subjectId] || THUMBS.science;
  pack.chapters.forEach((ch, idx) => {
    const chId = `ch8-${ch.idPrefix}`;
    const first3Topics = ch.reels.slice(0, 3).map((r) => r[0]).join(", ");
    const chapterObj = {
      id: chId,
      class_id: "class-8",
      subject_id: pack.subjectId,
      name: ch.chapter,
      difficulty: pack.diff[idx] || "Easy",
      duration: pack.subjectId === "hindi" ? "1h 15m" : pack.subjectId === "english" ? "1h 20m" : "1h 45m",
      thumbnail: thumbList[idx % thumbList.length],
      trending: idx === 0,
      overview: `NCERT ${pack.bookLabel} — ${first3Topics}. Includes 10 animated Hindi revision reels, quick quiz, and flashcards.`,
      video_url: "",
      notes_pdf: "",
    };
    seed.CHAPTERS.push(chapterObj);
    added.push(chId);

    // Populate matching Quiz questions directly from the chapter's 10 reels
    seed.QUIZZES[chId] = ch.reels.map((r) => {
      const [question, options, answer] = r[5];
      return { q: question, options, answer };
    });

    // Populate matching Flashcards directly from the chapter's 10 reels
    seed.FLASHCARDS[chId] = ch.reels.map((r) => ({
      front: `${r[0]}: ${r[1]}`,
      back: `${r[4].join(" • ")}`,
    }));
  });
}

fs.writeFileSync(seedPath, JSON.stringify(seed));
console.log(`Updated data/seed_data.json cleanly.`);
console.log(`Total SUBJECTS: ${seed.SUBJECTS.length}`);
console.log(`Total CHAPTERS: ${seed.CHAPTERS.length} (added ${added.length} Class 8 chapters)`);
const cls8Counts = {};
for (const c of seed.CHAPTERS.filter((x) => x.class_id === "class-8")) {
  cls8Counts[c.subject_id] = (cls8Counts[c.subject_id] || 0) + 1;
}
console.log("Class 8 chapters by subject:", cls8Counts);
