import { formatPlace, latinOnly, MAX_LABEL } from './geo-format.js';

// Réponse réelle de Nominatim pour un point de Talborjt (Agadir), raccourcie.
const talborjt = {
  lat: '30.4215',
  lon: '-9.5905',
  name: 'Rue Habbous',
  display_name: 'Rue Habbous, Talborjt ⵜⴰⵍⴱⵔⵊⵜ تالبرجت, Agadir ⴰⴳⴰⴷⵉⵔ أكادير, 80005, Maroc',
  address: {
    road: 'Rue Habbous',
    suburb: 'Talborjt ⵜⴰⵍⴱⵔⵊⵜ تالبرجت',
    city: 'Agadir ⴰⴳⴰⴷⵉⵔ أكادير',
    county: "Pachalik d'Agadir",
    postcode: '80005',
    country: 'Maroc ⵍⵎⵖⵔⵉⴱ المغرب',
  },
};

describe('latinOnly', () => {
  it('retire les parties en tifinagh et en arabe', () => {
    expect(latinOnly('Talborjt ⵜⴰⵍⴱⵔⵊⵜ تالبرجت')).toBe('Talborjt');
    expect(latinOnly('Agadir ⴰⴳⴰⴷⵉⵔ أكادير')).toBe('Agadir');
  });

  it('garde le nom tel quel s’il n’existe qu’en arabe', () => {
    expect(latinOnly('حي السلام')).toBe('حي السلام');
  });
});

describe('formatPlace', () => {
  it('compose une adresse détaillée et lisible', () => {
    const f = formatPlace(talborjt);
    expect(f.full).toBe('Rue Habbous, Talborjt, Agadir 80005');
    expect(f.short).toBe('Rue Habbous');
    expect(f.area).toBe('Talborjt, Agadir');
  });

  it('ajoute le numéro et le nom du lieu quand ils existent', () => {
    const f = formatPlace({
      ...talborjt,
      name: 'Café Atlas',
      address: { ...talborjt.address, house_number: '12' },
    });
    expect(f.full).toBe('Café Atlas, 12 Rue Habbous, Talborjt, Agadir 80005');
  });

  it('se rabat sur la commune quand il n’y a pas de ville', () => {
    const f = formatPlace({
      lat: '30.2',
      lon: '-9.3',
      display_name: 'Douar X, Biougra',
      address: { village: 'Biougra', hamlet: 'Douar X' },
    });
    expect(f.full).toBe('Douar X, Biougra');
  });

  it('ne dépasse jamais la longueur autorisée', () => {
    const f = formatPlace({ ...talborjt, name: 'A'.repeat(200) });
    expect(f.full.length).toBeLessThanOrEqual(MAX_LABEL);
  });
});
