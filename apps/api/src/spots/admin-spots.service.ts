import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type AdminSpotDto,
  isInSoussMassaBounds,
  OUT_OF_REGION_MESSAGE,
  type SpotInput,
  type SpotUpdate,
} from '@soussdrive/shared';
import sharp from 'sharp';
import { GeoService } from '../pricing/geo.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { processSpotPhoto, removeSpotPhotoFiles, spotPhotoUrl } from './spot-photos.js';
import { SpotsService } from './spots.service.js';

const NOT_FOUND = 'Lieu introuvable.';
const BAD_IMAGE = 'Envoyez une photo au format JPEG, PNG ou WEBP.';
const NEEDS_PHOTO = 'Ajoutez au moins une photo avant de publier ce lieu.';
const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp']);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const include = { photos: { orderBy: { position: 'asc' as const } } };
type SpotRow = Awaited<ReturnType<PrismaService['spot']['findFirstOrThrow']>> & {
  photos: { id: string; file: string; credit: string | null; position: number }[];
};

const toDto = (s: SpotRow): AdminSpotDto => ({
  id: s.id,
  name: s.name,
  city: s.city,
  province: s.province,
  lat: s.lat,
  lng: s.lng,
  crowdNote: s.crowdNote,
  description: s.description,
  rank: s.rank,
  published: s.published,
  photos: s.photos.map((p) => ({ id: p.id, url: spotPhotoUrl(p.file, 800), credit: p.credit, position: p.position })),
  updatedAt: s.updatedAt.toISOString(),
});

@Injectable()
export class AdminSpotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spots: SpotsService,
    private readonly geo: GeoService,
  ) {}

  async list(): Promise<AdminSpotDto[]> {
    const rows = await this.prisma.spot.findMany({ orderBy: { rank: 'asc' }, include });
    return rows.map(toDto);
  }

  async create(input: SpotInput): Promise<AdminSpotDto> {
    await this.assertInRegion(input.lat, input.lng);
    const max = await this.prisma.spot.aggregate({ _max: { rank: true } });
    const row = await this.prisma.spot.create({ data: { ...input, published: false, rank: (max._max.rank ?? 0) + 1 }, include });
    this.spots.bumpVersion();
    return toDto(row);
  }

  async update(id: string, patch: SpotUpdate): Promise<AdminSpotDto> {
    const current = await this.get(id);
    if ((patch.lat !== undefined && patch.lat !== current.lat) || (patch.lng !== undefined && patch.lng !== current.lng)) {
      await this.assertInRegion(patch.lat ?? current.lat, patch.lng ?? current.lng);
    }
    if (patch.published === true && current.photos.length === 0) throw new BadRequestException(NEEDS_PHOTO);
    const row = await this.prisma.spot.update({ where: { id }, data: patch, include });
    this.spots.bumpVersion();
    return toDto(row);
  }

  async remove(id: string): Promise<void> {
    const current = await this.get(id);
    await this.prisma.spot.delete({ where: { id } });
    for (const p of current.photos) await removeSpotPhotoFiles(p.file);
    this.spots.bumpVersion();
  }

  async reorder(ids: string[]): Promise<void> {
    const all = await this.prisma.spot.findMany({ select: { id: true } });
    this.assertSameIds(ids, all.map((s) => s.id), 'La liste doit contenir tous les lieux.');
    await this.prisma.$transaction(ids.map((id, i) => this.prisma.spot.update({ where: { id }, data: { rank: i + 1 } })));
    this.spots.bumpVersion();
  }

  async addPhoto(id: string, file: Express.Multer.File | undefined, credit: string | undefined): Promise<AdminSpotDto> {
    await this.get(id);
    if (!file || !IMAGE_MIMES.has(file.mimetype)) throw new BadRequestException(BAD_IMAGE);
    try {
      const meta = await sharp(file.buffer).metadata();
      if (!meta.format || !IMAGE_FORMATS.has(meta.format)) throw new Error('format');
    } catch {
      throw new BadRequestException(BAD_IMAGE);
    }
    let base: string;
    try {
      base = await processSpotPhoto(file.buffer);
    } catch {
      throw new BadRequestException(BAD_IMAGE);
    }
    try {
      const last = await this.prisma.spotPhoto.aggregate({ where: { spotId: id }, _max: { position: true } });
      await this.prisma.spotPhoto.create({
        data: { spotId: id, file: base, credit: credit || null, position: (last._max.position ?? -1) + 1 },
      });
    } catch (err) {
      await removeSpotPhotoFiles(base);
      throw err;
    }
    this.spots.bumpVersion();
    return toDto(await this.get(id));
  }

  async updatePhoto(id: string, photoId: string, credit: string | undefined): Promise<AdminSpotDto> {
    await this.photo(id, photoId);
    await this.prisma.spotPhoto.update({ where: { id: photoId }, data: { credit: credit || null } });
    this.spots.bumpVersion();
    return toDto(await this.get(id));
  }

  async removePhoto(id: string, photoId: string): Promise<void> {
    const spot = await this.get(id);
    const photo = spot.photos.find((p) => p.id === photoId);
    if (!photo) throw new NotFoundException('Photo introuvable.');
    await this.prisma.$transaction(async (tx) => {
      await tx.spotPhoto.delete({ where: { id: photoId } });
      if (spot.photos.length === 1 && spot.published) await tx.spot.update({ where: { id }, data: { published: false } });
    });
    await removeSpotPhotoFiles(photo.file);
    this.spots.bumpVersion();
  }

  async reorderPhotos(id: string, ids: string[]): Promise<void> {
    const spot = await this.get(id);
    this.assertSameIds(ids, spot.photos.map((p) => p.id), 'La liste doit contenir toutes les photos du lieu.');
    await this.prisma.$transaction(ids.map((photoId, i) => this.prisma.spotPhoto.update({ where: { id: photoId }, data: { position: i } })));
    this.spots.bumpVersion();
  }

  private async get(id: string): Promise<SpotRow> {
    const row = await this.prisma.spot.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }

  private async photo(id: string, photoId: string) {
    const p = await this.prisma.spotPhoto.findFirst({ where: { id: photoId, spotId: id } });
    if (!p) throw new NotFoundException('Photo introuvable.');
    return p;
  }

  private assertSameIds(given: string[], expected: string[], message: string): void {
    if (given.length !== expected.length || new Set(given).size !== given.length || !given.every((i) => expected.includes(i))) {
      throw new BadRequestException(message);
    }
  }

  /** Comme pour une demande de course : le rectangle de la région, puis la région réelle d'OpenStreetMap. */
  private async assertInRegion(lat: number, lng: number): Promise<void> {
    if (!isInSoussMassaBounds({ lat, lng })) throw new BadRequestException(OUT_OF_REGION_MESSAGE);
    const place = await this.geo.reverse(lat, lng);
    if (!place.inRegion) throw new BadRequestException(OUT_OF_REGION_MESSAGE);
  }
}
