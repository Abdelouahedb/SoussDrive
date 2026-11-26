import { toRequest } from './mappers.js';

const user = (id: string, phone: string) => ({
  id,
  fullName: `Utilisateur ${id}`,
  role: 'CLIENT' as const,
  ratingAvg: 4.26,
  ratingCount: 3,
  phone,
  emailVerifiedAt: null,
  driverProfile: null,
});

function row(status: string) {
  const now = new Date();
  return {
    id: 'r1',
    clientRequestId: 'c1',
    clientId: 'client',
    driverId: 'driver',
    acceptedOfferId: null,
    originLabel: 'Agadir',
    originLat: 30.42,
    originLng: -9.59,
    destLabel: 'Taroudant',
    destLat: 30.47,
    destLng: -8.87,
    departureAt: now,
    vehicleType: 'CAR' as const,
    seats: 1,
    distanceKm: 82,
    minPriceMad: 80,
    priceMad: 90,
    finalPriceMad: 95,
    note: null,
    status,
    driverLat: 30.4,
    driverLng: -9.55,
    driverLocatedAt: now,
    driverDistanceKm: 3.2,
    driverEtaMin: 6,
    startedAt: null,
    completedAt: null,
    confirmedAt: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
    client: user('client', '+212600000002'),
    driver: user('driver', '+212600000010'),
    offers: [],
    reviews: [],
    _count: { offers: 2 },
  };
}

describe('toRequest : position du conducteur', () => {
  it('est visible du client et du conducteur pendant la course seulement', () => {
    expect(toRequest(row('MATCHED') as never, 'client').driverLocation).toMatchObject({ target: 'pickup', distanceKm: 3.2 });
    expect(toRequest(row('IN_PROGRESS') as never, 'driver').driverLocation?.target).toBe('destination');
    expect(toRequest(row('MATCHED') as never, 'quelquun').driverLocation).toBeNull();
    expect(toRequest(row('COMPLETED') as never, 'client').driverLocation).toBeNull();
  });
});

describe('toRequest : confidentialité des numéros', () => {
  it('montre le numéro de l’autre partie seulement pendant la course', () => {
    const matched = row('MATCHED') as never;
    expect(toRequest(matched, 'client').counterpartPhone).toBe('+212600000010');
    expect(toRequest(matched, 'driver').counterpartPhone).toBe('+212600000002');
  });

  it('cache les numéros avant la mise en relation, après la course et pour un tiers', () => {
    expect(toRequest(row('OPEN') as never, 'client').counterpartPhone).toBeNull();
    expect(toRequest(row('CONFIRMED') as never, 'client').counterpartPhone).toBeNull();
    expect(toRequest(row('MATCHED') as never, 'quelquun').counterpartPhone).toBeNull();
  });

  it('arrondit la note à une décimale et ne compte les offres que pour le client', () => {
    const dto = toRequest(row('OPEN') as never, 'client');
    expect(dto.client.ratingAvg).toBe(4.3);
    expect(dto.pendingOffers).toBe(2);
    expect(toRequest(row('OPEN') as never, 'driver').pendingOffers).toBe(0);
  });
});
