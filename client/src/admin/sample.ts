import type { Link, Visit } from '@shared/rules';
import { HOUR } from '@shared/rules';
import { DAY } from './tally';

/** Made-up visitors for the admin's own links, to see the pages at work before real people come. Never stored, never counted. */
type Town = [city: string, region: string, country: string, lat: number, lon: number, zone: string, networks: string[], weight: number];
const TOWNS: Town[] = [
  ['Bengaluru', 'Karnataka', 'India', 12.97, 77.59, 'Asia/Kolkata', ['ACT Fibernet', 'Reliance Jio', 'Bharti Airtel'], 16],
  ['Pune', 'Maharashtra', 'India', 18.52, 73.86, 'Asia/Kolkata', ['Reliance Jio', 'Tata Play Fiber'], 9],
  ['Hyderabad', 'Telangana', 'India', 17.38, 78.49, 'Asia/Kolkata', ['ACT Fibernet', 'Bharti Airtel'], 8],
  ['Gurugram', 'Haryana', 'India', 28.46, 77.03, 'Asia/Kolkata', ['Bharti Airtel', 'Excitel'], 8],
  ['Mumbai', 'Maharashtra', 'India', 19.08, 72.88, 'Asia/Kolkata', ['Reliance Jio', 'Hathway'], 6],
  ['Kanpur', 'Uttar Pradesh', 'India', 26.45, 80.33, 'Asia/Kolkata', ['Reliance Jio', 'BSNL'], 5],
  ['London', 'England', 'United Kingdom', 51.51, -0.13, 'Europe/London', ['BT', 'Sky Broadband'], 7],
  ['Berlin', 'Berlin', 'Germany', 52.52, 13.4, 'Europe/Berlin', ['Deutsche Telekom', 'Vodafone'], 5],
  ['Amsterdam', 'North Holland', 'Netherlands', 52.37, 4.9, 'Europe/Amsterdam', ['KPN', 'Ziggo'], 3],
  ['San Francisco', 'California', 'United States', 37.77, -122.42, 'America/Los_Angeles', ['Comcast', 'Sonic'], 8],
  ['New York', 'New York', 'United States', 40.71, -74.01, 'America/New_York', ['Verizon', 'Spectrum'], 6],
  ['Austin', 'Texas', 'United States', 30.27, -97.74, 'America/Chicago', ['AT&T'], 3],
  ['Toronto', 'Ontario', 'Canada', 43.65, -79.38, 'America/Toronto', ['Rogers', 'Bell Canada'], 3],
  ['Singapore', '', 'Singapore', 1.35, 103.82, 'Asia/Singapore', ['Singtel', 'StarHub'], 4],
  ['Sydney', 'New South Wales', 'Australia', -33.87, 151.21, 'Australia/Sydney', ['Telstra'], 2],
  ['São Paulo', 'São Paulo', 'Brazil', -23.55, -46.63, 'America/Sao_Paulo', ['Vivo', 'Claro'], 2],
  ['Nairobi', 'Nairobi', 'Kenya', -1.29, 36.82, 'Africa/Nairobi', ['Safaricom'], 1],
];
const MACHINES: [device: string, browser: string, system: string, screen: string, weight: number][] = [
  ['Computer', 'Chrome', 'Windows', '1920x1080', 30],
  ['Computer', 'Chrome', 'macOS', '1512x982', 18],
  ['Phone', 'Chrome', 'Android', '412x915', 20],
  ['Phone', 'Safari', 'iOS', '393x852', 12],
  ['Phone', 'LinkedIn app', 'Android', '412x915', 8],
  ['Computer', 'Safari', 'macOS', '1728x1117', 6],
  ['Computer', 'Edge', 'Windows', '1536x864', 5],
  ['Computer', 'Firefox', 'Linux', '1920x1080', 3],
];
const DOORS: [place: string, from: string | null, weight: number][] = [
  ['Resume', null, 34],
  ['LinkedIn', 'linkedin.com', 26],
  ['GitHub', 'github.com', 14],
  ['Applications', null, 12],
  ['X', 't.co', 7],
];
const OPENED: Record<string, number> = { site: 30, aerolink: 22, tripintel: 13, collabboard: 10, resume: 12, skycast: 6, github: 6, 'aerolink-code': 5, syncnote: 3, 'tripintel-code': 2 };

/** The same numbers every time, so the page doesn't change when it is opened again. */
function dice(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const pick = <T>(from: T[], weight: (one: T) => number = () => 1) => {
    let left = next() * from.reduce((sum, one) => sum + weight(one), 0);
    return from.find((one) => (left -= weight(one)) < 0) ?? from[0];
  };
  return { next, pick };
}

export function sampleVisits(links: Link[], now: number): Visit[] {
  const { next, pick } = dice(7);
  const visits: Visit[] = [];
  const word = (link: Link) => link.slug.slice(link.slug.indexOf('-') + 1);
  const linkIn = (place: string) => {
    const there = links.filter((l) => l.place === place);
    return there.length ? pick(there, (l) => OPENED[word(l)] ?? 0.4) : undefined;
  };

  for (let i = 0; i < 190; i++) {
    const [city, region, country, lat, lon, zone, networks] = i < 2 ? TOWNS[i * 6] : pick(TOWNS, (t) => t[7]);
    const [device, browser, system, screen] = pick(MACHINES, (m) => m[4]);
    const [door, from] = pick(DOORS, (d) => d[2]);
    const robot = i % 9 === 8 ? 1 : 0;
    const base = {
      person: `sample-${i}`, robot, country, region: region || null, city, network: pick(networks), lat, lon, zone, screen,
      // Addresses that are set aside for examples.
      ip: `203.0.113.${(i % 250) + 1}`,
      language: country === 'India' ? 'en-IN' : country === 'Germany' ? 'de-DE' : country === 'Brazil' ? 'pt-BR' : country === 'United Kingdom' ? 'en-GB' : 'en-US',
      ...(robot ? { device: 'Computer', browser: 'Unknown', system: 'Unknown', network: pick(['LinkedIn Corporation', 'Twitter Inc.', 'Google LLC']) } : { device, browser, system }),
    } as const;
    // Two people are here right now. The rest came over four months, more of them lately.
    let at = i < 2 ? now - (i + 1) * 70_000 : now - (0.02 + next() ** 1.7) * 125 * DAY;
    const sittings = i < 2 || robot ? 1 : pick([1, 2, 3], (n) => [0, 74, 20, 6][n]);
    for (let sitting = 0; sitting < sittings && at < now; sitting++) {
      // People mostly come between ten in the morning and seven in the evening, their time.
      if (i >= 2) at += (10 + next() * 9 - Number(new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', timeZone: zone }))) * HOUR;
      let link = linkIn(door);
      const steps = i < 2 || robot ? 1 : pick([1, 2, 3, 4], (n) => [0, 58, 24, 12, 6][n]);
      for (let step = 0; link && step < steps && at < now; step++) {
        const own = !robot && link.url.includes('.workers.dev');
        const bored = next() < 0.3;
        const stayed = own ? Math.round(bored ? 2000 + next() * 9000 : 15_000 + next() ** 2 * 420_000) : null;
        visits.push({
          id: `sample-${i}-${sitting}-${step}`, link: link.id, at: Math.round(at), ...base,
          came_from: step ? 'shrivansh.shrivansh.workers.dev' : from,
          stayed: i < 2 ? now - at : stayed,
          acts: own ? (bored ? 0 : Math.round(stayed! / 9000) + 1) : null,
          depth: own && next() < 0.5 ? Math.round(30 + next() * 70) : null,
          pages: own ? ['/'] : null,
          until: i < 2 ? now + 10 * 60_000 : own ? Math.round(at + stayed!) : null,
        });
        at += (stayed ?? 20_000) + 8000;
        // From the site they go on to one of the projects.
        link = linkIn('Portfolio');
      }
      at += (0.3 + next() * 9) * DAY;
    }
  }
  return visits.sort((a, b) => b.at - a.at);
}
