import {
  ArgumentsHost,
  BadRequestException,
  Body,
  Catch,
  Controller,
  Delete,
  ExceptionFilter,
  Get,
  HttpCode,
  Param,
  Patch,
  PayloadTooLargeException,
  Post,
  Put,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { idOrderSchema, photoCreditSchema, spotInputSchema, spotUpdateSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { Roles } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { AdminSpotsService } from './admin-spots.service.js';

/** Multer signale une photo trop lourde par un 413 ; l'application la refuse avec un 400. */
@Catch(PayloadTooLargeException)
class PhotoTooLargeFilter implements ExceptionFilter {
  catch(_: PayloadTooLargeException, host: ArgumentsHost) {
    const e = new BadRequestException('La photo est trop lourde (10 Mo au maximum).');
    host.switchToHttp().getResponse().status(400).json(e.getResponse());
  }
}

/** Sans `storage`, multer garde le fichier en mémoire (`file.buffer`). */
const photoUpload = { limits: { fileSize: 10 * 1024 * 1024, files: 1 } };

@Roles('ADMIN')
@Controller('admin/spots')
export class AdminSpotsController {
  constructor(private readonly spots: AdminSpotsService) {}

  @Get()
  list() {
    return this.spots.list();
  }

  @Post()
  create(@Body({ schema: spotInputSchema }) body: z.output<typeof spotInputSchema>) {
    return this.spots.create(body);
  }

  /** Déclarée avant `:id` pour que « order » ne soit pas pris pour un identifiant. */
  @Put('order')
  @HttpCode(204)
  reorder(@Body({ schema: idOrderSchema }) body: z.output<typeof idOrderSchema>) {
    return this.spots.reorder(body.ids);
  }

  @Patch(':id')
  update(@Param('id', uuidParam) id: string, @Body({ schema: spotUpdateSchema }) body: z.output<typeof spotUpdateSchema>) {
    return this.spots.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', uuidParam) id: string) {
    return this.spots.remove(id);
  }

  @Post(':id/photos')
  @UseFilters(PhotoTooLargeFilter)
  @UseInterceptors(FileInterceptor('photo', photoUpload))
  addPhoto(
    @Param('id', uuidParam) id: string,
    @Body({ schema: photoCreditSchema }) body: z.output<typeof photoCreditSchema>,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.spots.addPhoto(id, file, body.credit);
  }

  @Put(':id/photos/order')
  @HttpCode(204)
  reorderPhotos(@Param('id', uuidParam) id: string, @Body({ schema: idOrderSchema }) body: z.output<typeof idOrderSchema>) {
    return this.spots.reorderPhotos(id, body.ids);
  }

  @Patch(':id/photos/:photoId')
  updatePhoto(
    @Param('id', uuidParam) id: string,
    @Param('photoId', uuidParam) photoId: string,
    @Body({ schema: photoCreditSchema }) body: z.output<typeof photoCreditSchema>,
  ) {
    return this.spots.updatePhoto(id, photoId, body.credit);
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(204)
  removePhoto(@Param('id', uuidParam) id: string, @Param('photoId', uuidParam) photoId: string) {
    return this.spots.removePhoto(id, photoId);
  }
}
