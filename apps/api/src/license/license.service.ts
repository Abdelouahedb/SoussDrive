import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { LicensePhoto, MeDto, ReviewLicenseInput } from '@soussdrive/shared';
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { toMe } from '../common/mappers.js';
import { FaceMatcher } from '../face/face-matcher.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UPLOAD_ROOT } from '../users/uploads.js';
import type { LicenseFiles } from './license-uploads.js';

/** Erreur avec un code, que l'app reconnaît : même forme que INSUFFICIENT_BALANCE. */
function badRequest(code: string, message: string) {
  return new BadRequestException({ statusCode: 400, error: 'Bad Request', code, message });
}
function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, error: 'Conflict', code, message });
}
const pending = () => conflict('LICENSE_PENDING', 'Votre permis est déjà en cours de vérification.');

async function removeFiles(paths: readonly string[]) {
  await Promise.all(paths.map((p) => unlink(p).catch(() => undefined)));
}

/** F8 : le dossier du permis (recto, verso, selfie), comparé par le moteur de visage puis décidé par l'admin. */
@Injectable()
export class LicenseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly faces: FaceMatcher,
  ) {}

  /**
   * Le conducteur envoie son dossier. Seuls les statuts NONE et REJECTED le permettent :
   * pendant la vérification, l'admin ne doit pas valider des photos en train d'être remplacées.
   */
  async submit(userId: string, files: LicenseFiles): Promise<MeDto> {
    const previous = await this.store(userId, files);
    // Les anciennes photos ne disparaissent qu'une fois le nouveau dossier enregistré.
    await removeFiles(previous.map((name) => join(UPLOAD_ROOT, name)));
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { driverProfile: true } });
    return toMe(user);
  }

  /**
   * Décision de l'admin, possible seulement sur un dossier en attente : la condition sur le statut
   * départage deux décisions simultanées. Les photos restent jusqu'au prochain envoi.
   */
  async review(userId: string, input: ReviewLicenseInput): Promise<void> {
    const { count } = await this.prisma.driverProfile.updateMany({
      where: { userId, licenseStatus: 'PENDING' },
      data: {
        licenseStatus: input.decision,
        licenseRejectReason: input.decision === 'REJECTED' ? input.reason : null,
      },
    });
    if (count > 0) return;
    if (!(await this.prisma.driverProfile.count({ where: { userId } }))) {
      throw new NotFoundException('Ce conducteur n’existe pas.');
    }
    throw conflict('LICENSE_NOT_PENDING', 'Ce dossier n’est plus en attente de vérification.');
  }

  /** Chemin d'une photo du dossier, pour la route réservée à l'admin. */
  /**
   * Nom du fichier et dossier, pour `res.sendFile(file, { root })` : avec un chemin absolu, Express répond 404
   * dès qu'un dossier du chemin commence par un point (API installée sous `.claude` ou `~/.local`, par exemple).
   */
  async photoFile(userId: string, photo: LicensePhoto): Promise<{ root: string; file: string }> {
    const p = await this.prisma.driverProfile.findUnique({ where: { userId } });
    const name = p && { front: p.licenseFrontPath, back: p.licenseBackPath, selfie: p.selfiePath }[photo];
    if (!name) throw new NotFoundException('Aucune photo pour ce conducteur.');
    return { root: UPLOAD_ROOT, file: name };
  }

  /** Enregistre le dossier et renvoie les noms des anciennes photos. En cas d'erreur, les photos reçues sont supprimées. */
  private async store(userId: string, files: LicenseFiles): Promise<string[]> {
    const received = [...(files.front ?? []), ...(files.back ?? []), ...(files.selfie ?? [])];
    try {
      const [front] = files.front ?? [];
      const [back] = files.back ?? [];
      const [selfie] = files.selfie ?? [];
      if (!front || !back || !selfie) throw new BadRequestException('Ajoutez les trois photos : recto, verso et selfie.');

      const profile = await this.prisma.driverProfile.findUnique({ where: { userId } });
      if (!profile) throw new BadRequestException('Complétez d’abord votre profil conducteur.');
      if (profile.licenseStatus === 'PENDING') throw pending();
      if (profile.licenseStatus === 'APPROVED') throw conflict('LICENSE_ALREADY_APPROVED', 'Votre permis est déjà vérifié.');

      const analysis = await this.faces.analyze(await readFile(selfie.path), await readFile(front.path));
      if (analysis.status === 'NO_FACE_ON_SELFIE') {
        throw badRequest('NO_FACE_ON_SELFIE', 'Aucun visage sur le selfie. Reprenez-le de face, bien éclairé, sans lunettes.');
      }
      if (analysis.status === 'MULTIPLE_FACES_ON_SELFIE') {
        throw badRequest('MULTIPLE_FACES_ON_SELFIE', 'Une seule personne doit apparaître sur le selfie.');
      }

      // La condition sur le statut départage deux envois simultanés : un seul passe.
      const { count } = await this.prisma.driverProfile.updateMany({
        where: { userId, licenseStatus: { in: ['NONE', 'REJECTED'] } },
        data: {
          licenseStatus: 'PENDING',
          licenseFrontPath: front.filename,
          licenseBackPath: back.filename,
          selfiePath: selfie.filename,
          faceCheck: analysis.status,
          faceSimilarity: analysis.status === 'COMPUTED' ? analysis.similarity : null,
          licenseRejectReason: null,
          licenseSubmittedAt: new Date(),
        },
      });
      if (count === 0) throw pending();
      return [profile.licenseFrontPath, profile.licenseBackPath, profile.selfiePath].filter((name) => name !== null);
    } catch (e) {
      await removeFiles(received.map((f) => f.path));
      throw e;
    }
  }
}
