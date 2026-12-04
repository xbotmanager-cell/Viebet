import {
  CITY_PREFIXES,
  CITY_SUFFIXES,
  CLUB_NICKNAMES,
  CREST_PATTERNS,
  CREST_SHAPES,
  ESPORT_TAGS,
  FIRST_NAMES,
  FOOTBALL_COUNTRIES,
  LAST_NAMES,
  PALETTE,
  TEAM_PREFIXES,
  TEAM_SUFFIXES,
} from './sim/names';
import type { SimPlayer, SimSide, SportKey } from './sim/types';

export interface SeedParticipant {
  id: number;
  leagueId: string;
  sport: SportKey;
  name: string;
  shortName: string;
  country: string;
  colors: { primary: string; secondary: string };
  crest: { shape: string; pattern: string; initials: string };
  rating: number;
  attack: number;
  midfield: number;
  defence: number;
  formation: string | null;
  attributes: Record<string, number>;
  players: SimPlayer[];
}

export interface SeedLeague {
  id: string;
  sport: SportKey;
  name: string;
  shortName: string;
  country: string;
  tier: number;
  knockout: boolean;
  teamCount: number;
  secondsPerMinute: number;
  config: Record<string, number | string | boolean>;
  teams: SeedParticipant[];
}

export interface SportMeta {
  key: SportKey;
  label: string;
  group: 'Popular' | 'Ball' | 'Racket' | 'Combat & Precision' | 'Esports';
}

export const SPORTS_META: SportMeta[] = [
  { key: 'football', label: 'Football', group: 'Popular' },
  { key: 'basketball', label: 'Basketball', group: 'Popular' },
  { key: 'tennis', label: 'Tennis', group: 'Popular' },
  { key: 'cricket', label: 'Cricket', group: 'Ball' },
  { key: 'ice-hockey', label: 'Ice Hockey', group: 'Ball' },
  { key: 'volleyball', label: 'Volleyball', group: 'Ball' },
  { key: 'american-football', label: 'American Football', group: 'Ball' },
  { key: 'rugby', label: 'Rugby Union', group: 'Ball' },
  { key: 'handball', label: 'Handball', group: 'Ball' },
  { key: 'baseball', label: 'Baseball', group: 'Ball' },
  { key: 'table-tennis', label: 'Table Tennis', group: 'Racket' },
  { key: 'badminton', label: 'Badminton', group: 'Racket' },
  { key: 'boxing', label: 'Boxing', group: 'Combat & Precision' },
  { key: 'mma', label: 'MMA', group: 'Combat & Precision' },
  { key: 'darts', label: 'Darts', group: 'Combat & Precision' },
  { key: 'snooker', label: 'Snooker', group: 'Combat & Precision' },
  { key: 'esports', label: 'Esports', group: 'Esports' },
];

// Deterministic integer hash so catalog builds identically on client and server without Node crypto
function hashInt(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededFloat(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const FOOTBALL_LEAGUE_DEFS: { name: string; country: string; tier: number; knockout?: boolean; teamCount?: number }[] = [
  { name: 'Tanzania Virtual Ligi Kuu', country: 'Tanzania', tier: 1, teamCount: 16 },
  { name: 'England Virtual Premier', country: 'England', tier: 1, teamCount: 16 },
  { name: 'Spain Virtual La Liga', country: 'Spain', tier: 1, teamCount: 16 },
  { name: 'Germany Virtual Bundesliga', country: 'Germany', tier: 1, teamCount: 16 },
  { name: 'Italy Virtual Serie A', country: 'Italy', tier: 1, teamCount: 16 },
  { name: 'France Virtual Ligue 1', country: 'France', tier: 1, teamCount: 16 },
  { name: 'Champions Virtual Cup', country: 'Europe', tier: 1, knockout: true, teamCount: 16 },
  { name: 'CAF Virtual Champions', country: 'Africa', tier: 1, knockout: true, teamCount: 16 },
  { name: 'Kenya Virtual Premier', country: 'Kenya', tier: 1, teamCount: 14 },
  { name: 'Uganda Virtual Super League', country: 'Uganda', tier: 1, teamCount: 14 },
  { name: 'Nigeria Virtual NPFL', country: 'Nigeria', tier: 1, teamCount: 16 },
  { name: 'South Africa Virtual PSL', country: 'South Africa', tier: 1, teamCount: 14 },
  { name: 'Egypt Virtual Premier', country: 'Egypt', tier: 1, teamCount: 14 },
  { name: 'Morocco Virtual Botola Pro', country: 'Morocco', tier: 1, teamCount: 14 },
  { name: 'Ghana Virtual Premier', country: 'Ghana', tier: 1, teamCount: 14 },
  { name: 'Netherlands Virtual Eredivisie', country: 'Netherlands', tier: 1, teamCount: 14 },
  { name: 'Portugal Virtual Liga', country: 'Portugal', tier: 1, teamCount: 14 },
  { name: 'Turkey Virtual Super Lig', country: 'Turkey', tier: 1, teamCount: 14 },
  { name: 'Belgium Virtual Pro League', country: 'Belgium', tier: 1, teamCount: 12 },
  { name: 'Scotland Virtual Premiership', country: 'Scotland', tier: 1, teamCount: 12 },
  { name: 'Brazil Virtual Serie A', country: 'Brazil', tier: 1, teamCount: 16 },
  { name: 'Argentina Virtual Primera', country: 'Argentina', tier: 1, teamCount: 16 },
  { name: 'USA Virtual MLS', country: 'USA', tier: 1, teamCount: 14 },
  { name: 'Mexico Virtual Liga MX', country: 'Mexico', tier: 1, teamCount: 14 },
  { name: 'Colombia Virtual Primera A', country: 'Colombia', tier: 1, teamCount: 12 },
  { name: 'Saudi Virtual Pro League', country: 'Saudi Arabia', tier: 1, teamCount: 14 },
  { name: 'Japan Virtual J1 League', country: 'Japan', tier: 1, teamCount: 14 },
  { name: 'South Korea Virtual K-League', country: 'South Korea', tier: 1, teamCount: 12 },
  { name: 'Poland Virtual Ekstraklasa', country: 'Poland', tier: 1, teamCount: 14 },
  { name: 'Austria Virtual Bundesliga', country: 'Austria', tier: 1, teamCount: 12 },
  { name: 'Switzerland Virtual Super League', country: 'Switzerland', tier: 1, teamCount: 12 },
  { name: 'Denmark Virtual Superliga', country: 'Denmark', tier: 1, teamCount: 12 },
  { name: 'Norway Virtual Eliteserien', country: 'Norway', tier: 1, teamCount: 12 },
  { name: 'Sweden Virtual Allsvenskan', country: 'Sweden', tier: 1, teamCount: 12 },
  { name: 'Greece Virtual Super League', country: 'Greece', tier: 1, teamCount: 12 },
  { name: 'Croatia Virtual HNL', country: 'Croatia', tier: 1, teamCount: 10 },
  { name: 'Serbia Virtual SuperLiga', country: 'Serbia', tier: 1, teamCount: 12 },
  { name: 'Czechia Virtual First League', country: 'Czechia', tier: 1, teamCount: 12 },
  { name: 'Ukraine Virtual Premier', country: 'Ukraine', tier: 1, teamCount: 12 },
  { name: 'Romania Virtual Liga I', country: 'Romania', tier: 1, teamCount: 12 },
  { name: 'England Virtual Championship', country: 'England', tier: 2, teamCount: 16 },
  { name: 'Spain Virtual Segunda', country: 'Spain', tier: 2, teamCount: 14 },
  { name: 'Germany Virtual 2. Bundesliga', country: 'Germany', tier: 2, teamCount: 14 },
  { name: 'Italy Virtual Serie B', country: 'Italy', tier: 2, teamCount: 14 },
  { name: 'France Virtual Ligue 2', country: 'France', tier: 2, teamCount: 14 },
  { name: 'Tanzania Virtual First Division', country: 'Tanzania', tier: 2, teamCount: 12 },
  { name: 'Senegal Virtual Ligue 1', country: 'Senegal', tier: 1, teamCount: 12 },
  { name: 'Ivory Coast Virtual Ligue 1', country: 'Ivory Coast', tier: 1, teamCount: 12 },
  { name: 'Tunisia Virtual Ligue Pro', country: 'Tunisia', tier: 1, teamCount: 12 },
  { name: 'Australia Virtual A-League', country: 'Australia', tier: 1, teamCount: 12 },
  { name: 'Chile Virtual Primera', country: 'Chile', tier: 1, teamCount: 12 },
  { name: 'Uruguay Virtual Primera', country: 'Uruguay', tier: 1, teamCount: 12 },
  { name: 'Libertadores Virtual Cup', country: 'South America', tier: 1, knockout: true, teamCount: 16 },
  { name: 'Europa Virtual Trophy', country: 'Europe', tier: 2, knockout: true, teamCount: 16 },
];

const OTHER_LEAGUE_DEFS: {
  sport: SportKey;
  name: string;
  country: string;
  tier: number;
  teamCount: number;
  knockout?: boolean;
  config?: Record<string, number | string | boolean>;
}[] = [
  { sport: 'basketball', name: 'NBA Virtual Conference', country: 'USA', tier: 1, teamCount: 14, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'EuroLeague Virtual Basket', country: 'Europe', tier: 1, teamCount: 12, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'BAL Africa Virtual League', country: 'Africa', tier: 1, teamCount: 12, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'ACB Virtual Liga Endesa', country: 'Spain', tier: 1, teamCount: 12, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'BBL Germany Virtual', country: 'Germany', tier: 1, teamCount: 12, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'LBA Italy Virtual Basket', country: 'Italy', tier: 1, teamCount: 12, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'NBL Australia Virtual', country: 'Australia', tier: 1, teamCount: 10, config: { quarterMinutes: 10 } },
  { sport: 'basketball', name: 'CBA Virtual Pro League', country: 'China', tier: 1, teamCount: 12, config: { quarterMinutes: 10 } },
  { sport: 'tennis', name: 'ATP Virtual Masters 1000', country: 'International', tier: 1, teamCount: 16, knockout: true, config: { bestOf: 3 } },
  { sport: 'tennis', name: 'WTA Virtual Premier Tour', country: 'International', tier: 1, teamCount: 16, knockout: true, config: { bestOf: 3 } },
  { sport: 'tennis', name: 'Grand Slam Virtual Open', country: 'International', tier: 1, teamCount: 16, knockout: true, config: { bestOf: 5 } },
  { sport: 'tennis', name: 'ATP 500 Virtual Series', country: 'International', tier: 1, teamCount: 14, config: { bestOf: 3 } },
  { sport: 'tennis', name: 'WTA 500 Virtual Open', country: 'International', tier: 1, teamCount: 14, config: { bestOf: 3 } },
  { sport: 'tennis', name: 'Challenger Virtual Series', country: 'International', tier: 2, teamCount: 12, config: { bestOf: 3 } },
  { sport: 'cricket', name: 'T20 Virtual Premier Blast', country: 'International', tier: 1, teamCount: 10, config: { overs: 20 } },
  { sport: 'cricket', name: 'IPL Virtual Super T20', country: 'India', tier: 1, teamCount: 10, config: { overs: 20 } },
  { sport: 'cricket', name: 'Big Bash Virtual T20', country: 'Australia', tier: 1, teamCount: 8, config: { overs: 20 } },
  { sport: 'cricket', name: 'Caribbean Virtual T20', country: 'West Indies', tier: 1, teamCount: 8, config: { overs: 20 } },
  { sport: 'ice-hockey', name: 'NHL Virtual Ice Cup', country: 'North America', tier: 1, teamCount: 14 },
  { sport: 'ice-hockey', name: 'KHL Virtual Eurasia', country: 'Eurasia', tier: 1, teamCount: 12 },
  { sport: 'ice-hockey', name: 'SHL Sweden Virtual Ice', country: 'Sweden', tier: 1, teamCount: 12 },
  { sport: 'ice-hockey', name: 'Liiga Finland Virtual', country: 'Finland', tier: 1, teamCount: 10 },
  { sport: 'volleyball', name: 'CEV Virtual Volleyball', country: 'Europe', tier: 1, teamCount: 12 },
  { sport: 'volleyball', name: 'VNL Nations Virtual Cup', country: 'International', tier: 1, teamCount: 12 },
  { sport: 'volleyball', name: 'SuperLega Italy Virtual', country: 'Italy', tier: 1, teamCount: 10 },
  { sport: 'american-football', name: 'NFL Virtual Gridiron', country: 'USA', tier: 1, teamCount: 14 },
  { sport: 'american-football', name: 'NCAA Virtual Bowl', country: 'USA', tier: 1, teamCount: 12 },
  { sport: 'rugby', name: 'Six Nations Virtual Rugby', country: 'Europe', tier: 1, teamCount: 10 },
  { sport: 'rugby', name: 'Super Rugby Virtual Pacific', country: 'Pacific', tier: 1, teamCount: 12 },
  { sport: 'handball', name: 'EHF Virtual Handball', country: 'Europe', tier: 1, teamCount: 12 },
  { sport: 'handball', name: 'Bundesliga Virtual Handball', country: 'Germany', tier: 1, teamCount: 12 },
  { sport: 'baseball', name: 'MLB Virtual Diamond', country: 'USA', tier: 1, teamCount: 14 },
  { sport: 'baseball', name: 'NPB Japan Virtual Diamond', country: 'Japan', tier: 1, teamCount: 12 },
  { sport: 'table-tennis', name: 'WTT Virtual Ping Pong', country: 'International', tier: 1, teamCount: 14 },
  { sport: 'table-tennis', name: 'TT Elite Virtual Cup', country: 'Europe', tier: 1, teamCount: 12 },
  { sport: 'badminton', name: 'BWF Virtual Shuttle', country: 'Asia', tier: 1, teamCount: 12 },
  { sport: 'boxing', name: 'WBC Virtual Heavyweight', country: 'International', tier: 1, teamCount: 12, config: { rounds: 10 } },
  { sport: 'mma', name: 'UFC Virtual Octagon', country: 'International', tier: 1, teamCount: 14, config: { rounds: 3 } },
  { sport: 'darts', name: 'PDC Virtual Premier Darts', country: 'UK', tier: 1, teamCount: 12 },
  { sport: 'snooker', name: 'Crucible Virtual Snooker', country: 'UK', tier: 1, teamCount: 12 },
  { sport: 'esports', name: 'ESL Virtual CS Pro', country: 'International', tier: 1, teamCount: 12 },
  { sport: 'esports', name: 'VCT Virtual Arena', country: 'International', tier: 1, teamCount: 12 },
  { sport: 'esports', name: 'Dota 2 Virtual Major', country: 'International', tier: 1, teamCount: 12 },
];

const CURATED_CLUBS_BY_COUNTRY: Record<string, string[]> = {
  Tanzania: [
    'Young Simba Dar', 'Azam Coastal', 'Dodoma Jiji Stars', 'Mbeya City FC',
    'Kagera Sugar Utd', 'Singida Fountain', 'Mwanza Pamba FC', 'Tabora United',
    'Arusha Mountaineers', 'Zanzibar Ocean', 'Morogoro Rangers', 'Iringa Highlanders',
    'Tanga Coastal Union', 'Mtwara Port FC', 'Kilimanjaro Peaks', 'Shinyanga Miners',
  ],
  England: [
    'North London Gunners', 'Manchester Sky Blues', 'Merseyside Reds', 'West London Blues',
    'Manchester Devils', 'Tottenham Spurs', 'Tyneside Magpies', 'Aston Lions',
    'Brighton Seagulls', 'West Ham Irons', 'Crystal Eagles', 'Fulham Cottagers',
    'Wolves Wanderers', 'Brentford Bees', 'Nottingham Foresters', 'Everton Toffees',
  ],
  Spain: [
    'Madrid Blancos', 'Catalonia Blaugrana', 'Atletico Madrid', 'Sevilla Nervion',
    'Bilbao Lions', 'San Sebastian Royal', 'Villarreal Yellows', 'Valencia Bats',
    'Real Betis Seville', 'Girona Reds', 'Celta Vigo Sky', 'Osasuna Pamplona',
    'Mallorca Islanders', 'Getafe Blues', 'Alaves Vitoria', 'Rayo Vallecano',
  ],
  Germany: [
    'Munich Bavarians', 'Dortmund Borussen', 'Leipzig Red Bulls', 'Leverkusen Werkself',
    'Stuttgart Swabians', 'Frankfurt Eagles', 'Freiburg Breisgau', 'Wolfsburg Wolves',
    'Monchengladbach Foals', 'Union Berlin Iron', 'Bremen River', 'Hoffenheim Kraichgau',
    'Mainz Carnival', 'Augsburg Fugger', 'Bochum Ruhr', 'Heidenheim Castle',
  ],
  Italy: [
    'Milano Nerazzurri', 'Milano Rossoneri', 'Turin Bianconeri', 'Naples Azzurri',
    'Roma Giallorossi', 'Roma Biancocelesti', 'Bergamo Dea', 'Florence Viola',
    'Bologna Rossoblu', 'Turin Granata', 'Genoa Grifone', 'Udine Friuli',
    'Monza Brianza', 'Parma Crusaders', 'Lecce Salento', 'Verona Mastini',
  ],
  France: [
    'Paris Saint-Ville', 'Marseille Olympique', 'Monaco Principality', 'Lyon Gones',
    'Lille Dogues', 'Nice Aiglons', 'Lens Sang-et-Or', 'Rennes Rouge',
    'Strasbourg Alsace', 'Nantes Canaris', 'Toulouse Violets', 'Reims Champagne',
    'Brest Pirates', 'Montpellier Paillade', 'Auxerre Burgundy', 'Angers Sco',
  ],
};

const FORMATIONS = ['4-3-3', '4-2-3-1', '3-5-2', '4-4-2', '3-4-3'];

function makePlayers(pid: number, sport: SportKey, baseRating: number, rand: () => number): SimPlayer[] {
  const players: SimPlayer[] = [];
  if (sport === 'football' || sport === 'rugby' || sport === 'handball' || sport === 'ice-hockey' || sport === 'american-football') {
    const posPool =
      sport === 'football'
        ? ['GK', 'GK', 'DF', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW', 'FW']
        : sport === 'rugby'
          ? ['Prop', 'Hooker', 'Lock', 'Flanker', 'Fly-half', 'Center', 'Wing', 'Fullback', 'Fly-half', 'Wing', 'Lock', 'Center']
          : ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];
    posPool.forEach((pos, idx) => {
      players.push({
        id: pid * 100 + idx + 1,
        pos,
        rating: Math.min(95, Math.max(58, Math.round(baseRating + (rand() - 0.5) * 14))),
      });
    });
  } else if (sport === 'basketball') {
    ['PG', 'SG', 'SF', 'PF', 'C', 'PG', 'SG', 'SF', 'PF', 'C'].forEach((pos, idx) => {
      players.push({
        id: pid * 100 + idx + 1,
        pos,
        rating: Math.min(95, Math.max(60, Math.round(baseRating + (rand() - 0.5) * 14))),
      });
    });
  } else if (sport === 'cricket') {
    ['Batter', 'Batter', 'Batter', 'Wicketkeeper', 'All-rounder', 'All-rounder', 'Bowler', 'Bowler', 'Bowler', 'Bowler', 'Batter'].forEach((pos, idx) => {
      players.push({
        id: pid * 100 + idx + 1,
        pos,
        rating: Math.min(95, Math.max(60, Math.round(baseRating + (rand() - 0.5) * 14))),
      });
    });
  } else {
    players.push({ id: pid * 100 + 1, pos: 'Main', rating: baseRating });
  }
  return players;
}

function buildParticipantName(
  sport: SportKey,
  country: string,
  idx: number,
  rand: () => number,
): { name: string; shortName: string } {
  const isIndividual = ['tennis', 'boxing', 'mma', 'darts', 'snooker', 'table-tennis', 'badminton'].includes(sport);
  if (isIndividual) {
    const first = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
    const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
    return {
      name: `${first} ${last}`,
      shortName: `${first[0]}.${last.slice(0, 4).toUpperCase()}`,
    };
  }
  if (sport === 'esports') {
    const tag = ESPORT_TAGS[idx % ESPORT_TAGS.length];
    const city = CITY_PREFIXES[Math.floor(rand() * CITY_PREFIXES.length)];
    const name = `${tag} ${city}`;
    return { name, shortName: tag.slice(0, 4).toUpperCase() };
  }

  const curated = CURATED_CLUBS_BY_COUNTRY[country];
  if (curated && curated[idx]) {
    const name = curated[idx];
    const parts = name.split(' ');
    const shortName = parts.length >= 2 ? (parts[0].slice(0, 2) + parts[1].slice(0, 2)).toUpperCase() : name.slice(0, 3).toUpperCase();
    return { name, shortName };
  }

  const c1 = CITY_PREFIXES[Math.floor(rand() * CITY_PREFIXES.length)];
  const c2 = CITY_SUFFIXES[Math.floor(rand() * CITY_SUFFIXES.length)];
  const style = idx % 3;
  let name = '';
  if (style === 0) {
    const suf = TEAM_SUFFIXES[Math.floor(rand() * TEAM_SUFFIXES.length)];
    name = `${c1}${c2} ${suf}`;
  } else if (style === 1) {
    const pre = TEAM_PREFIXES[Math.floor(rand() * TEAM_PREFIXES.length)];
    name = `${pre} ${c1}${c2}`;
  } else {
    const nick = CLUB_NICKNAMES[Math.floor(rand() * CLUB_NICKNAMES.length)];
    name = `${c1} ${nick}`;
  }
  return {
    name,
    shortName: name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(),
  };
}

let cachedCatalog: SeedLeague[] | null = null;

export function getCatalog(): SeedLeague[] {
  if (cachedCatalog) return cachedCatalog;
  const leagues: SeedLeague[] = [];
  let nextPid = 1000;

  const addLeague = (
    id: string,
    sport: SportKey,
    name: string,
    country: string,
    tier: number,
    teamCount: number,
    knockout: boolean,
    secondsPerMinute: number,
    config: Record<string, number | string | boolean>,
  ) => {
    const rand = seededFloat(hashInt(id));
    const usedNames = new Set<string>();
    const teams: SeedParticipant[] = [];

    for (let i = 0; i < teamCount; i++) {
      const pid = ++nextPid;
      let candidate = buildParticipantName(sport, country, i, rand);
      let guard = 0;
      while (usedNames.has(candidate.name) && guard < 10) {
        candidate = buildParticipantName(sport, country, i + 100 + guard, rand);
        guard++;
      }
      usedNames.add(candidate.name);

      const baseRating = Math.round(
        (tier === 1 ? 74 : 67) + (rand() - 0.35) * 18,
      );
      const rating = Math.min(92, Math.max(60, baseRating));
      const attack = Math.min(94, Math.max(58, Math.round(rating + (rand() - 0.5) * 10)));
      const midfield = Math.min(94, Math.max(58, Math.round(rating + (rand() - 0.5) * 10)));
      const defence = Math.min(94, Math.max(58, Math.round(rating + (rand() - 0.5) * 10)));
      const pal = PALETTE[Math.floor(rand() * PALETTE.length)];
      const shape = CREST_SHAPES[Math.floor(rand() * CREST_SHAPES.length)];
      const pattern = CREST_PATTERNS[Math.floor(rand() * CREST_PATTERNS.length)];
      const formation = sport === 'football' ? FORMATIONS[Math.floor(rand() * FORMATIONS.length)] : null;
      const teamCountry = FOOTBALL_COUNTRIES[Math.floor(rand() * FOOTBALL_COUNTRIES.length)]?.name ?? country;

      teams.push({
        id: pid,
        leagueId: id,
        sport,
        name: candidate.name,
        shortName: candidate.shortName,
        country: country === 'International' || country === 'Europe' || country === 'Africa' ? teamCountry : country,
        colors: { primary: pal[0], secondary: pal[1] },
        crest: { shape, pattern, initials: candidate.shortName.slice(0, 3) },
        rating,
        attack,
        midfield,
        defence,
        formation,
        attributes: {
          striking: rating,
          power: Math.min(94, rating + 2),
          chin: Math.min(94, rating - 1),
          grappling: midfield,
          serve: attack,
          aim: attack,
          clutch: midfield,
          pot: attack,
          safety: defence,
        },
        players: makePlayers(pid, sport, rating, rand),
      });
    }

    leagues.push({
      id,
      sport,
      name,
      shortName: name.split(' ').slice(0, 2).join(' '),
      country,
      tier,
      knockout,
      teamCount,
      secondsPerMinute,
      config,
      teams,
    });
  };

  // 54 Football Leagues (Real 90-minute + 15m HT + stoppage world clock: 60s per game minute)
  FOOTBALL_LEAGUE_DEFS.forEach((def, idx) => {
    const slug = `fb_${String(idx + 1).padStart(2, '0')}_${def.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    addLeague(slug, 'football', def.name, def.country, def.tier, def.teamCount ?? 14, Boolean(def.knockout), 60, {});
  });

  // 25 Multi-Sport Leagues (Real world-clock durations per sport)
  OTHER_LEAGUE_DEFS.forEach((def, idx) => {
    const slug = `${def.sport.replace(/[^a-z0-9]/g, '')}_${String(idx + 1).padStart(2, '0')}_${def.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    const spmBySport: Partial<Record<SportKey, number>> = {
      basketball: 60,
      tennis: 45,
      cricket: 60,
      'ice-hockey': 60,
      volleyball: 55,
      'american-football': 60,
      rugby: 60,
      handball: 60,
      baseball: 60,
      'table-tennis': 50,
      badminton: 50,
      boxing: 60,
      mma: 60,
      darts: 55,
      snooker: 55,
      esports: 50,
    };
    addLeague(slug, def.sport, def.name, def.country, def.tier, def.teamCount, Boolean(def.knockout), spmBySport[def.sport] ?? 60, def.config ?? {});
  });

  cachedCatalog = leagues;
  return leagues;
}

export function getLeagueById(id: string): SeedLeague | undefined {
  return getCatalog().find((l) => l.id === id);
}

export function toSimSide(p: SeedParticipant): SimSide {
  return {
    id: p.id,
    rating: p.rating,
    attack: p.attack,
    midfield: p.midfield,
    defence: p.defence,
    formation: p.formation,
    attributes: p.attributes,
    players: p.players,
  };
}

/**
 * Generates deterministic double round-robin pairings for a league round.
 */
export function getRoundPairings(teams: SeedParticipant[], roundNumber: number): [SeedParticipant, SeedParticipant][] {
  const n = teams.length;
  if (n < 2) return [];
  const list = [...teams];
  if (list.length % 2 === 1) list.push(list[0]); // safety
  const totalSingleRounds = list.length - 1;
  const effectiveRound = ((roundNumber - 1) % (totalSingleRounds * 2));
  const secondHalf = effectiveRound >= totalSingleRounds;
  const r = effectiveRound % totalSingleRounds;

  const fixed = list[0];
  const rotating = list.slice(1);
  const rotated = [...rotating.slice(r), ...rotating.slice(0, r)];
  const ordered = [fixed, ...rotated];

  const pairings: [SeedParticipant, SeedParticipant][] = [];
  for (let i = 0; i < ordered.length / 2; i++) {
    const t1 = ordered[i];
    const t2 = ordered[ordered.length - 1 - i];
    if (t1.id !== t2.id) {
      pairings.push(secondHalf ? [t2, t1] : [t1, t2]);
    }
  }
  return pairings;
}
