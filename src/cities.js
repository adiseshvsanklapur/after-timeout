// A pair opens each ten-game season. Market names and original Rimwake rosters
// are independent, so changing a city label never invalidates a player or tape.
const markets = [
  ["Boston", "BOS", "East"],
  ["Philadelphia", "PHI", "East"],
  ["Brooklyn", "BKN", "East"],
  ["New York", "NYC", "East", "crosscut"],
  ["Chicago", "CHI", "East", "ripline"],
  ["Detroit", "DET", "East"],
  ["Cleveland", "CLE", "East"],
  ["Indianapolis", "IND", "East"],
  ["Miami", "MIA", "East", "upshift"],
  ["Orlando", "ORL", "East"],
  ["Atlanta", "ATL", "East"],
  ["Charlotte", "CHA", "East"],
  ["Toronto", "TOR", "East"],
  ["Washington", "WAS", "East"],
  ["Milwaukee", "MIL", "East"],
  ["Minneapolis", "MIN", "West"],
  ["San Francisco", "SFO", "West", "backspin"],
  ["Sacramento", "SAC", "West"],
  ["Los Angeles A", "LAA", "West", "slipstream"],
  ["Los Angeles B", "LAB", "West"],
  ["Dallas", "DAL", "West"],
  ["Houston", "HOU", "West"],
  ["Memphis", "MEM", "West"],
  ["New Orleans", "NOP", "West"],
  ["Denver", "DEN", "West", "highrail"],
  ["Salt Lake City", "SLC", "West"],
  ["Oklahoma City", "OKC", "West"],
  ["San Antonio", "SAT", "West"],
  ["Phoenix", "PHX", "West"],
  ["Portland", "PDX", "West"],
];
const series = [
  "Atlantic Classic",
  "Borough Derby",
  "Great Lakes Classic",
  "Heartland Series",
  "Florida Derby",
  "Southeast Classic",
  "Capital Series",
  "North Star Classic",
  "Northern California Derby",
  "Los Angeles Derby",
  "Texas Triangle",
  "River Cities Classic",
  "Mountain Series",
  "Plains Classic",
  "Western Classic",
];
const given = [
  "Asa",
  "Bram",
  "Cai",
  "Dario",
  "Enzo",
  "Flynn",
  "Gus",
  "Hugo",
  "Idris",
  "Jiro",
  "Kit",
  "Luis",
  "Milo",
  "Nash",
  "Otis",
  "Pavel",
  "Rene",
  "Sami",
  "Teo",
  "Uri",
  "Vic",
  "Wes",
  "Yuri",
  "Zev",
  "Ari",
  "Beau",
  "Cleo",
  "Dion",
  "Emil",
  "Fynn",
  "Gio",
];
const family = [
  "Alder",
  "Baird",
  "Cortez",
  "Dahl",
  "Eames",
  "Finch",
  "Gale",
  "Hale",
  "Irwin",
  "James",
  "Kato",
  "Lowe",
  "Mori",
  "North",
  "Ochoa",
  "Palma",
  "Rook",
  "Stone",
  "Torres",
  "Uribe",
  "Voss",
  "Wynn",
  "Yuen",
];
export function cityLeague(originals) {
  return Object.freeze(
    markets.map(([name, short, conference, originalId], index) => {
      const id = originalId ?? "city" + short.toLowerCase();
      const original = originals.find((club) => club.id === originalId);
      const template = originals[index % originals.length];
      const players =
        original?.players ??
        Object.freeze(
          template.players.map((templatePlayer, slot) => {
            const serial = index * 7 + slot;
            const delta = (offset) => ((index * 7 + slot * 11 + offset * (index + 1)) % 9) - 4;
            return Object.freeze({
              ...templatePlayer,
              id: id + "-" + templatePlayer.number,
              name:
                given[(serial * 7) % given.length] + " " + family[(serial * 11) % family.length],
              shoot: templatePlayer.shoot + delta(2),
              defense: templatePlayer.defense + delta(3),
              speed: templatePlayer.speed + delta(5),
              finish: templatePlayer.finish + delta(7),
            });
          }),
        );
      const rival = markets[index ^ 1];
      return Object.freeze({
        id,
        name,
        fullName: name,
        short,
        conference,
        players,
        rivalId: rival[3] ?? "city" + rival[1].toLowerCase(),
        rivalry: series[Math.floor(index / 2)],
      });
    }),
  );
}
