/* Radar for Truth — Topics drawer (Joshua, Dec 24 2026,
   ~2:30 AM: "Add a curated 'Topics' drawer (e.g., Anxiety,
   Forgiveness, Wisdom, Suffering, Prayer, Stewardship) that
   groups 8–12 key BSB verses per subject—giving readers a
   fast way to dig into everyday life questions using the
   Read and ← Back loop").
   Twenty-four subjects A–Z (Topical Index v456, Joshua
   Dec 27 2026 6:26 PM: concordance + topical index,
   both built). Editorial selection — chosen by people,
   not Scripture itself, not every verse that could fit.
   Scripture is stored as references only — quotes resolve
   from the bundled exact BSB text at runtime, never retyped.
   Each verse carries one plain line on why it sits here;
   a context line is added where a verse is commonly read
   against its passage. No proof-texting, no health or
   financial promises, no prosperity framing. Anxiety and
   suffering verses stay honest and never shame. Hinge-word
   Strong's numbers verified against the lemma index.
   Why/context lines are plain original wording. */
window.RADAR_TOPICS = [
  {
    id: "anxiety",
    name: "Anxiety",
    intro: "Verses for a mind that will not settle. " +
      "None of these shame the anxious — several are " +
      "prayers spoken from inside the worry itself.",
    hinge: { word: "merimnao", orig: "μεριμνάω", strongs: "G3309",
      note: "the Greek word behind “do not worry” and " +
        "“be anxious” in Matthew 6 and Philippians 4" },
    verses: [
      { book: "Psalm", ch: 55, v: 22,
        why: "A burden handed over, not carried alone." },
      { book: "Psalm", ch: 94, v: 19,
        why: "Anxious thoughts named plainly, in prayer." },
      { book: "Psalm", ch: 56, v: 3,
        why: "Fear and trust in the same breath." },
      { book: "Isaiah", ch: 41, v: 10,
        why: "God's nearness spoken to a frightened people." },
      { book: "Joshua", ch: 1, v: 9,
        why: "Courage tied to God's presence, not to feelings.",
        context: "Spoken to Joshua as he takes up leading " +
          "Israel after Moses — a commission, read here " +
          "for its reason: “the LORD your God is with you.”" },
      { book: "Matthew", ch: 6, v: 25,
        why: "Jesus speaks to worry about food and clothing." },
      { book: "Matthew", ch: 6, v: 34,
        why: "Tomorrow's trouble left with tomorrow." },
      { book: "John", ch: 14, v: 27,
        why: "Peace given on the night before the cross." },
      { book: "Philippians", ch: 4, v: 6, endV: 7,
        why: "Anxiety answered with prayer and thanksgiving." },
      { book: "2 Timothy", ch: 1, v: 7,
        why: "Fear is not the spirit God gives His people.",
        context: "Paul encouraging Timothy in his work — " +
          "a word about courage for service, not a rebuke " +
          "of anyone who feels afraid." },
      { book: "1 Peter", ch: 5, v: 7,
        why: "Cast it on Him, because He cares." }
    ]
  },
  {
    id: "forgiveness",
    name: "Forgiveness",
    intro: "God forgiving us, and us forgiving each other. " +
      "Both directions sit here together, the way the " +
      "text keeps them.",
    hinge: { word: "aphiemi", orig: "ἀφίημι", strongs: "G863",
      note: "to send away, to let go — “forgive” in " +
        "Matthew 6:14; the same word can mean “leave”" },
    verses: [
      { book: "Psalm", ch: 103, v: 12,
        why: "Removed as far as east is from west." },
      { book: "Isaiah", ch: 1, v: 18,
        why: "Scarlet sins made white as snow.",
        context: "A call to a rebellious people to come " +
          "and reason — cleansing offered alongside " +
          "turning back, in the verses around it." },
      { book: "Isaiah", ch: 43, v: 25,
        why: "God blots out transgressions for His own sake." },
      { book: "Micah", ch: 7, v: 19,
        why: "Sins cast into the depths of the sea." },
      { book: "Matthew", ch: 6, v: 14,
        why: "Forgiving others, in Jesus' own teaching " +
          "on prayer." },
      { book: "Matthew", ch: 18, v: 22,
        why: "Not seven times — seventy-seven.",
        context: "Jesus answering Peter's question about " +
          "how often to forgive a brother; the parable " +
          "that follows shows why." },
      { book: "Luke", ch: 17, v: 4,
        why: "Forgiveness repeated, even in one day." },
      { book: "Luke", ch: 23, v: 34,
        why: "Jesus forgiving from the cross itself." },
      { book: "Ephesians", ch: 4, v: 32,
        why: "Forgiving each other as God forgave us." },
      { book: "Colossians", ch: 3, v: 13,
        why: "Bearing with one another, forgiving complaints." },
      { book: "1 John", ch: 1, v: 9,
        why: "Confession met by a faithful, just God." }
    ]
  },
  {
    id: "wisdom",
    name: "Wisdom",
    intro: "Wisdom that starts with reverence, grows by " +
      "counsel and humility, and can be asked for.",
    hinge: { word: "chokmah", orig: "חָכְמָה", strongs: "H2451",
      note: "wisdom, skill — the word running through Proverbs" },
    verses: [
      { book: "Proverbs", ch: 1, v: 7,
        why: "Where knowledge begins." },
      { book: "Proverbs", ch: 2, v: 6,
        why: "Wisdom given from God's own mouth." },
      { book: "Proverbs", ch: 3, v: 5, endV: 6,
        why: "Trust that leans on God, not only on " +
          "our own reading of things." },
      { book: "Proverbs", ch: 3, v: 13,
        why: "Finding wisdom called a blessing." },
      { book: "Proverbs", ch: 4, v: 7,
        why: "Wisdom first — acquire it above the rest." },
      { book: "Proverbs", ch: 9, v: 10,
        why: "The beginning of wisdom, stated again plainly." },
      { book: "Proverbs", ch: 11, v: 2,
        why: "Humility and wisdom walk together." },
      { book: "Proverbs", ch: 15, v: 22,
        why: "Plans steadied by many advisers." },
      { book: "Ecclesiastes", ch: 7, v: 12,
        why: "Wisdom as shelter that preserves life." },
      { book: "James", ch: 1, v: 5,
        why: "Ask God — He gives without finding fault." },
      { book: "James", ch: 3, v: 17,
        why: "What wisdom from above looks like in practice." }
    ]
  },
  {
    id: "suffering",
    name: "Suffering",
    intro: "Honest verses for hard seasons — lament, " +
      "nearness, and hope, with no easy answers forced " +
      "onto the pain.",
    hinge: { word: "pascho", orig: "πάσχω", strongs: "G3958",
      note: "to suffer — the word behind “suffered” in " +
        "1 Peter 5:10" },
    verses: [
      { book: "Job", ch: 1, v: 21,
        why: "Worship spoken in fresh loss.",
        context: "Job's first response after losing his " +
          "children and wealth. The book that follows " +
          "argues and questions for many chapters — " +
          "this verse is a beginning, not the whole story." },
      { book: "Psalm", ch: 13, v: 1,
        why: "“How long?” — lament is prayer too." },
      { book: "Psalm", ch: 34, v: 18,
        why: "The LORD near to the brokenhearted." },
      { book: "Psalm", ch: 42, v: 11,
        why: "Speaking hope to your own downcast soul." },
      { book: "Lamentations", ch: 3, v: 22, endV: 23,
        why: "Mercies new every morning, in the ruins.",
        context: "Spoken over destroyed Jerusalem — " +
          "faithfulness confessed from inside grief, " +
          "not after it lifted." },
      { book: "Isaiah", ch: 53, v: 3,
        why: "The Servant acquainted with grief Himself." },
      { book: "John", ch: 16, v: 33,
        why: "Tribulation named honestly; courage given." },
      { book: "Romans", ch: 8, v: 18,
        why: "Present sufferings weighed against coming glory." },
      { book: "Romans", ch: 8, v: 26,
        why: "The Spirit interceding when words run out." },
      { book: "2 Corinthians", ch: 1, v: 3, endV: 4,
        why: "Comfort received becomes comfort given." },
      { book: "1 Peter", ch: 5, v: 10,
        why: "After suffering, God Himself restores." }
    ]
  },
  {
    id: "prayer",
    name: "Prayer",
    intro: "Praying in the morning, in secret, without " +
      "losing heart — and asking according to His will.",
    hinge: { word: "proseuchomai", orig: "προσεύχομαι",
      strongs: "G4336",
      note: "to pray — the common New Testament word for praying" },
    verses: [
      { book: "Psalm", ch: 5, v: 3,
        why: "A plea laid out at daybreak, then waiting." },
      { book: "Psalm", ch: 145, v: 18,
        why: "The LORD near to all who call in truth." },
      { book: "Jeremiah", ch: 33, v: 3,
        why: "Call, and He answers.",
        context: "Spoken to Jeremiah shut in prison while " +
          "Jerusalem was under siege — God's promise to " +
          "His people in a dark hour, not a formula." },
      { book: "Matthew", ch: 6, v: 6,
        why: "Prayer in secret, seen by the Father." },
      { book: "Matthew", ch: 6, v: 9,
        why: "How Jesus taught His disciples to begin." },
      { book: "Matthew", ch: 7, v: 7,
        why: "Ask, seek, knock." },
      { book: "Luke", ch: 18, v: 1,
        why: "Pray at all times and not lose heart.",
        context: "The reason Jesus tells the parable of " +
          "the persistent widow that follows." },
      { book: "John", ch: 15, v: 7,
        why: "Asking that grows out of remaining in Him.",
        context: "Tied to abiding in Christ and His words " +
          "remaining in us — the condition is in the verse." },
      { book: "Romans", ch: 12, v: 12,
        why: "Persistent in prayer, patient in affliction." },
      { book: "1 Thessalonians", ch: 5, v: 17,
        why: "Pray without ceasing — three words, whole life." },
      { book: "James", ch: 5, v: 16,
        why: "Confessing and praying for each other.",
        context: "Spoken to a community caring for its " +
          "sick and straying members. It calls us to pray " +
          "for one another; it is not a guarantee formula." },
      { book: "1 John", ch: 5, v: 14,
        why: "Confidence: He hears, according to His will." }
    ]
  },
  {
    id: "stewardship",
    name: "Stewardship",
    intro: "Everything belongs to God; we keep, tend, " +
      "count the cost, and give. Faithful with little " +
      "comes before much.",
    hinge: { word: "oikonomos", orig: "οἰκονόμος", strongs: "G3623",
      note: "a household manager — “steward” in Luke 12 " +
        "and 1 Corinthians 4" },
    verses: [
      { book: "Genesis", ch: 1, v: 28,
        why: "Rule over creation given as a trust.",
        context: "Spoken to mankind made in God's image — " +
          "dominion as responsibility under Him, read " +
          "with the keeping of Genesis 2:15." },
      { book: "Genesis", ch: 2, v: 15,
        why: "Placed in the garden to cultivate and keep it." },
      { book: "Psalm", ch: 24, v: 1,
        why: "The earth is the LORD's — ownership settled." },
      { book: "Proverbs", ch: 3, v: 9,
        why: "Honoring the LORD with wealth and firstfruits." },
      { book: "Malachi", ch: 3, v: 10,
        why: "The full tithe brought into the storehouse.",
        context: "God addressing covenant Israel about " +
          "the temple storehouse in Malachi's day. Read " +
          "it in that setting; it is not a prosperity " +
          "formula to claim." },
      { book: "Matthew", ch: 25, v: 21,
        why: "Faithful with a few things.",
        context: "Inside Jesus' parable of the talents — " +
          "the master's words to a servant who put what " +
          "he was given to work." },
      { book: "Luke", ch: 12, v: 48,
        why: "Much given, much required." },
      { book: "Luke", ch: 14, v: 28,
        why: "Sit down first and count the cost." },
      { book: "Luke", ch: 16, v: 10,
        why: "Faithful with very little, faithful with much." },
      { book: "1 Corinthians", ch: 4, v: 2,
        why: "Stewards required to be found faithful." },
      { book: "2 Corinthians", ch: 9, v: 7,
        why: "Giving decided in the heart, cheerfully.",
        context: "Paul writing about a collection for " +
          "needy believers — giving without compulsion." },
      { book: "1 Peter", ch: 4, v: 10,
        why: "Stewards of grace, serving one another." }
    ]
  },
  {
    id: "hope",
    name: "Hope",
    intro: "Hope that waits, anchors, and overflows — " +
      "set on what is not yet seen.",
    hinge: { word: "elpis", orig: "ἐλπίς", strongs: "G1680",
      note: "hope, expectation — the word in Romans 15:13" },
    verses: [
      { book: "Psalm", ch: 31, v: 24,
        why: "Strong and courageous, all who hope in Him." },
      { book: "Psalm", ch: 130, v: 5,
        why: "Waiting for the LORD, hope in His word." },
      { book: "Jeremiah", ch: 29, v: 11,
        why: "A future and a hope, from God's own plans.",
        context: "Written in a letter to exiles in Babylon " +
          "who would wait seventy years. God's long " +
          "faithfulness to His people — not a promise " +
          "that circumstances turn quickly." },
      { book: "Lamentations", ch: 3, v: 24,
        why: "“The LORD is my portion” — therefore hope." },
      { book: "Micah", ch: 7, v: 7,
        why: "Looking to the LORD, waiting for salvation." },
      { book: "Romans", ch: 5, v: 5,
        why: "Hope that does not disappoint." },
      { book: "Romans", ch: 8, v: 24, endV: 25,
        why: "Hoping for what we do not yet see, patiently." },
      { book: "Romans", ch: 15, v: 13,
        why: "The God of hope filling believers to overflow." },
      { book: "Hebrews", ch: 6, v: 19,
        why: "Hope as an anchor for the soul." },
      { book: "1 Peter", ch: 1, v: 3,
        why: "A living hope through the resurrection." },
      { book: "Titus", ch: 2, v: 13,
        why: "Awaiting the blessed hope." }
    ]
  },
  {
    id: "grief",
    name: "Grief",
    intro: "Tears counted, mourning blessed, and a day " +
      "coming with no more crying. Grief is not a " +
      "failure of faith here.",
    hinge: { word: "lype", orig: "λύπη", strongs: "G3077",
      note: "grief, sorrow — “your grief will turn to " +
        "joy” in John 16:20" },
    verses: [
      { book: "Psalm", ch: 6, v: 6,
        why: "Weeping through the night, said plainly." },
      { book: "Psalm", ch: 30, v: 5,
        why: "Weeping for a night; joy in the morning.",
        context: "David's song after deliverance. It " +
          "describes his night and morning — it does not " +
          "set a timetable for anyone else's grief." },
      { book: "Psalm", ch: 56, v: 8,
        why: "Tears kept in His bottle, written in His book." },
      { book: "Psalm", ch: 147, v: 3,
        why: "He heals the brokenhearted, binds up wounds." },
      { book: "Ecclesiastes", ch: 3, v: 4,
        why: "A time to weep, a time to mourn." },
      { book: "Isaiah", ch: 61, v: 2,
        why: "Comfort for all who mourn, proclaimed." },
      { book: "Matthew", ch: 5, v: 4,
        why: "Blessed are those who mourn." },
      { book: "John", ch: 11, v: 35,
        why: "Jesus wept — at His friend's grave." },
      { book: "John", ch: 16, v: 20,
        why: "Grief that will turn to joy.",
        context: "Jesus preparing His disciples for His " +
          "death and resurrection, the night before." },
      { book: "Romans", ch: 12, v: 15,
        why: "Weep with those who weep." },
      { book: "1 Thessalonians", ch: 4, v: 13,
        why: "Grieving, but not without hope.",
        context: "Paul teaching about believers who have " +
          "died. Grief itself is assumed; hopelessness " +
          "is what he answers." },
      { book: "Revelation", ch: 21, v: 4,
        why: "Every tear wiped away; no more mourning." }
    ]
  },
  {
    id: "marriage-family",
    name: "Marriage & Family",
    intro: "One flesh, a house served together, children " +
      "raised without provoking. Covenant words for " +
      "the home.",
    hinge: { word: "gamos", orig: "γάμος", strongs: "G1062",
      note: "wedding, marriage — the family verses here " +
        "reach wider than one word" },
    verses: [
      { book: "Genesis", ch: 2, v: 24,
        why: "Leave, be united, become one flesh." },
      { book: "Joshua", ch: 24, v: 15,
        why: "“As for me and my house, we will serve " +
          "the LORD.”",
        context: "Joshua calling Israel to choose whom " +
          "they will serve, at the covenant renewal." },
      { book: "Psalm", ch: 127, v: 1,
        why: "Unless the LORD builds the house." },
      { book: "Proverbs", ch: 18, v: 22,
        why: "Finding a wife, finding a good thing." },
      { book: "Proverbs", ch: 22, v: 6,
        why: "Training a child in the way he should go.",
        context: "A proverb — wisdom about direction and " +
          "formation, not a guarantee that removes a " +
          "grown child's own choices." },
      { book: "Ecclesiastes", ch: 4, v: 9, endV: 10,
        why: "Two are better than one; one lifts the other." },
      { book: "Song of Solomon", ch: 8, v: 7,
        why: "Love that many waters cannot quench." },
      { book: "Malachi", ch: 2, v: 14,
        why: "A wife by covenant, a companion.",
        context: "God rebuking men who broke faith with " +
          "the wives of their youth — covenant weight, " +
          "stated plainly." },
      { book: "Matthew", ch: 19, v: 6,
        why: "What God has joined together." },
      { book: "Ephesians", ch: 5, v: 25,
        why: "Husbands loving as Christ loved the church." },
      { book: "Ephesians", ch: 6, v: 1,
        why: "Children obeying parents in the Lord." },
      { book: "Ephesians", ch: 6, v: 4,
        why: "Fathers bringing children up, not provoking." }
    ]
  },
  {
    id: "work",
    name: "Work",
    intro: "Labor with your hands, work as for the Lord, " +
      "and share with the one in need.",
    hinge: { word: "ergon", orig: "ἔργον", strongs: "G2041",
      note: "work, deed — the word in Colossians 3:23's " +
        "“whatever you do” family of verses" },
    verses: [
      { book: "Exodus", ch: 20, v: 9,
        why: "Six days of labor, set inside the Sabbath " +
          "command." },
      { book: "Psalm", ch: 90, v: 17,
        why: "Asking God to establish the work of our hands." },
      { book: "Proverbs", ch: 14, v: 23,
        why: "Profit in labor; mere talk leads to poverty." },
      { book: "Proverbs", ch: 16, v: 3,
        why: "Commit your works to the LORD.",
        context: "A proverb about entrusting plans to God, " +
          "read beside Proverbs 16:9 — man plans, the " +
          "LORD directs his steps." },
      { book: "Proverbs", ch: 22, v: 29,
        why: "Skill in work, noticed." },
      { book: "Ecclesiastes", ch: 9, v: 10,
        why: "Whatever your hand finds, do it with might." },
      { book: "Acts", ch: 20, v: 35,
        why: "Hard work that helps the weak.",
        context: "Paul's farewell to the Ephesian elders, " +
          "remembering Jesus' words on giving." },
      { book: "Ephesians", ch: 4, v: 28,
        why: "Working with your hands to share with the needy." },
      { book: "Colossians", ch: 3, v: 23,
        why: "Work with your whole being, as for the Lord." },
      { book: "2 Thessalonians", ch: 3, v: 10,
        why: "Unwilling to work, shall not eat.",
        context: "Addressed to disorderly idleness in that " +
          "church — people refusing work while burdening " +
          "others (see verses 11–12). It is not spoken " +
          "against those who cannot work or cannot find it." },
      { book: "1 Corinthians", ch: 10, v: 31,
        why: "Whatever you do, to the glory of God." }
    ]
  },
  {
    id: "money-debt",
    name: "Money & Debt",
    intro: "Treasure and heart, borrower and lender, " +
      "contentment over craving. Steady words, no " +
      "promises the text does not make.",
    hinge: { word: "mammonas", orig: "μαμμωνᾶς", strongs: "G3126",
      note: "money, wealth — “You cannot serve both God " +
        "and money” in Matthew 6:24" },
    verses: [
      { book: "Psalm", ch: 37, v: 21,
        why: "Borrowing and repaying; gracious and giving." },
      { book: "Proverbs", ch: 11, v: 25,
        why: "A generous soul refreshed." },
      { book: "Proverbs", ch: 13, v: 11,
        why: "Wealth gathered honestly, little by little." },
      { book: "Proverbs", ch: 22, v: 7,
        why: "The borrower is slave to the lender." },
      { book: "Ecclesiastes", ch: 5, v: 10,
        why: "Loving money never satisfies." },
      { book: "Matthew", ch: 6, v: 21,
        why: "Where your treasure is, your heart follows." },
      { book: "Matthew", ch: 6, v: 24,
        why: "No one can serve both God and money." },
      { book: "Luke", ch: 12, v: 15,
        why: "Life does not consist in possessions.",
        context: "Jesus answering a man who wanted Him to " +
          "divide an inheritance — a warning against greed." },
      { book: "Luke", ch: 16, v: 11,
        why: "Faithful with worldly wealth, entrusted with " +
          "true riches." },
      { book: "Romans", ch: 13, v: 8,
        why: "Indebted to no one, except in love.",
        context: "In a passage about paying what is owed — " +
          "taxes, revenue, respect, honor (verse 7). " +
          "Love is the one debt that stays open." },
      { book: "1 Timothy", ch: 6, v: 10,
        why: "The love of money, root of all kinds of evil." },
      { book: "Hebrews", ch: 13, v: 5,
        why: "Content with what you have; He never leaves." }
    ]
  },
  {
    id: "rest",
    name: "Rest",
    intro: "God rested, Israel rested, Jesus invites the " +
      "weary. Rest as gift, not as reward for finishing " +
      "everything.",
    hinge: { word: "anapauo", orig: "ἀναπαύω", strongs: "G373",
      note: "to give rest — “I will give you rest” in " +
        "Matthew 11:28" },
    verses: [
      { book: "Genesis", ch: 2, v: 2, endV: 3,
        why: "God rested, and blessed the seventh day." },
      { book: "Exodus", ch: 20, v: 8,
        why: "Remember the Sabbath day, keep it holy." },
      { book: "Exodus", ch: 33, v: 14,
        why: "His Presence goes with you; He gives rest.",
        context: "God answering Moses, who had asked who " +
          "would go with Israel through the wilderness." },
      { book: "Psalm", ch: 4, v: 8,
        why: "Lying down and sleeping in peace." },
      { book: "Psalm", ch: 23, v: 2,
        why: "Made to lie down beside quiet waters." },
      { book: "Psalm", ch: 62, v: 1,
        why: "In God alone my soul finds rest." },
      { book: "Psalm", ch: 127, v: 2,
        why: "He gives sleep to His beloved." },
      { book: "Isaiah", ch: 30, v: 15,
        why: "Strength in repentance, rest, quiet confidence.",
        context: "God calling Judah back from trusting " +
          "Egypt for rescue — rest instead of frantic " +
          "alliances." },
      { book: "Jeremiah", ch: 6, v: 16,
        why: "Ancient paths, rest for your souls.",
        context: "God calling His people to ask for the " +
          "good way; the verse ends with their refusal, " +
          "which is part of its honesty." },
      { book: "Matthew", ch: 11, v: 28, endV: 30,
        why: "Come, all you weary and burdened." },
      { book: "Mark", ch: 6, v: 31,
        why: "Jesus calling His disciples away to rest.",
        context: "Spoken when crowds left them no time " +
          "even to eat — rest protected in busy ministry." },
      { book: "Hebrews", ch: 4, v: 9, endV: 10,
        why: "A Sabbath rest remains for God's people." }
    ]
  }

  ,{
    id: "courage", name: "Courage",
    intro: "Courage in Scripture is rarely the absence of fear. It is God's presence spoken into it.",
    verses: [
      { book: "Deuteronomy", ch: 31, v: 8, why: "He goes before you; do not fear or be dismayed." },
      { book: "Joshua", ch: 1, v: 9, why: "Strong and courageous, because God is with you." },
      { book: "Psalm", ch: 27, v: 1, why: "The LORD is my light and salvation — whom shall I fear?" },
      { book: "Psalm", ch: 31, v: 24, why: "Be strong, take heart, all who hope in the LORD." },
      { book: "Isaiah", ch: 41, v: 10, why: "Do not fear, for I am with you." },
      { book: "John", ch: 16, v: 33, why: "Take courage; I have overcome the world.",
        context: "Spoken the night before the cross — trouble named honestly, peace given inside it." },
      { book: "1 Corinthians", ch: 16, v: 13, why: "Stand firm in the faith; be courageous, be strong." },
      { book: "2 Timothy", ch: 1, v: 7, why: "Not a spirit of fear, but of power, love, and self-control." }
    ]
  },
  {
    id: "faith", name: "Faith",
    intro: "Faith as trust that acts — hearing God and moving, even before the whole road is visible.",
    hinge: { word: "pistis", orig: "πίστις", strongs: "G4102",
      note: "faith, trust — the word Hebrews 11 defines and then illustrates" },
    verses: [
      { book: "Genesis", ch: 15, v: 6, why: "Abram believed the LORD, and it was credited as righteousness." },
      { book: "Habakkuk", ch: 2, v: 4, why: "The righteous shall live by faith." },
      { book: "Matthew", ch: 17, v: 20, why: "Faith as small as a mustard seed." },
      { book: "Mark", ch: 9, v: 24, why: "I do believe; help my unbelief." },
      { book: "Romans", ch: 10, v: 17, why: "Faith comes by hearing the word of Christ." },
      { book: "Hebrews", ch: 11, v: 1, why: "Assurance of things hoped for, conviction of things not seen." },
      { book: "Hebrews", ch: 11, v: 6, why: "Without faith it is impossible to please God." },
      { book: "James", ch: 2, v: 17, why: "Faith by itself, without works, is dead.",
        context: "James is testing claimed faith by its fruit, not adding a second way to be saved." }
    ]
  },
  {
    id: "generosity", name: "Generosity",
    intro: "Open hands: giving as worship and as family care, never as a purchase of blessing.",
    verses: [
      { book: "Deuteronomy", ch: 15, v: 10, why: "Give generously, without a grudging heart." },
      { book: "Proverbs", ch: 11, v: 25, why: "A generous person will prosper; whoever refreshes others is refreshed." },
      { book: "Proverbs", ch: 19, v: 17, why: "Kindness to the poor is lending to the LORD." },
      { book: "Matthew", ch: 6, v: 3, endV: 4, why: "Give in secret; your Father sees." },
      { book: "Luke", ch: 6, v: 38, why: "Give, and it will be given to you." },
      { book: "Acts", ch: 20, v: 35, why: "More blessed to give than to receive." },
      { book: "2 Corinthians", ch: 9, v: 7, why: "God loves a cheerful giver." },
      { book: "1 Timothy", ch: 6, v: 18, why: "Rich in good works, generous and ready to share." }
    ]
  },
  {
    id: "grace", name: "Grace",
    intro: "God's unearned favor — first a word for kindness shown, then the center of the good news.",
    hinge: { word: "charis", orig: "χάρις", strongs: "G5485",
      note: "grace, favor — the Greek word behind most New Testament grace verses" },
    verses: [
      { book: "Genesis", ch: 6, v: 8, why: "Noah found favor in the eyes of the LORD.",
        context: "The BSB prints “favor” here — the Hebrew trail (chen) and the English word grace are related, not identical." },
      { book: "Exodus", ch: 34, v: 6, why: "God names Himself compassionate and gracious." },
      { book: "Psalm", ch: 84, v: 11, why: "The LORD bestows favor and honor." },
      { book: "John", ch: 1, v: 14, why: "Full of grace and truth." },
      { book: "Romans", ch: 3, v: 24, why: "Justified freely by His grace." },
      { book: "2 Corinthians", ch: 12, v: 9, why: "My grace is sufficient for you." },
      { book: "Ephesians", ch: 2, v: 8, endV: 9, why: "By grace you have been saved, through faith — not by works." },
      { book: "Titus", ch: 2, v: 11, why: "The grace of God has appeared, bringing salvation." }
    ]
  },
  {
    id: "humility", name: "Humility",
    intro: "Low before God, honest before people — the posture Scripture keeps blessing.",
    verses: [
      { book: "Micah", ch: 6, v: 8, why: "Walk humbly with your God." },
      { book: "Psalm", ch: 25, v: 9, why: "He guides the humble in what is right." },
      { book: "Proverbs", ch: 11, v: 2, why: "With humility comes wisdom." },
      { book: "Isaiah", ch: 57, v: 15, why: "God dwells with the contrite and lowly." },
      { book: "Matthew", ch: 5, v: 3, why: "Blessed are the poor in spirit." },
      { book: "Matthew", ch: 23, v: 12, why: "Whoever humbles himself will be exalted." },
      { book: "Philippians", ch: 2, v: 3, endV: 4, why: "In humility count others more significant than yourselves." },
      { book: "James", ch: 4, v: 10, why: "Humble yourselves before the Lord, and He will exalt you." }
    ]
  },
  {
    id: "joy", name: "Joy",
    intro: "Joy that survives circumstances — commanded, gifted, and often sung from hard places.",
    verses: [
      { book: "Nehemiah", ch: 8, v: 10, why: "The joy of the LORD is your strength." },
      { book: "Psalm", ch: 16, v: 11, why: "In Your presence there is fullness of joy." },
      { book: "Psalm", ch: 30, v: 5, why: "Weeping may stay the night; joy comes in the morning." },
      { book: "Habakkuk", ch: 3, v: 17, endV: 18, why: "Yet I will rejoice in the LORD — with empty fields.",
        context: "Habakkuk rejoices while the harvest has failed; this is not denial." },
      { book: "Luke", ch: 2, v: 10, why: "Good news of great joy for all the people." },
      { book: "John", ch: 15, v: 11, why: "That My joy may be in you, and your joy complete." },
      { book: "Galatians", ch: 5, v: 22, why: "Joy stands in the fruit of the Spirit." },
      { book: "Philippians", ch: 4, v: 4, why: "Rejoice in the Lord always — written from prison." }
    ]
  },
  {
    id: "kindness", name: "Kindness",
    intro: "Kindness as strength under control — God's own character, then our family resemblance.",
    verses: [
      { book: "Genesis", ch: 24, v: 12, why: "Abraham's servant asks God to show kindness." },
      { book: "Ruth", ch: 1, v: 8, why: "May the LORD show you kindness, as you have shown it." },
      { book: "Psalm", ch: 117, v: 2, why: "Great is His loving devotion toward us." },
      { book: "Proverbs", ch: 3, v: 3, why: "Let kindness and truth never leave you." },
      { book: "Micah", ch: 6, v: 8, why: "Love mercy — kindness loved, not merely done." },
      { book: "Ephesians", ch: 4, v: 32, why: "Be kind and compassionate to one another." },
      { book: "Colossians", ch: 3, v: 12, why: "Clothe yourselves with compassion, kindness, humility." },
      { book: "Titus", ch: 3, v: 4, endV: 5, why: "When the kindness of God our Savior appeared." }
    ]
  },
  {
    id: "love", name: "Love",
    intro: "Love defined by God's action first, then practiced toward neighbor and enemy.",
    hinge: { word: "agape", orig: "ἀγάπη", strongs: "G26",
      note: "love — the word John and Paul use for God's self-giving love" },
    verses: [
      { book: "Deuteronomy", ch: 6, v: 5, why: "Love the LORD your God with all your heart." },
      { book: "Leviticus", ch: 19, v: 18, why: "Love your neighbor as yourself." },
      { book: "Psalm", ch: 136, v: 1, why: "Give thanks — His loving devotion endures forever." },
      { book: "Matthew", ch: 5, v: 44, why: "Love your enemies and pray for those who persecute you." },
      { book: "John", ch: 3, v: 16, why: "For God so loved the world." },
      { book: "John", ch: 13, v: 34, endV: 35, why: "By this everyone will know you are My disciples." },
      { book: "Romans", ch: 5, v: 8, why: "God demonstrates His love while we were still sinners." },
      { book: "1 Corinthians", ch: 13, v: 4, endV: 7, why: "Love is patient, love is kind." },
      { book: "1 John", ch: 4, v: 19, why: "We love because He first loved us." }
    ]
  },
  {
    id: "mercy", name: "Mercy",
    intro: "Mercy received becomes mercy practiced — loyal love (chesed) from Genesis to Jesus.",
    hinge: { word: "chesed", orig: "חֶסֶד", strongs: "H2617",
      note: "loyal love, mercy, kindness — one Hebrew word the BSB renders several ways" },
    verses: [
      { book: "Exodus", ch: 34, v: 6, why: "Abounding in loving devotion and faithfulness." },
      { book: "Psalm", ch: 23, v: 6, why: "Goodness and mercy shall follow me." },
      { book: "Psalm", ch: 51, v: 1, why: "Have mercy on me, O God, according to Your loving devotion." },
      { book: "Lamentations", ch: 3, v: 22, endV: 23, why: "His mercies never fail; new every morning." },
      { book: "Micah", ch: 6, v: 8, why: "Act justly, love mercy, walk humbly." },
      { book: "Matthew", ch: 5, v: 7, why: "Blessed are the merciful." },
      { book: "Matthew", ch: 9, v: 13, why: "I desire mercy, not sacrifice." },
      { book: "Luke", ch: 6, v: 36, why: "Be merciful, just as your Father is merciful." }
    ]
  },
  {
    id: "patience", name: "Patience",
    intro: "Waiting without hardening — God's patience with us, and ours with each other.",
    verses: [
      { book: "Psalm", ch: 27, v: 14, why: "Wait for the LORD; be strong and take heart." },
      { book: "Psalm", ch: 37, v: 7, why: "Be still before the LORD and wait patiently for Him." },
      { book: "Isaiah", ch: 40, v: 31, why: "Those who wait on the LORD renew their strength." },
      { book: "Romans", ch: 12, v: 12, why: "Patient in affliction, faithful in prayer." },
      { book: "Galatians", ch: 5, v: 22, why: "Patience stands in the fruit of the Spirit." },
      { book: "Ephesians", ch: 4, v: 2, why: "Bearing with one another in love." },
      { book: "Colossians", ch: 3, v: 12, why: "Clothe yourselves with patience." },
      { book: "James", ch: 5, v: 7, endV: 8, why: "Be patient, like the farmer waiting for the harvest." }
    ]
  },
  {
    id: "peace", name: "Peace",
    intro: "Peace as wholeness given by God — not merely the absence of trouble.",
    hinge: { word: "eirene", orig: "εἰρήνη", strongs: "G1515",
      note: "peace — the Greek word carrying the Hebrew shalom into the New Testament" },
    verses: [
      { book: "Numbers", ch: 6, v: 26, why: "The LORD lift up His face to you and give you peace." },
      { book: "Psalm", ch: 29, v: 11, why: "The LORD blesses His people with peace." },
      { book: "Isaiah", ch: 26, v: 3, why: "Perfect peace for the mind stayed on Him." },
      { book: "Isaiah", ch: 53, v: 5, why: "The punishment that brought us peace was on Him." },
      { book: "John", ch: 14, v: 27, why: "Peace I leave with you; My peace I give you." },
      { book: "Romans", ch: 5, v: 1, why: "Peace with God through our Lord Jesus Christ." },
      { book: "Philippians", ch: 4, v: 6, endV: 7, why: "The peace of God, guarding hearts and minds." },
      { book: "Colossians", ch: 3, v: 15, why: "Let the peace of Christ rule in your hearts." }
    ]
  },
  {
    id: "truth", name: "Truth",
    intro: "Truth as a person to abide in and a belt to wear — never a weapon for pride.",
    hinge: { word: "aletheia", orig: "ἀλήθεια", strongs: "G225",
      note: "truth — reality as it actually is, the word John returns to again and again" },
    verses: [
      { book: "Psalm", ch: 25, v: 5, why: "Guide me in Your truth and teach me." },
      { book: "Psalm", ch: 86, v: 11, why: "Teach me Your way; I will walk in Your truth." },
      { book: "Proverbs", ch: 23, v: 23, why: "Buy truth and do not sell it." },
      { book: "Zechariah", ch: 8, v: 16, why: "Speak the truth to one another." },
      { book: "John", ch: 8, v: 31, endV: 32, why: "Abide in My word; the truth will set you free." },
      { book: "John", ch: 14, v: 6, why: "I am the way and the truth and the life." },
      { book: "John", ch: 17, v: 17, why: "Sanctify them by the truth; Your word is truth." },
      { book: "Ephesians", ch: 4, v: 15, why: "Speaking the truth in love." },
      { book: "Ephesians", ch: 6, v: 14, why: "The belt of truth buckled around your waist." }
    ]
  }
];
