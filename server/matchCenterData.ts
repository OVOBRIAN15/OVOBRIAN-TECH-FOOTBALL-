export interface OfficialHighlightLink {
  label: string;
  channelName: string;
  url: string;
  kind: 'match' | 'league';
}

export interface LegalBroadcasterInfo {
  name: string;
  region: string;
  type: 'TV' | 'Streaming' | 'Free-to-Air';
  url: string;
}

const OFFICIAL_LEAGUE_YOUTUBE: Record<string, { channelName: string; handleUrl: string }> = {
  'eng.1': { channelName: 'Premier League Official', handleUrl: 'https://www.youtube.com/@premierleague' },
  'esp.1': { channelName: 'LALIGA EA SPORTS Official', handleUrl: 'https://www.youtube.com/@LaLiga' },
  'ita.1': { channelName: 'Serie A Official', handleUrl: 'https://www.youtube.com/@seriea' },
  'ger.1': { channelName: 'Bundesliga Official', handleUrl: 'https://www.youtube.com/@bundesliga' },
  'fra.1': { channelName: 'Ligue 1 McDonald\'s Official', handleUrl: 'https://www.youtube.com/@Ligue1' },
  'uefa.champions': { channelName: 'UEFA Official', handleUrl: 'https://www.youtube.com/@UEFA' },
  'uefa.europa': { channelName: 'UEFA Official', handleUrl: 'https://www.youtube.com/@UEFA' },
  'uefa.europa.conf': { channelName: 'UEFA Official', handleUrl: 'https://www.youtube.com/@UEFA' },
  'eng.fa': { channelName: 'Emirates FA Cup Official', handleUrl: 'https://www.youtube.com/@thefacup' },
  'eng.league_cup': { channelName: 'EFL Official', handleUrl: 'https://www.youtube.com/@EFL' },
  'eng.2': { channelName: 'EFL Official', handleUrl: 'https://www.youtube.com/@EFL' },
  'sco.1': { channelName: 'SPFL Official', handleUrl: 'https://www.youtube.com/@spfl' },
  'ned.1': { channelName: 'Eredivisie Official', handleUrl: 'https://www.youtube.com/@eredivisie' },
  'por.1': { channelName: 'Liga Portugal Official', handleUrl: 'https://www.youtube.com/@LigaPortugal' },
  'tur.1': { channelName: 'beIN SPORTS Türkiye', handleUrl: 'https://www.youtube.com/@beINSPORTSTurkiye' },
  'usa.1': { channelName: 'Major League Soccer', handleUrl: 'https://www.youtube.com/@mls' },
  'ksa.1': { channelName: 'Saudi Pro League Official', handleUrl: 'https://www.youtube.com/@SaudiProLeague' },
  'caf.champions': { channelName: 'CAF TV Official', handleUrl: 'https://www.youtube.com/@CAF_TV' },
  'caf.confed': { channelName: 'CAF TV Official', handleUrl: 'https://www.youtube.com/@CAF_TV' },
  'caf.nations': { channelName: 'CAF TV Official', handleUrl: 'https://www.youtube.com/@CAF_TV' },
  'conmebol.libertadores': { channelName: 'CONMEBOL Libertadores', handleUrl: 'https://www.youtube.com/@Libertadores' },
  'conmebol.sudamericana': { channelName: 'CONMEBOL Sudamericana', handleUrl: 'https://www.youtube.com/@Sudamericana' },
  'jpn.1': { channelName: 'J.LEAGUE International', handleUrl: 'https://www.youtube.com/@JLEAGUEInternational' },
  'aus.1': { channelName: 'A-Leagues Official', handleUrl: 'https://www.youtube.com/@aleagues' },
  'bra.1': { channelName: 'Brasileirão Official', handleUrl: 'https://www.youtube.com/@Brasileirao' },
  'arg.1': { channelName: 'Liga Profesional AFA', handleUrl: 'https://www.youtube.com/@LigaProfesional' },
  'mex.1': { channelName: 'LIGA BBVA MX', handleUrl: 'https://www.youtube.com/@LigaBBVAMX' },
  'rsa.1': { channelName: 'SuperSport Official', handleUrl: 'https://www.youtube.com/@SuperSport' },
  'upl.ug': { channelName: 'FUFA TV Official', handleUrl: 'https://www.youtube.com/@FUFATV' },
};

export function buildOfficialHighlightLinks(
  leagueCode: string,
  leagueName: string,
  homeName: string,
  awayName: string,
): OfficialHighlightLink[] {
  const links: OfficialHighlightLink[] = [];
  const leagueMeta = OFFICIAL_LEAGUE_YOUTUBE[leagueCode];

  if (homeName && awayName) {
    const query = encodeURIComponent(`${homeName} vs ${awayName} official highlights`);
    links.push({
      label: `Search "${homeName} vs ${awayName}" highlights`,
      channelName: 'YouTube (Official Channels)',
      url: `https://www.youtube.com/results?search_query=${query}`,
      kind: 'match',
    });
  }

  if (leagueMeta) {
    links.push({
      label: `${leagueName} Highlights Channel`,
      channelName: leagueMeta.channelName,
      url: leagueMeta.handleUrl,
      kind: 'league',
    });
  } else {
    const lQuery = encodeURIComponent(`${leagueName} official highlights`);
    links.push({
      label: `${leagueName} Official Highlights`,
      channelName: 'YouTube',
      url: `https://www.youtube.com/results?search_query=${lQuery}`,
      kind: 'league',
    });
  }

  links.push({
    label: 'CBS Sports Golazo (UCL / Serie A)',
    channelName: 'CBS Sports Golazo',
    url: 'https://www.youtube.com/@CBSSportsGolazo',
    kind: 'league',
  });

  links.push({
    label: 'Sky Sports Football Highlights',
    channelName: 'Sky Sports Football',
    url: 'https://www.youtube.com/@SkySportsFootball',
    kind: 'league',
  });

  return links;
}

export function getLegalBroadcastersForLeague(leagueCode: string): LegalBroadcasterInfo[] {
  const list: LegalBroadcasterInfo[] = [];

  if (
    leagueCode === 'eng.1' ||
    leagueCode === 'esp.1' ||
    leagueCode === 'ita.1' ||
    leagueCode === 'uefa.champions' ||
    leagueCode === 'uefa.europa' ||
    leagueCode === 'uefa.europa.conf' ||
    leagueCode === 'eng.fa' ||
    leagueCode === 'rsa.1'
  ) {
    list.push({
      name: 'SuperSport (DStv)',
      region: 'Uganda & Africa',
      type: 'TV',
      url: 'https://supersport.com',
    });
  }

  if (leagueCode === 'eng.1') {
    list.push({
      name: 'Showmax Premier League',
      region: 'Uganda & Africa',
      type: 'Streaming',
      url: 'https://www.showmax.com',
    });
    list.push({
      name: 'Peacock / NBC Sports',
      region: 'International (US)',
      type: 'Streaming',
      url: 'https://www.peacocktv.com/sports/premier-league',
    });
    list.push({
      name: 'Sky Sports / TNT Sports',
      region: 'UK',
      type: 'TV',
      url: 'https://www.skysports.com/football',
    });
  }

  if (
    leagueCode === 'ger.1' ||
    leagueCode === 'ger.2' ||
    leagueCode === 'esp.1' ||
    leagueCode === 'fra.1' ||
    leagueCode === 'caf.champions' ||
    leagueCode === 'caf.confed' ||
    leagueCode === 'caf.nations'
  ) {
    list.push({
      name: 'StarTimes ON / World Football',
      region: 'Uganda & Africa',
      type: 'Streaming',
      url: 'https://www.startimestv.com',
    });
  }

  if (
    leagueCode === 'esp.1' ||
    leagueCode === 'ger.1' ||
    leagueCode === 'eng.fa' ||
    leagueCode === 'eng.league_cup' ||
    leagueCode === 'esp.copa_del_rey' ||
    leagueCode === 'ger.dfb_pokal' ||
    leagueCode === 'ned.1'
  ) {
    list.push({
      name: 'ESPN+',
      region: 'International (US)',
      type: 'Streaming',
      url: 'https://plus.espn.com',
    });
  }

  if (
    leagueCode === 'ita.1' ||
    leagueCode === 'uefa.champions' ||
    leagueCode === 'uefa.europa' ||
    leagueCode === 'uefa.europa.conf'
  ) {
    list.push({
      name: 'Paramount+ / CBS Sports',
      region: 'International (US)',
      type: 'Streaming',
      url: 'https://www.paramountplus.com/shows/sports/',
    });
  }

  if (leagueCode === 'upl.ug') {
    list.push({
      name: 'Sanyuka TV / FUFA TV',
      region: 'Uganda',
      type: 'Free-to-Air',
      url: 'https://www.youtube.com/@FUFATV',
    });
  }

  if (leagueCode === 'usa.1') {
    list.push({
      name: 'MLS Season Pass (Apple TV)',
      region: 'Global',
      type: 'Streaming',
      url: 'https://tv.apple.com/sporting-event',
    });
  }

  list.push({
    name: 'FIFA+ (Free Live Football & Archive)',
    region: 'Global',
    type: 'Free-to-Air',
    url: 'https://www.plus.fifa.com',
  });

  list.push({
    name: 'DAZN Football',
    region: 'Global (varies by country)',
    type: 'Streaming',
    url: 'https://www.dazn.com',
  });

  return list;
}
