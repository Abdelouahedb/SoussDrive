// Télécharge les photos des lieux de démonstration depuis Wikimedia Commons, lit l'auteur et la
// licence dans les métadonnées de Commons pour le crédit, puis publie chaque lieu qui reçoit ainsi
// ses premières photos. Un lieu qui a déjà des photos n'est pas touché : masqué dans l'admin, il le reste.
// Usage : pnpm --filter api spots:photos (après pnpm --filter api db:seed)
// Les photos passent par le même traitement que l'envoi admin ; elles ne sont jamais commitées.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_SPOTS, demoNameVariants } from '../src/spots/demo-spots.js';
import { processSpotPhoto, removeSpotPhotoFiles } from '../src/spots/spot-photos.js';

const API = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'SoussDrive-demo/1.0';
/** Commons répond 429 au-delà d'environ une requête par seconde. */
const MIN_INTERVAL_MS = 1100;
const NETWORK_ERROR = 'Impossible de joindre Wikimedia Commons : les lieux encore sans photo restent masqués. Relancez pnpm --filter api spots:photos plus tard.';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

class NetworkError extends Error {}

let lastRequest = 0;
async function get(url: string): Promise<Response> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastRequest + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    let res: Response;
    try {
      res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    } catch {
      throw new NetworkError();
    }
    if (res.status !== 429) return res;
    lastRequest = Date.now() + 4000 * (attempt + 1); // Trop de requêtes : on ralentit.
  }
  throw new Error(`Commons répond « trop de requêtes » (429) : ${url}`);
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#039;': "'", '&nbsp;': ' ' };
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#0?39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, ' ')
    .trim();

/** Auteur lisible : le nom marqué comme auteur sur Commons s'il existe, sinon le champ sans balises. */
function artistName(html: string): string {
  const attr = /<span[^>]*licensetpl_attr[^>]*>([\s\S]*?)<\/span>/.exec(html);
  const name = plain(attr?.[1] ?? html);
  return name.length > 120 ? `${name.slice(0, 119)}…` : name;
}

interface CommonsImage {
  url: string;
  credit: string;
}

async function lookup(title: string): Promise<CommonsImage | null> {
  const params = new URLSearchParams({ action: 'query', titles: title, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1600', format: 'json' });
  const res = await get(`${API}?${params}`);
  if (!res.ok) throw new Error(`Commons : HTTP ${res.status} pour ${title}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, { imageinfo?: { thumburl?: string; url: string; extmetadata?: Record<string, { value?: string }> }[] }> } };
  const info = Object.values(data.query?.pages ?? {})[0]?.imageinfo?.[0];
  if (!info) return null;
  const artist = artistName(info.extmetadata?.Artist?.value ?? '');
  const licence = plain(info.extmetadata?.LicenseShortName?.value ?? '');
  if (!artist || !licence) return null;
  return { url: info.thumburl ?? info.url, credit: `Photo : ${artist}, ${licence}, Wikimedia Commons` };
}

async function main() {
  let network = true;
  const published: string[] = [];
  for (const demo of DEMO_SPOTS) {
    const spot = await prisma.spot.findFirst({ where: { name: { in: demoNameVariants(demo.name) } }, include: { _count: { select: { photos: true } } } });
    if (!spot) {
      console.log(`Lieu absent de la base (pas encore créé par pnpm --filter api db:seed, ou supprimé dans l'admin) : ${demo.name}`);
      continue;
    }
    // Déjà illustré : publié ou masqué, c'est le choix de l'admin, on n'y touche pas.
    if (spot._count.photos > 0) continue;

    let added = 0;
    for (const title of demo.commons) {
      let file: string | null = null;
      try {
        const image = await lookup(title);
        if (!image) {
          console.log(`${demo.name} : fichier ou métadonnées introuvables sur Commons (${title})`);
          continue;
        }
        const res = await get(image.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        file = await processSpotPhoto(Buffer.from(await res.arrayBuffer()));
        const position = (await prisma.spotPhoto.count({ where: { spotId: spot.id } })) + 1;
        await prisma.spotPhoto.create({ data: { spotId: spot.id, file, position, credit: image.credit } });
        file = null;
        added++;
        console.log(`${demo.name} : photo ajoutée (${image.credit})`);
      } catch (err) {
        if (file) await removeSpotPhotoFiles(file);
        if (err instanceof NetworkError) {
          console.error(NETWORK_ERROR);
          network = false;
          break;
        }
        console.log(`${demo.name} : ${title} ignoré (${err instanceof Error ? err.message : err})`);
      }
    }
    // Publié dès ses premières photos, même si la connexion a lâché ensuite.
    if (added > 0) {
      await prisma.spot.update({ where: { id: spot.id }, data: { published: true } });
      published.push(spot.name);
    }
    if (!network) break;
  }
  if (!network) process.exitCode = 1;

  const names = DEMO_SPOTS.flatMap((s) => demoNameVariants(s.name));
  const hidden = await prisma.spot.findMany({ where: { name: { in: names }, published: false, photos: { some: {} } }, select: { name: true }, orderBy: { rank: 'asc' } });
  const without = await prisma.spot.findMany({ where: { name: { in: names }, photos: { none: {} } }, select: { name: true }, orderBy: { rank: 'asc' } });
  console.log(published.length > 0 ? `Publiés avec leurs premières photos : ${published.join(', ')}` : 'Aucun lieu à publier.');
  if (hidden.length > 0) console.log(`Masqués dans l'admin, laissés masqués : ${hidden.map((s) => s.name).join(', ')}`);
  if (without.length > 0) console.log(`Sans photo (restent masqués) : ${without.map((s) => s.name).join(', ')}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
