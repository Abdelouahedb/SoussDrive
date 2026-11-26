import { Controller, Get, Query } from '@nestjs/common';
import { placeSearchQuerySchema, reverseQuerySchema, routeQuerySchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { GeoService } from './geo.service.js';
import { RoutingService } from './routing.service.js';

/** Cartes : itinéraire entre deux points, nom d'un point touché, recherche d'adresse. */
@Controller('geo')
export class GeoController {
  constructor(
    private readonly routing: RoutingService,
    private readonly geo: GeoService,
  ) {}

  @Get('route')
  route(@Query({ schema: routeQuerySchema }) q: z.output<typeof routeQuerySchema>) {
    return this.routing.route({ lat: q.fromLat, lng: q.fromLng }, { lat: q.toLat, lng: q.toLng });
  }

  @Get('reverse')
  reverse(@Query({ schema: reverseQuerySchema }) q: z.output<typeof reverseQuerySchema>) {
    return this.geo.reverse(q.lat, q.lng);
  }

  @Get('search')
  search(@Query({ schema: placeSearchQuerySchema }) q: z.output<typeof placeSearchQuerySchema>) {
    return this.geo.search(q.q);
  }
}
