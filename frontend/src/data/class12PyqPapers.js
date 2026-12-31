// Curated CBSE Class 12 Previous Year Board Important Question Papers
// Organized in authentic Section A (MCQs), B (Very Short), C (Short), D (Long) format.
// Available exclusively to students enrolled in Class 12 batches (c12-*),
// and importable into Firestore with 1 click from Teacher Panel -> Test Papers.

function buildPaper({
  id,
  batchIds,
  subject,
  chapterName,
  title,
  durationMin = 90,
  sectionA,
  sectionB,
  sectionC,
  sectionD,
}) {
  const secA = sectionA.map((q, i) => ({
    id: `${id}_qa_${i + 1}`,
    text: q.q,
    marks: 1,
    wordHint: "",
    orText: "",
    options: q.opts,
    _ans: q.ans,
    _hint: q.hint || "",
  }));
  const secB = sectionB.map((q, i) => ({
    id: `${id}_qb_${i + 1}`,
    text: q.q,
    marks: 2,
    wordHint: "30–40 words",
    orText: q.or || "",
    _hint: q.hint || "",
  }));
  const secC = sectionC.map((q, i) => ({
    id: `${id}_qc_${i + 1}`,
    text: q.q,
    marks: 3,
    wordHint: "60–80 words",
    orText: q.or || "",
    _hint: q.hint || "",
  }));
  const secD = sectionD.map((q, i) => ({
    id: `${id}_qd_${i + 1}`,
    text: q.q,
    marks: 5,
    wordHint: "120–150 words",
    orText: q.or || "",
    _hint: q.hint || "",
  }));

  const mcqAnswers = {};
  const modelAnswers = {};
  for (const q of secA) {
    mcqAnswers[q.id] = q._ans;
    if (q._hint) modelAnswers[q.id] = q._hint;
  }
  for (const q of [...secB, ...secC, ...secD]) {
    if (q._hint) modelAnswers[q.id] = q._hint;
  }

  const stripPrivate = (arr) =>
    arr.map(({ _ans, _hint, ...rest }) => rest);

  const sections = {
    sectionA: stripPrivate(secA),
    sectionB: stripPrivate(secB),
    sectionC: stripPrivate(secC),
    sectionD: stripPrivate(secD),
  };

  const totalMarks =
    secA.length * 1 + secB.length * 2 + secC.length * 3 + secD.length * 5;

  return {
    id,
    isBuiltInPyq: true,
    batchIds,
    batchId: batchIds[0],
    batchName: "Class 12 Board PYQ",
    subject,
    chapterName,
    title,
    instructions:
      "1. All questions are compulsory unless an internal choice (OR) is given.\n2. Section A consists of MCQs carrying 1 mark each.\n3. Section B contains Very Short Answer questions carrying 2 marks each (30–40 words).\n4. Section C contains Short Answer questions carrying 3 marks each (60–80 words).\n5. Section D contains Long Answer questions carrying 5 marks each (120–150 words).",
    durationMin,
    totalMarks,
    dueDate: "",
    status: "published",
    sectionACount: secA.length,
    sectionBCount: secB.length,
    sectionCCount: secC.length,
    sectionDCount: secD.length,
    sectionsJson: JSON.stringify(sections),
    sections,
    answerKey: { mcqAnswers, modelAnswers },
  };
}

export const CLASS12_PYQ_PAPERS = [
  // ---------- 1. History Part I & II ----------
  buildPaper({
    id: "pyq-c12-hist-1",
    batchIds: ["c12-humanities"],
    subject: "History",
    chapterName: "Themes 1–7 (Harappa to Vijayanagara)",
    title: "History Part I & II — CBSE Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "Which Harappan site is famous for evidence of a ploughed field?", opts: ["Lothal", "Kalibangan", "Dholavira", "Harappa"], ans: 1, hint: "Kalibangan (Rajasthan) had two sets of furrows at right angles." },
      { q: "Who deciphered the Brahmi and Kharosthi scripts in the 1830s?", opts: ["Alexander Cunningham", "James Prinsep", "John Marshall", "R.E.M. Wheeler"], ans: 1, hint: "James Prinsep deciphered Ashokan inscriptions in 1838." },
      { q: "The epic Mahabharata's critical edition was prepared under the leadership of:", opts: ["V.S. Sukthankar", "D.D. Kosambi", "R.S. Sharma", "Romila Thapar"], ans: 0, hint: "V.S. Sukthankar began the project in 1919 at BORI Pune." },
      { q: "Which traveller wrote the Arabic book 'Kitab-ul-Hind'?", opts: ["Ibn Battuta", "Francois Bernier", "Al-Biruni", "Abdur Razzaq"], ans: 2, hint: "Al-Biruni wrote Kitab-ul-Hind in Arabic in the 11th century." },
      { q: "The Alvars and Nayanars of Tamil Nadu worshipped which deities respectively?", opts: ["Shiva & Vishnu", "Vishnu & Shiva", "Durga & Brahma", "Buddha & Shiva"], ans: 1, hint: "Alvars were devotees of Vishnu; Nayanars were devotees of Shiva." },
    ],
    sectionB: [
      { q: "Mention any two distinctive features of the Harappan drainage system.", hint: "Streets laid in a grid pattern first, drains built along them with baked bricks and loose stone covers for cleaning." },
      { q: "Why is the sixth century BCE regarded as a major turning point in early Indian history?", hint: "Rise of early states/mahajanapadas, towns, iron use, coinage, and heterodox traditions like Buddhism and Jainism." },
      { q: "What was the 'Mahanavami Dibba' in Vijayanagara? Mention its two ceremonial uses.", hint: "Massive elevated platform in the Royal Centre used during Mahanavami/Dussehra for tribute collection, army parades, and royal rituals." },
    ],
    sectionC: [
      { q: "Explain the main teachings of Gautama Buddha and why Buddhism spread rapidly.", or: "Describe the architectural features of the Sanchi Stupa.", hint: "Four Noble Truths, Eightfold Path, non-violence, rejection of caste hierarchy, use of Pali language, and royal patronage." },
      { q: "Analyse the key ideas of Kabir and Guru Nanak Dev Ji in the Bhakti tradition.", hint: "Nirguna bhakti, rejection of idol worship and caste rituals, unity of God, compositions in vernacular languages (bijak/shabad)." },
      { q: "Explain the causes that led to the decline of the Vijayanagara Empire after 1565.", hint: "Battle of Talikota (Rakshasi-Tangadi), defeat of Rama Raya by Deccan Sultanates, weak successors, and rebellious Nayakas." },
    ],
    sectionD: [
      { q: "Describe the agricultural technology, trade networks, and craft production of the Harappan Civilisation.", or: "Explain the administrative system and limitations of inscriptional evidence during the Mauryan Empire.", hint: "Terracotta ploughs, canal/well irrigation, bead-making at Chanhudaro, seals/weights, Mesopotamia trade (Meluhha), dockyard at Lothal." },
      { q: "Discuss the Amar-Nayaka system of Vijayanagara and how it shaped imperial governance.", hint: "Military commanders given territories by the Raya, revenue collection, maintaining troops, temple grants, annual tribute, and king's transfer power." },
    ],
  }),

  // ---------- 2. History Part III ----------
  buildPaper({
    id: "pyq-c12-hist-2",
    batchIds: ["c12-humanities"],
    subject: "History",
    chapterName: "Themes 10–15 (Colonialism to Constitution)",
    title: "History Part III (Modern India) — Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "The Permanent Settlement was introduced in Bengal in 1793 by:", opts: ["Lord Dalhousie", "Lord Cornwallis", "Lord Wellesley", "Lord Curzon"], ans: 1, hint: "Cornwallis introduced Permanent Settlement fixing revenue permanently with zamindars." },
      { q: "Who led the Revolt of 1857 in Awadh (Lucknow)?", opts: ["Kunwar Singh", "Nana Sahib", "Begum Hazrat Mahal", "Rani Lakshmibai"], ans: 2, hint: "Begum Hazrat Mahal led the uprising in Lucknow on behalf of Birjis Qadr." },
      { q: "Which movement did Mahatma Gandhi call off after the Chauri Chaura incident in 1922?", opts: ["Civil Disobedience", "Quit India", "Non-Cooperation", "Kheda Satyagraha"], ans: 2, hint: "Violence at Chauri Chaura led Gandhi to withdraw the Non-Cooperation Movement." },
      { q: "Who moved the 'Objectives Resolution' in the Constituent Assembly on 13 December 1946?", opts: ["Dr. B.R. Ambedkar", "Jawaharlal Nehru", "Rajendra Prasad", "Sardar Patel"], ans: 1, hint: "Jawaharlal Nehru moved the Objectives Resolution outlining India's constitutional ideals." },
      { q: "The Dandi March of March 1930 aimed primarily to break which colonial law?", opts: ["Rowlatt Act", "Salt Law", "Vernacular Press Act", "Arms Act"], ans: 1, hint: "Gandhi marched 240 miles from Sabarmati to Dandi to defy the British salt monopoly." },
    ],
    sectionB: [
      { q: "Why did the zamindars of Bengal regularly default on revenue payments under the Permanent Settlement?", hint: "High fixed revenue demand, Sunset Law, depressed agricultural prices, and restricted zamindar control over ryots." },
      { q: "State two reasons why the British annexed Awadh in 1856.", hint: "Allegations of misgovernance against Nawab Wajid Ali Shah, rich fertile land suitable for indigo/cotton, and expanding British control." },
      { q: "What was the significance of the Cabinet Mission Plan of 1946?", hint: "Rejected immediate partition, proposed a three-tier federal union, and set up the Constituent Assembly." },
    ],
    sectionC: [
      { q: "Examine the main grievances of the Santhals that sparked the Santhal Rebellion of 1855–56.", hint: "Land alienation by zamindars, heavy taxes, exploitation by dikus (moneylenders), and forced clearing of forests (Damin-i-Koh)." },
      { q: "How did rumours and prophecies contribute to the spread of the Revolt of 1857?", or: "Why was the Salt March considered a watershed event in Indian nationalism?", hint: "Greased cartridges, bone dust in flour, prophecy of British rule ending after 100 years (1857), and circulation of chapatis." },
      { q: "Summarise the debate on separate electorates in the Constituent Assembly.", hint: "B. Pocker Bahadur favoured them for minority protection; Sardar Patel and Govind Ballabh Pant opposed them as divisive." },
    ],
    sectionD: [
      { q: "Trace how Mahatma Gandhi transformed the Indian National Movement into a mass movement between 1919 and 1942.", hint: "Champaran/Kheda/Ahmedabad, Non-Cooperation (1920), Dandi March & Civil Disobedience (1930), Quit India (1942), use of khadi, simple attire, and vernacular outreach." },
      { q: "Explain the vision and major debates around federalism, language, and rights while framing the Indian Constitution.", hint: "Strong Centre vs State powers (three lists), Hindustani vs Hindi/English debate, abolition of untouchability, and fundamental rights." },
    ],
  }),

  // ---------- 3. Political Science Book 1 ----------
  buildPaper({
    id: "pyq-c12-pol-1",
    batchIds: ["c12-humanities"],
    subject: "Political Science",
    chapterName: "Contemporary World Politics (All Chapters)",
    title: "Political Science Book 1 — Contemporary World PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "The disintegration of the Soviet Union took place in which year?", opts: ["1989", "1990", "1991", "1992"], ans: 2, hint: "USSR formally dissolved in December 1991." },
      { q: "Which of the following is NOT an original member of ASEAN?", opts: ["Indonesia", "Malaysia", "China", "Thailand"], ans: 2, hint: "ASEAN was founded in 1967 by Indonesia, Malaysia, Philippines, Singapore, and Thailand." },
      { q: "The headquarters of SAARC is located at:", opts: ["New Delhi", "Kathmandu", "Dhaka", "Colombo"], ans: 1, hint: "SAARC Secretariat is in Kathmandu, Nepal." },
      { q: "Which UN organ is primarily responsible for maintaining international peace and security?", opts: ["General Assembly", "ECOSOC", "Security Council", "ICJ"], ans: 2, hint: "The UN Security Council (15 members: 5 permanent, 10 non-permanent)." },
      { q: "The Kyoto Protocol (1997) deals primarily with:", opts: ["Nuclear disarmament", "Greenhouse gas reduction", "World trade tariffs", "Refugee rights"], ans: 1, hint: "Binding emission reduction targets for industrialised countries." },
    ],
    sectionB: [
      { q: "What was meant by 'Shock Therapy' in post-Soviet economies?", hint: "Rapid transition from authoritarian socialist system to democratic capitalism guided by IMF/World Bank." },
      { q: "List any two factors behind the rapid rise of the Chinese economy after 1978.", hint: "Deng Xiaoping's Open Door Policy, SEZs, privatization of agriculture/industry, and huge FDI." },
      { q: "Define 'Common but Differentiated Responsibilities' in global environmental politics.", hint: "All nations must protect the environment, but developed countries bear greater responsibility due to historical emissions." },
    ],
    sectionC: [
      { q: "Assess the positive and negative consequences of the disintegration of the Soviet Union.", hint: "End of Cold War and bipolarity; rise of US hegemony, economic collapse under Shock Therapy, ethnic conflicts in former republics." },
      { q: "Why does India claim a permanent seat in a reformed UN Security Council?", or: "Explain the major challenges to democracy in Pakistan and Bangladesh.", hint: "Second/largest population, largest democracy, major peacekeeping contributor, rising economic power, consistent UN budget payer." },
      { q: "Analyse the economic and cultural consequences of globalisation in India.", hint: "Higher FDI, IT growth, consumer choice vs job insecurity, widening inequality, Westernisation, and revival/fusion of local culture." },
    ],
    sectionD: [
      { q: "Evaluate the European Union and ASEAN as effective alternative centres of economic and political power.", hint: "EU: single market, Euro, common policies, global GDP share; ASEAN: ASEAN Way, Vision 2020, ARF, Free Trade Agreements." },
      { q: "Differentiate between traditional and non-traditional notions of security with suitable global examples.", hint: "Traditional: military threats, deterrence, balance of power, arms control; Non-traditional: terrorism, pandemics, migration, poverty, climate change." },
    ],
  }),

  // ---------- 4. Political Science Book 2 ----------
  buildPaper({
    id: "pyq-c12-pol-2",
    batchIds: ["c12-humanities"],
    subject: "Political Science",
    chapterName: "Politics in India Since Independence (All Chapters)",
    title: "Political Science Book 2 — Indian Politics PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "Who is remembered as the 'Iron Man of India' for integrating over 565 princely states?", opts: ["Jawaharlal Nehru", "Sardar Vallabhbhai Patel", "Dr. B.R. Ambedkar", "C. Rajagopalachari"], ans: 1, hint: "Sardar Patel led the integration using the Instrument of Accession." },
      { q: "The States Reorganisation Act of 1956 reorganised states primarily on the basis of:", opts: ["Religion", "Language", "Geography", "Population"], ans: 1, hint: "Based on the States Reorganisation Commission report led by Fazl Ali." },
      { q: "Who gave the slogan 'Garibi Hatao' during the 1971 General Elections?", opts: ["Lal Bahadur Shastri", "Indira Gandhi", "Morarji Desai", "Jayaprakash Narayan"], ans: 1, hint: "Indira Gandhi used 'Garibi Hatao' to counter the Grand Alliance." },
      { q: "The National Emergency under Article 352 in India was imposed from:", opts: ["1971–1973", "1975–1977", "1977–1979", "1980–1982"], ans: 1, hint: "Imposed on 25 June 1975 on grounds of internal disturbance." },
      { q: "The Mandal Commission recommended 27% reservation for which category?", opts: ["Scheduled Castes", "Scheduled Tribes", "Other Backward Classes (OBCs)", "Women"], ans: 2, hint: "Implemented in 1990 by the V.P. Singh government." },
    ],
    sectionB: [
      { q: "Mention the three major challenges India faced immediately after Independence.", hint: "Shaping a united nation, establishing democracy, and ensuring inclusive economic development." },
      { q: "State two key principles of India's foreign policy under Jawaharlal Nehru.", hint: "Non-Alignment (NAM), Panchsheel principles, Afro-Asian solidarity, and peaceful coexistence." },
      { q: "What was the 'Syndicate' within the Congress party during the 1960s?", hint: "Group of powerful senior Congress leaders (K. Kamaraj, S. Nijalingappa, etc.) who controlled party organisation." },
    ],
    sectionC: [
      { q: "Explain the lessons learnt from the National Emergency of 1975–77 for Indian democracy.", hint: "Impossibility of ending democracy, tighter rules under 44th Amendment (written cabinet advice, armed rebellion), stronger civil liberties & judiciary awareness." },
      { q: "Examine the main causes and consequences of the 1962 India–China conflict.", or: "Analyse the rise of coalition politics in India since 1989.", hint: "Tibet issue, border disputes (Aksai Chin & NEFA), diplomatic setback, increased defence spending, and Nehru's foreign policy critique." },
      { q: "What were the major concerns of the Assam Movement (1979–1985)?", hint: "Illegal immigration, protection of Assamese identity and culture, revision of electoral rolls, leading to the Assam Accord of 1985." },
    ],
    sectionD: [
      { q: "Describe the major regional aspirations and how Indian federalism accommodated diversity in Punjab, Jammu & Kashmir, and the North-East.", hint: "Anandpur Sahib Resolution & Rajiv-Longowal Accord; special constitutional provisions & autonomy debates; Assam Accord, Mizoram peace accord (Laldenga)." },
      { q: "Discuss the five major developments that reshaped Indian politics after 1989.", hint: "End of Congress system, Mandal politics, New Economic Policy (1991), Ayodhya issue/rise of BJP, and coalition governments (NDA/UPA)." },
    ],
  }),

  // ---------- 5. Economics Book 1 (Macro) ----------
  buildPaper({
    id: "pyq-c12-eco-1",
    batchIds: ["c12-humanities", "c12-commerce"],
    subject: "Economics",
    chapterName: "Introductory Macroeconomics (All Chapters)",
    title: "Economics Part A — Macroeconomics Board PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "Which of the following is a stock variable?", opts: ["Income", "Investment", "Wealth", "GDP"], ans: 2, hint: "Wealth is measured at a point of time; others are flow variables." },
      { q: "If MPC = 0.8, the value of the Investment Multiplier (K) is:", opts: ["2", "4", "5", "8"], ans: 2, hint: "K = 1 / (1 - MPC) = 1 / 0.2 = 5." },
      { q: "Which rate is charged by RBI when commercial banks borrow long-term funds without collateral?", opts: ["Repo Rate", "Reverse Repo Rate", "Bank Rate", "CRR"], ans: 2, hint: "Bank Rate is the long-term discount rate charged by the central bank." },
      { q: "Borrowings by the government in a budget represent:", opts: ["Revenue Deficit", "Fiscal Deficit", "Primary Deficit", "Trade Deficit"], ans: 1, hint: "Fiscal Deficit = Total Expenditure − Total Receipts (excluding borrowings)." },
      { q: "Depreciation of domestic currency leads to:", opts: ["Fall in exports", "Rise in imports", "Rise in exports", "No change in trade"], ans: 2, hint: "Domestic goods become cheaper for foreign buyers, boosting exports." },
    ],
    sectionB: [
      { q: "Distinguish between 'Intermediate Goods' and 'Final Goods' with one example each.", hint: "Intermediate goods are used for further production/resale (flour bought by a bakery); final goods for direct consumption/investment (bread bought by household)." },
      { q: "Calculate Primary Deficit if Fiscal Deficit is ₹45,000 crore and Interest Payments are ₹12,000 crore.", hint: "Primary Deficit = Fiscal Deficit − Interest Payments = ₹33,000 crore." },
      { q: "State any two components of the Current Account of Balance of Payments.", hint: "Export/import of visible goods, invisible services, unilateral transfers, and net factor income." },
    ],
    sectionC: [
      { q: "Explain the process of credit creation by commercial banks using a numerical example (LRR = 20%).", hint: "Initial deposit ₹1,000 -> keep ₹200 reserve, lend ₹800 -> total deposits = ₹1,000 × (1/0.2) = ₹5,000." },
      { q: "Explain the problem of 'Excess Demand' (Inflationary Gap) and two monetary measures to correct it.", or: "Distinguish between Revenue Expenditure and Capital Expenditure with examples.", hint: "AD > AS at full employment; controlled via increasing Repo Rate, raising CRR/SLR, or selling government securities (OMO)." },
      { q: "State three precautions to be taken while calculating National Income by the Value Added Method.", hint: "Exclude intermediate goods, second-hand goods sale, and include imputed value of self-consumed goods / owner-occupied houses." },
    ],
    sectionD: [
      { q: "Explain the equilibrium level of income and employment using the AD–AS approach and show adjustment when AD > AS.", hint: "Equilibrium where AD = AS (Y = C + I). When AD > AS, unplanned inventory falls, firms expand output and employment until equilibrium is restored." },
      { q: "Explain any four major objectives of the Government Budget in India.", hint: "Reallocation of resources, reducing inequalities of income & wealth, economic stability, management of public enterprises, and economic growth." },
    ],
  }),

  // ---------- 6. Economics Book 2 (IED) ----------
  buildPaper({
    id: "pyq-c12-eco-2",
    batchIds: ["c12-humanities", "c12-commerce"],
    subject: "Economics",
    chapterName: "Indian Economic Development (All Chapters)",
    title: "Economics Part B — Indian Economic Development PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "The New Economic Policy (LPG reforms) was launched in India in:", opts: ["1985", "1990", "1991", "1995"], ans: 2, hint: "Liberalisation, Privatisation, and Globalisation launched in July 1991." },
      { q: "Who is considered the architect of India's Second Five-Year Plan?", opts: ["M. Visvesvaraya", "P.C. Mahalanobis", "C.D. Deshmukh", "Dr. Manmohan Singh"], ans: 1, hint: "The Mahalanobis model emphasised heavy industrialisation." },
      { q: "Operation Flood is associated with increasing production of:", opts: ["Wheat", "Rice", "Milk", "Oilseeds"], ans: 2, hint: "White Revolution led by Dr. Verghese Kurien." },
      { q: "Which country implemented the 'Great Leap Forward' campaign in 1958?", opts: ["India", "China", "Pakistan", "Russia"], ans: 1, hint: "China's campaign to industrialise rapidly through communes." },
      { q: "Carrying capacity of the environment means:", opts: ["Unlimited resource extraction", "Extraction rate <= regeneration rate", "Zero population growth", "Industrialisation without rules"], ans: 1, hint: "Also requires waste generation to stay within absorptive capacity." },
    ],
    sectionB: [
      { q: "Give two features of India's foreign trade on the eve of independence.", hint: "Exporter of primary raw materials, importer of finished British goods, Britain's monopoly control (>50%), drain of wealth." },
      { q: "What is meant by 'Human Capital Formation'? Mention any two sources.", hint: "Adding to the stock of skilled, educated, healthy workers. Sources: Education, Health, On-the-job training, Migration, Information." },
      { q: "Differentiate between 'Disguised Unemployment' and 'Seasonal Unemployment'.", hint: "Disguised: marginal productivity is zero (more workers than needed). Seasonal: work unavailable during off-season months." },
    ],
    sectionC: [
      { q: "Evaluate the major achievements and limitations of the Green Revolution in India.", hint: "Self-sufficiency in food grains, marketable surplus, buffer stocks vs regional imbalance (Punjab/Haryana/UP) and widening income gap." },
      { q: "Explain the need for agricultural marketing reforms and diversification of productive activities in rural India.", or: "Analyse the positive and negative impacts of Globalisation on the Indian economy.", hint: "Regulated markets, cooperative marketing, MSP, warehousing; non-farm options like animal husbandry, fisheries, horticulture." },
      { q: "Compare the demographic and human development indicators of India, China, and Pakistan.", hint: "China leads in life expectancy, literacy, and GDP per capita; One-Child Policy slowed growth; India outpaces Pakistan on education & health." },
    ],
    sectionD: [
      { q: "Critically appraise the Economic Reforms of 1991 with special reference to agriculture, industry, and poverty.", hint: "Strong GDP/IT/FDI growth and fiscal control vs neglect of public investment in agriculture, vulnerability of small industries, jobless growth." },
      { q: "Explain any five strategies for achieving Sustainable Development in India.", hint: "Use of non-conventional energy (solar/wind), LPG/gobar gas in rural areas, CNG in urban transport, organic farming, and traditional knowledge practices." },
    ],
  }),

  // ---------- 7. Accountancy ----------
  buildPaper({
    id: "pyq-c12-acc-1",
    batchIds: ["c12-commerce"],
    subject: "Accountancy",
    chapterName: "Partnership, Company Accounts & Cash Flow",
    title: "Accountancy — Complete Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "In the absence of a partnership deed, interest on partner's loan is allowed at:", opts: ["6% p.a.", "8% p.a.", "10% p.a.", "Not allowed"], ans: 0, hint: "Indian Partnership Act 1932 fixes interest on partner's loan at 6% p.a." },
      { q: "Sacrificing ratio is calculated at the time of:", opts: ["Dissolution of firm", "Admission of a partner", "Retirement of a partner", "Issue of debentures"], ans: 1, hint: "Sacrificing Ratio = Old Ratio − New Ratio." },
      { q: "Securities Premium Reserve cannot be used for:", opts: ["Writing off preliminary expenses", "Issuing fully paid bonus shares", "Paying cash dividends", "Buy-back of own shares"], ans: 2, hint: "Under Section 52(2) of Companies Act 2013." },
      { q: "Which of the following is a Financing Activity in a Cash Flow Statement?", opts: ["Purchase of machinery", "Issue of equity shares", "Cash received from debtors", "Payment to suppliers"], ans: 1, hint: "Changes in share capital and long-term borrowings are financing activities." },
      { q: "Ideal Current Ratio is generally considered to be:", opts: ["1:1", "2:1", "3:1", "1:2"], ans: 1, hint: "2:1 Current Ratio indicates comfortable short-term liquidity." },
    ],
    sectionB: [
      { q: "State any two differences between 'Dissolution of Partnership' and 'Dissolution of Partnership Firm'.", hint: "Business continues in dissolution of partnership; business closes and assets are sold off in dissolution of firm." },
      { q: "What is meant by 'Forfeiture of Shares'? Give the journal entry when shares issued at par are forfeited.", hint: "Cancellation of shares for non-payment of calls. Dr. Share Capital A/c; Cr. Share Forfeiture A/c; Cr. Calls-in-Arrears A/c." },
      { q: "Differentiate between 'Fixed Capital Method' and 'Fluctuating Capital Method'.", hint: "Fixed maintains two accounts (Capital + Current); Fluctuating records all adjustments in one Capital Account." },
    ],
    sectionC: [
      { q: "Calculate Goodwill by Super Profit Method: Average Profit ₹80,000, Capital Employed ₹5,00,000, Normal Rate of Return 10%, Years' Purchase = 3.", hint: "Normal Profit = ₹50,000; Super Profit = ₹30,000; Goodwill = ₹30,000 × 3 = ₹90,000." },
      { q: "A Ltd. forfeited 500 shares of ₹10 each (₹8 called up) for non-payment of first call of ₹2. 300 shares were reissued at ₹7 fully paid. Pass journal entries.", or: "Explain any three objectives of Financial Statement Analysis.", hint: "Forfeiture: Capital Dr 4,000; Forfeiture Cr 3,000; First Call Cr 1,000. Reissue: Bank Dr 2,100; Forfeiture Dr 900; Capital Cr 3,000. Cap Reserve: ₹900." },
      { q: "Calculate Debt-to-Equity Ratio and Proprietary Ratio: Equity ₹4,00,000, Reserves ₹1,00,000, Long-term Debt ₹2,50,000, Total Assets ₹9,00,000.", hint: "Shareholders' Funds = ₹5,00,000. Debt-Equity = 2.5L/5L = 0.5:1. Proprietary = 5L/9L = 55.56%." },
    ],
    sectionD: [
      { q: "Explain the accounting treatment of Revaluation Account, Accumulated Profits, and Goodwill at the time of Admission of a new partner with suitable journal entries.", hint: "Revaluation profit/loss in old ratio; distribute General Reserve/P&L in old ratio; premium for goodwill credited to sacrificing partners." },
      { q: "Prepare the format of Cash Flow Statement (Indirect Method) as per AS-3 showing major items under Operating, Investing, and Financing activities.", hint: "Operating starts with NPBT + non-cash items + working capital changes; Investing (fixed assets/investments); Financing (shares/debentures/loans/dividends)." },
    ],
  }),

  // ---------- 8. Business Studies ----------
  buildPaper({
    id: "pyq-c12-bst-1",
    batchIds: ["c12-commerce"],
    subject: "Business Studies",
    chapterName: "Parts A & B (Management to Consumer Protection)",
    title: "Business Studies — Full Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "Which principle of Fayol states 'One Head and One Plan' for a group of activities having the same objective?", opts: ["Unity of Command", "Unity of Direction", "Scalar Chain", "Order"], ans: 1, hint: "Unity of Direction prevents overlapping efforts across departments." },
      { q: "The process of identifying and attracting suitable candidates for jobs is called:", opts: ["Selection", "Recruitment", "Training", "Placement"], ans: 1, hint: "Recruitment is a positive process; selection is negative." },
      { q: "Which function of management compares actual performance with planned standards?", opts: ["Planning", "Directing", "Controlling", "Organising"], ans: 2, hint: "Controlling detects deviations and takes corrective action." },
      { q: "The primary objective of Financial Management is:", opts: ["Maximising sales", "Maximising wealth of equity shareholders", "Minimising taxes", "Maximising staff"], ans: 1, hint: "Achieved by maximising market price per equity share." },
      { q: "Under the Consumer Protection Act 2019, District Commission handles claims up to:", opts: ["₹20 lakh", "₹50 lakh", "₹1 crore", "₹10 crore"], ans: 1, hint: "Updated pecuniary jurisdiction (2021 rules): District up to ₹50 lakh." },
    ],
    sectionB: [
      { q: "Why is Coordination called the 'essence of management'?", hint: "Needed at every management level and function (planning to controlling) to unify individual efforts toward common goals." },
      { q: "Mention any two limitations of Planning.", hint: "Rigidity, fails in dynamic environment, reduces creativity, high cost, time-consuming, does not guarantee success." },
      { q: "State any two functions of the Stock Exchange (e.g. NSE/BSE).", hint: "Provides liquidity & marketability, pricing of securities, safety of transactions, contributes to economic growth." },
    ],
    sectionC: [
      { q: "Explain Maslow's Need Hierarchy Theory of motivation with suitable workplace examples.", hint: "Physiological, Safety/Security, Affiliation/Belonging, Esteem, and Self-Actualisation needs." },
      { q: "Differentiate between 'Delegation of Authority' and 'Decentralisation'.", or: "Explain any three functions of SEBI (Securities and Exchange Board of India).", hint: "Delegation is compulsory & between 2 people; Decentralisation is optional policy decision across all levels." },
      { q: "Explain any three factors affecting the Capital Structure decision of a company.", hint: "Cash flow position, Interest Coverage Ratio, Debt Service Coverage, Cost of Debt, Tax rate, Control, and Risk." },
    ],
    sectionD: [
      { q: "Explain the 4 P's of the Marketing Mix (Product, Price, Place, Promotion) and show how packaging and branding add value.", hint: "Detailed breakdown of product quality/branding/labelling, pricing factors, distribution channels, and advertising/sales promotion/PR." },
      { q: "Describe any five Consumer Rights under the Consumer Protection Act 2019 and remedies available to an aggrieved consumer.", hint: "Right to Safety, Be Informed, Choose, Be Heard, Seek Redressal, Consumer Education; replacement, refund, compensation, discontinuance." },
    ],
  }),

  // ---------- 9. Physics ----------
  buildPaper({
    id: "pyq-c12-phy-1",
    batchIds: ["c12-pcm", "c12-pcb"],
    subject: "Physics",
    chapterName: "Electrostatics to Semiconductors (All Chapters)",
    title: "Physics — Complete CBSE Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "The SI unit of electric flux is:", opts: ["N·C⁻¹", "N·m²·C⁻¹", "V·m⁻¹", "J·C⁻¹"], ans: 1, hint: "Φ = E·A ⇒ (N/C)·m² = N·m²·C⁻¹ (or V·m)." },
      { q: "Kirchhoff's Second Law (Loop Rule) is based on conservation of:", opts: ["Charge", "Momentum", "Energy", "Mass"], ans: 2, hint: "Algebraic sum of potential drops around a closed loop is zero." },
      { q: "In Young's Double Slit Experiment, if slit separation is halved, fringe width becomes:", opts: ["Half", "Double", "Four times", "Unchanged"], ans: 1, hint: "β = λD/d; inversely proportional to d." },
      { q: "Stopping potential in photoelectric effect depends on:", opts: ["Intensity of light", "Frequency of incident light", "Surface area", "Distance of source"], ans: 1, hint: "eV₀ = hν − φ₀; depends on frequency above threshold." },
      { q: "Which logic gate acts as an inverter? (Or: Pure semiconductor at 0 K behaves as:)", opts: ["Conductor", "Superconductor", "Insulator", "Rectifier"], ans: 2, hint: "At 0 K, valence band is full and conduction band is completely empty." },
    ],
    sectionB: [
      { q: "State Gauss's Law in electrostatics and write its mathematical expression.", hint: "Total electric flux through a closed surface equals 1/ε₀ times enclosed charge: ∮ E·dA = q/ε₀." },
      { q: "Define 'drift velocity' and write its relation with electric current.", hint: "Average velocity of free electrons drifting opposite to electric field; I = n·e·A·v_d." },
      { q: "State two differences between nuclear fission and nuclear fusion.", hint: "Fission splits heavy nucleus (uranium); fusion combines light nuclei (hydrogen) releasing higher energy per nucleon." },
    ],
    sectionC: [
      { q: "Derive the expression for the capacitance of a parallel plate capacitor with a dielectric slab partially filling it.", hint: "C = ε₀A / [d − t + t/K]." },
      { q: "State Biot–Savart Law and derive the magnetic field at the centre of a circular current loop of radius R.", or: "Explain Total Internal Reflection and write two necessary conditions for it.", hint: "B = μ₀I / (2R) at the centre." },
      { q: "Explain the working of a p–n junction diode as a full-wave rectifier with neat circuit behaviour.", hint: "Centre-tap transformer with two diodes conducting alternately on positive and negative half cycles." },
    ],
    sectionD: [
      { q: "Draw a ray diagram of a Compound Microscope / Astronomical Telescope at least distance of distinct vision and derive its magnifying power.", or: "Derive the Lens Maker's Formula for a thin double convex lens.", hint: "1/f = (n − 1)(1/R₁ − 1/R₂); m = (L/f₀)(1 + D/f_e) for microscope." },
      { q: "Explain series LCR circuit driven by an AC source. Derive impedance, phase angle, and condition for electrical resonance.", hint: "Z = √[R² + (X_L − X_C)²]; resonance when X_L = X_C ⇒ ω₀ = 1/√(LC), max current I₀ = V₀/R." },
    ],
  }),

  // ---------- 10. Chemistry ----------
  buildPaper({
    id: "pyq-c12-chem-1",
    batchIds: ["c12-pcm", "c12-pcb"],
    subject: "Chemistry",
    chapterName: "Physical, Inorganic & Organic (All Chapters)",
    title: "Chemistry — Complete CBSE Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "Which colligative property is best suited for finding the molar mass of macromolecules like proteins?", opts: ["Elevation in BP", "Depression in FP", "Osmotic Pressure", "Relative lowering of VP"], ans: 2, hint: "Osmotic pressure is measurable accurately even at room temperature and low concentrations." },
      { q: "The unit of rate constant (k) for a first-order reaction is:", opts: ["mol L⁻¹ s⁻¹", "s⁻¹", "L mol⁻¹ s⁻¹", "L² mol⁻² s⁻¹"], ans: 1, hint: "First-order rate = k[A] ⇒ k has unit time⁻¹ (s⁻¹)." },
      { q: "Transition metals show variable oxidation states mainly due to:", opts: ["High atomic mass", "Comparable energies of (n−1)d and ns orbitals", "High density", "Large size"], ans: 1, hint: "Both ns and (n−1)d electrons can participate in bonding." },
      { q: "Which reagent distinguishes between aldehydes and ketones?", opts: ["Lucas reagent", "Tollens' reagent", "Hinsberg reagent", "Grignard reagent"], ans: 1, hint: "Aldehydes give a silver mirror test with Tollens' reagent; ketones do not." },
      { q: "Which base is present in RNA but absent in DNA?", opts: ["Adenine", "Guanine", "Uracil", "Cytosine"], ans: 2, hint: "RNA contains Uracil instead of Thymine." },
    ],
    sectionB: [
      { q: "State Raoult's Law for a solution containing volatile liquids and define an ideal solution.", hint: "p_i = x_i·p_i°; ideal solution obeys Raoult's law at all concentrations (ΔH_mix = 0, ΔV_mix = 0)." },
      { q: "Why is [Ni(CN)₄]²⁻ diamagnetic while [NiCl₄]²⁻ is paramagnetic?", hint: "CN⁻ is a strong field ligand causing pairing (dsp²); Cl⁻ is weak field leaving 2 unpaired electrons (sp³)." },
      { q: "Write the chemical equation for Reimer–Tiemann reaction and Kolbe's reaction.", hint: "Phenol + CHCl₃ + aq. NaOH → salicylaldehyde; Phenol + NaOH + CO₂ → salicylic acid." },
    ],
    sectionC: [
      { q: "State Kohlrausch's Law of independent migration of ions and give two applications.", or: "Derive the integrated rate equation for a first-order reaction and prove t₁/₂ is independent of initial concentration.", hint: "Λ_m° = ν_+λ_+° + ν_-λ_-°; used for weak electrolytes and degree of dissociation." },
      { q: "Explain Lanthanoid Contraction and list two important consequences.", hint: "Poor shielding by 4f electrons causes gradual size decrease; Zr/Hf almost identical radii, basic strength decreases from La(OH)₃ to Lu(OH)₃." },
      { q: "Explain SN1 vs SN2 mechanism of nucleophilic substitution in haloalkanes with one example each.", hint: "SN1: two-step, carbocation intermediate, racemic mix, 3° > 2° > 1°. SN2: single-step, backside attack, inversion, 1° > 2° > 3°." },
    ],
    sectionD: [
      { q: "State Nernst Equation and calculate the EMF of the cell: Mg(s) | Mg²⁺(0.001 M) || Cu²⁺(0.0001 M) | Cu(s) given E°_cell = 2.71 V.", hint: "E_cell = E° − (0.0591/2) log([Mg²⁺]/[Cu²⁺]) = 2.71 − 0.02955 log(10) = 2.68 V." },
      { q: "Write equations for: (a) Cannizzaro reaction (b) Aldol condensation (c) Hoffmann bromamide degradation (d) Gabriel phthalimide synthesis (e) Coupling reaction of diazonium salt.", hint: "Standard high-frequency CBSE Organic named reactions." },
    ],
  }),

  // ---------- 11. Mathematics ----------
  buildPaper({
    id: "pyq-c12-math-1",
    batchIds: ["c12-pcm"],
    subject: "Mathematics",
    chapterName: "Calculus, Matrices, Vectors, 3D & Probability",
    title: "Mathematics — Complete CBSE Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "If A is a square matrix of order 3 and |A| = 5, then |adj A| equals:", opts: ["5", "25", "125", "1/5"], ans: 1, hint: "|adj A| = |A|^(n−1) = 5² = 25." },
      { q: "The principal value of sin⁻¹(−1/2) is:", opts: ["π/6", "−π/6", "π/3", "−π/3"], ans: 1, hint: "Principal branch of sin⁻¹ is [−π/2, π/2]." },
      { q: "The derivative of e^(sin x) with respect to x is:", opts: ["e^(cos x)", "cos x · e^(sin x)", "sin x · e^(sin x)", "−cos x · e^(sin x)"], ans: 1, hint: "Chain rule: d/dx e^u = e^u · du/dx." },
      { q: "If two vectors a and b are perpendicular, then a · b equals:", opts: ["1", "−1", "0", "|a||b|"], ans: 2, hint: "cos 90° = 0 ⇒ dot product is zero." },
      { q: "The order and degree of differential equation d²y/dx² + (dy/dx)³ = 0 are:", opts: ["2, 1", "2, 3", "1, 2", "3, 2"], ans: 0, hint: "Highest derivative is second order; its power is 1." },
    ],
    sectionB: [
      { q: "Check whether the relation R = {(a,b) : a ≤ b} on real numbers is reflexive, symmetric, or transitive.", hint: "Reflexive (a ≤ a) and Transitive, NOT symmetric (1 ≤ 2 but 2 ≰ 1)." },
      { q: "Find the intervals in which f(x) = 2x³ − 3x² − 36x + 7 is strictly increasing.", hint: "f'(x) = 6(x−3)(x+2) > 0 ⇒ (−∞, −2) ∪ (3, ∞)." },
      { q: "Find the direction cosines of the vector a = i + 2j + 3k.", hint: "|a| = √14 ⇒ DCs are (1/√14, 2/√14, 3/√14)." },
    ],
    sectionC: [
      { q: "Evaluate the definite integral: ∫₀^(π/2) [√sin x / (√sin x + √cos x)] dx.", or: "Solve the differential equation: dy/dx + y = e^(−x).", hint: "Using property ∫₀^a f(x)dx = ∫₀^a f(a−x)dx, 2I = π/2 ⇒ I = π/4." },
      { q: "Find the shortest distance between two skew lines in 3D space using vector formula.", hint: "d = |(a₂ − a₁) · (b₁ × b₂)| / |b₁ × b₂|." },
      { q: "A bag contains 4 red and 4 black balls; another contains 2 red and 6 black balls. One bag is chosen at random and a red ball is drawn. Find probability it came from Bag 1 (Bayes' Theorem).", hint: "P(E₁|R) = (1/2 × 4/8) / (1/2×4/8 + 1/2×2/8) = 4/6 = 2/3." },
    ],
    sectionD: [
      { q: "Solve the system of linear equations using the Matrix Method: x + y + z = 6, y + 3z = 11, x − 2y + z = 0.", hint: "Compute |A|, adj(A), A⁻¹ = adj(A)/|A|, X = A⁻¹B ⇒ x = 1, y = 2, z = 3." },
      { q: "Find the area of the region enclosed between the parabola y² = 4ax and the line y = mx (or circle x² + y² = 4 and line x = 1) using integration.", or: "Prove that the volume of the largest cone inscribed in a sphere of radius R is 8/27 of the volume of the sphere.", hint: "Use definite integrals for bounded area or second-derivative test for cone volume maximisation." },
    ],
  }),

  // ---------- 12. Biology ----------
  buildPaper({
    id: "pyq-c12-bio-1",
    batchIds: ["c12-pcb"],
    subject: "Biology",
    chapterName: "Reproduction, Genetics, Biotech & Ecology",
    title: "Biology — Complete CBSE Board Important PYQ Paper",
    durationMin: 90,
    sectionA: [
      { q: "Double fertilisation is a characteristic feature of:", opts: ["Algae", "Bryophytes", "Gymnosperms", "Angiosperms"], ans: 3, hint: "Involves syngamy and triple fusion forming zygote and PEN." },
      { q: "Which enzyme synthesises RNA on a DNA template during transcription?", opts: ["DNA Polymerase", "RNA Polymerase", "Ligase", "Helicase"], ans: 1, hint: "RNA polymerase transcribes mRNA in 5' → 3' direction." },
      { q: "Which enzyme acts as 'molecular scissors' in recombinant DNA technology?", opts: ["DNA Ligase", "Restriction Endonuclease", "Reverse Transcriptase", "Amylase"], ans: 1, hint: "Cuts DNA at specific palindromic recognition sequences." },
      { q: "The relationship between an orchid growing on a mango branch is an example of:", opts: ["Mutualism", "Parasitism", "Commensalism", "Competition"], ans: 2, hint: "Orchid benefits; mango tree is neither harmed nor benefited." },
      { q: "The 'Evil Quartet' describes the four major causes of:", opts: ["Air pollution", "Biodiversity loss", "Global warming", "Soil erosion"], ans: 1, hint: "Habitat loss, over-exploitation, alien species invasion, co-extinction." },
    ],
    sectionB: [
      { q: "What is 'Apomixis'? Mention its agricultural importance.", hint: "Seed formation without fertilisation; maintains hybrid vigour without buying new hybrid seeds yearly." },
      { q: "Differentiate between 'Active Immunity' and 'Passive Immunity' with examples.", hint: "Active: host makes antibodies (vaccination); Passive: ready-made antibodies transferred (colostrum IgA, anti-venom)." },
      { q: "Why is 'Bt cotton' resistant to bollworm pest?", hint: "Contains cry genes (cryIAc/cryIIAb) from Bacillus thuringiensis producing toxic crystal protein activated in insect alkaline gut." },
    ],
    sectionC: [
      { q: "Explain the process of Spermatogenesis and name the hormones regulating it.", or: "Describe the Lac Operon model in E. coli in presence and absence of lactose.", hint: "GnRH → LH/FSH → Leydig (androgens) & Sertoli cells; spermatogonia → primary → secondary → spermatids → spermatozoa." },
      { q: "Explain the steps of Polymerase Chain Reaction (PCR) with temperatures.", hint: "Denaturation (~94°C), Annealing (~50–60°C), Extension (~72°C using Taq polymerase)." },
      { q: "Explain the three types of Ecological Pyramids with one exception where a pyramid is inverted.", hint: "Numbers, Biomass (inverted in sea/aquatic ecosystems), Energy (always upright)." },
    ],
    sectionD: [
      { q: "Describe the Meselson and Stahl experiment proving semi-conservative mode of DNA replication.", hint: "E. coli grown in ¹⁵NH₄Cl then shifted to ¹⁴NH₄Cl; CsCl density gradient centrifugation showed hybrid ¹⁵N–¹⁴N band in Gen 1, hybrid + light in Gen 2." },
      { q: "Explain the process of recombinant DNA technology including isolation, cutting, ligation, cloning vectors (pBR322), and selection of recombinants.", hint: "Stepwise rDNA workflow with selectable markers (amp^R, tet^R) and bioreactors for large-scale production." },
    ],
  }),
];

export function getPyqPapersForBatch(batchId) {
  if (!batchId || !String(batchId).startsWith("c12-")) return [];
  return CLASS12_PYQ_PAPERS.filter((p) => p.batchIds.includes(batchId));
}

export function getPyqPaperById(testId) {
  return CLASS12_PYQ_PAPERS.find((p) => p.id === testId) || null;
}
