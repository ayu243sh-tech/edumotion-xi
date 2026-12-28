const fs = require("fs");
const path = require("path");
const { buildPack } = require("./reel_lib");

const DATA_DIR = path.join(__dirname, "..", "data");
const writeJson = (name, arr) => {
  fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(arr, null, 2));
  console.log(`Wrote data/${name} -> ${arr.length} reels`);
};

const his12x = buildPack([...require("./pack_his12_a"), ...require("./pack_his12_b")]);
const eco12x = buildPack([...require("./pack_eco12_a"), ...require("./pack_eco12_b")]);
const pol12x = buildPack([...require("./pack_pol12_a"), ...require("./pack_pol12_b")]);
const cls12Extra = buildPack([...require("./pack_cls12_eng"), ...require("./pack_cls12_other")]);
const cls11 = buildPack([
  ...require("./pack_cls11_his"),
  ...require("./pack_cls11_pol_a"),
  ...require("./pack_cls11_pol_b"),
  ...require("./pack_cls11_core"),
]);
const cls10 = buildPack(require("./pack_cls10"));
const cls9 = buildPack(require("./pack_cls9"));
const cls8Sci = buildPack(require("./pack_cls8_sci"));
const cls8Sst = buildPack([...require("./pack_cls8_sst_a"), ...require("./pack_cls8_sst_b")]);
const cls8Eng = buildPack([...require("./pack_cls8_eng_a"), ...require("./pack_cls8_eng_b")]);
const cls8Hin = buildPack(require("./pack_cls8_hin"));

writeJson("shorts_his12_x.json", his12x);
writeJson("shorts_eco12_x.json", eco12x);
writeJson("shorts_pol12_x.json", pol12x);
writeJson("shorts_cls12_extra.json", cls12Extra);
writeJson("shorts_cls11.json", cls11);
writeJson("shorts_cls10.json", cls10);
writeJson("shorts_cls9.json", cls9);
writeJson("shorts_cls8_sci.json", cls8Sci);
writeJson("shorts_cls8_sst.json", cls8Sst);
writeJson("shorts_cls8_eng.json", cls8Eng);
writeJson("shorts_cls8_hin.json", cls8Hin);

// Full cross-file validation
const allFiles = [
  "short_data.json",
  "shorts_his12.json",
  "shorts_his12_x.json",
  "shorts_eco12.json",
  "shorts_eco12_x.json",
  "shorts_pol12.json",
  "shorts_pol12_x.json",
  "shorts_cls12_extra.json",
  "shorts_cls11.json",
  "shorts_cls10.json",
  "shorts_cls9.json",
  "shorts_cls8_sci.json",
  "shorts_cls8_sst.json",
  "shorts_cls8_eng.json",
  "shorts_cls8_hin.json",
];

const seen = new Set();
const dupes = [];
const errors = [];
const byChapter = {};
const byClassSubj = {};

for (const f of allFiles) {
  const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), "utf8"));
  const arr = Array.isArray(raw) ? raw : raw.SHORTS || [];
  for (const item of arr) {
    if (seen.has(item.id)) dupes.push(`${f}:${item.id}`);
    seen.add(item.id);
    if (!item.class_level || !item.subject || !item.chapter || !item.title) {
      errors.push(`${f}:${item.id} missing metadata`);
    }
    const csKey = `Class ${item.class_level} | ${item.subject}`;
    if (!byClassSubj[csKey]) byClassSubj[csKey] = { total: 0, reels: 0, yt: 0, chapters: new Set() };
    byClassSubj[csKey].total++;
    byClassSubj[csKey].chapters.add(item.chapter);
    const chKey = `${item.class_level} | ${item.subject} | ${item.chapter}`;
    if (!byChapter[chKey]) byChapter[chKey] = { reels: 0, yt: 0 };
    if (item.youtube_id) {
      byClassSubj[csKey].yt++;
      byChapter[chKey].yt++;
    } else {
      byClassSubj[csKey].reels++;
      byChapter[chKey].reels++;
      if (!Array.isArray(item.slides) || item.slides.length < 3) errors.push(`${f}:${item.id} bad slides`);
      const qSlide = (item.slides || []).find((s) => s.kind === "quiz");
      if (!qSlide || !Array.isArray(qSlide.options) || typeof qSlide.answer !== "number" || qSlide.answer < 0 || qSlide.answer >= qSlide.options.length) {
        errors.push(`${f}:${item.id} invalid quiz`);
      }
    }
  }
}

console.log("\n=== VALIDATION SUMMARY ===");
console.log("Total unique shorts:", seen.size);
console.log("Duplicates:", dupes.length, dupes.slice(0, 10));
console.log("Errors:", errors.length, errors.slice(0, 10));

const badCounts = Object.entries(byChapter).filter(([, v]) => v.reels !== 10);
console.log("Chapters with reels != 10:", badCounts.length, badCounts);

console.log("\n=== BY CLASS & SUBJECT ===");
for (const [k, v] of Object.entries(byClassSubj).sort()) {
  console.log(`  ${k}: ${v.chapters.size} chapters, ${v.reels} reels${v.yt ? ` + ${v.yt} YT` : ""}`);
}
