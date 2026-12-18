// Official champion classes and subclasses, copied from the League of Legends wiki
// (Module:ChampionData/data, field "role"; wiki text is CC BY-SA 3.0, Riot data is excluded from that
// licence). Two roles mean the champion plays both; the first one is the default.
// Refresh by hand after a new champion or a re-tag.
export const WIKI_ROLES: Record<number, readonly string[]> = {
  1: ["Burst"], // Annie
  2: ["Diver"], // Olaf
  3: ["Warden"], // Galio
  4: ["Burst"], // Twisted Fate
  5: ["Diver"], // Xin Zhao
  6: ["Juggernaut"], // Urgot
  7: ["Burst", "Assassin"], // LeBlanc
  8: ["Battlemage"], // Vladimir
  9: ["Specialist"], // Fiddlesticks
  10: ["Specialist"], // Kayle
  11: ["Skirmisher"], // Master Yi
  12: ["Vanguard"], // Alistar
  13: ["Battlemage"], // Ryze
  14: ["Vanguard"], // Sion
  15: ["Marksman"], // Sivir
  16: ["Enchanter"], // Soraka
  17: ["Specialist"], // Teemo
  18: ["Marksman"], // Tristana
  19: ["Diver"], // Warwick
  20: ["Vanguard"], // Nunu & Willump
  21: ["Marksman"], // Miss Fortune
  22: ["Marksman"], // Ashe
  23: ["Skirmisher"], // Tryndamere
  24: ["Skirmisher"], // Jax
  25: ["Catcher"], // Morgana
  26: ["Specialist"], // Zilean
  27: ["Specialist"], // Singed
  28: ["Assassin"], // Evelynn
  29: ["Marksman"], // Twitch
  30: ["Battlemage"], // Karthus
  31: ["Specialist"], // Cho'Gath
  32: ["Vanguard"], // Amumu
  33: ["Vanguard"], // Rammus
  34: ["Battlemage"], // Anivia
  35: ["Assassin"], // Shaco
  36: ["Juggernaut"], // Dr. Mundo
  37: ["Enchanter"], // Sona
  38: ["Assassin"], // Kassadin
  39: ["Diver"], // Irelia
  40: ["Enchanter"], // Janna
  41: ["Specialist"], // Gangplank
  42: ["Marksman"], // Corki
  43: ["Burst", "Enchanter"], // Karma
  44: ["Enchanter", "Warden"], // Taric
  45: ["Burst"], // Veigar
  48: ["Juggernaut"], // Trundle
  50: ["Battlemage"], // Swain
  51: ["Marksman"], // Caitlyn
  53: ["Catcher"], // Blitzcrank
  54: ["Vanguard"], // Malphite
  55: ["Assassin"], // Katarina
  56: ["Assassin"], // Nocturne
  57: ["Vanguard"], // Maokai
  58: ["Diver"], // Renekton
  59: ["Diver"], // Jarvan IV
  60: ["Diver"], // Elise
  61: ["Burst"], // Orianna
  62: ["Diver"], // Wukong
  63: ["Burst"], // Brand
  64: ["Diver"], // Lee Sin
  67: ["Marksman"], // Vayne
  68: ["Battlemage"], // Rumble
  69: ["Battlemage"], // Cassiopeia
  72: ["Vanguard", "Juggernaut"], // Skarner
  74: ["Specialist"], // Heimerdinger
  75: ["Juggernaut"], // Nasus
  76: ["Specialist"], // Nidalee
  77: ["Juggernaut"], // Udyr
  78: ["Warden"], // Poppy
  79: ["Vanguard"], // Gragas
  80: ["Diver"], // Pantheon
  81: ["Marksman"], // Ezreal
  82: ["Juggernaut"], // Mordekaiser
  83: ["Juggernaut"], // Yorick
  84: ["Assassin"], // Akali
  85: ["Specialist"], // Kennen
  86: ["Juggernaut"], // Garen
  89: ["Vanguard"], // Leona
  90: ["Battlemage"], // Malzahar
  91: ["Assassin"], // Talon
  92: ["Skirmisher"], // Riven
  96: ["Marksman"], // Kog'Maw
  98: ["Warden"], // Shen
  99: ["Burst", "Artillery"], // Lux
  101: ["Artillery"], // Xerath
  102: ["Diver"], // Shyvana
  103: ["Burst"], // Ahri
  104: ["Specialist"], // Graves
  105: ["Assassin"], // Fizz
  106: ["Juggernaut"], // Volibear
  107: ["Assassin", "Diver"], // Rengar
  110: ["Marksman", "Artillery"], // Varus
  111: ["Vanguard"], // Nautilus
  112: ["Battlemage"], // Viktor
  113: ["Vanguard"], // Sejuani
  114: ["Skirmisher"], // Fiora
  115: ["Artillery"], // Ziggs
  117: ["Enchanter"], // Lulu
  119: ["Marksman"], // Draven
  120: ["Diver"], // Hecarim
  121: ["Assassin"], // Kha'Zix
  122: ["Juggernaut"], // Darius
  126: ["Artillery"], // Jayce
  127: ["Burst"], // Lissandra
  131: ["Assassin", "Diver"], // Diana
  133: ["Specialist"], // Quinn
  134: ["Burst"], // Syndra
  136: ["Battlemage"], // Aurelion Sol
  141: ["Skirmisher"], // Kayn
  142: ["Burst"], // Zoe
  143: ["Catcher"], // Zyra
  145: ["Marksman"], // Kai'Sa
  147: ["Burst", "Enchanter"], // Seraphine
  150: ["Specialist"], // Gnar
  154: ["Vanguard"], // Zac
  157: ["Skirmisher"], // Yasuo
  161: ["Artillery"], // Vel'Koz
  163: ["Battlemage"], // Taliyah
  164: ["Diver"], // Camille
  166: ["Marksman", "Assassin"], // Akshan
  200: ["Skirmisher"], // Bel'Veth
  201: ["Warden"], // Braum
  202: ["Marksman", "Catcher"], // Jhin
  203: ["Marksman"], // Kindred
  221: ["Marksman"], // Zeri
  222: ["Marksman"], // Jinx
  223: ["Warden"], // Tahm Kench
  233: ["Diver"], // Briar
  234: ["Skirmisher"], // Viego
  235: ["Marksman", "Enchanter"], // Senna
  236: ["Marksman"], // Lucian
  238: ["Assassin"], // Zed
  240: ["Skirmisher"], // Kled
  245: ["Assassin"], // Ekko
  246: ["Assassin"], // Qiyana
  254: ["Diver"], // Vi
  266: ["Juggernaut"], // Aatrox
  267: ["Enchanter"], // Nami
  268: ["Specialist"], // Azir
  350: ["Enchanter"], // Yuumi
  360: ["Marksman"], // Samira
  412: ["Catcher"], // Thresh
  420: ["Juggernaut"], // Illaoi
  421: ["Diver"], // Rek'Sai
  427: ["Catcher"], // Ivern
  429: ["Marksman"], // Kalista
  432: ["Catcher"], // Bard
  497: ["Catcher"], // Rakan
  498: ["Marksman"], // Xayah
  516: ["Vanguard"], // Ornn
  517: ["Burst", "Skirmisher"], // Sylas
  518: ["Burst", "Catcher"], // Neeko
  523: ["Marksman"], // Aphelios
  526: ["Vanguard"], // Rell
  555: ["Assassin", "Catcher"], // Pyke
  711: ["Burst"], // Vex
  777: ["Assassin", "Skirmisher"], // Yone
  799: ["Diver", "Skirmisher"], // Ambessa
  800: ["Artillery"], // Mel
  804: ["Marksman"], // Yunara
  805: ["Assassin"], // Locke
  875: ["Juggernaut"], // Sett
  876: ["Skirmisher"], // Lillia
  887: ["Skirmisher"], // Gwen
  888: ["Enchanter"], // Renata Glasc
  893: ["Burst", "Assassin"], // Aurora
  895: ["Skirmisher"], // Nilah
  897: ["Warden", "Skirmisher"], // K'Sante
  901: ["Marksman"], // Smolder
  902: ["Enchanter"], // Milio
  904: ["Skirmisher"], // Zaahen
  910: ["Artillery"], // Hwei
  950: ["Assassin"], // Naafiri
};

export type AppClass = "Marksman" | "Mage" | "Assassin" | "Fighter" | "Tank" | "Support";

// The six classes of the application. Slayer's Skirmisher fights like a Fighter; Specialist has
// no class of its own and is placed by SPECIALIST_CLASS.
const SUBCLASS_CLASS: Record<string, AppClass | undefined> = {
  Enchanter: "Support",
  Catcher: "Support",
  Juggernaut: "Fighter",
  Diver: "Fighter",
  Skirmisher: "Fighter",
  Burst: "Mage",
  Battlemage: "Mage",
  Artillery: "Mage",
  Assassin: "Assassin",
  Vanguard: "Tank",
  Warden: "Tank",
  Marksman: "Marksman",
};

// Subclasses the application shows; Marksman and Specialist have none
const NO_SUBCLASS = new Set(["Marksman", "Specialist"]);

// Starting class of the 14 wiki Specialists (the build in a match may change it)
export const SPECIALIST_CLASS: Record<number, AppClass> = {
  268: "Mage", // Azir
  31: "Tank", // Cho'Gath
  9: "Mage", // Fiddlesticks
  41: "Fighter", // Gangplank
  150: "Fighter", // Gnar
  104: "Marksman", // Graves
  74: "Mage", // Heimerdinger
  10: "Mage", // Kayle
  85: "Mage", // Kennen
  76: "Assassin", // Nidalee
  133: "Marksman", // Quinn
  27: "Tank", // Singed
  17: "Mage", // Teemo
  26: "Support", // Zilean
};

// Tanks that heal themselves with their kit; a tank build on them is a Drain Tank even when the
// match shows little healing. Others become Drain Tanks from the healing in the match.
// Champions that stay alive by healing off the damage they deal (lolrecommender.com tag
// "Drain Tank" without Vayne, plus Dr. Mundo, Tahm Kench, Trundle and Zac, whose tank builds heal
// themselves at least twice the team average). Others become Drain Tanks from the match healing.
export const DRAIN_TANK_IDS = new Set([266, 122, 36, 82, 75, 50, 223, 48, 8, 19, 154]);

export const classOfRole = (role: string, championId: number): AppClass | null =>
  role === "Specialist" ? (SPECIALIST_CLASS[championId] ?? null) : (SUBCLASS_CLASS[role] ?? null);

export const isOfficialSubclass = (role: string) => !NO_SUBCLASS.has(role);
