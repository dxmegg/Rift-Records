// Seconds of crowd control per minute a champion usually applies: the median of at least 30 stored
// ARAM Mayhem games. Champions missing here are taken as typical. Refresh after large patches.
export const TYPICAL_CC = 1.4;

export const CHAMPION_CC: Record<number, number | undefined> = {
  1: 2.2, // Annie
  3: 3, // Galio
  4: 1.6, // Twisted Fate
  5: 1.7, // Xin Zhao
  6: 1.5, // Urgot
  7: 0.6, // LeBlanc
  8: 0.4, // Vladimir
  9: 3.1, // Fiddlesticks
  10: 0.3, // Kayle
  11: 0, // Master Yi
  12: 3.8, // Alistar
  13: 1.3, // Ryze
  14: 2.4, // Sion
  15: 0, // Sivir
  16: 3, // Soraka
  17: 2.6, // Teemo
  18: 0.2, // Tristana
  19: 1.6, // Warwick
  20: 2.3, // Nunu & Willump
  21: 0.7, // Miss Fortune
  22: 2.6, // Ashe
  23: 1.1, // Tryndamere
  24: 1.4, // Jax
  25: 3.5, // Morgana
  26: 1.8, // Zilean
  27: 3, // Singed
  28: 0.5, // Evelynn
  29: 0.5, // Twitch
  30: 1.4, // Karthus
  31: 5.3, // Cho'Gath
  32: 2.7, // Amumu
  33: 2.9, // Rammus
  34: 3.3, // Anivia
  35: 1.6, // Shaco
  36: 0.9, // Dr. Mundo
  37: 0.8, // Sona
  38: 0.3, // Kassadin
  39: 1.2, // Irelia
  40: 2.7, // Janna
  41: 0.6, // Gangplank
  42: 0, // Corki
  43: 1.5, // Karma
  44: 2.3, // Taric
  45: 1.6, // Veigar
  48: 2, // Trundle
  50: 3.1, // Swain
  51: 1.4, // Caitlyn
  53: 3.1, // Blitzcrank
  54: 1.7, // Malphite
  55: 0.1, // Katarina
  56: 7.8, // Nocturne
  57: 4.4, // Maokai
  58: 1.2, // Renekton
  59: 1.9, // Jarvan IV
  60: 1.6, // Elise
  61: 1.5, // Orianna
  62: 0.8, // Wukong
  63: 1.3, // Brand
  64: 1.2, // Lee Sin
  67: 0.5, // Vayne
  68: 0.9, // Rumble
  69: 2.3, // Cassiopeia
  72: 2.6, // Skarner
  74: 1.4, // Heimerdinger
  75: 1, // Nasus
  76: 0, // Nidalee
  77: 2.2, // Udyr
  78: 2.6, // Poppy
  79: 2.4, // Gragas
  80: 1.6, // Pantheon
  81: 0, // Ezreal
  82: 0.9, // Mordekaiser
  83: 0.7, // Yorick
  84: 0.1, // Akali
  85: 1.2, // Kennen
  86: 1.9, // Garen
  89: 3.5, // Leona
  90: 3.9, // Malzahar
  91: 0.3, // Talon
  92: 1.9, // Riven
  96: 0.7, // Kog'Maw
  98: 2.2, // Shen
  99: 3.7, // Lux
  101: 1.8, // Xerath
  102: 0.8, // Shyvana
  103: 1.3, // Ahri
  104: 1.1, // Graves
  105: 0.6, // Fizz
  106: 1.6, // Volibear
  107: 0.4, // Rengar
  110: 1.6, // Varus
  111: 5.5, // Nautilus
  112: 2.3, // Viktor
  113: 2, // Sejuani
  114: 0.6, // Fiora
  115: 1.3, // Ziggs
  117: 2.3, // Lulu
  119: 0.7, // Draven
  120: 1.4, // Hecarim
  121: 0.7, // Kha'Zix
  122: 1.4, // Darius
  126: 0.7, // Jayce
  127: 3.4, // Lissandra
  131: 0.5, // Diana
  133: 1.6, // Quinn
  134: 2.4, // Syndra
  136: 1.2, // Aurelion Sol
  141: 0.8, // Kayn
  142: 2, // Zoe
  143: 2.8, // Zyra
  145: 0, // Kai'Sa
  147: 2.1, // Seraphine
  150: 2, // Gnar
  154: 3, // Zac
  157: 1.3, // Yasuo
  161: 2, // Vel'Koz
  163: 2.5, // Taliyah
  166: 0, // Akshan
  200: 1.3, // Bel'Veth
  201: 2.7, // Braum
  202: 1.6, // Jhin
  203: 0.2, // Kindred
  221: 0.2, // Zeri
  222: 1.1, // Jinx
  223: 2.1, // Tahm Kench
  233: 1.9, // Briar
  234: 1, // Viego
  235: 2, // Senna
  236: 0, // Lucian
  238: 0.4, // Zed
  245: 1.4, // Ekko
  246: 1.1, // Qiyana
  254: 1.7, // Vi
  266: 1.5, // Aatrox
  267: 2.5, // Nami
  268: 0.7, // Azir
  350: 1.1, // Yuumi
  360: 0.1, // Samira
  412: 2.7, // Thresh
  420: 0.2, // Illaoi
  427: 3.1, // Ivern
  429: 0.5, // Kalista
  432: 2.6, // Bard
  497: 2.8, // Rakan
  498: 1, // Xayah
  516: 2.7, // Ornn
  517: 1.4, // Sylas
  518: 2.8, // Neeko
  523: 0.7, // Aphelios
  526: 2.9, // Rell
  555: 2, // Pyke
  711: 2.2, // Vex
  777: 1.4, // Yone
  799: 0.7, // Ambessa
  800: 2.2, // Mel
  804: 0.4, // Yunara
  805: 0.8, // Locke
  875: 1.5, // Sett
  876: 1.7, // Lillia
  887: 0.3, // Gwen
  888: 1.4, // Renata Glasc
  893: 0.6, // Aurora
  895: 0.5, // Nilah
  897: 2.7, // K'Sante
  901: 0.6, // Smolder
  902: 1.5, // Milio
  904: 1.5, // Zaahen
  910: 2.1, // Hwei
  950: 0.1, // Naafiri
};
