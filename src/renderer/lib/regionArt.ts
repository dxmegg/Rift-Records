// Landscapes of Runeterra from Riot's Universe site, used as header art

const art = (folder: "universe" | "universe_live", file: string): string =>
  `https://cmsassets.rgpub.io/sanity/images/dsfx7636/${folder}/${file}.jpg?w=1920`;

// Each region's art and the champions Universe places there (Data Dragon keys)
const REGIONS: [name: string, src: string, champions: string][] = [
  [
    "The Freljord",
    art("universe", "ee60551d26850cfbff088f571bc5e1688b1a143b-2034x1080"),
    "Anivia Ashe Aurora Braum Gnar Gragas Lissandra Nunu Olaf Ornn Sejuani Trundle Tryndamere Udyr Volibear",
  ],
  [
    "Bandle City",
    art("universe", "109f1c35b08e87598eaa1e0755a992e17d9425c2-1920x1080"),
    "Corki Lulu Rumble Teemo Tristana Veigar Yuumi",
  ],
  [
    "Bilgewater",
    art("universe", "9700d7bf76ec15c8c526f7fea2a960e3846e44a6-2825x1080"),
    "Gangplank Graves Illaoi MissFortune Nautilus Nilah Pyke TwistedFate",
  ],
  [
    "Demacia",
    art("universe", "5b80fe8ddd3d935c3f258f3e145b8aed4b7460bf-1920x887"),
    "Fiora Galio Garen JarvanIV Kayle Locke Lux Morgana Poppy Quinn Shyvana Sona Sylas Vayne XinZhao",
  ],
  [
    "Ionia",
    art("universe", "1691574092da433ea3a4c896c96f8c87d5f7e45a-1920x888"),
    "Ahri Akali Hwei Irelia Ivern Jhin Karma Kayn Kennen LeeSin Lillia MasterYi MonkeyKing Rakan Sett Shen Syndra Varus Xayah Yasuo Yone Yunara Zed",
  ],
  [
    "Ixtal",
    art("universe", "1a75d072fa01ec3d0cda3f87fc1bf18dce736424-5000x2811"),
    "Malphite Milio Neeko Nidalee Qiyana Rengar Skarner Zyra",
  ],
  [
    "Noxus",
    art("universe", "6310fe5db818f80b84ee784a746cc28ee1273e6b-1920x1080"),
    "Ambessa Briar Cassiopeia Darius Draven Katarina Kled Leblanc Mel Mordekaiser Rell Riven Samira Sion Swain Talon Vladimir",
  ],
  [
    "Piltover",
    art("universe", "6c77423961def6e3a82d9a36545782f1a06386e0-4681x2114"),
    "Caitlyn Camille Ezreal Heimerdinger Jayce Orianna Seraphine Vi",
  ],
  [
    "Shadow Isles",
    art("universe", "94e4bf2e1b30ba553b4fc0f93e94983837082210-2503x1080"),
    "Elise Gwen Hecarim Kalista Karthus Maokai Thresh Vex Viego Yorick",
  ],
  [
    "Shurima",
    art("universe", "3f24f923ba9871dd870c0d3565075ff8140f44b8-1920x1080"),
    "Akshan Amumu Azir KSante Naafiri Nasus Rammus Renekton Sivir Taliyah Xerath",
  ],
  [
    "Mount Targon",
    art("universe", "8ad3cfba4b5d7cb812562108a6e90d07e0865b3f-1920x1041"),
    "Aphelios Diana Leona Pantheon Soraka Taric Zoe",
  ],
  [
    "The Void",
    art("universe", "7107e5dbca7887931748e7ae0924e6eda17ef6f4-1920x1064"),
    "Belveth Chogath Kaisa Kassadin Khazix KogMaw Malzahar RekSai Velkoz",
  ],
  [
    "Zaun",
    art("universe", "56d6fa8581379d60cc17951edbe3d686e52bf51b-1730x1080"),
    "Blitzcrank DrMundo Ekko Janna Jinx Renata Singed Twitch Urgot Viktor Warwick Zac Zeri Ziggs",
  ],
];

// One place per page, keyed by the first path segment. Other pages get their champion's region.
const PAGES: [segment: string, name: string, src: string][] = [
  [
    "match-history",
    "Howling Abyss",
    art("universe", "245b4173f2b90cd0e181ea1be4ad876154696a7a-1920x798"),
  ],
  [
    "champions",
    "Grand Plaza of Demacia",
    art("universe_live", "e642b245f57dc2457f41c147a3ec9cd9a5fe4712-1795x1010"),
  ],
  [
    "items",
    "Bluewind Court",
    art("universe_live", "505aeb5c36bdc9fa51c4c3482696b40f9edcd3a2-1920x1064"),
  ],
  [
    "augments",
    "Ixaocan",
    art("universe_live", "6b7e184e6b82d586d607f6a63261ae610811defa-3840x2160"),
  ],
  [
    "runes",
    "Ionian colonnade",
    art("universe_live", "f07ae98b4a055e8cf297a41cfc852a4c1c9a7c71-1920x1029"),
  ],
  [
    "masteries",
    "Targon valley",
    art("universe", "8d1e6c6954be9d1caec2c913ea8e554a3532dadb-1893x955"),
  ],
  [
    "friends",
    "Glaserport",
    art("universe_live", "a36c34e10a4ff6366028b7d4bbf2401ca1a537b2-1920x959"),
  ],
  [
    "achievements",
    "Shurima risen",
    art("universe", "e0805e2d0b20f06b7fa6ecfc03a4adfaa7627bd1-1920x833"),
  ],
  [
    "challenges",
    "Noxian outpost",
    art("universe_live", "c735ad2e6eef76fef6b32b97c9bcf06bda3b65b7-1920x891"),
  ],
  [
    "season-recap",
    "Blessed Isles",
    art("universe_live", "5d4e7caecc32fa879ccb404b6964ef4c282fb0cc-1920x1080"),
  ],
  ["test", "Slaughter Docks", art("universe", "c418d716abe97ea8f4414e1af4bf40b20a7ad713-1920x608")],
  ["data", "Flooded Cities", art("universe", "a16b2a6f1de9d71d750ed8b14ebfcc8f07c8b6a4-1920x721")],
  [
    "tools",
    "Boundary Markets",
    art("universe", "3b6df4047902ac8960f128d24b9f7c62051cb77f-1920x1057"),
  ],
  [
    "misc",
    "The Rupture",
    art("universe_live", "0201dc831ca0c28855514831cbe1cc5f825f20f8-1920x839"),
  ],
];

// Howling Abyss, the ARAM map, lies in the Freljord: it also stands in for champions with no region
const FRELJORD = REGIONS[0][1];

const BY_CHAMPION = new Map(
  REGIONS.flatMap(([, src, keys]) => keys.split(" ").map((key) => [key, src] as const)),
);
const BY_PAGE = new Map(PAGES.map(([segment, , src]) => [segment, src]));

export const headerPlace = (segment: string, championKey: string): string =>
  BY_PAGE.get(segment) ?? BY_CHAMPION.get(championKey) ?? FRELJORD;

// Everything the art picker offers
export const PLACES: { name: string; src: string }[] = [
  ...REGIONS.map(([name, src]) => ({ name, src })),
  ...PAGES.map(([, name, src]) => ({ name, src })),
];
