import { routeToTargets, type MechanicTreeData, type TreeEdge, type TreeNode } from "@/src/domain/mechanic-tree";

const root = 18887;
const patientDevotion = 15208;
const travellersWoe = 39561;
const royalLenience = 17452;
const rite = "Start the Rite of the Nameless.";
const boss = "Defeat The Bodach, the Ritual Pinnacle Boss.";

// RePoE Atlas 1.0.0.5.3, Ritual subtree only. Positions are projected from
// group centres and orbits. Curves are redrawn for the Regexile display.
const positions = [
  [50899, 44, 301], [27588, 74, 165], [63372, 94, 257], [7610, 110, 90], [27231, 125, 337],
  [64959, 131, 165], [14783, 147, 242], [15208, 198, 165], [21690, 198, 219], [33554, 206, 42],
  [20223, 282, 135], [33010, 282, 205], [57558, 282, 276], [13672, 298, 344], [26375, 354, 222],
  [43314, 354, 299], [41045, 354, 376], [50796, 503, 299], [62548, 205, 299], [31048, 267, 388],
  [31156, 354, 435], [5933, 441, 388], [18887, 354, 512], [56566, 410, 344], [37467, 425, 205],
  [58867, 425, 136], [39561, 426, 276], [62860, 478, 170], [40563, 478, 224], [17452, 538, 135],
  [58461, 542, 57], [18492, 544, 214], [7074, 582, 337], [26782, 598, 178], [10989, 612, 257],
  [60870, 650, 170], [62996, 657, 301],
] as const;

const edges = [
  [27588, 7610, -.16], [63372, 27588, -.16], [7610, 33554, -.16], [27231, 50899, -.16],
  [14783, 64959, -.16], [21690, 15208], [33010, 20223], [57558, 33010], [13672, 57558, -.16],
  [43314, 26375], [41045, 56566, .16], [41045, 13672, -.16], [41045, 43314], [50796, 26782, .16],
  [50796, 7074, .16], [50796, 18492, .16], [62548, 14783, -.16], [62548, 63372, -.16],
  [62548, 27231, -.16], [62548, 21690], [31048, 62548], [31156, 41045], [5933, 50796],
  [18887, 31048], [18887, 31156], [18887, 5933], [56566, 39561, .16], [37467, 58867], [39561, 37467],
  [39561, 40563, .16], [40563, 62860], [18492, 17452, .16], [7074, 62996, .16],
  [26782, 58461, .16], [10989, 60870, .16], [10989, 50796, -.16],
] as const satisfies readonly TreeEdge[];

const notable = (name: string, effects: string[], requires?: string, symbol?: TreeNode["symbol"]) =>
  ({ kind: "notable", name, effects, requires, symbol }) as const;

const special: Partial<Record<number, Omit<TreeNode, "id" | "x" | "y">>> = {
  [root]: { kind: "root", name: "Ritual start", effects: ["Start here and follow the highlighted connections. The root is free."] },
  [patientDevotion]: notable("Patient Devotion", ["50% reduced Tribute cost when deferring.", "Deferred Favours return 50% sooner."], undefined, "deferral"),
  62548: notable("Tempting Offers", ["Adds one Favour reroll at Ritual Altars."], undefined, "reroll"),
  50899: notable("Magnanimous Offerings", ["Favour rerolls have a 20% chance to be free."], boss, "reroll"),
  27588: notable("Between Two Worlds", ["Ritual Altars spawn a Wildwood Wisp."], undefined, "wildwood"),
  64959: notable("Prayer and Pledge", ["10% of Tribute spent also advances progress towards an Audience with the King."], rite),
  33554: notable("Ancient Enmities", ["25% increased Tribute from Spirit-Influenced or Possessed sacrifices.", "Azmeri Spirits favour Ritual circles when materialising."]),
  20223: {
    kind: "choice", name: "Invigorated Sacrifices",
    effects: ["Choose a trade-off between Ritual rewards and encounter difficulty."], requires: boss,
    options: [
      { name: "Repetition", effect: "5% reduced Tribute penalty from revived monsters." },
      { name: "Contrition", effect: "10% increased Favours offered and 50% increased damage from altar skills." },
      { name: "Attrition", effect: "50% reduced Tribute penalty. Each revival adds 20% increased Toughness and 10% increased Damage." },
    ],
  },
  57558: notable("From the Mists", ["Rituals contain one extra pack of Wildwood monsters."]),
  26375: notable("Bring Forth the Unseen", ["Altars have a 15% chance to be built on Summoning Circles. Those altars summon an extra boss."]),
  41045: notable("Reborn in Shadow", ["40% increased chance for revived monsters to be Magic and 40% increased chance to be Rare."]),
  50796: notable("Royal Tithe", ["15% increased progress towards an Audience with the King when offering Tribute."], rite, "tribute"),
  [travellersWoe]: {
    kind: "choice", name: "Traveller’s Woe",
    effects: ["100% increased chance to find the selected Ritual type."],
    options: ["Contaminated", "Infested", "Tainted", "Smothered", "Sapping"].map(name => ({ name })),
  },
  58867: notable("Spreading Darkness", [
    "Unique rewards have a 50% chance to match the Ritual type’s item category.",
    "Tainted: belts, charms and flasks. Contaminated: weapons and offhands. Infested: body armour and boots. Sapping: gloves and rings. Smothered: helmets and amulets.",
  ], boss, "reward"),
  62860: notable("Mysterious Rites", ["8% chance for a Queen’s Ritual. It offers a wider selection, ten extra Omens on the first board and an additional Idol."], boss, "crown"),
  [royalLenience]: notable("Royal Lenience", ["Spend Tribute already offered to the King on deferrals. This costs 500% more Offered Tribute."], rite, "deferral"),
  58461: notable("Hour of the Nameless", ["The Rite can rarely offer specific valuable Unique items."], rite, "reward"),
  60870: notable("Umbral Gathering", ["Rite map options have a 20% chance for an additional modifier."], rite),
  62996: notable("Ongoing Chants", ["Adds one map to the Rite of the Nameless."], rite, "rite"),
};

const tribute = { kind: "minor", name: "Increased Tribute", effects: ["Sacrificed monsters grant 5% increased Tribute."] } as const;
const starter = routeToTargets(root, edges, [patientDevotion]);
// Standard and City use the same Ritual subtree. Core Atlas and Tablets are separate.
const farmTargets = [patientDevotion, 50899, 62860, 62996, 60870, 41045, 57558, 26375, 27588, 33554, 58461, 58867];
const full = routeToTargets(root, edges, farmTargets);
const recovery = routeToTargets(root, edges, [royalLenience]).filter(id => !full.includes(id));

export const ritualAtlas = {
  name: "Ritual Atlas tree",
  patch: "PoE2 1.0",
  width: 704,
  height: 550,
  root,
  nodes: positions.map(([id, x, y]) => ({ id, x, y, ...(special[id] ?? tribute) })),
  edges,
  initialNode: patientDevotion,
  routes: [
    { id: "farm", label: "Full farm", nodes: full, optional: recovery, choices: { [travellersWoe]: "Tainted" } },
    { id: "deferral", label: "Deferral first", nodes: starter },
  ],
} satisfies MechanicTreeData;


const tributeFull = routeToTargets(root, edges, [
  patientDevotion, 50899, 20223, 58867, 62860, 62996, 41045, 57558, 26375,
]);

export const tributeAtlas = {
  ...ritualAtlas,
  routes: [
    { id: "farm", label: "Tribute Economy", nodes: tributeFull, choices: {
      [travellersWoe]: "Tainted", 20223: "Contrition",
    } },
    ritualAtlas.routes[1],
  ],
} satisfies MechanicTreeData;
